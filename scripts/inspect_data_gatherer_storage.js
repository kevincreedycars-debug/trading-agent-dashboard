#!/usr/bin/env node
"use strict";

/**
 * Reconcile the Supabase warehouse against what this assignment requires, without copying a single
 * source value out of it.
 *
 *   node scripts/inspect_data_gatherer_storage.js            measure storage, write the committed snapshot
 *   node scripts/inspect_data_gatherer_storage.js --print    measure storage, print the summary only
 *   node scripts/inspect_data_gatherer_storage.js --check    offline: re-verify the committed snapshot
 *
 * The snapshot answers "what does the repository actually hold, per series key, per table" and nothing
 * else. It records counts, date ranges, distinct-date counts, units, vendor symbols, status enums, run
 * keys and package ids - never a price, a yield, a raw value or a payload. Every selected column is
 * checked against a deny-list first, so a schema change that adds a value column cannot make this
 * script publish it by accident.
 *
 * The output is a snapshot, not a readiness claim: a series that is stored is not a series that is
 * verified, point-in-time, or inside the requested window.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");

const identity = require("../lib/data_gatherer_identity");

const ROOT = path.resolve(__dirname, "..");
const SNAPSHOT_PATH = `${identity.ASSIGNMENT_DIR}/inventory/usd-25f-storage-snapshot.json`;
// A second snapshot records the same storage after the authorised version-4 collection. Keeping both
// files means "what was already stored" and "what the collection added" stay separate records rather
// than one overwritten measurement.
const AFTER_PATH = `${identity.ASSIGNMENT_DIR}/inventory/usd-25f-storage-after-v4.json`;
const WINDOW = Object.freeze({ start: identity.EXPECTED.period.start, end: identity.EXPECTED.period.end });

// A column whose name looks like a measurement never leaves the database through this script - unless
// the name is patently a status, a digest, an id or a clock ("value_status", "payload_sha256").
const MEASUREMENT_NAME = /(value|raw|payload|price|close|open|high|low|volume|actual|forecast|previous|surprise|weight|conviction|score)/i;
const NON_MEASUREMENT = /_(sha256|status|type|mode|tag|kind|id|key|symbol|name|version|count|at|date|utc|start|end|start_utc|release_date)$/i;

const PAGE = 1000;

// What each table is asked for. Every entry is an identity, a clock or a status column.
const TABLE_PLAN = Object.freeze({
  historical_macro_series: {
    identity: "series_key",
    columns: ["series_key", "observation_date", "unit", "vendor_symbol", "is_revised", "revision_tag"]
  },
  historical_price_series: {
    identity: "instrument_key",
    columns: ["instrument_key", "observation_date", "vendor_symbol", "is_adjusted", "adjustment_type"]
  },
  historical_economic_events: {
    identity: "country",
    columns: ["event_key", "event_date", "country", "currency", "importance", "revision_status"]
  },
  economic_events: { identity: "currency", columns: ["event_date", "currency", "impact", "source"] },
  historical_source_manifests: {
    identity: "manifest_name",
    columns: ["id", "manifest_name", "source_type", "vendor_name", "asset_scope", "coverage_start", "coverage_end", "frequency", "import_mode", "row_count", "created_at"]
  },
  historical_usd_market_snapshots: {
    identity: "snapshot_date",
    columns: ["snapshot_date", "snapshot_mode", "source_status", "collector_status", "created_at"]
  },
  data_gatherer_session_packages: {
    identity: "session_date",
    columns: [
      "session_date",
      "component_id",
      "package_version",
      "package_id",
      "content_sha256",
      "source_status",
      "input_completeness",
      "input_verification",
      "decision_status",
      "label_availability",
      "component_complete",
      "is_complete_dataset",
      "assignment_id",
      "assignment_version",
      "created_at"
    ]
  },
  data_gatherer_current_session_packages: {
    identity: "session_date",
    columns: ["session_date", "component_id", "package_version", "package_id", "content_sha256", "source_status", "input_verification", "assignment_id", "assignment_version"]
  },
  data_gatherer_source_observations: {
    identity: "observation_date",
    columns: [
      "observation_date",
      "component_id",
      "series_key",
      "value_status",
      "realtime_start",
      "realtime_end",
      "first_release_date",
      "release_at_utc",
      "clock_verified",
      "is_first_vintage",
      "is_revised",
      "revision_tag",
      "retrieved_at_utc",
      "payload_sha256"
    ]
  },
  data_gatherer_availability_evidence: {
    identity: "observation_date",
    columns: ["observation_date", "component_id", "evidence_kind", "realtime_start", "realtime_end", "release_at_utc", "clock_verified", "holiday_assertion", "evidence_sha256"]
  },
  data_gatherer_ingestion_runs: {
    identity: "run_key",
    columns: [
      "run_key",
      "assignment_id",
      "assignment_version",
      "component_id",
      "series_key",
      "source_vendor",
      "source_series_id",
      "retrieval_mode",
      "requested_start",
      "requested_end",
      "observation_start",
      "observation_end",
      "realtime_start",
      "realtime_end",
      "execution_id",
      "deployment_status",
      "retrieval_status",
      "observations_seen",
      "packages_built",
      "packages_written",
      "started_at",
      "completed_at"
    ]
  }
});

// Counted but not read: these tables either carry values or are out of this slice's scope.
const COUNTED_TABLES = Object.freeze([
  "historical_macro_series",
  "historical_price_series",
  "historical_economic_events",
  "economic_events",
  "historical_source_manifests",
  "historical_usd_market_snapshots",
  "historical_eur_market_snapshots",
  "historical_gold_market_snapshots",
  "historical_nq_market_snapshots",
  "historical_btc_market_snapshots",
  "market_snapshots",
  "data_gatherer_runs",
  "data_gatherer_ingestion_runs",
  "data_gatherer_session_packages",
  "data_gatherer_current_session_packages",
  "data_gatherer_source_observations",
  "data_gatherer_availability_evidence"
]);

function localSecret(name) {
  const script = path.join(ROOT, "scripts", "local-credentials", "get-secret.ps1");
  const result = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, "-Name", name], {
    encoding: "utf8"
  });
  if (result.status !== 0) return null;
  return result.stdout.trim() || null;
}

function secret(name) {
  return process.env[name] || localSecret(name);
}

function supabaseConfig() {
  const url = String(secret("SUPABASE_URL") || "").replace(/\/$/, "");
  const key = secret("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are both required to measure storage");
  return { url, key };
}

function projectHost(url) {
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

/** A REST client that never echoes the service key back into a message or a file. */
function client({ url, key, fetchImpl = fetch } = {}) {
  const headers = { apikey: key, Authorization: `Bearer ${key}` };
  async function request(pathname, extraHeaders) {
    const response = await fetchImpl(`${url}${pathname}`, { headers: { ...headers, ...extraHeaders } });
    const text = await response.text();
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      body = String(text).split(key).join("[REDACTED]").slice(0, 300);
    }
    return { status: response.status, body, contentRange: response.headers.get("content-range") };
  }
  return { request };
}

function countFromRange(contentRange) {
  const match = /\/(\d+)$/.exec(String(contentRange || ""));
  return match ? Number(match[1]) : null;
}

function sortedUnique(values) {
  return [...new Set(values.filter((value) => value !== null && value !== undefined))].sort();
}

function sha256Text(text) {
  return crypto.createHash("sha256").update(text).digest("hex");
}

/** Rejects any column whose name suggests a measurement before it is ever requested. */
function safeColumns(table, columns) {
  const refused = columns.filter((column) => MEASUREMENT_NAME.test(column) && !NON_MEASUREMENT.test(column));
  if (refused.length) {
    throw new Error(`${table} would be asked for a value-bearing column (${refused.join(", ")}); this snapshot may not carry one`);
  }
  return columns;
}

async function countTable(rest, name) {
  const probe = await rest.request(`/rest/v1/${name}?select=*&limit=1`, { Prefer: "count=exact" });
  if (probe.status !== 200 && probe.status !== 206) return { rows: null, status: probe.status };
  const rows = countFromRange(probe.contentRange);
  return { rows, status: probe.status };
}

/** Reads every page of a table's identity columns. Ordered, so a page boundary is reproducible. */
async function readAll(rest, name, columns, { identity: identityColumn } = {}) {
  const selected = safeColumns(name, columns);
  const order = selected.includes(identityColumn) && selected.includes("observation_date")
    ? `&order=${identityColumn}.asc,observation_date.asc`
    : selected.includes(identityColumn)
      ? `&order=${identityColumn}.asc`
      : "";
  const rows = [];
  for (let offset = 0; ; offset += PAGE) {
    const page = await rest.request(`/rest/v1/${name}?select=${selected.join(",")}&limit=${PAGE}&offset=${offset}${order}`);
    if (page.status !== 200 && page.status !== 206) {
      throw new Error(`reading ${name} failed with HTTP ${page.status}: ${JSON.stringify(page.body).slice(0, 200)}`);
    }
    if (!Array.isArray(page.body)) throw new Error(`reading ${name} returned ${JSON.stringify(page.body).slice(0, 200)}`);
    rows.push(...page.body);
    if (page.body.length < PAGE) break;
  }
  return rows;
}

const inWindow = (date) => typeof date === "string" && date >= WINDOW.start && date <= WINDOW.end;

/** Per identity value: how many rows, how many distinct dates, and how much of it lands in the window. */
function summariseByKey(rows, { key, dateField, extraFields = [] } = {}) {
  const groups = new Map();
  for (const row of rows) {
    const label = row[key] === undefined || row[key] === null ? "BLANK" : String(row[key]);
    let group = groups.get(label);
    if (!group) {
      group = { rows: 0, dates: new Set(), inside_window: 0, outside_window: 0, first: null, last: null, facets: {} };
      for (const field of extraFields) group.facets[field] = new Set();
      groups.set(label, group);
    }
    group.rows += 1;
    const date = row[dateField];
    if (date) {
      group.dates.add(date);
      if (!group.first || date < group.first) group.first = date;
      if (!group.last || date > group.last) group.last = date;
      if (inWindow(date)) group.inside_window += 1;
      else group.outside_window += 1;
    }
    for (const field of extraFields) {
      const value = row[field];
      if (value !== null && value !== undefined && value !== "") group.facets[field].add(String(value));
    }
  }
  const series = {};
  for (const label of [...groups.keys()].sort()) {
    const group = groups.get(label);
    const entry = {
      rows: group.rows,
      distinct_dates: group.dates.size,
      duplicate_dates: group.rows - group.dates.size,
      first: group.first,
      last: group.last,
      inside_window: group.inside_window,
      outside_window: group.outside_window
    };
    for (const field of extraFields) entry[field] = [...group.facets[field]].sort();
    series[label] = entry;
  }
  const dates = rows.map((row) => row[dateField]).filter(Boolean).sort();
  return {
    rows: rows.length,
    distinct_keys: Object.keys(series).length,
    first: dates[0] || null,
    last: dates[dates.length - 1] || null,
    inside_window: rows.filter((row) => inWindow(row[dateField])).length,
    outside_window: rows.filter((row) => !inWindow(row[dateField])).length,
    series
  };
}

/** One row per stored package version, plus the sets a reader needs to tell versions apart. */
function summarisePackages(rows, { identity: identityColumn }) {
  const byVersion = new Map();
  for (const row of rows) {
    const label = `${row.component_id || "BLANK"}@v${row.package_version === undefined ? "BLANK" : row.package_version}`;
    let group = byVersion.get(label);
    if (!group) {
      group = { label, component_id: row.component_id, package_version: row.package_version, rows: 0, sessions: new Set(), source_status: [], assignments: new Set() };
      byVersion.set(label, group);
    }
    group.rows += 1;
    if (row.session_date) group.sessions.add(row.session_date);
    if (row.source_status) group.source_status.push(row.source_status);
    if (row.assignment_id) group.assignments.add(`${row.assignment_id}@${row.assignment_version}`);
  }
  const versions = {};
  for (const label of [...byVersion.keys()].sort()) {
    const group = byVersion.get(label);
    versions[label] = {
      component_id: group.component_id,
      package_version: group.package_version,
      rows: group.rows,
      sessions: [...group.sessions].sort(),
      source_status: sortedUnique(group.source_status),
      assignments: [...group.assignments].sort()
    };
  }
  const sessions = sortedUnique(rows.map((row) => row.session_date));
  return {
    rows: rows.length,
    distinct_sessions: sessions.length,
    first_session: sessions[0] || null,
    last_session: sessions[sessions.length - 1] || null,
    versions,
    packages: rows
      .map((row) => ({
        session_date: row.session_date,
        package_version: row.package_version,
        package_id: row.package_id,
        content_sha256: row.content_sha256,
        input_verification: row.input_verification,
        label_availability: row.label_availability,
        is_complete_dataset: row.is_complete_dataset
      }))
      .sort((left, right) =>
        left.session_date === right.session_date
          ? (left.package_version || 0) - (right.package_version || 0)
          : left.session_date < right.session_date
            ? -1
            : 1
      ),
    identity_column: identityColumn
  };
}

/**
 * Measures storage and returns the snapshot body. `observed_at_utc` is deliberately kept outside
 * `content_sha256`: the digest answers "is this the same storage?", not "when was it looked at?".
 */
async function buildSnapshot({ fetchImpl = fetch, config, observedAtUtc = new Date().toISOString() } = {}) {
  const resolved = config || supabaseConfig();
  const rest = client({ url: resolved.url, key: resolved.key, fetchImpl });

  const tables = {};
  for (const name of COUNTED_TABLES) tables[name] = (await countTable(rest, name)).rows;

  const read = async (name, extraFields) => {
    const plan = TABLE_PLAN[name];
    return summariseByKey(await readAll(rest, name, plan.columns, plan), {
      key: plan.identity,
      dateField: plan.columns.includes("observation_date") ? "observation_date" : plan.columns.includes("event_date") ? "event_date" : plan.columns.includes("snapshot_date") ? "snapshot_date" : plan.columns.includes("session_date") ? "session_date" : null,
      extraFields
    });
  };

  const macro = await read("historical_macro_series", ["unit", "vendor_symbol", "revision_tag"]);
  const price = await read("historical_price_series", ["vendor_symbol", "adjustment_type"]);
  const events = await read("historical_economic_events", ["importance", "revision_status"]);
  const legacyEvents = await read("economic_events", ["impact", "source"]);
  const manifests = await read("historical_source_manifests", ["source_type", "asset_scope", "import_mode"]);
  const snapshots = await read("historical_usd_market_snapshots", ["source_status"]);
  const packages = summarisePackages(await readAll(rest, "data_gatherer_session_packages", TABLE_PLAN.data_gatherer_session_packages.columns), { identity: "session_date" });
  const current = summarisePackages(await readAll(rest, "data_gatherer_current_session_packages", TABLE_PLAN.data_gatherer_current_session_packages.columns), { identity: "session_date" });
  const observations = await read("data_gatherer_source_observations", ["component_id", "series_key", "value_status", "clock_verified", "is_first_vintage", "is_revised"]);
  const evidence = await read("data_gatherer_availability_evidence", ["component_id", "evidence_kind", "clock_verified"]);
  const ingestionRuns = await read("data_gatherer_ingestion_runs", ["component_id", "series_key", "retrieval_mode", "retrieval_status", "deployment_status"]);

  const body = {
    schema_version: "usd-25f-storage-snapshot-v1",
    title: "USD 25-factor backtest - storage reconciliation snapshot",
    assignment: {
      id: identity.EXPECTED.assignment_id,
      version: identity.EXPECTED.assignment_version,
      asset: identity.EXPECTED.asset,
      candidate: identity.EXPECTED.candidate,
      model: identity.EXPECTED.model
    },
    window: { start: WINDOW.start, end: WINDOW.end },
    storage: { project_host: projectHost(resolved.url), schema: "public", read_only: true },
    tables,
    macro_series: macro,
    price_series: price,
    events: { historical_economic_events: events, economic_events: legacyEvents },
    source_manifests: manifests,
    source_snapshots: { historical_usd_market_snapshots: snapshots },
    gatherer: {
      session_packages: packages,
      current_session_packages: current,
      source_observations: observations,
      availability_evidence: evidence,
      ingestion_runs: ingestionRuns
    },
    notes: [
      "Counts, keys, date ranges, status enums and digests only: no price, yield, raw value or payload was selected from any table.",
      "A stored series is not a verified series. Identity, clock, revision and publication timing are separate checks and none of them is recorded here.",
      "inside_window counts observation dates within the requested period; it is not a session count and not a readiness claim."
    ]
  };
  const contentText = JSON.stringify(body);
  return { body: { ...body, observed_at_utc: observedAtUtc, content_sha256: sha256Text(contentText) } };
}

/**
 * Offline invariants for a committed snapshot. Throws on the first inconsistency so a corrupted or
 * hand-edited snapshot can never be mistaken for a measurement.
 */
function checkSnapshot(snapshot) {
  const fail = (message) => {
    throw new Error(`storage snapshot is inconsistent: ${message}`);
  };
  if (!snapshot || typeof snapshot !== "object") fail("not an object");
  if (snapshot.schema_version !== "usd-25f-storage-snapshot-v1") fail(`unexpected schema_version ${snapshot.schema_version}`);

  const expected = { id: "assignment_id", version: "assignment_version", asset: "asset", candidate: "candidate", model: "model" };
  for (const [field, source] of Object.entries(expected)) {
    if (snapshot.assignment[field] !== identity.EXPECTED[source]) {
      fail(`assignment.${field} is ${snapshot.assignment[field]}, expected ${identity.EXPECTED[source]}`);
    }
  }
  if (snapshot.window.start !== WINDOW.start || snapshot.window.end !== WINDOW.end) {
    fail(`window is ${snapshot.window.start}..${snapshot.window.end}, expected ${WINDOW.start}..${WINDOW.end}`);
  }

  const { observed_at_utc: observedAt, content_sha256: digest, ...body } = snapshot;
  if (!/^\d{4}-\d{2}-\d{2}T/.test(String(observedAt || ""))) fail("observed_at_utc is not a timestamp");
  if (digest !== sha256Text(JSON.stringify(body))) fail("content_sha256 does not match the recorded body");

  const text = JSON.stringify(body);
  const leaked = ["\"value\"", "\"raw_value\"", "\"price\"", "\"payload\""].filter((needle) => text.includes(needle));
  if (leaked.length) fail(`value-bearing keys present (${leaked.join(", ")}); this snapshot may only carry counts and keys`);

  const nonNegative = (value, label) => {
    if (!(value === null || (Number.isInteger(value) && value >= 0))) fail(`${label} is ${JSON.stringify(value)}, expected a non-negative integer or null`);
  };
  for (const [name, rows] of Object.entries(snapshot.tables)) nonNegative(rows, `tables.${name}`);

  for (const section of ["macro_series", "price_series"]) {
    const measured = snapshot[section];
    nonNegative(measured.rows, `${section}.rows`);
    nonNegative(measured.distinct_keys, `${section}.distinct_keys`);
    if (measured.inside_window + measured.outside_window !== measured.rows) fail(`${section} inside/outside window do not sum to rows`);
    const summed = Object.values(measured.series).reduce((total, entry) => total + entry.rows, 0);
    if (summed !== measured.rows) fail(`${section} per-key rows (${summed}) do not sum to ${measured.rows}`);
    for (const [key, entry] of Object.entries(measured.series)) {
      if (entry.inside_window + entry.outside_window !== entry.rows) fail(`${section}.${key} inside/outside window do not sum to rows`);
      if (entry.duplicate_dates !== entry.rows - entry.distinct_dates) fail(`${section}.${key} duplicate_dates is inconsistent`);
    }
  }

  const counted = snapshot.tables.historical_macro_series;
  if (counted !== null && counted !== snapshot.macro_series.rows) {
    fail(`tables.historical_macro_series (${counted}) disagrees with the measured macro rows (${snapshot.macro_series.rows})`);
  }
  return snapshot;
}

function readCommittedSnapshot(file = SNAPSHOT_PATH) {
  if (!fs.existsSync(file)) throw new Error(`no committed snapshot at ${file}`);
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

/** The line a reader can quote without touching the rest of the file. */
function summaryLines(snapshot) {
  const { tables, macro_series: macro, price_series: price, gatherer } = snapshot;
  return [
    `macro series: ${macro.rows} rows, ${macro.distinct_keys} keys, ${macro.first}..${macro.last}, ${macro.inside_window} rows inside ${WINDOW.start}..${WINDOW.end}`,
    `price series: ${price.rows} rows, ${price.distinct_keys} keys, ${price.first}..${price.last}, ${price.inside_window} rows inside the window`,
    `session packages: ${gatherer.session_packages.rows} rows (${gatherer.session_packages.first_session}..${gatherer.session_packages.last_session}), source observations: ${gatherer.source_observations.rows} rows, availability evidence: ${gatherer.availability_evidence.rows} rows`,
    `table counts: ${Object.entries(tables).map(([name, rows]) => `${name}=${rows === null ? "?" : rows}`).join(" ")}`
  ];
}

async function main(argv = process.argv.slice(2)) {
  if (argv.includes("--check")) {
    const file = argv.includes("--after") ? AFTER_PATH : SNAPSHOT_PATH;
    const snapshot = checkSnapshot(readCommittedSnapshot(file));
    for (const line of summaryLines(snapshot)) console.log(line);
    console.log(`snapshot ok: ${snapshot.content_sha256} observed ${snapshot.observed_at_utc}`);
    return snapshot;
  }
  const { body } = await buildSnapshot();
  const snapshot = checkSnapshot(body);
  for (const line of summaryLines(snapshot)) console.log(line);
  if (argv.includes("--print")) {
    console.log(`snapshot measured but not written: ${snapshot.content_sha256}`);
    return snapshot;
  }
  fs.mkdirSync(path.dirname(SNAPSHOT_PATH), { recursive: true });
  fs.writeFileSync(SNAPSHOT_PATH, `${JSON.stringify(snapshot, null, 2)}\n`);
  console.log(`snapshot written: ${SNAPSHOT_PATH} (${snapshot.content_sha256})`);
  return snapshot;
}

module.exports = {
  AFTER_PATH,
  SNAPSHOT_PATH,
  WINDOW,
  TABLE_PLAN,
  COUNTED_TABLES,
  MEASUREMENT_NAME,
  NON_MEASUREMENT,
  buildSnapshot,
  checkSnapshot,
  readCommittedSnapshot,
  summaryLines,
  summariseByKey,
  summarisePackages,
  safeColumns,
  countFromRange,
  main
};

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
