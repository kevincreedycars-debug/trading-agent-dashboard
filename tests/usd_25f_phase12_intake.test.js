"use strict";

/**
 * The Phase 12 intake: the gap ledger at sealed dataset v10 accepted, and the final implementation requirements
 * incorporated, including the eight MD answers the owner accepted on 2026-12-26.
 *
 * The records' own checks are read everywhere. The reproduction cases need the gatherer's private filing on the
 * machine and skip otherwise. Nothing here approves a rule, collects a value or starts a worker.
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { spawnSync } = require("node:child_process");

const intake = require("../lib/layer1_backtesting/usd_25f_phase12_intake");

const ROOT = path.join(__dirname, "..");
const GAP_RECORD = path.join(ROOT, "data/usd-layer1-inputs/usd-25f-phase12-gap-ledger-v1.json");
const REQ_RECORD = path.join(ROOT, "data/usd-layer1-inputs/usd-25f-implementation-requirements-v1.json");
const EXEC_RECORD = path.join(ROOT, "data/usd-layer1-inputs/usd-25f-intended-executable-v1.json");
const BUILDER = path.join(ROOT, "scripts/build_usd_25f_phase12_intake.js");

const gapRecord = JSON.parse(fs.readFileSync(GAP_RECORD, "utf8"));
const reqRecord = JSON.parse(fs.readFileSync(REQ_RECORD, "utf8"));
const execRecord = JSON.parse(fs.readFileSync(EXEC_RECORD, "utf8"));

test("the accepted gap ledger satisfies its ten checks", () => {
  assert.equal(gapRecord.schema_version, "usd-l1-usd-25f-phase12-gap-ledger-v1");
  assert.equal(gapRecord.ok, true);
  assert.equal(gapRecord.checks.length, 10);
  for (const check of gapRecord.checks) assert.equal(check.holds, true, `${check.id}: ${check.detail}`);
  assert.equal(gapRecord.summary.inputs, 9);
  assert.equal(gapRecord.summary.sessions, 521);
  assert.equal(gapRecord.summary.records_present, 4554);
  assert.equal(gapRecord.summary.records_absent, 135);
  assert.deepEqual(gapRecord.summary.absent_by_input, { ice: 44, gold: 7, qqq: 35, calendar: 49 });
  assert.equal(gapRecord.summary.stale_by_input.spread, 20);
  assert.equal(gapRecord.summary.stale_by_input.broad, 115);
  assert.equal(gapRecord.summary.calendar.verified, 472);
  assert.equal(gapRecord.summary.calendar.unknown, 49);
  assert.equal(gapRecord.summary.factors.total, 25);
  assert.equal(gapRecord.summary.factors.collection_open, 11);
  assert.deepEqual(gapRecord.summary.factors.open_factor_ids, [
    "F1",
    "F3",
    "F5",
    "F6",
    "F7",
    "F10",
    "F19",
    "F22",
    "F23",
    "F24",
    "F25"
  ]);
  for (const row of gapRecord.summary.factors.open) assert.ok(row.next_action.length > 20, `${row.factor_id} names a next action`);
  assert.equal(gapRecord.summary.eligibility_reconciliation_with_v10_connection.length, 9);
  for (const row of gapRecord.summary.eligibility_reconciliation_with_v10_connection) assert.equal(row.agrees, true, row.input);
  assert.equal(gapRecord.ledger.schema_version, "usd-25f-phase12-gap-ledger-v1");
  assert.equal(gapRecord.summary.records_present, 4554);
});

test("the incorporated implementation requirements satisfy their twelve checks", () => {
  assert.equal(reqRecord.schema_version, "usd-l1-usd-25f-implementation-requirements-v1");
  assert.equal(reqRecord.ok, true);
  assert.equal(reqRecord.checks.length, 13);
  for (const check of reqRecord.checks) assert.equal(check.holds, true, `${check.id}: ${check.detail}`);
  assert.equal(reqRecord.parts.length, 5);
  assert.equal(
    reqRecord.total_bytes,
    reqRecord.parts.reduce((sum, part) => sum + part.bytes, 0),
    "the manifest total equals the bytes of the five parts it lists"
  );
  assert.equal(reqRecord.filing_receipt.all_parts_byte_identical_in_inbox, true);
  assert.equal(reqRecord.filing_receipt.parts.length, 5);
  assert.equal(reqRecord.model.key, "usd_candidate_25f_v1");
  assert.equal(reqRecord.model.families.length, 6);
  assert.equal(reqRecord.model.families.reduce((sum, family) => sum + family.signals.length, 0), 12);
  assert.equal(reqRecord.model.bands.length, 5);
  assert.equal(reqRecord.model.caps.length, 2);
  assert.equal(reqRecord.model.safeguards.length, 21);
  assert.equal(reqRecord.model.eligibility.min_usable_signals, 6);
  assert.equal(reqRecord.model.eligibility.min_usable_families, 4);
  assert.equal(reqRecord.field_vocabulary.declared_in_the_book, 23);
  assert.equal(reqRecord.field_vocabulary.total_after_md_2, 24);
  assert.ok(reqRecord.field_vocabulary.rows.some((row) => row.id === "fx_usdjpy_momentum_1s_pct"));
  assert.equal(reqRecord.factors.length, 25);
  assert.equal(reqRecord.factors.filter((row) => row.factor_ready).length, 0);
  assert.equal(reqRecord.factors.filter((row) => row.approved).length, 0);
  assert.equal(reqRecord.reconciliations.length, 12);
  assert.equal(reqRecord.escalations.length, 11);
  assert.equal(reqRecord.series.count, 17);
  assert.equal(reqRecord.series.ids.length, 18);
  assert.equal(reqRecord.closing.counts.approved_model_mappings, 0);
  assert.equal(reqRecord.closing.counts.approved_definitions, 0);
});

test("the eight MD answers are the owner's accepted options and the executable is bound to them", () => {
  const expected = {
    "MD-1": "rulebook_sign_only_for_changes",
    "MD-2": "eurusd_usdjpy_1s",
    "MD-3": "required_leg",
    "MD-4": "declare_windowed_transform",
    "MD-5": "declare_in_versioned_rulebook",
    "MD-6": "vintage_ship_capped",
    "MD-7": "recorded_for_v1",
    "MD-8": "book_23_fields_headline"
  };
  assert.equal(reqRecord.decisions_accepted.length, 8);
  for (const [id, option] of Object.entries(expected)) {
    const row = reqRecord.decisions_accepted.find((entry) => entry.id === id);
    assert.ok(row, `${id} is carried`);
    assert.equal(row.accepted_option, option, `${id} accepted option`);
    assert.equal(row.accepted_is_recommended, true, `${id} was accepted as recommended`);
    assert.equal(row.source_status, "open", `${id} still reads open in the source row`);
    assert.ok(row.record_text.length > 40, `${id} carries its record text`);
  }
  const binding = execRecord.model.md_binding;
  assert.equal(Object.keys(binding).length, 8);
  for (const [id, option] of Object.entries(expected)) {
    const key = id.replace("-", "_");
    assert.equal(binding[key], option, `the executable binds ${id} to ${option}`);
  }
});

test(
  "the two Phase 12 records reproduce from a fresh build",
  { skip: !fs.existsSync(intake.DOC.gapLedger) && "the gatherer's Phase 12 filings are not on this machine" },
  () => {
    const run = spawnSync(process.execPath, [BUILDER, "--check"], { cwd: ROOT, encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    const built = require("../scripts/build_usd_25f_phase12_intake").buildDocuments();
    assert.deepEqual(built.gapLedger, gapRecord);
    assert.deepEqual(built.requirements, reqRecord);
  }
);

