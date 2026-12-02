'use strict';

// Regression tests for the DGS2 read-back proof: the stored row shape is projected from a real built
// package, so a check that stops detecting drift fails here rather than on the next live read.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const readback = require('../scripts/verify_data_gatherer_dgs2_readback');
const sessionPackage = require('../lib/data_gatherer_first_slice/session_package');
const engine = require('../backtester/lib/usd_session_engine_interface');

const root = path.resolve(__dirname, '..');
const assignmentDir = path.join(
  root, 'docs', 'data-gatherer', 'assignments', 'usd-l1-london-pit-conditional', 'v0.1.2'
);

function fixture() {
  return JSON.parse(fs.readFileSync(path.join(assignmentDir, 'first-slice', 'dgs2-session-package.fixture.json'), 'utf8'));
}

function definition() {
  const f = fixture();
  return { assignment: f.assignment, component: f.component };
}

// One stored row, in the shape PostgREST returns for data_gatherer_current_session_packages.
function storedRow(built) {
  const doc = built;
  const inner = doc.package;
  const value = inner.value;
  const session = engine.resolveSession(Date.parse(`${doc.period.session_date}T00:00:00Z`));
  return {
    assignment_id: doc.assignment.id,
    assignment_version: doc.assignment.version,
    component_id: doc.component.id,
    session_date: doc.period.session_date,
    package_version: inner.package_version,
    natural_key: inner.natural_key,
    package_id: inner.package_id,
    content_sha256: inner.content_sha256,
    source_status: inner.source_status,
    input_completeness: inner.session_status.input_completeness,
    input_verification: inner.session_status.input_verification,
    decision_status: inner.session_status.decision_status,
    label_availability: inner.session_status.label_availability,
    source_observation_date: value ? value.date : null,
    source_release_at: value ? value.release_at_utc.replace('Z', '+00:00') : null,
    source_value: value ? value.value : null,
    component_complete: inner.component_complete,
    is_complete_dataset: inner.is_complete_dataset,
    session_cutoff_at_utc: session.cutoff_at_utc.replace('Z', '+00:00'),
    session_endpoint_at_utc: session.endpoint_at_utc.replace('Z', '+00:00'),
    package: doc
  };
}

function build(sessionDate = '2026-11-30') {
  const f = fixture();
  return sessionPackage.buildSessionPackage({
    assignment: f.assignment,
    period: f.period,
    sessionDate,
    component: f.component,
    observations: f.observations,
    retrieval: f.retrieval,
    packageVersion: 1,
    generatedAtUtc: '2026-12-01T19:30:00Z'
  });
}

function verify(rows, sessionDate = '2026-11-30') {
  const mark = readback.checks.length;
  const summary = readback.verifyStoredPackages({
    rows,
    sessions: [sessionDate],
    definition: definition()
  });
  return { summary, added: readback.checks.slice(mark) };
}

test('a stored row round-trips through every read-back check', () => {
  const built = build();
  const { summary, added } = verify([storedRow(built)]);
  assert.deepEqual(added.filter(entry => !entry.ok), []);
  assert.equal(summary.acceptedRows, 1);
  assert.equal(summary.valueRows, 1);
  assert.deepEqual(summary.failures.hash, []);
  assert.deepEqual(summary.failures.consumer, []);
});

test('a stored document whose value changed under its stored hash is refused', () => {
  const built = build();
  const row = storedRow(built);
  row.package.package.value.value = built.package.value.value + 0.01;
  const { summary } = verify([row]);
  assert.deepEqual(summary.failures.hash, ['2026-11-30']);
  // The tampered value is still inside the cutoff, so only the hash can catch it; the consumer
  // accepting it is the expected behaviour and is why the hash check has to exist.
  assert.deepEqual(summary.failures.as_of, []);
  assert.deepEqual(summary.failures.consumer, []);
});

test('a stored value released after its session cutoff is refused by both the row and the consumer', () => {
  const built = build();
  const row = storedRow(built);
  const session = engine.resolveSession(Date.parse(`${row.session_date}T00:00:00Z`));
  const late = new Date(Date.parse(session.cutoff_at_utc) + 60 * 60 * 1000).toISOString();
  row.package.package.value.release_at_utc = late;
  row.source_release_at = late.replace('Z', '+00:00');
  // Re-sign the tampered document so only the as-of rule can catch it.
  const rehashed = readback.contentSha256Of(row.package);
  row.content_sha256 = rehashed;
  row.package_id = `${row.component_id}-${rehashed.slice(0, 16)}`;
  row.package.package.content_sha256 = rehashed;
  row.package.package.package_id = row.package_id;
  const { summary } = verify([row]);
  assert.deepEqual(summary.failures.hash, []);
  assert.deepEqual(summary.failures.as_of, ['2026-11-30']);
  assert.equal(summary.failures.consumer.length, 1);
});

test('a document that claims a complete dataset is refused', () => {
  const built = build();
  const row = storedRow(built);
  row.package.package.is_complete_dataset = true;
  const { summary } = verify([row]);
  assert.deepEqual(summary.failures.quality, ['2026-11-30']);
});

// The read-back view ran with its owner's rights until 20261201140000: a request holding only the
// publishable key read every stored package, raw values included. The guarantees that closed it are
// cheap to delete by accident, so they are asserted here rather than trusted to review.
test('the anon lockdown migration keeps the view invoker-rights and revokes anon', () => {
  const sql = fs.readFileSync(
    path.join(root, 'supabase', 'migrations', '20261201140000_data_gatherer_dgs2_anon_lockdown.sql'),
    'utf8'
  );
  assert.match(
    sql,
    /alter view public\.data_gatherer_current_session_packages set \(security_invoker = true\)/,
    'the view must run with the caller rights, otherwise row level security never applies'
  );
  for (const role of ['anon', 'authenticated']) {
    assert.match(
      sql,
      new RegExp(`revoke all on table[\\s\\S]*?from ${role}'`),
      `the table grants must be revoked from ${role}`
    );
    assert.match(
      sql,
      new RegExp(`revoke all on function public\\.data_gatherer_ingest_slice\\(jsonb\\) from ${role}'`),
      `the ingest grant must be revoked from ${role}`
    );
  }
  assert.match(sql, /to service_role'/, 'the workflow and the read-back verifier still need service_role access');
});


