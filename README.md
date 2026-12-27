# Slowdays Free Market Data — Telegraph Miner #7188

[![Slowdays Free Market Data — demo video (3:01, click to play)](docs/demo-hero.png)](https://slowdays.cv/telegraph-s2/)

A free, key-less **Cloudflare Worker** that answers five canonical
[Telegraph Protocol](https://github.com/telegraphprotocol/telegraph-mcp) Intents
from public, no-auth market-data endpoints:

| Intent | Endpoint | Scored field | Unit |
|---|---|---|---|
| `STOCK_PRICE_ASX_EQUITY` | `GET /asx/price?ticker=BHP` | `price_aud` | AUD |
| `STOCK_PRICE_US_EQUITY` | `GET /us/price?ticker=AAPL` | `price_usd` | USD |
| `FX_NOW_EUR` | `GET /fx/rate?currency=EUR` | `rate` | units per 1 USD |
| `FX_NOW_CAD` | `GET /fx/rate?currency=CAD` | `rate` | units per 1 USD |
| `FX_NOW_SEK` | `GET /fx/rate?currency=SEK` | `rate` | units per 1 USD |

- **Live base URL**: <https://slowdays-free-market-data.ethenxuy.workers.dev>
- **Health**: <https://slowdays-free-market-data.ethenxuy.workers.dev/health>
- **Miner YAML (hosted byte-for-byte)**: <https://slowdays-free-market-data.ethenxuy.workers.dev/miner.yaml>
  — sha256 `fa9780e312a972290e3dc3e9cea2ed61e78a92b14b6280f679236b2a8e4816f3` (5,831 bytes; equals the on-chain `yamlHash`)
- **Price**: $0.01 per answer (`min_price_usdc = 10000`), rate limit 2 req/s, `auth: none`
- **Code licence**: MIT ([`LICENSE`](LICENSE)); upstream data sources are disclosed under
  [Data sources & licence](#data-sources--licence)

> **Scope and honesty note.** These are **delayed reference marks** (Yahoo Finance public
> chart API — roughly 20 minutes delayed while the exchange trades, last close otherwise;
> FX is a daily mid-market reference). They are **not** real-time or execution-grade prices.
> Everything here is **testnet**: miner registration on **Ethereum Sepolia**, paid calls via
> **x402 on Solana Devnet USDC**. No real money, no mainnet transactions. No independent
> consumers yet — all usage so far is our own self-use.

**Design tradeoff, in one sentence:** we traded real-time, execution-grade feeds and an
SLA for a zero-key, zero-dependency, $0-serving-cost Cloudflare Worker on free public
data — and every answer carries its unit, `quote_time` / `rate_date`, `as_of`, `source`
and a `delayed` flag, so a delayed reference mark can never pass itself off as a live tick.

## Verify in 30 seconds

From a clean clone (`git clone https://github.com/xuy227606-star/slowdays-free-market-data && cd slowdays-free-market-data`)
or straight from this page — no API key, no install, no account:

```bash
./verify-live.sh      # 9 live checks in ~3 s: 4 answers, 4 refusal paths, miner.yaml hash
```

Or by hand, in this order:

```bash
# 1) liveness — expect HTTP 200 with "ok":true
curl -sS https://slowdays-free-market-data.ethenxuy.workers.dev/health

# 2) a live answer — expect HTTP 200 with "price_aud":58.66 (or the latest close) and "delayed":true
curl -sS "https://slowdays-free-market-data.ethenxuy.workers.dev/asx/price?ticker=BHP"

# 3) the exact bytes served at /miner.yaml hash to the on-chain yamlHash of registration #7188
curl -sS https://slowdays-free-market-data.ethenxuy.workers.dev/miner.yaml | sha256sum
# fa9780e312a972290e3dc3e9cea2ed61e78a92b14b6280f679236b2a8e4816f3  -

# 4) it refuses instead of guessing — expect HTTP 404 with "ticker_not_found"
curl -sS -o /dev/null -w "%{http_code}\n" "https://slowdays-free-market-data.ethenxuy.workers.dev/asx/price?ticker=ZZQX"
```

Then follow the proof trail (every claim points at a file in this repo):

| Proof | Where to look |
|---|---|
| Node record: `active` since 2026-12-26T11:17:56Z, 5/5 Intents approved, `routable: true` | <https://devnode.telegraphprotocol.com/api/miners/7188> · [`evidence/live-evidence/devnode-miner-7188-active-20261226T1143Z.json`](evidence/live-evidence/devnode-miner-7188-active-20261226T1143Z.json) |
| 5 paid `telegraph_ask_miner` calls to #7188 — 5 distinct inputs, 2 UTC dates; each receipt matched to a Solana Devnet tx and to the Cloudflare Analytics bucket in the same second | [Direct paid calls to #7188](#direct-paid-calls-to-7188-telegraph_ask_miner) · [`evidence/direct-ask-7188-2026-12-26.json`](evidence/direct-ask-7188-2026-12-26.json) · [`evidence/direct-ask-7188-2026-12-27.json`](evidence/direct-ask-7188-2026-12-27.json) |
| 3:01 demo video — live curl, failure paths, receipt → tx → CF Analytics, ranking, limits | <https://slowdays.cv/telegraph-s2/> |
| Test suite 29/29 against live upstreams; YAML validated against the devnode's own Intent definitions | [`test/last-run.json`](test/last-run.json) · `node test/local-test.mjs` |
| Submission & tracking | GitHub bounty #194 ([submission](https://github.com/telegraphprotocol/bounties/issues/194#issuecomment-8109440452)) and #201 ([submission](https://github.com/telegraphprotocol/bounties/issues/201#issuecomment-8109479618)) — both `status:review` since 2026-12-27 · Anjoman Season II Part 2 form submitted 2026-12-27 02:26 UTC |

---

## Status — Miner #7188

| Item | Value |
|---|---|
| Registration ID / slug | `7188` / `slowdays-free-market-data` |
| Network | Ethereum Sepolia |
| Registration tx | `0x63b7f907ff351b5066a838cf9af956493b7e05203c397b46e70a225ea5a50a85` (block 12413772, 2026-12-26T03:20:06Z) |
| Miner / fee address | `0xa13e1716645324df8068110bbc473bfc57912b14` |
| Bond / min price (from tx) | 1.40 test USDC / 10,000 uUSDC ($0.01) |
| `yamlUrl` | `https://slowdays-free-market-data.ethenxuy.workers.dev/miner.yaml` |
| `yaml_hash` | `fa9780e312a972290e3dc3e9cea2ed61e78a92b14b6280f679236b2a8e4816f3` |
| Activation status | **`active`** since `2026-12-26T11:17:56Z`, `rejection_reason: null` |
| Node record | <https://devnode.telegraphprotocol.com/api/miners/7188> |
| Worker live since | 2026-12-26T02:58Z (Cloudflare Workers global edge) |
| Demo video (3:01) | <https://slowdays.cv/telegraph-s2/> |
| Submission | GitHub bounty #194 ([comment](https://github.com/telegraphprotocol/bounties/issues/194#issuecomment-8109440452)) and #201 ([comment](https://github.com/telegraphprotocol/bounties/issues/201#issuecomment-8109479618)), both `status:review` since 2026-12-27; Anjoman Season II Part 2 form submitted 2026-12-27T02:26Z |

The node record is snapshotted in
[`evidence/live-evidence/devnode-miner-7188-active-20261226T1143Z.json`](evidence/live-evidence/devnode-miner-7188-active-20261226T1143Z.json)
(plus the earlier pending snapshot `devnode-miner-7188.json` and `devnode-miner-7188-validation.json`).

---

## Architecture

```text
                         ┌───────────────────────────────────────────────────┐
   Telegraph MCP client  │  Telegraph devnode / router                       │
   telegraph_ask_miner ──▶  • miner registration #7188 (Ethereum Sepolia)   │
   (x402 payment)        │  • intent validation, ranking, jobs, receipts     │
                         └───────────────────────┬───────────────────────────┘
   curl / any HTTP client                        │  HTTPS GET  (no auth key)
   (no API key needed) ─────────────────────────▶│
                                                 ▼
                    ┌────────────────────────────────────────────────────────┐
                    │  Cloudflare Worker: slowdays-free-market-data          │
                    │  https://slowdays-free-market-data.ethenxuy.workers.dev│
                    │                                                        │
                    │  GET /asx/price?ticker=BHP      → STOCK_PRICE_ASX_EQUITY│
                    │  GET /us/price?ticker=AAPL      → STOCK_PRICE_US_EQUITY │
                    │  GET /fx/rate?currency=EUR      → FX_NOW_EUR/CAD/SEK    │
                    │  GET /health                    → liveness (no intent)  │
                    │  GET /miner.yaml                → exact miner.yaml bytes│
                    │                                                        │
                    │  1. validate input (4xx on bad input, never guess)     │
                    │  2. cache: equities 60 s, FX 300 s (Cache API + memory)│
                    │  3. range-check answer → JSON with as_of/source/delayed│
                    └───────┬───────────────────────────────────┬────────────┘
                            │  subrequest                       │  subrequest (fallback)
                            ▼                                   ▼
             Yahoo Finance public chart API          open.er-api.com v6 latest/USD
             query1.finance.yahoo.com  ──fallback──▶ query2.finance.yahoo.com
             (delayed equity quotes)                 api.frankfurter.dev v1 (ECB) fallback
                                                     (daily USD mid-market rates)
```

- Pure ES module, **zero dependencies**; the same `src/worker.js` runs in Cloudflare
  Workers and under Node ≥ 20 for the local test suite.
- Every answer carries the scored field, its unit, `quote_time` / `rate_date`, the read
  time `as_of` (UTC), `source`, and a `delayed: true` flag (equities).
- Unknown or invalid input returns an explicit JSON error (`4xx`), never a fabricated value.

---

## Quickstart

### 1. Call the live Worker (no key, no account)

```bash
curl -s "https://slowdays-free-market-data.ethenxuy.workers.dev/health"
```

```json
{"ok":true,"service":"slowdays-free-market-data","version":"1.0.0","time":"2026-12-26T03:26:47Z",
 "endpoints":[{"path":"/asx/price","params":"ticker=BHP","intent":"STOCK_PRICE_ASX_EQUITY","field":"price_aud"},
              {"path":"/us/price","params":"ticker=AAPL","intent":"STOCK_PRICE_US_EQUITY","field":"price_usd"},
              {"path":"/fx/rate","params":"currency=EUR","intent":"FX_NOW_EUR|FX_NOW_CAD|FX_NOW_SEK","field":"rate"}],
 "intents":["STOCK_PRICE_ASX_EQUITY","STOCK_PRICE_US_EQUITY","FX_NOW_EUR","FX_NOW_CAD","FX_NOW_SEK"]}
```

```bash
curl -s "https://slowdays-free-market-data.ethenxuy.workers.dev/asx/price?ticker=BHP"
```

```json
{"ok":true,"ticker":"BHP","symbol":"BHP.AX","price_aud":58.66,"currency":"AUD","exchange":"ASX",
 "name":"BHP Group Limited","previous_close":57.81,"change_percent":1.47,
 "quote_time":"2026-12-24T03:10:04Z","as_of":"2026-12-26T03:26:48Z","timezone":"Australia/Sydney",
 "delayed":true,"source":"Yahoo Finance chart API (query1.finance.yahoo.com, delayed quote)"}
```

```bash
curl -s "https://slowdays-free-market-data.ethenxuy.workers.dev/us/price?ticker=AAPL"
curl -s "https://slowdays-free-market-data.ethenxuy.workers.dev/fx/rate?currency=EUR"
```

```json
{"ok":true,"base":"USD","currency":"EUR","rate":0.934596,
 "rate_date":"Sat, 26 Dec 2026 00:02:31 +0000","as_of":"2026-12-26T00:02:31Z",
 "next_update":"Sun, 27 Dec 2026 00:09:01 +0000","provider":"https://www.exchangerate-api.com",
 "source":"open.er-api.com v6 USD reference rates (daily mid-market)",
 "note":"rate = units of the currency per one US dollar (USD/{currency})"}
```

```bash
curl -s "https://slowdays-free-market-data.ethenxuy.workers.dev/miner.yaml" | sha256sum
# fa9780e312a972290e3dc3e9cea2ed61e78a92b14b6280f679236b2a8e4816f3  -
```

### 2. Call it through Telegraph MCP

```bash
npx -y @telegraphprotocol/telegraph-protocol-mcp@2.4.4
```

This starts a **stdio MCP server** (protocol 2025-06-18; package bin `telegraph-protocol-mcp`,
pinned at 2.4.4). On start it prints one banner line (`[telegraph-mcp] v2.4.4 on
https://devnode.telegraphprotocol.com; …`) and then waits for JSON-RPC on stdin/stdout — it
is not a one-shot CLI. Point your MCP client at it with your Anjoman API key as described
at <https://anjoman.ai/docs/using/mcp-server#any-mcp-client>; the full stdio transcripts we
recorded (tools/list, requests, results, receipts) are in
[`evidence/mcp-sessions/`](evidence/mcp-sessions/). The package has no `ask` sub-command —
the call is the MCP tool `telegraph_ask_miner` with:

```json
{"miner":"slowdays-free-market-data","intent":"STOCK_PRICE_ASX_EQUITY","params":{"ticker":"BHP"},
 "question":"What is the current share price of BHP (ASX:BHP) in Australian dollars?"}
```

$0.01 per call. Spend limits used in the recorded evidence: 0.05 USD per ask, 1 USD/day.
Payment in the evidence below is x402 on Solana Devnet (testnet USDC, no real money).

### 3. Run it yourself / run the tests

Requirements: Node ≥ 20 (the recorded run used v22.21.1), Python 3 with PyYAML
(`pip install pyyaml`), and network access to the free upstreams and the devnode. The
Worker itself has zero runtime dependencies.

```bash
node test/local-test.mjs        # 29/29 passed (re-run 2026-12-27; hits the live free upstreams, needs network)
python3 test/validate_yaml.py   # 0 failed, 0 warnings (PyYAML + live devnode intent definitions)
python3 test/embed_yaml.py      # regenerates src/miner-yaml.js from miner.yaml (exact bytes)
```

These tests hit live upstreams (Yahoo Finance, open.er-api.com), so values move with the
market and a check can fail if an upstream changes its schema — the recorded run is
[`test/last-run.json`](test/last-run.json).

Deploying is optional and not needed to verify the live Worker: the live instance was
deployed through the Cloudflare API, not with Wrangler. `npx wrangler deploy` (config in
`wrangler.toml`, no account ID or credentials committed) should work from your own
Cloudflare account after `npx wrangler login`, but it is **not exercised in this
repository**. **Do not edit `miner.yaml`** unless you intend to re-register: its sha256
must stay equal to the on-chain `yamlHash` (`fa9780e3…16f3`). If you do edit it, re-run
`test/embed_yaml.py`, `test/validate_yaml.py`, recompute sha256, and redeploy both modules.

---

## Validation matrix

First-pass validation by the Telegraph devnode after registration (from
`GET /api/miners/7188`, snapshot
[`evidence/live-evidence/devnode-miner-7188-active-20261226T1143Z.json`](evidence/live-evidence/devnode-miner-7188-active-20261226T1143Z.json)):

| Intent | Endpoint | State | Basis | Asked / Answered / Graded / Passed | Decided (UTC) | Attempts | Routable |
|---|---|---|---|---|---|---|---|
| `STOCK_PRICE_ASX_EQUITY` | `/asx/price` | approved | graded | 5 / 5 / 5 / 5 | 2026-12-26T03:21:50Z | 1 | true |
| `STOCK_PRICE_US_EQUITY` | `/us/price` | approved | graded | 3 / 3 / 3 / 3 | 2026-12-26T03:21:04Z | 1 | true |
| `FX_NOW_EUR` | `/fx/rate` | approved | graded | 1 / 1 / 1 / 1 | 2026-12-26T03:21:39Z | 1 | true |
| `FX_NOW_CAD` | `/fx/rate` | approved | liveness_only | 1 / 1 / 1 / 1 | 2026-12-26T09:42:23Z | 1 | true |
| `FX_NOW_SEK` | `/fx/rate` | approved | graded | 1 / 1 / 1 / 1 | 2026-12-26T06:37:21Z | 1 | true |

`FX_NOW_CAD` was validated on **liveness only** (not graded) — stated as such, not upgraded.

Live sample answers from the local test run of 2026-12-26T12:54Z
([`test/last-run.json`](test/last-run.json), 29/29 passed, Node v22.21.1):

| Intent | Input | Answer | Quote / rate time (UTC) |
|---|---|---:|---|
| `STOCK_PRICE_ASX_EQUITY` | `BHP` | 58.66 AUD | 2026-12-24T03:10:04Z |
| `STOCK_PRICE_ASX_EQUITY` | `CBA` | 161.10 AUD | 2026-12-24T03:11:55Z |
| `STOCK_PRICE_ASX_EQUITY` | `CSL` | 199.85 AUD | 2026-12-24T03:16:22Z |
| `STOCK_PRICE_ASX_EQUITY` | `NAB` | 35.87 AUD | 2026-12-24T03:10:02Z |
| `STOCK_PRICE_ASX_EQUITY` | `WBC` | 33.90 AUD | 2026-12-24T03:10:03Z |
| `STOCK_PRICE_US_EQUITY` | `AAPL` | 345.67 USD | 2026-12-24T18:00:01Z |
| `STOCK_PRICE_US_EQUITY` | `MSFT` | 466.63 USD | 2026-12-24T18:00:01Z |
| `STOCK_PRICE_US_EQUITY` | `GOOGL` | 292.91 USD | 2026-12-24T18:00:01Z |
| `STOCK_PRICE_US_EQUITY` | `AMZN` | 274.21 USD | 2026-12-24T18:00:01Z |
| `STOCK_PRICE_US_EQUITY` | `NVDA` | 141.83 USD | 2026-12-24T18:00:00Z |
| `FX_NOW_EUR` | `EUR` | 0.934596 | Sat, 26 Dec 2026 00:02:31 +0000 (0.045% vs ECB) |
| `FX_NOW_CAD` | `CAD` | 1.434862 | Sat, 26 Dec 2026 00:02:31 +0000 (0.107% vs ECB) |
| `FX_NOW_SEK` | `SEK` | 10.496874 | Sat, 26 Dec 2026 00:02:31 +0000 (0.103% vs ECB) |

2026-12-26 was a Saturday; ASX/US equity quotes are the last close from Friday
2026-12-24, which is why `quote_time` is 2026-12-24 while `as_of` is the read time.

### Test suite (29/29 passed)

| Group | Coverage | Result |
|---|---|---|
| Health | `/health` returns service, version 1.0.0, 5 intents | 1 PASS |
| ASX (5 tickers) | BHP, CBA, CSL, NAB, WBC → `price_aud`, AUD, quote_time, source | 5 PASS |
| US (5 tickers) | AAPL, MSFT, GOOGL, AMZN, NVDA → `price_usd`, USD, quote_time, source | 5 PASS |
| FX (3 currencies) | EUR, CAD, SEK → `rate` per USD + ECB cross-check (< 3%) | 3 PASS |
| Error paths | missing/invalid ticker (`BHP;DROP TABLE`, `../../etc`), missing/unsupported currency (`XYZ`), unknown route, `POST` → 405, nonexistent ASX code `ZZQX` → 404 `ticker_not_found`, `CBA.AX` → `CBA` normalisation | 9 PASS |
| Cache | FX miss → hit with identical payload; US quote miss → hit | 2 PASS |
| Offline fixtures | Yahoo "Not Found" payload → 404 `ticker_not_found`; open.er-api.com 503 → fallback to api.frankfurter.dev (ECB 0.93502); all upstreams down → 502 `upstream_unavailable` | 3 PASS |

`python3 test/validate_yaml.py` → **0 failed, 0 warnings** (schema, endpoints, intent mapping
against live devnode intent definitions, output field names, FX const currencies).

---

## Latency & cost

### Latency (measured `curl --write-out %{time_total}` against the live Worker, 2026-12-26T12:27Z)

| Request | HTTP | `time_total` | Note |
|---|---:|---:|---|
| `GET /health` | 200 | 0.056 s | no upstream call |
| `GET /asx/price?ticker=BHP` | 200 | 0.118 s | 1 subrequest (Yahoo), fresh |
| `GET /fx/rate?currency=EUR` | 200 | 0.764 s | 1 subrequest (open.er-api.com), uncached |
| `GET /asx/price?ticker=ZZQX` | 404 | 0.174 s | upstream 404 → explicit `ticker_not_found` |
| `GET /fx/rate?currency=JPY` | 400 | 0.049 s | rejected locally before any upstream call |

Local Node run of `test/local-test.mjs` (2026-12-26T12:54Z, `test/last-run.json`):
ASX equity quotes 41–118 ms, US equity quotes 41–51 ms, first FX call 459 ms (includes
DNS/TLS to the upstreams), cache hit 0 ms (cold cache check 151 ms → hit 0 ms). Every
response carries `x-miner-cache: hit|miss`.

### Cost & serving economics

| Item | Value |
|---|---|
| Price per answer | $0.01 (on-chain `minPriceUsdc = 10000` uUSDC) |
| Upstream cost | $0 — free, public, unauthenticated endpoints (Yahoo chart API, open.er-api.com, api.frankfurter.dev) |
| Compute | Cloudflare Workers (free plan: 100,000 requests/day); zero bindings, zero API keys |
| Rate limit | 2 req/s, circuit threshold 5 / cooldown 30 s (declared in `miner.yaml`) |
| Cache | equities 60 s, FX 300 s (edge Cache API + in-memory fallback) to stay inside fair use of the free upstreams |
| Costs of our own test traffic | 9 paid asks total: 4 ranked `telegraph_ask` on 2026-12-26 (routed to higher-ranked miners 7046/6255/6287, not #7188) + 5 direct `telegraph_ask_miner` to #7188 (2 on 2026-12-26, 3 on 2026-12-27) = $0.09 Solana Devnet USDC (testnet, faucet) |

---

## Direct paid calls to #7188 (telegraph_ask_miner)

Five direct calls were sent through Telegraph MCP
(`@telegraphprotocol/telegraph-protocol-mcp@2.4.4`, Node v22.21.1, MCP protocol
2025-06-18) with `miner: "slowdays-free-market-data"` after activation, paid $0.01 each
via x402 on **Solana Devnet**: 2 on 2026-12-26 (BHP, EUR) and 3 on 2026-12-27 (NAB,
CAD, AAPL) — 5 distinct inputs across two UTC dates. Receipts and session logs are in
[`evidence/direct-ask-7188-2026-12-26.json`](evidence/direct-ask-7188-2026-12-26.json),
[`evidence/direct-ask-7188-2026-12-27.json`](evidence/direct-ask-7188-2026-12-27.json)
and [`evidence/mcp-sessions/`](evidence/mcp-sessions/).

| # | Intent / params | Answer | Receipt hash | Receipt time (UTC) | Solana Devnet tx | Tx blockTime | CF Workers Analytics bucket |
|---|---|---|---|---|---|---|---|
| 1 | `STOCK_PRICE_ASX_EQUITY` `{ticker:"BHP"}` | `price_aud: 58.66` (quote_time 2026-12-24T03:10:04Z, delayed:true) | `0x41de91722cdd6baadb4e09478ec568ed382958843f8ca348d06adaba71b5b84b` | `1798285331` → 2026-12-26T11:42:11Z | `3gSyT9rgd7StifNKKD2h4wxZBcY55iB3NCzdubKdbdL9QLxPyGT4rNV3frW7jBpvQKz9GKd4MgWkEhhuZbcCQevm` (slot 537294551, err null) | 1798285330 → 11:42:10Z | 11:42:11Z: 1 request / 0 errors / 1 subrequest |
| 2 | `FX_NOW_EUR` `{currency:"EUR"}` | `rate: 0.934596` | `0x92157335099eb50d466f280019acb78ac832a029e41b6a5de65580c5401d3ef8` | `1798285359` → 2026-12-26T11:42:39Z | `JCy5Yx6gz6NgQG2Ui6BsApT8iQZJxVPMboSAoZFrvAa3pVZvjD1obD6cnMTCz1K5k1bKqZgBzGyHM8APN389XCi` (slot 537294662, err null) | 1798285357 → 11:42:37Z | 11:42:38Z: 1 request / 0 errors / 1 subrequest |
| 3 | `STOCK_PRICE_ASX_EQUITY` `{ticker:"NAB"}` | `price_aud: 35.87` (quote_time 2026-12-24T03:10:02Z, delayed:true) | `0xc16d4ecaf540a964efe56bfe4016a24e50f6649fd93ed6118bc1e7dfbd0bd1f2` | `1798330288` → 2026-12-27T00:11:28Z | `5kgHGpAwucncz7iBvU5n19hU4qUHL2TTY9TDF46EQy4eBQ4yhahunVKJ4T7g95qvaouGgzyxqnsa6arTbXV85JaX` (slot 537482191, err null) | 1798330287 → 00:11:27Z | 00:11:28Z: 1 request / 0 errors / 1 subrequest |
| 4 | `FX_NOW_CAD` `{currency:"CAD"}` | `rate: 1.434848` | `0x660cd650129d850143a39dff259f5b1d9d4ed96905e884e6b509390e11976821` | `1798330294` → 2026-12-27T00:11:34Z | `3huKQLnQ3atpqaDg2S11FZvpzbgoP3KfRxj7JV1XHLY4Es4We5MkiHnsdoucYozuFhrXF4heUL2P887y24PPqFYp` (slot 537482210, err null) | 1798330291 → 00:11:31Z | 00:11:33Z: 1 request / 0 errors / 1 subrequest |
| 5 | `STOCK_PRICE_US_EQUITY` `{ticker:"AAPL"}` | `price_usd: 345.67` (quote_time 2026-12-24T18:00:01Z, delayed:true) | `0x4814a7a9b517745748f34874d8222d15618a96ba397ec692d2bd9838d3610409` | `1798330299` → 2026-12-27T00:11:39Z | `5MAZBuTwSS3oDp1rE7txxUiHazgKdkty5wZpU7qhQviTMP9aRc1GUyMp9F2sEwTwTmX7pjEJiwuAtUcUjBp1FV5X` (slot 537482235, err null) | 1798330298 → 00:11:38Z | 00:11:38Z: 1 request / 0 errors / 1 subrequest |

All five receipts: `rail: x402`, `settlement: onchain`, `chain: solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1`
(Solana Devnet), `amount_uusdc: 10000`, `miner: "7188"`, `field_status: ok`.
The Solana Devnet payer balance went 19.94 → 19.91 USDC over the three 2026-12-27 calls
(19.96 → 19.94 over the two 2026-12-26 calls).

**Same-second cross-check.** Each paid request is independently visible in three places:
the Telegraph receipt timestamp, the Solana Devnet transaction `blockTime`, and the
Cloudflare Workers Analytics bucket for script `slowdays-free-market-data` (1 request,
0 errors, 1 subrequest each). The `raw_result` fields returned by Telegraph
(`ok`, `ticker`, `symbol`, `price_aud`, `change_percent`, `quote_time`, `as_of`,
`delayed`, `source`, `timezone`) are identical to a direct `GET` of the Worker two
minutes earlier and to the Worker's own response shape. Analytics raw responses:
[`evidence/cf-analytics-20261226-after-direct-asks.json`](evidence/cf-analytics-20261226-after-direct-asks.json),
[`evidence/cf-analytics-20261226.json`](evidence/cf-analytics-20261226.json) and
[`evidence/cf-analytics-20261227-after-direct-asks.json`](evidence/cf-analytics-20261227-after-direct-asks.json).
For the 2026-12-27 calls the Worker was also queried directly one minute earlier
(00:10:44Z–00:10:45Z: NAB 35.87, CAD 1.434848, AAPL 345.67) and returned the same values.

### Ranking snapshots (free `telegraph_find_miners`, limit 100)

2026-12-26T11:43Z:

| Intent | Miners in list | #7188 rank / score |
|---|---:|---|
| `STOCK_PRICE_ASX_EQUITY` | 6 | **#4** / 1.0 |
| `FX_NOW_SEK` | 50 | **#27** / 0.9 |
| `STOCK_PRICE_US_EQUITY` | 41 | active, not yet ranked |
| `FX_NOW_EUR` | 51 | active, not yet ranked |
| `FX_NOW_CAD` | 50 | active, not yet ranked |

2026-12-27T00:13Z (free `telegraph_find_miners`, limit 100; `STOCK_PRICE_ASX_EQUITY`,
`STOCK_PRICE_US_EQUITY`, `FX_NOW_CAD` only): `STOCK_PRICE_ASX_EQUITY` 9 miners, #7188
**#4** / 1.0; `STOCK_PRICE_US_EQUITY` 43 miners, #7188 **#12** / 0.945;
`FX_NOW_CAD` 52 miners, active, not yet ranked. `FX_NOW_EUR` and `FX_NOW_SEK` were not
re-checked (`FX_NOW_SEK` was #27 of 50, score 0.9, at 2026-12-26T11:43Z).
`requests_served` for #7188 was 5 at that snapshot.

The ranks and scores above are what the free `telegraph_find_miners` tool returned at those
timestamps (not our own metric; rankings drift). Ranked routing (`telegraph_ask`) has
**not** yet reached #7188 and **0 ranked-routing points are claimed**: four ranked asks on
2026-12-26 were routed to higher-ranked existing miners (7046, 6255, 6287) while #7188 was
pending. Direct routing (`telegraph_ask_miner`) works, as shown above.

---

## Failure cases (live, 2026-12-26)

| Request | HTTP | Body |
|---|---:|---|
| `GET /asx/price?ticker=ZZQX` | 404 | `{"ok":false,"error":"ticker_not_found","message":"No quote found for symbol ZZQX.AX","attempts":["query1.finance.yahoo.com: HTTP 404","query2.finance.yahoo.com: HTTP 404"]}` |
| `GET /fx/rate?currency=JPY` | 400 | `{"ok":false,"error":"unsupported_currency","message":"Currency JPY is not served by this miner","supported":["EUR","CAD","SEK"]}` |
| `GET /asx/price` (no ticker) | 400 | `{"ok":false,"error":"missing_ticker",…}` |
| `GET /asx/price?ticker=BHP%3BDROP%20TABLE` | 400 | `{"ok":false,"error":"invalid_ticker",…}` |
| `GET /us/price?ticker=..%2F..%2Fetc` | 400 | `{"ok":false,"error":"invalid_ticker",…}` |
| `GET /nope` | 404 | `{"ok":false,"error":"route_not_found",…}` |
| `POST /asx/price` | 405 | `{"ok":false,"error":"method_not_allowed","message":"Only GET is supported"}` |
| all upstreams down | 502 | `{"ok":false,"error":"upstream_unavailable",…}` (offline fixture) |

Error codes: `missing_ticker`, `invalid_ticker`, `ticker_not_found`, `missing_currency`,
`unsupported_currency`, `route_not_found`, `method_not_allowed`, `upstream_unavailable`,
`upstream_no_price`, `upstream_bad_payload`, `upstream_no_rate`, `value_out_of_range`,
`internal_error`.

---

## Data sources & licence

- **Our code** (this repository: Worker, tests, this README, `miner.yaml`): **MIT License**,
  see [`LICENSE`](LICENSE). No third-party code is reused or vendored — the Worker is a
  single ES module with zero runtime dependencies.
- **Equity prices** — Yahoo Finance public chart API
  (`https://query1.finance.yahoo.com/v8/finance/chart/{SYMBOL}?range=1d&interval=1m`,
  fallback host `query2.finance.yahoo.com`). Public, unauthenticated endpoint; responses are
  **delayed** quotes (about 20 minutes while the exchange trades, closing price otherwise).
  Every response carries `source` and `delayed: true`. The data remains subject to Yahoo's
  own terms; no licence for the upstream data is claimed here.
- **FX rates** — open.er-api.com v6 USD reference rates
  (`https://open.er-api.com/v6/latest/USD`; daily mid-market, `provider` field
  `https://www.exchangerate-api.com`), with `https://api.frankfurter.dev/v1/latest?base=USD`
  (ECB daily reference rates) as fallback when the primary is unavailable. Daily reference
  rates, not intraday quotes.
- **What is not claimed**: this miner is not a real-time feed and not an execution-grade
  price source; it is intended for research, audit trails, and simulated/auditable
  hedge-trigger inputs. This repository does not redistribute upstream market data; the
  small JSON files under `evidence/` are point-in-time API responses kept for reproducibility.
- **Attribution in the payload**: every success response includes a `source` field naming
  the upstream host/feed, and FX responses include the `provider` and a `note` stating that
  `rate` is units of the currency per 1 USD.

---

## Platform onchain schema note (`onchain.ready=false`)

The devnode reports `onchain.ready = false` for the `STOCK_PRICE_ASX_EQUITY` intent
definition (the *intent*, not this miner):

```json
"onchain": {
  "format_version": 1,
  "ready": false,
  "reason": "number field \"price_aud\" has no decimals",
  "request": [],
  "response": [{"name": "price_aud", "type": "number", "slot": "integers", "index": 0,
                "unit": "Australian dollars", "range": [0.001, 1000000]}],
  "served_by": "STOCK_PRICE_ASX_EQUITY"
}
```

Source: `GET https://devnode.telegraphprotocol.com/engine/v1/intents/STOCK_PRICE_ASX_EQUITY`
(snapshot, 2026-12-26T11:26Z: [`evidence/live-evidence/devnode-intent-STOCK_PRICE_ASX_EQUITY.json`](evidence/live-evidence/devnode-intent-STOCK_PRICE_ASX_EQUITY.json)).

- The `onchain` block is built by the node from the intent's own field definition (before
  any miner is chosen); the same flag applies to every ASX miner on that intent. It is a
  **platform-side intent schema item**, not a setting in `miner.yaml`.
- For this miner the intent is lifecycle `active`, validation `approved`, `routable: true`,
  and direct paid calls succeed (58.66 AUD returned, see receipts above).
- We deliberately did not change `miner.yaml` or return `price_aud` as integer cents:
  changing the YAML would change its sha256 away from the on-chain `yamlHash`, and integer
  cents would break the intent's comparator tolerance. Long-term effect of `onchain.ready=false`
  on on-chain job scoring is unknown.

---

## Honest limitations → mitigation → evidence

| Limitation | Mitigation | Evidence |
|---|---|---|
| **Delayed / reference data**: equity quotes are ~20 min delayed while the exchange trades (last close otherwise); FX is a daily mid-market reference | Every answer carries `delayed: true` (equities), `quote_time` / `rate_date`, the read time `as_of`, the unit and `source`; never described as real-time or execution-grade | Live samples under [Quickstart](#quickstart) · [`test/last-run.json`](test/last-run.json) |
| **5 Intents only** (ASX in AUD, US in USD, USD→EUR/CAD/SEK) | Strict input validation; unknown ticker → 404 `ticker_not_found`, unsupported currency → 400 `unsupported_currency`; never a guess | [Failure cases](#failure-cases-live-2026-12-26) · [`evidence/live-evidence/asx_unknown_404.json`](evidence/live-evidence/asx_unknown_404.json) |
| **Free upstream limits / downtime** (Yahoo Finance, open.er-api.com) | Fallback host `query2.finance.yahoo.com` and ECB fallback `api.frankfurter.dev`; 60 s equity / 300 s FX cache; circuit breaker (5 / 30 s); explicit 502 `upstream_unavailable` | Offline fixtures in the 29-check suite (3 PASS) · `rate_limit_per_sec`, `cache_ttl_sec`, `circuit_*` in [`miner.yaml`](miner.yaml) |
| **Testnet only**: registration on Ethereum Sepolia, paid calls via x402 on Solana Devnet USDC | No mainnet claim anywhere; every hash is published so the testnet records can be checked | Registration tx in [Status](#status--miner-7188) · 5 Solana tx hashes in [Direct paid calls](#direct-paid-calls-to-7188-telegraph_ask_miner) |
| **No independent consumers yet** — all usage is our own self-use | Disclosed up front; instead of asserting demand, 5 paid direct calls / 5 distinct inputs / 2 UTC dates are shown with three-way cross-checks (receipt, Solana tx, Cloudflare Analytics bucket in the same second) | [`evidence/direct-ask-7188-2026-12-26.json`](evidence/direct-ask-7188-2026-12-26.json), [`…-12-27.json`](evidence/direct-ask-7188-2026-12-27.json), [`evidence/mcp-sessions/`](evidence/mcp-sessions/) |
| **Ranked routing not yet earned** (0 points claimed) | Disclosed as-is; ranking snapshots kept so the position is checkable (ASX #4 of 9, score 1.0; US #12 of 43, score 0.945) | [Ranking snapshots](#ranking-snapshots-free-telegraph_find_miners-limit-100) · [`evidence/mcp-sessions/session-20261227-02-*`](evidence/mcp-sessions/) |
| **Anjoman escrow deposit blocked** by a platform paymaster error (reference `565f4be2`) | Used the account's Solana x402 payment path instead; escrow stayed $0; receipts show `rail: x402`, `settlement: onchain` | [`evidence/direct-ask-7188-2026-12-27.md`](evidence/direct-ask-7188-2026-12-27.md) |
| **`FX_NOW_CAD` is `liveness_only`** (not graded); the other four Intents are `graded` | Stated as-is, not upgraded; the endpoint is still tested live and cross-checked against ECB (0.108% on 2026-12-27) | [Validation matrix](#validation-matrix) · [`test/last-run.json`](test/last-run.json) |
| **`onchain.ready=false` on the ASX Intent** — the platform's own schema says `"price_aud" has no decimals` | Platform-side Intent definition, not a miner setting; `miner.yaml` was deliberately not changed (it would move the sha256 away from the on-chain `yamlHash`); the Intent is `active`, `approved`, `routable`, and paid calls succeed | [Platform onchain schema note](#platform-onchain-schema-note-onchainreadyfalse) · [`evidence/live-evidence/devnode-intent-STOCK_PRICE_ASX_EQUITY.json`](evidence/live-evidence/devnode-intent-STOCK_PRICE_ASX_EQUITY.json) |
| **No SLA** — best-effort free service on the Cloudflare Workers free plan | Explicit 502 errors instead of fabricated values; edge latency measured (0.056 s health, 0.118 s ASX, 0.764 s uncached FX) | [Latency & cost](#latency--cost) · [Failure cases](#failure-cases-live-2026-12-26) |
| **AI-assisted work** | Every number in this README traces to an evidence file linked here | [Evidence index](#evidence-index) |

---

## Evidence index

All files under [`evidence/`](evidence/) are redacted: no API keys, no email addresses, no
auth headers, no local paths. Transient HTTP headers (cf-ray/NEL tokens) were omitted.

| File | What it shows |
|---|---|
| [`docs/demo-hero.png`](docs/demo-hero.png) | Title frame of the 3:01 demo video linked at the top of this README (video: <https://slowdays.cv/telegraph-s2/>) |
| [`verify-live.sh`](verify-live.sh) | One-command live check: 9 curl-based PASS/FAIL checks (4 answers, 4 refusal paths, `miner.yaml` sha256 = on-chain `yamlHash`) |
| [`evidence/direct-ask-7188-2026-12-26.md`](evidence/direct-ask-7188-2026-12-26.md) / `.json` | Structured record of the 2 direct `telegraph_ask_miner` calls on 2026-12-26: questions, params, answers, receipts, Solana Devnet settlement, cross-check, ranking snapshot |
| [`evidence/direct-ask-7188-2026-12-27.md`](evidence/direct-ask-7188-2026-12-27.md) / `.json` | Structured record of the 3 cross-UTC-date direct `telegraph_ask_miner` calls on 2026-12-27 (NAB, CAD, AAPL): answers, receipts, Solana Devnet settlement, cross-check, ranking snapshot |
| [`evidence/cf-analytics-20261227-after-direct-asks.json`](evidence/cf-analytics-20261227-after-direct-asks.json) | Cloudflare Workers Analytics buckets 2026-12-27T00:00–00:20Z (00:11:28Z / 00:11:33Z / 00:11:38Z: 1 req / 0 err / 1 subrequest each) |
| [`evidence/solana-tx-20261227-01.json`](evidence/solana-tx-20261227-01.json) | `getTransaction` token-balance deltas for the 3 Solana Devnet transactions of 2026-12-27 |
| [`evidence/mcp-sessions/session-20261227-01-*`](evidence/mcp-sessions/) | MCP stdio transcripts: account before, direct asks NAB / CAD / AAPL (request + result + receipt), account after |
| [`evidence/mcp-sessions/session-20261227-02-*`](evidence/mcp-sessions/) | Free `telegraph_find_miners` ranking snapshots for ASX, US and FX_NOW_CAD (2026-12-27T00:13Z) |
| [`evidence/cf-analytics-20261226-after-direct-asks.json`](evidence/cf-analytics-20261226-after-direct-asks.json) | Cloudflare Workers Analytics per-minute buckets around the 2 direct asks (11:42:11Z / 11:42:38Z: 1 req / 0 err / 1 subrequest each) |
| [`evidence/cf-analytics-20261226.json`](evidence/cf-analytics-20261226.json) | Wider Cloudflare Workers Analytics export for 2026-12-26 |
| [`evidence/mcp-sessions/session-20261226-05-*`](evidence/mcp-sessions/) | MCP stdio transcripts: tools/list, `telegraph_find_miners`, `telegraph_account`, direct ask ASX BHP (request + result + receipt) |
| [`evidence/mcp-sessions/session-20261226-06-*`](evidence/mcp-sessions/) | MCP stdio transcripts: direct ask FX EUR, `telegraph_find_miners` FX, account after |
| [`evidence/mcp-sessions/session-20261226-07-*`](evidence/mcp-sessions/) | Free `telegraph_find_miners` ranking snapshots for the 5 intents (11:43Z) |
| [`evidence/live-evidence/health.json`](evidence/live-evidence/health.json) | Live `GET /health` 200 response (2026-12-26T03:26:47Z) |
| [`evidence/live-evidence/asx_BHP.json`](evidence/live-evidence/asx_BHP.json), `us_AAPL.json`, `fx_EUR.json`, `fx_CAD.json`, `fx_SEK.json` | Live 200 responses for one sample input per endpoint |
| [`evidence/live-evidence/asx_unknown_404.json`](evidence/live-evidence/asx_unknown_404.json) | Live 404 `ticker_not_found` for `ZZQX` |
| [`evidence/live-evidence/devnode-miner-7188-active-20261226T1143Z.json`](evidence/live-evidence/devnode-miner-7188-active-20261226T1143Z.json) | Node record: active, 5/5 approved, routable=true, `rejection_reason: null` |
| [`evidence/live-evidence/devnode-miner-7188.json`](evidence/live-evidence/devnode-miner-7188.json), `devnode-miner-7188-validation.json` | Earlier pending-state snapshots (before CAD/SEK finished) kept for history |
| [`evidence/live-evidence/devnode-intent-STOCK_PRICE_ASX_EQUITY.json`](evidence/live-evidence/devnode-intent-STOCK_PRICE_ASX_EQUITY.json) | Intent definition incl. the `onchain.ready=false` block quoted above |
| [`test/last-run.json`](test/last-run.json) | Full 29/29 local test run (live values, error paths, cache, fixtures) |
| [`miner.yaml`](miner.yaml) | Exact miner definition whose sha256 equals the on-chain `yamlHash` |

---

## Repository layout

```text
.
├── README.md
├── LICENSE                     # MIT (our code)
├── verify-live.sh              # one-command live verification (9 curl checks; run it first)
├── miner.yaml                  # Telegraph Miner Standard v2 (do not edit; sha256 = on-chain yamlHash)
├── wrangler.toml               # Cloudflare Worker config (no account ID, no credentials)
├── package.json                # npm test / npm run validate-yaml
├── docs/
│   └── demo-hero.png           # title frame of the 3:01 demo video
├── src/
│   ├── worker.js               # Worker (pure ES module, zero dependencies)
│   └── miner-yaml.js           # generated by test/embed_yaml.py; served at GET /miner.yaml
├── test/
│   ├── local-test.mjs          # 29 checks against live free upstreams / error paths / cache / fixtures
│   ├── validate_yaml.py        # miner.yaml validation against live devnode intent definitions
│   ├── embed_yaml.py           # regenerate src/miner-yaml.js from miner.yaml
│   └── last-run.json           # evidence of the last local test run (29/29)
└── evidence/
    ├── direct-ask-7188-2026-12-26.{md,json}
    ├── direct-ask-7188-2026-12-27.{md,json}
    ├── cf-analytics-20261226*.json, cf-analytics-20261227*.json
    ├── solana-tx-20261227-01.json
    ├── live-evidence/*.json
    └── mcp-sessions/session-20261226-0{5,6,7}-*, session-20261227-0{1,2}-*
```

## Licence

[MIT](LICENSE) © 2026 Slowdays (`xuy227606-star`)
