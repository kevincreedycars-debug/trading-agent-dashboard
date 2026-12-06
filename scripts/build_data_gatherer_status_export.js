'use strict';

// The gatherer's published status metadata, built from what storage holds and nothing else.
//
// Two corrections ride here, both independent of any collection decision:
//
//   1. It names the sealed dataset identity - the version, the identity digest, the ingestion run that
//      wrote the packages and each package's id and content digest - so a reader can check the status
//      against storage instead of trusting a version number.
//   2. It publishes no source value. The previous status carried six numeric DGS2 readings; a raw
//      redistribution right has not been established, so each package is published as a presence, a
//      release state and an observation date. The redaction is recorded in the document itself.
//
// The status is a projection, not a second store: the identity comes from the seal, the session fields
// come from the stored rows, and the attempt counts come from the attempts ledger.

const fs = require('node:fs');
const path = require('node:path');

const seal = require('../lib/data_gatherer_first_slice/dataset_seal');
const { FULL_WINDOW, WINDOW, readDefinition, secret } = require('./run_data_gatherer_dgs2_first_slice');
const { ATTEMPTS_FILE, INPUT } = require('./seal_dataset_version');

const root = path.resolve(__dirname, '..');
const SCHEMA_VERSION = 'data-gatherer-dgs2-status-export-v1';
const OUT_FILE = 'automation/n8n/data-gatherer-dgs2-status-export.v1.json';
// The seal this status must reproduce is the one for the version storage holds. Naming version 3 here
// was right while version 3 was current and became a false statement the moment version 4 was stored:
// a status pinned to an older version describes a dataset that storage no longer returns.
const sealFileFor = (version) => `datasets/${INPUT}.v${version}.seal.json`;
const TABLE = 'data_gatherer_current_session_packages';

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

function readJson(relative) {
  const file = path.join(root, relative);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
}

/** One row per packaged session: identity, release state and the four session fields. No value. */
function sessionRow(row) {
  const inner = (row.package && row.package.package) || {};
  const value = inner.value || null;
  return {
    session_date: row.session_date,
    package_id: row.package_id,
    content_sha256: row.content_sha256,
    source_status: row.source_status,
    input_completeness: row.input_completeness,
    input_verification: row.input_verification,
    decision_status: row.decision_status,
    label_availability: row.label_availability,
    observation_date: row.source_observation_date || null,
    value_present: typeof (value && value.value) === 'number',
    release_at_utc: row.source_release_at ? new Date(Date.parse(row.source_release_at)).toISOString() : null,
    clock_verified: value ? value.clock_verified === true : false,
    staleness_business_days: value && Number.isInteger(value.staleness_business_days) ? value.staleness_business_days : null,
    component_complete: row.component_complete === true,
    is_complete_dataset: false
  };
}

function identityBlock({ definition, rows, sealDocument, sealFile }) {
  const versions = [...new Set(rows.map((row) => row.package_version))];
  if (versions.length !== 1 || versions[0] !== sealDocument.dataset_version) {
    throw new Error(`storage holds version(s) ${versions.join(', ')}, but the seal fixes version ${sealDocument.dataset_version}`);
  }
  const identity = seal.identityOf({
    input: INPUT,
    componentId: definition.component.id,
    datasetVersion: versions[0],
    rows
  });
  const comparison = seal.compareSeal(sealDocument, identity);
  if (!comparison.identity_reproduced) {
    throw new Error(`the stored rows do not reproduce the seal: ${comparison.status}; ${comparison.problems.join('; ')}`);
  }
  return {
    version: sealDocument.dataset_version,
    identity_sha256: sealDocument.identity.identity_sha256,
    manifest_sha256: sealDocument.identity.manifest_sha256,
    package_count: sealDocument.identity.package_count,
    sealed_at_utc: sealDocument.sealed_at_utc,
    seal_file: sealFile,
    manifest: {
      run_key: sealDocument.manifest.run_key,
      ingestion_run_id: sealDocument.manifest.ingestion_run_id,
      bundle_sha256: sealDocument.manifest.bundle_sha256,
      retrieval_status: sealDocument.manifest.retrieval_status,
      completed_at: sealDocument.manifest.completed_at,
      executing_ids: (sealDocument.manifest.executions || []).map((entry) => entry.execution_id)
    }
  };
}


function buildStatus({ definition, rows, sealDocument, sealFile, attempts, window = FULL_WINDOW, exportedAtUtc }) {
  if (!Array.isArray(rows) || !rows.length) throw new Error('no stored session rows were returned');
  if (!sealDocument) throw new Error('a seal is required: a status that names no sealed identity is what this export corrects');
  const sessions = rows.map(sessionRow).sort((left, right) => left.session_date.localeCompare(right.session_date));
  return {
    schema_version: SCHEMA_VERSION,
    publisher: 'historical data gatherer, read from storage',
    exported_at_utc: exportedAtUtc,
    exported_from: `supabase:${TABLE}`,
    assignment: { id: definition.assignment.id, version: definition.assignment.version },
    component: {
      id: definition.component.id,
      series_key: definition.component.series_key,
      label: 'DGS2 - 2-year constant maturity par yield, H.15 release 18'
    },
    window,
    dataset: identityBlock({ definition, rows, sealDocument, sealFile }),
    coverage: {
      packaged_sessions: sessions.length,
      requested_sessions: 521,
      complete_dataset: false,
      wording: `DGS2: ${sessions.length} sessions packaged out of 521 requested`,
      model_coverage_wording: 'complete-model coverage 0 of 521 sessions ready',
      note: 'a packaged session is not a ready morning: the book declares nine inputs and a six-observation lookback'
    },
    sessions,
    attempts: attempts
      ? {
          file: ATTEMPTS_FILE,
          covers: 'versions 1-3 (2026-12-02 and 2026-12-03); the version-4 collection is recorded on its own ingestion run',
          total: attempts.counts.total,
          counts: attempts.counts,
          never_stored_ids: attempts.package_ids_never_stored.reduce((sum, entry) => sum + entry.package_ids.length, 0),
          note: 'attempts are kept beside the seal; an execution that inserted nothing is not the dataset'
        }
      : null,
    redactions: [
      {
        field: 'source_value',
        replaced_with: 'value_present',
        where: 'sessions[].value_present',
        reason:
          'the raw redistribution right for the FRED/ALFRED series is not established, so this status publishes presence, release state and observation date rather than the reading'
      }
    ],
    blocked: [
      'public raw redistribution of the FRED/ALFRED series is not established: this status carries no source value',
      'one component of the nine declared inputs is packaged: the other sources remain unauthorised and their decisions open',
      'complete-model coverage is 0 of 521 sessions: a packaged session is not a ready morning'
    ]
  };
}


async function fetchSessionRows({ fetchImpl, definition, window = FULL_WINDOW }) {
  const query = [
    `assignment_id=eq.${encodeURIComponent(definition.assignment.id)}`,
    `assignment_version=eq.${encodeURIComponent(definition.assignment.version)}`,
    `component_id=eq.${encodeURIComponent(definition.component.id)}`,
    `session_date=gte.${window.start}`,
    `session_date=lte.${window.end}`,
    'select=*'
  ].join('&');
  return fetchJson({ fetchImpl, pathAndQuery: `${TABLE}?${query}` });
}

async function main({ fetchImpl = fetch, argv = process.argv.slice(2) } = {}) {
  const check = argv.includes('--check');
  const definition = readDefinition();
  // One read over the assignment's own window, then the seal for the version that read returns. The
  // seal's scope decides the rows the status is built from, so a status can never describe six packages
  // while claiming to be the dataset the seal names.
  const probe = await fetchSessionRows({ fetchImpl, definition, window: FULL_WINDOW });
  if (!Array.isArray(probe) || !probe.length) throw new Error('storage returned no session package');
  const versions = [...new Set(probe.map((row) => row.package_version))];
  if (versions.length !== 1) throw new Error(`storage holds more than one dataset version (${versions.join(', ')})`);
  const sealFile = sealFileFor(versions[0]);
  const sealed = seal.readSealFile(path.join(root, sealFile));
  if (!sealed.present) throw new Error(`no seal at ${sealFile}`);
  if (sealed.error) throw new Error(`${sealFile} cannot be read: ${sealed.error}`);
  const scope = seal.scopeOf(sealed.seal);
  const window = scope && scope.window ? { ...scope.window } : { ...FULL_WINDOW };
  const rows = window.start === FULL_WINDOW.start && window.end === FULL_WINDOW.end
    ? probe
    : await fetchSessionRows({ fetchImpl, definition, window });
  const ledger = readJson(ATTEMPTS_FILE);
  const status = buildStatus({
    definition,
    rows,
    sealDocument: sealed.seal,
    sealFile,
    attempts: ledger ? ledger.attempts : null,
    window,
    exportedAtUtc: new Date().toISOString()
  });
  const target = path.join(root, OUT_FILE);
  if (check) {
    if (!fs.existsSync(target)) {
      process.stderr.write(`missing ${OUT_FILE}\n`);
      return 1;
    }
    const written = JSON.parse(fs.readFileSync(target, 'utf8').replace(/\r\n/g, '\n'));
    const same = written.dataset.identity_sha256 === status.dataset.identity_sha256;
    process.stdout.write(
      `${OUT_FILE}: identity ${same ? 'matches' : 'differs'} (${status.dataset.identity_sha256.slice(0, 16)}...), ` +
        `${written.sessions.length} session(s) written, ${status.sessions.length} stored\n`
    );
    return same ? 0 : 1;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, `${JSON.stringify(status, null, 2)}\n`, 'utf8');
  process.stdout.write(
    `${OUT_FILE} written: dataset v${status.dataset.version}, identity ${status.dataset.identity_sha256.slice(0, 16)}..., ` +
      `${status.sessions.length} session(s), source values published: 0\n`
  );
  return 0;
}

if (require.main === module) {
  main()
    .then((code) => {
      if (code !== 0) process.exitCode = code;
    })
    .catch((error) => {
      process.stderr.write(`build_data_gatherer_status_export: ${error.message}\n`);
      process.exitCode = 1;
    });
}

module.exports = {
  OUT_FILE,
  SCHEMA_VERSION,
  buildStatus,
  fetchSessionRows,
  identityBlock,
  main,
  sessionRow
};

