"use strict";

// The Required-inputs checklist, held where a generated status table goes wrong.
//
// The table exists so a reader can see five things per factor without trusting prose: the source, what is stored,
// what is packaged, what an engine has loaded, and who owns the blocker. A generated table fails quietly by
// printing a cell from the wrong artefact, by dropping a factor, or by letting "packaged" read as "ready". Each
// test below pins one of those, including the intervention list's own citations.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..");
const read = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));

const checklist = require("../scripts/build_required_inputs_checklist");
const sealModule = require("../lib/layer1_backtesting/h1_dataset_seal");

const BUILT = checklist.build({ root: ROOT });
const COMMITTED = read(checklist.JSON_PATH);
const NOTE = fs.readFileSync(path.join(ROOT, checklist.NOTE_PATH), "utf8");
const FEED = read(checklist.FEED_PATH);

test("the committed checklist is exactly what a fresh build produces", () => {
  assert.deepEqual(COMMITTED, BUILT, "the committed checklist is not the builder's own output");
  assert.equal(COMMITTED.schema_version, "usd-l1-required-inputs-checklist-v1");
  assert.equal(COMMITTED.as_of, checklist.AS_OF);
  assert.equal(COMMITTED.sources.length, 4);
  for (const source of COMMITTED.sources) assert.match(source.sha256, /^[0-9a-f]{64}$/);
});

test("all 25 factors are present, in order, with an owner and a blocker on every row", () => {
  assert.equal(COMMITTED.rows.length, 25);
  assert.deepEqual(
    COMMITTED.rows.map((row) => row.factor),
    FEED.factors.map((row) => row.code)
  );
  for (const row of COMMITTED.rows) {
    assert.ok(row.owner.length > 0, `${row.factor} names no owner`);
    assert.ok(row.blocker.length > 0, `${row.factor} names no blocker`);
    assert.ok(row.source.access_state, `${row.factor} carries no access state`);
    assert.equal(row.stored.sessions_requested, 521, `${row.factor} names another window`);
  }
});

test("no factor is ready and no engine has loaded anything", () => {
  assert.equal(COMMITTED.summary.factors, 25);
  assert.equal(COMMITTED.summary.factors_ready, 0);
  assert.equal(COMMITTED.summary.engine_inputs_loaded, 0);
  assert.equal(COMMITTED.summary.factors_with_every_session_packaged, 0);
  for (const row of COMMITTED.rows) assert.equal(row.engine_input.state, "not_loaded", `${row.factor} claims a loaded input`);
  assert.equal(COMMITTED.not_claimed.length, 5);
});

test("a packaged input is never printed as a satisfied factor", () => {
  const sealSessions = sealModule.buildSeal({ root: ROOT }).window.sessions;
  for (const row of COMMITTED.rows) {
    for (const entry of row.packaged.inputs) {
      assert.equal(entry.sessions_requested, sealSessions);
      if (!entry.present) assert.equal(entry.sha256, null, `${row.factor} names bytes for an absent input`);
      if (entry.present) assert.match(entry.sha256, /^[0-9a-f]{64}$/);
    }
  }
  const packaged = COMMITTED.rows.filter((row) => row.packaged.any_input_packaged);
  assert.ok(packaged.length > 0, "no row points at a packaged input");
  assert.ok(NOTE.includes("a packaged input is *not* a satisfied factor"));
});

test("every mapped input is one the seal carries, and every unmapped factor says why", () => {
  const inputs = new Set(sealModule.INPUT_ORDER);
  for (const [factor, mapped] of Object.entries(checklist.FACTOR_INPUTS)) {
    for (const input of mapped) assert.ok(inputs.has(input), `${factor} maps to ${input}, which the seal does not carry`);
    if (!mapped.length) assert.ok(checklist.NO_BUNDLE_LANE[factor], `${factor} maps to no input and says nothing about it`);
  }
  assert.deepEqual(Object.keys(checklist.FACTOR_INPUTS).sort(), COMMITTED.rows.map((row) => row.factor).sort());
});

test("the three Astra answers appear on the rows they were asked for, marked as recorded and not applied", () => {
  const answered = COMMITTED.rows.filter((row) => row.astra_answer).map((row) => row.astra_answer.ask_id).sort();
  assert.deepEqual(answered, ["F10-IDENTITY", "F22-RIGHTS", "F3-CLOCK"]);
  assert.equal(COMMITTED.summary.astra_answers_recorded, 3);
  assert.equal(COMMITTED.summary.astra_status_changes, 0);
  for (const row of COMMITTED.rows.filter((entry) => entry.astra_answer)) {
    assert.equal(row.astra_answer.status, "answer_received");
    for (const key of ["register_status", "requirement_status", "factor_readiness", "storage", "engine_input"]) {
      assert.equal(row.astra_answer.changes[key], false, `${row.factor} moved ${key} on an answer`);
    }
  }
});

test("the personal intervention list cites files that exist and names an owner for each item", () => {
  assert.equal(COMMITTED.personal_actions.length, 7);
  const ids = COMMITTED.personal_actions.map((action) => action.id);
  assert.deepEqual(ids, ["PA-1", "PA-2", "PA-3", "PA-4", "PA-5", "PA-6", "PA-7"]);
  for (const action of COMMITTED.personal_actions) {
    assert.ok(["owner", "coordinator"].includes(action.owner), `${action.id} is nobody's`);
    assert.ok(action.evidence.length > 0, `${action.id} cites nothing`);
    for (const file of action.evidence_files) assert.ok(fs.existsSync(path.join(ROOT, file)), `${action.id} cites ${file}`);
  }
  const owners = COMMITTED.personal_actions.map((action) => action.owner);
  assert.ok(owners.includes("owner") && owners.includes("coordinator"));
  assert.ok(COMMITTED.personal_actions.some((action) => /ICE Data Indices/.test(action.what)));
  assert.ok(COMMITTED.personal_actions.some((action) => /n8n Cloud/.test(action.what)));
});

test("the note prints every factor, every action and the reproduce block", () => {
  for (const row of COMMITTED.rows) assert.ok(NOTE.includes(`**${row.factor}**`), `the note omits ${row.factor}`);
  for (const action of COMMITTED.personal_actions) assert.ok(NOTE.includes(action.id), `the note omits ${action.id}`);
  assert.ok(NOTE.includes("| Factor | Source identified | Stored | Packaged (v7) | Engine input | Blocker - owner |"));
  assert.ok(NOTE.includes("node scripts/seal_h1_dataset_version.js --check"));
  assert.ok(NOTE.split("\n").length > 100, "the note is too short to carry the table and the sections");
});

test("an absent artefact stops the build instead of printing a thinner table", () => {
  const builder = fs.readFileSync(path.join(ROOT, "scripts/build_required_inputs_checklist.js"), "utf8");
  assert.match(builder, /the checklist cannot be built from an absent artefact/);
  assert.match(builder, /does not reproduce/);
  assert.match(builder, /which is not in the checkout/);
});
