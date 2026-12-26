/**
 * Telegraph free market-data miner — Cloudflare Worker (deployed 2026-12-26 as slowdays-free-market-data.ethenxuy.workers.dev)
 *
 * Serves 5 canonical Telegraph intents with free, zero-key public data:
 *   GET /asx/price?ticker=BHP     -> STOCK_PRICE_ASX_EQUITY  (price_aud)
 *   GET /us/price?ticker=AAPL     -> STOCK_PRICE_US_EQUITY   (price_usd)
 *   GET /fx/rate?currency=EUR     -> FX_NOW_EUR / FX_NOW_CAD / FX_NOW_SEK (rate, units per USD)
 *   GET /health                   -> liveness (utility endpoint, no intent)
 *
 * Upstream sources (no API key, no cost):
 *   - Yahoo Finance public chart API  https://query1.finance.yahoo.com/v8/finance/chart/{SYMBOL}
 *     (query2 is the fallback host). Delayed quotes (~20 min on ASX).
 *   - open.er-api.com v6 USD reference rates (daily); api.frankfurter.dev (ECB) fallback.
 *
 * Design notes
 *   - Pure ES module, no dependencies; also runnable under Node >= 20 for local tests.
 *   - Every response carries the scored field (price_aud / price_usd / rate), the read
 *     time (as_of), the quote/rate time, the unit and the source.
 *   - Unknown ticker / unsupported currency returns a 4xx JSON error, never a guess.
 *   - Responses are cached (Cache API at the edge, in-memory fallback) for 60 s (stocks)
 *     or 300 s (FX) to stay well inside fair use of the free upstreams.
 */

import { MINER_YAML, MINER_YAML_SHA256 } from "./miner-yaml.js";

export const SERVICE = "slowdays-free-market-data";
export const VERSION = "1.0.0";

export const FX_SUPPORTED = ["EUR", "CAD", "SEK"];
export const ASX_KEYS = ["BHP", "CBA", "CSL", "NAB", "WBC"];
export const US_KEYS = ["AAPL", "MSFT", "GOOGL", "AMZN", "NVDA"];

export const RANGES = {
  price_aud: [0.001, 1000000],
  price_usd: [0.01, 1000000],
  rate: [0.0001, 100000],
};

export const STOCK_TTL_SEC = 60;
export const FX_TTL_SEC = 300;

const YAHOO_HOSTS = ["query1.finance.yahoo.com", "query2.finance.yahoo.com"];
const FX_PRIMARY_URL = "https://open.er-api.com/v6/latest/USD";
const FX_FALLBACK_URL = "https://api.frankfurter.dev/v1/latest?base=USD";

const ASX_CODE_RE = /^[A-Z0-9][A-Z0-9-]{0,9}$/;
const US_SYMBOL_RE = /^[A-Z][A-Z0-9.-]{0,9}$/;

const UPSTREAM_HEADERS = {
  accept: "application/json",
  "user-agent": "slowdays-free-market-data/0.1 (public-data miner; +https://slowdays.cv)",
};

/** In-memory fallback cache (also the only cache under Node local tests). */
const memoryCache = new Map();
const MEMORY_CACHE_MAX = 500;

export class MinerError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    this.name = "MinerError";
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

function nowIso() {
  return new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
}

function isoFromUnixSeconds(sec) {
  if (typeof sec !== "number" || !Number.isFinite(sec)) return null;
  return new Date(sec * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");
}

function round6(n) {
  return Math.round(n * 1e6) / 1e6;
}

function timeoutSignal(ms) {
  try {
    return typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
      ? AbortSignal.timeout(ms)
      : undefined;
  } catch {
    return undefined;
  }
}

export function jsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...headers,
    },
  });
}

/* ------------------------------------------------------------------ */
/* Ticker normalisation                                                */
/* ------------------------------------------------------------------ */

export function normalizeAsxTicker(raw) {
  if (typeof raw !== "string" || !raw.trim()) {
    throw new MinerError(400, "missing_ticker", "Query parameter ticker is required, e.g. ticker=BHP");
  }
  let t = raw.trim().toUpperCase();
  if (t.endsWith(".AX")) t = t.slice(0, -3);
  else if (t.endsWith(".AU")) t = t.slice(0, -3);
  if (!ASX_CODE_RE.test(t)) {
    throw new MinerError(
      400,
      "invalid_ticker",
      "Invalid ASX ticker code. Use 1-10 characters (letters, digits or hyphen), e.g. BHP.",
      { received: String(raw).slice(0, 32) },
    );
  }
  return { ticker: t, symbol: `${t}.AX` };
}

export function normalizeUsTicker(raw) {
  if (typeof raw !== "string" || !raw.trim()) {
    throw new MinerError(400, "missing_ticker", "Query parameter ticker is required, e.g. ticker=AAPL");
  }
  const t = raw.trim().toUpperCase();
  if (!US_SYMBOL_RE.test(t)) {
    throw new MinerError(
      400,
      "invalid_ticker",
      "Invalid US ticker symbol. Use 1-10 characters (letters, digits, dot or hyphen), e.g. AAPL.",
      { received: String(raw).slice(0, 32) },
    );
  }
  return { ticker: t, symbol: t };
}

/* ------------------------------------------------------------------ */
/* Yahoo Finance chart parsing                                         */
/* ------------------------------------------------------------------ */

export function parseYahooChart(data, host = "query1.finance.yahoo.com") {
  const chart = data && data.chart;
  if (!chart) throw new MinerError(502, "upstream_bad_payload", "Yahoo chart response had no chart object");
  if (chart.error) {
    const desc = String(chart.error.description || chart.error.code || "unknown error");
    if (/not found|no data|delisted|invalid/i.test(desc)) {
      throw new MinerError(404, "ticker_not_found", `No quote found for this symbol (${desc})`);
    }
    throw new MinerError(502, "upstream_error", `Yahoo chart API error: ${desc}`);
  }
  const result = Array.isArray(chart.result) ? chart.result[0] : null;
  if (!result || !result.meta) {
    throw new MinerError(404, "ticker_not_found", "No quote found for this symbol");
  }
  const meta = result.meta;
  const price = meta.regularMarketPrice;
  if (typeof price !== "number" || !Number.isFinite(price)) {
    throw new MinerError(502, "upstream_no_price", "Yahoo chart response had no numeric regularMarketPrice");
  }
  const prev = typeof meta.chartPreviousClose === "number"
    ? meta.chartPreviousClose
    : (typeof meta.previousClose === "number" ? meta.previousClose : null);
  return {
    price,
    currency: meta.currency || null,
    exchange: meta.fullExchangeName || meta.exchangeName || null,
    name: meta.longName || meta.shortName || null,
    quote_time: isoFromUnixSeconds(meta.regularMarketTime),
    previous_close: prev,
    change_percent: typeof meta.regularMarketChangePercent === "number"
      ? round6(meta.regularMarketChangePercent)
      : null,
    timezone: meta.exchangeTimezoneName || null,
    host,
  };
}

export async function fetchYahooQuote(symbol, fetchImpl = fetch) {
  const attempts = [];
  let sawNotFound = false;
  for (const host of YAHOO_HOSTS) {
    const url = `https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=1m`;
    try {
      const res = await fetchImpl(url, {
        headers: UPSTREAM_HEADERS,
        signal: timeoutSignal(8000),
      });
      const text = await res.text();
      if (res.status === 404) {
        sawNotFound = true;
        attempts.push(`${host}: HTTP 404`);
        continue;
      }
      if (!res.ok) {
        attempts.push(`${host}: HTTP ${res.status}`);
        continue;
      }
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        attempts.push(`${host}: non-JSON body`);
        continue;
      }
      const parsed = parseYahooChart(data, host);
      return {
        ...parsed,
        source: `Yahoo Finance chart API (${host}, delayed quote)`,
      };
    } catch (err) {
      if (err instanceof MinerError && err.code === "ticker_not_found") {
        sawNotFound = true;
        attempts.push(`${host}: ticker_not_found`);
        continue;
      }
      attempts.push(`${host}: ${err && err.message ? err.message : String(err)}`);
    }
  }
  if (sawNotFound && attempts.length <= YAHOO_HOSTS.length) {
    throw new MinerError(404, "ticker_not_found", `No quote found for symbol ${symbol}`, { attempts });
  }
  throw new MinerError(
    502,
    "upstream_unavailable",
    "Yahoo Finance chart API could not be reached or returned no price",
    { attempts },
  );
}

/* ------------------------------------------------------------------ */
/* FX parsing                                                          */
/* ------------------------------------------------------------------ */

export function parseFxPrimary(data) {
  if (!data || data.result !== "success" || !data.rates || typeof data.rates !== "object") {
    throw new MinerError(502, "upstream_bad_payload", "open.er-api.com response was not successful");
  }
  return {
    base: data.base_code || "USD",
    rates: data.rates,
    rate_date: typeof data.time_last_update_utc === "string" ? data.time_last_update_utc : null,
    as_of: isoFromUnixSeconds(data.time_last_update_unix),
    next_update: typeof data.time_next_update_utc === "string" ? data.time_next_update_utc : null,
    provider: data.provider || "open.er-api.com",
    source: "open.er-api.com v6 USD reference rates (daily mid-market)",
  };
}

export function parseFxFallback(data) {
  if (!data || !data.rates || typeof data.rates !== "object") {
    throw new MinerError(502, "upstream_bad_payload", "frankfurter.dev response had no rates");
  }
  return {
    base: data.base || "USD",
    rates: data.rates,
    rate_date: data.date || null,
    as_of: data.date ? `${data.date}T00:00:00Z` : null,
    next_update: null,
    provider: "api.frankfurter.dev (ECB)",
    source: "api.frankfurter.dev v1 (ECB daily reference rates)",
  };
}

export async function fetchFxRates(fetchImpl = fetch) {
  const attempts = [];
  try {
    const res = await fetchImpl(FX_PRIMARY_URL, { headers: UPSTREAM_HEADERS, signal: timeoutSignal(8000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return parseFxPrimary(data);
  } catch (err) {
    attempts.push(`open.er-api.com: ${err && err.message ? err.message : String(err)}`);
  }
  try {
    const res = await fetchImpl(FX_FALLBACK_URL, { headers: UPSTREAM_HEADERS, signal: timeoutSignal(8000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const parsed = parseFxFallback(data);
    return { ...parsed, fallback_attempts: attempts };
  } catch (err) {
    attempts.push(`api.frankfurter.dev: ${err && err.message ? err.message : String(err)}`);
  }
  throw new MinerError(502, "upstream_unavailable", "No FX rate source answered", { attempts });
}

/* ------------------------------------------------------------------ */
/* Cache (Cloudflare Cache API when present, memory otherwise)         */
/* ------------------------------------------------------------------ */

function cacheRequest(key) {
  return new Request(`https://cache.slowdays.invalid/${encodeURIComponent(key)}`, { method: "GET" });
}

export async function cacheGet(key) {
  const now = Date.now();
  const hit = memoryCache.get(key);
  if (hit) {
    if (hit.expires > now) return hit.value;
    memoryCache.delete(key);
  }
  if (typeof caches !== "undefined" && caches.default) {
    try {
      const res = await caches.default.match(cacheRequest(key));
      if (res) {
        const value = await res.json();
        memoryCache.set(key, { value, expires: now + 30_000 });
        return value;
      }
    } catch {
      /* ignore cache errors */
    }
  }
  return null;
}

export async function cachePut(key, value, ttlSec) {
  memoryCache.set(key, { value, expires: Date.now() + ttlSec * 1000 });
  if (memoryCache.size > MEMORY_CACHE_MAX) {
    memoryCache.delete(memoryCache.keys().next().value);
  }
  if (typeof caches !== "undefined" && caches.default) {
    try {
      await caches.default.put(
        cacheRequest(key),
        new Response(JSON.stringify(value), {
          headers: { "content-type": "application/json", "cache-control": `max-age=${ttlSec}` },
        }),
      );
    } catch {
      /* ignore cache errors */
    }
  }
}

export function clearMemoryCache() {
  memoryCache.clear();
}

async function withCache(key, ttlSec, loader) {
  const hit = await cacheGet(key);
  if (hit !== null) return { value: hit, cached: true };
  const value = await loader();
  await cachePut(key, value, ttlSec);
  return { value, cached: false };
}

/* ------------------------------------------------------------------ */
/* Handlers                                                            */
/* ------------------------------------------------------------------ */

function assertInRange(field, value) {
  const [min, max] = RANGES[field];
  if (!(typeof value === "number" && Number.isFinite(value)) || value < min || value > max) {
    throw new MinerError(
      502,
      "value_out_of_range",
      `Upstream value for ${field} is outside the intent's accepted range [${min}, ${max}]`,
      { field, value },
    );
  }
}

export async function handleAsx(url, fetchImpl = fetch) {
  const { ticker, symbol } = normalizeAsxTicker(url.searchParams.get("ticker"));
  const { value: quote, cached } = await withCache(`quote:asx:${symbol}`, STOCK_TTL_SEC, () =>
    fetchYahooQuote(symbol, fetchImpl),
  );
  const price = round6(quote.price);
  assertInRange("price_aud", price);
  const body = {
    ok: true,
    ticker,
    symbol,
    price_aud: price,
    currency: "AUD",
    exchange: quote.exchange || "ASX",
    name: quote.name,
    previous_close: quote.previous_close,
    change_percent: quote.change_percent,
    quote_time: quote.quote_time,
    as_of: nowIso(),
    timezone: quote.timezone,
    delayed: true,
    source: quote.source,
  };
  return jsonResponse(body, 200, { "x-miner-cache": cached ? "hit" : "miss" });
}

export async function handleUs(url, fetchImpl = fetch) {
  const { ticker, symbol } = normalizeUsTicker(url.searchParams.get("ticker"));
  const { value: quote, cached } = await withCache(`quote:us:${symbol}`, STOCK_TTL_SEC, () =>
    fetchYahooQuote(symbol, fetchImpl),
  );
  const price = round6(quote.price);
  assertInRange("price_usd", price);
  const body = {
    ok: true,
    ticker,
    symbol,
    price_usd: price,
    currency: "USD",
    exchange: quote.exchange,
    name: quote.name,
    previous_close: quote.previous_close,
    change_percent: quote.change_percent,
    quote_time: quote.quote_time,
    as_of: nowIso(),
    timezone: quote.timezone,
    delayed: true,
    source: quote.source,
  };
  return jsonResponse(body, 200, { "x-miner-cache": cached ? "hit" : "miss" });
}

export async function handleFx(url, fetchImpl = fetch) {
  const currencyRaw = url.searchParams.get("currency");
  if (typeof currencyRaw !== "string" || !currencyRaw.trim()) {
    throw new MinerError(400, "missing_currency", "Query parameter currency is required (EUR, CAD or SEK)");
  }
  const currency = currencyRaw.trim().toUpperCase();
  if (!FX_SUPPORTED.includes(currency)) {
    throw new MinerError(400, "unsupported_currency", `Currency ${currency} is not served by this miner`, {
      supported: FX_SUPPORTED,
    });
  }
  const { value: fx, cached } = await withCache("fx:usd:latest", FX_TTL_SEC, () => fetchFxRates(fetchImpl));
  const raw = fx.rates[currency];
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    throw new MinerError(502, "upstream_no_rate", `Upstream feed had no rate for ${currency}`);
  }
  const rate = round6(raw);
  assertInRange("rate", rate);
  const body = {
    ok: true,
    base: "USD",
    currency,
    rate,
    rate_date: fx.rate_date,
    as_of: fx.as_of,
    next_update: fx.next_update,
    provider: fx.provider,
    source: fx.source,
    note: "rate = units of the currency per one US dollar (USD/{currency})",
  };
  if (fx.fallback_attempts) body.fallback_attempts = fx.fallback_attempts;
  return jsonResponse(body, 200, { "x-miner-cache": cached ? "hit" : "miss" });
}

/* ------------------------------------------------------------------ */
/* Router                                                              */
/* ------------------------------------------------------------------ */

export function routeTable() {
  return [
    { path: "/asx/price", params: "ticker=BHP", intent: "STOCK_PRICE_ASX_EQUITY", field: "price_aud" },
    { path: "/us/price", params: "ticker=AAPL", intent: "STOCK_PRICE_US_EQUITY", field: "price_usd" },
    { path: "/fx/rate", params: "currency=EUR", intent: "FX_NOW_EUR|FX_NOW_CAD|FX_NOW_SEK", field: "rate" },
  ];
}

export async function handleRequest(request, fetchImpl = fetch) {
  try {
    const method = (request.method || "GET").toUpperCase();
    if (method !== "GET" && method !== "HEAD") {
      return jsonResponse(
        { ok: false, error: "method_not_allowed", message: "Only GET is supported" },
        405,
        { allow: "GET" },
      );
    }
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    switch (path) {
      case "/":
      case "/health":
        return jsonResponse({
          ok: true,
          service: SERVICE,
          version: VERSION,
          time: nowIso(),
          endpoints: routeTable(),
          intents: ["STOCK_PRICE_ASX_EQUITY", "STOCK_PRICE_US_EQUITY", "FX_NOW_EUR", "FX_NOW_CAD", "FX_NOW_SEK"],
        });
      case "/asx/price":
        return await handleAsx(url, fetchImpl);
      case "/us/price":
        return await handleUs(url, fetchImpl);
      case "/fx/rate":
        return await handleFx(url, fetchImpl);
      case "/miner.yaml":
        // Hosted copy of the exact miner.yaml bytes (sha256 matches the on-chain yamlHash).
        return new Response(MINER_YAML, {
          status: 200,
          headers: {
            "content-type": "application/yaml; charset=utf-8",
            "cache-control": "public, max-age=300",
            "x-miner-yaml-sha256": MINER_YAML_SHA256,
          },
        });
      default:
        return jsonResponse(
          { ok: false, error: "route_not_found", message: `No endpoint at ${path}` },
          404,
        );
    }
  } catch (err) {
    if (err instanceof MinerError) {
      return jsonResponse(
        { ok: false, error: err.code, message: err.message, ...err.extra },
        err.status,
      );
    }
    return jsonResponse(
      { ok: false, error: "internal_error", message: err && err.message ? err.message : String(err) },
      500,
    );
  }
}

export default {
  async fetch(request, env, ctx) {
    return handleRequest(request);
  },
};
