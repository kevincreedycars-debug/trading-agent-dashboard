"use strict";

// Guards the selected model's 521-session run: the committed artefact reproduces, every morning lands in exactly
// one category, no value is filled, the declared arm refuses every morning, no trade is claimed, and the input
// coverage the run reports is the coverage the evidence bundles actually carry.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const run = require("../backtester/scripts/run_usd_25f_h1_521");
const adapter = require("../backtester/lib/usd_layer1_backtester/twenty_five_factor_h1");

const ROOT = path.join(__dirname, "..");

function committed() {
  return JSON.parse(fs.readFileSync(path.join(ROOT, run.TARGET), "utf8").replace(/^\uFEFF/, ""));
}

test("the committed 521-session run reproduces from the committed evidence", () => {
  const artefact = run.build();
  artefact.checks = run.checks(artefact);
  assert.equal(`${JSON.stringify(artefact, null, 2)}\n`, fs.readFileSync(path.join(ROOT, run.TARGET), "utf8").replace(/^\uFEFF/, ""));
});

test("the run covers the registered period and names the selected model", () => {
  const artefact = committed();
  assert.equal(artefact.window.sessions, 521);
  assert.equal(artefact.window.start, "2024-12-02");
  assert.equal(artefact.window.end, "2026-11-30");
  assert.equal(artefact.model.key, adapter.KEY);
  assert.equal(artefact.model.version, adapter.VERSION);
  assert.equal(artefact.rows.length, 521);
  assert.equal(artefact.checks.failed, 0);
});

test("every morning is a call, a valid abstention or an insufficient-data morning", () => {
  const artefact = committed();
  for (const row of artefact.rows) {
    assert.ok(
      ["directional", "abstained", "insufficient_data"].includes(row.directional.status),
      `${row.date}: ${row.directional.status}`
    );
    const isCall = row.directional.direction === "BULLISH" || row.directional.direction === "BEARISH";
    assert.equal(isCall, row.directional.status === "directional", `${row.date}: status and direction disagree`);
  }
});

test("a missing input never votes and is never filled", () => {
  const artefact = committed();
  for (const row of artefact.rows) {
    assert.equal(Object.keys(row.values).length, row.inputs_present, `${row.date}: stored values do not match the count`);
    for (const key of row.inputs_missing) {
      assert.equal(row.values[key], undefined, `${row.date}: ${key} is missing but carries a value`);
    }
    if (row.inputs_missing.length) {
      assert.equal(row.directional.status, "insufficient_data", `${row.date}: a partial morning is not a call`);
    }
  }
});

test("the declared arm refuses every morning and the directional arm claims no trade", () => {
  const artefact = committed();
  assert.equal(artefact.arms.declared.calls, 0);
  assert.equal(artefact.arms.declared.blocked_missing_calendar, 521);
  assert.equal(artefact.arms.directional.trade_claimed, 0);
  assert.ok(artefact.rows.every((row) => row.directional.trade === false));
  assert.ok(artefact.rows.every((row) => /release calendar is not staged/.test(row.declared.reason)));
});

test("the scored figures reconcile with the calls and the outcome tapes", () => {
  const artefact = committed();
  const pooled = artefact.performance.pooled;
  const markets = artefact.outcomes.markets.length;
  assert.equal(pooled.scored, pooled.hit + pooled.miss);
  assert.equal(
    pooled.hit + pooled.miss + pooled.flat + pooled.no_outcome,
    artefact.coverage.directional_calls * markets,
    "every called market-morning lands in exactly one bucket"
  );
  assert.ok(pooled.scored > 0, "the run has scored outcomes; a zero-scored run is not a performance result");
  for (const market of artefact.outcomes.markets) {
    const tally = artefact.performance.per_market[market.key];
    assert.equal(tally.scored, tally.hit + tally.miss, `${market.key} does not reconcile`);
    assert.ok(Number.isFinite(tally.accuracy), `${market.key} has no accuracy but was scored`);
  }
});

test("the gold input is bound to the approved OANDA proxy and reports its own coverage", () => {
  const artefact = committed();
  const gold = artefact.inputs.find((input) => input.key === "gold");
  assert.equal(gold.proxy, true);
  assert.equal(gold.approved, true);
  assert.equal(gold.bundle, "data/usd-layer1-backtester/h1-v1/gold.json");
  assert.equal(gold.bundle_present, true);
  assert.equal(gold.sessions_with_a_value + gold.sessions_without_a_value, artefact.window.sessions);
  assert.ok(gold.sessions_with_a_value > 400, `gold carries ${gold.sessions_with_a_value} values`);
});

test("F8 is read from its own archive on every morning and never enters the score", () => {
  const artefact = committed();
  const factor = artefact.fed_bias_factor;
  assert.equal(factor.counts_in_score, false);
  assert.equal(factor.archive.status, "staged_not_wired");
  assert.equal(factor.archive.statements, 23);
  assert.equal(factor.coverage.sessions_with_a_statement_at_or_before_the_cutoff, 521);
  assert.equal(
    factor.coverage.votes.hawkish + factor.coverage.votes.dovish + factor.coverage.votes.none,
    521,
    "every morning carries one F8 vote, and the vote never reaches the model"
  );
  for (const row of artefact.rows) {
    assert.equal(row.fed_bias.counts_in_score, false, `${row.date} counts F8`);
  }
});

test("a Friday call has no Saturday endpoint and the run says so instead of hiding it", () => {
  const artefact = committed();
  const byWeekday = artefact.outcomes.no_outcome_by_weekday;
  assert.ok(byWeekday.Fri > 0, "Friday calls must be counted as having no endpoint");
  assert.ok(
    (byWeekday.Fri || 0) >= 0.8 * Object.values(byWeekday).reduce((sum, value) => sum + value, 0),
    "the missing endpoints are dominated by the weekend boundary, which is a property of the declared endpoint"
  );
});
