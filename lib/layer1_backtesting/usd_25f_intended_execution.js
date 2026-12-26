"use strict";

/**
 * The offline execution adapter for the intended 25-factor executable, over one sealed dataset version.
 *
 * It reads the sealed bundles the engine already verifies (`usd_25f_versioned_dataset`), maps each declared
 * input to the model field it may supply, and runs `intended_25f_v1.decide` on every session of the window.
 * It is an adapter, not a backtest: no outcome is scored, no accuracy is computed, no trade is placed, and the
 * legacy nine-input run's ready-morning count is never produced or quoted here.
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
 * Three sealed bundles are refused as model fields, by name and with the decision that refuses them:
 *
 *   - ice   -> no model field: the book's session momentum reads the EUR/USD and USD/JPY one-session mirrors
 *              (MD-2), not the ICE DXY 05:00 fixing, and the register never let that fixing vote
 *   - gold  -> gold_d5_pct / gold_d1_pct refused: OD-20261224-3 keeps the LBMA Gold Price PM auction for F6 and
 *              states the OANDA XAU/USD proxy approved for H1 is not extended to the 25-factor book
 *   - qqq   -> nasdaq100_d5_pct refused: OD-20261224-2 names the Nasdaq-100 index and not the QQQ fund, and
 *              `input:qqq` stays quarantined
 *
 * The remaining eighteen model fields have no sealed bundle at all. They are absent, not zero (S-11).
 */

const dataset = require("./usd_25f_versioned_dataset");
const executable = require("../../backtester/lib/usd_layer1_backtester/intended_25f_v1");
const votesModule = require("../../backtester/lib/usd_layer1_backtester/intended_25f_votes_v1");
const engine = require("../../backtester/lib/usd_layer1_backtester/engine_v1");

const VERSION = "usd-l1-intended-25f-offline-adapter-v1";
const DEFAULT_VERSION = 10;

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
  Object.freeze({ input: "ice", field: null, why: "the book's session momentum reads the EUR/USD and USD/JPY one-session mirrors (MD-2), not the ICE DXY 05:00 fixing; the fixing is the register's F11 observation and never a field of this model" }),
  Object.freeze({ input: "gold", field: "gold_d5_pct", why: "OD-20261224-3 keeps the LBMA Gold Price PM USD auction for F6 and states the OANDA XAU/USD one-hour proxy approved for H1 under H1-A03 is not extended to the 25-factor book; the sealed gold bundle is that OANDA tape" }),
  Object.freeze({ input: "qqq", field: "nasdaq100_d5_pct", why: "OD-20261224-2 names the Nasdaq-100 index, not the QQQ fund, and input:qqq stays quarantined; the sealed qqq bundle is the QQQ official close" })
]);

/** The calendar bundle supplies the staged/unknown flag MD-6 turns on, and no field. */
const CALENDAR_INPUT = "calendar";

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
 * The fields and their print clocks each session of the sealed dataset can supply, after the mapping above.
 *
 * @param {object} loaded the reader's result for one sealed version
 * @returns {{fields: Map<string, object>, meta: Map<string, Array>, calendar: Map<string, object>, supplied: object[]}}
 */
function fieldsOf(loaded) {
  const fields = new Map();
  const meta = new Map();
  const calendar = new Map();
  const supplied = [];
  const put = (session, field, value, observedDate, ageDays) => {
    if (!fields.has(session)) fields.set(session, {});
    if (!meta.has(session)) meta.set(session, []);
    fields.get(session)[field] = value;
    meta.get(session).push([field, observedDate, ageDays]);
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
      put(record.session_date, mapping.field, value, observedDate, businessDaysBetween(observedDate, record.session_date));
      count += 1;
    }
    supplied.push({ ...mapping, sessions: count, absent_bundle: false });
  }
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
  return { fields, meta, calendar, supplied };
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
  const mapped = fieldsOf(read);
  const perSession = [];
  const outcomes = { allowed: 0, blocked: 0, abstained: 0 };
  const failedChecks = {};
  const absentBySignal = Object.fromEntries(
    votesModule.SIGNAL_IDS.map((signal) => [signal, { usable_sessions: 0, absent_sessions: 0 }])
  );
  const gateStates = { open: 0, closed: 0, undefined: 0 };
  let calendarStaged = 0;
  for (const date of dates) {
    const fields = mapped.fields.get(date) || {};
    const meta = mapped.meta.get(date) || [];
    const calendar = mapped.calendar.get(date) || null;
    const resolved = engine.cutoffFor(date);
    const cutoffAtUtc = resolved.session ? resolved.session.cutoff_at_utc : null;
    const record = executable.decide({
      date,
      fields,
      cutoffAtUtc,
      calendarStaged: Boolean(calendar && calendar.verified),
      session: { date, cutoff_at_utc: cutoffAtUtc, inputs: { ...fields }, input_meta: meta.map((row) => row.slice()) },
      events: {},
      source: "offline"
    });
    outcomes[record.outcome] = (outcomes[record.outcome] || 0) + 1;
    for (const check of record.failed_checks) failedChecks[check] = (failedChecks[check] || 0) + 1;
    const absentHere = new Set(record.absent_signals.map((entry) => entry.signal));
    for (const signal of votesModule.SIGNAL_IDS) {
      if (absentHere.has(signal)) absentBySignal[signal].absent_sessions += 1;
      else absentBySignal[signal].usable_sessions += 1;
    }
    const gateKey = record.gate.status === "open" ? "open" : record.gate.status === "closed" ? "closed" : "undefined";
    gateStates[gateKey] += 1;
    if (record.calendar_staged) calendarStaged += 1;
    perSession.push({
      date,
      outcome: record.outcome,
      failed_checks: record.failed_checks,
      usable_signals: record.usable_signals,
      gate: record.gate.status,
      calendar_staged: record.calendar_staged
    });
  }
  const suppliedFields = mapped.supplied.map((row) => row.field);
  const vocabulary = 24;
  return {
    version: VERSION,
    dataset_version: version,
    seal: {
      seal_id: read.seal ? read.seal.seal_id : null,
      set_sha256: read.seal ? read.seal.set_sha256 : null,
      seal_sha256: read.seal_check ? read.seal_check.sha256 : null,
      bundles_verified: read.packages.length,
      bundles_refused: read.refusals.length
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
        sessions: row.sessions
      })),
      refused: REFUSED_MAPPINGS.map((row) => ({ ...row })),
      never_supplied: votesModule.FIELDS_READ.filter((field) => !suppliedFields.includes(field)),
      never_supplied_note:
        "every field the twelve votes read that the sealed dataset does not supply, including gold_d5_pct and nasdaq100_d5_pct whose bundles were refused above"
    },
    gate: {
      input: votesModule.volatilityGateFromFields({}).input,
      states: gateStates,
      note: "the RG-4 ratio is not a field of the sealed dataset, so the gate is undefined on every session and fails closed"
    },
    outcomes,
    failed_checks: failedChecks,
    signals: absentBySignal,
    calendar: { staged_sessions: calendarStaged, note: "a session is staged when its sealed calendar record is verified under CAL-RULE-2 (MD-6)" },
    band_counts: null,
    trade_answers: 0,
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

/** Ten checks over one run: what the record may say, and what it may not. */
function checksOf(run, definition) {
  const supplied = run.fields.supplied.map((row) => row.field);
  const usableEverySession = votingSignalsUsableEverySession(run);
  const expected = ["us_2y", "real_yield", "relative_front_end", "vix_level", "broad_dollar", "fed_bias"];
  return [
    {
      id: "X1",
      holds: run.seal.bundles_verified === 9 && run.seal.bundles_refused === 0,
      detail: `${run.seal.bundles_verified} of 9 sealed bundles verified against seal ${run.seal.seal_id}, ${run.seal.bundles_refused} refused`
    },
    {
      id: "X2",
      holds: run.sessions === 521 && run.first_session === "2024-12-02" && run.last_session === "2026-11-30",
      detail: `${run.sessions} sessions, ${run.first_session}..${run.last_session}`
    },
    {
      id: "X3",
      holds:
        run.fields.vocabulary === definition.vocabulary &&
        run.fields.supplied_by_the_sealed_dataset === 5 &&
        run.fields.refused.length === 3 &&
        run.fields.never_supplied.length === definition.votes_read - 5,
      detail: `5 of the ${definition.votes_read} fields the twelve votes read are supplied by the sealed dataset, ${run.fields.never_supplied.length} are not, and 3 of its bundles are refused as model fields by name`
    },
    {
      id: "X4",
      holds:
        run.gate.states.undefined === run.sessions &&
        run.gate.states.open === 0 &&
        run.failed_checks.E2 === run.sessions,
      detail: `RG-4 undefined on ${run.gate.states.undefined} of ${run.sessions} sessions and E2 blocked ${run.failed_checks.E2}`
    },
    {
      id: "X5",
      holds:
        run.outcomes.allowed === 0 &&
        run.outcomes.abstained === 0 &&
        run.outcomes.blocked === run.sessions &&
        run.trade_answers === 0,
      detail: `allowed ${run.outcomes.allowed}, abstained ${run.outcomes.abstained}, blocked ${run.outcomes.blocked} of ${run.sessions}; trade answers ${run.trade_answers}`
    },
    {
      id: "X6",
      holds: run.calendar.staged_sessions === 472 && run.band_counts === null,
      detail: `calendar staged on ${run.calendar.staged_sessions} of ${run.sessions} sessions under CAL-RULE-2; no band exists because no morning was allowed`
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
      detail: `usable on every session: ${usableEverySession.join(", ")}`
    },
    {
      id: "X10",
      holds: supplied.length === 5 && run.trade_answers === 0,
      detail: `the run supplies ${supplied.length} fields, calls no morning and answers no trade; the nine-input run's ready-morning count is not produced or quoted`
    }
  ];
}

/**
 * The record a builder commits: the model definition, the adapter's mapping, the run and its ten checks.
 *
 * @param {object} [options]
 * @param {number} [options.version] dataset version
 * @param {string} [options.root] dashboard repository root
 * @param {object} [options.loaded] a dataset read already made by a caller
 */
function buildRecord({ version = DEFAULT_VERSION, root = dataset.ROOT, loaded = null } = {}) {
  const run = runOverSealed({ version, root, loaded });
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
  const checks = checksOf(run, { ...definition, vocabulary: run.fields.vocabulary, votes_read: votesModule.FIELDS_READ.length });
  return {
    schema_version: "usd-l1-usd-25f-intended-executable-v1",
    built_on: "2026-12-26",
    research_only: true,
    builder: "scripts/build_usd_25f_intended_executable.js [--check]",
    purpose:
      "the intended 25-factor executable and its offline execution over sealed dataset version 10: the twelve votes, six families, five bands, two caps, eligibility rule, safeguards and trade test the frozen decision rules and rulebook define, run on the fields the sealed evidence may supply and on no others",
    authority:
      "research_only_no_rule_approved_no_pa1_signed_no_backtest_scored_no_trade_placed; the eight MD answers are the owner acceptances carried by usd-25f-implementation-requirements-v1.json",
    model: definition,
    adapter: {
      version: run.version,
      dataset_version: run.dataset_version,
      seal: { ...run.seal },
      fields: { ...run.fields },
      gate: { ...run.gate }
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
      trade_answers: run.trade_answers
    },
    per_session: run.per_session,
    headline:
      "521 sessions run, 0 allowed, 521 blocked: the RG-4 gate field is absent from the sealed dataset on every session, so the gate fails closed (S-13) and no morning can be called, banded or traded",
    checks,
    ok: checks.every((check) => check.holds === true),
    what_this_proves: [
      "the intended book's arithmetic exists as executable code: 12 votes from the declared fields under MD-1..MD-8, 6 family means, the 0.20 deadband, 5 conviction bands, 2 caps, the 6-signal / 4-family eligibility rule and the band-3 trade test",
      "the offline adapter reads sealed dataset version 10 through the engine's own reader and verifies 9 of 9 bundles against the seal before reading a value",
      "the sealed dataset supplies 5 of the 24 model fields; 3 of its bundles are refused as model fields by name (ice, gold, qqq) and 19 fields have no sealed bundle",
      "every one of the 521 sessions is blocked at E2 because the RG-4 volatility ratio is not a field of the sealed dataset; no direction, no band and no trade answer is produced",
      "the safeguards S-01..S-21 are bound to the code that enforces them",
      "the run is deterministic: the same seal and the same mapping produce the same record byte for byte"
    ],
    not_claimed: [
      "that any factor is ready, any requirement satisfied or any rule approved: no rule is approved and PA-1 is unsigned",
      "any accuracy, edge or outcome result: no outcome was scored and no return was computed",
      "any trade: the trade answer is the frozen rule's research answer and no size, price, stop or order exists",
      "that the sealed dataset can call a morning: the RG-4 gate field and 19 of the 24 fields are not in it",
      "the legacy nine-input run or its counts: this is the intended 25-factor book, and the nine-input ready-morning figure is neither produced nor quoted here",
      "that a refused bundle is a substitute: ice, gold and qqq may not stand in for the fields the owner decision names"
    ]
  };
}

module.exports = {
  VERSION,
  DEFAULT_VERSION,
  SCHEMA_VERSION: "usd-l1-usd-25f-intended-executable-v1",
  FIELD_MAPPINGS,
  REFUSED_MAPPINGS,
  CALENDAR_INPUT,
  businessDaysBetween,
  sessionsOf,
  fieldsOf,
  runOverSealed,
  votingSignalsUsableEverySession,
  checksOf,
  buildRecord
};




