/**
 * Build the declared input contract and the explicit backtest window for the USD 25-factor Layer 1.
 *
 *   node scripts/build_usd_l1_input_contract.js           write both artefacts
 *   node scripts/build_usd_l1_input_contract.js --check   verify a rebuild reproduces them
 *
 * Writes:
 *   data/usd-layer1-inputs/contract-v1.json   what every factor needs, where it comes from, what is unresolved
 *   data/usd-layer1-inputs/window-v1.json     the two-year window, every eligible session, the collection lead
 *
 * Reads only committed files. It fetches nothing, writes no database and scores nothing: it is the contract
 * checkpoint the collection workflow has to satisfy. The research panel at
 * `data/usd-layer1-backtester/run-v1.json` is read for one purpose, to count how much of the window it already
 * covers, and that count is published as a cross-check rather than used as the window.
 */

"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const { sessionFor, shiftDays } = require("../lib/layer1_backtesting/input_preparation");
const { SOURCES } = require("../lib/layer1_backtesting/h1_acquire");
const { MIN_OPERANDS } = require("../lib/layer1_backtesting/h1_evidence");

const ROOT = path.resolve(__dirname, "..");
const BOOK_FILE = "config/usd_l1_factor_rulebook_v1.json";
const RULES_FILE = "config/usd_l1_decision_rules_v1.json";
const H1_DIR = "backtester/packages/USD-L1-25F-H1-v0.1.0";
const SESSION_CONTRACT_FILE = "docs/research/usd-session/v1/session_contract_v1.json";
const PANEL_FILE = "data/usd-layer1-backtester/run-v1.json";
const EVENTS_FILE = "data/usd-layer1-backtester/event-calendar-v1.json";
const F8_FILE = "data/usd-layer1-backtester/f8-fomc-statements-v1.json";
const CONTRACT_TARGET = "data/usd-layer1-inputs/contract-v1.json";
const WINDOW_TARGET = "data/usd-layer1-inputs/window-v1.json";
const SCHEMA_CONTRACT = "usd-l1-input-contract-v1";
const SCHEMA_WINDOW = "usd-l1-input-window-v1";

/**
 * The requested period: 1 December 2024 to 30 November 2026.
 *
 * These are the owner's dates, recorded in the data gatherer's confirmed specification
 * (`usd-l1-london-pit-conditional` v0.1.2, 2026-12-01, `period.mode = FIXED_RANGE`). The period does not move
 * because the outcomes stop earlier, and it does not move because a source is missing: the requested bounds are
 * one fact and the achieved coverage is another. 1 December 2024 is a Sunday, so the first eligible session is
 * Monday 2 December 2024; 30 November 2026 is itself a session. The 521 weekday session starts reproduce the
 * confirmed specification's own count.
 */
const WINDOW = Object.freeze({
  start: "2024-12-01",
  end: "2026-11-30",
  years: 2,
  lead_days: 30,
  basis:
    "the owner's requested period, 1 December 2024 to 30 November 2026 (data gatherer confirmed specification " +
    "v0.1.2, period.mode FIXED_RANGE); the requested start is a Sunday, so the first eligible session is Monday " +
    "2024-12-02, and the period ends on the session of 2026-11-30",
  eligibility:
    "Monday to Friday, the rule in docs/research/usd-session/v1/session_contract_v1.json and in run-v1's " +
    "session_contract (start_weekdays [1,2,3,4,5]); no holiday exclusion is applied because the declared " +
    "contract applies none, and adding one would move the denominator",
});

/**
 * The dates whose outcomes are already committed, published as a preview and never as the period.
 *
 * run-v1's last session is 2026-10-12, so 35 of the requested session starts have no committed outcome yet. Those
 * dates stay in the requested period; the preview exists so a reader can see what coverage looks like on the dates
 * where scoring is possible today.
 */
const AVAILABLE_PREVIEW = Object.freeze({
  start: "2024-10-14",
  end: "2026-10-12",
  basis:
    "the 521 session starts whose outcomes are committed in run-v1, ending at its last session 2026-10-12; " +
    "published as an available-data preview with its own label and never used as the reporting period",
});

function readJson(relative) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));
}

function fingerprint(relative) {
  const buffer = fs.readFileSync(path.join(ROOT, relative));
  return {
    path: relative,
    bytes: buffer.length,
    sha256: crypto.createHash("sha256").update(buffer).digest("hex"),
  };
}

function isDate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function weekday(date) {
  return new Date(`${date}T00:00:00.000Z`).getUTCDay();
}

/** The first Monday-to-Friday date at or after `date`. */
function weekdayOnOrAfter(date) {
  let cursor = date;
  for (let guard = 0; guard < 7; guard += 1) {
    const day = weekday(cursor);
    if (day >= 1 && day <= 5) return cursor;
    cursor = shiftDays(cursor, 1);
  }
  throw new Error(`input contract: ${date} has no weekday within a week`);
}

/** Every Monday-to-Friday date from `start` to `end`, inclusive. */
function eligibleSessions(start, end) {
  const dates = [];
  let cursor = start;
  for (let guard = 0; guard < 3000 && cursor <= end; guard += 1) {
    const day = weekday(cursor);
    if (day >= 1 && day <= 5) dates.push(cursor);
    cursor = shiftDays(cursor, 1);
  }
  return dates;
}


/* ------------------------------------------------------------------------------------------------
 * What the window and the sources mean
 * ---------------------------------------------------------------------------------------------- */

const REACHABILITY = Object.freeze({
  fetchable: "a public endpoint answered a fetch on 2026-11-20 and a parser for it exists in this checkout",
  cached_absent:
    "the only copy in this checkout is an ignored cache under backtester/tmp, so a clean clone has none and the " +
    "series has to be re-acquired into the durable store",
  not_implemented: "the endpoint is public and reachable but no parser for this row or series has been written",
  licensed: "the series exists only behind a paid licence and the free endpoint refuses this environment",
  partial: "part of the declared calendar is archived; the rest is not",
  archived: "a committed archive covers the window",
  absent: "no source reaches the 05:00 cutoff with the required content",
});

function h1Series(key, extra) {
  const source = SOURCES[key];
  return {
    h1_input: key,
    urls: (source.fetch || []).map((entry) => entry.url),
    blocked_code: source.blocked ? source.blocked.code : null,
    clock: source.clock
      ? {
          id: source.clock.id,
          statement: source.clock.statement,
          observed_local: source.clock.observed,
          published_local: source.clock.published,
          zone: source.clock.zone || "America/New_York",
          published_lag_days: source.clock.published_lag_days || 0,
          receipt: "none for history: a reconstructed publication clock is not a receipt",
        }
      : null,
    ...extra,
  };
}

/**
 * The underlying series, once each. Several factor rows share a series, so the count of series is not a count
 * of covered factors and the artefact never treats it as one.
 */
const SERIES = Object.freeze([
  {
    id: "cboe_vix_close",
    label: "VIX official close",
    source: "Cboe",
    instrument: "VIX spot close",
    units: "index points",
    unit_basis: "inputs.json 'vix' transform ('index points') and h1_acquire SOURCES.vix.required",
    frequency: "daily, one close per US cash session",
    lookback_observations: 6,
    fields: ["vix_level", "vix_d5_chg"],
    reachability: "fetchable",
    evidence: "lib/layer1_backtesting/h1_acquire.js#SOURCES.vix; the 2026-11-20 fetch returned 475,063 bytes",
    ...h1Series("vix", {}),
  },
  {
    id: "h15_dgs2",
    label: "2-year Treasury constant maturity",
    source: "Federal Reserve H.15",
    instrument: "DGS2 (RIFLGFCY02_N.B in the H.15 data download)",
    units: "percent per annum",
    unit_basis: "H.15 series definition; 'bp' in the declared transform is the change, not the level",
    frequency: "daily, business days",
    lookback_observations: 6,
    fields: ["us_2y_yield", "us_2y_d5_bps"],
    reachability: "fetchable",
    evidence: "lib/layer1_backtesting/h1_acquire.js#SOURCES.front; the 2026-11-20 fetch carried every business day from 2024-01-01",
    ...h1Series("front", {}),
  },
  {
    id: "treasury_real_yield_10y",
    label: "10-year Treasury real yield",
    source: "US Treasury (publisher of record, H1-A02)",
    instrument: "Daily Treasury Real Yield Curve, 10 Yr column",
    units: "percent per annum",
    unit_basis: "Treasury real yield curve definition",
    frequency: "daily, business days",
    lookback_observations: 6,
    fields: ["us_10y_real_yield", "us_10y_real_d5_bps"],
    reachability: "fetchable",
    evidence: "lib/layer1_backtesting/h1_acquire.js#SOURCES.real; H.15 publishes no real yield at all",
    ...h1Series("real", {}),
  },
  {
    id: "bundesbank_bbsis_2y",
    label: "German 2-year Svensson zero-coupon spot",
    source: "Deutsche Bundesbank BBSIS",
    instrument: "D.I.ZST.ZI.EUR.S1311.B.A604.R02XX.R.A.A._Z._Z.A (2.0-year)",
    units: "percent per annum",
    unit_basis: "BBSIS series definition",
    frequency: "daily, business days (German calendar)",
    lookback_observations: 6,
    fields: ["de_2y_yield"],
    reachability: "fetchable",
    evidence: "lib/layer1_backtesting/h1_acquire.js#SOURCES.spread; served without a key, and the CSV header carries the publisher's own last-update stamp",
    urls: SOURCES.spread.fetch.map((entry) => entry.url).filter((url) => url.includes("bundesbank")),
    clock: {
      id: SOURCES.spread.clock.id,
      statement: SOURCES.spread.clock.statement,
      observed_local: SOURCES.spread.clock.observed,
      published_local: SOURCES.spread.clock.published,
      zone: SOURCES.spread.clock.zone,
      published_lag_days: SOURCES.spread.clock.published_lag_days,
      receipt: "none: the bound is not a receipt",
      consequence:
        "a value dated T is only usable from the T+2 cutoff, one day later than the US legs; H1's 96-hour " +
        "freshness window absorbs that day, and the spread transform is measured on prints, not on arrival",
    },
  },
  {
    id: "derived_us_de_2y_spread",
    label: "US minus Germany 2-year spread",
    source: "derived from h15_dgs2 and bundesbank_bbsis_2y",
    instrument: "DGS2 minus Bundesbank Svensson 2.0-year spot",
    units: "basis points, change over five common observation dates",
    unit_basis: "inputs.json 'spread' transform",
    frequency: "daily, on the common observation dates of both legs",
    lookback_observations: 6,
    fields: ["us_de_2y_spread_d5_bps"],
    reachability: "fetchable",
    evidence: "computed; it has no print of its own and is only as fresh as its older leg (config age_profiles.derived_spread)",
    urls: [],
    ...h1Series("spread", {}),
  },
  {
    id: "h10_broad_dollar",
    label: "Broad trade-weighted dollar index",
    source: "Federal Reserve H.10",
    instrument: "DTWEXBGS, memo row 1) BROAD (Jan 2006 = 100)",
    units: "index points",
    unit_basis: "H.10 series definition; percent returns are computed from the levels",
    frequency: "daily values, published once a week on Monday",
    lookback_observations: 6,
    fields: ["broad_dollar_d1_pct", "broad_dollar_d5_pct"],
    reachability: "fetchable",
    evidence: "lib/layer1_backtesting/h1_acquire.js#SOURCES.broad; each weekly page carries five daily values, so the page read after the observation keeps the first published value",
    ...h1Series("broad", {}),
  },
  {
    id: "h10_usdjpy",
    label: "US dollar against the yen",
    source: "Federal Reserve H.10",
    instrument: "Japan / USD, yen per dollar, daily row of the same weekly release",
    units: "JPY per USD",
    unit_basis: "H.10 series definition",
    frequency: "daily values, published once a week on Monday",
    lookback_observations: 2,
    fields: ["usdjpy_d1_pct"],
    reachability: "not_implemented",
    evidence:
      "lib/layer1_backtesting/h1_acquire.js implements a parser for the BROAD memo row only (parseH10Weekly); the " +
      "USD/JPY row of the same page has no parser, so no committed code can build this field today",
    urls: ["https://www.federalreserve.gov/releases/h10/{yyyymmdd}/"],
    clock: {
      id: "h10_weekly_release",
      statement: "The Federal Reserve publishes H.10 on Monday at 16:15 ET, covering the previous business week.",
      observed_local: [16, 0],
      published_local: [16, 15],
      zone: "America/New_York",
      published_lag_days: 0,
      receipt: "none for history",
      consequence:
        "a Monday 05:00 London cutoff precedes that Monday's 21:15 London release, so Friday's print is carried " +
        "unchanged under the fred_daily age profile instead of being invented",
    },
  },
  {
    id: "h10_usdchf",
    label: "US dollar against the Swiss franc",
    source: "Federal Reserve H.10",
    instrument: "Switzerland / USD, franc per dollar, daily row of the same weekly release",
    units: "CHF per USD",
    unit_basis: "H.10 series definition",
    frequency: "daily values, published once a week on Monday",
    lookback_observations: 2,
    fields: ["usdchf_d1_pct"],
    reachability: "not_implemented",
    evidence: "same gap as h10_usdjpy: only the BROAD memo row has a committed parser",
    urls: ["https://www.federalreserve.gov/releases/h10/{yyyymmdd}/"],
    clock: {
      id: "h10_weekly_release",
      statement: "The Federal Reserve publishes H.10 on Monday at 16:15 ET, covering the previous business week.",
      observed_local: [16, 0],
      published_local: [16, 15],
      zone: "America/New_York",
      published_lag_days: 0,
      receipt: "none for history",
    },
  },
  {
    id: "nasdaq_qqq_official_close",
    label: "QQQ official close",
    source: "Nasdaq",
    instrument: "QQQ ETF official closing price",
    units: "USD per share",
    unit_basis: "inputs.json 'qqq' transform ('split-adjusted as known at cutoff')",
    frequency: "daily, one close per US cash session",
    lookback_observations: 6,
    fields: [],
    reachability: "fetchable",
    evidence: "lib/layer1_backtesting/h1_acquire.js#SOURCES.qqq; the 2026-11-20 table returned 725 rows for the requested window",
    not_interchangeable_with: ["nasdaq100_h1_tape"],
    ...h1Series("qqq", {}),
  },
  {
    id: "nasdaq100_h1_tape",
    label: "Nasdaq-100 one-hour tape",
    source: "cached one-hour tape (run-v1 market matrix outcome series)",
    instrument: "NAS100 index, hourly bars",
    units: "index points",
    unit_basis: "field name; the book declares no unit per field (see U10)",
    frequency: "hourly bars, one daily value read at each 05:00 cutoff",
    lookback_observations: 6,
    fields: ["nasdaq100_price", "nasdaq100_d5_pct"],
    reachability: "cached_absent",
    evidence:
      "run-v1.json#run.markets[NAS100].outcome_series points at backtester/tmp/oanda_nas100_usd_h1.csv, an ignored " +
      "cache; scripts/acquire_oanda_h1_series.js is the acquisition route",
    urls: [],
    clock: {
      id: "intraday_bar_at_cutoff",
      statement: "the hourly bar that opens at or before the 05:00 cutoff",
      observed_local: [5, 0],
      published_local: [5, 0],
      zone: "Europe/London",
      published_lag_days: 0,
      receipt: "a live collector can record a receipt; a backfilled tape cannot",
    },
    not_interchangeable_with: ["nasdaq_qqq_official_close"],
  },
  {
    id: "xauusd_h1_tape",
    label: "Gold one-hour tape, labelled as the Coinbase quote",
    source: "cached one-hour tape (config decision rules: 'Cached XAU/USD H1, labelled as the Coinbase quote')",
    instrument: "XAU/USD spot, hourly bars",
    units: "USD per troy ounce",
    unit_basis: "field name; the book declares no unit per field (see U10)",
    frequency: "hourly bars, one daily value read at each 05:00 cutoff",
    lookback_observations: 6,
    fields: ["gold_price", "gold_d1_pct", "gold_d5_pct"],
    reachability: "cached_absent",
    evidence:
      "run-v1.json#run.markets[XAUUSD].outcome_series is backtester/tmp/oanda_xau_usd_h1.csv, an ignored cache; " +
      "the legacy panel's gold return came from this quote, which is the instrument the H1 identity rung refuses",
    urls: [],
    clock: {
      id: "intraday_bar_at_cutoff",
      statement: "the hourly bar that opens at or before the 05:00 cutoff",
      observed_local: [5, 0],
      published_local: [5, 0],
      zone: "Europe/London",
      published_lag_days: 0,
      receipt: "a live collector can record a receipt; a backfilled tape cannot",
    },
    not_interchangeable_with: ["lbma_gold_pm_usd"],
  },
  {
    id: "lbma_gold_pm_usd",
    label: "LBMA Gold Price PM auction, USD",
    source: "LBMA / ICE Benchmark Administration",
    instrument: "LBMA Gold Price PM USD",
    units: "USD per troy ounce",
    unit_basis: "inputs.json 'gold' transform",
    frequency: "daily, one PM auction per London business day",
    lookback_observations: 6,
    fields: [],
    reachability: "licensed",
    evidence: "lib/layer1_backtesting/h1_acquire.js#SOURCES.gold; every 2026-11-20 request returned 403 and the site states an IBA licence is required",
    not_interchangeable_with: ["xauusd_h1_tape"],
    ...h1Series("gold", {}),
  },
  {
    id: "ice_dxy_0500_fixing",
    label: "ICE US Dollar Index 05:00 London fixing",
    source: "ICE",
    instrument: "US Dollar Index spot",
    units: "index points",
    unit_basis: "inputs.json 'ice' transform",
    frequency: "daily, 05:00 London fixing",
    lookback_observations: 2,
    fields: [],
    reachability: "licensed",
    evidence:
      "lib/layer1_backtesting/h1_acquire.js#SOURCES.ice and docs/research/usd-session/h1/v0.1.1/AMENDMENT_ICE_SOURCE.md; " +
      "no fixing exists in this checkout and a broker DXY proxy is not the declared instrument",
    h1_input: "ice",
    urls: [],
    blocked_code: "licensed",
    clock: null,
  },
  {
    id: "eurusd_h1_tape",
    label: "EUR/USD one-hour tape",
    source: "cached one-hour tape (config decision rules: 'EUR/USD and USD/JPY cached H1 tape')",
    instrument: "EUR/USD, hourly bars",
    units: "USD per EUR",
    unit_basis: "field name; the book declares no unit per field (see U10)",
    frequency: "hourly bars",
    lookback_observations: 120,
    fields: [
      "fx_eurusd_momentum_1s_pct",
      "fx_eurusd_momentum_5s_pct",
      "fx_overnight_range_position",
      "fx_overnight_range_pips",
      "fx_eurusd_volatility_120h_pct",
      "fx_eurusd_volatility_ratio_60s",
    ],
    reachability: "cached_absent",
    evidence:
      "backtester/lib/usd_layer1_backtester/recovered_inputs.js defines TAPES, WINDOWS and FEATURES over this " +
      "tape, with MAX_BAR_AGE_MINUTES = 60 and VOLATILITY_BARS = 120; the tape itself is an ignored cache",
    urls: [],
    clock: {
      id: "intraday_bar_at_cutoff",
      statement: "the hourly bar that opens at or before the 05:00 cutoff, no more than 60 minutes old",
      observed_local: [5, 0],
      published_local: [5, 0],
      zone: "Europe/London",
      published_lag_days: 0,
      receipt: "a live collector can record a receipt; a backfilled tape cannot",
    },
  },
  {
    id: "us_release_schedule",
    label: "US macro release schedule",
    source: "BLS, BEA and the Federal Reserve",
    instrument: "CPI, Employment Situation, advance GDP, Personal Income and Outlays, FOMC policy decisions",
    units: "count of scheduled releases in [cutoff, endpoint), plus days to and from the nearest high-impact release",
    unit_basis: "inputs.json 'calendar' transform",
    frequency: "event",
    lookback_observations: 5,
    fields: [],
    reachability: "partial",
    evidence:
      "only FOMC statements are archived (data/usd-layer1-backtester/event-calendar-v1.json, 23 events, " +
      "2024-01-31 to 2026-10-28); the four BLS/BEA families are absent, which is why h1_acquire records the " +
      "calendar as a rule defect rather than a data gap",
    ...h1Series("calendar", {}),
  },
  {
    id: "fomc_statement_archive",
    label: "FOMC policy statements, release-clocked",
    source: "Federal Reserve",
    instrument: "23 archived FOMC policy statements with their stated release times",
    units: "hawkish / dovish / neutral shift per statement",
    unit_basis: "config/usd_l1_decision_rules_v1.json#families[event].signals[fed_bias].vote_rule (RG-2)",
    frequency: "event, eight per year",
    lookback_observations: 1,
    fields: [],
    reachability: "archived",
    evidence:
      "data/usd-layer1-backtester/f8-fomc-statements-v1.json, 23 statements 2024-01-31 to 2026-10-28, each with " +
      "released_at_utc",
    urls: [],
    clock: {
      id: "fomc_statement_release",
      statement: "the statement's own 'for release at 2:00 p.m.' time, converted to UTC",
      observed_local: [14, 0],
      published_local: [14, 0],
      zone: "America/New_York",
      published_lag_days: 0,
      receipt: "the archive records the release time the Fed states, not a collector receipt",
    },
  },
  {
    id: "us_economic_surprise",
    label: "US economic surprise at first print",
    source: "none in this checkout",
    instrument: "release surprise (actual versus forecast) reaching the 05:00 cutoff",
    units: "undefined",
    unit_basis: "undefined: there is no source, so there is no unit to declare",
    frequency: "event",
    lookback_observations: 1,
    fields: [],
    reachability: "absent",
    evidence:
      "data/usd-layer1-backtester/input-status-v1.json names latest_us_event as absent, and " +
      "backtester/lib/usd_layer1_backtester/inputs.js lists it in ABSENT_INPUTS",
    urls: [],
    clock: null,
  },
]);

/**
 * Which series carries each field the book names, and what the field is. The book declares the field, its age
 * profile and the factor that reads it; it does not declare a unit per field, so the unit is quoted from the
 * source series and the basis is recorded (unresolved item U10).
 */
const FIELD_SERIES = Object.freeze({
  vix_level: "cboe_vix_close",
  vix_d5_chg: "cboe_vix_close",
  us_2y_yield: "h15_dgs2",
  us_2y_d5_bps: "h15_dgs2",
  us_10y_real_yield: "treasury_real_yield_10y",
  us_10y_real_d5_bps: "treasury_real_yield_10y",
  broad_dollar_d1_pct: "h10_broad_dollar",
  broad_dollar_d5_pct: "h10_broad_dollar",
  de_2y_yield: "bundesbank_bbsis_2y",
  us_de_2y_spread_d5_bps: "derived_us_de_2y_spread",
  gold_price: "xauusd_h1_tape",
  gold_d1_pct: "xauusd_h1_tape",
  gold_d5_pct: "xauusd_h1_tape",
  nasdaq100_price: "nasdaq100_h1_tape",
  nasdaq100_d5_pct: "nasdaq100_h1_tape",
  usdjpy_d1_pct: "h10_usdjpy",
  usdchf_d1_pct: "h10_usdchf",
  fx_eurusd_momentum_1s_pct: "eurusd_h1_tape",
  fx_eurusd_momentum_5s_pct: "eurusd_h1_tape",
  fx_overnight_range_position: "eurusd_h1_tape",
  fx_overnight_range_pips: "eurusd_h1_tape",
  fx_eurusd_volatility_120h_pct: "eurusd_h1_tape",
  fx_eurusd_volatility_ratio_60s: "eurusd_h1_tape",
});

const FIELD_FORM = Object.freeze({
  vix_level: { form: "level", observations: 1 },
  vix_d5_chg: { form: "change over five sessions", observations: 6 },
  us_2y_yield: { form: "level", observations: 1 },
  us_2y_d5_bps: { form: "change over five sessions, basis points", observations: 6 },
  us_10y_real_yield: { form: "level", observations: 1 },
  us_10y_real_d5_bps: { form: "change over five sessions, basis points", observations: 6 },
  broad_dollar_d1_pct: { form: "simple return, one session", observations: 2 },
  broad_dollar_d5_pct: { form: "simple return, five sessions", observations: 6 },
  de_2y_yield: { form: "level", observations: 1 },
  us_de_2y_spread_d5_bps: { form: "change of the differential over five common dates, basis points", observations: 6 },
  gold_price: { form: "bar close at the cutoff", observations: 1 },
  gold_d1_pct: { form: "simple return, one session", observations: 2 },
  gold_d5_pct: { form: "simple return, five sessions", observations: 6 },
  nasdaq100_price: { form: "bar close at the cutoff", observations: 1 },
  nasdaq100_d5_pct: { form: "simple return, five sessions", observations: 6 },
  usdjpy_d1_pct: { form: "simple return, one session", observations: 2 },
  usdchf_d1_pct: { form: "simple return, one session", observations: 2 },
  fx_eurusd_momentum_1s_pct: { form: "simple return over one session", observations: 2 },
  fx_eurusd_momentum_5s_pct: { form: "simple return over five sessions", observations: 6 },
  fx_overnight_range_position: { form: "position in the overnight range, 0 to 1", observations: 1 },
  fx_overnight_range_pips: { form: "range width, pips", observations: 1 },
  fx_eurusd_volatility_120h_pct: { form: "standard deviation of 120 hourly returns", observations: 120 },
  fx_eurusd_volatility_ratio_60s: { form: "ratio of a short to a long volatility window", observations: 120 },
});

/**
 * The items this checkpoint cannot settle from the committed files. Each one names what is unresolved, why it
 * matters and the action that closes it. None of them is filled with a substitute value.
 */
const UNRESOLVED = Object.freeze([
  {
    id: "U1",
    scope: "contract",
    what:
      "The intended book declares 23 prepared fields across 25 rows; the H1 candidate declares 9 source series. " +
      "The vocabularies overlap but neither contains the other, and they disagree on individual rows: the book reads " +
      "fx.usd-session-momentum from the EUR/USD tape, while the H1 package names the ICE fixing for the same row.",
    why:
      "A readiness count needs one denominator. Publishing a count against the wrong contract would be a claim, " +
      "not a measurement.",
    next_action:
      "Owner decides which contract is the headline denominator. Until then this workflow collects and checks the " +
      "union of underlying series and reports the two contracts separately, never merged.",
  },
  {
    id: "U2",
    scope: "series",
    what:
      "Gold is two different instruments: the book reads a cached XAU/USD hourly bar, H1 requires the LBMA Gold " +
      "Price PM auction.",
    why:
      "The LBMA endpoint returned 403 and its site states an IBA licence is required, so H1 gold cannot pass the " +
      "identity rung today.",
    next_action:
      "Buy the IBA licence and import the LBMA PM history for H1, and re-acquire the hourly tape into the store " +
      "with retrieval clocks for the book. The two are stored under separate series keys and never interchanged.",
  },
  {
    id: "U3",
    scope: "series",
    what: "The ICE US Dollar Index 05:00 London fixing is not in this checkout and is licensed.",
    why:
      "H1's ice input and the official DXY direction test both depend on it; a broker DXY.cash proxy is a " +
      "declared substitute, not the instrument.",
    next_action: "Obtain an ICE sample and licence, or keep the input absent and every morning blocked on it.",
  },
  {
    id: "U4",
    scope: "series",
    what: "The book reads the Nasdaq-100 index; H1 requires the QQQ official close.",
    why:
      "The H1 identity rung refuses the index as a substitute for the ETF, and the two series have different " +
      "vendors and adjustment rules.",
    next_action: "Collect both and label which contract reads which. Never treat one as evidence for the other.",
  },
  {
    id: "U5",
    scope: "collection",
    what:
      "The NAS100, XAU/USD and EUR/USD hourly tapes exist only as ignored caches under backtester/tmp, and the " +
      "EURUSD volatility and range features need 120 bars.",
    why:
      "A clean checkout cannot build seven of the book's fields, which block the gold, equity, session-momentum, " +
      "overnight-range and volatility rows.",
    next_action:
      "Re-acquire the tapes from the provider used for the run (scripts/acquire_oanda_h1_series.js) into " +
      "historical_price_series with retrieval clocks, before any package is called ready.",
  },
  {
    id: "U6",
    scope: "rule",
    what:
      "The H1 calendar freshness rule is measured on the observation clock, and a release schedule is published " +
      "weeks before the window it describes, so a correct calendar cannot pass `fresh` as written. Only FOMC " +
      "schedules are archived; CPI, Employment Situation, advance GDP and Personal Income and Outlays are absent.",
    why:
      "Without a rule decision the calendar input blocks every morning even after collection, because the rule, " +
      "not the data, is wrong.",
    next_action:
      "Version a candidate that measures calendar freshness on the schedule vintage (published at or before the " +
      "cutoff), then acquire the complete BLS and BEA schedules. A rule decision, recorded here and not taken.",
  },
  {
    id: "U7",
    scope: "source",
    what: "US economic surprise at first print has no source reaching the 05:00 cutoff.",
    why:
      "Book rows live.f7-economic-surprise and macro.release-surprise-at-first-print declare no inputs; they must " +
      "stay absent rather than be estimated.",
    next_action:
      "Identify a first-print archive with release clocks, or record those rows as permanently unmeasurable for " +
      "this backtest.",
  },
  {
    id: "U8",
    scope: "code",
    what: "The H.10 parser handles only the BROAD memo row, so usdjpy_d1_pct and usdchf_d1_pct cannot be built.",
    why: "The safe-haven row (risk.usd-safe-haven-demand) needs both, and the endpoint is free and already reachable.",
    next_action:
      "Add USD/JPY and USD/CHF row parsers to the H.10 acquisition path, with the same first-published-page rule " +
      "as the broad index.",
  },
  {
    id: "U9",
    scope: "calendar",
    what:
      "The session contract treats every weekday as eligible and applies no US or UK market holiday exclusion, so " +
      "the 521-session window contains days on which some series legitimately print nothing.",
    why:
      "The book's carry rules absorb a holiday, but if the owner wants holidays excluded the denominator changes " +
      "and every published count changes with it.",
    next_action:
      "Owner decision, recorded before the first package count is published. This artefact applies the declared " +
      "contract and says so.",
  },
  {
    id: "U10",
    scope: "contract",
    what: "The book declares an age profile per input but no unit per input, and no operand depth for the transforms.",
    why:
      "Units and operand depth are what the checker needs to reject a wrong-instrument or short-lookback record; " +
      "H1 declares both, the book declares neither.",
    next_action:
      "Add `unit` and `operand_depth` to config/usd_l1_factor_rulebook_v1.json in a versioned change; inferring " +
      "them from a field name is recorded here as a stopgap, not as a declaration.",
  },
  {
    id: "U11",
    scope: "window",
    what:
      "The 30-day collection lead before the window start is derived from the deepest lookback and the H.10 weekly " +
      "cadence, not copied from a committed contract.",
    why:
      "A shorter lead would leave the first sessions short of operands; a longer one costs collection time with " +
      "no evidence benefit.",
    next_action:
      "Ratified in window-v1.json; revisit if a series is added whose lookback is longer than 120 hourly bars or " +
      "two weekly releases.",
  },
  {
    id: "U12",
    scope: "storage",
    what:
      "historical_macro_series and historical_price_series store an observation but no publication clock and no " +
      "retrieval clock of their own (created_at is insert time, not a receipt).",
    why:
      "Without publication and retrieval columns a stored row cannot answer the 05:00 question the checker asks, " +
      "so collection would succeed while every package stayed unclocked.",
    next_action:
      "Apply the additive migration supabase/migrations/20261124_usd_l1_input_observations.sql before the first " +
      "collection run; it adds published_at_utc, received_at_utc, publication_basis and source_reference.",
  },
]);

/* ------------------------------------------------------------------------------------------------
 * Building the two artefacts
 * ---------------------------------------------------------------------------------------------- */

const SEVERITY = Object.freeze({
  fetchable: 0,
  archived: 1,
  partial: 2,
  cached_absent: 3,
  not_implemented: 4,
  licensed: 5,
  absent: 6,
});

/**
 * Three rows declare no prepared market field but are not unmeasurable: the book derives them from an archive.
 * The mapping is taken from the decision rules and the event archive, not from this file's opinion.
 */
const FACTOR_SOURCE = Object.freeze({
  "live.f8-fed-bias": {
    series: ["fomc_statement_archive"],
    note: "config/usd_l1_decision_rules_v1.json#families[event].signals[fed_bias].source: 23 archived FOMC policy statements, release-clocked",
  },
  "calendar.known-releases-between-cutoff-and-endpoint": {
    series: ["us_release_schedule"],
    note: "the book names no market field for the calendar; the count comes from the release archive (data/usd-layer1-backtester/event-calendar-v1.json)",
  },
  "calendar.days-since-and-until-high-impact-events": {
    series: ["us_release_schedule"],
    note: "same archive as the release count; only FOMC is archived there (U6)",
  },
});

function worstReachability(ids, byId) {
  let worst = "fetchable";
  for (const id of ids) {
    const series = byId.get(id);
    if (!series) throw new Error(`input contract: unknown series ${id}`);
    if (SEVERITY[series.reachability] > SEVERITY[worst]) worst = series.reachability;
  }
  return worst;
}

function check(name, passed, detail) {
  return { check: name, status: passed ? "passed" : "failed", detail };
}

function buildContract() {
  const book = readJson(BOOK_FILE);
  const rules = readJson(RULES_FILE);
  const packageInputs = readJson(`${H1_DIR}/inputs.json`);
  const packageRows = readJson(`${H1_DIR}/rows.json`);

  const seriesById = new Map(SERIES.map((series) => [series.id, series]));
  const ageProfiles = book.age_profiles || {};
  const inputAges = book.input_ages || {};

  const fields = Object.keys(inputAges)
    .sort()
    .map((id) => {
      const seriesId = FIELD_SERIES[id];
      const form = FIELD_FORM[id];
      const profile = inputAges[id];
      const age = ageProfiles[profile];
      const decorated = seriesId && seriesById.has(seriesId) ? seriesById.get(seriesId) : null;
      const requiredBy = (book.rows || [])
        .filter((row) => Array.isArray(row.inputs) && row.inputs.includes(id))
        .map((row) => row.id);
      return {
        id,
        series: decorated ? seriesId : null,
        unit: decorated ? decorated.units : null,
        unit_basis: decorated ? `source series ${seriesId}: ${decorated.unit_basis}` : "unresolved: no series is declared for this field",
        form: form ? form.form : null,
        observations_required: form ? form.observations : null,
        age_profile: profile,
        max_age_business_days: age ? age.max_age_business_days : null,
        carried_unchanged: age ? age.carried_unchanged : null,
        required_by: requiredBy,
        declared_by: `${BOOK_FILE}#input_ages`,
      };
    });

  const h1Inputs = Object.keys(packageInputs).map((key, index) => {
    const row = packageInputs[key];
    const source = SOURCES[key];
    const series = SERIES.filter((entry) => entry.h1_input === key);
    return {
      key,
      order: index + 1,
      source: row[0],
      instrument: row[1],
      transform: row[2],
      max_age_hours: row[3],
      min_operands: MIN_OPERANDS[key],
      series: series.map((entry) => entry.id),
      reachability: series.length ? series[0].reachability : "absent",
      blocked_code: source && source.blocked ? source.blocked.code : null,
      declared_by: `${H1_DIR}/inputs.json`,
    };
  });

  const packageById = new Map((packageRows.rows || []).map((row) => [row.id, row]));
  const factors = (book.rows || []).map((row) => {
    const declared = Array.isArray(row.inputs) ? row.inputs : [];
    const extra = FACTOR_SOURCE[row.id] || null;
    const seriesIds = [
      ...new Set([...declared.map((field) => FIELD_SERIES[field]).filter(Boolean), ...(extra ? extra.series : [])]),
    ];
    const packageRow = packageById.get(row.id) || null;
    const reachability = seriesIds.length ? worstReachability(seriesIds, seriesById) : "no_input";
    const collectable = reachability === "fetchable" || reachability === "archived";
    const state = seriesIds.length
      ? collectable
        ? "collectable"
        : "blocked"
      : row.role === "excluded"
        ? "excluded"
        : row.role === "event_missing"
          ? "unmeasurable"
          : "no_field";
    return {
      id: row.id,
      name: packageRow ? packageRow.name : null,
      role: row.role,
      state,
      book_inputs: declared,
      source_note: extra ? extra.note : null,
      h1_input: packageRow ? packageRow.source_key || null : null,
      series: seriesIds,
      reachability,
      age_profiles: [...new Set(declared.map((field) => inputAges[field]))].sort(),
      becomes_usable: row.usability ? row.usability.becomes_usable : null,
      expires: row.usability ? row.usability.expires : null,
      unresolved: UNRESOLVED.filter((item) => {
        if (item.id === "U7") return row.role === "event_missing";
        if (item.id === "U2") return seriesIds.includes("xauusd_h1_tape") || seriesIds.includes("lbma_gold_pm_usd");
        if (item.id === "U4") return seriesIds.some((id) => id.includes("nasdaq"));
        if (item.id === "U5") return seriesIds.some((id) => id.endsWith("_h1_tape"));
        if (item.id === "U6") return seriesIds.includes("us_release_schedule");
        if (item.id === "U8") return seriesIds.some((id) => id.startsWith("h10_usd"));
        return false;
      }).map((item) => item.id),
    };
  });

  const checks = [
    check("book_rows_25", (book.rows || []).length === 25, `${(book.rows || []).length} rows in ${BOOK_FILE}`),
    check(
      "h1_rows_match_book_rows",
      (packageRows.rows || []).length === 25 && factors.every((factor) => packageById.has(factor.id)),
      "the 25 row ids are identical in the rulebook and the H1 package"
    ),
    check(
      "book_fields_declared",
      fields.length === 23 && fields.every((field) => field.series),
      `${fields.length} fields in input_ages, ${fields.filter((field) => !field.series).length} without a series`
    ),
    check(
      "every_field_has_age_profile",
      fields.every((field) => Number.isFinite(field.max_age_business_days)),
      `${fields.filter((field) => !Number.isFinite(field.max_age_business_days)).length} fields without a max age`
    ),
    check(
      "h1_inputs_nine",
      h1Inputs.length === 9 && h1Inputs.every((input) => input.series.length === 1),
      `${h1Inputs.length} H1 inputs, each resolved to exactly one series`
    ),
    check(
      "no_silent_substitution",
      SERIES.filter((series) => series.not_interchangeable_with).every((series) =>
        series.not_interchangeable_with.every((other) => other !== series.id && seriesById.has(other))
      ),
      "gold and Nasdaq each declare two instruments that must never stand in for one another"
    ),
    check(
      "unresolved_named",
      UNRESOLVED.length >= 10 && UNRESOLVED.every((item) => item.id && item.what && item.why && item.next_action),
      `${UNRESOLVED.length} unresolved items, each with what, why and the action that closes it`
    ),
    check(
      "no_unit_for_absent_source",
      SERIES.filter((series) => series.reachability === "absent").every((series) => series.units === "undefined"),
      "the absent series declares no unit, so it cannot be read as a measured value"
    ),
  ];

  const payload = {
    schema_version: SCHEMA_CONTRACT,
    label:
      "USD 25-factor Layer 1 input contract: every factor row, the series behind it, the age policy that makes a " +
      "reading usable, and what is unresolved. Research only; nothing here is a strategy result.",
    research_only: true,
    as_of: "2026-11-24",
    models: [
      {
        key: "usd_candidate_25f_v1",
        role: "intended_book",
        version: book.version,
        status: book.status,
        frozen_on: book.frozen_on,
        contract: `${BOOK_FILE}#rows[].inputs + input_ages`,
        decision_rules: rules.version,
        fields: fields.length,
        rows: factors.length,
        note:
          "The 25-factor book as frozen. It names 23 prepared fields and an age profile per field; it names no " +
          "unit and no operand depth per field (U10).",
      },
      {
        key: "usd_l1_25f_h1",
        role: "h1_candidate",
        version: "USD-L1-25F-H1-v0.1.0",
        status: "FROZEN_H1_HYPOTHESIS",
        contract: `${H1_DIR}/inputs.json`,
        decision_rules: null,
        fields: h1Inputs.length,
        rows: factors.length,
        note:
          "The same 25 rows under a stricter, audit-grade input contract: nine source series with units, operand " +
          "depth, freshness and publication clocks. This is the contract input-status-v1.json audits.",
      },
    ],
    provenance: [
      fingerprint(BOOK_FILE),
      fingerprint(RULES_FILE),
      fingerprint(`${H1_DIR}/inputs.json`),
      fingerprint(`${H1_DIR}/rows.json`),
      fingerprint(SESSION_CONTRACT_FILE),
      fingerprint(EVENTS_FILE),
      fingerprint(F8_FILE),
      fingerprint("lib/layer1_backtesting/h1_acquire.js"),
    ],
    series: SERIES.map((series) => ({ ...series, reachability_meaning: REACHABILITY[series.reachability] })),
    book_fields: fields,
    h1_inputs: h1Inputs,
    factors,
    unresolved: UNRESOLVED,
    counts: {
      factors: factors.length,
      factors_with_inputs: factors.filter((factor) => factor.book_inputs.length).length,
      factors_without_inputs: factors.filter((factor) => !factor.book_inputs.length).length,
      factors_collectable: factors.filter((factor) => factor.state === "collectable").length,
      factors_blocked: factors.filter((factor) => factor.state === "blocked").length,
      book_fields: fields.length,
      h1_inputs: h1Inputs.length,
      series: SERIES.length,
      series_fetchable: SERIES.filter((series) => series.reachability === "fetchable").length,
      series_archived: SERIES.filter((series) => series.reachability === "archived").length,
      series_cached_absent: SERIES.filter((series) => series.reachability === "cached_absent").length,
      series_not_implemented: SERIES.filter((series) => series.reachability === "not_implemented").length,
      series_licensed: SERIES.filter((series) => series.reachability === "licensed").length,
      series_partial: SERIES.filter((series) => series.reachability === "partial").length,
      series_absent: SERIES.filter((series) => series.reachability === "absent").length,
      unresolved: UNRESOLVED.length,
    },
    checks: {
      status: checks.some((entry) => entry.status === "failed") ? "failed" : "passed",
      failed: checks.filter((entry) => entry.status === "failed").length,
      results: checks,
    },
  };
  if (payload.checks.status === "failed") {
    throw new Error(`input contract: ${payload.checks.failed} invariant(s) failed`);
  }
  return payload;
}

function buildWindow() {
  const firstSession = weekdayOnOrAfter(WINDOW.start);
  if (firstSession > WINDOW.end) throw new Error(`input window: start ${firstSession} is after end ${WINDOW.end}`);
  const dates = eligibleSessions(firstSession, WINDOW.end);
  if (!dates.length) throw new Error("input window: no eligible session in the window");

  const sessions = dates.map((date) => {
    const session = sessionFor(date);
    return {
      date,
      cutoff_at_utc: session.cutoff_at_utc,
      endpoint_at_utc: session.endpoint_at_utc,
      cutoff_offset_abbrev: session.cutoff_offset_abbrev,
      window_hours: Math.round((Date.parse(session.endpoint_at_utc) - Date.parse(session.cutoff_at_utc)) / 3600000),
    };
  });

  const collectionStart = weekdayOnOrAfter(shiftDays(firstSession, -WINDOW.lead_days));
  const panel = readJson(PANEL_FILE);
  const panelDates = new Set((panel.sessions || []).map((session) => session.date));
  const shared = dates.filter((date) => panelDates.has(date));
  const withoutOutcome = dates.filter((date) => !panelDates.has(date));
  const outside = (panel.sessions || []).filter((session) => !dates.includes(session.date));
  const previewDates = eligibleSessions(AVAILABLE_PREVIEW.start, AVAILABLE_PREVIEW.end);
  const calendarDays =
    Math.round((Date.parse(`${WINDOW.end}T00:00:00.000Z`) - Date.parse(`${WINDOW.start}T00:00:00.000Z`)) / 86400000) + 1;

  const offsets = {};
  for (const session of sessions) {
    offsets[session.cutoff_offset_abbrev] = (offsets[session.cutoff_offset_abbrev] || 0) + 1;
  }

  const checks = [
    check(
      "requested_bounds_are_the_owners",
      WINDOW.start === "2024-12-01" && WINDOW.end === "2026-11-30",
      `${WINDOW.start} to ${WINDOW.end}, the period confirmed in the gatherer specification v0.1.2`
    ),
    check(
      "start_is_the_first_eligible_session",
      firstSession === "2024-12-02" && sessions[0].date === firstSession,
      `${WINDOW.start} is a Sunday; the first eligible session is ${firstSession}`
    ),
    check("end_is_a_session", sessions[sessions.length - 1].date === WINDOW.end, `last session ${WINDOW.end}`),
    check("session_count_521", sessions.length === 521, `${sessions.length} eligible sessions`),
    check(
      "calendar_days_730",
      calendarDays === 730,
      `${calendarDays} calendar days, matching the confirmed specification's 730`
    ),
    check(
      "sessions_all_weekdays",
      sessions.every((session) => [1, 2, 3, 4, 5].includes(weekday(session.date))),
      "no weekend date is eligible"
    ),
    check(
      "every_session_is_24_hours",
      sessions.every((session) => session.window_hours === 24),
      `${sessions.filter((session) => session.window_hours !== 24).length} sessions are not 24 hours`
    ),
    check(
      "cutoff_is_0500_london",
      sessions.every((session) => {
        const cutoff = new Date(session.cutoff_at_utc);
        return cutoff.getUTCMinutes() === 0 && [4, 5].includes(cutoff.getUTCHours());
      }),
      `offsets ${JSON.stringify(offsets)} follow the Europe/London clock, not a fixed offset`
    ),
    check(
      "collection_leads_the_window",
      Date.parse(collectionStart) <= Date.parse(firstSession) - 28 * 86400000,
      `collection starts ${collectionStart}, at least 28 days before ${firstSession}`
    ),
    check(
      "no_session_is_dropped_for_a_missing_outcome",
      withoutOutcome.length > 0 &&
        sessions.length === 521 &&
        withoutOutcome.every((date) => date >= firstSession && date <= WINDOW.end) &&
        dates.includes(WINDOW.end),
      `${withoutOutcome.length} session starts have no committed outcome and stay in the period; the last requested session ${WINDOW.end} is present`
    ),
    check(
      "the_preview_keeps_its_own_label",
      previewDates.length === 521 && AVAILABLE_PREVIEW.end === "2026-10-12" && AVAILABLE_PREVIEW.start !== WINDOW.start,
      `the preview is ${AVAILABLE_PREVIEW.start}..${AVAILABLE_PREVIEW.end} (${previewDates.length} sessions), a different window from the period`
    ),
    check(
      "window_is_not_the_panel",
      (panel.sessions || []).length !== sessions.length && shared.length < sessions.length && outside.length > 0,
      `the panel has ${(panel.sessions || []).length} mornings and the period ${sessions.length}; ` +
        `${shared.length} period dates are in the panel, ${withoutOutcome.length} are not, ${outside.length} panel dates are outside the period`
    ),
  ];

  const lastPanelSession = ((panel.sessions || []).slice(-1)[0] || {}).date || null;
  const payload = {
    schema_version: SCHEMA_WINDOW,
    label:
      "The requested USD Layer 1 backtest period, 1 December 2024 to 30 November 2026: explicit bounds, every " +
      "eligible session with its 05:00 London cutoff and 24-hour endpoint, the pre-period collection lead the " +
      "lookbacks need, and the outcome gap named as a collection task. Research only.",
    research_only: true,
    as_of: "2026-12-02",
    evidence_as_of: "2026-11-24",
    window: {
      start: WINDOW.start,
      end: WINDOW.end,
      requested_start: WINDOW.start,
      requested_end: WINDOW.end,
      requested_years: WINDOW.years,
      period_mode: "FIXED_RANGE",
      first_session: firstSession,
      last_session: sessions[sessions.length - 1].date,
      calendar_days: calendarDays,
      basis: WINDOW.basis,
      eligibility_rule: WINDOW.eligibility,
      holiday_exclusions: 0,
      cutoff_local: "05:00",
      cutoff_zone: "Europe/London",
      endpoint_rule: "05:00 Europe/London on the next local calendar date",
      session_count: sessions.length,
      cutoff_offsets: offsets,
      source: SESSION_CONTRACT_FILE,
      period_authority: {
        assignment: "usd-l1-london-pit-conditional",
        version: "v0.1.2",
        confirmed_at: "2026-12-01",
        artefact: "data-gatherer docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/confirmed.spec.json",
        recorded_in_this_repository: "data/usd-layer1-inputs/gatherer-assignment-v1.json",
      },
      role: "the reporting period every readiness figure on the page is measured on",
    },
    outcome_coverage: {
      basis:
        "run-v1's committed outcomes end at its last session; a requested session after that date keeps its " +
        "place in the period and is recorded as awaiting an outcome, never removed",
      last_committed_session: lastPanelSession,
      sessions_with_outcome: shared.length,
      sessions_without_outcome: withoutOutcome.length,
      first_session_without_outcome: withoutOutcome[0] || null,
      last_session_without_outcome: withoutOutcome.length ? withoutOutcome[withoutOutcome.length - 1] : null,
      task: {
        id: `collect-outcomes-${withoutOutcome[0] || "none"}-to-${withoutOutcome.length ? withoutOutcome[withoutOutcome.length - 1] : "none"}`,
        what: `${withoutOutcome.length} session starts of the requested period have no committed outcome because run-v1 stops at ${lastPanelSession}`,
        why_the_period_does_not_move:
          "the requested bounds are recorded independently of achieved coverage (data gatherer rule: " +
          "requested period and achieved coverage are separate fields), so a missing outcome is work to do and not a reason to shorten the period",
        owner: "Backtest controller, for the outcome scoring; data collection, for the tapes it needs",
        closes_with:
          "an outcome artefact covering those sessions on the same 05:00-to-05:00 session and the same flat bands",
        counts_as: "a collection task. It is not a coverage figure and it does not move a requested date.",
      },
    },
    available_data_preview: {
      label: "Available-data preview",
      start: AVAILABLE_PREVIEW.start,
      end: AVAILABLE_PREVIEW.end,
      first_session: previewDates[0] || null,
      last_session: previewDates.length ? previewDates[previewDates.length - 1] : null,
      session_count: previewDates.length,
      basis: AVAILABLE_PREVIEW.basis,
      all_sessions_have_an_outcome: previewDates.every((date) => panelDates.has(date)),
      role:
        "a preview on the dates whose outcomes are committed; it is not the reporting period and every coverage " +
        "figure on the page stays measured on the requested period",
    },
    collection: {
      start: collectionStart,
      lead_days: WINDOW.lead_days,
      basis:
        "30 calendar days before the first session. That covers six daily observations for every five-interval " +
        "transform, 120 hourly bars for the EURUSD volatility feature, two Monday H.10 releases (each carrying five " +
        "daily values) and the Bundesbank T+1 publication bound, with slack for a long weekend.",
      unresolved: ["U11"],
    },
    sessions,
    overlap: {
      panel_file: PANEL_FILE,
      panel_sessions: (panel.sessions || []).length,
      panel_start: ((panel.sessions || [])[0] || {}).date || null,
      panel_end: lastPanelSession,
      shared_dates: shared.length,
      requested_dates_outside_panel: withoutOutcome.length,
      panel_dates_outside_window: outside.length,
      note:
        "The period is not the panel. The panel is a 725-morning replay record built from derived fields; the " +
        "period's packages are assembled from stored observations and only the dates are shared. No panel value is " +
        "reused as an input, and the 35 period sessions the panel does not reach are an outcome collection task.",
      source_role: "cross-check only",
    },
    checks: {
      status: checks.some((entry) => entry.status === "failed") ? "failed" : "passed",
      failed: checks.filter((entry) => entry.status === "failed").length,
      results: checks,
    },
  };
  if (payload.checks.status === "failed") {
    throw new Error(`input window: ${payload.checks.failed} invariant(s) failed`);
  }
  return payload;
}

function serialise(payload) {
  return `${JSON.stringify(payload, null, 2)}\n`;
}

const TARGETS = [
  { path: CONTRACT_TARGET, build: buildContract },
  { path: WINDOW_TARGET, build: buildWindow },
];

function usage() {
  return [
    "node scripts/build_usd_l1_input_contract.js",
    "node scripts/build_usd_l1_input_contract.js --check",
    "",
    `writes ${CONTRACT_TARGET}`,
    `writes ${WINDOW_TARGET}`,
    `reads ${BOOK_FILE}, ${RULES_FILE}, ${H1_DIR}/{inputs,rows}.json, ${SESSION_CONTRACT_FILE}, ${PANEL_FILE}`,
  ].join("\n");
}

function main(argv) {
  const args = { check: false };
  for (const value of argv) {
    if (value === "--check") args.check = true;
    else if (value === "--help" || value === "-h") {
      console.log(usage());
      return 0;
    } else {
      console.error(`unknown argument ${value}`);
      console.error(`\n${usage()}`);
      return 2;
    }
  }

  for (const target of TARGETS) {
    const payload = target.build();
    const text = serialise(payload);
    const absolute = path.join(ROOT, target.path);
    if (args.check) {
      if (!fs.existsSync(absolute)) {
        console.error(`${target.path} is missing. Run node scripts/build_usd_l1_input_contract.js.`);
        return 1;
      }
      if (fs.readFileSync(absolute, "utf8") !== text) {
        console.error(`${target.path} does not match a rebuild. Run node scripts/build_usd_l1_input_contract.js.`);
        return 1;
      }
      console.log(`${target.path} matches a rebuild (${payload.checks.results.length} checks, ${payload.checks.failed} failed).`);
    } else {
      fs.mkdirSync(path.dirname(absolute), { recursive: true });
      fs.writeFileSync(absolute, text);
      console.log(`${target.path}: ${payload.checks.results.length} checks, ${payload.checks.failed} failed.`);
    }
  }

  if (!args.check) {
    const contract = buildContract();
    const window = buildWindow();
    console.log(
      `window ${window.window.start}..${window.window.end}: ${window.window.session_count} sessions, ` +
        `collection from ${window.collection.start}`
    );
    console.log(
      `${contract.counts.factors} factor rows (${contract.counts.factors_with_inputs} with inputs, ` +
        `${contract.counts.factors_without_inputs} without), ${contract.counts.book_fields} book fields, ` +
        `${contract.counts.h1_inputs} H1 inputs, ${contract.counts.series} series, ` +
        `${contract.counts.unresolved} unresolved`
    );
    for (const item of contract.unresolved) {
      console.log(`  ${item.id} ${item.scope.padEnd(10)} ${item.what.slice(0, 110)}`);
    }
  }
  return 0;
}

if (require.main === module) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = {
  WINDOW,
  AVAILABLE_PREVIEW,
  SERIES,
  UNRESOLVED,
  FIELD_SERIES,
  eligibleSessions,
  weekdayOnOrAfter,
  worstReachability,
  buildContract,
  buildWindow,
  serialise,
  main,
};
