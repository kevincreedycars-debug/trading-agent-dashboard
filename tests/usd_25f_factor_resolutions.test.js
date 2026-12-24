"use strict";

/**
 * The ten unmapped factors resolved from the completed research mapping, and the finalised collection
 * requirements that follow. Nothing here approves a rule, signs a PA-1 or changes the collection request.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const resolutions = require("../lib/layer1_backtesting/usd_25f_factor_resolutions");
const builder = require("../scripts/build_usd_25f_factor_resolutions");

const ROOT = path.join(__dirname, "..");
const readText = (relative) => fs.readFileSync(path.join(ROOT, relative), "utf8");
const readJson = (relative) => JSON.parse(readText(relative).replace(/^\uFEFF/, ""));
const lineAt = (relative, line) => readText(relative).split(/\r?\n/)[line - 1];

const TEN = ["F7", "F8", "F9", "F12", "F13", "F16", "F17", "F21", "F22", "F25"];

/** The adjudication record line for each factor, read from the research mapping's citation list. */
const ADJUDICATION_LINE = { F7: 303, F8: 320, F9: 271, F12: 367, F13: 382, F16: 398, F17: 461, F21: 206, F22: 222, F25: 336 };

test("the ten targets are resolved against the adjudication record, the rulebook role and the research mapping", () => {
  const record = builder.buildDocument();
  assert.equal(record.schema_version, "usd-l1-25f-factor-resolutions-v1");
  assert.equal(record.authority, "definitions_and_sources_resolved_no_rule_approved_no_pa1_signed");
  assert.equal(record.effects.factor_rule_approved, false);
  assert.equal(record.effects.pa1_signed, false);
  assert.deepEqual(Object.keys(record.resolutions), TEN);
  assert.deepEqual(record.research.targets, TEN);

  const rulebook = readJson(resolutions.DOC.rulebookV1);
  for (const factorId of TEN) {
    const row = record.resolutions[factorId];
    assert.equal(row.approved_mapping, null, `${factorId} has no approved mapping`);
    assert.equal(row.approved_for_model, false, `${factorId} is not approved for the model`);
    assert.ok(row.definition.length > 40 && row.source.length > 40, `${factorId} states a definition and a source`);
    assert.ok(row.next_action.length > 40 && row.owner.length > 3, `${factorId} names its next action and owner`);
    assert.match(row.od, /^OD-(10|[1-9])$/, `${factorId} names its owner decision`);
    assert.ok(row.evidence.length >= 3, `${factorId} cites its evidence`);

    const line = lineAt(resolutions.DOC.adjudication, ADJUDICATION_LINE[factorId]);
    assert.ok(line.includes(`factor_id: "${row.chain_id}"`), `${factorId} adjudication line ${ADJUDICATION_LINE[factorId]} names ${row.chain_id}`);
    const rulebookRow = rulebook.rows.find((entry) => entry.id === row.chain_id);
    assert.equal(rulebookRow.role, row.rulebook_role, `${factorId} rulebook role is quoted exactly`);
  }

  assert.deepEqual(Object.keys(record.resolutions).map((id) => record.resolutions[id].od).sort(), [
    "OD-1", "OD-10", "OD-2", "OD-3", "OD-4", "OD-5", "OD-6", "OD-7", "OD-8", "OD-9",
  ]);
  assert.equal(record.resolutions.F9.state, "resolved_no_collection");
  assert.equal(record.resolutions.F13.state, "resolved_inactive");
  assert.equal(record.resolutions.F21.state, "resolved_excluded");
  assert.equal(record.resolutions.F22.state, "resolved_excluded");
  assert.equal(record.resolutions.F8.state, "resolved_source_staged");
  assert.equal(record.resolutions.F17.state, "resolved_no_collection");
  assert.equal(record.resolutions.F12.state, "instrument_resolved_source_open");
  assert.equal(record.resolutions.F7.state, "owner_rights_required");
  assert.equal(record.resolutions.F16.state, "owner_source_required");
  assert.equal(record.resolutions.F25.state, "owner_rights_required");
  assert.match(record.resolutions.F12.definition, /EUR\/USD-only range is a different instrument/);
  assert.match(record.resolutions.F25.definition, /not a second dataset/);
  assert.match(record.resolutions.F8.source, /23-statement FOMC archive/);
  assert.ok(fs.existsSync(path.join(ROOT, resolutions.DOC.f8Archive)), "the staged F8 archive exists");
});

test("the collection requirements are finalised: ten permitted observations wait on no model approval", () => {
  const record = builder.buildDocument();
  const requirementsV1 = readJson(resolutions.DOC.requirements);
  const v1ById = Object.fromEntries(requirementsV1.factors.map((row) => [row.factor_id, row.requirement]));
  const final = record.collection_requirements;

  assert.equal(final.factors.length, 25);
  assert.deepEqual(final.collection_permitted_factors, ["F1", "F2", "F3", "F4", "F5", "F6", "F8", "F19", "F23", "F24"]);
  assert.equal(final.collection_permitted_waiting_on_model_approval, 0);
  assert.equal(record.effects.collection_permitted_waiting_on_model_approval, 0);
  assert.deepEqual(final.binding.changed_rows, ["F8", "F23", "F24"]);
  assert.equal(final.states.REQUIRED, 8, "F8 moves to REQUIRED: the archive is staged and no owner source decision is outstanding");
  assert.equal(final.states.REQUIRED_SOURCE_OWNER_DECISION, 6);
  assert.equal(final.states.REQUIRED_CONTEXT, 2);
  assert.equal(final.states.NO_SEPARATE_OBSERVATION, 5);
  assert.equal(final.states.INACTIVE, 1);
  assert.equal(final.states.NO_FEED_MODEL_RULE, 1);
  assert.equal(final.states.EXCLUDED, 2);

  const f8 = final.factors.find((row) => row.factor_id === "F8");
  assert.equal(f8.changed, true);
  assert.equal(f8.was.state, "REQUIRED_SOURCE_OWNER_DECISION");
  assert.equal(f8.was.collection_permitted, true);
  assert.equal(f8.state, "REQUIRED");
  for (const id of ["F23", "F24"]) {
    const row = final.factors.find((entry) => entry.factor_id === id);
    assert.equal(row.changed, true);
    assert.equal(row.was.state, v1ById[id].state);
    assert.ok(row.blocked_by.some((line) => /H1-A04/.test(line)), `${id} blocker names the applied amendment`);
    assert.ok(!row.blocked_by.some((line) => /apply CAL-RULE-2/.test(line)), `${id} no longer waits on the contract change`);
  }
  for (const row of final.factors.filter((entry) => !entry.changed)) {
    assert.equal(row.state, v1ById[row.factor_id].state, `${row.factor_id} keeps its v1 state`);
    assert.equal(row.collection_permitted, v1ById[row.factor_id].collection_permitted, `${row.factor_id} keeps its v1 permission`);
  }

  assert.equal(final.collection_permitted.length, 10);
  assert.ok(final.collection_permitted.every((row) => row.approval_dependency === "none"));
  assert.equal(record.owner_escalations.length, 5);
  for (const row of record.owner_escalations) {
    assert.ok(row.owner.length > 3 && row.what.length > 20, "each escalation names an owner and the decision");
  }
  assert.ok(record.owner_escalations.some((row) => /consensus archive/.test(row.what)));
  assert.ok(record.owner_escalations.some((row) => /dollar path/.test(row.what)));
});

test("the record binds the unchanged records, reproduces from its builder, and the request keeps its fingerprint", () => {
  const record = builder.buildDocument();
  assert.equal(record.binding.requirements_v1.sha256, "f99fb94340b1d37a3c435df38ba1d45ff7df699399a89df0d58660549b1db347");
  assert.equal(record.binding.dispatch.sha256, "228366d2a65b71f113898f47202d758318923ecb73d05c629bee60b08dd74c56");
  assert.equal(record.binding.contract.sha256, "764fdc397e4083f54f42c6c5d2dd95639dbd80a9e54674380d1965fe5a173953");
  assert.match(record.binding.research.sha256, /^[a-f0-9]{64}$/);

  const text = JSON.stringify(record, null, 2) + "\n";
  assert.equal(readText(builder.OUT_PATH).replace(/\r\n/g, "\n"), text, "the committed record matches a fresh build");

  const request = readJson(resolutions.DOC.request);
  const { request_sha256, ...rest } = request;
  assert.equal(crypto.createHash("sha256").update(JSON.stringify(rest)).digest("hex"), request_sha256);
  assert.equal(request_sha256, "4e2239783e8f0ca187d138a1d8440ff802b80fec1ba0538f10934345046c3f9f");
  assert.equal(request.status, "PENDING_MODEL_APPROVAL");
  assert.equal(request.collection_authorised, false);
});

test("the five approvals of 2026-12-24 are quoted inside the record and move no disposition", () => {
  const record = builder.buildDocument();
  const approvals = record.owner_approvals;
  const source = readJson(resolutions.DOC.ownerDecisions);
  assert.equal(approvals.recorded_on, "2026-12-24");
  assert.equal(approvals.record, "data/usd-layer1-inputs/usd-25f-owner-decisions-20261224-v1.json");
  assert.deepEqual(
    approvals.decisions.map((row) => row.verbatim),
    source.decisions.map((row) => row.verbatim),
    "the record quotes the owner's own words, in the order given"
  );
  assert.deepEqual(approvals.decisions.map((row) => row.id), [
    "OD-20261224-1",
    "OD-20261224-2",
    "OD-20261224-3",
    "OD-20261224-4",
    "OD-20261224-5",
  ]);
  assert.deepEqual(approvals.gating_decisions_decided, ["D7", "D8"]);
  assert.deepEqual(approvals.gating_decisions_touched_not_decided, ["D2", "D5", "D11"]);
  assert.equal(approvals.purchase_authorised, false);
  assert.equal(approvals.enquiry_sent, false);
  assert.equal(approvals.factors_ready_after, 0);

  // Not one disposition moves: the ten states, the ten permitted rows and the five escalations are what they were.
  assert.equal(record.resolutions.F7.state, "owner_rights_required");
  assert.equal(record.resolutions.F12.state, "instrument_resolved_source_open");
  assert.equal(record.resolutions.F16.state, "owner_source_required");
  assert.equal(record.resolutions.F22.state, "resolved_excluded");
  assert.equal(record.resolutions.F25.state, "owner_rights_required");
  assert.equal(record.collection_requirements.collection_permitted_factors.length, 10);
  assert.equal(record.owner_escalations.length, 5);

  // Each touched disposition carries what the approval did and did not do to it.
  assert.match(record.resolutions.F12.approval_effect_20261224, /D2 stays open/);
  assert.match(record.resolutions.F12.approval_effect_20261224, /does not adopt the broker DXY\.cash tape/);
  assert.match(record.resolutions.F16.approval_effect_20261224, /does not extend the OANDA XAU\/USD proxy to F16/);
  assert.match(record.resolutions.F16.approval_effect_20261224, /H1-A02 is not approved/);
  assert.match(record.resolutions.F22.approval_effect_20261224, /no-cost enquiry/);
  assert.match(record.resolutions.F7.approval_effect_20261224, /unchanged/);
  assert.match(record.resolutions.F25.approval_effect_20261224, /unchanged/);
  // F22 stays excluded and no right is held under any of the five.
  assert.equal(record.resolutions.F22.collection, "not_permitted");
  assert.equal(record.resolutions.F7.collection, "not_permitted");
  assert.match(record.binding.owner_decisions_20261224.sha256, /^[a-f0-9]{64}$/);
});

test("the six accepted Phase 10 filings are carried with the finding each disposition reads from them", () => {
  const record = builder.buildDocument();
  const seal = readJson(resolutions.DOC.sealRecordV10);
  const block = record.phase_10;
  assert.equal(block.dataset_version, 10);
  assert.equal(block.accepted_on, "2026-12-24");
  assert.equal(block.seal_record, resolutions.DOC.sealRecordV10);
  assert.deepEqual(block.closed_tasks, seal.acceptance.closed_tasks);
  assert.deepEqual(
    block.filings.map((row) => row.task_id),
    seal.acceptance.filings.map((row) => row.task_id),
    "one row per accepted filing, in the order sealed"
  );
  assert.match(block.filings.find((row) => row.task_id === "DQ-11").finding, /472 verified and 49 unknown/);
  assert.match(block.filings.find((row) => row.task_id === "DQ-13").finding, /absent rather than zero/);
  // The calendar package the F23 and F24 rows wait on is staged, so the blocker names the 49 unknown sessions.
  const final = record.collection_requirements.factors.filter((row) => row.changed);
  for (const id of ["F23", "F24"]) {
    const row = final.find((entry) => entry.factor_id === id);
    assert.ok(row.blocked_by.some((line) => /49 calendar sessions CAL-RULE-2 cannot verify/.test(line)), `${id} names the 49 unknown`);
    assert.ok(row.blocked_by.some((line) => /H1-A04/.test(line)), `${id} still names the amendment`);
    assert.match(row.register_wording_superseded, /apply CAL-RULE-2 to the H1 calendar contract/, `${id} quotes the pre-amendment wording it supersedes`);
  }
  assert.equal(record.effects.enquiry_sent, false);
  assert.equal(record.effects.purchase_made, false);
  assert.equal(record.effects.factor_rule_approved, false);
});

