"use strict";

/**
 * The Historical data sources panel.
 *
 * The panel is generated, not maintained: its rows are the contract's declared series, its required-for column is
 * the contract's own joins, its access column is the gatherer's findings, its collection column is the measured
 * session audit and its connection column is the run's own provenance. These tests pin the five distinctions that
 * make it readable — approval is not access, collected is not covered, a missing measurement is not a zero, a
 * component is not the model, and a connection needs a recorded dataset the engine actually read.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  NOT_REPORTED,
  ACCESS_FINDING_BY_SERIES,
  UNRESOLVED_BY_SERIES,
  buildDataSources,
} = require("../lib/layer1_backtesting/data_sources");
const { buildCandidateSpec } = require("../lib/layer1_backtesting/model_candidate_spec");

const ROOT = path.resolve(__dirname, "..");
const readJson = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));

const CONTRACT = readJson("data/usd-layer1-inputs/contract-v1.json");
const WINDOW = readJson("data/usd-layer1-inputs/window-v1.json");
const STATUS = readJson("data/usd-layer1-backtester/input-status-v1.json");
const GATHERER = readJson("data/usd-layer1-inputs/gatherer-assignment-v1.json");
const ENGINE = readJson("data/usd-layer1-backtester/engine-v1.json");
const RUN = readJson("data/usd-layer1-backtester/run-v1.json");
const RETRIEVAL = readJson("data/usd-layer1-backtester/input-retrieval-v1.json");
const SPEC = readJson("data/usd-layer1-inputs/model-candidate-spec-v1.json");

const candidateSpec = buildCandidateSpec({ spec: SPEC, contract: CONTRACT, status: STATUS, window: WINDOW });
const PANEL = buildDataSources({
  contract: CONTRACT,
  window: WINDOW,
  status: STATUS,
  gatherer: GATHERER,
  engine: ENGINE,
  run: RUN,
  retrieval: RETRIEVAL,
  candidateSpec,
});

test("the rows are the contract's declared series, one each, with the panel's seven columns", () => {
  assert.equal(PANEL.rows.length, CONTRACT.series.length);
  assert.equal(new Set(PANEL.rows.map((row) => row.id)).size, PANEL.rows.length);
  assert.deepEqual(
    PANEL.columns,
    ["Source", "Required for", "Source decision", "Access", "Collected coverage", "Engine connection", "Blocker / next action"]
  );
  for (const row of PANEL.rows) {
    assert.ok(row.label && row.provider && row.instrument, `${row.id} needs a label, a provider and an instrument`);
    assert.ok(row.expand.exact_series.includes("→"), `${row.id} needs its exact series`);
    assert.ok(row.expand.evidence.required_from.includes("contract-v1.json"), `${row.id} must say where its requirement came from`);
  }
});

test("every H1 input the contract declares is named by a row, and factors are not counted as sources", () => {
  const named = new Set(PANEL.rows.flatMap((row) => row.required_for.h1_inputs));
  for (const input of CONTRACT.h1_inputs) assert.ok(named.has(input.key), `${input.key} is not named by any row`);
  assert.equal(PANEL.summary.required.series, PANEL.rows.length);
  assert.equal(PANEL.summary.required.denominator, PANEL.rows.length);
  assert.equal(PANEL.summary.required.factors, CONTRACT.factors.length);
  assert.notEqual(PANEL.summary.required.series, CONTRACT.factors.length);
});

test("approval, access, collection, verification and connection stay separate, each with a text label", () => {
  for (const row of PANEL.rows) {
    for (const key of ["approval", "access", "collection", "verification", "engine_connection"]) {
      assert.ok(row[key] && typeof row[key].state === "string", `${row.id} has no ${key} state`);
      assert.ok(typeof row[key].label === "string" && row[key].label.length > 0, `${row.id} ${key} has no text label`);
    }
    // An access finding is never an approval.
    assert.equal(row.access.is_an_approval, false);
  }
  assert.equal(PANEL.summary.approval.approved, 0);
  assert.equal(PANEL.summary.approval.denominator, PANEL.rows.length);
  assert.match(PANEL.rows[0].approval.detail, /review_approves_sources=false/);
});

test("a source with no measurement reports 'Not yet reported' rather than zero", () => {
  const unreported = PANEL.rows.filter((row) => row.collection.state === "not_reported");
  assert.ok(unreported.length > 0, "the panel must have at least one unmeasured source");
  for (const row of unreported) {
    assert.equal(row.collection.sessions, null);
    assert.equal(row.collection.label, NOT_REPORTED);
    assert.match(row.collection.detail, /nine H1 inputs|carries no measurement/);
  }
});

test("a licensed or absent series that still reports sessions carries a substitution warning", () => {
  const flagged = PANEL.rows.filter((row) => row.contradiction);
  assert.ok(flagged.length >= 1, "the licensed ICE series is measured under its own key, so it must say so");
  for (const row of flagged) {
    assert.ok(["absent", "licensed", "refused"].includes(row.access.state));
    assert.ok(row.collection.sessions > 0);
    assert.match(row.contradiction.verdict, /never one alone/);
  }
});

test("a connection needs a dataset file the run listed and a factor read on at least one morning", () => {
  const provenance = RUN.provenance.inputs.map((entry) => entry.path);
  const connected = PANEL.rows.filter((row) => row.engine_connection.connected);
  assert.ok(connected.length > 0);
  for (const row of connected) {
    assert.equal(row.engine_connection.state, "connected");
    assert.ok(provenance.includes(row.engine_connection.dataset), `${row.id} names a dataset the run did not list`);
    assert.ok(row.engine_connection.read_mornings > 0);
    assert.ok(row.engine_connection.file_digest && row.engine_connection.file_digest.length === 64);
    assert.match(row.expand.integration_proof, /factor access ids/);
  }
  for (const row of PANEL.rows.filter((entry) => entry.engine_connection.state === "consumed_dataset_unrecorded")) {
    assert.equal(row.engine_connection.connected, false);
  }
});

test("the DGS2 component and the complete model-input coverage keep their own denominators", () => {
  const dgs2 = PANEL.components.dgs2;
  const complete = PANEL.components.complete_model_input;
  assert.equal(dgs2.series, "h15_dgs2");
  assert.equal(dgs2.requested_sessions, 521);
  assert.equal(complete.sessions, 521);
  assert.equal(complete.ready, 0);
  assert.equal(dgs2.snapshot.sessions_with_a_package, 0, "the checkout snapshot is printed, not hidden");
  assert.equal(dgs2.runtime_reported.packages, 6, "the gatherer's runtime report is printed beside it");
  assert.match(dgs2.label, /not model-input coverage/);
});

test("the dataset versions the engine consumes are named with their digests, and none is the gatherer's", () => {
  const consumed = PANEL.dataset_versions.consumed_by_the_engine;
  assert.ok(consumed.length > 0);
  for (const entry of consumed) {
    assert.ok(entry.file && entry.digest && entry.digest.length === 64, `${entry.file} needs a digest`);
    assert.ok(entry.role, `${entry.file} needs its role`);
  }
  assert.equal(PANEL.dataset_versions.gatherer_stored.consumed_by_the_engine, false);
  assert.deepEqual(PANEL.dataset_versions.gatherer_stored.reported_dataset_versions, ["v1", "v2"]);
  assert.match(PANEL.dataset_versions.gatherer_stored.verdict, /no consumer change has been authorised/);
});

test("the twelve open decisions stay visible with an owner and the series each one affects", () => {
  assert.equal(PANEL.open_requirements.length, CONTRACT.unresolved.length);
  for (const entry of PANEL.open_requirements) {
    assert.ok(entry.owner && entry.next_action.length > 10, `${entry.id} needs an owner and a next action`);
    assert.ok(Array.isArray(entry.affects_series));
  }
  const ids = new Set(CONTRACT.unresolved.map((entry) => entry.id));
  for (const [series, decisions] of Object.entries(UNRESOLVED_BY_SERIES)) {
    assert.ok(CONTRACT.series.some((entry) => entry.id === series), `${series} is not a contract series`);
    for (const id of decisions) assert.ok(ids.has(id), `${id} is not a contract decision`);
  }
  for (const [series, key] of Object.entries(ACCESS_FINDING_BY_SERIES)) {
    assert.ok(GATHERER.source_access_state[key], `${key} is not a gatherer finding`);
    assert.ok(CONTRACT.series.some((entry) => entry.id === series));
  }
  assert.ok(PANEL.work_remaining.length > 0);
  for (const work of PANEL.work_remaining) assert.ok(work.owner && work.next_action);
});

test("fixtures are excluded from every count and the panel's own checks pass", () => {
  assert.equal(PANEL.fixtures.excluded_from_every_count, true);
  assert.deepEqual(PANEL.checks.failed, []);
  assert.equal(PANEL.checks.status, "PASS");
  assert.equal(PANEL.checks.results.length, 9);
  for (const result of PANEL.checks.results) {
    assert.ok(result.check && /^[a-z0-9_]+$/.test(result.check));
    assert.equal(typeof result.holds, "boolean");
    assert.ok(result.note && result.note.length > 0, `${result.check} reports no measurement`);
  }
  assert.ok(PANEL.as_of, "the panel must say when its evidence was updated");
});

