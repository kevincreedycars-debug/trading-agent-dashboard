"use strict";

// The input path a reader meets: which period each count belongs to, the eight workstreams with their owners and
// blockers, the blockers in plain English, the gatherer beside the coverage it does not buy, execution apart from
// readiness, and the definition gap. The test reads committed artefacts only, so it fails if the page and the
// repository disagree.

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
};

const document = buildInputPath(CONTEXT);

test("the period reconciliation names which dataset each count belongs to", () => {
  const period = document.period;
  assert.equal(period.selected.sessions, 521);
  assert.equal(period.selected.start, "2024-10-14");
  assert.equal(period.selected.end, "2026-10-12");
  assert.equal(period.panel.sessions, 725);
  assert.equal(period.panel.start, "2024-01-02");
  assert.equal(period.overlap.shared_dates, 521);
  assert.equal(period.overlap.panel_dates_outside_window, 204);
  // The dates in the handover contain the same number of weekdays as the committed window, so neither is wrong.
  assert.equal(weekdaysBetween(STATED_PERIOD.start, STATED_PERIOD.end), 521);
  assert.equal(period.stated.sessions, 521);
  assert.equal(period.stated.matches_selected_count, true);
  assert.equal(period.stated.shift_from_selected_days, 48);
  assert.equal(period.explanation.length >= 4, true);
});

test("readiness divides by the selected window, and the panel count stays labelled", () => {
  const period = document.period;
  assert.equal(period.resolution.readiness_denominator, 521);
  assert.equal(period.status_artefact.sessions, 725);
  assert.equal(period.status_artefact.measured_on, "panel");
  assert.equal(document.gatherer.denominator, 521);
  assert.equal(document.gatherer.panel_denominator, 725);
  assert.equal(document.gatherer.ready_mornings, 0);
  // Every figure names its own denominator, and the two are never merged.
  const denominators = new Set(period.resolution.figures.map((figure) => figure.denominator));
  assert.deepEqual([...denominators].sort((a, b) => a - b), [521, 725]);
});

test("the window counts are the artefact's own counts, restricted to the window's dates", () => {
  // Reproduce the published per-input totals by treating the panel as if it were the window: if the counting
  // method is wrong, this no longer matches input-status-v1.json.
  const panelAsWindow = { sessions: CONTEXT.status.dates.map((row) => ({ date: row.date })) };
  const counts = buildInputCounts({ status: CONTEXT.status, window: panelAsWindow });
  assert.equal(counts.sessions, 725);
  assert.equal(counts.ready, 0);
  for (const input of CONTEXT.status.inputs) {
    assert.equal(counts.byInput.get(input.key).eligible, input.eligible, `${input.key} eligible`);
  }
  // Then the window itself.
  const windowCounts = buildInputCounts({ status: CONTEXT.status, window: CONTEXT.window });
  assert.equal(windowCounts.sessions, 521);
  assert.equal(windowCounts.byInput.get("vix").eligible, 521);
  assert.equal(windowCounts.byInput.get("gold").eligible, 0);
});


test("every workstream names an owner, a next step and the correction that answers it", () => {
  const rows = document.workstreams;
  assert.equal(rows.length, 8);
  assert.deepEqual(rows.map((row) => row.id), ["WS1", "WS2", "WS3", "WS4", "WS5", "WS6", "WS7", "WS8"]);
  assert.equal(WORKSTREAM_SPECS.length, 8);
  for (const row of rows) {
    assert.ok(row.title && row.plain && row.owner && row.next, `${row.id} is complete`);
    assert.ok(row.owner_basis, `${row.id} names where its owner's work lives`);
    assert.ok(row.answered_in && row.check, `${row.id} is tied to a published correction`);
    assert.equal(row.check_holds, true, `${row.id} check ${row.check} holds`);
    assert.ok(["done", "in_progress", "blocked", "not_started"].includes(row.status), `${row.id} status`);
  }
  // The one row that is not finished is the definition gap, and it carries the reason.
  const open = rows.filter((row) => row.status !== "done");
  assert.deepEqual(open.map((row) => row.id), ["WS5"]);
  assert.match(open[0].blocker, /unresolved/);
});

test("every blocker answers what, why, who and next", () => {
  const cards = document.blockers;
  assert.equal(cards.length, 5);
  for (const card of cards) {
    assert.ok(card.what_is_missing, `${card.id} what`);
    assert.ok(card.why_it_matters, `${card.id} why`);
    assert.ok(card.who, `${card.id} who`);
    assert.ok(card.next_action, `${card.id} next`);
    assert.ok(card.technical.code && card.technical.source, `${card.id} technical pointer`);
  }
  const gold = cards.find((card) => card.id === "gold_lbma");
  assert.equal(gold.technical.code, "http_403");
  assert.match(gold.next_action, /IBA licence/);
  assert.match(gold.what_is_missing, /0 of 521/);
  const calendar = cards.find((card) => card.id === "calendar_rule");
  assert.equal(calendar.technical.code, "rule_defect_freshness");
  assert.match(calendar.why_it_matters, /weeks before/);
  // Four cards block; the fifth explains a distinction rather than blocking anything.
  assert.equal(cards.filter((card) => card.severity === "blocking").length, 4);
});

test("collected is not covered: VIX is complete and still buys no ready morning", () => {
  const rows = document.gatherer.rows;
  const vix = rows.find((row) => row.input === "vix");
  assert.equal(vix.collected, "complete");
  assert.equal(vix.eligible_in_window, 521);
  assert.equal(document.gatherer.ready_mornings, 0);
  const gold = rows.find((row) => row.input === "gold");
  assert.equal(gold.collected, "blocked");
  assert.equal(gold.eligible_in_window, 0);
  assert.ok(gold.next_action, "gold carries the recovery action");
  assert.match(document.gatherer.rule, /different measurements/);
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
  assert.equal(synthetic.model.id, "screen_fixture");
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

test("the definition separates the rules that run from the rows still undecided", () => {
  const definition = document.definition;
  assert.equal(definition.rulebook.rows, 25);
  assert.equal(definition.rulebook.rows_with_open_judgement, 6);
  assert.equal(definition.decision_rules.families, 6);
  assert.equal(definition.decision_rules.min_usable_signals, 6);
  assert.equal(definition.executable.length, 6);
  assert.equal(definition.unresolved.length, 12);
  assert.equal(definition.spec_ready.length, 3);
  for (const spec of definition.spec_ready) {
    assert.ok(spec.question && spec.detail && spec.owner && spec.consequence && spec.already_published_at, spec.id);
  }
  for (const rule of definition.executable) {
    // Every executable rule names a file, so the claim can be checked by opening it.
    assert.match(rule.where, /\.js/, rule.rule);
  }
});

test("the block's own checks all hold", () => {
  assert.equal(document.checks.results.length, 10);
  const failed = document.checks.results.filter((result) => !result.holds);
  assert.deepEqual(failed.map((result) => result.check), []);
  assert.equal(document.checks.ok, true);
});
