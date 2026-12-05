"use strict";

/**
 * Which model this work is for, and which two books it is not (research only, 2026-12-05).
 *
 * The owner's clarification of 2026-12-05 corrects an interpretation that had drifted: the target is the
 * adjudication's candidate `USD-L1-LONDON-PIT-CONDITIONAL` (specification 0.1.0) with `usd-layer1-challenger-v1`
 * as its executable research vehicle, frozen on 2026-11-10. It is not the 25-factor v2 book and its 23-input
 * table, and it is not the nine-series H1 package, although both declare voting rules of their own and both were
 * reachable in this checkout.
 *
 * Two facts have to stay apart, because merging them invents a model:
 *
 *   1. The candidate has no executable rule at all. The 2026-11-04 adjudication validates no sign, weight or
 *      threshold, returns CONFIG_BLOCKED, and its own requirement register names exactly what is missing
 *      (X-06, X-07, X-11, TGT-03). A model whose rule is undefined cannot be run, and nothing here fills the gap:
 *      the register forbids inventing a numeric parameter, weight, threshold or lookback.
 *   2. `usd-layer1-challenger-v1` does run, on nine mechanisms, and every number in it is inherited byte for byte
 *      from challenger v0 - equal weights, VIX 25/16, 5 bp, 0.15%, 0.5%, a six-mechanism floor, a 0.2 deadband
 *      and five bands. It is a frozen research proxy: runnable and labelled, and not the candidate's rule.
 *
 * So the challenger may be run and reported as what it is; it may not be described as the implemented candidate.
 * Neither older book may be ratified into that role because it happens to carry voting rules, and the candidate's
 * own specification is the reason: filling its unresolved parameters with another book's numbers would be exactly
 * the substitution the adjudication refused.
 *
 * The identity is imported from the modules the backtester and the engine already use, never retyped here, so a
 * new challenger version cannot leave this file asserting the old one. Nothing here reads the network, the
 * warehouse or a production path.
 */

const identity = require("../../backtester/lib/usd_layer1_backtester/model_identity");
const challengerV1 = require("../../backtester/lib/usd_layer1_backtester/challenger_v1");

const IDENTITY_VERSION = "usd-l1-target-model-identity-v1";

/** The candidate, exactly as the research records it. `rule_defined: false` is the fact this file exists for. */
const CANDIDATE = Object.freeze({
  id: identity.INTENDED_MODEL.candidate_id,
  specification_version: identity.INTENDED_MODEL.specification_version,
  name: identity.INTENDED_MODEL.name,
  cutoff: identity.INTENDED_MODEL.cutoff,
  horizon: identity.INTENDED_MODEL.horizon,
  research_status: identity.INTENDED_MODEL.research_status,
  config_status: identity.INTENDED_MODEL.config_status,
  rule_defined: identity.INTENDED_MODEL.rule_defined,
  unresolved: Object.freeze(identity.INTENDED_MODEL.unresolved.slice()),
  required_input_policy: Object.freeze(identity.INTENDED_MODEL.required_input_policy.slice()),
  note: identity.INTENDED_MODEL.note
});

/** The executable vehicle: a frozen book with rules, and not the candidate. */
const CHALLENGER = Object.freeze({
  id: challengerV1.VERSION,
  label: challengerV1.NAME,
  parent: challengerV1.PARENT_VERSION,
  frozen_on: challengerV1.FROZEN_ON,
  registry_key: "challenger_v1",
  source: "backtester/lib/usd_layer1_backtester/challenger_v1.js",
  mechanisms: challengerV1.MECHANISMS.length,
  mechanism_ids: Object.freeze(challengerV1.MECHANISMS.map((mechanism) => mechanism.id)),
  families: challengerV1.FAMILIES.length,
  inputs: Object.freeze([...new Set(challengerV1.MECHANISMS.map((mechanism) => mechanism.input))]),
  thresholds: Object.freeze(
    challengerV1.MECHANISMS.map((mechanism) =>
      Object.freeze({ mechanism: mechanism.id, factor: mechanism.factor, threshold: mechanism.threshold })
    )
  ),
  rules: Object.freeze({
    equal_weight: challengerV1.RULES.equal_weight,
    min_usable_mechanisms: challengerV1.RULES.min_usable_mechanisms,
    agreement_deadband: challengerV1.RULES.agreement_deadband,
    conviction_bands: challengerV1.RULES.conviction_bands.length,
    family_weighting: challengerV1.RULES.family_weighting,
    total_weight: challengerV1.RULES.total_weight,
    inherited_from: challengerV1.PARENT_VERSION
  }),
  config_status: challengerV1.STATUS.config_status,
  blocked_requirements: Object.freeze(challengerV1.STATUS.blocked_requirements.slice()),
  label_as: challengerV1.STATUS.label,
  what_changed_label: challengerV1.STATUS.what_changed_label,
  executable: true,
  is_the_candidate: false
});


/**
 * The identity the target is checked against, imported rather than restated. If the research ever gives the
 * candidate executable rules, this module has to be revisited deliberately instead of quietly inheriting the
 * change - which is why the mismatch throws rather than warns.
 */
if (challengerV1.STATUS.candidate_id !== CANDIDATE.id) {
  throw new Error(
    `the challenger names candidate ${challengerV1.STATUS.candidate_id} and the identity module names ${CANDIDATE.id}`
  );
}
if (challengerV1.STATUS.specification_version !== CANDIDATE.specification_version) {
  throw new Error(
    `the challenger implements specification ${challengerV1.STATUS.specification_version} and the candidate is ${CANDIDATE.specification_version}`
  );
}
if (CANDIDATE.rule_defined !== false) {
  throw new Error(
    "the candidate now declares executable rules; the identity correction of 2026-12-05 has to be withdrawn on purpose, not inherited"
  );
}

/**
 * The requirements the candidate's own specification leaves open, in the register's own words. These are the
 * missing rules: no transcription here, so the report cannot drift from the register it cites.
 */
const MISSING_RULE_REQUIREMENTS = Object.freeze(["X-06", "X-07", "X-11", "TGT-03"]);

/**
 * Extract the missing rules from a loaded `requirements.register.json`.
 *
 * A requirement that has disappeared from the register is an error, not an empty row: the report would otherwise
 * claim there is nothing missing on the strength of a file that no longer says anything.
 */
function missingRules(register) {
  const requirements = (register && register.requirements) || [];
  return MISSING_RULE_REQUIREMENTS.map((id) => {
    const found = requirements.find((entry) => entry.id === id);
    if (!found) throw new Error(`the requirement register no longer carries ${id}; the missing-rule report would go silent`);
    return Object.freeze({
      requirement: found.id,
      category: found.category || null,
      status: found.status || null,
      statement: found.statement,
      fields: Object.freeze((found.fields || []).slice()),
      question: found.question || null,
      note: found.notes || null
    });
  });
}

/** The answer to "does the intended challenger have complete executable rules?" - no, and why, in one object. */
const RULES_VERDICT = Object.freeze({
  target_has_complete_executable_rules: false,
  executable_vehicle: CHALLENGER.id,
  executable_vehicle_runs: CHALLENGER.executable,
  executable_vehicle_is_the_candidate: CHALLENGER.is_the_candidate,
  answer:
    `No. ${CANDIDATE.id} leaves the sign, weight, threshold, fallback and gate of every factor undefined and its own ` +
    `register says so; ${CHALLENGER.id} runs, but on ${CHALLENGER.parent}'s inherited thresholds, so it cannot stand ` +
    "in for the candidate's rules.",
  missing: MISSING_RULE_REQUIREMENTS.slice(),
  closing_rule:
    "the missing rules close only through the candidate's own artefacts (frozen coefficients, thresholds, gates and a " +
    "registered evaluation plan) or a new versioned specification - never by adopting another book's numbers"
});

/** The target as two named artefacts, for anything that has to bind a claim to it. */
function binding() {
  return {
    candidate: {
      id: CANDIDATE.id,
      specification_version: CANDIDATE.specification_version,
      name: CANDIDATE.name,
      cutoff: CANDIDATE.cutoff,
      horizon: CANDIDATE.horizon,
      research_status: CANDIDATE.research_status,
      config_status: CANDIDATE.config_status,
      rule_defined: CANDIDATE.rule_defined
    },
    challenger: {
      id: CHALLENGER.id,
      parent: CHALLENGER.parent,
      frozen_on: CHALLENGER.frozen_on,
      registry_key: CHALLENGER.registry_key,
      source: CHALLENGER.source,
      mechanisms: CHALLENGER.mechanisms,
      families: CHALLENGER.families,
      inputs: CHALLENGER.inputs.length,
      executable: CHALLENGER.executable,
      is_the_candidate: CHALLENGER.is_the_candidate
    }
  };
}

/**
 * The two books that must not be ratified into the target role, with what each one is and why it is refused.
 * Their live status is read by the builder and re-checked there, so this list cannot outlive the files.
 */
const REFUSED_SUBSTITUTES = Object.freeze([
  Object.freeze({
    key: "usd_candidate_25f_v1",
    book: "usd-l1-factor-rulebook-v2.0.0-draft",
    label: "the twenty-five-factor book and its 23-input table",
    artefacts: Object.freeze([
      "config/usd_l1_factor_rulebook_v2_draft.json",
      "data/usd-layer1-inputs/model-candidate-v2-proposal.json",
      "data/usd-layer1-inputs/units-and-operands-v2-review.json",
      "docs/research/usd-session/v2/CANDIDATE_MODEL_RULES_20261205.md",
      "docs/research/usd-session/v2/UNITS_AND_OPERANDS_REVIEW_20261205.md"
    ]),
    what_it_is:
      "a proposal drafted 2026-12-05: twenty-five rows, twenty-three prepared inputs, six voting families, five bands " +
      "and a family-balanced vote, awaiting ratification",
    short: "a draft proposal awaiting ratification",
    why_not: Object.freeze([
      "it is a proposal, not a ratified model: its own file records status DRAFT_UNAPPROVED_NOT_FROZEN and ratification PENDING, and that nothing in it is approved, frozen or consumed",
      "ratifying or implementing it as the challenger would change the target identity by declaration, which is the owner's decision and not a builder's",
      "the candidate's own register forbids filling an unresolved numeric parameter, weight, threshold or lookback, which is what adopting a draft's thresholds would do"
    ]),
    preserve_as:
      "it stays reviewable and unratified as separate work, and its 23-row table stays out of the target's rule set"
  }),
  Object.freeze({
    key: "usd_l1_25f_h1",
    book: "USD-L1-25F-H1-v0.1.0",
    label: "the nine-series H1 package",
    artefacts: Object.freeze([
      "backtester/packages/USD-L1-25F-H1-v0.1.0/RULEBOOK.md",
      "backtester/packages/USD-L1-25F-H1-v0.1.0/inputs.json"
    ]),
    what_it_is:
      "a pre-evaluation research hypothesis over twenty-five adjudicated rows and nine declared features, with three " +
      "voting families and its own thresholds and conviction bands",
    short: "a pre-evaluation hypothesis with its own design choices, not the candidate",
    why_not: Object.freeze([
      "its own rulebook states that its choices change the model relative to the original intended specification",
      "its thresholds (5 bp, 0.30%, 0.15%, 1%) and its bands are H1 design choices, not the candidate's",
      "selecting it would make a different model the subject of the run, which is the substitution the owner corrected"
    ]),
    preserve_as: "it remains a benchmark contract over nine audited series as separate work, and is not the target"
  })
]);

/**
 * Check a claim of the form "this work is for candidate X, run through challenger Y".
 *
 * The failure modes are named rather than collapsed into `false`, because each one has a different fix: a wrong
 * candidate id is a different assignment, a refused book is the substitution this correction exists to stop, and
 * naming the candidate as the executable book would run a rule the research never wrote.
 */
function assessBinding(claim = {}) {
  const problems = [];
  const candidateId = claim.candidate_id === undefined || claim.candidate_id === null ? null : String(claim.candidate_id);
  const challengerId =
    claim.challenger_id === undefined || claim.challenger_id === null ? null : String(claim.challenger_id);

  if (candidateId !== CANDIDATE.id) {
    problems.push(
      `the target candidate is ${CANDIDATE.id}, not ${candidateId === null ? "nothing" : JSON.stringify(candidateId)}`
    );
  }
  if (challengerId === CANDIDATE.id) {
    problems.push(
      `${CANDIDATE.id} declares no executable rule (rule_defined: false), so naming it as the book would run a rule the research never wrote`
    );
  } else if (challengerId !== CHALLENGER.id) {
    const refused = REFUSED_SUBSTITUTES.find((entry) => entry.key === challengerId || entry.book === challengerId);
    if (refused) {
      problems.push(`${refused.book} is refused as the target challenger: it is ${refused.short}`);
      problems.push(...refused.why_not.map((line) => `${refused.book}: ${line}`));
    } else {
      problems.push(
        `the target challenger is ${CHALLENGER.id}, not ${challengerId === null ? "nothing" : JSON.stringify(challengerId)}`
      );
    }
  }
  return {
    ok: problems.length === 0,
    candidate_id: candidateId,
    challenger_id: challengerId,
    target: binding(),
    problems
  };
}

module.exports = {
  IDENTITY_VERSION,
  CANDIDATE,
  CHALLENGER,
  MISSING_RULE_REQUIREMENTS,
  RULES_VERDICT,
  REFUSED_SUBSTITUTES,
  missingRules,
  binding,
  assessBinding
};

