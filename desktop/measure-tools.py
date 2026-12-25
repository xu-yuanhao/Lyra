"""Compare two LYRA_MEASURE_TOOLS captures from workspace-agent-window.cjs."""
import json
from pathlib import Path

import tiktoken

encoder = tiktoken.get_encoding("o200k_base")
directory = Path(".test-output")


def summarize(tag):
    log = (directory / (tag + ".log")).read_bytes()
    lines = log.decode("utf-16" if log.startswith(bytes([255, 254])) else "utf8").splitlines()
    assert "agent round trip and stale tab checks passed" in lines
    rows = [json.loads(line.split("tool-stats ")[1]) for line in lines if "tool-stats " in line]
    assert [row["round"] for row in rows] == list(range(1, 15))
    tokens = []
    for row in rows:
        data = (directory / f"{tag}-{row['round']}.json").read_bytes()
        assert len(data) == row["bytes"]
        tokens.append(len(encoder.encode_ordinary(data.decode())))
    return dict(first=rows[0]["count"], peak=max(r["count"] for r in rows),
                first_tokens=tokens[0], total_tokens=sum(tokens),
                request_bytes=sum(r["body"] for r in rows),
                first_ms=round(rows[0]["elapsed"]), last_ms=round(rows[-1]["elapsed"]))


if __name__ == "__main__":
    for label in ["before", "after"]:
        print(label, summarize(label))
