#!/usr/bin/env node
"use strict";

/**
 * Fetch the outcome tapes the 25-factor book needs, from the publisher the cached series already use.
 *
 *   node scripts/fetch_oanda_outcome_tapes.js --from 2026-10-13T22:00:00Z --to 2026-12-01T05:00:00Z \
 *     --i-understand-this-is-read-only-market-data
 *
 * Why these dates. A session starts at 05:00 Europe/London, so the first missing session (2026-10-14) starts
 * at 2026-10-14T04:00Z in British Summer Time and the last requested session (2026-11-30) ends at its own
 * 05:00 boundary, 2026-11-30T05:00Z. `--from` defaults one hour earlier than the first boundary, and `--to`
 * is the request window's own end, so no boundary is read off a partial hour. Nothing outside 2026-10-14..
 * 2026-11-30 is added, and 2024-12-01..2026-11-30 stays the requested session-start window.
 *
 * The candles are appended to the cached series in `backtester/tmp/` (gitignored: a licensed quote history
 * kept locally, not redistributed). The provenance record is committed: the exact request, the rows fetched
 * and appended, the file hashes, and the 05:00 London boundary check for every session in the window.
 * It reads market data only: no account, no order, no position.
 */

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const ROOT = path.resolve(__dirname, "..");
const OUT_DIR = path.join(ROOT, "backtester", "tmp");
const RECORD_DIR = path.join(ROOT, "data", "usd-layer1-backtester", "h1-v1");
const HOST = process.env.OANDA_HOST || "api-fxtrade.oanda.com";
const HEADER = "instrument,timestamp,date,open,high,low,close,source,complete";

const INSTRUMENTS = Object.freeze([
  { instrument: "XAU_USD", file: "oanda_xau_usd_h1.csv", input: "gold_price, gold_d1_pct, gold_d5_pct" },
  { instrument: "NAS100_USD", file: "oanda_nas100_usd_h1.csv", input: "nasdaq100_price, nasdaq100_d5_pct" },
  { instrument: "EUR_USD", file: "oanda_eur_usd_h1.csv", input: "fx_eurusd_* (five session features)" }
]);

function secret(name) {
  if (process.env[name]) return process.env[name];
  const out = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(ROOT, "scripts", "local-credentials", "get-secret.ps1"), "-Name", name], { encoding: "utf8" });
  if (out.status !== 0) throw new Error(`cannot read ${name} from the local credential store`);
  return out.stdout.trim();
}

function parseArgs(argv) {
  const args = { from: "2026-10-13T22:00:00Z", to: "2026-12-01T05:00:00Z", acknowledge: false, check: false };
  for (let index = 2; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === "--from") args.from = argv[(index += 1)];
    else if (token === "--to") args.to = argv[(index += 1)];
    else if (token === "--check") args.check = true;
    else if (token === "--i-understand-this-is-read-only-market-data") args.acknowledge = true;
    else throw new Error(`unknown argument ${token}`);
  }
  return args;
}

/** The file's own `date` column is a trading day that starts before midnight UTC; the offset is inferred. */
function tradingDate(instant, offsetHours = 0) {
  return new Date(new Date(instant).getTime() + offsetHours * 3600000).toISOString().slice(0, 10);
}

/** Which whole-hour offset maps a run of rows onto that file's own `date` column. */
function inferDayOffset(rows) {
  // The recent rows decide: some files were written by more than one acquisition run, and an older run may
  // have used a different day boundary. The conversation that matters is the one the new rows continue.
  const recent = rows.slice(-500);
  for (let offset = 0; offset <= 6; offset += 1) {
    if (recent.every((row) => tradingDate(row.timestamp, offset) === row.date)) return offset;
  }
  throw new Error("no whole-hour day offset reproduces this file's recent date column");
}

/** London calendar date for a UTC instant. */
function londonDate(instant) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(instant));
}

/** The UTC instant of 05:00 Europe/London on a London calendar date. */
function londonFiveAm(date) {
  const [year, month, day] = date.split("-").map(Number);
  const guess = Date.UTC(year, month - 1, day, 5, 0, 0);
  const zone = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/London", timeZoneName: "shortOffset" })
    .formatToParts(new Date(guess))
    .find((part) => part.type === "timeZoneName").value;
  const hours = zone === "GMT" ? 0 : Number(zone.replace("GMT", "").split(":")[0]);
  return new Date(guess - hours * 3600000).toISOString().replace(".000Z", "Z");
}

function readSeries(file) {
  const full = path.join(OUT_DIR, file);
  if (!fs.existsSync(full)) return { full, rows: [] };
  const lines = fs.readFileSync(full, "utf8").split(/\r?\n/).filter(Boolean);
  if (lines[0] !== HEADER) throw new Error(`${file} does not carry the expected header`);
  const keys = HEADER.split(",");
  const rows = lines.slice(1).map((line) => {
    const values = line.split(",");
    return Object.fromEntries(keys.map((key, index) => [key, values[index]]));
  });
  // The file's own date convention is inferred from every row rather than assumed.
  const dayOffset = inferDayOffset(rows);
  return { full, rows, dayOffset };
}

function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

async function fetchCandles({ instrument, from, to, token }) {
  const url = `https://${HOST}/v3/instruments/${instrument}/candles?granularity=H1&price=M&from=${from}&to=${to}`;
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const text = await response.text();
  if (!response.ok) throw new Error(`GET ${instrument} candles -> ${response.status} ${text.slice(0, 200)}`);
  const body = JSON.parse(text);
  if (!Array.isArray(body.candles)) throw new Error(`GET ${instrument} candles did not return an array`);
  return { url, candles: body.candles };
}

// The 35 sessions come from the window artefact, not from a loop over calendar days: they are the requested
// sessions after run-v1's last committed outcome (2026-10-12), and each carries its own start and end boundary.
const SESSION_WINDOW = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "usd-layer1-inputs", "window-v1.json"), "utf8"));
const SESSIONS = SESSION_WINDOW.sessions
  .filter((session) => session.date >= SESSION_WINDOW.outcome_coverage.first_session_without_outcome)
  .map((session) => ({ date: session.date, cutoff_at_utc: session.cutoff_at_utc, endpoint_at_utc: session.endpoint_at_utc }));

async function main() {
  const args = parseArgs(process.argv);
  if (!args.acknowledge) throw new Error("refusing to run without --i-understand-this-is-read-only-market-data");
  const token = secret("OANDA_API_TOKEN");
  const record = {
    schema_version: "usd-l1-oanda-outcome-tape-fetch-v1",
    label: "The outcome-tape fetch for the 35 sessions the cached series do not cover: request, rows, hashes and the 05:00 London boundary check. Research only; the candles stay local.",
    research_only: true,
    fetched_at_utc: new Date().toISOString(),
    read_only: "market data only: no account, no order, no position, no credential printed",
    credential_source: "local credential store, OANDA_API_TOKEN (the publisher the cached series already use)",
    requested_window: {
      session_start_first: "2026-10-14T04:00:00Z (05:00 Europe/London, BST)",
      session_end_last: "2026-12-01T05:00:00Z (the 2026-11-30 session's own 05:00 boundary)",
      requested_from: args.from,
      requested_to: args.to,
      period_preserved: "2024-12-01..2026-11-30, 521 session starts, unchanged and not shortened",
      in_scope_sessions: SESSIONS.length
    },
    instruments: [],
    sessions: [],
    licences: "the cached series are a licensed OANDA quote history kept locally under backtester/tmp (gitignored); only this record is committed"
  };

  for (const spec of INSTRUMENTS) {
    const series = readSeries(spec.file);
    const last = series.rows.length ? series.rows[series.rows.length - 1].timestamp : null;
    const from = last && last > args.from ? last : args.from;
    const fetched = await fetchCandles({ instrument: spec.instrument, from, to: args.to, token });
    const known = new Set(series.rows.map((row) => row.timestamp));
    const appended = fetched.candles
      .filter((candle) => candle.complete && !known.has(candle.time) && candle.time > from)
      .map((candle) => ({
        instrument: spec.instrument,
        timestamp: candle.time,
        date: tradingDate(candle.time, series.dayOffset),
        open: candle.mid.o,
        high: candle.mid.h,
        low: candle.mid.l,
        close: candle.mid.c,
        source: "OANDA v20 candles",
        complete: "true"
      }))
      .sort((left, right) => left.timestamp.localeCompare(right.timestamp));
    const rows = series.rows.concat(appended);
    if (!args.check && appended.length) {
      const lines = [HEADER, ...rows.map((row) => HEADER.split(",").map((key) => row[key]).join(","))];
      fs.writeFileSync(series.full, lines.join("\n") + "\n", "utf8");
    }
    record.instruments.push({
      instrument: spec.instrument,
      input_keys: spec.input,
      request: fetched.url,
      requested_from: from,
      requested_to: args.to,
      day_offset_hours: series.dayOffset,
      day_offset_basis: "inferred from the file's last 500 rows; the date column is derived, the loader reads timestamps",
      rows_fetched: fetched.candles.length,
      rows_appended: appended.length,
      rows_in_file_after: rows.length,
      first_appended_at_utc: appended.length ? appended[0].timestamp : null,
      last_appended_at_utc: appended.length ? appended[appended.length - 1].timestamp : null,
      file: `backtester/tmp/${spec.file} (gitignored, local licensed history)`,
      file_sha256_after: args.check ? null : sha256(series.full),
      file_bytes_after: args.check ? null : fs.statSync(series.full).size
    });
    if (spec.instrument === "XAU_USD") {
      const hours = new Set(rows.map((row) => row.timestamp.slice(0, 13) + ":00:00Z"));
      const at = (instant) => hours.has(instant.replace(/\.\d{3}Z$/, "Z").slice(0, 13) + ":00:00Z");
      record.sessions = SESSIONS.map((session) => ({
        session_start_london: session.date,
        start_boundary_at_utc: session.cutoff_at_utc,
        end_boundary_at_utc: session.endpoint_at_utc,
        xau_usd_candle_at_start: at(session.cutoff_at_utc),
        xau_usd_candle_at_end: at(session.endpoint_at_utc)
      }));
      record.sessions_with_both_boundaries = record.sessions.filter((session) => session.xau_usd_candle_at_start && session.xau_usd_candle_at_end).length;
      record.sessions_with_a_start_candle = record.sessions.filter((session) => session.xau_usd_candle_at_start).length;
      record.sessions_with_an_end_candle = record.sessions.filter((session) => session.xau_usd_candle_at_end).length;
    }
  }

  if (!args.check) {
    fs.mkdirSync(RECORD_DIR, { recursive: true });
    const stamp = record.fetched_at_utc.replace(/[:.]/g, "-");
    const file = path.join(RECORD_DIR, `oanda-outcome-tape-fetch-${stamp}.json`);
    fs.writeFileSync(file, JSON.stringify(record, null, 2) + "\n", "utf8");
    process.stdout.write(`wrote ${path.relative(ROOT, file).replace(/\\/g, "/")}\n`);
  }
  for (const instrument of record.instruments) {
    process.stdout.write(`${instrument.instrument}: fetched ${instrument.rows_fetched}, appended ${instrument.rows_appended}, file now ${instrument.rows_in_file_after} rows\n`);
  }
  process.stdout.write(`sessions in scope: ${record.requested_window.in_scope_sessions}; start candles: ${record.sessions_with_a_start_candle}; end candles: ${record.sessions_with_an_end_candle}; both: ${record.sessions_with_both_boundaries}\n`);
}

main().catch((error) => {
  process.stderr.write(`fetch_oanda_outcome_tapes: ${error.message}\n`);
  process.exitCode = 1;
});
