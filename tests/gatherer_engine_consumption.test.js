"use strict";

/**
 * The engine module, read over the gatherer's stored sessions.
 *
 * This is a development run, not the engine's run: one input of nine, over the six sessions the gatherer has stored,
 * with no label, no score, no backtest and no call. These tests pin that boundary, pin that the value the panel prints
 * is read back out of the engine's own access record rather than out of what this module sent, and pin that an
 * unreadable or late-stamped package never reaches the engine at all.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { buildAdapterRun } = require("../lib/layer1_backtesting/gatherer_adapter");
const { buildCandidateSpec } = require("../lib/layer1_backtesting/model_candidate_spec");
const {
  SCHEMA_VERSION,
  ENGINE_INPUT_KEY,
  ENGINE_MODULE,
  PUBLISH_STATES,
  businessDaysAfter,
  eligibilityOf,
  consumeDevelopmentDataset,
} = require("../lib/layer1_backtesting/gatherer_engine_consumption");
const engineV1 = require("../backtester/lib/usd_layer1_backtester/engine_v1");

const ROOT = path.resolve(__dirname, "..");
const readJson = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));

const CONTRACT = readJson("data/usd-layer1-inputs/contract-v1.json");
const WINDOW = readJson("data/usd-layer1-inputs/window-v1.json");
const STATUS = readJson("data/usd-layer1-backtester/input-status-v1.json");
const GATHERER = readJson("data/usd-layer1-inputs/gatherer-assignment-v1.json");
const ENGINE = readJson("data/usd-layer1-backtester/engine-v1.json");
const SPEC = readJson("data/usd-layer1-inputs/model-candidate-spec-v1.json");

const candidateSpec = buildCandidateSpec({ spec: SPEC, contract: CONTRACT, status: STATUS, window: WINDOW });
const ADAPTER = buildAdapterRun({ gatherer: GATHERER, contract: CONTRACT, status: STATUS, window: WINDOW, candidateSpec });
const RECORD = consumeDevelopmentDataset({ adapterRun: ADAPTER, contract: CONTRACT, engine: ENGINE });

test("the record is published as a development run in the artefact itself", () => {
  assert.equal(RECORD.schema_version, SCHEMA_VERSION);
  assert.equal(RECORD.development_run, true);
  assert.equal(RECORD.read_only, true);
  assert.match(RECORD.label, /development run/);
  assert.match(RECORD.label, /not the engine's run/);
  assert.match(RECORD.label, /no label, no score and no call/);
  assert.equal(RECORD.ok, true, RECORD.checks.filter((entry) => entry.state !== "held").map((entry) => entry.id).join(", "));
  const states = RECORD.checks.map((entry) => [entry.id, entry.state]);
  assert.deepEqual(states, [
    ["C1_the_engine_read_the_stored_value", "held"],
    ["C2_no_value_was_carried_forward", "held"],
    ["C3_the_run_cannot_be_scored", "held"],
    ["C4_the_run_is_labelled_a_development_run", "held"],
    ["C5_the_controller_path_read_the_stored_dataset", "held"],
    ["C6_the_refusal_belongs_to_the_book_not_to_h1", "held"],
  ]);
  for (const entry of RECORD.checks) assert.ok(entry.question && entry.evidence && entry.owner);
});

test("the refusal is the book's rule, and H1's own rule is recorded as absent rather than borrowed", () => {
  const identity = RECORD.model_identity;
  assert.equal(identity.rules_applied.key, "usd_candidate_25f_v1");
  assert.equal(identity.rules_applied.rules_file, "config/usd_l1_decision_rules_v1.json");
  assert.equal(identity.rules_applied.voting_signals, 12);
  assert.equal(identity.rules_applied.families, 6);
  assert.equal(identity.rules_applied.eligibility.min_usable_signals, 6);
  assert.equal(identity.rules_applied.eligibility.min_usable_families, 4);
  // The numbers the record prints are the numbers the frozen file holds, not a copy typed into the module.
  const frozen = readJson("config/usd_l1_decision_rules_v1.json");
  assert.equal(identity.rules_applied.eligibility.min_usable_signals, frozen.eligibility.min_usable_signals);
  assert.equal(identity.rules_applied.eligibility.min_usable_families, frozen.eligibility.min_usable_families);
  assert.equal(identity.rules_applied.voting_signals, frozen.families.reduce((n, f) => n + f.signals.length, 0));

  // The selected model declares no decision rule at all, and the record says so instead of borrowing the book's.
  assert.equal(identity.selected_model.key, "usd_l1_25f_h1");
  assert.equal(identity.selected_model.decision_rules, null);
  assert.equal(identity.selected_model.decision_rules_declared_null, true);
  assert.equal(identity.h1_validated, false);
  assert.match(identity.h1_validation_reason, /no frozen decision rule/);
  assert.match(identity.statement, /belongs to usd_candidate_25f_v1/);
  assert.match(identity.statement, /says nothing about H1/);
  // The refusal is never reported as an H1 verdict, on the check or in the claim lists.
  const c3 = RECORD.checks.find((entry) => entry.id === "C3_the_run_cannot_be_scored");
  assert.match(c3.evidence, /usd_candidate_25f_v1/);
  assert.match(c3.owner, /not usd_l1_25f_h1/);
  for (const claim of RECORD.what_it_does_not_prove) {
    if (/H1/.test(claim)) assert.match(claim, /cannot produce an H1 verdict|absent H1 decision rule/);
  }
});

test("the six stored sessions reach the engine through the controller's own input path", () => {
  const run = RECORD.controller_run;
  assert.ok(run, "no controller run was recorded");
  assert.equal(run.development_run, true);
  assert.match(run.label, /development run/);
  assert.match(run.controller_version, /^usd-l1-backtest-controller-v1$/);
  assert.match(run.run_id, /^run-[0-9a-f]{12}$/);
  assert.equal(run.run_id_basis.includes("sha256"), true);
  assert.equal(run.validation_mode, "structural");
  // The model the controller resolved is the book that owns the rule, and the run says so.
  assert.equal(run.model.key, "usd_candidate_25f_v1");
  assert.equal(run.model.owns_the_eligibility_rule, true);
  assert.equal(run.selected_model.key, "usd_l1_25f_h1");
  // Dataset versions, package ids and session dates are the stored ones.
  assert.deepEqual(run.dataset.dataset_versions, [3]);
  assert.equal(run.dataset.packages.length, 6);
  assert.deepEqual(run.dataset.packages, ADAPTER.reads.map((read) => read.package_id));
  assert.deepEqual(run.dataset.session_dates, ADAPTER.reads.map((read) => read.session_date));
  assert.equal(run.dataset.sessions, 6);
  // Consumption evidence: the controller offered six, the engine read six, and no call was made.
  assert.equal(run.consumption.sessions_offered, 6);
  assert.equal(run.consumption.sessions_read_by_engine, 6);
  assert.equal(run.consumption.sessions_blocked_by_controller, 0);
  assert.equal(run.consumption.calls, 0);
  assert.equal(run.consumption.pooled.no_call, 24, "four markets x six mornings, every one a no-call");
  assert.equal(run.consumption.pooled.scored, 0);
  // The run id is derived, not assigned: the same inputs reproduce it.
  const again = consumeDevelopmentDataset({ adapterRun: ADAPTER, contract: CONTRACT, engine: ENGINE });
  assert.equal(again.controller_run.run_id, run.run_id);
});

test("the module this run calls is the module the repository publishes", () => {
  assert.equal(RECORD.engine.module, ENGINE_MODULE);
  assert.equal(RECORD.engine.version, engineV1.VERSION);
  assert.equal(RECORD.engine.version, ENGINE.engine_version);
  assert.equal(RECORD.engine.book_version, engineV1.BOOK_VERSION);
  assert.equal(RECORD.engine.decision_version, engineV1.DECISION_VERSION);
  assert.equal(RECORD.engine.same_as_published, true);
  // A different published version is reported as a difference, not quietly accepted.
  const drifted = consumeDevelopmentDataset({ adapterRun: ADAPTER, contract: CONTRACT, engine: { engine_version: "some-other-build" } });
  assert.equal(drifted.engine.same_as_published, false);
  assert.equal(drifted.engine.published_artefact_version, "some-other-build");
});

test("the engine reads the stored value out of its own access record, session by session", () => {
  assert.equal(RECORD.dataset.engine_input_key, ENGINE_INPUT_KEY);
  assert.equal(RECORD.dataset.engine_input_key, "us_2y_yield");
  assert.equal(RECORD.dataset.series, ADAPTER.series.id);
  assert.equal(RECORD.run.sessions_offered, ADAPTER.reads.length);
  assert.equal(RECORD.run.sessions_offered, 6);
  assert.equal(RECORD.run.sessions_consumed, 6);
  assert.equal(RECORD.run.sessions_ineligible, 0);
  assert.deepEqual(RECORD.run.reading_states, { fresh: 6 });
  assert.deepEqual(RECORD.dataset.dataset_versions, [3]);
  assert.equal(RECORD.dataset.packages.length, 6);
  for (const session of RECORD.sessions) {
    const read = ADAPTER.reads.find((entry) => entry.session_date === session.session_date);
    assert.ok(read, `${session.session_date} is not a session the adapter read`);
    assert.equal(session.reading.seen, true, `${session.session_date} was not read by the engine's access layer`);
    assert.equal(session.reading.value, read.value, "the engine must read the stored value, not a substitute");
    assert.equal(session.reading.print_date, read.observation_date);
    assert.equal(session.sent.value, read.value);
    assert.equal(session.sent.print_date, read.observation_date);
    assert.equal(session.package_id, read.package_id);
    assert.equal(session.dataset_version, read.dataset_version);
    assert.ok(session.reading.staleness_business_days <= session.reading.max_age_business_days);
    assert.equal(session.reading.staleness_business_days, businessDaysAfter(read.observation_date, read.session_date));
  }
});

test("every consumed morning is refused, with the refusal recorded reason by reason", () => {
  assert.deepEqual(RECORD.run.outcomes, { allowed: 0, abstained: 0, blocked: 6 });
  assert.equal(RECORD.run.any_call, 0);
  assert.equal(RECORD.run.errors, 0);
  for (const session of RECORD.sessions) {
    assert.equal(session.outcome, "blocked");
    assert.equal(session.direction, "NO_CALL");
    assert.match(session.verdict, /refused the morning/);
    assert.ok(session.blocked_factors > 0, `${session.session_date} reports no blocked factor`);
    assert.ok(session.checks.length > 0, `${session.session_date} records no engine check`);
    assert.ok(session.fired_rules.length > 0, `${session.session_date} names no fired rule`);
    for (const factor of session.reading.factors) assert.equal(factor.may_vote, false, `${factor.id} voted on one input`);
    // No label, no score and no backtest is carried on a session.
    assert.equal(session.label, undefined);
    assert.equal(session.score, undefined);
    assert.equal(session.backtest, undefined);
  }
});

test("one input of nine reaches a minority of the book's factors and cannot carry the book", () => {
  const coverage = RECORD.model_coverage;
  assert.equal(coverage.engine_inputs_staged, 1);
  assert.equal(coverage.declared_inputs, CONTRACT.h1_inputs.length);
  assert.equal(coverage.factors_reading_the_input.length, 3);
  assert.ok(coverage.book_factors > coverage.factors_reading_the_input.length);
  assert.equal(coverage.incomplete, true);
  for (const id of coverage.factors_reading_the_input) {
    assert.ok(RECORD.sessions[0].reading.factors.some((factor) => factor.id === id), `${id} is not on the access record`);
  }
});

test("business days are the weekdays strictly after the print, and never negative", () => {
  assert.equal(businessDaysAfter("2026-11-20", "2026-11-23"), 1, "Friday to Monday is one business day");
  assert.equal(businessDaysAfter("2026-11-24", "2026-11-26"), 2);
  assert.equal(businessDaysAfter("2026-11-27", "2026-11-27"), 0, "a print dated on the session is not a gap");
  assert.equal(businessDaysAfter("2026-11-27", "2026-11-26"), 0, "a later print cannot be carried back");
  assert.equal(businessDaysAfter("2026-11-20", "2026-11-30"), 6);
});

test("a session the engine must not read is refused before it is called", () => {
  assert.deepEqual([...PUBLISH_STATES], ["PUBLISHED_CURRENT", "PREVIOUS_RELEASE_STILL_CURRENT"]);
  const good = { available: true, observation_date: "2026-11-20", session_date: "2026-11-23", value: 4.63, source_status: "PUBLISHED_CURRENT" };
  assert.deepEqual(eligibilityOf(good), { eligible: true, reasons: [] });
  assert.equal(eligibilityOf(undefined).eligible, false);
  assert.equal(eligibilityOf({ ...good, available: false }).eligible, false);
  const late = eligibilityOf({ ...good, observation_date: "2026-11-23" });
  assert.equal(late.eligible, false);
  assert.match(late.reasons[0], /did not exist at the cutoff/);
  assert.equal(eligibilityOf({ ...good, value: null }).eligible, false);
  const stale = eligibilityOf({ ...good, source_status: "SUPERSEDED" });
  assert.equal(stale.eligible, false);
  assert.match(stale.reasons[0], /was not current at that morning/);
});
