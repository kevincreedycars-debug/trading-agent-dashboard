'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const slice = require('../lib/data_gatherer_first_slice/dgs2_slice');
const fred = require('../lib/data_gatherer_adapters/fred');

const root = path.resolve(__dirname, '..');
const assignmentDir = path.join(
  root,
  'docs',
  'data-gatherer',
  'assignments',
  'usd-l1-london-pit-conditional',
  'v0.1.2'
);
const WINDOW = { start: '2026-11-23', end: '2026-11-30' };
const RETRIEVED_AT = '2026-12-01T12:00:00.000Z';
const GENERATED_AT = '2026-12-01T12:00:01.000Z';
const SOURCE_URI =
  'https://api.stlouisfed.org/fred/series/observations?series_id=DGS2&output_type=4&api_key=REDACTED';
const MATRIX_URI =
  'https://api.stlouisfed.org/fred/series/observations?series_id=DGS2&output_type=2&api_key=REDACTED';

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function config() {
  return readJson(path.join(assignmentDir, 'assignment.config.json'));
}

function fixture() {
  return readJson(path.join(assignmentDir, 'first-slice', 'dgs2-session-package.fixture.json'));
}

// Recorded ALFRED series/observations output_type=4 rows for the DGS2 window.
// Each release_date is the ALFRED first vintage (realtime_start) of the observation.
function initialRelease() {
  return {
    realtime_end: '2026-12-01',
    observations: [
      { date: '2026-11-20', raw_value: '4.63', release_date: '2026-11-23' },
      { date: '2026-11-23', raw_value: '4.64', release_date: '2026-11-24' },
      { date: '2026-11-24', raw_value: '4.63', release_date: '2026-11-25' },
      { date: '2026-11-25', raw_value: '4.61', release_date: '2026-11-27' },
      { date: '2026-11-26', raw_value: '.', release_date: '2026-11-30' },
      { date: '2026-11-27', raw_value: '4.69', release_date: '2026-11-30' }
    ]
  };
}

const VINTAGE_DATES = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-27', '2026-11-30'];

function vintageColumn(date) {
  return `DGS2_${date.replace(/-/g, '')}`;
}

// ALFRED series/observations output_type=2 shape: one column per vintage date, "." before the first
// vintage of an observation. The replay keeps the raw cell exactly as ALFRED returns it.
function vintageMatrix({ observations = initialRelease().observations, vintageDates = VINTAGE_DATES } = {}) {
  const columns = vintageDates.map(vintageColumn);
  return {
    realtime_end: '2026-12-01',
    vintage_columns: columns,
    observations: observations.map(row => {
      const first = row.release_date.replace(/-/g, '');
      return {
        date: row.date,
        raw_values: Object.fromEntries(
          columns.map(column => [column, column.slice(-8) >= first ? row.raw_value : '.'])
        )
      };
    })
  };
}

function matrixWithRevision() {
  const matrix = vintageMatrix();
  const row = matrix.observations.find(entry => entry.date === '2026-11-20');
  row.raw_values.DGS2_20261130 = '4.70';
  return matrix;
}

function replay(overrides = {}) {
  const definition = slice.sliceDefinition({ config: config(), fixture: fixture() });
  const sessions = overrides.sessions || slice.sliceSessions(definition, WINDOW);
  const initial = overrides.initial || initialRelease();
  const built = slice.buildObservationRows({
    definition,
    initialRelease: initial,
    vintageMatrix: overrides.matrix === undefined ? vintageMatrix() : overrides.matrix
  });
  const retrieval = overrides.retrieval || { status: 'OK', retrieved_at_utc: RETRIEVED_AT, request_id: 'test:alfred' };
  const observationRecords = slice.buildObservationRecords(built.rows, {
    definition,
    retrieval,
    realtimeEnd: initial.realtime_end,
    sourceUri: SOURCE_URI,
    matrixSourceUri: MATRIX_URI,
    payloadSha256: 'a'.repeat(64)
  });
  const evidenceRecords = slice.buildEvidenceRecords(built.rows, {
    definition,
    retrieval,
    realtimeEnd: initial.realtime_end,
    sourceUri: SOURCE_URI,
    matrixSourceUri: MATRIX_URI
  });
  const entries = slice.buildSessionPackages({
    definition,
    sessions,
    rows: built.rows,
    retrieval,
    packageVersionFor: overrides.packageVersionFor,
    generatedAtUtc: overrides.generatedAtUtc || GENERATED_AT
  });
  const run = slice.buildRunReceipt({
    definition,
    retrieval,
    rows: built.rows,
    sessionPackages: entries,
    requestedStart: WINDOW.start,
    requestedEnd: WINDOW.end,
    realtimeStart: WINDOW.start,
    realtimeEnd: initial.realtime_end,
    payloadSha256: 'a'.repeat(64),
    sourceUri: SOURCE_URI,
    requestCount: 2
  });
  const payload = slice.buildSlicePayload({ run, observationRecords, evidenceRecords, sessionPackages: entries });
  const validation = slice.validateSlice({
    definition,
    sessions,
    rows: built.rows,
    sessionPackages: entries,
    observationRecords,
    evidenceRecords,
    run,
    retrieval
  });
  return {
    definition,
    sessions,
    retrieval,
    entries,
    run,
    payload,
    validation,
    observationRecords,
    evidenceRecords,
    ...built
  };
}

test('the committed v0.1.2 config and DGS2 fixture produce a bounded slice definition', () => {
  const definition = slice.sliceDefinition({ config: config(), fixture: fixture() });
  assert.equal(definition.schema_version, slice.SLICE_SCHEMA_VERSION);
  assert.equal(definition.assignment.id, 'usd-l1-london-pit-conditional');
  assert.equal(definition.assignment.version, 'v0.1.2');
  assert.equal(definition.first_slice_id, 'dgs2-session-package-v1');
  assert.equal(definition.component.id, 'us_2y_yield');
  assert.equal(definition.component.series_key, 'DGS2');
  assert.equal(definition.period.start, '2024-12-01');
  assert.equal(definition.period.end, '2026-11-30');
  assert.equal(definition.period.first_eligible_session, '2024-12-02');
  assert.equal(definition.period.last_session, '2026-11-30');

  const sessions = slice.sliceSessions(definition);
  assert.equal(sessions.length, 521);
  assert.equal(sessions[0], '2024-12-02');
  assert.equal(sessions[sessions.length - 1], '2026-11-30');
});

test('the slice definition refuses a foreign component and a non-fixed period', () => {
  const foreign = fixture();
  foreign.component.series_key = 'DGS10';
  assert.throws(() => slice.sliceDefinition({ config: config(), fixture: foreign }), /only covers DGS2/);

  const rolling = config();
  rolling.period.mode = 'ROLLING';
  assert.throws(() => slice.sliceDefinition({ config: rolling, fixture: fixture() }), /period\.mode = FIXED_RANGE/);

  const differentVersion = fixture();
  differentVersion.assignment.version = 'v0.1.1';
  assert.throws(
    () => slice.sliceDefinition({ config: config(), fixture: differentVersion }),
    /different assignment version/
  );
});

test('a session window cannot leave the configured period', () => {
  const definition = slice.sliceDefinition({ config: config(), fixture: fixture() });
  assert.throws(
    () => slice.sliceSessions(definition, { start: '2024-11-29', end: '2024-12-02' }),
    /leaves the configured period/
  );
  assert.throws(
    () => slice.sliceSessions(definition, { start: '2026-11-28', end: '2026-11-29' }),
    /no eligible session/
  );
  assert.deepEqual(slice.sliceSessions(definition, WINDOW), [
    '2026-11-23',
    '2026-11-24',
    '2026-11-25',
    '2026-11-26',
    '2026-11-27',
    '2026-11-30'
  ]);
});

test('a raw "." stays a source null with no release instant and no holiday assertion', () => {
  const { rows } = replay();
  const nullRow = rows.find(row => row.observation_date === '2026-11-26');
  assert.equal(nullRow.value_status, 'MISSING_DOT');
  assert.equal(nullRow.raw_value, '.');
  assert.equal(nullRow.value, null);
  assert.equal(nullRow.release_at_utc, null);
  assert.equal(nullRow.clock_verified, false);
  assert.equal(nullRow.clock_basis, slice.NULL_CLOCK_BASIS);
  assert.equal(nullRow.first_release_date, '2026-11-30');
  assert.equal(nullRow.revision.vintage_count, 0);
  assert.equal(nullRow.revision.is_revised, false);
});

test('a numeric value is anchored to midnight New York on its ALFRED first vintage', () => {
  const { rows } = replay();
  const row = rows.find(entry => entry.observation_date === '2026-11-20');
  assert.equal(row.value, 4.63);
  assert.equal(row.first_release_date, '2026-11-23');
  assert.equal(row.release_at_utc, '2026-11-23T05:00:00.000Z');
  assert.equal(row.clock_verified, false);
  assert.equal(row.clock_basis, slice.CLOCK_BASIS);

  // The same rule follows daylight saving time instead of a fixed UTC offset.
  assert.equal(slice.startOfNewYorkDayUtc('2026-07-01'), '2026-07-01T04:00:00.000Z');
  assert.throws(() => slice.startOfNewYorkDayUtc('2026-7-1'), /not an ISO date/);
});

test('a revision inside the matrix window is detected and the latest vintage wins', () => {
  const { rows, warnings } = replay({ matrix: matrixWithRevision() });
  const row = rows.find(entry => entry.observation_date === '2026-11-20');
  assert.equal(row.value, 4.63);
  assert.equal(row.revision.is_revised, true);
  assert.equal(row.revision.vintage_count, 5);
  assert.equal(row.revision.distinct_numeric_values, 2);
  assert.equal(row.revision.latest_vintage_date, '2026-11-30');
  assert.equal(row.revision.latest_value, 4.7);
  assert.equal(row.revision.latest_raw_value, '4.70');
  assert.deepEqual(warnings, []);
});

test('a matrix window that excludes the first vintage is reported, never silently accepted', () => {
  const { rows, warnings } = replay({
    matrix: vintageMatrix({ vintageDates: ['2026-11-24', '2026-11-25', '2026-11-27', '2026-11-30'] })
  });
  const row = rows.find(entry => entry.observation_date === '2026-11-20');
  // The observation is still visible in later vintages, but the first vintage that carried it is gone.
  assert.equal(row.revision.latest_vintage_date, '2026-11-30');
  assert.equal(row.revision.is_revised, false);
  assert.ok(warnings.some(warning => warning.includes('excludes the 2026-11-23 vintage for 2026-11-20')));

  const missingRow = replay({
    matrix: { realtime_end: '2026-12-01', vintage_columns: VINTAGE_DATES.map(vintageColumn), observations: [] }
  });
  assert.ok(missingRow.warnings.some(warning => warning.includes('no row for 2026-11-20')));
});

test('observation rows refuse duplicates, a first vintage before the observation and a foreign column', () => {
  const definition = slice.sliceDefinition({ config: config(), fixture: fixture() });

  const duplicated = initialRelease();
  duplicated.observations.push({ ...duplicated.observations[0] });
  assert.throws(
    () => slice.buildObservationRows({ definition, initialRelease: duplicated, vintageMatrix: null }),
    /duplicate initial release observation/
  );

  const backwards = initialRelease();
  backwards.observations[0].release_date = '2026-11-19';
  assert.throws(
    () => slice.buildObservationRows({ definition, initialRelease: backwards, vintageMatrix: null }),
    /first vintage 2026-11-19 precedes the observation/
  );

  const undated = initialRelease();
  undated.observations[0].release_date = null;
  assert.throws(
    () => slice.buildObservationRows({ definition, initialRelease: undated, vintageMatrix: null }),
    /no ALFRED first-vintage date/
  );

  const foreign = vintageMatrix();
  foreign.vintage_columns = ['DGS10_20261123'];
  assert.throws(
    () => slice.buildObservationRows({ definition, initialRelease: initialRelease(), vintageMatrix: foreign }),
    /does not belong to DGS2/
  );

  assert.equal(slice.valueStatusOf('.'), 'MISSING_DOT');
  assert.equal(slice.valueStatusOf(''), 'MISSING_EMPTY');
  assert.equal(slice.valueStatusOf('4.63'), 'NUMERIC');
  assert.equal(slice.valueStatusOf('n/a'), 'NON_NUMERIC');
});

test('observation records add a latest-vintage row only when the value was revised', () => {
  const plain = replay();
  assert.equal(plain.observationRecords.length, 6);
  assert.ok(plain.observationRecords.every(record => record.revision_tag === 'initial'));
  assert.ok(plain.observationRecords.every(record => record.is_first_vintage === true));
  assert.ok(plain.observationRecords.every(record => record.clock_verified === false));
  assert.equal(plain.observationRecords[0].realtime_end, '2026-12-01');

  const revised = replay({ matrix: matrixWithRevision() });
  assert.equal(revised.observationRecords.length, 7);
  const latest = revised.observationRecords.find(record => record.revision_tag === 'latest');
  assert.equal(latest.observation_date, '2026-11-20');
  assert.equal(latest.realtime_start, '2026-11-30');
  assert.equal(latest.value_numeric, 4.7);
  assert.equal(latest.is_revised, true);
  assert.equal(latest.is_first_vintage, false);
  assert.equal(latest.release_at_utc, '2026-11-30T05:00:00.000Z');
  assert.equal(revised.validation.ok, true);
});

test('availability evidence covers every observation and never asserts a holiday', () => {
  const { evidenceRecords, rows, definition } = replay();
  assert.equal(evidenceRecords.length, 12);
  assert.ok(evidenceRecords.every(record => record.holiday_assertion === 'NOT_ASSERTED'));
  assert.ok(evidenceRecords.every(record => record.clock_verified === false));
  assert.ok(evidenceRecords.every(record => /^[0-9a-f]{64}$/.test(record.evidence_sha256)));

  const nullEvidence = evidenceRecords.find(record => record.evidence_kind === 'ALFRED_RAW_NULL');
  assert.equal(nullEvidence.observation_date, '2026-11-26');
  assert.equal(nullEvidence.raw_value, '.');
  assert.equal(nullEvidence.release_at_utc, null);
  assert.equal(nullEvidence.metadata.holiday_inferred, false);

  for (const row of rows) {
    assert.ok(
      evidenceRecords.some(
        record => record.observation_date === row.observation_date && record.evidence_kind === 'ALFRED_INITIAL_RELEASE'
      )
    );
  }

  const repeat = slice.buildEvidenceRecords(rows, {
    definition,
    retrieval: { status: 'OK', retrieved_at_utc: RETRIEVED_AT, request_id: 'test:alfred' },
    realtimeEnd: '2026-12-01',
    sourceUri: SOURCE_URI,
    matrixSourceUri: MATRIX_URI
  });
  assert.deepEqual(
    repeat.map(record => record.evidence_sha256),
    evidenceRecords.map(record => record.evidence_sha256)
  );
});


test('session packages are byte-identical for the same source and change identity with the version', () => {
  const first = replay({ generatedAtUtc: '2026-12-01T12:00:01.000Z' });
  const second = replay({ generatedAtUtc: '2026-12-02T09:15:00.000Z' });
  assert.deepEqual(
    second.entries.map(entry => entry.record.package_id),
    first.entries.map(entry => entry.record.package_id)
  );
  assert.deepEqual(
    second.entries.map(entry => entry.record.content_sha256),
    first.entries.map(entry => entry.record.content_sha256)
  );

  const versionTwo = replay({ packageVersionFor: () => 2 });
  versionTwo.entries.forEach((entry, index) => {
    assert.equal(entry.record.package_version, 2);
    assert.equal(entry.record.natural_key, first.entries[index].record.natural_key);
    assert.notEqual(entry.record.package_id, first.entries[index].record.package_id);
    assert.notEqual(entry.record.content_sha256, first.entries[index].record.content_sha256);
  });
});

test('every session package refuses a complete-dataset claim and keeps NO_CALL and PENDING', () => {
  const { entries } = replay();
  for (const entry of entries) {
    assert.equal(entry.record.is_complete_dataset, false);
    assert.equal(entry.package.package.is_complete_dataset, false);
    assert.equal(entry.record.decision_status, 'NO_CALL');
    assert.equal(entry.record.label_availability, 'PENDING');
    assert.equal(entry.record.input_verification, 'PARTIALLY_VERIFIED');
    assert.equal(entry.record.component_complete, entry.record.input_completeness === 'COMPLETE');
  }
});

test('a retrieval failure retains each session with no value and a failed checkpoint', () => {
  const { entries, run, validation } = replay({
    retrieval: {
      status: 'FAILED',
      retrieved_at_utc: RETRIEVED_AT,
      request_id: 'test:failed',
      error: 'bounded ALFRED failure'
    }
  });
  for (const entry of entries) {
    assert.equal(entry.record.source_status, 'RETRIEVAL_FAILED');
    assert.equal(entry.record.source_value, null);
    assert.equal(entry.record.input_completeness, 'INCOMPLETE');
    assert.equal(entry.record.input_verification, 'UNVERIFIED');
    assert.equal(entry.checkpoint.status, 'RETRIEVAL_FAILED');
    assert.equal(entry.checkpoint.last_error, 'bounded ALFRED failure');
    assert.equal(entry.engine_snapshot.observations.length, 0);
  }
  assert.equal(run.retrieval_status, 'FAILED');
  assert.equal(validation.ok, true);
});

test('the run receipt fixes the run key, the retrieval mode and the deployment state', () => {
  const { run } = replay();
  assert.equal(run.retrieval_mode, 'ALFRED_VINTAGE_SWEEP');
  assert.equal(run.deployment_status, 'DISABLED_MANUAL');
  assert.equal(run.run_key, `dgs2|v0.1.2|ALFRED_VINTAGE_SWEEP|2026-11-23..2026-11-30|${'a'.repeat(40)}`);
  assert.equal(run.observations_seen, 6);
  assert.equal(run.numeric_observations, 5);
  assert.equal(run.null_observations, 1);
  assert.equal(run.packages_built, 6);
  assert.equal(run.observation_start, '2024-12-01');
  assert.equal(run.observation_end, '2026-11-30');
  assert.equal(run.metadata.dataset_claim, 'component only; not a complete dataset and no model call');

  const fixtureReplay = replay();
  const fixtureRun = slice.buildRunReceipt({
    definition: fixtureReplay.definition,
    retrieval: fixtureReplay.retrieval,
    rows: fixtureReplay.rows,
    sessionPackages: fixtureReplay.entries,
    retrievalMode: 'FIXTURE_REPLAY',
    requestedStart: WINDOW.start,
    requestedEnd: WINDOW.end,
    sourceUri: SOURCE_URI
  });
  assert.equal(fixtureRun.run_key, 'dgs2|v0.1.2|FIXTURE_REPLAY|2026-11-23..2026-11-30|nopayload');

  assert.throws(
    () => slice.buildRunReceipt({
      definition: fixtureReplay.definition,
      retrieval: fixtureReplay.retrieval,
      rows: fixtureReplay.rows,
      sessionPackages: fixtureReplay.entries,
      retrievalMode: 'LIVE_WEBHOOK',
      requestedStart: WINDOW.start,
      requestedEnd: WINDOW.end,
      sourceUri: SOURCE_URI
    }),
    /retrievalMode is not allowed/
  );
  assert.throws(
    () => slice.buildRunReceipt({
      definition: fixtureReplay.definition,
      retrieval: fixtureReplay.retrieval,
      rows: fixtureReplay.rows,
      sessionPackages: fixtureReplay.entries,
      deploymentStatus: 'ENABLED_ALWAYS',
      requestedStart: WINDOW.start,
      requestedEnd: WINDOW.end,
      sourceUri: SOURCE_URI
    }),
    /deploymentStatus is not allowed/
  );
});

test('the validator refuses a package whose record and document disagree', () => {
  const tampered = replay();
  tampered.entries[0].record.content_sha256 = 'f'.repeat(64);
  const result = slice.validateSlice({
    definition: tampered.definition,
    sessions: tampered.sessions,
    rows: tampered.rows,
    sessionPackages: tampered.entries,
    observationRecords: tampered.observationRecords,
    evidenceRecords: tampered.evidenceRecords,
    run: tampered.run,
    retrieval: tampered.retrieval
  });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(error => error.includes('content_sha256 mismatch')));
});

test('the validator refuses a value released after the cutoff, a decision call and a foreign assignment', () => {
  const lateRelease = replay();
  lateRelease.entries[0].package.package.value.release_at_utc = '2026-11-24T00:00:00.000Z';
  const lateResult = slice.validateSlice({
    definition: lateRelease.definition,
    sessions: lateRelease.sessions,
    rows: lateRelease.rows,
    sessionPackages: lateRelease.entries,
    observationRecords: lateRelease.observationRecords,
    evidenceRecords: lateRelease.evidenceRecords,
    run: lateRelease.run,
    retrieval: lateRelease.retrieval
  });
  assert.equal(lateResult.ok, false);
  assert.ok(lateResult.errors.some(error => error.includes('released after the session cutoff')));

  const called = replay();
  called.entries[1].record.decision_status = 'LONG';
  const calledResult = slice.validateSlice({
    definition: called.definition,
    sessions: called.sessions,
    rows: called.rows,
    sessionPackages: called.entries,
    observationRecords: called.observationRecords,
    evidenceRecords: called.evidenceRecords,
    run: called.run,
    retrieval: called.retrieval
  });
  assert.equal(calledResult.ok, false);
  assert.ok(calledResult.errors.some(error => error.includes('must stay NO_CALL')));

  const foreign = replay();
  foreign.entries[2].record.assignment_version = 'v9.9.9';
  const foreignResult = slice.validateSlice({
    definition: foreign.definition,
    sessions: foreign.sessions,
    rows: foreign.rows,
    sessionPackages: foreign.entries,
    observationRecords: foreign.observationRecords,
    evidenceRecords: foreign.evidenceRecords,
    run: foreign.run,
    retrieval: foreign.retrieval
  });
  assert.equal(foreignResult.ok, false);
  assert.ok(foreignResult.errors.some(error => error.includes('bound to a different assignment')));
});

test('the validator refuses an invented release instant, a verified clock and missing evidence', () => {
  const invented = replay();
  const nullRecord = invented.observationRecords.find(record => record.observation_date === '2026-11-26');
  nullRecord.release_at_utc = '2026-11-30T05:00:00.000Z';
  nullRecord.value_numeric = 0;
  const inventedResult = slice.validateSlice({
    definition: invented.definition,
    sessions: invented.sessions,
    rows: invented.rows,
    sessionPackages: invented.entries,
    observationRecords: invented.observationRecords,
    evidenceRecords: invented.evidenceRecords,
    run: invented.run,
    retrieval: invented.retrieval
  });
  assert.equal(inventedResult.ok, false);
  assert.ok(inventedResult.errors.some(error => error.includes('must not invent a release instant')));

  const clock = replay();
  clock.observationRecords[0].clock_verified = true;
  const clockResult = slice.validateSlice({
    definition: clock.definition,
    sessions: clock.sessions,
    rows: clock.rows,
    sessionPackages: clock.entries,
    observationRecords: clock.observationRecords,
    evidenceRecords: clock.evidenceRecords,
    run: clock.run,
    retrieval: clock.retrieval
  });
  assert.equal(clockResult.ok, false);
  assert.ok(clockResult.errors.some(error => error.includes('must not claim a verified clock')));

  const evidence = replay();
  const withoutEvidence = evidence.evidenceRecords.filter(record => record.observation_date !== '2026-11-24');
  const evidenceResult = slice.validateSlice({
    definition: evidence.definition,
    sessions: evidence.sessions,
    rows: evidence.rows,
    sessionPackages: evidence.entries,
    observationRecords: evidence.observationRecords,
    evidenceRecords: withoutEvidence,
    run: evidence.run,
    retrieval: evidence.retrieval
  });
  assert.equal(evidenceResult.ok, false);
  assert.ok(evidenceResult.errors.some(error => error.includes('2026-11-24 has no availability evidence')));
});

test('the validator never reports success when the retrieval and the run receipt disagree', () => {
  const { definition, sessions, rows, entries, observationRecords, evidenceRecords, run, retrieval } = replay();
  const mismatch = slice.validateSlice({
    definition,
    sessions,
    rows,
    sessionPackages: entries,
    observationRecords,
    evidenceRecords,
    run: { ...run, retrieval_status: 'FAILED' },
    retrieval
  });
  assert.equal(mismatch.ok, false);
  assert.ok(mismatch.errors.some(error => error.includes('retrieval succeeded but the run receipt reports a failure')));

  const counting = slice.validateSlice({
    definition,
    sessions,
    rows,
    sessionPackages: entries,
    observationRecords,
    evidenceRecords,
    run: { ...run, packages_built: sessions.length + 1 },
    retrieval
  });
  assert.equal(counting.ok, false);
  assert.ok(counting.errors.some(error => error.includes('run.packages_built disagrees')));
});

test('the summary is non-claiming and counts the bounded window', () => {
  const { definition, sessions, entries, rows, run } = replay({ matrix: matrixWithRevision() });
  const summary = slice.summarizeSlice({
    definition,
    sessions,
    sessionPackages: entries,
    rows,
    run,
    warnings: ['one warning']
  });
  assert.equal(summary.is_complete_dataset, false);
  assert.equal(summary.schema_version, slice.SLICE_SCHEMA_VERSION);
  assert.equal(summary.run_key, run.run_key);
  assert.equal(summary.deployment_status, 'DISABLED_MANUAL');
  assert.equal(summary.sessions.length, sessions.length);
  assert.deepEqual(summary.status_counts, { PUBLISHED_CURRENT: 4, PREVIOUS_RELEASE_STILL_CURRENT: 2 });
  assert.equal(summary.observation_summary.total, 6);
  assert.equal(summary.observation_summary.numeric, 5);
  assert.equal(summary.observation_summary.null, 1);
  assert.equal(summary.observation_summary.revised, 1);
  assert.equal(summary.observation_summary.first_observation, '2026-11-20');
  assert.equal(summary.observation_summary.last_observation, '2026-11-27');
  assert.deepEqual(summary.warnings, ['one warning']);
  assert.equal(summary.sessions[0].decision_status, 'NO_CALL');
  assert.equal(summary.sessions[0].label_availability, 'PENDING');
});

test('the payload has the shape the ingest RPC expects', () => {
  const { payload, sessions } = replay();
  assert.deepEqual(Object.keys(payload).sort(), ['checkpoints', 'evidence', 'observations', 'packages', 'run']);
  assert.equal(payload.packages.length, sessions.length);
  assert.equal(payload.checkpoints.length, sessions.length);
  assert.equal(payload.observations.length, 6);
  assert.equal(payload.evidence.length, 12);
  assert.equal(payload.run.packages_built, sessions.length);
  assert.equal(payload.checkpoints[0].status, 'COMPLETE');
  assert.equal(payload.checkpoints[0].attempt, 1);
  assert.equal(payload.checkpoints[0].run_id, payload.packages[0].natural_key);
});



// ---------------------------------------------------------------------------------------------
// The transport-neutral orchestration shared by the CLI and the generated n8n workflow.
// ---------------------------------------------------------------------------------------------

const sliceBuild = require('../lib/data_gatherer_first_slice/slice_build');

// The ALFRED wire shape for series/observations output_type=4 and output_type=2. The normalizers
// under test are the only code that may turn these bodies into rows.
function rawInitialRelease() {
  return {
    realtime_start: WINDOW.start,
    realtime_end: '2026-12-01',
    observations: initialRelease().observations.map(row => ({
      date: row.date,
      value: row.raw_value,
      realtime_start: row.release_date,
      realtime_end: '2026-12-01'
    }))
  };
}

function rawVintageMatrix() {
  return {
    realtime_start: WINDOW.start,
    realtime_end: '2026-12-01',
    observations: vintageMatrix().observations.map(row => ({ date: row.date, ...row.raw_values }))
  };
}

function normalizedResponses(retrievedAt = RETRIEVED_AT) {
  return {
    initialRelease: fred.normalizeInitialReleasePayload(rawInitialRelease(), {
      seriesId: 'DGS2',
      request: { url: SOURCE_URI, retrieved_at_utc: retrievedAt }
    }),
    vintageMatrix: fred.normalizeVintageMatrixPayload(rawVintageMatrix(), {
      seriesId: 'DGS2',
      request: { url: MATRIX_URI, retrieved_at_utc: retrievedAt }
    })
  };
}

function artifacts({ retrievedAt = RETRIEVED_AT, generatedAtUtc = GENERATED_AT, overrides = {} } = {}) {
  const definition = overrides.definition || slice.sliceDefinition({ config: config(), fixture: fixture() });
  const sessions = overrides.sessions || slice.sliceSessions(definition, WINDOW);
  const responses = normalizedResponses(retrievedAt);
  return sliceBuild.buildSliceArtifacts({
    definition,
    sessions,
    window: WINDOW,
    initialRelease: overrides.initialRelease || responses.initialRelease,
    vintageMatrix: overrides.vintageMatrix || responses.vintageMatrix,
    retrieval: { status: 'OK', retrieved_at_utc: retrievedAt, request_id: 'test:alfred' },
    generatedAtUtc
  });
}

test('the ALFRED request plan derives a reproducible observation lead and refuses a bad window', () => {
  const plan = sliceBuild.alfredRequestPlan({ window: WINDOW });
  assert.equal(plan.window.observation_start, '2026-11-16');
  assert.equal(plan.initial_release.seriesId, 'DGS2');
  assert.equal(plan.initial_release.observationStart, '2026-11-16');
  assert.equal(plan.initial_release.realtimeStart, WINDOW.start);
  assert.deepEqual(plan.vintage_dates, { seriesId: 'DGS2', limit: 1, sortOrder: 'desc' });
  assert.throws(() => sliceBuild.alfredRequestPlan({ window: { start: '2026-11-30', end: '2026-11-23' } }),
    /start <= end/);
  assert.throws(() => sliceBuild.alfredRequestPlan({ window: { start: '2026-13-01', end: '2026-12-02' } }),
    /ISO dates/);
});

test('the query plan asks ALFRED for both output types and leaves the vintage end to the caller', () => {
  const queries = sliceBuild.alfredRequestQueries({ window: WINDOW });
  assert.equal(queries.initial_release.path, 'series/observations');
  assert.equal(queries.initial_release.query.output_type, 4);
  assert.equal(queries.vintage_matrix.query.output_type, 2);
  assert.equal(queries.initial_release.query.realtime_end, '${REALTIME_END}');
  assert.equal(queries.vintage_dates.query.limit, 1);
  assert.ok(!Object.values(queries).some(step => 'api_key' in step.query), 'api_key belongs to the transport');
});


test('the vintage end binding fills the caller placeholder and refuses a stale archive', () => {
  const queries = sliceBuild.alfredRequestQueries({ window: WINDOW });
  const bound = sliceBuild.bindVintageEnd({ window: WINDOW, vintageDates: ['2026-12-01', '2026-11-27'], queries });
  assert.equal(bound.realtimeEnd, '2026-12-01');
  assert.equal(bound.queries.initial_release.query.realtime_end, '2026-12-01');
  assert.equal(bound.queries.vintage_matrix.query.realtime_end, '2026-12-01');
  assert.equal(bound.queries.initial_release.query.realtime_start, WINDOW.start);
  assert.equal(bound.queries.vintage_dates.query.limit, 1);
  assert.throws(() => sliceBuild.bindVintageEnd({ window: WINDOW, vintageDates: [] }), /no DGS2 vintage dates/);
  assert.throws(
    () => sliceBuild.bindVintageEnd({ window: WINDOW, vintageDates: ['2026-11-27'] }),
    /older than the requested window/
  );
  // The binding is a pure function of the archive: the order ALFRED returns cannot change it.
  assert.deepEqual(
    sliceBuild.bindVintageEnd({ window: WINDOW, vintageDates: ['2026-11-27', '2026-12-01'], queries }),
    bound
  );
});


test('a run owns only the vintages released inside its own window', () => {
  const response = {
    realtime_end: '2026-12-01',
    observations: [
      { date: '2026-11-19', raw_value: '4.70', release_date: '2026-11-20' },
      ...initialRelease().observations
    ]
  };
  const scoped = sliceBuild.restrictInitialReleaseToWindow({ initialRelease: response, window: WINDOW });
  assert.equal(scoped.observations.length, 6);
  assert.ok(!scoped.observations.some(row => row.date === '2026-11-19'));
  assert.equal(scoped.observations[0].release_date, WINDOW.start);
  assert.throws(
    () => sliceBuild.restrictInitialReleaseToWindow({
      initialRelease: { realtime_end: '2026-11-27', observations: initialRelease().observations },
      window: WINDOW
    }),
    /older than the requested window/
  );
});

test('the payload hash covers the source data only, never the retrieval instant', () => {
  const first = normalizedResponses('2026-12-01T12:00:00.000Z');
  const second = normalizedResponses('2026-12-02T09:30:00.000Z');
  assert.equal(
    sliceBuild.payloadSha256Of(first),
    sliceBuild.payloadSha256Of(second),
    'a repeat retrieval of the same archivals must keep the run key'
  );
  const changed = normalizedResponses();
  changed.initialRelease.observations[0].raw_value = '4.99';
  assert.notEqual(sliceBuild.payloadSha256Of(first), sliceBuild.payloadSha256Of(changed));
  assert.throws(() => sliceBuild.payloadSha256Of({}), /initialRelease.observations is required/);
});

test('the orchestration turns normalized ALFRED responses into one valid ingest payload', () => {
  const built = artifacts();
  assert.deepEqual(built.verdict.errors, []);
  assert.equal(built.verdict.ok, true);
  assert.equal(built.payload.packages.length, 6);
  assert.equal(built.payload.observations.length, 6);
  assert.equal(built.payload.checkpoints.length, 6);
  assert.equal(built.payload.evidence.length, 12);
  assert.equal(built.summary.status_counts.PUBLISHED_CURRENT, 4);
  assert.equal(built.summary.status_counts.PREVIOUS_RELEASE_STILL_CURRENT, 2);
  assert.equal(built.summary.is_complete_dataset, false);
  assert.equal(built.run.deployment_status, 'DISABLED_MANUAL');
  assert.equal(built.run.retrieval_mode, 'ALFRED_VINTAGE_SWEEP');
  assert.equal(built.run.retrieval_status, 'OK');
  assert.equal(built.run.request_count, 3);
  assert.equal(
    built.run.run_key,
    `dgs2|v0.1.2|ALFRED_VINTAGE_SWEEP|${WINDOW.start}..${WINDOW.end}|${built.payloadSha256.slice(0, 40)}`
  );
  assert.deepEqual(built.vintageDates, VINTAGE_DATES);
  assert.equal(built.releasedInWindow, 5);
  assert.equal(built.initialRowCount, 6);
  assert.equal(built.scopedRowCount, 6);
  assert.equal(built.payload.run.metadata.payload_sha256, built.payloadSha256);
});


test('the run key survives a later retrieval while each document keeps its own receipt', () => {
  const first = artifacts({ retrievedAt: '2026-12-01T12:00:00.000Z' });
  const second = artifacts({ retrievedAt: '2026-12-03T07:15:00.000Z' });
  assert.equal(first.run.run_key, second.run.run_key);
  assert.equal(first.payloadSha256, second.payloadSha256);
  assert.deepEqual(
    first.entries.map(entry => entry.record.source_fingerprint),
    second.entries.map(entry => entry.record.source_fingerprint),
    'the storage skip key must not move with the clock'
  );
  assert.notEqual(
    first.entries[0].record.package_id,
    second.entries[0].record.package_id,
    'the document carries its own retrieved_at_utc'
  );
  assert.equal(second.entries[0].package.package.retrieval.retrieved_at_utc, '2026-12-03T07:15:00.000Z');
});

test('the orchestration refuses an empty window, an empty matrix and a non-parseable receipt', () => {
  const definition = slice.sliceDefinition({ config: config(), fixture: fixture() });
  const sessions = slice.sliceSessions(definition, WINDOW);
  const responses = normalizedResponses();
  const base = {
    definition,
    sessions,
    window: WINDOW,
    initialRelease: responses.initialRelease,
    vintageMatrix: responses.vintageMatrix,
    retrieval: { status: 'OK', retrieved_at_utc: RETRIEVED_AT },
    generatedAtUtc: GENERATED_AT
  };
  assert.throws(
    () => sliceBuild.buildSliceArtifacts({
      ...base,
      initialRelease: { ...responses.initialRelease, observations: [] }
    }),
    /no DGS2 release inside/
  );
  assert.throws(
    () => sliceBuild.buildSliceArtifacts({
      ...base,
      vintageMatrix: { ...responses.vintageMatrix, observations: [], vintage_columns: [] }
    }),
    /vintage matrix is empty/
  );
  assert.throws(
    () => sliceBuild.buildSliceArtifacts({ ...base, retrieval: { status: 'OK', retrieved_at_utc: 'soon' } }),
    /parseable instant/
  );
  assert.throws(
    () => sliceBuild.buildSliceArtifacts({ ...base, generatedAtUtc: null }),
    /parseable instant/
  );
  assert.throws(
    () => sliceBuild.buildSliceArtifacts({ ...base, initialRelease: { ...responses.initialRelease, request: null } }),
    /request.url is required/
  );
});

