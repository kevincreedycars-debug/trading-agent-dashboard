'use strict';

// One command that answers four separate questions about the manual n8n run:
//
//   1. did n8n actually execute the workflow, and which stored run did that execution write or replay?
//   2. did Supabase store that run - six packages at the version the workflow planned?
//   3. does the consumer view hand back the same six documents, and do they still verify?
//   4. is a second delivery of the same run refused as a duplicate instead of stored twice?
//
// Attribution is read from both ends on purpose: the run row that names the execution id, or the
// receipt the execution printed (read back through the API with includeData), because the ingest
// function updates a run on conflict by run_key and never touches execution_id.
//
// It reads; it writes only through the same ingest RPC a replay would use, and a replay of the stored
// run is expected to insert nothing. No raw value is printed: a package is reported as value
// present/absent, because ALFRED archival rights are still unresolved.

const { spawnSync } = require('node:child_process');
const path = require('node:path');

const fs = require('node:fs');

const root = path.resolve(__dirname, '..');
const runner = require('./run_data_gatherer_dgs2_first_slice');

const MANIFEST_FILE = path.join(root, 'automation/n8n/data-gatherer-dgs2-first-slice.manifest.json');
const READBACK_SCRIPT = path.join(root, 'scripts/verify_data_gatherer_dgs2_readback.js');
const checks = [];

function check(name, ok, detail) {
  checks.push({ name, ok: ok === true, detail });
  return ok === true;
}

function report() {
  const failures = checks.filter(entry => !entry.ok);
  for (const entry of checks) {
    console.log(`${entry.ok ? 'ok  ' : 'FAIL'} ${entry.name}${entry.detail === undefined ? '' : ` - ${entry.detail}`}`);
  }
  console.log(`checks: ${checks.length - failures.length}/${checks.length} passed`);
  return failures.length;
}

function supabase() {
  const url = runner.secret('SUPABASE_URL').replace(/\/$/, '');
  const key = runner.secret('SUPABASE_SERVICE_ROLE_KEY');
  const get = async query => {
    const response = await fetch(`${url}/rest/v1/${query}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` }
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`GET ${query} -> ${response.status} ${text.slice(0, 300)}`);
    return JSON.parse(text);
  };
  const count = async (table, filter = '') => {
    const response = await fetch(`${url}/rest/v1/${table}?select=id${filter}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}`, Prefer: 'count=exact', Range: '0-0' }
    });
    return Number((response.headers.get('content-range') || '').split('/')[1]);
  };
  return { url, key, get, count };
}

function n8n() {
  const base = runner.secret('N8N_BASE_URL').replace(/\/$/, '');
  const key = runner.secret('N8N_API_KEY');
  const get = async query => {
    const response = await fetch(`${base}/api/v1/${query}`, {
      headers: { 'X-N8N-API-KEY': key, Accept: 'application/json' }
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`GET ${query} -> ${response.status} ${text.slice(0, 300)}`);
    return JSON.parse(text);
  };
  return { base, get };
}

// The counts the ingest reports under a name the caller can read whichever node printed them.
const STORAGE_COUNTS = [
  'observations_upserted', 'evidence_upserted', 'packages_inserted', 'packages_skipped',
  'packages_stored', 'checkpoints_upserted'
];

// The workflow cannot write its execution id onto a run row that already exists - the ingest updates a
// run on conflict by run_key and leaves execution_id alone - so attribution is read from both ends:
// the run row that names the execution, or the receipt the execution itself printed. Finding the
// second one means reading the execution's own output, which is what n8n recorded, not what we hope.
//
// Two nodes name the run: the persist node answers with the raw ingest reply (counts at the top
// level, no version) and the receipt node prints what an operator reads (counts nested under
// storage, plus the version the run was built at). Both qualify, so the search keeps every candidate
// and prefers one that reports a version - the version is the whole reason the receipt is read.
async function receiptOf(api, executionId) {
  let execution;
  try {
    execution = await api.get(`executions/${executionId}?includeData=true`);
  } catch (error) {
    return { receipt: null, reason: String(error.message).slice(0, 200) };
  }
  const runData = execution && execution.data && execution.data.resultData && execution.data.resultData.runData;
  if (!runData || typeof runData !== 'object') return { receipt: null, reason: 'the execution carries no node data' };
  const receipts = [];
  for (const node of Object.keys(runData)) {
    for (const run of Array.isArray(runData[node]) ? runData[node] : []) {
      for (const branch of (run.data && run.data.main) || []) {
        for (const item of Array.isArray(branch) ? branch : []) {
          const json = item && item.json;
          if (!json || typeof json !== 'object' || !json.run_id) continue;
          const storage = json.storage && typeof json.storage === 'object' ? json.storage : null;
          const counts = storage || (json.packages_stored !== undefined ? json : null);
          if (!counts) continue;
          // Flatten the nested counts so a caller reads the same keys whichever node answered.
          const flat = { ...json };
          for (const key of STORAGE_COUNTS) {
            if (flat[key] === undefined && counts[key] !== undefined) flat[key] = counts[key];
          }
          receipts.push({ node, json: flat });
        }
      }
    }
  }
  if (!receipts.length) return { receipt: null, reason: 'no node printed a slice receipt' };
  const versioned = receipts.filter(entry => entry.json.package_version !== undefined);
  const chosen = (versioned.length ? versioned : receipts).slice(-1)[0];
  return { receipt: { node: chosen.node, ...chosen.json } };
}



const RUN_COLUMNS = [
  'run_key', 'assignment_id', 'assignment_version', 'component_id', 'series_key',
  'source_vendor', 'source_series_id', 'source_manifest_id', 'retrieval_mode',
  'requested_start', 'requested_end', 'observation_start', 'observation_end',
  'realtime_start', 'realtime_end', 'workflow_id', 'workflow_name', 'execution_id',
  'deployment_status', 'package_version_policy', 'retrieval_status', 'started_at',
  'completed_at', 'source_uri', 'request_count', 'observations_seen',
  'numeric_observations', 'null_observations', 'packages_built', 'packages_written',
  'errors', 'metadata'
];

const PACKAGE_COLUMNS = [
  'assignment_id', 'assignment_version', 'session_date', 'component_id', 'package_version',
  'natural_key', 'package_id', 'content_sha256', 'source_fingerprint', 'source_status',
  'input_completeness', 'input_verification', 'decision_status', 'label_availability',
  'source_observation_date', 'source_release_at', 'source_value', 'component_complete',
  'is_complete_dataset', 'session_cutoff_at_utc', 'session_endpoint_at_utc', 'package'
];

function project(row, columns) {
  const out = {};
  for (const column of columns) if (row[column] !== undefined) out[column] = row[column];
  return out;
}

function readback() {
  const result = spawnSync(process.execPath, [READBACK_SCRIPT], { encoding: 'utf8' });
  const output = `${result.stdout || ''}${result.stderr || ''}`.trim();
  const summary = output.split(/\r?\n/).filter(line => /^checks:/.test(line.trim())).pop() || output.slice(-200);
  return { status: result.status, summary };
}

async function main() {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_FILE, 'utf8').replace(/^\uFEFF/, ''));
  const workflowId = manifest.workflow.workflow_id;
  const plannedVersion = manifest.slice.package_version;
  const db = supabase();

  // 1. the execution itself
  const executions = await n8n().get(`executions?workflowId=${encodeURIComponent(workflowId)}&includeData=false&limit=10`);
  const list = Array.isArray(executions.data) ? executions.data : [];
  const latest = list
    .filter(entry => entry.workflowId === workflowId)
    .sort((left, right) => String(right.startedAt).localeCompare(String(left.startedAt)))[0];
  check('n8n executed the workflow', Boolean(latest), `${list.length} execution(s) recorded for ${workflowId}`);
  if (!latest) return report();
  check('the execution finished', latest.finished === true && latest.status === 'success',
    `status=${latest.status} mode=${latest.mode}`);
  // The workflow keeps two triggers and one execution path. An operator click arrives as `manual`;
  // the authenticated on-demand webhook arrives as `webhook`. A scheduled or retried run is neither,
  // and this slice has no schedule, so anything else is reported rather than accepted.
  check('the execution came from a manual or on-demand webhook trigger',
    ['manual', 'webhook'].includes(latest.mode), `mode=${latest.mode}`);

  // 2. the stored run this execution wrote, or replayed
  const runs = await db.get(`data_gatherer_ingestion_runs?select=id,${RUN_COLUMNS.join(',')}&order=started_at.desc`);
  const api = n8n();
  const { receipt, reason } = await receiptOf(api, latest.id);
  const named = runs.find(entry => String(entry.execution_id) === String(latest.id));
  const replayed = receipt ? runs.find(entry => String(entry.id) === String(receipt.run_id)) : undefined;
  const run = named || replayed;
  check('the stored run is attributable to the execution', Boolean(run),
    named
      ? `the run row names execution ${latest.id}`
      : replayed
        ? `the execution receipt names run ${replayed.id}`
        : `no run row names execution ${latest.id}${reason ? ` (${reason})` : ''}`);
  if (!run) return report();
  if (replayed && !named) {
    check('the execution replayed a stored run instead of inserting', Number(receipt.packages_inserted) === 0,
      `packages_inserted=${receipt.packages_inserted} packages_skipped=${receipt.packages_skipped}`);
  }
  return verifyRun({ db, run, receipt, packages: await loadPackages(db, run), plannedVersion });
}

async function loadPackages(db, run) {
  return db.get(
    `data_gatherer_session_packages?select=${PACKAGE_COLUMNS.join(',')}` +
      `&ingestion_run_id=eq.${encodeURIComponent(run.id)}&order=session_date.asc`
  );
}

async function verifyRun({ db, run, receipt, packages, plannedVersion }) {
  check('the run kept the disabled manual state', run.deployment_status === 'DISABLED_MANUAL', run.deployment_status);
  check('the run recorded a successful retrieval', run.retrieval_status === 'OK', run.retrieval_status);
  check('the run wrote the planned version', Number(run.metadata && run.metadata.package_version) === plannedVersion,
    `planned=${plannedVersion} recorded=${run.metadata && run.metadata.package_version}`);
  check('the run reports six packages built and written',
    Number(run.packages_built) === 6 && Number(run.packages_written) === 6,
    `built=${run.packages_built} written=${run.packages_written}`);

  check('six packages are stored for the run', packages.length === 6, `${packages.length} row(s)`);
  check('every package is at the planned version',
    packages.every(row => Number(row.package_version) === plannedVersion),
    JSON.stringify([...new Set(packages.map(row => row.package_version))]));
  check('the natural keys are distinct', new Set(packages.map(row => row.natural_key)).size === packages.length,
    `${new Set(packages.map(row => row.natural_key)).size} distinct`);
  check('no package claims a complete dataset', packages.every(row => row.is_complete_dataset === false),
    'is_complete_dataset stays false');

  // what the workflow said it did, against what storage holds
  if (receipt) {
    const filter = `&ingestion_run_id=eq.${encodeURIComponent(run.id)}`;
    const observations = await db.count('data_gatherer_source_observations', filter);
    const evidence = await db.count('data_gatherer_availability_evidence', filter);
    check('the receipt reports the planned version', Number(receipt.package_version) === plannedVersion,
      `receipt=${receipt.package_version} planned=${plannedVersion}`);
    check('the receipt accounts for every stored document', Number(receipt.packages_stored) === packages.length,
      `receipt=${receipt.packages_stored} stored=${packages.length}`);
    check('the receipt counts match the stored rows',
      Number(receipt.observations_upserted) === observations && Number(receipt.evidence_upserted) === evidence,
      `receipt=${receipt.observations_upserted}/${receipt.evidence_upserted} stored=${observations}/${evidence}`);
  }

  // 3. the consumer view
  const view = await db.get(
    'data_gatherer_current_session_packages?select=session_date,package_version,package_id,content_sha256' +
      '&order=session_date.asc'
  );
  check('the consumer view returns six rows', view.length === 6, `${view.length} row(s)`);
  check('the view shows the run version',
    view.every(row => Number(row.package_version) === plannedVersion),
    JSON.stringify([...new Set(view.map(row => row.package_version))]));
  const readbackResult = readback();
  check('the consumer read-back verifier passes', readbackResult.status === 0, readbackResult.summary);

  // 4. duplicate prevention: the stored run replayed must insert nothing
  const tables = [
    'data_gatherer_ingestion_runs',
    'data_gatherer_session_packages',
    'data_gatherer_source_observations',
    'data_gatherer_availability_evidence'
  ];
  const snapshot = async () => {
    const out = {};
    for (const table of tables) out[table] = await db.count(table);
    return out;
  };
  const before = await snapshot();
  const replay = await runner.persistSlice({
    run: project(run, RUN_COLUMNS),
    observations: [],
    evidence: [],
    packages: packages.map(row => project(row, PACKAGE_COLUMNS)),
    checkpoints: []
  });
  const body = replay.body || {};
  check('the replay is accepted, not refused', replay.status === 200, `HTTP ${replay.status}`);
  check('the replay inserts no package', Number(body.packages_inserted) === 0, `packages_inserted=${body.packages_inserted}`);
  check('the replay skips all six packages', Number(body.packages_skipped) === 6, `packages_skipped=${body.packages_skipped}`);
  const after = await snapshot();
  check('the replay changed no row count', JSON.stringify(before) === JSON.stringify(after),
    `${JSON.stringify(before)} -> ${JSON.stringify(after)}`);

  return report();
}

if (require.main === module) {
  main()
    .then(failures => {
      if (failures > 0) process.exitCode = 1;
    })
    .catch(error => {
      console.error(String(error.stack || error.message));
      process.exitCode = 1;
    });
}

module.exports = { PACKAGE_COLUMNS, RUN_COLUMNS, check, checks, loadPackages, main, receiptOf, report, supabase, verifyRun };

