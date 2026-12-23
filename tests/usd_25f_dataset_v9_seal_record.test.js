"use strict";

/**
 * Dataset version 9: the committed record of the coordinator's seal over the nine declared inputs, the three
 * accepted phase 9 filings and the coverage the sealed bytes carry. The dataset itself stays private in the
 * gatherer checkout, so the build-time check runs only where that evidence is on the machine; the record's
 * own invariants are checked everywhere.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const RECORD = path.join(ROOT, "data/usd-layer1-inputs/usd-25f-dataset-v9-seal-record-v1.json");
const BUILDER = path.join(ROOT, "scripts/build_usd_25f_dataset_v9_seal_record.js");
const GATHERER_SEAL = "D:/trading-agent-data-gatherer/.local/usd25f/dataset/h1.v9.seal.json";
const record = JSON.parse(fs.readFileSync(RECORD, "utf8"));

test("the record names dataset version 9 as sealed with nine of nine declared inputs", () => {
  assert.equal(record.schema_version, "usd-l1-usd-25f-dataset-v9-seal-record-v1");
  assert.equal(record.research_only, true);
  assert.equal(record.dataset.version, 9);
  assert.equal(record.dataset.seal_id, "h1-v9");
  assert.equal(record.dataset.readback_result, "REPRODUCES");
  assert.equal(record.dataset.inputs_declared, 9);
  assert.equal(record.dataset.inputs_present, 9);
  assert.deepEqual(record.dataset.inputs_absent, []);
  assert.equal(record.dataset.inputs_reproducing, 9);
  assert.equal(record.dataset.sealed_on, "2026-12-23");
  assert.equal(record.dataset.set_sha256, "eb84691695f98304c3739ee589647391991010d1454701789836263d7652aee9");
  assert.equal(record.dataset.input_sessions_total, 4484);
  assert.deepEqual(record.dataset.inputs_covering_every_session, ["vix", "front", "real"]);
  assert.deepEqual(
    record.dataset.inputs_short.map((row) => [row.input, row.missing]),
    [["spread", 35], ["broad", 35], ["ice", 44], ["gold", 7], ["qqq", 35], ["calendar", 49]]
  );
  assert.equal(record.dataset.staging_manifest.adopted_as_staged, true);
  assert.equal(record.dataset.staging_manifest.re_staged, false);
  assert.equal(record.dataset.staging_manifest.manifest_edited, false);
  assert.equal(record.dataset.staging_manifest.seal_status_on_the_manifest, "PENDING_COORDINATOR_SEAL");
  assert.equal(record.dataset.preserves_v8.unchanged, true);
  assert.match(record.dataset.seal_sha256, /^[0-9a-f]{64}$/);
  assert.match(record.dataset.preserves_v8.seal_sha256, /^[0-9a-f]{64}$/);
});

test("the calendar carries 472 verified sessions and 49 unknown, tallied from the filed list", () => {
  const calendar = record.calendar_sessions;
  assert.equal(calendar.sessions, 521);
  assert.deepEqual(calendar.by_state, { verified: 472, unknown: 49, unverified: 0 });
  assert.equal(calendar.unknown_dates.length, 49);
  assert.equal(calendar.unknown_dates[0], "2024-12-30");
  assert.equal(calendar.unknown_dates.includes("2024-12-31"), true, "the phase 6 candidate sessions stay refused");
  const reasons = calendar.unknown_family_reasons;
  assert.equal(reasons["bls_employment_situation / unverified / EMPTY_PAGE"], 22);
  assert.equal(reasons["bls_cpi / unverified / STATED_SCHEDULE_ENDS_BEFORE_SESSION"], 13);
  assert.equal(reasons["bea_schedule / unverified / PAGE_YEAR_HEADER_DOES_NOT_COVER_SESSION_YEAR"], 7);
  assert.equal(record.dataset.calendar.records, 472);
  assert.equal(record.dataset.calendar.sessions_in_window, 472);
  assert.equal(record.dataset.calendar.sessions_without_record, 49);
  assert.equal(record.dataset.calendar.built_under, "CAL-RULE-2 (amendment H1-A04)");
});

test("the three accepted filings are recorded as closing DQ-02, DQ-04 and DQ-07 and nothing is claimed ready", () => {
  assert.deepEqual(record.acceptance.closed_tasks, ["DQ-02", "DQ-04", "DQ-07"]);
  for (const filing of record.acceptance.filings) assert.equal(filing.decision, "accepted");
  const byTask = Object.fromEntries(record.acceptance.filings.map((filing) => [filing.task_id, filing.counts]));
  assert.deepEqual(byTask["DQ-02"], { rows: 9, factors_reported: 9, expected: 9, explicit_negatives: 7 });
  assert.deepEqual(byTask["DQ-04"], { rows: 3126, eligible: 2923, stale: 126, missing: 77, closed: 0 });
  assert.deepEqual(byTask["DQ-07"], { sessions: 521, verified: 472, unknown: 49, unverified: 0 });
  assert.equal(record.dashboard_reading.ready, 0, "the seal makes no factor ready");
  assert.equal(record.dashboard_reading.sessions, 521);
  assert.equal(record.dashboard_reading.engine_read_of_v9, "not done: cards BT-301 and BT-303");
  assert.ok(record.not_claimed.length >= 5);
  const open = record.acceptance.open_after_acceptance.join(" | ");
  assert.match(open, /DQ-01/);
  assert.match(open, /DQ-06/);
  assert.match(open, /F16/);
  assert.match(open, /usd-25f-tail/);
});

test("every source is named by path, byte count and sha256, and no bundle byte is copied into the record", () => {
  assert.equal(record.sources.length, 11);
  for (const source of record.sources) {
    assert.match(source.sha256, /^[0-9a-f]{64}$/);
    assert.ok(Number.isInteger(source.bytes) && source.bytes > 0);
    assert.ok(source.path.startsWith("D:/trading-agent-data-gatherer/.local/"));
    assert.ok(source.role.length > 0);
  }
  assert.equal(JSON.stringify(record).includes('"records":['), false);
  assert.ok(fs.statSync(RECORD).size < 32 * 1024, "the record describes private evidence rather than copying it");
});

test(
  "a fresh build reproduces the committed record byte for byte where the gatherer evidence is on the machine",
  { skip: !fs.existsSync(GATHERER_SEAL) },
  () => {
    const result = spawnSync(process.execPath, [BUILDER, "--check"], { cwd: ROOT, encoding: "utf8" });
    assert.equal(result.status, 0, `build --check failed: ${result.stdout}${result.stderr}`);
  }
);
