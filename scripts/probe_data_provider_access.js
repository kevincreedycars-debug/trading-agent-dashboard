'use strict';

// One bounded, read-only request per data provider, so "we have a credential" and "we have access" are
// two different reported facts.
//
// This is an evidence tool, not a collector. It fetches at most one small response per provider, writes
// nothing to storage, does not retry, does not page and does not follow a link. Every provider credential
// is read through the same local store the collectors use and is never printed, never written to the
// evidence file and never placed in a URL that is echoed: a request is reported as its route and its
// query keys, with every secret value replaced by [REDACTED].
//
// The verdicts are deliberately narrow:
//   ACCESS_ACTIVE      the request returned data with the credential in hand
//   CREDENTIAL_REFUSED the credential was rejected (401/403 with an auth message)
//   NOT_ENTITLED       the credential is valid but the subscription/product is not (403 "not subscribed")
//   RATE_LIMITED       the vendor answered with a quota message instead of data
//   PUBLIC_NO_CREDENTIAL a free public file answered, so no credential is involved
//   NO_CREDENTIAL      the store holds no value for that name, so nothing was sent
//   ERROR              a network or parse failure; the provider's state is unknown, not "down"
//
// No purchase, trial, subscription or provider message is created by running this.

const fs = require('node:fs');
const path = require('node:path');

const { secret } = require('./run_data_gatherer_dgs2_first_slice');

const root = path.resolve(__dirname, '..');
const OUT_FILE = 'docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/provider-access-probe-20261206.json';
const TIMEOUT_MS = 20000;

const VERDICTS = Object.freeze({
  ACTIVE: 'ACCESS_ACTIVE',
  REFUSED: 'CREDENTIAL_REFUSED',
  NOT_ENTITLED: 'NOT_ENTITLED',
  RATE_LIMITED: 'RATE_LIMITED',
  PUBLIC: 'PUBLIC_NO_CREDENTIAL',
  NO_CREDENTIAL: 'NO_CREDENTIAL',
  ERROR: 'ERROR'
});

function redact(value) {
  return String(value).replace(/(apikey|api_key|token|key)=([^&]+)/gi, '$1=[REDACTED]');
}

function hasSecret(name) {
  try {
    const value = secret(name);
    return typeof value === 'string' && value.length > 0;
  } catch {
    return false;
  }
}

async function boundedFetch(url, { headers = {}, method = 'GET', fetchImpl = fetch } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetchImpl(url, { method, headers, signal: controller.signal });
    const text = method === 'HEAD' ? '' : await response.text();
    return { status: response.status, text, bytes: Buffer.byteLength(text) };
  } finally {
    clearTimeout(timer);
  }
}

function jsonRows(text) {
  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) return parsed.length;
    for (const key of ['observations', 'results', 'data', 'value', 'vintage_dates']) {
      if (Array.isArray(parsed[key])) return parsed[key].length;
    }
    // Alpha Vantage answers with a series name as the key ("Time Series (Daily)"), so any object whose
    // values are themselves objects of rows counts as data rather than as an unrecognised shape.
    for (const [key, value] of Object.entries(parsed)) {
      if (value && typeof value === 'object' && !Array.isArray(value) && /time series/i.test(key)) {
        return Object.keys(value).length;
      }
    }
    return null;
  } catch {
    return null;
  }
}

function csvRows(text) {
  const lines = String(text || '').trim().split(/\r?\n/).filter((line) => line.trim());
  return Math.max(0, lines.length - 1);
}

function messageOf(text) {
  const body = String(text || '').trim();
  if (!body) return null;
  try {
    const parsed = JSON.parse(body);
    for (const key of ['error_message', 'error', 'message', 'Note', 'Information', 'Information ']) {
      if (typeof parsed[key] === 'string') return parsed[key].slice(0, 200);
    }
    return null;
  } catch {
    return body.replace(/\s+/g, ' ').slice(0, 200);
  }
}

/**
 * One probe per provider. Each returns the reported row; the caller never sees a secret.
 *
 * The routes are the ones the repository's own adapters and importers call, so a probe cannot prove
 * access to a route the code does not use and cannot miss a route it does.
 */
async function probeFred({ fetchImpl = fetch } = {}) {
  const provider = 'FRED (Federal Reserve Bank of St. Louis)';
  if (!hasSecret('FRED_API_KEY')) return { provider, verdict: VERDICTS.NO_CREDENTIAL, note: 'FRED_API_KEY is not in the local store' };
  const key = secret('FRED_API_KEY');
  const route = 'https://api.stlouisfed.org/fred/series/observations?series_id=DGS2&sort_order=desc&limit=1&file_type=json';
  const { status, text, bytes } = await boundedFetch(`${route}&api_key=${encodeURIComponent(key)}`, { fetchImpl });
  const rows = jsonRows(text);
  return {
    provider,
    credential: 'FRED_API_KEY',
    route: `${route}&api_key=[REDACTED]`,
    status,
    bytes,
    rows,
    verdict: status === 200 && rows !== null ? VERDICTS.ACTIVE : VERDICTS.REFUSED,
    note: status === 200 ? 'series observations returned; the same key and route the DGS2 collector uses' : messageOf(text)
  };
}

async function probeAlfred({ fetchImpl = fetch } = {}) {
  const provider = 'ALFRED (vintages, same FRED account)';
  if (!hasSecret('FRED_API_KEY')) return { provider, verdict: VERDICTS.NO_CREDENTIAL, note: 'FRED_API_KEY is not in the local store' };
  const key = secret('FRED_API_KEY');
  const route = 'https://api.stlouisfed.org/fred/series/vintagedates?series_id=DGS2&sort_order=desc&limit=2&file_type=json';
  const { status, text, bytes } = await boundedFetch(`${route}&api_key=${encodeURIComponent(key)}`, { fetchImpl });
  const rows = jsonRows(text);
  return {
    provider,
    credential: 'FRED_API_KEY',
    route: `${route}&api_key=[REDACTED]`,
    status,
    bytes,
    rows,
    verdict: status === 200 && rows !== null ? VERDICTS.ACTIVE : VERDICTS.REFUSED,
    note: status === 200 ? 'vintage dates returned, so the archival side of the same account is live' : messageOf(text)
  };
}

async function probeTreasury({ fetchImpl = fetch } = {}) {
  const provider = 'U.S. Department of the Treasury (daily yield curve CSV)';
  const route = 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/2026/all?type=daily_treasury_yield_curve&field_tdr_date_value=2026&page=1&_format=csv';
  const { status, text, bytes } = await boundedFetch(route, { fetchImpl });
  const rows = status === 200 ? csvRows(text) : null;
  return {
    provider,
    credential: null,
    route,
    status,
    bytes,
    rows,
    verdict: status === 200 && rows ? VERDICTS.PUBLIC : VERDICTS.ERROR,
    note: 'public government file; no credential involved, so this is a publisher-access fact and not an entitlement'
  };
}

async function probeCboe({ fetchImpl = fetch } = {}) {
  const provider = 'Cboe Global Markets (VIX history CSV)';
  const route = 'https://cdn.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv';
  const { status } = await boundedFetch(route, { fetchImpl, method: 'HEAD' });
  return {
    provider,
    credential: null,
    route,
    status,
    bytes: null,
    rows: null,
    verdict: status === 200 ? VERDICTS.PUBLIC : VERDICTS.ERROR,
    note: 'HEAD only, so no file body was downloaded; redistribution terms are not established by a 200'
  };
}

async function probeBundesbank({ fetchImpl = fetch } = {}) {
  const provider = 'Deutsche Bundesbank (BBSIS 2.0-year ZAR, SDMX CSV)';
  const route =
    'https://api.statistiken.bundesbank.de/rest/data/BBSIS/D.I.ZAR.ZI.EUR.S1311.B.A604.R02XX.R.A.A._Z._Z.A?startPeriod=2024-01-02&endPeriod=2024-01-05&format=csv&lang=en';
  const { status, text, bytes } = await boundedFetch(route, { fetchImpl });
  const rows = status === 200 ? csvRows(text) : null;
  return {
    provider,
    credential: null,
    route,
    status,
    bytes,
    rows,
    verdict: status === 200 && rows ? VERDICTS.PUBLIC : VERDICTS.ERROR,
    note: 'four-business-day window; the ZAR derived yield, which D6 proposes as the US-DE leg'
  };
}

async function probeOanda({ fetchImpl = fetch } = {}) {
  const provider = 'OANDA (v20 REST)';
  if (!hasSecret('OANDA_API_TOKEN')) return { provider, verdict: VERDICTS.NO_CREDENTIAL, note: 'OANDA_API_TOKEN is not in the local store' };
  const token = secret('OANDA_API_TOKEN');
  const route = 'https://api-fxtrade.oanda.com/v3/accounts';
  const { status, text, bytes } = await boundedFetch(route, { fetchImpl, headers: { Authorization: `Bearer ${token}` } });
  return {
    provider,
    credential: 'OANDA_API_TOKEN',
    route,
    status,
    bytes,
    rows: null,
    verdict: status === 200 ? VERDICTS.ACTIVE : status === 401 || status === 403 ? VERDICTS.REFUSED : VERDICTS.ERROR,
    note:
      status === 200
        ? 'account list returned, so the token is live. That proves broker pricing access, not a licence for any official index'
        : messageOf(text)
  };
}

async function probeAlphaVantage({ fetchImpl = fetch } = {}) {
  const provider = 'Alpha Vantage';
  if (!hasSecret('ALPHA_VANTAGE_API_KEY')) return { provider, verdict: VERDICTS.NO_CREDENTIAL, note: 'ALPHA_VANTAGE_API_KEY is not in the local store' };
  const key = secret('ALPHA_VANTAGE_API_KEY');
  const route = 'https://www.alphavantage.co/query?function=TIME_SERIES_DAILY&symbol=SPY&outputsize=compact&datatype=json';
  const { status, text, bytes } = await boundedFetch(`${route}&apikey=${encodeURIComponent(key)}`, { fetchImpl });
  const message = messageOf(text);
  let verdict = VERDICTS.ERROR;
  if (status === 200) {
    if (/rate limit|premium|higher API call/i.test(String(message || ''))) verdict = VERDICTS.RATE_LIMITED;
    else if (jsonRows(text) !== null) verdict = VERDICTS.ACTIVE;
  }
  return {
    provider,
    credential: 'ALPHA_VANTAGE_API_KEY',
    route: `${route}&apikey=[REDACTED]`,
    status,
    bytes,
    rows: jsonRows(text),
    verdict,
    note: message || 'one daily series returned; a single request, well inside the free per-day allowance'
  };
}

async function probeRapidApi({ fetchImpl = fetch } = {}) {
  const provider = 'Forex Factory calendar via RapidAPI (forex-factory-scraper1)';
  if (!hasSecret('RAPIDAPI_KEY')) return { provider, verdict: VERDICTS.NO_CREDENTIAL, note: 'RAPIDAPI_KEY is not in the local store' };
  const key = secret('RAPIDAPI_KEY');
  const host = 'forex-factory-scraper1.p.rapidapi.com';
  const route = `https://${host}/getCalendar?date=2024-01-11`;
  const { status, text, bytes } = await boundedFetch(route, {
    fetchImpl,
    headers: { 'Content-Type': 'application/json', 'x-rapidapi-host': host, 'x-rapidapi-key': key }
  });
  const message = messageOf(text);
  const notSubscribed = status === 403 && /not subscribed/i.test(String(message || ''));
  return {
    provider,
    credential: 'RAPIDAPI_KEY',
    route,
    status,
    bytes,
    rows: status === 200 ? jsonRows(text) : null,
    verdict:
      status === 200
        ? VERDICTS.ACTIVE
        : notSubscribed
          ? VERDICTS.NOT_ENTITLED
          : status === 401 || status === 403
            ? VERDICTS.REFUSED
            : VERDICTS.ERROR,
    note: message
  };
}

const PROBES = Object.freeze([
  ['fred', probeFred],
  ['alfred', probeAlfred],
  ['treasury', probeTreasury],
  ['cboe', probeCboe],
  ['bundesbank', probeBundesbank],
  ['oanda', probeOanda],
  ['alpha_vantage', probeAlphaVantage],
  ['forex_factory_rapidapi', probeRapidApi]
]);

async function main({ fetchImpl = fetch, out = null, argv = process.argv.slice(2) } = {}) {
  const outIndex = argv.indexOf('--out');
  const target = out || (outIndex >= 0 ? argv[outIndex + 1] : null);
  const results = [];
  for (const [id, probe] of PROBES) {
    let result;
    try {
      result = await probe({ fetchImpl });
    } catch (error) {
      result = { provider: id, verdict: VERDICTS.ERROR, note: error.message };
    }
    const row = { id, ...result, probed_at_utc: new Date().toISOString() };
    results.push(row);
    process.stdout.write(
      `${row.verdict.padEnd(20)} ${row.provider}` +
        `${row.status === undefined ? '' : ` (HTTP ${row.status}`}${row.rows === null || row.rows === undefined ? '' : `, ${row.rows} row(s)`}` +
        `${row.status === undefined ? '' : ')'}` +
        `${row.note ? ` - ${redact(row.note)}` : ''}\n`
    );
  }
  const document = {
    schema_version: 'data-provider-access-probe-v1',
    probed_at_utc: new Date().toISOString(),
    research_only: true,
    secrets_published: 0,
    note:
      'one bounded read-only request per provider route, using the credentials the collectors use. A credential in the store is not an entitlement; the verdict says which of the two the request established.',
    results
  };
  if (target) {
    const file = path.resolve(root, target);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
    process.stdout.write(`\n${target}\n`);
  }
  return document;
}

if (require.main === module) {
  main()
    .then(() => undefined)
    .catch((error) => {
      process.stderr.write(`probe_data_provider_access: ${error.message}\n`);
      process.exitCode = 1;
    });
}

module.exports = {
  OUT_FILE,
  PROBES,
  VERDICTS,
  main,
  probeAlphaVantage,
  probeAlfred,
  probeBundesbank,
  probeCboe,
  probeFred,
  probeOanda,
  probeRapidApi,
  probeTreasury,
  redact
};
