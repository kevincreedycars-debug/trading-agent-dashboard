"use strict";

/**
 * The scoring entry point enforces the eligibility check, not just the consumer's displayed verdict.
 *
 * Four things are held here, none of which the display can prove:
 *   1. a run that claims nothing is labelled a proxy measurement, and says so on the report itself;
 *   2. a `candidate` claim is refused *before* a morning is scored when the register, the rule artefact or the
 *      evaluation plan does not hold - and the refusal carries the reasons;
 *   3. the same claim runs when a registered, approved rule-based artefact with a reproduced digest and a frozen plan
 *      are supplied, so the gate is a gate and not a wall;
 *   4. a changed artefact, a plan that was not frozen, or a register that reopens a blocking row refuses the score
 *      even though everything else still holds.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const controller = require("../lib/usd_layer1_backtester/backtest_controller");
const eligibility = require("../../lib/layer1_backtesting/scoring_eligibility");
const target = require("../../lib/layer1_backtesting/target_model_identity");

const ROOT = path.join(__dirname, "..", "..");
const CLI = path.join(ROOT, "backtester", "scripts", "run_usd_l1_backtest_controller.js");
const DATASET_PATH = path.join(ROOT, "data", "usd-layer1-backtester", "run-v1.json");
const REGISTER_PATH = path.join(ROOT, controller.CANDIDATE_REGISTER_PATH);
const DATE = "2024-01-03";

const dataset = JSON.parse(fs.readFileSync(DATASET_PATH, "utf8"));
const digestOf = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");

/**
 * The candidate's own book, as a registered adapter would look. It abstains, so nothing here claims a directional
 * rule: the point of the test is the gate, and a made-up call would be exactly what the gate exists to prevent.
 */
const CANDIDATE_ADAPTER = Object.freeze({
  ...controller.LAYER1_ADAPTERS.current,
  id: target.CANDIDATE.id,
  identity: target.CANDIDATE.id,
  label: `${target.CANDIDATE.id} (test adapter)`,
  version: `${target.CANDIDATE.id}@${target.CANDIDATE.specification_version}`,
  is_the_candidate: true,
  evaluate: () => ({ direction: "NO_CALL", reason: "the test adapter abstains; it computes no rule" }),
});

const APPROVAL = { state: "APPROVED", by: "OWNER_INSTRUCTION", on: "2026-12-06" };
const RULE = { artefact: "usd-l1-voting-rule-v1", version: "1.0.0" };
const PLAN = { artefact: "usd-l1-evaluation-plan-v1", version: "1.0.0" };
const VOTING_SCHEMA = [
  "equal_weight",
  "min_usable_mechanisms",
  "agreement_deadband",
  "conviction_bands",
  "family_weighting",
  "total_weight",
  "inherited_from",
];
const VOTING_FIELDS = {
  equal_weight: true,
  min_usable_mechanisms: 6,
  agreement_deadband: 0.2,
  conviction_bands: 5,
  family_weighting: "family_balanced",
  total_weight: 1,
  inherited_from: "usd-layer1-challenger-v0",
};

/** The register with every row the register scopes to execution, evaluation or publication closed. */
function registeredRegister() {
  const register = JSON.parse(fs.readFileSync(REGISTER_PATH, "utf8"));
  const values = { "X-06": { ...RULE }, "X-07": { ...PLAN }, "X-11": { ...PLAN }, "TGT-03": { ...PLAN } };
  register.requirements = register.requirements.map((row) => {
    const { scope } = eligibility.declaredScope(row);
    if (scope === eligibility.SCOPE.DATA) return row;
    return {
      ...row,
      status: "FIXED",
      value: values[row.id] === undefined ? `closed by the test: ${row.id}` : values[row.id],
    };
  });
  return register;
}

/** A store holding the rule artefact and the frozen evaluation plan the register names. */
function buildStore({ ruleSha = null, frozen = true } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "scoring-entry-gate-"));
  const dir = path.join(root, "artefacts");
  fs.mkdirSync(dir, { recursive: true });

  const rulePath = path.join(dir, "rule-v1.json");
  fs.writeFileSync(
    rulePath,
    JSON.stringify({ ...RULE, schema: VOTING_SCHEMA, fields: VOTING_FIELDS, approval: APPROVAL }, null, 2)
  );

  const evaluationPath = path.join(dir, "evaluation-plan-v1.json");
  fs.writeFileSync(evaluationPath, JSON.stringify({ ...PLAN, frozen_at: "2026-04-01" }, null, 2));

  return {
    root,
    artefacts: [
      {
        requirement: "X-06",
        ...RULE,
        path: "artefacts/rule-v1.json",
        sha256: ruleSha === null ? digestOf(rulePath) : ruleSha,
        approval: APPROVAL,
        schema: VOTING_SCHEMA,
        fields: VOTING_FIELDS,
      },
    ],
    evaluation: {
      ...PLAN,
      path: "artefacts/evaluation-plan-v1.json",
      sha256: digestOf(evaluationPath),
      frozen_at: "2026-04-01",
      frozen_before_validation: frozen,
      requirements: { split: "X-07", margins: "X-11", label: "TGT-03" },
      fields: {
        split: {
          "sample dates": { start: "2024-12-01", end: "2026-11-30" },
          "development/validation/holdout split": {
            development: { start: "2024-12-01", end: "2025-09-30" },
            validation: { start: "2025-10-01", end: "2026-03-31" },
            holdout: { start: "2026-04-01", end: "2026-11-30" },
          },
          "exposure registry": ["no outcome inspected before 2026-04-01"],
          "warm-up": { sessions: 5 },
        },
        margins: {
          "DELTA_MIN": 0.02,
          "equivalence margin": 0.01,
          "coverage floor": 0.8,
          "calibration criterion": "brier <= 0.25",
        },
        label: { "P0": "prior session close", "P1": "next session close", "EPS_LABEL": 0 },
      },
    },
  };
}

/** The scoring request a candidate run would carry once its artefacts exist. */
function candidateRequest(store, overrides = {}) {
  return {
    claim: "candidate",
    register: registeredRegister(),
    model: { id: target.CANDIDATE.id, rule_defined: true, is_the_candidate: true, design: "rule_based" },
    artefacts: store.artefacts,
    evaluation: store.evaluation,
    root: store.root,
    ...overrides,
  };
}


test("a run that claims nothing is labelled a proxy measurement on the report it produces", () => {
  const report = controller.runBacktest({ dataset, model: "current", dates: [DATE], includeDecisions: false });

  assert.equal(report.summary.sessions, 1, "the run still produces its measurements");
  assert.equal(report.scoring.claim, "proxy");
  assert.equal(report.scoring.allowed, false);
  assert.equal(report.scoring.published, false);
  assert.match(report.scoring.reason, /a proxy measurement is not a score/);
  assert.equal(report.scoring.candidate, target.CANDIDATE.id);
});

test("a candidate claim is refused before a single morning is scored", () => {
  assert.throws(
    () => controller.runBacktest({ dataset, model: "current", dates: [DATE], scoring: { claim: "candidate" } }),
    (error) => {
      assert.ok(error instanceof controller.ScoringRefused, `${error.name}: ${error.message}`);
      assert.equal(error.stage, "scoring");
      assert.equal(error.claim, "candidate");
      const text = error.problems.join("\n");
      assert.match(text, /a candidate claim requires an adapter registered as USD-L1-LONDON-PIT-CONDITIONAL/);
      assert.match(text, /X-06 is UNRESOLVED and the model cannot execute/);
      assert.match(text, /X-12 is UNRESOLVED and a result produced here may not be published/);
      assert.ok(error.eligibility, "the refusal carries the eligibility record");
      assert.equal(error.eligibility.eligible, false);
      return true;
    }
  );
});

test("the same claim runs when the artefacts, the approval and the frozen plan are all in place", (t) => {
  const store = buildStore();
  t.after(() => fs.rmSync(store.root, { recursive: true, force: true }));

  const report = controller.runBacktest({
    dataset,
    adapter: CANDIDATE_ADAPTER,
    dates: [DATE],
    includeDecisions: false,
    scoring: candidateRequest(store),
  });

  assert.equal(report.scoring.claim, "candidate");
  assert.equal(report.scoring.allowed, true, JSON.stringify(report.scoring.eligibility && report.scoring.eligibility.problems));
  assert.equal(report.scoring.published, true);
  assert.equal(report.summary.sessions, 1);
  assert.equal(report.scoring.eligibility.schema_version, eligibility.SCHEMA_VERSION);
  assert.equal(report.scoring.eligibility.rules[0].fields_source, "the artefact's own schema");
  assert.equal(report.scoring.eligibility.register.blocking_count, 0);
  assert.ok(report.scoring.eligibility.register.deferred_count > 0, "the open inputs are disclosed, not blocking");
});

test("a changed rule artefact refuses the score, because the digest is recomputed", (t) => {
  const store = buildStore({ ruleSha: crypto.createHash("sha256").update("changed").digest("hex") });
  t.after(() => fs.rmSync(store.root, { recursive: true, force: true }));

  assert.throws(
    () =>
      controller.runBacktest({
        dataset,
        adapter: CANDIDATE_ADAPTER,
        dates: [DATE],
        scoring: candidateRequest(store),
      }),
    (error) => {
      assert.ok(error instanceof controller.ScoringRefused);
      assert.match(error.problems.join("\n"), /does not reproduce the recorded/);
      return true;
    }
  );
});

test("an evaluation plan that was not frozen before validation refuses the score", (t) => {
  const store = buildStore({ frozen: false });
  t.after(() => fs.rmSync(store.root, { recursive: true, force: true }));

  assert.throws(
    () =>
      controller.runBacktest({
        dataset,
        adapter: CANDIDATE_ADAPTER,
        dates: [DATE],
        scoring: candidateRequest(store),
      }),
    (error) => {
      assert.ok(error instanceof controller.ScoringRefused);
      assert.match(error.problems.join("\n"), /frozen before validation and holdout/);
      return true;
    }
  );
});

test("reopening one blocking requirement refuses the score even with every artefact in place", (t) => {
  const store = buildStore();
  t.after(() => fs.rmSync(store.root, { recursive: true, force: true }));
  const register = registeredRegister();
  register.requirements = register.requirements.map((row) =>
    row.id === "X-09" ? { ...row, status: "UNRESOLVED", value: null } : row
  );

  assert.throws(
    () =>
      controller.runBacktest({
        dataset,
        adapter: CANDIDATE_ADAPTER,
        dates: [DATE],
        scoring: candidateRequest(store, { register }),
      }),
    (error) => {
      assert.ok(error instanceof controller.ScoringRefused);
      assert.match(error.problems.join("\n"), /X-09 is UNRESOLVED and a result cannot be evaluated/);
      return true;
    }
  );
});

test("an unknown claim is an error rather than a silent proxy", () => {
  assert.throws(
    () => controller.runBacktest({ dataset, model: "current", dates: [DATE], scoring: { claim: "headline" } }),
    /unknown scoring claim "headline"/
  );
});

test("the command line refuses a candidate claim with a failing exit code and the reasons", () => {
  const refused = spawnSync(process.execPath, [CLI, "--date", DATE, "--claim", "candidate"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  assert.equal(refused.status, 1, refused.stderr);
  const payload = JSON.parse(refused.stderr);
  assert.equal(payload.ok, false);
  assert.equal(payload.stage, "scoring");
  assert.equal(payload.claim, "candidate");
  assert.match(payload.problems.join("\n"), /X-06 is UNRESOLVED and the model cannot execute/);

  const proxy = spawnSync(process.execPath, [CLI, "--date", DATE], { cwd: ROOT, encoding: "utf8" });
  assert.equal(proxy.status, 0, proxy.stderr);
  const report = JSON.parse(proxy.stdout);
  assert.equal(report.scoring.claim, "proxy");
});

