"use strict";

/**
 * The engine's reader for the private, versioned USD 25-factor datasets.
 *
 * The gatherer seals one dataset version at a time in its own private checkout (`.local/usd25f/dataset/h1-v<N>`),
 * one `h1-evidence-v1` bundle per declared input plus the seal `h1.v<N>.seal.json`. This repository never copies a
 * bundle byte: it holds a committed record per version (`usd-25f-dataset-v<N>-seal-record-v1.json`) that names the
 * seal by path, byte count and sha256. This module turns that record into the one thing the engine's input path
 * needs - the bundle documents, keyed by declared input, after every digest has been recomputed from the bytes.
 *
 * What it refuses, by name, rather than reading anyway:
 *   - a version with no committed record, so the seal it rests on is not pinned by this repository;
 *   - a seal whose bytes are not the ones the record names, or whose `dataset_version` is another version;
 *   - a seal whose set digest differs from the record's, so two records of the same version disagree;
 *   - a package the seal marks absent, a bundle whose bytes or sha256 disagree with the seal, or a bundle whose
 *     record count or session bounds disagree with the seal's own figure;
 *   - a manifest the seal rests on whose bytes or sha256 disagree with the seal (one in version 9; the carried base
 *     manifest and the tail manifest in version 10);
 *   - a bundle that names another input than the package it was sealed under.
 *
 * A refusal is returned, not thrown: the caller publishes the gap where the value would have been, exactly as the
 * input path does for a missing bundle. Nothing here reads the network, writes a file, scores a morning or runs a
 * backtest.
 */

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..", "..");
const DEFAULT_VERSION = 10;
const RECORD_FILE = (version) => `data/usd-layer1-inputs/usd-25f-dataset-v${version}-seal-record-v1.json`;
const SCHEMA_VERSION = "usd-l1-25f-versioned-dataset-read-v1";

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

/** The gatherer checkout a `.local/...` path belongs to: everything before the first `.local` segment. */
function gathererRootOf(localPath) {
  const parts = String(localPath || "").split(/[\\/]/);
  const index = parts.findIndex((part, position) => part === ".local" && position > 0);
  return index > 0 ? parts.slice(0, index).join("/") : null;
}

/**
 * The committed record that pins one dataset version, with its own digest recomputed.
 *
 * @param {object} [options]
 * @param {number} [options.version] dataset version
 * @param {string} [options.root] dashboard repository root
 * @param {object} [options.record] the record supplied by a caller instead of read from disk (tests, later versions)
 * @returns {object} `{ ok, reason, version, path, sha256, bytes, record }`
 */
function readCommittedRecord({ version = DEFAULT_VERSION, root = ROOT, record = null } = {}) {
  if (!Number.isInteger(version)) {
    const reason = `dataset version ${JSON.stringify(version)} is not an integer`;
    return { ok: false, reason, version, path: null, sha256: null, bytes: null, record: null };
  }
  if (record) {
    return { ok: true, reason: null, version, path: null, sha256: null, bytes: null, record, supplied_by_caller: true };
  }
  const relative = RECORD_FILE(version);
  const file = path.join(root, relative);
  if (!fs.existsSync(file)) {
    return {
      ok: false,
      reason: `no committed record pins dataset version ${version}: ${relative} is absent, so no seal can be trusted for it`,
      version,
      path: relative,
      sha256: null,
      bytes: null,
      record: null,
    };
  }
  const buffer = fs.readFileSync(file);
  const document = JSON.parse(buffer.toString("utf8").replace(/^\uFEFF/, ""));
  return { ok: true, reason: null, version, path: relative, sha256: sha256(buffer), bytes: buffer.length, record: document };
}

/**
 * Verify the seal of one dataset version against its committed record.
 *
 * @param {object} options
 * @param {number} options.version dataset version
 * @param {object} options.record the committed record (`readCommittedRecord().record`)
 * @returns {object} `{ ok, reason, seal, path, sha256, bytes, refusals }`
 */
function verifySeal({ version = DEFAULT_VERSION, record } = {}) {
  const refusals = [];
  const refuse = (reason) => ({
    ok: false,
    reason,
    seal: null,
    path: null,
    sha256: null,
    bytes: null,
    refusals: [...refusals, reason],
  });
  if (!record || !record.dataset) return refuse("no committed record was given, so nothing can pin the seal");
  const dataset = record.dataset;
  if (dataset.version !== version) {
    return refuse(`the record names dataset version ${JSON.stringify(dataset.version)}, not the ${version} asked for`);
  }
  if (typeof dataset.seal !== "string" || !dataset.seal) return refuse("the record names no seal path");
  if (!fs.existsSync(dataset.seal)) return refuse(`the seal named by the record is absent: ${dataset.seal}`);
  const buffer = fs.readFileSync(dataset.seal);
  const digest = sha256(buffer);
  if (dataset.seal_bytes !== buffer.length || dataset.seal_sha256 !== digest) {
    return refuse(
      `the seal is ${buffer.length} B ${digest}, not the sealed ${dataset.seal_bytes} B ${dataset.seal_sha256} the record pins`
    );
  }
  let seal;
  try {
    seal = JSON.parse(buffer.toString("utf8").replace(/^\uFEFF/, ""));
  } catch (error) {
    return refuse(`the seal cannot be parsed: ${error.message}`);
  }
  if (seal.dataset_version !== version) {
    refusals.push(`the seal names dataset version ${JSON.stringify(seal.dataset_version)}, not ${version}`);
  }
  if (seal.seal_id !== dataset.seal_id) {
    refusals.push(
      `the seal id is ${JSON.stringify(seal.seal_id)}, not the ${JSON.stringify(dataset.seal_id)} the record pins`
    );
  }
  if (seal.set_sha256 !== dataset.set_sha256) {
    refusals.push(`the seal's set digest ${seal.set_sha256} is not the ${dataset.set_sha256} the record pins`);
  }
  return {
    ok: refusals.length === 0,
    reason: refusals.length ? refusals[0] : null,
    seal,
    path: dataset.seal,
    sha256: digest,
    bytes: buffer.length,
    refusals,
  };
}

/**
 * Verify and load every package of a sealed dataset version.
 *
 * Each bundle is read from the seal's own directory, re-hashed, and checked against the seal's package row: bytes,
 * sha256, record count, first and last session, and the input name the bundle carries. A package that fails any
 * check is refused whole; it is never returned with a partial record set.
 *
 * @param {object} options
 * @param {object} options.seal the seal document
 * @param {string} options.sealPath where the seal was read from
 * @returns {{packages: object[], byInput: object, refusals: object[], manifest: object|null, manifests: object[]}}
 */
function loadPackages({ seal, sealPath } = {}) {
  const dir = path.dirname(String(sealPath || ""));
  const gathererRoot = gathererRootOf(sealPath);
  const packages = [];
  const byInput = Object.create(null);
  const refusals = [];

  // A seal names the staging manifest it rests on. Version 9 names one (`based_on.staging_manifest`); version 10 names
  // the manifest it carries from version 9 (`based_on.base_staging_manifest`) and the one its tail was staged under
  // (`based_on.tail_staging_manifest`). Every manifest a seal names is hashed and checked; `manifest` keeps the
  // single-manifest shape a caller already reads, and `manifests` carries the whole list in the order named.
  const basedOn = (seal && seal.based_on) || {};
  const manifestRows = [];
  for (const role of ["staging_manifest", "base_staging_manifest", "tail_staging_manifest"]) {
    if (basedOn[role]) manifestRows.push({ role, row: basedOn[role] });
  }
  const manifests = [];
  for (const { role, row } of manifestRows) {
    if (!row || !row.file || !gathererRoot) continue;
    const file = path.join(gathererRoot, row.file);
    if (fs.existsSync(file)) {
      const buffer = fs.readFileSync(file);
      const digest = sha256(buffer);
      const entry = {
        role,
        path: row.file,
        bytes: buffer.length,
        sha256: digest,
        matches_seal: buffer.length === row.bytes && digest === row.sha256,
      };
      if (!entry.matches_seal) {
        refusals.push({
          input: null,
          reason:
            role === "staging_manifest"
              ? `the staging manifest is ${buffer.length} B ${digest}, not the ${row.bytes} B ${row.sha256} the seal rests on`
              : `the ${role.replace(/_/g, " ")} is ${buffer.length} B ${digest}, not the ${row.bytes} B ${row.sha256} the seal rests on`,
        });
      }
      manifests.push(entry);
    } else {
      manifests.push({ role, path: row.file, bytes: null, sha256: null, matches_seal: false, absent: true });
    }
  }
  const primary = manifests[0] || null;
  const manifest = primary
    ? {
        path: primary.path,
        bytes: primary.bytes,
        sha256: primary.sha256,
        matches_seal: primary.matches_seal,
        ...(primary.absent ? { absent: true } : {}),
      }
    : null;

  for (const row of (seal && seal.packages) || []) {
    const refuse = (reason) => refusals.push({ input: row.input, reason });
    if (row.present !== true) {
      refuse("the seal marks this package absent");
      continue;
    }
    // The seal names each bundle relative to the gatherer checkout (`.local/usd25f/dataset/h1-v9/vix.json`), so it
    // resolves from the checkout root; a seal naming only a file name falls back to the seal's own directory.
    const listed = String(row.bundle || `${row.input}.json`);
    const file = gathererRoot && listed.includes(".local/")
      ? path.join(gathererRoot, listed)
      : path.join(dir, path.basename(listed));
    if (!fs.existsSync(file)) {
      refuse(`the sealed bundle is absent: ${file}`);
      continue;
    }
    const buffer = fs.readFileSync(file);
    const digest = sha256(buffer);
    if (buffer.length !== row.bytes || digest !== row.sha256) {
      refuse(`the bundle is ${buffer.length} B ${digest}, not the sealed ${row.bytes} B ${row.sha256}`);
      continue;
    }
    let document;
    try {
      document = JSON.parse(buffer.toString("utf8").replace(/^\uFEFF/, ""));
    } catch (error) {
      refuse(`the bundle cannot be parsed: ${error.message}`);
      continue;
    }
    if (document.input !== undefined && document.input !== row.input) {
      refuse(
        `the bundle names input ${JSON.stringify(document.input)}, not the ${JSON.stringify(row.input)} it was sealed under`
      );
      continue;
    }
    const records = Array.isArray(document.records) ? document.records : [];
    if (records.length !== row.records) {
      refuse(`the bundle carries ${records.length} record(s), not the ${row.records} the seal names`);
      continue;
    }
    const dates = records
      .map((record) => record && record.session_date)
      .filter((value) => typeof value === "string")
      .sort();
    const first = dates.length ? dates[0] : null;
    const last = dates.length ? dates[dates.length - 1] : null;
    if (row.first_record && first !== row.first_record) {
      refuse(`the bundle's first session is ${first}, not the ${row.first_record} the seal names`);
      continue;
    }
    if (row.last_record && last !== row.last_record) {
      refuse(`the bundle's last session is ${last}, not the ${row.last_record} the seal names`);
      continue;
    }
    if (row.sessions_in_window !== undefined && dates.length !== row.sessions_in_window) {
      refuse(
        `the bundle dates ${dates.length} session(s), not the ${row.sessions_in_window} the seal names in the window`
      );
      continue;
    }
    const entry = {
      input: row.input,
      bundle: row.bundle,
      path: file,
      sha256: digest,
      bytes: buffer.length,
      records,
      sessions: dates,
      document,
      amendment: row.amendment || null,
      evidence_contract: row.evidence_contract || null,
      verified: {
        sha256_matches_seal: true,
        bytes_matches_seal: true,
        records_matches_seal: true,
        bounds_match_seal: true,
        session_set_sha256_quoted: row.session_set_sha256 || null,
      },
    };
    packages.push(entry);
    byInput[row.input] = entry;
  }

  return { packages, byInput, refusals, manifest, manifests };
}

/**
 * Read one sealed dataset version end to end: the committed record, the seal it pins, and every bundle the seal
 * names, each digest recomputed from the bytes.
 *
 * @param {object} [options]
 * @param {number} [options.version] dataset version, 10 unless named
 * @param {string} [options.root] dashboard repository root
 * @param {object} [options.record] a record supplied by the caller instead of the committed one
 * @returns {object} `{ ok, reason, version, schema_version, record, seal, manifest, manifests, packages, byInput, refusals, pinned }`
 */
function loadSealedDataset({ version = DEFAULT_VERSION, root = ROOT, record = null } = {}) {
  const pinned = readCommittedRecord({ version, root, record });
  const empty = { packages: [], byInput: Object.create(null), manifests: [] };
  if (!pinned.ok) {
    return {
      ok: false,
      reason: pinned.reason,
      version,
      schema_version: SCHEMA_VERSION,
      pinned,
      record: null,
      seal: null,
      ...empty,
      refusals: [{ input: null, reason: pinned.reason }],
    };
  }
  const verified = verifySeal({ version, record: pinned.record });
  if (!verified.ok) {
    return {
      ok: false,
      reason: verified.reason,
      version,
      schema_version: SCHEMA_VERSION,
      pinned,
      record: pinned.record,
      seal: verified.seal,
      ...empty,
      refusals: verified.refusals.map((reason) => ({ input: null, reason })),
    };
  }
  const loaded = loadPackages({ seal: verified.seal, sealPath: verified.path });
  const reasons = [
    ...verified.refusals.map((reason) => ({ input: null, reason })),
    ...loaded.refusals,
  ];
  return {
    ok: reasons.length === 0,
    reason: reasons.length ? reasons[0].reason : null,
    version,
    schema_version: SCHEMA_VERSION,
    pinned,
    record: pinned.record,
    seal: verified.seal,
    seal_check: { path: verified.path, bytes: verified.bytes, sha256: verified.sha256 },
    manifest: loaded.manifest,
    manifests: loaded.manifests,
    packages: loaded.packages,
    byInput: loaded.byInput,
    refusals: reasons,
  };
}

/** `session_date -> record` for one input of a loaded dataset, for the validator's working set. */
function recordsByDate(packageEntry) {
  const map = new Map();
  for (const record of (packageEntry && packageEntry.records) || []) {
    if (record && typeof record.session_date === "string") map.set(record.session_date, record);
  }
  return map;
}

module.exports = {
  ROOT,
  DEFAULT_VERSION,
  SCHEMA_VERSION,
  RECORD_FILE,
  sha256,
  gathererRootOf,
  readCommittedRecord,
  verifySeal,
  loadPackages,
  loadSealedDataset,
  recordsByDate,
};
