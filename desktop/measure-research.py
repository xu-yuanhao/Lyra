"""Read-only single-turn comparison. Arguments are paths to session.sqlite files."""
from collections import Counter
from datetime import datetime
from pathlib import Path
from urllib.parse import urlsplit
import json
import re
import sqlite3
import sys


def measure(path):
    db = sqlite3.connect(Path(path).resolve().as_uri() + "?mode=ro", uri=True)
    try:
        data, turns = db.execute("SELECT snapshot_json,runtime_turns_json FROM session_bundle").fetchone()
        if len(json.loads(turns)) != 1:
            raise ValueError("Use a single-turn session")
        turn = json.loads(turns)[0]
        final = json.loads(db.execute("SELECT content_raw FROM session_dialog WHERE role='assistant' ORDER BY ordinal DESC LIMIT 1").fetchone()[0])
    finally:
        db.close()
    snapshot = json.loads(data)
    tools = snapshot.get("tools", [])
    spans = sorted((datetime.fromisoformat(t["startedAt"]), datetime.fromisoformat(t["finishedAt"]))
                   for t in tools if t.get("finishedAt") and t.get("startedAt"))
    busy = 0
    end = None
    for start, stop in spans:
        busy += max(0, (stop - max(start, end or start)).total_seconds())
        end = max(end or stop, stop)
    meta = turn.get("providerMetadata") or {}
    attempts = meta.get("providerAttempts", [])
    usage = meta.get("providerUsage") or {}
    text = final.get("text", "")
    documents = [t["input"].get("content","") for t in tools
                 if t["status"] == "completed" and t.get("name") == "file"
                 and t["input"].get("action") == "write"
                 and isinstance(t["input"].get("content"),str)]
    deliverable = "\n".join([text,*documents])
    links = set(re.findall(r"https?://[^\s<>\]\)），。、|]+", deliverable))
    evidence = "\n".join(str(t.get("output")) for t in tools if t.get("name") in {"web", "lyra_lumen"})
    nav = [t for t in tools if t["input"].get("action") == "navigate"]
    tabs = {((t.get("output") or {}).get("raw") or {}).get("id") for t in nav}
    return dict(
        session=turn["sessionId"], state=turn["state"],
        attempted_models=Counter(x.get("model","unknown") for x in attempts),
        model=attempts[0]["model"] if attempts else None,
        elapsed_s=round((turn["completedAtMs"] - turn["startedAtMs"]) / 1000, 2) if turn.get("completedAtMs") else None,
        tool_busy_s=round(busy, 2),
        provider_sum_s=round(sum(x.get("latencyMs") or 0 for x in attempts) / 1000, 2),
        usage=usage, calls=len(tools), results=Counter(t["status"] for t in tools),
        actions=Counter(t["input"].get("action") or t["name"] for t in tools),
        navigation_hosts=Counter(urlsplit(t["input"].get("url") or "").hostname or "unknown" for t in nav),
        distinct_navigation_ids=len(tabs - {None}),
        todos=Counter(t["status"] for t in snapshot.get("todos", [])),
        answer_chars=len(text), distinct_links=len(links),
        literal_links_in_outputs=sum(link in evidence for link in links),
        placeholder_paths=deliverable.count("/...") + deliverable.count("/…"),
        document_chars=sum(map(len,documents)),
        internal_references=len(re.findall(r"\btab-[a-f0-9]{8}",deliverable)),
        failed_actions=Counter(t["input"].get("action") or t["name"] for t in tools if t["status"]=="failed"),
    )


if __name__ == "__main__":
    print(json.dumps([measure(p) for p in sys.argv[1:]], indent=2, ensure_ascii=False))
