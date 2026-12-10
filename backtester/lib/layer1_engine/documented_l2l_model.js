"use strict";

/**
 * The documented-L2L acceptance fixture's model (research only; not a research model).
 *
 * The engine needs a call before a morning can be scored, and the documented reclaim is walked *after* that call.
 * This file re-declares the engine demonstration's broad-dollar rule under its own identity so an acceptance record
 * can never be mistaken for a tape demonstration's, and states what the documented rule does and does not read:
 *
 *   - the call is the fixture's own two saved values, exactly as the tape demonstration's;
 *   - the reclaim's direction is the engine's mapping from that call and the market's declared sign, not a second
 *     reading of the tape;
 *   - the tape, the ladder and the grid point are pre-setup data for `lib/layer1_backtesting/l2l_reclaim.js`, not
 *     inputs to the call.
 *
 * Nothing here reads the network, a broker or a production path, and nothing places an order.
 */

const demoModel = require("../usd_layer1_backtester/demo_model");
const reclaim = require("../../../lib/layer1_backtesting/l2l_reclaim");

const ID = "usd-l1-documented-l2l-model";
const VERSION = "usd-l1-documented-l2l-model-v1";
const IDENTITY = `${ID}@${VERSION}`;
const LABEL = "Synthetic documented-L2L acceptance model - broad-dollar call, reclaim walked over a declared tape";
const SOURCE = "backtester/lib/layer1_engine/documented_l2l_model.js";
const INPUT_CONTRACT_VERSION = "usd-l1-documented-l2l-input-contract-v1";
const BACKTEST = "usd-l1-documented-l2l-synthetic";

const FIXTURE_NOTE =
  "SYNTHETIC ACCEPTANCE FIXTURE ONLY - a typed-in call and a typed-in tape, used to prove that the documented reclaim " +
  "sequence, target and stop execute end to end. It is not evidence about the USD model, about the strategy's edge, " +
  "or about any market, and it must never enter production readiness, collection coverage or a historical " +
  "performance claim.";

const INPUT_CONTRACT = Object.freeze({
  contract_version: INPUT_CONTRACT_VERSION,
  rule_source: "backtester/lib/usd_layer1_backtester/demo_model.js (the same typed-in rule, re-declared)",
  documented_rule: Object.freeze({
    module: "lib/layer1_backtesting/l2l_reclaim.js",
    version: reclaim.RULE_VERSION,
    sources: reclaim.SOURCE_DOCUMENTS.slice(),
    unresolved: reclaim.UNRESOLVED.one_active_setup_per_pair
  }),
  source: "backtester/fixtures/engine-demo/documented-l2l-dataset-v1.json (synthetic values, not a collected feed)",
  retrieval: "synthetic_values_declared_in_the_documented_l2l_dataset",
  missing_input_policy: "abstain",
  fill_policy: "the controller never fills a missing value and this model never estimates one",
  keys: demoModel.INPUT_CONTRACT.keys,
  not_an_input: Object.freeze({
    level_ladder: "pre-setup data the reclaim reads; a line is never an input to the call",
    tape: "pre-setup data the reclaim reads; a candle is never an input to the call",
    grid_point: "the instrument's declared tick size, read by the rule's one-point legs and stop floor"
  })
});

const DATASET_CONTRACT = Object.freeze({
  synthetic: true,
  backtest: BACKTEST,
  declared_models: "dataset.models.selection",
  rule:
    "this fixture may only run on a dataset that declares itself synthetic, names this backtest and lists this model " +
    "in its selection"
});

function evaluate({ date, values } = {}) {
  const call = demoModel.evaluate({ date, values });
  return Object.assign({}, call, { model: ID, version: VERSION, note: FIXTURE_NOTE });
}

const adapter = Object.freeze({
  id: ID,
  identity: IDENTITY,
  label: LABEL,
  role: "fixture",
  kind: "fixture",
  version: VERSION,
  source: SOURCE,
  score_field: "raw_score",
  score_basis: demoModel.adapter.score_basis,
  minimumInputs: 1,
  inputKeys: demoModel.INPUT_KEYS,
  input_contract: INPUT_CONTRACT,
  fixtures: true,
  dataset_contract: DATASET_CONTRACT,
  evaluate
});

module.exports = {
  ID,
  VERSION,
  IDENTITY,
  LABEL,
  SOURCE,
  BACKTEST,
  INPUT_CONTRACT_VERSION,
  INPUT_CONTRACT,
  DATASET_CONTRACT,
  FIXTURE_NOTE,
  evaluate,
  adapter
};
