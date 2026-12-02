/**
 * The input reconciliation artefact.
 *
 * These tests guard the single artefact that publishes the eight corrections: that the three build
 * components stay apart, that no demonstration count is added to coverage, that every status vocabulary
 * keeps its own words, that the definition and the gatherer are counted separately, that the gatherer's
 * progress contract is enforced by the module rather than described in prose, and that the committed
 * artefact is a rebuild of the committed inputs.
 */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  SCHEMA_VERSION,
  TARGET,
  COMPONENT_STATES,
  buildDocument,
  compareAgainstFile,
} = require("../scripts/build_input_reconciliation");

const ROOT = path.resolve(__dirname, "..");

function readJson(relative) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));
}

const context = {
  status: readJson("data/usd-layer1-backtester/input-status-v1.json"),
  contract: readJson("data/usd-layer1-inputs/contract-v1.json"),
  decision: readJson("data/usd-layer1-backtester/decision-2024-01-03-challenger.json"),
  parity: readJson("data/usd-layer1-backtester/parity-v1.json"),
  cloudEvidence: readJson("data/usd-layer1-backtester/n8n-execution-evidence-v1.json"),
  generatedAt: "2026-01-01T00:00:00.000Z",
};

const document = buildDocument(context);

test("the artefact publishes eight corrections and every check they name exists", () => {
  assert.equal(document.schema_version, SCHEMA_VERSION);
  assert.equal(document.research_only, true);
  assert.equal(document.corrections.length, 8);
  assert.equal(new Set(document.corrections.map((correction) => correction.id)).size, 8);

  const sectionNames = new Set(Object.keys(document));
  const checkNames = new Set(document.checks.results.map((result) => result.check));
  for (const correction of document.corrections) {
    const section = correction.answered_in.split("#")[0];
    assert.ok(sectionNames.has(section), `${correction.id} points at a missing section ${section}`);
    assert.ok(checkNames.has(correction.check), `${correction.id} points at a missing check ${correction.check}`);
    assert.ok(correction.wrong.length > 20 && correction.answer.length > 20, `${correction.id} is too thin`);
  }
});

test("the four build components stay apart, and broker execution stays absent", () => {
  assert.equal(document.components.length, 4);
  assert.deepEqual(
    document.components.map((component) => component.id),
    ["interface", "controller_connection", "controller_execution", "broker_execution"]
  );
  for (const component of document.components) {
    assert.ok(COMPONENT_STATES.includes(component.state), `${component.id} state ${component.state}`);
    assert.ok(component.does_not_show.length > 0, `${component.id} claims everything`);
  }
  const controller = document.components.find((component) => component.id === "controller_execution");
  assert.equal(controller.state, "demonstrated_with_synthetic_data");
  assert.match(controller.does_not_show.join(" "), /intended model/);
  const broker = document.components.find((component) => component.id === "broker_execution");
  assert.equal(broker.state, "absent");
  assert.match(broker.absence_basis, /no artefact carries an order id or a broker receipt/);
});


test("no demonstration count is added to coverage", () => {
  const { control, coverage, denominator, blocker_signatures: signatures } = document.demonstrations;
  assert.equal(control.counts_as_coverage, false);
  assert.equal(control.scope, `vix: 1 of ${denominator.inputs_declared} declared inputs`);
  assert.equal(coverage.ready_mornings, 0);
  assert.equal(coverage.ready_mornings + coverage.blocked_mornings, denominator.sessions);
  assert.ok(control.ready > coverage.ready_mornings, "the control must not become coverage");
  assert.equal(signatures.sessions, denominator.sessions);
  assert.ok(signatures.profiles > 0);
  assert.ok(document.demonstrations.reconciliation.every((entry) => entry.holds === true));
});

test("every status vocabulary keeps its own words", () => {
  const inventory = document.status_inventory;
  assert.equal(inventory.vocabularies.length, 6);
  assert.equal(new Set(inventory.vocabularies.map((entry) => entry.id)).size, 6);
  for (const entry of inventory.vocabularies) {
    assert.ok(entry.values.length > 0, `${entry.id} has no values`);
    assert.ok(entry.not_to_be_confused_with.length > 0, `${entry.id} does not say what it is not`);
  }
  const rung = inventory.vocabularies.find((entry) => entry.id === "rung");
  assert.equal(Object.keys(rung.counts).length, rung.values.length + 1, "eligible is a total, not a rung");
  assert.ok(inventory.collisions.length >= 3);
});

test("the definition and the gatherer are counted separately", () => {
  const gap = document.definition_gap;
  const factors = gap.definition.factors;
  assert.equal(factors.declared, 25);
  assert.equal(factors.with_inputs + factors.without_inputs, factors.declared);
  assert.equal(factors.without_inputs, 7);
  assert.equal(gap.definition.series.declared, 17);
  const byReachability = Object.values(gap.definition.series.by_reachability).reduce((sum, count) => sum + count, 0);
  assert.equal(byReachability, gap.definition.series.declared);
  assert.equal(gap.definition.inputs.declared, 9);
  assert.equal(gap.gatherer.sources, 8);
  assert.equal(gap.gatherer.bundles_on_disk.length + gap.gatherer.bundles_absent.length, 9);
  assert.ok(gap.named_gaps.some((entry) => entry.id === "bundles_absent"));
  assert.ok(gap.named_gaps.some((entry) => entry.id === "series_not_reachable"));
});


test("the progress contract is enforced by the module, not described by the artefact", () => {
  const progress = document.progress_contract;
  assert.equal(progress.states.length, 7);
  assert.equal(progress.terminal_states.length, 4);
  assert.equal(Object.keys(progress.state_meaning).length, 7);
  assert.equal(Object.keys(progress.distinctions).length, 3);
  assert.deepEqual(progress.demonstration.summary.by_state, {
    planned: 0,
    fetching: 0,
    partial: 1,
    complete: 1,
    missing: 0,
    blocked: 1,
    failed: 0,
  });
  assert.equal(progress.demonstration.summary.inputs_pending, 1);
  assert.match(progress.demonstration.line, /partial 1, complete 1, blocked 1/);
  assert.equal(progress.measured_progress_today.published_during_a_fetch, false);
  assert.ok(progress.not_published.length >= 3);
});

test("the handoff reaches a recorded decision and says what it is not", () => {
  const handoff = document.handoff;
  assert.equal(handoff.chain.length, 5);
  assert.equal(handoff.recorded_decision.status, "abstained");
  assert.equal(handoff.recorded_decision.direction, "NO_CALL");
  assert.equal(handoff.recorded_decision.receipted_complete, false);
  assert.equal(handoff.recorded_decision.usable_mechanisms, 1);
  assert.equal(handoff.recorded_decision.minimum_inputs, 6);
  assert.equal(handoff.recorded_decision.missing_inputs.length, 8);
  assert.ok(handoff.does_not_show.some((line) => /order, a fill or a position/.test(line)));
  assert.ok(handoff.reproduce.length >= 2);
});

test("every check passes and the committed artefact is a rebuild of the committed inputs", () => {
  assert.equal(document.checks.ok, true);
  for (const result of document.checks.results) {
    assert.equal(result.holds, true, `${result.check}: ${result.note}`);
  }
  assert.deepEqual(compareAgainstFile(document, readJson(TARGET)), []);
});
