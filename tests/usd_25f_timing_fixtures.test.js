"use strict";

/**
 * G16 named timing fixtures. Isolated fixtures only: no H1 rerun, no market value, no delivery receipt.
 * The gate fixtures reuse the private gate with an explicitly labelled test reader; the event fixtures are
 * pure classifications so that unchanged, closed, verified-empty and missing-forecast stay distinct.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  SCHEMA_VERSION,
  TIMING_FIXTURES,
  evaluateTimingFixture,
  assessTimingFixtures,
} = require("../lib/layer1_backtesting/usd_25f_timing_fixtures");
const { buildReceipt, assessReceipt } = require("../lib/layer1_backtesting/usd_25f_evidence_gate");

const ROOT = path.join(__dirname, "..");
const REQUEST = JSON.parse(fs.readFileSync(path.join(ROOT, "data/usd-layer1-inputs/usd-25f-collection-request-v1.json"), "utf8"));
const DATASET = {
  version: REQUEST.delivered_dataset.private_delivery.version,
  set_sha256: REQUEST.delivered_dataset.private_delivery.set_sha256,
};

test("the named G16 fixtures cover clock changes, revisions, closed bars, closures and missing forecasts", () => {
  assert.equal(SCHEMA_VERSION, "usd-l1-25f-timing-fixtures-v1");
  const ids = TIMING_FIXTURES.map((fixture) => fixture.id);
  for (const required of [
    "late_revision_after_cutoff",
    "unclosed_bar_at_cutoff",
    "dst_spring_forward_in_time",
    "dst_spring_forward_late",
    "dst_fall_back_in_time",
    "dst_fall_back_late",
    "unchanged_release",
    "venue_closure_no_0500_bar",
    "verified_empty_schedule",
    "missing_forecast",
    "unverified_schedule",
    "unapproved_proxy_qqq",
    "changed_bytes",
    "absent_bundle_vacuous_digest",
  ]) {
    assert.ok(ids.includes(required), `${required} is missing`);
  }
  const results = TIMING_FIXTURES.map((fixture) => evaluateTimingFixture(fixture, { request: REQUEST, dataset: DATASET }));
  const assessment = assessTimingFixtures(results);
  assert.equal(assessment.ok, true, assessment.problems.join("; "));
  assert.equal(results.length, TIMING_FIXTURES.length);

  const byId = Object.fromEntries(results.map((result) => [result.fixture_id, result]));
  // London DST: 05:00 Europe/London is 04:00Z in BST and 05:00Z in GMT.
  assert.equal(byId.dst_spring_forward_in_time.accepted, true);
  assert.deepEqual(byId.dst_spring_forward_late.actual_codes, ["LATE_OBSERVATION"]);
  assert.equal(byId.dst_fall_back_in_time.accepted, true);
  assert.deepEqual(byId.dst_fall_back_late.actual_codes, ["LATE_OBSERVATION"]);
  assert.equal(byId.unchanged_release.classification, "unchanged_release");
  assert.equal(byId.unchanged_release.counted, false);
  assert.deepEqual(byId.venue_closure_no_0500_bar.actual_codes, ["MARKET_CLOSURE_NO_OBSERVATION"]);
  assert.deepEqual(byId.verified_empty_schedule.actual_codes, ["VERIFIED_EMPTY_SCHEDULE"]);
  assert.deepEqual(byId.missing_forecast.actual_codes, ["MISSING_FORECAST"]);
  assert.deepEqual(byId.unverified_schedule.actual_codes, ["NO_CAPTURE"]);
  assert.notDeepEqual(byId.verified_empty_schedule.actual_codes, byId.unverified_schedule.actual_codes);
  assert.equal(byId.unapproved_proxy_qqq.accepted, false);
  assert.equal(byId.changed_bytes.accepted, false);
});

test("a receipt built from these fixtures still reports NO_APPROVED_READER and stays a test receipt", () => {
  const receipt = buildReceipt({
    request: REQUEST,
    dataset: DATASET,
    reader: { id: "unapproved-fixture-reader", version: "0.0.0-fixture", approved: false },
    observations: [{ factor_id: "F1", observation_id: "input:vix", session_date: "2024-12-02" }],
    receipt_kind: "isolated_test",
  });
  const assessment = assessReceipt(receipt);
  assert.equal(assessment.ok, true, assessment.problems.join("; "));
  assert.ok(receipt.blockers.some((blocker) => blocker.code === "NO_APPROVED_READER"));
  assert.equal(receipt.accepted_fields.length, 0);
  assert.equal(receipt.publishable, false);
  assert.equal(receipt.real_delivery, false);
});
