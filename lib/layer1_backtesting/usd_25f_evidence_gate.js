/**
 * The private input-only gate and delivery receipt for the USD 25-factor request.
 *
 * It rejects an observation that must not be accepted - an unapproved proxy, conflicting provenance, an absent
 * bundle, a late observation, changed bytes or an unverified clock - and links every accepted or rejected field to
 * the exact request, dataset and reader. A receipt built here is either an isolated test receipt or a private
 * research receipt: it is never a public publication, and it never publishes a score, call or model approval.
 *
 * `scripts/publish_engine_run.js` keeps its synthetic-only, fixtures-only restriction; this module does not widen
 * it. When no approved reader exists, the receipt records that blocker and the interface is exercised in isolation.
 *
 * Research only. Pure functions: no network, no filesystem write, no storage row.
 */
"use strict";

const crypto = require("node:crypto");
const {
  REQUEST_ID,
  REQUEST_VERSION,
  EXPECTED_RESEARCH,
  fingerprintOf,
  checkRequestBinding,
} = require("./usd_25f_request");

const GATE_SCHEMA = "usd-l1-25f-private-delivery-receipt-v1";
const TEST_RECEIPT = "isolated_test";
const PRIVATE_RECEIPT = "private_research";
const TEST_ONLY_STATUS = "test_only_not_real_delivery";
const PRIVATE_DELIVERY_STATUS = "private_research_delivery";

function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function norm(value) {
  return String(value === undefined || value === null ? "" : value).trim().toLowerCase();
}

function sameLink(a, b) {
  return norm(a) === norm(b);
}

/** Check the request's identity and fingerprint before an observation is gated against it. */
function requestCodesOf(request) {
  if (!request || typeof request !== "object") return ["REQUEST_ABSENT"];
  const codes = [];
  const binding = checkRequestBinding(request, {
    request_id: REQUEST_ID,
    version: REQUEST_VERSION,
    model_key: EXPECTED_RESEARCH.key,
    model_version: EXPECTED_RESEARCH.version,
  });
  codes.push(...binding.codes);
  if (request.request_sha256 !== fingerprintOf(request)) codes.push("REQUEST_FINGERPRINT_MISMATCH");
  return [...new Set(codes)];
}

/**
 * Gate one observation. `entry` carries what is being checked:
 *   factor_id, observation_id, session_date, cutoff_at_utc, available_at_utc,
 *   declared { source, instrument }, bundle { present, meta { source, instrument }, bytes_sha256, expected_sha256 },
 *   approval { approved, amendment }, dataset { version, set_sha256 } (observed, optional)
 */
function gateObservation({ request, dataset, reader, entry }) {
  const codes = [...requestCodesOf(request)];
  const declared = entry.declared || {};
  const bundle = entry.bundle || {};
  const approval = entry.approval || {};
  if (!reader || reader.approved !== true) codes.push("NO_APPROVED_READER");

  if (entry.dataset && dataset) {
    if (entry.dataset.version !== undefined && dataset.version !== undefined && entry.dataset.version !== dataset.version) {
      codes.push("DATASET_MISMATCH");
    }
    if (entry.dataset.set_sha256 && dataset.set_sha256 && !sameLink(entry.dataset.set_sha256, dataset.set_sha256)) {
      codes.push("DATASET_MISMATCH");
    }
  }

  if (bundle.present !== true) {
    codes.push("BUNDLE_ABSENT");
    if (bundle.sha256_matches === true) codes.push("VACUOUS_DIGEST_MATCH");
  } else {
    const meta = bundle.meta || {};
    if (
      (declared.source && meta.source && !sameLink(declared.source, meta.source)) ||
      (declared.instrument && meta.instrument && !sameLink(declared.instrument, meta.instrument))
    ) {
      codes.push("PROVENANCE_CONFLICT");
    }
    if (!bundle.bytes_sha256 || !bundle.expected_sha256) {
      codes.push("BYTES_UNVERIFIED");
    } else if (!sameLink(bundle.bytes_sha256, bundle.expected_sha256)) {
      codes.push("BYTES_CHANGED");
    }
  }

  if (approval.approved !== true) codes.push("UNAPPROVED_PROXY");
  if (
    approval.approved === true &&
    approval.amendment === null &&
    declared.instrument &&
    bundle.meta &&
    bundle.meta.instrument &&
    !sameLink(declared.instrument, bundle.meta.instrument)
  ) {
    codes.push("PROVENANCE_CONFLICT");
  }

  if (!entry.available_at_utc || !entry.cutoff_at_utc) {
    codes.push("CLOCK_UNVERIFIED");
  } else if (Date.parse(entry.available_at_utc) > Date.parse(entry.cutoff_at_utc)) {
    codes.push("LATE_OBSERVATION");
  }

  const unique = [...new Set(codes)];
  return {
    factor_id: entry.factor_id || null,
    observation_id: entry.observation_id || null,
    session_date: entry.session_date || null,
    accepted: unique.length === 0,
    codes: unique,
  };
}

function fingerprintReceipt(receipt) {
  const copy = JSON.parse(JSON.stringify(receipt));
  delete copy.receipt_sha256;
  return sha256(JSON.stringify(copy));
}

/**
 * Build a private receipt. A test receipt (`isolated_test`) records that the interface was exercised and never
 * claims a delivery; a private research receipt also stays unpublishable.
 */
function buildReceipt({
  request,
  dataset,
  reader,
  observations,
  receipt_kind = TEST_RECEIPT,
  decided_at_utc = "2026-12-20T00:00:00Z",
}) {
  const kind = receipt_kind === PRIVATE_RECEIPT ? PRIVATE_RECEIPT : TEST_RECEIPT;
  const results = (observations || []).map((entry) => gateObservation({ request, dataset, reader, entry }));
  const acceptedFields = results
    .filter((result) => result.accepted)
    .map((result) => ({
      factor_id: result.factor_id,
      observation_id: result.observation_id,
      session_date: result.session_date,
      accepted_in_isolation: kind === TEST_RECEIPT,
    }));
  const rejectedFields = results
    .filter((result) => !result.accepted)
    .map((result) => ({
      factor_id: result.factor_id,
      observation_id: result.observation_id,
      session_date: result.session_date,
      codes: result.codes,
    }));
  const blockers = [];
  if (!reader || reader.approved !== true) {
    blockers.push({
      code: "NO_APPROVED_READER",
      detail: "no approved reader exists for this delivery; the interface is exercised in isolation only",
    });
  }
  if (!dataset || !dataset.version || !dataset.set_sha256) {
    blockers.push({
      code: "DATASET_LINK_MISSING",
      detail: "the receipt must link to an exact dataset version and set digest",
    });
  }
  const requestState = requestCodesOf(request);
  const receipt = {
    schema_version: GATE_SCHEMA,
    receipt_kind: kind,
    real_delivery: kind === PRIVATE_RECEIPT,
    delivery_status:
      kind === TEST_RECEIPT ? TEST_ONLY_STATUS : rejectedFields.length ? "rejected" : PRIVATE_DELIVERY_STATUS,
    visibility: "private",
    publishable: false,
    public_publisher:
      "scripts/publish_engine_run.js synthetic-only, fixtures-only restriction intact; no research dataset is published",
    linked: {
      request: request
        ? {
            request_id: request.request_id || null,
            version: request.version === undefined ? null : request.version,
            request_sha256: request.request_sha256 || null,
          }
        : null,
      dataset: dataset ? { version: dataset.version, set_sha256: dataset.set_sha256 } : null,
      reader: reader
        ? { id: reader.id || null, version: reader.version || null, approved: reader.approved === true }
        : null,
    },
    request_problems: requestState,
    accepted_fields: acceptedFields,
    rejected_fields: rejectedFields,
    blockers,
    counts: { observations: results.length, accepted: acceptedFields.length, rejected: rejectedFields.length },
    decided_at_utc,
    what_this_is_not: [
      "not a public publication and not a score, call or model approval",
      "not a real delivery when receipt_kind is isolated_test",
      "not permission to relabel, substitute or approve a proxy",
    ],
  };
  receipt.receipt_sha256 = fingerprintReceipt(receipt);
  return receipt;
}

/** Judge a receipt before it is trusted: links, fingerprint, private visibility and test-vs-real separation. */
function assessReceipt(receipt) {
  const problems = [];
  if (!receipt || typeof receipt !== "object" || Array.isArray(receipt)) {
    return { ok: false, problems: ["the receipt is absent or is not an object"] };
  }
  const expect = (condition, message) => {
    if (!condition) problems.push(message);
  };
  expect(receipt.schema_version === GATE_SCHEMA, `schema_version is not ${GATE_SCHEMA}`);
  expect(receipt.receipt_sha256 === fingerprintReceipt(receipt), "the receipt digest does not reproduce");
  expect(receipt.visibility === "private", "the receipt is not private");
  expect(receipt.publishable === false, "the receipt claims public publication");
  const kind = receipt.receipt_kind;
  expect(
    kind === TEST_RECEIPT || kind === PRIVATE_RECEIPT,
    `receipt_kind ${JSON.stringify(kind)} is not isolated_test or private_research`
  );
  if (kind === TEST_RECEIPT) {
    expect(receipt.real_delivery === false, "an isolated test receipt claims real delivery");
    expect(
      receipt.delivery_status === TEST_ONLY_STATUS,
      `an isolated test receipt has delivery_status ${JSON.stringify(receipt.delivery_status)}`
    );
  }
  const linked = receipt.linked || {};
  const request = linked.request || {};
  const dataset = linked.dataset || {};
  const reader = linked.reader || {};
  expect(
    Boolean(request.request_id) && request.version !== null && Boolean(request.request_sha256),
    "the receipt does not link to an exact request"
  );
  expect(
    Boolean(dataset.version) && Boolean(dataset.set_sha256),
    "the receipt does not link to an exact dataset version and digest"
  );
  expect(Boolean(reader.id) && Boolean(reader.version), "the receipt does not link to an exact reader");
  const blockerCodes = (receipt.blockers || []).map((blocker) => blocker.code);
  if (blockerCodes.includes("NO_APPROVED_READER")) {
    expect((receipt.accepted_fields || []).length === 0, "accepted fields exist while no approved reader exists");
  }
  for (const field of receipt.accepted_fields || []) {
    expect(field.factor_id && field.observation_id, "an accepted field carries no factor or observation id");
  }
  for (const field of receipt.rejected_fields || []) {
    expect(Array.isArray(field.codes) && field.codes.length > 0, "a rejected field carries no rejection code");
  }
  expect(
    (receipt.counts || {}).accepted === (receipt.accepted_fields || []).length &&
      (receipt.counts || {}).rejected === (receipt.rejected_fields || []).length,
    "the receipt counts do not reconcile with its fields"
  );
  return { ok: problems.length === 0, problems };
}

module.exports = {
  GATE_SCHEMA,
  TEST_RECEIPT,
  PRIVATE_RECEIPT,
  TEST_ONLY_STATUS,
  PRIVATE_DELIVERY_STATUS,
  requestCodesOf,
  gateObservation,
  buildReceipt,
  assessReceipt,
  fingerprintReceipt,
};
