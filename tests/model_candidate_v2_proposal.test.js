"use strict";

// The candidate model proposal is checked against the repository it claims to describe. Its value is that it
// can be wrong in public: every factor the audit plan names must be present with the plan's role, inputs and
// signals, every staged input must carry a unit and an operand depth (contract U10), every threshold must say
// where it came from and which ablation settles it, and no sign or threshold may be presented as validated.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.join(__dirname, "..");
const proposal = require(path.join(ROOT, "data", "usd-layer1-inputs", "model-candidate-v2-proposal.json"));
const { FACTOR_PLAN } = require(path.join(ROOT, "backtester", "lib", "usd_layer1_backtester", "daily_audit_v1"));
const rulebook = require(path.join(ROOT, "backtester", "lib", "usd_layer1_backtester", "factor_rulebook_v1"));
const decision = require(path.join(ROOT, "backtester", "lib", "usd_layer1_backtester", "decision_rules_v1"));
const contract = require(path.join(ROOT, "data", "usd-layer1-inputs", "contract-v1.json"));

const factorById = new Map(proposal.factors.map((factor) => [factor.id, factor]));
const inputByKey = new Map(proposal.inputs.map((input) => [input.key, input]));

test("the proposal is a proposal and does not restate a frozen configuration", () => {
  assert.equal(proposal.status, "PROPOSED_NOT_RATIFIED");
  assert.equal(proposal.research_only, true);
  assert.equal(proposal.identity.model_id, "usd-candidate-25f-v2");
  assert.match(proposal.identity.version, /proposal$/);
  // The frozen book is untouched: ratifying this proposal is what would create version 2.
  assert.equal(rulebook.VERSION, "usd-l1-factor-rulebook-v1.0.0");
  assert.equal(rulebook.STATUS, "FROZEN_EXPERIMENTAL");
});

test("all twenty-five factors are present with the plan's role, inputs and signals", () => {
  assert.equal(proposal.factors.length, 25);
  assert.equal(FACTOR_PLAN.length, 25);
  for (const entry of FACTOR_PLAN) {
    const factor = factorById.get(entry.id);
    assert.ok(factor, `${entry.id} was dropped from the proposal`);
    assert.equal(factor.role, entry.role, `${entry.id} role`);
    assert.deepEqual(factor.inputs.slice().sort(), entry.inputs.slice().sort(), `${entry.id} inputs`);
    for (const signal of entry.signals) {
      assert.ok(factor.signals.includes(signal), `${entry.id} dropped the plan's signal ${signal}`);
    }
    for (const signal of factor.signals) {
      assert.ok(decision.SIGNALS.some((item) => item.id === signal), `${entry.id} carries unknown signal ${signal}`);
    }
    assert.ok(factor.does.trim(), `${entry.id} does not say what the factor does`);
    assert.ok(factor.calculation.trim(), `${entry.id} does not state its calculation`);
    assert.ok(factor.missing.trim(), `${entry.id} does not say what happens when data is missing`);
  }
  assert.equal(new Set(proposal.factors.map((factor) => factor.id)).size, 25);
});

test("every staged input carries a unit and an operand depth (contract U10)", () => {
  const staged = Object.keys(rulebook.INPUT_AGES).sort();
  assert.deepEqual(proposal.inputs.map((input) => input.key).sort(), staged);
  assert.equal(proposal.inputs.length, 23);
  for (const input of proposal.inputs) {
    assert.ok(typeof input.unit === "string" && input.unit.trim(), `${input.key} has no unit`);
    assert.ok(input.operand_depth, `${input.key} has no operand depth`);
    assert.ok(["observations", "sessions"].includes(input.operand_depth.kind), `${input.key} operand kind`);
    assert.ok(Number.isInteger(input.operand_depth.count) && input.operand_depth.count > 0, `${input.key} operand count`);
    assert.ok(input.source && input.source.trim(), `${input.key} names no source`);
    assert.ok(input.declared_lag_business_days === null || Number.isInteger(input.declared_lag_business_days), `${input.key} lag`);
    assert.equal(typeof input.timing_verified, "boolean", `${input.key} timing_verified`);
  }
  // A period change needs both endpoints, so its operand depth can never be one observation. Session-counted
  // intraday probes are excluded: their depth is a session, not a fixed number of prints.
  for (const input of proposal.inputs.filter((entry) => entry.operand_depth.kind === "observations" && /_d\d|_pct|_chg/.test(entry.key))) {
    assert.ok(input.operand_depth.count >= 2, `${input.key} consumes at least two observations`);
  }
  const u10 = contract.unresolved.find((entry) => entry.id === "U10");
  assert.match(u10.next_action, /unit.*operand_depth/i);
});

test("every factor reads only declared inputs, and every input feeds at least one factor", () => {
  for (const factor of proposal.factors) {
    for (const key of factor.inputs) assert.ok(inputByKey.has(key), `${factor.id} reads undeclared ${key}`);
  }
  const used = new Set(proposal.factors.flatMap((factor) => factor.inputs));
  for (const key of inputByKey.keys()) assert.ok(used.has(key), `${key} is declared but no factor reads it`);
});

test("the votes are the decision file's twelve signals, each owned once", () => {
  const owners = new Map();
  for (const factor of proposal.factors.filter((entry) => entry.role === "direction")) {
    for (const signal of factor.signals) owners.set(signal, (owners.get(signal) || 0) + 1);
  }
  for (const signal of decision.SIGNALS) {
    assert.equal(owners.get(signal.id), 1, `${signal.id} has ${owners.get(signal.id) || 0} owners`);
  }
  assert.equal(decision.SIGNALS.length, 12);
  const families = new Set(
    proposal.factors
      .filter((entry) => entry.role === "direction")
      .flatMap((entry) => entry.signals.map((signal) => decision.SIGNALS.find((item) => item.id === signal).family_id))
  );
  assert.deepEqual([...families].sort(), proposal.combination.voting_families.slice().sort());
});

test("no sign and no threshold is presented as validated", () => {
  const signKinds = new Set(["mechanism_only", "structural_identity", "none"]);
  for (const factor of proposal.factors) {
    assert.ok(signKinds.has(factor.sign_evidence), `${factor.id} sign evidence ${factor.sign_evidence}`);
    assert.ok(["research_supported", "proposed", "unresolved"].includes(factor.vote_evidence), `${factor.id} vote evidence`);
    assert.notEqual(factor.sign_evidence, "validated", `${factor.id} claims a validated sign`);
  }
  assert.ok(proposal.factors.some((factor) => factor.sign_evidence === "mechanism_only"));
  assert.ok(proposal.factors.some((factor) => factor.sign_evidence === "structural_identity"));
  const thresholdById = new Map(proposal.thresholds.map((threshold) => [threshold.id, threshold]));
  for (const threshold of proposal.thresholds) {
    assert.ok(["inherited_openly", "proposed", "replaced", "reporting_only"].includes(threshold.treatment), threshold.id);
    assert.ok(threshold.inherited_from.trim(), `${threshold.id} does not say where it came from`);
    assert.ok(threshold.ablation.trim(), `${threshold.id} names no ablation`);
    assert.match(threshold.evidence, /no |none|floor|design/, `${threshold.id} must not claim measured support`);
  }
  for (const factor of proposal.factors) {
    for (const id of factor.inherited || []) {
      assert.ok(thresholdById.has(id), `${factor.id} cites unknown threshold ${id}`);
      assert.ok(thresholdById.get(id).used_by.includes(factor.id), `${id} does not name ${factor.id}`);
    }
  }
  assert.deepEqual(proposal.not_claimed.length, 4);
  assert.match(proposal.not_claimed.join(" "), /no validated sign/);
});

test("the combination rule states direction, band, tie and cap exactly once", () => {
  const combination = proposal.combination;
  assert.equal(combination.conviction_bands.length, 5);
  const bands = combination.conviction_bands;
  for (let index = 1; index < bands.length; index += 1) {
    assert.ok(bands[index].min_agreement > bands[index - 1].min_agreement, "band thresholds must increase");
    assert.ok(bands[index].min_participation > bands[index - 1].min_participation, "participation floors must increase");
  }
  assert.equal(bands[0].min_agreement, 0.2);
  assert.match(combination.direction, /agreement is below 0\.20/);
  assert.match(combination.direction, /NO_CALL/);
  assert.equal(combination.band_evidence, "proposed");
  assert.equal(combination.caps.length, 2);
  assert.match(combination.band_5_is_unreachable_today, /unreachable/);
});

test("no call and missing data are kinds, not adjectives", () => {
  const kinds = proposal.no_call.kinds.map((entry) => entry.kind);
  assert.deepEqual(kinds, ["ABSTAIN_INTEGRITY", "ABSTAIN_MODEL", "CONFIG_BLOCKED", "UNSCORABLE_LABEL"]);
  const blocked = proposal.no_call.kinds.find((entry) => entry.kind === "CONFIG_BLOCKED");
  assert.match(blocked.counts_as, /never enters accuracy or coverage/);
  assert.match(proposal.missing_data.absent_is_not_zero, /does not vote/);
  assert.match(proposal.missing_data.no_imputation, /no value is carried from a later print/);
  assert.match(proposal.missing_data.quality_gate, /fails closed/);
});

test("every open decision carries a recommendation and a named resolution", () => {
  assert.ok(proposal.decisions.length >= 10);
  const unresolvedIds = new Set(contract.unresolved.map((entry) => entry.id));
  for (const entry of proposal.decisions) {
    assert.match(entry.id, /^D-\d+$/);
    assert.equal(entry.status, "open");
    assert.ok(entry.owner.trim(), `${entry.id} has no owner`);
    assert.ok(entry.recommendation.trim(), `${entry.id} has no recommendation`);
    assert.ok(entry.alternative.trim(), `${entry.id} does not state the alternative`);
    assert.ok(entry.closes.trim(), `${entry.id} does not say what it closes`);
    for (const match of entry.closes.matchAll(/\bU(\d+)\b/g)) {
      assert.ok(unresolvedIds.has(`U${match[1]}`), `${entry.id} cites unknown contract item U${match[1]}`);
    }
  }
  assert.deepEqual(new Set(proposal.decisions.map((entry) => entry.id)).size, proposal.decisions.length);
});
