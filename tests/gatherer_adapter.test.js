"use strict";

/**
 * The gatherer-to-engine adapter.
 *
 * The adapter is the one place where this repository reads the gatherer's output as an engine would. Its value is
 * that it refuses rather than coerces: no package, a package whose observation is dated after the cutoff, and a
 * session the calendar does not resolve all produce a named refusal instead of a value. These tests pin that, pin the
 * development-run label, and pin the two gates that still stop a call.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { readSession, buildAdapterRun, SERIES, H1_INPUT } = require("../lib/layer1_backtesting/gatherer_adapter");
const session = require("../backtester/lib/usd_session_engine_interface");

const ROOT = path.resolve(__dirname, "..");
const readJson = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));

const GATHERER = readJson("data/usd-layer1-inputs/gatherer-assignment-v1.json");
const CONTRACT = readJson("data/usd-layer1-inputs/contract-v1.json");
const STATUS = readJson("data/usd-layer1-backtester/input-status-v1.json");
const WINDOW = readJson("data/usd-layer1-inputs/window-v1.json");
const SPEC = readJson("data/usd-layer1-inputs/model-candidate-spec-v1.json");

const PACKAGE = {
  value: 4.63,
  observation_date: "2026-11-20",
  dataset_version: 3,
  package_id: "us_2y_yield-831060aee41e3e39",
  sha256: "831060aee41e3e391e93ec3693a5357776225343a151701480f46277b4d9fded",
};

test("a stored package is read against the session contract's own cutoff", () => {
  const read = readSession(PACKAGE, "2026-11-23");
  const resolved = session.resolveSession(Date.parse("2026-11-23T00:00:00Z"));
  assert.equal(read.available, true);
  assert.equal(read.value, 4.63);
  assert.equal(read.cutoff_at_utc, resolved.cutoff_at_utc);
  assert.equal(read.endpoint_at_utc, resolved.endpoint_at_utc);
  assert.equal(read.package_id, PACKAGE.package_id);
  assert.equal(read.dataset_version, 3);
  assert.equal(read.sha256, PACKAGE.sha256);
});

test("a session with no package is refused by name, not filled", () => {
  const read = readSession(undefined, "2024-12-02");
  assert.equal(read.available, false);
  assert.equal(read.reason, "no_package");
  assert.match(read.detail, /names no package/);
  assert.equal(read.value, undefined);
});

test("a value dated after the cutoff is refused: the point-in-time rule survives the handover", () => {
  const read = readSession(Object.assign({}, PACKAGE, { observation_date: "2026-12-01" }), "2026-11-30");
  assert.equal(read.available, false);
  assert.equal(read.reason, "observation_after_cutoff");
  assert.match(read.detail, /2026-12-01/);
  assert.equal(read.value, undefined);
  // A value dated on the cutoff day itself is allowed; the boundary is not shifted.
  const sameDay = readSession(Object.assign({}, PACKAGE, { observation_date: "2026-11-30" }), "2026-11-30");
  assert.equal(sameDay.available, true);
});

test("the adapter run consumes the manifest's packages and names their versions", () => {
  const candidateSpec = { run_subject: { state: "UNRESOLVED", proposed_until_decided: "usd_l1_25f_h1" } };
  const run = buildAdapterRun({ gatherer: GATHERER, contract: CONTRACT, status: STATUS, window: WINDOW, candidateSpec });
  const manifest = GATHERER.runtime_evidence.manifest;
  assert.equal(run.schema_version, "usd-l1-gatherer-adapter-run-v1");
  assert.equal(run.development_run, true);
  assert.match(run.label, /not a backtest/);
  assert.equal(run.built_from.manifest_run_id, manifest.run_id);
  assert.equal(run.built_from.dataset_version, 3);
  assert.equal(run.series.id, SERIES);
  assert.equal(run.series.h1_input, H1_INPUT);
  assert.equal(run.consumed_packages.length, manifest.packages.count);
  assert.equal(run.reads.filter((read) => read.available).length, manifest.packages.count);
  assert.equal(run.coverage.packaged_sessions, 6);
  assert.equal(run.coverage.requested_sessions, 521);
});

test("the two gates that stop a call are reported as failing, not as footnotes", () => {
  const run = buildAdapterRun({ gatherer: GATHERER, contract: CONTRACT, status: STATUS, window: WINDOW, candidateSpec: null });
  const byId = new Map(run.gates.map((gate) => [gate.id, gate]));
  assert.equal(byId.get("G1_package_readable").holds, true);
  assert.equal(byId.get("G2_refuses_out_of_time_values").holds, true);
  assert.equal(byId.get("G3_missing_inputs").holds, false);
  assert.equal(byId.get("G4_model_definition").holds, false);
  assert.equal(run.cannot_produce_a_call, true);
  assert.match(run.why_no_call, /G3_missing_inputs/);
  assert.match(run.why_no_call, /G4_model_definition/);
  // It never claims the engine consumed the gatherer's data.
  assert.ok(run.what_it_does_not_prove.some((line) => /engine consumes/.test(line)));
  assert.ok(run.what_it_does_not_prove.some((line) => /six of 521/.test(line)));
});

test("the adapter run is reproducible: no clock, no network, same answer twice", () => {
  const candidateSpec = { run_subject: { state: "UNRESOLVED", proposed_until_decided: "usd_l1_25f_h1" } };
  const once = buildAdapterRun({ gatherer: GATHERER, contract: CONTRACT, status: STATUS, window: WINDOW, candidateSpec });
  const twice = buildAdapterRun({ gatherer: GATHERER, contract: CONTRACT, status: STATUS, window: WINDOW, candidateSpec });
  assert.deepEqual(once, twice);
  // The period in the window artefact is the one the refusal control asks about.
  assert.equal(once.refusals[0].session_date, WINDOW.window.first_session);
});
