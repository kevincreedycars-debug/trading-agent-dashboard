'use strict';

// Pure pipeline for the bounded DGS2 first slice.
//
//   ALFRED initial-release rows (output_type=4)
//     + ALFRED vintage matrix (output_type=2)
//       -> raw vintage observation rows
//       -> availability evidence rows
//       -> immutable, versioned session packages
//       -> per-session checkpoints
//
// It performs no network access, no database access and never reads the system clock.
// Every instant it emits is derived from ALFRED's own vintage dates or from the injected retrieval
// receipt, so the same inputs always produce byte-identical output.
//
// Availability rule: a value is usable for a session only if ALFRED already archived it.
// ALFRED stamps the first vintage of observation D on the next business day, at or after the H.15
// publication for D. The slice therefore anchors availability to 00:00 America/New_York on the
// first vintage date. That bound is later than, or equal to, the H.15 publication instant, so it
// cannot introduce look-ahead even though the intraday H.15 clock itself is not source-verified.

const crypto = require('node:crypto');
const {
  buildSessionPackage,
  businessDaysBetween,
  isIsoDate,
  listSessionDates,
  packageKey,
  stableStringify,
  toEngineSnapshot
} = require('./session_package');
const { instantForLocalTime, resolveSession } = require('../../backtester/lib/usd_session_engine_interface');

const SLICE_SCHEMA_VERSION = 'data-gatherer-dgs2-slice-v1';
const AVAILABILITY_BASIS = 'ALFRED_FIRST_VINTAGE_BOUNDARY';
const AVAILABILITY_RULE =
  'availability is anchored to 00:00 America/New_York on the ALFRED first-vintage date (series/observations output_type=4 realtime_start); ' +
  'that vintage date is at or after the H.15 publication for the observation date, so the bound cannot contain look-ahead';
const CLOCK_BASIS = `${AVAILABILITY_BASIS}: ${AVAILABILITY_RULE}. The intraday H.15 publication clock is not source-verified.`;
const NULL_CLOCK_BASIS =
  'no release clock is asserted: ALFRED returns the raw "." for this observation date, so no value exists to date-stamp and no holiday is inferred';
const REVISION_SCOPE = 'MATRIX_WINDOW';

const ALLOWED_SOURCE_STATUS = [
  'PUBLISHED_CURRENT',
  'PREVIOUS_RELEASE_STILL_CURRENT',
  'NOT_YET_PUBLISHED',
  'MISSING_AT_SOURCE',
  'RETRIEVAL_FAILED',
  'REVISED',
  'UNKNOWN'
];

function nonEmpty(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function valueStatusOf(rawValue) {
  if (rawValue === null || rawValue === undefined) return 'MISSING_EMPTY';
  const text = String(rawValue);
  if (text.trim() === '') return 'MISSING_EMPTY';
  if (text.trim() === '.') return 'MISSING_DOT';
  return Number.isFinite(Number(text)) ? 'NUMERIC' : 'NON_NUMERIC';
}

// ALFRED vintage columns are named <SERIES>_<YYYYMMDD>.
function vintageColumnToDate(column, seriesId) {
  const prefix = `${seriesId}_`;
  if (!String(column || '').startsWith(prefix)) {
    throw new Error(`vintage column ${column} does not belong to ${seriesId}`);
  }
  const digits = String(column).slice(prefix.length);
  if (!/^\d{8}$/.test(digits)) throw new Error(`vintage column ${column} is not a vintage date`);
  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
}

// Midnight in New York on an ISO date, as a UTC instant.
function startOfNewYorkDayUtc(date) {
  if (!isIsoDate(date)) throw new Error(`not an ISO date: ${date}`);
  return new Date(instantForLocalTime(Date.parse(`${date}T00:00:00Z`), 0, 0, 'America/New_York')).toISOString();
}

// ---------------------------------------------------------------------------------------------
// Definition: everything the slice may use comes from the reviewed assignment config and fixture.
// ---------------------------------------------------------------------------------------------

function sliceDefinition({ config, fixture } = {}) {
  if (!config || config.schema_version !== 'data-gatherer-assignment-config-v1') {
    throw new Error('assignment config schema_version must be data-gatherer-assignment-config-v1');
  }
  const period = config.period || {};
  if (period.mode !== 'FIXED_RANGE') throw new Error('the first slice requires period.mode = FIXED_RANGE');
  if (!isIsoDate(period.start) || !isIsoDate(period.end) || period.start > period.end) {
    throw new Error('period.start and period.end must be ISO dates with start <= end');
  }
  if (!fixture || !fixture.component || !nonEmpty(fixture.component.series_key)) {
    throw new Error('a component fixture is required');
  }
  if (fixture.assignment && (
    fixture.assignment.id !== config.assignment_id ||
    fixture.assignment.version !== config.assignment_version ||
    (fixture.assignment.config_sha256 && config.config_sha256 &&
      fixture.assignment.config_sha256 !== config.config_sha256)
  )) {
    throw new Error('the fixture was built against a different assignment version or config hash');
  }
  const firstSlice = config.first_slice || {};
  if (firstSlice.passing_component_is_complete_dataset !== false) {
    throw new Error('the config must state that a passing component is not a complete dataset');
  }
  const component = {
    id: fixture.component.id,
    series_key: fixture.component.series_key,
    series_family: fixture.component.series_family || null,
    unit: fixture.component.unit || null,
    publisher: fixture.component.publisher || null,
    release: fixture.component.release || null,
    clock_policy: fixture.component.clock_policy || null
  };
  if (!nonEmpty(component.id)) throw new Error('the fixture component needs an id');
  if (component.series_key !== 'DGS2') {
    throw new Error(`the bounded first slice only covers DGS2, not ${component.series_key}`);
  }
  return {
    schema_version: SLICE_SCHEMA_VERSION,
    assignment: { id: config.assignment_id, version: config.assignment_version },
    assignment_config_sha256: config.config_sha256 || null,
    first_slice_id: firstSlice.id || null,
    period: {
      start: period.start,
      end: period.end,
      first_eligible_session: period.first_eligible_session || null,
      last_session: period.last_session || null
    },
    component,
    source_contract: fixture.source_contract || null
  };
}

function sliceSessions(definition, { start, end } = {}) {
  if (!definition || !definition.period) throw new Error('a slice definition is required');
  const from = start || definition.period.first_eligible_session || definition.period.start;
  const to = end || definition.period.last_session || definition.period.end;
  if (from < definition.period.start || to > definition.period.end) {
    throw new Error(`the session window ${from}..${to} leaves the configured period`);
  }
  const sessions = listSessionDates(from, to);
  if (!sessions.length) throw new Error('the session window contains no eligible session');
  return sessions;
}

// ---------------------------------------------------------------------------------------------
// Raw vintage observation rows: one row per observation date, built from source data only.
// ---------------------------------------------------------------------------------------------

function buildObservationRows({ definition, initialRelease, vintageMatrix } = {}) {
  if (!definition || !definition.component) throw new Error('a slice definition is required');
  const seriesId = definition.component.series_key;
  if (!initialRelease || !Array.isArray(initialRelease.observations)) {
    throw new Error('initialRelease.observations is required');
  }
  if (!isIsoDate(initialRelease.realtime_end)) throw new Error('initialRelease.realtime_end must be an ISO date');
  const realtimeEnd = initialRelease.realtime_end;

  const warnings = [];
  const matrixRows = new Map();
  let vintageDates = [];
  if (vintageMatrix) {
    if (!Array.isArray(vintageMatrix.observations)) throw new Error('vintageMatrix.observations must be an array');
    vintageDates = (vintageMatrix.vintage_columns || []).map(column => vintageColumnToDate(column, seriesId)).sort();
    for (const row of vintageMatrix.observations) {
      if (!isIsoDate(row.date)) throw new Error(`vintage matrix row has no valid date: ${row.date}`);
      if (matrixRows.has(row.date)) throw new Error(`duplicate vintage matrix row: ${row.date}`);
      matrixRows.set(row.date, row);
    }
  }

  const rows = [];
  const seen = new Set();
  for (const source of initialRelease.observations) {
    if (!isIsoDate(source.date)) throw new Error(`initial release row has no valid date: ${source.date}`);
    if (seen.has(source.date)) throw new Error(`duplicate initial release observation: ${source.date}`);
    seen.add(source.date);

    const firstReleaseDate = source.release_date || null;
    if (!firstReleaseDate || !isIsoDate(firstReleaseDate)) {
      throw new Error(`observation ${source.date} has no ALFRED first-vintage date`);
    }
    if (firstReleaseDate < source.date) {
      throw new Error(`observation ${source.date} first vintage ${firstReleaseDate} precedes the observation`);
    }

    const rawValue = source.raw_value === undefined ? null : source.raw_value;
    const valueStatus = valueStatusOf(rawValue);
    const value = valueStatus === 'NUMERIC' ? Number(rawValue) : null;

    const matrixRow = vintageMatrix ? matrixRows.get(source.date) || null : null;
    let latestVintageDate = null;
    let latestRawValue = null;
    let latestValue = null;
    let numericVintages = 0;
    const distinctValues = new Set();

    if (vintageMatrix && !matrixRow) warnings.push(`the vintage matrix has no row for ${source.date}`);
    if (matrixRow) {
      const rawValues = matrixRow.raw_values || null;
      if (!rawValues) {
        warnings.push(`the vintage matrix row for ${source.date} carries no raw_values`);
      } else {
        for (const [column, raw] of Object.entries(rawValues)) {
          const vintageDate = vintageColumnToDate(column, seriesId);
          if (valueStatusOf(raw) !== 'NUMERIC') continue;
          numericVintages += 1;
          distinctValues.add(Number(raw));
          if (!latestVintageDate || vintageDate >= latestVintageDate) {
            latestVintageDate = vintageDate;
            latestRawValue = raw;
            latestValue = Number(raw);
          }
        }
        const initialColumn = `${seriesId}_${firstReleaseDate.replace(/-/g, '')}`;
        if (rawValues[initialColumn] === undefined) {
          warnings.push(`the vintage matrix window excludes the ${firstReleaseDate} vintage for ${source.date}`);
        } else if (valueStatusOf(rawValues[initialColumn]) === 'NUMERIC' && Number(rawValues[initialColumn]) !== value) {
          warnings.push(`the ${firstReleaseDate} vintage disagrees with the initial release row for ${source.date}`);
        }
        if (latestVintageDate && latestVintageDate < firstReleaseDate) {
          throw new Error(`observation ${source.date} latest vintage precedes its first vintage`);
        }
      }
    }

    rows.push({
      observation_date: source.date,
      raw_value: rawValue,
      value_status: valueStatus,
      value,
      first_release_date: firstReleaseDate,
      release_at_utc: value === null ? null : startOfNewYorkDayUtc(firstReleaseDate),
      clock_basis: value === null ? NULL_CLOCK_BASIS : CLOCK_BASIS,
      clock_verified: false,
      revision: {
        scope: vintageMatrix ? REVISION_SCOPE : 'NONE',
        vintage_count: numericVintages,
        distinct_numeric_values: distinctValues.size,
        is_revised: distinctValues.size > 1,
        latest_vintage_date: latestVintageDate,
        latest_raw_value: latestRawValue,
        latest_value: latestValue
      }
    });
  }

  rows.sort((left, right) => left.observation_date.localeCompare(right.observation_date));
  return { rows, warnings, realtime_end: realtimeEnd, vintage_dates: vintageDates };
}


// ---------------------------------------------------------------------------------------------
// Storage records: raw observations first, then the availability evidence derived from them.
// ---------------------------------------------------------------------------------------------

function buildObservationRecords(rows, {
  definition,
  retrieval,
  realtimeEnd,
  sourceUri,
  matrixSourceUri,
  payloadSha256
} = {}) {
  if (!definition || !definition.component) throw new Error('a slice definition is required');
  if (!retrieval || !Number.isFinite(Date.parse(retrieval.retrieved_at_utc || ''))) {
    throw new Error('retrieval.retrieved_at_utc must be a parseable instant');
  }
  if (!nonEmpty(sourceUri)) throw new Error('sourceUri is required');
  if (!isIsoDate(realtimeEnd)) throw new Error('realtimeEnd must be an ISO date');

  const records = [];
  for (const row of rows) {
    const base = {
      component_id: definition.component.id,
      series_key: definition.component.series_key,
      observation_date: row.observation_date,
      value_status: row.value_status,
      first_release_date: row.first_release_date,
      retrieved_at_utc: retrieval.retrieved_at_utc,
      source_uri: sourceUri,
      payload_sha256: payloadSha256 || null,
      metadata: {
        availability_basis: AVAILABILITY_BASIS,
        availability_rule: AVAILABILITY_RULE,
        realtime_basis: 'output_type=4 initial release for realtime_start; request realtime_end for realtime_end',
        revision_scope: row.revision.scope,
        vintage_count: row.revision.vintage_count,
        matrix_source_uri: matrixSourceUri || null
      }
    };
    records.push({
      ...base,
      raw_value: row.raw_value,
      value_numeric: row.value,
      realtime_start: row.first_release_date,
      realtime_end: realtimeEnd,
      release_at_utc: row.release_at_utc,
      release_clock_basis: row.clock_basis,
      clock_verified: row.clock_verified,
      is_first_vintage: true,
      is_revised: row.revision.is_revised,
      revision_tag: 'initial'
    });

    const revisedVintage = row.revision.is_revised &&
      row.revision.latest_vintage_date &&
      row.revision.latest_vintage_date !== row.first_release_date &&
      row.revision.latest_value !== null;
    if (revisedVintage) {
      records.push({
        ...base,
        raw_value: row.revision.latest_raw_value,
        value_numeric: row.revision.latest_value,
        realtime_start: row.revision.latest_vintage_date,
        realtime_end: realtimeEnd,
        release_at_utc: startOfNewYorkDayUtc(row.revision.latest_vintage_date),
        release_clock_basis: CLOCK_BASIS,
        clock_verified: false,
        is_first_vintage: false,
        is_revised: true,
        revision_tag: 'latest'
      });
    }
  }
  return records;
}

function evidenceRecord(fields) {
  const core = {
    component_id: fields.component_id,
    observation_date: fields.observation_date,
    evidence_kind: fields.evidence_kind,
    realtime_start: fields.realtime_start || null,
    realtime_end: fields.realtime_end || null,
    raw_value: fields.raw_value === undefined ? null : fields.raw_value,
    release_at_utc: fields.release_at_utc || null,
    release_clock_basis: fields.release_clock_basis,
    clock_verified: fields.clock_verified === true,
    holiday_assertion: fields.holiday_assertion || 'NOT_ASSERTED',
    source_uri: fields.source_uri,
    retrieved_at_utc: fields.retrieved_at_utc,
    metadata: fields.metadata || {}
  };
  return { ...core, evidence_sha256: sha256(stableStringify(core)) };
}

function buildEvidenceRecords(rows, {
  definition,
  retrieval,
  realtimeEnd,
  sourceUri,
  matrixSourceUri
} = {}) {
  if (!definition || !definition.component) throw new Error('a slice definition is required');
  if (!retrieval || !Number.isFinite(Date.parse(retrieval.retrieved_at_utc || ''))) {
    throw new Error('retrieval.retrieved_at_utc must be a parseable instant');
  }
  if (!nonEmpty(sourceUri)) throw new Error('sourceUri is required');
  if (!isIsoDate(realtimeEnd)) throw new Error('realtimeEnd must be an ISO date');

  const shared = {
    component_id: definition.component.id,
    retrieved_at_utc: retrieval.retrieved_at_utc,
    holiday_assertion: 'NOT_ASSERTED'
  };
  const records = [];
  for (const row of rows) {
    records.push(evidenceRecord({
      ...shared,
      observation_date: row.observation_date,
      evidence_kind: 'ALFRED_INITIAL_RELEASE',
      realtime_start: row.first_release_date,
      realtime_end: realtimeEnd,
      raw_value: row.raw_value,
      release_at_utc: row.release_at_utc,
      release_clock_basis: row.clock_basis,
      clock_verified: row.clock_verified,
      source_uri: sourceUri,
      metadata: {
        availability_basis: AVAILABILITY_BASIS,
        source: 'ALFRED series/observations output_type=4',
        first_vintage_date: row.first_release_date,
        value_status: row.value_status
      }
    }));

    if (row.value !== null) {
      const vintageDate = row.revision.latest_vintage_date || row.first_release_date;
      records.push(evidenceRecord({
        ...shared,
        observation_date: row.observation_date,
        evidence_kind: 'ALFRED_VINTAGE_VALUE',
        realtime_start: vintageDate,
        realtime_end: vintageDate,
        raw_value: row.revision.latest_raw_value === null ? row.raw_value : row.revision.latest_raw_value,
        release_at_utc: startOfNewYorkDayUtc(vintageDate),
        release_clock_basis: CLOCK_BASIS,
        clock_verified: false,
        source_uri: matrixSourceUri || sourceUri,
        metadata: {
          availability_basis: AVAILABILITY_BASIS,
          source: matrixSourceUri ? 'ALFRED series/observations output_type=2' : 'ALFRED series/observations output_type=4',
          revision_scope: row.revision.scope,
          vintage_count: row.revision.vintage_count,
          is_revised: row.revision.is_revised
        }
      }));
    } else {
      records.push(evidenceRecord({
        ...shared,
        observation_date: row.observation_date,
        evidence_kind: 'ALFRED_RAW_NULL',
        realtime_start: row.first_release_date,
        realtime_end: realtimeEnd,
        raw_value: row.raw_value,
        release_at_utc: null,
        release_clock_basis: NULL_CLOCK_BASIS,
        source_uri: sourceUri,
        metadata: {
          availability_basis: AVAILABILITY_BASIS,
          source: 'ALFRED series/observations output_type=4',
          value_status: row.value_status,
          holiday_inferred: false
        }
      }));
    }
  }
  return records;
}

// ---------------------------------------------------------------------------------------------
// Immutable session packages and per-session checkpoints.
// ---------------------------------------------------------------------------------------------

function sourceFingerprint({ definition, rows, retrieval } = {}) {
  if (!definition || !definition.component) throw new Error('a slice definition is required');
  if (!retrieval || !['OK', 'FAILED'].includes(retrieval.status)) {
    throw new Error('retrieval.status must be OK or FAILED');
  }
  return sha256(stableStringify({
    component_id: definition.component.id,
    series_key: definition.component.series_key,
    retrieval_status: retrieval.status,
    retrieval_error: retrieval.status === 'OK' ? null : String(retrieval.error || ''),
    observations: (rows || []).map(row => ({
      observation_date: row.observation_date,
      raw_value: row.raw_value,
      value_status: row.value_status,
      first_release_date: row.first_release_date,
      release_at_utc: row.release_at_utc,
      latest_vintage_date: row.revision.latest_vintage_date,
      latest_raw_value: row.revision.latest_raw_value
    }))
  }));
}

// The package builder consumes one observation per release; revisions stay visible through the tag.
function sessionObservations(rows) {
  return (rows || []).map(row => ({
    date: row.observation_date,
    value: row.value,
    raw_value: row.raw_value,
    release_at_utc: row.release_at_utc,
    clock_verified: row.clock_verified,
    clock_basis: row.clock_basis,
    revision_tag: row.revision.is_revised
      ? `initial+${row.revision.distinct_numeric_values}-vintages`
      : 'initial',
    is_revised: row.revision.is_revised,
    source_observation_id: `alfred:${row.observation_date}:initial`
  }));
}

// The observations one package carries. Version 1 to 3 carried every row the slice read, which is
// harmless for six sessions and impossible for 521: the full window repeats two years of rows in
// every package. A package only needs the rows it can reach - the lookback window that ends at its
// own session, plus a short forward margin so a session with no usable value can still be told
// "not yet published" rather than "missing at source". Version 4 states that window and carries
// exactly those rows. Which value a session uses is unaffected: selectObservation() still sees every
// row inside the window.
const EVIDENCE_FORWARD_DAYS = 7;

function observationsForSession(observations, sessionDate, evidenceWindowDays) {
  if (!Number.isInteger(evidenceWindowDays) || evidenceWindowDays <= 0) return observations;
  const floor = new Date(`${sessionDate}T00:00:00Z`);
  floor.setUTCDate(floor.getUTCDate() - evidenceWindowDays);
  const ceiling = new Date(`${sessionDate}T00:00:00Z`);
  ceiling.setUTCDate(ceiling.getUTCDate() + EVIDENCE_FORWARD_DAYS);
  const from = floor.toISOString().slice(0, 10);
  const to = ceiling.toISOString().slice(0, 10);
  return observations.filter(row => row.date >= from && row.date <= to);
}

function buildSessionPackages({
  definition,
  sessions,
  rows,
  retrieval,
  packageVersionFor = () => 1,
  fingerprint = null,
  generatedAtUtc,
  sourceManifestId = null,
  evidenceWindowDays = null
} = {}) {
  if (!Array.isArray(sessions) || !sessions.length) throw new Error('sessions is required');
  if (!Number.isFinite(Date.parse(generatedAtUtc || ''))) throw new Error('generatedAtUtc must be a parseable instant');
  const sourceFp = fingerprint || sourceFingerprint({ definition, rows, retrieval });
  const observations = sessionObservations(rows);

  return sessions.map(sessionDate => {
    const packageVersion = packageVersionFor(sessionDate);
    if (!Number.isInteger(packageVersion) || packageVersion < 1) {
      throw new Error(`packageVersion for ${sessionDate} must be a positive integer`);
    }
    const sessionPackage = buildSessionPackage({
      assignment: definition.assignment,
      period: definition.period,
      sessionDate,
      component: definition.component,
      observations: observationsForSession(observations, sessionDate, evidenceWindowDays),
      retrieval,
      packageVersion,
      generatedAtUtc
    });
    const key = packageKey({
      assignmentId: definition.assignment.id,
      assignmentVersion: definition.assignment.version,
      sessionDate,
      componentId: definition.component.id
    });
    const value = sessionPackage.package.value;
    const record = {
      assignment_id: definition.assignment.id,
      assignment_version: definition.assignment.version,
      session_date: sessionDate,
      component_id: definition.component.id,
      package_version: packageVersion,
      natural_key: sessionPackage.package.natural_key,
      package_id: sessionPackage.package.package_id,
      content_sha256: sessionPackage.package.content_sha256,
      source_fingerprint: sourceFp,
      source_status: sessionPackage.package.source_status,
      input_completeness: sessionPackage.package.session_status.input_completeness,
      input_verification: sessionPackage.package.session_status.input_verification,
      decision_status: sessionPackage.package.session_status.decision_status,
      label_availability: sessionPackage.package.session_status.label_availability,
      session_cutoff_at_utc: sessionPackage.session.cutoff_at_utc,
      session_endpoint_at_utc: sessionPackage.session.endpoint_at_utc,
      source_observation_date: value ? value.date : null,
      source_release_at: value ? value.release_at_utc : null,
      source_value: value ? value.value : null,
      component_complete: sessionPackage.package.component_complete === true,
      is_complete_dataset: false,
      package: sessionPackage
    };
    const checkpoint = {
      run_id: key,
      assignment_id: definition.assignment.id,
      assignment_version: definition.assignment.version,
      component_id: definition.component.id,
      session_date: sessionDate,
      status: retrieval.status === 'OK' ? 'COMPLETE' : 'RETRIEVAL_FAILED',
      attempt: 1,
      package_id: record.package_id,
      content_sha256: record.content_sha256,
      source_fingerprint: sourceFp,
      last_error: retrieval.status === 'OK' ? null : String(retrieval.error || 'retrieval failed'),
      started_at: retrieval.started_at_utc || retrieval.retrieved_at_utc,
      updated_at: generatedAtUtc
    };
    return {
      session_date: sessionDate,
      source_manifest_id: sourceManifestId,
      package: sessionPackage,
      record,
      checkpoint,
      engine_snapshot: toEngineSnapshot(sessionPackage)
    };
  });
}

// ---------------------------------------------------------------------------------------------
// Run receipt and the single payload handed to data_gatherer_ingest_slice(jsonb).
// ---------------------------------------------------------------------------------------------

function buildRunReceipt({
  definition,
  retrieval,
  rows,
  sessionPackages,
  retrievalMode = 'ALFRED_VINTAGE_SWEEP',
  requestedStart,
  requestedEnd,
  realtimeStart,
  realtimeEnd,
  payloadSha256,
  sourceUri,
  sourceManifestId = null,
  workflow = {},
  deploymentStatus = 'DISABLED_MANUAL',
  packageVersionPolicy = 'additive; a changed package needs a higher version and never overwrites',
  requestCount = 0,
  errors = [],
  metadata = {}
} = {}) {
  if (!definition || !definition.component) throw new Error('a slice definition is required');
  if (!retrieval || !['OK', 'FAILED'].includes(retrieval.status)) {
    throw new Error('retrieval.status must be OK or FAILED');
  }
  if (!['ALFRED_VINTAGE_SWEEP', 'FRED_LATEST', 'FIXTURE_REPLAY'].includes(retrievalMode)) {
    throw new Error('retrievalMode is not allowed');
  }
  if (!['DISABLED_MANUAL', 'ACTIVE_ON_DEMAND', 'ENABLED_SCHEDULE'].includes(deploymentStatus)) {
    throw new Error('deploymentStatus is not allowed');
  }
  if (!isIsoDate(requestedStart) || !isIsoDate(requestedEnd) || requestedStart > requestedEnd) {
    throw new Error('requestedStart and requestedEnd must be ISO dates');
  }
  if (!nonEmpty(sourceUri)) throw new Error('sourceUri is required');
  const numeric = (rows || []).filter(row => row.value !== null).length;
  const nulls = (rows || []).filter(row => row.value === null).length;
  const runKey = [
    definition.component.series_key.toLowerCase(),
    definition.assignment.version,
    retrievalMode,
    `${requestedStart}..${requestedEnd}`,
    payloadSha256 ? payloadSha256.slice(0, 40) : 'nopayload'
  ].join('|');

  return {
    run_key: runKey,
    assignment_id: definition.assignment.id,
    assignment_version: definition.assignment.version,
    component_id: definition.component.id,
    series_key: definition.component.series_key,
    source_vendor: definition.component.publisher || 'Federal Reserve Bank of St. Louis (ALFRED)',
    source_series_id: definition.component.series_key,
    source_manifest_id: sourceManifestId,
    retrieval_mode: retrievalMode,
    requested_start: requestedStart,
    requested_end: requestedEnd,
    observation_start: definition.period.start,
    observation_end: definition.period.end,
    realtime_start: realtimeStart || null,
    realtime_end: realtimeEnd || null,
    workflow_id: workflow.id || null,
    workflow_name: workflow.name || null,
    execution_id: workflow.execution_id || null,
    deployment_status: deploymentStatus,
    package_version_policy: packageVersionPolicy,
    retrieval_status: retrieval.status,
    started_at: retrieval.started_at_utc || retrieval.retrieved_at_utc,
    completed_at: retrieval.retrieved_at_utc,
    source_uri: sourceUri,
    request_count: requestCount,
    observations_seen: (rows || []).length,
    numeric_observations: numeric,
    null_observations: nulls,
    packages_built: (sessionPackages || []).length,
    packages_written: 0,
    errors,
    metadata: {
      schema_version: SLICE_SCHEMA_VERSION,
      availability_basis: AVAILABILITY_BASIS,
      availability_rule: AVAILABILITY_RULE,
      assignment_config_sha256: definition.assignment_config_sha256,
      first_slice_id: definition.first_slice_id,
      payload_sha256: payloadSha256 || null,
      dataset_claim: 'component only; not a complete dataset and no model call',
      ...metadata
    }
  };
}

function buildSlicePayload({ run, observationRecords, evidenceRecords, sessionPackages } = {}) {
  if (!run || !nonEmpty(run.run_key)) throw new Error('run.run_key is required');
  const packages = (sessionPackages || []).map(entry => entry.record);
  return {
    run: { ...run, packages_built: packages.length },
    observations: observationRecords || [],
    evidence: evidenceRecords || [],
    packages,
    checkpoints: (sessionPackages || []).map(entry => entry.checkpoint)
  };
}

// ---------------------------------------------------------------------------------------------
// Validation: refuses to persist anything it cannot re-derive from the source evidence.
// ---------------------------------------------------------------------------------------------

function validateSlice({
  definition,
  sessions,
  rows,
  sessionPackages,
  observationRecords,
  evidenceRecords,
  run,
  retrieval
} = {}) {
  const errors = [];
  const warnings = [];
  const fail = message => errors.push(message);
  const note = message => warnings.push(message);

  if (!definition || !definition.component) fail('definition is missing');
  if (!Array.isArray(sessions) || !sessions.length) fail('sessions must be a non-empty array');
  if (!Array.isArray(rows) || !rows.length) fail('observation rows must be a non-empty array');
  if (!Array.isArray(sessionPackages) || !sessionPackages.length) fail('session packages must be a non-empty array');
  if (!Array.isArray(observationRecords)) fail('observation records must be an array');
  if (!Array.isArray(evidenceRecords)) fail('evidence records must be an array');
  if (!run) fail('run receipt is missing');
  if (errors.length) return { ok: false, errors, warnings };

  if (sessions.length !== sessionPackages.length) {
    fail(`expected ${sessions.length} packages, found ${sessionPackages.length}`);
  }
  const keys = new Set();
  const packageIds = new Set();
  sessions.forEach((sessionDate, index) => {
    const entry = sessionPackages[index];
    if (!entry || entry.session_date !== sessionDate) {
      fail(`package ${index} does not match session ${sessionDate}`);
      return;
    }
    const { record, package: sessionPackage } = entry;
    if (!record || !sessionPackage) {
      fail(`package ${index} is incomplete`);
      return;
    }
    if (keys.has(record.natural_key)) fail(`duplicate natural_key ${record.natural_key}`);
    keys.add(record.natural_key);
    if (packageIds.has(record.package_id)) fail(`duplicate package_id ${record.package_id}`);
    packageIds.add(record.package_id);
    if (!Number.isInteger(record.package_version) || record.package_version < 1) {
      fail(`${sessionDate} package_version must be a positive integer`);
    }
    if (record.is_complete_dataset !== false || sessionPackage.package.is_complete_dataset !== false) {
      fail(`${sessionDate} must not claim a complete dataset`);
    }
    if (record.decision_status !== 'NO_CALL' || sessionPackage.package.session_status.decision_status !== 'NO_CALL') {
      fail(`${sessionDate} must stay NO_CALL`);
    }
    if (record.label_availability !== 'PENDING') fail(`${sessionDate} label_availability must stay PENDING`);
    if (!ALLOWED_SOURCE_STATUS.includes(record.source_status)) {
      fail(`${sessionDate} source_status ${record.source_status} is not allowed`);
    }
    if (record.assignment_id !== definition.assignment.id || record.assignment_version !== definition.assignment.version) {
      fail(`${sessionDate} package is bound to a different assignment`);
    }
    if (record.component_id !== definition.component.id) fail(`${sessionDate} package is bound to a different component`);
    if (sessionPackage.package.natural_key !== record.natural_key) fail(`${sessionDate} natural_key mismatch`);
    if (sessionPackage.package.package_id !== record.package_id) fail(`${sessionDate} package_id mismatch`);
    if (sessionPackage.package.content_sha256 !== record.content_sha256) fail(`${sessionDate} content_sha256 mismatch`);
    if (sessionPackage.package.session_status.input_completeness !== record.input_completeness) {
      fail(`${sessionDate} input_completeness mismatch`);
    }
    if (record.component_complete !== (record.input_completeness === 'COMPLETE')) {
      fail(`${sessionDate} component_complete disagrees with input_completeness`);
    }

    const value = sessionPackage.package.value;
    if (value) {
      if (record.source_value !== value.value) fail(`${sessionDate} source_value mismatch`);
      if (record.source_observation_date !== value.date) fail(`${sessionDate} source_observation_date mismatch`);
      if (Date.parse(value.release_at_utc) > Date.parse(record.session_cutoff_at_utc)) {
        fail(`${sessionDate} selects a value released after the session cutoff`);
      }
      if (entry.engine_snapshot.observations.length !== 1) fail(`${sessionDate} engine snapshot must carry one observation`);
      if (entry.engine_snapshot.observations[0].observed_at_utc !== value.release_at_utc) {
        fail(`${sessionDate} engine snapshot observation instant mismatch`);
      }
    } else if (record.source_value !== null || record.source_observation_date !== null) {
      fail(`${sessionDate} carries a value it did not select`);
    }
    if (record.session_cutoff_at_utc >= record.session_endpoint_at_utc) {
      fail(`${sessionDate} cutoff must precede the session endpoint`);
    }
  });

  for (const record of observationRecords) {
    if (!isIsoDate(record.observation_date)) fail(`observation ${record.observation_date} is not an ISO date`);
    if (record.realtime_start < record.observation_date) {
      fail(`observation ${record.observation_date} vintage precedes the observation date`);
    }
    if (record.realtime_start > record.realtime_end) {
      fail(`observation ${record.observation_date} realtime_start follows realtime_end`);
    }
    if (record.first_release_date < record.observation_date) {
      fail(`observation ${record.observation_date} first_release_date precedes the observation date`);
    }
    if (record.clock_verified !== false) fail(`observation ${record.observation_date} must not claim a verified clock`);
    if (!Number.isFinite(Date.parse(record.retrieved_at_utc || ''))) {
      fail(`observation ${record.observation_date} has no retrieval instant`);
    }
    if (!nonEmpty(record.source_uri)) fail(`observation ${record.observation_date} has no source_uri`);
    if (record.value_status === 'NUMERIC') {
      if (record.value_numeric === null) fail(`observation ${record.observation_date} is NUMERIC without a value`);
      // Every numeric row is anchored to the vintage it actually belongs to: the initial row to its
      // first vintage, a revised row to the latest vintage that carries the revised value.
      const expected = startOfNewYorkDayUtc(record.realtime_start);
      if (record.release_at_utc !== expected) {
        fail(
          `observation ${record.observation_date} release_at_utc ${record.release_at_utc} is not the ${expected} ` +
          `${record.revision_tag} vintage boundary`
        );
      }
      if (!['initial', 'latest'].includes(record.revision_tag)) {
        fail(`observation ${record.observation_date} revision_tag ${record.revision_tag} is not allowed`);
      }
      if (record.revision_tag === 'initial' && record.realtime_start !== record.first_release_date) {
        fail(`observation ${record.observation_date} initial row does not carry its first vintage`);
      }
      if (record.revision_tag === 'latest' && record.realtime_start <= record.first_release_date) {
        fail(`observation ${record.observation_date} latest row must be later than its first vintage`);
      }
      if (record.revision_tag === 'latest' && record.is_revised !== true) {
        fail(`observation ${record.observation_date} latest row must be flagged as revised`);
      }
    } else {
      if (record.value_numeric !== null) fail(`observation ${record.observation_date} has a value but status ${record.value_status}`);
      if (record.release_at_utc !== null) fail(`observation ${record.observation_date} must not invent a release instant`);
      if (record.release_clock_basis !== NULL_CLOCK_BASIS) {
        fail(`observation ${record.observation_date} must carry the null clock basis`);
      }
    }
  }

  const evidenceByDate = new Map();
  for (const record of evidenceRecords) {
    if (record.holiday_assertion !== 'NOT_ASSERTED') {
      fail(`evidence ${record.evidence_kind} for ${record.observation_date} asserts a holiday`);
    }
    if (record.clock_verified !== false) fail(`evidence for ${record.observation_date} must not claim a verified clock`);
    if (!evidenceByDate.has(record.observation_date)) evidenceByDate.set(record.observation_date, new Set());
    evidenceByDate.get(record.observation_date).add(record.evidence_kind);
  }
  for (const row of rows) {
    const kinds = evidenceByDate.get(row.observation_date);
    if (!kinds) {
      fail(`observation ${row.observation_date} has no availability evidence`);
      continue;
    }
    if (!kinds.has('ALFRED_INITIAL_RELEASE')) {
      fail(`observation ${row.observation_date} has no initial-release evidence`);
    }
    if (row.value !== null && !kinds.has('ALFRED_VINTAGE_VALUE')) {
      fail(`observation ${row.observation_date} has no vintage-value evidence`);
    }
    if (row.value === null && !kinds.has('ALFRED_RAW_NULL')) {
      fail(`observation ${row.observation_date} has no raw-null evidence`);
    }
  }

  if (run.observations_seen !== rows.length) fail('run.observations_seen disagrees with the observation rows');
  if (run.numeric_observations + run.null_observations !== rows.length) {
    fail('run numeric and null observations do not add up');
  }
  if (run.packages_built !== sessionPackages.length) fail('run.packages_built disagrees with the built packages');
  if (run.observation_start !== definition.period.start || run.observation_end !== definition.period.end) {
    fail('run observation window disagrees with the configured period');
  }
  if (run.component_id !== definition.component.id || run.series_key !== definition.component.series_key) {
    fail('run receipt is bound to a different component');
  }
  if (run.retrieval_status !== 'OK') note(`run retrieval_status is ${run.retrieval_status}`);
  if (retrieval && retrieval.status === 'OK' && run.retrieval_status !== 'OK') {
    fail('retrieval succeeded but the run receipt reports a failure');
  }
  if (retrieval && retrieval.status === 'FAILED' && run.retrieval_status !== 'FAILED') {
    fail('retrieval failed but the run receipt reports success');
  }


  return { ok: errors.length === 0, errors, warnings };
}

// ---------------------------------------------------------------------------------------------
// Compact, non-claiming summary used by the CLI report and the evidence file.
// ---------------------------------------------------------------------------------------------

function summarizeSlice({ definition, sessions, sessionPackages, rows, run, warnings = [] } = {}) {
  const statusCounts = {};
  const sessionSummary = sessions.map((sessionDate, index) => {
    const entry = sessionPackages[index];
    const sourceStatus = entry.record.source_status;
    statusCounts[sourceStatus] = (statusCounts[sourceStatus] || 0) + 1;
    return {
      session_date: sessionDate,
      cutoff_at_utc: entry.record.session_cutoff_at_utc,
      source_status: sourceStatus,
      source_observation_date: entry.record.source_observation_date,
      source_value: entry.record.source_value,
      source_release_at_utc: entry.record.source_release_at,
      staleness_business_days: entry.package.package.value ? entry.package.package.value.staleness_business_days : null,
      input_completeness: entry.record.input_completeness,
      input_verification: entry.record.input_verification,
      decision_status: entry.record.decision_status,
      label_availability: entry.record.label_availability,
      package_version: entry.record.package_version,
      package_id: entry.record.package_id,
      content_sha256: entry.record.content_sha256
    };
  });
  const revised = (rows || []).filter(row => row.revision && row.revision.is_revised);
  return {
    schema_version: SLICE_SCHEMA_VERSION,
    assignment: definition ? definition.assignment : null,
    period: definition ? definition.period : null,
    component: definition ? definition.component : null,
    run_key: run ? run.run_key : null,
    retrieval_mode: run ? run.retrieval_mode : null,
    deployment_status: run ? run.deployment_status : null,
    is_complete_dataset: false,
    sessions: sessionSummary,
    status_counts: statusCounts,
    observation_summary: {
      total: (rows || []).length,
      numeric: (rows || []).filter(row => row.value !== null).length,
      null: (rows || []).filter(row => row.value === null).length,
      revised: revised.length,
      first_observation: (rows || []).length ? rows[0].observation_date : null,
      last_observation: (rows || []).length ? rows[rows.length - 1].observation_date : null
    },
    warnings
  };
}

module.exports = {
  AVAILABILITY_BASIS,
  AVAILABILITY_RULE,
  CLOCK_BASIS,
  NULL_CLOCK_BASIS,
  REVISION_SCOPE,
  SLICE_SCHEMA_VERSION,
  ALLOWED_SOURCE_STATUS,
  buildEvidenceRecords,
  buildObservationRecords,
  buildObservationRows,
  buildRunReceipt,
  buildSessionPackages,
  buildSlicePayload,
  observationsForSession,
  sessionObservations,
  sliceDefinition,
  sliceSessions,
  sourceFingerprint,
  startOfNewYorkDayUtc,
  summarizeSlice,
  validateSlice,
  valueStatusOf,
  vintageColumnToDate
};
