'use strict';

// Regression tests for the two pieces of plumbing that proved the version-aware ingest: the execution
// verifier's receipt reader, and the migration that let a deliberate version bump be stored.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const verifier = require('../scripts/verify_data_gatherer_dgs2_execution');

const root = path.resolve(__dirname, '..');
const migrationsDir = path.join(root, 'supabase', 'migrations');
const SKIP_MIGRATION = '20261203120000_data_gatherer_dgs2_ingest_version_aware_skip.sql';
const HARDENING_MIGRATION = '20261201130000_data_gatherer_dgs2_ingest_slice_hardening.sql';

function readMigration(name) {
  return fs.readFileSync(path.join(migrationsDir, name), 'utf8').replace(/\r\n/g, '\n');
}

function execution(runData) {
  return { data: { resultData: { runData } } };
}

function api(payload) {
  return { get: async () => payload };
}

const RUN_ID = 'e185b357-ec4c-43de-8ffb-f1ff3dc0758b';

const STORAGE = {
  observations_upserted: 6,
  evidence_upserted: 12,
  packages_inserted: 0,
  packages_skipped: 6,
  packages_stored: 6,
  checkpoints_upserted: 6
};

// The receipt node's output: counts nested under storage, plus the version the run was built at.
const receiptNodeOutput = {
  ok: true,
  run_id: RUN_ID,
  run_key: 'dgs2|v0.1.2|ALFRED_VINTAGE_SWEEP|2026-11-23..2026-11-30|1b3329e421d17f2b231cda9cd86e63ecdad087b0',
  package_version: 3,
  storage: STORAGE,
  workflow: { id: 'Bt1TfA0XXUNqiysi', name: 'data-gatherer-dgs2-first-slice', execution_id: '7537' }
};

// The persist node's output: the raw ingest reply, counts at the top level, no version.
const persistReply = {
  run_id: RUN_ID,
  run_key: receiptNodeOutput.run_key,
  observations_upserted: 6,
  evidence_upserted: 12,
  packages_inserted: 0,
  packages_skipped: 6,
  packages_stored: 6,
  checkpoints_upserted: 6
};

test('the receipt node wins over the persist reply and its nested counts are readable', async () => {
  const found = await verifier.receiptOf(api(execution({
    'Build and validate': [{ data: { main: [[{ json: { package_version: 3, sessions: [] } }]] } }],
    'Persist slice': [{ data: { main: [[{ json: persistReply }]] } }],
    'Slice receipt': [{ data: { main: [[{ json: receiptNodeOutput }]] } }]
  })), '7537');
  assert.equal(found.receipt.node, 'Slice receipt');
  assert.equal(found.receipt.package_version, 3, 'the receipt check reads the version, so it must survive the walk');
  assert.equal(found.receipt.packages_stored, 6);
  assert.equal(found.receipt.packages_skipped, 6);
  assert.equal(found.receipt.packages_inserted, 0);
  assert.deepEqual(found.receipt.storage, STORAGE, 'the receipt keeps the shape the workflow printed');
});

test('a run named only by the persist reply still yields a receipt', async () => {
  const found = await verifier.receiptOf(api(execution({
    'Persist slice': [{ data: { main: [[{ json: persistReply }]] } }]
  })), '7536');
  assert.equal(found.receipt.node, 'Persist slice');
  assert.equal(found.receipt.run_id, RUN_ID);
  assert.equal(found.receipt.packages_inserted, 0);
  assert.equal(found.receipt.package_version, undefined, 'the reply is taken as it is; no version is invented');
});

test('an execution that names no run is refused with a reason', async () => {
  const found = await verifier.receiptOf(api(execution({
    'Plan the bounded window': [{ data: { main: [[{ json: { sessions: [] } }]] } }]
  })), '7538');
  assert.equal(found.receipt, null);
  assert.match(found.reason, /no node printed a slice receipt/);
});

test('an execution that carries no node data is refused with a reason', async () => {
  const found = await verifier.receiptOf(api({}), '7538');
  assert.equal(found.receipt, null);
  assert.match(found.reason, /carries no node data/);
});

// Execution 7535 stored nothing: the hardening pass treated a package as already stored whenever the
// same natural key carried the same source fingerprint, whatever version it was at. Version 3 bounds
// the vintage read on the last session's input cutoff, so it read the archive window version 1 had
// read and carried version 1's fingerprint - the evidence stood still, the document did not, and all
// six packages were skipped. The check now names the version, and these assertions keep it named.
test('the ingest duplicate check names the package version, not only the evidence', () => {
  const sql = readMigration(SKIP_MIGRATION);
  assert.match(
    sql,
    /if exists \(\n\s*select 1 from public\.data_gatherer_session_packages\n\s*where natural_key = v_natural_key\n\s*and source_fingerprint = v_fp\n\s*and package_version = \(v_pkg->>'package_version'\)::integer\n\s*\) then/,
    'the same evidence at a higher version is a new document and must be stored, not skipped'
  );
});

test('the version-aware migration keeps the ingest contract it replaces', () => {
  const sql = readMigration(SKIP_MIGRATION);
  assert.match(sql, /create or replace function public\.data_gatherer_ingest_slice\(payload jsonb\)/, 'the migration must redefine the ingest itself');
  assert.match(sql, /security definer/);
  assert.match(sql, /set search_path = public/);
  assert.match(
    sql,
    /raise exception 'PACKAGE_VERSION_CONFLICT natural_key=% package_id=%[^']*', v_natural_key, v_package_id/,
    'a changed document sent back at an existing version must still be refused'
  );
  assert.match(sql, /revoke all on function public\.data_gatherer_ingest_slice\(jsonb\) from public/);
  assert.match(sql, /grant execute on function public\.data_gatherer_ingest_slice\(jsonb\) to service_role/);
  assert.match(sql, /comment on function public\.data_gatherer_ingest_slice\(jsonb\) is/);
});

test('the version-aware migration lands after the hardening pass it amends', () => {
  const names = fs.readdirSync(migrationsDir)
    .filter(name => name === SKIP_MIGRATION || name === HARDENING_MIGRATION)
    .sort();
  assert.deepEqual(names, [HARDENING_MIGRATION, SKIP_MIGRATION].sort(),
    'the amended definition must be the last one applied, or the hardening check is back');
  assert.match(
    readMigration(HARDENING_MIGRATION),
    /and source_fingerprint = v_fp\n/,
    'the hardening pass still carries the evidence-only check this migration corrects'
  );
});

test('an execution that cannot be read is refused rather than thrown', async () => {
  const found = await verifier.receiptOf({
    get: async () => { throw new Error('executions/7539 -> 404 not found'); }
  }, '7539');
  assert.equal(found.receipt, null);
  assert.match(found.reason, /404 not found/);
});
