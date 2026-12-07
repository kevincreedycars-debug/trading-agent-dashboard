"use strict";

// The scoring-eligibility evaluator, held to the four promises the scoring path now depends on:
//
//   1. a requirement blocks by the scope the register declares, not because its status is open - so an open input row
//      is deferred to the register's own missing-data rules and an open `model_artefact`, `evaluation`, target or
//      publication row refuses the score;
//   2. an applicability rule the register does not state is reported, never silently resolved;
//   3. a rule-based design is checked against its own declared schema and a fitted design against `X-06`'s parameters,
//      and neither is approved because its fields exist - the register must name it, at that version, with an approval
//      and a digest recomputed from the file;
//   4. a record that merely says it is eligible is not admissible.

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const eligibility = require("../lib/layer1_backtesting/scoring_eligibility");
const target = require("../lib/layer1_backtesting/target_model_identity");

const ROOT = path.resolve(__dirname, "..");
const REGISTER = path.join(
  ROOT,
  "docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/requirements.register.json"
);

const RULE = { artefact: "usd-l1-model-artefact-v1", version: "1.0.0" };
const RULE_BASED = { artefact: "usd-l1-voting-rule-v1", version: "1.0.0" };
const PLAN = { artefact: "usd-l1-evaluation-plan-v1", version: "1.0.0" };
const APPROVAL = { state: "APPROVED", by: "OWNER_INSTRUCTION", on: "2026-12-06" };

const digest = (value) => crypto.createHash("sha256").update(value).digest("hex");
const digestOf = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");

const FITTED = { id: target.CANDIDATE.id, rule_defined: true, is_the_candidate: true, design: "fitted" };
const RULE_DESIGNED = { ...FITTED, design: "rule_based" };

function readRegister() {
  return JSON.parse(fs.readFileSync(REGISTER, "utf8"));
}

function scopeOf(row) {
  return eligibility.declaredScope(row).scope;
}

/**
 * The real register with every row closed, and the named rows carrying the values a resolution would carry.
 *
 * A value is a string for every row the evaluator does not read, and the artefact reference for the four rows it does:
 * closing a question with a sentence is a resolution, and closing it with an artefact reference is evidence.
 */
function closedRegister(values = {}) {
  const register = readRegister();
  register.requirements = register.requirements.map((row) => ({
    ...row,
    status: "FIXED",
    value: values[row.id] === undefined ? `closed by the test: ${row.id}` : values[row.id],
  }));
  return register;
}

/** The same register with only the rows whose declared scope is not `data` closed: the input rows stay as delivered. */
function closedOutsideInputs(values = {}) {
  const register = readRegister();
  register.requirements = register.requirements.map((row) => {
    if (scopeOf(row) === eligibility.SCOPE.DATA) return row;
    return {
      ...row,
      status: "FIXED",
      value: values[row.id] === undefined ? `closed by the test: ${row.id}` : values[row.id],
    };
  });
  return register;
}

/** Reopen one row in a register, as the research would if a resolution were withdrawn. */
function reopened(register, id, status = "UNRESOLVED") {
  const copy = JSON.parse(JSON.stringify(register));
  copy.requirements = copy.requirements.map((row) => (row.id === id ? { ...row, status, value: null } : row));
  return copy;
}

/** The values the four rule rows carry once the artefacts exist. */
function registeredValues(rule = RULE) {
  return { "X-06": { ...rule }, "X-07": { ...PLAN }, "X-11": { ...PLAN }, "TGT-03": { ...PLAN } };
}


/** Every field `X-06` names, answered - the fitted design's list. */
function ruleFields() {
  return {
    "mu_j": [0, 0, 0],
    "sigma_j>0": [1, 1, 1],
    "intercept/beta/gamma": { intercept: 0, beta: [0.1], gamma: 0 },
    "THETA_DOWN/THETA_UP": [-0.4, 0.4],
    "gate artefact": "gate-v1.json",
    "FALLBACK_PRIORITY": ["model", "gate", "none"],
    "model hashes": { "model.json": digest("model") },
  };
}

/** The rule-based design's own schema, as the artefact would declare it, and its answers. */
const VOTING_SCHEMA = [
  "equal_weight",
  "min_usable_mechanisms",
  "agreement_deadband",
  "conviction_bands",
  "family_weighting",
  "total_weight",
  "inherited_from",
];

function votingFields(overrides = {}) {
  return {
    equal_weight: true,
    min_usable_mechanisms: 6,
    agreement_deadband: 0.2,
    conviction_bands: 5,
    family_weighting: "family_balanced",
    total_weight: 1,
    inherited_from: "usd-layer1-challenger-v0",
    ...overrides,
  };
}

/** The three evaluation sections, each answering its requirement's own field list. */
function evaluationFields(overrides = {}) {
  return {
    split: {
      "sample dates": { start: "2024-12-01", end: "2026-11-30" },
      "development/validation/holdout split": {
        development: { start: "2024-12-01", end: "2025-09-30" },
        validation: { start: "2025-10-01", end: "2026-03-31" },
        holdout: { start: "2026-04-01", end: "2026-11-30" },
      },
      "exposure registry": ["no outcome inspected before 2026-04-01"],
      "warm-up": { sessions: 5 },
      ...(overrides.split || {}),
    },
    margins: {
      "DELTA_MIN": 0.02,
      "equivalence margin": 0.01,
      "coverage floor": 0.8,
      "calibration criterion": "brier <= 0.25",
      ...(overrides.margins || {}),
    },
    label: {
      "P0": "prior session close",
      "P1": "next session close",
      "EPS_LABEL": 0,
      ...(overrides.label || {}),
    },
  };
}

/**
 * A store holding the two artefacts the four rule rows name: a model artefact and one dated evaluation plan. The
 * digests are the files' own, so a case that tampers with a file is a case whose digest stops reproducing.
 */
function buildStore({
  rule = RULE,
  ruleFields: fields = ruleFields(),
  schema = null,
  approval = APPROVAL,
  evaluation = evaluationFields(),
  ruleSha = null,
} = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "scoring-eligibility-"));
  const artefactDir = path.join(tmp, "artefacts");
  fs.mkdirSync(artefactDir, { recursive: true });

  const rulePath = path.join(artefactDir, "model-v1.json");
  const ruleBody = { ...rule, fields, approval };
  if (schema !== null) ruleBody.schema = schema;
  fs.writeFileSync(rulePath, JSON.stringify(ruleBody, null, 2));

  const evaluationPath = path.join(artefactDir, "evaluation-plan-v1.json");
  fs.writeFileSync(evaluationPath, JSON.stringify({ ...PLAN, frozen_at: "2026-04-01", fields: evaluation }, null, 2));

  const offered = {
    requirement: "X-06",
    ...rule,
    path: "artefacts/model-v1.json",
    sha256: ruleSha === null ? digestOf(rulePath) : ruleSha,
    fields,
  };
  if (approval !== null) offered.approval = approval;
  if (schema !== null) offered.schema = schema;

  return {
    root: tmp,
    artefacts: [offered],
    evaluation: {
      ...PLAN,
      path: "artefacts/evaluation-plan-v1.json",
      sha256: digestOf(evaluationPath),
      frozen_at: "2026-04-01",
      frozen_before_validation: true,
      requirements: { split: "X-07", margins: "X-11", label: "TGT-03" },
      fields: evaluation,
    },
  };
}

test("the real register blocks eleven requirements by scope and defers the rest to its missing-data rules", () => {
  const register = readRegister();
  const blocking = eligibility.blockingRequirements(register);

  assert.equal(blocking.count, 11, JSON.stringify(blocking.by_scope));
  assert.deepEqual(blocking.by_scope.execution, ["X-06"], "the model artefact is the only execution blocker");
  assert.deepEqual(blocking.by_scope.publication, ["X-12"], "the shadow-collection declaration governs publication");
  assert.deepEqual(
    blocking.by_scope.evaluation,
    ["TGT-01", "TGT-02", "TGT-03", "TGT-04", "TGT-05", "X-07", "X-09", "X-10", "X-11"],
    "the target contract and the evaluation design"
  );
  assert.deepEqual(blocking.by_scope.unclassified, [], "every row in this register declares a scope");
  assert.deepEqual(
    blocking.by_scope.data,
    [],
    "the missing-data rules are fixed, so inputs are deferred rather than blocked"
  );

  assert.equal(blocking.deferred.length, 26, "37 open rows minus the 11 that block");
  assert.ok(blocking.deferred.some((entry) => entry.requirement === "CH-F1"));
  assert.deepEqual(
    blocking.deferred[0].handled_by,
    ["X-02", "TGT-06", "LED-06", "LED-08"],
    "each deferred input names the register's own rules"
  );

  assert.deepEqual(
    blocking.unstated_applicability.map((entry) => entry.requirement),
    ["CH-F20"],
    "the one conditional row is reported"
  );
  assert.match(blocking.unstated_applicability[0].reason, /CONDITIONAL and the register carries no field/);
  assert.match(blocking.unstated_applicability[0].reason, /Incremental value of the 5Y shape is unmeasured/);
  assert.equal(blocking.missing_data_rules.ok, true, "X-02, TGT-06, LED-06 and LED-08 are fixed");
});

test("this checkout is ineligible, the refusal names the ground, and an open input is not one of them", () => {
  const result = eligibility.assess({
    register: readRegister(),
    model: { id: target.CANDIDATE.id, rule_defined: target.CANDIDATE.rule_defined, is_the_candidate: true },
    registerPath: "requirements.register.json",
  });
  const text = result.problems.join("\n");

  assert.equal(result.eligible, false);
  assert.equal(result.evidence.register.rows, 62);
  assert.equal(result.evidence.register.open_count, 37, "36 UNRESOLVED and 1 CONDITIONAL are open");
  assert.equal(result.evidence.register.blocking_count, 11);
  assert.match(text, /X-06 is UNRESOLVED and the model cannot execute/);
  assert.match(text, /TGT-03 is UNRESOLVED and a result cannot be evaluated/);
  assert.match(text, /X-12 is UNRESOLVED and a result produced here may not be published/);
  assert.match(text, /declares rule_defined: false/);
  assert.match(text, /declares no design/);
  assert.match(text, /no rule artefact was offered/);
  assert.match(text, /evaluation configuration: none was offered/);

  // The distinction this module exists for: an open input is reported, and is not the reason for the refusal.
  assert.ok(!/^CH-F1 is /m.test(text), "an open input row is not a blocker");
  assert.ok(!/^EV-01 is /m.test(text));
  assert.equal(eligibility.admissible(result.evidence).ok, false, "an ineligible record is not admissible");
});

test("an open input requirement does not block, and says which rule handles it", (t) => {
  const store = buildStore();
  t.after(() => fs.rmSync(store.root, { recursive: true, force: true }));

  const result = eligibility.assess({
    register: closedOutsideInputs(registeredValues()),
    model: FITTED,
    artefacts: store.artefacts,
    evaluation: store.evaluation,
    root: store.root,
    registerPath: "requirements.register.json",
  });

  assert.deepEqual(result.problems, []);
  assert.equal(result.eligible, true);
  assert.ok(result.evidence.register.deferred_count > 0, "the inputs are still open");
  assert.equal(result.evidence.register.blocking_count, 0);

  const admission = eligibility.admissible(result.evidence);
  assert.equal(admission.ok, true, `the evidence must be admissible: ${JSON.stringify(admission.problems)}`);

  // The same artefacts with every row closed are eligible too: closing an input is not what this module requires.
  const fullyClosed = eligibility.assess({
    register: closedRegister(registeredValues()),
    model: FITTED,
    artefacts: store.artefacts,
    evaluation: store.evaluation,
    root: store.root,
  });
  assert.equal(fullyClosed.eligible, true);
  assert.equal(fullyClosed.evidence.register.deferred_count, 0);
  assert.equal(fullyClosed.evidence.register.open_count, 0);
});

test("an open evaluation requirement blocks even when every input is closed", (t) => {
  const store = buildStore();
  t.after(() => fs.rmSync(store.root, { recursive: true, force: true }));

  const result = eligibility.assess({
    register: reopened(closedOutsideInputs(registeredValues()), "X-09"),
    model: FITTED,
    artefacts: store.artefacts,
    evaluation: store.evaluation,
    root: store.root,
  });

  assert.equal(result.eligible, false);
  assert.match(result.problems.join("\n"), /X-09 is UNRESOLVED and a result cannot be evaluated/);
  assert.deepEqual(result.evidence.register.blocking.evaluation, ["X-09"]);
});

test("a requirement the register does not scope is reported, not filed under a guess", (t) => {
  const store = buildStore();
  t.after(() => fs.rmSync(store.root, { recursive: true, force: true }));

  const register = closedOutsideInputs(registeredValues());
  register.requirements = register.requirements.concat([
    { id: "ZZ-01", category: "unclassified-thing", status: "UNRESOLVED", statement: "the test's own row" },
  ]);

  const result = eligibility.assess({
    register,
    model: FITTED,
    artefacts: store.artefacts,
    evaluation: store.evaluation,
    root: store.root,
  });

  assert.equal(result.eligible, false);
  assert.match(result.problems.join("\n"), /ZZ-01 is UNRESOLVED and no scope is declared for it/);
  assert.deepEqual(result.evidence.register.blocking.unclassified, ["ZZ-01"]);
});

test("a rule-based design is checked against its own schema and never asked for fitted coefficients", (t) => {
  const store = buildVotingStore();
  t.after(() => fs.rmSync(store.root, { recursive: true, force: true }));

  const result = eligibility.assess({
    register: closedOutsideInputs(registeredValues(RULE_BASED)),
    model: RULE_DESIGNED,
    artefacts: store.artefacts,
    evaluation: store.evaluation,
    root: store.root,
  });

  assert.deepEqual(result.problems, [], "a frozen voting rule needs no mu_j");
  assert.equal(result.eligible, true);
  assert.equal(result.evidence.rules[0].design, "rule_based");
  assert.equal(result.evidence.rules[0].fields_source, "the artefact's own schema");
  assert.equal(result.evidence.rules[0].fields_required, VOTING_SCHEMA.length);
  assert.equal(result.evidence.rules[0].fields_answered, VOTING_SCHEMA.length);
  assert.equal(result.evidence.model.design, "rule_based");
  assert.equal(eligibility.admissible(result.evidence).ok, true);
});

test("a rule-based design with one of its own fields unanswered is refused by name", (t) => {
  const fields = votingFields();
  delete fields.conviction_bands;
  const store = buildVotingStore({ ruleFields: fields });
  t.after(() => fs.rmSync(store.root, { recursive: true, force: true }));

  const result = eligibility.assess({
    register: closedOutsideInputs(registeredValues(RULE_BASED)),
    model: RULE_DESIGNED,
    artefacts: store.artefacts,
    evaluation: store.evaluation,
    root: store.root,
  });

  assert.equal(result.eligible, false);
  const text = result.problems.join("\n");
  assert.match(text, /answers 6 of the 7 fields X-06 names \(the artefact's own schema\)/);
  assert.match(text, /conviction_bands/);
});

test("a rule-based design that declares no schema is refused, because nothing can be checked", (t) => {
  const store = buildVotingStore({ schema: null });
  t.after(() => fs.rmSync(store.root, { recursive: true, force: true }));

  const result = eligibility.assess({
    register: closedOutsideInputs(registeredValues(RULE_BASED)),
    model: RULE_DESIGNED,
    artefacts: store.artefacts,
    evaluation: store.evaluation,
    root: store.root,
  });

  assert.equal(result.eligible, false);
  assert.match(result.problems.join("\n"), /declares no schema, so which fields its rule must answer is unstated/);
});

test("a fitted design is held to X-06's list, field by field", (t) => {
  const store = buildStore({ ruleFields: {} });
  t.after(() => fs.rmSync(store.root, { recursive: true, force: true }));

  const result = eligibility.assess({
    register: closedOutsideInputs(registeredValues()),
    model: FITTED,
    artefacts: store.artefacts,
    evaluation: store.evaluation,
    root: store.root,
  });

  assert.equal(result.eligible, false);
  const text = result.problems.join("\n");
  assert.match(text, /answers 0 of the 7 fields X-06 names \(register X-06\)/);
  assert.match(text, /mu_j/);
  assert.match(text, /model hashes/);
});


test("neither design is approved because its fields exist: the approval and the version are read", (t) => {
  const unapproved = buildStore({ approval: null });
  t.after(() => fs.rmSync(unapproved.root, { recursive: true, force: true }));
  const missing = eligibility.assess({
    register: closedOutsideInputs(registeredValues()),
    model: FITTED,
    artefacts: unapproved.artefacts,
    evaluation: unapproved.evaluation,
    root: unapproved.root,
  });
  assert.equal(missing.eligible, false);
  assert.match(missing.problems.join("\n"), /carries no approval, so its fields are present and it is not approved/);

  const draft = buildStore({ approval: { state: "DRAFT", by: "OWNER_INSTRUCTION", on: "2026-12-06" } });
  t.after(() => fs.rmSync(draft.root, { recursive: true, force: true }));
  const undecided = eligibility.assess({
    register: closedOutsideInputs(registeredValues()),
    model: FITTED,
    artefacts: draft.artefacts,
    evaluation: draft.evaluation,
    root: draft.root,
  });
  assert.equal(undecided.eligible, false);
  assert.match(undecided.problems.join("\n"), /approval state is "DRAFT", not APPROVED/);
});

test("the register must name the artefact at the version offered, and the digest must come from the file", (t) => {
  const store = buildStore();
  t.after(() => fs.rmSync(store.root, { recursive: true, force: true }));

  const otherVersion = { ...store.artefacts[0], version: "1.0.1" };
  const wrongVersion = eligibility.assess({
    register: closedOutsideInputs(registeredValues()),
    model: FITTED,
    artefacts: [otherVersion],
    evaluation: store.evaluation,
    root: store.root,
  });
  assert.equal(wrongVersion.eligible, false);
  assert.match(wrongVersion.problems.join("\n"), /does not name usd-l1-model-artefact-v1 1\.0\.1/);

  const tampered = buildStore({ ruleSha: digest("not the file") });
  t.after(() => fs.rmSync(tampered.root, { recursive: true, force: true }));
  const changed = eligibility.assess({
    register: closedOutsideInputs(registeredValues()),
    model: FITTED,
    artefacts: tampered.artefacts,
    evaluation: tampered.evaluation,
    root: tampered.root,
  });
  assert.equal(changed.eligible, false);
  assert.match(changed.problems.join("\n"), /does not reproduce the recorded/);
  assert.equal(changed.evidence.rules[0].digest_reproduced, false, "a changed artefact is visible as such");
});

test("a missing-data rule that is not fixed turns every open input into a blocker", () => {
  const register = reopened(closedOutsideInputs(registeredValues()), "X-02");
  const blocking = eligibility.blockingRequirements(register);

  assert.equal(blocking.missing_data_rules.ok, false);
  assert.match(blocking.missing_data_rules.problems.join("\n"), /X-02 is UNRESOLVED, so a required or optional feature/);
  assert.equal(blocking.deferred.length, 0, "nothing may be deferred to a rule the register does not carry");
  assert.ok(blocking.by_scope.data.length > 0, "the open inputs stand as blockers instead");
  assert.ok(blocking.count > 0);
});

test("a holdout that begins before validation ends is refused, and a negative band is refused", (t) => {
  const overlapping = buildStore({
    evaluation: evaluationFields({
      split: {
        "development/validation/holdout split": {
          development: { start: "2024-12-01", end: "2025-09-30" },
          validation: { start: "2025-10-01", end: "2026-06-30" },
          holdout: { start: "2026-04-01", end: "2026-11-30" },
        },
      },
      label: { "EPS_LABEL": -0.001 },
    }),
  });
  t.after(() => fs.rmSync(overlapping.root, { recursive: true, force: true }));

  const result = eligibility.assess({
    register: closedOutsideInputs(registeredValues()),
    model: FITTED,
    artefacts: overlapping.artefacts,
    evaluation: overlapping.evaluation,
    root: overlapping.root,
  });

  assert.equal(result.eligible, false);
  const text = result.problems.join("\n");
  assert.match(text, /the holdout is not untouched/);
  assert.match(text, /requires a nonnegative band/);
});

test("a status the evaluator cannot read is reported, not counted as closed", () => {
  const register = closedOutsideInputs(registeredValues());
  register.requirements = register.requirements.map((row) =>
    row.id === "TGT-03" ? { ...row, status: "PENDING" } : row
  );

  const result = eligibility.assess({
    register,
    model: FITTED,
    artefacts: [],
    evaluation: null,
  });

  assert.equal(result.eligible, false);
  assert.match(result.problems.join("\n"), /TGT-03 carries PENDING/);
  assert.deepEqual(result.evidence.register.unreadable_status, [{ requirement: "TGT-03", status: "PENDING" }]);
});

test("a record that merely says it is eligible is not admissible", () => {
  const bare = eligibility.admissible({ schema_version: eligibility.SCHEMA_VERSION, eligible: true });
  assert.equal(bare.ok, false);
  assert.match(bare.problems.join("\n"), /cites no rule artefact/);
  assert.match(bare.problems.join("\n"), /cites no evaluation configuration/);
  assert.match(bare.problems.join("\n"), /does not say how many requirements block/);

  const selfContradicting = eligibility.admissible({
    schema_version: eligibility.SCHEMA_VERSION,
    eligible: true,
    problems: ["X-06 is UNRESOLVED and the model cannot execute"],
    register: { blocking_count: 1, blocking: { execution: ["X-06"] } },
    model: { id: target.CANDIDATE.id, rule_defined: true, design: "fitted" },
    rules: [],
    evaluation: null,
  });
  assert.equal(selfContradicting.ok, false);
  assert.match(selfContradicting.problems.join("\n"), /carries 1 unresolved problem\(s\) of its own/);
  assert.match(selfContradicting.problems.join("\n"), /still blocks on 1 execution requirement\(s\): X-06/);

  const nothing = eligibility.admissible(null);
  assert.equal(nothing.ok, false);
  assert.match(nothing.problems.join("\n"), /no scoring-eligibility record/);
});

/** A store whose rule artefact is a rule-based design: its own schema, its own fields, no coefficients anywhere. */
function buildVotingStore(overrides = {}) {
  return buildStore({
    rule: RULE_BASED,
    ruleFields: votingFields(),
    schema: VOTING_SCHEMA,
    ...overrides,
  });
}
