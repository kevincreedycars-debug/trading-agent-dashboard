"use strict";

/**
 * The engine's reading of sealed dataset versions 9 and 10 and its intake for the 25 factors.
 *
 * The record's own invariants are checked everywhere. The synthetic cases build a throwaway seal and bundles in a
 * temporary directory, so the reader's refusals are exercised without the private dataset; the live cases run only
 * where that dataset is on the machine and compare the committed record with a fresh build. Nothing here runs a
 * backtest, scores a morning or calls the model's `decide`/`score`.
 */

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { spawnSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const RECORD = path.join(ROOT, "data/usd-layer1-inputs/usd-25f-v9-engine-connection-v1.json");
const RECORD_V10 = path.join(ROOT, "data/usd-layer1-inputs/usd-25f-v10-engine-connection-v1.json");
const BUILDER = path.join(ROOT, "scripts/build_usd_25f_engine_connection.js");
const GATHERER_SEAL = "D:/trading-agent-data-gatherer/.local/usd25f/dataset/h1.v9.seal.json";
const GATHERER_SEAL_V10 = "D:/trading-agent-data-gatherer/.local/usd25f/dataset/h1.v10.seal.json";

const reader = require("../lib/layer1_backtesting/usd_25f_versioned_dataset");
const intake = require("../lib/layer1_backtesting/usd_25f_factor_intake");

const record = JSON.parse(fs.readFileSync(RECORD, "utf8"));
const recordV10 = JSON.parse(fs.readFileSync(RECORD_V10, "utf8"));

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function sessionRow(date, cutoff = `${date}T05:00:00.000Z`) {
  return { date, cutoff_at_utc: cutoff, endpoint_at_utc: null, cutoff_offset_abbrev: "GMT" };
}

function vixRecord(sessionDate, value = 15) {
  const operand = {
    value,
    observed_at_utc: "2024-11-29T21:15:00.000Z",
    published_at_utc: "2024-11-29T21:15:00.000Z",
    vintage: "first-publication:2024-11-29",
  };
  return {
    session_date: sessionDate,
    value,
    observed_at_utc: operand.observed_at_utc,
    published_at_utc: operand.published_at_utc,
    received_at_utc: null,
    vintage: operand.vintage,
    original: true,
    operands: [operand],
  };
}

const VIX_DOCUMENT = {
  schema_version: "h1-evidence-v1",
  input: "vix",
  source: "Cboe",
  instrument: "VIX spot close",
  transform: "index points, latest completed close",
  records: [vixRecord("2024-12-02"), vixRecord("2024-12-03", 16)],
};

/**
 * A throwaway gatherer-shaped directory: a staging manifest, the bundles the seal names, the seal and the committed
 * record that pins it. `mutate` runs after the files are written, so a tampered case can change bytes on disk.
 * `basedOn` picks the manifest shape a seal names: `single` is the version 9 seal, `base_tail` the version 10 seal.
 */
function fixture({ bundles = [{ input: "vix", document: VIX_DOCUMENT }], mutate = null, basedOn = "single" } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "usd25f-connection-"));
  const dir = path.join(root, ".local", "usd25f", "dataset", "h1-v9");
  fs.mkdirSync(dir, { recursive: true });
  const manifestFile = path.join(dir, "_staging_manifest.json");
  fs.writeFileSync(manifestFile, `${JSON.stringify({ staged_on: "2026-12-23" }, null, 1)}\n`, "utf8");
  const manifestBytes = fs.readFileSync(manifestFile);
  const baseManifest = {
    file: ".local/usd25f/dataset/h1-v9/_staging_manifest.json",
    bytes: manifestBytes.length,
    sha256: sha256(manifestBytes),
  };
  let basedOnBlock = { staging_manifest: baseManifest };
  if (basedOn === "base_tail") {
    const tailDir = path.join(root, ".local", "usd25f", "tail");
    fs.mkdirSync(tailDir, { recursive: true });
    const tailFile = path.join(tailDir, "manifest.json");
    fs.writeFileSync(tailFile, `${JSON.stringify({ staged_on: "2026-12-24" }, null, 1)}\n`, "utf8");
    const tailBytes = fs.readFileSync(tailFile);
    basedOnBlock = {
      base_staging_manifest: baseManifest,
      tail_staging_manifest: {
        file: ".local/usd25f/tail/manifest.json",
        bytes: tailBytes.length,
        sha256: sha256(tailBytes),
      },
    };
  }
  const rows = bundles.map((bundle) => {
    const file = path.join(dir, `${bundle.input}.json`);
    fs.writeFileSync(file, `${JSON.stringify(bundle.document, null, 1)}\n`, "utf8");
    const buffer = fs.readFileSync(file);
    const dates = (bundle.document.records || []).map((row) => row.session_date).sort();
    return {
      input: bundle.input,
      bundle: `.local/usd25f/dataset/h1-v9/${bundle.input}.json`,
      present: true,
      sha256: sha256(buffer),
      bytes: buffer.length,
      records: (bundle.document.records || []).length,
      sessions_in_window: (bundle.document.records || []).length,
      first_record: dates[0] || null,
      last_record: dates[dates.length - 1] || null,
    };
  });
  const seal = {
    schema_version: "data-gatherer-dataset-seal-v1",
    seal_id: "h1-v9",
    dataset_version: 9,
    private_location: ".local/usd25f/dataset/h1-v9",
    based_on: basedOnBlock,
    packages: rows,
    set_sha256: "b".repeat(64),
  };
  const sealFile = path.join(root, ".local", "usd25f", "dataset", "h1.v9.seal.json");
  fs.writeFileSync(sealFile, `${JSON.stringify(seal, null, 1)}\n`, "utf8");
  const sealBytes = fs.readFileSync(sealFile);
  const recordDocument = {
    schema_version: "usd-l1-usd-25f-dataset-v9-seal-record-v1",
    dataset: {
      version: 9,
      seal_id: "h1-v9",
      seal: sealFile,
      seal_bytes: sealBytes.length,
      seal_sha256: sha256(sealBytes),
      set_sha256: seal.set_sha256,
      inputs_declared: bundles.length,
      input_sessions_total: rows.reduce((total, row) => total + row.records, 0),
      private_location: dir,
    },
  };
  const ctx = { root, dir, sealFile, seal, record: recordDocument, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) };
  if (mutate) mutate(ctx);
  return ctx;
}

function statusFor() {
  return {
    contract: {
      inputs: [
        {
          key: "vix",
          label: "VIX close",
          source: "Cboe",
          instrument: "VIX spot close",
          transform: "index points, latest completed close",
          max_age_hours: 96,
          min_operands: 1,
          kind: "series",
          lookback_rule: "present",
          required_types: [],
          type_equivalents: {},
        },
        {
          key: "calendar",
          label: "Release calendar",
          source: "BLS + BEA + Federal Reserve",
          instrument: "CPI, Employment Situation, advance GDP, Personal Income and Outlays, FOMC policy decisions",
          transform: "scheduled release count in [cutoff,endpoint), complete archived schedules required",
          max_age_hours: null,
          freshness_rule: { rule_id: "CAL-RULE-2" },
          min_operands: 5,
          kind: "schedule",
          lookback_rule: "schedule",
          required_types: ["CPI"],
          type_equivalents: {},
        },
      ],
      factors: [],
    },
  };
}

const SYNTHETIC_SESSIONS = [sessionRow("2024-12-02"), sessionRow("2024-12-03"), sessionRow("2024-12-04")];

test("the reader verifies a seal, its manifest and every bundle, and names each refusal", () => {
  const good = fixture();
  try {
    const loaded = reader.loadSealedDataset({ version: 9, record: good.record });
    assert.equal(loaded.ok, true, loaded.reason || "");
    assert.equal(loaded.packages.length, 1);
    assert.equal(loaded.byInput.vix.sha256, sha256(fs.readFileSync(path.join(good.dir, "vix.json"))));
    assert.equal(loaded.manifest.matches_seal, true);
    assert.deepEqual(loaded.refusals, []);
  } finally {
    good.cleanup();
  }

  const tampered = fixture({
    mutate: (ctx) => fs.writeFileSync(path.join(ctx.dir, "vix.json"), `${JSON.stringify(VIX_DOCUMENT, null, 1)} `, "utf8"),
  });
  try {
    const loaded = reader.loadSealedDataset({ version: 9, record: tampered.record });
    assert.equal(loaded.ok, false);
    assert.match(loaded.reason, /not the sealed/);
    assert.equal(loaded.packages.length, 0, "a refused bundle is never returned");
  } finally {
    tampered.cleanup();
  }

  const absent = fixture({ mutate: (ctx) => fs.rmSync(path.join(ctx.dir, "vix.json")) });
  try {
    const loaded = reader.loadSealedDataset({ version: 9, record: absent.record });
    assert.equal(loaded.ok, false);
    assert.match(loaded.reason, /sealed bundle is absent/);
  } finally {
    absent.cleanup();
  }

  const resealed = fixture({ mutate: (ctx) => (ctx.record.dataset.set_sha256 = "c".repeat(64)) });
  try {
    const loaded = reader.loadSealedDataset({ version: 9, record: resealed.record });
    assert.equal(loaded.ok, false);
    assert.match(loaded.reason, /set digest/);
  } finally {
    resealed.cleanup();
  }

  const movedSeal = fixture({ mutate: (ctx) => fs.appendFileSync(ctx.sealFile, "\n", "utf8") });
  try {
    const loaded = reader.loadSealedDataset({ version: 9, record: movedSeal.record });
    assert.equal(loaded.ok, false);
    assert.match(loaded.reason, /the seal is .*not the sealed/);
  } finally {
    movedSeal.cleanup();
  }
});

test("a seal that names a base and a tail manifest has both hashed and checked", () => {
  const both = fixture({ basedOn: "base_tail" });
  try {
    const loaded = reader.loadSealedDataset({ version: 9, record: both.record });
    assert.equal(loaded.ok, true, loaded.reason || "");
    assert.deepEqual(
      loaded.manifests.map((row) => row.role),
      ["base_staging_manifest", "tail_staging_manifest"]
    );
    assert.equal(
      loaded.manifests.every((row) => row.matches_seal === true),
      true
    );
    assert.equal(
      loaded.manifest.path,
      loaded.manifests[0].path,
      "the single-manifest field keeps the first manifest the seal names"
    );
    assert.equal(loaded.manifest.matches_seal, true);
  } finally {
    both.cleanup();
  }

  const tampered = fixture({
    basedOn: "base_tail",
    mutate: (ctx) => fs.appendFileSync(path.join(ctx.root, ".local", "usd25f", "tail", "manifest.json"), " ", "utf8"),
  });
  try {
    const loaded = reader.loadSealedDataset({ version: 9, record: tampered.record });
    assert.equal(loaded.ok, false);
    assert.match(loaded.reason, /the tail staging manifest is .* the seal rests on/);
    assert.equal(loaded.manifests.length, 2, "both manifests stay on the record so the mismatch is visible");
    assert.deepEqual(
      loaded.manifests.map((row) => row.matches_seal),
      [true, false]
    );
  } finally {
    tampered.cleanup();
  }
});

test("a version with no committed record is refused by name rather than read", () => {
  const loaded = reader.loadSealedDataset({ version: 3, root: ROOT });
  assert.equal(loaded.ok, false);
  assert.match(loaded.reason, /no committed record pins dataset version 3/);
  assert.deepEqual(Object.keys(loaded.byInput), []);
});

test("a missing morning is blocked with no value and a malformed bundle is refused whole", () => {
  const good = fixture();
  try {
    const contract = intake.contractFromStatus({ status: statusFor() });
    const dataset = reader.loadSealedDataset({ version: 9, record: good.record });
    const evaluation = intake.evaluateDataset({ contract, dataset, sessions: SYNTHETIC_SESSIONS });
    const vix = evaluation.inputs.find((row) => row.key === "vix");
    assert.equal(vix.bundle_present, true);
    assert.equal(vix.bundle_valid, true);
    assert.equal(vix.eligible, 2);
    assert.deepEqual(vix.codes, { missing_value: 1 });
    assert.equal(evaluation.cells.vix["2024-12-04"].value, null, "a morning with no record carries no value");
    assert.equal(evaluation.cells.vix["2024-12-03"].value, 16);
    const calendar = evaluation.inputs.find((row) => row.key === "calendar");
    assert.equal(calendar.bundle_present, false);
    assert.equal(calendar.eligible, 0);
    assert.deepEqual(calendar.codes, { missing_value: 3 });

    const read = intake.modelRead({ evaluation });
    assert.equal(read.tally.sessions_with_all_scoring_inputs, 0);
    assert.equal(read.tally.missing_by_input.vix, 1, "the morning without a record is the one the adapter cannot resolve");
  } finally {
    good.cleanup();
  }

  const broken = { ...VIX_DOCUMENT, records: [{ ...vixRecord("2024-12-02"), operands: [] }, vixRecord("2024-12-03")] };
  const malformed = fixture({ bundles: [{ input: "vix", document: broken }] });
  try {
    const contract = intake.contractFromStatus({ status: statusFor() });
    const dataset = reader.loadSealedDataset({ version: 9, record: malformed.record });
    assert.equal(dataset.ok, true, "the seal is intact; the bundle's content is the validator's question");
    const evaluation = intake.evaluateDataset({ contract, dataset, sessions: SYNTHETIC_SESSIONS });
    const vix = evaluation.inputs.find((row) => row.key === "vix");
    assert.equal(vix.bundle_valid, false);
    assert.ok(vix.bundle_errors.some((message) => /operands/.test(message)));
    assert.equal(vix.eligible, 0, "an invalid bundle blocks every morning rather than part of it");
  } finally {
    malformed.cleanup();
  }
});

test("a factor with no input names what it lacks and is never counted as covered", () => {
  const good = fixture();
  try {
    const contract = intake.contractFromStatus({ status: statusFor() });
    const dataset = reader.loadSealedDataset({ version: 9, record: good.record });
    const evaluation = intake.evaluateDataset({ contract, dataset, sessions: SYNTHETIC_SESSIONS });
    const table = {
      factors: [
        {
          factor_id: "F1",
          name: "VIX level",
          chain_id: "live.f1",
          required_data: { declared_inputs: ["vix"], observation_ids: ["input:vix"], model_inputs_read: ["vix_level"] },
        },
        {
          factor_id: "F7",
          name: "US economic surprise",
          chain_id: "live.f7",
          required_data: { declared_inputs: [], observation_ids: ["req:pre-release-consensus"], model_inputs_read: [] },
          gap: { blocked_by: ["D3"] },
        },
      ],
    };
    const rows = intake.factorRows({ table, evaluation });
    assert.equal(rows[0].engine_state, "partial");
    assert.equal(rows[0].sessions_eligible, 2);
    assert.deepEqual(rows[0].missing_sessions_by_input, { vix: 1 });
    assert.equal(rows[1].engine_state, "no_declared_input");
    assert.equal(rows[1].sessions_eligible, 0);
    assert.deepEqual(rows[1].lacks, ["req:pre-release-consensus"]);
    assert.deepEqual(rows[1].blocked_by, ["D3"]);
  } finally {
    good.cleanup();
  }
});

test("the committed record carries the engine's reading of v9 and no bundle byte", () => {
  assert.equal(record.schema_version, "usd-l1-25f-v9-engine-connection-v1");
  assert.equal(record.research_only, true);
  assert.equal(record.ok, true, "every check holds");
  assert.equal(record.dataset.version, 9);
  assert.equal(record.dataset.bundles_verified, 9);
  assert.equal(record.dataset.bundles_refused, 0);
  assert.equal(record.dataset.bytes_copied_into_this_repository, 0);
  assert.equal(record.dataset.seal.verified_against_record, true);
  assert.equal(record.dataset.set_sha256_agrees_with_record, true);
  assert.equal(record.dataset.staging_manifest.matches_seal, true);
  assert.equal(record.model.key, "usd_l1_25f_h1");
  assert.equal(record.model.decision_rules, null, "the selected model still declares no decision rule");

  const eligible = Object.fromEntries(record.inputs.map((row) => [row.key, row.eligible]));
  assert.deepEqual(eligible, {
    vix: 521,
    front: 521,
    spread: 467,
    real: 521,
    broad: 379,
    ice: 477,
    gold: 514,
    qqq: 486,
    calendar: 472,
  });
  assert.equal(record.inputs.every((row) => row.bundle_valid === true), true);

  const read = record.engine_read;
  assert.equal(read.sessions, 521);
  assert.equal(read.sessions_with_all_eight_scoring_inputs, 336);
  assert.equal(read.sessions_ready_all_nine_declared_inputs, 306);
  assert.equal(read.sessions_scoring_complete_but_calendar_blocked, 30);
  assert.equal(read.ready_dates.length, 306);
  assert.equal(read.ready_first, "2024-12-12");
  assert.equal(read.ready_last, "2026-10-09");
  assert.equal(record.reconciliation.against_h1_a04_revalidation.holds, true);

  assert.equal(record.factors.length, 25);
  assert.equal(read.factors_with_declared_inputs, 15);
  assert.equal(read.factors_without_a_declared_input, 10);
  assert.deepEqual(read.factor_states, {
    input_eligible_every_session: 7,
    partial: 8,
    no_declared_input: 10,
  });
  for (const row of record.factors) {
    if (row.declared_inputs.length) assert.equal(row.lacks.length, 0, `${row.factor_id} names declared inputs and a lacks list`);
    else {
      assert.equal(row.engine_state, "no_declared_input", row.factor_id);
      assert.ok(row.lacks.length > 0, `${row.factor_id} names no declared input and nothing it lacks`);
    }
  }

  assert.equal(record.checks.length, 9);
  assert.ok(record.checks.every((entry) => entry.state === "held"));
  assert.ok(record.not_claimed.some((line) => /no backtest, no run, no call, no score/.test(line)));
  assert.equal(JSON.stringify(record).includes('"records":[{'), false);
  assert.ok(fs.statSync(RECORD).size < 256 * 1024, "the record describes the private dataset rather than copying it");

  for (const source of record.sources) {
    const buffer = fs.readFileSync(path.join(ROOT, source.path));
    assert.equal(sha256(buffer), source.sha256, `${source.path} is not the file the record was built from`);
  }
});

test("the committed record carries the engine's reading of v10, which carries v9 forward", () => {
  assert.equal(recordV10.schema_version, "usd-l1-25f-v10-engine-connection-v1");
  assert.equal(recordV10.ok, true, "every check holds");
  assert.equal(recordV10.dataset.version, 10);
  assert.equal(recordV10.dataset.seal_id, "h1-v10");
  assert.equal(recordV10.dataset.bundles_verified, 9);
  assert.equal(recordV10.dataset.bundles_refused, 0);
  assert.equal(recordV10.dataset.bytes_copied_into_this_repository, 0);
  assert.equal(recordV10.model.decision_rules, null, "the selected model still declares no decision rule");

  assert.deepEqual(
    recordV10.dataset.staging_manifests.map((row) => row.role),
    ["base_staging_manifest", "tail_staging_manifest"]
  );
  assert.equal(
    recordV10.dataset.staging_manifests.every((row) => row.matches_seal === true),
    true
  );
  assert.equal(
    recordV10.dataset.based_on.base_seal.sha256,
    record.dataset.seal.sha256,
    "the base seal v10 names is the seal the committed v9 record pins"
  );
  assert.equal(recordV10.dataset.based_on.base_seal.bytes, record.dataset.seal.bytes);
  assert.equal(recordV10.dataset.based_on.base_seal_is_the_committed_record, true);
  assert.equal(recordV10.dataset.based_on.carried_bundles_are_the_base_bytes, true);

  const eligible = Object.fromEntries(recordV10.inputs.map((row) => [row.key, row.eligible]));
  assert.deepEqual(eligible, {
    vix: 521,
    front: 521,
    spread: 501,
    real: 521,
    broad: 406,
    ice: 477,
    gold: 514,
    qqq: 486,
    calendar: 472,
  });
  assert.equal(recordV10.inputs.every((row) => row.bundle_valid === true), true);
  assert.equal(recordV10.inputs.every((row) => row.table_packaged === row.sealed_records), true);

  const read = recordV10.engine_read;
  assert.equal(read.sessions, 521);
  assert.equal(read.sessions_with_all_eight_scoring_inputs, 336);
  assert.equal(read.sessions_ready_all_nine_declared_inputs, 306);
  assert.equal(read.sessions_scoring_complete_but_calendar_blocked, 30);
  assert.equal(read.ready_dates.length, 306);
  assert.equal(recordV10.reconciliation.against_h1_a04_revalidation.holds, true);

  const against = recordV10.reconciliation.against_dataset_v9;
  const changes = Object.fromEntries(against.per_input.map((row) => [row.input, row.change]));
  assert.deepEqual(changes, {
    vix: 0,
    front: 0,
    spread: 34,
    real: 0,
    broad: 27,
    ice: 0,
    gold: 0,
    qqq: 0,
    calendar: 0,
  });
  for (const row of against.per_input) {
    const before = record.inputs.find((entry) => entry.key === row.input).eligible;
    assert.equal(row.eligible_v9, before, `${row.input} v9 eligibility is the committed v9 record's figure`);
    assert.equal(row.eligible_v10 - row.eligible_v9, row.change);
  }
  assert.equal(
    against.engine_read.v10.sessions_ready_all_nine_declared_inputs,
    record.engine_read.sessions_ready_all_nine_declared_inputs,
    "the DQ-09 tail moved two inputs and created no ready morning"
  );

  assert.equal(recordV10.factors.length, 25);
  assert.equal(read.factors_with_declared_inputs, 15);
  assert.equal(read.factors_without_a_declared_input, 10);
  assert.deepEqual(read.factor_states, {
    input_eligible_every_session: 7,
    partial: 8,
    no_declared_input: 10,
  });

  assert.equal(recordV10.checks.length, 10);
  assert.ok(recordV10.checks.every((entry) => entry.state === "held"));
  assert.ok(recordV10.checks.some((entry) => entry.id === "C10_the_v10_seal_rests_on_the_committed_v9_seal"));
  assert.equal(JSON.stringify(recordV10).includes('"records":[{'), false);
  assert.ok(fs.statSync(RECORD_V10).size < 256 * 1024, "the record describes the private dataset rather than copying it");

  for (const source of recordV10.sources) {
    const buffer = fs.readFileSync(path.join(ROOT, source.path));
    assert.equal(sha256(buffer), source.sha256, `${source.path} is not the file the record was built from`);
  }
});

test(
  "a fresh build reproduces the committed version 9 record where the sealed dataset is on the machine",
  { skip: !fs.existsSync(GATHERER_SEAL) },
  () => {
    const result = spawnSync(process.execPath, [BUILDER, "--check", "--version", "9"], { cwd: ROOT, encoding: "utf8" });
    assert.equal(result.status, 0, `build --check --version 9 failed: ${result.stdout}${result.stderr}`);
  }
);

test(
  "a fresh build reproduces the committed version 10 record where the sealed dataset is on the machine",
  { skip: !fs.existsSync(GATHERER_SEAL_V10) || !fs.existsSync(GATHERER_SEAL) },
  () => {
    const result = spawnSync(process.execPath, [BUILDER, "--check"], { cwd: ROOT, encoding: "utf8" });
    assert.equal(result.status, 0, `build --check failed: ${result.stdout}${result.stderr}`);
    assert.match(result.stdout, /version 10/, "the builder writes the current sealed version unless another is named");
  }
);

test(
  "the model adapter resolves the sealed values and reports every blocked morning missing",
  { skip: !fs.existsSync(GATHERER_SEAL) },
  () => {
    const status = JSON.parse(fs.readFileSync(path.join(ROOT, "data/usd-layer1-backtester/input-status-v1.json"), "utf8"));
    const windowDoc = JSON.parse(fs.readFileSync(path.join(ROOT, "data/usd-layer1-inputs/window-v1.json"), "utf8"));
    const dataset = reader.loadSealedDataset({ version: 9, root: ROOT });
    assert.equal(dataset.ok, true, dataset.reason || "");
    const contract = intake.contractFromStatus({ status });
    assert.equal(contract.inputs.length, 9);
    assert.ok(contract.amendments.some((row) => row.id === "H1-A04"));
    const sessions = windowDoc.sessions.map((session) => ({
      date: session.date,
      cutoff_at_utc: session.cutoff_at_utc,
      endpoint_at_utc: session.endpoint_at_utc,
    }));
    const evaluation = intake.evaluateDataset({ contract, dataset, sessions });
    const read = intake.modelRead({ evaluation });
    assert.equal(read.tally.sessions_with_all_scoring_inputs, 336);
    assert.equal(read.tally.sessions_with_all_declared_inputs, 306);
    assert.deepEqual(read.tally.missing_by_input, {
      spread: 54,
      broad: 142,
      ice: 44,
      gold: 7,
      qqq: 35,
      calendar: 49,
    });

    const valuesFor = (date) => {
      const values = {};
      for (const key of intake.adapter.INPUT_KEYS) {
        const cell = evaluation.cells[key][date];
        if (cell.eligible === true) values[key] = cell.value;
      }
      return values;
    };

    const readyDate = read.tally.ready_dates[0];
    const ready = intake.adapter.resolveInputs(valuesFor(readyDate));
    assert.deepEqual(ready.missing, [], `${readyDate} is ready and the adapter resolves every key`);
    assert.equal(ready.present, 9);

    const blocked = sessions.find((session) => {
      const scoringOk = intake.adapter.SCORING_KEYS.every((key) => evaluation.cells[key][session.date].eligible === true);
      return scoringOk && evaluation.cells.calendar[session.date].eligible !== true;
    });
    const decision = intake.adapter.evaluate({ date: blocked.date, values: valuesFor(blocked.date) });
    assert.equal(decision.status, "blocked");
    assert.equal(decision.blocked_by, "calendar");
    assert.equal(decision.direction, "NO_CALL");
    assert.equal(decision.raw_score, null, "a blocked morning carries no score and the model's arithmetic is never reached");
  }
);

test(
  "the model adapter reads sealed v10 and still reports every blocked morning missing",
  { skip: !fs.existsSync(GATHERER_SEAL_V10) },
  () => {
    const status = JSON.parse(fs.readFileSync(path.join(ROOT, "data/usd-layer1-backtester/input-status-v1.json"), "utf8"));
    const windowDoc = JSON.parse(fs.readFileSync(path.join(ROOT, "data/usd-layer1-inputs/window-v1.json"), "utf8"));
    const dataset = reader.loadSealedDataset({ version: 10, root: ROOT });
    assert.equal(dataset.ok, true, dataset.reason || "");
    assert.deepEqual(
      dataset.manifests.map((row) => row.role),
      ["base_staging_manifest", "tail_staging_manifest"]
    );
    const contract = intake.contractFromStatus({ status });
    const sessions = windowDoc.sessions.map((session) => ({
      date: session.date,
      cutoff_at_utc: session.cutoff_at_utc,
      endpoint_at_utc: session.endpoint_at_utc,
    }));
    const evaluation = intake.evaluateDataset({ contract, dataset, sessions });
    const read = intake.modelRead({ evaluation });
    assert.equal(read.tally.sessions_with_all_scoring_inputs, 336);
    assert.equal(read.tally.sessions_with_all_declared_inputs, 306);
    assert.deepEqual(read.tally.missing_by_input, {
      spread: 20,
      broad: 115,
      ice: 44,
      gold: 7,
      qqq: 35,
      calendar: 49,
    });

    const valuesFor = (date) => {
      const values = {};
      for (const key of intake.adapter.INPUT_KEYS) {
        const cell = evaluation.cells[key][date];
        if (cell.eligible === true) values[key] = cell.value;
      }
      return values;
    };

    const readyDate = read.tally.ready_dates[0];
    const ready = intake.adapter.resolveInputs(valuesFor(readyDate));
    assert.deepEqual(ready.missing, [], `${readyDate} is ready on v10 and the adapter resolves every key`);
    // The morning the DQ-09 tail made stale is still withheld: the value is reported missing, never filled.
    const stale = evaluation.inputs.find((row) => row.key === "spread").blocked;
    assert.ok(stale > 0, "spread still withholds the mornings the tail does not cover in time");
  }
);
