'use strict';

// Immutable identity for a stored gatherer dataset version.
//
// The evidence that prompted this module: dataset version 3 was published carrying one set of package
// ids while storage held another. Neither set was invented - the first was written by the ingestion run,
// the second was built by a second execution that inserted nothing - but the status export published the
// ids of the document set that was never stored, so a version number was being read as an identity.
//
// A sealed version fixes the answer: one dataset version names one package set, exactly, by package id
// and content digest, and carries an identity digest over that set. Re-reading the same storage
// reproduces the identity; a rebuild that differs only in the retrieval receipt is recognised as the
// same source content and is refused as a replacement rather than becoming a new set; a change in what
// the source says cannot be applied to the sealed version at all and needs a new version and a new seal.
//
// Two digests are kept apart on purpose:
//   - content_sha256 is the package's own hash, which covers the retrieval receipt (the builder puts
//     retrieval.retrieved_at_utc inside the hashed document), so it moves when nothing about the source
//     moved;
//   - source_content_sha256 is re-derived here from what the package says about the source, with the
//     version stamp, the packaging instant and the retrieval receipt removed, so an unchanged retrieval
//     looks unchanged.
//

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const sessionPackage = require('./session_package');

const SEAL_SCHEMA_VERSION = 'data-gatherer-dataset-seal-v1';
const IDENTITY_SCHEMA_VERSION = 'data-gatherer-dataset-identity-v1';
const ATTEMPTS_SCHEMA_VERSION = 'data-gatherer-dataset-retrieval-attempts-v1';
const SCOPE_SCHEMA_VERSION = 'data-gatherer-dataset-scope-v1';

// The states a comparison can end in. The first is the only one that permits an export; the second is
// the state that says "an unchanged retrieval was rebuilt", which must not replace what is stored.
const COMPARISON = Object.freeze({
  REPRODUCED: 'SEALED_IDENTITY_REPRODUCED',
  RECEIPT_ONLY: 'RECEIPT_ONLY_REBUILD',
  CONTENT_CHANGED: 'SOURCE_CONTENT_CHANGED',
  SET_CHANGED: 'PACKAGE_SET_CHANGED',
  VERSION_MISMATCH: 'VERSION_MISMATCH',
  NO_SEAL: 'NO_SEAL',
  NO_CANDIDATE: 'NO_CANDIDATE'
});

const DECISION = Object.freeze({
  REPRODUCED: 'SEALED_IDENTITY_REPRODUCED',
  KEEP_SEAL: 'REFUSE_REPLACEMENT_KEEP_SEAL',
  NEW_VERSION: 'REFUSE_CHANGE_NEEDS_NEW_VERSION',
  SEAL_FIRST: 'SEAL_BEFORE_EXPORT'
});

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function stableStringify(value) {
  return sessionPackage.stableStringify(value);
}

function isSha256(value) {
  return /^[a-f0-9]{64}$/.test(String(value || ''));
}

function isIsoDate(value) {
  return sessionPackage.isIsoDate(value);
}

/**
 * The document with everything that is not the dataset's content removed.
 *
 * Removed by design: the package id and its hash (derived), the version stamp (the thing being
 * sealed), the packaging instant and the retrieval receipt (a fact about the attempt, not about the
 * data), and the session index and total (derived from the period, which stays).
 */
function contentDocument(document) {
  if (!document || typeof document.package !== 'object' || document.package === null) {
    throw new Error('a stored package document is required');
  }
  const copy = JSON.parse(JSON.stringify(document));
  const inner = copy.package;
  delete inner.package_id;
  delete inner.content_sha256;
  delete inner.package_version;
  delete inner.generated_at_utc;
  if (inner.retrieval && typeof inner.retrieval === 'object') {
    delete inner.retrieval.retrieved_at_utc;
    delete inner.retrieval.request_id;
  }
  if (copy.period && typeof copy.period === 'object') {
    delete copy.period.session_index;
    delete copy.period.total_sessions;
  }
  return copy;
}

/** The digest of what the package says about the source, with version, receipt and packaging instant out. */
function sourceContentSha256(document) {
  return sha256(stableStringify(contentDocument(document)));
}

/**
 * The package's own `content_sha256`, re-derived from the stored document.
 *
 * The rule already existed in scripts/export_engine_input_dataset.js, which used it to refuse a drifted
 * row. It lives here now because the seal checks the same property over the whole version, and two
 * copies of a hashing rule are two chances to disagree. The exported name is kept for that caller.
 */
function contentSha256Of(document) {
  if (!document || !document.package) throw new Error('a stored package document is required');
  const { package_id: packageId, content_sha256: contentSha, ...inner } = document.package;
  return sha256(stableStringify({ ...document, package: { ...inner, generated_at_utc: null } }));
}

// Raw source values never enter this module's output. A content digest is computed from a document that
// may contain values, and only the digest is published. Research only: nothing here reads the clock for
// a decision, writes to storage or calls a provider.


/**
 * The manifest entry of one package: what a version holds, and nothing a later retrieval can move.
 * This is the entry the engine's own seal hashes, so the digest below is the same number in both.
 */
function manifestEntryOf(row) {
  return {
    session_date: row.session_date,
    package_id: row.package_id,
    content_sha256: row.content_sha256
  };
}

/** One content entry: what the package says, with the version stamp and the retrieval receipt left out. */
function contentEntryOf(row) {
  const inner = (row.package && row.package.package) || {};
  const status = inner.session_status || {};
  const value = inner.value || null;
  return {
    session_date: row.session_date,
    source_status: inner.source_status || null,
    input_completeness: status.input_completeness || null,
    input_verification: status.input_verification || null,
    decision_status: status.decision_status || null,
    label_availability: status.label_availability || null,
    observation_date: value ? value.date : null,
    value_present: typeof (value && value.value) === 'number',
    level: value && typeof value.value === 'number' ? value.value : null,
    released_at_utc: value ? isoInstant(value.release_at_utc) : null
  };
}

function isoInstant(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

/**
 * The identity of one dataset version, read from the stored rows.
 *
 * Two digests, deliberately different questions:
 *   - `manifest_sha256` covers the manifest: one entry per session with the package id and the digest
 *     the gatherer computed. It is the identity the engine's own seal carries, computed here from
 *     storage, so the two repositories publish the same number for the same six packages.
 *   - `identity_sha256` covers what the packages say - release state, the four session fields, the
 *     observation date and the level each package selected - with the version stamp and the retrieval
 *     receipt left out. A rebuild that only moved its receipt keeps this digest.
 *
 * Deterministic by construction: no instant, no read time and no row order enters either digest.
 */
function identityOf({ input, componentId, datasetVersion, rows } = {}) {
  if (!input) throw new Error('an input key is required');
  if (!componentId) throw new Error('a component id is required');
  if (!Number.isInteger(datasetVersion)) throw new Error(`dataset version ${JSON.stringify(datasetVersion)} is not an integer`);
  if (!Array.isArray(rows) || !rows.length) throw new Error('the stored rows are required');
  const bySession = (left, right) => left.session_date.localeCompare(right.session_date);
  const manifest = rows.map(manifestEntryOf).sort(bySession);
  const content = rows.map(contentEntryOf).sort(bySession);
  const packages = rows
    .map((row) => ({ ...manifestEntryOf(row), source_content_sha256: sourceContentSha256(row.package) }))
    .sort(bySession);
  return {
    schema_version: IDENTITY_SCHEMA_VERSION,
    input,
    component_id: componentId,
    dataset_version: datasetVersion,
    package_count: manifest.length,
    manifest_sha256: sha256(stableStringify(manifest)),
    identity_sha256: sha256(stableStringify(content)),
    manifest,
    packages
  };
}

/**
 * Why a stored package set is not the session set the window declares.
 *
 * A version number is not a scope: 521 packages and 6 packages can both honestly be "version 4" if the
 * tool that read them asked for different dates. The scope is therefore checked against the session
 * rule the collector itself uses - weekday session starts from the declared window - and every
 * departure is named: a session with no package, a package outside the window, a session holding more
 * than one stored row. None of them is repaired here and none is silently dropped.
 */
function sessionSetProblems({ expectedSessions, rows } = {}) {
  const problems = [];
  if (!Array.isArray(expectedSessions) || !expectedSessions.length) {
    problems.push('the expected session list is empty, so the version has no declared scope');
  }
  if (!Array.isArray(rows) || !rows.length) problems.push('no stored package rows were supplied');
  const stored = (Array.isArray(rows) ? rows : []).map((row) => String(row.session_date || '')).sort();
  const counts = new Map();
  for (const date of stored) counts.set(date, (counts.get(date) || 0) + 1);
  const duplicates = [...counts.entries()]
    .filter(([, count]) => count > 1)
    .map(([sessionDate, count]) => ({ session_date: sessionDate, rows: count }))
    .sort((left, right) => left.session_date.localeCompare(right.session_date));
  if (duplicates.length) {
    problems.push(
      `${duplicates.length} session(s) hold more than one stored row: ` +
        duplicates.map((entry) => `${entry.session_date} (${entry.rows} rows)`).join(', ')
    );
  }
  const expected = [...new Set(Array.isArray(expectedSessions) ? expectedSessions : [])].sort();
  const storedSet = new Set(stored.filter(Boolean));
  const missing = expected.filter((date) => !storedSet.has(date));
  const extra = [...storedSet].filter((date) => !expected.includes(date)).sort();
  if (missing.length) {
    problems.push(
      `${missing.length} declared session(s) have no stored package: ${missing.slice(0, 8).join(', ')}` +
        `${missing.length > 8 ? `, +${missing.length - 8} more` : ''}`
    );
  }
  if (extra.length) {
    problems.push(
      `${extra.length} stored session(s) are outside the declared window: ${extra.slice(0, 8).join(', ')}` +
        `${extra.length > 8 ? `, +${extra.length - 8} more` : ''}`
    );
  }
  return {
    problems,
    expected: expected.length,
    stored: stored.length,
    unique: storedSet.size,
    duplicates,
    missing,
    extra,
    session_set_sha256: sha256(stableStringify(expected))
  };
}

/**
 * The scope block a seal carries: which window it speaks for, which sessions that means, and what
 * storage had to reproduce for the seal to be written at all.
 *
 * Additive to the seal schema. A seal written before this block existed (version 3) stays valid: it
 * names its packages and says nothing about scopes, and it is not rewritten. A seal written with it can
 * be re-checked against live storage without assuming the six-session window the tool happened to use.
 */
function scopeDocument({ windowName, window, expectedSessions, rows, digests } = {}) {
  const set = sessionSetProblems({ expectedSessions, rows });
  const problems = [...set.problems];
  if (!windowName) problems.push('the scope names no window');
  if (!window || !isIsoDate(window.start) || !isIsoDate(window.end)) {
    problems.push('the scope window is not two ISO dates');
  } else if (window.start > window.end) {
    problems.push(`the scope window starts after it ends (${window.start}..${window.end})`);
  }
  const versions = [...new Set((rows || []).map((row) => row.dataset_version || row.package_version))];
  if (versions.length !== 1) {
    problems.push(`the scope holds ${versions.length} dataset version(s) (${versions.join(', ')}); one seal is one version`);
  } else if (!Number.isInteger(versions[0])) {
    problems.push('a stored row carries no package version');
  }
  const runIds = [...new Set((rows || []).map((row) => row.ingestion_run_id).filter(Boolean))].sort();
  if (runIds.length > 1) {
    problems.push(`${runIds.length} ingestion runs wrote this scope (${runIds.join(', ')}); a seal names one run`);
  }
  const digestReport = digests || {};
  const failed = Array.isArray(digestReport.failed) ? digestReport.failed : [];
  if (failed.length) {
    problems.push(
      `${failed.length} stored package digest(s) do not reproduce: ${failed
        .slice(0, 8)
        .map((entry) => entry.session_date)
        .join(', ')}`
    );
  }
  return {
    problems,
    scope: {
      schema_version: SCOPE_SCHEMA_VERSION,
      window_name: windowName,
      window: window ? { start: window.start, end: window.end } : null,
      session_rule:
        'weekday session starts, Monday to Friday local date, from lib/data_gatherer_first_slice/session_package.listSessionDates over the scope window',
      sessions_expected: set.expected,
      sessions_stored: set.stored,
      unique_sessions: set.unique,
      duplicate_sessions: set.duplicates,
      missing_sessions: set.missing,
      extra_sessions: set.extra,
      session_set_sha256: set.session_set_sha256,
      package_version: versions.length === 1 && Number.isInteger(versions[0]) ? versions[0] : null,
      ingestion_run_ids: runIds,
      digests_reproduced: Number.isInteger(digestReport.reproduced) ? digestReport.reproduced : null,
      digests_failed: failed
    }
  };
}

/** The scope a seal speaks for, or null on a seal written before scopes were recorded (version 3). */
function scopeOf(document) {
  const scope = document && document.scope;
  return scope && typeof scope === 'object' ? scope : null;
}

/** Every reason a stored package set is not the scope a seal names. Empty means it is the same scope. */
function scopeProblems(sealScope, candidateScope) {
  if (!sealScope) return [];
  if (!candidateScope) return ['the seal carries a scope and the candidate carries none'];
  const problems = [];
  const sealedWindow = sealScope.window || {};
  const candidateWindow = candidateScope.window || {};
  if (sealedWindow.start !== candidateWindow.start || sealedWindow.end !== candidateWindow.end) {
    problems.push(
      `the seal scopes ${sealedWindow.start}..${sealedWindow.end}; storage was measured over ` +
        `${candidateWindow.start}..${candidateWindow.end}`
    );
  }
  if (sealScope.session_set_sha256 !== candidateScope.session_set_sha256) {
    problems.push(
      `the sealed session set is ${sealScope.session_set_sha256}; the candidate session set is ` +
        `${candidateScope.session_set_sha256} (${sealScope.sessions_expected} sealed, ${candidateScope.sessions_expected} declared)`
    );
  }
  for (const field of ['duplicate_sessions', 'missing_sessions', 'extra_sessions', 'digests_failed']) {
    const sealedValue = Array.isArray(sealScope[field]) ? sealScope[field].length : 0;
    const candidateValue = Array.isArray(candidateScope[field]) ? candidateScope[field].length : 0;
    if (sealedValue !== candidateValue) {
      problems.push(`the seal records ${sealedValue} ${field.replace(/_/g, ' ')}; the candidate records ${candidateValue}`);
    }
  }
  if (
    Number.isInteger(sealScope.digests_reproduced) &&
    Number.isInteger(candidateScope.digests_reproduced) &&
    sealScope.digests_reproduced !== candidateScope.digests_reproduced
  ) {
    problems.push(
      `the seal records ${sealScope.digests_reproduced} reproduced digests; the candidate reproduces ${candidateScope.digests_reproduced}`
    );
  }
  const sealedRuns = Array.isArray(sealScope.ingestion_run_ids) ? sealScope.ingestion_run_ids.join(',') : '';
  const candidateRuns = Array.isArray(candidateScope.ingestion_run_ids) ? candidateScope.ingestion_run_ids.join(',') : '';
  if (sealedRuns !== candidateRuns) {
    problems.push(`the seal names ingestion run(s) ${sealedRuns || 'none'}; the candidate names ${candidateRuns || 'none'}`);
  }
  return problems;
}

/**
 * Whether every package a seal names is present, unchanged, in a set that is otherwise wider.
 *
 * This is the six-session question asked of a 521-package version: not "did storage change" but "are
 * these six packages still byte for byte what the earlier seal fixed". A subset that disagrees is not a
 * subset, and a package whose content digest moved is named rather than averaged away.
 */
function subsetOfSeal(seal, rows) {
  const sealedIdentity = (seal && seal.identity) || null;
  if (!sealedIdentity || !Array.isArray(sealedIdentity.packages)) {
    return { is_subset: false, checked: 0, problems: ['the seal names no packages'], missing: [], changed: [] };
  }
  const bySession = new Map((rows || []).map((row) => [row.session_date, row]));
  const missing = [];
  const changed = [];
  for (const entry of sealedIdentity.packages) {
    const row = bySession.get(entry.session_date);
    if (!row) {
      missing.push(entry.session_date);
      continue;
    }
    if (row.package_id !== entry.package_id || row.content_sha256 !== entry.content_sha256) {
      changed.push({
        session_date: entry.session_date,
        sealed_package_id: entry.package_id,
        sealed_content_sha256: entry.content_sha256,
        candidate_package_id: row.package_id,
        candidate_content_sha256: row.content_sha256
      });
    }
  }
  const problems = [];
  if (missing.length) problems.push(`${missing.length} sealed session(s) are not in the candidate: ${missing.join(', ')}`);
  if (changed.length) problems.push(`${changed.length} sealed package(s) changed: ${changed.map((entry) => entry.session_date).join(', ')}`);
  return { is_subset: problems.length === 0, checked: sealedIdentity.packages.length, missing, changed, problems };
}

/**
 * The other direction: is a narrower window entirely named by the seal, with the same ids and digests?
 *
 * This is how a six-session window is reported against a 521-package version. It says "these six are
 * members of the sealed set", which is true and useful; it does not say the six-session dataset is the
 * sealed dataset, and the caller must not print it that way.
 */
function membersOfSeal(seal, rows) {
  const sealedIdentity = (seal && seal.identity) || null;
  if (!sealedIdentity || !Array.isArray(sealedIdentity.packages)) {
    return { all_members: false, checked: 0, problems: ['the seal names no packages'], not_named: [], changed: [] };
  }
  const bySession = new Map(sealedIdentity.packages.map((entry) => [entry.session_date, entry]));
  const notNamed = [];
  const changed = [];
  for (const row of rows || []) {
    const entry = bySession.get(row.session_date);
    if (!entry) {
      notNamed.push(row.session_date);
      continue;
    }
    if (row.package_id !== entry.package_id || row.content_sha256 !== entry.content_sha256) {
      changed.push({
        session_date: row.session_date,
        candidate_package_id: row.package_id,
        candidate_content_sha256: row.content_sha256,
        sealed_package_id: entry.package_id,
        sealed_content_sha256: entry.content_sha256
      });
    }
  }
  const problems = [];
  if (notNamed.length) problems.push(`${notNamed.length} candidate session(s) are not named by the seal: ${notNamed.join(', ')}`);
  if (changed.length) problems.push(`${changed.length} candidate package(s) differ from the seal: ${changed.map((entry) => entry.session_date).join(', ')}`);
  return {
    all_members: problems.length === 0,
    checked: Array.isArray(rows) ? rows.length : 0,
    not_named: notNamed,
    changed,
    problems
  };
}

/** Every reason an identity cannot be sealed as written, so a broken one is refused rather than published. */
function identityProblems(identity) {
  const problems = [];
  if (!identity || typeof identity !== 'object') return ['the identity is absent'];
  if (identity.schema_version !== IDENTITY_SCHEMA_VERSION) {
    problems.push(`identity schema_version is ${JSON.stringify(identity.schema_version)}, expected ${IDENTITY_SCHEMA_VERSION}`);
  }
  if (!identity.input) problems.push('identity names no input');
  if (!identity.component_id) problems.push('identity names no component');
  if (!Number.isInteger(identity.dataset_version)) problems.push('identity names no dataset version');
  const packages = Array.isArray(identity.packages) ? identity.packages : [];
  if (!packages.length) problems.push('identity carries no packages');
  if (identity.package_count !== packages.length) problems.push(`identity counts ${identity.package_count} packages but lists ${packages.length}`);
  const seen = new Set();
  for (const entry of packages) {
    if (!isIsoDate(entry.session_date)) problems.push(`package ${JSON.stringify(entry.session_date)} has no ISO session date`);
    else if (seen.has(entry.session_date)) problems.push(`session ${entry.session_date} is listed twice`);
    else seen.add(entry.session_date);
    if (!entry.package_id) problems.push(`session ${entry.session_date} has no package id`);
    else if (!String(entry.package_id).startsWith(`${identity.component_id}-`)) {
      problems.push(`session ${entry.session_date} package id ${entry.package_id} does not start with the component id`);
    }
    if (!isSha256(entry.content_sha256)) problems.push(`session ${entry.session_date} has no 64-character content digest`);
    if (!isSha256(entry.source_content_sha256)) problems.push(`session ${entry.session_date} has no 64-character source-content digest`);
    if (isSha256(entry.content_sha256) && entry.package_id && !String(entry.package_id).endsWith(String(entry.content_sha256).slice(0, 16))) {
      problems.push(`session ${entry.session_date} package id does not carry the first 16 characters of its content digest`);
    }
  }
  const manifest = Array.isArray(identity.manifest) ? identity.manifest : [];
  if (!manifest.length) problems.push('identity carries no manifest entries');
  if (identity.manifest_sha256 !== sha256(stableStringify(manifest))) problems.push('manifest_sha256 does not reproduce from the manifest entries');
  if (!isSha256(identity.identity_sha256)) problems.push('identity has no 64-character content identity digest');
  return problems;
}


/**
 * The seal: one dataset version, one manifest, one set of package ids and digests.
 *
 * `manifest` names the run that wrote the packages, so "which manifest does this version mean" has an
 * answer that is stored rather than inferred from the newest run in the table.
 */
function sealDocument({ identity, manifest, sealedAtUtc, sealedBy = 'scripts/seal_dataset_version.js', scope = null } = {}) {
  const problems = identityProblems(identity);
  if (problems.length) throw new Error(`the identity cannot be sealed: ${problems.join('; ')}`);
  if (!manifest || !manifest.run_key) throw new Error('a seal needs the ingestion run that wrote the packages');
  if (!manifest.bundle_sha256 || !isSha256(manifest.bundle_sha256)) {
    throw new Error('a seal needs the bundle digest the run recorded');
  }
  return {
    schema_version: SEAL_SCHEMA_VERSION,
    seal_id: `${identity.input}-v${identity.dataset_version}`,
    sealed_at_utc: sealedAtUtc,
    sealed_by: sealedBy,
    input: identity.input,
    component_id: identity.component_id,
    dataset_version: identity.dataset_version,
    manifest,
    ...(scope ? { scope } : {}),
    identity,
    note:
      'one dataset version, one manifest, one package set; a change in what the source says needs a new version and a new seal, and a rebuild that only moved the retrieval receipt is refused as a replacement'
  };
}

/** The seal a version must reproduce, or a named reason why it cannot be compared. */
function sealProblems(document) {
  const problems = [];
  if (!document || typeof document !== 'object') return ['the seal is absent'];
  if (document.schema_version !== SEAL_SCHEMA_VERSION) {
    problems.push(`seal schema_version is ${JSON.stringify(document.schema_version)}, expected ${SEAL_SCHEMA_VERSION}`);
  }
  if (!document.manifest || !document.manifest.run_key) problems.push('the seal names no manifest');
  problems.push(...identityProblems(document.identity).map((entry) => `sealed ${entry}`));
  if (
    document.identity &&
    Number.isInteger(document.identity.dataset_version) &&
    document.dataset_version !== document.identity.dataset_version
  ) {
    problems.push(
      `the seal is stamped version ${JSON.stringify(document.dataset_version)} but its identity says ${document.identity.dataset_version}`
    );
  }
  return problems;
}


/**
 * Compare what storage now holds with what the version was sealed as.
 *
 * The four data outcomes are kept apart because they mean different things:
 *   REPRODUCED      - the same package ids and digests: the seal is the identity, export may proceed.
 *   RECEIPT_ONLY    - same source content, different package ids because the retrieval receipt moved:
 *                     the rebuild must not replace the stored set, and the seal stays as it is.
 *   CONTENT_CHANGED - the source content differs for a session: the sealed version cannot carry it.
 *   SET_CHANGED     - different sessions: likewise, a new version is the only legal route.
 */
function compareSeal(seal, identity) {
  const problems = sealProblems(seal);
  const sealedIdentity = (seal && seal.identity) || null;
  const sealedDigest = sealedIdentity ? sealedIdentity.identity_sha256 : null;
  const candidateDigest = (identity && identity.identity_sha256) || null;
  const outcome = (status, decision, extraProblems = [], findings = []) => ({
    status,
    decision,
    problems: extraProblems,
    findings,
    sealed_identity_sha256: sealedDigest,
    candidate_identity_sha256: candidateDigest,
    identity_reproduced: status === COMPARISON.REPRODUCED,
    replacement_permitted: status === COMPARISON.REPRODUCED
  });
  if (problems.length) return outcome(COMPARISON.NO_SEAL, DECISION.SEAL_FIRST, problems);
  if (!identity) return outcome(COMPARISON.NO_CANDIDATE, DECISION.KEEP_SEAL, ['no candidate identity was supplied, so storage was not compared']);
  if (identity.input !== sealedIdentity.input) {
    return outcome(COMPARISON.VERSION_MISMATCH, DECISION.NEW_VERSION, [
      `the seal is for input ${sealedIdentity.input}; the candidate is ${JSON.stringify(identity.input)}`
    ]);
  }
  if (identity.dataset_version !== sealedIdentity.dataset_version) {
    return outcome(COMPARISON.VERSION_MISMATCH, DECISION.NEW_VERSION, [
      `the seal fixes dataset version ${sealedIdentity.dataset_version}; the candidate carries version ${JSON.stringify(identity.dataset_version)}`
    ]);
  }
  const sealedBySession = new Map(sealedIdentity.packages.map((entry) => [entry.session_date, entry]));
  const candidateBySession = new Map(identity.packages.map((entry) => [entry.session_date, entry]));
  const missing = [...sealedBySession.keys()].filter((date) => !candidateBySession.has(date)).sort();
  const extra = [...candidateBySession.keys()].filter((date) => !sealedBySession.has(date)).sort();
  if (missing.length || extra.length) {
    return outcome(COMPARISON.SET_CHANGED, DECISION.NEW_VERSION, [
      `the sealed version holds ${sealedBySession.size} session(s); the candidate holds ${candidateBySession.size}` +
        `${missing.length ? `; absent from the candidate: ${missing.join(',')}` : ''}` +
        `${extra.length ? `; not in the seal: ${extra.join(',')}` : ''}`
    ]);
  }
  const manifestReproduced = identity.manifest_sha256 === sealedIdentity.manifest_sha256;
  const contentReproduced = identity.identity_sha256 === sealedIdentity.identity_sha256;
  if (manifestReproduced && contentReproduced) return outcome(COMPARISON.REPRODUCED, DECISION.REPRODUCED);
  const findings = [];
  for (const [sessionDate, sealedEntry] of sealedBySession) {
    const candidate = candidateBySession.get(sessionDate);
    if (candidate.package_id === sealedEntry.package_id && candidate.content_sha256 === sealedEntry.content_sha256) continue;
    findings.push({
      session_date: sessionDate,
      kind: contentReproduced ? COMPARISON.RECEIPT_ONLY : COMPARISON.CONTENT_CHANGED,
      sealed_package_id: sealedEntry.package_id,
      sealed_content_sha256: sealedEntry.content_sha256,
      candidate_package_id: candidate.package_id,
      candidate_content_sha256: candidate.content_sha256,
      same_source_content: contentReproduced
    });
  }
  if (contentReproduced) {
    return outcome(
      COMPARISON.RECEIPT_ONLY,
      DECISION.KEEP_SEAL,
      [
        `the candidate says the same thing as the sealed version - identical content identity ${identity.identity_sha256}` +
          ` - under ${findings.length} different package id(s): only the retrieval receipt moved, so it must not replace the sealed set`
      ],
      findings
    );
  }
  return outcome(
    COMPARISON.CONTENT_CHANGED,
    DECISION.NEW_VERSION,
    [
      `the candidate's content identity is ${identity.identity_sha256}, the sealed content identity is ${sealedIdentity.identity_sha256},` +
        ` so the dataset says something different and cannot be carried under version ${sealedIdentity.dataset_version}` +
        `${findings.length ? `; ${findings.length} manifest entr${findings.length === 1 ? 'y' : 'ies'} differ` : ''}`
    ],
    findings
  );
}

/** Throw unless the stored package set is exactly the sealed one. Used where a refusal must stop a write. */
function assertSealReproduced(seal, identity) {
  const comparison = compareSeal(seal, identity);
  if (comparison.status === COMPARISON.REPRODUCED) return comparison;
  const error = new Error(`${comparison.status}: ${comparison.problems.join('; ') || comparison.decision}`);
  error.code = comparison.status;
  error.comparison = comparison;
  throw error;
}


function readSealFile(file, { fsImpl = fs } = {}) {
  if (!fsImpl.existsSync(file)) return { present: false, seal: null, error: null };
  try {
    return { present: true, seal: JSON.parse(fsImpl.readFileSync(file, 'utf8')), error: null };
  } catch (error) {
    return { present: true, seal: null, error: error.message };
  }
}

/**
 * Write a seal, or refuse.
 *
 * Sealing is create-once. An existing seal with a different identity is not rewritten, not merged and
 * not "upgraded": the only legal way to describe a different package set is a different dataset
 * version, sealed in its own file.
 */
function writeSeal({ file, seal, fsImpl = fs, pathImpl = path } = {}) {
  if (!file) throw new Error('a seal file path is required');
  const problems = sealProblems(seal);
  if (problems.length) throw new Error(`the seal is not writable: ${problems.join('; ')}`);
  const existing = readSealFile(file, { fsImpl });
  if (existing.error) throw new Error(`${file} exists but cannot be read: ${existing.error}`);
  if (existing.present) {
    const sealedIdentity = (existing.seal && existing.seal.identity) || {};
    const sameManifest = sealedIdentity.manifest_sha256 === seal.identity.manifest_sha256;
    const sameContent = sealedIdentity.identity_sha256 === seal.identity.identity_sha256;
    if (sameManifest && sameContent) {
      return { written: false, reason: 'the version is already sealed with this identity', seal: existing.seal };
    }
    const error = new Error(
      `${file} already seals dataset version ${existing.seal && existing.seal.dataset_version} as manifest ` +
        `${sealedIdentity.manifest_sha256}; ${sameContent ? 'the same content under a new retrieval receipt' : 'a different manifest'} ` +
        `(${seal.identity.manifest_sha256}) cannot replace it. A changed package set needs a new dataset version`
    );
    error.code = 'SEALED_VERSION_IMMUTABLE';
    throw error;
  }
  fsImpl.mkdirSync(pathImpl.dirname(file), { recursive: true });
  fsImpl.writeFileSync(file, `${JSON.stringify(seal, null, 2)}\n`, 'utf8');
  return { written: true, reason: 'sealed', seal };
}

/** What one retrieval attempt did, as far as its own receipt says. Never inferred from another attempt. */
function classifyAttempt(attempt = {}) {
  if (Number.isInteger(attempt.http_status) && attempt.http_status !== 200) return 'FAILED';
  if (!Number.isInteger(attempt.packages_inserted)) return 'NO_WRITE_RECEIPT';
  if (attempt.packages_inserted > 0) return 'WROTE_PACKAGES';
  if (Number.isInteger(attempt.packages_built) && attempt.packages_built > 0) return 'BUILT_NOT_STORED';
  return 'NO_PACKAGES';
}

function normaliseAttempt(attempt = {}) {
  const returned = Array.isArray(attempt.returned_package_ids) ? attempt.returned_package_ids : [];
  return {
    label: attempt.label || null,
    at_utc: attempt.at_utc || null,
    source: attempt.source || 'unspecified',
    execution_id: attempt.execution_id === undefined ? null : attempt.execution_id,
    http_status: Number.isInteger(attempt.http_status) ? attempt.http_status : null,
    dataset_version: Number.isInteger(attempt.dataset_version) ? attempt.dataset_version : null,
    ingestion_run_key: attempt.ingestion_run_key || null,
    packages_built: Number.isInteger(attempt.packages_built) ? attempt.packages_built : null,
    packages_inserted: Number.isInteger(attempt.packages_inserted) ? attempt.packages_inserted : null,
    packages_skipped: Number.isInteger(attempt.packages_skipped) ? attempt.packages_skipped : null,
    returned_package_ids: returned,
    outcome: classifyAttempt(attempt),
    note: attempt.note || null
  };
}

/**
 * The attempts ledger: every retrieval attempt that left a receipt, kept beside the seal rather than
 * inside it. A rebuild that was refused, or that inserted nothing, is evidence about an attempt; it is
 * never evidence about what the dataset contains.
 */
function attemptsDocument({ input, componentId, seal = null, attempts = [], recordedAtUtc } = {}) {
  if (!input) throw new Error('an input key is required');
  if (!componentId) throw new Error('a component id is required');
  const sealedIds = new Set(
    seal && seal.identity && Array.isArray(seal.identity.packages) ? seal.identity.packages.map((entry) => entry.package_id) : []
  );
  const rows = attempts
    .map((attempt) => {
      const normalised = normaliseAttempt(attempt);
      const returned = normalised.returned_package_ids;
      const stored = returned.length
        ? returned.every((id) => sealedIds.has(id))
          ? 'STORED'
          : returned.some((id) => sealedIds.has(id))
            ? 'PARTLY_STORED'
            : 'NOT_STORED'
        : 'NO_PACKAGE_CLAIM';
      return { ...normalised, stored_against_seal: sealedIds.size ? stored : 'NO_SEAL' };
    })
    .sort((left, right) => String(left.at_utc).localeCompare(String(right.at_utc)));
  const counts = rows.reduce(
    (accumulator, row) => ({ ...accumulator, [row.outcome]: (accumulator[row.outcome] || 0) + 1 }),
    {}
  );
  const neverStored = rows
    .filter((row) => row.stored_against_seal === 'NOT_STORED' && row.returned_package_ids.length)
    .map((row) => ({ label: row.label, execution_id: row.execution_id, package_ids: row.returned_package_ids }));
  return {
    schema_version: ATTEMPTS_SCHEMA_VERSION,
    input,
    component_id: componentId,
    recorded_at_utc: recordedAtUtc || null,
    sealed_version: seal && Number.isInteger(seal.dataset_version) ? seal.dataset_version : null,
    sealed_identity_sha256: seal && seal.identity ? seal.identity.identity_sha256 : null,
    counts: { total: rows.length, ...counts },
    attempts: rows,
    package_ids_never_stored: neverStored,
    note:
      'one row per retrieval attempt that left a receipt; a returned package id that is not in the sealed set was built and not stored, and is recorded here rather than being published as the dataset identity'
  };
}


module.exports = {
  SEAL_SCHEMA_VERSION,
  IDENTITY_SCHEMA_VERSION,
  ATTEMPTS_SCHEMA_VERSION,
  SCOPE_SCHEMA_VERSION,
  COMPARISON,
  DECISION,
  assertSealReproduced,
  attemptsDocument,
  classifyAttempt,
  compareSeal,
  contentDocument,
  contentSha256Of,
  identityOf,
  identityProblems,
  isSha256,
  membersOfSeal,
  readSealFile,
  scopeDocument,
  scopeOf,
  scopeProblems,
  sealDocument,
  sealProblems,
  sessionSetProblems,
  sourceContentSha256,
  subsetOfSeal,
  writeSeal
};

