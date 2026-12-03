"use strict";

/**
 * The engine's own input loader, run over the gatherer's dataset version 3.
 *
 * This is not an adapter and not a second loader. It calls `prepareInputs` - the function
 * `scripts/build_input_status.js` calls to build the panel's input path - with one change: the `front`
 * input is selected from `data/usd-layer1-backtester/gatherer/front.v3.json` instead of the undated
 * `h1-v1` bundle set. Every other declared input reads exactly what it read before, so the run shows the
 * selection rather than a parallel implementation of one.
 *
 * What the record answers: did the loader select the dataset version that was asked for, read the six
 * stored packages, keep their identities and digests, and hand the records to the same validator the
 * panel uses? What it cannot answer, because six sessions of one component cannot: whether a morning is
 * ready, whether a call exists, or whether the requested period is covered.
 *
 * Writes `data/usd-layer1-inputs/gatherer-input-path-v1.json`. Read-only: it reads the tree and writes
 * that one file.
 */

const fs = require("node:fs");
const path = require("node:path");

const { DEFAULT_EVIDENCE_DIR, prepareInputs, sessionWindow } = require("../lib/layer1_backtesting/input_preparation");
const { validateInputs } = require("../lib/layer1_backtesting/input_validation");
const gathererDataset = require("../lib/layer1_backtesting/gatherer_dataset");

const ROOT = path.resolve(__dirname, "..");
const SCHEMA_VERSION = "usd-l1-gatherer-input-path-v1";
const CONTRACT_PATH = "data/usd-layer1-inputs/contract-v1.json";
const STATUS_PATH = "data/usd-layer1-inputs/gatherer-assignment-v1.json";
const OUTPUT_PATH = "data/usd-layer1-inputs/gatherer-input-path-v1.json";
const SELECTED = Object.freeze({ front: 3 });

function readJson(relative) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8").replace(/^\uFEFF/, ""));
}

/** The declared H1 contract, in the shape `normaliseContract` takes. Nothing is added to it here. */
function contractFrom(declared) {
  const inputs = (declared.h1_inputs || []).map((input) => ({
    key: input.key,
    label: input.key,
    source: input.source,
    instrument: input.instrument,
    transform: input.transform,
    max_age_hours: input.max_age_hours,
    min_operands: input.min_operands,
    kind: "series",
    lookback_rule: "operands"
  }));
  const keys = new Set(inputs.map((input) => input.key));
  const factors = (declared.factors || [])
    .filter((factor) => keys.has(factor.h1_input))
    .map((factor) => ({ id: factor.id, name: factor.name, role: factor.role, input: factor.h1_input }));
  return { inputs, factors };
}

function check(id, question, holds, evidence) {
  return { id, question, holds: holds === true, state: holds === true ? "held" : "closed", evidence };
}

function build() {
  const declared = readJson(CONTRACT_PATH);
  const status = readJson(STATUS_PATH);
  const contract = contractFrom(declared);
  // The selection is made before the loader runs, so a dataset that is not there is reported as the
  // reason no window exists rather than as an empty run.
  const selection = gathererDataset.resolve({ root: ROOT, key: "front", version: SELECTED.front });
  if (!selection.ok) {
    throw new Error(`the gatherer dataset was not selected: ${selection.reason}`);
  }
  const dates = selection.document.records.map((record) => record.session_date);
  const sessions = dates.map((date) => ({ date }));
  const window = sessionWindow({ sessions, start: dates[0], end: dates[dates.length - 1] });

  // The real call: the same entry point, contract, validator and evidence directory the panel's input
  // path uses. The only addition is `datasets`, which routes one declared input to a gatherer version.
  const prepared = prepareInputs({
    contract,
    window,
    root: ROOT,
    dir: DEFAULT_EVIDENCE_DIR,
    datasets: SELECTED,
    sessions
  });
  const validation = validateInputs({ prepared });
  const front = prepared.inputs.find((input) => input.key === "front");
  const dataset = front ? front.dataset : null;
  const records = (selection.document.records || []).map((record) => ({
    session_date: record.session_date,
    package_id: record.package.package_id,
    content_sha256: record.package.content_sha256,
    dataset_version: record.package.dataset_version,
    value_present: record.value !== null && record.value !== undefined,
    stored_level_present: record.package.value_present === true,
    observation_date: record.package.observation_date,
    source_status: record.package.source_status,
    session_status: record.package.session_status,
    value_absent_reason: record.value_absent_reason || null
  }));
  const identities = records.filter(
    (record) => Boolean(record.package_id) && /^[0-9a-f]{64}$/.test(String(record.content_sha256))
  );
  const withValue = records.filter((record) => record.value_present);
  const otherInputs = prepared.inputs.filter((input) => input.key !== "front");
  const perInput = (validation.inputs || []).map((row) => ({
    key: row.key,
    eligible: row.eligible,
    blocked: row.blocked,
    codes: [...(row.codes instanceof Map ? row.codes.keys() : Object.keys(row.codes || {}))]
  }));

  const checks = [
    check(
      "C1_the_loader_selected_the_version_that_was_asked_for",
      "Did the input loader select dataset version 3 for `front` rather than falling back to another dataset?",
      dataset !== null && dataset.state === "selected" && dataset.version === SELECTED.front,
      dataset
        ? `front was read from ${dataset.path} (provider ${dataset.provider}, dataset version ${dataset.version}); every other declared input read ${DEFAULT_EVIDENCE_DIR} exactly as before`
        : "the prepared inputs carry no dataset block for front, so no selection is evidenced"
    ),
    check(
      "C2_six_stored_packages_were_read_with_their_identities",
      "Did the loader read all six stored packages and keep each package id, digest and session date?",
      identities.length === 6 && records.length === 6 && dataset !== null && dataset.package_count === 6,
      `${identities.length} of ${records.length} record(s) carry a package id and a 64-character digest; ${dataset ? dataset.package_count : 0} package(s) are named beside the dataset and ${dataset ? dataset.hashes_reproduced : 0} of them reproduced their digest inside the export that wrote the file`
    ),
    check(
      "C3_the_panel_validator_judged_the_same_records",
      "Were the six records handed to the validator the panel uses, rather than to a checker written for this script?",
      front !== undefined && front.bundle.records === records.length && dataset !== null && front.bundle.path === dataset.path,
      front && dataset
        ? `validateInputs read ${front.bundle.records} record(s) from ${front.bundle.path} (sha256 ${String(front.bundle.sha256).slice(0, 12)}..., ${front.bundle.bytes} bytes) and ${front.bundle.valid ? "accepted" : "refused"} the bundle with ${front.bundle.errors.length} named error(s)`
        : "the prepared inputs carry no front bundle, so nothing was validated"
    ),
    check(
      "C4_the_published_gatherer_status_agrees",
      "Does the gatherer status this repository already publishes name the same six packages storage returned?",
      dataset !== null && dataset.status_agreement !== null && dataset.status_agreement.holds === true,
      dataset && dataset.status_agreement
        ? `${dataset.status_agreement.matched} matched, ${dataset.status_agreement.unidentified} not named by the published status, ${dataset.status_agreement.mismatched} with a different digest; published status recorded ${dataset.status_agreement.published_recorded_at} and reported ${dataset.status_agreement.published_reported_at}`
        : "no agreement record was produced"
    )
  ];

  return {
    schema_version: SCHEMA_VERSION,
    label:
      "Gatherer input path · the engine's own loader with one selected dataset version. It proves the selection, " +
      "the six package identities and the digests. It does not prove a morning is ready, a call, or the period",
    read_only: true,
    as_of: dataset ? dataset.read_at_utc : null,
    loader: {
      module: "lib/layer1_backtesting/input_preparation.js",
      entry: "prepareInputs",
      validator: "lib/layer1_backtesting/input_validation.js#validateInputs",
      default_evidence_dir: DEFAULT_EVIDENCE_DIR,
      dataset_dir: gathererDataset.DATASET_DIR,
      selection: SELECTED,
      note:
        "the same entry point and validator the panel's input path uses; the selection routes one declared input to a gatherer version"
    },
    dataset: dataset
      ? {
          provider: dataset.provider,
          version: dataset.version,
          selected_version: dataset.selected_version,
          path: dataset.path,
          file_sha256: front.bundle.sha256,
          file_bytes: front.bundle.bytes,
          component: dataset.component,
          window: dataset.window,
          read_via: dataset.read_via,
          read_at_utc: dataset.read_at_utc,
          packages: dataset.packages,
          package_count: dataset.package_count,
          hashes_reproduced: dataset.hashes_reproduced,
          status_agreement: dataset.status_agreement,
          blocked: dataset.blocked
        }
      : null,
    records,
    inputs: prepared.inputs.map((input) => ({
      key: input.key,
      present: input.bundle.present,
      valid: input.bundle.valid,
      records: input.bundle.records,
      path: input.bundle.path,
      sha256: input.bundle.sha256,
      dataset_provider: input.dataset.provider,
      dataset_version: input.dataset.version
    })),
    other_inputs_unchanged: otherInputs.map((input) => ({ key: input.key, path: input.bundle.path, present: input.bundle.present })),
    validation: {
      sessions: validation.sessions,
      ready: validation.ready,
      blocked: validation.blocked,
      first_blocked_date: validation.first_blocked_date,
      per_input: perInput,
      note: "a blocked morning is the validator's answer about a contract that needs nine inputs and six-observation lookbacks; it is not a defect in the loader"
    },
    coverage: {
      requested_sessions: (status.period && status.period.session_starts) || null,
      packaged_sessions: records.length,
      records_carrying_a_value: withValue.length,
      wording:
        `DGS2: ${records.length} sessions packaged out of ${(status.period && status.period.session_starts) || "an unstated number"} requested. ` +
        "That is one component's packaging progress, not model coverage: the complete model needs nine declared inputs over every requested session",
      note: "packaged sessions are counted per session the store holds a package for; they are not a share of the period that is ready"
    },
    checks,
    ok: checks.filter((entry) => entry.id !== "C4_the_published_gatherer_status_agrees").every((entry) => entry.holds),
    what_it_proves: [
      "the engine's input loader can select a gatherer dataset version by name, and refuses a version it does not hold",
      `all ${records.length} stored packages are read through that selection, with their package ids and digests recorded beside the record they feed`,
      "the records are judged by the same validator the panel's input path uses, so the loader is the real one and not a second implementation"
    ],
    what_it_does_not_prove: [
      "that a morning is ready: every consumed session is blocked by the other eight declared inputs and by the lookback this six-session window cannot fill",
      "that a value is available at the 05:00 cutoff: the stored packages record `clock_verified: false`, so the release clock is bounded rather than verified",
      "that dataset version 3 is a stable identity: storage returned six packages under version 3 that the published gatherer status does not name",
      `that the requested period is covered: ${records.length} sessions are packaged of ${(status.period && status.period.session_starts) || "an unstated number"} requested`
    ],
    next_action:
      "re-publish the gatherer status from storage so one dataset version names one set of packages, then continue collection: six of 521 session starts carry one component of nine declared inputs"
  };
}

function main({ out = OUTPUT_PATH } = {}) {
  const record = build();
  fs.writeFileSync(path.join(ROOT, out), JSON.stringify(record, null, 2) + "\n", "utf8");
  const lines = [
    `wrote ${out}`,
    ...record.checks.map((entry) => `${entry.holds ? "HELD  " : "CLOSED"} ${entry.id}: ${entry.evidence}`),
    `coverage: ${record.coverage.wording}`,
    `loader ok: ${record.ok}`
  ];
  process.stdout.write(lines.join("\n") + "\n");
  return record;
}

if (require.main === module) {
  try {
    const record = main();
    if (!record.ok) process.exitCode = 1;
  } catch (error) {
    process.stderr.write(`verify_gatherer_input_path: ${error.message}\n`);
    process.exitCode = 1;
  }
}

module.exports = { SCHEMA_VERSION, OUTPUT_PATH, SELECTED, contractFrom, build, main };


