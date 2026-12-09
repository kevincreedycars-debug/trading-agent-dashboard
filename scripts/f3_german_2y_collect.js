#!/usr/bin/env node
/**
 * F3 German leg: collect, verify and measure — 2026-12-07.
 *
 * The owner approved Bundesbank's 2.0-year ZAR derived yield as the German source (decision D6) on
 * 2026-12-07. This script does the parts that must not be guessed:
 *
 *   1. fetch the approved series once, keep the bytes, record sha256 and the publisher's own header;
 *   2. compare every stored `de_2y_yield` row dated on or before 2026-04-30 against that fetch, so rows
 *      already in the warehouse are reused only when they are verified equal to the source;
 *   3. list the dates the source prints and the warehouse does not hold — the increment to write;
 *   4. join the leg onto the 521 requested session starts with the registered rule
 *      (`config/usd_l1_factor_rulebook_v1.json` -> age_profiles.bundesbank_daily: newest observation dated
 *      strictly before the session date, carried while at most five business days old) and count the gaps;
 *   5. stage the observations the engine module reads (`backtester/tmp/bundesbank-de-2y-observations.json`).
 *
 * It writes no warehouse row: the existing importer writes, fed the file this script saved, so the import
 * is exactly the bytes whose sha256 is recorded here.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { fetchAllRows } = require("../backtester/lib/historical_common");

const REPO = path.resolve(__dirname, "..");
const TMP = path.join(REPO, "backtester", "tmp");
const RAW_CSV = path.join(TMP, "f3-zar-journal-20261207.csv");
const PLAN_JSON = path.join(TMP, "f3-zar-collection-plan.json");
const STAGED = path.join(TMP, "bundesbank-de-2y-observations.json");

const SERIES_ID = "BBSIS.D.I.ZAR.ZI.EUR.S1311.B.A604.R02XX.R.A.A._Z._Z.A";
const API = `https://api.statistiken.bundesbank.de/rest/data/BBSIS/D.I.ZAR.ZI.EUR.S1311.B.A604.R02XX.R.A.A._Z._Z.A?format=csv&lang=en`;
const WARMUP_START = "2024-10-28";
const FIRST_SESSION = "2024-12-02";
const LAST_SESSION = "2026-11-30";
const STAGE_START = "2024-10-01";
const MAX_AGE_BUSINESS_DAYS = 5;

function businessDaysBetween(fromDate, toDate) {
  const from = Date.parse(`${fromDate}T00:00:00Z`);
  const to = Date.parse(`${toDate}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return 0;
  let days = 0;
  for (let ms = from + 86400000; ms <= to; ms += 86400000) {
    const day = new Date(ms).getUTCDay();
    if (day !== 0 && day !== 6) days += 1;
  }
  return days;
}

function sessionDates() {
  const dates = [];
  for (let ms = Date.parse(`${FIRST_SESSION}T00:00:00Z`); ms <= Date.parse(`${LAST_SESSION}T00:00:00Z`); ms += 86400000) {
    const day = new Date(ms).getUTCDay();
    if (day !== 0 && day !== 6) dates.push(new Date(ms).toISOString().slice(0, 10));
  }
  return dates;
}

/** Parse the Bundesbank CSV: metadata lines first, then one line per calendar day; "." means no value. */
function parseJournal(text) {
  const lines = String(text).replace(/^\uFEFF/, "").split(/\r?\n/);
  const header = {};
  const observations = [];
  for (const line of lines) {
    const lineMatch = line.match(/^"?(\d{4}-\d{2}-\d{2})"?,("?[^",]*"?)/);
    if (lineMatch) {
      const raw = lineMatch[2].replace(/"/g, "").trim();
      const value = raw === "" || raw === "." ? null : Number(raw);
      observations.push({ date: lineMatch[1], value: Number.isFinite(value) ? value : null, flag: raw === "." ? "No value available" : null });
      continue;
    }
    const meta = line.match(/^([^,]+),("?)([^",]*)\2(?:,|$)/);
    if (meta && meta[1] && !/^"/.test(line.slice(0, 1))) {
      header[meta[1].trim()] = meta[3].trim();
    }
  }
  return { header, observations };
}


async function fetchSource() {
  const fetchedAt = new Date().toISOString();
  const response = await fetch(API, { headers: { "user-agent": "trading-agent-data-gatherer/research" } });
  const buffer = Buffer.from(await response.arrayBuffer());
  if (response.status !== 200) throw new Error(`Bundesbank answered HTTP ${response.status}`);
  fs.writeFileSync(RAW_CSV, buffer);
  const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
  const parsed = parseJournal(buffer.toString("utf8"));
  const dated = parsed.observations.filter((entry) => entry.value !== null);
  return {
    url: API,
    fetched_at_utc: fetchedAt,
    http_status: response.status,
    bytes: buffer.length,
    sha256,
    header: parsed.header,
    observations: parsed.observations.length,
    dated_observations: dated.length,
    no_value_days: parsed.observations.length - dated.length,
    first_dated: dated[0] || null,
    last_dated: dated[dated.length - 1] || null,
    series: dated
  };
}

async function readStored() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not in the child environment");
  const rows = await fetchAllRows(url, key, "historical_macro_series", (target) => {
    target.searchParams.set("series_key", "eq.de_2y_yield");
    target.searchParams.set("select", "id,source_manifest_id,observation_date,value_numeric,vendor_symbol,revision_tag,metadata");
    target.searchParams.set("order", "observation_date.asc");
  });
  return rows;
}

/** Compare the stored ZAR rows against the fetch, date by date, inside the overlap the fetch can speak for. */
function compareStored(storedRows, series) {
  const sourceByDate = new Map(series.map((entry) => [entry.date, entry.value]));
  const storedByDate = new Map();
  const placeholderRows = [];
  for (const row of storedRows) {
    const day = String(row.observation_date || "").slice(0, 10);
    if (row.vendor_symbol === "DE2Y_PLACEHOLDER") {
      placeholderRows.push({ id: row.id, date: day, value: row.value_numeric, revision_tag: row.revision_tag, manifest: row.source_manifest_id, metadata: row.metadata });
      continue;
    }
    if (!storedByDate.has(day)) storedByDate.set(day, []);
    storedByDate.get(day).push(row);
  }

  const overlap = [...storedByDate.keys()].filter((day) => sourceByDate.has(day)).sort();
  const mismatches = [];
  const duplicates = [];
  for (const day of overlap) {
    const rows = storedByDate.get(day);
    if (rows.length > 1) duplicates.push({ date: day, rows: rows.length });
    for (const row of rows) {
      if (Number(row.value_numeric) !== Number(sourceByDate.get(day))) {
        mismatches.push({ date: day, stored: row.value_numeric, source: sourceByDate.get(day), id: row.id });
      }
    }
  }
  const storedNotInSource = [...storedByDate.keys()].filter((day) => !sourceByDate.has(day)).sort();
  const sourceNotStored = [...sourceByDate.keys()].filter((day) => !storedByDate.has(day)).sort();
  return {
    stored_symbols: [...new Set(storedRows.map((row) => row.vendor_symbol))].sort(),
    stored_rows: storedRows.length,
    stored_dates: storedByDate.size,
    compared_dates: overlap.length,
    mismatches: mismatches.length,
    mismatch_sample: mismatches.slice(0, 5),
    duplicate_dates: duplicates.length,
    duplicate_sample: duplicates.slice(0, 5),
    stored_dates_absent_from_source: storedNotInSource.length,
    stored_absent_sample: storedNotInSource.slice(0, 5),
    source_dates_not_stored: sourceNotStored.length,
    source_not_stored_in_range: sourceNotStored.filter((day) => day >= WARMUP_START && day <= LAST_SESSION),
    placeholder_rows: placeholderRows.length,
    placeholders: placeholderRows
  };
}

/** The registered join: newest observation dated strictly before the session, carried up to five business days. */
function coverage(sessionDays, series) {
  const dates = series.map((entry) => entry.date).sort();
  let withPrint = 0;
  let withinAge = 0;
  let stale = 0;
  let none = 0;
  const gaps = [];
  const staleness = {};
  for (const session of sessionDays) {
    let found = null;
    for (let index = dates.length - 1; index >= 0; index -= 1) {
      if (dates[index] < session) { found = dates[index]; break; }
    }
    if (!found) { none += 1; gaps.push({ session, reason: "no earlier observation" }); continue; }
    withPrint += 1;
    const age = businessDaysBetween(found, session);
    staleness[age] = (staleness[age] || 0) + 1;
    if (age <= MAX_AGE_BUSINESS_DAYS) withinAge += 1;
    else { stale += 1; gaps.push({ session, reason: `newest print ${found} is ${age} business days old` }); }
  }
  const warmupDays = series.filter((entry) => entry.date >= WARMUP_START && entry.date < FIRST_SESSION).length;
  return {
    sessions: sessionDays.length,
    first_session: sessionDays[0],
    last_session: sessionDays[sessionDays.length - 1],
    sessions_with_an_earlier_print: withPrint,
    sessions_usable_within_five_business_days: withinAge,
    sessions_expired_by_the_age_rule: stale,
    sessions_with_no_earlier_print: none,
    gaps_sample: gaps.slice(0, 10),
    gap_count: gaps.length,
    staleness_business_days_histogram: staleness,
    warmup_business_days_2024_10_28_to_2024_11_29: warmupDays,
    last_print_in_window: dates.filter((day) => day <= LAST_SESSION).slice(-1)[0] || null,
    values_present_on_2024_10_28_through_2026_11_30: series.filter((entry) => entry.date >= WARMUP_START && entry.date <= LAST_SESSION).length
  };
}

function titleOf(text) {
  const lines = String(text).replace(/^\uFEFF/, "").split(/\r?\n/);
  const second = lines[1] || "";
  const match = second.match(/^"[^"]*","([^"]*)"/);
  return match ? match[1].trim() : null;
}

(async () => {
  fs.mkdirSync(TMP, { recursive: true });
  const source = await fetchSource();
  const title = titleOf(fs.readFileSync(RAW_CSV, "utf8"));
  const storedRows = await readStored();
  const comparison = compareStored(storedRows, source.series);
  const sessionDays = sessionDates();
  const measured = coverage(sessionDays, source.series);

  const stagedSeries = source.series.filter((entry) => entry.date >= STAGE_START && entry.date <= LAST_SESSION);
  fs.writeFileSync(STAGED, JSON.stringify({
    series_id: SERIES_ID,
    units: "percent per annum",
    retrieved_at: source.fetched_at_utc,
    source_sha256: source.sha256,
    publisher_last_update: source.header["last update"] || null,
    convention: title,
    range: { start: STAGE_START, end: LAST_SESSION },
    observations: stagedSeries.map((entry) => ({ date: entry.date, value: entry.value }))
  }, null, 2));

  const plan = {
    collected_at: new Date().toISOString(),
    series_id: SERIES_ID,
    decision: "D6: approved by the owner on 2026-12-07",
    source: {
      url: source.url,
      http_status: source.http_status,
      bytes: source.bytes,
      sha256: source.sha256,
      fetched_at_utc: source.fetched_at_utc,
      title,
      header: source.header,
      observations: source.observations,
      dated_observations: source.dated_observations,
      no_value_days: source.no_value_days,
      first_dated: source.first_dated,
      last_dated: source.last_dated
    },
    stored_comparison: Object.assign({}, comparison, { placeholders: comparison.placeholders }),
    coverage: measured,
    staged_file: STAGED,
    staged_observations: stagedSeries.length
  };
  fs.writeFileSync(PLAN_JSON, JSON.stringify(plan, null, 2));

  console.log(JSON.stringify({
    source: {
      http_status: source.http_status,
      bytes: source.bytes,
      sha256: source.sha256,
      fetched_at_utc: source.fetched_at_utc,
      title,
      publisher_last_update: source.header["last update"] || null,
      unit: source.header.unit || null,
      decimals: source.header.Decimals || null,
      dated_observations: source.dated_observations,
      first_dated: source.first_dated,
      last_dated: source.last_dated
    },
    stored: {
      stored_rows: comparison.stored_rows,
      stored_dates: comparison.stored_dates,
      stored_symbols: comparison.stored_symbols,
      compared_dates: comparison.compared_dates,
      mismatches: comparison.mismatches,
      duplicate_dates: comparison.duplicate_dates,
      stored_dates_absent_from_source: comparison.stored_dates_absent_from_source,
      source_dates_not_stored: comparison.source_dates_not_stored,
      missing_in_warmup_and_window: comparison.source_not_stored_in_range.length,
      missing_first: comparison.source_not_stored_in_range.slice(0, 3),
      missing_last: comparison.source_not_stored_in_range.slice(-3),
      placeholder_rows: comparison.placeholder_rows
    },
    coverage: {
      sessions: measured.sessions,
      sessions_with_an_earlier_print: measured.sessions_with_an_earlier_print,
      sessions_usable_within_five_business_days: measured.sessions_usable_within_five_business_days,
      sessions_expired_by_the_age_rule: measured.sessions_expired_by_the_age_rule,
      sessions_with_no_earlier_print: measured.sessions_with_no_earlier_print,
      gap_count: measured.gap_count,
      warmup_business_days: measured.warmup_business_days_2024_10_28_to_2024_11_29,
      values_present_in_warmup_and_window: measured.values_present_on_2024_10_28_through_2026_11_30,
      staleness_histogram: measured.staleness_business_days_histogram
    },
    staged: { file: STAGED, observations: stagedSeries.length }
  }, null, 2));
})().catch((error) => {
  console.error("COLLECT FAIL", error.stack || error.message);
  process.exitCode = 1;
});
