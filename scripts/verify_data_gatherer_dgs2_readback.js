'use strict';

// Read-back proof for the bounded DGS2 first slice.
//
// It reads the stored session packages straight out of Supabase - no ALFRED request and no rebuild -
// and feeds each stored document into the existing Historical consumer contract
// (backtester/lib/usd_session_engine_interface.js). Every check compares what storage holds against
// the package document stored beside it and against the session contract, so a value, date, quality
// state, version or hash that drifted after the write is reported rather than papered over.
//
// Raw source values stay out of the output: a package is reported as value present/absent, never by
// its number. Publication rights for the ALFRED archival are still unresolved, so this script must not
// become a second place where a value leaks.
//
// Nothing here writes to Supabase and nothing here reads the system clock for a decision.

const crypto = require('node:crypto');

const engine = require('../backtester/lib/usd_session_engine_interface');
const sessionPackage = require('../lib/data_gatherer_first_slice/session_package');
const { ASSIGNMENT_DIR, WINDOW, readDefinition, secret } = require('./run_data_gatherer_dgs2_first_slice');

const TABLE = 'data_gatherer_current_session_packages';
const checks = [];

function check(name, ok, detail) {
  checks.push({ name, ok: ok === true, detail });
  return ok === true;
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

// Postgres hands a timestamptz back as 2026-11-23T05:00:00+00:00 while the builder hashed
// 2026-11-23T05:00:00.000Z, so the instant is normalised before it is hashed.
function isoInstant(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

function sameInstant(left, right) {
  const a = isoInstant(left);
  const b = isoInstant(right);
  return a === b;
}

// The builder nulls generated_at_utc before hashing, because the packaging instant must not be able
// to change the identity of a package. Reproducing the hash from the stored document alone is what
// makes the stored value auditable after the retrieval receipt has moved on.
function contentSha256Of(document) {
  if (!document || !document.package) throw new Error('a stored package document is required');
  const { package_id: packageId, content_sha256: contentSha, ...inner } = document.package;
  return sha256(sessionPackage.stableStringify({
    ...document,
    package: { ...inner, generated_at_utc: null }
  }));
}

// A publication right that has not been granted cannot be re-created by a log line, and a truncated
// hash of a four-character decimal is not a redaction. The read-back therefore reports presence only.
function valuePresence(value) {
  return typeof value === 'number' && Number.isFinite(value) ? 'present' : 'absent';
}

function previousBusinessDayOf(date) {
  return sessionPackage.previousBusinessDay(date);
}

async function fetchStoredPackages({ fetchImpl = fetch, window = WINDOW, definition, component } = {}) {
  if (!definition || !component) throw new Error('a slice definition is required');
  const url = secret('SUPABASE_URL').replace(/\/$/, '');
  const key = secret('SUPABASE_SERVICE_ROLE_KEY');
  const query = [
    `assignment_id=eq.${encodeURIComponent(definition.assignment.id)}`,
    `assignment_version=eq.${encodeURIComponent(definition.assignment.version)}`,
    `component_id=eq.${encodeURIComponent(component.id)}`,
    `session_date=gte.${window.start}`,
    `session_date=lte.${window.end}`,
    'select=*'
  ].join('&');
  const response = await fetchImpl(`${url}/rest/v1/${TABLE}?${query}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` }
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`GET ${TABLE} -> ${response.status} ${text.slice(0, 300)}`);
  }
  const rows = JSON.parse(text);
  if (!Array.isArray(rows)) throw new Error(`GET ${TABLE} did not return an array`);
  return rows;
}

function verifyStoredPackages({ rows, sessions, definition } = {}) {
  if (!definition || !definition.component) throw new Error('a slice definition is required');
  if (!Array.isArray(rows)) throw new Error('rows must be an array');
  if (!Array.isArray(sessions) || !sessions.length) throw new Error('sessions must be a non-empty array');
  const assignment = definition.assignment;
  const component = definition.component;
  const bySession = new Map(rows.map(row => [row.session_date, row]));

  check('one stored package row per requested session',
    rows.length === sessions.length && sessions.every(date => bySession.has(date)),
    `${rows.length} row(s) for ${sessions.length} session(s); missing ${sessions.filter(date => !bySession.has(date)).join(',') || 'none'}`);

  const documents = rows.filter(row => row.package && typeof row.package.package === 'object');
  check('every stored row carries its package document', documents.length === rows.length,
    rows.filter(row => !documents.includes(row)).map(row => row.session_date).join(','));

  const failures = {
    hash: [], id: [], natural_key: [], contract: [], session: [], as_of: [],
    quality: [], version: [], status: [], consumer: []
  };
  let valueRows = 0;
  let acceptedRows = 0;

  for (const row of documents) {
    const document = row.package;
    const inner = document.package;

    // Identity: the hash must be reproducible from the stored document, and the package id must be
    // the component id plus the first 16 hex characters of that hash.
    if (contentSha256Of(document) !== row.content_sha256 || inner.content_sha256 !== row.content_sha256) {
      failures.hash.push(row.session_date);
    }
    const expectedId = `${component.id}-${String(row.content_sha256 || '').slice(0, 16)}`;
    if (row.package_id !== expectedId || inner.package_id !== expectedId) failures.id.push(row.session_date);

    const expectedKey = sessionPackage.packageKey({
      assignmentId: row.assignment_id,
      assignmentVersion: row.assignment_version,
      sessionDate: row.session_date,
      componentId: row.component_id
    });
    if (row.natural_key !== expectedKey || inner.natural_key !== expectedKey) failures.natural_key.push(row.session_date);

    // The document and the columns must describe the same reviewed assignment and component.
    const contractOk =
      document.schema_version === sessionPackage.SCHEMA_VERSION &&
      document.consumer_contract === sessionPackage.CONSUMER_VERSION &&
      document.assignment.id === assignment.id &&
      document.assignment.version === assignment.version &&
      document.component.id === component.id &&
      document.component.series_key === component.series_key &&
      document.period.session_date === row.session_date &&
      row.assignment_id === assignment.id &&
      row.assignment_version === assignment.version &&
      row.component_id === component.id;
    if (!contractOk) failures.contract.push(row.session_date);

    // The session endpoints are resolved by the consumer contract, not read back from the row.
    const session = engine.resolveSession(Date.parse(`${row.session_date}T00:00:00Z`));
    const sessionOk =
      session.session_starts_weekday === true &&
      sameInstant(row.session_cutoff_at_utc, session.cutoff_at_utc) &&
      sameInstant(row.session_endpoint_at_utc, session.endpoint_at_utc) &&
      sameInstant(document.session.cutoff_at_utc, session.cutoff_at_utc) &&
      sameInstant(document.session.endpoint_at_utc, session.endpoint_at_utc);
    if (!sessionOk) failures.session.push(row.session_date);

    // As-of bound: the selected value must have been released at or before the cutoff and must price
    // an observation at or before the previous business day.
    const cutoffMs = Date.parse(row.session_cutoff_at_utc);
    const selected = inner.value;
    let asOfOk = true;
    if (selected) {
      valueRows += 1;
      asOfOk =
        Number.isFinite(Date.parse(selected.release_at_utc || '')) &&
        Date.parse(selected.release_at_utc) <= cutoffMs &&
        sameInstant(selected.release_at_utc, row.source_release_at) &&
        selected.date === row.source_observation_date &&
        selected.date <= previousBusinessDayOf(row.session_date) &&
        Number.isInteger(selected.staleness_business_days) &&
        selected.staleness_business_days === sessionPackage.businessDaysBetween(selected.date, row.session_date) &&
        typeof selected.value === 'number' && Number.isFinite(selected.value) &&
        valuePresence(row.source_value) === 'present';
    } else {
      asOfOk = row.source_value === null && row.source_observation_date === null;
    }
    if (!asOfOk) failures.as_of.push(row.session_date);

    // Quality states: a component package, never a dataset, and never a model call.
    const qualityOk =
      row.decision_status === 'NO_CALL' &&
      inner.session_status.decision_status === 'NO_CALL' &&
      row.label_availability === 'PENDING' &&
      inner.session_status.label_availability === 'PENDING' &&
      row.is_complete_dataset === false &&
      inner.is_complete_dataset === false &&
      inner.session_status.input_completeness === row.input_completeness &&
      inner.session_status.input_verification === row.input_verification &&
      row.component_complete === (row.input_completeness === 'COMPLETE') &&
      ['VERIFIED', 'PARTIALLY_VERIFIED', 'UNVERIFIED'].includes(row.input_verification);
    if (!qualityOk) failures.quality.push(row.session_date);

    // The stored version must be the one the document claims.
    if (!Number.isInteger(row.package_version) || row.package_version < 1 || row.package_version !== inner.package_version) {
      failures.version.push(row.session_date);
    }

    // Source status has to follow from the observation date the package selected: the same rule the
    // builder applies, re-derived here from storage alone.
    const statusOk = selected
      ? row.source_status === (selected.date < previousBusinessDayOf(row.session_date)
        ? 'PREVIOUS_RELEASE_STILL_CURRENT'
        : 'PUBLISHED_CURRENT')
      : ['MISSING_AT_SOURCE', 'NOT_YET_PUBLISHED', 'RETRIEVAL_FAILED', 'UNKNOWN'].includes(row.source_status);
    if (!statusOk) failures.status.push(row.session_date);

    // The real consumer call: the stored document becomes the engine's as-of snapshot, which re-derives
    // the session and refuses an observation released after the cutoff.
    try {
      const snapshot = engine.buildAsOfSnapshot(sessionPackage.toEngineSnapshot(document));
      acceptedRows += 1;
      const consumerOk =
        sameInstant(snapshot.session.cutoff_at_utc, row.session_cutoff_at_utc) &&
        sameInstant(snapshot.session.endpoint_at_utc, row.session_endpoint_at_utc) &&
        snapshot.session_id === `${assignment.id}:${assignment.version}:${row.session_date}:${component.id}` &&
        (selected
          ? snapshot.observations.length === 1 &&
            snapshot.observations[0].key === component.id &&
            snapshot.observations[0].value === selected.value &&
            sameInstant(snapshot.observations[0].observed_at_utc, selected.release_at_utc) &&
            snapshot.observations[0].source_status === row.source_status
          : snapshot.observations.length === 0);
      if (!consumerOk) failures.consumer.push(row.session_date);
    } catch (error) {
      failures.consumer.push(`${row.session_date}: ${error.message}`);
    }
  }

  for (const [name, dates] of Object.entries(failures)) {
    check(`stored packages pass the ${name.replace('_', ' ')} check`, dates.length === 0, dates.join(', '));
  }
  check('every stored document reached the consumer contract', acceptedRows === documents.length,
    `${acceptedRows} of ${documents.length}`);

  // The consumer must actually refuse look-ahead on this stored data, otherwise the read-back proves
  // only that a shape was accepted.
  const sample = documents.find(row => row.package.package.value);
  if (sample) {
    const snapshot = sessionPackage.toEngineSnapshot(sample.package);
    const late = {
      ...snapshot,
      observations: snapshot.observations.map(observation => ({
        ...observation,
        observed_at_utc: new Date(Date.parse(snapshot.session.cutoff_at_utc) + 60 * 60 * 1000).toISOString()
      }))
    };
    let refused = false;
    try {
      engine.buildAsOfSnapshot(late);
    } catch (error) {
      refused = error instanceof engine.SessionContractError;
    }
    check('the consumer refuses a stored value moved past the cutoff', refused, sample.session_date);
  }

  return {
    rows: rows.length,
    documents: documents.length,
    valueRows,
    acceptedRows,
    failures,
    statusCounts: rows.reduce((acc, row) => ({ ...acc, [row.source_status]: (acc[row.source_status] || 0) + 1 }), {})
  };
}

function report() {
  let failures = 0;
  for (const entry of checks) {
    if (!entry.ok) failures += 1;
    console.log(`${entry.ok ? 'ok  ' : 'FAIL'} ${entry.name}${entry.ok ? '' : ` -> ${JSON.stringify(entry.detail)}`}`);
  }
  console.log(`checks: ${checks.length} passed: ${checks.length - failures} failed: ${failures}`);
  return failures;
}

function printRows(rows, { definition, window } = {}) {
  console.log(`table: ${TABLE}`);
  console.log(`assignment: ${definition.assignment.id} ${definition.assignment.version} component: ${definition.component.id} (${definition.component.series_key})`);
  console.log(`window: ${window.start}..${window.end}`);
  for (const row of rows.slice().sort((left, right) => left.session_date.localeCompare(right.session_date))) {
    console.log([
      row.session_date,
      `status=${row.source_status}`,
      `input=${row.input_completeness}/${row.input_verification}`,
      `decision=${row.decision_status}`,
      `label=${row.label_availability}`,
      `v${row.package_version}`,
      row.package_id,
      `content_sha256:${String(row.content_sha256).slice(0, 12)}`,
      `value=${valuePresence(row.source_value)}`
    ].join(' | '));
  }
}

async function main() {
  const definition = readDefinition();
  const sessions = sessionPackage.listSessionDates(WINDOW.start, WINDOW.end);
  const rows = await fetchStoredPackages({ definition, component: definition.component });
  printRows(rows, { definition, window: WINDOW });
  const summary = verifyStoredPackages({ rows, sessions, definition });
  console.log(`stored rows: ${summary.rows} documents: ${summary.documents} with a value: ${summary.valueRows}`);
  console.log(`source status counts: ${JSON.stringify(summary.statusCounts)}`);
  const failures = report();
  if (summary.rows !== sessions.length) {
    console.log(`note: ${sessions.length} sessions were requested and ${summary.rows} are stored; a slice count is not a coverage claim`);
  }
  return failures;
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

module.exports = {
  ASSIGNMENT_DIR,
  TABLE,
  check,
  checks,
  contentSha256Of,
  fetchStoredPackages,
  main,
  printRows,
  report,
  sameInstant,
  valuePresence,
  verifyStoredPackages
};

