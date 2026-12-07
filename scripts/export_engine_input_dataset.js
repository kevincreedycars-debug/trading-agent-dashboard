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
// A caller may *pin* the version it expects (`--dataset-version 4`); a pin is a claim to be checked
// against the stored rows, never a value written over them.
// And it does not repair a package: a package whose stored value is absent, whose hash does not reproduce,
// or whose observation is not dated before its own session is exported with the absence named in the
// record, so the engine's loader sees the gap instead of a filled number.
//
// Raw source values are written to the output file only because an engine input cannot be consumed
// without them. The file is engine input evidence, not a published data product: the redistribution
// right for the ALFRED archival is still unresolved and is recorded in the bundle's blocked list.
//
// Where the file goes matters. A full-window export carries every stored value, so it belongs in a
// private engine input location that git ignores - `.local/engine-input/gatherer/` by convention - and
// never in `data/`, whose contents are published. What is published is identity and status evidence:
// package ids, content digests, counts and the consumer's record, none of which carry an observation
// value. This script writes only the file it is told to write.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const sessionPackage = require('../lib/data_gatherer_first_slice/session_package');
const { ASSIGNMENT_DIR, WINDOW, readDefinition, secret } = require('./run_data_gatherer_dgs2_first_slice');

const TABLE = 'data_gatherer_current_session_packages';
const SCHEMA_VERSION = 'data-gatherer-engine-input-dataset-v1';
const ENGINE_INPUT = 'front';
/** The committed record of the requested period, so `--window full` is read rather than retyped. */
const WINDOW_PATH = 'data/usd-layer1-inputs/window-v1.json';
const ENGINE_DECLARED = Object.freeze({
  source: 'Federal Reserve H.15',
  instrument: 'DGS2',
  transform: '5 completed observation intervals, bp',
  min_operands: 6
});

/**
 * The requested two-year period, as `window-v1.json` records it: the owner's dates, which do not move
 * because a source's coverage stops elsewhere. Read from the committed artefact so the export's full
 * window cannot drift from the window the contract and the gatherer both state.
 */
function fullWindow() {
  const document = JSON.parse(fs.readFileSync(path.join(__dirname, '..', WINDOW_PATH), 'utf8'));
  const window = document.window || {};
  if (!window.start || !window.end) {
    throw new Error(`${WINDOW_PATH} names no requested period, so --window full cannot be resolved`);
  }
  return { start: window.start, end: window.end };
}

function argumentValue(argv, flag) {
  const joined = (argv.find((argument) => argument.startsWith(`${flag}=`)) || '').split('=')[1];
  const index = argv.indexOf(flag);
  return index >= 0 ? argv[index + 1] : joined;
}

/**
 * `--window full` for the requested period, `--window 2026-11-23..2026-11-30` for a named slice, and
 * the first slice when the flag is absent. A window that cannot be read is refused by name.
 */
function windowFromArgv(argv = process.argv, { defaultWindow = WINDOW } = {}) {
  const raw = argumentValue(argv, '--window');
  if (raw === undefined || raw === '') return { ...defaultWindow };
  if (raw === 'full') return fullWindow();
  const match = /^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/.exec(String(raw));
  if (!match) throw new Error(`--window ${JSON.stringify(raw)} is neither "full" nor "<start>..<end>"`);
  if (match[1] > match[2]) throw new Error(`--window ${JSON.stringify(raw)} ends before it starts`);
  return { start: match[1], end: match[2] };
}

/**
 * `--dataset-version 4` pins the version the caller expects storage to hold. Absent means "whatever the
 * stored rows say", which is how the first slice was exported. A pin filters the read and is then checked
 * against the version the rows carry: a filter the store ignores would let another version's values into
 * the file.
 */
function datasetVersionFromArgv(argv = process.argv) {
  const raw = argumentValue(argv, '--dataset-version');
  if (raw === undefined || raw === '') return null;
  if (!/^\d+$/.test(String(raw))) throw new Error(`--dataset-version ${JSON.stringify(raw)} is not a whole number`);
  return Number(raw);
}

function sha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

// Postgres returns `2026-11-23T05:00:00+00:00` where the builder hashed `2026-11-23T05:00:00.000Z`,
// so the instant is normalised before it is hashed. Same rule as the read-back verifier.
function isoInstant(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

function contentSha256Of(document) {
  if (!document || !document.package) throw new Error('a stored package document is required');
  const { package_id: packageId, content_sha256: contentSha, ...inner } = document.package;
  return sha256(sessionPackage.stableStringify({ ...document, package: { ...inner, generated_at_utc: null } }));
}

function readConfig() {
  return JSON.parse(fs.readFileSync(path.join(ASSIGNMENT_DIR, 'assignment.config.json'), 'utf8'));
}

/** The PostgREST filter this export reads with, so the version pin is a string a test can inspect. */
function storedPackagesQuery({ definition, component, window, datasetVersion = null } = {}) {
  if (!definition || !component) throw new Error('a slice definition is required');
  return [
    `assignment_id=eq.${encodeURIComponent(definition.assignment.id)}`,
    `assignment_version=eq.${encodeURIComponent(definition.assignment.version)}`,
    `component_id=eq.${encodeURIComponent(component.id)}`,
    `session_date=gte.${window.start}`,
    `session_date=lte.${window.end}`,
    ...(datasetVersion === null ? [] : [`package_version=eq.${datasetVersion}`]),
    'select=*'
  ].join('&');
}

async function fetchStoredPackages({ fetchImpl = fetch, window, definition, component, datasetVersion = null } = {}) {
  if (!definition || !component) throw new Error('a slice definition is required');
  const url = secret('SUPABASE_URL').replace(/\/$/, '');
  const key = secret('SUPABASE_SERVICE_ROLE_KEY');
  const query = storedPackagesQuery({ definition, component, window, datasetVersion });
  const response = await fetchImpl(`${url}/rest/v1/${TABLE}?${query}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` }
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`GET ${TABLE} -> ${response.status} ${text.slice(0, 300)}`);
  const rows = JSON.parse(text);
  if (!Array.isArray(rows)) throw new Error(`GET ${TABLE} did not return an array`);
  return rows.sort((left, right) => String(left.session_date).localeCompare(String(right.session_date)));
}

// The stored observation list is the operand evidence: every row is a dated original FRED print the
// package already carries, with its own release instant. Nothing is fetched to build an operand.
function operandsFor(observations, upToDate) {
  const rows = (Array.isArray(observations) ? observations : [])
    .filter((row) => row && typeof row.value === 'number' && Number.isFinite(row.value) && row.date <= upToDate)
    .sort((left, right) => String(left.date).localeCompare(String(right.date)));
  const winnowed = rows.slice(Math.max(0, rows.length - ENGINE_DECLARED.min_operands));
  return winnowed.map((row) => ({
    value: row.value,
    observed_at_utc: isoInstant(row.release_at_utc) || `${row.date}T00:00:00.000Z`,
    published_at_utc: isoInstant(row.release_at_utc) || `${row.date}T00:00:00.000Z`,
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

function buildDataset({ rows, definition, window, readAt, datasetVersion = null }) {
  if (!Array.isArray(rows) || !rows.length) {
    throw new Error(
      `no stored package rows were returned${datasetVersion === null ? '' : ` for dataset version ${datasetVersion}`} in ${window.start}..${window.end}`
    );
  }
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
  // The pin is a claim about the store, checked against what the store returned. A caller that asked for
  // version 4 and was handed another version's rows is refused rather than given a file labelled 4.
  if (datasetVersion !== null && Number(version) !== Number(datasetVersion)) {
    throw new Error(`dataset version ${datasetVersion} was pinned but the stored rows carry version ${version}`);
  }
  const documents = rows.filter((row) => row.package && typeof row.package.package === 'object');
  if (documents.length !== rows.length) {
    throw new Error(`${rows.length - documents.length} stored row(s) carry no package document`);
  }
  const records = rows.map((row) => recordFor(row, version));
  const reproduced = records.filter((record) => record.package.sha256_reproduced).length;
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
      pinned_version: datasetVersion === null ? null : datasetVersion,
      packages: records.map((record) => ({
        session_date: record.session_date,
        package_id: record.package.package_id,
        content_sha256: record.package.content_sha256,
        source_status: record.package.source_status,
        session_status: record.package.session_status
      })),
      hashes_reproduced: reproduced,
      records_with_a_value: records.filter((record) => typeof record.value === 'number').length,
      blocked: [
        'redistribution: the ALFRED archival terms are not established, so this file is engine input evidence and not a published data product',
        'release clock: the stored packages record clock_verified false, so each value is dated by the publisher release instant and the 05:00 cutoff check is not established by this dataset',
        'scope: one component, us_2y_yield for the executable vehicle usd-layer1-challenger-v1, which declares nine inputs; is_complete_dataset is false on every package, no package stands in for that vehicle\'s other eight inputs, and this component is one row of the intended candidate\'s twenty-five adjudicated factor chains, not a substitute for that checklist'
      ],
      note:
        'one file per declared input, in the directory the engine loader reads; the version is the stored one and is never assigned here'
    },
    records
  };
}

function summarise(dataset, file) {
  const window = dataset.dataset.window || {};
  const lines = [
    `dataset ${dataset.dataset.provider} v${dataset.dataset.dataset_version} for input ${dataset.input} -> ${file}`,
    `window ${window.start}..${window.end} (${window.sessions} package(s) read); version pinned: ${dataset.dataset.pinned_version === null ? 'no' : `yes (${dataset.dataset.pinned_version})`}`,
    `packages read: ${dataset.records.length}; hashes reproduced: ${dataset.dataset.hashes_reproduced}`,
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

async function main({ window = WINDOW, datasetVersion = null, fetchImpl = fetch, out = null } = {}) {
  const definition = readDefinition();
  const config = readConfig();
  const rows = await fetchStoredPackages({ fetchImpl, window, definition, component: definition.component, datasetVersion });
  const dataset = buildDataset({ rows, definition, window, readAt: new Date().toISOString(), datasetVersion });
  if (config.first_slice && config.first_slice.sessions !== undefined) {
    dataset.dataset.plan_sessions = config.first_slice.sessions;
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

if (require.main === module) {
  try {
    const outIndex = process.argv.indexOf('--out');
    const out = outIndex > 0 ? path.resolve(process.argv[outIndex + 1]) : null;
    const window = windowFromArgv();
    const datasetVersion = datasetVersionFromArgv();
    main({ window, datasetVersion, out }).catch((error) => {
      process.stderr.write(`export_engine_input_dataset: ${error.message}\n`);
      process.exitCode = 1;
    });
  } catch (error) {
    process.stderr.write(`export_engine_input_dataset: ${error.message}\n`);
    process.exitCode = 1;
  }
}

module.exports = {
  TABLE,
  SCHEMA_VERSION,
  ENGINE_INPUT,
  ENGINE_DECLARED,
  WINDOW_PATH,
  fullWindow,
  windowFromArgv,
  datasetVersionFromArgv,
  storedPackagesQuery,
  fetchStoredPackages,
  operandsFor,
  transformOf,
  recordFor,
  buildDataset,
  main
};


