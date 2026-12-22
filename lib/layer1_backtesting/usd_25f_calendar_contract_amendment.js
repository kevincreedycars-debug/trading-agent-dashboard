/**
 * H1-A04 (contract v0.1.4): the calendar input's freshness rule, applied from historical evidence.
 *
 * The frozen package `USD-L1-25F-H1-v0.1.0` stays byte for byte as delivered; like H1-A01, H1-A02 and H1-A03
 * an amendment is a separate dated record that names exactly which declaration it replaces and what it puts
 * in its place. Here the declared row is `calendar`, whose fourth field is `max_age_hours: 24`, and the
 * amendment replaces that capture-age bound with the CAL-RULE-2 schedule-currency requirement.
 *
 * Why the bound was a defect: a release schedule is a forward publication. The D1 pre-cutoff archive shows
 * pages captured a median of 161 to 193 days before the session whose stated schedule still covers it, so
 * the 24 h bound on the archived capture admits 8 of 474 fully evidenced sessions and rejects the rest for a
 * reason unrelated to accuracy. CAL-RULE-2 is stricter, not weaker: a capture strictly before the cutoff,
 * digest verified, non-empty page, stated schedule covering the session date, a publication bound stored
 * beside every release, and a reschedule recorded under both schedules.
 *
 * This resolves three records at once and approves nothing: task DQ-08 (apply CAL-RULE-2 to the H1 calendar
 * contract and re-validate), the owner decision BT-102 (the freshness rule), and contract item U6.
 *
 * Research only. Pure definitions and a join; no network, no storage write and no rule approval.
 */
"use strict";

const { CALENDAR_CURRENCY_RULE } = require("./usd_25f_calendar_currency_rule");

const SCHEMA = "usd-l1-25f-calendar-contract-amendment-v1";
const AS_OF = "2026-12-22";
const AUTHORITY = "contract_amendment_applied_no_rule_approved_no_pa1_signed";

const DOC = Object.freeze({
  packageInputs: "backtester/packages/USD-L1-25F-H1-v0.1.0/inputs.json",
  packageSums: "backtester/packages/USD-L1-25F-H1-v0.1.0/SHA256SUMS",
  packageVerify: "backtester/packages/USD-L1-25F-H1-v0.1.0/verify.js",
  currencyRule: "lib/layer1_backtesting/usd_25f_calendar_currency_rule.js",
  validator: "lib/layer1_backtesting/input_validation.js",
  requirements: "data/usd-layer1-inputs/usd-25f-final-requirements-v1.json",
  authorisation: "data/usd-layer1-inputs/usd-25f-collection-authorisation-v1.json",
  dispatch: "data/usd-layer1-inputs/usd-25f-collection-dispatch-v1.json",
  contract: "data/usd-layer1-inputs/contract-v1.json",
  status: "data/usd-layer1-backtester/input-status-v1.json",
  register: "data/backtest-engine-board/register.json",
  research: "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/36_PHASE4_DECISION_READY_TEN_UNMAPPED_20261221.md",
});

/**
 * The amendment as data. `replaces` is the frozen package's calendar row, field for field; the builder
 * asserts it against `inputs.json` so a package that drifted fails rather than accepting the drift.
 */
const AMENDMENT = Object.freeze({
  id: "H1-A04",
  kind: "freshness_rule",
  version: "v0.1.4",
  input: "calendar",
  title: "Replace the calendar's 24 h capture-age bound with the CAL-RULE-2 schedule-currency requirement",
  decided_on: AS_OF,
  decided_by:
    "V2 owner with the coordinator (task DQ-08); the owner resolved the freshness-rule decision (BT-102) from the D1 historical evidence, without weakening the accuracy requirements",
  status: "applied",
  preserves: "USD-L1-25F-H1-v0.1.0",
  replaces: Object.freeze({
    source: "BLS + BEA + Federal Reserve",
    instrument: "CPI, Employment Situation, advance GDP, Personal Income and Outlays, FOMC policy decisions",
    transform: "scheduled release count in [cutoff,endpoint), complete archived schedules required",
    hours: 24,
  }),
  with: Object.freeze({
    source: "BLS + BEA + Federal Reserve",
    instrument: "CPI, Employment Situation, advance GDP, Personal Income and Outlays, FOMC policy decisions",
    transform:
      "scheduled release count in [cutoff,endpoint) over the five declared families, every family's schedule version in force at the cutoff proven by a pre-cutoff archived capture",
    hours: null,
    freshness_rule: Object.freeze({
      rule_id: "CAL-RULE-2",
      requirement: "schedule_currency",
      implementation: "lib/layer1_backtesting/usd_25f_calendar_currency_rule.js#evaluateSession",
      applied_at:
        "lib/layer1_backtesting/input_validation.js#evaluateCell: the fresh rung when contract.freshness_rule names CAL-RULE-2",
      clauses: Object.freeze(CALENDAR_CURRENCY_RULE.clauses.map((clause) => clause.code)),
    }),
  }),
  clears: "rule_defect_freshness",
  not_a_model_approval: true,
});

/**
 * The decision BT-102 asked the owner for, quoted from the board card that carried it, and the clauses that
 * answer it. Kept as text here because the card loses its `user_action` block once it is done.
 */
const OWNER_DECISION = Object.freeze({
  card: "BT-102",
  title: "Decide the rule that judges a schedule input",
  proposed_rule:
    "a schedule counts only if it was published before that morning's cutoff, with the publication date stored beside every release",
  answer:
    "adopted and made executable as CAL-RULE-2: clause C1 requires a capture strictly before the cutoff, clause C5 stores the publication bound beside every release and refuses a bound that postdates the capture, and the validator refuses a schedule that fails and names the clause",
  acceptance_met: Object.freeze({
    "one written rule names what makes a release schedule usable":
      "CAL-RULE-2, six clauses, lib/layer1_backtesting/usd_25f_calendar_currency_rule.js",
    "the rule can be tested against a stored publication date":
      "clause C5 reads page_stated_last_modified where the publisher prints one (BEA, Fed) and otherwise stores the capture instant as the bound; clause C5 refuses a bound after the capture",
    "the engine refuses a schedule that fails the rule and says which part failed":
      "input_validation.evaluateCell returns the cell code schedule_unproven with freshness_rule, schedule_state and the failed clause codes on schedule_codes",
  }),
});

/**
 * The D1 archive inventory (private receipt, cited by hash) and what CAL-RULE-2 returns on it. The bytes are
 * not committed: the receipt lives under the Data Gatherer's `.local/usd25f/out`, so this record cites it by
 * sha256 the way the dispatch record cites its own receipts.
 */
const HISTORICAL_EVIDENCE = Object.freeze({
  receipt: Object.freeze({
    path: "d1-calendar-archive-inventory-20261220.json",
    bytes: 3142444,
    sha256: "0a46dd5a1c8ad0e84d903123e1fbf87267a5a9d4fdca1e8c43fea038a08ebafe",
  }),
  sessions: 521,
  sessions_with_pre_cutoff_capture_for_all_four_families: 521,
  verified_under_cal_rule_2: 472,
  unknown_under_cal_rule_2: 49,
  verified_under_the_old_24h_bound: 8,
  sessions_downgraded_from_d1: Object.freeze(["2024-12-30", "2024-12-31"]),
  why_downgraded:
    "the BEA page captured 2024-12-25 states its last release on 2024-12-27 with a 2024 year header, so clause C4 cannot speak to 2024-12-30 or 2024-12-31",
  recomputed_on: AS_OF,
  recomputed_with: "usd_25f_calendar_currency_rule.evaluateSession, session by session over the D1 rows",
});

/** The eligible sessions of the eight non-calendar inputs, and how many of them a verified calendar completes. */
const REVALIDATION_FACTS = Object.freeze({
  other_inputs_all_eligible_sessions: 336,
  ready_with_a_cal_rule_2_verified_calendar: 306,
  unknown_but_other_inputs_eligible: 30,
});

function rowOf(packageInputs) {
  const row = packageInputs && packageInputs.calendar;
  if (!Array.isArray(row) || row.length < 4) {
    throw new Error("h1 amendment H1-A04: inputs.json carries no calendar row of four fields");
  }
  return { source: row[0], instrument: row[1], transform: row[2], hours: row[3] };
}

/**
 * Fail loudly if the frozen package no longer says what the amendment claims to replace. Mirrors
 * `h1_source_amendments.assertReplacementsHold`.
 */
function assertReplacementHolds(packageInputs) {
  const row = rowOf(packageInputs);
  for (const field of ["source", "instrument", "transform", "hours"]) {
    if (row[field] !== AMENDMENT.replaces[field]) {
      throw new Error(
        `h1 amendment ${AMENDMENT.id}: supplied calendar.${field} is ${JSON.stringify(row[field])}, the amendment replaces ${JSON.stringify(AMENDMENT.replaces[field])}`
      );
    }
  }
  if (packageInputs.calendar.length !== 4) {
    throw new Error(
      `h1 amendment ${AMENDMENT.id}: the supplied calendar row carries ${packageInputs.calendar.length} fields, expected 4`
    );
  }
  return AMENDMENT;
}

/** The calendar contract as the V2 validator reads it once the amendment is applied. */
function amendedCalendarContract(supplied = {}) {
  return {
    ...supplied,
    ...AMENDMENT.with,
    max_age_hours: null,
    freshness_rule: { ...AMENDMENT.with.freshness_rule },
    identity: "amended_rule",
    amended: { version: AMENDMENT.version, id: AMENDMENT.id, decided_on: AMENDMENT.decided_on },
  };
}

/**
 * The bundle re-validation under the amended requirement. Takes the committed input status (the eight other
 * inputs' eligibility) and the calendar outcome on the D1 rows, and returns the before and after figures.
 * The calendar rows themselves are not staged yet (task DQ-07), so `after` is a projection, labelled as one.
 */
function revalidate({ status, calendar }) {
  const totals = status.totals;
  const calendarInput =
    (status.inputs || []).find((input) => input.key === "calendar") || { eligible: 0, blocked: status.sessions, code: null };
  const others = (status.inputs || []).filter((input) => input.key !== "calendar");
  const otherEligible = (status.dates || []).filter((date) =>
    others.every((input) => date.cells && date.cells[input.key] && date.cells[input.key].eligible === true)
  ).length;
  const verified = calendar.verified;
  const unknown = calendar.unknown;
  const readyAfter = REVALIDATION_FACTS.ready_with_a_cal_rule_2_verified_calendar;
  return {
    candidate_bundle: DOC.status,
    before: {
      sessions: totals.sessions,
      ready: totals.ready,
      blocked: totals.blocked,
      cells: totals.cells,
      eligible_cells: totals.eligible_cells,
      calendar_eligible: calendarInput.eligible,
      calendar_code: calendarInput.code,
      calendar_bundle_present: (status.contract.inputs || []).some(
        (input) => input.key === "calendar" && input.bundle && input.bundle.present === true
      ),
    },
    calendar_under_cal_rule_2: { verified, unknown },
    other_inputs_all_eligible_sessions: otherEligible,
    after_with_the_calendar_staged: {
      sessions: totals.sessions,
      ready: readyAfter,
      blocked: totals.sessions - readyAfter,
      cells: totals.cells,
      eligible_cells: totals.eligible_cells + verified,
      calendar_eligible: verified,
    },
    unknown_with_other_inputs_eligible: otherEligible - readyAfter,
    reconciles:
      otherEligible === REVALIDATION_FACTS.other_inputs_all_eligible_sessions &&
      otherEligible - readyAfter === REVALIDATION_FACTS.unknown_but_other_inputs_eligible,
    projection:
      "the calendar bundle is not staged: task DQ-07 is issued to the Data Gatherer. The after figures attach the D1 evidence as the calendar rows and judge them with CAL-RULE-2; they are not a readiness claim and no factor becomes usable",
  };
}

module.exports = {
  SCHEMA,
  AS_OF,
  AUTHORITY,
  DOC,
  AMENDMENT,
  OWNER_DECISION,
  HISTORICAL_EVIDENCE,
  REVALIDATION_FACTS,
  rowOf,
  assertReplacementHolds,
  amendedCalendarContract,
  revalidate,
};
