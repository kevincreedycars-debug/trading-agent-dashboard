"use strict";

/**
 * Whether a score may be produced - and, until it may, exactly what is missing.
 *
 * The acceptance step reads this module rather than deciding for itself that a resolved register is a scorable model.
 * The two questions are different and have been confused once already: whether a *dataset* may be recorded is the
 * acceptance step's question, and whether the *candidate's rules* exist is this one's. Resolving `X-06`, `X-07`,
 * `X-11` and `TGT-03` writes four decisions into the register; it does not produce the artefacts those decisions
 * describe, and a status field is not a coefficient.
 *
 * So eligibility is not read from a status. It is read from the things a scored run actually consumes, each held to the
 * register's own field list rather than to a list typed here:
 *
 *   - **the rules** (`X-06`): a registered model artefact with a version, a digest that reproduces from the file, and
 *     an answer to every field the register names - centring and scaling constants, coefficients, ordered thresholds,
 *     the gate artefact, fallback priority and the model hashes themselves;
 *   - **the split** (`X-07`): sample dates, a development/validation/holdout split whose holdout begins after
 *     validation ends, the exposure registry and the warm-up;
 *   - **the margins** (`X-11`): `DELTA_MIN`, the equivalence margin, the coverage floor and the calibration criterion,
 *     frozen before validation and holdout rather than chosen after them;
 *   - **the label** (`TGT-03`): `P0`, `P1` and a non-negative `EPS_LABEL`;
 *   - **the model**: the candidate declares a rule. A frozen proxy's inherited thresholds are not that rule, so the
 *     challenger cannot stand in here even though it runs;
 *   - **every applicable requirement**: a row still `UNRESOLVED` or `CONDITIONAL` is a question the research has not
 *     answered, and a score produced over it would answer it by accident.
 *
 * Nothing here enables anything. `assess` returns a verdict and the evidence object the acceptance step requires; it
 * writes no file, reads no network, and flips no flag. Today, in this checkout, it is ineligible on every one of the
 * grounds above, which is the honest state and not a defect to route around.
 *
 * Research only.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const target = require("./target_model_identity");

const SCHEMA_VERSION = "usd-l1-scoring-eligibility-v1";

// The register's own words for a row that is not closed. `FIXED` is the only status this register uses for a
// resolution; any other word is reported rather than read as agreement, because a status nobody defined cannot settle
// a question.
const OPEN_STATUSES = Object.freeze(["UNRESOLVED", "CONDITIONAL"]);
const RESOLVED_STATUS = "FIXED";

// Which requirement registers which part of a scored run. The mapping is the register's - `X-06` asks for the model
// artefacts, `X-07` for the split, `X-11` for the margins and `TGT-03` for the label - and is imported from the
// target's own identity rather than restated as documentation here.
const EVIDENCE_REQUIREMENTS = Object.freeze({
  rules: "X-06",
  split: "X-07",
  margins: "X-11",
  label: "TGT-03",
});

// The register's own field lists, quoted so that "the artefact answers the requirement" is checked against the words
// the requirement is written in. A configuration that answers `delta_min` when the register asks for `DELTA_MIN` has
// not answered it; it has renamed it.
const REGISTER_FIELDS = Object.freeze({
  rules: Object.freeze([
    "mu_j",
    "sigma_j>0",
    "intercept/beta/gamma",
    "THETA_DOWN/THETA_UP",
    "gate artefact",
    "FALLBACK_PRIORITY",
    "model hashes",
  ]),
  split: Object.freeze([
    "sample dates",
    "development/validation/holdout split",
    "exposure registry",
    "warm-up",
  ]),
  margins: Object.freeze([
    "DELTA_MIN",
    "equivalence margin",
    "coverage floor",
    "calibration criterion",
  ]),
  label: Object.freeze(["P0", "P1", "EPS_LABEL"]),
});

const HEX64 = /^[0-9a-f]{64}$/;

function digestOf(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

/** A hash is a hash: 64 lowercase hex characters, or it is not one. */
function isDigest(value) {
  return typeof value === "string" && HEX64.test(value);
}

function text(value) {
  return value === null || value === undefined || value === "" ? null : String(value);
}

/** Every requirement's state, read from the register's own `status` field. */
function requirementsOf(register) {
  const rows = (register && (register.requirements || register.rows)) || [];
  return rows.map((row) => {
    const status = text(row && row.status);
    const upper = status === null ? null : status.toUpperCase();
    const open = status === null || OPEN_STATUSES.includes(upper);
    const unknown = !open && upper !== RESOLVED_STATUS;
    return {
      id: row && row.id,
      status,
      open,
      unknown,
      // A resolution with no value is a status without an artefact: the row says the question is closed and does not
      // say with what, which is precisely the state that must not enable a score.
      value: row && row.value === undefined ? null : row.value,
    };
  });
}

/** Does the register row's recorded value name this artefact, at this version? */
function namesArtefact(value, artefact) {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") {
    return value.includes(artefact.artefact) || value.includes(artefact.version);
  }
  if (typeof value === "object") {
    const id = text(value.artefact || value.id);
    const version = text(value.version);
    return (id === null || id === artefact.artefact) && (version === null || version === artefact.version);
  }
  return false;
}

/** The register row that registers this part of the run, held to its own status *and* its own recorded value. */
function registrationProblems(states, requirement, artefact, label) {
  const problems = [];
  const row = states.find((state) => state.id === requirement);
  if (!row) {
    problems.push(`${label}: the register carries no ${requirement}, so the artefact's registration cannot be read`);
    return problems;
  }
  if (row.open) problems.push(`${label}: ${requirement} is ${row.status || "null"}, so nothing is registered under it yet`);
  else if (row.unknown) problems.push(`${label}: ${requirement} carries ${row.status}, which reads as neither open nor ${RESOLVED_STATUS}`);
  if (row.value === null) {
    problems.push(`${label}: ${requirement} records no value, so its status closes a question without naming an artefact`);
  } else if (!namesArtefact(row.value, artefact)) {
    problems.push(`${label}: ${requirement} records ${JSON.stringify(row.value)}, which does not name ${artefact.artefact} ${artefact.version}`);
  }
  return problems;
}

/** A digest is only evidence when it is recomputed from the file it claims to describe. */
function digestProblems({ entry, root, label }) {
  const problems = [];
  const sha256 = text(entry.sha256);
  const relative = text(entry.path);
  let reproduced = null;
  if (!isDigest(sha256)) {
    problems.push(`${label}: sha256 is not a 64-character hex digest: ${JSON.stringify(sha256)}`);
    return { problems, reproduced };
  }
  if (!relative) {
    problems.push(`${label}: no path accompanies the digest, so it cannot be reproduced from this checkout`);
    return { problems, reproduced };
  }
  if (!root) {
    problems.push(`${label}: no repository root was given, so ${relative} could not be read and the digest is unverified`);
    return { problems, reproduced };
  }
  try {
    reproduced = digestOf(path.join(root, relative)) === sha256;
  } catch (error) {
    problems.push(`${label}: ${relative} could not be read, so the digest is unverified: ${error.code || error.message}`);
    return { problems, reproduced };
  }
  if (!reproduced) problems.push(`${label}: the digest of ${relative} does not reproduce the recorded ${sha256}`);
  return { problems, reproduced };
}

/** Which of the register's own field labels the artefact leaves unanswered. */
function unanswered(fields, labels) {
  const answers = fields && typeof fields === "object" ? fields : {};
  return labels.filter((name) => {
    const value = answers[name];
    return value === undefined || value === null || value === "";
  });
}

/**
 * One rule artefact: an id, a version, a digest that reproduces, and an answer to every field `X-06` names. The model
 * hashes are the artefact's own, which is why `X-06` asks for them as a field rather than as a note.
 */
function assessArtefact(entry, { states, root, index }) {
  const label = `rule artefact${index === undefined ? "" : ` ${index + 1}`}`;
  if (!entry || typeof entry !== "object") {
    return { problems: [`${label}: no artefact was offered`], record: null };
  }
  const artefact = text(entry.artefact || entry.id);
  const version = text(entry.version);
  const requirement = text(entry.requirement) || EVIDENCE_REQUIREMENTS.rules;
  const problems = [];
  if (!artefact) problems.push(`${label}: the artefact has no id, so the register cannot name it`);
  if (!version) problems.push(`${label}: the artefact has no version, and a digest without a version names no artefact`);

  const digest = digestProblems({ entry, root, label });
  problems.push(...digest.problems);
  problems.push(...registrationProblems(states, requirement, { artefact, version }, label));

  const missing = unanswered(entry.fields, REGISTER_FIELDS.rules);
  if (missing.length) {
    const answered = REGISTER_FIELDS.rules.length - missing.length;
    problems.push(
      `${label}: the artefact answers ${answered} of the ${REGISTER_FIELDS.rules.length} fields ` +
        `${EVIDENCE_REQUIREMENTS.rules} names; unanswered: ${missing.join(", ")}`
    );
  }

  return {
    problems,
    record: {
      requirement,
      artefact,
      version,
      sha256: text(entry.sha256),
      path: text(entry.path),
      digest_reproduced: digest.reproduced,
      fields_answered: REGISTER_FIELDS.rules.length - missing.length,
      fields_required: REGISTER_FIELDS.rules.length,
    },
  };
}

/** One section of the evaluation configuration, held to the register's field list for its own requirement. */
function assessSection({ section, entry, label, requirement }) {
  if (!entry || typeof entry !== "object") {
    return { problems: [`${label}: the evaluation configuration carries no ${section} section`], record: null };
  }
  const missing = unanswered(entry, REGISTER_FIELDS[section]);
  const problems = [];
  if (missing.length) {
    const answered = REGISTER_FIELDS[section].length - missing.length;
    problems.push(
      `${label}: ${section} answers ${answered} of the ${REGISTER_FIELDS[section].length} fields ${requirement} names; ` +
        `unanswered: ${missing.join(", ")}`
    );
  }
  return {
    problems,
    record: {
      section,
      requirement,
      fields_answered: REGISTER_FIELDS[section].length - missing.length,
      fields_required: REGISTER_FIELDS[section].length,
    },
  };
}

/** The split is only a holdout if it begins after validation ends, so the ordering is checked rather than assumed. */
function splitOrderProblems(entry, label) {
  const problems = [];
  const split = entry && entry["development/validation/holdout split"];
  if (!split || typeof split !== "object") return problems;
  const parts = ["development", "validation", "holdout"];
  const missing = parts.filter((part) => !split[part] || !text(split[part].start) || !text(split[part].end));
  if (missing.length) {
    problems.push(`${label}: the split does not bound ${missing.join(", ")} with a start and an end`);
    return problems;
  }
  if (Date.parse(split.holdout.start) <= Date.parse(split.validation.end)) {
    problems.push(
      `${label}: the holdout begins on ${split.holdout.start} and validation ends on ${split.validation.end}, ` +
        "so the holdout is not untouched"
    );
  }
  return problems;
}

/** `EPS_LABEL` is a nonnegative band in the register's own words, so a negative or non-numeric one is refused. */
function labelBandProblems(entry, label) {
  if (!entry || typeof entry !== "object") return [];
  const band = entry["EPS_LABEL"];
  if (band === undefined || band === null || band === "") return [];
  if (typeof band !== "number" || !Number.isFinite(band) || band < 0) {
    return [`${label}: EPS_LABEL is ${JSON.stringify(band)}, and the register requires a nonnegative band`];
  }
  return [];
}

/**
 * The evaluation configuration: one dated artefact that registers the split, the margins and the label, frozen before
 * validation and holdout. Three requirements are read from it, and each section is held to that requirement's fields.
 */
function assessEvaluation(entry, { states, root }) {
  const label = "evaluation configuration";
  if (!entry || typeof entry !== "object") {
    return { problems: ["evaluation configuration: none was offered"], record: null };
  }
  const artefact = text(entry.artefact || entry.id);
  const version = text(entry.version);
  const problems = [];
  if (!artefact) problems.push(`${label}: no artefact id, so the register cannot name it`);
  if (!version) problems.push(`${label}: no version, and a digest without a version names no configuration`);

  const digest = digestProblems({ entry, root, label });
  problems.push(...digest.problems);

  if (entry.frozen_before_validation !== true) {
    problems.push(
      `${label}: frozen_before_validation is ${JSON.stringify(entry.frozen_before_validation)}; ${EVIDENCE_REQUIREMENTS.margins} ` +
        "requires the margins frozen before validation and holdout, not chosen after them"
    );
  }
  if (!text(entry.frozen_at)) problems.push(`${label}: no frozen_at date, so the freeze cannot be dated against the split`);

  const requirements = entry.requirements && typeof entry.requirements === "object" ? entry.requirements : {};
  const sectionRequirements = {};
  for (const section of ["split", "margins", "label"]) {
    sectionRequirements[section] = text(requirements[section]) || EVIDENCE_REQUIREMENTS[section];
  }

  const sections = entry.fields && typeof entry.fields === "object" ? entry.fields : {};
  const records = {};
  for (const section of ["split", "margins", "label"]) {
    const result = assessSection({ section, entry: sections[section], label, requirement: sectionRequirements[section] });
    problems.push(...result.problems);
    records[section] = result.record;
  }
  problems.push(...splitOrderProblems(sections.split, label));
  problems.push(...labelBandProblems(sections.label, label));

  // One configuration registers three questions, so each of the three rows must name this artefact and carry a value.
  for (const section of ["split", "margins", "label"]) {
    problems.push(...registrationProblems(states, sectionRequirements[section], { artefact, version }, `${label} (${section})`));
  }

  return {
    problems,
    record: {
      artefact,
      version,
      sha256: text(entry.sha256),
      path: text(entry.path),
      digest_reproduced: digest.reproduced,
      frozen_at: text(entry.frozen_at),
      frozen_before_validation: entry.frozen_before_validation === true,
      sections: records,
    },
  };
}



/**
 * The whole question, in memory. Nothing is written and nothing is enabled: the caller receives a verdict and the
 * evidence object it may hand to the acceptance step, which admits an `allowed` verdict only when that evidence holds.
 *
 * @param {object} options
 * @param {object|null} [options.register] the loaded `requirements.register.json`
 * @param {object|null} [options.model] the model that must declare a rule, named as the identity module names it
 * @param {object[]} [options.artefacts] rule artefacts, each with `artefact`, `version`, `sha256`, `path`, `fields`
 * @param {object|null} [options.evaluation] the dated evaluation configuration, frozen before validation and holdout
 * @param {string|null} [options.root] repository root, so each digest can be recomputed from its file
 * @param {string|null} [options.registerPath] where the register was read from, for the report
 * @returns {{ok: boolean, eligible: boolean, problems: string[], evidence: object}}
 */
function assess({
  register = null,
  model = null,
  artefacts = [],
  evaluation = null,
  root = null,
  registerPath = null,
} = {}) {
  const problems = [];
  const states = requirementsOf(register);
  const openStates = states.filter((state) => state.open);
  const unknownStates = states.filter((state) => state.unknown);
  const resolvedStates = states.filter((state) => !state.open && !state.unknown);

  const evidence = {
    schema_version: SCHEMA_VERSION,
    generated_by: "lib/layer1_backtesting/scoring_eligibility.js#assess",
    eligible: false,
    register: {
      path: registerPath,
      rows: states.length,
      applicable: states.length,
      open: openStates.map((state) => state.id),
      open_count: openStates.length,
      unreadable_status: unknownStates.map((state) => ({ requirement: state.id, status: state.status })),
      resolved: resolvedStates.map((state) => state.id),
    },
    model: model
      ? {
          id: text(model.id),
          rule_defined: model.rule_defined === true,
          is_the_candidate: model.is_the_candidate !== false,
        }
      : null,
    rules: [],
    evaluation: null,
    note:
      "eligibility is read from registered artefacts, their versions and reproduced digests - never from a " +
      "requirement's status alone; this verdict enables nothing and writes nothing",
  };

  if (!register) {
    problems.push(`${registerPath || "the register"} could not be read, so no requirement's state is known`);
  } else if (states.length === 0) {
    problems.push(`${registerPath || "the register"} carries no requirements, so nothing can be held to it`);
  }

  for (const state of openStates) {
    problems.push(`${state.id} is ${state.status || "null"}, so an applicable requirement is still open`);
  }
  for (const state of unknownStates) {
    problems.push(
      `${state.id} carries ${state.status}, which reads as neither ${OPEN_STATUSES.join(" nor ")} nor ${RESOLVED_STATUS}`
    );
  }

  if (!model) {
    problems.push("no model was named, so whether it declares a rule is unknown");
  } else {
    if (model.rule_defined !== true) {
      problems.push(
        `${text(model.id)} declares rule_defined: ${model.rule_defined}; ` +
          "a score under it would be a rule the research never wrote"
      );
    }
    if (text(model.id) !== target.CANDIDATE.id) {
      problems.push(`model: expected ${target.CANDIDATE.id}, received ${text(model.id)}`);
    }
    if (model.is_the_candidate === false) {
      problems.push(`${text(model.id)} is not the candidate, so it cannot supply the candidate's rule`);
    }
  }

  const offered = Array.isArray(artefacts) ? artefacts : [];
  if (offered.length === 0) {
    problems.push("no rule artefact was offered, so there is no version and no digest to validate");
  }
  offered.forEach((entry, index) => {
    const result = assessArtefact(entry, { states, root, index });
    problems.push(...result.problems);
    if (result.record) evidence.rules.push(result.record);
  });

  const evaluationResult = assessEvaluation(evaluation, { states, root });
  problems.push(...evaluationResult.problems);
  evidence.evaluation = evaluationResult.record;

  const eligible = problems.length === 0;
  evidence.eligible = eligible;
  return { ok: eligible, eligible, problems, evidence };
}

/**
 * Whether an eligibility record may be admitted as the evidence behind an `allowed: true` verdict.
 *
 * A caller can hand in any object, so this does not trust `eligible`: it re-reads every field the record must carry and
 * refuses one that says it is eligible without naming a version, a digest, a reproduced file, a frozen evaluation
 * configuration and a register with nothing open. A verdict is not evidence of itself.
 */
function admissible(evidence) {
  if (!evidence || typeof evidence !== "object") {
    return { ok: false, problems: ["no scoring-eligibility record accompanied the verdict"] };
  }
  const problems = [];
  if (evidence.schema_version !== SCHEMA_VERSION) {
    problems.push(`the eligibility record is ${JSON.stringify(evidence.schema_version)}, not ${SCHEMA_VERSION}`);
  }
  if (evidence.eligible !== true) {
    problems.push(`the eligibility record is not eligible (${evidence.eligible === false ? "false" : "unset"})`);
  }

  const register = evidence.register || {};
  if (Number(register.open_count) !== 0) {
    const count = register.open_count === undefined ? "an unstated number of" : register.open_count;
    problems.push(`the register still has ${count} open requirement(s)`);
  }

  const model = evidence.model || {};
  if (model.rule_defined !== true) problems.push("the eligibility record shows no model that declares a rule");
  if (text(model.id) !== target.CANDIDATE.id) {
    problems.push(`the eligibility record names ${text(model.id)}, not ${target.CANDIDATE.id}`);
  }

  const rules = Array.isArray(evidence.rules) ? evidence.rules : [];
  if (rules.length === 0) problems.push("the eligibility record cites no rule artefact");
  rules.forEach((rule, index) => {
    const label = `rule artefact ${index + 1}`;
    if (!text(rule.artefact) || !text(rule.version)) problems.push(`${label}: no id or no version`);
    if (!isDigest(rule.sha256)) problems.push(`${label}: no 64-character digest`);
    if (rule.digest_reproduced !== true) problems.push(`${label}: the digest was not reproduced from the file`);
    if (Number(rule.fields_answered) !== Number(rule.fields_required)) {
      problems.push(`${label}: ${rule.fields_answered} of ${rule.fields_required} register fields answered`);
    }
  });

  const evaluation = evidence.evaluation || null;
  if (!evaluation) {
    problems.push("the eligibility record cites no evaluation configuration");
  } else {
    if (!text(evaluation.version) || !isDigest(evaluation.sha256)) {
      problems.push("the evaluation configuration has no version or no digest");
    }
    if (evaluation.digest_reproduced !== true) {
      problems.push("the evaluation configuration's digest was not reproduced from the file");
    }
    if (evaluation.frozen_before_validation !== true) {
      problems.push("the evaluation configuration is not recorded as frozen before validation and holdout");
    }
    for (const section of ["split", "margins", "label"]) {
      const record = (evaluation.sections || {})[section];
      if (!record) problems.push(`the evaluation configuration carries no ${section} section`);
      else if (Number(record.fields_answered) !== Number(record.fields_required)) {
        problems.push(`${section}: ${record.fields_answered} of ${record.fields_required} register fields answered`);
      }
    }
  }

  return { ok: problems.length === 0, problems };
}

module.exports = {
  SCHEMA_VERSION,
  EVIDENCE_REQUIREMENTS,
  REGISTER_FIELDS,
  OPEN_STATUSES,
  RESOLVED_STATUS,
  assess,
  admissible,
  requirementsOf,
  namesArtefact,
};

