"use strict";

// The corrected sampling specification, held to the arithmetic each transform consumes. These tests exist because
// an operand count is only meaningful with its sampling: a "two-observation change" is two hours on an hourly tape
// and two sessions on a session tape, and 120 returns are 121 closes. They also keep the corrections from drifting
// away from the proposal they correct, and off the rendered table.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.join(__dirname, "..");
const { build } = require(path.join(ROOT, "scripts", "build_usd_l1_units_and_operands.js"));
const { SPECIFICATIONS, CORRECTIONS } = require(path.join(ROOT, "lib", "layer1_backtesting", "units_and_operands_v2.js"));

const PROPOSAL = require(path.join(ROOT, "data", "usd-layer1-inputs", "model-candidate-v2-proposal.json"));
const REVIEW = require(path.join(ROOT, "data", "usd-layer1-inputs", "units-and-operands-v2-review.json"));
const DOC_FILE = path.join(ROOT, "docs", "research", "usd-session", "v2", "UNITS_AND_OPERANDS_REVIEW_20261205.md");
const { review, draft } = build();

test("a daily percentage change on an hourly tape is two session closes, never two hours", () => {
  for (const key of ["gold_d1_pct", "gold_d5_pct", "nasdaq100_d5_pct"]) {
    const spec = SPECIFICATIONS[key];
    assert.equal(spec.sampling, "session_close", `${key} still samples bars`);
    assert.ok(/session/i.test(spec.spacing), `${key} does not step sessions`);
    assert.ok(/C\[t-/.test(spec.formula), `${key} formula does not reference a lagged close`);
  }
  assert.equal(SPECIFICATIONS.gold_d1_pct.observations, 2);
  assert.equal(SPECIFICATIONS.gold_d5_pct.observations, 6);
  assert.equal(SPECIFICATIONS.nasdaq100_d5_pct.observations, 6);
  // The momentum rows were already session-denominated, so they are not corrections.
  assert.equal(SPECIFICATIONS.fx_eurusd_momentum_5s_pct.sampling, "session_close");
  assert.equal(review.corrections.rows.some((row) => row.key.includes("momentum")), false);
});

test("the US minus Germany spread counts aligned dates and excludes carried prints", () => {
  const spec = SPECIFICATIONS.us_de_2y_spread_d5_bps;
  assert.equal(spec.sampling, "daily_business_day");
  assert.equal(spec.observations, 6);
  assert.ok(/inner join/i.test(spec.alignment), "the spread has no calendar join rule");
  assert.ok(/carried forward/i.test(spec.alignment) && /excluded/i.test(spec.alignment), "a carried print is not excluded");
  assert.ok(/t-5a/.test(spec.formula), "the formula does not name the fifth aligned date");
  assert.ok(/either leg/i.test(spec.history.text), "the expiry rule is not stated");
  assert.ok(/carries a print forward/i.test(SPECIFICATIONS.de_2y_yield.alignment), "the German leg's carry is not disclosed");
});

test("the pip row names the pip size and the volatility rows name their returns and their bars", () => {
  const pips = SPECIFICATIONS.fx_overnight_range_pips;
  assert.equal(REVIEW.inputs.find((input) => input.key === "fx_overnight_range_pips").unit, "pips");
  assert.ok(pips.formula.includes("0.0001"), "the pip conversion is missing");
  assert.ok(/ten-pip/.test(pips.alignment), "the TH-5 floor is not tied to the conversion");

  const vol = SPECIFICATIONS.fx_eurusd_volatility_120h_pct;
  assert.equal(vol.observations, 121, "120 returns need 121 closes");
  assert.ok(/N - 1/.test(vol.formula), "the estimator's denominator is not stated");
  assert.ok(/ln\(/.test(vol.formula), "the return definition is missing");
  assert.ok(/unannualised/.test(vol.formula), "annualisation is not ruled out");
  assert.equal(vol.history.bars, 121);

  const ratio = SPECIFICATIONS.fx_eurusd_volatility_ratio_60s;
  assert.equal(ratio.observations, 121);
  assert.ok(/sigma_60 \/ sigma_120/.test(ratio.formula), "the ratio's two windows are not named");
  assert.ok(/61 bars/.test(ratio.alignment) && /121/.test(ratio.alignment), "the nested windows are not sized");
  const railed = SPECIFICATIONS.fx_overnight_range_position;
  assert.ok(/14 to 24/.test(railed.alignment), "the session bar count is assumed rather than observed");
});

test("the rendered table carries every correction, marked, with its reason", () => {
  const doc = fs.readFileSync(DOC_FILE, "utf8");
  assert.ok(doc.includes("## The corrected operands"));
  for (const row of review.corrections.rows) {
    assert.ok(doc.includes("`" + row.key + "` \u2020"), `${row.key} is not marked as corrected in the table`);
    assert.ok(doc.includes(row.reason.slice(0, 60)), `${row.key}'s reason is not printed`);
  }
  assert.ok(doc.includes("Operands corrected: 7"));
  assert.ok(doc.includes("121 H1 bars"));
  assert.ok(doc.includes("6 session closes"));
});

test("no correction outlives the proposal it corrects", () => {
  for (const correction of CORRECTIONS) {
    const input = PROPOSAL.inputs.find((candidate) => candidate.key === correction.key);
    assert.ok(input, `${correction.key} is not an input of the proposal`);
    assert.equal(correction.proposal_operand_depth.count, input.operand_depth.count, `${correction.key} states a stale depth`);
    assert.equal(correction.proposal_operand_depth.kind, input.operand_depth.kind, `${correction.key} states a stale kind`);
    assert.ok(SPECIFICATIONS[correction.key], `${correction.key} has no specification`);
  }
  // The builder refuses a proposal that has drifted away from the corrections.
  assert.deepEqual(draft.corrections, review.corrections.rows);
});
