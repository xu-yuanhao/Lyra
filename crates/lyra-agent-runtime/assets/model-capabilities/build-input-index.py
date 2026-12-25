"""Build the offline input index from a downloaded https://models.dev/api.json file."""
from pathlib import Path
import json
import sys

source = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
index = {}
consensus = {}
for provider, entry in source.items():
    scoped = {}
    for name, metadata in entry.get("models", {}).items():
        inputs = metadata.get("modalities", {}).get("input")
        if not inputs:
            continue
        name = name.lower().strip()
        value = "image" in inputs
        scoped[name] = value
        for key in {name, name.split(":")[0]}:
            consensus.setdefault(key, set()).add(value)
    if scoped:
        index[provider] = scoped
index["*"] = {key: next(iter(flags)) for key, flags in consensus.items() if len(flags) == 1}
Path(__file__).with_name("image-input.json").write_text(
    json.dumps(index, sort_keys=True, separators=(",", ":")) + "\n", encoding="utf-8"
)
