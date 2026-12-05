"use strict";

/**
 * A seal for dataset version 3, pointed at storage instead of at the run record.
 *
 * Three records describe the same six packaged sessions and two of them name different packages. A read of
 * `supabase:data_gatherer_current_session_packages` returned six identities; the controller artefact
 * (`data/usd-layer1-backtester/gatherer/front.v3.json`) reproduces all six, including their digests; the execution
 * manifest and the published status name six different ones that storage has never held.
 *
 * The earlier seal fix pointed the seal at the run record, so it certified the wrong set. This module seals the set
 * storage returned and keeps the run record beside it, named as superseded. It writes nothing and rewrites nothing:
 * the dataset file is read, never replaced, and the run record keeps every identity it published.
 *
 * Research only. A seal is an identity statement, not a completeness claim: `clock_verified` is still false on all
 * six packages and the dataset is still six sessions of 521.
 */

const crypto = require("node:crypto");

const SEAL_SCHEMA_VERSION = "data-gatherer-dataset-seal-v1";
const SEAL_PATH = "data/usd-layer1-backtester/gatherer/front.v3.seal.json";
const FINDING_PATH = "data/usd-layer1-inputs/gatherer-dataset-identity-finding-v1.json";
const STORAGE_SOURCE = "supabase:data_gatherer_current_session_packages";
const RUN_RECORD_SOURCE =
  "data/usd-layer1-inputs/gatherer-assignment-v1.json#runtime_evidence.manifest.packages.rows";
const DATASET_FILE = "data/usd-layer1-backtester/gatherer/front.v3.json";

function text(value) {
  return typeof value === "string" && value.trim() ? value : null;
}

function isDigest(value) {
  return typeof value === "string" && /^[a-f0-9]{64}$/i.test(value);
}

/** The identity triple that must never be inferred: which session, which package, which bytes. */
function identityOf(entry) {
  const source = entry || {};
  return {
    session_date: text(source.session_date),
    package_id: text(source.package_id),
    content_sha256: text(source.content_sha256) || text(source.sha256),
  };
}

function sortedIdentities(rows) {
  return rows.map(identityOf).sort((left, right) => String(left.session_date).localeCompare(String(right.session_date)));
}

/** A digest over the identity set alone, so the set can be named without shipping the package bodies. */
function setDigest(rows) {
  return crypto.createHash("sha256").update(JSON.stringify(sortedIdentities(rows))).digest("hex");
}

/** The six identities the controller read from storage, in the order the dataset file carries them. */
function storageIdentitiesOf(front) {
  const packages = (front && front.dataset && front.dataset.packages) || [];
  return sortedIdentities(packages);
}

/** The six identities the gatherer's own run record published. */
function runRecordIdentitiesOf(gatherer) {
  const manifest = (gatherer && gatherer.runtime_evidence && gatherer.runtime_evidence.manifest) || {};
  const rows = (manifest.packages && manifest.packages.rows) || [];
  return sortedIdentities(rows);
}

function overlapOf(left, right) {
  const known = new Set(right.map((entry) => entry.content_sha256));
  return left.filter((entry) => known.has(entry.content_sha256)).map((entry) => entry.package_id);
}

function validateIdentitySet(rows, label) {
  if (!Array.isArray(rows) || rows.length === 0) throw new Error(`${label} names no package identity`);
  const dates = new Set();
  for (const entry of rows) {
    if (!entry.session_date) throw new Error(`${label} carries a package without a session date`);
    if (!entry.package_id) throw new Error(`${label} carries a session without a package id`);
    if (!isDigest(entry.content_sha256)) {
      throw new Error(`${label} carries ${entry.package_id} without a 64-character content digest`);
    }
    if (dates.has(entry.session_date)) throw new Error(`${label} names ${entry.session_date} twice`);
    dates.add(entry.session_date);
  }
  return rows;
}

/**
 * Seal dataset version 3 to the storage identities, keeping the run record's set beside it.
 *
 * Refuses rather than guesses: a controller artefact that does not record a storage read, an identity without a
 * digest, a duplicated session, or a run record that intersects storage all stop the seal. An intersection would
 * mean storage holds the run record's identities after all and this finding is stale, and a stale finding must be
 * re-read, not sealed.
 */
function buildSeal({ front, gatherer }) {
  const dataset = (front && front.dataset) || {};
  if (dataset.read_via !== STORAGE_SOURCE) {
    throw new Error(`the dataset file does not record a read of ${STORAGE_SOURCE}; there is nothing to seal against storage`);
  }
  const storageRows = validateIdentitySet(storageIdentitiesOf(front), "the controller artefact");
  const runRows = validateIdentitySet(runRecordIdentitiesOf(gatherer), "the run record");
  const overlap = overlapOf(storageRows, runRows);
  if (overlap.length) {
    throw new Error(
      `the run record now names ${overlap.length} identity the storage read returned (${overlap.join(", ")}); ` +
        "re-read storage before sealing, because this finding is stale"
    );
  }
  const manifest = gatherer.runtime_evidence.manifest;
  return {
    schema_version: SEAL_SCHEMA_VERSION,
    kind: "storage_identity_seal",
    sealed_at_basis: "the recorded storage read, not the instant this file was written",
    dataset_version: dataset.dataset_version === undefined ? null : String(dataset.dataset_version),
    assignment: dataset.assignment || null,
    window: dataset.window || null,
    point_at: "storage",
    storage: {
      source: STORAGE_SOURCE,
      read_via: dataset.read_via,
      read_at_utc: text(dataset.read_at_utc),
      packages: storageRows.length,
      set_sha256: setDigest(storageRows),
      identities: storageRows,
    },
    run_record: {
      source: RUN_RECORD_SOURCE,
      run_id: text(manifest.run_id),
      packages: runRows.length,
      set_sha256: setDigest(runRows),
      status: "SUPERSEDED_NOT_STORAGE",
      overlap: overlap.length,
      identities: runRows,
      note: "named, not deleted: these six identities are what the run wrote down, and storage has never held them",
    },
    does_not_overwrite: {
      file: DATASET_FILE,
      rule: "the dataset file is read for its identities and never rewritten; a seal that replaced it would destroy the evidence it certifies",
    },
    what_this_does_not_establish: [
      "that any package is complete: `input_completeness` is COMPLETE per component, `is_complete_dataset` is false, and six sessions of 521 are packaged",
      "that the release clock is verified: `clock_verified` is false on all six, and availability is bounded by the ALFRED first-vintage date rather than an H.15 publication instant",
      "that the dataset version names one set everywhere: it does not, which is why the run record's identities are kept here as superseded rather than removed",
    ],
  };
}

/** Judge a seal before it is trusted, or before the published status is allowed to cite it. */
function assessSeal(seal, { front, gatherer }) {
  const problems = [];
  if (!seal || typeof seal !== "object" || Array.isArray(seal)) {
    return { ok: false, problems: ["the seal is absent or is not an object"] };
  }
  if (seal.schema_version !== SEAL_SCHEMA_VERSION) {
    problems.push(`schema_version is ${JSON.stringify(seal.schema_version)}, expected ${SEAL_SCHEMA_VERSION}`);
  }
  if (seal.point_at !== "storage") problems.push(`the seal points at ${JSON.stringify(seal.point_at)}, not at storage`);
  if (!seal.storage || seal.storage.source !== STORAGE_SOURCE) problems.push("the sealed set is not the storage read");
  if (!seal.storage || !text(seal.storage.read_at_utc)) problems.push("the sealed set carries no read timestamp");
  const sealedRows = (seal.storage && seal.storage.identities) || [];
  const storageRows = storageIdentitiesOf(front);
  if (JSON.stringify(sortedIdentities(sealedRows)) !== JSON.stringify(storageRows)) {
    problems.push("the sealed identities have drifted from the dataset file; re-seal before citing this seal");
  }
  if (seal.storage && seal.storage.set_sha256 !== setDigest(sealedRows)) {
    problems.push("storage.set_sha256 does not reproduce from the sealed identities");
  }
  const runRows = runRecordIdentitiesOf(gatherer);
  const sealedRunRows = (seal.run_record && seal.run_record.identities) || [];
  if (JSON.stringify(sortedIdentities(sealedRunRows)) !== JSON.stringify(runRows)) {
    problems.push("the run record's identities have drifted from the manifest; re-seal");
  }
  if (seal.run_record && seal.run_record.set_sha256 !== setDigest(runRows)) {
    problems.push("run_record.set_sha256 does not reproduce");
  }
  if (!seal.run_record || seal.run_record.status !== "SUPERSEDED_NOT_STORAGE") {
    problems.push("the run record's identities are not published as superseded");
  }
  const overlap = overlapOf(storageRows, runRows);
  if (overlap.length !== 0) problems.push(`the two identity sets intersect on ${overlap.length} package(s); the finding is stale`);
  if (String(seal.dataset_version) !== String(((front || {}).dataset || {}).dataset_version)) {
    problems.push("the sealed dataset version is not the dataset file's");
  }
  return { ok: problems.length === 0, problems };
}

/** A seal that points anywhere but storage must not be used to publish an identity. */
function assertPointsAtStorage(seal) {
  if (!seal || seal.point_at !== "storage") {
    throw new Error("this seal does not point at storage, so it cannot name the packages storage holds");
  }
  return seal;
}

module.exports = {
  SEAL_SCHEMA_VERSION,
  SEAL_PATH,
  FINDING_PATH,
  DATASET_FILE,
  STORAGE_SOURCE,
  RUN_RECORD_SOURCE,
  setDigest,
  storageIdentitiesOf,
  runRecordIdentitiesOf,
  buildSeal,
  assessSeal,
  assertPointsAtStorage,
};
