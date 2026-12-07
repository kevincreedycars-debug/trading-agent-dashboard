"use strict";

// The scoring-eligibility evaluator: the step that separates "a status field says the question is closed" from "the
// artefact the question is about exists". These cases hold it to five promises without a browser and without a dataset:
// it reads every applicable requirement, it refuses a score while the model declares no rule, it validates the rule
// artefact's version and digest by recomputing the digest from the file, it holds the split, margins and label to the
// register's own field names, and it never admits an eligibility record that merely says it is eligible.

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
const PLAN = { artefact: "usd-l1-evaluation-plan-v1", version: "1.0.0" };

const digest = (value) => crypto.createHash("sha256").update(value).digest("hex");
const digestOf = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");

function readRegister() {
  return JSON.parse(fs.readFileSync(REGISTER, "utf8"));
}

/** The same register with every row closed, the four rule rows naming the artefacts that closed them. */
function closedRegister(values = {}) {
  const register = readRegister();
  register.requirements = register.requirements.map((row) => ({
    ...row,
    status: "FIXED",
    value: values[row.id] === undefined ? `closed by the test: ${row.id}` : values[row.id],
  }));
  return register;
}

/** The values the four rule rows would carry once the artefacts exist. */
function registeredValues() {
  return { "X-06": { ...RULE }, "X-07": { ...PLAN }, "X-11": { ...PLAN }, "TGT-03": { ...PLAN } };
}

/** Every field `X-06` names, answered. */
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
 * A store holding the two artefacts the four rule rows would name: a model artefact and one dated evaluation plan. The
 * digests are the files' own, so a case that tampers with a file is a case whose digest stops reproducing.
 */
function buildStore({ ruleFields: fields = ruleFields(), evaluation = evaluationFields(), ruleSha = null } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "scoring-eligibility-"));
  const artefactDir = path.join(tmp, "artefacts");
  fs.mkdirSync(artefactDir, { recursive: true });

  const rulePath = path.join(artefactDir, "model-v1.json");
  fs.writeFileSync(rulePath, JSON.stringify({ ...RULE, fields }, null, 2));

  const evaluationPath = path.join(artefactDir, "evaluation-plan-v1.json");
  fs.writeFileSync(evaluationPath, JSON.stringify({ ...PLAN, frozen_at: "2026-04-01", fields: evaluation }, null, 2));

  return {
    root: tmp,
    artefacts: [
      {
        requirement: "X-06",
        ...RULE,
        path: "artefacts/model-v1.json",
        sha256: ruleSha === null ? digestOf(rulePath) : ruleSha,
        fields,
      },
    ],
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

const model = { id: target.CANDIDATE.id, rule_defined: true, is_the_candidate: true };


test("this checkout is ineligible on every ground at once, and the evaluator names them", () => {
  const result = eligibility.assess({
    register: readRegister(),
    model: { id: target.CANDIDATE.id, rule_defined: target.CANDIDATE.rule_defined, is_the_candidate: true },
    registerPath: "requirements.register.json",
  });

  assert.equal(result.eligible, false);
  assert.equal(result.evidence.register.rows, 62);
  assert.equal(result.evidence.register.open_count, 37, "36 UNRESOLVED and 1 CONDITIONAL are open");
  assert.ok(result.evidence.register.open.includes("TGT-03"));
  assert.match(result.problems.join(" "), /declares rule_defined: false/);
  assert.match(result.problems.join(" "), /no rule artefact was offered/);
  assert.match(result.problems.join(" "), /evaluation configuration: none was offered/);
  assert.equal(eligibility.admissible(result.evidence).ok, false, "an ineligible record is not admissible");
});

test("a closed register, a reproduced rule digest and a frozen evaluation plan are eligible", (t) => {
  const store = buildStore();
  t.after(() => fs.rmSync(store.root, { recursive: true, force: true }));

  const result = eligibility.assess({
    register: closedRegister(registeredValues()),
    model,
    artefacts: store.artefacts,
    evaluation: store.evaluation,
    root: store.root,
    registerPath: "requirements.register.json",
  });

  assert.deepEqual(result.problems, []);
  assert.equal(result.eligible, true);
  assert.equal(result.evidence.register.open_count, 0);
  assert.equal(result.evidence.rules.length, 1);
  assert.equal(result.evidence.rules[0].digest_reproduced, true);
  assert.equal(result.evidence.rules[0].fields_answered, result.evidence.rules[0].fields_required);
  assert.equal(result.evidence.evaluation.digest_reproduced, true);
  assert.equal(result.evidence.evaluation.frozen_before_validation, true);

  const admission = eligibility.admissible(result.evidence);
  assert.equal(admission.ok, true, `the evidence must be admissible: ${JSON.stringify(admission.problems)}`);
});

test("a digest that does not reproduce is refused, and the file is what decides", (t) => {
  const store = buildStore({ ruleSha: digest("not the file") });
  t.after(() => fs.rmSync(store.root, { recursive: true, force: true }));

  const result = eligibility.assess({
    register: closedRegister(registeredValues()),
    model,
    artefacts: store.artefacts,
    evaluation: store.evaluation,
    root: store.root,
  });

  assert.equal(result.eligible, false);
  assert.match(result.problems.join(" "), /does not reproduce the recorded/);
  assert.equal(result.evidence.rules[0].digest_reproduced, false);
});

test("a closed register with no rule artefact behind it is still not scorable", () => {
  const result = eligibility.assess({
    register: closedRegister(registeredValues()),
    model,
    artefacts: [],
    evaluation: null,
  });

  assert.equal(result.eligible, false);
  assert.match(result.problems.join(" "), /no rule artefact was offered/);
  assert.equal(result.evidence.register.open_count, 0, "the register alone is closed, and it is not enough");
});

test("an artefact that answers none of X-06's fields is refused, by name", (t) => {
  const store = buildStore({ ruleFields: {} });
  t.after(() => fs.rmSync(store.root, { recursive: true, force: true }));

  const result = eligibility.assess({
    register: closedRegister(registeredValues()),
    model,
    artefacts: store.artefacts,
    evaluation: store.evaluation,
    root: store.root,
  });

  assert.equal(result.eligible, false);
  const text = result.problems.join(" ");
  assert.match(text, /answers 0 of the 7 fields X-06 names/);
  assert.match(text, /mu_j/);
  assert.match(text, /model hashes/);
});

test("a requirement closed with no value names no artefact, so it does not register one", (t) => {
  const store = buildStore();
  t.after(() => fs.rmSync(store.root, { recursive: true, force: true }));
  const values = registeredValues();
  values["X-06"] = null;

  const result = eligibility.assess({
    register: closedRegister(values),
    model,
    artefacts: store.artefacts,
    evaluation: store.evaluation,
    root: store.root,
  });

  assert.equal(result.eligible, false);
  assert.match(result.problems.join(" "), /X-06 records no value/);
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
    register: closedRegister(registeredValues()),
    model,
    artefacts: overlapping.artefacts,
    evaluation: overlapping.evaluation,
    root: overlapping.root,
  });

  assert.equal(result.eligible, false);
  const text = result.problems.join(" ");
  assert.match(text, /the holdout is not untouched/);
  assert.match(text, /requires a nonnegative band/);
});

test("a status the evaluator cannot read is reported, not counted as closed", () => {
  const register = closedRegister(registeredValues());
  register.requirements = register.requirements.map((row) =>
    row.id === "TGT-03" ? { ...row, status: "PENDING" } : row
  );

  const result = eligibility.assess({ register, model, artefacts: [], evaluation: null });

  assert.equal(result.eligible, false);
  assert.match(result.problems.join(" "), /TGT-03 carries PENDING/);
  assert.deepEqual(result.evidence.register.unreadable_status, [{ requirement: "TGT-03", status: "PENDING" }]);
});

test("a record that merely says it is eligible is not admissible", () => {
  const bare = eligibility.admissible({ schema_version: eligibility.SCHEMA_VERSION, eligible: true });
  assert.equal(bare.ok, false);
  assert.match(bare.problems.join(" "), /cites no rule artefact/);
  assert.match(bare.problems.join(" "), /cites no evaluation configuration/);

  const nothing = eligibility.admissible(null);
  assert.equal(nothing.ok, false);
  assert.match(nothing.problems.join(" "), /no scoring-eligibility record/);
});

