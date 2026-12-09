"use strict";

/**
 * The CHF synthetic demonstration model (research only; a fixture, not a research model).
 *
 * This file exists to answer one question with evidence rather than with a plan: can a second currency be run by the
 * same engine without the engine being edited? It is a fixture, so it is registered beside its own dataset and its own
 * runner, not in `model_registry.js` - the USD registry is a published selection list and a CHF test double must not
 * appear in it (or in any evidence artefact that iterates it).
 *
 * What it reads, and why that is the whole of its contract:
 *   - `chf_broad_d7_pct`: the seven-day broad Swiss franc change. The sign of this value is the call, read only
 *     outside a declared +/-0.15% dead band;
 *   - `chf_risk_gate_z`: a risk-appetite gate. It decides *whether* a call may be made, never which way: inside
 *     +/-0.25 standard deviations the model abstains. It deliberately cannot act as a second vote, because a model
 *     whose direction came from two inputs plus a gate is not what this demonstration is testing;
 *   - a missing input abstains and names the input. It never blocks: the data gate owns presence, the model owns its
 *     opinion about the values it received;
 *   - the trading-day boundary and the decision time are not the model's to move, or to inherit: the dataset declares
 *     its own cutoff (08:00 Europe/Zurich in this demonstration), and the controller's structural gate refuses a
 *     weekend morning or a session whose declared cutoff disagrees with that declaration before this function is called.
 *
 * Nothing here knows about the controller, USD, a file, the network or a directory. It is a pure function of the
 * values a morning carries, which is why the same engine can execute it unchanged.
 */

const ID = "chf-l1-synthetic-demo-model";
const VERSION = "chf-l1-synthetic-demo-model-v1";
const IDENTITY = `${ID}@${VERSION}`;
const LABEL = "Synthetic second-currency model - CHF cross-rate momentum behind a risk gate (not a research model)";
const SOURCE = "backtester/lib/layer1_chf/chf_demo_model.js";
const INPUT_CONTRACT_VERSION = "chf-l1-synthetic-demo-input-contract-v1";

const SIGNAL_KEY = "chf_broad_d7_pct";
const GATE_KEY = "chf_risk_gate_z";
const INPUT_KEYS = Object.freeze([SIGNAL_KEY, GATE_KEY]);
const DEAD_BAND_PCT = 0.15;
const GATE_FLOOR_Z = 0.25;

const FIXTURE_NOTE =
  "SYNTHETIC FIXTURE ONLY - a second-currency test double run on a synthetic CHF dataset. Its accuracy is an " +
  "illustration that the engine reaches another currency, not evidence about any CHF model, and it must never " +
  "enter production readiness, collection coverage or any historical performance claim.";

const MECHANISMS = Object.freeze([
  Object.freeze({
    input: SIGNAL_KEY,
    factor: "S1",
    rule: "the sign of the seven-day broad-CHF change, read only when it is outside the declared dead band",
    threshold: `|${SIGNAL_KEY}| >= ${DEAD_BAND_PCT}%`
  }),
  Object.freeze({
    input: GATE_KEY,
    factor: null,
    rule:
      "risk gate only: a call is made only when the gate is outside its floor, and the gate's sign never sets " +
      "the direction",
    threshold: `|${GATE_KEY}| >= ${GATE_FLOOR_Z}`
  })
]);

const INPUT_CONTRACT = Object.freeze({
  contract_version: INPUT_CONTRACT_VERSION,
  source: "backtester/fixtures/engine-demo/second-currency-dataset-v1.json (synthetic values, not a collected feed)",
  retrieval: "synthetic_values_declared_in_the_demo_dataset",
  missing_input_policy: "abstain",
  fill_policy: "the controller never fills a missing value and this model never estimates one",
  gate: Object.freeze({
    input_key: GATE_KEY,
    floor: GATE_FLOOR_Z,
    rule:
      "the gate is a permission, not a direction: inside the floor of " +
      `${GATE_FLOOR_Z} standard deviations the model abstains, and outside it the sign of the gate is ignored`,
    state_when_closed: "abstained"
  }),
  trading_day_boundary: Object.freeze({
    rule:
      "a session starts Monday to Friday at the local cutoff the dataset declares, in the zone it declares (08:00 " +
      "Europe/Zurich here, not the committed 05:00 Europe/London contract); a weekend morning, or a morning whose " +
      "declared cutoff disagrees with the dataset's own contract, is refused by the controller's structural gate " +
      "before this model is called",
    owner: "backtester/lib/usd_layer1_backtester/backtest_controller.js#validateSnapshot"
  }),
  units: Object.freeze({
    [SIGNAL_KEY]: "per cent change in the seven-day broad CHF index",
    [GATE_KEY]: "standard deviations of the risk-appetite series"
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
  asset: "CHF",
  backtest: "chf-l1-engine-demo-synthetic",
  declared_models: "dataset.models.selection",
  session_contract: "the dataset declares its own session_contract; this model and its runner never resolve a clock",
  rule:
    "this fixture may only run on a dataset that names the CHF asset, declares itself synthetic, names this " +
    "backtest, lists this model in its selection and declares a session contract that resolves"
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
    reason: `chf_demo_model: ${reason}`,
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
 * Every abstention names the contract state that produced it (`missing_input`, `missing_gate`, `dead_band`,
 * `gate_neutral`), so a reopened morning can be explained from the stored decision alone rather than by re-running
 * the model.
 */
function evaluate({ values } = {}) {
  const saved = values && typeof values === "object" ? values : {};
  const signal = saved[SIGNAL_KEY];
  const gate = saved[GATE_KEY];

  if (!finite(signal)) {
    return abstain({
      state: "missing_input",
      missing: [SIGNAL_KEY],
      reason: `the morning carries no saved ${SIGNAL_KEY}, so the model abstains instead of inventing a reading`
    });
  }
  if (!finite(gate)) {
    return abstain({
      state: "missing_gate",
      missing: [GATE_KEY],
      reason: `the morning carries no ${GATE_KEY}, so the model cannot tell whether a call is permitted and abstains`
    });
  }
  if (Math.abs(signal) < DEAD_BAND_PCT) {
    return abstain({
      state: "dead_band",
      missing: [],
      reason:
        `the ${SIGNAL_KEY} reading ${signal} is inside the declared +/-${DEAD_BAND_PCT}% dead band, so there is no ` +
        "directional call to make"
    });
  }
  if (Math.abs(gate) < GATE_FLOOR_Z) {
    return abstain({
      state: "gate_neutral",
      missing: [],
      reason:
        `the ${GATE_KEY} reading ${gate} is inside the declared floor of ${GATE_FLOOR_Z}, so the risk gate is closed ` +
        "and no directional call is made"
    });
  }

  const bullish = signal > 0;
  const magnitude = Math.abs(signal);
  const conviction = magnitude >= 0.6 ? 3 : magnitude >= 0.4 ? 2 : 1;
  return {
    direction: bullish ? "BULLISH" : "BEARISH",
    direction_label: `${bullish ? "Bullish" : "Bearish"} CHF (synthetic second-currency model)`,
    conviction,
    raw_score: round(signal),
    usable_mechanisms: 1,
    missing_inputs: [],
    reason:
      `chf_demo_model: ${SIGNAL_KEY} ${signal >= 0 ? "+" : ""}${round(signal)}% is outside the declared ` +
      `+/-${DEAD_BAND_PCT}% dead band and the ${GATE_KEY} gate at ${round(gate)} is outside its ${GATE_FLOOR_Z} floor, ` +
      `so the model calls ${bullish ? "BULLISH" : "BEARISH"} at conviction ${conviction}`,
    model: ID,
    version: VERSION,
    fixture: true,
    contract_state: "called",
    note: FIXTURE_NOTE
  };
}

/**
 * The controller's adapter view: the only shape it needs, and nothing currency-specific leaks past it.
 *
 * `kind` and `fixtures: true` are what let the run store refuse a synthetic dataset for a research model and refuse
 * this fixture for anything that is not labelled synthetic. They are declared here, not inferred from a file path.
 */
const adapter = Object.freeze({
  id: ID,
  identity: IDENTITY,
  label: LABEL,
  role: "fixture",
  kind: "fixture",
  version: VERSION,
  source: SOURCE,
  asset: "CHF",
  score_field: "raw_score",
  score_basis: "raw_score (synthetic test score, per cent of the seven-day broad-CHF change)",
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
    asset: "CHF",
    score_field: "raw_score",
    score_basis: adapter.score_basis,
    minimum_inputs: 1,
    input_keys: INPUT_KEYS,
    mechanisms: MECHANISMS,
    input_contract: INPUT_CONTRACT,
    dataset_contract: DATASET_CONTRACT,
    fixtures: true,
    registry: "not registered in usd-l1-model-registry-v1; this fixture is owned by its own runner",
    fixture_statement: FIXTURE_NOTE
  });
}

module.exports = {
  ID,
  VERSION,
  IDENTITY,
  LABEL,
  SOURCE,
  ASSET: "CHF",
  INPUT_CONTRACT_VERSION,
  SIGNAL_KEY,
  GATE_KEY,
  INPUT_KEYS,
  INPUT_CONTRACT,
  MECHANISMS,
  DATASET_CONTRACT,
  DEAD_BAND_PCT,
  GATE_FLOOR_Z,
  FIXTURE_NOTE,
  evaluate,
  adapter,
  registration
};
