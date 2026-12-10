"use strict";

/**
 * The isolated synthetic model that proves the n8n transport end to end (research only).
 *
 * This adapter is not a research model and is not a second copy of one. It is the *engine-side* identity of a
 * deployed child workflow: the model it presents is `fixture_constant`, the deliberately trivial fixture the n8n
 * registry already carries (`backtester/lib/usd_layer1_backtester/fixture_constant.js`), run through the Cloud
 * child `kaWqy2iYIz8UzPRS`. The adapter's job is to hand the engine the child's decision, unchanged, while keeping
 * the three identities a reader needs apart:
 *
 *   - `adapter.id` / `adapter.version` name this transport adapter and are what the run's identity binds;
 *   - `call.model` / `call.version` name the **deployed** model and version the child reported;
 *   - `call.transport` names the parent and child executions and the decision instant.
 *
 * It refuses rather than approximates:
 *
 *   - a morning with no fetched answer is a refusal (`answer_absent`), not an abstention - an absent transport
 *     result is missing data, not the model declining to call;
 *   - an answer whose date, cutoff or deployed identity disagrees with the session is refused;
 *   - an answer that declares missing inputs the session actually carries is refused, because the two sides would
 *     be describing different mornings.
 *
 * Nothing here reads the network: the answers are fetched by `n8n_layer1_client.js` (or read from a committed
 * capture) and handed in. That keeps the execution path deterministic and lets a saved run be replayed from its
 * capture without opening a webhook.
 */

const { N8nRefused, sha256, stableStringify } = require("./n8n_layer1_client");

const ID = "usd-l1-n8n-fixture-constant";
const VERSION = "n8n-contract-v2";
const IDENTITY = `${ID}@${VERSION}`;
const LABEL = "Deployed n8n fixture_constant via the paired controller (not a research model)";
const SOURCE = "backtester/lib/layer1_engine/n8n_fixture_adapter.js";
const BACKTEST = "usd-l1-n8n-integration-synthetic";
const MODEL_KEY = "fixture_constant";
const DEPLOYED_IDENTITY = "usd-layer1-fixture-constant-v0";
const INPUT_KEYS = Object.freeze(["vix_level"]);

const INPUT_CONTRACT = Object.freeze({
  contract_version: "usd-l1-n8n-fixture-input-contract-v1",
  rule_source: "backtester/lib/usd_layer1_backtester/fixture_constant.js (via the Cloud child workflow)",
  retrieval: "the deployed child replayed the saved morning panel named by the request's dataset_url",
  missing_input_policy: "the controller abstains on a missing declared input; the transport refuses an absent answer",
  fill_policy: "no value is filled or estimated on either side",
  keys: Object.freeze([Object.freeze({ key: "vix_level", factor: null, rule: null, threshold: null })]),
  deployed_model: Object.freeze({
    registry_key: MODEL_KEY,
    identity: DEPLOYED_IDENTITY,
    workflow_id: "kaWqy2iYIz8UzPRS",
    note: "registered in model_registry.js as a fixture with cloud: true; never pooled with a book"
  })
});

const DATASET_CONTRACT = Object.freeze({
  synthetic: true,
  backtest: BACKTEST,
  rule: "this adapter may only run on a labelled synthetic dataset that names this adapter in models.selection"
});

function finite(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function sameInstant(left, right) {
  const a = Date.parse(left || "");
  const b = Date.parse(right || "");
  return Number.isFinite(a) && Number.isFinite(b) && a === b;
}

/**
 * Check every fetched answer against the session it will be used for, before the run starts.
 *
 * This is the input identity the workflow can support: the panel it fetched (url, schema, run version), the
 * morning, the cutoff, and the declared/present/missing input counts. The values themselves are not echoed by the
 * workflow, so the run's own dataset digest covers those; the probe additionally checks them against the committed
 * panel row.
 */
function verifyAnswers({ answers, dataset, modelKey = MODEL_KEY } = {}) {
  const sessions = dataset && Array.isArray(dataset.sessions) ? dataset.sessions : [];
  const problems = [];
  if (sessions.length === 0) problems.push("the dataset carries no sessions to bind an answer to");
  for (const session of sessions) {
    const date = session && session.date;
    const answer = answers && answers[date];
    if (!answer) {
      problems.push(`no n8n answer was fetched for ${date || "an unnamed morning"}`);
      continue;
    }
    if (String(answer.model_key) !== String(modelKey)) {
      problems.push(`the answer for ${date} is for model ${answer.model_key}, not ${modelKey}`);
    }
    if (answer.date !== date) problems.push(`the answer dates ${answer.date}, the session dates ${date}`);
    if (!sameInstant(answer.validation.cutoff_at_utc, session.cutoff_at_utc)) {
      problems.push(
        `the answer's cutoff is ${answer.validation.cutoff_at_utc}, the session's is ${session.cutoff_at_utc}; they ` +
          "are not the same decision time"
      );
    }
    const declared = answer.validation.inputs.declared;
    const missing = answer.validation.inputs.missing;
    if (!Number.isInteger(declared) || declared < INPUT_KEYS.length) {
      problems.push(`the answer for ${date} declares ${declared} inputs; this adapter declares ${INPUT_KEYS.length}`);
    }
    if (missing !== 0) {
      problems.push(
        `the answer for ${date} reports ${missing} missing input(s) [${answer.validation.inputs.missing_keys.join(", ")}] ` +
          "while the engine's session declares the value; the two sides describe different mornings"
      );
    }
    const values = session.saved_inputs || {};
    for (const key of INPUT_KEYS) {
      if (!finite(values[key])) problems.push(`the session ${date} carries no finite ${key} for the model the workflow ran`);
    }
    if (answer.status === "blocked" || answer.status === "abstained") {
      problems.push(
        `the workflow returned ${answer.status} for ${date}: ${answer.call.reason || "no reason recorded"}; a controlled ` +
          "integration proof needs a decision to bind, and a refusal is not an answer"
      );
    }
  }
  if (problems.length > 0) {
    throw new N8nRefused(problems, {
      code: "answers_unbound",
      stage: "binding",
      detail: { dates: sessions.map((session) => session.date) }
    });
  }
  return { dates: sessions.map((session) => session.date).sort(), model_key: modelKey };
}

/**
 * The adapter the engine runs.
 *
 * @param {object} input
 * @param {object} input.answers normalised decisions keyed by date (`n8n_layer1_client.decisionsFromResponse`)
 * @param {object} input.transport the capture's contract, instance and request, for the run's identity
 */
function createAdapter({ answers = {}, transport = null, modelKey = MODEL_KEY } = {}) {
  function evaluate({ date } = {}) {
    const answer = answers && answers[date] ? answers[date] : null;
    if (!answer) {
      return {
        direction: "NO_CALL",
        direction_label: "NO_CALL",
        conviction: null,
        raw_score: null,
        usable_mechanisms: 0,
        missing_inputs: [],
        reason: `n8n_fixture: no fetched answer exists for ${date}; an absent transport result is missing data, not a call`,
        model: DEPLOYED_IDENTITY,
        version: null
      };
    }
    return Object.assign({}, answer.call, {
      model: answer.model_identity,
      version: answer.model_version,
      transport: {
        kind: "n8n-webhook",
        contract_version: transport && transport.contract ? transport.contract.version : null,
        instance: transport ? transport.instance : null,
        parent_workflow_id: answer.parent_workflow_id,
        parent_execution_id: answer.parent_execution_id,
        parent_execution_url: answer.parent_execution_url,
        model_workflow_id: answer.workflow_id,
        model_execution_id: answer.execution_id,
        model_execution_url: answer.execution_url,
        model_identity: answer.model_identity,
        model_version: answer.model_version,
        bundle_sha256: answer.bundle_sha256 || null,
        decision_at_utc: answer.decision_at_utc,
        decision_at_basis: answer.decision_at_basis,
        response_generated_at_utc: answer.response_generated_at_utc,
        cutoff_at_utc: answer.validation.cutoff_at_utc,
        input_identity: answer.input_identity,
        input_identity_basis: answer.input_identity_basis
      }
    });
  }

  const transportContract = transport
    ? Object.freeze({
        kind: "n8n-webhook",
        contract_version: transport.contract ? transport.contract.version : null,
        instance: transport.instance || null,
        parent_workflow_id: transport.contract ? transport.contract.parent_workflow_id : null,
        webhook_path: transport.contract ? transport.contract.webhook_path : null,
        deployed_model: Object.freeze({
          registry_key: modelKey,
          identity: DEPLOYED_IDENTITY,
          workflow_id: transport.model_workflow_id || null,
          bundle_sha256: transport.bundle_sha256 || null
        }),
        request: Object.freeze({
          dates: transport.request ? transport.request.dates.slice() : [],
          models: transport.request ? transport.request.models.slice() : [],
          tests: transport.request ? transport.request.tests.slice() : [],
          validation: transport.request ? transport.request.validation : null,
          claim: transport.request ? transport.request.claim : null,
          dataset_url: transport.request ? transport.request.dataset_url : null
        }),
        activation_managed: transport.activation ? transport.activation.managed === true : false,
        capture_sha256: sha256(stableStringify(transport))
      })
    : null;

  return Object.freeze({
    id: ID,
    identity: IDENTITY,
    version: VERSION,
    label: LABEL,
    role: "fixture",
    kind: "fixture",
    fixtures: true,
    source: SOURCE,
    score_field: "raw_score",
    score_basis: "raw_score (the deployed fixture's own constant)",
    minimumInputs: 1,
    inputKeys: INPUT_KEYS.slice(),
    input_contract: INPUT_CONTRACT,
    dataset_contract: DATASET_CONTRACT,
    transport_contract: transportContract,
    evaluate
  });
}

module.exports = {
  ID,
  VERSION,
  IDENTITY,
  LABEL,
  SOURCE,
  BACKTEST,
  MODEL_KEY,
  DEPLOYED_IDENTITY,
  INPUT_KEYS,
  INPUT_CONTRACT,
  DATASET_CONTRACT,
  verifyAnswers,
  createAdapter
};
