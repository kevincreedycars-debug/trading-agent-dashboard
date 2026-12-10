"use strict";

/**
 * The controller's transport to the deployed USD Layer 1 n8n workflow (research only).
 *
 * The controller and the n8n workflow already spoke to each other in this repository - `run_usd_l1_n8n_sweep.js`
 * posts to `POST /webhook/usd-l1-paired-controller` with the `X-USD-L1-Token` header and reads a list of paired
 * records back. What was missing is the other end of that wire: an engine adapter that can *consume* such a
 * record, so a run's decisions are the workflow's decisions rather than a fixture's. This file is that seam.
 *
 * Three identities are kept apart instead of being flattened into one string:
 *
 *   - the **engine adapter** (`n8n_fixture_adapter.js`), which is what `run_store.buildIdentity` binds and what a
 *     saved record's `identity.model` names;
 *   - the **deployed model**, which is the child workflow's own identity (`identity`, `decision.model`,
 *     `decision.model_version`) and is copied onto each decision's call;
 *   - the **execution**, which is the parent and child execution ids plus their start/stop instants, kept per
 *     morning in `call.transport` so a reader can open the run rather than trust the claim.
 *
 * The input side is identified by the panel the workflow fetched (`dataset.path`, `schema_version`, `run_version`)
 * and by the declared/present/missing input counts and cutoff the decision carries. The workflow does not echo the
 * input *values*, so this file states that limit rather than pretending to compare them: the engine's own dataset
 * digest covers its values, and the date + cutoff + declared keys are the join between the two.
 *
 * Nothing here collects a value, writes a feed, places an order or publishes a result. The only network calls are
 * the controlled webhook request and the execution read-back that names its timing; both are bounded and both are
 * made only when a caller supplies credentials.
 */

const crypto = require("node:crypto");
const http = require("node:http");
const https = require("node:https");

const modelRegistry = require("../usd_layer1_backtester/model_registry");

const TRANSPORT_VERSION = "layer1-n8n-controller-transport-v1";
const CONTRACT_VERSION = "usd-l1-paired-controller-webhook-v1";
const EXECUTION_SCHEMA = "usd-l1-n8n-cloud-execution-v2";
const EXECUTION_SCHEMAS = Object.freeze(["usd-l1-n8n-cloud-execution-v1", EXECUTION_SCHEMA]);
const TECHNICAL_FAILURE_SCHEMA = "usd-l1-n8n-technical-failure-v1";
const HEADER_NAME = "X-USD-L1-Token";
const WEBHOOK_PATH = "usd-l1-paired-controller";
const PARENT_WORKFLOW_ID = "89uk5JnPbWPL5lGD";
const INSTANCE_URL = "https://silver17.app.n8n.cloud";
const DEFAULT_DATASET_URL =
  "https://raw.githubusercontent.com/kevincreedycars-debug/trading-agent-dashboard/main/data/usd-layer1-backtester/run-v1.json";
const MAX_DATES = 40;
const ALLOWED_STATUS = Object.freeze(["allowed", "blocked", "abstained"]);
const ALLOWED_DIRECTIONS = Object.freeze(["BULLISH", "BEARISH", "NO_CALL"]);

/** A refusal to speak to the workflow, or an answer that cannot be bound to the request. */
class N8nRefused extends Error {
  constructor(problems, { code = "n8n_refused", stage = "transport", detail = null } = {}) {
    const list = (Array.isArray(problems) ? problems : [problems]).filter(Boolean);
    super(`n8n transport refused: ${list[0] || "no reason given"}`);
    this.name = "N8nRefused";
    this.code = code;
    this.stage = stage;
    this.problems = list;
    this.detail = detail;
  }
}

function sha256(value) {
  return crypto.createHash("sha256").update(String(value), "utf8").digest("hex");
}

function stableStringify(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((entry) => stableStringify(entry)).join(",")}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
}

function isIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return false;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

function isStamped(value) {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

/**
 * The webhook body.
 *
 * It is the body `run_usd_l1_n8n_sweep.js` already sends, plus the one field the parent reads and the sweep never
 * set: `claim`. The parent defaults an absent claim to `proxy` and refuses anything else before a child runs, so
 * sending the claim explicitly makes the refusal local and testable rather than a remote surprise.
 */
function buildRequestBody({
  dates,
  models = ["fixture_constant"],
  validation = "structural",
  tests = ["four_markets"],
  claim = "proxy",
  datasetUrl = DEFAULT_DATASET_URL
} = {}) {
  const cleaned = (Array.isArray(dates) ? dates : [dates]).map((date) => String(date).trim()).filter(Boolean);
  const problems = [];
  if (cleaned.length === 0) problems.push("a controlled request needs at least one morning");
  if (cleaned.length > MAX_DATES) problems.push(`a controlled request carries at most ${MAX_DATES} mornings`);
  const unknownDates = cleaned.filter((date) => !isIsoDate(date));
  if (unknownDates.length > 0) problems.push(`not a real calendar day: ${unknownDates.join(", ")}`);
  const normalisedClaim = claim === undefined || claim === null ? "proxy" : String(claim).trim().toLowerCase();
  if (normalisedClaim !== "proxy") {
    problems.push(
      `the workflow may only make the proxy claim; claim ${JSON.stringify(String(claim))} is refused here, before a ` +
        "webhook is opened, because the candidate's approved rule evidence is not part of the Cloud runtime"
    );
  }
  if (validation !== "structural" && validation !== "receipted") {
    problems.push(`validation must be structural or receipted, received ${JSON.stringify(validation)}`);
  }
  const selection = modelRegistry.resolveSelection(models);
  if (selection.some((entry) => !entry.cloud)) {
    problems.push("every selected model must be available in the n8n Cloud runtime");
  }
  const url = String(datasetUrl || "");
  if (!/^https:\/\//.test(url)) problems.push("dataset_url must be an https URL");
  if (problems.length > 0) {
    throw new N8nRefused(problems, {
      code: normalisedClaim !== "proxy" ? "claim_refused" : "request_refused",
      stage: "request"
    });
  }
  return {
    dates: Array.from(new Set(cleaned)).sort(),
    models: selection.map((entry) => entry.key),
    validation,
    tests: Array.isArray(tests) ? tests.slice() : String(tests).split(",").map((entry) => entry.trim()).filter(Boolean),
    claim: normalisedClaim,
    dataset_url: url
  };
}

function requestJson({ method, url, headers, body = null, timeoutMs = 240000, request = null } = {}) {
  if (typeof request === "function") {
    return Promise.resolve(request({ method, url, headers, body, timeoutMs }));
  }
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const client = target.protocol === "https:" ? https : http;
    const payload = body === null ? null : JSON.stringify(body);
    const outbound = client.request(
      {
        protocol: target.protocol,
        hostname: target.hostname,
        port: target.port || undefined,
        path: `${target.pathname}${target.search}`,
        method,
        headers: Object.assign(
          { Accept: "application/json" },
          payload ? { "content-type": "application/json", "content-length": Buffer.byteLength(payload) } : {},
          headers || {}
        )
      },
      (response) => {
        const chunks = [];
        response.on("data", (chunk) => chunks.push(chunk));
        response.on("end", () =>
          resolve({ status: response.statusCode || 0, text: Buffer.concat(chunks).toString("utf8") })
        );
      }
    );
    outbound.setTimeout(timeoutMs, () => outbound.destroy(new Error(`request timed out after ${timeoutMs} ms`)));
    outbound.on("error", reject);
    if (payload) outbound.write(payload);
    outbound.end();
  });
}

function parseJson(text, what) {
  try {
    return JSON.parse(String(text));
  } catch (error) {
    throw new N8nRefused([`${what} did not return JSON: ${error.message}`], {
      code: "response_unreadable",
      stage: "response"
    });
  }
}

function recordsOf(parsed) {
  const items = Array.isArray(parsed) ? parsed : [parsed];
  const records = [];
  const failures = [];
  for (const item of items) {
    if (!item || typeof item !== "object") {
      failures.push({ reason: "the response item is not an object" });
      continue;
    }
    if (item.schema_version === TECHNICAL_FAILURE_SCHEMA) {
      failures.push({
        date: item.date || null,
        missing: Array.isArray(item.missing) ? item.missing.slice() : [],
        execution_id: item.n8n && item.n8n.execution_id ? String(item.n8n.execution_id) : null,
        reason: "the controller reported a missing child answer"
      });
      continue;
    }
    records.push(item);
  }
  return { records, failures };
}

/**
 * One decision, bound to the request that asked for it.
 *
 * Every identity check here is a refusal rather than a warning: a record whose model, version, date, mode or panel
 * disagrees with the request is not a decision for this morning, and returning it under this morning's name is the
 * one failure a transport must not have.
 */
function normaliseDecision(record, { modelKey, request, executions = null } = {}) {
  const problems = [];
  if (!record || typeof record !== "object") {
    throw new N8nRefused(["the workflow returned no record"], { code: "record_missing", stage: "response" });
  }
  if (!EXECUTION_SCHEMAS.includes(record.schema_version)) {
    problems.push(
      `the record schema is ${JSON.stringify(record.schema_version)}, expected one of ${EXECUTION_SCHEMAS.join(", ")}`
    );
  }
  if (!isIsoDate(record.date) || !request.dates.includes(record.date)) {
    problems.push(`the record is for ${JSON.stringify(record.date)}, which is not one of the requested mornings`);
  }
  if (record.validation_mode !== request.validation) {
    problems.push(
      `the record was produced under validation ${JSON.stringify(record.validation_mode)}, not ${request.validation}`
    );
  }
  if (!record.n8n || !record.n8n.execution_id || String(record.n8n.workflow_id || "") !== PARENT_WORKFLOW_ID) {
    problems.push("the record names no parent execution, or names a parent workflow that is not the paired controller");
  }
  if (!record.dataset || String(record.dataset.path || "") !== request.dataset_url) {
    problems.push(
      `the record names dataset ${JSON.stringify(record.dataset && record.dataset.path)}, not the requested ` +
        `${request.dataset_url}; the input identity would not be this run's`
    );
  }
  const model = record.models && record.models[modelKey];
  if (!model) {
    problems.push(`the record carries no decision for the selected model ${JSON.stringify(modelKey)}`);
  }
  if (problems.length > 0) {
    throw new N8nRefused(problems, {
      code: "decision_unbound",
      stage: "response",
      detail: { date: record.date || null }
    });
  }

  const decision = model.decision || {};
  const call = decision.call || {};
  const deployedVersion = decision.model_version || model.model_version || null;
  if (!model.identity) problems.push("the model record carries no deployed identity");
  if (!model.workflow_id) problems.push("the model record carries no child workflow id");
  if (!model.execution_id) problems.push("the model record carries no child execution id");
  if (!deployedVersion) problems.push("the decision carries no model_version");
  if (model.identity && deployedVersion && String(model.identity) !== String(deployedVersion)) {
    problems.push(
      `the child workflow reports identity ${model.identity} but its decision says ${deployedVersion}; the ` +
        "model and its version may not disagree"
    );
  }
  if (call.model && model.identity && String(call.model) !== String(model.identity)) {
    problems.push(`the call names model ${call.model}, the child record names ${model.identity}`);
  }
  if (call.version && deployedVersion && String(call.version) !== String(deployedVersion)) {
    problems.push(`the call names version ${call.version}, the decision names ${deployedVersion}`);
  }
  if (!ALLOWED_STATUS.includes(decision.status)) {
    problems.push(`the decision status ${JSON.stringify(decision.status)} is not one of ${ALLOWED_STATUS.join(", ")}`);
  }
  if (!ALLOWED_DIRECTIONS.includes(call.direction)) {
    problems.push(`the call direction ${JSON.stringify(call.direction)} is not one of ${ALLOWED_DIRECTIONS.join(", ")}`);
  }
  const validation = decision.validation || {};
  if (validation.mode && validation.mode !== request.validation) {
    problems.push(`the decision reports validation ${validation.mode}, not ${request.validation}`);
  }
  if (!isStamped(validation.cutoff_at_utc)) {
    problems.push("the decision carries no parseable cutoff_at_utc, so its decision time is not identified");
  }
  if (problems.length > 0) {
    throw new N8nRefused(problems, { code: "identity_mismatch", stage: "response", detail: { date: record.date } });
  }

  const timing = (executions && executions[String(model.execution_id)]) || null;
  const workflowIdentity = record.identity && typeof record.identity === "object" ? record.identity : null;
  const bundleSha256 =
    workflowIdentity && workflowIdentity.code && workflowIdentity.code.bundle_sha256
      ? String(workflowIdentity.code.bundle_sha256)
      : null;
  const input = {
    dataset: {
      path: record.dataset.path,
      schema_version: record.dataset.schema_version || null,
      run_version: record.dataset.run_version || null,
      generated_at: record.dataset.generated_at || null,
      sessions: record.dataset.sessions === undefined ? null : record.dataset.sessions
    },
    date: decision.date || record.date,
    cutoff_at_utc: validation.cutoff_at_utc,
    declared: validation.inputs ? validation.inputs.declared : null,
    present: validation.inputs ? validation.inputs.present : null,
    missing: validation.inputs ? validation.inputs.missing : null,
    missing_keys: validation.inputs && Array.isArray(validation.inputs.missing_keys) ? validation.inputs.missing_keys.slice() : []
  };
  return {
    schema_version: "layer1-n8n-decision-v1",
    date: record.date,
    model_key: modelKey,
    model_identity: String(model.identity),
    model_version: String(deployedVersion),
    model_label: decision.model_label || model.label || null,
    workflow_id: String(model.workflow_id),
    workflow_name: model.workflow_name || null,
    execution_id: String(model.execution_id),
    execution_url: model.execution_url || null,
    parent_execution_id: String(record.n8n.execution_id),
    parent_execution_url: record.n8n.execution_url || null,
    parent_workflow_id: String(record.n8n.workflow_id),
    workflow_identity: workflowIdentity,
    bundle_sha256: bundleSha256,
    response_generated_at_utc: record.generated_at || null,
    decision_at_utc: timing && timing.stopped_at_utc ? timing.stopped_at_utc : record.generated_at || null,
    decision_at_basis: timing && timing.stopped_at_utc ? "child_execution_stopped_at" : "record_generated_at",
    execution_timing: timing,
    status: decision.status,
    call: {
      direction: call.direction,
      direction_label: call.direction_label || call.direction,
      conviction: call.conviction === undefined ? null : call.conviction,
      raw_score: call.raw_score === undefined ? null : call.raw_score,
      usable_mechanisms: call.usable_mechanisms === undefined ? null : call.usable_mechanisms,
      missing_inputs: Array.isArray(call.missing_inputs) ? call.missing_inputs.slice() : [],
      reason: call.reason || null,
      model: String(model.identity),
      version: String(deployedVersion)
    },
    results: decision.results || null,
    outcomes: decision.outcomes || null,
    validation: {
      mode: validation.mode || request.validation,
      accepted: validation.accepted === true,
      reasons: Array.isArray(validation.reasons) ? validation.reasons.slice() : [],
      warnings: Array.isArray(validation.warnings) ? validation.warnings.slice() : [],
      cutoff_at_utc: validation.cutoff_at_utc,
      inputs: input
    },
    input_identity: sha256(
      stableStringify({
        dataset: input.dataset,
        date: input.date,
        cutoff_at_utc: input.cutoff_at_utc,
        declared: input.declared,
        present: input.present,
        missing: input.missing,
        missing_keys: input.missing_keys
      })
    ),
    input_identity_basis:
      "panel url + schema + run version + morning date + cutoff + declared/present/missing input counts; the workflow " +
      "does not echo the input values, so the engine's dataset digest covers those and this digest covers the join"
  };
}

/** The decisions a response carries, keyed by date, for one model. */
function decisionsFromResponse(parsed, { modelKey, request, executions = null } = {}) {
  const { records, failures } = recordsOf(parsed);
  if (failures.length > 0) {
    throw new N8nRefused(
      failures.map((failure) => `technical failure for ${failure.date || "an unnamed morning"}: ${failure.reason}`),
      { code: "technical_failure", stage: "response", detail: { failures } }
    );
  }
  const requested = new Set(request.dates);
  const found = new Map();
  for (const record of records) {
    if (!record || !requested.has(record.date)) continue;
    found.set(record.date, normaliseDecision(record, { modelKey, request, executions }));
  }
  const missing = request.dates.filter((date) => !found.has(date));
  if (missing.length > 0) {
    throw new N8nRefused([`the workflow returned no record for ${missing.join(", ")}`], {
      code: "date_missing",
      stage: "response",
      detail: { missing }
    });
  }
  return { byDate: Object.fromEntries(found), decisions: Array.from(found.values()) };
}

/** The execution read-back: start/stop instants for the parent and its children. */
async function readExecutions({ baseUrl, apiKey, ids, request = null, timeoutMs = 30000 } = {}) {
  const timings = {};
  const problems = [];
  for (const id of Array.from(new Set((ids || []).filter(Boolean).map(String)))) {
    const url = `${String(baseUrl).replace(/\/+$/, "")}/api/v1/executions/${id}?includeData=false`;
    const response = await requestJson({
      method: "GET",
      url,
      headers: { "X-N8N-API-KEY": apiKey },
      timeoutMs,
      request
    });
    if (response.status !== 200) {
      problems.push(`execution ${id} read back HTTP ${response.status}`);
      continue;
    }
    const parsed = parseJson(response.text, `execution ${id}`);
    timings[id] = {
      execution_id: String(id),
      workflow_id: parsed.workflowId || null,
      status: parsed.status || null,
      started_at_utc: parsed.startedAt || null,
      stopped_at_utc: parsed.stoppedAt || null,
      mode: parsed.mode || null
    };
  }
  return { timings, problems };
}

async function setActive({ baseUrl, apiKey, workflowId = PARENT_WORKFLOW_ID, active, request = null } = {}) {
  const url = `${String(baseUrl).replace(/\/+$/, "")}/api/v1/workflows/${workflowId}/${active ? "activate" : "deactivate"}`;
  const response = await requestJson({
    method: "POST",
    url,
    headers: { "X-N8N-API-KEY": apiKey, "content-type": "application/json" },
    body: {},
    timeoutMs: 30000,
    request
  });
  if (response.status < 200 || response.status >= 300) {
    throw new N8nRefused([`${active ? "activation" : "deactivation"} returned HTTP ${response.status}`], {
      code: "activation_refused",
      stage: "activation"
    });
  }
  const parsed = parseJson(response.text, "the activation response");
  return { active: parsed.active === true, workflow_id: parsed.id || workflowId };
}

/**
 * One controlled call: open the webhook, post the bounded request, read the executions, close the webhook.
 *
 * The webhook is closed in `finally`, including when the request or the read-back throws. A caller that does not
 * pass an API key can still make the call against an already-active webhook, but then this function records that it
 * did not manage the activation rather than implying it did.
 */
async function controlledCall({
  baseUrl = INSTANCE_URL,
  token,
  apiKey = null,
  dates,
  models = ["fixture_constant"],
  tests = ["four_markets"],
  validation = "structural",
  claim = "proxy",
  datasetUrl = DEFAULT_DATASET_URL,
  timeoutMs = 240000,
  request = null,
  activate = true,
  settleMs = 1500
} = {}) {
  if (!token) throw new N8nRefused(["no webhook token was supplied"], { code: "credential_missing", stage: "credentials" });
  const body = buildRequestBody({ dates, models, validation, tests, claim, datasetUrl });
  const webhookUrl = `${String(baseUrl).replace(/\/+$/, "")}/webhook/${WEBHOOK_PATH}`;
  const capture = {
    schema_version: TRANSPORT_VERSION,
    contract: {
      version: CONTRACT_VERSION,
      header: HEADER_NAME,
      webhook_path: WEBHOOK_PATH,
      parent_workflow_id: PARENT_WORKFLOW_ID,
      method: "POST"
    },
    instance: String(baseUrl).replace(/\/+$/, ""),
    captured_at_utc: new Date().toISOString(),
    request: body,
    activation: { managed: false, before: null, after: null },
    response: null,
    http_status: null,
    executions: {}
  };
  let opened = false;
  try {
    if (apiKey && activate) {
      const before = await setActive({ baseUrl, apiKey, active: true, request });
      capture.activation = { managed: true, before: false, after: before.active };
      opened = true;
      // n8n registers a production webhook a moment after the activation call returns. A 404 in that window is the
      // registration not being visible yet, so the probe waits and retries rather than reporting a missing workflow.
      await new Promise((resolve) => setTimeout(resolve, settleMs));
    }
    let response = null;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      response = await requestJson({
        method: "POST",
        url: webhookUrl,
        headers: { [HEADER_NAME]: token, "content-type": "application/json" },
        body,
        timeoutMs,
        request
      });
      if (response.status !== 404 || !opened || attempt === 3) break;
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
    capture.http_status = response.status;
    if (response.status < 200 || response.status >= 300) {
      throw new N8nRefused([`webhook returned HTTP ${response.status}: ${String(response.text).slice(0, 300)}`], {
        code: "webhook_refused",
        stage: "webhook"
      });
    }
    const parsed = parseJson(response.text, "the webhook");
    const { records } = recordsOf(parsed);
    const parentIds = records.map((record) => record && record.n8n && record.n8n.execution_id).filter(Boolean);
    const childIds = [];
    for (const record of records) {
      for (const model of Object.values((record && record.models) || {})) {
        if (model && model.execution_id) childIds.push(model.execution_id);
      }
    }
    if (apiKey && parentIds.length + childIds.length > 0) {
      const read = await readExecutions({ baseUrl, apiKey, ids: parentIds.concat(childIds), request });
      capture.executions = read.timings;
      if (read.problems.length > 0) capture.execution_problems = read.problems;
    }
    capture.response = parsed;
    return capture;
  } finally {
    if (opened) {
      try {
        const after = await setActive({ baseUrl, apiKey, active: false, request });
        capture.activation.after = after.active;
      } catch (error) {
        capture.activation.deactivation_error = error.message;
      }
    }
  }
}

module.exports = {
  TRANSPORT_VERSION,
  CONTRACT_VERSION,
  EXECUTION_SCHEMA,
  EXECUTION_SCHEMAS,
  TECHNICAL_FAILURE_SCHEMA,
  HEADER_NAME,
  WEBHOOK_PATH,
  PARENT_WORKFLOW_ID,
  INSTANCE_URL,
  DEFAULT_DATASET_URL,
  MAX_DATES,
  N8nRefused,
  sha256,
  stableStringify,
  buildRequestBody,
  requestJson,
  recordsOf,
  normaliseDecision,
  decisionsFromResponse,
  readExecutions,
  setActive,
  controlledCall
};


