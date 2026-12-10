"use strict";

// Guards the registration of the selected 25-factor model: the registry, the adapter and the sealed package
// must all name the same model, and a model whose inputs are not in the committed panel must not be bundled
// into the Cloud runtime or defaulted into an existing run.

const assert = require("node:assert/strict");
const test = require("node:test");

const registry = require("../backtester/lib/usd_layer1_backtester/model_registry");
const adapter = require("../backtester/lib/usd_layer1_backtester/twenty_five_factor_h1");
const declaredInputs = require("../backtester/packages/USD-L1-25F-H1-v0.1.0/inputs.json");

test("the selected model is registered under the identity the package declares", () => {
  const entry = registry.requireModel(adapter.KEY);
  assert.equal(entry.identity, adapter.VERSION);
  assert.equal(entry.version, adapter.VERSION);
  assert.equal(entry.source, adapter.SOURCE);
  assert.equal(adapter.VERSION, declaredInputs && require("../backtester/packages/USD-L1-25F-H1-v0.1.0/rows.json").candidate);
  assert.deepEqual(entry.input_keys, Object.keys(declaredInputs));
  assert.deepEqual(entry.input_keys, adapter.INPUT_KEYS.slice());
  assert.equal(entry.minimum_inputs, Object.keys(declaredInputs).length);
});

test("registering the selected model changes no existing selection", () => {
  assert.equal(registry.MODEL_IDS.includes(adapter.KEY), true);
  assert.equal(registry.DEFAULT_SELECTION.includes(adapter.KEY), false);
  assert.equal(registry.CLOUD_SELECTION.includes(adapter.KEY), false);
  assert.deepEqual(registry.DEFAULT_SELECTION, ["challenger", "challenger_v1"]);
});

test("a morning without the release calendar is refused, not answered with a neutral vote", () => {
  const call = registry.requireModel(adapter.KEY).evaluate({
    date: "2025-06-02",
    values: { vix: 18.57, front: -11, spread: -6, real: -11, broad: -1.3732, ice: -0.2, gold: -1.0748, qqq: 0.1418 }
  });
  assert.equal(call.status, "blocked");
  assert.equal(call.direction, "NO_CALL");
  assert.equal(call.conviction, null);
  assert.equal(call.trade, false);
  assert.deepEqual(call.missing_inputs, ["calendar"]);
  assert.match(call.reason, /release calendar is not staged/);
});

test("the directional layer reports the model's own arithmetic and never claims a trade", () => {
  const call = adapter.directional({
    date: "2025-06-02",
    values: { vix: 18.57, front: -11, spread: -6, real: -11, broad: -1.3732, ice: -0.2, gold: -1.0748, qqq: 0.1418 }
  });
  assert.equal(call.status, "directional");
  assert.equal(call.direction, "BEARISH");
  assert.equal(call.conviction, 3);
  assert.equal(call.score, -0.5);
  assert.equal(call.trade, false);
  assert.equal(call.calendar_gate_applied, false);
  // `-vote(0.1418, 1)` is `-0`: the inversion is applied to the zero as well. It compares equal to 0 but
  // is not the same value, so the expectation states it rather than hiding the sign flip.
  assert.deepEqual(call.votes, { front: -1, spread: -1, real: -1, broad: -1, ice: -1, gold: 1, qqq: -0 });
  assert.equal(call.votes.qqq + 0, 0);
});

test("the directional layer refuses on a missing input instead of scoring it as zero", () => {
  const call = adapter.directional({ values: { vix: 18.57, front: -11, spread: -6, real: -11, broad: -1.3732, gold: -1.07, qqq: 0.14 } });
  assert.equal(call.status, "insufficient_data");
  assert.equal(call.direction, "NO_CALL");
  assert.equal(call.score, null);
  assert.deepEqual(call.missing_inputs, ["ice"]);
});
