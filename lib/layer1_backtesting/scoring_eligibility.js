"use strict";

/**
 * Whether a score may be produced - and, until it may, exactly what is missing, and what is not missing but open.
 *
 * The acceptance step reads this module rather than deciding for itself that a resolved register is a scorable model.
 * The two questions are different and have been confused once already: whether a *dataset* may be recorded is the
 * acceptance step's question, and whether the *candidate's rules* exist is this one's. Resolving `X-06`, `X-07`,
 * `X-11` and `TGT-03` writes four decisions into the register; it does not produce the artefacts those decisions
 * describe, and a status field is not a coefficient.
 *
 * **A requirement blocks according to its declared scope, not its status alone.** The register already says what each
 * row governs: `X-06` is a `model_artefact` - "build inputs, not market data" - so nothing runs without it; the
 * `evaluation` rows are the design a result is judged by; the `TGT` family is the target and label contract; and the
 * `CH-F`, `EV-` and `LED-` rows are *inputs*, whose absence the register itself already knows how to handle (`X-02`
 * quarantines a failed optional feature and invalidates a failed required one, `TGT-06` marks the label unscorable,
 * `LED-06`/`LED-08` retain and report a missing or failed observation). So an open input requirement narrows the
 * population and produces an abstention; it does not by itself forbid a score. Reading all 62 rows and refusing over
 * every open one would make the data agent's queue a scoring rule, which it is not.
 *
 * The mapping is declared in one place below, with the basis recorded on every row, and an open row whose scope the
 * register does not declare is reported as unclassified rather than filed under a guess. A `CONDITIONAL` row that
 * names no field deciding *when* it applies is reported as unstated applicability - explicitly, not bypassed.
 *
 * Eligibility is then read from the things a scored run actually consumes:
 *
 *   - **the rules** (`X-06`): a registered model artefact with an id, a version, an approval that names who approved it
 *     and when, a digest that reproduces from the file, and an answer to every field *its own design* requires;
 *   - **the split** (`X-07`), **the margins** (`X-11`) and **the label** (`TGT-03`): one dated evaluation
 *     configuration, frozen before validation, with a holdout that begins after validation ends and a non-negative
 *     `EPS_LABEL`;
 *   - **the model**: the candidate declares a rule, and declares which design it is. A rule-based design is held to
 *     the artefact's own schema - a frozen voting rule has no `mu_j` and is not asked for one - and a fitted design is
 *     held to `X-06`'s list. Neither is approved because its fields exist: the register must name it, at that version,
 *     and the digest must come from the file.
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

const SCHEMA_VERSION = "usd-l1-scoring-eligibility-v2";

// The register's own words for a row that is not closed. `FIXED` is the only status this register uses for a
// resolution; any other word is reported rather than read as agreement, because a status nobody defined cannot settle
// a question.
const OPEN_STATUSES = Object.freeze(["UNRESOLVED", "CONDITIONAL"]);
const RESOLVED_STATUS = "FIXED";
const CONDITIONAL_STATUS = "CONDITIONAL";

// What a requirement governs, in the register's own vocabulary. These four words are the whole of item one: a row is
// read into the part of the run it constrains, and only the first three refuse a score.
const SCOPE = Object.freeze({
  EXECUTION: "execution",
  EVALUATION: "evaluation",
  PUBLICATION: "publication",
  DATA: "data",
});

const ALL_SCOPES = Object.freeze([SCOPE.EXECUTION, SCOPE.EVALUATION, SCOPE.PUBLICATION, SCOPE.DATA]);

// A score exists to be compared against a frozen design and then published, so the two refusals are kept together:
// `X-12` (a shadow collection must declare its own issue/expiry and cohort) does not stop a calculation, but a number
// this lane may not publish is not produced here either. The distinction is recorded per row rather than collapsed, so
// a reader can see which ground fired.
const BLOCKING_SCOPES = Object.freeze([SCOPE.EXECUTION, SCOPE.EVALUATION, SCOPE.PUBLICATION]);

/**
 * The register's `category` values that name an input to the run rather than the run itself.
 *
 * Quoted from the rows: `series`/`transform`/`event`/`calendar` are catalogue inputs, `clock`/`provenance`/`revision`
 * are their stamps and vintages, `missing_policy`/`duplicates`/`metadata`/`text`/`leakage`/`session`/`access` are the
 * controls over how they are read, and `storage` is where they are kept. Every one of them describes an input or the
 * handling of one; none of them describes the model or the design a result is judged by.
 */
const DATA_CATEGORIES = Object.freeze([
  "series",
  "transform",
  "event",
  "calendar",
  "clock",
  "provenance",
  "revision",
  "missing_policy",
  "duplicates",
  "metadata",
  "text",
  "leakage",
  "session",
  "positioning",
  "access",
  "storage",
]);

// The target family. `TGT-01`..`TGT-05` are the instrument, the pairing, the label, the universe and the revision
// policy - what a result is *about* - so a result produced before they are settled would be measured against a
// definition the research has not fixed. `TGT-06` and `TGT-07` are fixed policies and are not blocked by this rule.
const TARGET_FAMILY = /^TGT-/;

/** Rows whose scope differs from the one their category would give them, with the register's own words as the basis. */
const SCOPE_EXCEPTIONS = Object.freeze({
  "X-12": Object.freeze({
    scope: SCOPE.PUBLICATION,
    basis:
      "statement: any shadow collection requires a separately declared issue/expiry and cohort - it governs publishing " +
      "a shadow result, not producing a retrospective one",
  }),
});

/**
 * The register's registered missing-data rules, by id, and what each one decides.
 *
 * These four rows are what makes an open input requirement survivable: the register has already said what happens to
 * an absent value. They are read, never restated - if one of them is unresolved the treatment is not declared, and
 * then every open input requirement becomes a blocker because there is no rule to hand it to.
 */
const MISSING_DATA_REQUIREMENTS = Object.freeze([
  Object.freeze({ requirement: "X-02", governs: "a required or optional feature that is invalid or absent" }),
  Object.freeze({ requirement: "TGT-06", governs: "an endpoint that is missing or invalid" }),
  Object.freeze({ requirement: "LED-06", governs: "a value missing at its source" }),
  Object.freeze({ requirement: "LED-08", governs: "a failed or unknown retrieval" }),
]);

/** The two designs the register can describe, and the schema each is held to. */
const DESIGNS = Object.freeze(["rule_based", "fitted"]);

/** The only approval state that approves anything. */
const APPROVED = "APPROVED";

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

/** The register's `category` for a row, lowercased and trimmed; null when the row declares none. */
function categoryOf(row) {
  const category = text(row && row.category);
  return category === null ? null : category.trim().toLowerCase();
}

/**
 * Which part of a scored run a requirement governs, and the register's own basis for saying so.
 *
 * The order is deliberate and each step quotes a declared field rather than a preference: a category the register
 * defines for the model or the evaluation decides first, then the target family (whose rows are what a result is
 * *about* rather than inputs to it), then the input categories. A row this module cannot place is returned with a null
 * scope and its basis spelled out, so `assess` can report it as unclassified instead of filing it under a guess.
 *
 * @param {object|null} row one register row
 * @returns {{scope: string|null, basis: string}}
 */
function declaredScope(row) {
  const id = text(row && row.id);
  const category = categoryOf(row);
  const exception = id === null ? null : SCOPE_EXCEPTIONS[id];
  if (exception) return { scope: exception.scope, basis: exception.basis };
  if (category === "model_artefact") {
    return {
      scope: SCOPE.EXECUTION,
      basis: "category:model_artefact - the build inputs the model needs before it can run at all",
    };
  }
  if (category === "evaluation") {
    return {
      scope: SCOPE.EVALUATION,
      basis: "category:evaluation - the design a result is evaluated, compared and published by",
    };
  }
  if (id !== null && TARGET_FAMILY.test(id)) {
    return {
      scope: SCOPE.EVALUATION,
      basis: "family:TGT - the target, label and population a result is measured against",
    };
  }
  if (category !== null && DATA_CATEGORIES.includes(category)) {
    return { scope: SCOPE.DATA, basis: `category:${category} - an input, or the handling of one` };
  }
  return {
    scope: null,
    basis:
      `the register declares category ${JSON.stringify(category)} for ${JSON.stringify(id)}, which this module ` +
      "cannot place, so the row's scope is unstated here",
  };
}

/**
 * Does a `CONDITIONAL` row say when it applies?
 *
 * A conditional requirement is not automatically a blocker - `CH-F20` is a possible addition to `F4`, not a
 * precondition - but neither is it dropped. This register declares no machine-readable trigger on any row (`applies_when`
 * appears nowhere), so the only honest answer is `UNSTATED`, carrying the row's own words. An `UNSTATED` row in a
 * blocking scope refuses a score; in the input scope it is reported and left to the missing-data rules.
 *
 * @param {object|null} row one register row
 * @returns {{state: string, reason: string|null}}
 */
function applicabilityOf(row) {
  const status = text(row && row.status);
  if (status === null || status.toUpperCase() !== CONDITIONAL_STATUS) {
    return { state: "STATED", reason: null };
  }
  const id = text(row && row.id);
  const trigger = row && row.applies_when !== undefined && row.applies_when !== null ? row.applies_when : null;
  const note = text(row && row.notes);
  return {
    state: "UNSTATED",
    reason:
      (trigger === null
        ? `${id} is ${status} and the register carries no field that decides when it applies`
        : `${id} is ${status} and carries applies_when ${JSON.stringify(trigger)}, which this module has no instruction for reading`) +
      (note === null ? "" : `; its own note reads ${JSON.stringify(note)}`),
  };
}

/**
 * Every requirement's state, read from the register's own fields: its `status`, its `category` and the scope those
 * declare. Nothing is inferred from a requirement's *id* alone except the `TGT` family, whose meaning the register's
 * own review package fixes.
 */
function requirementsOf(register) {
  const rows = (register && (register.requirements || register.rows)) || [];
  return rows.map((row) => {
    const status = text(row && row.status);
    const upper = status === null ? null : status.toUpperCase();
    const open = status === null || OPEN_STATUSES.includes(upper);
    const unknown = !open && upper !== RESOLVED_STATUS;
    const { scope, basis } = declaredScope(row);
    return {
      id: row && row.id,
      category: categoryOf(row),
      status,
      open,
      unknown,
      scope,
      scope_basis: basis,
      applicability: applicabilityOf(row),
      blocks_data_adapters: row && row.blocks_data_adapters === true,
      // A resolution with no value is a status without an artefact: the row says the question is closed and does not
      // say with what, which is precisely the state that must not enable a score.
      value: row && row.value === undefined ? null : row.value,
    };
  });
}

/**
 * The register's missing-data rules, and whether they are actually declared.
 *
 * An open input requirement is survivable only because these rows exist. If one of them is open - or has vanished from
 * the register - then an absent value has no registered treatment, and this module will not supply one: every open
 * input requirement becomes a blocker instead.
 */
function missingDataPolicy(states) {
  const rows = MISSING_DATA_REQUIREMENTS.map((definition) => {
    const state = states.find((entry) => entry.id === definition.requirement) || null;
    return {
      requirement: definition.requirement,
      governs: definition.governs,
      status: state ? state.status : null,
      present: state !== null,
      fixed: state !== null && !state.open && !state.unknown,
    };
  });
  const problems = [];
  for (const row of rows) {
    if (!row.present) {
      problems.push(`the register carries no ${row.requirement}, so ${row.governs} has no registered treatment`);
    } else if (!row.fixed) {
      problems.push(
        `${row.requirement} is ${row.status || "null"}, so ${row.governs} has no registered treatment and every open ` +
          "input requirement stands as a blocker"
      );
    }
  }
  return { ok: problems.length === 0, requirements: rows, problems };
}

/**
 * Group the register into what blocks a score, what is deferred to the missing-data rules, and what cannot be placed.
 *
 * @param {object|null} register the loaded `requirements.register.json`
 * @returns {{states: object[], blocking: object, deferred: object[], unstated: object[], policy: object}}
 */
function classify(register) {
  const states = requirementsOf(register);
  const policy = missingDataPolicy(states);
  const blocking = { execution: [], evaluation: [], publication: [], unclassified: [], data: [] };
  const deferred = [];
  const unstated = [];

  for (const state of states) {
    if (!state.open) continue;
    if (state.applicability.state === "UNSTATED") {
      unstated.push({
        requirement: state.id,
        status: state.status,
        scope: state.scope,
        reason: state.applicability.reason,
      });
    }
    if (state.scope === null) {
      blocking.unclassified.push(state.id);
      continue;
    }
    if (BLOCKING_SCOPES.includes(state.scope)) {
      blocking[state.scope].push(state.id);
      continue;
    }
    // Input scope. Without a declared missing-data rule there is nothing to defer to, so the row blocks after all.
    if (!policy.ok) {
      blocking.data.push(state.id);
      continue;
    }
    deferred.push({
      requirement: state.id,
      scope: state.scope,
      scope_basis: state.scope_basis,
      applicability: state.applicability.state,
      handled_by: MISSING_DATA_REQUIREMENTS.map((entry) => entry.requirement),
      effect:
        "an absent or invalid value narrows the population and produces an abstention or an unscorable label; it is " +
        "never substituted, forward-filled or read as zero",
    });
  }

  const blockingCount =
    blocking.execution.length +
    blocking.evaluation.length +
    blocking.publication.length +
    blocking.unclassified.length +
    blocking.data.length;
  return { states, blocking, blocking_count: blockingCount, deferred, unstated, policy };
}

/**
 * The requirements that refuse a score right now, with the ground each one fires on.
 *
 * Exported because the acceptance step has to ask the same question as the scorer: a dataset may be recorded while
 * these are open, and a score may not be produced over them.
 */
function blockingRequirements(register) {
  const { blocking, blocking_count: count, deferred, unstated, policy } = classify(register);
  const entries = [];
  for (const scope of ["execution", "evaluation", "publication", "unclassified", "data"]) {
    for (const id of blocking[scope]) entries.push({ requirement: id, scope });
  }
  return {
    ok: count === 0,
    count,
    by_scope: blocking,
    requirements: entries,
    deferred,
    unstated_applicability: unstated,
    missing_data_rules: policy,
  };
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
 * Which schema a rule artefact is held to.
 *
 * A fitted design answers `X-06`'s list: centring and scaling constants, coefficients, ordered thresholds, the gate
 * artefact, fallback priority and the model hashes. A rule-based design answers *its own* schema, declared by the
 * artefact, because a frozen voting rule has no `mu_j` and asking it for one would either invent a parameter or refuse
 * a design the register permits. Neither list is allowed to be empty: an artefact that declares no schema has nothing
 * to check, which is not the same as passing.
 *
 * @param {object} entry the offered artefact
 * @param {string} design `rule_based` or `fitted`
 * @returns {{fields: string[], source: string, problems: string[]}}
 */
function designFields(entry, design) {
  if (design === "fitted") {
    return { fields: REGISTER_FIELDS.rules.slice(), source: `register ${EVIDENCE_REQUIREMENTS.rules}`, problems: [] };
  }
  if (design !== "rule_based") {
    return { fields: [], source: "no design", problems: [] };
  }
  const schema = Array.isArray(entry.schema) ? entry.schema.filter((name) => typeof name === "string" && name.trim()) : [];
  if (schema.length === 0) {
    return {
      fields: [],
      source: "the artefact's own schema",
      problems: [
        "the design is rule_based and the artefact declares no schema, so which fields its rule must answer is unstated",
      ],
    };
  }
  return { fields: schema, source: "the artefact's own schema", problems: [] };
}

/** An approval is a state, a signature and a date - or it is absent. `fields exist` is not one of the three. */
function approvalProblems(entry, label) {
  const approval = entry.approval && typeof entry.approval === "object" ? entry.approval : null;
  if (!approval) {
    return {
      problems: [`${label}: the artefact carries no approval, so its fields are present and it is not approved`],
      record: null,
    };
  }
  const problems = [];
  const state = text(approval.state);
  if (state === null || state.toUpperCase() !== APPROVED) {
    problems.push(`${label}: approval state is ${JSON.stringify(state)}, not ${APPROVED}`);
  }
  const by = text(approval.by);
  const on = text(approval.on);
  if (by === null) problems.push(`${label}: the approval names nobody, so it approves nothing`);
  if (on === null) problems.push(`${label}: the approval carries no date`);
  return { problems, record: { state, by, on } };
}

/**
 * One rule artefact: an id, a version, an approval, a digest that reproduces, and an answer to every field its own
 * design requires. The model hashes are the fitted design's own field, which is why `X-06` asks for them there rather
 * than as a note.
 */
function assessArtefact(entry, { states, root, index, design }) {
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

  const approval = approvalProblems(entry, label);
  problems.push(...approval.problems);

  const declared = designFields(entry, design);
  problems.push(...declared.problems.map((line) => `${label}: ${line}`));
  const missing = unanswered(entry.fields, declared.fields);
  if (missing.length) {
    const answered = declared.fields.length - missing.length;
    problems.push(
      `${label}: the artefact answers ${answered} of the ${declared.fields.length} fields ${requirement} names ` +
        `(${declared.source}); unanswered: ${missing.join(", ")}`
    );
  }

  return {
    problems,
    record: {
      requirement,
      artefact,
      version,
      design: design || null,
      sha256: text(entry.sha256),
      path: text(entry.path),
      digest_reproduced: digest.reproduced,
      approval: approval.record,
      fields_source: declared.source,
      fields_answered: declared.fields.length - missing.length,
      fields_required: declared.fields.length,
      unanswered: missing,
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
  const classification = classify(register);
  const states = classification.states;
  const openStates = states.filter((state) => state.open);
  const unknownStates = states.filter((state) => state.unknown);
  const resolvedStates = states.filter((state) => !state.open && !state.unknown);
  const design = model && typeof model.design === "string" ? model.design.trim().toLowerCase() : null;

  const evidence = {
    schema_version: SCHEMA_VERSION,
    generated_by: "lib/layer1_backtesting/scoring_eligibility.js#assess",
    eligible: false,
    register: {
      path: registerPath,
      rows: states.length,
      open: openStates.map((state) => state.id),
      open_count: openStates.length,
      unreadable_status: unknownStates.map((state) => ({ requirement: state.id, status: state.status })),
      resolved: resolvedStates.map((state) => state.id),
      blocking: classification.blocking,
      blocking_count: classification.blocking_count,
      deferred: classification.deferred,
      deferred_count: classification.deferred.length,
      unstated_applicability: classification.unstated,
      missing_data_rules: classification.policy,
      scopes: states.map((state) => ({
        requirement: state.id,
        category: state.category,
        status: state.status,
        scope: state.scope,
        basis: state.scope_basis,
      })),
    },
    model: model
      ? {
          id: text(model.id),
          design,
          rule_defined: model.rule_defined === true,
          is_the_candidate: model.is_the_candidate !== false,
        }
      : null,
    rules: [],
    evaluation: null,
    problems,
    note:
      "eligibility is read from registered artefacts, their versions, approvals and reproduced digests - never from " +
      "a requirement's status alone; a requirement blocks by its declared scope, and an open input requirement is " +
      "deferred to the register's own missing-data rules rather than counted as a universal blocker",
  };

  if (!register) {
    problems.push(`${registerPath || "the register"} could not be read, so no requirement's state is known`);
  } else if (states.length === 0) {
    problems.push(`${registerPath || "the register"} carries no requirements, so nothing can be held to it`);
  }

  // What blocks, by the scope the register declares - not every open row.
  const scopeWords = {
    execution: "the model cannot execute",
    evaluation: "a result cannot be evaluated",
    publication: "a result produced here may not be published",
    unclassified: "no scope is declared for it, so this module will not assume one",
    data: "no missing-data rule is declared, so its absence has no registered treatment",
  };
  for (const scope of ["execution", "evaluation", "publication", "unclassified", "data"]) {
    for (const id of classification.blocking[scope]) {
      const state = states.find((entry) => entry.id === id) || {};
      const conditional =
        state.applicability && state.applicability.state === "UNSTATED"
          ? `; it is ${state.status} and ${state.applicability.reason}`
          : "";
      problems.push(`${id} is ${state.status || "null"} and ${scopeWords[scope]}${conditional}`);
    }
  }
  for (const line of classification.policy.problems) problems.push(line);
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
    if (design === null) {
      problems.push(
        `${text(model.id)} declares no design (${DESIGNS.join(" or ")}); without one, which schema its rule must ` +
          "answer is unstated and neither list may be assumed"
      );
    } else if (!DESIGNS.includes(design)) {
      problems.push(`${text(model.id)} declares design ${JSON.stringify(design)}, which is not one of ${DESIGNS.join(", ")}`);
    }
  }

  const offered = Array.isArray(artefacts) ? artefacts : [];
  if (offered.length === 0) {
    problems.push("no rule artefact was offered, so there is no version and no digest to validate");
  }
  offered.forEach((entry, index) => {
    const result = assessArtefact(entry, { states, root, index, design });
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
 * refuses one that says it is eligible without naming a version, an approval, a digest, a reproduced file, a frozen
 * evaluation configuration, a design and a register with nothing blocking. A verdict is not evidence of itself, and
 * neither is a record whose own `problems` list is not empty.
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
  if (Array.isArray(evidence.problems) && evidence.problems.length > 0) {
    problems.push(`the eligibility record carries ${evidence.problems.length} unresolved problem(s) of its own`);
  }

  const register = evidence.register || {};
  const blocking = register.blocking || {};
  for (const scope of ["execution", "evaluation", "publication", "unclassified", "data"]) {
    const ids = Array.isArray(blocking[scope]) ? blocking[scope] : [];
    if (ids.length > 0) problems.push(`the register still blocks on ${ids.length} ${scope} requirement(s): ${ids.join(", ")}`);
  }
  if (register.blocking_count === undefined) {
    problems.push("the eligibility record does not say how many requirements block, so none can be ruled out");
  }
  const deferred = Array.isArray(register.deferred) ? register.deferred : [];
  if (deferred.length > 0) {
    const policy = register.missing_data_rules || {};
    if (policy.ok !== true) {
      problems.push(
        `the record defers ${deferred.length} open input requirement(s) to missing-data rules that are not recorded as fixed`
      );
    }
  }

  const model = evidence.model || {};
  if (model.rule_defined !== true) problems.push("the eligibility record shows no model that declares a rule");
  if (text(model.id) !== target.CANDIDATE.id) {
    problems.push(`the eligibility record names ${text(model.id)}, not ${target.CANDIDATE.id}`);
  }
  if (!DESIGNS.includes(model.design)) {
    problems.push(`the eligibility record declares no admitted design (${JSON.stringify(model.design)})`);
  }

  const rules = Array.isArray(evidence.rules) ? evidence.rules : [];
  if (rules.length === 0) problems.push("the eligibility record cites no rule artefact");
  rules.forEach((rule, index) => {
    const label = `rule artefact ${index + 1}`;
    if (!text(rule.artefact) || !text(rule.version)) problems.push(`${label}: no id or no version`);
    if (!isDigest(rule.sha256)) problems.push(`${label}: no 64-character digest`);
    if (rule.digest_reproduced !== true) problems.push(`${label}: the digest was not reproduced from the file`);
    const approval = rule.approval || {};
    if (text(approval.state) === null || String(approval.state).toUpperCase() !== APPROVED) {
      problems.push(`${label}: the artefact is not recorded as ${APPROVED}`);
    }
    if (text(approval.by) === null) problems.push(`${label}: the approval names nobody`);
    if (Number(rule.fields_answered) !== Number(rule.fields_required)) {
      problems.push(`${label}: ${rule.fields_answered} of ${rule.fields_required} fields answered`);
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
  SCOPE,
  ALL_SCOPES,
  BLOCKING_SCOPES,
  DESIGNS,
  MISSING_DATA_REQUIREMENTS,
  EVIDENCE_REQUIREMENTS,
  REGISTER_FIELDS,
  OPEN_STATUSES,
  RESOLVED_STATUS,
  assess,
  admissible,
  classify,
  blockingRequirements,
  requirementsOf,
  declaredScope,
  namesArtefact,
};

