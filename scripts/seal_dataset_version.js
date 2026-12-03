'use strict';

// Seal one stored gatherer dataset version to one manifest and one package set.
//
// The command reads storage, derives the identity from the stored rows, and either creates the seal
// (`--write`) or proves that storage still reproduces the seal (`--check`). It never edits an existing
// seal: if the package set under a sealed version differs from what the seal names, the write is
// refused and the difference is printed, because the only legal way to describe a changed set is a new
// dataset version.
//
// The seal names the ingestion run that wrote the packages (`run_key`, its bundle digest and the
// execution ids that touched that run, taken from the committed execution evidence), so "which manifest
// does version 3 mean" is answered by a stored fact rather than by the newest row in a table.
//
// No source value is printed or written here. A seal carries package ids and digests, nothing else.

const fs = require('node:fs');
const path = require('node:path');

const seal = require('../lib/data_gatherer_first_slice/dataset_seal');
const exporter = require('./export_engine_input_dataset');
const { WINDOW, readDefinition, secret } = require('./run_data_gatherer_dgs2_first_slice');

const root = path.resolve(__dirname, '..');
const INPUT = 'front';
const SEAL_DIR = 'datasets';
const EXECUTIONS_PATH = 'automation/n8n/data-gatherer-dgs2-first-slice.executions.json';
const ATTEMPTS_FILE = 'datasets/front.retrieval-attempts.json';
const RUNS_TABLE = 'data_gatherer_ingestion_runs';
const LEDGER_TABLE = 'data_gatherer_runs';

function sealFileFor({ input = INPUT, version, dir = SEAL_DIR } = {}) {
  return path.join(root, dir, `${input}.v${version}.seal.json`);
}

function relativeToRoot(file) {
  return path.relative(root, file).replace(/\\/g, '/');
}

async function fetchJson({ fetchImpl = fetch, pathAndQuery }) {
  const url = secret('SUPABASE_URL').replace(/\/$/, '');
  const key = secret('SUPABASE_SERVICE_ROLE_KEY');
  const response = await fetchImpl(`${url}/rest/v1/${pathAndQuery}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` }
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`GET ${pathAndQuery} -> ${response.status} ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

/** The run that wrote the packages: one row, named by the rows themselves rather than by recency. */
async function fetchManifest({ fetchImpl = fetch, ingestionRunId } = {}) {
  if (!ingestionRunId) throw new Error('the stored rows name no ingestion run');
  const rows = await fetchJson({
    fetchImpl,
    pathAndQuery: `${RUNS_TABLE}?id=eq.${encodeURIComponent(ingestionRunId)}&select=*`
  });
  if (!Array.isArray(rows) || rows.length !== 1) throw new Error(`${RUNS_TABLE} returned ${rows.length} row(s) for ${ingestionRunId}`);
  const run = rows[0];
  const metadata = run.metadata || {};
  return {
    run_key: run.run_key,
    ingestion_run_id: run.id,
    bundle_sha256: metadata.payload_sha256 || null,
    bundle_version: metadata.schema_version || null,
    component_id: run.component_id,
    series_key: run.series_key,
    source_vendor: run.source_vendor,
    retrieval_mode: run.retrieval_mode,
    retrieval_status: run.retrieval_status,
    package_version_policy: run.package_version_policy,
    requested_window: { start: run.requested_start, end: run.requested_end },
    vintage_window: { start: run.realtime_start, end: run.realtime_end },
    started_at: run.started_at,
    completed_at: run.completed_at,
    observations_seen: run.observations_seen,
    packages_built: run.packages_built,
    packages_written: run.packages_written,
    execution_recorded_on_run: run.execution_id || null,
    execution_basis:
      'the execution the ingestion run row records, which is the execution that opened the run and not necessarily the one that inserted the packages; the execution ids that touched the run are listed in executions',
    executions: []
  };
}

/**
 * The executions that touched the sealed run, from the committed execution evidence.
 *
 * The ingestion run row keeps one execution id - the one that opened the run - while the packages were
 * inserted by a later execution of the same run. Both facts are recorded rather than one being chosen.
 */
function executionsForRun({ file = path.join(root, EXECUTIONS_PATH), ingestionRunId, runKey } = {}) {
  if (!fs.existsSync(file)) return [];
  const document = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  const attempts = Array.isArray(document.attempts) ? document.attempts : [];
  return attempts
    .filter((attempt) => {
      const receipt = attempt.receipt || {};
      if (!receipt.ok) return false;
      if (ingestionRunId && receipt.run_id === ingestionRunId) return true;
      return Boolean(runKey) && receipt.run_key === runKey;
    })
    .map((attempt) => {
      const storage = (attempt.receipt || {}).storage || {};
      return {
        execution_id: attempt.execution_id || null,
        label: attempt.label || null,
        at_utc: attempt.requested_at || null,
        http_status: Number.isInteger(attempt.http_status) ? attempt.http_status : null,
        packages_inserted: Number.isInteger(storage.packages_inserted) ? storage.packages_inserted : null,
        packages_skipped: Number.isInteger(storage.packages_skipped) ? storage.packages_skipped : null,
        // The package ids an execution returned are deliberately not copied into the seal: an execution
        // that inserted nothing returned ids that are not the dataset, and they belong in the attempts
        // ledger beside the seal, not inside it.
        package_ids_recorded_in: ATTEMPTS_FILE
      };
    });
}

/** The seal document for the version the stored rows carry. Never assigns a version. */
function buildSeal({ rows, definition, manifest, sealedAtUtc, executions = [] }) {
  if (!Array.isArray(rows) || !rows.length) throw new Error('no stored package rows were returned');
  const versions = [...new Set(rows.map((row) => row.dataset_version || row.package_version))];
  if (versions.some((version) => version === undefined || version === null)) {
    throw new Error('a stored row carries no package version, so the dataset version cannot be named');
  }
  if (versions.length !== 1) {
    throw new Error(`the window holds more than one dataset version (${versions.join(', ')}); one seal is one version`);
  }
  const identity = seal.identityOf({
    input: INPUT,
    componentId: definition.component.id,
    datasetVersion: versions[0],
    rows
  });
  return seal.sealDocument({
    identity,
    manifest: { ...manifest, executions },
    sealedAtUtc
  });
}

function describe(document, file) {
  const lines = [
    `dataset ${document.input} v${document.dataset_version} seal -> ${file}`,
    `identity_sha256: ${document.identity.identity_sha256}`,
    `manifest_sha256: ${document.identity.manifest_sha256}`,
    `packages: ${document.identity.package_count}; manifest: ${document.manifest.run_key}`,
    `bundle sha256: ${document.manifest.bundle_sha256}`,
    `executions touching the run: ${document.manifest.executions
      .map((entry) => `${entry.execution_id}(${entry.packages_inserted} inserted, ${entry.packages_skipped} skipped)`)
      .join(', ') || 'none recorded'}`
  ];
  for (const entry of document.identity.packages) {
    lines.push(
      `  ${entry.session_date} ${entry.package_id} sha256 ${entry.content_sha256.slice(0, 12)}... ` +
        `content ${entry.source_content_sha256.slice(0, 12)}...`
    );
  }
  return lines.join('\n');
}


function parseFlags(argv) {
  const dirIndex = argv.indexOf('--dir');
  const versionIndex = argv.indexOf('--version');
  const compareIndex = argv.indexOf('--compare-seal');
  let version = null;
  if (versionIndex >= 0) {
    version = Number(argv[versionIndex + 1]);
    if (!Number.isInteger(version)) throw new Error(`--version ${argv[versionIndex + 1]} is not an integer`);
  }
  return {
    write: argv.includes('--write'),
    check: argv.includes('--check'),
    dir: dirIndex >= 0 ? argv[dirIndex + 1] : SEAL_DIR,
    compareSeal: compareIndex >= 0 ? argv[compareIndex + 1] : null,
    version
  };
}

async function main({ argv = process.argv.slice(2), fetchImpl = fetch } = {}) {
  const flags = parseFlags(argv);
  const definition = readDefinition();
  const rows = await exporter.fetchStoredPackages({ fetchImpl, window: WINDOW, definition, component: definition.component });
  const versions = [...new Set(rows.map((row) => row.dataset_version || row.package_version))];
  if (versions.length !== 1) throw new Error(`the window holds more than one dataset version (${versions.join(', ')})`);
  const version = versions[0];
  if (flags.version !== null && flags.version !== version) {
    throw new Error(`--version ${flags.version} was asked for, but storage holds version ${version}`);
  }
  const manifest = await fetchManifest({ fetchImpl, ingestionRunId: rows[0].ingestion_run_id });
  manifest.executions = executionsForRun({ ingestionRunId: manifest.ingestion_run_id, runKey: manifest.run_key });
  const document = await buildSeal({
    rows,
    definition,
    manifest,
    executions: manifest.executions,
    sealedAtUtc: new Date().toISOString()
  });
  const file = sealFileFor({ version, dir: flags.dir });
  const relative = relativeToRoot(file);
  const identity = document.identity;

  if (flags.compareSeal) {
    const other = JSON.parse(fs.readFileSync(path.resolve(flags.compareSeal), 'utf8'));
    const sameManifest = other.manifest_sha256 === identity.manifest_sha256;
    const sameIdentity = other.identity_sha256 === identity.identity_sha256;
    process.stdout.write(
      `${path.resolve(flags.compareSeal)}\nproducer manifest ${identity.manifest_sha256}\nother    manifest ${other.manifest_sha256}\n` +
        `producer identity ${identity.identity_sha256}\nother    identity ${other.identity_sha256}\n` +
        `${sameManifest && sameIdentity ? 'the two seals name one dataset' : 'the two seals disagree'}\n`
    );
    return sameManifest && sameIdentity ? 0 : 1;
  }

  if (flags.check) {
    const read = seal.readSealFile(file);
    if (!read.present) {
      process.stderr.write(`no seal at ${relative}; run npm run seal:dataset-identity -- --write\n`);
      return 1;
    }
    if (read.error) {
      process.stderr.write(`${relative} cannot be read: ${read.error}\n`);
      return 1;
    }
    const comparison = seal.compareSeal(read.seal, identity);
    process.stdout.write(
      `${relative}: ${comparison.status} (${comparison.decision})\n` +
        `stored identity ${identity.identity_sha256}\nsealed identity ${comparison.sealed_identity_sha256}\n`
    );
    for (const problem of comparison.problems) process.stdout.write(`  ${problem}\n`);
    return comparison.identity_reproduced ? 0 : 1;
  }

  if (flags.write) {
    try {
      const result = seal.writeSeal({ file, seal: document });
      process.stdout.write(`${relative}: ${result.reason}\n${describe(document, relative)}\n`);
      return 0;
    } catch (error) {
      process.stderr.write(`${error.code || 'error'}: ${error.message}\n`);
      return 1;
    }
  }

  const read = seal.readSealFile(file);
  process.stdout.write(`${describe(document, relative)}\n`);
  if (read.present && read.seal) {
    const comparison = seal.compareSeal(read.seal, identity);
    process.stdout.write(`existing seal: ${comparison.status} (${comparison.decision})\n`);
    for (const problem of comparison.problems) process.stdout.write(`  ${problem}\n`);
  } else {
    process.stdout.write('no seal exists yet; --write creates it, and it can never be changed afterwards\n');
  }
  return 0;
}

if (require.main === module) {
  main()
    .then((code) => {
      if (code !== 0) process.exitCode = code;
    })
    .catch((error) => {
      process.stderr.write(`seal_dataset_version: ${error.message}\n`);
      process.exitCode = 1;
    });
}

module.exports = {
  ATTEMPTS_FILE,
  INPUT,
  SEAL_DIR,
  buildSeal,
  describe,
  executionsForRun,
  fetchJson,
  fetchManifest,
  main,
  parseFlags,
  relativeToRoot,
  sealFileFor
};

