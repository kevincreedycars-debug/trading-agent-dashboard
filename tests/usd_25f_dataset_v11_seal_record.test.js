"use strict";

/**
 * Dataset version 11: the committed record of the coordinator's seal over the nine declared H1 inputs carried byte
 * for byte from version 10 plus five extension packages accepted on the phase 12/13/17 filings, the mailbox
 * acceptances it rests on, and the coverage the sealed bytes carry. The dataset itself stays private in the
 * gatherer checkout, so the build-time check runs only where that evidence is on the machine; the record's own
 * invariants are checked everywhere.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const RECORD = path.join(ROOT, "data/usd-layer1-inputs/usd-25f-dataset-v11-seal-record-v1.json");
const BUILDER = path.join(ROOT, "scripts/build_usd_25f_dataset_v11_seal_record.js");
const GATHERER_SEAL = "D:/trading-agent-data-gatherer/.local/usd25f/dataset/h1.v11.seal.json";
const record = JSON.parse(fs.readFileSync(RECORD, "utf8"));

test("the record names dataset version 11 as sealed over nine declared inputs plus five extension packages", () => {
  assert.equal(record.schema_version, "usd-l1-usd-25f-dataset-v11-seal-record-v1");
  assert.equal(record.research_only, true);
  assert.equal(record.dataset.version, 11);
  assert.equal(record.dataset.seal_id, "h1-v11");
  assert.equal(record.dataset.readback_result, "REPRODUCES");
  assert.equal(record.dataset.inputs_declared, 9);
  assert.equal(record.dataset.inputs_present, 9);
  assert.deepEqual(record.dataset.inputs_absent, []);
  assert.equal(record.dataset.input_sessions_total, 4554);
  assert.equal(record.dataset.packages.length, 14);
  assert.equal(record.dataset.extension_packages.count, 5);
  assert.deepEqual(record.dataset.extension_packages.inputs,
    ["eurusd_h1_tape", "usdjpy_h1_tape", "usdjpy_d1_pct", "usdchf_d1_pct", "vix_lookback_prints"]);
  assert.equal(record.dataset.inputs_reproducing, 14);
  assert.match(record.dataset.seal_sha256, /^[0-9a-f]{64}$/);
  assert.equal(record.dataset.based_on_v10.seal_sha256,
    "b0c3d487f0cc8901d057065ec3bd710ee98964926cdd393856bf92ca2a13be24");
  assert.equal(record.dataset.based_on_v10.set_sha256,
    "6a6f6db6869650a698b4e047367189b36927b27d5dc31e0918e20c393ad2cac3");
  assert.equal(record.dataset.based_on_v10.unchanged, true);
  assert.equal(record.dataset.based_on_v10.re_sealed, false);
  assert.equal(record.dataset.changes_from_v10.added.length, 5);
  assert.equal(record.dataset.changes_from_v10.unchanged.length, 9);
  assert.equal(record.dataset.changes_from_v10.not_taken.length, 6);
  assert.equal(record.dashboard_reading.ready, 0, "the seal makes no factor ready");
  assert.equal(record.dashboard_reading.sessions, 521);
});

test("the mailbox is clear, the three evidence filings carried bytes, and the not-taken list is explicit", () => {
  const mailbox = record.acceptance.mailbox;
  assert.equal(mailbox.pending, 0);
  assert.deepEqual(mailbox.errors, []);
  assert.equal(mailbox.total, 36);
  assert.equal(mailbox.worker.assignment_id, "usd-25f-collection-003");
  assert.deepEqual(mailbox.states, { accepted: 31, changes_requested: 3, acknowledged: 2 });
  for (const filing of mailbox.filings) {
    assert.match(filing.inbox.sha256, /^[0-9a-f]{64}$/);
    assert.ok(filing.reply && filing.reply.sha256, `${filing.submission_id} carries no reply`);
    assert.equal(filing.reply.path.endsWith(`${filing.submission_id}.json`), true);
  }
  assert.deepEqual(record.acceptance.closed_tasks, ["DQ-15", "DQ-16", "DQ-17", "DQ-18", "DQ-19", "DQ-20"]);
  // The execution-bindings record accepted with the seal, carried into the dashboard byte for byte.
  const bindings = record.acceptance.bindings_record;
  assert.equal(bindings.bytes, 64436);
  assert.equal(bindings.sha256, "0562ee59c904131603f64c11eac534fefaa51d1d014bb0bb678cb693eefd9354");
  assert.equal(bindings.carried_as, "data/usd-layer1-inputs/usd-25f-model-implementation-bindings-v1.json");
  assert.equal(fs.existsSync(path.join(ROOT, bindings.carried_as)), true);
  assert.equal(fs.statSync(path.join(ROOT, bindings.carried_as)).size, 64436);
  assert.deepEqual(record.acceptance.carried_into_v11.map((row) => row.inputs).flat().sort(),
    ["eurusd_h1_tape", "usdchf_d1_pct", "usdjpy_d1_pct", "usdjpy_h1_tape", "vix_lookback_prints"]);
  const notTaken = record.acceptance.not_taken.map((row) => row.what).join(" | ");
  assert.match(notTaken, /ice extension/);
  assert.match(notTaken, /qqq extension/);
  assert.match(notTaken, /XAU\/USD/);
  assert.match(notTaken, /Nasdaq-100/);
  assert.match(notTaken, /book-fields candidate/);
  const open = record.acceptance.open_after_acceptance.join(" | ");
  assert.match(open, /F17-OANDA-2/);
  assert.match(open, /E10/);
  assert.match(open, /F6/);
  assert.match(open, /GBP|G1/);
});

test("every source is named by path, byte count and sha256, and no bundle byte is copied into the record", () => {
  assert.ok(record.sources.length >= 10);
  for (const source of record.sources) {
    assert.match(source.sha256, /^[0-9a-f]{64}$/);
    assert.ok(Number.isInteger(source.bytes) && source.bytes > 0);
    assert.ok(source.path.startsWith("D:/trading-agent-data-gatherer/.local/"));
    assert.ok(source.role.length > 0);
  }
  assert.equal(JSON.stringify(record).includes('"records":['), false);
  assert.ok(fs.statSync(RECORD).size < 64 * 1024, "the record describes private evidence rather than copying it");
  assert.ok(record.not_claimed.length >= 5);
});

test(
  "a fresh build reproduces the committed record byte for byte where the gatherer evidence is on the machine",
  { skip: !fs.existsSync(GATHERER_SEAL) && "the private sealed dataset is not on this machine" },
  () => {
    const result = spawnSync(process.execPath, [BUILDER, "--check"], { cwd: ROOT, encoding: "utf8" });
    assert.equal(result.status, 0, `build --check failed: ${result.stdout}${result.stderr}`);
  }
);
