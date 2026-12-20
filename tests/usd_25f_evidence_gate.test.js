"use strict";

/**
 * The private input-only gate and receipt for the USD 25-factor request.
 *
 * These tests use isolated fixtures only: no H1 rerun, no score, no call and no raw market value. They pin the five
 * refusals (unapproved proxy, conflicting provenance, absent bundle, late observation, changed bytes), the
 * private receipt linked to an exact request, dataset and reader, the distinction between a test receipt and a
 * real delivery, the no-approved-reader blocker, and the untouched synthetic-only public publisher.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  GATE_SCHEMA,
  TEST_ONLY_STATUS,
  PRIVATE_DELIVERY_STATUS,
  gateObservation,
  buildReceipt,
  assessReceipt,
  fingerprintReceipt,
} = require("../lib/layer1_backtesting/usd_25f_evidence_gate");
const { buildRequest, fingerprintOf } = require("../lib/layer1_backtesting/usd_25f_request");
const { inputs } = require("../scripts/build_usd_25f_request");

const ROOT = path.join(__dirname, "..");
const REQUEST = buildRequest(inputs());
const DATASET = {
  version: REQUEST.delivered_dataset.private_delivery.version,
  set_sha256: REQUEST.delivered_dataset.private_delivery.set_sha256,
};
const TEST_READER = { id: "isolated-test-reader", version: "0.0.0-test", approved: true };
const clone = (value) => JSON.parse(JSON.stringify(value));
const refresh = (receipt) => {
  receipt.receipt_sha256 = fingerprintReceipt(receipt);
  return receipt;
};
const BASE = {
  factor_id: "F1",
  observation_id: "input:vix",
  session_date: "2024-12-02",
  cutoff_at_utc: "2024-12-02T05:00:00Z",
  available_at_utc: "2024-11-29T21:00:00Z",
  declared: { source: "Cboe", instrument: "VIX spot close" },
  bundle: {
    present: true,
    meta: { source: "Cboe", instrument: "VIX spot close" },
    bytes_sha256: "b".repeat(64),
    expected_sha256: "b".repeat(64),
  },
  approval: { approved: true, amendment: { id: "test-amendment", status: "accepted" } },
};

test("a valid observation is accepted in isolation, and each refusal carries its own code", () => {
  const ok = gateObservation({ request: REQUEST, dataset: DATASET, reader: TEST_READER, entry: BASE });
  assert.deepEqual(ok.codes, []);
  assert.equal(ok.accepted, true);

  const qqq = {
    ...clone(BASE),
    factor_id: "F10",
    observation_id: "input:qqq",
    declared: { source: "OANDA", instrument: "NAS100 one-hour quote" },
    bundle: {
      present: true,
      meta: { source: "Nasdaq", instrument: "QQQ official close" },
      bytes_sha256: "c".repeat(64),
      expected_sha256: "c".repeat(64),
    },
    approval: { approved: false, amendment: null },
  };
  const proxy = gateObservation({ request: REQUEST, dataset: DATASET, reader: TEST_READER, entry: qqq });
  assert.equal(proxy.accepted, false);
  assert.ok(proxy.codes.includes("UNAPPROVED_PROXY"));
  assert.ok(proxy.codes.includes("PROVENANCE_CONFLICT"));

  const absent = gateObservation({
    request: REQUEST,
    dataset: DATASET,
    reader: TEST_READER,
    entry: {
      ...clone(BASE),
      factor_id: "F23",
      observation_id: "input:calendar",
      bundle: { present: false, meta: {}, bytes_sha256: null, expected_sha256: null, sha256_matches: true },
    },
  });
  assert.equal(absent.accepted, false);
  assert.ok(absent.codes.includes("BUNDLE_ABSENT"));
  assert.ok(absent.codes.includes("VACUOUS_DIGEST_MATCH"));

  const late = gateObservation({
    request: REQUEST,
    dataset: DATASET,
    reader: TEST_READER,
    entry: { ...clone(BASE), available_at_utc: "2024-12-02T05:00:01Z" },
  });
  assert.equal(late.accepted, false);
  assert.deepEqual(late.codes, ["LATE_OBSERVATION"]);

  const changed = gateObservation({
    request: REQUEST,
    dataset: DATASET,
    reader: TEST_READER,
    entry: { ...clone(BASE), bundle: { ...clone(BASE.bundle), bytes_sha256: "d".repeat(64) } },
  });
  assert.equal(changed.accepted, false);
  assert.deepEqual(changed.codes, ["BYTES_CHANGED"]);

  const unverifiedClock = gateObservation({
    request: REQUEST,
    dataset: DATASET,
    reader: TEST_READER,
    entry: { ...clone(BASE), available_at_utc: null },
  });
  assert.equal(unverifiedClock.accepted, false);
  assert.ok(unverifiedClock.codes.includes("CLOCK_UNVERIFIED"));
});

test("a private receipt links the exact request, dataset and reader and keeps test and delivery apart", () => {
  const qqq = {
    ...clone(BASE),
    factor_id: "F10",
    observation_id: "input:qqq",
    declared: { source: "OANDA", instrument: "NAS100 one-hour quote" },
    bundle: {
      present: true,
      meta: { source: "Nasdaq", instrument: "QQQ official close" },
      bytes_sha256: "c".repeat(64),
      expected_sha256: "c".repeat(64),
    },
    approval: { approved: false, amendment: null },
  };
  const calendar = {
    ...clone(BASE),
    factor_id: "F23",
    observation_id: "input:calendar",
    bundle: { present: false, meta: {}, bytes_sha256: null, expected_sha256: null, sha256_matches: true },
  };
  const receipt = buildReceipt({
    request: REQUEST,
    dataset: DATASET,
    reader: TEST_READER,
    observations: [BASE, qqq, calendar],
    receipt_kind: "isolated_test",
  });
  assert.equal(receipt.schema_version, GATE_SCHEMA);
  assert.equal(receipt.receipt_kind, "isolated_test");
  assert.equal(receipt.real_delivery, false);
  assert.equal(receipt.delivery_status, TEST_ONLY_STATUS);
  assert.equal(receipt.visibility, "private");
  assert.equal(receipt.publishable, false);
  assert.equal(receipt.linked.request.request_sha256, REQUEST.request_sha256);
  assert.equal(receipt.linked.dataset.set_sha256, DATASET.set_sha256);
  assert.equal(receipt.linked.reader.id, TEST_READER.id);
  assert.deepEqual(receipt.accepted_fields.map((field) => field.factor_id), ["F1"]);
  assert.deepEqual(receipt.rejected_fields.map((field) => field.factor_id), ["F10", "F23"]);
  assert.ok(receipt.rejected_fields.find((field) => field.factor_id === "F10").codes.includes("UNAPPROVED_PROXY"));
  assert.deepEqual(receipt.request_problems, []);
  const assessment = assessReceipt(receipt);
  assert.equal(assessment.ok, true, assessment.problems.join("; "));

  // A private research receipt is still private and unpublishable, and is named differently from a test receipt.
  const real = buildReceipt({
    request: REQUEST,
    dataset: DATASET,
    reader: TEST_READER,
    observations: [BASE],
    receipt_kind: "private_research",
  });
  assert.equal(real.real_delivery, true);
  assert.equal(real.delivery_status, PRIVATE_DELIVERY_STATUS);
  assert.equal(real.publishable, false);
  assert.equal(assessReceipt(real).ok, true);
});

test("no approved reader is reported as a blocker and no field is accepted", () => {
  const receipt = buildReceipt({
    request: REQUEST,
    dataset: DATASET,
    reader: { id: "unapproved-reader", version: "0.0.0-test", approved: false },
    observations: [BASE],
    receipt_kind: "isolated_test",
  });
  assert.ok(receipt.blockers.some((blocker) => blocker.code === "NO_APPROVED_READER"));
  assert.equal(receipt.accepted_fields.length, 0);
  assert.equal(receipt.rejected_fields.length, 1);
  assert.ok(receipt.rejected_fields[0].codes.includes("NO_APPROVED_READER"));
  assert.equal(receipt.delivery_status, TEST_ONLY_STATUS);
  assert.equal(assessReceipt(receipt).ok, true);
});

test("a test receipt cannot be relabelled as real delivery, made public, or unlinked", () => {
  const receipt = buildReceipt({
    request: REQUEST,
    dataset: DATASET,
    reader: TEST_READER,
    observations: [BASE],
    receipt_kind: "isolated_test",
  });
  const relabelled = clone(receipt);
  relabelled.real_delivery = true;
  relabelled.delivery_status = PRIVATE_DELIVERY_STATUS;
  refresh(relabelled);
  const relabelProblems = assessReceipt(relabelled).problems.join("; ");
  assert.match(relabelProblems, /claims real delivery/);
  assert.match(relabelProblems, /delivery_status/);

  const publicClaim = clone(receipt);
  publicClaim.publishable = true;
  refresh(publicClaim);
  assert.match(assessReceipt(publicClaim).problems.join("; "), /claims public publication/);

  const unlinked = clone(receipt);
  unlinked.linked.request.request_sha256 = null;
  refresh(unlinked);
  assert.match(assessReceipt(unlinked).problems.join("; "), /does not link to an exact request/);

  const noReader = clone(receipt);
  noReader.linked.reader.id = null;
  refresh(noReader);
  assert.match(assessReceipt(noReader).problems.join("; "), /does not link to an exact reader/);

  const tampered = clone(receipt);
  tampered.accepted_fields.push({ factor_id: "F2", observation_id: "input:front", session_date: "2024-12-02" });
  assert.match(assessReceipt(tampered).problems.join("; "), /digest does not reproduce/);

  const wrongVersion = clone(REQUEST);
  wrongVersion.version = 2;
  wrongVersion.request_sha256 = fingerprintOf(wrongVersion);
  const wrong = gateObservation({ request: wrongVersion, dataset: DATASET, reader: TEST_READER, entry: BASE });
  assert.equal(wrong.accepted, false);
  assert.ok(wrong.codes.includes("WRONG_REQUEST_VERSION"));
  const wrongReceipt = buildReceipt({
    request: wrongVersion,
    dataset: DATASET,
    reader: TEST_READER,
    observations: [BASE],
    receipt_kind: "isolated_test",
  });
  assert.ok(wrongReceipt.request_problems.includes("WRONG_REQUEST_VERSION"));
  assert.equal(wrongReceipt.accepted_fields.length, 0);
});

test("the public synthetic-only publisher is left intact", () => {
  const publisher = fs.readFileSync(path.join(ROOT, "scripts/publish_engine_run.js"), "utf8");
  assert.match(publisher, /ELIGIBLE_DATASET_DIR = "backtester\/fixtures"/);
  assert.match(publisher, /dataset_not_a_committed_fixture/);
  assert.match(publisher, /not_synthetic/);
  assert.match(publisher, /a research record - licensed data, a real tape, any dataset outside the fixtures - is refused/);
});
