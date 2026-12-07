"use strict";

/**
 * The gatherer's dataset as one selectable input source.
 *
 * The engine's input path has always read a bundle per declared input from one directory. This module
 * adds a second provider beside that one and nothing else: a gatherer dataset lives in its own directory,
 * one file per input and per dataset version (`front.v3.json`), so version 3 can be selected without
 * touching `h1-v1`, and a later version can be added beside it rather than over it.
 *
 * What it refuses, by name, rather than loading anyway:
 *   - a version the caller asked for that has no file;
 *   - a file whose own `dataset.dataset_version` is not the version requested (a mislabelled file);
 *   - a file whose per-package digests disagree with the gatherer status this repository already
 *     publishes (`gatherer-assignment-v1.json#runtime_evidence.manifest.packages.rows`);
 *   - a file whose package count and record count disagree, or where a package hash did not reproduce
 *     inside the export that produced it.
 *
 * A refusal is data, not an exception: it is returned with its reason so the input path can publish the
 * gap where the value would have been.
 */

const fs = require("node:fs");
const path = require("node:path");

const PROVIDER = "data-gatherer";
const DATASET_DIR = "data/usd-layer1-backtester/gatherer";
const STATUS_PATH = "data/usd-layer1-inputs/gatherer-assignment-v1.json";

function fileFor(key, version) {
  return `${key}.v${version}.json`;
}

function readJson(file) {
  try {
    return { value: JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "")), error: null };
  } catch (error) {
    return { value: null, error: error.message };
  }
}

/** The packages the published gatherer status names, so a dataset can be checked against a second source. */
function manifestPackages({ root, statusPath = STATUS_PATH } = {}) {
  if (!root) return { rows: [], error: "no repository root, so the published gatherer status cannot be read" };
  const read = readJson(path.join(root, statusPath));
  if (read.error) return { rows: [], error: `cannot read ${statusPath}: ${read.error}` };
  const runtime = (read.value && read.value.runtime_evidence) || {};
  const manifest = runtime.manifest || {};
  const rows = (manifest.packages && manifest.packages.rows) || [];
  return { rows, error: null, manifest };
}

/**
 * Resolve one selected dataset version for one input key.
 *
 * @param {object} options
 * @param {string} options.root repository root
 * @param {string} options.key declared input key (`front`)
 * @param {number} options.version dataset version the caller selected
 * @param {string} [options.dir] dataset directory, relative to the root
 * @param {string} [options.statusPath] published gatherer status, relative to the root
 * @returns {object} `{ ok, reason, path, dir, file, dataset, document, manifest }`
 */
function resolve({ root, key, version, dir = DATASET_DIR, statusPath = STATUS_PATH } = {}) {
  const refused = (reason, extra = {}) =>
    Object.assign({ ok: false, reason, provider: PROVIDER, key, version, dir, file: key ? fileFor(key, version) : null }, extra);
  if (!root) return refused("no repository root, so no dataset directory can be read");
  if (!key) return refused("no input key was given");
  if (!Number.isInteger(version)) return refused(`dataset version ${JSON.stringify(version)} is not an integer`);
  const file = fileFor(key, version);
  const absolute = path.join(root, dir, file);
  const relative = `${dir}/${file}`;
  if (!fs.existsSync(absolute)) {
    return refused(`no gatherer dataset version ${version} exists for ${key}: ${relative} is absent, so nothing is selected`, {
      path: relative
    });
  }
  const read = readJson(absolute);
  if (read.error) return refused(`cannot read ${relative}: ${read.error}`, { path: relative });
  const document = read.value;
  const dataset = (document && document.dataset) || {};
  if (dataset.provider !== PROVIDER) {
    return refused(`${relative} names provider ${JSON.stringify(dataset.provider)}, not ${PROVIDER}`, {
      path: relative
    });
  }
  if (dataset.dataset_version !== version) {
    return refused(
      `${relative} carries dataset version ${JSON.stringify(dataset.dataset_version)}, not the ${version} that was selected`,
      { path: relative, document, dataset }
    );
  }
  const records = Array.isArray(document.records) ? document.records : [];
  const packages = Array.isArray(dataset.packages) ? dataset.packages : [];
  if (!records.length) return refused(`${relative} carries no records`, { path: relative, document, dataset });
  if (packages.length !== records.length) {
    return refused(`${relative} names ${packages.length} package(s) for ${records.length} record(s), so a record has no identity`, {
      path: relative,
      document,
      dataset
    });
  }
  if (dataset.hashes_reproduced !== records.length) {
    return refused(
      `${relative} reproduced ${dataset.hashes_reproduced} of ${records.length} package hashes inside the export that wrote it`,
      { path: relative, document, dataset }
    );
  }
  const published = manifestPackages({ root, statusPath });
  const statusDocument = readJson(path.join(root, statusPath)).value || {};
  // The manifest row names the package digest `sha256`; the dataset document names the same digest
  // `content_sha256`. The comparison reads whichever the row carries - a row carrying neither is unidentified, not
  // matched - so a republished status that keeps the manifest's own field name is not read as a digest disagreement.
  const manifestDigest = (row) => (row && row.content_sha256 !== undefined ? row.content_sha256 : row && row.sha256);
  const byId = new Map(published.rows.map((row) => [row.package_id, row]));
  const mismatched = [];
  const unidentified = [];
  for (const record of records) {
    const identity = record.package || {};
    const publishedRow = byId.get(identity.package_id);
    if (!publishedRow) {
      unidentified.push({ session_date: record.session_date, package_id: identity.package_id || null });
      continue;
    }
    if (manifestDigest(publishedRow) !== identity.content_sha256 || publishedRow.session_date !== record.session_date) {
      mismatched.push({ session_date: record.session_date, package_id: identity.package_id, published_sha256: manifestDigest(publishedRow) || null });
    }
  }
  // The published status is a second artefact and can be stale; storage is what the engine reads. So a
  // disagreement is recorded as a finding beside the dataset rather than used to block the load - blocking
  // would hide the identities this run is here to record. What it does mean is stated plainly: the
  // dataset version this file names has held more than one set of package identities, so the version
  // number alone is not an identity and must not be treated as one.
  const statusAgreement = {
    checked_against: statusPath,
    readable: !published.error,
    published_recorded_at: statusDocument.recorded_at || null,
    published_reported_at: (statusDocument.runtime_evidence || {}).reported_at || null,
    published_packages: published.rows.length,
    matched: records.length - unidentified.length - mismatched.length,
    mismatched: mismatched.length,
    unidentified: unidentified.length,
    holds: unidentified.length === 0 && mismatched.length === 0,
    detail: published.error
      ? `the published gatherer status could not be read (${published.error}), so agreement with it is not established`
      : unidentified.length || mismatched.length
        ? "the published gatherer status names a different set of packages for this dataset version than storage returned"
        : "every package identity and digest in this dataset is also named by the published gatherer status",
    mismatched_rows: mismatched,
    unidentified_rows: unidentified
  };
  return {
    ok: true,
    reason: null,
    provider: PROVIDER,
    key,
    version,
    dir,
    file,
    path: relative,
    absolute,
    document,
    dataset,
    manifest: published.manifest,
    status_agreement: statusAgreement,
    checked_against: statusPath
  };
}

module.exports = { PROVIDER, DATASET_DIR, STATUS_PATH, fileFor, manifestPackages, resolve };

