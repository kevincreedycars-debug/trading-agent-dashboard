'use strict';

// Record what every retrieval attempt did, beside the seal and never inside it.
//
// The stimulus: dataset version 3 was published twice with two different package ids. The stored set
// came from one execution that inserted six packages; the published ids came from a second execution of
// the same run that built six documents, inserted none and skipped six. The second set was never stored,
// so it is an attempt, not a dataset - and it is recorded here, with its reason, rather than being
// renumbered away or quietly dropped.
//
// Three questions are answered from stored evidence, separately:
//   1. which package set each ingestion run wrote, and whether it is the sealed set;
//   2. what each execution returned, and whether any returned id is outside the sealed set;
//   3. whether the source content moved between the runs, compared by digest of the stored observation
//      values rather than by the values themselves.
//
// Nothing here writes to storage, calls a provider or publishes a value. The ledger is committed beside
// the seal so the two can be read together.

const fs = require('node:fs');
const path = require('node:path');

const crypto = require('node:crypto');

const seal = require('../lib/data_gatherer_first_slice/dataset_seal');
const { WINDOW, readDefinition, secret } = require('./run_data_gatherer_dgs2_first_slice');
const { ATTEMPTS_FILE, INPUT, relativeToRoot } = require('./seal_dataset_version');

const root = path.resolve(__dirname, '..');
const EXECUTIONS_PATH = 'automation/n8n/data-gatherer-dgs2-first-slice.executions.json';
const SEAL_FILE = 'datasets/front.v3.seal.json';
const HISTORY_TABLE = 'data_gatherer_session_packages';
const CURRENT_TABLE = 'data_gatherer_current_session_packages';
const RUNS_TABLE = 'data_gatherer_ingestion_runs';
const OBSERVATIONS_TABLE = 'data_gatherer_source_observations';

const digest = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');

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

/** The committed execution evidence, in the order the attempts were made. */
function readExecutions({ file = path.join(root, EXECUTIONS_PATH) } = {}) {
  if (!fs.existsSync(file)) return [];
  const document = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  return Array.isArray(document.attempts) ? document.attempts : [];
}

/** One attempt row per webhook execution that left a receipt, including the refusals. */
function attemptRows(executions) {
  return executions.map((attempt) => {
    const receipt = attempt.receipt || {};
    const storage = receipt.storage || {};
    const sessions = Array.isArray(receipt.sessions) ? receipt.sessions : [];
    return {
      label: attempt.label || null,
      at_utc: attempt.requested_at || null,
      source: 'webhook_execution',
      execution_id: attempt.execution_id === undefined ? null : attempt.execution_id,
      http_status: Number.isInteger(attempt.http_status) ? attempt.http_status : null,
      dataset_version: Number.isInteger(receipt.package_version) ? receipt.package_version : null,
      ingestion_run_key: receipt.run_key || null,
      packages_built: Number.isInteger(storage.packages_stored) ? storage.packages_stored : null,
      packages_inserted: Number.isInteger(storage.packages_inserted) ? storage.packages_inserted : null,
      packages_skipped: Number.isInteger(storage.packages_skipped) ? storage.packages_skipped : null,
      returned_package_ids: sessions.map((entry) => entry.package_id).filter(Boolean),
      note: Number.isInteger(attempt.http_status) && attempt.http_status !== 200 ? 'the webhook refused the request; no package id came back' : null
    };
  });
}

/**
 * What each ingestion run wrote, and whether that set is the sealed one.
 *
 * A run is not an attempt: one run can carry several executions, and only the write it records is
 * evidence about the dataset. `matches_seal` compares the run's stored package ids with the sealed set.
 */
async function writeRows({ fetchImpl, sealDocument, definition }) {
  const runs = await fetchJson({
    fetchImpl,
    pathAndQuery: `${RUNS_TABLE}?select=*&component_id=eq.${encodeURIComponent(definition.component.id)}&order=started_at.asc`
  });
  const sealedIds = new Set(
    sealDocument && sealDocument.identity ? sealDocument.identity.packages.map((entry) => entry.package_id) : []
  );
  const rows = [];
  for (const run of runs) {
    const packages = await fetchJson({
      fetchImpl,
      pathAndQuery:
        `${HISTORY_TABLE}?select=session_date,package_version,package_id,content_sha256,created_at` +
        `&ingestion_run_id=eq.${encodeURIComponent(run.id)}&order=session_date.asc`
    });
    const ids = packages.map((entry) => entry.package_id).filter(Boolean);
    const versions = [...new Set(packages.map((entry) => entry.package_version))];
    rows.push({
      run_key: run.run_key,
      ingestion_run_id: run.id,
      started_at: run.started_at,
      completed_at: run.completed_at,
      retrieval_status: run.retrieval_status,
      // The version the run's stored rows carry, not the one its metadata happened to record: the first
      // run wrote version 1 without naming it in its metadata.
      dataset_version:
        versions.length === 1
          ? versions[0]
          : run.metadata && Number.isInteger(run.metadata.package_version)
            ? run.metadata.package_version
            : null,
      bundle_sha256: run.metadata ? run.metadata.payload_sha256 || null : null,
      observations_seen: run.observations_seen,
      packages_built: run.packages_built,
      packages_written: run.packages_written,
      execution_recorded_on_run: run.execution_id || null,
      stored_package_ids: ids,
      matches_seal: sealedIds.size > 0 && ids.length > 0 && ids.every((id) => sealedIds.has(id))
    });
  }
  return rows;
}


/**
 * Every version the store still holds, from the append-only table.
 *
 * Versions are not renumbered away: version 3 replacing version 2 for a session is a fact about the
 * write policy, and the earlier document stays readable beside it.
 */
async function storageVersions({ fetchImpl, definition, window = WINDOW }) {
  const rows = await fetchJson({
    fetchImpl,
    pathAndQuery:
      `${HISTORY_TABLE}?select=session_date,package_version,package_id,content_sha256,created_at,package` +
      `&component_id=eq.${encodeURIComponent(definition.component.id)}` +
      `&session_date=gte.${window.start}&session_date=lte.${window.end}&order=session_date.asc,package_version.asc`
  });
  const byVersion = new Map();
  for (const row of rows) {
    const version = row.package_version;
    if (!byVersion.has(version)) byVersion.set(version, []);
    byVersion.get(version).push({
      session_date: row.session_date,
      package_id: row.package_id,
      content_sha256: row.content_sha256,
      source_content_sha256: row.package ? seal.sourceContentSha256(row.package) : null,
      created_at: row.created_at
    });
  }
  return [...byVersion.entries()]
    .sort((left, right) => left[0] - right[0])
    .map(([version, packages]) => ({
      version,
      package_count: packages.length,
      first_created_at: packages.map((entry) => entry.created_at).sort()[0] || null,
      packages: packages.sort((left, right) => left.session_date.localeCompare(right.session_date))
    }));
}

/**
 * Whether the source content moved between versions, per session.
 *
 * Only digests are compared. Two versions that agree here carry the same observation dates, values,
 * release instants and statuses: apart from the version stamp and the retrieval receipt, the documents
 * are the same, which is why a version number cannot be read as an identity.
 */
function sourceContentAcrossVersions(versions) {
  const bySession = new Map();
  for (const version of versions) {
    for (const entry of version.packages) {
      if (!bySession.has(entry.session_date)) bySession.set(entry.session_date, []);
      bySession.get(entry.session_date).push({ version: version.version, source_content_sha256: entry.source_content_sha256 });
    }
  }
  return [...bySession.entries()]
    .sort((left, right) => left[0].localeCompare(right[0]))
    .map(([sessionDate, entries]) => {
      const groups = new Map();
      for (const entry of entries) {
        const key = String(entry.source_content_sha256);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(entry.version);
      }
      return {
        session_date: sessionDate,
        digests: entries,
        identical_across: [...groups.values()].filter((group) => group.length > 1),
        every_version_agrees: groups.size === 1
      };
    });
}

/** The stored observation receipts per run, compared by digest of the recorded value, never by the value. */
async function observationReceipts({ fetchImpl, definition, window = WINDOW }) {
  const rows = await fetchJson({
    fetchImpl,
    pathAndQuery:
      `${OBSERVATIONS_TABLE}?select=ingestion_run_id,observation_date,realtime_start,release_at_utc,value_status,value_numeric,payload_sha256` +
      `&component_id=eq.${encodeURIComponent(definition.component.id)}&order=observation_date.asc`
  });
  const keys = new Map();
  for (const row of rows) {
    const key = `${row.observation_date}|${row.realtime_start}`;
    if (!keys.has(key)) keys.set(key, []);
    keys.get(key).push({
      ingestion_run_id: row.ingestion_run_id,
      status: row.value_status,
      release_at_utc: row.release_at_utc,
      value_digest: row.value_numeric === null ? null : digest(row.value_numeric),
      payload_sha256: row.payload_sha256
    });
  }
  const compared = [...keys.entries()].map(([key, entries]) => {
    const digests = [...new Set(entries.map((entry) => String(entry.value_digest)))];
    const statuses = [...new Set(entries.map((entry) => String(entry.status)))];
    return {
      observation: key,
      receipts: entries.length,
      value_digests: digests,
      statuses,
      identical_value_bytes: digests.length === 1,
      identical_status: statuses.length === 1
    };
  });
  return {
    runs: [...new Set(rows.map((row) => row.ingestion_run_id))].length,
    observations: compared.length,
    identical: compared.filter((entry) => entry.identical_value_bytes && entry.identical_status).length,
    differing: compared.filter((entry) => !(entry.identical_value_bytes && entry.identical_status)),
    window: { start: window.start, end: window.end },
    note:
      'value bytes are compared by digest of the stored numeric value, so two runs that agree here held the same value for the same observation without the value being published'
  };
}


/**
 * The finding, from the facts above and nothing else.
 *
 * The four explanations this separates: a stale status export, a different retrieval receipt, different
 * source content, and an actual overwrite. Each one would look the same from a version number alone.
 */
function findingOf({ sealDocument, writes, attempts, acrossVersions, observations }) {
  const sealedIds = sealDocument.identity.packages.map((entry) => entry.package_id);
  const sealedVersion = sealDocument.dataset_version;
  const writesAtVersion = writes.filter((write) => write.dataset_version === sealedVersion);
  const wroteSealed = writesAtVersion.filter((write) => write.matches_seal && write.packages_written > 0);
  const wroteOther = writesAtVersion.filter((write) => !write.matches_seal && write.packages_written > 0);
  const neverStored = attempts.filter((attempt) => attempt.stored_against_seal === 'NOT_STORED' && attempt.returned_package_ids.length);
  const everySessionAgrees = acrossVersions.length > 0 && acrossVersions.every((entry) => entry.every_version_agrees);
  const sameContentPairs = acrossVersions.flatMap((entry) =>
    entry.identical_across.map((versions) => `${versions.join('=')}@${entry.session_date}`)
  );
  return {
    question: `why did dataset version ${sealedVersion} identify two different package sets?`,
    answer:
      neverStored.length > 0 && wroteOther.length === 0
        ? 'A_STATUS_EXPORT_NAMED_A_REBUILD_THAT_WAS_NEVER_STORED'
        : wroteOther.length > 0
          ? 'A_LATER_WRITE_REPLACED_THE_SET'
          : 'NOT_ESTABLISHED',
    overwrite_occurred: wroteOther.length > 0,
    stored_set: {
      table: CURRENT_TABLE,
      package_count: sealedIds.length,
      package_ids: sealedIds,
      identity_sha256: sealDocument.identity.identity_sha256,
      written_by_executions: wroteSealed.map((write) => write.execution_recorded_on_run)
    },
    writes_at_this_version: writesAtVersion.map((write) => ({
      ingestion_run_id: write.ingestion_run_id,
      started_at: write.started_at,
      packages_written: write.packages_written,
      stored_package_count: write.stored_package_ids.length,
      matches_seal: write.matches_seal
    })),
    never_stored: neverStored.map((attempt) => ({
      label: attempt.label,
      execution_id: attempt.execution_id,
      packages_inserted: attempt.packages_inserted,
      packages_skipped: attempt.packages_skipped,
      package_ids: attempt.returned_package_ids
    })),
    why_the_two_sets_differ: {
      receipt_inside_the_hash:
        'retrieval.retrieved_at_utc sits inside the document the content digest covers, so a second retrieval of unchanged data hashes differently and produces different package ids',
      source_content_moved_between_versions: !everySessionAgrees,
      identical_content_pairs: sameContentPairs,
      observation_value_bytes_identical_across_runs: observations.identical === observations.observations,
      compared_observations: observations.observations
    },
    detail:
      'the version was written once, by the execution that inserted six packages; the second execution of the same run rebuilt the same source content under a new retrieval receipt, inserted nothing, was skipped by the additive policy, and its ids were then published as if they were the stored set'
  };
}


async function main({ argv = process.argv.slice(2), fetchImpl = fetch } = {}) {
  const printOnly = argv.includes('--print');
  const definition = readDefinition();
  const read = seal.readSealFile(path.join(root, SEAL_FILE));
  if (!read.present) throw new Error(`no seal at ${SEAL_FILE}; run npm run seal:dataset-identity -- --write first`);
  if (read.error) throw new Error(`${SEAL_FILE} cannot be read: ${read.error}`);
  const attempts = seal.attemptsDocument({
    input: INPUT,
    componentId: definition.component.id,
    seal: read.seal,
    attempts: attemptRows(readExecutions()),
    recordedAtUtc: new Date().toISOString()
  });
  const writes = await writeRows({ fetchImpl, sealDocument: read.seal, definition });
  const versions = await storageVersions({ fetchImpl, definition });
  const acrossVersions = sourceContentAcrossVersions(versions);
  const observations = await observationReceipts({ fetchImpl, definition });
  const ledger = {
    schema_version: 'data-gatherer-dataset-retrieval-ledger-v1',
    input: INPUT,
    component_id: definition.component.id,
    recorded_at_utc: attempts.recorded_at_utc,
    seal: {
      file: SEAL_FILE,
      dataset_version: read.seal.dataset_version,
      identity_sha256: read.seal.identity.identity_sha256,
      sealed_at_utc: read.seal.sealed_at_utc
    },
    attempts: {
      schema_version: attempts.schema_version,
      counts: attempts.counts,
      rows: attempts.attempts,
      package_ids_never_stored: attempts.package_ids_never_stored,
      note: attempts.note
    },
    writes,
    storage_versions: versions,
    source_content_across_versions: acrossVersions,
    observation_receipts: observations,
    finding: findingOf({
      sealDocument: read.seal,
      writes,
      attempts: attempts.attempts,
      acrossVersions,
      observations
    })
  };
  const file = path.join(root, ATTEMPTS_FILE);
  if (!printOnly) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(ledger, null, 2)}\n`, 'utf8');
  }
  const lines = [
    `${relativeToRoot(file)}${printOnly ? ' (not written)' : ''}: ${ledger.attempts.counts.total} attempt(s), ${ledger.writes.length} ingestion run(s)`,
    `sealed set: v${read.seal.dataset_version} ${read.seal.identity.package_count} package(s), identity ${read.seal.identity.identity_sha256.slice(0, 16)}...`,
    `attempts by outcome: ${JSON.stringify(ledger.attempts.counts)}`,
    `package ids never stored: ${ledger.attempts.package_ids_never_stored.map((entry) => `${entry.execution_id}=${entry.package_ids.length}`).join(', ') || 'none'}`,
    `finding: ${ledger.finding.answer} (overwrite: ${ledger.finding.overwrite_occurred})`,
    `versions agreeing on source content per session: ${
      acrossVersions.filter((entry) => entry.identical_across.length).length
    } of ${acrossVersions.length} session(s) (${ledger.finding.why_the_two_sets_differ.identical_content_pairs.length} agreeing pair(s))`,
    `observation value bytes identical across runs: ${observations.identical} of ${observations.observations}`
  ];
  process.stdout.write(`${lines.join('\n')}\n`);
  return ledger;
}

if (require.main === module) {
  main()
    .then(() => {
      process.exitCode = 0;
    })
    .catch((error) => {
      process.stderr.write(`record_dataset_retrieval_attempts: ${error.message}\n`);
      process.exitCode = 1;
    });
}

module.exports = {
  ATTEMPTS_FILE,
  SEAL_FILE,
  attemptRows,
  fetchJson,
  findingOf,
  main,
  observationReceipts,
  readExecutions,
  sourceContentAcrossVersions,
  storageVersions,
  writeRows
};

