'use strict';

// Bounded live DGS2 first slice.
//
// Reads ALFRED, builds the session packages through lib/data_gatherer_first_slice/slice_build.js,
// validates them and prints the summary. Nothing is written unless --persist is passed, and even
// then only through the data_gatherer_ingest_slice RPC. The workflow that runs this on a schedule
// does not exist: deployment_status stays DISABLED_MANUAL.

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const fred = require('../lib/data_gatherer_adapters/fred');
const slice = require('../lib/data_gatherer_first_slice/dgs2_slice');
const sliceBuild = require('../lib/data_gatherer_first_slice/slice_build');

const root = path.resolve(__dirname, '..');
const ASSIGNMENT_DIR = path.join(root, 'docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2');
const WINDOW = { start: '2026-11-23', end: '2026-11-30' };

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
  return slice.sliceDefinition({ config, fixture });
}


// Builds the whole slice in memory. Nothing here writes; --persist is a separate call.
//
// packageVersion defaults to the version the slice definition currently writes
// (slice_build.PACKAGE_VERSION). Passing 1 rebuilds the 2026-12-01 payload as it was, which is how a
// reader can see that version 1 is still reproducible in memory even though storage refuses to
// overwrite it.
async function buildLiveSlice({ window = WINDOW, fetchImpl = fetch, apiKey, sourceManifestId, packageVersion } = {}) {
  const definition = readDefinition();
  const sessions = slice.sliceSessions(definition, window);
  const plan = sliceBuild.alfredRequestPlan({ window, sessions });
  const key = apiKey || secret('FRED_API_KEY');
  const manifestId = sourceManifestId === undefined
    ? await resolveManifestId({ fetchImpl })
    : sourceManifestId;

  // ALFRED rejects a realtime_end that is not an existing vintage date, so the request window is
  // closed on a published DGS2 vintage. Which one is decided by the last requested session's 05:00
  // Europe/London input cutoff, not by the newest vintage in the archive: bindVintageEnd owns that
  // rule and its refusal, so the CLI and the n8n runtime cannot disagree about it.
  const latest = await fred.fetchVintageDates({ ...plan.vintage_dates, apiKey: key, fetchImpl });
  const { realtimeEnd } = sliceBuild.bindVintageEnd({ window, sessions, vintageDates: latest.vintage_dates });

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
    request_id: `alfred:dgs2:${window.start}..${window.end}`
  };

  const artifacts = sliceBuild.buildSliceArtifacts({
    definition,
    sessions,
    window,
    initialRelease,
    vintageMatrix,
    retrieval,
    sourceManifestId: manifestId,
    // Packaging only: the session packages null it before hashing, so it cannot leak look-ahead.
    generatedAtUtc: new Date().toISOString(),
    requestCount: 3,
    packageVersion: packageVersion === undefined ? sliceBuild.PACKAGE_VERSION : packageVersion
  });

  return { ...artifacts, retrieval, requestPlan: plan };
}

async function persistSlice(payload, { fetchImpl = fetch } = {}) {
  const { url, key } = supabaseConfig();
  const response = await fetchImpl(`${url}/rest/v1/rpc/data_gatherer_ingest_slice`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ payload })
  });
  const text = (await response.text()).replace(key, '[REDACTED]');
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = text.slice(0, 600);
  }
  return { status: response.status, body };
}

function printSlice(result) {
  const { payload, run, verdict, summary } = result;
  console.log('vintage columns:', result.vintageColumns.join(','));
  console.log('input cutoff:', result.inputCutoffSession, result.inputCutoffAtUtc);
  console.log('package version:', payload.packages.length ? payload.packages[0].package_version : 'none');
  console.log('initial rows:', result.initialRowCount, 'released inside the window:', result.releasedInWindow);
  console.log('run:', run.run_key);
  console.log('payload counts: obs', payload.observations.length, 'evidence', payload.evidence.length, 'packages', payload.packages.length);
  console.log('validation ok:', verdict.ok, JSON.stringify(verdict.errors.slice(0, 5)), JSON.stringify(verdict.warnings.slice(0, 5)));
  console.log('status counts:', JSON.stringify(summary.status_counts));
  console.log('observation summary:', JSON.stringify(summary.observation_summary));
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
function packageVersionFromArgv(argv = process.argv) {
  const joined = (argv.find(argument => argument.startsWith('--package-version=')) || '').split('=')[1];
  const index = argv.indexOf('--package-version');
  const raw = index >= 0 ? argv[index + 1] : joined;
  if (raw === undefined || raw === '') return sliceBuild.PACKAGE_VERSION;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`--package-version must be a positive integer, got ${JSON.stringify(raw)}`);
  }
  return parsed;
}

async function main({ persist = process.argv.includes('--persist'), packageVersion } = {}) {
  const result = await buildLiveSlice({ packageVersion: packageVersion === undefined ? packageVersionFromArgv() : packageVersion });
  printSlice(result);

  if (!result.verdict.ok) {
    process.exitCode = 1;
    return;
  }
  if (!persist) {
    console.log('not persisted (pass --persist to call data_gatherer_ingest_slice)');
    return;
  }

  const { status, body } = await persistSlice(result.payload);
  console.log('persist status:', status);
  console.log('persist body:', JSON.stringify(body).slice(0, 600));
  if (status !== 200) process.exitCode = 1;
}

if (require.main === module) {
  main().catch(error => {
    console.error(String(error.stack || error.message));
    process.exitCode = 1;
  });
}

module.exports = {
  ASSIGNMENT_DIR,
  WINDOW,
  buildLiveSlice,
  main,
  packageVersionFromArgv,
  persistSlice,
  printSlice,
  readDefinition,
  resolveManifestId,
  secret
};
