"use strict";

/**
 * The offline execution adapter for the intended 25-factor executable, over one sealed dataset version.
 *
 * It reads the sealed bundles the engine already verifies (`usd_25f_versioned_dataset`), maps each declared
 * input to the model field it may supply, and runs `intended_25f_v1.decide` on every session of the window.
 * The adapter itself scores nothing: `buildRecord` attaches the outcome block `usd_25f_intended_scoring.js`
 * produces, on the two outcome series the seal holds, under the frozen scoring contract. No trade is placed and
 * the legacy nine-input run's ready-morning count is never produced or quoted here.
 *
 * What the sealed dataset may supply is narrower than the nine declared inputs, and the mapping below says so:
 *
 *   - vix    -> vix_level                 Cboe VIX close, the level the bundle carries
 *   - front  -> us_2y_d5_bps              H.15 DGS2, five observation change
 *   - spread -> us_de_2y_spread_d5_bps    DGS2 less the Bundesbank 2.0-year spot, five common dates
 *   - real   -> us_10y_real_d5_bps        DFII10, five observation change
 *   - broad  -> broad_dollar_d5_pct       H.10 DTWEXBGS, five observation return (OD-20261224-1)
 *   - calendar -> calendar_staged         a verified CAL-RULE-2 schedule record for the session (MD-6)
 *
 * Two of the three sealed bundles that were refused as model fields are read, under the label the frozen rulebook
 * puts on each reading, and one stays refused:
 *
 *   - ice   -> no model field: the book's session momentum reads the EUR/USD and USD/JPY one-session mirrors
 *              (MD-2), not the ICE DXY 05:00 fixing, and the register never let that fixing vote
 *   - gold  -> gold_price / gold_d1_pct / gold_d5_pct, read as XAU/USD (OANDA v20 one-hour candle): a broker
 *              quote stream, labelled as such and not as the LBMA Gold Price PM auction. The rulebook row
 *              live.f6-gold-delta freezes a cached XAU/USD quote with the venue printed on the reading; the LBMA
 *              auction returns http_403 (DQ-16) and the owner confirmed private internal backtesting scope on
 *              2026-12-26, so the held, sealed tape is read with its label instead of blocking the field for ever
 *   - qqq   -> nasdaq100_price / nasdaq100_d5_pct, read from the Nasdaq official QQQ close: the QQQ series the
 *              rule itself names, while the field keeps the nasdaq100_* name the rulebook gives it. Labelled as
 *              the QQQ fund close and not as the Nasdaq-100 index
 *
 * The three fields of those two bundles (gold_d1_pct, gold_d5_pct, nasdaq100_d5_pct) were the last of the
 * twenty-four the book declares that no sealed evidence had supplied; with them read, every declared field has a
 * source on the mornings its bundle carries a record and stays absent where it does not (S-11).
 *
 * Five more fields are read off the operands the same five bundles already carry, because the book's rows declare
 * them beside the change the bundle computed:
 *
 *   - front  -> us_2y_yield             the DGS2 level: the last of the six H.15 observations in the record
 *   - real   -> us_10y_real_yield       the DFII10 level: the last of the six Treasury observations
 *   - front + spread -> de_2y_yield     the Bundesbank 2.0-year level on the spread's last common date: the sealed
 *                                       DGS2 observation for that date less the sealed spread for that date
 *   - broad  -> broad_dollar_d1_pct     the simple return between the last two H.10 DTWEXBGS observations
 *   - vix    -> vix_d5_chg              the change against the sealed VIX level five sessions earlier (absent for
 *                                       the first five sessions of the window, which have no lookback inside it)
 *
 * They are arithmetic on sealed observations, aged as the observation they came from (factor_access_v1 ages a
 * derived reading by its legs); no bundle, no series and no estimator is added by them. The F8 statement archive
 * (`data/usd-layer1-backtester/f8-fomc-statements-v1.json`, the file the fed-bias vote already reads) is handed to
 * the access record as the event reading of `live.f8-fed-bias`, so a vote the archive makes can be attributed.
 */

const dataset = require("./usd_25f_versioned_dataset");
const executable = require("../../backtester/lib/usd_layer1_backtester/intended_25f_v1");
const votesModule = require("../../backtester/lib/usd_layer1_backtester/intended_25f_votes_v1");
const engine = require("../../backtester/lib/usd_layer1_backtester/engine_v1");
const access = require("../../backtester/lib/usd_layer1_backtester/factor_access_v1");
const f8FedBias = require("../../backtester/lib/usd_layer1_backtester/f8_fed_bias");
const rulebook = require("../../backtester/lib/usd_layer1_backtester/factor_rulebook_v1");
const tapeFields = require("./usd_25f_tape_fields");
const scoringModule = require("./usd_25f_intended_scoring");

const VERSION = "usd-l1-intended-25f-offline-adapter-v1";
const DEFAULT_VERSION = 11;

/** Declared input -> model field, where the sealed evidence is the instrument the model reads. */
const FIELD_MAPPINGS = Object.freeze([
  Object.freeze({ input: "vix", field: "vix_level", how: "the bundle carries the VIX close level", decision: "F1 reads the VIX close" }),
  Object.freeze({ input: "front", field: "us_2y_d5_bps", how: "five completed H.15 DGS2 observation intervals, basis points", decision: "F2 and F19 read DGS2" }),
  Object.freeze({ input: "spread", field: "us_de_2y_spread_d5_bps", how: "five common observation intervals, change of spread in basis points", decision: "RG-1 front-end differential" }),
  Object.freeze({ input: "real", field: "us_10y_real_d5_bps", how: "five completed DFII10 observation intervals, basis points", decision: "F4 reads DFII10" }),
  Object.freeze({ input: "broad", field: "broad_dollar_d5_pct", how: "five observation intervals, simple return in percent", decision: "OD-20261224-1: FRED DTWEXBGS, labelled DTWEXBGS" })
]);

/** Sealed bundles that are evidence for the H1 contract and are refused as fields of this model. */
const REFUSED_MAPPINGS = Object.freeze([
  Object.freeze({ input: "ice", field: null, why: "the book's session momentum reads the EUR/USD and USD/JPY one-session mirrors (MD-2), not the ICE DXY 05:00 fixing; the fixing is the register's F11 observation and never a field of this model" })
]);

/**
 * The two sealed bundles whose readings the book does take, each with the label the frozen rulebook puts on it.
 *
 * The label is not a footnote: `identity` is written onto every supplied field row and into the record's own
 * identity block, because the rulebook's `frozen_choice` for both rows says the substitution is declared on the
 * face of the artefact and that the label travels with the reading. The owner confirmed private internal
 * backtesting scope on 2026-12-26, which is what lets the held, sealed bytes be read; nothing about the identity
 * of either series changes, and neither is called a bullion benchmark or the Nasdaq-100 index.
 */
const LABELLED_MAPPINGS = Object.freeze([
  Object.freeze({
    input: "gold",
    fields: Object.freeze(["gold_price", "gold_d1_pct", "gold_d5_pct"]),
    identity: "XAU/USD (OANDA v20 one-hour candle, price=M): a broker quote stream, not the LBMA Gold Price PM auction and not a COMEX settlement",
    instrument: "XAU/USD (OANDA v20 one-hour candle)",
    provider: "OANDA Corporation",
    is_official_benchmark: false,
    row: "live.f6-gold-delta",
    declaration:
      "the rulebook row's frozen_choice reads a cached XAU/USD quote with the venue printed on the reading rather than a bullion benchmark; the LBMA Gold Price PM auction returns http_403 (DQ-16) and the owner confirmed private internal backtesting scope on 2026-12-26, so the sealed OANDA XAU/USD tape is read and labelled"
  }),
  Object.freeze({
    input: "qqq",
    fields: Object.freeze(["nasdaq100_price", "nasdaq100_d5_pct"]),
    identity: "Nasdaq official QQQ close: the QQQ fund the frozen rule names, not the Nasdaq-100 index the field is named after",
    instrument: "QQQ official close",
    provider: "Nasdaq",
    is_official_benchmark: false,
    row: "live.f10-equity-versus-usd",
    declaration:
      "the rulebook row's frozen_choice says the substitution is declared on the face of the artefact; the sealed bundle is the Nasdaq official QQQ close, which is the series the rule names while the field keeps the nasdaq100_* name the rulebook gives it"
  })
]);

/**
 * The labelled mappings one dataset version is read under.
 *
 * Version 11 carries the two held bundles above and nothing declares otherwise, so the list is those two constants
 * byte for byte. A later version may declare its own labelled equity binding on the face of the committed record it
 * is pinned by (`labelled_bindings.equity`), because OD-20261224-2 names the Nasdaq-100 index and not the QQQ fund:
 * the alternative run binds the approved source to the same two vocabulary fields, and the label it carries is the
 * label written on that record. The gold leg is never replaced by a declaration: the OANDA XAU/USD tape sealed in
 * version 11 stays the gold leg of every later version.
 *
 * @param {object} loaded the reader's result for one sealed version
 * @returns {readonly object[]} the labelled mappings, gold first
 */
function labelledMappingsFor(loaded) {
  const declared = loaded && loaded.record && loaded.record.labelled_bindings;
  const equity = declared && typeof declared === "object" ? declared.equity : null;
  const gold = LABELLED_MAPPINGS.find((row) => row.input === tapeFields.GOLD_INPUT);
  if (!equity) return [gold, LABELLED_MAPPINGS.find((row) => row.input === tapeFields.QQQ_INPUT)];
  for (const key of ["input", "identity", "instrument", "provider", "row", "declaration"]) {
    if (typeof equity[key] !== "string" || !equity[key]) {
      throw new Error(`the committed record declares a labelled equity binding without a ${key}`);
    }
  }
  if (!Array.isArray(equity.fields) || !equity.fields.length) {
    throw new Error("the committed record declares a labelled equity binding with no fields");
  }
  if (equity.input === tapeFields.GOLD_INPUT || equity.input === "ice") {
    throw new Error(`the committed record binds the labelled equity leg to the ${equity.input} bundle, which is not an equity input`);
  }
  // A binding that names a source kind is checked against the source kind the seal itself records for that
  // package, so the leg is matched on what the evidence is rather than on the words of its label.
  if (typeof equity.source_kind === "string" && equity.source_kind) {
    const rows = loaded && loaded.seal && loaded.seal.extension_packages && Array.isArray(loaded.seal.extension_packages.rows)
      ? loaded.seal.extension_packages.rows
      : [];
    const sealed = rows.find((entry) => entry && entry.input === equity.input);
    if (sealed && typeof sealed.source_kind === "string" && sealed.source_kind !== equity.source_kind) {
      throw new Error(
        `the committed record binds the labelled equity leg to ${equity.source_kind}, while the sealed ${equity.input} package records ${sealed.source_kind}`
      );
    }
  }
  return [
    gold,
    Object.freeze({
      input: equity.input,
      fields: Object.freeze(equity.fields.slice()),
      identity: equity.identity,
      instrument: equity.instrument,
      provider: equity.provider,
      is_official_benchmark: equity.is_official_benchmark === true,
      row: equity.row,
      declaration: equity.declaration,
      ...(typeof equity.price_how === "string" && equity.price_how ? { price_how: equity.price_how } : {}),
      map: tapeFields.EQUITY_PROXY_FIELDS
    })
  ];
}

/** The field map of one labelled mapping: the declared map, or the table entry the input name already has. */
function proxyFieldMapOf(labelled) {
  return labelled.map || tapeFields.PROXY_FIELDS[labelled.input];
}

/**
 * The input name the run's own record gives its equity leg: `qqq` where the default two-bundle read is in force and
 * the declared input of a later version's labelled binding otherwise. Used in prose only, so that a version 11
 * record keeps the words it was written with.
 */
function equityLegName(run) {
  const row = ((run.fields && run.fields.labelled) || []).find((entry) => entry.input !== tapeFields.GOLD_INPUT);
  return row ? row.input : tapeFields.QQQ_INPUT;
}

/**
 * The magnitudes one dataset version's run is held to, version by version.
 *
 * Most of the twelve checks are invariants of the book and of the read itself: 24 fields supplied, the outcomes and
 * the gate states summing to the sessions, E2 blocking every session the gate is not open on, allowed equal to the
 * trade answers, every withheld reading older than the bound its field is declared under. Four also name a count
 * that belongs to the evidence rather than to the book: how many bundles the version seals, the window it spans,
 * how many readings its age bounds withhold and how many sessions its calendar bundle stages. Those four are
 * declared here per version, measured on the version's own first run and pinned from then on, so a later version
 * is held to its own numbers without a check being dropped and without version 11's numbers being reused. A
 * version with no entry is refused rather than checked against another version's counts.
 */
const VERSION_EXPECTATIONS = Object.freeze({
  11: Object.freeze({
    bundles_expected: 14,
    sessions: 521,
    first_session: "2024-12-02",
    last_session: "2026-11-30",
    withheld_by_age: 928,
    calendar_staged: 472
  }),
  12: Object.freeze({
    bundles_expected: 15,
    sessions: 521,
    first_session: "2024-12-02",
    last_session: "2026-11-30",
    withheld_by_age: 888,
    calendar_staged: 500
  })
});

/**
 * The prose one dataset version's record is written in, version by version. Version 11 reads its equity fields off
 * the carried QQQ bundle; version 12 reads them off the OANDA NAS100_USD broker CFD tape the owner ruling of
 * 2026-12-27 names and carries the phase 15 calendar, so its sentences say so. A version with no entry keeps
 * version 11's words, and nothing here changes a count or a check.
 */
const VERSION_PROSE = Object.freeze({
  11: Object.freeze({
    built_on: "2026-12-26",
    equity_records:
      "the gold and qqq records under the labels the frozen rulebook puts on them (OANDA XAU/USD for gold_price/gold_d1_pct/gold_d5_pct, Nasdaq official QQQ close for nasdaq100_price/nasdaq100_d5_pct)",
    withheld:
      "928 readings were withheld by the rulebook's own bounds (the four H.10 fields at 4 business days on Monday and Friday mornings, the two QQQ fields at 1 business day on the twenty mornings after a US holiday)",
    remaining_order: "then the H.10 weekly cadence that leaves two votes absent on Monday and Friday mornings, then the twenty QQQ mornings after a US holiday",
    trade_test: "broad_dollar or safe_haven on the H.10 Monday/Friday mornings, equities on the twenty QQQ mornings after a US holiday, gold on seven sessions, vix_change on one",
    not_an_index:
      "that the gold or equity readings are a bullion benchmark or the Nasdaq-100 index: the gold bundle is the OANDA XAU/USD one-hour quote and the qqq bundle is the Nasdaq official QQQ close, each labelled on the reading",
    ledger_note:
      "that the phase 12 gap ledger is restated at version 11: it counts the nine declared H1 inputs on sealed version 10, and the nine v11 bundles are those bytes"
  }),
  12: Object.freeze({
    built_on: "2026-12-27",
    equity_records:
      "the gold and nasdaq100_cfd records under the labels the frozen rulebook puts on them (OANDA XAU/USD for gold_price/gold_d1_pct/gold_d5_pct, and the OANDA NAS100_USD broker CFD quote for nasdaq100_price/nasdaq100_d5_pct under the owner ruling of 2026-12-27, which supersedes OD-19-3 for this dataset version)",
    withheld:
      "888 readings were withheld by the rulebook's own bounds: the four H.10 fields at 4 business days on Monday and Friday mornings; no equity reading is withheld by age, because the broker CFD tape's boundary print is the session's own 05:00 London close",
    remaining_order:
      "then the H.10 weekly cadence that leaves two votes absent on Monday and Friday mornings, then the gold leg on seven sessions, the equity leg on eleven sessions with no boundary bar and twenty with no five-session return, and vix_change on one",
    trade_test:
      "broad_dollar or safe_haven on the H.10 Monday/Friday mornings, gold on seven sessions, nasdaq100_price on eleven sessions with no boundary bar and nasdaq100_d5_pct on twenty with no five-session return, vix_change on one",
    not_an_index:
      "that the gold or equity readings are a bullion benchmark, the Nasdaq-100 index or an official index value: the gold bundle is the OANDA XAU/USD one-hour broker quote and the nasdaq100_cfd bundle is the OANDA NAS100_USD broker contract for difference, each labelled on the reading and neither an official benchmark",
    ledger_note:
      "that the phase 12 gap ledger is restated at version 12: it counts the nine declared H1 inputs on sealed version 10; eight of the nine v12 bundles are those bytes and the calendar is the phase 15 rebuild (500 records against 472)",
    scoring_proof:
      "the outcome scoring reads four sealed outcome series and no borrowed one: the EUR/USD one-hour tape, the broker DXY.cash bundle, the boundary prices the gold bundle's own operands carry for XAU/USD, and the boundary prices the nasdaq100_cfd bundle's own operands carry for NAS100 (a broker CFD quote, not the index); BTC/USD is declared unscored because no sealed tape carries it"
  })
});

/** The prose of one dataset version's record; a version with no entry keeps version 11's words. */
function proseFor(version) {
  return VERSION_PROSE[version] || VERSION_PROSE[11];
}

/** The declared expectations of one dataset version, or a refusal that names what is missing. */
function expectationsFor(version) {
  const expect = VERSION_EXPECTATIONS[version];
  if (!expect) {
    throw new Error(
      `no expectations are declared for dataset version ${JSON.stringify(version)}: measure its first run, add its four evidence counts to VERSION_EXPECTATIONS and pin them`
    );
  }
  return expect;
}

/** The calendar bundle supplies the staged/unknown flag MD-6 turns on, and no field. */
const CALENDAR_INPUT = "calendar";

/** The F8 statement archive is the event reading of one direction row, and is never a field. */
const F8_EVENT_ROW = "live.f8-fed-bias";
const F8_ARCHIVE = "data/usd-layer1-backtester/f8-fomc-statements-v1.json";

/**
 * Fields the book's rows declare beside the change the bundle already computes. Each is arithmetic on the sealed
 * operands of the same records; none of them adds a bundle, a series or an estimator.
 */
const DERIVED_MAPPINGS = Object.freeze([
  Object.freeze({
    field: "us_2y_yield",
    from: ["front"],
    how: "the DGS2 level: the last of the six H.15 observations the sealed front record carries"
  }),
  Object.freeze({
    field: "us_10y_real_yield",
    from: ["real"],
    how: "the DFII10 level: the last of the six Treasury observations the sealed real record carries"
  }),
  Object.freeze({
    field: "de_2y_yield",
    from: ["front", "spread"],
    how: "the Bundesbank 2.0-year level on the spread's last common observation date: the sealed DGS2 observation for that date less the sealed spread for that date"
  }),
  Object.freeze({
    field: "broad_dollar_d1_pct",
    from: ["broad"],
    how: "the simple return between the last two H.10 DTWEXBGS observations the sealed broad record carries"
  }),
  Object.freeze({
    field: "vix_d5_chg",
    from: ["vix"],
    how: "the change in index points against the sealed VIX level five sessions earlier; absent for the first five sessions of the window, which have no lookback inside it"
  })
]);

/**
 * The five packages dataset version 11 adds to the nine H1 inputs, and what each one supplies. None of them is a
 * declared H1 input: a version whose seal does not carry them supplies none of these fields and the run is the
 * version 10 run.
 */
const TAPE_MAPPINGS = tapeFields.TAPE_MAPPINGS;
const TAPE_INPUTS = tapeFields.TAPE_INPUTS;
const SERIES_INPUTS = tapeFields.SERIES_INPUTS;
const LOOKBACK_INPUT = tapeFields.LOOKBACK_INPUT;
const SERIES_MAPPINGS = Object.freeze([
  Object.freeze({ input: "usdjpy_d1_pct", field: "usdjpy_d1_pct", how: "the H.10 memo row JAPAN/YEN first print, one-session simple return in percent", decision: "MD-3 safe-haven leg; DQ-19 filed the series, aged from its print date under the declared fred_daily profile" }),
  Object.freeze({ input: "usdchf_d1_pct", field: "usdchf_d1_pct", how: "the H.10 memo row SWITZERLAND/FRANC first print, one-session simple return in percent", decision: "MD-3 confirmation leg; DQ-19 filed the series" })
]);
const LOOKBACK_MAPPING = Object.freeze({
  input: "vix_lookback_prints",
  field: "vix_d5_chg",
  how: "the session's sealed VIX close against the pre-window print five sessions earlier, on the prints the seal marks used_as_operand",
  decision: "phase 17: the first five lookbacks the v10 vix bundle cannot carry; the 2024-11-28 holiday row is carried and not used"
});

/** The RG-4 gate field: the one field the gate reads, and no sealed bundle carries it. */
const GATE_FIELD = "fx_eurusd_volatility_ratio_60s";
const GATE_ROW = "data.quality-gate-for-abstention";

/**
 * The MD-4 estimator verification of 2026-12-26, measured on the sealed EUR/USD tape.
 *
 * Two things were checked against the accepted reading (`sigma(60) / sigma(120) of hourly log returns in percent
 * ... undefined when sigma(120) is zero or either window is short`, bindings record B1 rg4_reading): the depth of
 * the window, and which way the frozen sample (n-1) convention leans at the 1.0 floor.
 */
const MD4_VERIFICATION = Object.freeze({
  checked_on: "2026-12-26",
  checked_against: "bindings record B1 rg4_reading and MD-4 declare_windowed_transform; DQ-20 IA-RG4-1 names the 60/120 windows and the 1.0 floor",
  depth: {
    definition: "sigma(60) / sigma(120) of hourly log returns x 100, both windows ending at the cut-off bar",
    closes_required: tapeFields.VOLATILITY_CLOSES,
    returns_required: tapeFields.VOLATILITY_BARS,
    finding:
      "the build before 2026-12-26 sliced 120 closes and so formed 119 returns, one short of the declared 120; corrected to 121 closes (VOLATILITY_CLOSES). The ratio changes on all 517 defined mornings and no morning's gate verdict changes: open 205, closed 312, undefined 4 before and after"
  },
  convention: {
    frozen: "sample (n-1) standard deviation, frozen by the coordinator at DQ-20",
    scaling: "at 120 returns the sample figure is 1.004193x the population one and at 60 returns 1.008439x, so the ratio runs 1.004228x the population ratio",
    measured: "sample convention opens the gate on 205 mornings, the population convention on 203; the two mornings only the sample convention opens are 2026-03-09 (1.002545 against 0.998324) and 2026-11-19 (1.003212 against 0.998988)",
    correction:
      "the earlier note called the sample convention '0.9958 times the population figure and so the stricter of the two'; that is wrong in both parts and is corrected here: the sample convention is the marginally LOOSER of the two at a floor of 1.0. The freeze stands because DQ-20 is the accepted answer and the estimator was not fitted to the gate's outcome"
  }
});


function finite(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/** Weekdays between two `YYYY-MM-DD` dates, the unit the rulebook's age profiles are written in. */
function businessDaysBetween(fromDate, toDate) {
  const from = Date.parse(`${fromDate}T00:00:00.000Z`);
  const to = Date.parse(`${toDate}T00:00:00.000Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return 0;
  let days = 0;
  for (let ms = from + 86400000; ms <= to; ms += 86400000) {
    const weekday = new Date(ms).getUTCDay();
    if (weekday !== 0 && weekday !== 6) days += 1;
  }
  return days;
}

/** Every session the sealed dataset windows, sorted. */
function sessionsOf(loaded) {
  const dates = new Set();
  for (const entry of loaded.packages) {
    for (const session of entry.sessions || []) dates.add(session);
  }
  return [...dates].sort();
}

/**
 * The five derived mappings: read off the operands of the sealed records the direct mappings already open.
 *
 * A level is the last operand of the record, a one-session return is the last two operands, and `de_2y_yield` is
 * the sealed DGS2 observation less the sealed spread on the spread's last common observation date. `vix_d5_chg`
 * is the sealed VIX level against the one five sessions earlier: the first five sessions of the window have no
 * lookback inside it and are left absent (S-11), not zero.
 *
 * @param {object} loaded the reader's result for one sealed version
 * @param {string[]|null} dates the sessions the dataset windows, sorted
 * @param {Function} put `(session, field, value, observedDate, ageDays)` into the field and meta maps
 * @param {object[]} supplied the mapping table built so far, appended to in place
 */
function derivedFields(loaded, dates, put, supplied) {
  const sessions = Array.isArray(dates) ? dates : sessionsOf(loaded);
  const indexOf = new Map(sessions.map((date, index) => [date, index]));
  const recordsByDate = new Map();
  for (const input of new Set(DERIVED_MAPPINGS.flatMap((mapping) => mapping.from))) {
    const entry = loaded.byInput[input];
    recordsByDate.set(input, new Map((entry ? entry.records : []).map((record) => [record.session_date, record])));
  }
  const recordFor = (input, date) => {
    const map = recordsByDate.get(input);
    return map ? map.get(date) || null : null;
  };
  const operandsOf = (record) => (record && Array.isArray(record.operands) ? record.operands : []);
  const lastOperand = (record) => {
    const operands = operandsOf(record);
    return operands.length ? operands[operands.length - 1] : null;
  };
  const dayOf = (operand) => (operand && typeof operand.observed_at_utc === "string" ? operand.observed_at_utc.slice(0, 10) : null);
  const counts = new Map(DERIVED_MAPPINGS.map((mapping) => [mapping.field, 0]));
  const putDerived = (date, field, value, observedDate) => {
    if (value === null || observedDate === null) return;
    if (!put(date, field, value, observedDate, businessDaysBetween(observedDate, date))) return;
    counts.set(field, counts.get(field) + 1);
  };
  for (const date of sessions) {
    const lastFront = lastOperand(recordFor("front", date));
    if (lastFront) putDerived(date, "us_2y_yield", finite(lastFront.value), dayOf(lastFront));
    const lastReal = lastOperand(recordFor("real", date));
    if (lastReal) putDerived(date, "us_10y_real_yield", finite(lastReal.value), dayOf(lastReal));
    const lastSpread = lastOperand(recordFor("spread", date));
    const spreadDate = dayOf(lastSpread);
    const frontAtSpreadDate = spreadDate
      ? operandsOf(recordFor("front", date)).find((operand) => dayOf(operand) === spreadDate) || null
      : null;
    if (lastSpread && frontAtSpreadDate) {
      const dgs2 = finite(frontAtSpreadDate.value);
      const spread = finite(lastSpread.value);
      if (dgs2 !== null && spread !== null) putDerived(date, "de_2y_yield", dgs2 - spread, spreadDate);
    }
    const broadOperands = operandsOf(recordFor("broad", date));
    if (broadOperands.length > 1) {
      const last = broadOperands[broadOperands.length - 1];
      const previous = broadOperands[broadOperands.length - 2];
      const now = finite(last.value);
      const before = finite(previous.value);
      if (now !== null && before !== null && before !== 0) {
        putDerived(date, "broad_dollar_d1_pct", (now / before - 1) * 100, dayOf(last));
      }
    }
    const index = indexOf.get(date);
    const vixNow = recordFor("vix", date);
    const vixEarlier = index !== undefined && index >= 5 ? recordFor("vix", sessions[index - 5]) : null;
    const nowLevel = vixNow ? finite(vixNow.value) : null;
    const earlierLevel = vixEarlier ? finite(vixEarlier.value) : null;
    if (nowLevel !== null && earlierLevel !== null) {
      const observedDate = typeof vixNow.observed_at_utc === "string" ? vixNow.observed_at_utc.slice(0, 10) : date;
      putDerived(date, "vix_d5_chg", nowLevel - earlierLevel, observedDate);
    }
  }
  for (const mapping of DERIVED_MAPPINGS) {
    supplied.push({
      input: mapping.from.join("+"),
      field: mapping.field,
      how: mapping.how,
      decision: "the book's own field: the rulebook row declares it beside the change the bundle carries",
      sessions: counts.get(mapping.field) || 0,
      absent_bundle: false,
      derived: true,
      from: mapping.from.slice()
    });
  }
}

/**
 * The fields and their print clocks each session of the sealed dataset can supply, after the mapping above.
 *
 * The five direct mappings read the value each bundle computed. The five derived mappings read the operands
 * those same records carry: a level is the last operand, a one-session return is the last two, and the five-session
 * VIX change is the sealed VIX level against the one five sessions earlier. A reading is aged from the observation
 * it came from; nothing is filled in where an operand or a lookback is missing.
 *
 * @param {object} loaded the reader's result for one sealed version
 * @param {string[]} [dates] the sessions the dataset windows, sorted; read from the dataset when omitted
 * @returns {{fields: Map<string, object>, meta: Map<string, Array>, calendar: Map<string, object>, supplied: object[]}}
 */
/**
 * The fields the five version 11 extension packages supply, computed here from the sealed bars and series.
 *
 * Nothing is taken from the worker's candidate files: the EUR/USD and USD/JPY fields are recomputed from the sealed
 * tape under MD-4, MD-5 and MD-2, the two H.10 memo rows are read as DQ-19 staged them and aged from their print
 * date, and the four usable VIX lookback prints extend `vix_d5_chg` into the first five sessions. A version whose
 * seal carries none of the five packages supplies none of these fields and says so.
 *
 * @param {object} loaded the reader's result for one sealed version
 * @param {string[]} dates the sessions the dataset windows, sorted
 * @param {Function} put `(session, field, value, observedDate, ageDays)`
 * @param {object[]} supplied the mapping table built so far, appended to in place
 * @returns {object} what the tapes, the series and the lookback prints supplied
 */
function tapeDependentFields(loaded, dates, put, supplied) {
  const sessions = Array.isArray(dates) ? dates : sessionsOf(loaded);
  const cutoffOf = (date) => {
    const resolved = engine.cutoffFor(date);
    return resolved.session ? resolved.session.cutoff_at_utc : null;
  };
  const summary = { tapes: {}, gate: null, overnight: null, series: {}, lookback: null, proxies: {} };
  const counts = {};
  const eurEntry = loaded.byInput["eurusd_h1_tape"] || null;
  const jpyEntry = loaded.byInput["usdjpy_h1_tape"] || null;
  if (eurEntry) {
    const result = tapeFields.eurusdTapeFields({ bars: tapeFields.barsOf(eurEntry), dates: sessions, cutoffOf, put });
    counts.fx_eurusd_momentum_1s_pct = result.counts.momentum_1s;
    counts.fx_eurusd_momentum_5s_pct = result.counts.momentum_5s;
    counts.fx_eurusd_volatility_120h_pct = result.counts.volatility_120h;
    counts.fx_eurusd_volatility_ratio_60s = result.counts.volatility_ratio;
    counts.fx_overnight_range_pips = result.counts.overnight_pips;
    counts.fx_overnight_range_position = result.counts.overnight_position;
    summary.gate = { ...result.gate };
    summary.overnight = { ...result.overnightBars };
    summary.tapes.eurusd_h1_tape = {
      bars: eurEntry.records.length,
      missing_cutoff_bar: result.missingCutoffBar.slice(),
      lookahead_violations: result.lookaheadViolations
    };
  }
  if (jpyEntry) {
    const result = tapeFields.usdjpyTapeFields({ bars: tapeFields.barsOf(jpyEntry), dates: sessions, cutoffOf, put });
    counts.fx_usdjpy_momentum_1s_pct = result.count;
    summary.tapes.usdjpy_h1_tape = { bars: jpyEntry.records.length, lookahead_violations: result.lookaheadViolations };
  }
  const proxyCounts = {};
  const labelledBindings = labelledMappingsFor(loaded);
  for (const labelled of labelledBindings) {
    const entry = loaded.byInput[labelled.input] || null;
    if (!entry) {
      proxyCounts[labelled.input] = { absent_bundle: true };
      continue;
    }
    const result = tapeFields.proxyFields({
      entry,
      map: proxyFieldMapOf(labelled),
      put,
      ageDays: businessDaysBetween
    });
    proxyCounts[labelled.input] = result.counts;
    summary.proxies[labelled.input] = {
      instrument: labelled.instrument,
      provider: labelled.provider,
      identity: labelled.identity,
      records: result.records,
      ages_business_days: { ...result.ages },
      supplied: { ...result.counts },
      stale_under_intraday_bar: Object.entries(result.ages)
        .filter(([age]) => Number(age) > 1)
        .reduce((total, [, count]) => total + count, 0)
    };
  }
  for (const mapping of TAPE_MAPPINGS) {
    supplied.push({
      ...mapping,
      sessions: counts[mapping.field] || 0,
      absent_bundle: !loaded.byInput[mapping.input],
      derived: false,
      computed_from_tape: true
    });
  }
  for (const labelled of labelledBindings) {
    const counts = proxyCounts[labelled.input] || { d5: 0, d1: 0, price: 0 };
    const map = proxyFieldMapOf(labelled);
    for (const field of labelled.fields) {
      const key = field === map.d5 ? "d5" : field === map.d1 ? "d1" : "price";
      supplied.push({
        input: labelled.input,
        field,
        how:
          key === "d5"
            ? "the bundle's own five-session simple return in percent over the boundary levels it carries"
            : key === "price"
              ? labelled.price_how ||
                "the last boundary level the record carries: the 05:00 London close of the one-hour bar (gold) or the official close (QQQ)"
              : "the simple return between the last two boundary levels of the same record, in percent",
        decision: labelled.declaration,
        identity: labelled.identity,
        instrument: labelled.instrument,
        provider: labelled.provider,
        is_official_benchmark: labelled.is_official_benchmark === true,
        sessions: counts[key] || 0,
        derived: false,
        labelled_proxy: true
      });
    }
  }
  for (const mapping of SERIES_MAPPINGS) {
    const entry = loaded.byInput[mapping.input] || null;
    if (!entry) {
      supplied.push({ ...mapping, sessions: 0, absent_bundle: true, derived: false });
      summary.series[mapping.field] = 0;
      continue;
    }
    const result = tapeFields.seriesFields({ entry, field: mapping.field, put, ageDays: businessDaysBetween });
    summary.series[mapping.field] = result.count;
    supplied.push({ ...mapping, sessions: result.count, absent_bundle: false, derived: false });
  }
  const lookbackEntry = loaded.byInput[LOOKBACK_INPUT] || null;
  if (lookbackEntry) {
    const vixEntry = loaded.byInput.vix || null;
    const levels = new Map(((vixEntry && vixEntry.records) || []).map((record) => [record.session_date, finite(record.value)]));
    const result = tapeFields.lookbackFields({
      entry: lookbackEntry,
      dates: sessions,
      levelOf: (date) => (levels.has(date) ? levels.get(date) : null),
      put
    });
    summary.lookback = { prints: lookbackEntry.records.length, used: result.used, not_used: result.notUsed.map((row) => ({ ...row })) };
    const row = supplied.find((entry) => entry.field === "vix_d5_chg");
    if (row) {
      row.sessions += result.used;
      row.lookback = { print_package: LOOKBACK_INPUT, prints: lookbackEntry.records.length, used: result.used, not_used: result.notUsed.length };
    }
  }
  return summary;
}

function fieldsOf(loaded, dates = null) {
  const fields = new Map();
  const meta = new Map();
  const calendar = new Map();
  const supplied = [];
  const withheld = new Map();
  /**
   * Write one reading into the morning's field map, after the rulebook's own age bound for that field.
   *
   * A reading older than the profile its field is declared under is **not supplied**: the frozen rulebook's
   * `usability.expires` ends the row's reading and the accepted bindings (B1 `INTEGRITY_STATES`, B2
   * `effect_on_the_book`) book it absent rather than as a zero or a stale vote. The withheld reading is counted
   * and reported so the gap is visible where the value is not. `put` returns whether the reading was supplied.
   */
  const put = (session, field, value, observedDate, ageDays) => {
    const bound = rulebook.maxAgeBusinessDays(field);
    if (bound !== null && Number.isFinite(ageDays) && ageDays > bound) {
      const entry = withheld.get(field) || { field, bound, sessions: 0, ages: {} };
      entry.sessions += 1;
      entry.ages[ageDays] = (entry.ages[ageDays] || 0) + 1;
      withheld.set(field, entry);
      return false;
    }
    if (!fields.has(session)) fields.set(session, {});
    if (!meta.has(session)) meta.set(session, []);
    fields.get(session)[field] = value;
    meta.get(session).push([field, observedDate, ageDays]);
    return true;
  };
  for (const mapping of FIELD_MAPPINGS) {
    const entry = loaded.byInput[mapping.input];
    if (!entry) {
      supplied.push({ ...mapping, sessions: 0, absent_bundle: true });
      continue;
    }
    let count = 0;
    for (const record of entry.records) {
      const value = finite(record.value);
      if (value === null || typeof record.session_date !== "string") continue;
      const observedDate = typeof record.observed_at_utc === "string" ? record.observed_at_utc.slice(0, 10) : record.session_date;
      if (put(record.session_date, mapping.field, value, observedDate, businessDaysBetween(observedDate, record.session_date))) count += 1;
    }
    supplied.push({ ...mapping, sessions: count, absent_bundle: false, derived: false });
  }
  derivedFields(loaded, dates, put, supplied);
  const extended = tapeDependentFields(loaded, dates, put, supplied);
  const entry = loaded.byInput[CALENDAR_INPUT];
  if (entry) {
    for (const record of entry.records) {
      if (typeof record.session_date !== "string") continue;
      calendar.set(record.session_date, {
        value: finite(record.value),
        state: record.cal_rule_2 && record.cal_rule_2.state ? record.cal_rule_2.state : null,
        verified: Boolean(record.cal_rule_2 && record.cal_rule_2.state === "verified")
      });
    }
  }
  return { fields, meta, calendar, supplied, extended, withheld: [...withheld.values()] };
}

/**
 * Run the intended executable over every session of one sealed dataset version.
 *
 * @param {object} [options]
 * @param {number} [options.version] dataset version, 10 unless named
 * @param {string} [options.root] dashboard repository root
 * @param {object} [options.loaded] a dataset read already made by a caller (tests)
 * @returns {object} the run record: per-session outcomes, what each outcome was refused by, the fields the
 *   dataset could and could not supply, and the checks that say so
 */
function runOverSealed({ version = DEFAULT_VERSION, root = dataset.ROOT, loaded = null } = {}) {
  const read = loaded || dataset.loadSealedDataset({ version, root });
  if (!read.ok) {
    return {
      version: VERSION,
      dataset_version: version,
      ok: false,
      reason: read.reason,
      refusals: read.refusals,
      sessions: 0
    };
  }
  const dates = sessionsOf(read);
  const mapped = fieldsOf(read, dates);
  const perSession = [];
  const outcomes = { allowed: 0, blocked: 0, abstained: 0 };
  const failedChecks = {};
  const absentBySignal = Object.fromEntries(
    votesModule.SIGNAL_IDS.map((signal) => [signal, { usable_sessions: 0, absent_sessions: 0 }])
  );
  const gateStates = { open: 0, closed: 0, undefined: 0 };
  const bandCounts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let tradeAnswers = 0;
  const provenance = { sessions_blocked: 0, by_signal: {}, by_row: {}, missing_inputs: {} };
  const archive = f8FedBias.loadArchive();
  let f8Statements = 0;
  let calendarStaged = 0;
  for (const date of dates) {
    const fields = mapped.fields.get(date) || {};
    const meta = mapped.meta.get(date) || [];
    const calendar = mapped.calendar.get(date) || null;
    const resolved = engine.cutoffFor(date);
    const cutoffAtUtc = resolved.session ? resolved.session.cutoff_at_utc : null;
    const label = f8FedBias.labelAsOf(archive, { cutoffUtc: cutoffAtUtc });
    const events = { [F8_EVENT_ROW]: { available: label.available === true } };
    if (label.available === true) f8Statements += 1;
    const session = { date, cutoff_at_utc: cutoffAtUtc, inputs: { ...fields }, input_meta: meta.map((row) => row.slice()) };
    const morning = access.assessMorning(session, { events });
    const record = executable.decide({
      date,
      fields,
      cutoffAtUtc,
      calendarStaged: Boolean(calendar && calendar.verified),
      session,
      morning,
      events,
      source: "offline"
    });
    outcomes[record.outcome] = (outcomes[record.outcome] || 0) + 1;
    for (const check of record.failed_checks) failedChecks[check] = (failedChecks[check] || 0) + 1;
    const absentHere = new Set(record.absent_signals.map((entry) => entry.signal));
    for (const signal of votesModule.SIGNAL_IDS) {
      if (absentHere.has(signal)) absentBySignal[signal].absent_sessions += 1;
      else absentBySignal[signal].usable_sessions += 1;
    }
    if (record.failed_checks.includes("E3")) {
      provenance.sessions_blocked += 1;
      const e3 = record.checks.find((check) => check.id === "E3");
      for (const offender of (e3 ? e3.offenders : [])) {
        const signal = String(offender).split(":")[0];
        provenance.by_signal[signal] = (provenance.by_signal[signal] || 0) + 1;
        const owner = rulebook.ownerOfSignal(signal);
        const factor = owner ? morning.factors.find((row) => row.id === owner) : null;
        if (!factor || factor.state === access.STATES.VALID_UNCHANGED) continue;
        provenance.by_row[factor.id] = (provenance.by_row[factor.id] || 0) + 1;
        const missing = factor.inputs
          .filter((input) => input.state !== access.INPUT_STATES.FRESH)
          .map((input) => `${input.key} (${input.state})`);
        for (const entry of missing) provenance.missing_inputs[entry] = (provenance.missing_inputs[entry] || 0) + 1;
      }
    }
    const gateKey = record.gate.status === "open" ? "open" : record.gate.status === "closed" ? "closed" : "undefined";
    gateStates[gateKey] += 1;
    if (record.outcome !== "blocked" && record.band !== null && record.band !== undefined) bandCounts[record.band] = (bandCounts[record.band] || 0) + 1;
    if (record.trade && record.trade.answer === true) tradeAnswers += 1;
    if (record.calendar_staged) calendarStaged += 1;
    perSession.push({
      date,
      outcome: record.outcome,
      direction: record.direction,
      band: record.band,
      net_score: record.net_score,
      failed_checks: record.failed_checks,
      usable_signals: record.usable_signals,
      usable_families: record.usable_families,
      gate: record.gate.status,
      gate_value: record.gate.value,
      calendar_staged: record.calendar_staged
    });
  }
  const suppliedFields = mapped.supplied.map((row) => row.field);
  const vocabulary = 24;
  // The seal names its own extension packages where it carries that block (both version 11 and later ones do), so
  // the split between declared inputs and extension packages is read off the seal rather than assumed here.
  const declaredExtensions =
    read.seal && read.seal.extension_packages && Array.isArray(read.seal.extension_packages.inputs)
      ? read.seal.extension_packages.inputs
      : TAPE_INPUTS.concat(SERIES_INPUTS, [LOOKBACK_INPUT]);
  // The input the equity leg is read from in this version: `qqq` for version 11, the declared binding for a later one.
  const equityInput =
    labelledMappingsFor(read)
      .map((row) => row.input)
      .find((input) => input !== tapeFields.GOLD_INPUT) || tapeFields.QQQ_INPUT;
  return {
    version: VERSION,
    dataset_version: version,
    seal: {
      seal_id: read.seal ? read.seal.seal_id : null,
      set_sha256: read.seal ? read.seal.set_sha256 : null,
      seal_sha256: read.seal_check ? read.seal_check.sha256 : null,
      bundles_verified: read.packages.length,
      bundles_expected: read.seal && Array.isArray(read.seal.packages) ? read.seal.packages.length : 0,
      bundles_refused: read.refusals.length,
      h1_inputs: read.packages.filter((entry) => !declaredExtensions.includes(entry.input)).length,
      extension_packages: read.packages.filter((entry) => declaredExtensions.includes(entry.input)).length
    },
    sessions: perSession.length,
    first_session: perSession.length ? perSession[0].date : null,
    last_session: perSession.length ? perSession[perSession.length - 1].date : null,
    fields: {
      vocabulary,
      supplied_by_the_sealed_dataset: suppliedFields.length,
      supplied: mapped.supplied.map((row) => ({
        input: row.input,
        field: row.field,
        how: row.how,
        decision: row.decision,
        sessions: row.sessions,
        derived: row.derived === true,
        ...(row.computed_from_tape === true ? { computed_from_tape: true } : {}),
        ...(row.lookback ? { lookback: { ...row.lookback } } : {}),
        ...(row.from ? { from: row.from.slice() } : {}),
        ...(row.labelled_proxy === true
          ? {
              labelled_proxy: true,
              identity: row.identity,
              instrument: row.instrument,
              provider: row.provider,
              is_official_benchmark: row.is_official_benchmark === true
            }
          : {})
      })),
      refused: REFUSED_MAPPINGS.map((row) => ({ ...row })),
      labelled: labelledMappingsFor(read).map((row) => ({
        input: row.input,
        fields: row.fields.slice(),
        identity: row.identity,
        instrument: row.instrument,
        provider: row.provider,
        is_official_benchmark: row.is_official_benchmark === true,
        row: row.row,
        declaration: row.declaration
      })),
      extended: mapped.extended,
      never_supplied: votesModule.FIELDS_READ.filter((field) => !suppliedFields.includes(field)),
      withheld_by_age: mapped.withheld
        .slice()
        .sort((left, right) => right.sessions - left.sessions || left.field.localeCompare(right.field))
        .map((row) => ({
          field: row.field,
          max_age_business_days: row.bound,
          sessions_withheld: row.sessions,
          ages_business_days: { ...row.ages },
          why:
            "the reading is older than the age profile its field is declared under: the frozen rulebook's usability.expires ends the row's reading and the accepted bindings book it absent (null), never a zero vote and never a stale vote"
        })),
      never_supplied_note:
        `every field the twelve votes read that the sealed dataset does not supply on any session: none, once the gold and ${equityInput} bundles are read under the label the frozen rulebook puts on each reading. A field whose bundle carries no record on a morning is absent on that morning (S-11), which is a gap of the morning and not of the vocabulary`
    },
    gate: {
      input: GATE_FIELD,
      row: GATE_ROW,
      states: gateStates,
      estimator: "MD-4 with DQ-20 IA-RG4-1: sample (n-1) standard deviation of the last 60 one-hour log returns x 100 over the last 120 (121 closes), at the 05:00 Europe/London cut-off bar, rounded to 6 dp; RG-4 opens at the frozen floor",
      verification: MD4_VERIFICATION,
      floor: tapeFields.VOLATILITY_FLOOR,
      source: mapped.extended.gate
        ? "computed from the sealed EUR/USD one-hour tape (eurusd_h1_tape) for every session whose cut-off bar closes within 60 minutes of the cut-off"
        : "no sealed tape is in this dataset version, so the RG-4 ratio is undefined on every session and the gate fails closed (S-13)",
      overnight_window: {
        hours: tapeFields.OVERNIGHT_WINDOW_HOURS,
        bars_min: mapped.extended.overnight ? mapped.extended.overnight.min : null,
        bars_max: mapped.extended.overnight ? mapped.extended.overnight.max : null,
        below_pip_floor: mapped.extended.overnight ? mapped.extended.overnight.below_floor : null,
        pip_floor: tapeFields.MIN_RANGE_PIPS
      },
      note: mapped.extended.gate
        ? `the RG-4 ratio is computed from the sealed tape on ${gateStates.open + gateStates.closed} of ${perSession.length} sessions: open on ${gateStates.open}, closed on ${gateStates.closed}, undefined on ${gateStates.undefined} (no cut-off bar within 60 minutes)`
        : "the RG-4 ratio is not a field of the sealed dataset, so the gate is undefined on every session and fails closed"
    },
    events: {
      row: F8_EVENT_ROW,
      archive: F8_ARCHIVE,
      sessions_with_a_statement_at_the_cutoff: f8Statements,
      note: "the fed-bias vote reads this archive already; the access record is given the same label availability so a vote the archive makes is attributed to its row"
    },
    provenance,
    outcomes,
    failed_checks: failedChecks,
    signals: absentBySignal,
    calendar: { staged_sessions: calendarStaged, note: "a session is staged when its sealed calendar record is verified under CAL-RULE-2 (MD-6)" },
    band_counts: bandCounts,
    trade_answers: tradeAnswers,
    per_session: perSession,
    checks: [],
    ok: false
  };
}

/** Signals that were usable on every session of the run. */
function votingSignalsUsableEverySession(run) {
  return Object.entries(run.signals)
    .filter(([, counts]) => counts.usable_sessions === run.sessions)
    .map(([signal]) => signal);
}

/** One line of `key count` pairs, in descending count order, for a check detail. */
function flatCounts(counts) {
  const entries = Object.entries(counts || {});
  if (!entries.length) return "none";
  return entries
    .sort((a, b) => b[1] - a[1])
    .map(([key, value]) => `${key} ${value}`)
    .join("; ");
}

/** Twelve checks over one run: what the record may say, and what it may not. */
function checksOf(run, definition) {
  const supplied = run.fields.supplied.map((row) => row.field);
  const usableEverySession = votingSignalsUsableEverySession(run);
  const expected = ["us_2y", "real_yield", "relative_front_end", "vix_level", "fed_bias"];
  const withheld = run.fields.withheld_by_age.reduce((total, row) => total + row.sessions_withheld, 0);
  const expect = expectationsFor(run.dataset_version);
  return [
    {
      id: "X1",
      holds: run.seal.bundles_verified === run.seal.bundles_expected && run.seal.bundles_refused === 0 && run.seal.bundles_expected === expect.bundles_expected,
      detail: `${run.seal.bundles_verified} of ${run.seal.bundles_expected} sealed bundles verified against seal ${run.seal.seal_id} (${run.seal.h1_inputs} declared H1 inputs and ${run.seal.extension_packages} extension packages), ${run.seal.bundles_refused} refused`
    },
    {
      id: "X2",
      holds: run.sessions === expect.sessions && run.first_session === expect.first_session && run.last_session === expect.last_session,
      detail: `${run.sessions} sessions, ${run.first_session}..${run.last_session}`
    },
    {
      id: "X3",
      holds:
        run.fields.vocabulary === definition.vocabulary &&
        run.fields.supplied_by_the_sealed_dataset === 24 &&
        run.fields.refused.length === 1 &&
        run.fields.never_supplied.length === 0 &&
        run.fields.labelled.length === 2,
      detail: `${run.fields.supplied_by_the_sealed_dataset} of the ${definition.vocabulary} fields the book declares have a source in the sealed dataset (5 as the H1 bundles computed them, 5 off the operands the same records carry, 7 computed here from the sealed tapes, 2 from the sealed H.10 memo series, 5 off the gold and ${equityLegName(run)} records under their declared labels), ${run.fields.never_supplied.length} of the ${definition.votes_read} fields the twelve votes read are absent from the vocabulary, and 1 of its bundles (ice) is refused as a model field by name`
    },
    {
      id: "X4",
      holds:
        run.gate.states.open + run.gate.states.closed + run.gate.states.undefined === run.sessions &&
        run.gate.states.open > 0 &&
        run.failed_checks.E2 === run.sessions - run.gate.states.open,
      detail: `RG-4 read from the sealed tape: open on ${run.gate.states.open}, closed on ${run.gate.states.closed}, undefined on ${run.gate.states.undefined} of ${run.sessions} sessions; E2 blocked ${run.failed_checks.E2}`
    },
    {
      id: "X5",
      holds:
        run.outcomes.allowed === run.trade_answers &&
        run.outcomes.allowed + run.outcomes.abstained + run.outcomes.blocked === run.sessions &&
        run.outcomes.allowed > 0,
      detail: `allowed ${run.outcomes.allowed}, abstained ${run.outcomes.abstained}, blocked ${run.outcomes.blocked} of ${run.sessions}; a morning is allowed only when all six checks pass, so allowed equals the ${run.trade_answers} trade answers: the band-3 trade test needs band 3 or above, an open gate, a usable event family and all twelve signals`
    },
    {
      id: "X11",
      holds:
        run.provenance.sessions_blocked === run.failed_checks.E3 &&
        run.failed_checks.E3 < run.sessions &&
        Object.keys(run.provenance.by_signal).every((signal) => ["vix_level", "session_momentum"].includes(signal)),
      detail: `E3 blocked ${run.failed_checks.E3} of ${run.sessions} sessions on provenance: ${flatCounts(run.provenance.missing_inputs)}`
    },
    {
      id: "X12",
      holds:
        withheld === expect.withheld_by_age &&
        run.fields.withheld_by_age.every((row) => row.max_age_business_days !== null && row.sessions_withheld > 0) &&
        run.fields.withheld_by_age.every((row) =>
          Object.keys(row.ages_business_days).every((age) => Number(age) > row.max_age_business_days)),
      detail: `${withheld} readings were withheld by the rulebook's own age bounds (the four H.10 fields at 4 business days: ${flatCounts(
        Object.fromEntries(run.fields.withheld_by_age.filter((row) => row.max_age_business_days === 4).map((row) => [row.field, row.sessions_withheld]))
      )}; the two ${equityLegName(run) === tapeFields.QQQ_INPUT ? "QQQ" : `${equityLegName(run)} equity`} fields at 1 business day: ${flatCounts(
        Object.fromEntries(run.fields.withheld_by_age.filter((row) => row.max_age_business_days === 1).map((row) => [row.field, row.sessions_withheld]))
      )}), and each is booked absent rather than voted or zeroed`
    },
    {
      id: "X6",
      holds: run.calendar.staged_sessions === expect.calendar_staged && run.band_counts !== null,
      detail: `calendar staged on ${run.calendar.staged_sessions} of ${run.sessions} sessions under CAL-RULE-2; the calls that reached a band are ${flatCounts(run.band_counts)}, and a band 5 needs a staged calendar (cap 2)`
    },
    {
      id: "X7",
      holds:
        definition.families.length === 6 &&
        definition.signal_count === 12 &&
        definition.bands.length === 5 &&
        definition.caps.length === 2 &&
        definition.eligibility.min_usable_signals === 6 &&
        definition.eligibility.min_usable_families === 4,
      detail: `${definition.families.length} families, ${definition.signal_count} signals, ${definition.bands.length} bands, ${definition.caps.length} caps, eligibility ${definition.eligibility.min_usable_signals} signals / ${definition.eligibility.min_usable_families} families`
    },
    {
      id: "X8",
      holds:
        definition.safeguards.length === 21 &&
        Boolean(definition.md_binding) &&
        Object.keys(definition.md_binding).length === 8,
      detail: `${definition.safeguards.length} safeguards bound to code; ${Object.keys(definition.md_binding).length} accepted decisions bound`
    },
    {
      id: "X9",
      holds: usableEverySession.length === expected.length && expected.every((signal) => usableEverySession.includes(signal)),
      detail: `usable on every session: ${usableEverySession.join(", ")}; broad_dollar is usable on ${run.signals.broad_dollar.usable_sessions} of ${run.sessions} and safe_haven on ${run.signals.safe_haven.usable_sessions}, because the H.10 weekly release leaves a Monday or Friday morning's print outside the fred_daily four-business-day bound`
    },
    {
      id: "X10",
      holds: supplied.length === 24 && run.trade_answers === run.outcomes.allowed,
      detail: `the run supplies all ${supplied.length} declared fields, answers ${run.trade_answers} trades on ${run.outcomes.allowed} allowed mornings and quotes no nine-input ready-morning count`
    }
  ];
}

/**
 * The record a builder commits: the model definition, the adapter's mapping, the run and its eleven checks.
 *
 * @param {object} [options]
 * @param {number} [options.version] dataset version
 * @param {string} [options.root] dashboard repository root
 * @param {object} [options.loaded] a dataset read already made by a caller
 */
function buildRecord({ version = DEFAULT_VERSION, root = dataset.ROOT, loaded = null } = {}) {
  const read = loaded || dataset.loadSealedDataset({ version, root });
  const run = runOverSealed({ version, root, loaded: read });
  if (run.sessions === 0) {
    return {
      schema_version: "usd-l1-usd-25f-intended-executable-v1",
      built_on: "2026-12-26",
      research_only: true,
      builder: "scripts/build_usd_25f_intended_executable.js [--check]",
      ok: false,
      reason: run.reason || "the sealed dataset could not be read",
      refusals: run.refusals || []
    };
  }
  const definition = executable.modelDefinition();
  const prose = proseFor(version);
  const checks = checksOf(run, { ...definition, vocabulary: run.fields.vocabulary, votes_read: votesModule.FIELDS_READ.length });
  const scoring = scoringModule.scoreRun({ perSession: run.per_session, loaded: read, root, version: run.dataset_version });
  const live = run.per_session.filter((row) => row.outcome !== "blocked");
  const calledRows = live.filter((row) => row.band !== null);
  const called = calledRows.length;
  const bullish = calledRows.filter((row) => row.direction === "BULLISH").length;
  const bearish = calledRows.filter((row) => row.direction === "BEARISH").length;
  const abstainedNoCall = live.length - called;
  const blockedWithBand = run.per_session.filter((row) => row.outcome === "blocked" && row.band !== null).length;
  return {
    schema_version: "usd-l1-usd-25f-intended-executable-v1",
    built_on: prose.built_on,
    research_only: true,
    builder: "scripts/build_usd_25f_intended_executable.js [--check]",
    purpose:
      `the intended 25-factor executable and its offline execution over sealed dataset version ${run.dataset_version} (${run.seal.seal_id}): the twelve votes, six families, five bands, two caps, eligibility rule, safeguards and trade test the frozen decision rules and rulebook define, run on the fields the sealed evidence may supply and on no others`,
    authority:
      "research_only_no_rule_approved_no_pa1_signed_no_trade_placed; outcomes are scored as research arithmetic on declared benchmarks and no figure is an approval or an edge claim; the eight MD answers are the owner acceptances carried by usd-25f-implementation-requirements-v1.json",
    model: definition,
    adapter: {
      version: run.version,
      dataset_version: run.dataset_version,
      seal: { ...run.seal },
      fields: { ...run.fields },
      gate: { ...run.gate },
      events: { ...run.events },
      derived: DERIVED_MAPPINGS.map((mapping) => ({ ...mapping, from: mapping.from.slice() }))
    },
    run: {
      sessions: run.sessions,
      first_session: run.first_session,
      last_session: run.last_session,
      outcomes: { ...run.outcomes },
      failed_checks: { ...run.failed_checks },
      signals: { ...run.signals },
      calendar: { ...run.calendar },
      band_counts: run.band_counts,
      trade_answers: run.trade_answers,
      provenance: {
        sessions_blocked_at_E3: run.provenance.sessions_blocked,
        by_signal: { ...run.provenance.by_signal },
        by_row: { ...run.provenance.by_row },
        missing_inputs: { ...run.provenance.missing_inputs }
      }
    },
    per_session: run.per_session,
    headline:
      `${run.sessions} sessions run over sealed dataset version ${run.dataset_version} (${run.seal.seal_id}): ${run.outcomes.allowed} allowed, ${run.outcomes.abstained} abstained, ${run.outcomes.blocked} blocked. The RG-4 gate is read from the sealed EUR/USD tape (open ${run.gate.states.open}, closed ${run.gate.states.closed}, undefined ${run.gate.states.undefined}); ${called} of the ${live.length} mornings that pass E1 to E4 carry a research call (${bullish} bullish, ${bearish} bearish, bands ${flatCounts(run.band_counts)}) and ${abstainedNoCall} abstain inside the deadband; ${blockedWithBand} further mornings compute a band but stay blocked at E2 or E3; ${run.trade_answers} answer a trade and all ${run.outcomes.allowed} of them are allowed, because on those mornings all twelve signals are usable, the band is 3 or above, the gate is open and the event family can vote`,
    checks,
    ok: checks.every((check) => check.holds === true),
    what_this_proves: [
      "the intended book's arithmetic exists as executable code: 12 votes from the declared fields under MD-1..MD-8, 6 family means, the 0.20 deadband, 5 conviction bands, 2 caps, the 6-signal / 4-family eligibility rule and the band-3 trade test",
      `the offline adapter reads sealed dataset version ${run.dataset_version} through the engine's own reader and verifies ${run.seal.bundles_verified} of ${run.seal.bundles_expected} bundles against seal ${run.seal.seal_id} before reading a value`,
      `the sealed dataset supplies all 24 declared model fields: 5 as the H1 bundles computed them, 5 off the operands those same records carry, 7 computed here from the sealed EUR/USD and USD/JPY one-hour tapes, 2 from the sealed H.10 memo series, and 5 off ${prose.equity_records}; ice alone stays refused by name`,
      "all 12 voting signals are computable from the sealed dataset, on the mornings their bundles carry a usable record: 5 signals are usable on all 521 sessions (us_2y, real_yield, relative_front_end, vix_level, fed_bias) and the others on the 295 to 520 sessions the evidence reaches",
      `the RG-4 gate is defined on ${run.gate.states.open + run.gate.states.closed} of ${run.sessions} sessions and open on ${run.gate.states.open}: ${live.length} mornings pass E1 to E4, ${called} of them carry a direction and a band, and ${run.trade_answers} answer a trade`,
      `E2 blocks ${run.failed_checks.E2} sessions where the gate is closed or undefined and E3 blocks ${run.provenance.sessions_blocked} on provenance (${flatCounts(run.provenance.missing_inputs)})`,
      `a reading older than the age profile its field is declared under is booked absent, never voted and never zeroed: ${prose.withheld}`,
      ...(prose.scoring_proof ? [prose.scoring_proof] : []),
      "the safeguards S-01..S-21 are bound to the code that enforces them",
      "the run is deterministic: the same seal and the same mapping produce the same record byte for byte"
    ],
    remaining: {
      note:
        `the inputs that still keep sessions from being called or traded, in the order they block: the RG-4 gate, then the six sessions E3 refuses, ${prose.remaining_order}`,
      gate: {
        field: GATE_FIELD,
        row: GATE_ROW,
        sessions_blocked: run.failed_checks.E2 || 0,
        states: { ...run.gate.states },
        source: run.gate.source,
        estimator: run.gate.estimator
      },
      provenance: {
        sessions_blocked: run.provenance.sessions_blocked,
        missing_inputs: { ...run.provenance.missing_inputs }
      },
      vote_fields_absent: run.fields.never_supplied.slice(),
      by_input: [
        {
          field: GATE_FIELD,
          row: GATE_ROW,
          sessions_blocked: run.failed_checks.E2 || 0,
          why: `the RG-4 gate field is computed from the sealed tape: closed on ${run.gate.states.closed} sessions and undefined on ${run.gate.states.undefined} (no cut-off bar within 60 minutes), which is what E2 blocks`
        },
        ...Object.entries(run.provenance.missing_inputs).map(([key, count]) => {
          const match = /^(.*) \((.*)\)$/.exec(key);
          return {
            field: match ? match[1] : key,
            state: match ? match[2] : null,
            sessions_blocked: count,
            why: match && match[2] === "stale"
              ? "present in the sealed bundle but older than its declared age profile on these sessions (E3)"
              : "absent from the sealed bundle on these sessions (E3)"
          };
        })
      ],
      absent_signals: votesModule.SIGNALS.filter((signal) => (run.signals[signal.id] || {}).usable_sessions === 0).map((signal) => ({
        signal: signal.id,
        family: signal.family,
        factor_id: signal.factor_id,
        fields: signal.fields.slice(),
        absent_sessions: run.signals[signal.id].absent_sessions
      })),
      trade_test:
        `the band-3 trade test (S-18) needs band 3 or above, an open gate, a usable event family and all twelve signals: ${run.trade_answers} of ${run.sessions} mornings meet it and every one of them is allowed; ${called - run.outcomes.allowed} further mornings carry a research call and stop at E6 because a signal is absent on them (${prose.trade_test})`,
      withheld_by_age: run.fields.withheld_by_age.map((row) => ({
        field: row.field,
        max_age_business_days: row.max_age_business_days,
        sessions_withheld: row.sessions_withheld,
        ages_business_days: { ...row.ages_business_days }
      })),
      calls: {
        mornings_with_a_call: called,
        bullish,
        bearish,
        deadband_abstentions: abstainedNoCall,
        blocked_mornings_with_a_band: blockedWithBand,
        bands: { ...run.band_counts },
        note: "a research call is a direction and a band from the frozen rules; it is not a trade and is not sized; the outcome scoring attached to this record is research arithmetic on declared benchmarks and carries its own denominator and Wilson lower bound"
      }
    },
    not_claimed: [
      "that any factor is ready, any requirement satisfied or any rule approved: no rule is approved and PA-1 is unsigned",
      "any validated edge or published accuracy: the outcome scoring is research arithmetic on a declared benchmark and no figure here is an approval, a licence or an edge claim",
      "any trade: the trade answer is the frozen rule's research answer and no size, price, stop or order exists",
      prose.not_an_index,
      "that a research call is a validated edge: the directions and bands are the frozen rules' own research output and the accuracy beside them carries its own denominator and lower bound",
      "the legacy nine-input run or its counts: this is the intended 25-factor book, and the nine-input ready-morning figure is neither produced nor quoted here",
      "that a refused bundle is a substitute: ice may not stand in for the fields the owner decision names",
      "that a source is licensed: the OANDA, Cboe, Nasdaq-100, ICE and LBMA/IBA lanes stay open with the owner, and reading held bytes for private internal research is not a licence",
      "that the FTMO MT5 lane was needed or used: the source question settles on OANDA v3 REST H1 mid and the FTMO route is prepared, gated and not executed",
      prose.ledger_note
    ],
    scoring
  };
}

module.exports = {
  VERSION,
  DEFAULT_VERSION,
  SCHEMA_VERSION: "usd-l1-usd-25f-intended-executable-v1",
  FIELD_MAPPINGS,
  DERIVED_MAPPINGS,
  TAPE_MAPPINGS,
  TAPE_INPUTS,
  SERIES_INPUTS,
  SERIES_MAPPINGS,
  LOOKBACK_INPUT,
  LOOKBACK_MAPPING,
  tapeDependentFields,
  GATE_FIELD,
  GATE_ROW,
  F8_EVENT_ROW,
  F8_ARCHIVE,
  derivedFields,
  REFUSED_MAPPINGS,
  LABELLED_MAPPINGS,
  labelledMappingsFor,
  proxyFieldMapOf,
  VERSION_EXPECTATIONS,
  expectationsFor,
  MD4_VERIFICATION,
  CALENDAR_INPUT,
  businessDaysBetween,
  sessionsOf,
  fieldsOf,
  runOverSealed,
  votingSignalsUsableEverySession,
  checksOf,
  buildRecord
};




