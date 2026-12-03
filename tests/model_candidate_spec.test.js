"use strict";

// The executable candidate specification: the committed JSON holds what a person decides, the module holds what must
// not be written by hand. These tests read committed artefacts only, so they fail if the specification and the
// repository disagree: a hand-written gate verdict, a moved period, a +24h session implementation, a tag nobody
// declared, a series reported as the headline denominator, or an input-less row the contract does not declare.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const specModule = require("../lib/layer1_backtesting/model_candidate_spec");
const { buildInputPath } = require("../lib/layer1_backtesting/input_path");

const ROOT = path.join(__dirname, "..");
const readJson = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));

const SPEC = readJson("data/usd-layer1-inputs/model-candidate-spec-v1.json");
const CONTRACT = readJson("data/usd-layer1-inputs/contract-v1.json");
const STATUS = readJson("data/usd-layer1-backtester/input-status-v1.json");
const WINDOW = readJson("data/usd-layer1-inputs/window-v1.json");
const INPUT_PATH = buildInputPath({
  run: readJson("data/usd-layer1-backtester/run-v1.json"),
  window: WINDOW,
  status: STATUS,
  contract: CONTRACT,
  book: readJson("config/usd_l1_factor_rulebook_v1.json"),
  rules: readJson("config/usd_l1_decision_rules_v1.json"),
  reconciliation: readJson("data/usd-layer1-backtester/input-reconciliation-v1.json"),
  decision: readJson("data/usd-layer1-backtester/decision-2024-01-03-challenger.json"),
  gatherer: readJson("data/usd-layer1-inputs/gatherer-assignment-v1.json"),
  gold: readJson("data/usd-layer1-inputs/gold-source-check-v1.json"),
});

const BUILT = specModule.buildCandidateSpec({
  spec: SPEC,
  contract: CONTRACT,
  status: STATUS,
  window: WINDOW,
  execution: INPUT_PATH.execution,
});

test("the committed specification carries every section and no placeholder", () => {
  for (const key of [
    "headline",
    "run_subject",
    "gates",
    "session",
    "rules",
    "reduced_candidate",
    "gold_requirements",
    "input_less_rows",
    "outcome_collection",
  ]) {
    assert.ok(SPEC[key], `the specification is missing ${key}`);
  }
  assert.equal(SPEC.research_only, true);
  const text = JSON.stringify(SPEC);
  for (const placeholder of ["TODO", "TBD", "FIXME", "lorem", "XXX"]) {
    assert.equal(text.includes(placeholder), false, `the specification still contains ${placeholder}`);
  }
});

test("the headline answer is derived from the gates, not written", () => {
  const answer = BUILT.headline.answer;
  assert.equal(answer.question, "Can the selected model run on the selected period?");
  assert.equal(answer.holds, false);
  assert.deepEqual(answer.gates_that_hold, ["M4", "M6"]);
  assert.deepEqual(answer.gates_that_fail, ["M1", "M2", "M3", "M5"]);
  assert.equal(answer.first_blocking_gate.id, "M1");
  assert.equal(BUILT.gates.find((gate) => gate.id === "M1").holds, false);
  assert.match(answer.answer, /^No: the run stops at M1/);
  // Each verdict carries the evidence it was read from, so a reader can check it without trusting the sentence.
  for (const gate of BUILT.gates) {
    assert.ok(gate.evidence.length > 20, `${gate.id} has no evidence`);
  }
});

test("the period resolves on its own two boundaries, and a +24h shortcut is caught", () => {
  const coverage = BUILT.session.coverage;
  assert.equal(coverage.sessions, 521);
  assert.equal(coverage.calendar_days_resolved, 730);
  assert.equal(coverage.chain_breaks.length, 0);
  assert.equal(coverage.sessions_that_are_not_24_hours.length, 0);
  assert.equal(coverage.holds, true);
  // The shortcut disagrees on exactly the four Saturday starts that contain a London clock change, and none of them
  // is an eligible session: a session count can never show this defect.
  assert.equal(coverage.disagrees_with_cutoff_plus_24h.length, 4);
  const hours = coverage.disagrees_with_cutoff_plus_24h.map((day) => day.window_hours).sort();
  assert.deepEqual(hours, [23, 23, 25, 25]);
  assert.equal(coverage.disagrees_with_cutoff_plus_24h.every((day) => day.is_session === false), true);
  // A hand-built chain that adds 24 hours is reported, not replayed.
  const broken = [
    { date: "2026-03-28", cutoff_at_utc: "2026-03-28T05:00:00.000Z", endpoint_at_utc: "2026-03-29T05:00:00.000Z", window_hours: 24 },
    { date: "2026-03-29", cutoff_at_utc: "2026-03-29T04:00:00.000Z", endpoint_at_utc: "2026-03-30T04:00:00.000Z", window_hours: 24 },
  ];
  const breaks = specModule.chainBreaks(broken);
  assert.equal(breaks.length, 1);
  assert.equal(breaks[0].date, "2026-03-28");
  assert.equal(breaks[0].next_cutoff_at_utc, "2026-03-29T04:00:00.000Z");
});


test("both clock changes in every year of the period are tested, and an undeclared year is refused", () => {
  const transitions = SPEC.session.dst_transitions_inside_the_period;
  assert.equal(transitions.length, 4);
  const tests = specModule.dstTests(transitions);
  assert.equal(tests.length, 4);
  for (const entry of tests) {
    assert.notEqual(entry.kind, "not_declared", `${entry.transition} is not declared by the session contract`);
    assert.equal(entry.holds, true, JSON.stringify(entry, null, 2));
    assert.equal(entry.saturday.is_session, false);
    assert.equal(entry.saturday.cutoff_abbrev === entry.saturday.endpoint_abbrev, false);
    assert.equal(entry.friday.window_hours, 24);
    assert.equal(entry.monday.window_hours, 24);
  }
  // A transition the session contract does not declare is refused rather than guessed. The table covers 2023-2027,
  // so 2028 is deliberately outside it: the module must say so instead of assuming the last Sunday in March.
  const [outside] = specModule.dstTests(["2028-03-26T01:00:00Z"]);
  assert.equal(outside.kind, "not_declared");
  assert.equal(outside.holds, false);
});

test("every rule carries one of the two tags the specification declares", () => {
  assert.deepEqual(specModule.SPEC_TAGS, ["research_supported", "proposed"]);
  assert.deepEqual(BUILT.rule_counts, { research_supported: 7, proposed: 4 });
  for (const rule of BUILT.rules) {
    assert.ok(specModule.TAG_LABELS[rule.tag], `${rule.id} carries an unknown tag`);
    assert.ok(rule.tag_label.length > 20);
  }
  assert.throws(
    () =>
      specModule.buildCandidateSpec({
        spec: Object.assign({}, SPEC, { rules: [{ id: "X1", tag: "settled", statement: "no", evidence: "no" }] }),
        contract: CONTRACT,
        status: STATUS,
        window: WINDOW,
        execution: INPUT_PATH.execution,
      }),
    /not one of research_supported, proposed/,
  );
});

test("the seven input-less rows are the contract's own factors, one visible line each", () => {
  assert.equal(BUILT.input_less_rows.length, CONTRACT.counts.factors_without_inputs);
  assert.equal(BUILT.input_less_rows.length, 7);
  const factorIds = new Set(CONTRACT.factors.map((factor) => factor.id));
  for (const row of BUILT.input_less_rows) {
    assert.ok(factorIds.has(row.id), `${row.id} is not a declared factor`);
    assert.ok(row.effect_on_the_run.length > 20);
    assert.ok(row.measurable_with.length > 10);
  }
  // The one row that still measures keeps its distinction from the six that do not.
  assert.deepEqual(
    BUILT.input_less_rows.filter((row) => row.measured_now).map((row) => row.id),
    ["live.f8-fed-bias"],
  );
});

test("the nine H1 series are reported beside the headline, never as its denominator", () => {
  const series = BUILT.h1_series_coverage.series;
  assert.equal(series.length, CONTRACT.counts.h1_inputs);
  assert.equal(series.length, 9);
  for (const row of series) {
    assert.equal(row.sessions, 521);
    assert.equal(typeof row.eligible, "number");
    assert.ok(row.code.length > 0);
  }
  assert.equal(BUILT.h1_series_coverage.ready_mornings.ready, 0);
  assert.equal(BUILT.h1_series_coverage.ready_mornings.sessions, 521);
  // The headline counts gates, and its answer names no series at all.
  assert.equal(BUILT.headline.answer.answer.includes("vix"), false);
});

test("the reduced candidate names all nine series once and claims no call", () => {
  const reduced = BUILT.reduced_candidate;
  assert.equal(reduced.id, "usd-l1-reduced-6-series-v1");
  assert.equal(reduced.produces_a_call, false);
  assert.deepEqual(reduced.includes, ["vix", "front", "spread", "real", "broad", "qqq"]);
  assert.deepEqual(reduced.excludes.map((row) => row.input), ["ice", "gold", "calendar"]);
  assert.equal(reduced.includes.length + reduced.excludes.length, CONTRACT.counts.h1_inputs);
});

test("every join the specification depends on is checked and passes", () => {
  assert.deepEqual(BUILT.checks.failed, []);
  assert.equal(BUILT.checks.status, "PASS");
  assert.equal(BUILT.checks.ok, true);
  assert.equal(BUILT.checks.results.length, 10);
  // Every check names itself, says what it joins and reports the number it measured, like the input path's own block.
  for (const result of BUILT.checks.results) {
    assert.ok(result.check && /^[a-z0-9_]+$/.test(result.check), `${result.check} is not a slug`);
    assert.ok(result.what.length > 10, `${result.check} does not say what it joins`);
    assert.equal(typeof result.holds, "boolean");
    assert.ok(result.note && result.note.length > 0, `${result.check} reports no measurement`);
  }
  assert.equal(new Set(BUILT.checks.results.map((result) => result.check)).size, 10);
  // The outcome task is the measured gap, not a shorter period.
  assert.equal(BUILT.outcome_collection.sessions, WINDOW.outcome_coverage.sessions_without_outcome);
  assert.equal(BUILT.outcome_collection.last_committed_outcome, WINDOW.outcome_coverage.last_committed_session);
  // Every open decision is carried through with its next action, so nothing is silently closed.
  assert.equal(BUILT.open_decisions.length, CONTRACT.unresolved.length);
  for (const entry of BUILT.open_decisions) assert.ok(entry.next_action.length > 10, `${entry.id} has no next action`);
  // And the specification is research only.
  assert.equal(BUILT.research_only, true);
});

test("the failing readiness gates are published apart, each explained in plain English and owned", () => {
  const gates = BUILT.readiness_gates;
  assert.equal(gates.total, BUILT.gates.length);
  assert.equal(gates.failed_count, BUILT.gates.filter((gate) => !gate.holds).length);
  assert.equal(gates.holding_count, BUILT.gates.filter((gate) => gate.holds).length);
  assert.equal(gates.failed_count + gates.holding_count, gates.total);
  assert.equal(gates.failed.length, gates.failed_count);
  assert.match(gates.headline, /^4 of 6 readiness gates fail; the run stops at M1\.$/);

  // A failing gate is a task, not an unanswered owner decision: it carries the work that would close it.
  for (const gate of gates.failed) {
    assert.equal(BUILT.gates.find((entry) => entry.id === gate.id).holds, false);
    assert.ok(gate.plain && gate.plain.length > 40, `${gate.id} needs a plain-English sentence`);
    assert.ok(gate.owner && gate.owner.length > 0, `${gate.id} needs an owner`);
    assert.ok(gate.why_it_fails.length > 20, `${gate.id} needs the measured evidence`);
    assert.ok(gate.next_action.work.length > 10, `${gate.id} needs the work that closes it`);
    assert.ok(gate.next_action.implementation.length > 20, `${gate.id} needs how that work lands`);
  }
  // A gate that holds is never listed as failing, and it still explains itself.
  for (const gate of gates.holding) {
    assert.equal(BUILT.gates.find((entry) => entry.id === gate.id).holds, true);
    assert.ok(gate.plain && gate.plain.length > 40, `${gate.id} needs a plain-English sentence`);
  }
  assert.deepEqual(gates.failed.map((gate) => gate.id), ["M1", "M2", "M3", "M5"]);
  assert.deepEqual(gates.holding.map((gate) => gate.id), ["M4", "M6"]);
  // The verdict is derived, never typed: the headline answer names the same first blocker.
  assert.equal(BUILT.headline.answer.first_blocking_gate.id, gates.failed[0].id);
  assert.equal(BUILT.headline.answer.gates_that_fail.length, gates.failed_count);
});
