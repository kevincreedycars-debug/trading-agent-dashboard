'use strict';

// The declared transform may read only observations the publisher had released by the session's
// 05:00 Europe/London input cutoff.
//
// Found on 2026-12-06, while checking the version 5 dataset against that cutoff: `operandsFor` chose
// operands with `row.date <= sessionDate`, so the newest operand of every session was the observation
// *dated the session date*. The H.15 print for that date appears at 16:15 ET on the date, 16h15m after
// the winter cutoff, and ALFRED stamps the observation's first vintage at 00:00 America/New_York on the
// next business day (see AVAILABILITY_RULE in lib/data_gatherer_first_slice/dgs2_slice.js) - 24h after
// the cutoff. The package builder never made that mistake: `selectObservation` holds the session's level
// to the release instant. The exporter held the transform's operands to the observation date, so the two
// halves of one pipeline disagreed for 517 of the 521 stored sessions.
//
// These tests pin the cutoff rule on the exporter's own side, and pin that the level the package stored
// and the operands the transform reads are held to the same instant.

const test = require('node:test');
const assert = require('node:assert');

const exporter = require('../scripts/export_engine_input_dataset');
const { buildSessionPackage } = require('../lib/data_gatherer_first_slice/session_package');

const FIRST_SESSION = '2024-12-02';
// 05:00 Europe/London on 2024-12-02, read from the shared contract, not restated as a constant.
const CUTOFF = '2024-12-02T05:00:00.000Z';

// A stored observation row as the packages carry it: ALFRED's first vintage of observation D is stamped
// on the next business day at 00:00 America/New_York, which is 05:00Z in December (EST).
function observation(date, value, releaseDate) {
  return {
    date,
    value,
    raw_value: value === null ? '.' : String(value),
    release_at_utc: releaseDate === null ? null : `${releaseDate}T05:00:00.000Z`,
    clock_verified: false,
    clock_basis: 'test fixture: first vintage at 00:00 America/New_York',
    revision_tag: 'initial',
    is_revised: false,
    source_observation_id: `test:${date}`
  };
}

function datesOf(operands) {
  return operands.map((operand) => String(operand.vintage).replace('first-publication:', ''));
}

// The five warm-up observations the authorised read holds, plus the observation dated the session date.
function firstSessionPool() {
  return [
    observation('2024-11-25', 4.10, '2024-11-26'),
    observation('2024-11-26', 4.12, '2024-11-27'),
    observation('2024-11-27', 4.09, '2024-11-29'),
    observation('2024-11-29', 4.11, '2024-12-02'),
    observation('2024-12-02', 4.15, '2024-12-03')
  ];
}

test('an observation released after the session cutoff is not an operand, even when it is dated the session date', () => {
  const pool = firstSessionPool();
  const operands = exporter.operandsFor(pool, FIRST_SESSION);

  // The observation dated 2024-12-02 is in the pool, is dated on the session date, and is exactly the row
  // the date rule used to admit. Its first vintage is 2024-12-03, so it did not exist at the cutoff.
  assert.deepEqual(datesOf(operands), ['2024-11-25', '2024-11-26', '2024-11-27', '2024-11-29']);
  assert.equal(operands.length, 4);
  for (const operand of operands) {
    assert.ok(
      Date.parse(operand.observed_at_utc) <= Date.parse(CUTOFF),
      `${datesOf([operand])[0]} was released by the cutoff`
    );
    assert.equal(operand.observed_at_utc, operand.published_at_utc, 'one release instant, not two clocks');
  }

  // Four operands cannot run a transform that declares six, and the exporter says so by name.
  const derived = exporter.transformOf(operands);
  assert.equal(derived.value, null);
  assert.match(derived.reason, /^4 observation\(s\) behind the reading, 6 required/);
});

test('an observation released at the cutoff is an operand, and one millisecond later is not', () => {
  const atCutoff = exporter.operandsFor([observation('2024-11-29', 4.11, '2024-12-02')], FIRST_SESSION);
  assert.deepEqual(datesOf(atCutoff), ['2024-11-29'], 'availability is inclusive at the instant, as selectObservation is');

  const late = observation('2024-11-29', 4.11, '2024-12-02');
  late.release_at_utc = '2024-12-02T05:00:00.001Z';
  assert.deepEqual(exporter.operandsFor([late], FIRST_SESSION), [], 'a release after the cutoff is excluded');
});

test('the transform reads the six most recent available observations, never one dated after the session', () => {
  // The stored pool is the whole read span, so it holds observations from years after the session. They
  // must not enter the window, and neither must the observation dated the session date itself.
  const pool = [
    observation('2024-11-27', 4.09, '2024-11-29'),
    observation('2024-11-29', 4.11, '2024-12-02'),
    observation('2024-12-02', 4.15, '2024-12-03'),
    observation('2024-12-03', 4.14, '2024-12-04'),
    observation('2024-12-04', 4.18, '2024-12-05'),
    observation('2024-12-05', 4.16, '2024-12-06'),
    observation('2024-12-06', 4.21, '2024-12-09'),
    observation('2024-12-09', 4.19, '2024-12-10'),
    observation('2024-12-10', 4.22, '2024-12-11'),
    observation('2026-11-27', 3.45, '2026-11-30')
  ];
  const operands = exporter.operandsFor(pool, '2024-12-10');
  assert.deepEqual(datesOf(operands), ['2024-12-02', '2024-12-03', '2024-12-04', '2024-12-05', '2024-12-06', '2024-12-09'],
    'the newest operand is the last observation released before the cutoff');
  assert.equal(operands.length, exporter.ENGINE_DECLARED.min_operands);
  assert.ok(datesOf(operands).every((date) => date < '2024-12-10'), 'no operand is dated the session date');
  assert.deepEqual(operands.map((operand) => operand.value), [4.15, 4.14, 4.18, 4.16, 4.21, 4.19]);
  assert.equal(exporter.transformOf(operands).value, Math.round((4.19 - 4.15) * 1000000) / 10000);
});

test('a row with no parseable release instant is never an operand, and a bad session date refuses', () => {
  const pool = [
    observation('2024-11-26', 4.12, '2024-11-27'),
    observation('2024-11-27', 4.09, null),
    observation('2024-11-27', 4.09, '2024-11-29')
  ];
  const operands = exporter.operandsFor(pool, FIRST_SESSION);
  assert.deepEqual(datesOf(operands), ['2024-11-26', '2024-11-27']);
  assert.equal(operands.length, 2, 'the undated row is dropped, not given a midnight it never had');
  assert.throws(() => exporter.operandsFor(pool, 'not-a-date'), /not an ISO date/);
});

test('the stored level and the transform operands are held to the same instant', () => {
  const assignment = { id: 'usd-l1-london-pit-conditional', version: 'v0.1.2' };
  const period = { start: '2024-12-02', end: '2026-11-30' };
  const component = {
    id: 'us_2y_yield',
    series_key: 'DGS2',
    series_family: 'nominal_yield',
    unit: 'percent',
    publisher: 'Federal Reserve H.15',
    release: 'H.15',
    clock_policy: 'release_instant'
  };
  const document = buildSessionPackage({
    assignment,
    period,
    sessionDate: FIRST_SESSION,
    component,
    observations: firstSessionPool(),
    retrieval: { status: 'OK', request_id: 'test:alfred', retrieved_at_utc: '2026-12-06T18:18:18.000Z' },
    packageVersion: 5,
    generatedAtUtc: '2026-12-06T18:18:42.153Z'
  });

  // The package picked the level the cutoff allowed: the 2024-11-29 observation, not the 2024-12-02 one.
  assert.equal(document.package.value.date, '2024-11-29');
  assert.equal(document.session.cutoff_at_utc, CUTOFF);

  const row = {
    session_date: FIRST_SESSION,
    package_version: 5,
    package_id: document.package.package_id,
    content_sha256: document.package.content_sha256,
    package: document
  };
  const record = exporter.recordFor(row, 5);

  assert.equal(record.session_date, FIRST_SESSION);
  assert.equal(record.stored_level.observation_date, '2024-11-29', 'the level the package selected is kept');
  assert.ok(Date.parse(record.observed_at_utc) <= Date.parse(CUTOFF), 'the stored level was available at the cutoff');
  assert.equal(record.value, null, 'four operands cannot run the declared six-operand transform');
  assert.match(record.value_absent_reason, /4 observation\(s\) behind the reading/);
  assert.equal(record.package.sha256_reproduced, true, 'the package digest still reproduces');
test('a full pool gives the transform the same newest observation the package stored as the level', () => {
  // The two halves of the pipeline must agree about what was available at the cutoff. The strongest
  // statement of that agreement: the newest operand of the transform *is* the observation the package
  // selected as the session's level, and no observation dated the session date enters either.
  const component = {
    id: 'us_2y_yield',
    series_key: 'DGS2',
    series_family: 'nominal_yield',
    unit: 'percent',
    publisher: 'Federal Reserve H.15',
    release: 'H.15',
    clock_policy: 'release_instant'
  };
  const pool = [
    observation('2024-11-29', 4.11, '2024-12-02'),
    observation('2024-12-02', 4.15, '2024-12-03'),
    observation('2024-12-03', 4.14, '2024-12-04'),
    observation('2024-12-04', 4.18, '2024-12-05'),
    observation('2024-12-05', 4.16, '2024-12-06'),
    observation('2024-12-06', 4.21, '2024-12-09'),
    observation('2024-12-09', 4.19, '2024-12-10'),
    observation('2024-12-10', 4.22, '2024-12-11')
  ];
  const document = buildSessionPackage({
    assignment: { id: 'usd-l1-london-pit-conditional', version: 'v0.1.2' },
    period: { start: '2024-12-02', end: '2026-11-30' },
    sessionDate: '2024-12-10',
    component,
    observations: pool,
    retrieval: { status: 'OK', request_id: 'test:alfred', retrieved_at_utc: '2026-12-06T18:18:18.000Z' },
    packageVersion: 5,
    generatedAtUtc: '2026-12-06T18:18:42.153Z'
  });
  const record = exporter.recordFor(
    {
      session_date: '2024-12-10',
      package_version: 5,
      package_id: document.package.package_id,
      content_sha256: document.package.content_sha256,
      package: document
    },
    5
  );

  const operands = exporter.operandsFor(pool, '2024-12-10');
  const operandDates = datesOf(operands);
  assert.equal(operandDates.length, 6, 'six observations were released by this cutoff');
  assert.equal(operandDates[operandDates.length - 1], record.stored_level.observation_date,
    'the newest operand is the level the package stored');
  assert.equal(record.stored_level.observation_date, '2024-12-09');
  assert.ok(operandDates.every((date) => date < '2024-12-10'), 'the session-dated observation is not an operand');
  assert.equal(typeof record.value, 'number', 'six operands are enough, so a change is computed');
  assert.equal(record.value_absent_reason, null);
});

});
