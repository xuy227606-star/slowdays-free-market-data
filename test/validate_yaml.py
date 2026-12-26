#!/usr/bin/env python3
"""Offline validator for the Slowdays free market-data miner.yaml.

Checks the file against the Telegraph Miner Standard v2 field reference
(https://anjoman.ai/docs/miners/yaml-config, fetched 2026-12-26) and against
the live intent definitions from the devnode:

  GET https://devnode.telegraphprotocol.com/engine/v1/intents/<INTENT>

Usage:  python3 test/validate_yaml.py [path/to/miner.yaml]
Exit 0 if every check passes.
"""
import hashlib
import json
import re
import sys
import urllib.request
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
YAML_PATH = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "miner.yaml"
NODE = "https://devnode.telegraphprotocol.com"

ALLOWED_TOP = {
    "version", "kind", "id", "slug", "protocol", "name", "description", "base_url",
    "input_schema", "output_schema", "intent_mapping", "polling", "cache_ttl_sec",
    "rate_limit_per_sec", "circuit_threshold", "circuit_cooldown_seconds", "docs",
    "limitations", "auth", "endpoints", "errors", "semantics", "on_chain",
}
REQUIRED_TOP = ["version", "kind", "slug", "name", "base_url"]
ALLOWED_ENDPOINT = {
    "path", "external_path", "method", "description", "intents", "params",
    "endpoint_base_url", "content_type", "multipart_fields", "param_map",
}
ALLOWED_AUTH = {"type", "env_var", "header_name", "value_prefix", "inject"}
ALLOWED_SIGNAL_MAPPING = {"confidence_field", "label_field", "reason_field"}
ALLOWED_SEMANTICS = {"signal_mapping", "supported_intents"}
ALLOWED_PARAM = {"name", "type", "intents", "description", "accepted_fields", "example", "default"}
SLUG_RE = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")

fails = []
warns = []


def check(cond, msg, warn=False):
    if cond:
        print(f"[PASS] {msg}")
    elif warn:
        print(f"[WARN] {msg}")
        warns.append(msg)
    else:
        print(f"[FAIL] {msg}")
        fails.append(msg)
    return cond


def get_json(url):
    req = urllib.request.Request(url, headers={"accept": "application/json", "user-agent": "slowdays-validator/0.1"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode("utf-8"))


raw = YAML_PATH.read_bytes()
doc = yaml.safe_load(raw.decode("utf-8"))
print(f"File: {YAML_PATH} ({len(raw)} bytes) sha256={hashlib.sha256(raw).hexdigest()}\n")

# --- top level ---
for f in REQUIRED_TOP:
    check(f in doc, f"top-level field present: {f}")
extra_top = set(doc) - ALLOWED_TOP
check(not extra_top, f"no unknown top-level fields (extra={sorted(extra_top)})")
check(str(doc.get("version")) == "1", "version is \"1\"")
check(doc.get("kind") == "miner", "kind is miner")
check(bool(SLUG_RE.match(str(doc.get("slug", "")))), f"slug matches ^[a-z0-9]+(-[a-z0-9]+)*$ ({doc.get('slug')})")
check(str(doc.get("base_url", "")).startswith(("https://", "http://")), "base_url starts with http(s)://")
check("workers.dev" in str(doc.get("base_url", "")), "base_url points at workers.dev placeholder (replace on deploy)", warn=True)

auth = doc.get("auth") or {}
check(set(auth) <= ALLOWED_AUTH, f"auth keys allowed (extra={sorted(set(auth) - ALLOWED_AUTH)})")
check(auth.get("type") == "none", "auth.type is none (no key needed)")

endpoints = doc.get("endpoints") or []
check(isinstance(endpoints, list) and len(endpoints) >= 3, f"has endpoints ({len(endpoints)})")
ep_by_path = {}
intents_with_endpoint = set()
for ep in endpoints:
    p = ep.get("path")
    ep_by_path[p] = ep
    check(set(ep) <= ALLOWED_ENDPOINT, f"endpoint {p}: keys allowed (extra={sorted(set(ep) - ALLOWED_ENDPOINT)})")
    for f in ("path", "external_path", "method", "description"):
        check(bool(ep.get(f)), f"endpoint {p}: has {f}")
    check(ep.get("method") in {"GET", "POST", "PUT", "PATCH", "DELETE"}, f"endpoint {p}: method valid")
    if ep.get("intents"):
        intents_with_endpoint |= set(ep["intents"])
    params = ep.get("params") or {}
    for group, spec in params.items():
        for bucket in ("required", "optional"):
            for prm in (spec or {}).get(bucket, []) or []:
                extra = set(prm) - ALLOWED_PARAM
                check(not extra, f"endpoint {p}: param {prm.get('name')} keys allowed (extra={sorted(extra)})")
                check(prm.get("type") in {"string", "integer", "number", "boolean", "array", "object"}, f"endpoint {p}: param {prm.get('name')} type valid")
                check("intents" in prm and bool(prm.get("intents")), f"endpoint {p}: param {prm.get('name')} declares intents")
                check(bool(prm.get("description")), f"endpoint {p}: param {prm.get('name')} has description", warn=True)
check(bool(intents_with_endpoint), "at least one endpoint declares intents")

sem = doc.get("semantics") or {}
check(set(sem) <= ALLOWED_SEMANTICS, f"semantics keys allowed (extra={sorted(set(sem) - ALLOWED_SEMANTICS)})")
sm = sem.get("signal_mapping") or {}
check(set(sm) <= ALLOWED_SIGNAL_MAPPING, f"semantics.signal_mapping keys allowed (extra={sorted(set(sm) - ALLOWED_SIGNAL_MAPPING)})")
supported = sem.get("supported_intents") or []
check(len(supported) >= 1, f"semantics.supported_intents non-empty ({len(supported)})")
check(len(set(supported)) == len(supported), "no duplicate supported_intents")
check(set(supported) <= intents_with_endpoint, "every supported intent is served by an endpoint")

# --- live intent definitions ---
print("\nLive devnode intent checks:")
live = {}
for iid in supported:
    try:
        d = get_json(f"{NODE}/engine/v1/intents/{iid}")
        live[iid] = d
        print(f"  {iid}: miners={d.get('miner_count')} lifecycle={d.get('lifecycle', {}).get('state')} onchain.ready={d.get('onchain', {}).get('ready')}")
    except Exception as e:  # noqa: BLE001
        check(False, f"{iid}: devnode lookup failed: {e}")

for iid, d in live.items():
    check(bool(d.get("intent_id")), f"{iid}: is a canonical intent on the devnode")
    req_params = {p["name"]: p for p in (d.get("request") or {}).get("params", [])}
    resp_fields = {f["name"]: f for f in (d.get("response") or {}).get("fields", [])}
    im = (doc.get("intent_mapping") or {}).get(iid)
    if not check(isinstance(im, dict), f"{iid}: has intent_mapping"):
        continue
    epath = im.get("endpoint")
    ep = ep_by_path.get(epath)
    check(ep is not None and iid in (ep.get("intents") or []), f"{iid}: intent_mapping.endpoint {epath} serves it")
    if ep is not None:
        declared = set()
        for spec in ((ep.get("params") or {}).get("query") or {}).values():
            for prm in spec or []:
                declared.add(prm["name"])
        for name in (im.get("input") or {}):
            check(name in declared, f"{iid}: intent_mapping.input.{name} is a declared query param of {epath}")
    # intent request params covered by mapping input
    for pname in req_params:
        check(pname in (im.get("input") or {}), f"{iid}: request param '{pname}' mapped in intent_mapping.input")
    # mapped output fields exist in intent response and point at our response keys
    out_map = im.get("output") or {}
    check(bool(out_map), f"{iid}: intent_mapping.output non-empty")
    for fname, spec in out_map.items():
        check(fname in resp_fields, f"{iid}: output field '{fname}' is an intent response field {sorted(resp_fields)}")
        check(isinstance(spec, dict) and bool(spec.get("path")), f"{iid}: output '{fname}' has a path")
    # FX const inputs must be one of the intent's question keys (e.g. EUR)
    qkeys = ((d.get("evaluation") or {}).get("comparator") or {}).get("question_keys")
    for pname, spec in (im.get("input") or {}).items():
        if spec.get("from") == "const" and qkeys:
            val = spec.get("value")
            check(val in qkeys, f"{iid}: const input {pname}={val} is one of the intent's question_keys {qkeys}")

# --- slug: free (unregistered draft) or already registered with the same YAML hash? ---
slug = doc.get("slug")
local_sha = hashlib.sha256(YAML_PATH.read_bytes()).hexdigest()
try:
    r = get_json(f"{NODE}/engine/validator/v1/miners/{slug}")
    if isinstance(r, dict) and r.get("error") == "miner not found":
        check(True, f"slug '{slug}' is free on devnode (not registered yet)")
    else:
        m = (r or {}).get("miner") or {}
        remote_sha = str(m.get("YamlHash", "")).lower()
        check(
            isinstance(m, dict) and remote_sha == local_sha,
            f"slug '{slug}' is registered on devnode (RegistrationID {m.get('RegistrationID')}, "
            f"YamlHash {remote_sha[:12]}… = local sha256)",
        )
except urllib.error.HTTPError as e:  # type: ignore[name-defined]
    body = e.read().decode("utf-8", "replace")
    if e.code == 404 and "miner not found" in body:
        check(True, f"slug '{slug}' is free on devnode (HTTP 404 miner not found)")
    else:
        check(False, f"slug '{slug}' check: HTTP {e.code} {body[:80]}")
except Exception as e:  # noqa: BLE001
    check(False, f"slug check failed: {e}")

print(f"\n== {len(fails)} failed, {len(warns)} warnings ==")
if fails:
    for f in fails:
        print(" -", f)
    sys.exit(1)
sys.exit(0)
