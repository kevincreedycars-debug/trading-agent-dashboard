"use strict";

/**
 * Dataset version 7: the H1 evidence bundles sealed to the bytes this checkout holds.
 *
 * Why a new seal and not the existing one: `datasets/front.v6.seal.json` records `sealed_by` as
 * `scripts/seal_dataset_version.js`, a script that is not in this checkout, and `scripts/build_gatherer_seal.js`
 * seals the six DGS2 *session packages* storage returned. Neither can seal an input whose unit is a bundle of 521
 * session records rather than a package per session, and pretending otherwise would make one component's seal
 * speak for eight inputs. This module seals what is here, names what is not, and refuses to guess the rest.
 *
 * The identity of a package here is four facts, all recomputed from the file:
 *
 *   input, bundle path, sha256 of the bytes, and the digest of the exact session dates the bundle covers
 *   inside the requested window.
 *
 * A seal is an identity statement, not a completeness claim: seven of the eight inputs are short of 521 sessions
 * for reasons recorded elsewhere, and every one of them is short for a reason this seal names rather than hides.
 *
 * Research only. Writes nothing; `scripts/seal_h1_dataset_version.js` writes the two files.
 */

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const { INPUT_ORDER } = require("./h1_coverage");

const SCHEMA_VERSION = "data-gatherer-dataset-seal-v1";
const READBACK_SCHEMA_VERSION = "data-gatherer-dataset-readback-v1";
const SEAL_ID = "h1-v7";
const DATASET_VERSION = 7;
const SEAL_PATH = "datasets/h1.v7.seal.json";
const READBACK_PATH = "data/usd-layer1-inputs/h1-dataset-v7-readback.json";
const SEALED_ON = "2026-12-11";
const EVIDENCE_DIR = "data/usd-layer1-backtester/h1-v1";
const WINDOW_PATH = "data/usd-layer1-inputs/window-v1.json";
const RUN_PATH = "data/usd-layer1-backtester/usd-25f-h1-521-run-v1.json";

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function readJson(root, relative) {
  return JSON.parse(fs.readFileSync(path.join(root, relative), "utf8"));
}

function text(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** The 521 session dates, in the order the window file publishes them. */
function windowSessions(root) {
  const window = readJson(root, WINDOW_PATH);
  const dates = (window.sessions || []).map((session) => session.date).filter(Boolean);
  if (!dates.length) throw new Error(`${WINDOW_PATH} carries no sessions; there is no window to seal against`);
  return { file: WINDOW_PATH, window: window.window, dates };
}

/** The sessions the 521-session run recorded as missing, per input. A count, and this seal says so. */
function runRecordedMissing(root) {
  if (!fs.existsSync(path.join(root, RUN_PATH))) return { file: RUN_PATH, present: false, by_input: {} };
  const run = readJson(root, RUN_PATH);
  const byInput = (run.coverage && run.coverage.missing_by_input) || {};
  return {
    file: RUN_PATH,
    present: true,
    by_input: byInput,
    counts_are: "sessions without a value in the 521-session run",
  };
}

/**
 * One bundle's identity. The digest of its covered session dates lets a reader verify the coverage set without
 * carrying 521 dates per input in the seal.
 */
function bundleIdentity({ root, input, windowDates, missingRecorded }) {
  const relative = `${EVIDENCE_DIR}/${input}.json`;
  const file = path.join(root, relative);
  if (!fs.existsSync(file)) {
    return {
      input,
      component_id: input,
      bundle: relative,
      present: false,
      sha256: null,
      bytes: 0,
      records: 0,
     records_in_window: 0,
      sessions_requested: windowDates.length,
      sessions_in_window: 0,
      missing_in_window: windowDates.length,
      session_set_sha256: null,
      first_record: null,
      last_record: null,
      excluded_by_reason: null,
      evidence_contract: null,
      amendment: null,
      run_recorded_missing_in_window: null,
      receipts: null,
    };
  }
  const buffer = fs.readFileSync(file);
  const bundle = JSON.parse(buffer.toString("utf8"));
  const records = Array.isArray(bundle.records) ? bundle.records : [];
  const requested = new Set(windowDates);
  const inWindow = records
    .map((record) => record.session_date)
    .filter((date) => requested.has(date))
    .sort();
  const report = bundle.report || {};
  return {
    input,
    component_id: input,
    bundle: relative,
    present: true,
    sha256: sha256(buffer),
    bytes: buffer.length,
    records: records.length,
    records_in_window: inWindow.length,
    sessions_requested: windowDates.length,
    sessions_in_window: inWindow.length,
    missing_in_window: windowDates.length - inWindow.length,
    session_set_sha256: sha256(inWindow.join("\n")),
    first_record: text(report.first_record) || (records.length ? records[0].session_date : null),
    last_record: text(report.last_record) || (records.length ? records[records.length - 1].session_date : null),
    excluded_by_reason: report.excluded_by_reason || null,
    bundle_report_sessions: typeof report.sessions === "number" ? report.sessions : null,
    evidence_contract: {
      source: bundle.source === undefined ? null : bundle.source,
      instrument: bundle.instrument === undefined ? null : bundle.instrument,
      transform: bundle.transform === undefined ? null : bundle.transform,
    },
    amendment: bundle.amendment
      ? {
          id: bundle.amendment.id === undefined ? null : bundle.amendment.id,
          version: bundle.amendment.version === undefined ? null : bundle.amendment.version,
          status: bundle.amendment.status === undefined ? null : bundle.amendment.status,
        }
      : null,
    run_recorded_missing_in_window: Object.prototype.hasOwnProperty.call(missingRecorded.by_input, input)
      ? missingRecorded.by_input[input]
      : null,
    receipts: typeof report.receipts === "number" ? report.receipts : null,
  };
}

/** The digest over the package identities alone, in input order. */
function setDigest(packages) {
  const rows = packages
    .map((entry) => ({
      input: entry.input,
      sha256: entry.sha256,
      sessions_in_window: entry.sessions_in_window,
      session_set_sha256: entry.session_set_sha256,
    }))
    .sort((left, right) => String(left.input).localeCompare(String(right.input)));
  return sha256(JSON.stringify(rows));
}

/**
 * Seal dataset version 7 to the eight H1 evidence bundles in this checkout.

/**
 * Seal dataset version 7 to the eight H1 evidence bundles in this checkout.
 *
 * The model binding is deliberately not asserted: the export records `selected_executable: null` and asks the
 * coordinator to confirm the executable, so the seal names the model question it does not answer.
 */
function buildSeal({ root }) {
  const window = windowSessions(root);
  const missing = runRecordedMissing(root);
  const packages = INPUT_ORDER.map((input) =>
    bundleIdentity({ root, input, windowDates: window.dates, missingRecorded: missing })
  );
  const present = packages.filter((entry) => entry.present);
  const dgs2SealScript = "scripts/seal_dataset_version.js";
  const feedPath = "data/usd-layer1-inputs/usd-25f-collection-feed-v1.json";
  const feed = fs.existsSync(path.join(root, feedPath)) ? readJson(root, feedPath) : null;
  const astraImportPath = "data/usd-layer1-inputs/astra-response-import-v1.json";
  const astraImport = fs.existsSync(path.join(root, astraImportPath)) ? readJson(root, astraImportPath) : null;

  return {
    schema_version: SCHEMA_VERSION,
    seal_id: SEAL_ID,
    kind: "evidence_bundle_seal",
    point_at: "checkout_evidence_bundles",
    sealed_on: SEALED_ON,
    sealed_at_basis:
      "the committed bytes named below, read by the seal's own build; no clock is recorded, so the seal reproduces byte for byte",
    dataset_version: DATASET_VERSION,
    assignment: "usd-l1-london-pit-conditional@v0.1.2",
    window: {
      file: window.file,
      start: window.window ? window.window.start : null,
      end: window.window ? window.window.end : null,
      first_session: window.window ? window.window.first_session : null,
      last_session: window.window ? window.window.last_session : null,
      sessions: window.dates.length,
    },
    packages,
    set_sha256: setDigest(packages),
    coverage: {
      inputs_declared: INPUT_ORDER.length,
      inputs_present: present.length,
      inputs_absent: packages.filter((entry) => !entry.present).map((entry) => entry.input),
      sessions_requested: window.dates.length,
      input_sessions_total: packages.reduce((sum, entry) => sum + entry.sessions_in_window, 0),
      inputs_covering_every_session: packages
        .filter((entry) => entry.sessions_in_window === window.dates.length)
        .map((entry) => entry.input),
      inputs_short: packages
        .filter((entry) => entry.sessions_in_window < window.dates.length)
        .map((entry) => ({ input: entry.input, missing: entry.missing_in_window })),
      counts_are:
        "the session dates each bundle carries inside the 521-session window, counted here and not quoted from a note",
    },
    model_binding: {
      selected_backtest: feed && feed.backtest ? feed.backtest.id : null,
      model_in_collection_feed: feed && feed.backtest ? feed.backtest.model : null,
      binding_status: "PENDING_COORDINATOR_SELECTION",
      executable: null,
      selection_action_recorded_not_executed: astraImport ? (astraImport.not_applied || {}).selection_action : null,
      why:
        "the export records selected_executable null and asks the coordinator to confirm the executable; a seal that named one would be answering a question this lane does not own",
    },
    storage: {
      seal_available: false,
      why:
        "the DGS2 seal record names `" +
        dgs2SealScript +
        "` as its builder and that script is not in this checkout, so no storage-side seal can be reproduced here and none is claimed",
      dgs2_seal_record: "datasets/front.v6.seal.json",
      dgs2_seal_builder: dgs2SealScript,
      dgs2_seal_builder_present: fs.existsSync(path.join(root, dgs2SealScript)),
      dgs2_session_package_seal: "scripts/build_gatherer_seal.js",
      dgs2_session_package_seal_is: "a seal over session packages read from supabase, not over input bundles",
      read_from_storage: false,
    },
    does_not_overwrite: [
      "every bundle under data/usd-layer1-backtester/h1-v1/ is read and hashed, never rewritten",
      "datasets/front.v6.seal.json is left as committed; version 6 keeps naming the one component it names",
      "no row in any storage table is written and no package is re-derived",
    ],
    what_this_does_not_establish: [
      "that any factor is ready: a packaged input is not a satisfied factor, and the collection feed keeps all 25 at zero ready",
      "that the packaged set is complete: `inputs_short` names every input short of 521 and the counts come from the bundles, not from a claim",
      "that the release clock is verified: `receipts` is 0 on every bundle, so this is a historical reconstruction and not a sealed live replay",
      "that storage holds these bytes: this seal points at the checkout, and the storage-side seal is named as unavailable",
      "that dataset version 7 is bound to a selected model: the binding is pending the coordinator",
    ],
  };
}

/** Judge a seal against the files it is drawn from, before anything cites it. */
function assessSeal(seal, { root }) {
  const problems = [];
  if (!seal || typeof seal !== "object" || Array.isArray(seal)) {
    return { ok: false, problems: ["the seal is absent or is not an object"] };
  }
  if (seal.schema_version !== SCHEMA_VERSION) {
    problems.push(`schema_version is ${JSON.stringify(seal.schema_version)}, expected ${SCHEMA_VERSION}`);
  }
  if (seal.point_at !== "checkout_evidence_bundles") {
    problems.push(`the seal points at ${JSON.stringify(seal.point_at)}, not at the checkout`);
  }
  if (seal.dataset_version !== DATASET_VERSION) {
    problems.push(`dataset_version is ${seal.dataset_version}, expected ${DATASET_VERSION}`);
  }

  const window = windowSessions(root);
  const missing = runRecordedMissing(root);
  const fresh = INPUT_ORDER.map((input) =>
    bundleIdentity({ root, input, windowDates: window.dates, missingRecorded: missing })
  );
  const sealed = Array.isArray(seal.packages) ? seal.packages : [];
  if (sealed.length !== fresh.length) problems.push(`the seal carries ${sealed.length} package(s), the checkout has ${fresh.length}`);
  for (const entry of fresh) {
    const recorded = sealed.find((row) => row && row.input === entry.input);
    if (!recorded) {
      problems.push(`${entry.input}: the seal does not carry this bundle`);
      continue;
    }
    if (recorded.sha256 !== entry.sha256) problems.push(`${entry.input}: the bundle bytes have changed since the seal`);
    if (recorded.sessions_in_window !== entry.sessions_in_window) {
      problems.push(
        `${entry.input}: coverage is ${entry.sessions_in_window} in the checkout and ${recorded.sessions_in_window} in the seal`
      );
    }
    if (recorded.session_set_sha256 !== entry.session_set_sha256) problems.push(`${entry.input}: the covered session set has changed`);
  }
  if (seal.set_sha256 !== setDigest(fresh)) problems.push("set_sha256 does not reproduce from the checkout's bundles");
  if (seal.window && seal.window.sessions !== window.dates.length) problems.push("the sealed window session count is not the window file's");
  if (seal.model_binding && seal.model_binding.executable !== null) problems.push("the seal claims an executable this lane cannot confirm");
  if (seal.storage && seal.storage.seal_available !== false) problems.push("the seal claims a storage-side seal this checkout cannot reproduce");
  return { ok: problems.length === 0, problems };
}

/** The read-back: one row per input, every identity recomputed and compared. */
function buildReadback({ seal, root }) {
  const assessment = assessSeal(seal, { root });
  const window = windowSessions(root);
  const missing = runRecordedMissing(root);
  const rows = INPUT_ORDER.map((input) => {
    const recorded = (seal.packages || []).find((row) => row && row.input === input) || null;
    const fresh = bundleIdentity({ root, input, windowDates: window.dates, missingRecorded: missing });
    return {
      input,
      bundle: fresh.bundle,
      present: fresh.present,
      sha256_matches: Boolean(recorded) && recorded.sha256 === fresh.sha256,
      records_match: Boolean(recorded) && recorded.records === fresh.records,
      coverage_matches: Boolean(recorded) && recorded.sessions_in_window === fresh.sessions_in_window,
      missing_in_window: fresh.missing_in_window,
      session_set_sha256_matches: Boolean(recorded) && recorded.session_set_sha256 === fresh.session_set_sha256,
    };
  });
  return {
    schema_version: READBACK_SCHEMA_VERSION,
    seal_id: seal.seal_id || null,
    dataset_version: seal.dataset_version || null,
    verified_on: SEALED_ON,
    method: "every package identity recomputed from the committed bundle bytes and compared with the seal",
    result: assessment.ok ? "REPRODUCES" : "DRIFT",
    problems: assessment.problems,
    set_sha256: seal.set_sha256 || null,
    inputs: rows,
    totals: {
      inputs: rows.length,
      present: rows.filter((row) => row.present).length,
      reproducing: rows.filter(
        (row) => row.sha256_matches && row.records_match && row.coverage_matches && row.session_set_sha256_matches
      ).length,
    },
  };
}

module.exports = {
  DATASET_VERSION,
  EVIDENCE_DIR,
  INPUT_ORDER,
  READBACK_PATH,
  READBACK_SCHEMA_VERSION,
  RUN_PATH,
  SCHEMA_VERSION,
  SEALED_ON,
  SEAL_ID,
  SEAL_PATH,
  WINDOW_PATH,
  assessSeal,
  buildReadback,
  buildSeal,
  bundleIdentity,
  runRecordedMissing,
  setDigest,
  sha256,
  windowSessions,
};
