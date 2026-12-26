#!/usr/bin/env node
/**
 * Local test harness for the Slowdays free market-data Worker prototype.
 *
 * Runs the Worker module in-process under Node (no wrangler, no deploy) against
 * the live free upstreams (Yahoo Finance chart API, open.er-api.com) and checks:
 *   - live answers for the 5 canonical Telegraph intents (ASX x5, US x5, FX x3)
 *   - value ranges / units / rounding / timestamps
 *   - FX cross-check against the independent ECB feed (api.frankfurter.dev)
 *   - error paths (missing / invalid / unknown ticker, unsupported currency,
 *     unknown route, wrong method)
 *   - response cache (second call is a cache hit)
 *   - offline fixtures: Yahoo error payload, FX fallback source
 *
 * Usage:  node test/local-test.mjs   (from worker/)
 * Evidence: writes test/last-run.json
 */

import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import worker, {
  handleRequest,
  clearMemoryCache,
  fetchFxRates,
  parseYahooChart,
  MinerError,
  RANGES,
  FX_SUPPORTED,
  ASX_KEYS,
  US_KEYS,
  SERVICE,
} from "../src/worker.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const results = [];
let failures = 0;

function record(name, ok, detail) {
  results.push({ name, ok, detail });
  if (!ok) failures += 1;
  const mark = ok ? "PASS" : "FAIL";
  console.log(`[${mark}] ${name}${detail !== undefined ? " :: " + (typeof detail === "string" ? detail : JSON.stringify(detail)) : ""}`);
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg || "assertion failed");
}

async function call(path, init = {}) {
  const t0 = Date.now();
  const req = new Request(`https://miner.local${path}`, init);
  const res = await worker.fetch(req, {}, {});
  const text = await res.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { status: res.status, headers: res.headers, body, ms: Date.now() - t0 };
}

function inRange(v, field) {
  const [min, max] = RANGES[field];
  return typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
}

function decimals(v) {
  const s = String(v);
  const i = s.indexOf(".");
  return i === -1 ? 0 : s.slice(i + 1).length;
}

const startedAt = new Date().toISOString();
const live = { asx: {}, us: {}, fx: {} };

/* ------------------------------------------------------------------ */
/* 1. Health                                                           */
/* ------------------------------------------------------------------ */
{
  const r = await call("/health");
  record(
    "GET /health returns ok + service + 5 intents",
    r.status === 200 && r.body?.ok === true && r.body?.service === SERVICE && r.body?.intents?.length === 5,
    { status: r.status, service: r.body?.service, intents: r.body?.intents },
  );
}

/* ------------------------------------------------------------------ */
/* 2. ASX equity — STOCK_PRICE_ASX_EQUITY (price_aud)                  */
/* ------------------------------------------------------------------ */
for (const ticker of ASX_KEYS) {
  try {
    const r = await call(`/asx/price?ticker=${ticker}`);
    const b = r.body || {};
    const ok =
      r.status === 200 &&
      b.ok === true &&
      b.ticker === ticker &&
      b.symbol === `${ticker}.AX` &&
      inRange(b.price_aud, "price_aud") &&
      b.currency === "AUD" &&
      decimals(b.price_aud) <= 6 &&
      typeof b.as_of === "string" &&
      typeof b.quote_time === "string" &&
      typeof b.source === "string";
    record(`ASX ${ticker} -> price_aud`, ok, {
      status: r.status,
      price_aud: b.price_aud,
      currency: b.currency,
      quote_time: b.quote_time,
      as_of: b.as_of,
      source: b.source,
      ms: r.ms,
    });
    live.asx[ticker] = { price_aud: b.price_aud, quote_time: b.quote_time, name: b.name, exchange: b.exchange, status: r.status };
  } catch (e) {
    record(`ASX ${ticker} -> price_aud`, false, String(e));
  }
}

/* ------------------------------------------------------------------ */
/* 3. US equity — STOCK_PRICE_US_EQUITY (price_usd)                    */
/* ------------------------------------------------------------------ */
for (const ticker of US_KEYS) {
  try {
    const r = await call(`/us/price?ticker=${ticker}`);
    const b = r.body || {};
    const ok =
      r.status === 200 &&
      b.ok === true &&
      b.ticker === ticker &&
      b.symbol === ticker &&
      inRange(b.price_usd, "price_usd") &&
      b.currency === "USD" &&
      decimals(b.price_usd) <= 6 &&
      typeof b.as_of === "string" &&
      typeof b.source === "string";
    record(`US ${ticker} -> price_usd`, ok, {
      status: r.status,
      price_usd: b.price_usd,
      currency: b.currency,
      quote_time: b.quote_time,
      ms: r.ms,
    });
    live.us[ticker] = { price_usd: b.price_usd, quote_time: b.quote_time, exchange: b.exchange, status: r.status };
  } catch (e) {
    record(`US ${ticker} -> price_usd`, false, String(e));
  }
}

/* ------------------------------------------------------------------ */
/* 4. FX — FX_NOW_EUR / FX_NOW_CAD / FX_NOW_SEK (rate, per USD)       */
/* ------------------------------------------------------------------ */
let ecbRates = null;
try {
  const res = await fetch("https://api.frankfurter.dev/v1/latest?base=USD", { headers: { accept: "application/json" } });
  if (res.ok) ecbRates = (await res.json()).rates;
} catch {
  /* cross-check optional */
}

for (const cur of FX_SUPPORTED) {
  try {
    const r = await call(`/fx/rate?currency=${cur}`);
    const b = r.body || {};
    let cross = "n/a";
    let crossOk = true;
    if (ecbRates && typeof ecbRates[cur] === "number" && typeof b.rate === "number") {
      const diff = Math.abs(b.rate - ecbRates[cur]) / ecbRates[cur];
      cross = `${(diff * 100).toFixed(3)}% vs ECB ${ecbRates[cur]}`;
      crossOk = diff < 0.03; // within 3%: daily reference feeds vs ECB daily fix
    }
    const ok =
      r.status === 200 &&
      b.ok === true &&
      b.currency === cur &&
      b.base === "USD" &&
      inRange(b.rate, "rate") &&
      decimals(b.rate) <= 6 &&
      typeof b.as_of === "string" &&
      typeof b.source === "string" &&
      crossOk;
    record(`FX USD/${cur} -> rate`, ok, {
      status: r.status,
      rate: b.rate,
      rate_date: b.rate_date,
      as_of: b.as_of,
      source: b.source,
      cross_check: cross,
      ms: r.ms,
    });
    live.fx[cur] = { rate: b.rate, rate_date: b.rate_date, as_of: b.as_of, provider: b.provider };
  } catch (e) {
    record(`FX USD/${cur} -> rate`, false, String(e));
  }
}

/* ------------------------------------------------------------------ */
/* 5. Error paths                                                      */
/* ------------------------------------------------------------------ */
{
  const cases = [
    ["GET /asx/price (no ticker) -> 400 missing_ticker", "/asx/price", {}, 400, "missing_ticker"],
    ["GET /us/price (no ticker) -> 400 missing_ticker", "/us/price", {}, 400, "missing_ticker"],
    ["GET /asx/price?ticker=BHP%3BDROP%20TABLE -> 400 invalid_ticker", "/asx/price?ticker=BHP%3BDROP%20TABLE", {}, 400, "invalid_ticker"],
    ["GET /us/price?ticker=..%2F..%2Fetc -> 400 invalid_ticker", "/us/price?ticker=..%2F..%2Fetc", {}, 400, "invalid_ticker"],
    ["GET /fx/rate (no currency) -> 400 missing_currency", "/fx/rate", {}, 400, "missing_currency"],
    ["GET /fx/rate?currency=XYZ -> 400 unsupported_currency", "/fx/rate?currency=XYZ", {}, 400, "unsupported_currency"],
    ["GET /nope -> 404 route_not_found", "/nope", {}, 404, "route_not_found"],
    ["POST /asx/price -> 405 method_not_allowed", "/asx/price", { method: "POST" }, 405, "method_not_allowed"],
  ];
  for (const [name, path, init, status, code] of cases) {
    const r = await call(path, init);
    record(name, r.status === status && r.body?.error === code, { status: r.status, error: r.body?.error, message: r.body?.message });
  }
  // unknown but well-formed ticker -> 404 from upstream
  const r = await call("/asx/price?ticker=ZZQX");
  record("GET /asx/price?ticker=ZZQX (nonexistent) -> 404 ticker_not_found", r.status === 404 && r.body?.error === "ticker_not_found", {
    status: r.status,
    error: r.body?.error,
    message: r.body?.message,
  });
  // .AX suffix accepted and normalised
  const r2 = await call("/asx/price?ticker=CBA.AX");
  record("GET /asx/price?ticker=CBA.AX normalises to ticker=CBA", r2.status === 200 && r2.body?.ticker === "CBA" && inRange(r2.body?.price_aud, "price_aud"), {
    status: r2.status,
    ticker: r2.body?.ticker,
    price_aud: r2.body?.price_aud,
  });
}

/* ------------------------------------------------------------------ */
/* 6. Cache                                                            */
/* ------------------------------------------------------------------ */
{
  clearMemoryCache();
  const a = await call("/fx/rate?currency=EUR");
  const b = await call("/fx/rate?currency=EUR");
  record(
    "FX cache: 1st call miss, 2nd call hit with identical payload",
    a.headers.get("x-miner-cache") === "miss" &&
      b.headers.get("x-miner-cache") === "hit" &&
      JSON.stringify(a.body) === JSON.stringify(b.body),
    { first: a.headers.get("x-miner-cache"), second: b.headers.get("x-miner-cache"), ms1: a.ms, ms2: b.ms },
  );
  const c = await call("/us/price?ticker=AAPL");
  const d = await call("/us/price?ticker=AAPL");
  record(
    "US quote cache: 1st call miss, 2nd call hit with identical payload",
    c.headers.get("x-miner-cache") === "miss" && d.headers.get("x-miner-cache") === "hit" && JSON.stringify(c.body) === JSON.stringify(d.body),
    { first: c.headers.get("x-miner-cache"), second: d.headers.get("x-miner-cache") },
  );
}

/* ------------------------------------------------------------------ */
/* 7. Offline fixtures                                                 */
/* ------------------------------------------------------------------ */
{
  let e1 = null;
  try {
    parseYahooChart({ chart: { result: null, error: { code: "Not Found", description: "No data found, symbol may be delisted" } } });
  } catch (e) {
    e1 = e;
  }
  record("fixture: Yahoo 'Not Found' payload -> MinerError 404 ticker_not_found", e1 instanceof MinerError && e1.status === 404 && e1.code === "ticker_not_found", e1 && { status: e1.status, code: e1.code });

  const fx = await fetchFxRates(async (url) => {
    if (String(url).includes("open.er-api.com")) return new Response("upstream down", { status: 503 });
    return new Response(JSON.stringify({ amount: 1.0, base: "USD", date: "2026-12-24", rates: { EUR: 0.93502, CAD: 1.4364, SEK: 10.5077 } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });
  record(
    "fixture: FX falls back to api.frankfurter.dev when open.er-api.com is down",
    fx.provider.includes("frankfurter") && fx.rates.EUR === 0.93502 && Array.isArray(fx.fallback_attempts),
    { provider: fx.provider, rate_date: fx.rate_date, attempts: fx.fallback_attempts },
  );

  // fake fetch: ASX request with no upstream available -> 502
  const errRes = await handleRequest(new Request("https://miner.local/asx/price?ticker=BHP"), async () => {
    throw new Error("network disabled");
  });
  const errBody = await errRes.json();
  record("fixture: upstream unreachable -> 502 upstream_unavailable", errRes.status === 502 && errBody.error === "upstream_unavailable", { status: errRes.status, error: errBody.error, attempts: errBody.attempts });
}

/* ------------------------------------------------------------------ */
/* Summary                                                             */
/* ------------------------------------------------------------------ */
const summary = {
  ran_at: startedAt,
  finished_at: new Date().toISOString(),
  node: process.version,
  total: results.length,
  passed: results.length - failures,
  failed: failures,
  live,
  results,
};
mkdirSync(resolve(__dirname), { recursive: true });
writeFileSync(resolve(__dirname, "last-run.json"), JSON.stringify(summary, null, 2));
console.log(`\n${summary.passed}/${summary.total} passed, ${summary.failed} failed -> test/last-run.json`);
if (failures > 0) process.exit(1);
