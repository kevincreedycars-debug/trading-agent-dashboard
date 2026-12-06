'use strict';

// Immutable dataset identity: what a sealed version names, and what it refuses.
//
// The behaviour pinned here is the one that failed in practice: dataset version 3 was written once and
// published twice, with the second set of ids coming from an execution that inserted nothing. These
// tests build the two cases from a real package document - a receipt-only rebuild and a changed
// observation - so the seal has to tell them apart rather than compare version numbers.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const seal = require('../lib/data_gatherer_first_slice/dataset_seal');
const sessionPackage = require('../lib/data_gatherer_first_slice/session_package');

const root = path.resolve(__dirname, '..');
const assignmentDir = path.join(
  root,
  'docs',
  'data-gatherer',
  'assignments',
  'usd-l1-london-pit-conditional',
  'v0.1.2'
);

function fixture() {
  return JSON.parse(fs.readFileSync(path.join(assignmentDir, 'first-slice', 'dgs2-session-package.fixture.json'), 'utf8'));
}

/** One built package, with the retrieval receipt and the packaging instant under the caller's control. */
function build(sessionDate, { retrievedAtUtc, generatedAtUtc, observations, packageVersion = 1 } = {}) {
  const f = fixture();
  return sessionPackage.buildSessionPackage({
    assignment: f.assignment,
    period: f.period,
    sessionDate,
    component: f.component,
    observations: observations || f.observations,
    retrieval: { ...f.retrieval, retrieved_at_utc: retrievedAtUtc || f.retrieval.retrieved_at_utc },
    packageVersion,
    generatedAtUtc: generatedAtUtc || '2026-12-01T19:30:00Z'
  });
}

function rowFor(built) {
  return {
    session_date: built.period.session_date,
    package_version: built.package.package_version,
    package_id: built.package.package_id,
    content_sha256: built.package.content_sha256,
    package: built
  };
}

const STORED = [rowFor(build('2026-11-27')), rowFor(build('2026-11-30'))];
const MANIFEST = {
  run_key: 'dgs2|v0.1.2|ALFRED_VINTAGE_SWEEP|2026-11-23..2026-11-30|fixture',
  bundle_sha256: 'a'.repeat(64)
};

function identityOfRows(rows, version = 1) {
  return seal.identityOf({ input: 'front', componentId: 'us_2y_yield', datasetVersion: version, rows });
}

function sealed() {
  return seal.sealDocument({
    identity: identityOfRows(STORED),
    manifest: MANIFEST,
    sealedAtUtc: '2026-12-03T00:00:00.000Z'
  });
}

test('the identity of a stored package set is deterministic and order-independent', () => {
  const forward = identityOfRows(STORED);
  const reversed = identityOfRows([...STORED].reverse());
  assert.equal(forward.identity_sha256, reversed.identity_sha256);
  assert.equal(forward.package_count, 2);
  assert.deepEqual(forward.packages.map((entry) => entry.session_date), ['2026-11-27', '2026-11-30']);
  assert.deepEqual(seal.identityProblems(forward), []);
});

test('a changed package id or digest changes the identity', () => {
  const baseline = identityOfRows(STORED);
  const moved = JSON.parse(JSON.stringify(STORED));
  moved[0].content_sha256 = 'b'.repeat(64);
  const after = identityOfRows(moved);
  assert.notEqual(after.manifest_sha256, baseline.manifest_sha256);
  // The content identity does not move with a package digest: it covers what the package says.
  assert.equal(after.identity_sha256, baseline.identity_sha256);
});

test('source content ignores the retrieval receipt and the version stamp', () => {
  const first = build('2026-11-27');
  const rebuilt = build('2026-11-27', {
    retrievedAtUtc: '2026-12-03T06:52:35.000Z',
    generatedAtUtc: '2026-12-03T06:52:35.000Z',
    packageVersion: 3
  });
  assert.notEqual(rebuilt.package.content_sha256, first.package.content_sha256, 'the package hash must move with the receipt');
  assert.equal(seal.sourceContentSha256(rebuilt), seal.sourceContentSha256(first), 'the source content must not');
});

test('source content moves when an observation is added or its value changes', () => {
  const f = fixture();
  const first = build('2026-11-27');
  const extra = [...f.observations, { ...f.observations[f.observations.length - 1], date: '2026-11-30' }];
  assert.notEqual(seal.sourceContentSha256(build('2026-11-27', { observations: extra })), seal.sourceContentSha256(first));
  const changed = f.observations.map((observation, index) =>
    index === 0 ? { ...observation, value: (observation.value || 0) + 0.01, raw_value: String((observation.value || 0) + 0.01) } : observation
  );
  assert.notEqual(seal.sourceContentSha256(build('2026-11-27', { observations: changed })), seal.sourceContentSha256(first));
});

test('storage that still holds the sealed set reproduces the seal', () => {
  const comparison = seal.compareSeal(sealed(), identityOfRows(STORED));
  assert.equal(comparison.status, seal.COMPARISON.REPRODUCED);
  assert.equal(comparison.decision, seal.DECISION.REPRODUCED);
  assert.equal(comparison.identity_reproduced, true);
  assert.deepEqual(comparison.problems, []);
});

test('a rebuild that only moved the retrieval receipt is refused as a replacement', () => {
  const rebuilt = [
    rowFor(build('2026-11-27', { retrievedAtUtc: '2026-12-03T06:52:35.000Z', generatedAtUtc: '2026-12-03T06:52:35.000Z' })),
    rowFor(build('2026-11-30', { retrievedAtUtc: '2026-12-03T06:52:35.000Z', generatedAtUtc: '2026-12-03T06:52:35.000Z' }))
  ];
  const comparison = seal.compareSeal(sealed(), identityOfRows(rebuilt));
  assert.equal(comparison.status, seal.COMPARISON.RECEIPT_ONLY);
  assert.equal(comparison.decision, seal.DECISION.KEEP_SEAL);
  assert.equal(comparison.replacement_permitted, false);
  assert.equal(comparison.identity_reproduced, false);
  assert.equal(comparison.findings.length, 2);
  assert.ok(comparison.findings.every((finding) => finding.same_source_content === true));
  assert.match(comparison.problems.join(' '), /retrieval receipt/);
});

test('a changed observation cannot be applied to a sealed version', () => {
  const f = fixture();
  const changed = f.observations.map((observation) => ({ ...observation, value: (observation.value || 0) + 0.25 }));
  const rebuilt = [
    rowFor(build('2026-11-27', { observations: changed })),
    rowFor(build('2026-11-30', { observations: changed }))
  ];
  const comparison = seal.compareSeal(sealed(), identityOfRows(rebuilt));
  assert.equal(comparison.status, seal.COMPARISON.CONTENT_CHANGED);
  assert.equal(comparison.decision, seal.DECISION.NEW_VERSION);
  assert.equal(comparison.replacement_permitted, false);
  assert.match(comparison.problems.join(' '), /cannot be carried under version/);
  assert.throws(() => seal.assertSealReproduced(sealed(), identityOfRows(rebuilt)), /SOURCE_CONTENT_CHANGED/);
});

test('a different session set or a different version number is refused', () => {
  const fewer = seal.compareSeal(sealed(), identityOfRows([STORED[0]]));
  assert.equal(fewer.status, seal.COMPARISON.SET_CHANGED);
  assert.equal(fewer.decision, seal.DECISION.NEW_VERSION);
  const otherVersion = seal.compareSeal(sealed(), identityOfRows(STORED, 4));
  assert.equal(otherVersion.status, seal.COMPARISON.VERSION_MISMATCH);
  assert.match(otherVersion.problems.join(' '), /fixes dataset version 1/);
});

test('an absent or malformed seal cannot be read as a match', () => {
  const absent = seal.compareSeal(null, identityOfRows(STORED));
  assert.equal(absent.status, seal.COMPARISON.NO_SEAL);
  assert.equal(absent.decision, seal.DECISION.SEAL_FIRST);
  assert.equal(absent.identity_reproduced, false);
  const broken = sealed();
  broken.identity.manifest_sha256 = 'c'.repeat(64);
  assert.equal(seal.compareSeal(broken, identityOfRows(STORED)).status, seal.COMPARISON.NO_SEAL);
  assert.ok(seal.sealProblems(broken).some((problem) => /manifest_sha256 does not reproduce/.test(problem)));
});

test('a seal is written once and cannot be changed afterwards', () => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'dataset-seal-'));
  const file = path.join(dir, 'front.v1.seal.json');
  const document = sealed();
  const first = seal.writeSeal({ file, seal: document });
  assert.equal(first.written, true);
  const bytes = fs.readFileSync(file, 'utf8');
  const again = seal.writeSeal({ file, seal: document });
  assert.equal(again.written, false);
  assert.equal(fs.readFileSync(file, 'utf8'), bytes);

  // A second write that describes a different package set is refused, and the file is untouched.
  const changedRows = [rowFor(build('2026-11-27')), rowFor(build('2026-11-30', { retrievedAtUtc: '2026-12-04T00:00:00.000Z' }))];
  const other = seal.sealDocument({
    identity: identityOfRows(changedRows),
    manifest: MANIFEST,
    sealedAtUtc: '2026-12-04T00:00:00.000Z'
  });
  assert.throws(() => seal.writeSeal({ file, seal: other }), (error) => error.code === 'SEALED_VERSION_IMMUTABLE');
  assert.equal(fs.readFileSync(file, 'utf8'), bytes);
});


test('the committed seal names six packages and reproduces its own identity', () => {
  const file = path.join(root, 'datasets', 'front.v3.seal.json');
  assert.ok(fs.existsSync(file), 'datasets/front.v3.seal.json must be committed');
  const document = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(seal.sealProblems(document), []);
  assert.equal(document.dataset_version, 3);
  assert.equal(document.identity.package_count, 6);
  for (const entry of document.identity.packages) {
    assert.match(entry.package_id, /^us_2y_yield-[0-9a-f]{16}$/);
    assert.equal(entry.package_id, `us_2y_yield-${entry.content_sha256.slice(0, 16)}`);
  }
  assert.match(document.manifest.run_key, /^dgs2\|v0\.1\.2\|ALFRED_VINTAGE_SWEEP\|/);
  assert.equal(document.manifest.executions.length, 2);
  // The execution that inserted nothing is named as an execution, not as the dataset.
  assert.deepEqual(
    document.manifest.executions.map((entry) => [entry.execution_id, entry.packages_inserted, entry.packages_skipped]),
    [
      ['7536', 6, 0],
      ['7537', 0, 6]
    ]
  );
  assert.ok(
    document.manifest.executions.every((entry) => entry.package_ids === undefined),
    'package ids an execution returned must not be copied into the seal'
  );
});

test('the attempts ledger keeps the never-stored ids beside the seal, not inside it', () => {
  const file = path.join(root, 'datasets', 'front.retrieval-attempts.json');
  assert.ok(fs.existsSync(file), 'datasets/front.retrieval-attempts.json must be committed');
  const ledger = JSON.parse(fs.readFileSync(file, 'utf8'));
  const sealDocument = JSON.parse(fs.readFileSync(path.join(root, 'datasets', 'front.v3.seal.json'), 'utf8'));
  const sealedIds = sealDocument.identity.packages.map((entry) => entry.package_id);
  assert.equal(ledger.seal.identity_sha256, sealDocument.identity.identity_sha256);
  assert.equal(ledger.attempts.rows.length, 8);
  assert.equal(ledger.attempts.counts.FAILED, 6);
  assert.equal(ledger.attempts.counts.WROTE_PACKAGES, 1);
  assert.equal(ledger.attempts.counts.BUILT_NOT_STORED, 1);
  assert.deepEqual(
    ledger.attempts.package_ids_never_stored.map((entry) => entry.execution_id),
    ['7537']
  );
  for (const id of ledger.attempts.package_ids_never_stored[0].package_ids) {
    assert.ok(!sealedIds.includes(id), `${id} is an attempt, not the sealed set`);
  }
  assert.equal(ledger.finding.overwrite_occurred, false);
  assert.equal(ledger.finding.answer, 'A_STATUS_EXPORT_NAMED_A_REBUILD_THAT_WAS_NEVER_STORED');
  assert.deepEqual(ledger.finding.stored_set.package_ids, sealedIds);
  // The three writes are kept: version 1, version 2 and version 3 each have their own stored package set.
  assert.deepEqual(ledger.writes.map((write) => write.dataset_version), [1, 2, 3]);
  assert.deepEqual(ledger.writes.map((write) => write.matches_seal), [false, false, true]);
  // Versions 1 and 3 carry the same source content per session; version 2 is the one that added an observation.
  assert.equal(ledger.source_content_across_versions.length, 6);
  assert.ok(ledger.source_content_across_versions.every((entry) => entry.identical_across.some((group) => group.join() === '1,3')));
  assert.equal(ledger.observation_receipts.differing.length, 0);
});

test('the session set is checked against the declared window, not against itself', () => {
  const expected = sessionPackage.listSessionDates('2026-11-23', '2026-11-30');
  assert.deepEqual(expected, ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-30']);
  const rows = STORED;
  const partial = seal.sessionSetProblems({ expectedSessions: expected, rows });
  assert.equal(partial.expected, 6);
  assert.equal(partial.stored, 2);
  assert.equal(partial.missing.length, 4);
  assert.match(partial.problems.join(' '), /4 declared session\(s\) have no stored package: 2026-11-23/);

  const complete = seal.sessionSetProblems({
    expectedSessions: expected,
    rows: expected.map((date) => ({ session_date: date }))
  });
  assert.deepEqual(complete.problems, []);
  assert.equal(complete.unique, 6);
  assert.equal(complete.session_set_sha256, partial.session_set_sha256, 'the digest covers the declared set');

  const duplicated = seal.sessionSetProblems({
    expectedSessions: expected,
    rows: [...expected.map((date) => ({ session_date: date })), { session_date: '2026-11-24' }]
  });
  assert.match(duplicated.problems.join(' '), /hold more than one stored row/);
  assert.deepEqual(duplicated.duplicates, [{ session_date: '2026-11-24', rows: 2 }]);

  const outside = seal.sessionSetProblems({
    expectedSessions: expected,
    rows: [...expected.map((date) => ({ session_date: date })), { session_date: '2026-12-01' }]
  });
  assert.match(outside.problems.join(' '), /outside the declared window/);
  assert.deepEqual(outside.extra, ['2026-12-01']);
});

test('a scope records the window, the session rule and what storage had to reproduce', () => {
  const window = { start: '2026-11-23', end: '2026-11-30' };
  const expected = sessionPackage.listSessionDates(window.start, window.end);
  const rows = expected.map((date) => ({ ...STORED[0], session_date: date, ingestion_run_id: 'run-1' }));
  const { scope, problems } = seal.scopeDocument({
    windowName: 'first-slice',
    window,
    expectedSessions: expected,
    rows,
    digests: { reproduced: rows.length, failed: [] }
  });
  assert.deepEqual(problems, []);
  assert.equal(scope.schema_version, seal.SCOPE_SCHEMA_VERSION);
  assert.equal(scope.window_name, 'first-slice');
  assert.deepEqual(scope.window, window);
  assert.equal(scope.sessions_stored, 6);
  assert.equal(scope.sessions_expected, 6);
  assert.equal(scope.duplicate_sessions.length, 0);
  assert.equal(scope.missing_sessions.length, 0);
  assert.equal(scope.digests_reproduced, 6);
  assert.deepEqual(scope.ingestion_run_ids, ['run-1']);
  assert.match(scope.session_rule, /weekday session starts/);

  // Two runs in one scope cannot be sealed as one dataset.
  const twoRuns = seal.scopeDocument({
    windowName: 'first-slice',
    window,
    expectedSessions: expected,
    rows: [...rows.slice(1), { ...rows[0], ingestion_run_id: 'run-2' }],
    digests: { reproduced: 6, failed: [] }
  });
  assert.match(twoRuns.problems.join(' '), /ingestion runs wrote this scope/);

  // A digest that does not reproduce is named by session before a seal can be written.
  const failedDigest = seal.scopeDocument({
    windowName: 'first-slice',
    window,
    expectedSessions: expected,
    rows,
    digests: { reproduced: 5, failed: [{ session_date: '2026-11-30' }] }
  });
  assert.match(failedDigest.problems.join(' '), /do not reproduce: 2026-11-30/);
});

test('a stored scope is compared field by field, and an older seal without one stays valid', () => {
  const window = { start: '2026-11-23', end: '2026-11-30' };
  const expected = sessionPackage.listSessionDates(window.start, window.end);
  const rows = expected.map((date) => ({ ...STORED[0], session_date: date, ingestion_run_id: 'run-1' }));
  const build = (extra = {}) =>
    seal.scopeDocument({
      windowName: 'first-slice',
      window,
      expectedSessions: expected,
      rows,
      digests: { reproduced: 6, failed: [] },
      ...extra
    }).scope;
  const baseline = build();
  assert.deepEqual(seal.scopeProblems(baseline, build()), []);
  assert.deepEqual(seal.scopeProblems(null, baseline), [], 'a version-3 seal records no scope and is not refused for it');
  assert.match(seal.scopeProblems(baseline, null).join(' '), /carries a scope and the candidate carries none/);
  const widerRows = sessionPackage
    .listSessionDates('2024-12-02', '2026-11-30')
    .map((date) => ({ ...STORED[0], session_date: date, ingestion_run_id: 'run-1' }));
  const wider = seal.scopeDocument({
    windowName: 'full',
    window: { start: '2024-12-02', end: '2026-11-30' },
    expectedSessions: sessionPackage.listSessionDates('2024-12-02', '2026-11-30'),
    rows: widerRows,
    digests: { reproduced: widerRows.length, failed: [] }
  }).scope;
  assert.equal(widerRows.length, 521, 'the full window is 521 weekday session starts');
  assert.equal(wider.sessions_expected, 521);
  assert.match(seal.scopeProblems(baseline, wider).join(' '), /2024-12-02\.\.2026-11-30/);
  assert.equal(seal.scopeOf({ dataset_version: 3 }), null);
  assert.equal(seal.scopeOf({ scope: baseline }).window_name, 'first-slice');
});

test('a six-session window is a subset of a wider sealed version only if it is unchanged', () => {
  const wider = [rowFor(build('2026-11-23')), ...STORED];
  const subset = seal.subsetOfSeal(sealed(), wider);
  assert.equal(subset.is_subset, true);
  assert.equal(subset.checked, 2);
  const moved = wider.map((row) =>
    row.session_date === '2026-11-30' ? { ...row, content_sha256: 'd'.repeat(64), package_id: 'us_2y_yield-' + 'd'.repeat(16) } : row
  );
  const changed = seal.subsetOfSeal(sealed(), moved);
  assert.equal(changed.is_subset, false);
  assert.deepEqual(changed.changed.map((entry) => entry.session_date), ['2026-11-30']);
  const absent = seal.subsetOfSeal(sealed(), [wider[0]]);
  assert.equal(absent.is_subset, false);
  assert.deepEqual(absent.missing, ['2026-11-27', '2026-11-30']);
});

test('a narrower window is reported as a member set, never as the dataset', () => {
  const membership = seal.membersOfSeal(sealed(), STORED);
  assert.equal(membership.all_members, true);
  assert.equal(membership.checked, 2);
  const wider = seal.membersOfSeal(sealed(), [...STORED, rowFor(build('2026-11-23'))]);
  assert.equal(wider.all_members, false);
  assert.deepEqual(wider.not_named, ['2026-11-23']);
  const moved = seal.membersOfSeal(sealed(), [STORED[0], { ...STORED[1], content_sha256: 'e'.repeat(64) }]);
  assert.equal(moved.all_members, false);
  assert.deepEqual(moved.changed.map((entry) => entry.session_date), ['2026-11-30']);
});

test('the committed full-window seal names 521 packages and a scope it can re-check', () => {
  const file = path.join(root, 'datasets', 'front.v4.seal.json');
  assert.ok(fs.existsSync(file), 'datasets/front.v4.seal.json must be committed');
  const document = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(seal.sealProblems(document), []);
  assert.equal(document.dataset_version, 4);
  assert.equal(document.identity.package_count, 521);
  assert.match(document.manifest.run_key, /^dgs2\|v0\.1\.2\|ALFRED_VINTAGE_SWEEP\|2024-12-01\.\.2026-11-30\|/);
  assert.equal(document.manifest.packages_built, 521);
  assert.equal(document.manifest.packages_written, 521);
  assert.equal(document.manifest.observations_seen, 522);
  assert.deepEqual(document.scope.window, { start: '2024-12-01', end: '2026-11-30' });
  assert.equal(document.scope.sessions_expected, 521);
  assert.equal(document.scope.sessions_stored, 521);
  assert.equal(document.scope.unique_sessions, 521);
  assert.deepEqual(document.scope.duplicate_sessions, []);
  assert.deepEqual(document.scope.missing_sessions, []);
  assert.deepEqual(document.scope.extra_sessions, []);
  assert.equal(document.scope.digests_reproduced, 521);
  assert.deepEqual(document.scope.digests_failed, []);
  assert.equal(document.scope.ingestion_run_ids.length, 1);
  assert.match(document.scope.ingestion_run_ids[0], /^[0-9a-f-]{36}$/);

  // The recorded session set is the collector's own rule over the scope window, recomputed here.
  const expected = sessionPackage.listSessionDates(document.scope.window.start, document.scope.window.end);
  assert.equal(expected.length, 521);
  assert.equal(
    document.scope.session_set_sha256,
    seal.sessionSetProblems({ expectedSessions: expected, rows: document.identity.packages }).session_set_sha256
  );
  assert.deepEqual(
    document.identity.packages.map((entry) => entry.session_date),
    expected,
    'the sealed sessions are the declared sessions, in order'
  );
  for (const entry of document.identity.packages) {
    assert.equal(entry.package_id, `us_2y_yield-${entry.content_sha256.slice(0, 16)}`);
  }
  const manifestSessions = JSON.parse(
    fs.readFileSync(path.join(root, 'automation', 'n8n', 'data-gatherer-dgs2-full-window.manifest.json'), 'utf8')
  ).slice.sessions;
  assert.deepEqual(
    [...manifestSessions].sort().join(),
    document.identity.packages.map((entry) => entry.session_date).sort().join(),
    'the deployed workflow evidence names the same 521 sessions'
  );
});

test('the version-3 seal is left exactly as it was', () => {
  const document = JSON.parse(fs.readFileSync(path.join(root, 'datasets', 'front.v3.seal.json'), 'utf8'));
  assert.equal(document.identity.identity_sha256, 'b5ebda2f9cfeafa39e3f78cfe221a0c7c5db7b92fca80e8b49941a5a88aeacb6');
  assert.equal(document.identity.package_count, 6);
  assert.equal(document.scope, undefined, 'version 3 was sealed before scopes were recorded, and is not rewritten');
});

test('an attempt is classified by its own receipt, never by another attempt', () => {
  assert.equal(seal.classifyAttempt({ http_status: 500 }), 'FAILED');
  assert.equal(seal.classifyAttempt({ http_status: 200 }), 'NO_WRITE_RECEIPT');
  assert.equal(seal.classifyAttempt({ http_status: 200, packages_inserted: 6, packages_built: 6 }), 'WROTE_PACKAGES');
  assert.equal(seal.classifyAttempt({ http_status: 200, packages_inserted: 0, packages_built: 6 }), 'BUILT_NOT_STORED');
  const document = seal.attemptsDocument({
    input: 'front',
    componentId: 'us_2y_yield',
    seal: sealed(),
    attempts: [
      { label: 'write', at_utc: '2026-12-03T06:52:25.000Z', http_status: 200, packages_inserted: 2, packages_built: 2, returned_package_ids: STORED.map((row) => row.package_id) },
      { label: 'rebuild', at_utc: '2026-12-03T06:52:35.000Z', http_status: 200, packages_inserted: 0, packages_built: 2, returned_package_ids: ['us_2y_yield-ffffffffffffffff', 'us_2y_yield-eeeeeeeeeeeeeeee'] }
    ]
  });
  assert.equal(document.attempts[0].stored_against_seal, 'STORED');
  assert.equal(document.attempts[1].stored_against_seal, 'NOT_STORED');
  assert.equal(document.attempts[1].outcome, 'BUILT_NOT_STORED');
  assert.equal(document.package_ids_never_stored.length, 1);
});

