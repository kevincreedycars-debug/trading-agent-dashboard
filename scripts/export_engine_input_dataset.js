'use strict';

// Export the stored DGS2 session packages as the bundle the backtester's own input loader reads.
//
// The engine does not read Supabase and must not start doing so: its input path reads evidence bundles
// from a dataset directory, one file per declared input. This script is the join between the two. It
// reads the six stored packages from `data_gatherer_current_session_packages`, re-derives each package's
// `content_sha256` from the stored document so a drifted row cannot be exported as if it were intact,
// applies the transform the engine's own contract declares for the input, and writes one bundle.
//
// Two things this deliberately does not do. It does not decide a dataset version: the version is read
// from the stored rows and must be the single version the whole window shares, or the export refuses.
// And it does not repair a package: a package whose stored value is absent, whose hash does not reproduce,
// or whose observation is not dated before its own session is exported with the absence named in the
// record, so the engine's loader sees the gap instead of a filled number.
//
// Raw source values are written to the output file only because an engine input cannot be consumed
// without them. The file is engine input evidence, not a published data product: the redistribution
// right for the ALFRED archival is still unresolved and is recorded in the bundle's blocked list.

const fs = require('node:fs');
const path = require('node:path');

const sessionPackage = require('../lib/data_gatherer_first_slice/session_package');
// The session input cutoff is read from the shared contract, not re-derived: the exporter must hold
// an operand to the same instant the package builder held the session's level to.
const { sessionInputCutoffAtUtc } = sessionPackage;
const datasetSeal = require('../lib/data_gatherer_first_slice/dataset_seal');
const { ASSIGNMENT_DIR, WINDOW, readDefinition, secret } = require('./run_data_gatherer_dgs2_first_slice');

const TABLE = 'data_gatherer_current_session_packages';
const SCHEMA_VERSION = 'data-gatherer-engine-input-dataset-v1';
const ENGINE_INPUT = 'front';
const SEAL_DIR = 'datasets';
const SEAL_FILE = (input, version) => `${SEAL_DIR}/${input}.v${version}.seal.json`;
const ENGINE_DECLARED = Object.freeze({
  source: 'Federal Reserve H.15',
  instrument: 'DGS2',
  transform: '5 completed observation intervals, bp',
  min_operands: 6
});

// Postgres returns `2026-11-23T05:00:00+00:00` where the builder hashed `2026-11-23T05:00:00.000Z`,
// so the instant is normalised before it is hashed. Same rule as the read-back verifier.
function isoInstant(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

function contentSha256Of(document) {
  return datasetSeal.contentSha256Of(document);
}

function readConfig() {
  return JSON.parse(fs.readFileSync(path.join(ASSIGNMENT_DIR, 'assignment.config.json'), 'utf8'));
}

async function fetchStoredPackages({ fetchImpl = fetch, window, definition, component, table = TABLE, packageVersion = null } = {}) {
  if (!definition || !component) throw new Error('a slice definition is required');
  const url = secret('SUPABASE_URL').replace(/\/$/, '');
  const key = secret('SUPABASE_SERVICE_ROLE_KEY');
  const query = [
    `assignment_id=eq.${encodeURIComponent(definition.assignment.id)}`,
    `assignment_version=eq.${encodeURIComponent(definition.assignment.version)}`,
    `component_id=eq.${encodeURIComponent(component.id)}`,
    `session_date=gte.${window.start}`,
    `session_date=lte.${window.end}`,
    ...(Number.isInteger(packageVersion) ? [`package_version=eq.${packageVersion}`] : []),
    'select=*'
  ].join('&');
  const response = await fetchImpl(`${url}/rest/v1/${table}?${query}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` }
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`GET ${table} -> ${response.status} ${text.slice(0, 300)}`);
  const rows = JSON.parse(text);
  if (!Array.isArray(rows)) throw new Error(`GET ${table} did not return an array`);
  return rows.sort((left, right) => String(left.session_date).localeCompare(String(right.session_date)));
}

// The stored observation list is the operand evidence: every row is a dated original FRED print the
// package already carries, with its own release instant. Nothing is fetched to build an operand.
//
// An operand is usable only if the publisher had released it by the session's 05:00 Europe/London
// input cutoff, which is the same rule `selectObservation` applies when the package picks the
// session's level. Selecting by observation date instead - `row.date <= sessionDate` - admitted the
// observation dated the session date itself. The H.15 print for a date appears at 16:15 ET on that
// date, 16h15m after the winter cutoff, and ALFRED stamps that observation's first vintage at 00:00
// America/New_York on the next business day (`AVAILABILITY_RULE` in
// lib/data_gatherer_first_slice/dgs2_slice.js) - 24h after the cutoff. The declared transform
// therefore read one value that did not exist at the input instant, and did so for 517 of the 521
// stored sessions. The date rule is replaced rather than kept beside the cutoff rule, because two
// rules for one input is how the two halves of this pipeline came to disagree.
function operandsFor(observations, sessionDate) {
  const cutoffAtUtc = sessionInputCutoffAtUtc(sessionDate);
  const cutoffMs = Date.parse(cutoffAtUtc);
  const rows = (Array.isArray(observations) ? observations : [])
    .filter((row) => row && typeof row.value === 'number' && Number.isFinite(row.value))
    // A row with no parseable release instant cannot be shown to have been available, so it is not
    // an operand. This is the same refusal `selectObservation` makes, for the same reason.
    .filter((row) => Number.isFinite(Date.parse(row.release_at_utc || '')))
    .filter((row) => Date.parse(row.release_at_utc) <= cutoffMs)
    .sort((left, right) => String(left.date).localeCompare(String(right.date)));
  const winnowed = rows.slice(Math.max(0, rows.length - ENGINE_DECLARED.min_operands));
  return winnowed.map((row) => ({
    value: row.value,
    observed_at_utc: isoInstant(row.release_at_utc),
    published_at_utc: isoInstant(row.release_at_utc),
    vintage: `first-publication:${row.date}`,
    source_observation_id: row.source_observation_id || null,
    clock_verified: row.clock_verified === true
  }));
}

function transformOf(operands) {
  if (operands.length < ENGINE_DECLARED.min_operands) {
    return {
      value: null,
      reason:
        `${operands.length} observation(s) behind the reading, ${ENGINE_DECLARED.min_operands} required by the ` +
        `declared "${ENGINE_DECLARED.transform}" transform, so no change is computed`
    };
  }
  const first = operands[0].value;
  const last = operands[operands.length - 1].value;
  return { value: Math.round((last - first) * 1000000) / 10000, reason: null };
}

/** One record per stored package, in the shape `input_preparation.validateBundle` already checks. */
function recordFor(row, version) {
  const document = row.package;
  const inner = document.package;
  const observation = inner.value || null;
  const derived = transformOf(operandsFor(document.observations, row.session_date));
  const release = observation ? isoInstant(observation.release_at_utc) : null;
  return {
    session_date: row.session_date,
    value: derived.value,
    // The level the package selected at the cutoff, kept beside the derived change: a reader can see
    // that a value was stored even when the six-observation transform cannot be computed from the
    // window the slice holds. `value` above is what the engine's declared transform produces.
    stored_level: observation
      ? {
          value: observation.value,
          observation_date: observation.date,
          released_at_utc: release,
          revision_tag: observation.revision_tag || null,
          clock_verified: observation.clock_verified === true,
          source_status: inner.source_status || null
        }
      : null,
    observed_at_utc: release,

    published_at_utc: release,
    received_at_utc: isoInstant(inner.retrieval && inner.retrieval.retrieved_at_utc),
    vintage: observation ? `first-publication:${observation.date}` : null,
    original: true,
    clock_verified: observation ? observation.clock_verified === true : false,
    clock_basis: observation ? observation.clock_basis || null : null,
    value_absent_reason: derived.reason || (observation ? null : 'the package stores no selected observation'),
    package: {
      package_id: row.package_id,
      content_sha256: row.content_sha256,
      sha256_reproduced: contentSha256Of(document) === row.content_sha256,
      dataset_version: version,
      source_status: inner.source_status || null,
      session_status: inner.session_status || null,
      component_complete: inner.component_complete === true,
      observation_date: observation ? observation.date : null,
      value_present: typeof (observation && observation.value) === 'number'
    }
  };
}

function buildDataset({ rows, definition, window, readAt, seal = null, sealFile = null }) {
  if (!Array.isArray(rows) || !rows.length) throw new Error('no stored package rows were returned');
  // Storage names the field `package_version`; the dashboard's published gatherer status calls the same
  // number `dataset_version`. One number, read from the row and never assigned here.
  const versions = [...new Set(rows.map((row) => row.dataset_version || row.package_version))];
  if (versions.some((version) => version === undefined || version === null)) {
    throw new Error('a stored row carries no package version, so the dataset version cannot be named');
  }
  if (versions.length !== 1) {
    throw new Error(`the window holds more than one dataset version (${versions.join(', ')}); one export is one version`);
  }
  const version = versions[0];
  const documents = rows.filter((row) => row.package && typeof row.package.package === 'object');
  if (documents.length !== rows.length) {
    throw new Error(`${rows.length - documents.length} stored row(s) carry no package document`);
  }
  const records = rows.map((row) => recordFor(row, version));
  const reproduced = records.filter((record) => record.package.sha256_reproduced).length;
  // The sealed identity is what makes this file a dataset rather than a snapshot of whatever storage
  // returned at read time. A sealed version whose stored packages differ from the seal is refused by
  // name here, so a changed package set cannot be exported under a version that was sealed to another.
  const identity = datasetSeal.identityOf({
    input: ENGINE_INPUT,
    componentId: definition.component.id,
    datasetVersion: version,
    rows
  });
  const sealComparison = seal ? datasetSeal.compareSeal(seal, identity) : null;
  if (sealComparison && !sealComparison.identity_reproduced) {
    throw new Error(
      `dataset version ${version} is sealed as ${sealComparison.sealed_identity_sha256}, but storage reproduces ` +
        `${identity.identity_sha256}: ${sealComparison.status} (${sealComparison.decision}). ` +
        `${sealComparison.problems.join('; ')}`
    );
  }
  return {
    schema_version: SCHEMA_VERSION,
    input: ENGINE_INPUT,
    source: ENGINE_DECLARED.source,
    instrument: ENGINE_DECLARED.instrument,
    transform: ENGINE_DECLARED.transform,
    dataset: {
      provider: 'data-gatherer',
      component_id: definition.component.id,
      series_key: definition.component.series_key,
      assignment: { id: definition.assignment.id, version: definition.assignment.version },
      dataset_version: version,
      read_via: `supabase:${TABLE}`,
      read_at_utc: readAt,
      window: { start: window.start, end: window.end, sessions: records.length },
      packages: records.map((record) => ({
        session_date: record.session_date,
        package_id: record.package.package_id,
        content_sha256: record.package.content_sha256,
        source_status: record.package.source_status,
        session_status: record.package.session_status
      })),
      hashes_reproduced: reproduced,
      identity: {
        schema_version: identity.schema_version,
        identity_sha256: identity.identity_sha256,
        manifest_sha256: identity.manifest_sha256,
        package_count: identity.package_count,
        sealed: Boolean(seal),
        sealed_at_utc: seal ? seal.sealed_at_utc : null,
        seal_file: sealFile
      },
      seal_status: sealComparison ? sealComparison.status : datasetSeal.COMPARISON.NO_SEAL,
      records_with_a_value: records.filter((record) => typeof record.value === 'number').length,
      blocked: [
        'redistribution: the ALFRED archival terms are not established, so this file is engine input evidence and not a published data product',
        'release clock: the stored packages record clock_verified false, so each value is dated by the publisher release instant and the 05:00 cutoff check is not established by this dataset',
        'scope: one component of the 25-factor book; is_complete_dataset is false on every package and no package stands in for the other eight declared inputs'
      ],
      note:
        'one file per declared input, in the directory the engine loader reads; the version is the stored one and is never assigned here'
    },
    records
  };
}

function summarise(dataset, file) {
  const lines = [
    `dataset ${dataset.dataset.provider} v${dataset.dataset.dataset_version} for input ${dataset.input} -> ${file}`,
    `packages read: ${dataset.records.length}; hashes reproduced: ${dataset.dataset.hashes_reproduced}`,
    `identity ${dataset.dataset.identity.identity_sha256} (${dataset.dataset.seal_status}, sealed ${
      dataset.dataset.identity.sealed ? 'yes' : 'no'
    }${dataset.dataset.identity.seal_file ? ` as ${dataset.dataset.identity.seal_file}` : ''})`,
    `records carrying a value: ${dataset.dataset.records_with_a_value}`
  ];
  for (const record of dataset.records) {
    lines.push(
      `  ${record.session_date} ${record.package.package_id} sha256 ${String(record.package.content_sha256).slice(0, 12)}... ` +
        `value ${record.value === null ? 'absent (' + record.value_absent_reason + ')' : 'present'}`
    );
  }
  return lines.join('\n');
}

async function main({ window = WINDOW, fetchImpl = fetch, out = null, check = false } = {}) {
  const definition = readDefinition();
  const config = readConfig();
  let rows = await fetchStoredPackages({ fetchImpl, window, definition, component: definition.component });
  const versions = [...new Set(rows.map((row) => row.dataset_version || row.package_version))];
  if (versions.length !== 1) {
    throw new Error(`the window holds ${versions.length} dataset versions; an export is one sealed version`);
  }
  const version = versions[0];
  const sealFile = SEAL_FILE(ENGINE_INPUT, version);
  const sealed = datasetSeal.readSealFile(path.join(path.resolve(__dirname, '..'), sealFile));
  if (!sealed.present) {
    throw new Error(`no seal at ${sealFile}; run npm run seal:dataset-identity -- --write first, so the export names one package set`);
  }
  if (sealed.error) throw new Error(`${sealFile} cannot be read: ${sealed.error}`);
  // The seal names the scope it fixes. Reading a narrower window than the seal covers and calling the
  // result "the sealed version" would describe six packages as if they were the 521 the seal names, so
  // the read is widened to the sealed scope rather than the seal being compared against a subset.
  const sealedScope = datasetSeal.scopeOf(sealed.seal);
  let scopeWindow = window;
  if (sealedScope && sealedScope.window && (sealedScope.window.start !== window.start || sealedScope.window.end !== window.end)) {
    scopeWindow = { ...sealedScope.window };
    rows = await fetchStoredPackages({ fetchImpl, window: scopeWindow, definition, component: definition.component });
    const scopeVersions = [...new Set(rows.map((row) => row.dataset_version || row.package_version))];
    if (scopeVersions.length !== 1 || scopeVersions[0] !== version) {
      throw new Error(
        `the seal fixes version ${version} over ${scopeWindow.start}..${scopeWindow.end}; storage holds ` +
          `version(s) ${scopeVersions.join(', ')} over that window`
      );
    }
    process.stdout.write(
      `read widened to the sealed scope ${scopeWindow.start}..${scopeWindow.end} ` +
        `(${sealedScope.sessions_expected} sessions declared by the seal)\n`
    );
  }
  const dataset = buildDataset({
    rows,
    definition,
    window: scopeWindow,
    readAt: new Date().toISOString(),
    seal: sealed.seal,
    sealFile
  });
  if (config.first_slice && config.first_slice.sessions !== undefined) {
    dataset.dataset.plan_sessions = config.first_slice.sessions;
  }
  if (check) {
    if (!out) throw new Error('--check needs --out, so the written file can be compared with the seal');
    const written = JSON.parse(fs.readFileSync(out, 'utf8'));
    const writtenIdentity = (written.dataset && written.dataset.identity) || {};
    const writtenIds = (written.records || []).map((record) => (record.package || {}).package_id);
    const expectedIds = dataset.records.map((record) => record.package.package_id);
    const reproduced =
      writtenIdentity.identity_sha256 === dataset.dataset.identity.identity_sha256 &&
      writtenIdentity.manifest_sha256 === dataset.dataset.identity.manifest_sha256;
    const sameIds = writtenIds.length === expectedIds.length && writtenIds.every((id, index) => id === expectedIds[index]);
    process.stdout.write(
      `${out}: ${reproduced && sameIds ? 'reproduces the sealed identity' : 'does not reproduce the sealed identity'}\n` +
        `identity ${dataset.dataset.identity.identity_sha256}\nwritten ${writtenIdentity.identity_sha256 || 'none'}\n` +
        `manifest ${dataset.dataset.identity.manifest_sha256}\nwritten ${writtenIdentity.manifest_sha256 || 'none'}\n` +
        `packages ${expectedIds.length}; identical ids: ${sameIds}\n`
    );
    return { dataset, reproduced: reproduced && sameIds };
  }
  if (!out) {
    process.stdout.write(summarise(dataset, '(not written)') + '\n');
    return dataset;
  }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(dataset, null, 2) + '\n', 'utf8');
  process.stdout.write(summarise(dataset, out) + '\n');
  if (dataset.dataset.hashes_reproduced !== dataset.records.length) {
    throw new Error('a stored package hash did not reproduce; the export must not be committed');
  }
  return dataset;
}

// One entry point only. A second `require.main` block used to sit below this one and called `main({ out })`
// without `check`, so `--check` compared the written file against the seal and then overwrote it - the check
// wrote. The duplicate is removed rather than left beside this one.
if (require.main === module) {
  const args = process.argv.slice(2);
  const outIndex = args.indexOf('--out');
  const out = outIndex >= 0 ? path.resolve(args[outIndex + 1]) : null;
  main({ out, check: args.includes('--check') })
    .then((result) => {
      if (result && result.reproduced === false) process.exitCode = 1;
    })
    .catch((error) => {
      process.stderr.write(`export_engine_input_dataset: ${error.message}\n`);
      process.exitCode = 1;
    });
}

module.exports = {
  TABLE,
  SCHEMA_VERSION,
  ENGINE_INPUT,
  ENGINE_DECLARED,
  SEAL_DIR,
  SEAL_FILE,
  fetchStoredPackages,
  operandsFor,
  transformOf,
  recordFor,
  buildDataset,
  main
};


