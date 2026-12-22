"use strict";

/**
 * The F17 quality ledger: built as code from the V2 validator's cells, one row per session per input, with the
 * four independent session-status fields. It reads evidence and writes nothing; the criticality gate is the
 * model's.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ledger = require("../lib/layer1_backtesting/usd_25f_quality_ledger");

const ROOT = path.join(__dirname, "..");
const status = JSON.parse(fs.readFileSync(path.join(ROOT, "data/usd-layer1-backtester/input-status-v1.json"), "utf8"));

test("the ledger carries one row per session and input with the four independent status fields", () => {
  const summary = ledger.ledgerSummary(status);

  assert.equal(summary.schema_version, "usd-l1-25f-quality-ledger-v1");
  assert.equal(summary.sessions, 521);
  assert.equal(summary.rows.length, 521);
  assert.deepEqual(summary.inputs, ["vix", "front", "spread", "real", "broad", "ice", "gold", "qqq", "calendar"]);
  assert.equal(summary.rows[0].inputs.length, 9);

  const completeness = summary.completeness;
  assert.equal(completeness.COMPLETE + completeness.PARTIAL + completeness.MISSING, 521);
  assert.equal(completeness.COMPLETE, 0, "the calendar is absent on every morning, so no morning is complete");
  const verification = summary.verification;
  assert.equal(verification.VERIFIED, status.totals.ready);
  assert.equal(
    verification.PARTIALLY_VERIFIED + verification.UNVERIFIED + verification.VERIFIED,
    521,
    "every morning carries exactly one verification state"
  );

  const codes = Object.fromEntries(summary.blocked_reason_codes.map((row) => [row.code, row.cells]));
  assert.equal(codes.missing_value, status.codes.find((row) => row.code === "missing_value").cells);
  assert.equal(codes.stale_or_unproven, status.codes.find((row) => row.code === "stale_or_unproven").cells);
  assert.equal(summary.model_criticality, null);
  assert.match(summary.fields_are_independent, /all 36 combinations valid/);

  const first = summary.rows[0];
  assert.equal(first.date, "2024-12-02");
  assert.equal(first.status_fields.decision_status, null, "decision status is the model's field");
  assert.equal(first.status_fields.label_availability, null, "label availability is the outcome record's field");
  const calendar = first.inputs.find((row) => row.input === "calendar");
  assert.equal(calendar.present, false);
  assert.equal(calendar.eligible, false);
  assert.equal(calendar.reason_code, "missing_value");
  assert.equal(calendar.clock_state, "absent");
  assert.equal(calendar.identity_state, null);

  for (const row of summary.rows) {
    for (const input of row.inputs) {
      if (input.age_seconds !== null) assert.ok(Number.isInteger(input.age_seconds), "age is whole seconds");
      assert.ok(["complete", "incomplete", "missing"].includes(input.completeness_state));
      if (input.present && input.eligible) assert.equal(input.completeness_state, "complete");
    }
  }
});
