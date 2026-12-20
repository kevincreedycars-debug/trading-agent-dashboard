"use strict";

/**
 * G8/G9 trace: each of the ten unmapped factors is joined to the existing adjudication passages, with no
 * rule approved, no PA-1 signed and no draft promoted. The committed trace must reproduce from its sources.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { buildDocument, OUT_PATH } = require("../scripts/build_usd_25f_adjudication_trace");

const ROOT = path.join(__dirname, "..");

test("the trace covers exactly the ten unmapped factors and no approved mapping is invented", () => {
  const trace = buildDocument();
  const request = JSON.parse(fs.readFileSync(path.join(ROOT, "data/usd-layer1-inputs/usd-25f-collection-request-v1.json"), "utf8"));
  const unmapped = request.factors.filter((factor) => factor.unmapped).map((factor) => factor.factor_id).sort();
  assert.deepEqual(trace.unmapped_factors.map((row) => row.factor_id).sort(), unmapped);
  assert.equal(trace.unmapped_factors.length, 10);
  assert.equal(trace.count.with_approved_mapping, 0);
  assert.equal(trace.count.internal_rule + trace.count.missing_source_data + trace.count.mixed, 10);
  assert.equal(trace.request.request_sha256, request.request_sha256);
  assert.equal(trace.request.request_sha256, "4e2239783e8f0ca187d138a1d8440ff802b80fec1ba0538f10934345046c3f9f");
  assert.equal(trace.authority, "trace_only_no_rule_approved_no_pa1_signed");
  for (const row of trace.unmapped_factors) {
    assert.equal(row.approved_mapping, null, `${row.factor_id} must not have an approved mapping`);
    assert.equal(row.final_adjudication.approved, false);
    assert.equal(row.rulebook_v1.approved, false);
    assert.equal(row.rulebook_v2_draft.engine_consumable, false);
    assert.match(row.final_adjudication.registered_sha256, /^[a-f0-9]{64}$/);
    assert.ok(row.final_adjudication.line > 0);
    assert.ok(row.requirement_resolution.line > 0);
    assert.ok(row.later_passages.length > 0);
    assert.ok(row.remaining_ambiguity.length > 20);
    assert.ok(row.smallest_decision.length > 20);
    assert.ok(row.owner.length > 0);
  }
  for (const [file, sha] of Object.entries(trace.source_hashes)) {
    assert.match(sha, /^[a-f0-9]{64}$/, `${file} needs a 64-character digest`);
  }
});

test("the trace records the relevant adjudication passages, internal rules and missing sources", () => {
  const trace = buildDocument();
  const byId = Object.fromEntries(trace.unmapped_factors.map((row) => [row.factor_id, row]));
  assert.equal(byId.F21.final_adjudication.treatment, "excluded");
  assert.equal(byId.F21.rulebook_v1.role, "excluded");
  assert.equal(byId.F21.requirement_resolution.disposition, "Accepted unchanged");
  assert.match(byId.F21.remaining_ambiguity, /excludes the curve/);
  assert.equal(byId.F22.final_adjudication.treatment, "excluded");
  assert.ok(byId.F22.conflicts.some((line) => /present at the cutoff/.test(line)));
  assert.equal(byId.F9.final_adjudication.treatment, "counted_elsewhere");
  assert.equal(byId.F9.rulebook_v1.role, "counted_elsewhere");
  assert.equal(byId.F13.rulebook_v1.role, "inactive");
  assert.equal(byId.F17.final_adjudication.treatment, "no_call");
  assert.equal(byId.F8.classification, "internal_rule_with_staged_archive");
  assert.ok(byId.F12.conflicts.some((line) => /no band, no threshold/.test(line)));
  for (const id of ["F7", "F25"]) assert.equal(byId[id].classification, "missing_source_data");
  for (const id of ["F12", "F16"]) assert.equal(byId[id].classification, "internal_rule_and_missing_source");

  const f21 = trace.f21_role_and_vintage;
  assert.equal(f21.approved, false);
  assert.equal(f21.adjudication_treatment, "excluded");
  assert.equal(f21.historical_vintage.in_window_rows, 498);
  assert.match(f21.historical_vintage.d4_receipt, /ten same-date identity matches/);
  assert.match(f21.historical_vintage.unresolved, /vintage known at the cutoff or the latest revised series/);

  const approvedIds = trace.approved_mappings_supported.map((entry) => entry.factor_id).sort();
  assert.deepEqual(approvedIds, ["F5", "F6"]);
  assert.ok(trace.approved_mappings_supported.every((entry) => entry.approved_for_model === false));
});

test("the committed trace reproduces from the sources and does not touch the request", () => {
  const fresh = JSON.stringify(buildDocument(), null, 2) + "\n";
  const committed = fs.readFileSync(path.join(ROOT, OUT_PATH), "utf8").replace(/\r\n/g, "\n");
  assert.equal(committed, fresh);
  const request = JSON.parse(fs.readFileSync(path.join(ROOT, "data/usd-layer1-inputs/usd-25f-collection-request-v1.json"), "utf8"));
  assert.equal(request.request_sha256, buildDocument().request.request_sha256);
});
