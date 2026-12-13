"use strict";

// The gatherer reconciliation note makes claims about three committed artefacts. These tests hold the note to
// them, so a re-published dataset or a changed loader cannot leave the note describing a state that no longer
// exists. They read only files; nothing here collects, rewrites or re-derives a package.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.join(__dirname, "..");
const front = require(path.join(ROOT, "data", "usd-layer1-backtester", "gatherer", "front.v3.json"));
const inputPath = require(path.join(ROOT, "data", "usd-layer1-inputs", "gatherer-input-path-v1.json"));
const assignment = require(path.join(ROOT, "data", "usd-layer1-inputs", "gatherer-assignment-v1.json"));
const status = require(path.join(ROOT, "data", "usd-layer1-inputs", "gatherer-status-v2.json"));

test("the engine-facing file is dataset version 3 for six sessions of one component", () => {
  assert.equal(front.dataset.dataset_version, 3);
  assert.equal(front.dataset.assignment.version, "v0.1.2");
  assert.equal(front.dataset.component_id, "us_2y_yield");
  assert.deepEqual(front.dataset.window, { start: "2026-11-23", end: "2026-11-30", sessions: 6 });
  assert.equal(front.dataset.packages.length, 6);
  assert.equal(front.dataset.plan_sessions, 521);
  assert.equal(front.dataset.read_via, "supabase:data_gatherer_current_session_packages");
  // The component is complete and its declared transform is not computable from this window.
  assert.equal(front.dataset.records_with_a_value, 0);
  for (const pkg of front.dataset.packages) {
    assert.equal(pkg.session_status.input_completeness, "COMPLETE");
    assert.equal(pkg.session_status.input_verification, "PARTIALLY_VERIFIED");
    assert.equal(pkg.session_status.label_availability, "PENDING");
  }
  for (const record of front.records) {
    assert.equal(record.clock_verified, false, `${record.session_date} claims a verified clock`);
    assert.equal(record.value, null, `${record.session_date} carries a computed change`);
  }
  assert.ok(front.dataset.blocked.some((line) => /is_complete_dataset is false/.test(line)));
});

test("the loader selected version 3 for one input and left the other eight untouched", () => {
  assert.equal(inputPath.loader.module, "lib/layer1_backtesting/input_preparation.js");
  assert.equal(inputPath.loader.validator, "lib/layer1_backtesting/input_validation.js#validateInputs");
  assert.deepEqual(inputPath.loader.selection, { front: 3 });
  assert.equal(inputPath.dataset.version, 3);
  assert.equal(inputPath.dataset.package_count, 6);
  assert.equal(inputPath.dataset.hashes_reproduced, 6);
  assert.equal(inputPath.dataset.file_sha256, "723e44a42e7715c07ee64e74ec6c1b3a5234705aca6ab98b6aa716920ea2f398");
  const other = inputPath.checks.find((check) => /every other declared input read data/.test(check.evidence || ""));
  assert.ok(other, "the input path no longer states that the other declared inputs are unchanged");
});

test("the published status does not name the six packages the loader read", () => {
  const check = inputPath.checks.find((entry) => entry.id.startsWith("C4"));
  assert.ok(check, "the published-status agreement check is missing");
  assert.equal(check.holds, false);
  assert.match(check.evidence, /0 matched, 6 not named/);
  assert.ok(inputPath.what_it_does_not_prove.some((line) => /stable identity/.test(line)));
});

test("dataset version 3 is not a content identity across the two records", () => {
  const rows = new Map(assignment.runtime_evidence.manifest.packages.rows.map((row) => [row.session_date, row]));
  assert.equal(rows.size, 6);
  let differing = 0;
  for (const pkg of front.dataset.packages) {
    const counterpart = rows.get(pkg.session_date);
    assert.ok(counterpart, `${pkg.session_date} is missing from the execution manifest`);
    assert.equal(counterpart.dataset_version, front.dataset.dataset_version);
    if (counterpart.package_id !== pkg.package_id || counterpart.sha256 !== pkg.content_sha256) differing += 1;
  }
  assert.equal(differing, 6, "the two records now agree; the reconciliation note must be updated, not this test");
});

test("the run, the workflow and the refused attempts are recorded as the note says", () => {
  const manifest = assignment.runtime_evidence.manifest;
  assert.equal(manifest.run_id, "e185b357-ec4c-43de-8ffb-f1ff3dc0758b");
  assert.equal(manifest.workflow.id, "Bt1TfA0XXUNqiysi");
  assert.equal(manifest.workflow.version, "v2");
  assert.equal(manifest.workflow.deployment_status, "DISABLED_MANUAL");
  assert.deepEqual(manifest.executions.successful, ["7536", "7537"]);
  assert.equal(manifest.executions.refused.length, 6);
  assert.equal(manifest.executions.refusal_kinds.delivery_faults, 4);
  assert.equal(manifest.executions.refusal_kinds.version_policy, 1);
  assert.equal(manifest.executions.refusal_kinds.ingest_hole, 1);
  assert.match(manifest.executions.idempotent_replay, /six packages skipped/);
  assert.equal(manifest.dataset_version, 3);
  assert.deepEqual(manifest.stored_dataset_versions, ["v1", "v2", "v3"]);
});

test("the published gatherer state is building, not ready and not complete", () => {
  assert.equal(status.state, "building");
  assert.match(status.state_note, /6 of 521/);
  assert.equal(status.coverage.ready_series, 0);
  assert.equal(status.deployment.verified, true);
  assert.equal(status.progress.ready, false);
  assert.ok(status.progress.ready_blockers.length >= 10);
  // The gold row moved when the approved proxy was bound: 514 requested sessions now carry a measured value from
  // that proxy, while the source the contract itself names is still unmeasured, which is what keeps gold on the
  // blocker list. The blocker therefore names the unmeasured contract source rather than counting zero sessions.
  assert.match(status.progress.ready_blockers.join(" "), /lbma_gold_pm_usd has no measurement of the source the contract names/);
  assert.equal(status.progress.legacy.run_version, "usd-l1-backtester-r1");
});

test("the note exists and states the two claims a reader would otherwise have to infer", () => {
  const note = require("node:fs").readFileSync(
    path.join(ROOT, "docs", "research", "usd-session", "v2", "GATHERER_INTEGRATION_RECONCILIATION_20261205.md"),
    "utf8"
  );
  assert.match(note, /no collection restarted, no sealed dataset overwritten/i);
  assert.match(note, /not a content identity across records/);
  assert.match(note, /clock_verified: false/);
});
