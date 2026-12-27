#!/usr/bin/env sh
# One-command live verification for Telegraph miner #7188 (slowdays-free-market-data).
#
#   ./verify-live.sh
#
# Needs only curl + sha256sum (or shasum on macOS) and network access. No API key, no
# install, no account. Exits 0 if every check passes.
#
# Checks: 4 live answers (/health, ASX BHP, US AAPL, FX EUR), 4 refusal paths
# (unknown ticker 404, unsupported currency 400, unknown route 404, POST 405), and that
# the bytes served at GET /miner.yaml hash to the on-chain yamlHash of registration #7188.

set -u

BASE="${BASE_URL:-https://slowdays-free-market-data.ethenxuy.workers.dev}"
YAML_SHA="fa9780e312a972290e3dc3e9cea2ed61e78a92b14b6280f679236b2a8e4816f3"
PASS=0
FAIL=0

sha256() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum | awk '{print $1}'
  else
    shasum -a 256 | awk '{print $1}'
  fi
}

check() { # name expected_http needle url [curl args...]
  name="$1"; want="$2"; needle="$3"; url="$4"; shift 4
  body="$(mktemp)"
  code="$(curl -sS -m 30 -o "$body" -w '%{http_code}' "$@" "$url" 2>/dev/null)" || code="000"
  if [ "$code" = "$want" ] && grep -q -- "$needle" "$body"; then
    printf 'PASS  %-52s HTTP %s\n' "$name" "$code"
    PASS=$((PASS + 1))
  else
    printf 'FAIL  %-52s HTTP %s (want %s, body must contain %s)\n' "$name" "$code" "$want" "$needle"
    head -c 300 "$body"; echo
    FAIL=$((FAIL + 1))
  fi
  rm -f "$body"
}

echo "verify-live.sh — Telegraph miner #7188 ($BASE)"
echo

check "GET /health" 200 '"ok":true' "$BASE/health"
check "GET /asx/price?ticker=BHP (STOCK_PRICE_ASX_EQUITY)" 200 '"price_aud"' "$BASE/asx/price?ticker=BHP"
check "GET /us/price?ticker=AAPL (STOCK_PRICE_US_EQUITY)" 200 '"price_usd"' "$BASE/us/price?ticker=AAPL"
check "GET /fx/rate?currency=EUR (FX_NOW_EUR)" 200 '"rate"' "$BASE/fx/rate?currency=EUR"
check "GET /asx/price?ticker=ZZQX -> 404 ticker_not_found" 404 'ticker_not_found' "$BASE/asx/price?ticker=ZZQX"
check "GET /fx/rate?currency=JPY -> 400 unsupported_currency" 400 'unsupported_currency' "$BASE/fx/rate?currency=JPY"
check "GET /nope -> 404 route_not_found" 404 'route_not_found' "$BASE/nope"
check "POST /asx/price -> 405 method_not_allowed" 405 'method_not_allowed' "$BASE/asx/price" -X POST

got="$(curl -sS -m 30 "$BASE/miner.yaml" | sha256)"
if [ "$got" = "$YAML_SHA" ]; then
  printf 'PASS  %-52s sha256 %s…\n' "GET /miner.yaml sha256 == on-chain yamlHash" "$(printf '%s' "$YAML_SHA" | cut -c1-12)"
  PASS=$((PASS + 1))
else
  printf 'FAIL  %-52s sha256 %s (want %s)\n' "GET /miner.yaml sha256 == on-chain yamlHash" "$got" "$YAML_SHA"
  FAIL=$((FAIL + 1))
fi

echo
printf '%d passed, %d failed\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]
