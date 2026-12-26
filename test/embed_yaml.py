#!/usr/bin/env python3
"""Regenerate src/miner-yaml.js from miner.yaml (exact bytes, served at GET /miner.yaml)."""
import hashlib, json, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
y = (ROOT / "miner.yaml").read_text(encoding="utf-8")
h = hashlib.sha256(y.encode("utf-8")).hexdigest()
out = (
    "// AUTO-GENERATED from ../miner.yaml by test/embed_yaml.py — do not edit by hand.\n"
    f"// sha256(miner.yaml) = {h}\n"
    "export const MINER_YAML = " + json.dumps(y, ensure_ascii=False) + ";\n"
    f'export const MINER_YAML_SHA256 = "{h}";\n'
)
(ROOT / "src" / "miner-yaml.js").write_text(out, encoding="utf-8")
print("wrote src/miner-yaml.js sha256=" + h)
