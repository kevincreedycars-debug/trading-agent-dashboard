"use strict";

/**
 * The controller-to-n8n transport's tests (research only).
 *
 * This file makes no network call. It drives the transport against a recorder that answers with the *committed*
 * capture of the one controlled call the probe made (`engine-controller-integration-*.json`), so the contract, the
 * activation/deactivation order, the identity checks and the engine binding are all exercised on the real bytes
 * without opening a webhook again. The live proof itself is the capture's own metadata: parent execution, child
 * execution, the child's stopped-at instant, and `activation.after: false`.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const client = require("../lib/layer1_engine/n8n_layer1_client");
const fixtureAdapter = require("../lib/layer1_engine/n8n_fixture_adapter");
const probe = require("../scripts/run_engine_n8n_probe");

const ROOT = path.resolve(__dirname, "..", "..");
const EVIDENCE = path.join(ROOT, "data", "usd-layer1-backtester", "n8n");
const captureFile = fs
  .readdirSync(EVIDENCE)
  .filter((name) => /^engine-controller-integration-.*\.json$/.test(name))
  .sort()
  .pop();
const capture = captureFile ? JSON.parse(fs.readFileSync(path.join(EVIDENCE, captureFile), "utf8")) : null;
const dataset = JSON.parse(
  fs.readFileSync(path.join(ROOT, probe.DATASET), "utf8").replace(/^\uFEFF/, "")
);

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

test("the webhook request is the documented contract, and a candidate claim never opens it", () => {
  const body = client.buildRequestBody({
    dates: ["2024-01-10"],
    models: ["fixture_constant"],
    tests: ["four_markets"],
    validation: "structural",
    claim: "proxy",
    datasetUrl: "https://example.test/run-v1.json"
  });
  assert.deepEqual(body, {
    dates: ["2024-01-10"],
    models: ["fixture_constant"],
    validation: "structural",
    tests: ["four_markets"],
    claim: "proxy",
    dataset_url: "https://example.test/run-v1.json"
  });

  assert.throws(
    () => client.buildRequestBody({ dates: ["2024-01-10"], claim: "candidate" }),
    (error) => error instanceof client.N8nRefused && error.code === "claim_refused"
  );
  assert.throws(
    () => client.buildRequestBody({ dates: ["2024-13-01"] }),
    (error) => error instanceof client.N8nRefused && error.code === "request_refused"
  );
  assert.throws(
    () => client.buildRequestBody({ dates: ["2024-01-10"], models: ["current"] }),
    (error) => error instanceof client.N8nRefused && error.code === "request_refused"
  );
});

test("the committed capture is a real paired-controller execution, and its webhook was closed again", () => {
  assert.ok(capture, "the integration capture is committed");
  assert.equal(capture.http_status, 200);
  assert.equal(capture.contract.parent_workflow_id, client.PARENT_WORKFLOW_ID);
  assert.equal(capture.activation.managed, true);
  assert.equal(capture.activation.after, false);
  assert.equal(capture.request.claim, "proxy");
  const [record] = Array.isArray(capture.response) ? capture.response : [capture.response];
  assert.equal(record.schema_version, client.EXECUTION_SCHEMA);
  assert.equal(record.n8n.workflow_id, client.PARENT_WORKFLOW_ID);
  assert.ok(record.n8n.execution_id);
  assert.equal(record.models.fixture_constant.identity, fixtureAdapter.DEPLOYED_IDENTITY);
  assert.ok(record.models.fixture_constant.execution_id);
  assert.equal(record.dataset.path, capture.request.dataset_url);
});

test("the transport activates, posts, reads the executions and deactivates - in that order", async () => {
  const calls = [];
  const parent = "9001";
  const child = "9002";
  const response = clone(capture.response);
  const [record] = Array.isArray(response) ? response : [response];
  record.n8n.execution_id = parent;
  record.models.fixture_constant.execution_id = child;
  record.n8n.execution_url = `https://silver17.app.n8n.cloud/execution/${parent}`;
  record.models.fixture_constant.execution_url = `https://silver17.app.n8n.cloud/execution/${child}`;
  const timing = {
    [parent]: { workflowId: client.PARENT_WORKFLOW_ID, status: "success", startedAt: "2026-12-10T10:00:00.000Z", stoppedAt: "2026-12-10T10:00:03.000Z" },
    [child]: { workflowId: record.models.fixture_constant.workflow_id, status: "success", startedAt: "2026-12-10T10:00:01.000Z", stoppedAt: "2026-12-10T10:00:02.000Z" }
  };
  const request = async (call) => {
    calls.push(call);
    if (call.url.endsWith("/activate")) return { status: 200, text: JSON.stringify({ id: client.PARENT_WORKFLOW_ID, active: true }) };
    if (call.url.endsWith("/deactivate")) return { status: 200, text: JSON.stringify({ id: client.PARENT_WORKFLOW_ID, active: false }) };
    if (call.url.includes("/webhook/")) return { status: 200, text: JSON.stringify(response) };
    const id = (call.url.match(/executions\/(\d+)/) || [])[1];
    if (id) return { status: 200, text: JSON.stringify(Object.assign({ id }, timing[id])) };
    return { status: 404, text: "{}" };
  };
  const result = await client.controlledCall({
    baseUrl: "https://example.test",
    token: "test-token",
    apiKey: "test-key",
    dates: ["2024-01-10"],
    models: ["fixture_constant"],
    datasetUrl: capture.request.dataset_url,
    request,
    settleMs: 0
  });
  assert.deepEqual(
    calls.map((call) => call.method + " " + new global.URL(call.url).pathname),
    [
      "POST /api/v1/workflows/" + client.PARENT_WORKFLOW_ID + "/activate",
      "POST /webhook/" + client.WEBHOOK_PATH,
      "GET /api/v1/executions/" + parent,
      "GET /api/v1/executions/" + child,
      "POST /api/v1/workflows/" + client.PARENT_WORKFLOW_ID + "/deactivate"
    ]
  );
  const post = calls.find((call) => call.url.includes("/webhook/"));
  assert.equal(post.headers[client.HEADER_NAME], "test-token");
  assert.deepEqual(post.body, result.request);
  assert.equal(result.http_status, 200);
  assert.equal(result.activation.after, false);
  assert.equal(result.executions[child].stopped_at_utc, "2026-12-10T10:00:02.000Z");
});

test("a failed webhook still deactivates the workflow", async () => {
  const calls = [];
  const request = async (call) => {
    calls.push(call);
    if (call.url.endsWith("/activate")) return { status: 200, text: JSON.stringify({ id: client.PARENT_WORKFLOW_ID, active: true }) };
    if (call.url.endsWith("/deactivate")) return { status: 200, text: JSON.stringify({ id: client.PARENT_WORKFLOW_ID, active: false }) };
    return { status: 500, text: "boom" };
  };
  await assert.rejects(
    client.controlledCall({
      baseUrl: "https://example.test",
      token: "test-token",
      apiKey: "test-key",
      dates: ["2024-01-10"],
      datasetUrl: capture.request.dataset_url,
      request,
      settleMs: 0
    }),
    (error) => error instanceof client.N8nRefused && error.code === "webhook_refused"
  );
  assert.deepEqual(calls.map((call) => new global.URL(call.url).pathname), [
    "/api/v1/workflows/" + client.PARENT_WORKFLOW_ID + "/activate",
    "/webhook/" + client.WEBHOOK_PATH,
    "/api/v1/workflows/" + client.PARENT_WORKFLOW_ID + "/deactivate"
  ]);
});

test("an answer whose model, version, date, panel or schema disagrees with the request is refused", () => {
  const request = capture.request;
  const base = clone(capture.response);
  const parse = () => client.decisionsFromResponse(base, { modelKey: "fixture_constant", request, executions: capture.executions });
  const clean = parse();
  const decision = clean.byDate["2024-01-10"];
  assert.equal(decision.model_identity, fixtureAdapter.DEPLOYED_IDENTITY);
  assert.equal(decision.model_version, fixtureAdapter.DEPLOYED_IDENTITY);
  assert.equal(decision.workflow_id, "kaWqy2iYIz8UzPRS");
  assert.ok(decision.parent_execution_id);
  assert.ok(decision.execution_id);
  assert.equal(decision.decision_at_basis, "child_execution_stopped_at");
  assert.ok(decision.decision_at_utc);
  assert.equal(decision.bundle_sha256.length, 64);
  assert.equal(decision.validation.cutoff_at_utc, "2024-01-10T05:00:00.000Z");
  assert.equal(decision.input_identity.length, 64);

  const tamper = (mutate, code) => {
    const copy = clone(capture.response);
    mutate(Array.isArray(copy) ? copy[0] : copy);
    assert.throws(
      () => client.decisionsFromResponse(copy, { modelKey: "fixture_constant", request }),
      (error) => error instanceof client.N8nRefused && error.code === code
    );
  };
  tamper((record) => { record.models.fixture_constant.identity = "usd-layer1-challenger-v0"; }, "identity_mismatch");
  tamper((record) => { record.models.fixture_constant.decision.model_version = "v9"; }, "identity_mismatch");
  tamper((record) => { record.dataset.path = "https://example.test/other.json"; }, "decision_unbound");
  tamper((record) => { record.schema_version = "usd-l1-n8n-cloud-execution-v0"; }, "decision_unbound");
  tamper((record) => { record.date = "2024-01-11"; }, "date_missing");
  assert.throws(
    () => client.decisionsFromResponse(capture.response, { modelKey: "challenger", request }),
    (error) => error instanceof client.N8nRefused && error.code === "decision_unbound"
  );
});

test("the answers are bound to the engine's sessions, not merely to a date", () => {
  const { byDate } = client.decisionsFromResponse(capture.response, {
    modelKey: fixtureAdapter.MODEL_KEY,
    request: capture.request,
    executions: capture.executions
  });
  const accepted = fixtureAdapter.verifyAnswers({ answers: byDate, dataset });
  assert.deepEqual(accepted.dates, ["2024-01-10"]);

  const wrongCutoff = clone(dataset);
  wrongCutoff.sessions[0].cutoff_at_utc = "2024-01-10T04:00:00.000Z";
  assert.throws(
    () => fixtureAdapter.verifyAnswers({ answers: byDate, dataset: wrongCutoff }),
    (error) => error instanceof client.N8nRefused && error.code === "answers_unbound"
  );

  const blocked = clone(byDate);
  blocked["2024-01-10"].status = "blocked";
  blocked["2024-01-10"].call.reason = "blocked by the gate";
  assert.throws(
    () => fixtureAdapter.verifyAnswers({ answers: blocked, dataset }),
    (error) => error instanceof client.N8nRefused && error.code === "answers_unbound"
  );
});

test("the engine records the deployed identity, the executions and the decision instant", () => {
  const saveDir = fs.mkdtempSync(path.join(os.tmpdir(), "engine-n8n-test-"));
  const bound = probe.bindRun({
    capture,
    dataset,
    datasetPath: probe.DATASET,
    saveDir
  });
  assert.equal(bound.ok, true);
  assert.equal(bound.run.state, "completed");
  assert.equal(bound.adapter.id, fixtureAdapter.ID);
  assert.equal(bound.adapter.model_identity, fixtureAdapter.DEPLOYED_IDENTITY);
  assert.equal(bound.adapter.model_workflow_id, "kaWqy2iYIz8UzPRS");
  assert.equal(bound.run.model, fixtureAdapter.ID);
  assert.equal(bound.run.transport.kind, "n8n-webhook");
  assert.equal(bound.run.transport.parent_workflow_id, client.PARENT_WORKFLOW_ID);
  assert.equal(bound.run.transport.deployed_model.identity, fixtureAdapter.DEPLOYED_IDENTITY);
  assert.equal(bound.run.transport.deployed_model.bundle_sha256, bound.decision.bundle_sha256);
  assert.equal(bound.run.transport.capture_sha256.length, 64);
  assert.equal(bound.decision.call_model, fixtureAdapter.DEPLOYED_IDENTITY);
  assert.equal(bound.decision.call_version, fixtureAdapter.DEPLOYED_IDENTITY);
  assert.equal(bound.decision.decision_at_basis, "child_execution_stopped_at");
  assert.ok(bound.parent_execution.execution_id);
  assert.ok(bound.child_execution.execution_id);
  assert.notEqual(bound.parent_execution.execution_id, bound.child_execution.execution_id);
  assert.ok(bound.decision.decision_at_utc);
  assert.equal(bound.run.results.EURUSD, "miss");
  assert.equal(bound.reopen.identity_reproduces, true);
  assert.equal(bound.reopen.dataset_digest_matches, true);
  assert.equal(bound.reopen.complete, true);
  // The record was saved into the temp run directory, not a committed one.
  assert.ok(bound.run.saved.startsWith(saveDir));
  assert.deepEqual(fs.readdirSync(saveDir), [`${bound.run.run_id}.json`]);
  // The identity carries the root-relative dataset path, so the same capture gives the same run id in another
  // checkout; an absolute path would make the id a fact about the machine.
  const saved = JSON.parse(fs.readFileSync(bound.run.saved, "utf8"));
  assert.equal(saved.identity.dataset.path, probe.DATASET);
  assert.equal(path.isAbsolute(saved.identity.dataset.path), false);
});

test("a candidate claim is refused at both ends, before a webhook opens and before a record exists", () => {
  const saveDir = fs.mkdtempSync(path.join(os.tmpdir(), "engine-n8n-claim-"));
  const report = probe.candidateRefusal({
    dataset,
    datasetPath: probe.DATASET,
    saveDir,
    capture
  });
  assert.equal(report.ok, true);
  const transport = report.attempts.find((attempt) => attempt.stage === "transport");
  const engine = report.attempts.find((attempt) => attempt.stage === "engine");
  assert.equal(transport.refused, true);
  assert.equal(transport.code, "claim_refused");
  assert.equal(engine.refused, true);
  assert.equal(engine.code, "run_refused");
  assert.ok(engine.problems[0].includes("proxy measurements only"));
  assert.deepEqual(fs.readdirSync(saveDir), []);
});
