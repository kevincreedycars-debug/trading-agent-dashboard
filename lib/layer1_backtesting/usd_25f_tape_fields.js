"use strict";

/**
 * The 25-factor book's hourly-tape, H.10-memo and VIX-lookback fields, computed from sealed dataset version 11
 * bundles under the accepted definitions. Research only: no rule is approved and no factor is ready.
 *
 * Every number here is an accepted answer, not a fitted one:
 *
 *   - MD-4 (`declare_windowed_transform`, accepted): the RG-4 gate field `fx_eurusd_volatility_ratio_60s` is the
 *     standard deviation of the last 60 one-hour log returns (x 100) divided by the standard deviation of the last
 *     120, both windows ending at the bar in hand at the 05:00 Europe/London cutoff, 121 hourly closes of depth.
 *     The entry DQ-20 filed (IA-RG4-1) names the windows and the 1.0 floor but not the standard-deviation
 *     convention; the coordinator froze the sample (n-1) convention at DQ-20 and that freeze stands. Verified
 *     against the sealed tape on 2026-12-26: at 120 returns the sample figure is 1.0042x the population one, and
 *     because the 60-return numerator carries 1.0084x while the 120-return denominator carries 1.0042x, the ratio
 *     runs 1.0042x the population ratio. So the sample convention opens the gate on 205 mornings against 203
 *     under the population convention - it is the marginally LOOSER of the two at a floor of 1.0, not the
 *     stricter, and the earlier note that said otherwise is corrected here. The two mornings it opens are
 *     2026-03-09 and 2026-11-19. The ratio is rounded to six decimals so floating point noise cannot move a
 *     morning across the floor.
 *     The depth is 121 closes for 120 returns (`VOLATILITY_CLOSES`). Until 2026-12-26 this module took 120
 *     closes and so formed 119 returns, which is the off-by-one the MD-4 verification found and corrected: the
 *     accepted reading is `sigma(60) / sigma(120) of hourly log returns in percent ... undefined when sigma(120)
 *     is zero or either window is short` (bindings record B1 rg4_reading). With the depth corrected the ratio
 *     changes on all 517 defined mornings and no morning's gate verdict changes.
 *   - MD-5 (`declare_in_versioned_rulebook`, accepted): the overnight window is 21:00 Europe/London on the day
 *     before the session to the 05:00 Europe/London cutoff - eight hours, the bars that close inside it. Position
 *     = (C[t] - low) / (high - low) to 4 dp with C[t] the close of the boundary bar; pips = (high - low) / 0.0001
 *     to 1 dp. RG-3's 10-pip floor and 0.70 / 0.30 thresholds come from `rule_wiring`, not restated here.
 *     `recovered_inputs.js` still declares a 12-hour window and the 1.25 / 0.8 regime ratios; nothing here reads
 *     that module and neither number is used (DQ20-F1, DQ20-F3, PR-1, PR-2).
 *   - MD-2 (`eurusd_usdjpy_1s`, accepted): session momentum averages two one-session mirrors, EUR/USD (inverted)
 *     and USD/JPY (direct); the return is the cut-off close against the previous session's cut-off close.
 *   - The H.10 memo rows `usdjpy_d1_pct` and `usdchf_d1_pct` are carried as the DQ-19 bundles computed them and
 *     are aged from their print date under the rulebook's declared `fred_daily` profile (PR-3 stays open).
 *   - A VIX lookback print is used only where the sealed package marks `used_as_operand` true: four of the five.
 *     The 2024-11-28 row is a US market holiday and is carried and not used, so 2024-12-06 keeps `vix_d5_chg`
 *     absent.
 *
 * A bar that closes after the cutoff is never read, a missing bar is a missing value, and every computed field
 * carries the age of the observation it came from.
 */

const ruleWiring = require("../../backtester/lib/usd_layer1_backtester/rule_wiring");

const HOUR_MS = 3600000;
/** `recovered_inputs.js#MAX_BAR_AGE_MINUTES`: the bar in hand must close within 60 minutes of the cutoff. */
const BAR_MAX_AGE_MINUTES = 60;
/** MD-5: 21:00 Europe/London the day before, to the 05:00 Europe/London cutoff. */
const OVERNIGHT_WINDOW_HOURS = 8;
/** MD-4: 120 one-hour log returns, the last 60 of them the numerator. One more close than returns. */
const VOLATILITY_BARS = 120;
/** The closes 120 one-hour log returns need: 121. A window of 120 bars forms 119 returns, which is short. */
const VOLATILITY_CLOSES = VOLATILITY_BARS + 1;
const RATIO_SHORT_BARS = 60;
const RATIO_ROUNDING = 6;

const TAPE_INPUTS = Object.freeze(["eurusd_h1_tape", "usdjpy_h1_tape"]);
const SERIES_INPUTS = Object.freeze(["usdjpy_d1_pct", "usdchf_d1_pct"]);
const LOOKBACK_INPUT = "vix_lookback_prints";

/**
 * The two already-sealed bundles that are held market evidence: the OANDA XAU/USD one-hour tape (`gold`) and the
 * Nasdaq official QQQ close (`qqq`). Each record carries six boundary levels in `operands` and the five-session
 * simple return in `value`; `gold_price`, `gold_d1_pct`, `nasdaq100_price` and `nasdaq100_d5_pct` are read off
 * those same records. Nothing is recomputed from outside the seal and no value is invented where a record is
 * missing.
 */
const GOLD_INPUT = "gold";
const QQQ_INPUT = "qqq";
const PROXY_INPUTS = Object.freeze([GOLD_INPUT, QQQ_INPUT]);

/** Which field of the declared vocabulary each carried operand supplies, for the two held proxy bundles. */
const PROXY_FIELDS = Object.freeze({
  [GOLD_INPUT]: Object.freeze({ d5: "gold_d5_pct", d1: "gold_d1_pct", price: "gold_price" }),
  [QQQ_INPUT]: Object.freeze({ d5: "nasdaq100_d5_pct", price: "nasdaq100_price" })
});

/**
 * The two fields the labelled equity leg supplies, whichever sealed input carries them.
 *
 * The declared vocabulary names `nasdaq100_price` and `nasdaq100_d5_pct` and the frozen rulebook's row
 * `live.f10-equity-versus-usd` reads them; which instrument stands behind them is a matter of the binding declared on
 * the face of the dataset version, not of this table. Version 11 reads them off the `qqq` bundle; a later version
 * may bind another sealed input to the same two fields, and the arithmetic here is identical either way.
 */
const EQUITY_PROXY_FIELDS = PROXY_FIELDS[QQQ_INPUT];

/** One row per field the tapes supply, with the definition it is computed under. */
const TAPE_MAPPINGS = Object.freeze([
  Object.freeze({ input: "eurusd_h1_tape", field: "fx_eurusd_momentum_1s_pct", how: "cut-off close against the previous session's cut-off close, simple return in percent", decision: "MD-2 session momentum, EUR/USD mirror (USD inverted)" }),
  Object.freeze({ input: "eurusd_h1_tape", field: "fx_eurusd_momentum_5s_pct", how: "cut-off close against the cut-off close five sessions earlier, simple return in percent", decision: "the momentum row's own five-session lookback beside the one-session change" }),
  Object.freeze({ input: "eurusd_h1_tape", field: "fx_eurusd_volatility_120h_pct", how: "sample standard deviation of the last 120 one-hour log returns x 100, ending at the cut-off bar", decision: "the volatility row's own measure, the denominator of the RG-4 ratio" }),
  Object.freeze({ input: "eurusd_h1_tape", field: "fx_eurusd_volatility_ratio_60s", how: "sample standard deviation of the last 60 one-hour log returns x 100 over the same figure for the last 120, rounded to 6 dp", decision: "MD-4 and DQ-20 IA-RG4-1; RG-4 opens at 1.0; the sample (n-1) convention is the coordinator's freeze" }),
  Object.freeze({ input: "eurusd_h1_tape", field: "fx_overnight_range_pips", how: "(max high - min low) / 0.0001 over the bars closing in (cutoff - 8 h, cutoff], rounded to 0.1 pip", decision: "MD-5 and DQ-20 IA-RG3-1; RG-3's 10-pip floor makes a narrower range undefined" }),
  Object.freeze({ input: "eurusd_h1_tape", field: "fx_overnight_range_position", how: "(close of the boundary bar - min low) / (max high - min low) over the same bars, rounded to 4 dp", decision: "MD-5 and DQ-20 IA-RG3-1; RG-3 votes at 0.70 / 0.30" }),
  Object.freeze({ input: "usdjpy_h1_tape", field: "fx_usdjpy_momentum_1s_pct", how: "cut-off close against the previous session's cut-off close, simple return in percent", decision: "MD-2 session momentum, USD/JPY mirror (USD direct)" })
]);

function finite(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function round(value, decimals) {
  if (!Number.isFinite(value)) return null;
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/** The bars of one sealed tape package, keyed by their opening hour. */
function barsOf(entry) {
  const bars = [];
  for (const record of (entry && entry.records) || []) {
    const openMs = Date.parse(record && record.open_utc);
    if (!Number.isFinite(openMs)) continue;
    const bar = { openMs, closeMs: openMs + HOUR_MS, high: finite(record.high), low: finite(record.low), close: finite(record.close) };
    if (bar.close === null || bar.high === null || bar.low === null) continue;
    bars.push(bar);
  }
  bars.sort((left, right) => left.openMs - right.openMs);
  return bars;
}

/** The last bar that closes at or before `cutoffMs` and no more than the tolerance older, or null. */
function closeAtOrBefore(bars, cutoffMs, maxAgeMinutes = BAR_MAX_AGE_MINUTES) {
  let found = null;
  for (const bar of bars) {
    if (bar.closeMs > cutoffMs) break;
    found = bar;
  }
  if (!found) return null;
  return cutoffMs - found.closeMs <= maxAgeMinutes * 60000 ? found : null;
}

/** Bars closing inside `(fromMs, toMs]`. */
function barsClosedBetween(bars, fromMs, toMs) {
  return bars.filter((bar) => bar.closeMs > fromMs && bar.closeMs <= toMs);
}

/** Sample (n-1) standard deviation, the convention the coordinator froze for MD-4. */
function stdev(values) {
  if (!Array.isArray(values) || values.length < 2) return null;
  const mean = values.reduce((total, value) => total + value, 0) / values.length;
  const variance = values.reduce((total, value) => total + (value - mean) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance);
}

/** One-hour log returns x 100 between consecutive closes. */
function logReturns(bars) {
  const returns = [];
  for (let index = 1; index < bars.length; index += 1) {
    const previous = bars[index - 1].close;
    const current = bars[index].close;
    if (previous > 0 && current > 0) returns.push(Math.log(current / previous) * 100);
  }
  return returns;
}


/**
 * The EUR/USD tape fields for every session, under MD-4, MD-5 and MD-2.
 *
 * @param {object} options
 * @param {object[]} options.bars the sealed tape bars, in session order
 * @param {string[]} options.dates the sessions the dataset windows, sorted
 * @param {Function} options.cutoffOf `date -> cutoff instant as an ISO string`
 * @param {Function} options.put `(session, field, value, observedDate, ageDays)`
 * @returns {object} per-field session counts and the measurements that say how the windows behaved
 */
function eurusdTapeFields({ bars, dates, cutoffOf, put }) {
  const counts = { momentum_1s: 0, momentum_5s: 0, volatility_120h: 0, volatility_ratio: 0, overnight_pips: 0, overnight_position: 0 };
  const gate = { open: 0, closed: 0, undefined: 0 };
  const overnightBars = { min: null, max: null, below_floor: 0 };
  const prices = [];
  const missingCutoffBar = [];
  let lookaheadViolations = 0;
  for (let index = 0; index < dates.length; index += 1) {
    const date = dates[index];
    const cutoffMs = Date.parse(cutoffOf(date));
    const cutoffBar = closeAtOrBefore(bars, cutoffMs);
    if (cutoffBar && cutoffBar.closeMs > cutoffMs) lookaheadViolations += 1;
    const price = cutoffBar ? cutoffBar.close : null;
    prices.push(price);
    if (price === null) missingCutoffBar.push(date);
    const prior = (sessions) => (index - sessions >= 0 ? prices[index - sessions] : null);
    const pct = (from, to) => (Number.isFinite(from) && Number.isFinite(to) && from > 0 ? round((to / from - 1) * 100, 4) : null);
    const momentum1 = pct(prior(1), price);
    if (momentum1 !== null) {
      put(date, "fx_eurusd_momentum_1s_pct", momentum1, date, 0);
      counts.momentum_1s += 1;
    }
    const momentum5 = pct(prior(5), price);
    if (momentum5 !== null) {
      put(date, "fx_eurusd_momentum_5s_pct", momentum5, date, 0);
      counts.momentum_5s += 1;
    }
    const window = barsClosedBetween(bars, Number.NEGATIVE_INFINITY, cutoffMs).slice(-VOLATILITY_CLOSES);
    if (window.length === VOLATILITY_CLOSES && cutoffBar && window[window.length - 1].closeMs === cutoffBar.closeMs) {
      const returns = logReturns(window);
      const volatility = round(stdev(returns), 4);
      if (volatility !== null) {
        put(date, "fx_eurusd_volatility_120h_pct", volatility, date, 0);
        counts.volatility_120h += 1;
      }
      const short = stdev(returns.slice(-RATIO_SHORT_BARS));
      const ratio = short !== null && volatility !== null && volatility > 0 ? round(short / stdev(returns), RATIO_ROUNDING) : null;
      if (ratio !== null) {
        put(date, "fx_eurusd_volatility_ratio_60s", ratio, date, 0);
        counts.volatility_ratio += 1;
        if (ratio >= ruleWiring.VOLATILITY_FLOOR) gate.open += 1;
        else gate.closed += 1;
      } else {
        gate.undefined += 1;
      }
    } else {
      gate.undefined += 1;
    }
    const overnight = barsClosedBetween(bars, cutoffMs - OVERNIGHT_WINDOW_HOURS * HOUR_MS, cutoffMs);
    const fresh = overnight.length > 0 && cutoffMs - overnight[overnight.length - 1].closeMs <= BAR_MAX_AGE_MINUTES * 60000;
    overnightBars.min = overnightBars.min === null ? overnight.length : Math.min(overnightBars.min, overnight.length);
    overnightBars.max = overnightBars.max === null ? overnight.length : Math.max(overnightBars.max, overnight.length);
    if (overnight.length && fresh) {
      const high = Math.max(...overnight.map((bar) => bar.high));
      const low = Math.min(...overnight.map((bar) => bar.low));
      if (high > low) {
        const boundary = overnight[overnight.length - 1].close;
        const position = round((boundary - low) / (high - low), 4);
        const pips = round((high - low) / 0.0001, 1);
        put(date, "fx_overnight_range_position", position, date, 0);
        put(date, "fx_overnight_range_pips", pips, date, 0);
        counts.overnight_position += 1;
        counts.overnight_pips += 1;
        if (pips < ruleWiring.MIN_RANGE_PIPS) overnightBars.below_floor += 1;
      }
    }
  }
  return { counts, gate, overnightBars, missingCutoffBar, lookaheadViolations };
}

/** The USD/JPY one-session mirror, the second leg MD-2 requires. */
function usdjpyTapeFields({ bars, dates, cutoffOf, put }) {
  let count = 0;
  const prices = [];
  let lookaheadViolations = 0;
  for (let index = 0; index < dates.length; index += 1) {
    const date = dates[index];
    const cutoffMs = Date.parse(cutoffOf(date));
    const cutoffBar = closeAtOrBefore(bars, cutoffMs);
    if (cutoffBar && cutoffBar.closeMs > cutoffMs) lookaheadViolations += 1;
    const price = cutoffBar ? cutoffBar.close : null;
    prices.push(price);
    const previous = index - 1 >= 0 ? prices[index - 1] : null;
    if (Number.isFinite(price) && Number.isFinite(previous) && previous > 0) {
      put(date, "fx_usdjpy_momentum_1s_pct", round((price / previous - 1) * 100, 4), date, 0);
      count += 1;
    }
  }
  return { count, lookaheadViolations };
}


/**
 * The two H.10 memo-row fields, read as the DQ-19 bundles carry them.
 *
 * @param {object} options
 * @param {object} options.entry the sealed package
 * @param {string} options.field the field name the package declares
 * @param {Function} options.put `(session, field, value, observedDate, ageDays)`
 * @param {Function} options.ageDays `(printDate, sessionDate) -> business days`
 */
function seriesFields({ entry, field, put, ageDays }) {
  let count = 0;
  let missingPrintDate = 0;
  for (const record of (entry && entry.records) || []) {
    const value = finite(record && record.value);
    const session = record && record.session_date;
    if (value === null || typeof session !== "string") continue;
    const printDate = typeof record.print_date === "string"
      ? record.print_date
      : typeof record.observed_at_utc === "string" ? record.observed_at_utc.slice(0, 10) : null;
    if (!printDate) {
      missingPrintDate += 1;
      continue;
    }
    if (!put(session, field, value, printDate, ageDays(printDate, session))) continue;
    count += 1;
  }
  return { count, missingPrintDate };
}

/**
 * The first five `vix_d5_chg` values, read from the sealed lookback prints.
 *
 * Only a print the package marks `used_as_operand` true is used: the 2024-11-28 row is a US market holiday and is
 * carried and not used, so its session keeps the field absent (S-11).
 *
 * @param {object} options
 * @param {object} options.entry the sealed lookback package
 * @param {string[]} options.dates the sessions the dataset windows, sorted
 * @param {Function} options.levelOf `date -> the session's sealed VIX close, or null`
 * @param {Function} options.put `(session, field, value, observedDate, ageDays)`
 */
function lookbackFields({ entry, dates, levelOf, put }) {
  const prints = new Map();
  for (const record of (entry && entry.records) || []) {
    if (!record || typeof record.session_date !== "string") continue;
    prints.set(record.session_date, record);
  }
  let used = 0;
  const notUsed = [];
  for (let index = 0; index < Math.min(5, dates.length); index += 1) {
    const date = dates[index];
    const print = prints.get(date) || null;
    if (!print) continue;
    if (print.used_as_operand !== true) {
      notUsed.push({ session: date, print_date: print.print_date || null, why: "us_market_holiday: the publisher row is a holiday row and is carried, not used" });
      continue;
    }
    const level = levelOf(date);
    const earlier = finite(print.value);
    if (level === null || earlier === null) continue;
    put(date, "vix_d5_chg", round(level - earlier, 4), date, 0);
    used += 1;
  }
  return { used, notUsed };
}

/**
 * The fields the two held proxy bundles supply, read off the boundary levels each sealed record already carries.
 *
 * The gold bundle is the OANDA XAU/USD one-hour tape: `operands` holds six consecutive 05:00 London boundary-bar
 * closes and `value` is the five-session simple return the bundle computed. `gold_price` is the last close,
 * `gold_d5_pct` is the bundle's own value and `gold_d1_pct` is the return between the last two closes.
 *
 * The qqq bundle is the Nasdaq official QQQ close: `operands` holds six consecutive official closes and `value`
 * is the five-session simple return. `nasdaq100_price` is the last close and `nasdaq100_d5_pct` the bundle's value.
 *
 * A reading is aged from the observation it came from: the boundary level's own instant against the session date,
 * in business days, which is the clock the rulebook's `intraday_bar` profile (one business day) spends. A record
 * with fewer than the operands a field needs leaves that field absent rather than filled.
 *
 * @param {object} options
 * @param {object} options.entry the sealed package
 * @param {object} options.map `{ d5, d1?, price }` field names
 * @param {Function} options.put `(session, field, value, observedDate, ageDays)`
 * @param {Function} options.ageDays `(observedDate, sessionDate) -> business days`
 * @returns {{counts: object, ages: object, missingRecords: number}}
 */
function proxyFields({ entry, map, put, ageDays }) {
  const counts = { d5: 0, d1: 0, price: 0 };
  const ages = {};
  let records = 0;
  for (const record of (entry && entry.records) || []) {
    const session = record && record.session_date;
    if (typeof session !== "string") continue;
    records += 1;
    const operands = Array.isArray(record.operands) ? record.operands : [];
    const levels = operands
      .map((operand) => (operand && typeof operand.observed_at_utc === "string" && finite(operand.value) !== null
        ? { day: operand.observed_at_utc.slice(0, 10), value: finite(operand.value) }
        : null))
      .filter(Boolean);
    const last = levels.length ? levels[levels.length - 1] : null;
    const observedDate = last
      ? last.day
      : typeof record.observed_at_utc === "string" ? record.observed_at_utc.slice(0, 10) : null;
    if (!observedDate) continue;
    const age = ageDays(observedDate, session);
    ages[age] = (ages[age] || 0) + 1;
    const d5 = finite(record.value);
    if (map.d5 && d5 !== null) {
      if (put(session, map.d5, d5, observedDate, age)) counts.d5 += 1;
    }
    if (map.price && last) {
      if (put(session, map.price, last.value, observedDate, age)) counts.price += 1;
    }
    if (map.d1 && last && levels.length >= 2) {
      const previous = levels[levels.length - 2];
      if (previous.value > 0) {
        if (put(session, map.d1, round((last.value / previous.value - 1) * 100, 6), observedDate, age)) counts.d1 += 1;
      }
    }
  }
  return { counts, ages, records };
}

module.exports = {
  HOUR_MS,
  BAR_MAX_AGE_MINUTES,
  OVERNIGHT_WINDOW_HOURS,
  VOLATILITY_BARS,
  VOLATILITY_CLOSES,
  RATIO_SHORT_BARS,
  RATIO_ROUNDING,
  TAPE_INPUTS,
  SERIES_INPUTS,
  LOOKBACK_INPUT,
  GOLD_INPUT,
  QQQ_INPUT,
  PROXY_INPUTS,
  PROXY_FIELDS,
  EQUITY_PROXY_FIELDS,
  proxyFields,
  TAPE_MAPPINGS,
  MIN_RANGE_PIPS: ruleWiring.MIN_RANGE_PIPS,
  RANGE_HIGH: ruleWiring.RANGE_HIGH,
  RANGE_LOW: ruleWiring.RANGE_LOW,
  VOLATILITY_FLOOR: ruleWiring.VOLATILITY_FLOOR,
  finite,
  round,
  barsOf,
  closeAtOrBefore,
  barsClosedBetween,
  stdev,
  logReturns,
  eurusdTapeFields,
  usdjpyTapeFields,
  seriesFields,
  lookbackFields
};

