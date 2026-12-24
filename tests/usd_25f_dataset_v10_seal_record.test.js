"use strict";

/**
 * Dataset version 10: the committed record of the coordinator's seal over the nine declared inputs after the
 * DQ-09 tail merge, the six accepted phase 10 filings and the coverage the sealed bytes carry. The dataset
 * itself stays private in the gatherer checkout, so the build-time check runs only where that evidence is on
 * the machine; the record's own invariants are checked everywhere.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const RECORD = path.join(ROOT, "data/usd-layer1-inputs/usd-25f-dataset-v10-seal-record-v1.json");
const BUILDER = path.join(ROOT, "scripts/build_usd_25f_dataset_v10_seal_record.js");
const GATHERER_SEAL = "D:/trading-agent-data-gatherer/.local/usd25f/dataset/h1.v10.seal.json";
const record = JSON.parse(fs.readFileSync(RECORD, "utf8"));

test("the record names dataset version 10 as sealed with nine of nine declared inputs", () => {
  assert.equal(record.schema_version, "usd-l1-usd-25f-dataset-v10-seal-record-v1");
  assert.equal(record.research_only, true);
  assert.equal(record.dataset.version, 10);
  assert.equal(record.dataset.seal_id, "h1-v10");
  assert.equal(record.dataset.readback_result, "REPRODUCES");
  assert.equal(record.dataset.inputs_declared, 9);
  assert.equal(record.dataset.inputs_present, 9);
  assert.deepEqual(record.dataset.inputs_absent, []);
  assert.equal(record.dataset.inputs_reproducing, 9);
  assert.equal(record.dataset.sealed_on, "2026-12-24");
  assert.equal(record.dataset.set_sha256, "6a6f6db6869650a698b4e047367189b36927b27d5dc31e0918e20c393ad2cac3");
  assert.equal(record.dataset.input_sessions_total, 4554);
  assert.deepEqual(record.dataset.inputs_covering_every_session, ["vix", "front", "spread", "real", "broad"]);
  assert.deepEqual(
    record.dataset.inputs_short.map((row) => [row.input, row.missing]),
    [["ice", 44], ["gold", 7], ["qqq", 35], ["calendar", 49]]
  );
  assert.match(record.dataset.seal_sha256, /^[0-9a-f]{64}$/);
  assert.equal(record.dataset.packages.length, 9);
  for (const pkg of record.dataset.packages) {
    assert.match(pkg.sha256, /^[0-9a-f]{64}$/);
    assert.ok(pkg.bytes > 0 && Number.isInteger(pkg.records));
    assert.equal(pkg.receipts === 0 || pkg.receipts === null, true, "no release clock is receipted in any bundle");
  }
});

test("the tail merge appends the DQ-09 records to spread and broad and leaves v9 byte-unchanged", () => {
  const merge = record.dataset.tail_merge;
  assert.deepEqual(merge.applies_to, ["spread", "broad"]);
  assert.equal(merge.appended_records, 70);
  assert.equal(merge.staged_block_dropped, true);
  assert.equal(merge.report_recomputed, true);
  assert.equal(merge.manifest.status_on_the_manifest, "staged_not_sealed");
  assert.equal(merge.manifest.manifest_edited, false);
  for (const row of merge.per_input) {
    assert.equal(row.appended_records, 35);
    assert.equal(row.records, 521);
    assert.equal(row.base.records, 486);
    assert.equal(row.tail.records, 35);
    assert.equal(row.tail.first_record, "2026-10-13");
    assert.equal(row.tail.last_record, "2026-11-30");
    assert.equal(row.tail_staged_block_carried, false);
    assert.match(row.base.sha256, /^[0-9a-f]{64}$/);
    assert.match(row.tail.sha256, /^[0-9a-f]{64}$/);
  }
  assert.deepEqual(record.dataset.changes_from_v9.carried_byte_for_byte, ["vix", "front", "real", "ice", "gold", "qqq", "calendar"]);
  for (const row of record.dataset.changes_from_v9.extended) {
    assert.equal(row.v9.records, 486);
    assert.equal(row.v10.records, 521);
    assert.equal(row.v9.sha256 === row.v10.sha256, false, "the merged bundle is new bytes");
  }
  assert.equal(record.dataset.based_on_v9.adopted_as_base, true);
  assert.equal(record.dataset.based_on_v9.re_sealed, false);
  assert.equal(record.dataset.based_on_v9.unchanged, true);
  assert.equal(record.dataset.based_on_v9.set_sha256, "eb84691695f98304c3739ee589647391991010d1454701789836263d7652aee9");
});

test("the six accepted filings close DQ-09..DQ-14, only DQ-09 carried bytes, and nothing is claimed ready", () => {
  assert.deepEqual(record.acceptance.closed_tasks, ["DQ-09", "DQ-10", "DQ-11", "DQ-12", "DQ-13", "DQ-14"]);
  for (const filing of record.acceptance.filings) assert.equal(filing.decision, "accepted");
  const carried = record.acceptance.filings.filter((filing) => filing.carries_bundle_bytes).map((filing) => filing.task_id);
  assert.deepEqual(carried, ["DQ-09"]);
  assert.deepEqual(record.acceptance.staged_into_v10.nothing_staged, ["DQ-10", "DQ-11", "DQ-12", "DQ-13", "DQ-14"]);
  const byTask = Object.fromEntries(record.acceptance.filings.map((filing) => [filing.task_id, filing.counts]));
  assert.deepEqual(byTask["DQ-10"], { rows: 7, with_value: 0, absences: 7, staged: 0 });
  assert.equal(byTask["DQ-11"].cleared_every_clause, 0);
  assert.equal(byTask["DQ-12"].values_written, 0);
  assert.equal(byTask["DQ-13"].with_consensus_as_of, 0);
  assert.deepEqual(byTask["DQ-14"], { quotations: 28, documents_quoted: 9, rights_records: 3 });
  assert.equal(record.dashboard_reading.ready, 0, "the seal makes no factor ready");
  assert.equal(record.dashboard_reading.sessions, 521);
  assert.equal(record.dashboard_reading.engine_read_of_v10.startsWith("not done"), true);
  assert.equal(record.dataset.calendar.records, 472);
  assert.equal(record.dataset.calendar.sessions_without_record, 49);
  assert.ok(record.not_claimed.length >= 7);
  const open = record.acceptance.open_after_acceptance.join(" | ");
  assert.match(open, /DQ-01/);
  assert.match(open, /DQ-06/);
  assert.match(open, /DQ-14/);
  assert.match(open, /F16/);
});

test("every source is named by path, byte count and sha256, and no bundle byte is copied into the record", () => {
  assert.equal(record.sources.length, 36);
  for (const source of record.sources) {
    assert.match(source.sha256, /^[0-9a-f]{64}$/);
    assert.ok(Number.isInteger(source.bytes) && source.bytes > 0);
    assert.ok(source.path.startsWith("D:/trading-agent-data-gatherer/.local/"));
    assert.ok(source.role.length > 0);
  }
  assert.equal(new Set(record.sources.map((source) => source.path)).size, 36, "no source is named twice");
  assert.equal(JSON.stringify(record).includes('"records":['), false);
  assert.ok(fs.statSync(RECORD).size < 40 * 1024, "the record describes private evidence rather than copying it");
});

test(
  "a fresh build reproduces the committed record byte for byte where the gatherer evidence is on the machine",
  { skip: !fs.existsSync(GATHERER_SEAL) },
  () => {
    const result = spawnSync(process.execPath, [BUILDER, "--check"], { cwd: ROOT, encoding: "utf8" });
    assert.equal(result.status, 0, `build --check failed: ${result.stdout}${result.stderr}`);
  }
);
