"use strict";

/**
 * The intended 25-factor USD Layer 1 executable (research only).
 *
 * The model is `usd_candidate_25f_v1`: the frozen decision rules `usd-l1-decision-rules-v1.0.0` over the 25 rows
 * of `usd-l1-factor-rulebook-v1.0.0`. It is not the six-vote experiment executed in `USD-L1-25F-H1-v0.1.0`.
 *
 * This module is the assembly, not a second rulebook. It:
 *
 *   1. computes the twelve signal votes from the declared fields (`intended_25f_votes_v1`), under the eight
 *      accepted answers MD-1..MD-8;
 *   2. reads the RG-4 volatility gate from the field the decision file names;
 *   3. hands both to `engine_v1.decide`, which runs E1..E6 in one order - cutoff, gate, provenance, coverage,
 *      call, trade - and whose arithmetic (family means, deadband, five bands, two caps, trade test) is
 *      `decision_rules_v1`, read straight from `config/usd_l1_decision_rules_v1.json`;
 *   4. returns the one record a caller can store: the twelve votes with their fields, the six checks, the
 *      safeguards it enforced, what was absent and why, and a research-only trade answer with no size, entry,
 *      stop or order attached.
 *
 * What it refuses, by construction: a morning with no cutoff; a morning whose gate is undefined (S-13 fails
 * closed); a vote with no owning row that may cast it (E3); coverage below the eligibility floors (E4).
 * Nothing here fills a gap, reads a later print, weights a family or claims an edge.
 */

const votesModule = require("./intended_25f_votes_v1");
const decisionRules = require("./decision_rules_v1");
const rulebook = require("./factor_rulebook_v1");
const engine = require("./engine_v1");

const VERSION = "usd-l1-intended-25f-v1";
const MODEL_KEY = "usd_candidate_25f_v1";
const MODEL_VERSION = decisionRules.VERSION;
const RULEBOOK_VERSION = rulebook.VERSION;
const RESEARCH_ONLY = true;

/**
 * The safeguards S-01..S-21 of the intended-model definition, each bound to the code that enforces it. `how`
 * says what the enforcement is; `enforced_by` names the function or config key a reader can check.
 */
const SAFEGUARDS = Object.freeze([
  Object.freeze({ id: "S-01", how: "the 05:00 Europe/London cutoff is resolved from the session contract and no reading after it is accepted", enforced_by: "engine_v1#decide E1 + intended_25f_votes_v1#fedBiasVote" }),
  Object.freeze({ id: "S-02", how: "one VIX print casts exactly two votes, vix_level and vix_change, and no row adds a third", enforced_by: "intended_25f_votes_v1#SIGNALS" }),
  Object.freeze({ id: "S-03", how: "one front-end differential casts one vote; F2, F3 and the two rates front-end rows share it", enforced_by: "intended_25f_votes_v1#SIGNALS + decision_rules_v1#SIGNALS" }),
  Object.freeze({ id: "S-04", how: "only F4 votes on the real-yield series", enforced_by: "decision_rules_v1#SIGNALS" }),
  Object.freeze({ id: "S-05", how: "events vote only through F8 and only from a statement released at or before the cutoff", enforced_by: "intended_25f_votes_v1#fedBiasVote" }),
  Object.freeze({ id: "S-06", how: "a statement released after the cutoff cannot vote and is never back-filled from the next one", enforced_by: "f8_fed_bias#labelAsOf + intended_25f_votes_v1#fedBiasVote" }),
  Object.freeze({ id: "S-07", how: "a blocked morning carries no direction and no band, never a zero vote or a hold", enforced_by: "engine_v1#decide (E1-E4 block; direction NO_CALL, band null)" }),
  Object.freeze({ id: "S-08", how: "the FX family votes through session_momentum and overnight_range only", enforced_by: "intended_25f_votes_v1#sessionMomentumVote, #overnightRangeVote" }),
  Object.freeze({ id: "S-09", how: "a family averages its usable votes and a family with none is absent, never reweighted into the others", enforced_by: "decision_rules_v1#familyVotes" }),
  Object.freeze({ id: "S-10", how: "only the twelve signal ids the decision file names can vote; an unknown id fails provenance", enforced_by: "engine_v1#provenanceOffenders (E3)" }),
  Object.freeze({ id: "S-11", how: "an absent field returns a null vote with the field named; no family is topped up", enforced_by: "intended_25f_votes_v1#votesFromFields" }),
  Object.freeze({ id: "S-12", how: "the gate adds and subtracts nothing: six usable signals, four usable families and an open RG-4 gate", enforced_by: "decision_rules_v1#evaluateMorning + engine_v1 E4" }),
  Object.freeze({ id: "S-13", how: "the gate fails closed: an undefined RG-4 ratio blocks the morning", enforced_by: "intended_25f_votes_v1#volatilityGateFromFields + engine_v1 E2" }),
  Object.freeze({ id: "S-14", how: "six usable signals and four usable families are the frozen eligibility floors", enforced_by: "decision_rules_v1#CONFIG.eligibility" }),
  Object.freeze({ id: "S-15", how: "no call below the 0.20 deadband or when the family vote nets exactly zero", enforced_by: "decision_rules_v1#evaluateMorning" }),
  Object.freeze({ id: "S-16", how: "fewer than six usable families caps the band at 3", enforced_by: "decision_rules_v1#evaluateMorning (cap 1)" }),
  Object.freeze({ id: "S-17", how: "an unstaged event calendar caps the band at 4", enforced_by: "decision_rules_v1#evaluateMorning (cap 2)" }),
  Object.freeze({ id: "S-18", how: "a trade needs band 3 or above, an open gate, a usable event family and all twelve signals", enforced_by: "decision_rules_v1#evaluateMorning trade test" }),
  Object.freeze({ id: "S-19", how: "no size, entry, stop or live execution is defined and no accuracy is claimed", enforced_by: "this module (trade_executed false, sizing null)" }),
  Object.freeze({ id: "S-20", how: "the most recent statement is carried forward with its age and never expires by age", enforced_by: "f8_fed_bias#labelAsOf" }),
  Object.freeze({ id: "S-21", how: "RG-5 needs two legs to agree; under MD-3 the third leg must be present and is recorded as confirmation", enforced_by: "intended_25f_votes_v1#safeHavenVote" })
]);

const SAFEGUARD_IDS = Object.freeze(SAFEGUARDS.map((entry) => entry.id));

/** The model definition this executable implements, as read from the committed configs. */
function modelDefinition() {
  return {
    key: MODEL_KEY,
    version: MODEL_VERSION,
    rulebook_version: RULEBOOK_VERSION,
    research_only: RESEARCH_ONLY,
    status: decisionRules.CONFIG.status,
    cutoff: decisionRules.CONFIG.cutoff,
    families: decisionRules.FAMILIES.map((family) => ({
      id: family.id,
      label: family.label,
      weight: family.weight,
      signals: family.signals.map((signal) => signal.id)
    })),
    direction: { ...decisionRules.CONFIG.direction },
    eligibility: { ...decisionRules.CONFIG.eligibility },
    bands: decisionRules.BANDS.map((band) => ({ ...band })).sort((a, b) => a.band - b.band),
    caps: decisionRules.CONFIG.caps.map((cap) => ({ ...cap })),
    trade_rule: {
      min_band: decisionRules.CONFIG.trade_rule.min_band,
      requires: [...decisionRules.CONFIG.trade_rule.requires],
      sizing: decisionRules.CONFIG.trade_rule.sizing
    },
    non_voting_gate: { ...decisionRules.CONFIG.non_voting_gate },
    signal_count: decisionRules.SIGNAL_COUNT,
    md_binding: { ...votesModule.MD_BINDING },
    safeguards: SAFEGUARDS.map((entry) => ({ ...entry }))
  };
}

/** The eligibility block: the three conditions the decision file names, each answered yes or no. */
function eligibilityOf({ usableSignals, usableFamilies, gateOpen }) {
  const eligibility = decisionRules.CONFIG.eligibility;
  const signals = usableSignals >= eligibility.min_usable_signals;
  const families = usableFamilies >= eligibility.min_usable_families;
  const gate = gateOpen === true;
  return {
    usable_signals: usableSignals,
    min_usable_signals: eligibility.min_usable_signals,
    signals_met: signals,
    usable_families: usableFamilies,
    min_usable_families: eligibility.min_usable_families,
    families_met: families,
    gate_defined_and_open: gate,
    all_met: signals && families && gate
  };
}

/**
 * One morning of the intended 25-factor book.
 *
 * @param {object} options
 * @param {string} options.date session date, `YYYY-MM-DD`
 * @param {object} [options.fields] the declared fields available at the cutoff
 * @param {string} [options.cutoffAtUtc] the 05:00-London cutoff as a UTC instant
 * @param {object} [options.archive] the F8 statement archive, loaded if omitted
 * @param {boolean} [options.calendarStaged] whether the release schedule is staged for this morning (MD-6)
 * @param {object} [options.session] the morning as the access record reads it (`inputs` and `input_meta`); E3
 *   attributes every vote to the row that owns it through this record, so a morning with votes and no access
 *   record is blocked rather than called
 * @param {object} [options.morning] a pre-built access record, if a caller already has one
 * @param {object} [options.events] per-row event readings for the access record
 * @param {string} [options.source] who is asking: `offline`, `replay` or `shadow`
 * @returns {object} the one record a caller stores: outcome, direction, band, the six checks, the votes, the
 *   safeguards enforced and the research-only trade answer
 */
function decide({
  date = null,
  fields = {},
  cutoffAtUtc = null,
  archive = null,
  calendarStaged = false,
  session = null,
  morning = null,
  events = {},
  source = "offline"
} = {}) {
  const resolved = votesModule.votesFromFields({ fields, cutoffAtUtc, archive });
  const gate = votesModule.volatilityGateFromFields(fields);
  const decision = engine.decide({
    date,
    cutoff_at_utc: cutoffAtUtc,
    votes: resolved.votes,
    gateOpen: gate.gateOpen,
    gateStatus: gate.gateStatus,
    calendar_staged: calendarStaged === true,
    session,
    morning,
    events,
    source
  });
  const evaluated = decision.decision;
  const eligibility = eligibilityOf({
    usableSignals: evaluated.usable_signals,
    usableFamilies: evaluated.usable_families,
    gateOpen: gate.gateOpen
  });
  const blockedBy = decision.checks.filter((check) => check.passed === false).map((check) => check.id);
  const band5 = evaluated.uncapped_band === 5 || evaluated.band === 5;
  return {
    model: MODEL_KEY,
    version: VERSION,
    model_version: MODEL_VERSION,
    rulebook_version: RULEBOOK_VERSION,
    research_only: RESEARCH_ONLY,
    source,
    date,
    cutoff_at_utc: decision.cutoff_at_utc,
    outcome: decision.outcome,
    direction: decision.direction,
    band: decision.band,
    band_label: decision.band_label,
    uncapped_band: evaluated.uncapped_band,
    caps_applied: evaluated.caps_applied,
    net_score: evaluated.net_score,
    agreement: evaluated.agreement,
    participation: evaluated.participation,
    families: evaluated.families,
    votes: resolved.votes,
    readings: resolved.readings,
    absent_signals: resolved.absent,
    usable_signals: evaluated.usable_signals,
    usable_families: evaluated.usable_families,
    of_signals: resolved.of_signals,
    gate: {
      input: gate.input,
      value: gate.value,
      open: gate.gateOpen,
      status: gate.gateStatus,
      why: gate.why
    },
    calendar_staged: calendarStaged === true,
    band_5_reachable: calendarStaged === true,
    band_5_seen: band5,
    eligibility,
    checks: decision.checks,
    failed_checks: blockedBy,
    fired_rules: decision.fired_rules,
    safeguards_applied: SAFEGUARD_IDS,
    trade: {
      answer: decision.trade === true,
      executed: false,
      sizing: null,
      note: "the frozen trade answer is research-only; nothing was sized, sent or placed"
    },
    reason:
      decision.outcome === "blocked"
        ? `blocked at ${blockedBy.join(", ") || "E1-E4"}: the morning cannot be called`
        : decision.outcome === "abstained"
          ? `abstained at ${blockedBy.join(", ") || "E5-E6"}: the data was good enough and the book chose not to call`
          : `allowed: ${decision.direction} band ${decision.band}`
  };
}

module.exports = {
  VERSION,
  MODEL_KEY,
  MODEL_VERSION,
  RULEBOOK_VERSION,
  RESEARCH_ONLY,
  SAFEGUARDS,
  SAFEGUARD_IDS,
  modelDefinition,
  eligibilityOf,
  decide
};


