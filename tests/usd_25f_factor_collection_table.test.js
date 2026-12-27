"use strict";

/**
 * The committed table of the USD 25 factors: per factor the required data, the source on record, the coverage
 * over the 521 sessions and the remaining gap, with the outstanding work issued as six tasks under assignment
 * usd-25f-collection-002. Every count in the record is tallied from the records it pins; these tests check
 * the record's own invariants and that a fresh build reproduces it byte for byte.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const RECORD = path.join(ROOT, "data/usd-layer1-inputs/usd-25f-factor-collection-table-v1.json");
const BUILDER = path.join(ROOT, "scripts/build_usd_25f_factor_collection_table.js");
const record = JSON.parse(fs.readFileSync(RECORD, "utf8"));
const rowOf = (factorId) => record.factors.find((row) => row.factor_id === factorId);

test("the record pins its three sources and claims no authority over a dataset", () => {
  assert.equal(record.schema_version, "usd-l1-usd-25f-factor-collection-table-v1");
  assert.equal(record.research_only, true);
  assert.equal(record.builder, "scripts/build_usd_25f_factor_collection_table.js");
  assert.equal(record.authority, "research_only_no_rule_approved_no_pa1_signed_no_dataset_edited");
  assert.deepEqual(
    record.sources.map((source) => source.path),
    [
      "data/usd-layer1-inputs/usd-25f-final-requirements-v1.json",
      "data/usd-layer1-inputs/usd-25f-collection-feed-v1.json",
      "data/usd-layer1-inputs/usd-25f-dataset-v9-seal-record-v1.json",
      "data/usd-layer1-inputs/usd-25f-dataset-v10-seal-record-v1.json",
      "data/usd-layer1-inputs/usd-25f-factor-resolutions-v1.json",
    ]
  );
  assert.equal(record.sources[0].sha256, "f99fb94340b1d37a3c435df38ba1d45ff7df699399a89df0d58660549b1db347");
  for (const source of record.sources) {
    assert.match(source.sha256, /^[0-9a-f]{64}$/);
    assert.ok(Number.isInteger(source.bytes) && source.bytes > 0);
  }
  assert.equal(record.assignment.id, "usd-25f-collection-002");
  assert.equal(record.assignment.worker, "usd-25f-collection");
  assert.match(record.assignment.note, /^docs\/data-gatherer\/assignments\/.*38_COLLECTION_PHASE10_ASSIGNMENT_20261223\.md$/);
});

test("the coverage is tallied from the seal of dataset version 9, not typed in", () => {
  assert.deepEqual(record.inputs, {
    vix: { sessions: 521, packaged: 521, missing: 0 },
    front: { sessions: 521, packaged: 521, missing: 0 },
    spread: { sessions: 521, packaged: 486, missing: 35 },
    real: { sessions: 521, packaged: 521, missing: 0 },
    broad: { sessions: 521, packaged: 486, missing: 35 },
    ice: { sessions: 521, packaged: 477, missing: 44 },
    gold: { sessions: 521, packaged: 514, missing: 7 },
    qqq: { sessions: 521, packaged: 486, missing: 35 },
    calendar: { sessions: 521, packaged: 472, missing: 49 },
  });
  const total = Object.values(record.inputs).reduce((sum, row) => sum + row.packaged, 0);
  assert.equal(total, 4484);
  assert.equal(record.dataset_v9.version, 9);
  assert.equal(record.dataset_v9.readback_result, "REPRODUCES");
  assert.equal(record.dataset_v9.records_requested, 4689);
  assert.equal(record.dataset_v9.records_packaged, 4484);
  assert.equal(record.dataset_v9.records_absent, 205);
  assert.equal(record.calendar_sessions.sessions, 521);
  assert.deepEqual(record.calendar_sessions.by_state, { verified: 472, unknown: 49, unverified: 0 });
});

test("twenty-five rows, one per factor, and no row claims a factor ready or a source accepted", () => {
  assert.equal(record.factors.length, 25);
  assert.deepEqual(
    record.factors.map((row) => row.factor_id),
    Array.from({ length: 25 }, (_, index) => `F${index + 1}`)
  );
  for (const row of record.factors) {
    assert.equal(row.readiness.factor_ready, false, `${row.factor_id} claims ready`);
    assert.equal(row.readiness.approved, false, `${row.factor_id} claims approved`);
    assert.equal(row.coverage.sessions_requested, 521);
    assert.notEqual(row.source.access_state, "source_accepted");
    assert.ok(row.gap.reason_codes.length > 0, `${row.factor_id} has no reason code`);
    assert.ok(row.gap.next_action.length > 0, `${row.factor_id} has no next action`);
    assert.equal(row.collection_open, row.assigned.length > 0, `${row.factor_id} collection_open disagrees with its tasks`);
  }
  assert.deepEqual(record.summary.by_requirement_state, {
    REQUIRED: 7,
    REQUIRED_SOURCE_OWNER_DECISION: 7,
    NO_SEPARATE_OBSERVATION: 5,
    INACTIVE: 1,
    NO_FEED_MODEL_RULE: 1,
    EXCLUDED: 2,
    REQUIRED_CONTEXT: 2,
  });
  assert.equal(record.summary.factors_with_collection_open.length, 11);
  assert.deepEqual(record.summary.factors_with_collection_open, [
    "F1", "F3", "F5", "F6", "F7", "F10", "F19", "F22", "F23", "F24", "F25",
  ]);
});

test("six tasks are issued, three of them collect values, and the routing agrees in both directions", () => {
  assert.deepEqual(
    record.tasks.map((task) => [task.task_id, task.lane, task.collects_values]),
    [
      ["DQ-09", "usd-25f-tail", true],
      ["DQ-10", "usd-25f-gold", true],
      ["DQ-11", "usd-25f-calendar-vintage", true],
      ["DQ-12", "usd-25f-equity", false],
      ["DQ-13", "usd-25f-f7consensus", false],
      ["DQ-14", "usd-25f-rights", false],
    ]
  );
  const taskById = new Map(record.tasks.map((task) => [task.task_id, task]));
  for (const task of record.tasks) {
    assert.equal(task.assignment_id, "usd-25f-collection-002");
    assert.ok(task.factors.length > 0, `${task.task_id} names no factor`);
    assert.ok(task.work.length >= 3, `${task.task_id} carries less than three work items`);
    assert.ok(task.gap.length > 0 && task.acceptance.length > 0);
    for (const factorId of task.factors) {
      const row = rowOf(factorId);
      assert.ok(row, `${task.task_id} names ${factorId}, which is not a factor of the record`);
      assert.ok(
        row.assigned.some((entry) => entry.task_id === task.task_id),
        `${task.task_id} names ${factorId} and ${factorId} does not carry the task`
      );
      if (task.collects_values) assert.equal(row.requirement.collection_permitted, true, `${task.task_id} collects ${factorId}`);
    }
  }
  for (const row of record.factors) {
    for (const entry of row.assigned) {
      const task = taskById.get(entry.task_id);
      assert.ok(task, `${row.factor_id} is routed to ${entry.task_id}, which is not issued`);
      assert.equal(task.lane, entry.lane);
      assert.ok(task.factors.includes(row.factor_id), `${row.factor_id} is routed to ${entry.task_id}, which omits it`);
    }
  }
  assert.deepEqual(record.summary.tasks_that_collect_values, ["DQ-09", "DQ-10", "DQ-11"]);
  assert.deepEqual(record.summary.tasks_that_collect_no_value, ["DQ-12", "DQ-13", "DQ-14"]);
  assert.equal(record.summary.tasks_issued, 6);
  assert.deepEqual(record.summary.collection_permitted_with_a_values_task, ["F3", "F5", "F6", "F19", "F23", "F24"]);
  assert.deepEqual(record.summary.collection_permitted_without_a_task, ["F2", "F4", "F8"]);
});

test("the tail, gold, calendar, equity, consensus and rights gaps each name their own blocker", () => {
  assert.deepEqual(rowOf("F3").gap.reason_codes, [
    "WINDOW_COVERAGE_MISSING", "PUBLICATION_CLOCK_UNVERIFIED", "INSTRUMENT_MISMATCH", "MODEL_BINDING_MISSING",
  ]);
  assert.equal(rowOf("F3").coverage.declared_inputs[0].packaged_sessions, 486);
  assert.equal(rowOf("F6").coverage.declared_inputs[0].packaged_sessions, 514);
  assert.equal(rowOf("F10").coverage.declared_inputs[0].declared_input, "qqq");
  assert.equal(rowOf("F22").requirement.state, "EXCLUDED");
  assert.equal(rowOf("F21").requirement.state, "EXCLUDED");
  assert.equal(rowOf("F13").requirement.state, "INACTIVE");
  assert.deepEqual(rowOf("F1").assigned.map((entry) => entry.task_id), ["DQ-14"]);
  assert.deepEqual(rowOf("F6").assigned.map((entry) => entry.task_id), ["DQ-10", "DQ-14"]);
  assert.deepEqual(rowOf("F25").assigned.map((entry) => entry.task_id), ["DQ-13"]);
  assert.deepEqual(rowOf("F2").assigned, []);
  const blockers = record.blockers.map((entry) => entry.blocked_by);
  assert.deepEqual(blockers, [...blockers].sort((left, right) => left.localeCompare(right)), "the blocker groups are sorted");
  assert.ok(blockers.some((text) => /G6 source terms \(Cboe/.test(text)));
  assert.ok(blockers.some((text) => /G7 publication clock and vintage/.test(text)));
  assert.ok(blockers.some((text) => /G10 owner_model_approval \(withdraw or ratify the 1\.0 gate floor\)/.test(text)));
  assert.ok(blockers.some((text) => /V2 owner: apply CAL-RULE-2 to the H1 calendar contract/.test(text)));
});

test("the record says what it does not claim and is not a copy of any source", () => {
  assert.ok(record.not_claimed.length >= 5);
  const text = JSON.stringify(record);
  assert.equal(text.includes('"records":['), false, "no observation record is copied into the table");
  assert.equal(text.includes("received_at_utc"), false, "no clock receipt is claimed");
  assert.ok(fs.statSync(RECORD).size < 256 * 1024, "the table describes the coverage rather than copying a bundle");
});

test("the equity task states that the one registered route is already rejected and names the stored series", () => {
  const task = record.tasks.find((entry) => entry.task_id === "DQ-12");
  const equity = rowOf("F10");
  assert.equal(equity.source.access_state, "route_rejected");
  assert.match(task.work[0], /S6b is already rejected on evidence/);
  assert.match(task.work[0], /do not re-run it as new/);
  assert.match(task.work[0], /100 raw rows only/);
  assert.equal(task.work[0].includes("test the registered S6b"), false, "the task does not send the worker back to a rejected route");
  assert.equal(task.work[1].includes(`${equity.coverage.stored_observations} stored ${equity.coverage.stored_series} observations`), true);
  assert.equal(equity.coverage.stored_observations, 458);
  assert.equal(equity.coverage.stored_series, "qqq_nq_proxy");
});

test("the receipt of the register row repeats the assignment this table was issued under, and the embedded register copy is untouched", () => {
  const receipt = JSON.parse(
    fs.readFileSync(path.join(ROOT, "docs/orchestration/assignments/usd-25f-collection-002.json"), "utf8")
  );
  const row = receipt.worker;
  assert.equal(receipt.schema_version, "usd-l1-published-assignment-receipt-v1");
  assert.equal(receipt.recorded_at, "2026-12-23");
  assert.equal(receipt.canonical_register, "D:/trading-agent-data-gatherer/docs/orchestration/projects.json");
  assert.equal(row.id, record.assignment.worker);
  assert.equal(row.assignment_id, record.assignment.id);
  assert.equal(row.assignment, record.assignment.note);
  assert.equal(row.status, "instructions_published_awaiting_worker");
  assert.equal(row.branch, "workers/usd-25f-521-run-20261210");
  assert.equal(row.path, "D:/trading-agent-data-gatherer");
  const tasks = record.assignment.tasks;
  assert.ok(row.next.includes(`${tasks[0]}..${tasks[tasks.length - 1]}`), "the row names the six tasks as the range the table issues");
  assert.ok(row.next.includes(record.assignment.id), "the row names the assignment the table was issued under");
  assert.ok(row.last_verified.includes(record.assignment.id), "the row's own record names the assignment");
  const embedded = JSON.parse(fs.readFileSync(path.join(ROOT, "docs/orchestration/projects.json"), "utf8"));
  assert.equal(embedded.workers.some((worker) => worker.id === "usd-25f-collection"), false, "the dashboard register copy is untouched: the request embeds it");
  // The canonical row has moved on to a later assignment since this receipt was published on 2026-12-23, so the
  // live row is read against the receipt of the assignment it now names: an assignment's identity is pinned to
  // its receipt, while `last_verified` and `next` are the register's own running record and are not held to any
  // one receipt. The 2026-12-23 receipt itself keeps the row it repeated when it was written.
  if (fs.existsSync(receipt.canonical_register)) {
    const canonical = JSON.parse(fs.readFileSync(receipt.canonical_register, "utf8")).workers.find(
      (worker) => worker.id === "usd-25f-collection"
    );
    const live = path.join(ROOT, `docs/orchestration/assignments/${canonical.assignment_id}.json`);
    assert.ok(fs.existsSync(live), `${canonical.assignment_id} names no receipt in docs/orchestration/assignments`);
    const published = JSON.parse(fs.readFileSync(live, "utf8")).worker;
    for (const key of ["id", "path", "branch", "assignment_id", "assignment", "status", "baseline"]) {
      assert.equal(canonical[key], published[key], `the canonical row's ${key} is the published receipt's`);
    }
    assert.ok(canonical.next.includes(canonical.assignment_id), "the row's running record names its assignment");
  }
  const earlier = JSON.parse(fs.readFileSync(path.join(ROOT, "docs/orchestration/assignments/usd-25f-collection.json"), "utf8"));
  assert.equal(earlier.worker.assignment_id, "usd-25f-collection-001", "the 2026-12-21 receipt is left as it stands");
});

test("the six tasks were accepted into dataset version 10 and the table keeps its issued coverage beside it", () => {
  const seal = JSON.parse(
    fs.readFileSync(path.join(ROOT, "data/usd-layer1-inputs/usd-25f-dataset-v10-seal-record-v1.json"), "utf8")
  );
  const block = record.phase_10;
  assert.equal(record.built_on, "2026-12-24");
  assert.equal(record.assignment.published_on, "2026-12-23", "the assignment keeps the day it was published");
  assert.equal(block.seal_record, "data/usd-layer1-inputs/usd-25f-dataset-v10-seal-record-v1.json");
  assert.equal(block.dataset_version, 10);
  assert.equal(block.seal_id, seal.dataset.seal_id);
  assert.equal(block.accepted_on, "2026-12-24");
  assert.equal(block.set_sha256, seal.dataset.set_sha256);
  assert.equal(block.readback_result, "REPRODUCES");

  // One row per task this table issued, in the order it issued them, each carrying the coordinator's decision.
  assert.deepEqual(block.closed_tasks, record.tasks.map((task) => task.task_id));
  assert.deepEqual(
    block.filings.map((row) => row.task_id),
    block.closed_tasks
  );
  for (const row of block.filings) {
    assert.equal(row.decision, "accepted", `${row.task_id} is not recorded as accepted`);
    assert.ok(row.submission_id.startsWith("usd-25f-collection-002-"), `${row.task_id} names no submission`);
    assert.ok(row.finding && row.finding.length > 40, `${row.task_id} carries no finding`);
  }
  assert.deepEqual(
    block.filings.find((row) => row.task_id === "DQ-09").factors,
    record.tasks.find((task) => task.task_id === "DQ-09").factors
  );

  // Only DQ-09 staged values: spread and broad gain the 35-session tail and nothing else moved.
  assert.deepEqual(block.staged_into_v10.merged_inputs, ["spread", "broad"]);
  assert.deepEqual(block.staged_into_v10.carries_bundle_bytes, ["DQ-09"]);
  assert.deepEqual(block.staged_into_v10.nothing_staged, ["DQ-10", "DQ-11", "DQ-12", "DQ-13", "DQ-14"]);
  assert.deepEqual(block.coverage_after_filings.extended, ["spread", "broad"]);
  assert.equal(block.inputs.spread.packaged, 521);
  assert.equal(block.inputs.broad.packaged, 521);
  assert.equal(block.inputs.gold.packaged, 514);
  assert.equal(block.inputs.qqq.packaged, 486);
  assert.equal(block.inputs.calendar.packaged, 472);
  assert.equal(block.inputs.ice.packaged, 477);
  assert.equal(block.records_packaged, 4554);
  assert.equal(block.records_absent, 4689 - 4554);
  assert.equal(block.inputs_covering_every_session.includes("spread"), true);
  assert.equal(block.inputs_covering_every_session.includes("broad"), true);

  // The issued rows are untouched by the acceptance: they are the version 9 coverage the tasks were issued against.
  assert.equal(record.inputs.spread.packaged, 486);
  assert.equal(record.dataset_v9.records_packaged, 4484);
  assert.equal(record.inputs.calendar.packaged, 472);
  assert.ok(block.open_after_acceptance.length > 0, "the acceptance closes six tasks and leaves the owner's questions open");
  assert.ok(block.open_after_acceptance.some((line) => /DXY head sessions/.test(line)));
  assert.ok(block.note.includes("stay as issued against version 9"));
});

test("the pre-amendment CAL-RULE-2 blocker is kept as it was issued and marked superseded by H1-A04", () => {
  const superseded = record.register_wording_superseded;
  assert.equal(superseded.superseded_by, "H1-A04");
  assert.equal(superseded.read_from, "data/usd-layer1-inputs/usd-25f-factor-resolutions-v1.json");
  assert.deepEqual(
    superseded.rows.map((row) => row.factor_id),
    ["F23", "F24"]
  );
  for (const row of superseded.rows) {
    assert.match(row.wording, /H1-A04/);
    assert.match(row.wording, /superseded/);
  }
  assert.match(superseded.note, /issued to the Data Gatherer/);
  // The pinned requirements record is not edited: the blockers list still repeats its own wording.
  assert.ok(record.blockers.some((entry) => /V2 owner: apply CAL-RULE-2 to the H1 calendar contract/.test(entry.blocked_by)));
  const requirements = fs.readFileSync(path.join(ROOT, "data/usd-layer1-inputs/usd-25f-final-requirements-v1.json"));
  assert.equal(crypto.createHash("sha256").update(requirements).digest("hex"), record.sources[0].sha256);
});

test("a fresh build reproduces the committed table byte for byte", () => {
  const result = spawnSync(process.execPath, [BUILDER, "--check"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(result.status, 0, `build --check failed: ${result.stdout}${result.stderr}`);
});
