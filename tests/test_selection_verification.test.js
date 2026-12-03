"use strict";

/**
 * The test-selection contract, judged without a workflow.
 *
 * Two readings of "four markets" were in conflict: the agreed test 2 is four markets, and the `four_markets`
 * module executes every configured market, so a wider matrix returns seven. These tests pin the resolution rather
 * than the count: the agreed four must all be scored, and anything beyond them must be recorded as the broader
 * selection instead of being folded into the agreed test.
 */

const test = require("node:test");
const assert = require("node:assert/strict");

const { evaluate } = require("../scripts/verify_usd_l1_test_selection");
const { agreedMarketsFor } = require("../lib/layer1_backtesting/test_modules");
const contracts = require("../backtester/lib/usd_layer1_backtester/contracts");

function marketRun(markets) {
  return {
    requested_tests: ["four_markets"],
    date: "2024-01-10",
    test_configuration: {
      schema_version: "usd-l1-test-configuration-v1",
      modules: ["four_markets"],
      requested: ["four_markets"],
      defaulted: false,
      scored_markets: markets,
      simulations: []
    },
    result_keys: markets,
    module_states: [["four_markets", "scored"]],
    status: "allowed",
    direction: "BULLISH"
  };
}

function pathRun() {
  return {
    requested_tests: ["l2l_full_5r", "l2l_half_3r"],
    date: "2024-01-10",
    test_configuration: {
      modules: ["l2l_full_5r", "l2l_half_3r"],
      requested: ["l2l_full_5r", "l2l_half_3r"],
      scored_markets: [],
      simulations: ["full_5r", "half_3r"]
    },
    result_keys: [],
    module_states: [
      ["l2l_full_5r", "blocked_on_history"],
      ["l2l_half_3r", "blocked_on_history"]
    ],
    status: "allowed",
    direction: "BULLISH"
  };
}

const AGREED_FOUR = ["EURUSD", "XAUUSD", "BTCUSD", "NAS100"];
const SEVEN = ["EURUSD", "XAUUSD", "BTCUSD", "NAS100", "XAGUSD", "WTIUSD", "GBPUSD"];

test("the agreed four are the contract's own markets, not a second list", () => {
  assert.deepEqual(agreedMarketsFor("four_markets"), AGREED_FOUR);
  assert.deepEqual(contracts.MARKETS.map((market) => market.key), AGREED_FOUR);
});

test("a four-market run passes the agreed contract with no broader selection", () => {
  const judged = evaluate({ runs: [marketRun(AGREED_FOUR), pathRun()] });
  assert.equal(judged.verdict, "pass");
  assert.deepEqual(judged.broader_markets, []);
  assert.deepEqual(judged.agreed_markets, AGREED_FOUR);
  assert.equal(judged.checks.every((check) => check.ok), true);
});

test("a seven-market run passes, with the three extra markets recorded apart from the agreed four", () => {
  const judged = evaluate({ runs: [marketRun(SEVEN), pathRun()] });
  assert.equal(judged.verdict, "pass", judged.checks.filter((check) => !check.ok).map((check) => check.detail).join("; "));
  assert.deepEqual(judged.broader_markets, ["XAGUSD", "WTIUSD", "GBPUSD"]);
  assert.equal(judged.checks.find((check) => check.id === "broader_markets_are_recorded_apart").ok, true);
});

test("a run that drops one of the agreed four fails, whatever else it scored", () => {
  const judged = evaluate({ runs: [marketRun(["EURUSD", "XAUUSD", "BTCUSD", "XAGUSD", "WTIUSD"]), pathRun()] });
  assert.equal(judged.verdict, "fail");
  const check = judged.checks.find((entry) => entry.id === "market_selection_scores_the_agreed_four");
  assert.equal(check.ok, false);
  assert.match(check.detail, /NAS100 are missing/);
});

test("a wider selection that the controller never recorded fails, so a count cannot be inflated silently", () => {
  const run = marketRun(SEVEN);
  run.test_configuration.scored_markets = AGREED_FOUR;
  const judged = evaluate({ runs: [run, pathRun()] });
  assert.equal(judged.verdict, "fail");
  assert.equal(judged.checks.find((entry) => entry.id === "broader_markets_are_recorded_apart").ok, false);
});

test("the path selection still returns no market and reports both modules blocked on history", () => {
  const judged = evaluate({ runs: [marketRun(AGREED_FOUR), pathRun()] });
  for (const id of ["path_selection_scores_no_market", "path_modules_are_blocked_on_history", "selection_is_recorded_as_the_experiment"]) {
    assert.equal(judged.checks.find((check) => check.id === id).ok, true, id);
  }
});
