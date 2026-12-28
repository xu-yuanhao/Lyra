"""Replay stored tool text through Lyra's Rust history policies. No tool execution.

Build the runtime library tests with cargo test -p lyra-agent-runtime --lib --no-run.
Supply that local test binary and one or more session.sqlite files. Raw text goes
only to a private temporary directory, never to the report or external services.
"""
import argparse
import json
import os
from pathlib import Path
import sqlite3
import statistics
import subprocess
import tempfile


def read_trace(source, cutoff):
    with sqlite3.connect(source.resolve().as_uri() + "?mode=ro", uri=True) as db:
        snapshot, turns = map(json.loads, db.execute(
            "SELECT snapshot_json, runtime_turns_json FROM session_bundle"
        ).fetchone())
    worker = bool(snapshot.get("subagent")) or snapshot.get("sessionKind") == "subagent"
    previous = ""
    completed = [t for t in turns if t.get("completedAtIso")
                 and (not cutoff or t["completedAtIso"] <= cutoff)]
    for turn in completed:
        end = turn.get("completedAtIso")
        metadata = turn["providerMetadata"]
        attempts = [a.get("toolCallCount") or 0 for a in metadata["providerAttempts"]]
        # Include inter-turn housekeeping in the historical success denominator.
        tools = [x for x in snapshot["tools"] if previous < x["startedAt"] <= end]
        if turn is completed[-1]:
            tools.extend(x for x in snapshot["tools"] if x["name"] == "context_compress"
                         and end < x["startedAt"] and (not cutoff or x["startedAt"] <= cutoff))
        previous = end
        calls = []
        for x in tools:
            action = x.get("operation")
            if x["name"] == "context_compress":
                continue
            name = {
                "shell": "exec_command", "terminal": "write_stdin",
                "web": f"web_{action}", "file": f"{action}_file",
            }.get(x["name"], x["name"])
            content = str((x.get("output") or {}).get("content") or "")
            calls.append([name, content[:24000]])
        yield [worker, attempts, calls], {
            "tools": len(tools),
            "success": sum(x["status"] == "completed" for x in tools),
            "ms": turn["completedAtMs"] - turn["startedAtMs"],
            "input": metadata["providerUsage"]["inputTotal"],
            "output": metadata["providerUsage"]["output"],
            "attempts": len(attempts),
            "unmatched": abs(sum(attempts) - len(calls)),
        }


def replay(exe, traces):
    timings = []
    with tempfile.TemporaryDirectory() as temp:
        fixture = Path(temp) / "trace.json"
        fixture.write_text(json.dumps(traces, ensure_ascii=False), encoding="utf8")
        for _ in range(5):
            result = subprocess.run(
                [str(exe.resolve()), "replay_tool_history", "--ignored", "--nocapture"],
                env=dict(os.environ, LYRA_TRACE_FIXTURE=str(fixture)),
                capture_output=True, check=True,
            )
            rows = [line.split() for line in result.stdout.decode().splitlines()
                    if line.startswith("REPLAY ")]
            if not rows or len(rows) != len(traces) * 2:
                raise ValueError("Expected two history policies per turn")
            timings.append([sum(int(x[-1]) for x in rows[k::2]) for k in range(2)])
    for i, name in enumerate(["previous", "current"]):
        print(name, "policy_wall_us_median", statistics.median(t[i] for t in timings))
        for worker in ["false", "true"]:
            subset = [r for r in rows[i::2] if r[1] == worker]
            print("worker", worker, "tool_results, estimated_tokens, archives",
                  [sum(int(r[j]) for r in subset) for j in [3, 4, 5]])


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("binary", type=Path)
    parser.add_argument("sessions", nargs="+", type=Path)
    parser.add_argument("--through", help="Inclusive ISO UTC cutoff, YYYY-MM-DDTHH:MM:SS.sssZ")
    args = parser.parse_args()
    traces = []
    for path in args.sessions:
        records = list(read_trace(path, args.through))
        if records:
            print("historical", "worker", records[0][0][0],
                  {key: sum(item[key] for _, item in records) for key in records[0][1]})
            traces.extend(row for row, _ in records)
    replay(args.binary, traces)
