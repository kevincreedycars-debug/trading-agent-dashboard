"use strict";

/**
 * The tape demonstration model (research only; not a research model).
 *
 * A tape-demo morning has to make a call before a path rule can be handed its levels, and the engine already
 * carries one fixture rule: the broad-dollar momentum double in `usd_layer1_backtester/demo_model.js`. This file
 * re-declares that rule under its own identity so the two demonstrations cannot be confused in a record:
 *
 *   - the rule is borrowed, not copied. `evaluate` delegates to the demonstration model, and the only thing
 *     changed is the identity the call reports;
 *   - the dataset contract is its own (`usd-l1-tape-demo-synthetic`), so a tape-demo run cannot be resolved
 *     against the engine demonstration's mornings, or the other way round;
 *   - the input contract names the two saved values the call reads and states plainly that the level ladder and
 *     the tape are *not* inputs to the call. They are pre-setup data the frozen path rules read afterwards, and
 *     saying so here is what keeps "the model called" and "the path resolved" two separate claims.
 *
 * Nothing here reads the network, a broker or a production path, and nothing here places an order.
 */

const demoModel = require("../usd_layer1_backtester/demo_model");

const ID = "usd-l1-tape-demo-model";
const VERSION = "usd-l1-tape-demo-model-v1";
const IDENTITY = `${ID}@${VERSION}`;
const LABEL = "Synthetic tape demonstration model - broad-dollar momentum (not a research model)";
const SOURCE = "backtester/lib/layer1_engine/tape_demo_model.js";
const INPUT_CONTRACT_VERSION = "usd-l1-tape-demo-input-contract-v1";

const FIXTURE_NOTE =
  "SYNTHETIC FIXTURE ONLY - a test double run on a typed-in dataset whose tape and levels were also typed in. It " +
  "demonstrates that both frozen path rules execute end to end; it is not evidence about the USD model, about " +
  "either rule, or about any market, and it must never enter production readiness, collection coverage or any " +
  "historical performance claim.";

const INPUT_CONTRACT = Object.freeze({
  contract_version: INPUT_CONTRACT_VERSION,
  rule_source: "backtester/lib/usd_layer1_backtester/demo_model.js (the same typed-in rule, re-declared)",
  source: "backtester/fixtures/engine-demo/trade-path-dataset-v1.json (synthetic values, not a collected feed)",
  retrieval: "synthetic_values_declared_in_the_tape_demo_dataset",
  missing_input_policy: "abstain",
  fill_policy: "the controller never fills a missing value and this model never estimates one",
  keys: demoModel.INPUT_CONTRACT.keys,
  not_an_input: Object.freeze({
    level_ladder: "the ladder is pre-setup data for the frozen path rules, not a value this call reads",
    tape: "the tape is pre-setup data for the frozen path rules, not a value this call reads",
    rule:
      "a morning's tape and levels are read after the call, by lib/layer1_backtesting/trade_path_run.js, so a " +
      "path result can never change the call that produced it"
  })
});

const DATASET_CONTRACT = Object.freeze({
  synthetic: true,
  backtest: "usd-l1-tape-demo-synthetic",
  declared_models: "dataset.models.selection",
  rule:
    "this fixture may only run on a dataset that declares itself synthetic, names this backtest and lists this " +
    "model in its selection"
});

/** The demonstration's rule, under this adapter's identity. */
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
  INPUT_CONTRACT_VERSION,
  INPUT_CONTRACT,
  DATASET_CONTRACT,
  FIXTURE_NOTE,
  evaluate,
  adapter
};
