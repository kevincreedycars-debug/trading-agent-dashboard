/**
 * Deterministic validation of prepared Layer 1 inputs.
 *
 * The validator answers one question per morning per declared input: was the *original* observation, with
 * its lookback history, in hand at the 05:00 Europe/London cutoff? Nothing about a model's opinion enters
 * here, and no gap is filled. A morning is ready only when every declared input passes every rung; anything
 * else is blocked, and the first failed rung is named.
 *
 * The rung ladder is the one the H1 audit already publishes (`h1_evidence.evaluateEvidence`):
 *   present  - a dated record exists for this morning
 *   original - it is an original observation with a full dated operand list, from a valid bundle
 *   lookback - the operand history the transform needs travels with the record
 *   fresh    - the observation age is inside the contract's own bound, or, for a schedule contract
 *              that declares `freshness_rule` CAL-RULE-2, the archived schedule version in force at
 *              the cutoff (the capture-age bound is not the rule for a forward release schedule)
 *   clocked  - observed <= published <= cutoff
 *   identity - the record names the declared source, instrument and transform
 *   schedule_complete - a schedule input covers every declared release type
 * The difference from the audit is that the ladder is read from the *model's declared contract*, so this
 * validator is not tied to nine inputs or to their names.
 *
 * Research only. Nothing here reads the clock, the network or a production path.
 */
"use strict";

const {
  CALENDAR_CURRENCY_RULE,
  evaluateSession: evaluateCalendarSession,
} = require("./usd_25f_calendar_currency_rule");

const SCHEMA_VERSION = "usd-l1-input-status-v1";
const RUNGS = ["present", "original", "lookback", "fresh", "clocked", "identity", "schedule_complete"];

const RUNG_MEANING = {
  present: "a dated record exists for this morning",
  original: "an original observation with a full dated operand list, from a bundle that validates",
  lookback: "the operand history the declared transform needs travels with the record",
  fresh:
    "the observation age is inside the bound the contract declares, or - for a schedule contract that declares CAL-RULE-2 - the archived schedule version in force at the cutoff is proven by a pre-cutoff capture",
  clocked: "observed_at <= published_at <= the 05:00 cutoff",
  identity: "the record names the declared source, instrument and transform",
  schedule_complete: "a schedule input covers every declared release type",
};

const CODE_MEANING = {
  missing_value: "no dated record for this morning",
  unverified_original: "a record exists but is not a verified original observation of the declared depth",
  incomplete_lookback: "the operand history behind the transform is shorter than declared",
  incomplete_calendar: "the schedule does not cover every declared release type",
  stale_or_unproven: "the observation is older than the bound the contract declares",
  schedule_unproven:
    "the archived schedule version fails the schedule-currency rule the contract declares (CAL-RULE-2); the failed clause is named on the cell",
  unclocked: "the observation or publication clock is absent or lands after the cutoff",
  identity_unverified: "the record does not name the declared source, instrument and transform",
};

function finite(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function stamp(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeType(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * The families of a calendar record. A bundle may carry them as a list or as an object keyed by family.
 */
function calendarFamilies(record) {
  const raw = record && record.families;
  if (!raw) return [];
  return Array.isArray(raw) ? raw : Object.entries(raw).map(([family, row]) => ({ family, ...row }));
}

/**
 * The schedule-currency verdict for a contract that declares CAL-RULE-2. Returns null when the contract
 * declares no `freshness_rule`, so every other input keeps the age bound exactly as before.
 */
function calendarRuleVerdict(contract, record, session) {
  const rule = contract && contract.freshness_rule;
  if (!rule || rule.rule_id !== CALENDAR_CURRENCY_RULE.id) return null;
  if (!record) return null;
  const families = calendarFamilies(record);
  if (!families.length) {
    return { rule_id: CALENDAR_CURRENCY_RULE.id, state: "unverified", verified: false, codes: ["all:NO_FAMILY_EVIDENCE"] };
  }
  const verdict = evaluateCalendarSession({
    date: session.date,
    cutoff_at_utc: session.cutoff_at_utc,
    families,
  });
  return {
    rule_id: CALENDAR_CURRENCY_RULE.id,
    state: verdict.state,
    verified: verdict.state === "verified",
    codes: verdict.blocked_families.flatMap((row) => row.codes.map((code) => `${row.family}:${code}`)),
  };
}

/** Release types are read from `release_types` and from the operands, then only the named aliases are accepted. */
function releaseTypesOf(record) {
  const fromRecord = Array.isArray(record.release_types) ? record.release_types : [];
  const fromOperands = (record.operands || []).map((operand) => operand && operand.type).filter(Boolean);
  return [...new Set([...fromRecord, ...fromOperands])];
}

function scheduleComplete(record, contract) {
  const staged = releaseTypesOf(record).map(normalizeType).filter(Boolean);
  return contract.required_types.every((type) => {
    const aliases = (contract.type_equivalents[type] || []).map(normalizeType);
    const wanted = normalizeType(type);
    return staged.some((candidate) => candidate === wanted || aliases.includes(candidate));
  });
}

/**
 * Evaluate one input on one morning.
 *
 * `value` is copied from the record or left null. It is never defaulted, carried forward or inferred from
 * a neighbouring morning: a blocked cell with no evidence has no value, which is what the engine must see.
 *
 * @param {object} options
 * @param {object} options.contract normalised declared input
 * @param {object} options.session session record with `cutoff_at_utc`
 * @param {object|null} options.record the dated record for this morning, if the bundle carries one
 * @param {boolean} [options.bundleValid] whether the record's bundle passed its own validation
 * @returns {object} cell
 */
function evaluateCell({ contract, session, record = null, bundleValid = true }) {
  const cutoff = stamp(session.cutoff_at_utc);
  const operands = record && Array.isArray(record.operands) ? record.operands : [];
  const minimum = contract.min_operands;
  const present = Boolean(record) && record.session_date === session.date && finite(record.value);
  const observed = present ? stamp(record.observed_at_utc) : null;
  const published = present ? stamp(record.published_at_utc) : null;
  // `received_at_utc` is carried by the evidence schema but is null in every published bundle today, so the
  // arrival clock cannot be proven and is deliberately not a rung. It is republished untouched on the cell.
  const complete = contract.kind === "schedule" ? scheduleComplete(record || {}, contract) : true;
  const original =
    present && bundleValid && record.original === true && operands.every((operand) => operand && finite(operand.value));
  const lookback =
    contract.lookback_rule === "present"
      ? present
      : contract.lookback_rule === "schedule"
        ? complete
        : operands.length >= minimum;
  const ageHours = observed !== null && cutoff !== null ? (cutoff - observed) / 3600000 : null;
  // A schedule contract that declares CAL-RULE-2 is judged on the archived schedule version in force at the
  // cutoff; every other contract keeps the declared age bound.
  const ruleVerdict = calendarRuleVerdict(contract, record, session);
  const fresh = ruleVerdict
    ? ruleVerdict.verified
    : ageHours !== null && ageHours >= 0 && ageHours <= contract.max_age_hours;
  const clocked = observed !== null && published !== null && cutoff !== null && observed <= published && published <= cutoff;
  const identity =
    original &&
    (record.source === undefined || record.source === contract.source) &&
    (record.instrument === undefined || record.instrument === contract.instrument) &&
    (record.transform === undefined || record.transform === contract.transform);
  const passed = { present, original, lookback, fresh, clocked, identity, schedule_complete: complete };
  const failed = RUNGS.filter((rung) => passed[rung] !== true);
  const eligible = failed.length === 0;

  let code = null;
  if (!present) code = "missing_value";
  else if (!original) code = "unverified_original";
  else if (!lookback) code = contract.kind === "schedule" ? "incomplete_calendar" : "incomplete_lookback";
  else if (!fresh) code = ruleVerdict ? "schedule_unproven" : "stale_or_unproven";
  else if (!clocked) code = "unclocked";
  else if (!identity) code = "identity_unverified";
  else if (!complete) code = "incomplete_calendar";

  return {
    input: contract.key,
    label: contract.label,
    date: session.date,
    status: eligible ? "eligible" : "blocked",
    code,
    eligible,
    present,
    value: present ? record.value : null,
    operands: operands.length,
    age_hours: ageHours === null ? null : Math.round(ageHours * 100) / 100,
    cutoff_at_utc: session.cutoff_at_utc,
    offset_abbrev: session.cutoff_offset_abbrev || null,
    observed_at_utc: present ? record.observed_at_utc : null,
    published_at_utc: present ? record.published_at_utc : null,
    received_at_utc: present && record.received_at_utc ? record.received_at_utc : null,
    failed,
    ...(ruleVerdict
      ? { freshness_rule: ruleVerdict.rule_id, schedule_state: ruleVerdict.state, schedule_codes: ruleVerdict.codes }
      : {}),
  };
}

function round(value, places = 2) {
  return Math.round(value * 10 ** places) / 10 ** places;
}

/**
 * Validate every declared input on every session in the window.
 *
 * @param {object} options
 * @param {object} options.prepared output of `input_preparation.prepareInputs`
 * @returns {object} validation record; `dates` is the evidence and `inputs` the roll-up
 */
function validateInputs({ prepared } = {}) {
  if (!prepared || !Array.isArray(prepared.inputs) || !prepared.inputs.length) {
    throw new Error("input validation: prepared inputs are required");
  }
  const sessions = prepared.sessions;
  if (!Array.isArray(sessions) || !sessions.length) throw new Error("input validation: prepared sessions are missing");

  const dates = [];
  const rollups = new Map(
    prepared.inputs.map((input) => [
      input.key,
      { key: input.key, label: input.label, kind: input.kind, eligible: 0, blocked: 0, blocked_dates: [], codes: new Map() },
    ])
  );
  const codeTotals = new Map();

  for (const session of sessions) {
    const cells = {};
    const blocked = [];
    let eligible = 0;
    for (const input of prepared.inputs) {
      const bundle = prepared.records[input.key];
      const record = bundle ? bundle.get(session.date) || null : null;
      const cell = evaluateCell({ contract: input, session, record, bundleValid: Boolean(input.bundle.valid) });
      cells[input.key] = {
        value: cell.value,
        present: cell.present,
        eligible: cell.eligible,
        age_hours: cell.age_hours,
        operands: cell.operands,
        failed: cell.failed,
        code: cell.code,
      };
      const rollup = rollups.get(input.key);
      if (cell.eligible) {
        eligible += 1;
        rollup.eligible += 1;
      } else {
        rollup.blocked += 1;
        rollup.blocked_dates.push(session.date);
        rollup.codes.set(cell.code, (rollup.codes.get(cell.code) || 0) + 1);
        codeTotals.set(cell.code, (codeTotals.get(cell.code) || 0) + 1);
        blocked.push({ input: input.key, code: cell.code });
      }
    }
    dates.push({
      date: session.date,
      cutoff_at_utc: session.cutoff_at_utc,
      offset_abbrev: session.cutoff_offset_abbrev || null,
      cutoff_source: session.cutoff_source,
      ready: blocked.length === 0,
      eligible,
      blocked,
      cells,
    });
  }

  const ready = dates.filter((date) => date.ready).length;
  const inputs = [...rollups.values()].map((rollup) => ({
    key: rollup.key,
    label: rollup.label,
    kind: rollup.kind,
    sessions: sessions.length,
    eligible: rollup.eligible,
    blocked: rollup.blocked,
    share_eligible: sessions.length ? round((rollup.eligible / sessions.length) * 100, 2) : 0,
    code: rollup.eligible === sessions.length ? "evidence_satisfied" : rollup.eligible > 0 ? "partial_evidence" : "missing_value",
    codes: [...rollup.codes.entries()]
      .sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))
      .map(([code, count]) => ({ code, sessions: count })),
    first_blocked: rollup.blocked_dates[0] || null,
    last_blocked: rollup.blocked_dates[rollup.blocked_dates.length - 1] || null,
    blocked_sample: rollup.blocked_dates.slice(0, 12),
  }));

  return {
    schema_version: SCHEMA_VERSION,
    sessions: sessions.length,
    ready,
    blocked: sessions.length - ready,
    cells: sessions.length * prepared.inputs.length,
    eligible_cells: dates.reduce((total, date) => total + date.eligible, 0),
    dates,
    inputs,
    codes: [...codeTotals.entries()]
      .sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))
      .map(([code, cells]) => ({ code, cells })),
    first_ready_date: (dates.find((date) => date.ready) || {}).date || null,
    first_blocked_date: (dates.find((date) => !date.ready) || {}).date || null,
  };
}

module.exports = {
  SCHEMA_VERSION,
  RUNGS,
  RUNG_MEANING,
  CODE_MEANING,
  normalizeType,
  releaseTypesOf,
  scheduleComplete,
  calendarFamilies,
  calendarRuleVerdict,
  evaluateCell,
  validateInputs,
};
