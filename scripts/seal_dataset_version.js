'use strict';

// Seal one stored gatherer dataset version to one manifest and one package set.
//
// The command reads storage, derives the identity from the stored rows, and either creates the seal
// (`--write`) or proves that storage still reproduces the seal (`--check`). It never edits an existing
// seal: if the package set under a sealed version differs from what the seal names, the write is
// refused and the difference is printed, because the only legal way to describe a changed set is a new
// dataset version.
//
// The seal names the ingestion run that wrote the packages (`run_key`, its bundle digest and the
// execution ids that touched that run, taken from the committed execution evidence), so "which manifest
// does version 3 mean" is answered by a stored fact rather than by the newest row in a table.
//
// No source value is printed or written here. A seal carries package ids and digests, nothing else.

const fs = require('node:fs');
const path = require('node:path');

const seal = require('../lib/data_gatherer_first_slice/dataset_seal');
const sessionPackage = require('../lib/data_gatherer_first_slice/session_package');
const exporter = require('./export_engine_input_dataset');
const { FULL_WINDOW, WINDOW, readDefinition, secret } = require('./run_data_gatherer_dgs2_first_slice');

const root = path.resolve(__dirname, '..');
const INPUT = 'front';
const SEAL_DIR = 'datasets';
const EXECUTIONS_PATH = 'automation/n8n/data-gatherer-dgs2-first-slice.executions.json';
const FULL_WINDOW_EVIDENCE = 'automation/n8n/data-gatherer-dgs2-full-window.manifest.json';
const ATTEMPTS_FILE = 'datasets/front.retrieval-attempts.json';
const RUNS_TABLE = 'data_gatherer_ingestion_runs';
const LEDGER_TABLE = 'data_gatherer_runs';
const HISTORY_TABLE = 'data_gatherer_session_packages';

function sealFileFor({ input = INPUT, version, dir = SEAL_DIR } = {}) {
  return path.join(root, dir, `${input}.v${version}.seal.json`);
}

function relativeToRoot(file) {
  return path.relative(root, file).replace(/\\/g, '/');
}

async function fetchJson({ fetchImpl = fetch, pathAndQuery }) {
  const url = secret('SUPABASE_URL').replace(/\/$/, '');
  const key = secret('SUPABASE_SERVICE_ROLE_KEY');
  const response = await fetchImpl(`${url}/rest/v1/${pathAndQuery}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` }
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`GET ${pathAndQuery} -> ${response.status} ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

/** The run that wrote the packages: one row, named by the rows themselves rather than by recency. */
async function fetchManifest({ fetchImpl = fetch, ingestionRunId } = {}) {
  if (!ingestionRunId) throw new Error('the stored rows name no ingestion run');
  const rows = await fetchJson({
    fetchImpl,
    pathAndQuery: `${RUNS_TABLE}?id=eq.${encodeURIComponent(ingestionRunId)}&select=*`
  });
  if (!Array.isArray(rows) || rows.length !== 1) throw new Error(`${RUNS_TABLE} returned ${rows.length} row(s) for ${ingestionRunId}`);
  const run = rows[0];
  const metadata = run.metadata || {};
  return {
    run_key: run.run_key,
    ingestion_run_id: run.id,
    bundle_sha256: metadata.payload_sha256 || null,
    bundle_version: metadata.schema_version || null,
    component_id: run.component_id,
    series_key: run.series_key,
    source_vendor: run.source_vendor,
    retrieval_mode: run.retrieval_mode,
    retrieval_status: run.retrieval_status,
    package_version_policy: run.package_version_policy,
    requested_window: { start: run.requested_start, end: run.requested_end },
    vintage_window: { start: run.realtime_start, end: run.realtime_end },
    started_at: run.started_at,
    completed_at: run.completed_at,
    observations_seen: run.observations_seen,
    packages_built: run.packages_built,
    packages_written: run.packages_written,
    execution_recorded_on_run: run.execution_id || null,
    execution_basis:
      'the execution the ingestion run row records, which is the execution that opened the run and not necessarily the one that inserted the packages; the execution ids that touched the run are listed in executions',
    executions: []
  };
}

/**
 * The executions that touched the sealed run, from the committed execution evidence.
 *
 * The ingestion run row keeps one execution id - the one that opened the run - while the packages were
 * inserted by a later execution of the same run. Both facts are recorded rather than one being chosen.
 */
function executionsForRun({
  file = path.join(root, EXECUTIONS_PATH),
  fullWindowFile = path.join(root, FULL_WINDOW_EVIDENCE),
  ingestionRunId,
  runKey,
  requestedWindow = null,
  packageVersion = null
} = {}) {
  const entries = [];
  if (fs.existsSync(file)) {
    const document = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    const attempts = Array.isArray(document.attempts) ? document.attempts : [];
    entries.push(
      ...attempts
        .filter((attempt) => {
          const receipt = attempt.receipt || {};
          if (!receipt.ok) return false;
          if (ingestionRunId && receipt.run_id === ingestionRunId) return true;
          return Boolean(runKey) && receipt.run_key === runKey;
        })
        .map((attempt) => {
          const storage = (attempt.receipt || {}).storage || {};
          return {
            execution_id: attempt.execution_id || null,
            label: attempt.label || null,
            at_utc: attempt.requested_at || null,
            http_status: Number.isInteger(attempt.http_status) ? attempt.http_status : null,
            packages_inserted: Number.isInteger(storage.packages_inserted) ? storage.packages_inserted : null,
            packages_skipped: Number.isInteger(storage.packages_skipped) ? storage.packages_skipped : null,
            // The package ids an execution returned are deliberately not copied into the seal: an execution
            // that inserted nothing returned ids that are not the dataset, and they belong in the attempts
            // ledger beside the seal, not inside it.
            package_ids_recorded_in: ATTEMPTS_FILE
          };
        })
    );
  }
  // The full-window workflow is a different deployment from the frozen first slice, so its executions are
  // read from its own committed evidence - and only when that evidence describes the same window and the
  // same package version this run wrote. A successful execution there is a replay of an existing run: the
  // committed manifest records the outcome in prose, not as an itemised receipt, so the counts stay null
  // rather than being invented here.
  if (requestedWindow && fs.existsSync(fullWindowFile)) {
    const document = JSON.parse(fs.readFileSync(fullWindowFile, 'utf8').replace(/^\uFEFF/, ''));
    const slice = document.slice || {};
    const sameWindow = slice.window && slice.window.start === requestedWindow.start && slice.window.end === requestedWindow.end;
    const sameVersion = !Number.isInteger(packageVersion) || slice.package_version === packageVersion;
    const verified = (document.deployment && document.deployment.verified) || {};
    const executions = verified.executions || {};
    if (sameWindow && sameVersion) {
      for (const executionId of Array.isArray(executions.success) ? executions.success : []) {
        entries.push({
          execution_id: String(executionId),
          label: `full-window webhook run (deployed workflow ${verified.workflow_id || 'unnamed'})`,
          at_utc: null,
          http_status: null,
          packages_inserted: null,
          packages_skipped: null,
          receipt: 'recorded in the committed workflow manifest as a replay; no itemised receipt',
          receipt_note: executions.note || null,
          package_ids_recorded_in: FULL_WINDOW_EVIDENCE
        });
      }
    }
  }
  return entries;
}

/** The seal document for the version the stored rows carry. Never assigns a version. */
function buildSeal({ rows, definition, manifest, sealedAtUtc, executions = [], scope = null }) {
  if (!Array.isArray(rows) || !rows.length) throw new Error('no stored package rows were returned');
  const versions = [...new Set(rows.map((row) => row.dataset_version || row.package_version))];
  if (versions.some((version) => version === undefined || version === null)) {
    throw new Error('a stored row carries no package version, so the dataset version cannot be named');
  }
  if (versions.length !== 1) {
    throw new Error(`the window holds more than one dataset version (${versions.join(', ')}); one seal is one version`);
  }
  const identity = seal.identityOf({
    input: INPUT,
    componentId: definition.component.id,
    datasetVersion: versions[0],
    rows
  });
  return seal.sealDocument({
    identity,
    manifest: { ...manifest, executions },
    sealedAtUtc,
    scope
  });
}

function describe(document, file) {
  const lines = [
    `dataset ${document.input} v${document.dataset_version} seal -> ${file}`,
    `identity_sha256: ${document.identity.identity_sha256}`,
    `manifest_sha256: ${document.identity.manifest_sha256}`,
    `packages: ${document.identity.package_count}; manifest: ${document.manifest.run_key}`,
    `bundle sha256: ${document.manifest.bundle_sha256}`,
    `executions touching the run: ${document.manifest.executions
      .map((entry) =>
        entry.packages_inserted === null
          ? `${entry.execution_id}(no itemised receipt)`
          : `${entry.execution_id}(${entry.packages_inserted} inserted, ${entry.packages_skipped} skipped)`
      )
      .join(', ') || 'none recorded'}`
  ];
  for (const entry of document.identity.packages) {
    lines.push(
      `  ${entry.session_date} ${entry.package_id} sha256 ${entry.content_sha256.slice(0, 12)}... ` +
        `content ${entry.source_content_sha256.slice(0, 12)}...`
    );
  }
  return lines.join('\n');
}


// Two scopes, named the way the collector names them. The default is the assignment's own period,
// because a version is the whole window it was collected for: defaulting to the six-session first
// slice was how a 521-package version came to be asked about through a six-package hole.
const WINDOWS = Object.freeze({
  'first-slice': { ...WINDOW },
  full: { ...FULL_WINDOW }
});
const DEFAULT_WINDOW = 'full';

function windowFor(name) {
  const window = WINDOWS[name];
  if (!window) throw new Error(`--window must be "first-slice" or "full", got ${JSON.stringify(name)}`);
  return { ...window };
}

function parseFlags(argv) {
  const dirIndex = argv.indexOf('--dir');
  const versionIndex = argv.indexOf('--version');
  const compareIndex = argv.indexOf('--compare-seal');
  const windowIndex = argv.indexOf('--window');
  let version = null;
  if (versionIndex >= 0) {
    version = Number(argv[versionIndex + 1]);
    if (!Number.isInteger(version)) throw new Error(`--version ${argv[versionIndex + 1]} is not an integer`);
  }
  const windowName = windowIndex >= 0 ? argv[windowIndex + 1] : DEFAULT_WINDOW;
  windowFor(windowName);
  return {
    write: argv.includes('--write'),
    check: argv.includes('--check'),
    subset: argv.includes('--subset'),
    earlier: argv.includes('--earlier'),
    dir: dirIndex >= 0 ? argv[dirIndex + 1] : SEAL_DIR,
    compareSeal: compareIndex >= 0 ? argv[compareIndex + 1] : null,
    window: windowName,
    version
  };
}

/** The sessions the scope window declares, from the collector's own rule - not from storage. */
function expectedSessionsFor(window) {
  return sessionPackage.listSessionDates(window.start, window.end);
}

/**
 * Re-derive each stored package's own digest from its document.
 *
 * A row whose `content_sha256` no longer reproduces is not a package that "differs a little": it is a
 * stored document that does not match the digest the dataset identity is built from. The whole set is
 * checked before a seal is written, and the failures are named by session.
 */
function verifyDigests(rows) {
  const failed = [];
  let reproduced = 0;
  for (const row of rows) {
    let actual = null;
    try {
      actual = seal.contentSha256Of(row.package);
    } catch (error) {
      failed.push({ session_date: row.session_date, reason: error.message });
      continue;
    }
    if (actual === row.content_sha256) reproduced += 1;
    else failed.push({ session_date: row.session_date, stored: row.content_sha256, recomputed: actual });
  }
  return { reproduced, failed, total: rows.length };
}

/** Every `datasets/front.v*.seal.json` this checkout holds, oldest version first. */
function sealFiles({ dir = SEAL_DIR } = {}) {
  const directory = path.join(root, dir);
  if (!fs.existsSync(directory)) return [];
  return fs
    .readdirSync(directory)
    .filter((name) => new RegExp(`^${INPUT}\\.v\\d+\\.seal\\.json$`).test(name))
    .map((name) => path.join(directory, name))
    .sort((left, right) => left.localeCompare(right, 'en', { numeric: true }));
}

async function storedWindow({ fetchImpl = fetch, definition, window }) {
  const rows = await exporter.fetchStoredPackages({ fetchImpl, window, definition, component: definition.component });
  const versions = [...new Set(rows.map((row) => row.dataset_version || row.package_version))];
  return { rows, versions };
}

async function main({ argv = process.argv.slice(2), fetchImpl = fetch } = {}) {
  const flags = parseFlags(argv);
  const definition = readDefinition();
  const requestedWindow = windowFor(flags.window);

  // --earlier asks a different question: are the packages an earlier seal fixed still exactly what
  // storage holds? It reads the current window and compares each earlier seal against it.
  if (flags.earlier) return checkEarlierSeals({ fetchImpl, definition, window: requestedWindow });

  const measured = await storedWindow({ fetchImpl, definition, window: requestedWindow });
  const rows = measured.rows;
  if (!rows.length) throw new Error(`storage holds no package inside ${requestedWindow.start}..${requestedWindow.end}`);
  if (measured.versions.length !== 1) {
    throw new Error(
      `the window holds more than one dataset version (${measured.versions.join(', ')}); one seal is one version`
    );
  }
  const version = measured.versions[0];
  if (flags.version !== null && flags.version !== version) {
    throw new Error(`--version ${flags.version} was asked for, but storage holds version ${version}`);
  }
  const file = sealFileFor({ version, dir: flags.dir });
  const relative = relativeToRoot(file);
  const existing = seal.readSealFile(file);

  // The window a question is asked over is the seal's own scope when it has one, so a 521-package
  // seal is never checked through the six-session hole the old default used, and a six-session
  // question is asked explicitly with --subset instead of silently becoming the whole check.
  const sealedScope = existing.present && existing.seal ? seal.scopeOf(existing.seal) : null;
  const scopeWindowName = sealedScope && sealedScope.window_name ? sealedScope.window_name : flags.window;
  const scopeWindow = sealedScope && sealedScope.window ? { ...sealedScope.window } : requestedWindow;
  const sameWindow = scopeWindow.start === requestedWindow.start && scopeWindow.end === requestedWindow.end;
  const scopeRows = sameWindow ? rows : (await storedWindow({ fetchImpl, definition, window: scopeWindow })).rows;
  const expected = expectedSessionsFor(scopeWindow);
  const digests = verifyDigests(scopeRows);
  const scopeResult = seal.scopeDocument({
    windowName: scopeWindowName,
    window: scopeWindow,
    expectedSessions: expected,
    rows: scopeRows,
    digests
  });

  if (flags.subset) {
    return checkSubset({
      rows,
      expected: expectedSessionsFor(requestedWindow),
      digests: verifyDigests(rows),
      windowName: flags.window,
      window: requestedWindow,
      sealFile: file,
      relative,
      read: existing
    });
  }

  const manifest = await fetchManifest({ fetchImpl, ingestionRunId: scopeRows[0].ingestion_run_id });
  manifest.executions = executionsForRun({
    ingestionRunId: manifest.ingestion_run_id,
    runKey: manifest.run_key,
    requestedWindow: manifest.requested_window,
    packageVersion: version
  });
  const document = await buildSeal({
    rows: scopeRows,
    definition,
    manifest,
    executions: manifest.executions,
    sealedAtUtc: new Date().toISOString(),
    scope: scopeResult.scope
  });
  const identity = document.identity;

  if (flags.compareSeal) {
    const other = JSON.parse(fs.readFileSync(path.resolve(flags.compareSeal), 'utf8'));
    const sameManifest = other.manifest_sha256 === identity.manifest_sha256;
    const sameIdentity = other.identity_sha256 === identity.identity_sha256;
    process.stdout.write(
      `${path.resolve(flags.compareSeal)}\nproducer manifest ${identity.manifest_sha256}\nother    manifest ${other.manifest_sha256}\n` +
        `producer identity ${identity.identity_sha256}\nother    identity ${other.identity_sha256}\n` +
        `${sameManifest && sameIdentity ? 'the two seals name one dataset' : 'the two seals disagree'}\n`
    );
    return sameManifest && sameIdentity ? 0 : 1;
  }

  if (flags.check) {
    if (!existing.present) {
      process.stderr.write(
        `no seal at ${relative}; storage holds ${rows.length} package(s) at version ${version} inside ` +
          `${requestedWindow.start}..${requestedWindow.end}. Run npm run seal:dataset-identity -- --write\n`
      );
      return 1;
    }
    if (existing.error) {
      process.stderr.write(`${relative} cannot be read: ${existing.error}\n`);
      return 1;
    }
    const comparison = seal.compareSeal(existing.seal, identity);
    const sealedScope = seal.scopeOf(existing.seal);
    const scopeDifferences = seal.scopeProblems(sealedScope, scopeResult.scope);
    process.stdout.write(
      `${relative}: ${comparison.status} (${comparison.decision})\n` +
        `scope: ${scopeWindowName} ${scopeWindow.start}..${scopeWindow.end}, ${scopeResult.scope.sessions_stored} stored ` +
        `of ${scopeResult.scope.sessions_expected} declared, ${scopeResult.scope.digests_reproduced} digests reproduced, ` +
        `duplicates ${scopeResult.scope.duplicate_sessions.length}\n` +
        `stored identity ${identity.identity_sha256}\nsealed identity ${comparison.sealed_identity_sha256}\n` +
        `scope reproduced: ${scopeDifferences.length ? 'no' : sealedScope ? 'yes' : 'not recorded in this seal'}\n`
    );
    for (const problem of [...comparison.problems, ...scopeDifferences]) process.stdout.write(`  ${problem}\n`);
    if (scopeResult.problems.length) {
      for (const problem of scopeResult.problems) process.stdout.write(`  storage: ${problem}\n`);
    }
    return comparison.identity_reproduced && scopeDifferences.length === 0 && scopeResult.problems.length === 0 ? 0 : 1;
  }

  if (flags.write) {
    if (scopeResult.problems.length) {
      process.stderr.write(
        `${relative}: refused, the scope was not reproduced:\n` +
          scopeResult.problems.map((problem) => `  ${problem}\n`).join('')
      );
      return 1;
    }
    try {
      const result = seal.writeSeal({ file, seal: document });
      process.stdout.write(
        `${relative}: ${result.reason}\n${describe(document, relative)}\n` +
          `scope: ${describeScope(document.scope)}\n`
      );
      return 0;
    } catch (error) {
      process.stderr.write(`${error.code || 'error'}: ${error.message}\n`);
      return 1;
    }
  }

  process.stdout.write(`${describe(document, relative)}\nscope: ${describeScope(document.scope)}\n`);
  if (existing.present && existing.seal) {
    const comparison = seal.compareSeal(existing.seal, identity);
    process.stdout.write(`existing seal: ${comparison.status} (${comparison.decision})\n`);
    for (const problem of comparison.problems) process.stdout.write(`  ${problem}\n`);
  } else {
    process.stdout.write('no seal exists yet; --write creates it, and it can never be changed afterwards\n');
  }
  if (scopeResult.problems.length) {
    for (const problem of scopeResult.problems) process.stdout.write(`scope problem: ${problem}\n`);
  }
  return 0;
}

function describeScope(scope) {
  if (!scope) return 'no scope recorded (a seal written before scopes were recorded)';
  return (
    `${scope.window_name} ${scope.window.start}..${scope.window.end}: ` +
    `${scope.sessions_stored} stored of ${scope.sessions_expected} declared sessions, ` +
    `${scope.duplicate_sessions.length} duplicate(s), ${scope.missing_sessions.length} missing, ` +
    `${scope.extra_sessions.length} outside the window, ${scope.digests_reproduced} digest(s) reproduced, ` +
    `run(s) ${scope.ingestion_run_ids.join(', ') || 'none'}, session set ${scope.session_set_sha256.slice(0, 12)}...`
  );
}

/**
 * The six-session question, asked of a wider version: are these packages still exactly what the seal
 * fixed, and does this window itself hold every session it declares?
 *
 * This is reported separately from --check on purpose. A subset reproducing is not the dataset
 * reproducing, and it must not be printed as if it were.
 */
function checkSubset({ rows, expected, digests, windowName, window, relative, read }) {
  if (!read.present) {
    process.stderr.write(`no seal at ${relative}; nothing to compare the ${windowName} window with\n`);
    return 1;
  }
  if (read.error) {
    process.stderr.write(`${relative} cannot be read: ${read.error}\n`);
    return 1;
  }
  const scope = seal.scopeOf(read.seal);
  const membership = seal.membersOfSeal(read.seal, rows);
  const setReport = seal.sessionSetProblems({ expectedSessions: expected, rows });
  process.stdout.write(
    `${windowName} ${window.start}..${window.end}: ${rows.length} stored package(s) for ${expected.length} declared session(s)\n` +
      `digests reproduced in this window: ${digests.reproduced}/${digests.total}\n` +
      `membership of ${relative} (${read.seal.identity.package_count} sealed package(s)): ` +
      `${membership.all_members ? 'every package in this window is named by the seal, unchanged' : 'not every package in this window is the sealed one'}\n` +
      `this window's own session set: ${setReport.problems.length ? 'incomplete' : 'complete'}\n` +
      `${scope ? `sealed scope: ${describeScope(scope)}\n` : 'the seal records no scope (written before scopes were recorded)\n'}`
  );
  for (const problem of [...setReport.problems, ...membership.problems]) process.stdout.write(`  ${problem}\n`);
  return setReport.problems.length === 0 && membership.all_members ? 0 : 1;
}

/**
 * Every earlier seal, checked against the rows its own version still has.
 *
 * A seal fixes bytes, not a claim of precedence. Once a wider version supersedes a session, the current
 * view returns the newer package - so asking an earlier seal to match the current view would fail by
 * construction and say nothing. The question worth asking is whether the rows the earlier version wrote
 * are still stored unchanged, which is what the append-only package table answers. Supersession is
 * reported beside that answer rather than being folded into it.
 */
async function checkEarlierSeals({ fetchImpl = fetch, definition, window }) {
  const files = sealFiles();
  if (!files.length) {
    process.stderr.write(`no ${INPUT}.v<version>.seal.json files in ${SEAL_DIR}\n`);
    return 1;
  }
  const current = await storedWindow({ fetchImpl, definition, window });
  process.stdout.write(
    `current view over ${window.start}..${window.end}: ${current.rows.length} package(s) at version(s) ` +
      `${current.versions.join(', ') || 'none'}\n`
  );
  let ok = true;
  for (const file of files) {
    const relative = relativeToRoot(file);
    const read = seal.readSealFile(file);
    if (!read.present || read.error) {
      ok = false;
      process.stdout.write(`${relative}: cannot be read (${read.error || 'absent'})\n`);
      continue;
    }
    const version = read.seal.dataset_version;
    const scope = seal.scopeOf(read.seal);
    const sealedWindow = scope && scope.window ? { ...scope.window } : { ...window };
    const archived = await exporter.fetchStoredPackages({
      fetchImpl,
      window: sealedWindow,
      definition,
      component: definition.component,
      table: HISTORY_TABLE,
      packageVersion: version
    });
    const identity = seal.identityOf({
      input: INPUT,
      componentId: definition.component.id,
      datasetVersion: version,
      rows: archived
    });
    const comparison = seal.compareSeal(read.seal, identity);
    const digests = verifyDigests(archived);
    const currentVersions = [
      ...new Set(current.rows.filter((row) => read.seal.identity.packages.some((entry) => entry.session_date === row.session_date))
        .map((row) => row.dataset_version || row.package_version))
    ];
    const superseded = currentVersions.length > 0 && (currentVersions.length !== 1 || currentVersions[0] !== version);
    process.stdout.write(
      `${relative} (version ${version}, ${read.seal.identity.package_count} package(s), ${sealedWindow.start}..${sealedWindow.end}): ` +
        `${comparison.status} from ${archived.length} archived row(s), ${digests.reproduced}/${digests.total} digest(s) reproduced` +
        `${superseded ? `; superseded in the current view by version ${currentVersions.join(', ')}` : ''}\n`
    );
    for (const problem of [...comparison.problems, ...digests.failed.map((entry) => `${entry.session_date}: digest does not reproduce`)]) {
      process.stdout.write(`  ${problem}\n`);
    }
    if (!comparison.identity_reproduced || digests.failed.length) ok = false;
  }
  return ok ? 0 : 1;
}

if (require.main === module) {
  main()
    .then((code) => {
      if (code !== 0) process.exitCode = code;
    })
    .catch((error) => {
      process.stderr.write(`seal_dataset_version: ${error.message}\n`);
      process.exitCode = 1;
    });
}

module.exports = {
  ATTEMPTS_FILE,
  INPUT,
  SEAL_DIR,
  WINDOWS,
  DEFAULT_WINDOW,
  buildSeal,
  checkEarlierSeals,
  checkSubset,
  describe,
  describeScope,
  executionsForRun,
  expectedSessionsFor,
  fetchJson,
  fetchManifest,
  main,
  parseFlags,
  relativeToRoot,
  sealFileFor,
  sealFiles,
  storedWindow,
  verifyDigests,
  windowFor
};

