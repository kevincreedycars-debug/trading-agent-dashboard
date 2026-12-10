"use strict";

// The input path a reader meets: the requested period and the preview, the eight workstreams with their completion
// labels, the blockers in plain English, the three decision briefs, which producer reported the progress, execution
// defined for a backtest rather than a broker, and the definition gap. The test reads committed artefacts only, so
// it fails if the page and the repository disagree.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const {
  buildInputPath,
  buildInputCounts,
  weekdaysBetween,
  WORKSTREAM_SPECS,
  STATED_PERIOD,
  COMPLETION_LABELS,
} = require("../lib/layer1_backtesting/input_path");

const ROOT = path.join(__dirname, "..");
const readJson = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));

const CONTEXT = {
  run: readJson("data/usd-layer1-backtester/run-v1.json"),
  window: readJson("data/usd-layer1-inputs/window-v1.json"),
  status: readJson("data/usd-layer1-backtester/input-status-v1.json"),
  contract: readJson("data/usd-layer1-inputs/contract-v1.json"),
  book: readJson("config/usd_l1_factor_rulebook_v1.json"),
  rules: readJson("config/usd_l1_decision_rules_v1.json"),
  reconciliation: readJson("data/usd-layer1-backtester/input-reconciliation-v1.json"),
  decision: readJson("data/usd-layer1-backtester/decision-2024-01-03-challenger.json"),
  gatherer: readJson("data/usd-layer1-inputs/gatherer-assignment-v1.json"),
  gold: readJson("data/usd-layer1-inputs/gold-source-check-v1.json"),
};

const document = buildInputPath(CONTEXT);

test("the requested period is the reporting period, and it did not move", () => {
  const period = document.period;
  assert.equal(period.requested.start, "2024-12-01");
  assert.equal(period.requested.end, "2026-11-30");
  assert.equal(period.requested.first_session, "2024-12-02");
  assert.equal(period.requested.last_session, "2026-11-30");
  assert.equal(period.requested.sessions, 521);
  assert.equal(period.requested.calendar_days, 730);
  assert.equal(period.requested.mode, "FIXED_RANGE");
  assert.equal(period.resolution.period_moved, false);
  // The count is arithmetic, and it agrees with the dates as stated.
  assert.equal(weekdaysBetween(STATED_PERIOD.start, STATED_PERIOD.end), 521);
  assert.equal(period.states.requested_sessions, 521);
  assert.equal(period.explanation.length >= 5, true);
});

test("the sessions without an outcome are a collection task, not a shorter period", () => {
  const gap = document.period.outcome_gap;
  assert.equal(gap.last_committed_session, "2026-10-12");
  assert.equal(gap.sessions_with_outcome, 486);
  assert.equal(gap.sessions_without_outcome, 35);
  assert.equal(gap.first_session_without_outcome, "2026-10-13");
  assert.equal(gap.last_session_without_outcome, "2026-11-30");
  assert.match(gap.counts_as, /collection task/);
  assert.ok(gap.task && gap.task.closes_with, "the gap names how it closes");
  // The requested dates still contain every session, including the ones with no outcome yet.
  assert.equal(document.period.requested.sessions, gap.sessions_with_outcome + gap.sessions_without_outcome);
});

test("the October-ending window is published as an available-data preview", () => {
  const preview = document.period.available;
  assert.equal(preview.label, "Available-data preview");
  assert.equal(preview.start, "2024-10-14");
  assert.equal(preview.end, "2026-10-12");
  assert.equal(preview.sessions, 521);
  assert.equal(preview.all_sessions_have_an_outcome, true);
  assert.notEqual(preview.start, document.period.requested.start);
  assert.equal(document.period.resolution.preview_is_not_the_period, true);
});

test("readiness divides by the requested period, and the panel count stays labelled", () => {
  const period = document.period;
  assert.equal(period.resolution.readiness_denominator, 521);
  assert.equal(period.coverage.sessions, 521);
  assert.equal(period.coverage.ready, 0);
  assert.equal(period.coverage.matches_requested, true);
  assert.equal(period.coverage.measured_on, "the requested period");
  assert.equal(period.panel.sessions, 725);
  assert.equal(period.panel.start, "2024-01-02");
  assert.equal(document.gatherer.denominator, 521);
  assert.equal(document.gatherer.panel_denominator, 725);
  assert.equal(document.gatherer.ready_mornings, 0);
  // Every figure names its own denominator, and the two are never merged.
  const denominators = new Set(period.resolution.figures.map((figure) => figure.denominator));
  assert.deepEqual([...denominators].sort((a, b) => a - b), [521, 725]);
});

test("the input counts are the artefact's own counts over the requested period", () => {
  const counts = buildInputCounts({ status: CONTEXT.status });
  assert.equal(counts.sessions, 521);
  assert.equal(counts.ready, 0);
  assert.equal(counts.measured_on, "the requested period");
  for (const input of CONTEXT.status.inputs) {
    assert.equal(counts.byInput.get(input.key).eligible, input.eligible, `${input.key} eligible`);
    assert.equal(counts.byInput.get(input.key).sessions, 521, `${input.key} sessions`);
  }
  assert.equal(counts.byInput.get("vix").eligible, 486, "the fetch stops at the panel's last date");
  // Gold is no longer zero: the owner approved the OANDA XAU/USD proxy (amendment H1-A03) and its bundle is
  // imported. Its eligibility comes from that bundle, and the remainder are venue closures with no 05:00 bar.
  const gold = counts.byInput.get("gold");
  assert.equal(gold.eligible, CONTEXT.status.inputs.find((entry) => entry.key === "gold").eligible);
  assert.equal(gold.eligible + gold.blocked, 521, "gold reconciles over the window");
  assert.equal(gold.eligible > 0, true, "gold carries the approved proxy's evidence");
});


test("every workstream names an owner, a next step, a correction and a completion label", () => {
  const rows = document.workstreams;
  const ids = COMPLETION_LABELS.map((label) => label.id);
  assert.equal(rows.length, 8);
  assert.deepEqual(rows.map((row) => row.id), ["WS1", "WS2", "WS3", "WS4", "WS5", "WS6", "WS7", "WS8"]);
  assert.equal(WORKSTREAM_SPECS.length, 8);
  for (const row of rows) {
    assert.ok(row.title && row.plain && row.owner && row.next, `${row.id} is complete`);
    assert.ok(row.owner_basis, `${row.id} names where its owner's work lives`);
    assert.ok(row.answered_in && row.check, `${row.id} is tied to a published correction`);
    assert.equal(row.check_holds, true, `${row.id} check ${row.check} holds`);
    assert.ok(ids.includes(row.completion), `${row.id} completion ${row.completion}`);
    assert.ok(row.completion_label && row.completion_meaning, `${row.id} explains its label`);
    assert.ok(row.proves && row.does_not_prove, `${row.id} states what it does and does not prove`);
    assert.ok(["done", "in_progress", "blocked", "not_started"].includes(row.status), `${row.id} status`);
  }
  // The two rows that are not finished are the definition gap and live progress publication.
  const open = rows.filter((row) => row.status !== "done");
  assert.deepEqual(open.map((row) => row.id), ["WS5", "WS6"]);
  assert.match(open[0].blocker, /Three specification decisions/);
  const ws6 = rows.find((row) => row.id === "WS6");
  assert.equal(ws6.completion, "demonstrated_with_synthetic_data");
  assert.match(ws6.blocker, /no run/);
  const ws7 = rows.find((row) => row.id === "WS7");
  assert.equal(ws7.completion, "connected_to_real_data");
  const ws8 = rows.find((row) => row.id === "WS8");
  assert.equal(ws8.completion, "demonstrated_with_synthetic_data");
  assert.match(ws8.does_not_prove, /historical performance/);
});

test("every blocker answers what, why, who and next, and the decision cards carry their options", () => {
  const cards = document.blockers;
  assert.equal(cards.length, 6);
  for (const card of cards) {
    assert.ok(card.what_is_missing, `${card.id} what`);
    assert.ok(card.why_it_matters, `${card.id} why`);
    assert.ok(card.who, `${card.id} who`);
    assert.ok(card.next_action, `${card.id} next`);
    assert.ok(card.technical.code && card.technical.source, `${card.id} technical pointer`);
  }
  const gold = cards.find((card) => card.id === "gold_two_instruments");
  assert.equal(gold.technical.code, "http_403");
  assert.equal(gold.technical.series.length, 2, "both gold instruments are named");
  assert.equal(gold.technical.options.length >= 4, true);
  assert.equal(gold.technical.does_a_403_prove_a_licence_is_needed, false);
  assert.match(gold.technical.cost_status, /UNCONFIRMED/);
  // The card's status follows the evidence: with the approved proxy bound, the blockers it names are closed for
  // the H1 input, while the licence question it separates out stays open and unspent.
  assert.equal(gold.status, "resolved_by_owner_decision");
  assert.match(gold.what_is_missing, /H1-A03/);
  assert.match(gold.what_is_missing, /no licence was bought/);
  const calendar = cards.find((card) => card.id === "calendar_vintage");
  assert.match(calendar.why_it_matters, /said at 05:00/);
  assert.match(calendar.technical.rule_proposed, /captured/);
  const lanes = cards.find((card) => card.id === "evidence_lanes");
  assert.equal(lanes.technical.historical_lane.receipt, "nullable");
  assert.equal(lanes.technical.sealed_lane.receipt, "required");
  // Three cards block; the other three explain a distinction, a gap in outcomes and a count.
  assert.equal(cards.filter((card) => card.severity === "blocking").length, 3);
});

test("the gatherer progress names its producer and reconciles the two agents", () => {
  const gatherer = document.gatherer;
  assert.match(gatherer.provenance.displayed_progress_comes_from, /H1 acquisition/);
  assert.equal(gatherer.provenance.it_does_not_come_from.agent, "trading-agent-data-gatherer");
  assert.equal(gatherer.provenance.it_does_not_come_from.runs_recorded, 0);
  assert.equal(gatherer.provenance.it_does_not_come_from.sessions_with_a_package, 0);
  // The snapshot's zeroes are printed, and the gatherer's execution manifest is printed beside them. Neither is read
  // as verified session coverage, and the snapshot never overrides the manifest.
  assert.equal(gatherer.runtime.snapshot.sessions_with_a_package, 0);
  assert.equal(gatherer.runtime.packages.count, 6);
  assert.equal(gatherer.runtime.packages.dataset_version, 3);
  assert.equal(gatherer.runtime.packages.identities_published, 6);
  assert.equal(gatherer.runtime.workflow.deployment_status, "DISABLED_MANUAL");
  assert.deepEqual(gatherer.runtime.executions.successful, ["7536", "7537"]);
  assert.equal(gatherer.runtime.executions.refused.length, 6, "six refusals stay visible beside two successes");
  assert.match(gatherer.runtime.run_identity.run_id, /^e185b357/);
  assert.match(gatherer.runtime.precedence, /takes precedence/);
  assert.match(gatherer.runtime.do_not_recollect, /not another collection run/);
  const identities = gatherer.reconciliation.map((row) => row.identity);
  for (const identity of ["agent", "assignment", "dataset", "period", "input identity", "progress"]) {
    assert.ok(identities.includes(identity), `reconciles ${identity}`);
  }
  assert.match(gatherer.reconciliation.find((row) => row.identity === "period").verdict, /agrees/);
  assert.match(gatherer.reconciliation.find((row) => row.identity === "progress").gatherer, /runtime reports 6 stored 3 package\(s\), 6 identified/);
  assert.equal(gatherer.publication.recurring_schedule_required, false);
  assert.match(gatherer.publication.manual_run_is_enough, /manual trigger/);
  for (const row of gatherer.rows) {
    assert.ok(["h1_acquisition_pipeline", "none"].includes(row.producer), `${row.input} producer`);
  }
});

test("collected is not covered: VIX reaches 486 sessions and still buys no ready morning", () => {
  const rows = document.gatherer.rows;
  const vix = rows.find((row) => row.input === "vix");
  assert.equal(vix.collected, "complete");
  assert.equal(vix.eligible_in_window, 486);
  assert.equal(document.gatherer.ready_mornings, 0);
  const gold = rows.find((row) => row.input === "gold");
  assert.equal(gold.collected, "complete", "the approved proxy's bundle is on disk");
  assert.equal(gold.eligible_in_window > 0, true);
  assert.equal(gold.eligible_in_window + gold.sessions_in_window - gold.eligible_in_window, gold.sessions_in_window);
  assert.match(gold.collected_detail, /H1-A03/);
  assert.ok(gold.next_action, "gold still carries its recovery action for the unspent licence route");
  assert.match(document.gatherer.rule, /different measurements/);
});

test("execution is defined for a backtest, and a broker receipt is live-only", () => {
  const execution = document.execution;
  const fields = execution.definition.fields.map((entry) => entry.field);
  for (const field of ["run id", "model version", "dataset version", "controller output", "saved results"]) {
    assert.ok(fields.includes(field), `definition names ${field}`);
  }
  assert.equal(execution.definition.broker_receipt.required_for_a_historical_backtest, false);
  assert.equal(execution.definition.broker_receipt.belongs_to, "live trading");
  assert.equal(execution.definition.broker_receipt.live_execution_state, "absent");
  const synthetic = execution.synthetic_block;
  assert.match(synthetic.run.run_id, /^run-[0-9a-f]{12}$/);
  assert.match(synthetic.run.output_sha256, /^[0-9a-f]{64}$/);
  assert.match(synthetic.run.results_sha256, /^[0-9a-f]{64}$/);
  assert.equal(synthetic.run.dataset.run_version, CONTEXT.run.run.run_version);
  assert.equal(synthetic.satisfies.broker_receipt, "not required for a historical run");
});

test("the recorded run proves the missing-input path", () => {
  const recorded = document.execution.recorded;
  assert.equal(recorded.synthetic, false);
  assert.equal(recorded.counts_as_evidence, true);
  assert.equal(recorded.chain.length, 5);
  assert.equal(recorded.decision.status, "abstained");
  assert.equal(recorded.decision.direction, "NO_CALL");
  assert.equal(recorded.decision.inputs_declared, 9);
  assert.equal(recorded.decision.inputs_present, 1);
  assert.equal(recorded.decision.inputs_missing, 8);
  assert.equal(recorded.decision.receipted_complete, false);
  assert.match(recorded.proves, /missing-input path/);
});

test("the synthetic fixture runs through selection, validation and a recorded result", () => {
  const synthetic = document.execution.synthetic_block;
  assert.equal(synthetic.synthetic, true);
  assert.equal(synthetic.counts_as_evidence, false);
  assert.equal(synthetic.run.model.id, "screen_fixture");
  assert.equal(synthetic.validation.accepted, true);
  assert.equal(synthetic.validation.mode, "structural");
  assert.equal(synthetic.call.status, "allowed");
  assert.equal(synthetic.call.direction, "BULLISH");
  assert.equal(Object.keys(synthetic.results).length, 7);
  assert.equal(synthetic.results.EURUSD, "hit");
  assert.equal(synthetic.results.XAGUSD, "no_outcome");
  assert.equal(synthetic.tally.scored, 4);
  assert.match(synthetic.sentence, /not a result/);
});

test("the three decisions are concrete, and the six-signal minimum is traced", () => {
  const definition = document.definition;
  assert.equal(definition.decisions.length, 3);
  assert.deepEqual(
    definition.decisions.map((brief) => brief.id),
    ["U1-headline-contract", "U6-calendar-vintage", "input-less-rows"]
  );
  for (const brief of definition.decisions) {
    assert.ok(brief.question && brief.decision, `${brief.id} states the decision`);
    assert.ok(brief.options.length >= 3, `${brief.id} lists its options`);
    assert.ok(
      brief.options.some((option) => option.id === brief.recommendation.option),
      `${brief.id} recommends one of its own options`
    );
    assert.ok(brief.recommendation.why, `${brief.id} says why`);
    assert.ok(brief.recommendation.research.length >= 3, `${brief.id} cites research`);
    assert.ok(brief.changes_in_the_model.length >= 1, `${brief.id} states the model change`);
    assert.ok(brief.changes_in_the_data.length >= 1, `${brief.id} states the data change`);
    assert.ok(brief.remains_untestable.length >= 1, `${brief.id} names what stays untestable`);
  }
  // The calendar brief cites the gatherer's dated-capture evidence rather than an assumption.
  const calendar = definition.decisions.find((brief) => brief.id === "U6-calendar-vintage");
  assert.equal(calendar.recommendation.option, "vintage");
  assert.match(calendar.recommendation.research.join(" "), /2013-10-18/);

  const authority = definition.authority.six_signal_minimum;
  assert.equal(authority.value, 6);
  assert.equal(authority.declared_in, "config/usd_l1_decision_rules_v1.json#eligibility.min_usable_signals");
  assert.equal(authority.applies_to_h1, false);
  assert.match(authority.quote, /RG-8/);
  assert.equal(authority.traced_to.length >= 2, true);
  // No input-less row is dropped from the page: the list matches the contract's own count.
  assert.equal(definition.research_factors.declared, 25);
  assert.equal(definition.research_factors.without_a_book_field, 7);
  assert.equal(definition.research_factors.rows.length, 7);
  assert.equal(definition.research_factors.decision, "input-less-rows");
});

test("the definition separates the rules that run from the rows still undecided", () => {
  const definition = document.definition;
  assert.equal(definition.rulebook.rows, 25);
  assert.equal(definition.rulebook.rows_with_open_judgement, 6);
  assert.equal(definition.decision_rules.families, 6);
  assert.equal(definition.decision_rules.min_usable_signals, 6);
  assert.equal(definition.executable.length, 6);
  assert.equal(definition.unresolved.length, 12);
  for (const rule of definition.executable) {
    // Every executable rule names a file, so the claim can be checked by opening it.
    assert.match(rule.where, /\.js/, rule.rule);
  }
});

test("the block's own checks all hold", () => {
  assert.equal(document.checks.results.length, 17);
  const failed = document.checks.results.filter((result) => !result.holds);
  assert.deepEqual(failed.map((result) => result.check), []);
  assert.equal(document.checks.ok, true);
});
