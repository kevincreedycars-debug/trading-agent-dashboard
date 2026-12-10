"use strict";

/**
 * The broker CFD series for the DXY question (research only).
 *
 * Test 1 asks for official ICE cash DXY. That licence does not exist in this checkout, but the FTMO
 * terminal on this machine carries `DXY.cash`, which the broker describes as "Dollar Index, Spot CFD".
 * It is a different instrument: a broker CFD on the dollar index basket, with broker hours, broker
 * spreads and no official settlement print. So it is not substituted into test 1. It is measured,
 * labelled with its own name everywhere, and reported as a separate lane beside the blocked official one.
 *
 * The export in `backtester/scripts/export_ftmo_dxy_cash.py` already converted the terminal's server
 * clock to UTC and proved the offset against the UTC EUR/USD tape (UTC+2 winter, UTC+3 summer, US DST
 * dates). This module therefore reads UTC bars and never re-derives a timezone.
 */

const path = require("node:path");

const inputs = require("./inputs");
const outcomes = require("./outcomes");

/** Everything the panel and the artefact must say about the instrument, in one place. */
const INSTRUMENT = Object.freeze({
  id: "dxy_cash_broker_cfd",
  symbol: "DXY.cash",
  label: "DXY.cash (FTMO spot CFD)",
  provider: "FTMO Global Markets Ltd",
  provider_server: "FTMO-Server",
  terminal: "FTMO Global Markets MT5 Terminal",
  description: "Dollar Index, Spot CFD",
  kind: "broker_cfd",
  is_official_cash_dxy: false,
  quote_convention: "index points",
  digits: 3,
  usd_bullish_predicts: "UP",
  series_file: "backtester/tmp/ftmo_dxy_cash_h1.csv",
  exporter: "backtester/scripts/export_ftmo_dxy_cash.py",
  clock_rule:
    "the terminal stamps bars in server time; the exporter converts to UTC with the US daylight-saving " +
    "dates (UTC+2 outside, UTC+3 inside) and refuses to write unless the shift reproduces against the " +
    "UTC EUR/USD tape",
  what_it_is_not:
    "not the ICE cash index (no official settlement print, broker hours and broker spread) and not FRED " +
    "DTWEXBGS (a lagged broad trade-weighted index)",
  why_it_can_be_scored_here:
    "its hourly bars are quoted continuously across both 05:00 London endpoints, so the same " +
    "05:00-to-next-05:00 question can be put to a real, named, non-official instrument",
  why_it_cannot_replace_the_official_series:
    "a broker CFD's 05:00 print is one broker's quote rather than the licensed index, so a figure from it " +
    "cannot be reported as test 1's answer; the official lane stays blocked and this lane is labelled"
});

/**
 * The window this lane is declared to score.
 *
 * The instrument's own history begins on 2024-12-10: `D1` and `H1` both start there (server clock) and the
 * tick tape starts with them - a 10:00 probe on 2024-12-11 returns 1,967 two-sided `DXY.cash` ticks, while
 * probes on 2024-12-04, 2024-11-06, 2024-06, 2024-02, 2023 and 2022 return none
 * (`.local/tmp/dxy-scan/probe_dxy_boundary.py`, read-only).
 *
 * An earlier note in this project dated the tick start to 2025-01-08. That was the first *sampled* anchor at
 * which ticks appeared, not the start of the tape: the anchors either side were 2024-02 and 2025-01, a ten
 * month gap, and the instrument serves ticks from its first bar in between. The window is set to the tape's
 * own start so that no priced session is excluded on the strength of a sampling gap.
 *
 * The two endpoints are unchanged: a session is scored when its 05:00 London bar and the 05:00 London bar
 * that follows it both exist on the tape. Only the window is declared, and it is published with every figure.
 */
const SCORED_WINDOW = Object.freeze({
  first_session: "2024-12-10",
  boundary_source:
    ".local/tmp/dxy-scan/probe_dxy_boundary.py - the instrument's D1 and H1 history and its tick tape all " +
    "begin on 2024-12-10; a 2024-12-11 probe returns 1,967 two-sided ticks, probes at 2024-12-04 and earlier " +
    "return none",
  correction:
    "an earlier cycle reported the tick start as 2025-01-08; that was the first sampled anchor with ticks, " +
    "taken across a ten-month gap in the anchors, and the probes above supersede it",
  rule:
    "a session is scored when it starts on or after first_session and the tape prices both 05:00 London endpoints",
  what_is_excluded:
    "sessions before the instrument's first bar: the broker serves no bars and no ticks for them at all"
});

/**
 * Keep only the sessions inside the declared window, and say what was left out beside the count.
 *
 * @param {string[]} dates `YYYY-MM-DD` session dates.
 * @param {object} [window] the declared window.
 * @returns {{dates: string[], sessions_before_window: number, meta: object}}
 */
function scoredWindow(dates, window = SCORED_WINDOW) {
  const kept = dates.filter((date) => date >= window.first_session);
  const before = dates.length - kept.length;
  return {
    dates: kept,
    sessions_before_window: before,
    meta: {
      ...window,
      sessions_in_run: dates.length,
      sessions_in_window: kept.length,
      sessions_before_window: before
    }
  };
}

/**
 * Read the exported UTC tape.
 *
 * @param {string} [file] absolute path; defaults to the exported cache.
 * @returns {object|null} the same shape `inputs.readHourlySeries` returns, or null when absent.
 */
function loadSeries(file) {
  const absolute = file || path.join(inputs.REPO_ROOT, "backtester", "tmp", "ftmo_dxy_cash_h1.csv");
  return inputs.readHourlySeries(absolute);
}

/**
 * The two admissible ways to read "the price at the boundary", versioned so a figure can always be traced.
 *
 * `admissible` is the rule this module now applies by default: the close of the bar that *ends* at the
 * boundary, the last print a reader has when the boundary arrives.
 *
 * `as_published` is the read `run-v1` shipped (`inputs.priceAtHour`), which takes the close of the bar that
 * *opens* at the boundary and therefore completes an hour later. It is kept because sealed artefacts were
 * produced with it, and because a corrected figure should be reported beside the number it replaces.
 *
 * The tape is open-labelled. `lib/layer1_backtesting/h1_candidate_dxy_cash.js` establishes that against the
 * open-labelled OANDA EUR/USD H1 (same-shift log-return correlation -0.97, every other shift |r| < 0.02), so
 * the conversion from a bin boundary to a bar stamp is 1 hour, not 0.
 */
const READ_RULES = Object.freeze({
  admissible: Object.freeze({
    id: "close_of_the_bar_ending_at_the_boundary",
    shift_hours: 1,
    observable_at: "the boundary itself",
    why:
      "the tape stamps bars by opening instant, so the bar stamped boundary-1h closes at the boundary: it is the " +
      "last print a reader has when the cutoff arrives"
  }),
  as_published: Object.freeze({
    id: "close_of_the_bar_opening_at_the_boundary",
    shift_hours: 0,
    observable_at: "one hour after the boundary",
    why:
      "run-v1's inputs.priceAtHour returns the close of the bar stamped at the boundary, which only completes an " +
      "hour later; published for reproduction and to size the leak, not admissible at a decision instant"
  })
});

const HOUR_MS = 3600000;

function readRuleById(rule) {
  if (rule === undefined || rule === null) return READ_RULES.admissible;
  if (typeof rule === "object" && Number.isInteger(rule.shift_hours)) return rule;
  const named = READ_RULES[rule];
  if (!named) {
    throw new Error(`unknown read rule ${JSON.stringify(rule)}; use one of ${Object.keys(READ_RULES).join(", ")}`);
  }
  return named;
}

/** How far a chosen bar's close sits after the boundary it is used at, in hours (0 = admissible). */
function leakHours(barCloseUtc, boundaryIso) {
  if (!barCloseUtc || !boundaryIso) return null;
  const close = Date.parse(barCloseUtc);
  const boundary = Date.parse(boundaryIso);
  if (!Number.isFinite(close) || !Number.isFinite(boundary)) return null;
  return Math.round((close - boundary) / HOUR_MS);
}

/**
 * Price each session at both 05:00 London endpoints from the broker tape.
 *
 * By default both boundaries are read with `READ_RULES.admissible`: the close of the bar that ends at the
 * boundary. That makes the open of one session exactly the close of the one before it, so a chain of sessions
 * cannot hide a gap, and no value is read that was not printed by the cutoff.
 *
 * Passing `readRule: "as_published"` reproduces the run-v1 reading (one hour of lookahead) and is the only way
 * to obtain it. Every price record carries the rule it was read with, the bar it used, that bar's close
 * instant and `leak_hours`, so a caller never has to trust a description of the rule.
 *
 * A missing bar is reported as missing rather than borrowed from a neighbouring hour; the completed-bar walk
 * only moves backwards, and a borrowed print carries its `lag_minutes`.
 *
 * @param {object} options
 * @param {Array} options.sessions `{ date, cutoff_at_utc, endpoint_at_utc }`
 * @param {object} options.series the tape from `loadSeries`.
 * @param {object|string} [options.readRule] default `READ_RULES.admissible`; `"as_published"` for run-v1.
 * @param {number} [options.toleranceMinutes] how far before a boundary a completed bar may be taken (default 60).
 * @returns {object} `{ date: { open, close, move_pct, present, open_bar, close_bar, leak_hours, read_rule, reason } }`
 */
function buildSessionPrices({ sessions, series, readRule = READ_RULES.admissible, toleranceMinutes = 60 }) {
  const rule = readRuleById(readRule);
  const prices = {};
  for (const session of sessions) {
    if (!series) {
      prices[session.date] = {
        open: null,
        close: null,
        move_pct: null,
        present: false,
        read_rule: rule.id,
        leak_hours: null,
        reason: `${INSTRUMENT.symbol} is not exported in this checkout`
      };
      continue;
    }
    const read =
      rule.shift_hours === 1
        ? (instant) => inputs.priceAtCompletedBar(series, instant, toleranceMinutes)
        : (instant) => {
            // The run-v1 helper reports the bar's opening stamp only; its close is one hour later, and that
            // close is what `leak_hours` must measure, so it is derived here rather than left unknown.
            const result = inputs.priceAtHour(series, instant, toleranceMinutes);
            return {
              ...result,
              bar_close_utc: result.bar ? new Date(Date.parse(result.bar) + HOUR_MS).toISOString() : null
            };
          };
    const open = read(session.cutoff_at_utc);
    const close = read(session.endpoint_at_utc);
    const openLeak = leakHours(open.bar_close_utc, session.cutoff_at_utc);
    const closeLeak = leakHours(close.bar_close_utc, session.endpoint_at_utc);
    const leak = Math.max(openLeak === null ? 0 : openLeak, closeLeak === null ? 0 : closeLeak);
    if (!Number.isFinite(open.price) || !Number.isFinite(close.price)) {
      prices[session.date] = {
        open: open.price,
        close: close.price,
        move_pct: null,
        present: false,
        open_bar: open.bar || null,
        close_bar: close.bar || null,
        open_bar_close_utc: open.bar_close_utc || null,
        close_bar_close_utc: close.bar_close_utc || null,
        open_lag_minutes: open.lag_minutes === undefined ? null : open.lag_minutes,
        close_lag_minutes: close.lag_minutes === undefined ? null : close.lag_minutes,
        read_rule: rule.id,
        leak_hours: leak,
        reason: !Number.isFinite(open.price)
          ? `no opening bar: ${open.reason}`
          : `no closing bar: ${close.reason}`
      };
      continue;
    }
    prices[session.date] = {
      open: open.price,
      open_bar: open.bar,
      open_bar_close_utc: open.bar_close_utc || null,
      open_lag_minutes: open.lag_minutes === undefined ? null : open.lag_minutes,
      close: close.price,
      close_bar: close.bar,
      close_bar_close_utc: close.bar_close_utc || null,
      close_lag_minutes: close.lag_minutes === undefined ? null : close.lag_minutes,
      move_pct: outcomes.round(((close.price / open.price) - 1) * 100, 4),
      present: true,
      read_rule: rule.id,
      leak_hours: leak,
      reason: null
    };
  }
  return prices;
}

/**
 * Every price whose chosen bar closes after the boundary it is used at. Admissible reads return none; the
 * run-v1 read returns one per priced boundary. This is an assertion the caller can run, not a description.
 *
 * @param {object} prices the `buildSessionPrices` map.
 * @returns {{violations: number, sample: object[], admissible: boolean}}
 */
function assertNoLookahead(prices) {
  const violations = [];
  for (const [date, entry] of Object.entries(prices)) {
    if (!entry || entry.leak_hours === null || entry.leak_hours === undefined) continue;
    if (entry.leak_hours > 0) {
      violations.push({
        date,
        read_rule: entry.read_rule,
        open_bar_close_utc: entry.open_bar_close_utc || null,
        close_bar_close_utc: entry.close_bar_close_utc || null,
        leak_hours: entry.leak_hours
      });
    }
  }
  return { violations: violations.length, sample: violations.slice(0, 5), admissible: violations.length === 0 };
}

/**
 * Freeze the flat band for this instrument from development dates only.
 *
 * The rule is the one the four markets use (20th percentile of the absolute session move, three
 * decimals). It is measured on the development dates that actually have a price, and the sample size is
 * reported beside it so a thin band cannot pass for a well-measured one.
 *
 * @param {object} prices the `buildSessionPrices` map.
 * @param {string[]} developmentDates the dates declared as development.
 */
function freezeFlatBand(prices, developmentDates) {
  const magnitudes = developmentDates
    .map((date) => (prices[date] && prices[date].present ? Math.abs(prices[date].move_pct) : null))
    .filter((value) => Number.isFinite(value));
  return {
    flat_band_pct: magnitudes.length ? outcomes.round(outcomes.percentile(magnitudes, 20), 3) : null,
    sample: magnitudes.length,
    rule: "20th percentile of the absolute 05:00-to-05:00 move over development dates, rounded to 3 decimals"
  };
}

module.exports = {
  INSTRUMENT,
  SCORED_WINDOW,
  READ_RULES,
  scoredWindow,
  loadSeries,
  buildSessionPrices,
  assertNoLookahead,
  freezeFlatBand
};
