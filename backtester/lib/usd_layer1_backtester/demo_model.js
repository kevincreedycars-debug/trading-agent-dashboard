"use strict";

/**
 * The synthetic demonstration model (research only; not a research model).
 *
 * This is a test double, registered for one purpose: to show that the existing backtest architecture runs a
 * declared model contract from selection through to a saved, reopened result. It reads two values from a
 * clearly labelled synthetic dataset and does nothing else.
 *
 * Its contract is deliberately explicit, because the demonstration is about the contract rather than about a
 * call:
 *   - the signal is the five-day broad-dollar change, outside a declared +/-0.20% dead band;
 *   - the 20-day change is a warm-up input only. A morning that carries no 20-day change has not seen 20
 *     prior trading days in its own snapshot, so the model abstains and names the input instead of guessing;
 *   - a missing signal input abstains, it never blocks: the data gate owns presence and the model owns its
 *     opinion about the values it did receive;
 *   - a trading-day boundary is not the model's to move. The controller's structural gate refuses a weekend
 *     morning before this function is called, and the model states that here so a reader can check it.
 *
 * The registration lives beside the demo runner rather than in model_registry.js. Adding it to the registry
 * would put a fixture inside every published selection list and every evidence artefact that iterates the
 * registry; keeping it separate is what keeps execution permission (this fixture may run), evaluation
 * permission (its accuracy is a synthetic illustration) and publication permission (nothing may be published)
 * apart. It still runs through the controller without any change to the controller, which is the point being
 * demonstrated.
 */

const ID = "usd-l1-synthetic-demo-model";
const VERSION = "usd-l1-synthetic-demo-model-v1";
const IDENTITY = `${ID}@${VERSION}`;
const LABEL = "Synthetic test model - broad-dollar momentum (not a research model)";
const SOURCE = "backtester/lib/usd_layer1_backtester/demo_model.js";
const INPUT_CONTRACT_VERSION = "usd-l1-synthetic-demo-input-contract-v1";

const SIGNAL_KEY = "broad_dollar_d5_pct";
const WARMUP_KEY = "broad_dollar_d20_pct";
const INPUT_KEYS = Object.freeze([SIGNAL_KEY, WARMUP_KEY]);
const DEAD_BAND_PCT = 0.2;
const WARMUP_SESSIONS = 20;

const FIXTURE_NOTE =
  "SYNTHETIC FIXTURE ONLY - a test double run on a synthetic dataset. Its accuracy is an illustration of the " +
  "engine's plumbing, not evidence about the USD model, and it must never enter production readiness, " +
  "collection coverage or any historical performance claim.";

const MECHANISMS = Object.freeze([
  Object.freeze({
    input: SIGNAL_KEY,
    factor: "S1",
    rule: "the sign of the five-day broad-dollar change, read only when it is outside the declared dead band",
    threshold: `|${SIGNAL_KEY}| >= ${DEAD_BAND_PCT}%`
  }),
  Object.freeze({
    input: WARMUP_KEY,
    factor: null,
    rule: `warm-up only: proves ${WARMUP_SESSIONS} prior trading days are present in the same saved snapshot`,
    threshold: null
  })
]);


const INPUT_CONTRACT = Object.freeze({
  contract_version: INPUT_CONTRACT_VERSION,
  source: "backtester/fixtures/engine-demo/synthetic-dataset-v1.json (synthetic values, not a collected feed)",
  retrieval: "synthetic_values_declared_in_the_demo_dataset",
  missing_input_policy: "abstain",
  fill_policy: "the controller never fills a missing value and this model never estimates one",
  warmup: Object.freeze({
    input_key: WARMUP_KEY,
    sessions: WARMUP_SESSIONS,
    rule:
      "a morning without a 20-day change has no 20-session history inside its own snapshot, so the model " +
      "abstains and names the warm-up input rather than borrowing a later value",
    state_when_absent: "abstained"
  }),
  trading_day_boundary: Object.freeze({
    rule:
      "a session starts Monday to Friday at 05:00 Europe/London; a weekend morning is refused by the " +
      "controller's structural gate before this model is called",
    owner: "backtester/lib/usd_layer1_backtester/backtest_controller.js#validateSnapshot"
  }),
  dead_band_pct: DEAD_BAND_PCT,
  keys: MECHANISMS.map((mechanism) => Object.freeze({
    key: mechanism.input,
    factor: mechanism.factor,
    rule: mechanism.rule,
    threshold: mechanism.threshold
  }))
});

const DATASET_CONTRACT = Object.freeze({
  synthetic: true,
  backtest: "usd-l1-engine-demo-synthetic",
  declared_models: "dataset.models.selection",
  rule:
    "this fixture may only run on a dataset that declares itself synthetic, names this backtest and lists " +
    "this model in its selection"
});

function finite(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function round(value, decimals = 4) {
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function abstain({ state, missing, reason }) {
  return {
    direction: "NO_CALL",
    direction_label: "NO_CALL",
    conviction: null,
    raw_score: null,
    usable_mechanisms: 0,
    missing_inputs: missing.slice(),
    reason: `synthetic_demo_model: ${reason}`,
    model: ID,
    version: VERSION,
    fixture: true,
    contract_state: state,
    note: FIXTURE_NOTE
  };
}

/**
 * The declared rule, in one place.
 *
 * Every abstention names the contract state that produced it (`warmup`, `missing_input`, `dead_band`), so a
 * reopened morning can be explained from the stored decision alone rather than from a re-run.
 */
function evaluate({ values } = {}) {
  const saved = values && typeof values === "object" ? values : {};
  const signal = saved[SIGNAL_KEY];
  const warmup = saved[WARMUP_KEY];

  if (!finite(signal)) {
    return abstain({
      state: "missing_input",
      missing: [SIGNAL_KEY],
      reason: `the morning carries no saved ${SIGNAL_KEY}, so the model abstains instead of inventing a reading`
    });
  }
  if (!finite(warmup)) {
    return abstain({
      state: "warmup",
      missing: [WARMUP_KEY],
      reason:
        `the morning carries no ${WARMUP_KEY}, so fewer than ${WARMUP_SESSIONS} prior trading days are present ` +
        "in its own snapshot and the model is still in warm-up"
    });
  }
  if (Math.abs(signal) < DEAD_BAND_PCT) {
    return abstain({
      state: "dead_band",
      missing: [],
      reason:
        `the ${SIGNAL_KEY} reading ${signal} is inside the declared +/-${DEAD_BAND_PCT}% dead band, so there is ` +
        "no directional call to make"
    });
  }

  const bullish = signal > 0;
  const magnitude = Math.abs(signal);
  const conviction = magnitude >= 0.6 ? 3 : magnitude >= 0.4 ? 2 : 1;
  return {
    direction: bullish ? "BULLISH" : "BEARISH",
    direction_label: `${bullish ? "Bullish" : "Bearish"} USD (synthetic test model)`,
    conviction,
    raw_score: round(signal),
    usable_mechanisms: 1,
    missing_inputs: [],
    reason:
      `synthetic_demo_model: ${SIGNAL_KEY} ${signal >= 0 ? "+" : ""}${round(signal)}% is outside the declared ` +
      `+/-${DEAD_BAND_PCT}% dead band and the ${WARMUP_KEY} warm-up input is present, so the model calls ` +
      `${bullish ? "BULLISH" : "BEARISH"} at conviction ${conviction}`,
    model: ID,
    version: VERSION,
    fixture: true,
    contract_state: "called",
    note: FIXTURE_NOTE
  };
}

/** The controller's adapter view: the only shape it needs, and nothing model-specific leaks past it. */
const adapter = Object.freeze({
  id: ID,
  identity: IDENTITY,
  label: LABEL,
  role: "fixture",
  kind: "fixture",
  version: VERSION,
  source: SOURCE,
  score_field: "raw_score",
  score_basis: "raw_score (synthetic test score, per cent of the five-day broad-dollar change)",
  minimumInputs: 1,
  inputKeys: INPUT_KEYS,
  input_contract: INPUT_CONTRACT,
  fixtures: true,
  dataset_contract: DATASET_CONTRACT,
  evaluate
});

/** The registration a run carries into its record, so the saved artefact names the contract it ran under. */
function registration() {
  return Object.freeze({
    id: ID,
    key: ID,
    identity: IDENTITY,
    label: LABEL,
    role: "fixture",
    kind: "fixture",
    version: VERSION,
    source: SOURCE,
    score_field: "raw_score",
    score_basis: adapter.score_basis,
    minimum_inputs: 1,
    input_keys: INPUT_KEYS,
    mechanisms: MECHANISMS,
    input_contract: INPUT_CONTRACT,
    dataset_contract: DATASET_CONTRACT,
    fixtures: true,
    fixture_statement: FIXTURE_NOTE
  });
}

module.exports = {
  ID,
  VERSION,
  IDENTITY,
  LABEL,
  SOURCE,
  INPUT_CONTRACT_VERSION,
  SIGNAL_KEY,
  WARMUP_KEY,
  INPUT_KEYS,
  INPUT_CONTRACT,
  MECHANISMS,
  DATASET_CONTRACT,
  DEAD_BAND_PCT,
  WARMUP_SESSIONS,
  FIXTURE_NOTE,
  evaluate,
  adapter,
  registration
};
