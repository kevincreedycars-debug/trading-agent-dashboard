#!/usr/bin/env node
"use strict";

/**
 * Store the macro series the as-of frame and the selected model's inputs read, and nothing else.
 *
 * Usage:
 *   node scripts/import_macro_storage_v2.js --plan
 *   node scripts/import_macro_storage_v2.js --write
 *   node scripts/import_macro_storage_v2.js --readback
 *   [--start=YYYY-MM-DD --end=YYYY-MM-DD]
 *
 * Why a second importer rather than an edit to `backtester/importers/fred/import_fred_macro.js`:
 * that importer's fixed series list includes VIX and ICE BofA credit, whose *storage* lanes are not
 * granted in `rights-lane-matrix.json` (Cboe is `UNRESOLVED`, ICE is `ICE_WRITTEN_PERMISSION_REQUIRED`).
 * Re-running it would store them again as a side effect of importing something else. This importer
 * therefore carries an explicit allowlist, refuses everything outside it, and prints the refusals with
 * their recorded lane on every run so a missing series is never mistaken for a forgotten one.
 *
 * Values come from FRED's public CSV endpoint through the same parser the frame build uses
 * (`backtester/lib/usdsession/fred_support`), so a stored value and the frame's value for the same
 * observation date are the same number by construction, not by coincidence.
 *
 * Retrieval and storage are separate lanes. A series is only here when its publisher is the source of
 * the data (Federal Reserve H.15/H.10 series) and that publisher's terms allow storage. Third-party
 * series redistributed by FRED are excluded even though retrieving them is fine.
 */

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { fredUrl, parseFredCsv } = require("../backtester/lib/usdsession/fred_support");

const ROOT = path.resolve(__dirname, "..");
const DEFAULT_START = "2022-10-03";
const DEFAULT_END = new Date().toISOString().slice(0, 10);
const MANIFEST_NAME = "FRED macro storage v2 - as-of frame inputs";
const NORMALIZATION_VERSION = "macro_storage_import_v2";
const SCHEMA_VERSION = "v1";
const USER_AGENT = "trading-agent-dashboard-codex-usd-session-macro/1.0";
const RECEIPT_PATH = path.join(
  ROOT,
  "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/acquisition/samples/macro-storage-import.json"
);

/**
 * The allowlist. `lane` is the row of `rights-lane-matrix.json` that governs the series, and
 * `lane_status` is that row's `storage_in_supabase` value verbatim: only `PUBLIC_GOVERNMENT_DATA`
 * is treated here as permission to store.
 */
const SERIES = Object.freeze([
  { key: "us_3m_yield", fred: "DGS3MO", family: "rates", unit: "percent", lane: "bls_bea_federal_reserve", lane_status: "PUBLIC_GOVERNMENT_DATA" },
  { key: "us_5y_breakeven", fred: "T5YIE", family: "inflation_compensation", unit: "percent", lane: "bls_bea_federal_reserve", lane_status: "PUBLIC_GOVERNMENT_DATA" },
  { key: "us_10y_breakeven", fred: "T10YIE", family: "inflation_compensation", unit: "percent", lane: "bls_bea_federal_reserve", lane_status: "PUBLIC_GOVERNMENT_DATA" },
  { key: "policy_rate_effr", fred: "EFFR", family: "policy", unit: "percent", lane: "bls_bea_federal_reserve", lane_status: "PUBLIC_GOVERNMENT_DATA" },
  { key: "sofr", fred: "SOFR", family: "policy", unit: "percent", lane: "bls_bea_federal_reserve", lane_status: "PUBLIC_GOVERNMENT_DATA" },
  { key: "eurusd", fred: "DEXUSEU", family: "fx_h10", unit: "usd_per_eur", lane: "bls_bea_federal_reserve", lane_status: "PUBLIC_GOVERNMENT_DATA" },
  { key: "usdjpy", fred: "DEXJPUS", family: "fx_h10", unit: "jpy_per_usd", lane: "bls_bea_federal_reserve", lane_status: "PUBLIC_GOVERNMENT_DATA" },
  { key: "usdgbp", fred: "DEXUSUK", family: "fx_h10", unit: "usd_per_gbp", lane: "bls_bea_federal_reserve", lane_status: "PUBLIC_GOVERNMENT_DATA" },
  { key: "usdcad", fred: "DEXCAUS", family: "fx_h10", unit: "cad_per_usd", lane: "bls_bea_federal_reserve", lane_status: "PUBLIC_GOVERNMENT_DATA" },
  { key: "usdchf", fred: "DEXSZUS", family: "fx_h10", unit: "chf_per_usd", lane: "bls_bea_federal_reserve", lane_status: "PUBLIC_GOVERNMENT_DATA" },
  { key: "usdsek", fred: "DEXSDUS", family: "fx_h10", unit: "sek_per_usd", lane: "bls_bea_federal_reserve", lane_status: "PUBLIC_GOVERNMENT_DATA" },
  { key: "broad_dollar", fred: "DTWEXBGS", family: "dollar_indexes", unit: "index_points", lane: "bls_bea_federal_reserve", lane_status: "PUBLIC_GOVERNMENT_DATA" },
  { key: "afe_dollar", fred: "DTWEXAFEGS", family: "dollar_indexes", unit: "index_points", lane: "bls_bea_federal_reserve", lane_status: "PUBLIC_GOVERNMENT_DATA" }
]);

/** Named on every run. These are not forgotten; they are withheld by a recorded lane. */
const EXCLUDED = Object.freeze([
  {
    key: "vix_level",
    provider_series: "VIXCLS",
    lane: "cboe_vix",
    storage_in_supabase: "UNRESOLVED",
    reason:
      "the Cboe close is Cboe's data and the matrix leaves storage unresolved; it is already stored " +
      "(1031 rows to 2026-09-30) by an earlier cycle, and this importer will not extend a series whose lane is open"
  },
  {
    key: "credit_spread_hy",
    provider_series: "BAMLH0A0HYM2",
    lane: "ice_bofa_hy_oas",
    storage_in_supabase: "ICE_WRITTEN_PERMISSION_REQUIRED",
    reason: "ICE copyright; storage needs written permission from ICE Data Indices"
  },
  {
    key: "nasdaq100_level",
    provider_series: "NASDAQ100",
    lane: "invesco_qqq_and_nasdaq_100",
    storage_in_supabase: "UNRESOLVED",
    reason: "Nasdaq-100 marks are licensed; the matrix records no storage right"
  },
  {
    key: "sp500_level",
    provider_series: "SP500",
    lane: "invesco_qqq_and_nasdaq_100",
    storage_in_supabase: "UNRESOLVED",
    reason: "S&P index marks are licensed; no storage right is recorded for them either"
  },
  {
    key: "wti_spot",
    provider_series: "DCOILWTICO",
    lane: "bls_bea_federal_reserve",
    storage_in_supabase: "PUBLIC_GOVERNMENT_DATA",
    reason:
      "permitted in principle, but no declared input of the selected model reads it, so it is left out " +
      "rather than stored as unused evidence; it can be added to the allowlist on request"
  },
  {
    key: "official_cash_dxy",
    provider_series: "ICE DXY",
    lane: "ice_dxy_cash",
    storage_in_supabase: "LICENCE_REQUIRED",
    reason: "the ICE product page prohibits any use whatsoever without written consent"
  }
]);

function parseArgs(argv) {
  const args = { mode: null, start: DEFAULT_START, end: DEFAULT_END };
  for (const value of argv) {
    if (value === "--plan") args.mode = "plan";
    else if (value === "--write") args.mode = "write";
    else if (value === "--readback") args.mode = "readback";
    else if (value.startsWith("--start=")) args.start = value.slice(8);
    else if (value.startsWith("--end=")) args.end = value.slice(6);
    else throw new Error(`unknown argument ${value}`);
  }
  if (!args.mode) throw new Error("pass one of --plan, --write or --readback");
  for (const [label, literal] of [["start", args.start], ["end", args.end]]) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(literal)) throw new Error(`${label} must be YYYY-MM-DD, got ${literal}`);
  }
  return args;
}

function localSecret(name) {
  const script = path.join(ROOT, "scripts", "local-credentials", "get-secret.ps1");
  const result = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, "-Name", name], {
    encoding: "utf8"
  });
  if (result.status !== 0) throw new Error(`cannot read ${name} from the local credential store`);
  return result.stdout.trim();
}

function supabase() {
  const url = (process.env.SUPABASE_URL || localSecret("SUPABASE_URL")).replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || localSecret("SUPABASE_SERVICE_ROLE_KEY");
  return { url, key };
}

function headersFor(key, prefer = null) {
  const headers = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
  if (prefer) headers.Prefer = prefer;
  return headers;
}

async function fetchText(url) {
  const response = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  const text = await response.text();
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}: ${text.slice(0, 140)}`);
  return text;
}

async function acquire(entry, start, end) {
  const url = fredUrl(entry.fred, start, end);
  const observations = parseFredCsv(await fetchText(url)).filter((row) => row.value !== null);
  return { entry, url, observations };
}

async function ensureManifest({ url, key }, payload) {
  const query = new URL(`${url}/rest/v1/historical_source_manifests`);
  query.searchParams.set("select", "*");
  query.searchParams.set("manifest_name", `eq.${payload.manifest_name}`);
  query.searchParams.set("vendor_name", "eq.FRED");
  query.searchParams.set("limit", "1");
  const existing = await (await fetch(query.toString(), { headers: headersFor(key) })).json();
  if (existing.length) {
    const patch = new URL(`${url}/rest/v1/historical_source_manifests`);
    patch.searchParams.set("id", `eq.${existing[0].id}`);
    patch.searchParams.set("select", "*");
    const rows = await (
      await fetch(patch.toString(), {
        method: "PATCH",
        headers: headersFor(key, "return=representation"),
        body: JSON.stringify(payload)
      })
    ).json();
    return { manifest: rows[0], created: false };
  }
  const rows = await (
    await fetch(`${url}/rest/v1/historical_source_manifests`, {
      method: "POST",
      headers: headersFor(key, "return=representation"),
      body: JSON.stringify(payload)
    })
  ).json();
  return { manifest: rows[0], created: true };
}

async function upsertRows({ url, key }, rows) {
  let submitted = 0;
  const chunk = 500;
  for (let index = 0; index < rows.length; index += chunk) {
    const slice = rows.slice(index, index + chunk);
    const target = new URL(`${url}/rest/v1/historical_macro_series`);
    target.searchParams.set("on_conflict", "series_key,observed_at,source_manifest_id,revision_tag");
    const response = await fetch(target.toString(), {
      method: "POST",
      headers: headersFor(key, "resolution=merge-duplicates,return=minimal"),
      body: JSON.stringify(slice)
    });
    if (!response.ok) throw new Error(`upsert failed (${response.status}): ${(await response.text()).slice(0, 300)}`);
    submitted += slice.length;
  }
  return submitted;
}

/** Database truth after the write: row count and the first/last observation date, read back from Supabase. */
async function storedRange({ url, key }, seriesKey) {
  const head = new URL(`${url}/rest/v1/historical_macro_series`);
  head.searchParams.set("select", "observation_date,value_numeric");
  head.searchParams.set("series_key", `eq.${seriesKey}`);
  head.searchParams.set("order", "observation_date.asc");
  head.searchParams.set("limit", "1");
  const first = await (await fetch(head.toString(), { headers: headersFor(key) })).json();
  head.searchParams.set("order", "observation_date.desc");
  const last = await (await fetch(head.toString(), { headers: headersFor(key) })).json();
  const countResponse = await fetch(
    `${url}/rest/v1/historical_macro_series?select=series_key&series_key=eq.${encodeURIComponent(seriesKey)}`,
    { headers: { ...headersFor(key), Prefer: "count=exact", Range: "0-0", "Range-Unit": "items" } }
  );
  await countResponse.text();
  const total = (countResponse.headers.get("content-range") || "").split("/")[1];
  return {
    rows: total === undefined || total === "*" ? null : Number(total),
    first: first[0] ? { date: first[0].observation_date, value: first[0].value_numeric } : null,
    last: last[0] ? { date: last[0].observation_date, value: last[0].value_numeric } : null
  };
}

function rowsFor({ entry, observations }, manifestId, acquiredAt, sourceUrl) {
  return observations.map((row) => ({
    source_manifest_id: manifestId,
    series_key: entry.key,
    series_family: entry.family,
    asset_scope: "USD",
    region_scope: entry.family === "fx_h10" || entry.family === "dollar_indexes" ? "GLOBAL" : "US",
    observed_at: `${row.date}T00:00:00Z`,
    observation_date: row.date,
    observation_timezone: "UTC",
    value_numeric: row.value,
    value_text: null,
    unit: entry.unit,
    frequency: "daily",
    vendor_symbol: entry.fred,
    vendor_field: "value",
    is_revised: false,
    revision_tag: "base",
    metadata: {
      fred_series_id: entry.fred,
      storage_lane: entry.lane,
      storage_lane_status: entry.lane_status,
      request_url: sourceUrl,
      acquired_at: acquiredAt,
      vintage: "latest published value; not a first print"
    }
  }));
}

function writeReceipt(receipt) {
  fs.mkdirSync(path.dirname(RECEIPT_PATH), { recursive: true });
  fs.writeFileSync(RECEIPT_PATH, `${JSON.stringify(receipt, null, 2)}\n`, "utf8");
  console.log(`\nreceipt: ${path.relative(ROOT, RECEIPT_PATH).replace(/\\/g, "/")}`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const client = supabase();
  console.log(`mode=${args.mode} window=${args.start}..${args.end} allowlisted=${SERIES.length}`);
  console.log("\nwithheld by a recorded lane (not forgotten):");
  for (const item of EXCLUDED) console.log(`  ${item.key.padEnd(20)} ${item.lane.padEnd(28)} storage=${item.storage_in_supabase}`);
  for (const item of EXCLUDED) console.log(`    - ${item.key}: ${item.reason}`);

  if (args.mode === "readback") {
    const receipt = { mode: "readback", at: new Date().toISOString(), stored: {}, withheld: EXCLUDED };
    for (const entry of SERIES) receipt.stored[entry.key] = await storedRange(client, entry.key);
    console.log("\nstored now:");
    for (const [key, value] of Object.entries(receipt.stored)) {
      console.log(`  ${key.padEnd(20)} rows=${String(value.rows).padStart(5)} ${value.first ? value.first.date : "?"}..${value.last ? value.last.date : "?"}`);
    }
    writeReceipt(receipt);
    return;
  }

  const acquired = [];
  for (const entry of SERIES) acquired.push(await acquire(entry, args.start, args.end));
  const planned = acquired.map((item) => ({
    key: item.entry.key,
    fred: item.entry.fred,
    observations: item.observations.length,
    first: item.observations[0] ? item.observations[0].date : null,
    last: item.observations[item.observations.length - 1] ? item.observations[item.observations.length - 1].date : null,
    request_url: item.url
  }));
  const rowsTotal = planned.reduce((sum, item) => sum + item.observations, 0);
  console.log(`\nplanned: ${rowsTotal} observations across ${planned.length} series`);
  for (const item of planned) console.log(`  ${item.key.padEnd(20)} ${String(item.observations).padStart(5)} ${item.first}..${item.last}`);

  if (args.mode === "plan") {
    writeReceipt({
      mode: "plan",
      at: new Date().toISOString(),
      window: { start: args.start, end: args.end },
      planned,
      withheld: EXCLUDED
    });
    return;
  }

  const acquiredAt = new Date().toISOString();
  const payload = {
    manifest_name: MANIFEST_NAME,
    source_type: "api_export",
    vendor_name: "FRED",
    dataset_name: "Macro series for the USD 05:00 as-of frame",
    asset_scope: "USD",
    coverage_start: args.start,
    coverage_end: args.end,
    frequency: "daily",
    import_mode: "historical_backfill",
    schema_version: SCHEMA_VERSION,
    normalization_version: NORMALIZATION_VERSION,
    source_uri: "https://fred.stlouisfed.org/graph/fredgraph.csv",
    metadata: {
      importer: "scripts/import_macro_storage_v2.js",
      allowlist: SERIES.map((entry) => ({ series_key: entry.key, fred_series_id: entry.fred, lane: entry.lane, lane_status: entry.lane_status })),
      withheld: EXCLUDED.map((item) => ({ series_key: item.key, lane: item.lane, storage_in_supabase: item.storage_in_supabase })),
      last_requested_start: args.start,
      last_requested_end: args.end,
      last_imported_at: acquiredAt,
      vintage: "latest published values only; no ALFRED first print"
    }
  };
  const { manifest, created } = await ensureManifest(client, payload);
  console.log(`\nmanifest ${created ? "created" : "updated"}: ${manifest.id}`);

  let submitted = 0;
  const written = [];
  for (const item of acquired) {
    const rows = rowsFor(item, manifest.id, acquiredAt, item.url);
    const count = await upsertRows(client, rows);
    submitted += count;
    written.push({ key: item.entry.key, prepared: rows.length, submitted: count });
    console.log(`  ${item.entry.key.padEnd(20)} prepared=${String(rows.length).padStart(5)} submitted=${String(count).padStart(5)}`);
  }

  const readback = {};
  for (const entry of SERIES) readback[entry.key] = await storedRange(client, entry.key);
  console.log("\nread back from storage:");
  for (const [key, value] of Object.entries(readback)) {
    console.log(`  ${key.padEnd(20)} rows=${String(value.rows).padStart(5)} ${value.first ? value.first.date : "?"}..${value.last ? value.last.date : "?"}`);
  }

  await fetch(`${client.url}/rest/v1/historical_source_manifests?id=eq.${manifest.id}`, {
    method: "PATCH",
    headers: headersFor(client.key, "return=minimal"),
    body: JSON.stringify({ row_count: submitted, coverage_start: args.start, coverage_end: args.end })
  });

  writeReceipt({
    mode: "write",
    at: acquiredAt,
    window: { start: args.start, end: args.end },
    manifest: { id: manifest.id, created, name: MANIFEST_NAME },
    planned,
    written,
    submitted,
    readback,
    withheld: EXCLUDED,
    storage_vs_capture:
      "these rows are database storage in Supabase `historical_macro_series` under the manifest above. The " +
      "captured-file route is a different artefact: the frame build's FRED CSV cache under " +
      "backtester/tmp/usdsession-macro-cache/ and the committed evidence bundles under " +
      "data/usd-layer1-backtester/h1-v1/. A row in one is not evidence of the other."
  });
}

main().catch((error) => {
  console.error(`macro storage import failed: ${error.stack || error.message || error}`);
  process.exitCode = 1;
});

module.exports = { SERIES, EXCLUDED, MANIFEST_NAME };


