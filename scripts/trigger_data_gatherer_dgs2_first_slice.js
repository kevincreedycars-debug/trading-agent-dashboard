#!/usr/bin/env node
'use strict';

// Operator-side trigger for the authenticated on-demand DGS2 first-slice webhook.
//
//   node scripts/trigger_data_gatherer_dgs2_first_slice.js --dry-run
//   node scripts/trigger_data_gatherer_dgs2_first_slice.js --label first-webhook-run
//   node scripts/trigger_data_gatherer_dgs2_first_slice.js --label replay-after-write
//
// n8n's public API cannot start a workflow, so the execution is started the way the deployed route
// starts it: one POST to /webhook/data-gatherer-dgs2-first-slice with the header-auth credential's
// token. The workflow is on demand: it has no schedule, and an inactive workflow answers 404 and
// writes nothing, so this script reads the workflow's live `active` flag first and refuses to call
// when the route cannot answer.
//
// Everything written here is safe to commit: the workflow id, the webhook path, the n8n execution id,
// timestamps and the receipt counts. The header token and the API key are read from the encrypted
// local CLIXML store, never printed, never echoed into the evidence file and never written to the
// repository.
//
// The response is the Slice receipt node's output (`responseMode: lastNode`), so the ids and counts
// in the evidence file are the ones n8n and Postgres produced, not ones this script invented. The
// execution is also read back from the executions API, which is what makes the attempt attributable
// even when the HTTP call itself failed; a refused attempt additionally records the node that refused
// it and what it said, read from the execution itself.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const runner = require('./run_data_gatherer_dgs2_first_slice');

const root = path.resolve(__dirname, '..');
const MANIFEST_FILE = path.join(root, 'automation/n8n/data-gatherer-dgs2-first-slice.manifest.json');
const WORKFLOW_FILE = path.join(root, 'automation/n8n/data-gatherer-dgs2-first-slice.workflow.json');
const EVIDENCE_FILE = path.join(root, 'automation/n8n/data-gatherer-dgs2-first-slice.executions.json');
const SCHEMA_VERSION = 'data-gatherer-dgs2-execution-evidence-v1';
// The header name the webhook credential was created with
// (scripts/bootstrap_data_gatherer_webhook_credential.ps1). A mismatch is a 403, not a silent pass.
const HEADER_NAME = 'X-DGS2-Token';
// The workflow's settings.executionTimeout is 300 s; a webhook response may legitimately take that
// long, so the caller waits longer than the workflow is allowed to run before calling it a failure.
const DEFAULT_TIMEOUT_MS = 330000;

function parseArgs(argv) {
  const args = {};
  for (let index = 2; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith('--')) throw new Error(`unexpected argument: ${token}`);
    const key = token.slice(2);
    if (['label', 'timeout', 'evidence'].includes(key)) {
      const next = argv[index + 1];
      if (!next || next.startsWith('--')) throw new Error(`--${key} needs a value`);
      index += 1;
      args[key] = next;
    } else {
      args[key] = true;
    }
  }
  return args;
}

function relative(file) {
  return path.relative(root, file).replace(/\\/g, '/');
}

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function readManifest() {
  return JSON.parse(fs.readFileSync(MANIFEST_FILE, 'utf8').replace(/^\uFEFF/, ''));
}

async function api(base, key, query) {
  const response = await fetch(`${base}/api/v1/${query}`, {
    headers: { 'X-N8N-API-KEY': key, Accept: 'application/json' }
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`GET ${query} -> ${response.status} ${text.slice(0, 200)}`);
  return JSON.parse(text);
}

// The executions list is the baseline: how many runs exist for this workflow before the call, and
// which ones. It is what separates "this execution is the one I just started" from "an older run".
async function executionsFor(base, key, workflowId) {
  const list = await api(base, key, `executions?workflowId=${encodeURIComponent(workflowId)}&includeData=false&limit=250`);
  const rows = Array.isArray(list.data) ? list.data.filter(entry => entry.workflowId === workflowId) : [];
  rows.sort((left, right) => String(right.startedAt).localeCompare(String(left.startedAt)));
  return rows;
}

async function postWebhook({ url, token, timeoutMs }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        [HEADER_NAME]: token
      },
      // The node ignores the body: the window and the six sessions are fixed in the plan node.
      body: '{}',
      signal: controller.signal
    });
    const text = await response.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { status: response.status, text, json };
  } finally {
    clearTimeout(timer);
  }
}

function readEvidence(file) {
  if (!fs.existsSync(file)) return { schema_version: SCHEMA_VERSION, updated_at: null, attempts: [] };
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  return { schema_version: SCHEMA_VERSION, ...parsed, attempts: Array.isArray(parsed.attempts) ? parsed.attempts : [] };
}

function writeEvidence(file, evidence) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(evidence, null, 2) + '\n');
  fs.renameSync(temp, file);
}

// A session is recorded as the decision it carries: the date, the cutoff it was judged at, the four
// independent status fields, the release instant and the package identity. The source value itself
// stays in the database - this file is published, the rights lane for public raw redistribution is
// unsettled (07_SOURCE_DECISION_SHEET.md), and the plan's read-back path already refuses to print a
// value. So the value is recorded as present or absent, never as a number.
const SESSION_FIELDS = [
  'session_date', 'cutoff_at_utc', 'source_status', 'source_observation_date',
  'source_release_at_utc', 'staleness_business_days', 'input_completeness', 'input_verification',
  'decision_status', 'label_availability', 'package_version', 'package_id', 'content_sha256'
];

function sessionSummary(session) {
  if (!session || typeof session !== 'object') return null;
  const kept = {};
  for (const field of SESSION_FIELDS) kept[field] = session[field] === undefined ? null : session[field];
  kept.value_present = session.source_value !== null && session.source_value !== undefined;
  return kept;
}

function receiptSummary(receipt) {
  if (!receipt || typeof receipt !== 'object') return null;
  const storage = receipt.storage && typeof receipt.storage === 'object' ? receipt.storage : {};
  const count = value => (value === undefined ? null : value);
  return {
    ok: receipt.ok === true,
    run_id: receipt.run_id || null,
    run_key: receipt.run_key || null,
    deployment_status: receipt.deployment_status || null,
    package_version: count(receipt.package_version),
    bundle_version: receipt.bundle_version || null,
    bundle_sha256: receipt.bundle_sha256 || null,
    realtime_end: receipt.realtime_end || null,
    vintage_columns: count(receipt.vintage_columns),
    initial_row_count: count(receipt.initial_row_count),
    released_in_window: count(receipt.released_in_window),
    status_counts: receipt.status_counts || null,
    sessions: Array.isArray(receipt.sessions) ? receipt.sessions.map(sessionSummary) : null,
    // Counts and decisions only. A source value never leaves the database through this script.
    storage: {
      observations_upserted: count(storage.observations_upserted),
      evidence_upserted: count(storage.evidence_upserted),
      packages_inserted: count(storage.packages_inserted),
      packages_skipped: count(storage.packages_skipped),
      packages_stored: count(storage.packages_stored),
      checkpoints_upserted: count(storage.checkpoints_upserted)
    },
    execution_id: receipt.workflow && receipt.workflow.execution_id ? String(receipt.workflow.execution_id) : null
  };
}

// The node-level refusal, read from the execution record. n8n's HTTP answer to a failed run is one
// line ("Error in workflow"); the node that stopped and what it said live in the execution's own data,
// which is the difference between an artefact a reader can check and one they have to reconstruct.
// An HTTP node wraps the interesting part: `message` is n8n's own wording ("Bad request - please check
// your parameters"), `messages[0]` is `"400 - {…}"` carrying the Postgres or ALFRED reply, and
// `description` is either that same text or a short form. All three are kept.
// Best effort: an execution that cannot be read leaves a note rather than failing the attempt.
function refusalText(error) {
  const messages = Array.isArray(error.messages) ? error.messages.filter(Boolean) : [];
  for (const message of messages) {
    const body = String(message).replace(/^\d{3}\s*-\s*/, '').trim();
    if (!body.startsWith('{')) continue;
    try {
      const parsed = JSON.parse(body);
      if (parsed && typeof parsed.message === 'string' && parsed.message) return parsed.message;
      if (parsed && typeof parsed.error_message === 'string' && parsed.error_message) return parsed.error_message;
    } catch {
      // Not JSON: the generic fallbacks below cover it.
    }
  }
  return null;
}

async function failureOf(base, key, executionId, fetchApi = api) {
  if (!executionId) return null;
  try {
    const detail = await fetchApi(base, key, `executions/${encodeURIComponent(executionId)}?includeData=true`);
    const resultData = (detail.data && detail.data.resultData) || {};
    const runData = resultData.runData || {};
    let failing = null;
    for (const name of Object.keys(runData)) {
      for (const run of runData[name] || []) {
        if (!run || !run.error) continue;
        const messages = Array.isArray(run.error.messages) ? run.error.messages.filter(Boolean) : [];
        failing = {
          node: name,
          error_name: run.error.name || null,
          error_message: String(refusalText(run.error) || run.error.message || run.error.description || '').slice(0, 500) || null,
          error_description: run.error.description ? String(run.error.description).slice(0, 500) : null,
          http_code: run.error.httpCode ? String(run.error.httpCode) : null,
          response: messages.length ? String(messages[0]).slice(0, 500) : null
        };
      }
    }
    if (!failing && resultData.lastNodeExecuted) {
      failing = { node: resultData.lastNodeExecuted, error_name: null, error_message: null, error_description: null, http_code: null, response: null };
    }
    return failing ? { execution_id: String(executionId), ...failing } : null;
  } catch (error) {
    return { execution_id: String(executionId), read_error: String(error.message || error).slice(0, 300) };
  }
}

async function main() {
  const args = parseArgs(process.argv);
  const manifest = readManifest();
  const workflowId = manifest.workflow.workflow_id;
  if (!manifest.webhook || !manifest.webhook.path) throw new Error('the manifest carries no webhook block');
  const evidenceFile = args.evidence ? path.resolve(root, args.evidence) : EVIDENCE_FILE;
  const base = runner.secret('N8N_BASE_URL').replace(/\/+$/, '');
  const webhookUrl = `${base}${manifest.webhook.url_path}`;

  if (args['dry-run']) {
    console.log(JSON.stringify({
      ok: true,
      dry_run: true,
      workflow_id: workflowId,
      webhook_path: manifest.webhook.path,
      request: `POST ${webhookUrl}`,
      header: `${HEADER_NAME}: <DGS2_WEBHOOK_TOKEN from the local store>`,
      manifest_sha256: sha256File(MANIFEST_FILE),
      workflow_file_sha256: sha256File(WORKFLOW_FILE),
      evidence_file: relative(evidenceFile)
    }, null, 2));
    return 0;
  }

  const apiKey = runner.secret('N8N_API_KEY');
  const token = runner.secret('DGS2_WEBHOOK_TOKEN');
  const before = await executionsFor(base, apiKey, workflowId);
  const live = await api(base, apiKey, `workflows/${encodeURIComponent(workflowId)}`);
  const label = args.label || `webhook-${new Date().toISOString().replace(/[:.]/g, '-')}`;

  const evidence = readEvidence(evidenceFile);
  evidence.updated_at = new Date().toISOString();
  evidence.workflow = {
    id: workflowId,
    name: manifest.workflow.name,
    file: manifest.workflow.file,
    trigger: manifest.workflow.trigger,
    webhook_path: manifest.webhook.path,
    webhook_credential_id: manifest.webhook.credential_id,
    header_name: HEADER_NAME,
    manifest_sha256: sha256File(MANIFEST_FILE),
    workflow_file_sha256: sha256File(WORKFLOW_FILE)
  };

  const attempt = {
    label,
    requested_at: new Date().toISOString(),
    request: { method: 'POST', url_path: manifest.webhook.url_path, header_name: HEADER_NAME },
    workflow_active_at_request: live.active === true,
    executions_before: before.length,
    previous_execution_ids: before.slice(0, 5).map(entry => String(entry.id)),
    http_status: null,
    ok: false,
    execution_id: null,
    execution: null,
    executions_after: null,
    receipt: null,
    error: null
  };

  // An inactive workflow registers no route: n8n answers 404 and nothing is written. Saying so here
  // keeps a 404 from being read as "the slice refused the source".
  if (live.active !== true) {
    attempt.error = 'the workflow is not active, so the webhook route is not registered and no run can happen; activation is a separate owner action';
    evidence.attempts.push(attempt);
    writeEvidence(evidenceFile, evidence);
    console.log(JSON.stringify({ ok: false, reason: attempt.error, workflow_id: workflowId, evidence_file: relative(evidenceFile) }, null, 2));
    return 1;
  }

  let response = null;
  try {
    response = await postWebhook({ url: webhookUrl, token, timeoutMs: Number(args.timeout || DEFAULT_TIMEOUT_MS) });
    attempt.http_status = response.status;
    attempt.receipt = receiptSummary(response.json);
    attempt.ok = response.status === 200 && attempt.receipt !== null;
    if (response.status !== 200) {
      attempt.error = `the webhook answered HTTP ${response.status}: ${String(response.text).slice(0, 300)}`;
    } else if (attempt.receipt === null) {
      attempt.error = 'the webhook answered HTTP 200 without a JSON receipt';
    }
  } catch (error) {
    attempt.error = error.name === 'AbortError'
      ? `the webhook did not answer within ${Number(args.timeout || DEFAULT_TIMEOUT_MS)} ms`
      : String(error.message || error);
  }

  // The execution is read back from n8n, not inferred: a call that timed out or failed at the
  // transport layer can still have produced an execution, and the evidence has to show that.
  try {
    const after = await executionsFor(base, apiKey, workflowId);
    attempt.executions_after = after.length;
    const fresh = after.find(entry => !before.some(prior => String(prior.id) === String(entry.id)));
    const recorded = fresh || after[0] || null;
    if (recorded) {
      attempt.execution_id = String(recorded.id);
      attempt.execution = {
        id: String(recorded.id),
        status: recorded.status || null,
        mode: recorded.mode || null,
        startedAt: recorded.startedAt || null,
        stoppedAt: recorded.stoppedAt || null,
        finished: recorded.finished === true
      };
    }
  } catch (error) {
    attempt.execution_readback_error = String(error.message || error).slice(0, 300);
  }

  // A refused attempt carries the node that refused it, so the evidence file answers "where" as well
  // as "how many".
  if (attempt.execution && attempt.execution.status !== 'success') {
    attempt.failure = await failureOf(base, apiKey, attempt.execution_id);
  }

  // The receipt names the execution n8n ran; when both exist they must agree, or the receipt does
  // not belong to the attempt being recorded.
  if (attempt.receipt && attempt.receipt.execution_id && attempt.execution_id &&
      attempt.receipt.execution_id !== attempt.execution_id) {
    attempt.error = `the receipt names execution ${attempt.receipt.execution_id} but the executions list names ${attempt.execution_id}`;
    attempt.ok = false;
  }

  evidence.attempts.push(attempt);
  writeEvidence(evidenceFile, evidence);

  console.log(JSON.stringify({
    ok: attempt.ok,
    label,
    workflow_id: workflowId,
    workflow_active_at_request: attempt.workflow_active_at_request,
    http_status: attempt.http_status,
    execution_id: attempt.execution_id,
    execution_status: attempt.execution && attempt.execution.status,
    execution_mode: attempt.execution && attempt.execution.mode,
    executions_before: attempt.executions_before,
    executions_after: attempt.executions_after,
    run_id: attempt.receipt && attempt.receipt.run_id,
    package_version: attempt.receipt && attempt.receipt.package_version,
    storage: attempt.receipt && attempt.receipt.storage,
    error: attempt.error,
    evidence_file: relative(evidenceFile)
  }, null, 2));

  return attempt.ok ? 0 : 1;
}

if (require.main === module) {
  main()
    .then(code => {
      if (code !== 0) process.exitCode = code;
    })
    .catch(error => {
      console.error(String(error.stack || error.message));
      process.exitCode = 1;
    });
}

module.exports = {
  DEFAULT_TIMEOUT_MS, EVIDENCE_FILE, HEADER_NAME, MANIFEST_FILE, SCHEMA_VERSION, SESSION_FIELDS, WORKFLOW_FILE,
  failureOf, main, parseArgs, readEvidence, receiptSummary, refusalText, sessionSummary
};



