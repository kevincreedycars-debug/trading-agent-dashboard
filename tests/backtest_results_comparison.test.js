"use strict";

/**
 * Section 08 of Backtest Results: the four-engine comparison module and the shared summary.
 *
 * The module reads the Data Gatherer's comparison artefact and the per-morning replay, reconciles every published total
 * against its own count of the artefacts' own cells, and only then draws. These tests hold it to the published figures,
 * to the filter arithmetic (directions and bands add up to the published totals; unfilled orders are never attributed
 * to a split), to the uncalibrated candidate, to the shared summary the page and the PDF both read, and to the refusal
 * path: an artefact that fails a check yields no figure at all.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const api = require("../backtester/assets/backtest-results-comparison");

const ROOT = path.join(__dirname, "..");
const read = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8").replace(/^\uFEFF/, ""));
const comparison = read("data/usd-layer1-inputs/usd-l1-four-engine-comparison-v1.json");
const replay = read("data/usd-layer1-inputs/usd-l1-research-led-replay-v1.json");
const summaryFile = read("data/usd-layer1-inputs/usd-l1-four-engine-comparison-summary-v1.json");
const model = api.build({ comparison, replay });

test("the committed comparison validates against its own published totals before any row is drawn", () => {
  assert.equal(model.published, true);
  assert.equal(model.ok, true, model.problems.join("; "));
  assert.ok(model.checks.length >= 18, "every reconciliation runs on load");
  assert.deepEqual(model.checks.filter((item) => !item.pass), []);
  const ids = model.checks.map((item) => item.id);
  ["replay_outcome_cells_rederive_from_move_and_flat_band", "identical_date_cells_rederive_from_move_and_flat_band",
    "frame_tallies_reconcile", "cohort_cells_reconcile", "l2l_aggregates_and_equity_curves_reconcile",
    "execution_mechanics_identical_across_arms", "candidate_publishes_no_conviction_band",
    "missing_live_inputs_are_stated_not_filled"].forEach((id) => assert.ok(ids.includes(id), id + " must run"));
});

test("the five arms carry the published directional figures on the three frames", () => {
  const figures = [
    ["window_521", "baseline_A", "DXY", 109, 84, 37, 44.05, 33.92],
    ["window_521", "candidate_B", "DXY", 196, 140, 70, 50, 41.83],
    ["window_521", "live_layer1_usd_24h", "DXY", 507, 364, 184, 50.55, 45.43],
    ["matched_all_four_88", "astra_cohort_8310", "DXY", 69, 64, 27, 42.19, 30.87],
    ["matched_all_four_88", "astra_run_8308", "DXY", 47, 47, 16, 34.04, 22.17],
    ["live_supported", "live_layer1_usd_24h", "DXY", 441, 349, 175, 50.14, 44.92]
  ];
  figures.forEach(([frame, engine, market, calls, scored, hit, accuracy, wilson]) => {
    const count = model.count({ frame, engine, direction: "all", band: "all" }, market);
    assert.equal(count.calls, calls, `${engine} ${frame} calls`);
    assert.equal(count.scored, scored, `${engine} ${frame} scored`);
    assert.equal(count.hit, hit, `${engine} ${frame} hit`);
    assert.equal(count.accuracyPct, accuracy, `${engine} ${frame} accuracy`);
    assert.equal(count.wilsonLowerPct, wilson, `${engine} ${frame} wilson`);
  });
  assert.equal(model.count({ frame: "window_521", engine: "baseline_A" }, "DXY").frameMornings, 521);
  assert.equal(model.count({ frame: "matched_all_four_88", engine: "baseline_A" }, "DXY").frameMornings, 88);
  assert.equal(model.count({ frame: "live_supported", engine: "baseline_A" }, "DXY").frameMornings, 455);
});
test("the ten 32/32 cohorts are drawn on their own dates and reconcile with the published cells", () => {
  assert.equal(api.COHORTS.length, 10);
  const cohorts = comparison.frames.cohorts_10x32.cohorts;
  api.COHORTS.forEach((cohort) => {
    assert.equal(model.ctx.cohorts[cohort.id].length, cohorts[cohort.id].n, cohort.id + " cohort dates");
  });
  const count = model.count({ cohort: "DXY|hit", engine: "baseline_A", direction: "all", band: "all" }, "DXY");
  assert.equal(count.calls, 32);
  assert.equal(count.hit, 32);
  assert.equal(count.accuracyPct, 100);
  const candidate = model.count({ cohort: "DXY|hit", engine: "candidate_B", direction: "all", band: "all" }, "DXY");
  assert.equal(candidate.hit, 30, "the candidate's own-market figure is the published 30 of 32");
});

test("the direction and conviction-band filters add up to the published totals", () => {
  ["baseline_A", "candidate_B", "live_layer1_usd_24h", "astra_cohort_8310", "astra_run_8308"].forEach((engine) => {
    ["DXY", "EURUSD", "XAUUSD", "NAS100", "BTCUSD"].forEach((market) => {
      const all = model.count({ frame: "window_521", engine, direction: "all", band: "all" }, market);
      const bullish = model.count({ frame: "window_521", engine, direction: "BULLISH", band: "all" }, market);
      const bearish = model.count({ frame: "window_521", engine, direction: "BEARISH", band: "all" }, market);
      assert.equal(bullish.calls + bearish.calls, all.calls, `${engine}/${market} calls by direction`);
      assert.equal(bullish.hit + bearish.hit, all.hit, `${engine}/${market} hits by direction`);
      assert.equal(bullish.miss + bearish.miss, all.miss, `${engine}/${market} misses by direction`);
      const bands = model.bandsFor({ frame: "window_521", engine });
      if (bands.length) {
        const total = bands.reduce((sum, band) => sum + model.count({ frame: "window_521", engine, direction: "all", band }, market).calls, 0);
        assert.equal(total, all.calls, `${engine}/${market} calls by band`);
      } else {
        assert.equal(engine, "candidate_B", "only the uncalibrated candidate publishes no band");
      }
    });
  });
  assert.deepEqual(model.bandsFor({ frame: "window_521", engine: "baseline_A" }), [1, 2, 3, 4]);
  assert.deepEqual(model.bandsFor({ frame: "window_521", engine: "live_layer1_usd_24h" }), [50, 60, 70, 80, 90, 100]);
  assert.deepEqual(model.bandsFor({ frame: "window_521", engine: "candidate_B" }), []);
});

test("execution rows carry the artefact's own orders, win rate, net R and drawdown", () => {
  const base = { frame: "window_521", engine: "baseline_A", venue: "ftmo_mt5_ticks", rule: "documented_reclaim_5r",
    market: "all", direction: "all", band: "all", outcome: "all" };
  const open = model.exec({ ...base, gate: "direction_matched" }).agg;
  assert.deepEqual(
    { orders: open.orders, filled: open.filled, target: open.target, stop: open.stop, open: open.open, unfilled: open.unfilled, resolved: open.resolved, winRatePct: open.winRatePct, rNet: open.rNet, maxDrawdownR: open.maxDrawdownR, maxDrawdownPct: open.maxDrawdownPct },
    { orders: 185, filled: 170, target: 26, stop: 119, open: 25, unfilled: 15, resolved: 145, winRatePct: 17.93, rNet: 37.6378, maxDrawdownR: 19.4783, maxDrawdownPct: 14.37 }
  );
  const approved = model.exec({ ...base, gate: "trade_approved_and_direction_matched" }).agg;
  assert.equal(approved.orders, 27);
  assert.equal(approved.rNet, 9.1112);
  const astra = model.exec({ frame: "matched_88", engine: "astra_cohort_8310", venue: "ftmo_mt5_ticks",
    rule: "documented_reclaim_3r", gate: "direction_matched", market: "all", direction: "all", band: "all", outcome: "all" }).agg;
  assert.equal(astra.orders, 142);
  assert.equal(astra.rNet, -35.627);
  assert.equal(astra.maxDrawdownR, 38.8578);
  const astraFive = model.exec({ frame: "matched_88", engine: "astra_cohort_8310", venue: "ftmo_mt5_ticks",
    rule: "documented_reclaim_5r", gate: "direction_matched", market: "all", direction: "all", band: "all", outcome: "all" }).agg;
  assert.equal(astraFive.orders, 132);
  assert.equal(astraFive.rNet, -47.1961);
  assert.equal(astraFive.maxDrawdownR, 50.0813);
});
test("the outcome filter counts winning, losing and open trades and never attributes an unfilled order to a split", () => {
  const base = { frame: "window_521", engine: "baseline_A", venue: "ftmo_mt5_ticks", rule: "documented_reclaim_5r",
    gate: "direction_matched", market: "all", direction: "all", band: "all" };
  const stops = model.exec({ ...base, outcome: "stop" }).agg;
  assert.equal(stops.filled, 119);
  assert.equal(stops.rNet, -119);
  const targets = model.exec({ ...base, outcome: "target" }).agg;
  assert.equal(targets.filled, 26);
  assert.equal(targets.rNet, 130);
  const openTrades = model.exec({ ...base, outcome: "open" }).agg;
  assert.equal(openTrades.filled, 25);
  const unfilled = model.exec({ ...base, outcome: "no_fill" });
  assert.equal(unfilled.unfilledOnly, true);
  assert.equal(unfilled.unfilled, 15);
  assert.equal(unfilled.orders, 185);
  const published = comparison.l2l.window_521.baseline_A.ftmo_mt5_ticks.documented_reclaim_5r.direction_matched.by_market.EURUSD;
  const perMarket = model.exec({ ...base, market: "EURUSD", outcome: "no_fill" });
  assert.equal(perMarket.unfilled, published.no_fill, "a market's unfilled count is the published by-market one");
  const split = model.exec({ ...base, direction: "BULLISH" });
  assert.equal(split.agg.unfilled, null, "an unfilled order is never attributed to a direction");
  assert.equal(split.agg.orders, null, "nor is the order count");
  assert.equal(split.agg.split, true);
});

test("the execution rows split cleanly by direction and by conviction band", () => {
  const base = { frame: "window_521", engine: "baseline_A", venue: "ftmo_mt5_ticks", rule: "documented_reclaim_5r",
    gate: "direction_matched", market: "all", band: "all", outcome: "all" };
  const all = model.exec({ ...base, direction: "all" }).agg;
  const bullish = model.exec({ ...base, direction: "BULLISH" }).agg;
  const bearish = model.exec({ ...base, direction: "BEARISH" }).agg;
  assert.equal(bullish.filled + bearish.filled, all.filled);
  assert.ok(Math.abs(bullish.rNet + bearish.rNet - all.rNet) <= 0.0002);
  const bands = model.bandsFor({ frame: "window_521", engine: "baseline_A" }).reduce((acc, band) => {
    const part = model.exec({ ...base, direction: "all", band }).agg;
    return { filled: acc.filled + part.filled, rNet: acc.rNet + part.rNet };
  }, { filled: 0, rNet: 0 });
  assert.equal(bands.filled, all.filled, "every filled trade carries one of the candidate's published bands");
  assert.ok(Math.abs(bands.rNet - all.rNet) <= 0.0002);
  const candidate = model.exec({ frame: "window_521", engine: "candidate_B", venue: "ftmo_mt5_ticks",
    rule: "documented_reclaim_5r", gate: "direction_matched", market: "all", direction: "all", band: 1, outcome: "all" });
  assert.equal(candidate.agg.filled, 0, "the uncalibrated candidate has no band-1 trades to show");
});
test("the shared summary on disk is the very computation the page draws", () => {
  const rebuilt = api.summaryOf(model);
  assert.deepEqual(rebuilt.directional, summaryFile.directional);
  assert.deepEqual(rebuilt.execution, summaryFile.execution);
  assert.equal(summaryFile.reconciliation.passed, summaryFile.reconciliation.total);
  assert.ok(summaryFile.directional.length >= 1035 && summaryFile.execution.length >= 848);
  const check = spawnSync(process.execPath, ["scripts/build_usd_l1_comparison_summary.js", "--check"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(check.status, 0, check.stderr || check.stdout);
  assert.match(check.stdout, /matches the rebuilt summary/);
  const cohort = spawnSync(process.execPath, ["scripts/build_usd_llm_challenger_v2_cohort_results.js", "--check"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(cohort.status, 0, cohort.stderr || cohort.stdout);
});

test("the independent verification script passes on the committed package", () => {
  const run = spawnSync(process.execPath, ["scripts/verify_usd_l1_four_engine_comparison.js"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr || run.stdout);
  assert.match(run.stdout, /18\/18 checks passed/);
  ["session_dates_are_the_sealed_records", "trade_counts_reconcile", "equity_curves_are_correct",
    "execution_mechanics_are_identical", "summary_rows_equal_the_published_figures",
    "the_candidate_publishes_no_conviction_band_and_none_is_supplied",
    "missing_live_inputs_are_stated_and_never_filled", "no_private_tape_row_or_credential_is_published"]
    .forEach((id) => assert.ok(run.stdout.includes("PASS  " + id), id + " must pass"));
});

test("an artefact that fails a check yields no figure, and an absent one is awaiting in words", () => {
  const broken = JSON.parse(JSON.stringify(comparison));
  broken.frames.window_521.engines.baseline_A.tallies.DXY.hit += 1;
  const rejected = api.build({ comparison: broken, replay });
  assert.equal(rejected.published, true);
  assert.equal(rejected.ok, false);
  assert.ok(rejected.problems.length > 0);
  assert.equal(typeof rejected.count, "undefined", "no count is offered by a rejected artefact");
  assert.equal(typeof rejected.exec, "undefined");
  assert.equal(api.summaryOf(rejected), null);
  const absent = api.build({ comparison: null, replay: null });
  assert.equal(absent.published, false);
  assert.equal(absent.ok, false);
  assert.match(absent.problems[0], /no four-engine comparison has been published/);
});

test("the module reads the artefacts and builds nodes: no eval, no innerHTML, no fetch, no network", () => {
  const source = fs.readFileSync(path.join(ROOT, "backtester/assets/backtest-results-comparison.js"), "utf8");
  assert.doesNotMatch(source, /\beval\s*\(|document\.write|innerHTML/);
  assert.doesNotMatch(source, /\bfetch\s*\(|XMLHttpRequest/);
  assert.match(source, /Nothing here runs a simulation, reads a price, computes a score or invents a band/);
  assert.equal(api.PATHS.pdf, "docs/research/usd-session/comparative/USD_L1_FOUR_ENGINE_COMPARISON_20261228.pdf");
  assert.equal(api.PATHS.summary, "data/usd-layer1-inputs/usd-l1-four-engine-comparison-summary-v1.json");
});
