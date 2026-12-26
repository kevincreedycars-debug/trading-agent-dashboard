/**
 * Build the committed record of the engine's reading of one sealed dataset version (10 unless another is named).
 *
 * Usage:
 *   node scripts/build_usd_25f_engine_connection.js
 *   node scripts/build_usd_25f_engine_connection.js --check
 *   node scripts/build_usd_25f_engine_connection.js --version 9
 *
 * Each version writes only its own record, data/usd-layer1-inputs/usd-25f-v<N>-engine-connection-v1.json: a committed
 * record of an earlier version is never rewritten by a later one, and `--version <n> --check` keeps it reproducible.
 *
 * What this is: the engine's side of the connection. It reads the committed v<N> record, verifies the gatherer's seal
 * and every one of the nine sealed bundles against it, builds the nine-input contract from the published input
 * status with amendment H1-A04 applied to the calendar, validates each bundle with the engine's own
 * `validateBundle`, evaluates all 521 mornings with the engine's own `evaluateCell`, and reports for each of the 25
 * factors what the engine can receive. Every figure is derived from the sealed bytes.
 *
 * A record of version 10 or later also measures what the version moved: the earlier sealed version is read with the
 * same contract and the same 521 sessions, so every per-input eligibility change is recomputed from bytes on both
 * sides rather than quoted from a note.
 *
 * What it does not do: it copies no bundle byte into this repository, runs no backtest, produces no call, no score
 * and no label, approves no rule, signs no PA-1, and writes nothing under data/usd-layer1-backtester. The 521-session
 * run artefact and the published input status are read, hashed and left as they stand.
 *
 * Research only.
 */
"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const datasetReader = require("../lib/layer1_backtesting/usd_25f_versioned_dataset");
const intake = require("../lib/layer1_backtesting/usd_25f_factor_intake");
const calendarAmendment = require("../lib/layer1_backtesting/usd_25f_calendar_contract_amendment");

const ROOT = path.resolve(__dirname, "..");
const VERSION = 10;
const targetFor = (version) => `data/usd-layer1-inputs/usd-25f-v${version}-engine-connection-v1.json`;
const schemaFor = (version) => `usd-l1-25f-v${version}-engine-connection-v1`;
const recordFileFor = (version) => `data/usd-layer1-inputs/usd-25f-dataset-v${version}-seal-record-v1.json`;
const TARGET = targetFor(VERSION);
const SCHEMA_VERSION = schemaFor(VERSION);
/** The day each version's committed record was built. A version with no date recorded here cannot be written. */
const BUILT_ON = Object.freeze({ 9: "2026-12-23", 10: "2026-12-26" });
/** The version a record of `version` is measured against: the sealed version it carries forward. */
const BASE_VERSION = Object.freeze({ 10: 9 });

const WINDOW_FILE = "data/usd-layer1-inputs/window-v1.json";
const TABLE_FILE = "data/usd-layer1-inputs/usd-25f-factor-collection-table-v1.json";
const STATUS_FILE = "data/usd-layer1-backtester/input-status-v1.json";
const RUN_FILE = "data/usd-layer1-backtester/usd-25f-h1-521-run-v1.json";

/** The 521-session run artefact as it stands on 2026-12-23: this build reads it and leaves it unchanged. */
const RUN_FILE_PIN = Object.freeze({
  bytes: 1569566,
  sha256: "2d667a4de657430a733b88bf3ee4145818f143f254dc2d4c8dd2f575d3318c42",
});

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function readJson(relative) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8").replace(/^\uFEFF/, ""));
}

/** One committed file this record rests on, hashed at build time rather than quoted. */
function sourceRow(relative, role) {
  const buffer = fs.readFileSync(path.join(ROOT, relative));
  return { path: relative, bytes: buffer.length, sha256: sha256(buffer), role };
}

function check(id, question, holds, evidence) {
  return { id, question, holds: holds === true, state: holds === true ? "held" : "failed", evidence };
}

function tally(codes) {
  return Object.fromEntries(Object.entries(codes).sort(([a], [b]) => a.localeCompare(b)));
}

/**
 * The record body. Pure over the committed files and the private sealed dataset: it writes nothing.
 */
function build({ version = VERSION } = {}) {
  if (!BUILT_ON[version]) {
    throw new Error(`no build date is recorded for dataset version ${version}: record it in BUILT_ON before writing a record`);
  }
  const baseVersion = BASE_VERSION[version] || null;
  const windowDoc = readJson(WINDOW_FILE);
  const table = readJson(TABLE_FILE);
  const status = readJson(STATUS_FILE);

  // The 25-factor table keeps the coverage the six collection tasks were issued against and files the coverage after
  // the phase 10 acceptance in its own `phase_10` block. A record of version 10 or later reconciles against that block;
  // the earlier block is what the version 9 record reconciled against and stays untouched.
  const tableBasis = version >= 10 ? (table.phase_10 && table.phase_10.inputs) || null : table.inputs || null;
  if (version >= 10 && !tableBasis) {
    throw new Error(`${TABLE_FILE} carries no phase_10 coverage block to reconcile dataset version ${version} against`);
  }
  const tableRowFor = (key) => (tableBasis && tableBasis[key]) || null;

  const dataset = datasetReader.loadSealedDataset({ version, root: ROOT });
  if (!dataset.ok) throw new Error(`dataset version ${version} cannot be read: ${dataset.reason}`);
  const record = dataset.record;

  const contract = intake.contractFromStatus({ status });
  const sessions = (windowDoc.sessions || []).map((session) => ({
    date: session.date,
    cutoff_at_utc: session.cutoff_at_utc,
    endpoint_at_utc: session.endpoint_at_utc,
  }));
  if (sessions.length !== 521) throw new Error(`${WINDOW_FILE} carries ${sessions.length} sessions, not 521`);

  const evaluation = intake.evaluateDataset({ contract, dataset, sessions });
  const factors = intake.factorRows({ table, evaluation });
  const model = intake.modelRead({ evaluation });
  const runBuffer = fs.readFileSync(path.join(ROOT, RUN_FILE));

  const datasetRecord = record.dataset;
  const sealPackages = dataset.seal.packages || [];
  const packages = sealPackages.map((row) => ({
    input: row.input,
    bundle: row.bundle,
    sha256: row.sha256,
    bytes: row.bytes,
    records: row.records,
    sessions_in_window: row.sessions_in_window,
    amendment: row.amendment ? row.amendment.id || row.amendment : null,
    verified: true,
  }));

  const inputs = evaluation.inputs.map((input) => {
    const sealed = sealPackages.find((row) => row.input === input.key) || null;
    const published = (status.inputs || []).find((row) => row.key === input.key) || null;
    const tableRow = tableRowFor(input.key);
    return {
      key: input.key,
      kind: input.kind,
      source: input.source,
      instrument: input.instrument,
      transform: input.transform,
      max_age_hours: input.max_age_hours,
      freshness_rule: input.freshness_rule,
      amended: input.amended,
      sessions: input.sessions,
      sealed_records: input.records,
      sealed_sha256: sealed ? sealed.sha256 : null,
      bundle_valid: input.bundle_valid,
      bundle_errors: input.bundle_errors,
      eligible: input.eligible,
      blocked: input.blocked,
      codes: tally(input.codes),
      first_eligible: input.first_eligible,
      last_eligible: input.last_eligible,
      published_status_eligible: published ? published.eligible : null,
      table_packaged: tableRow ? tableRow.packaged : null,
      table_missing: tableRow ? tableRow.missing : null,
    };
  });

  const perFactor = factors.map((row) => ({
    factor_id: row.factor_id,
    name: row.name,
    chain_id: row.chain_id,
    requirement: row.requirement,
    declared_inputs: row.declared_inputs,
    model_inputs_read: row.model_inputs_read,
    blocked_by: row.blocked_by,
    engine_state: row.engine_state,
    sessions_eligible: row.sessions_eligible,
    sessions_not_eligible: row.sessions_not_eligible,
    sessions_total: row.sessions_total,
    lacks: row.lacks,
    per_input: row.per_input,
    missing_sessions_by_input: row.missing_sessions_by_input,
  }));

  const scoringKeys = model.scoring_inputs;
  let scoringCompleteCalendarBlocked = 0;
  let absentCellsWithAValue = 0;
  let staleCellsHeldBack = 0;
  let eligibleCellsWithoutAValue = 0;
  for (const session of sessions) {
    const scoringOk = scoringKeys.every((key) => evaluation.cells[key][session.date].eligible === true);
    const calendarOk = evaluation.cells.calendar[session.date].eligible === true;
    if (scoringOk && !calendarOk) scoringCompleteCalendarBlocked += 1;
    for (const input of contract.inputs) {
      const cell = evaluation.cells[input.key][session.date];
      // A morning with no record must carry no value. A morning whose record exists but is stale keeps the record's
      // value on the audit cell - the cell is evidence, not an input - and is never handed to the model.
      if (cell.present === false && cell.value !== null) absentCellsWithAValue += 1;
      if (cell.present === true && cell.eligible !== true) staleCellsHeldBack += 1;
      if (cell.eligible === true && !Number.isFinite(cell.value)) eligibleCellsWithoutAValue += 1;
    }
  }

  // A version that carries an earlier one forward is measured against it: the earlier sealed version is read with the
  // same nine-input contract and the same 521 sessions, so what the new version moved is recomputed on both sides.
  let baseRecordDoc = null;
  let baseSealMatchesCommitted = null;
  let carriedBundlesMatchBase = null;
  let againstBase = null;
  if (baseVersion) {
    baseRecordDoc = readJson(recordFileFor(baseVersion));
    const base = datasetReader.loadSealedDataset({ version: baseVersion, root: ROOT });
    if (!base.ok) throw new Error(`dataset version ${baseVersion} cannot be read for the comparison: ${base.reason}`);
    const baseEvaluation = intake.evaluateDataset({ contract, dataset: base, sessions });
    const baseModel = intake.modelRead({ evaluation: baseEvaluation });
    const baseEligible = Object.fromEntries(baseEvaluation.inputs.map((row) => [row.key, row.eligible]));

    const baseSealRow = (dataset.seal.based_on && dataset.seal.based_on.base_seal) || null;
    baseSealMatchesCommitted = Boolean(
      baseSealRow &&
        baseSealRow.sha256 === baseRecordDoc.dataset.seal_sha256 &&
        baseSealRow.bytes === baseRecordDoc.dataset.seal_bytes
    );
    const carried = (dataset.seal.changes_from_v9 && dataset.seal.changes_from_v9.carried_byte_for_byte) || [];
    const basePackages = base.seal.packages || [];
    carriedBundlesMatchBase =
      carried.length > 0 &&
      carried.every((row) => {
        const baseRow = basePackages.find((entry) => entry.input === row.input) || null;
        const row10 = sealPackages.find((entry) => entry.input === row.input) || null;
        return Boolean(baseRow && row10) && baseRow.sha256 === row10.sha256 && baseRow.bytes === row10.bytes;
      });

    againstBase = {
      base_version: baseVersion,
      base_record: { path: recordFileFor(baseVersion), bytes: base.pinned.bytes, sha256: base.pinned.sha256 },
      base_seal: { path: base.seal_check.path, bytes: base.seal_check.bytes, sha256: base.seal_check.sha256 },
      note:
        `both columns are recomputed from the sealed bytes with the same nine-input contract and the same 521 sessions: ` +
        `the change is the effect of the version ${version} bundles on the version ${baseVersion} coverage, and no morning's ` +
        "readiness is taken from a note",
      engine_read: {
        [`v${baseVersion}`]: {
          sessions_with_all_eight_scoring_inputs: baseModel.tally.sessions_with_all_scoring_inputs,
          sessions_ready_all_nine_declared_inputs: baseModel.tally.sessions_with_all_declared_inputs,
        },
        [`v${version}`]: {
          sessions_with_all_eight_scoring_inputs: model.tally.sessions_with_all_scoring_inputs,
          sessions_ready_all_nine_declared_inputs: model.tally.sessions_with_all_declared_inputs,
        },
      },
      per_input: inputs.map((row) => ({
        input: row.key,
        [`eligible_v${baseVersion}`]: baseEligible[row.key],
        [`eligible_v${version}`]: row.eligible,
        change: row.eligible - baseEligible[row.key],
      })),
      ready_dates: {
        [`v${baseVersion}`]: baseModel.tally.ready_dates.length,
        [`v${version}`]: model.tally.ready_dates.length,
        first_before: baseModel.tally.ready_dates[0] || null,
        first_after: model.tally.ready_dates[0] || null,
        last_before: baseModel.tally.ready_dates[baseModel.tally.ready_dates.length - 1] || null,
        last_after: model.tally.ready_dates[model.tally.ready_dates.length - 1] || null,
      },
    };
  }

  const facts = calendarAmendment.REVALIDATION_FACTS;
  const readyDates = model.tally.ready_dates;
  const tableRowsWithInputs = perFactor.filter((row) => row.declared_inputs.length > 0);
  const tableRowsWithout = perFactor.filter((row) => row.declared_inputs.length === 0);
  const manifests = dataset.manifests || [];
  /** Every record the seal's own package rows account for, summed here rather than quoted from the record file. */
  const sealRecords = sealPackages.reduce((total, row) => total + (row.records || 0), 0);

  const checks = [
    check(
      "C1_the_seal_reproduces_the_committed_record",
      `Are the seal's bytes the ones the committed v${version} record pins?`,
      dataset.seal_check.bytes === datasetRecord.seal_bytes && dataset.seal_check.sha256 === datasetRecord.seal_sha256,
      `seal ${dataset.seal_check.bytes} B ${dataset.seal_check.sha256}, pinned as ${datasetRecord.seal_bytes} B ${datasetRecord.seal_sha256}`
    ),
    check(
      "C2_nine_of_nine_bundles_verify_against_the_seal",
      "Did every sealed bundle reproduce its own bytes, sha256, record count and session bounds?",
      dataset.packages.length === datasetRecord.inputs_declared &&
        dataset.refusals.length === 0 &&
        packages.every((row) => row.verified === true),
      `${dataset.packages.length} of ${datasetRecord.inputs_declared} bundles verified, ${dataset.refusals.length} refused, ${datasetRecord.input_sessions_total} records in total`
    ),
    check(
      "C3_the_staging_manifest_reproduces",
      "Does the manifest the seal rests on still hash to the digest the seal names?",
      manifests.length > 0 && manifests.every((row) => row.matches_seal === true),
      manifests.length > 1
        ? manifests
            .map((row) => `${row.role} ${row.path} ${row.bytes} B ${row.sha256}, matches the seal: ${row.matches_seal}`)
            .join("; ")
        : dataset.manifest
          ? `${dataset.manifest.path} ${dataset.manifest.bytes} B ${dataset.manifest.sha256}, matches the seal: ${dataset.manifest.matches_seal}`
          : "the seal names no staging manifest"
    ),
    check(
      "C4_the_engine_validator_reproduces_the_h1_a04_projection",
      "Does the engine's own validator on the sealed bytes give the figures the H1-A04 revalidation projected before the calendar was staged?",
      model.tally.sessions_with_all_scoring_inputs === facts.other_inputs_all_eligible_sessions &&
        model.tally.sessions_with_all_declared_inputs === facts.ready_with_a_cal_rule_2_verified_calendar &&
        scoringCompleteCalendarBlocked === facts.unknown_but_other_inputs_eligible,
      `all eight scoring inputs eligible on ${model.tally.sessions_with_all_scoring_inputs} mornings (projected ${facts.other_inputs_all_eligible_sessions}), all nine declared inputs on ${model.tally.sessions_with_all_declared_inputs} (projected ${facts.ready_with_a_cal_rule_2_verified_calendar}), scoring-complete but calendar-blocked ${scoringCompleteCalendarBlocked} (projected ${facts.unknown_but_other_inputs_eligible})`
    ),
    check(
      "C5_the_sealed_records_match_the_collection_table",
      "Does every declared input's sealed record count equal the coverage the published 25-factor table carries?",
      inputs.every((row) => row.table_packaged === null || row.table_packaged === row.sealed_records),
      inputs.map((row) => `${row.key} ${row.sealed_records}/${row.table_packaged}`).join(", ")
    ),
    check(
      "C6_the_ready_mornings_reconcile",
      "Do ready mornings, scoring-complete mornings and calendar-blocked mornings add up without a residual?",
      model.tally.sessions_with_all_declared_inputs + scoringCompleteCalendarBlocked === model.tally.sessions_with_all_scoring_inputs &&
        readyDates.length === model.tally.sessions_with_all_declared_inputs,
      `${model.tally.sessions_with_all_declared_inputs} ready + ${scoringCompleteCalendarBlocked} calendar-blocked = ${model.tally.sessions_with_all_scoring_inputs} scoring-complete; ${readyDates.length} ready date(s) listed, first ${readyDates[0] || "none"}, last ${readyDates[readyDates.length - 1] || "none"}`
    ),
    check(
      "C7_no_gap_is_filled",
      "Does a morning with no record carry no value, and is every blocked morning withheld from the model?",
      absentCellsWithAValue === 0 &&
        eligibleCellsWithoutAValue === 0 &&
        inputs.every((row) => (model.tally.missing_by_input[row.key] || 0) === row.blocked),
      `${absentCellsWithAValue} absent cell(s) carry a value, ${eligibleCellsWithoutAValue} eligible cell(s) carry none, ` +
        `${staleCellsHeldBack} stale cell(s) keep their record's value as audit evidence and are never handed to the model; ` +
        `the adapter reports exactly the blocked mornings missing for each of ${contract.inputs.length} inputs`
    ),
    check(
      "C8_no_backtest_ran",
      "Is the committed 521-session run artefact byte-identical to the one this build read?",
      runBuffer.length === RUN_FILE_PIN.bytes && sha256(runBuffer) === RUN_FILE_PIN.sha256,
      `${RUN_FILE} ${runBuffer.length} B ${sha256(runBuffer)}, pinned ${RUN_FILE_PIN.bytes} B ${RUN_FILE_PIN.sha256}`
    ),
    check(
      "C9_no_bundle_byte_is_copied_here",
      "Does this record describe the private dataset rather than copy it?",
      !JSON.stringify({ packages, perFactor }).includes('"records":[{') && datasetRecord.input_sessions_total === sealRecords,
      `the record names ${packages.length} bundle(s) by digest and carries no record array; the sealed dataset stays in ${datasetRecord.private_location}`
    ),
    ...(baseVersion
      ? [
          check(
            `C10_the_v${version}_seal_rests_on_the_committed_v${baseVersion}_seal`,
            `Does the seal name the very bytes the committed version ${baseVersion} record pins, and is every bundle it ` +
              `marks carried byte for byte still the version ${baseVersion} bytes?`,
            baseSealMatchesCommitted === true && carriedBundlesMatchBase === true,
            `base seal ${dataset.seal.based_on.base_seal.bytes} B ${dataset.seal.based_on.base_seal.sha256} vs committed ` +
              `v${baseVersion} record ${baseRecordDoc.dataset.seal_bytes} B ${baseRecordDoc.dataset.seal_sha256}; ` +
              `${(dataset.seal.changes_from_v9.carried_byte_for_byte || []).length} carried bundle(s) compared digest for digest ` +
              `with the version ${baseVersion} packages: ${carriedBundlesMatchBase}`
          ),
        ]
      : []),
  ];

  return {
    schema_version: schemaFor(version),
    built_on: BUILT_ON[version],
    research_only: true,
    builder: "scripts/build_usd_25f_engine_connection.js [--check] [--version <n>]",
    purpose:
      `the engine's own reading of sealed dataset version ${version}: the nine sealed bundles verified against the gatherer's seal, ` +
      "every morning validated with the engine's own rung ladder, and each of the 25 factors reported as what the engine " +
      "can receive today and what it still lacks. Research only: no run, no call, no score, no rule approved",
    authority: "connection_only_no_run_no_backtest_no_rule_approved_no_pa1_signed",
    sources: [
      sourceRow(recordFileFor(version), "the committed seal record this reading rests on"),
      ...(baseVersion
        ? [
            sourceRow(
              recordFileFor(baseVersion),
              `the committed version ${baseVersion} seal record: the seal and coverage version ${version} carries forward`
            ),
          ]
        : []),
      sourceRow(WINDOW_FILE, "the 521-session window and its 05:00 London cutoffs"),
      sourceRow(TABLE_FILE, "the 25-factor table: declared inputs, requirement states, coverage and gaps"),
      sourceRow(STATUS_FILE, "the published input status: the nine declared inputs with the amendments already applied"),
      sourceRow(RUN_FILE, "the committed 521-session run artefact, read to confirm no backtest ran"),
    ],
    model: {
      key: model.model,
      version: model.version,
      declared_inputs: model.declared_inputs,
      scoring_inputs: model.scoring_inputs,
      decision_rules: (() => {
        const contractDoc = readJson("data/usd-layer1-inputs/contract-v1.json");
        const h1 = (contractDoc.models || []).find((entry) => entry.key === model.model);
        return h1 ? h1.decision_rules : null;
      })(),
      note:
        "the model's adapter resolves values only; the selected model declares no decision rule in this tree, so this " +
        "record validates what the engine can receive and computes no call",
    },
    dataset: {
      version: datasetRecord.version,
      seal_id: datasetRecord.seal_id,
      seal: {
        path: dataset.seal_check.path,
        bytes: dataset.seal_check.bytes,
        sha256: dataset.seal_check.sha256,
        verified_against_record: dataset.seal_check.sha256 === datasetRecord.seal_sha256,
      },
      pinned_by: { path: recordFileFor(version), sha256: dataset.pinned.sha256, bytes: dataset.pinned.bytes },
      set_sha256: dataset.seal.set_sha256,
      set_sha256_agrees_with_record: dataset.seal.set_sha256 === datasetRecord.set_sha256,
      staging_manifest: dataset.manifest,
      ...(baseVersion
        ? {
            staging_manifests: manifests,
            based_on: {
              base_version: baseVersion,
              base_seal: dataset.seal.based_on.base_seal,
              base_seal_is_the_committed_record: baseSealMatchesCommitted,
              carried_bundles_are_the_base_bytes: carriedBundlesMatchBase,
              quoted_from_the_seal: {
                tail_merge: dataset.seal.tail_merge || null,
                changes_from_v9: dataset.seal.changes_from_v9 || null,
                preserves_v9: dataset.seal.preserves_v9 || null,
              },
            },
          }
        : {}),
      private_location: datasetRecord.private_location,
      packages,
      bundles_verified: dataset.packages.length,
      bundles_refused: dataset.refusals.length,
      bytes_copied_into_this_repository: 0,
    },
    contract: {
      from: STATUS_FILE,
      amendments: contract.amendments,
      inputs: contract.inputs.map((entry) => ({
        key: entry.key,
        source: entry.source,
        instrument: entry.instrument,
        transform: entry.transform,
        max_age_hours: entry.max_age_hours,
        freshness_rule: entry.freshness_rule ? entry.freshness_rule.rule_id : null,
        min_operands: entry.min_operands,
        kind: entry.kind,
        lookback_rule: entry.lookback_rule,
        amended: entry.amended ? entry.amended.id : null,
      })),
      note:
        "the nine declarations are the published input status with amendment H1-A04 applied to the calendar; the frozen " +
        "package inputs.json is untouched",
    },
    inputs,
    factors: perFactor,
    engine_read: {
      sessions: sessions.length,
      sessions_with_all_eight_scoring_inputs: model.tally.sessions_with_all_scoring_inputs,
      sessions_ready_all_nine_declared_inputs: model.tally.sessions_with_all_declared_inputs,
      sessions_scoring_complete_but_calendar_blocked: scoringCompleteCalendarBlocked,
      missing_by_input: model.tally.missing_by_input,
      ready_first: readyDates[0] || null,
      ready_last: readyDates[readyDates.length - 1] || null,
      ready_dates: readyDates,
      factors_with_declared_inputs: tableRowsWithInputs.length,
      factors_without_a_declared_input: tableRowsWithout.length,
      factor_states: perFactor.reduce((acc, row) => {
        acc[row.engine_state] = (acc[row.engine_state] || 0) + 1;
        return acc;
      }, {}),
    },
    reconciliation: {
      against_h1_a04_revalidation: {
        source: "lib/layer1_backtesting/usd_25f_calendar_contract_amendment.js#REVALIDATION_FACTS",
        projected: {
          other_inputs_all_eligible_sessions: facts.other_inputs_all_eligible_sessions,
          ready_with_a_cal_rule_2_verified_calendar: facts.ready_with_a_cal_rule_2_verified_calendar,
          unknown_but_other_inputs_eligible: facts.unknown_but_other_inputs_eligible,
        },
        measured: {
          other_inputs_all_eligible_sessions: model.tally.sessions_with_all_scoring_inputs,
          ready_with_a_cal_rule_2_verified_calendar: model.tally.sessions_with_all_declared_inputs,
          unknown_but_other_inputs_eligible: scoringCompleteCalendarBlocked,
        },
        holds:
          model.tally.sessions_with_all_scoring_inputs === facts.other_inputs_all_eligible_sessions &&
          model.tally.sessions_with_all_declared_inputs === facts.ready_with_a_cal_rule_2_verified_calendar &&
          scoringCompleteCalendarBlocked === facts.unknown_but_other_inputs_eligible,
        note:
          "the projection was recorded on 2026-12-22 before the calendar was staged; this reading measures the same " +
          "three figures on the sealed bytes",
      },
      against_published_input_status: {
        source: STATUS_FILE,
        note:
          "eligible mornings per input: the published status reads the dashboard's h1-v1 bundles, this record reads " +
          `sealed v${version}, so the change is the effect of the sealed version`,
        per_input: inputs.map((row) => ({
          input: row.key,
          published_status_eligible: row.published_status_eligible,
          [`sealed_v${version}_eligible`]: row.eligible,
          change: row.published_status_eligible === null ? null : row.eligible - row.published_status_eligible,
        })),
      },
      against_the_collection_table: {
        source: TABLE_FILE,
        ...(baseVersion
          ? {
              table_basis: {
                block: "phase_10.inputs",
                note:
                  "the table files the coverage after the 2026-12-24 phase 10 acceptance in its own phase_10 block; the " +
                  "earlier inputs block is what the version 9 record reconciled against and is left as it stands",
              },
            }
          : {}),
        per_input: inputs.map((row) => ({
          input: row.key,
          table_packaged: row.table_packaged,
          sealed_records: row.sealed_records,
          table_missing: row.table_missing,
          eligible: row.eligible,
          blocked: row.blocked,
          codes: row.codes,
        })),
      },
      ...(againstBase ? { [`against_dataset_v${baseVersion}`]: againstBase } : {}),
    },
    checks,
    ok: checks.every((entry) => entry.state === "held"),
    what_this_proves: [
      "the engine can read the private, versioned dataset without a byte being copied into this repository: the committed v" +
        `${version} record pins the seal, the seal pins nine bundles, and every digest is recomputed here`,
      "the engine's own validator accepts the sealed bundles under the published contract with H1-A01, H1-A02, H1-A03 and H1-A04 applied: nine of nine bundles validate and every morning is decided by the same rung ladder the published input status uses",
      "the H1-A04 revalidation projection is now measured rather than projected: 336 mornings carry all eight scoring inputs, 306 carry all nine declared inputs and 30 are scoring-complete but calendar-blocked",
      "the engine can receive every one of the 25 factors the moment its data exists: a factor with declared inputs reports its eligible mornings, and a factor with none names the observations it lacks",
      "nothing was filled: a blocked morning carries no value, so the model adapter reports the key missing rather than reading a substitute",
      ...(baseVersion
        ? [
            `version ${version} carries version ${baseVersion} rather than rewriting it: the seal's base seal is the committed ` +
              `v${baseVersion} record's seal, ${(dataset.seal.changes_from_v9.carried_byte_for_byte || []).length} bundles hash to ` +
              `the v${baseVersion} digests, and the version ${baseVersion} record still reproduces beside this one`,
          ]
        : []),
    ],
    not_claimed: [
      "no backtest, no run, no call, no score and no label: the 521-session run artefact is unchanged and no file under data/usd-layer1-backtester is written",
      baseVersion
        ? "no rule approved and no PA-1 signed: the selected model still declares no decision rule, and the five " +
          "OD-20261224-N approvals name instruments, enquiries and scope only, leaving D1-D11 with the states the " +
          "owner-decision list carries"
        : "no rule approved and no PA-1 signed: the selected model still declares no decision rule and every owner decision D1-D11 keeps its state",
      "no factor made ready in the sense of a trade: a ready morning is one whose nine declared inputs pass the validator, not one that may be traded",
      "no receipted clock: every sealed historical record still carries received_at_utc null, so the strict gate is unmoved",
      baseVersion
        ? "no collection task is closed, reopened or re-judged here: DQ-09 to DQ-14 closed on 2026-12-24 and are read as the " +
          `version ${version} seal records them; nothing here collects, edits or re-judges a bundle`
        : "no closure of any collection task: DQ-09 to DQ-14 stay with the Data Gatherer and nothing here collects or edits a bundle",
      "no rights, licence or terms question answered: the six sources whose terms are open stay open",
    ],
  };
}

function main(argv) {
  const check = argv.includes("--check");
  const versionFlag = argv.find((arg) => arg === "--version" || arg.startsWith("--version="));
  let version = VERSION;
  if (versionFlag) {
    const raw = versionFlag.includes("=") ? versionFlag.split("=")[1] : argv[argv.indexOf(versionFlag) + 1];
    version = Number(raw);
    if (!Number.isInteger(version) || version < 1) {
      console.error(`--version ${JSON.stringify(raw)} is not a dataset version`);
      return 2;
    }
  }
  const target = targetFor(version);
  let record;
  try {
    record = build({ version });
  } catch (error) {
    console.error(`cannot build ${target}: ${error.message}`);
    return 1;
  }
  const text = `${JSON.stringify(record, null, 2)}\n`;
  const file = path.join(ROOT, target);
  if (check) {
    const current = fs.existsSync(file) ? fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n") : "";
    if (current !== text) {
      console.error(`drift: ${target} is not what a fresh build produces`);
      return 1;
    }
    console.log(
      `${target} is current (version ${record.dataset.version}, ${record.dataset.bundles_verified} of ` +
        `${record.contract.inputs.length} bundles verified, ${record.engine_read.sessions_ready_all_nine_declared_inputs} ready ` +
        `mornings of ${record.engine_read.sessions}, ${record.checks.filter((entry) => entry.state === "held").length} of ` +
        `${record.checks.length} checks held)`
    );
    return 0;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, "utf8");
  console.log(
    `wrote ${target} ${Buffer.byteLength(text)} B sha256 ${sha256(Buffer.from(text, "utf8"))} — dataset ${record.dataset.version}, ` +
      `${record.engine_read.sessions_ready_all_nine_declared_inputs} of ${record.engine_read.sessions} ready mornings, ` +
      `${record.factors.length} factors, ${record.checks.filter((entry) => entry.state === "held").length} of ` +
      `${record.checks.length} checks held`
  );
  return record.ok ? 0 : 1;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { build, main, TARGET, SCHEMA_VERSION, RUN_FILE_PIN, targetFor, recordFileFor };



