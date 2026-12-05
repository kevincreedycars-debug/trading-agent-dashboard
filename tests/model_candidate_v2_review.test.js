"use strict";

// The 23-row units-and-operands table is the review copy of contract U10, and the draft v2 rulebook carries it.
// These tests hold both to their sources: the proposal for units and depths, rulebook v1 for the age profiles and
// the 25 rows, and the retrieval artefact for each input's publication-clock category. They also hold the draft
// out of the engine, because a draft that a consumer reads is no longer a draft.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.join(__dirname, "..");
const { build } = require(path.join(ROOT, "scripts", "build_usd_l1_units_and_operands.js"));

const PROPOSAL = require(path.join(ROOT, "data", "usd-layer1-inputs", "model-candidate-v2-proposal.json"));
const REVIEW_FILE = path.join(ROOT, "data", "usd-layer1-inputs", "units-and-operands-v2-review.json");
const DRAFT_FILE = path.join(ROOT, "config", "usd_l1_factor_rulebook_v2_draft.json");
const DOC_FILE = path.join(ROOT, "docs", "research", "usd-session", "v2", "UNITS_AND_OPERANDS_REVIEW_20261205.md");
const { review, draft } = build();

test("the review table is the proposal's 23 inputs, with the same units and operand depths", () => {
  assert.equal(review.inputs.length, 23);
  assert.deepEqual(
    review.inputs.map((input) => input.key),
    PROPOSAL.inputs.map((input) => input.key)
  );
  for (const [index, input] of review.inputs.entries()) {
    const source = PROPOSAL.inputs[index];
    assert.equal(input.unit, source.unit, `${input.key} unit drifted from the proposal`);
    assert.deepEqual(input.operand_depth, { kind: source.operand_depth.kind, count: source.operand_depth.count });
  }
});

test("every row carries a calculation, a required history, a timing category and a research reference", () => {
  for (const input of review.inputs) {
    assert.ok(input.calculation && input.calculation.length > 3, `${input.key} has no calculation`);
    assert.equal(typeof input.required_history.max_age_business_days, "number");
    assert.ok(input.required_history.lookback.includes(String(input.operand_depth.count)));
    assert.ok(
      ["verified", "declared_only", "mixed", "not_measured_in_retrieval"].includes(input.timing.category),
      `${input.key} timing category ${input.timing.category}`
    );
    assert.ok(input.research.rulebook_rows.length > 0, `${input.key} is consumed by no row`);
  }
});

test("the timing categories are the retrieval artefact's own, per input", () => {
  const byKey = Object.fromEntries(review.inputs.map((input) => [input.key, input.timing]));
  // Three sources the artefact measures as verified, and one as declared only.
  assert.equal(byKey.broad_dollar_d5_pct.category, "verified");
  assert.equal(byKey.usdjpy_d1_pct.category, "verified");
  assert.equal(byKey.vix_level.category, "declared_only");
  assert.equal(byKey.vix_level.values_declared_only, 717);
  // The six EUR/USD session features are not measured by that artefact at all, and must say so.
  for (const key of Object.keys(byKey).filter((name) => name.startsWith("fx_"))) {
    assert.equal(byKey[key].category, "not_measured_in_retrieval", `${key} claims a measured clock`);
    assert.equal(byKey[key].measured_in, null);
  }
  const counts = review.counts.timing;
  assert.deepEqual(counts, { declared_only: 13, verified: 4, not_measured_in_retrieval: 6 });
});

test("the draft rulebook carries the same table and the same 25 rows as version 1", () => {
  const rulebookV1 = require(path.join(ROOT, "config", "usd_l1_factor_rulebook_v1.json"));
  assert.equal(draft.version, "usd-l1-factor-rulebook-v2.0.0-draft");
  assert.equal(draft.status, "DRAFT_UNAPPROVED_NOT_FROZEN");
  assert.equal(draft.engine_consumable, false);
  assert.equal(draft.frozen_on, null);
  assert.equal(draft.inputs.length, 23);
  assert.deepEqual(draft.inputs, review.inputs);
  assert.equal(draft.rows.length, 25);
  assert.deepEqual(draft.rows, rulebookV1.rows, "a v1 row was edited in the draft");
  assert.equal(draft.decisions.length, 11);
  assert.equal(draft.thresholds.length, 6);
  assert.equal(draft.ratification.status, "PENDING");
});

test("version 1 stays frozen and untouched", () => {
  const rulebookV1 = require(path.join(ROOT, "config", "usd_l1_factor_rulebook_v1.json"));
  assert.equal(rulebookV1.version, "usd-l1-factor-rulebook-v1.0.0");
  assert.equal(rulebookV1.status, "FROZEN_EXPERIMENTAL");
  assert.equal(rulebookV1.inputs, undefined, "version 1 gained an inputs block");
});

test("no engine or shadow consumer reads the draft", () => {
  // Two files name the draft without consuming it: the identity module lists it as a refused substitute and the
  // identity builder reads its status so a refusal cannot outlive the draft. Neither reads it as a rule source.
  const namesItToRefuseIt = new Set([
    "scripts/build_usd_l1_units_and_operands.js",
    "lib/layer1_backtesting/target_model_identity.js",
    "scripts/build_target_model_identity.js",
  ]);
  const offenders = [];
  for (const directory of ["lib", "backtester/lib", "backtester/replay", "scripts"]) {
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith(".js") && fs.readFileSync(full, "utf8").includes("usd_l1_factor_rulebook_v2_draft")) {
          offenders.push(path.relative(ROOT, full).replace(/\\/g, "/"));
        }
      }
    };
    walk(path.join(ROOT, directory));
  }
  assert.deepEqual(
    offenders.filter((file) => !namesItToRefuseIt.has(file)),
    [],
    "the draft rulebook is read by a consumer"
  );
});

test("both committed artefacts and the rendered table are what the inputs produce", () => {
  assert.equal(fs.readFileSync(REVIEW_FILE, "utf8"), JSON.stringify(review, null, 2) + "\n");
  assert.equal(fs.readFileSync(DRAFT_FILE, "utf8"), JSON.stringify(draft, null, 2) + "\n");
  const doc = fs.readFileSync(DOC_FILE, "utf8");
  for (const input of review.inputs) assert.ok(doc.includes(`\`${input.key}\``), `the rendered table omits ${input.key}`);
  assert.ok(doc.includes("FOR_REVIEW_NOT_RATIFIED"));
  assert.ok(doc.includes("23 inputs, 25 factors, 7 distinct units"));
});

// --- the corrected calculation table -------------------------------------------------------------------------

const { SPECIFICATIONS, CORRECTIONS } = require(path.join(ROOT, "lib", "layer1_backtesting", "units_and_operands_v2.js"));
const specByKey = Object.fromEntries(review.inputs.map((input) => [input.key, input]));

test("every row states its sampling, the operand it consumes, the formula, the alignment and the history it needs", () => {
  for (const input of review.inputs) {
    const spec = input.specification;
    assert.ok(spec, `${input.key} carries no specification`);
    assert.ok(["daily_business_day", "session_close", "hourly_bar"].includes(spec.sampling), `${input.key} sampling ${spec.sampling}`);
    assert.ok(Number.isInteger(spec.observations) && spec.observations >= 1, `${input.key} observations`);
    assert.ok(spec.formula.length > 10, `${input.key} has no formula`);
    assert.ok(spec.alignment.length > 10, `${input.key} has no alignment statement`);
    assert.ok(spec.history.text.length > 10, `${input.key} has no required history`);
    // A daily series must not claim a bar count and a bar series must claim one, or the count means nothing.
    if (spec.sampling === "daily_business_day") {
      assert.equal(spec.history.bars, null, `${input.key} is daily but counts bars`);
      assert.ok(spec.history.business_days >= 1, `${input.key} is daily but counts no business days`);
    } else {
      assert.equal(spec.history.business_days, null, `${input.key} reads bars but counts business days`);
      assert.ok(spec.history.bars >= spec.observations, `${input.key} needs ${spec.observations} observations but allows ${spec.history.bars} bars`);
    }
  }
  // 12 daily prints, 5 rows reduced to one close per session, 6 rows read as bars: 23 in all, and no row is counted
  // twice or silently reclassified.
  assert.deepEqual(review.counts.sampling, { daily_business_day: 12, session_close: 5, hourly_bar: 6 });
});

test("the seven corrected operands are printed against the proposal's stated depth, with a reason", () => {
  assert.equal(review.corrections.rows.length, 7);
  assert.equal(CORRECTIONS.length, 7, "a correction was added or dropped without regenerating the table");
  assert.deepEqual(
    review.corrections.rows.map((row) => row.key),
    ["gold_d1_pct", "gold_d5_pct", "nasdaq100_d5_pct", "fx_overnight_range_pips", "fx_eurusd_volatility_120h_pct", "fx_eurusd_volatility_ratio_60s", "us_de_2y_spread_d5_bps"]
  );
  for (const row of review.corrections.rows) {
    const input = PROPOSAL.inputs.find((candidate) => candidate.key === row.key);
    assert.equal(row.proposal_operand_depth.count, input.operand_depth.count, `${row.key} mis-states the proposal`);
    assert.equal(row.corrected_observations, SPECIFICATIONS[row.key].observations);
    assert.ok(row.reason.length > 30, `${row.key} correction has no reason`);
    // A listed correction must say something different from the proposal's own wording of the depth.
    const stated = `${row.proposal_operand_depth.count} ${row.proposal_operand_depth.kind}`;
    assert.notEqual(row.corrected.replace(/:.*$/, ""), stated, `${row.key} is listed as corrected but repeats the proposal`);
  }
  assert.equal(draft.corrections.length, 7, "the draft does not carry the corrections");
  assert.deepEqual(draft.corrections, review.corrections.rows);
});

