'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const firstSlice = require('../lib/data_gatherer_first_slice/session_package');
const { buildAsOfSnapshot } = require('../backtester/lib/usd_session_engine_interface');

const root = path.resolve(__dirname, '..');
const fixturePath = path.join(
  root,
  'docs',
  'data-gatherer',
  'assignments',
  'usd-l1-london-pit-conditional',
  'v0.1.2',
  'first-slice',
  'dgs2-session-package.fixture.json'
);
const configPath = path.join(
  root,
  'docs',
  'data-gatherer',
  'assignments',
  'usd-l1-london-pit-conditional',
  'v0.1.2',
  'assignment.config.json'
);

function fixture() {
  return JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
}

function build(overrides = {}) {
  const f = fixture();
  return firstSlice.buildSessionPackage({
    assignment: f.assignment,
    period: f.period,
    sessionDate: overrides.sessionDate || '2026-11-30',
    component: f.component,
    observations: overrides.observations || f.observations,
    retrieval: overrides.retrieval || f.retrieval,
    packageVersion: overrides.packageVersion || 1,
    generatedAtUtc: overrides.generatedAtUtc || '2026-12-01T19:30:00Z'
  });
}

test('the two-year period is 730 calendar days and 521 weekday session starts', () => {
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  assert.equal(config.period.mode, 'FIXED_RANGE');
  assert.equal(config.period.start, '2024-12-01');
  assert.equal(config.period.end, '2026-11-30');
  assert.equal(config.period.first_eligible_session, '2024-12-02');
  assert.equal(config.period.last_session, '2026-11-30');
  assert.equal(config.period.calendar_days, 730);
  assert.equal(config.period.session_starts, 521);

  const sessions = firstSlice.listSessionDates(config.period.start, config.period.end);
  assert.equal(sessions.length, 521);
  assert.equal(sessions[0], '2024-12-02');
  assert.equal(sessions[sessions.length - 1], '2026-11-30');
});

test('a valid previous release is selected and carries its own observation date', () => {
  const pkg = build({ sessionDate: '2026-11-30' });
  assert.equal(pkg.package.source_status, 'PUBLISHED_CURRENT');
  assert.equal(pkg.package.value.date, '2026-11-27');
  assert.equal(pkg.package.value.value, 4.69);
  assert.equal(pkg.package.value.release_at_utc, '2026-11-27T21:15:00Z');
  assert.equal(pkg.package.value.staleness_business_days, 1);
  assert.equal(pkg.package.session_status.input_completeness, 'COMPLETE');
  assert.equal(pkg.package.session_status.input_verification, 'PARTIALLY_VERIFIED');
  assert.equal(pkg.package.session_status.decision_status, 'NO_CALL');
  assert.equal(pkg.package.session_status.label_availability, 'PENDING');
  assert.equal(pkg.package.component_complete, true);
  assert.equal(pkg.package.is_complete_dataset, false);
});

test('a null release keeps the previous release current and is never zero-filled', () => {
  const pkg = build({ sessionDate: '2026-11-27' });
  assert.equal(pkg.package.source_status, 'PREVIOUS_RELEASE_STILL_CURRENT');
  assert.equal(pkg.package.value.date, '2026-11-25');
  assert.equal(pkg.package.value.value, 4.61);
  assert.equal(pkg.package.null_observations.length, 1);
  assert.equal(pkg.package.null_observations[0].date, '2026-11-26');
  assert.equal(pkg.package.null_observations[0].raw_value, '.');
});

test('a retrieval failure retains the session package and invents no value', () => {
  const pkg = build({
    sessionDate: '2026-11-27',
    retrieval: {
      status: 'FAILED',
      request_id: 'fixture:failed',
      retrieved_at_utc: '2026-12-01T19:31:00Z',
      error: 'bounded fixture failure'
    }
  });
  assert.equal(pkg.package.source_status, 'RETRIEVAL_FAILED');
  assert.equal(pkg.package.value, null);
  assert.equal(pkg.package.session_status.input_completeness, 'INCOMPLETE');
  assert.equal(pkg.package.session_status.input_verification, 'UNVERIFIED');
  assert.equal(pkg.package.session_status.decision_status, 'NO_CALL');
  assert.equal(pkg.package.session_status.label_availability, 'PENDING');
});

test('a missing source and a not-yet-released value remain distinct states', () => {
  const missing = build({ sessionDate: '2026-11-27', observations: [] });
  assert.equal(missing.package.source_status, 'MISSING_AT_SOURCE');
  assert.equal(missing.package.session_status.input_completeness, 'INCOMPLETE');

  const futureOnly = fixture().observations.filter(row => row.date === '2026-11-27');
  const notYet = build({ sessionDate: '2026-11-27', observations: futureOnly });
  assert.equal(notYet.package.source_status, 'NOT_YET_PUBLISHED');
  assert.equal(notYet.package.late_or_future_observations.length, 1);
  assert.equal(notYet.package.value, null);
});

test('the package identity is stable across generation time but changes with content or version', () => {
  const first = build({ generatedAtUtc: '2026-12-01T19:30:00Z' });
  const second = build({ generatedAtUtc: '2026-12-01T20:00:00Z' });
  assert.equal(first.package.package_id, second.package.package_id);
  assert.equal(first.package.content_sha256, second.package.content_sha256);

  const versionTwo = build({ packageVersion: 2 });
  assert.notEqual(first.package.package_id, versionTwo.package.package_id);

  const changedRows = fixture().observations.map(row =>
    row.date === '2026-11-27' ? { ...row, value: 4.70, raw_value: '4.70' } : row
  );
  const changed = build({ observations: changedRows });
  assert.notEqual(first.package.package_id, changed.package.package_id);
  assert.equal(first.package.natural_key, changed.package.natural_key);
});

test('the existing as-of snapshot consumer accepts the package projection and refuses look-ahead', () => {
  const pkg = build({ sessionDate: '2026-11-30' });
  const snapshot = firstSlice.toEngineSnapshot(pkg);
  const accepted = buildAsOfSnapshot(snapshot);
  assert.equal(accepted.session_id, snapshot.session_id);
  assert.equal(accepted.observations.length, 1);
  assert.equal(accepted.observations[0].key, 'us_2y_yield');
  assert.equal(accepted.observations[0].value, 4.69);
  assert.equal(accepted.observations[0].observed_at_utc, '2026-11-27T21:15:00Z');

  const late = build({
    sessionDate: '2026-11-30',
    observations: [{
      date: '2026-11-30',
      value: 4.71,
      raw_value: '4.71',
      release_at_utc: '2026-11-30T21:15:00Z',
      clock_verified: true
    }]
  });
  assert.equal(late.package.value, null);
  assert.equal(late.package.source_status, 'NOT_YET_PUBLISHED');
  assert.equal(firstSlice.toEngineSnapshot(late).observations.length, 0);

  assert.throws(() => buildAsOfSnapshot({
    session_id: 'late-check',
    day_utc: '2026-11-30T00:00:00.000Z',
    observations: [{
      key: 'us_2y_yield',
      value: 4.71,
      observed_at_utc: '2026-11-30T21:15:00Z',
      source: 'fixture'
    }]
  }), /look-ahead refused/);
});

test('the fixture retains one component and does not claim DXY or dataset completeness', () => {
  const pkg = build();
  assert.equal(pkg.package.is_complete_dataset, false);
  assert.equal(pkg.package.component_complete, true);
  assert.equal(pkg.package.session_status.label_availability, 'PENDING');
  assert.ok(pkg.package.note.includes('not a 25-factor dataset'));
  const f = fixture();
  assert.equal(f.fixture_only, true);
  assert.equal(f.assignment.version, 'v0.1.2');
});

