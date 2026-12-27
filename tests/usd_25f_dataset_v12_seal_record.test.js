"use strict";

/**
 * Dataset version 12: the committed record of the coordinator's seal over the nine declared H1 inputs and six
 * extension packages, the mailbox acceptances it rests on, and the two legs it binds - the gold leg carried from
 * version 11 and the OANDA NAS100_USD broker CFD tape the owner ruling of 2026-12-27 names for nasdaq100_price and
 * nasdaq100_d5_pct. The dataset itself stays private in the gatherer checkout, so the build-time check runs only
 * where that evidence is on the machine; the record's own invariants are checked everywhere.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const RECORD = path.join(ROOT, "data/usd-layer1-inputs/usd-25f-dataset-v12-seal-record-v1.json");
const BUILDER = path.join(ROOT, "scripts/build_usd_25f_dataset_v12_seal_record.js");
const GATHERER_SEAL = "D:/trading-agent-data-gatherer/.local/usd25f/dataset/h1.v12.seal.json";
const record = JSON.parse(fs.readFileSync(RECORD, "utf8"));

test("the record names dataset version 12 as sealed over nine declared inputs plus six extension packages", () => {
  assert.equal(record.schema_version, "usd-l1-usd-25f-dataset-v12-seal-record-v1");
  assert.equal(record.research_only, true);
  assert.equal(record.dataset.version, 12);
  assert.equal(record.dataset.seal_id, "h1-v12");
  assert.equal(record.dataset.readback_result, "REPRODUCES");
  assert.equal(record.dataset.inputs_declared, 9);
  assert.equal(record.dataset.inputs_present, 9);
  assert.deepEqual(record.dataset.inputs_absent, []);
  assert.equal(record.dataset.input_sessions_total, 4582);
  assert.equal(record.dataset.packages.length, 15);
  assert.equal(record.dataset.extension_packages.count, 6);
  assert.deepEqual(record.dataset.extension_packages.inputs,
    ["eurusd_h1_tape", "usdjpy_h1_tape", "usdjpy_d1_pct", "usdchf_d1_pct", "vix_lookback_prints", "nasdaq100_cfd"]);
  assert.equal(record.dataset.inputs_reproducing, 15);
  assert.equal(record.dataset.seal_sha256, "4b07ff268498e8daa138c681ccd891bea2e88d701204a250792810883fdea4df");
  assert.equal(record.dataset.based_on_v11.seal_sha256,
    "b9200bdfbb968ad7b16bedb23f6def53459eb67cc51bfa6388af64d0b7919bcb");
  assert.equal(record.dataset.based_on_v11.set_sha256,
    "50eebff65cf03c7d3023262b44fbebf8549e7ec86d26e059b83297bdb496a384");
  assert.equal(record.dataset.based_on_v11.unchanged, true);
  assert.equal(record.dataset.based_on_v11.re_sealed, false);
  assert.equal(record.dataset.based_on_v11.record, "data/usd-layer1-inputs/usd-25f-dataset-v11-seal-record-v1.json");
  assert.deepEqual(record.dataset.changes_from_v11.added, ["nasdaq100_cfd"]);
  assert.deepEqual(record.dataset.changes_from_v11.rebuilt, ["calendar"]);
  assert.equal(record.dataset.changes_from_v11.unchanged.length, 13);
  assert.equal(record.dataset.changes_from_v11.not_taken.length, 6);
  assert.equal(record.dashboard_reading.ready, 0, "the seal makes no factor ready");
  assert.equal(record.dashboard_reading.sessions, 521);
});

test("the two legs are bound by name: gold carried from version 11 and the broker CFD tape for the equity fields", () => {
  const equity = record.labelled_bindings.equity;
  assert.equal(equity.input, "nasdaq100_cfd");
  assert.deepEqual(equity.fields, ["nasdaq100_price", "nasdaq100_d5_pct"]);
  assert.equal(equity.instrument, "NAS100_USD contract for difference on the Nasdaq-100");
  assert.equal(equity.provider, "OANDA Corporation");
  assert.equal(equity.is_official_benchmark, false);
  assert.equal(equity.row, "live.f10-equity-versus-usd");
  assert.equal(equity.source_kind, "oanda_broker_cfd_tape_nas100usd");
  assert.match(equity.identity, /not the Nasdaq-100 Index \(NDX\) level/);
  assert.match(equity.declaration, /2026-12-27/);
  const gold = record.labelled_bindings.gold;
  assert.equal(gold.input, "gold");
  assert.equal(gold.is_official_benchmark, false);
  assert.equal(gold.source_kind, "oanda_broker_spot_tape_xauusd");
  assert.equal(gold.blocker, "BLK-20-1");
  assert.equal(equity.blocker, "BLK-20-2");
});

test("the sealed packages carry the counts the seal names, the new CFD bundle among them", () => {
  const byInput = Object.fromEntries(record.dataset.packages.map((row) => [row.input, row]));
  for (const input of ["vix", "front", "spread", "real", "broad"]) assert.equal(byInput[input].sessions_in_window, 521, input);
  assert.equal(byInput.ice.sessions_in_window, 477);
  assert.equal(byInput.gold.sessions_in_window, 514);
  assert.equal(byInput.qqq.sessions_in_window, 486);
  assert.equal(byInput.calendar.records, 500);
  assert.equal(byInput.calendar.sessions_in_window, 500);
  assert.equal(byInput.nasdaq100_cfd.records, 521);
  assert.equal(byInput.nasdaq100_cfd.sessions_in_window, 521);
  const nasdaq = record.dataset.extension_packages.rows.find((row) => row.input === "nasdaq100_cfd");
  assert.equal(nasdaq.source_kind, "oanda_broker_cfd_tape_nas100usd");
  assert.equal(nasdaq.is_official_benchmark, false);
  assert.deepEqual(nasdaq.fields.map((row) => [row.field, row.present]), [["nasdaq100_price", 510], ["nasdaq100_d5_pct", 501]]);
  assert.equal(nasdaq.tape.sha256, "a6f8f023325c23fbaee3d8a29b479978bfd07b9fbc44f55ad6a097fe8d91fbce");
  assert.equal(nasdaq.reads_back_against_the_phase_20_pack.price.exact, 510);
  assert.equal(nasdaq.reads_back_against_the_phase_20_pack.d5.within_half_udp, 501);
  for (const row of record.dataset.packages) {
    assert.ok(row.bundle.startsWith("D:/trading-agent-data-gatherer/.local/usd25f/dataset/h1-v12/"), `${row.input} is not named in the v12 directory`);
    assert.match(row.sha256, /^[0-9a-f]{64}$/);
    assert.ok(Number.isInteger(row.bytes) && row.bytes > 0);
  }
});

test("the mailbox is clear and the phase 20 filing is the one that carried bytes into version 12", () => {
  const mailbox = record.acceptance.mailbox;
  assert.equal(mailbox.pending, 0);
  assert.deepEqual(mailbox.errors, []);
  assert.equal(mailbox.total, 37);
  assert.equal(mailbox.worker.assignment_id, "usd-25f-collection-003");
  assert.deepEqual(mailbox.states, { accepted: 32, changes_requested: 3, acknowledged: 2 });
  for (const filing of mailbox.filings) {
    assert.match(filing.inbox.sha256, /^[0-9a-f]{64}$/);
    assert.ok(filing.reply && filing.reply.sha256, `${filing.submission_id} carries no reply`);
    assert.equal(filing.reply.path.endsWith(`${filing.submission_id}.json`), true);
  }
  const carried = mailbox.filings.filter((filing) => filing.carried_into_v12.length);
  assert.equal(carried.length, 1);
  assert.equal(carried[0].submission_id, "usd-25f-collection-003-phase20-broker-fields-rebuild-20261227");
  assert.deepEqual(carried[0].carried_into_v12, ["nasdaq100_cfd", "gold", "calendar"]);
  assert.equal(carried[0].decision, "accepted");
  assert.deepEqual(record.acceptance.blockers_recorded.map((row) => row.blocker),
    ["BLK-20-1", "BLK-20-2", "BLK-20-3", "BLK-20-4", "BLK-20-5"]);
  const open = record.acceptance.open_after_acceptance.join(" | ");
  assert.match(open, /BLK-20-1/);
  assert.match(open, /BLK-20-2/);
  assert.match(open, /F17-OANDA-2/);
  assert.match(open, /DXY-1/);
});

test("every source is named by path, byte count and sha256, and no bundle byte is copied into the record", () => {
  assert.ok(record.sources.length >= 9);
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
