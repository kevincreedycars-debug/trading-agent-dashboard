'use strict';

// Bounded live DGS2 collection.
//
// Reads ALFRED, builds the session packages through lib/data_gatherer_first_slice/slice_build.js,
// validates them and prints the summary. Nothing is written unless --persist is passed, and even
// then only through the data_gatherer_ingest_slice RPC.
//
// Two windows are supported and one entry point serves both:
//
//   (default)                  the six-session first slice, 2026-11-23..2026-11-30, package version 3
//   --window full --package-version 4
//                              the assignment's own 521-session period, 2024-12-02..2026-11-30
//
// The operation identity is resolved from the assignment's own files and checked before a provider
// is contacted. A missing field refuses, a conflicting claim refuses, and no other model, version or
// period can be substituted: see lib/data_gatherer_identity_core.js, which is the same contract the
// deployed n8n workflow runs.

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const fred = require('../lib/data_gatherer_adapters/fred');
const identity = require('../lib/data_gatherer_identity');
const slice = require('../lib/data_gatherer_first_slice/dgs2_slice');
const sliceBuild = require('../lib/data_gatherer_first_slice/slice_build');

const root = path.resolve(__dirname, '..');
const ASSIGNMENT_DIR = path.join(root, identity.ASSIGNMENT_DIR);
const WINDOW = { start: '2026-11-23', end: '2026-11-30' };
const FULL_WINDOW = { start: identity.EXPECTED.period.start, end: identity.EXPECTED.period.end };
// Version 4 is the full-window dataset. It carries a bounded evidence window per package, because
// repeating two years of observations in each of 521 packages is duplication, not evidence.
const FULL_WINDOW_PACKAGE_VERSION = 4;
const FULL_WINDOW_EVIDENCE_DAYS = 30;

function localSecret(name) {
  const script = path.join(root, 'scripts', 'local-credentials', 'get-secret.ps1');
  const result = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-Name', name], {
    encoding: 'utf8'
  });
  if (result.status !== 0) throw new Error(`cannot read ${name} from the local credential store`);
  return result.stdout.trim();
}

function secret(name) {
  return process.env[name] || localSecret(name);
}

function supabaseConfig() {
  return {
    url: secret('SUPABASE_URL').replace(/\/$/, ''),
    key: secret('SUPABASE_SERVICE_ROLE_KEY')
  };
}

/**
 * Resolves the assignment identity and checks what the caller asked for against it.
 *
 * This runs before readDefinition(), before any credential is read and before any request is sent.
 * `requested` may state the full identity (assignment, version, asset, model, requirement version and
 * window) to be checked; a partial statement is refused rather than completed from a default.
 */
function resolveOperation({ window = WINDOW, requested = {} } = {}) {
  const resolved = identity.resolveAssignment({ root });
  const stated = identity.operationIdentityOf(resolved, { window });
  const checked = identity.applyRequestedIdentity(stated, requested);
  identity.assertOperationIdentity(checked);
  return { resolved, window: { ...stated.window }, identity: checked };
}

// The slice reuses the existing FRED macro manifest instead of inventing a second provenance row.
async function resolveManifestId({ fetchImpl = fetch } = {}) {
  const { url, key } = supabaseConfig();
  const response = await fetchImpl(
    `${url}/rest/v1/historical_source_manifests?select=id,manifest_name&manifest_name=eq.${encodeURIComponent('FRED macro daily USD')}&order=created_at.desc&limit=1`,
    { headers: { apikey: key, Authorization: `Bearer ${key}` } }
  );
  const rows = response.ok ? await response.json() : [];
  if (!Array.isArray(rows) || !rows.length) {
    throw new Error(`no historical_source_manifests row named "FRED macro daily USD" (HTTP ${response.status})`);
  }
  return rows[0].id;
}

function readDefinition() {
  const config = JSON.parse(fs.readFileSync(path.join(ASSIGNMENT_DIR, 'assignment.config.json'), 'utf8'));
  const fixture = JSON.parse(
    fs.readFileSync(path.join(ASSIGNMENT_DIR, 'first-slice/dgs2-session-package.fixture.json'), 'utf8')
  );
  const definition = slice.sliceDefinition({ config, fixture });
  // The definition has to describe this assignment and this period before a session is generated.
  identity.assertDefinitionIdentity(definition);
  return definition;
}

// Builds the slice in memory. Nothing here writes; --persist is a separate call.
//
// packageVersion defaults to the version the slice definition currently writes
// (slice_build.PACKAGE_VERSION). Passing 1 rebuilds the 2026-12-01 payload as it was, which is how a
// reader can see that version 1 is still reproducible in memory even though storage refuses to
// overwrite it.
async function buildLiveSlice({
  window = WINDOW,
  fetchImpl = fetch,
  apiKey,
  sourceManifestId,
  packageVersion,
  evidenceWindowDays,
  requested = {}
} = {}) {
  // Before a file is read, a credential resolved or a request sent. A conflicting or incomplete
  // identity stops here, which is what makes "zero provider requests" true rather than hopeful.
  const operation = resolveOperation({ window, requested });
  const definition = readDefinition();
  const sessions = slice.sliceSessions(definition, operation.window);
  const plan = sliceBuild.alfredRequestPlan({ window: operation.window, sessions });
  const key = apiKey || secret('FRED_API_KEY');
  const manifestId = sourceManifestId === undefined
    ? await resolveManifestId({ fetchImpl })
    : sourceManifestId;

  // ALFRED rejects a realtime_end that is not an existing vintage date, so the request window is
  // closed on a published DGS2 vintage. Which one is decided by the last requested session's 05:00
  // Europe/London input cutoff, not by the newest vintage in the archive: bindVintageEnd owns that
  // rule and its refusal, so the CLI and the n8n runtime cannot disagree about it.
  const latest = await fred.fetchVintageDates({ ...plan.vintage_dates, apiKey: key, fetchImpl });
  const { realtimeEnd } = sliceBuild.bindVintageEnd({ window: operation.window, sessions, vintageDates: latest.vintage_dates });

  const initialRelease = await fred.fetchInitialReleaseObservations({
    ...plan.initial_release,
    apiKey: key,
    realtimeEnd,
    fetchImpl
  });
  const vintageMatrix = await fred.fetchVintageMatrix({
    ...plan.vintage_matrix,
    apiKey: key,
    realtimeEnd,
    fetchImpl
  });
  const retrieval = {
    status: 'OK',
    retrieved_at_utc: initialRelease.request.retrieved_at_utc,
    request_id: `alfred:dgs2:${operation.window.start}..${operation.window.end}`
  };

  const artifacts = sliceBuild.buildSliceArtifacts({
    definition,
    sessions,
    window: operation.window,
    initialRelease,
    vintageMatrix,
    retrieval,
    sourceManifestId: manifestId,
    // Packaging only: the session packages null it before hashing, so it cannot leak look-ahead.
    generatedAtUtc: new Date().toISOString(),
    requestCount: 3,
    packageVersion: packageVersion === undefined ? sliceBuild.PACKAGE_VERSION : packageVersion,
    evidenceWindowDays: evidenceWindowDays === undefined ? null : evidenceWindowDays
  });

  return { ...artifacts, retrieval, requestPlan: plan, operation };
}

// The write path. The identity is asserted again here, because a payload built by a different caller
// must not become a stored row merely because it reached this function.
//
// The full window is 521 packages and about 12 MB of JSON. One call exceeded the database's statement
// timeout (57014) and wrote nothing, so the payload is sent in package batches. Every batch carries
// the same run receipt, and the RPC records observations_seen and packages_built from that receipt
// rather than from the arrays it is handed, so the stored run row still describes the whole dataset.
// The observations and the availability evidence are sent with the first batch only; they are unique
// per run and the RPC upserts them idempotently.
const CHUNK_SIZE = 60;

async function persistSlice(payload, { fetchImpl = fetch, operation, chunkSize = CHUNK_SIZE } = {}) {
  if (operation) identity.assertOperationIdentity(operation.identity);
  const { url, key } = supabaseConfig();
  const packages = Array.isArray(payload.packages) ? payload.packages : [];
  const checkpoints = Array.isArray(payload.checkpoints) ? payload.checkpoints : [];
  const starts = [];
  for (let index = 0; index < Math.max(packages.length, 1); index += chunkSize) starts.push(index);

  const totals = {
    observations_upserted: 0,
    evidence_upserted: 0,
    packages_inserted: 0,
    packages_skipped: 0,
    packages_stored: 0,
    checkpoints_upserted: 0
  };
  let runIdentity = null;
  const chunkReceipts = [];

  for (const [index, start] of starts.entries()) {
    const body = {
      ...payload,
      observations: index === 0 ? payload.observations : [],
      evidence: index === 0 ? payload.evidence : [],
      packages: packages.slice(start, start + chunkSize),
      checkpoints: checkpoints.slice(start, start + chunkSize)
    };
    const response = await fetchImpl(`${url}/rest/v1/rpc/data_gatherer_ingest_slice`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ payload: body })
    });
    const text = (await response.text()).replace(key, '[REDACTED]');
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text.slice(0, 600);
    }
    chunkReceipts.push({ chunk: index + 1, packages: body.packages.length, status: response.status, body: parsed });
    if (response.status !== 200) {
      return { status: response.status, body: parsed, chunk: index + 1, chunks: starts.length, receipts: chunkReceipts };
    }
    runIdentity = runIdentity || parsed;
    for (const field of Object.keys(totals)) {
      const value = parsed && typeof parsed[field] === 'number' ? parsed[field] : 0;
      if (field === 'packages_stored') totals[field] = Math.max(totals[field], value);
      else totals[field] += value;
    }
  }

  return {
    status: 200,
    body: {
      ...(runIdentity && typeof runIdentity === 'object' ? { run_id: runIdentity.run_id, run_key: runIdentity.run_key } : {}),
      ...totals,
      chunks: starts.length,
      package_version: runIdentity && runIdentity.package_version,
      identity: runIdentity && runIdentity.identity
    },
    chunks: starts.length,
    receipts: chunkReceipts
  };
}

function printSlice(result) {
  const { payload, run, verdict, summary, operation } = result;
  console.log('identity:', JSON.stringify(operation.identity));
  console.log('vintage columns:', result.vintageColumns.length, 'first', result.vintageColumns[0], 'last', result.vintageColumns[result.vintageColumns.length - 1]);
  console.log('input cutoff:', result.inputCutoffSession, result.inputCutoffAtUtc);
  console.log('package version:', payload.packages.length ? payload.packages[0].package_version : 'none');
  console.log('evidence window days:', run.metadata.evidence_window_days === undefined ? 'all rows (v1-v3)' : run.metadata.evidence_window_days);
  console.log('initial rows:', result.initialRowCount, 'released inside the window:', result.releasedInWindow);
  console.log('run:', run.run_key);
  console.log('payload counts: obs', payload.observations.length, 'evidence', payload.evidence.length, 'packages', payload.packages.length);
  console.log('payload bytes:', Buffer.byteLength(JSON.stringify(payload)));
  console.log('validation ok:', verdict.ok, JSON.stringify(verdict.errors.slice(0, 5)), JSON.stringify(verdict.warnings.slice(0, 5)));
  console.log('status counts:', JSON.stringify(summary.status_counts));
  console.log('observation summary:', JSON.stringify(summary.observation_summary));
  if (summary.sessions.length > 12) {
    console.log('sessions:', summary.sessions.length, 'first', summary.sessions[0].session_date, 'last', summary.sessions[summary.sessions.length - 1].session_date);
    return;
  }
  for (const entry of summary.sessions) {
    console.log(
      entry.session_date,
      entry.source_status,
      entry.source_observation_date,
      entry.source_value,
      entry.source_release_at_utc,
      entry.input_verification
    );
  }
}

// --package-version N rebuilds the slice at another version. It is an explicit argument rather than an
// environment variable: which version a run writes is part of what the run receipt has to name.
function argumentValue(argv, name) {
  const joined = (argv.find(argument => argument.startsWith(`--${name}=`)) || '').split('=')[1];
  const index = argv.indexOf(`--${name}`);
  const value = index >= 0 ? argv[index + 1] : joined;
  return value === undefined || value === '' ? null : value;
}

function positiveInteger(raw, label) {
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`${label} must be a positive integer, got ${JSON.stringify(raw)}`);
  }
  return parsed;
}

function packageVersionFromArgv(argv = process.argv) {
  const raw = argumentValue(argv, 'package-version');
  if (raw === null) return sliceBuild.PACKAGE_VERSION;
  return positiveInteger(raw, '--package-version');
}

// --window full selects the assignment's own period rather than the six-session first slice. An
// explicit --window-start/--window-end narrows it, and the identity guard still refuses a window
// that leaves the assignment's period.
function windowFromArgv(argv = process.argv) {
  const mode = argumentValue(argv, 'window');
  const start = argumentValue(argv, 'window-start');
  const end = argumentValue(argv, 'window-end');
  if (mode !== null && mode !== 'first-slice' && mode !== 'full') {
    throw new Error(`--window must be "first-slice" or "full", got ${JSON.stringify(mode)}`);
  }
  if (start || end) {
    const base = mode === 'full' ? FULL_WINDOW : WINDOW;
    return { start: start || base.start, end: end || base.end };
  }
  return mode === 'full' ? { ...FULL_WINDOW } : { ...WINDOW };
}

// Any identity flag the caller passes is a claim to be checked, never a value to be applied. Supplying
// one without the others is refused by applyRequestedIdentity, so a half-stated identity cannot
// quietly widen, narrow or redirect the run.
function identityClaimFromArgv(argv = process.argv) {
  const claim = {
    assignment_id: argumentValue(argv, 'assignment-id'),
    assignment_version: argumentValue(argv, 'assignment-version'),
    asset: argumentValue(argv, 'asset'),
    model: argumentValue(argv, 'model'),
    requirements_version: argumentValue(argv, 'requirements-version'),
    window: argumentValue(argv, 'identity-window')
      ? (() => {
          const [start, end] = String(argumentValue(argv, 'identity-window')).split('..');
          return { start, end };
        })()
      : undefined
  };
  const stated = Object.fromEntries(Object.entries(claim).filter(([, value]) => value !== null && value !== undefined));
  return stated;
}


async function main({
  persist = process.argv.includes('--persist'),
  packageVersion,
  window,
  evidenceWindowDays,
  requested
} = {}) {
  const argv = process.argv;
  const chosenWindow = window || windowFromArgv(argv);
  const fullWindow = chosenWindow.start === FULL_WINDOW.start && chosenWindow.end === FULL_WINDOW.end;
  const chosenVersion =
    packageVersion === undefined ? packageVersionFromArgv(argv) : packageVersion;
  const chosenEvidence =
    evidenceWindowDays === undefined
      ? fullWindow && chosenVersion === FULL_WINDOW_PACKAGE_VERSION
        ? argumentValue(argv, 'evidence-window-days') === null
          ? FULL_WINDOW_EVIDENCE_DAYS
          : positiveInteger(argumentValue(argv, 'evidence-window-days'), '--evidence-window-days')
        : argumentValue(argv, 'evidence-window-days') === null
          ? null
          : positiveInteger(argumentValue(argv, 'evidence-window-days'), '--evidence-window-days')
      : evidenceWindowDays;

  const result = await buildLiveSlice({
    window: chosenWindow,
    packageVersion: chosenVersion,
    evidenceWindowDays: chosenEvidence,
    requested: requested === undefined ? identityClaimFromArgv(argv) : requested
  });
  printSlice(result);

  if (!result.verdict.ok) {
    process.exitCode = 1;
    return;
  }
  if (!persist) {
    console.log('not persisted (pass --persist to call data_gatherer_ingest_slice)');
    return;
  }

  const { status, body } = await persistSlice(result.payload, { operation: result.operation });
  console.log('persist status:', status);
  console.log('persist body:', JSON.stringify(body).slice(0, 800));
  if (status !== 200) process.exitCode = 1;
}

if (require.main === module) {
  main().catch(error => {
    // An identity refusal is a decision, not a crash: print the code so a caller can tell it apart
    // from a network failure.
    const prefix = error && error.name === 'IdentityRefusal' ? `refused (${error.code}): ` : '';
    console.error(prefix + String(error.stack || error.message));
    process.exitCode = 1;
  });
}

module.exports = {
  ASSIGNMENT_DIR,
  FULL_WINDOW,
  FULL_WINDOW_EVIDENCE_DAYS,
  FULL_WINDOW_PACKAGE_VERSION,
  WINDOW,
  buildLiveSlice,
  identityClaimFromArgv,
  main,
  packageVersionFromArgv,
  persistSlice,
  printSlice,
  readDefinition,
  resolveManifestId,
  resolveOperation,
  secret,
  windowFromArgv
};


