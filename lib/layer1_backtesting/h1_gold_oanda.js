/**
 * Build the H1 `gold` evidence file from the owner-approved OANDA XAU/USD tape (amendment `H1-A03`).
 *
 * The question is narrow: for each published morning, does the venue print a 05:00 London bar on the
 * session date, and did it print five earlier 05:00 bars inside the amended lookback cap? A session with
 * six printed boundaries becomes one evidence record whose operand list is those six closes, oldest
 * first. A session with fewer is reported as missing with its reason and written nowhere: no neighbouring
 * hour is borrowed and no bar is interpolated.
 *
 * The transform is the one the supplied contract declares - five completed intervals, simple return in
 * percent - so the value compares the current boundary with the fifth-previous one. What the amendment
 * changes is the instrument (a broker quote, not the LBMA auction) and the grid (hourly candles, not
 * daily fixings). Both differences travel on every record.
 *
 * The observation instant is the close of the one-hour bar that ENDS at the cutoff: a bar that opens at
 * the cutoff only completes an hour later. That choice is what makes the input admissible at 05:00.
 *
 * Research only. It reads the cached tape and the committed window; it writes nothing.
 */
"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const inputs = require("../../backtester/lib/usd_layer1_backtester/inputs");
const { GOLD_AMENDMENT, amendContract } = require("./h1_source_amendments");

const WINDOW_PATH = "data/usd-layer1-inputs/window-v1.json";
const HOUR_MS = 3600000;
const INTERVALS = 5;

/** The vintage every record carries: the receipted download the value came from. */
const VINTAGE =
  `oanda-xauusd-h1 receipt 2026-12-05T16-44-37-234Z · sha256 ${GOLD_AMENDMENT.instrument.sha256}`;

function round(value, places = 6) {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

function addDays(date, days) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 24 * HOUR_MS).toISOString().slice(0, 10);
}

function sha256File(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

/** The close of the bar that ends at `boundaryIso`, or null when no bar covers that hour. */
function priceEndingAt(series, boundaryIso) {
  if (!series) return { price: null, bar: null, reason: "series not cached" };
  const boundary = Date.parse(boundaryIso);
  if (!Number.isFinite(boundary)) return { price: null, bar: null, reason: "unparseable boundary" };
  const bar = new Date(boundary - HOUR_MS).toISOString();
  const price = series.closes.get(bar);
  if (!Number.isFinite(price)) return { price: null, bar: null, reason: `no one-hour bar ends at ${boundaryIso}` };
  return { price, bar, close_at_utc: boundaryIso, reason: null };
}

/** The 05:00 London instant of a local calendar date, resolved from the calendar and not a fixed offset. */
function boundaryFor(date) {
  return inputs.sessionEndpoints(date).cutoff_at_utc;
}

function contract() {
  return amendContract("gold", GOLD_AMENDMENT.replaces);
}

/**
 * @param {object} options
 * @param {object[]} options.sessions window sessions: `{ date, cutoff_at_utc, endpoint_at_utc }`
 * @param {object} options.series the tape from `inputs.readHourlySeries`
 * @param {number} [options.maxLookbackDays] the amended cap, from `H1-A03`
 * @returns {{records: object[], report: object}}
 */
function buildGoldEvidence({ sessions, series, maxLookbackDays = GOLD_AMENDMENT.max_lookback_days }) {
  const declared = contract();
  const records = [];
  const excluded = [];
  const spans = [];

  for (const session of sessions) {
    const current = priceEndingAt(series, session.cutoff_at_utc);
    if (!Number.isFinite(current.price)) {
      excluded.push({ date: session.date, reason: "no_05:00_bar_on_session_date", detail: current.reason });
      continue;
    }
    const history = [];
    const gaps = [];
    for (let back = 1; back <= maxLookbackDays && history.length < INTERVALS; back += 1) {
      const date = addDays(session.date, -back);
      const boundary = boundaryFor(date);
      const candidate = priceEndingAt(series, boundary);
      if (!Number.isFinite(candidate.price)) {
        gaps.push(date);
        continue;
      }
      history.push({ price: candidate.price, boundary, date, days_back: back });
    }
    // Oldest first: the operand list reads left to right in time, so a reader can check the arithmetic.
    history.reverse();
    if (history.length < INTERVALS) {
      excluded.push({
        date: session.date,
        reason: "incomplete_five_intervals",
        detail: `${history.length} of ${INTERVALS} earlier 05:00 bars printed inside ${maxLookbackDays} calendar days`,
        closed_dates: gaps,
      });
      continue;
    }
    const oldest = history[0];
    const spanDays = (Date.parse(session.cutoff_at_utc) - Date.parse(oldest.boundary)) / 86400000;
    spans.push(spanDays);
    records.push({
      session_date: session.date,
      value: round((current.price / oldest.price - 1) * 100, 6),
      observed_at_utc: session.cutoff_at_utc,
      published_at_utc: session.cutoff_at_utc,
      received_at_utc: null,
      vintage: VINTAGE,
      original: true,
      source: declared.source,
      instrument: declared.instrument,
      transform: declared.transform,
      operands: history
        .map((entry) => ({
          value: entry.price,
          observed_at_utc: entry.boundary,
          published_at_utc: entry.boundary,
          vintage: VINTAGE,
        }))
        .concat([
          {
            value: current.price,
            observed_at_utc: session.cutoff_at_utc,
            published_at_utc: session.cutoff_at_utc,
            vintage: VINTAGE,
          },
        ]),
      sampling: {
        bar_minutes: 60,
        current_bar: "close of the bar ending at the 05:00 London cutoff",
        intervals: INTERVALS,
        operand_dates: history.map((entry) => entry.date).concat([session.date]),
        oldest_boundary_date: oldest.date,
        span_days: spanDays,
        closed_dates_skipped: gaps,
        skipped_venue_closures: gaps.length,
        source_kind: GOLD_AMENDMENT.instrument.kind,
        official_bullion_price: GOLD_AMENDMENT.instrument.is_official_bullion_price,
      },
    });
  }

  const byReason = excluded.reduce((acc, entry) => {
    acc[entry.reason] = (acc[entry.reason] || 0) + 1;
    return acc;
  }, {});
  const spanHistogram = spans.reduce((acc, days) => {
    const bucket = `${round(days, 2)}d`;
    acc[bucket] = (acc[bucket] || 0) + 1;
    return acc;
  }, {});

  return {
    records,
    report: {
      sessions: sessions.length,
      records: records.length,
      excluded: excluded.length,
      excluded_by_reason: byReason,
      span_days: spanHistogram,
      max_span_days: spans.length ? Math.max(...spans) : null,
      min_span_days: spans.length ? Math.min(...spans) : null,
      max_lookback_days: maxLookbackDays,
      intervals: INTERVALS,
      first_record: records[0] ? records[0].session_date : null,
      last_record: records.length ? records[records.length - 1].session_date : null,
      observed_equals_published: records.every(
        (record) => Date.parse(record.observed_at_utc) === Date.parse(record.published_at_utc)
      ),
      operands_complete: records.every((record) => record.operands.length === INTERVALS + 1),
      vintage: VINTAGE,
      excluded_sample: excluded.slice(0, 10),
    },
  };
}


/** The bundle the importer accepts, plus the provenance it must carry. */
function buildBundle({ root, series = null, maxLookbackDays, windowPath = WINDOW_PATH } = {}) {
  const tapeFile = path.join(root, GOLD_AMENDMENT.instrument.series_file);
  if (!fs.existsSync(tapeFile)) {
    throw new Error(
      `the ${GOLD_AMENDMENT.instrument.symbol} tape is not present: ${GOLD_AMENDMENT.instrument.series_file}`
    );
  }
  const digest = sha256File(tapeFile);
  if (digest !== GOLD_AMENDMENT.instrument.sha256) {
    throw new Error(
      `the ${GOLD_AMENDMENT.instrument.symbol} tape hashes to ${digest}, the receipted pin is ${GOLD_AMENDMENT.instrument.sha256}`
    );
  }
  const window = JSON.parse(fs.readFileSync(path.join(root, windowPath), "utf8"));
  const sessions = Array.isArray(window.sessions) ? window.sessions : [];
  if (!sessions.length) throw new Error(`${windowPath} carries no sessions`);
  const tape = series || inputs.readHourlySeries(tapeFile);
  const { records, report } = buildGoldEvidence({ sessions, series: tape, maxLookbackDays });
  const declared = contract();
  return {
    schema_version: "h1-evidence-v1",
    input: "gold",
    source: declared.source,
    instrument: declared.instrument,
    transform: declared.transform,
    amendment: {
      id: GOLD_AMENDMENT.id,
      version: GOLD_AMENDMENT.version,
      decided_on: GOLD_AMENDMENT.decided_on,
      preserves: GOLD_AMENDMENT.preserves,
      replaces: { ...GOLD_AMENDMENT.replaces },
      status: GOLD_AMENDMENT.status,
    },
    window: {
      file: windowPath,
      start: sessions[0].date,
      end: sessions[sessions.length - 1].date,
      sessions: sessions.length,
    },
    provenance: {
      ...GOLD_AMENDMENT.instrument,
      tape_sha256_verified: digest,
      bars: tape ? tape.bars : 0,
      first_bar_utc: tape ? tape.first : null,
      last_bar_utc: tape ? tape.last : null,
      clock_basis:
        "the value is the close of the one-hour bar that ends at the 05:00 London cutoff; observed and published are " +
        "that same instant, and received_at_utc is null because a retrospective download is not a receipt",
    },
    report,
    records,
  };
}

module.exports = {
  WINDOW_PATH,
  INTERVALS,
  VINTAGE,
  priceEndingAt,
  boundaryFor,
  buildGoldEvidence,
  buildBundle,
};

