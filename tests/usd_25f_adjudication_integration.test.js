"use strict";

/**
 * Phase 4 adjudication integration: the registered 2026-11-04 adjudication is joined to the 25-factor collection
 * request chain by chain, with no rule approved, no PA-1 signed, no draft promoted, no brief sent and no byte of the
 * request or the register changed. The committed record must reproduce from its sources.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const { buildDocument, OUT_PATH } = require("../scripts/build_usd_25f_adjudication_integration");
const { DOC, parseResolutionRows } = require("../lib/layer1_backtesting/usd_25f_adjudication_integration");

const ROOT = path.join(__dirname, "..");
const readText = (relative) => fs.readFileSync(path.join(ROOT, relative), "utf8");
const readJson = (relative) => JSON.parse(readText(relative).replace(/^\uFEFF/, ""));
const lineAt = (relative, line) => readText(relative).split(/\r?\n/)[line - 1];

test("every one of the 25 chains is joined to the registered adjudication and nothing is approved", () => {
  const record = buildDocument();
  const request = readJson(DOC.request);
  const manifest = readJson(DOC.manifest);
  const registered = new Map(
    manifest.registered_inputs
      .filter((entry) => entry.role === "factor_adjudication")
      .map((entry) => [entry.factor_id, entry])
  );

  assert.equal(record.schema_version, "usd-l1-25f-adjudication-integration-v1");
  assert.equal(record.research_only, true);
  assert.equal(record.authority, "integration_only_no_rule_approved_no_pa1_signed");
  assert.equal(record.approved_model_mappings, 0);
  assert.equal(record.request_unchanged, true);
  assert.equal(record.request.request_sha256, request.request_sha256);
  assert.equal(record.request.request_sha256, "4e2239783e8f0ca187d138a1d8440ff802b80fec1ba0538f10934345046c3f9f");
  assert.equal(record.request.collected, false);
  assert.equal(record.request.collection_authorised, false);
  assert.equal(record.request.status, "PENDING_MODEL_APPROVAL");

  assert.deepEqual(record.factors.map((row) => row.factor_id), request.factors.map((row) => row.factor_id));
  assert.equal(record.counts.factors, 25);
  assert.equal(record.counts.registered_adjudication_documents, 25);
  assert.equal(record.counts.resolution_rows_joined, 25);
  assert.equal(record.counts.approved_model_mappings, 0);
  assert.equal(record.counts.approved_definitions, 0);
  assert.equal(record.counts.unmapped_factors, 10);
  assert.equal(
    record.counts.dispositions.Blocked + record.counts.dispositions.Addressed + record.counts.dispositions.Partial,
    25
  );

  for (const row of record.factors) {
    const entry = registered.get(row.chain_id);
    assert.ok(entry, `${row.factor_id} needs a registered factor adjudication`);
    assert.equal(row.adjudication.document_id, entry.document_id);
    assert.equal(row.adjudication.registered_sha256, entry.sha256);
    assert.match(row.adjudication.registered_sha256, /^[a-f0-9]{64}$/);
    assert.equal(row.adjudication.approved, false);
    assert.equal(row.definition.approved, false);
    assert.equal(row.mapping.approved, false);
    assert.equal(Object.prototype.hasOwnProperty.call(row, "approved"), false, "no row carries an approved key");
    assert.ok(row.definition.state.length > 0);
    assert.ok(row.definition.supported_candidate.length > 20);
  }
  for (const [file, sha] of Object.entries(record.source_hashes)) assert.match(sha, /^[a-f0-9]{64}$/, file);
  assert.equal(Object.keys(record.source_hashes).length, 7);
});

test("each row quotes the row it joins: the adjudication line and the resolution-log row are where the record says", () => {
  const record = buildDocument();
  const resolutionRows = parseResolutionRows(readText(DOC.resolution));
  assert.equal(resolutionRows.size, 25);

  for (const row of record.factors) {
    assert.equal(row.adjudication.path, DOC.adjudication);
    assert.equal(lineAt(DOC.adjudication, row.adjudication.line).trim(), row.adjudication.passage);
    assert.ok(row.adjudication.passage.includes(`"${row.chain_id}"`), `${row.factor_id} must point at its own review row`);
    assert.equal(row.adjudication.document, DOC.manifest);
    assert.equal(row.adjudication.adjudication_date, "2026-11-04");
    assert.equal(row.requirement.resolution_path, DOC.resolution);
    assert.equal(lineAt(DOC.resolution, row.requirement.resolution_line).trim(), row.requirement.resolution_passage);
    assert.equal(row.requirement.resolution_passage, resolutionRows.get(row.requirement.id).passage);
    assert.equal(row.requirement.id, row.requirement_ids[0]);
    assert.ok(row.requirement.resolution.length > 10);
  }

  const byId = Object.fromEntries(record.factors.map((row) => [row.factor_id, row]));
  assert.equal(byId.F17.definition.state, "GATE_CERTIFIED_AS_REQUIRED_NOT_APPROVED");
  assert.equal(byId.F17.adjudication.disposition, "Addressed");
  assert.equal(byId.F23.adjudication.disposition, "Partial");
  assert.equal(byId.F21.book_role, "excluded");
  assert.equal(byId.F9.book_role, "counted_elsewhere");
  for (const id of ["F7", "F25"]) assert.equal(byId[id].book_role, "missing");
});

test("the two supported decisions are recorded beside their chains and neither becomes a mapping", () => {
  const record = buildDocument();
  const byId = Object.fromEntries(record.factors.map((row) => [row.factor_id, row]));

  assert.deepEqual(record.decisions_supported_not_model_approved.map((entry) => entry.factor_id).sort(), ["F5", "F6"]);
  assert.ok(record.decisions_supported_not_model_approved.every((entry) => entry.approved_for_model === false));
  assert.match(record.decisions_supported_note, /approved_for_model false/);

  assert.match(byId.F5.supported_decision.mapping, /DTWEXBGS accepted as a broad dollar index, explicitly not DXY/);
  assert.match(byId.F5.requirement.resolution, /explicitly not DXY/);
  assert.match(byId.F5.adjudication.reason, /labelled proxy/);
  assert.equal(byId.F5.mapping.approved, false);
  assert.equal(byId.F5.definition.approved, false);

  assert.match(
    byId.F6.supported_decision.mapping,
    /OANDA XAU\/USD one-hour proxy approved as the H1 gold input under amendment H1-A03/
  );
  assert.match(byId.F6.supported_decision.scope, /NOT ACCEPTED/);
  assert.match(byId.F6.requirement.resolution, /Gold instrument remains unnamed/);
  assert.deepEqual(byId.F6.collection.observations.map((row) => row.observation_id), ["input:gold"]);
  assert.equal(byId.F6.mapping.approved, false);

  for (const row of record.factors) {
    if (row.factor_id !== "F5" && row.factor_id !== "F6") {
      assert.equal(row.supported_decision, null, `${row.factor_id} has no recorded supporting decision`);
    }
  }
});

test("a shared source is named once with every reader and the missing sessions are the collection work", () => {
  const record = buildDocument();
  const request = readJson(DOC.request);
  const shared = Object.fromEntries(record.shared_sources.observations.map((row) => [row.observation_id, row]));
  const sharedInputs = Object.fromEntries(record.shared_sources.model_inputs.map((row) => [row.model_input, row]));

  assert.deepEqual(shared["input:spread"].factors, ["F3", "F19"]);
  assert.deepEqual(shared["input:vix"].factors, ["F1", "F14", "F15"]);
  assert.equal(shared["input:spread"].shared, true);
  assert.equal(shared["input:calendar"].factor_count, 2);
  assert.equal(shared["req:first-actual"].kind, "data_feed_requirement");
  assert.equal(sharedInputs.vix_level.factor_count, 5);
  assert.equal(sharedInputs.us_2y_yield.shared, true);
  assert.equal(sharedInputs.eurusd.shared, false);

  const byId = Object.fromEntries(record.factors.map((row) => [row.factor_id, row]));
  assert.deepEqual(byId.F3.shared.with_factors, ["F2", "F17", "F18", "F19", "F21"]);
  assert.deepEqual(byId.F3.shared.observation_ids, ["input:spread"]);
  assert.deepEqual(byId.F19.shared.observation_ids, ["input:spread"]);
  assert.deepEqual(byId.F19.shared.with_factors, ["F2", "F3", "F17", "F18", "F21"]);
  assert.ok(byId.F17.shared.with_factors.includes("F1"), "the gate reads the inputs of fourteen chains");
  assert.equal(byId.F17.shared.with_factors.length, 14);
  assert.deepEqual(byId.F5.shared.with_factors, ["F17"]);
  assert.deepEqual(byId.F5.shared.model_inputs, ["broad_dollar"]);

  const inventory = record.missing_session_inventory;
  const coverage = readJson("data/usd-layer1-inputs/usd-25f-v8-evidence-summary-v1.json").coverage;
  assert.equal(inventory.v8_coverage.sessions, 521);
  assert.equal(inventory.v8_coverage.sessions_with_some_inputs_missing, 185);
  assert.equal(inventory.total_missing_sessions_by_observation, 282);
  assert.equal(
    inventory.total_missing_sessions_by_observation,
    Object.values(coverage.missing_by_input).reduce((sum, value) => sum + value, 0)
  );
  assert.deepEqual(
    inventory.observation_rows_with_missing_sessions.map((row) => row.v8_missing_sessions),
    [142, 7, 44, 35, 54]
  );
  assert.deepEqual(inventory.observations_with_nothing_missing, ["input:calendar", "input:front", "input:real", "input:vix"]);
  assert.ok(inventory.observation_rows_with_missing_sessions.every((row) => row.lane === "data_gatherer_collection"));
  assert.equal(request.observations.filter((row) => row.kind === "data_feed").length, 9);
});

test("collection work and owner decisions sit in separate lanes and nothing is dispatched", () => {
  const record = buildDocument();
  const lanes = Object.fromEntries(record.handoff.lanes.map((lane) => [lane.lane, lane]));

  assert.equal(record.handoff.issued, false);
  assert.equal(record.handoff.briefs_unsent, true);
  assert.equal(record.handoff.dispatch.state, "UNSENT");
  assert.equal(record.handoff.dispatch.channel_available, false);
  assert.equal(record.handoff.dispatch.worker_created, false);
  assert.equal(record.handoff.dispatch.assignment_file_created, false);
  assert.match(record.handoff.recipient, /Data Gatherer/);

  assert.deepEqual(record.handoff.data_gatherer_lanes, [
    "data_gatherer_clock_and_vintage",
    "data_gatherer_collection",
    "data_gatherer_calendar_packaging",
  ]);
  assert.deepEqual(record.handoff.decision_lanes, [
    "source_access_verdict",
    "owner_model_approval",
    "research_binding",
    "owner_consensus_rights",
  ]);
  assert.ok(record.handoff.lanes.filter((lane) => lane.kind === "decision").every((lane) => lane.owner !== "Data Gatherer"));
  assert.equal(lanes.data_gatherer_collection.gap, "G5");
  assert.equal(lanes.data_gatherer_collection.owner, "Data Gatherer");
  assert.deepEqual(lanes.data_gatherer_collection.factors, [
    "F3",
    "F5",
    "F6",
    "F7",
    "F10",
    "F11",
    "F12",
    "F14",
    "F19",
    "F23",
    "F24",
  ]);
  assert.equal(lanes.data_gatherer_clock_and_vintage.gap, "G7");
  assert.equal(lanes.owner_model_approval.factors.length, 25);
  assert.equal(lanes.owner_model_approval.gap, "G10");
  assert.deepEqual(lanes.owner_consensus_rights.factors, ["F7", "F25"]);
  assert.equal(lanes.owner_consensus_rights.gap, null);
  assert.equal(record.counts.factors_with_open_decision_trace, 10);

  const byId = Object.fromEntries(record.factors.map((row) => [row.factor_id, row]));
  assert.deepEqual(byId.F5.work.map((group) => group.lane).sort(), [
    "data_gatherer_clock_and_vintage",
    "data_gatherer_collection",
    "owner_model_approval",
  ]);
  assert.deepEqual(byId.F5.unresolved_codes, [
    "PUBLICATION_CLOCK_UNVERIFIED",
    "WINDOW_COVERAGE_MISSING",
    "VINTAGE_UNVERIFIED",
    "RULE_NOT_APPROVED",
  ]);
  assert.deepEqual(byId.F7.work.map((group) => group.lane).sort(), [
    "data_gatherer_clock_and_vintage",
    "data_gatherer_collection",
    "owner_consensus_rights",
    "owner_model_approval",
    "research_binding",
  ]);
  const consensus = byId.F7.work.find((group) => group.lane === "owner_consensus_rights");
  assert.equal(consensus.owner, "Owner (consensus rights) / Research owner");
  assert.equal(consensus.gap, null);
  assert.deepEqual(consensus.codes, ["CONSENSUS_AS_OF_MISSING"]);
  assert.ok(byId.F1.unresolved_codes.includes("RULE_NOT_APPROVED"));
  assert.equal(byId.F7.open_decision.approved_mapping, null);
});

test("recorded conflicts and role disagreements are listed, not resolved", () => {
  const record = buildDocument();
  const byId = Object.fromEntries(record.factors.map((row) => [row.factor_id, row]));

  assert.equal(record.counts.recorded_conflicts, 8);
  assert.equal(record.factors.filter((row) => row.recorded_conflicts.length > 0).length, 6);
  assert.ok(byId.F22.recorded_conflicts.some((line) => /permission to store/.test(line)));
  assert.ok(byId.F8.recorded_conflicts.some((line) => /staged/.test(line)));
  assert.ok(byId.F12.recorded_conflicts.some((line) => /no band, no threshold/.test(line)));

  assert.deepEqual(
    record.role_disagreements_between_request_and_adjudication.map((row) => row.factor_id),
    ["F3", "F8", "F12", "F13", "F23", "F24"]
  );
  assert.deepEqual(record.role_disagreements_between_request_and_adjudication[0], {
    factor_id: "F3",
    request_role: "counted_elsewhere",
    adjudication_role: "direction",
  });
  assert.equal(byId.F3.role_agrees, false);
  assert.equal(byId.F3.request_role, "counted_elsewhere");
  assert.equal(byId.F3.book_role, "direction");
  assert.equal(byId.F1.role_agrees, true);
  assert.equal(byId.F7.role_agrees, true, "event_missing in the request reads as missing in the adjudication");
  assert.equal(byId.F17.role_agrees, true, "gate in the request reads as no_call in the adjudication");
});

test("the stage-3 document is reported as absent instead of being quoted", () => {
  const record = buildDocument();
  const governing = record.governing_adjudication;
  const output = governing.output_document;

  assert.equal(
    output.repo_path,
    "docs/research/final/usd/final-asset-analysis/USD_Asset_Level_Final_Adjudication_Stage3_2026-11-04.md"
  );
  assert.equal(output.commit, "ce300a2c");
  assert.equal(output.sha256, "7f71c76ff2f61db03be0b2ef2c4a13f4c4b1a03b496cc4a3fea73a266731ff76");
  assert.equal(output.bytes, 140703);
  assert.equal(output.lines, 780);
  assert.equal(output.registered_as_input, false);
  assert.equal(output.present_in_this_checkout, fs.existsSync(path.join(ROOT, output.repo_path)));
  assert.match(governing.chain_of_record, /not in this checkout/);
  assert.equal(governing.adjudication_date, "2026-11-04");
  assert.equal(governing.manifest.registered_inputs, 27);
  assert.equal(governing.manifest.factor_adjudications, 25);
  assert.equal(governing.manifest.final_stages, 2);
  assert.equal(governing.in_repo_rows.rows, 25);

  for (const row of record.factors) assert.equal(row.adjudication.path, DOC.adjudication, "every row is sourced in the repository");
  assert.equal(record.what_this_does_not_establish.length, 8);
  assert.ok(record.what_this_does_not_establish.some((line) => /PA-1 is unsigned/.test(line)));
  assert.ok(
    record.what_this_does_not_establish.some((line) => /521 sessions requested, 521 stored, 0 missing/.test(line))
  );
});

test("the committed record reproduces from its sources and the request is untouched", () => {
  const fresh = JSON.stringify(buildDocument(), null, 2) + "\n";
  const committed = readText(OUT_PATH).replace(/\r\n/g, "\n");
  assert.equal(committed, fresh);

  const request = readJson(DOC.request);
  const { request_sha256, ...rest } = request;
  const recomputed = crypto.createHash("sha256").update(JSON.stringify(rest)).digest("hex");
  assert.equal(recomputed, request_sha256, "the collection request fingerprint must be unchanged");
  assert.equal(buildDocument().request.request_sha256, request_sha256);
});
