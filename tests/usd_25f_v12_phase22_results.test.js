"use strict";

/**
 * The Phase 22 outcome and execution results over sealed dataset version 12.
 *
 * The artefact is committed; the private package it was computed from is not. These tests therefore hold the
 * artefact to itself, to the sealed records it reads and to the rule modules, and they check that no tape, bar or
 * private path travelled into the repository: every tally is recomputed from the rows the artefact publishes.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");

const controller = require("../backtester/lib/usd_layer1_backtester/backtest_controller");
const reclaim = require("../lib/layer1_backtesting/l2l_reclaim");

const ROOT = path.join(__dirname, "..");
const RESULTS = path.join(ROOT, "data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json");
const BUILDER = path.join(ROOT, "scripts/build_usd_25f_v12_phase22_results.js");
const results = JSON.parse(fs.readFileSync(RESULTS, "utf8"));
const executable = JSON.parse(
  fs.readFileSync(path.join(ROOT, "data/usd-layer1-inputs/usd-25f-intended-executable-v12.json"), "utf8")
);
const fourCondition = JSON.parse(
  fs.readFileSync(path.join(ROOT, "data/usd-layer1-inputs/usd-25f-v12-four-condition-report-v1.json"), "utf8")
);

const sha256 = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const round = (value, decimals) => Math.round(value * 10 ** decimals) / 10 ** decimals;
const source = (key) => results.l2l_simulation.sources.find((row) => row.key === key);
const LANES = ["EURUSD", "XAUUSD", "NAS100", "BTCUSD"];

test("the artefact names the sealed dataset it reads and pins every committed record it was built from", () => {
  assert.equal(results.schema_version, "usd-l1-usd-25f-phase22-execution-results-v1");
  assert.equal(results.research_only, true);
  assert.equal(results.source.seal_id, "h1-v12");
  assert.equal(results.source.dataset_version, 12);
  assert.equal(results.source.executable_record, "data/usd-layer1-inputs/usd-25f-intended-executable-v12.json");
  assert.equal(results.source.seal_record, "data/usd-layer1-inputs/usd-25f-dataset-v12-seal-record-v1.json");
  assert.equal(results.source.four_condition_report, "data/usd-layer1-inputs/usd-25f-v12-four-condition-report-v1.json");
  for (const [field, record] of [
    ["executable_sha256", results.source.executable_record],
    ["seal_record_sha256", results.source.seal_record],
    ["four_condition_report_sha256", results.source.four_condition_report],
    ["level_snapshot_index_sha256", results.source.level_snapshot_index],
    ["run_v1_sha256", results.source.run_v1_flat_bands],
    ["market_matrix_sha256", results.source.market_matrix]
  ]) {
    const text = fs.readFileSync(path.join(ROOT, record), "utf8").replace(/^\uFEFF/, "");
    assert.equal(results.source[field], crypto.createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex"), field);
  }
  assert.equal(results.source.window.sessions, 521);
  assert.equal(results.source.window.first_session, "2024-12-02");
  assert.equal(results.source.window.last_session, "2026-11-30");
  // The sealed record and the published four-condition report are untouched by this pass.
  assert.equal(
    results.source.seal_sha256,
    JSON.parse(fs.readFileSync(path.join(ROOT, results.source.seal_record), "utf8")).dataset.seal_sha256
  );
  assert.deepEqual(results.source.four_condition_report_conditions, ["1:scored", "2:scored_on_three_of_four", "3:blocked", "4:blocked"]);
  assert.deepEqual(
    fourCondition.conditions.map((row) => `${row.id}:${row.status}`),
    results.source.four_condition_report_conditions
  );
});

test("the package intake passed every check, the digests recomputed, and no tape was copied into the repository", () => {
  const intake = results.package_intake;
  assert.equal(intake.accepted, true);
  assert.deepEqual(
    intake.checks.map((check) => `${check.id}:${check.pass}`),
    ["P1:true", "P2:true", "P3:true", "P4:true", "P5:true", "P6:true", "P7:true", "P8:true"]
  );
  assert.equal(intake.manifest.files_listed, 2102);
  assert.equal(intake.manifest.files_verified, 2102);
  assert.equal(intake.manifest.missing.length, 0);
  assert.equal(intake.manifest.mismatched.length, 0);
  assert.equal(intake.tapes.lane_sessions_total, 2084);
  assert.equal(intake.tapes.lane_sessions_with_tape, 2081);
  assert.equal(intake.tapes.coverage_pct, 99.86);
  assert.equal(intake.outcome_series.primary.sessions_present, 510);
  assert.equal(intake.outcome_series.primary.sessions_total, 521);
  assert.equal(intake.outcome_series.primary.missing_dates.length, 11);
  assert.equal(intake.outcome_series.primary.agreement_with_package_read.mismatches.length, 0);
  assert.equal(intake.outcome_series.second.sessions_present, 409);
  assert.equal(intake.level_eligibility.sessions_eligible_for_all_four, 41);
  assert.equal(intake.level_eligibility.snapshot.file, "l2l-levels-2026-10-04T16-14-19Z.json");
  assert.equal(
    intake.level_eligibility.snapshot.sha256,
    sha256(path.join(ROOT, "data/usd-layer1-backtester/level-snapshots/l2l-levels-2026-10-04T16-14-19Z.json"))
  );
  assert.equal(intake.level_eligibility.snapshot.generated_at_utc, "2026-10-04T16:14:19Z");
  // The private tapes never enter the repository: no bar array, no tape file name and no local drive path.
  const text = JSON.stringify(results);
  assert.equal(/"m5"\s*:/.test(text), false, "no five-minute bar array travels in the artefact");
  assert.equal(/m5-tapes\//.test(text), false, "no tape path travels in the artefact");
  assert.equal(/[A-Za-z]:[\\/]trading-agent-data-gatherer/.test(text), false, "no gatherer drive path travels in the artefact");
  assert.equal(/\.local[\\/]usd25f/.test(text), false, "no gatherer .local path travels in the artefact");
  // Three lane-sessions are recorded market closures, not missing tapes.
  const closures = LANES.flatMap((key) => intake.tapes.lanes[key].closed_market.map((date) => `${key} ${date}`));
  assert.deepEqual(closures.sort(), ["NAS100 2025-04-18", "XAUUSD 2025-04-18", "XAUUSD 2026-04-03"]);
  assert.ok(intake.outcome_series.primary.missing_dates.includes("2026-11-20"));
  assert.equal(intake.outcome_series.primary.missing_dates.length, 11);
});

test("the owner's five decisions are recorded in the artefact and are the ones the code applied", () => {
  const byId = Object.fromEntries(results.owner_decisions.map((row) => [row.id, row]));
  assert.deepEqual(Object.keys(byId).sort(), ["D1", "D2", "D3", "D4", "D5"]);
  assert.equal(byId.D1.decision, "first_per_pair");
  assert.match(byId.D1.words, /first_per_pair/);
  assert.match(byId.D2.words, /41 historically evidenced L2L sessions/);
  assert.match(byId.D2.words, /Do not invent levels for the remaining 480/);
  assert.match(byId.D3.words, /genuine bid\/ask execution data as the primary basis/);
  assert.match(byId.D4.words, /FTMO BTCUSD explicitly labelled as the broker CFD/);
  assert.match(byId.D4.words, /510\/521/);
  assert.match(byId.D5.words, /l2l_reclaim\.js and the documented three-leg reclaim mechanism/);
  assert.equal(results.l2l_simulation.arming.mode, "first_per_pair");
  assert.deepEqual(results.l2l_simulation.arming.modes, ["per_line", "first_per_pair"]);
  assert.equal(results.l2l_simulation.eligible_sessions.count, 41);
  assert.equal(results.l2l_simulation.eligible_sessions.excluded_sessions, 480);
  assert.equal(results.l2l_simulation.rule_source.version, reclaim.RULE_VERSION);
  assert.deepEqual(
    results.l2l_simulation.rule_source.rules.map((row) => `${row.id}:${row.ladder}:${row.r_multiple}`),
    ["documented_reclaim_5r:original_levels:5", "documented_reclaim_3r:levels_plus_midpoints:3"]
  );
  assert.match(results.l2l_simulation.rule_source.execution_basis.long, /ask\.low <= line/);
  assert.match(results.l2l_simulation.rule_source.execution_basis.short, /bid\.high >= line/);
});


const builder = require("../scripts/build_usd_25f_v12_phase22_results.js");

/** Recount one market's tally from the per-session rows the artefact publishes and the sealed run's answers. */
function recountBlock(rows, usdBullishPredicts, flatBandPct) {
  const answers = new Map(executable.per_session.map((row) => [row.date, row]));
  const counts = { calls: 0, hit: 0, miss: 0, flat: 0, no_outcome: 0, scored: 0 };
  for (const row of rows) {
    const answer = answers.get(row.date);
    assert.ok(answer, `${row.date} is one of the sealed run's sessions`);
    assert.equal(row.market_direction, builder.classify(row.move_pct, flatBandPct), `${row.date} direction`);
    assert.equal(row.result, builder.resultOf(answer.direction, row.market_direction, usdBullishPredicts), `${row.date} result`);
    if (answer.outcome === "blocked") continue;
    if (!(answer.direction && answer.direction !== "NO_CALL")) continue;
    counts.calls += 1;
    if (row.result === "hit") {
      counts.hit += 1;
      counts.scored += 1;
    } else if (row.result === "miss") {
      counts.miss += 1;
      counts.scored += 1;
    } else if (row.result === "flat") counts.flat += 1;
    else counts.no_outcome += 1;
  }
  counts.accuracy = counts.scored ? round(counts.hit / counts.scored, 4) : null;
  counts.wilson_lower_95 = counts.scored ? controller.wilsonLowerBound(counts.hit, counts.scored) : null;
  return counts;
}

test("BTC/USD directional accuracy is scored on the collected series under the sealed contract", () => {
  const btc = results.condition_2_btcusd;
  assert.equal(btc.key, "BTCUSD");
  assert.match(btc.label, /FTMO BTCUSD broker crypto CFD/);
  assert.equal(btc.is_official_benchmark, false);
  assert.equal(btc.usd_bullish_predicts, "DOWN");
  assert.equal(btc.flat_band_pct, 0.553);
  assert.match(btc.flat_band_source, /run-v1\.json#run\.flat_bands\.BTCUSD\.flat_band_pct/);
  assert.equal(btc.coverage.sessions_present, 510);
  assert.equal(btc.coverage.sessions_total, 521);
  assert.equal(btc.coverage.coverage_pct, 97.89);
  assert.equal(btc.coverage.missing_dates.length, 11);
  assert.match(btc.note, /broker crypto CFD/);
  assert.match(btc.note, /not Binance BTCUSDT spot/);
  // The tally is recountable from the rows the artefact publishes.
  assert.equal(btc.per_session.length, 521);
  const counted = recountBlock(btc.per_session, btc.usd_bullish_predicts, btc.flat_band_pct);
  assert.equal(btc.calls, 109);
  assert.equal(btc.calls, counted.calls);
  assert.equal(btc.hit, counted.hit);
  assert.equal(btc.miss, counted.miss);
  assert.equal(btc.flat, counted.flat);
  assert.equal(btc.no_outcome, counted.no_outcome);
  assert.equal(btc.scored, counted.scored);
  assert.equal(btc.scored, btc.hit + btc.miss);
  assert.equal(btc.calls, btc.hit + btc.miss + btc.flat + btc.no_outcome);
  assert.equal(btc.accuracy, counted.accuracy);
  assert.equal(btc.accuracy_pct, round(btc.accuracy * 100, 2));
  assert.equal(btc.wilson_lower_95, counted.wilson_lower_95);
  assert.equal(btc.wilson_lower_95_pct, round(btc.wilson_lower_95 * 100, 2));
  assert.equal(btc.by_data_completeness.all_twelve_signals.calls + btc.by_data_completeness.short_of_twelve.calls, btc.calls);
  assert.equal(
    Object.values(btc.by_split).reduce((total, entry) => total + entry.calls, 0),
    btc.calls
  );
  // The absent sessions carry no outcome and were not carried forward.
  for (const row of btc.per_session) {
    if (btc.coverage.missing_dates.includes(row.date)) {
      assert.equal(row.move_pct, null);
      assert.equal(row.market_direction, null);
      assert.equal(row.result, "unscored");
    }
  }
  // The OANDA series is filed apart, with its own coverage and its own denominator.
  const alt = btc.alternative_series;
  assert.match(alt.role, /never blended/);
  assert.equal(alt.coverage.sessions_present, 409);
  const recountAlt = recountBlock(alt.per_session, alt.usd_bullish_predicts, alt.flat_band_pct);
  assert.equal(alt.scored, recountAlt.scored);
  assert.equal(alt.accuracy_pct, round(recountAlt.accuracy * 100, 2));
});


test("the four-market comparison quotes the sealed three unchanged and adds BTC/USD beside them", () => {
  const four = results.four_market_direction;
  assert.deepEqual(four.markets.map((row) => row.key), ["EURUSD", "XAUUSD", "NAS100", "BTCUSD"]);
  for (const key of ["EURUSD", "XAUUSD", "NAS100"]) {
    const row = four.markets.find((entry) => entry.key === key);
    const sealed = executable.scoring.benchmarks.find((entry) => entry.key === key);
    for (const field of ["calls", "hit", "miss", "flat", "no_outcome", "scored", "accuracy_pct", "wilson_lower_95_pct", "flat_band_pct"]) {
      assert.equal(row[field], sealed[field], `${key} ${field}`);
    }
    assert.match(row.source, /sealed scoring, unchanged/);
  }
  const btcRow = four.markets.find((entry) => entry.key === "BTCUSD");
  assert.equal(btcRow.accuracy_pct, results.condition_2_btcusd.accuracy_pct);
  assert.equal(btcRow.scored, results.condition_2_btcusd.scored);
  assert.match(btcRow.source, /Phase 22/);
  const comparison = four.comparison;
  assert.equal(comparison.markets_scored, 4);
  assert.match(comparison.no_aggregate, /no accuracy is blended/);
  assert.equal(comparison.highest.key, comparison.order_by_accuracy[0]);
  assert.equal(comparison.lowest.key, comparison.order_by_accuracy[comparison.order_by_accuracy.length - 1]);
  assert.equal(comparison.spread_pp, round(comparison.highest.accuracy_pct - comparison.lowest.accuracy_pct, 2));
  const accuracies = four.markets.map((row) => row.accuracy_pct);
  assert.equal(comparison.highest.accuracy_pct, Math.max(...accuracies));
  assert.equal(comparison.lowest.accuracy_pct, Math.min(...accuracies));
  // Every market keeps its own denominator.
  for (const row of four.markets) {
    assert.equal(row.scored, row.hit + row.miss, `${row.key} scored`);
    assert.equal(row.calls, row.hit + row.miss + row.flat + row.no_outcome, `${row.key} calls`);
    assert.equal(row.calls, 109, `${row.key} calls are the sealed run's`);
  }
});

test("every simulated setup is internally consistent and inside the ladder-eligible sessions", () => {
  const eligible = results.l2l_simulation.eligible_sessions;
  const eligibleList = executable.per_session.map((row) => row.date).filter((date) => date >= "2026-10-05");
  assert.equal(eligibleList.length, 41);
  for (const sourceKey of ["ftmo_mt5_ticks", "oanda_m5_ba"]) {
    const entry = source(sourceKey);
    for (const ruleId of ["documented_reclaim_5r", "documented_reclaim_3r"]) {
      const rule = entry.rules[ruleId];
      const rMultiple = rule.rule.r_multiple;
      for (const lane of LANES) {
        const market = rule.markets[lane];
        assert.equal(market.sessions_tested, 41);
        assert.equal(market.orders, market.paths.length, `${sourceKey} ${ruleId} ${lane} orders`);
        assert.equal(market.filled, market.target + market.stop + market.open);
        assert.equal(market.orders, market.filled + market.no_fill);
        assert.equal(market.setups_taken, market.orders + market.refusals.count);
        assert.equal(market.setups_taken, market.sessions_with_a_setup);
        for (const path of market.paths) {
          assert.ok(eligibleList.includes(path.date), `${path.date} is a ladder-eligible session`);
          assert.equal(path.rule, ruleId);
          assert.equal(path.market, lane);
          assert.ok(["long", "short"].includes(path.direction));
          assert.ok(["target", "stop", "open", "no_fill"].includes(path.outcome));
          assert.equal(path.filled, path.outcome !== "no_fill");
          if (path.outcome === "no_fill") {
            assert.equal(path.r_gross, null);
            assert.equal(path.fill_at_utc, null);
            continue;
          }
          assert.ok(Date.parse(path.armed_at_utc) < Date.parse(path.fill_at_utc), `${path.date} arms before it fills`);
          assert.ok(Date.parse(path.fill_at_utc) <= Date.parse(path.exit_at_utc), `${path.date} exits at or after its fill`);
          if (path.direction === "long") {
            assert.ok(path.stop < path.entry && path.entry < path.target, `${path.date} long geometry`);
          } else {
            assert.ok(path.stop > path.entry && path.entry > path.target, `${path.date} short geometry`);
          }
          assert.equal(path.risk, round(Math.abs(path.entry - path.stop), 6));
          assert.equal(path.reward, round(Math.abs(path.target - path.entry), 6));
          assert.equal(round(path.reward / rMultiple, 6), path.risk, `${path.date} stop at reward/${rMultiple}`);
          if (path.outcome === "target") assert.equal(path.r_gross, rMultiple);
          if (path.outcome === "stop") assert.ok(path.r_gross <= -1 + 1e-9);
          assert.equal(path.r_net, path.r_gross);
        }
        if (market.resolved === 0) assert.equal(market.win_rate, null);
        else assert.equal(market.win_rate, round(market.target / market.resolved, 4));
        assert.equal(market.win_rate_pct, market.resolved === 0 ? null : round((market.target / market.resolved) * 100, 2));
        assert.equal(market.r_gross_total, market.r_net_total);
      }
    }
  }
});


/** Recompute an equity curve's cumulative R and its largest peak-to-trough fall from the rows it published. */
function auditCurve(curve, startingUnits = 100) {
  let cumulative = 0;
  let peak = startingUnits;
  let maxDrawdownR = 0;
  let maxDrawdownPct = 0;
  for (const [index, row] of curve.entries()) {
    assert.equal(row.trade, index + 1);
    cumulative += row.r_net;
    const equity = round(startingUnits + cumulative, 4);
    peak = Math.max(peak, equity);
    const drawdown = peak - equity;
    const drawdownPct = peak > 0 ? (drawdown / peak) * 100 : 0;
    maxDrawdownR = Math.max(maxDrawdownR, drawdown);
    maxDrawdownPct = Math.max(maxDrawdownPct, drawdownPct);
    assert.equal(row.cumulative_r, round(cumulative, 4), `trade ${row.trade} cumulative R`);
    assert.equal(row.equity_units, equity, `trade ${row.trade} equity units`);
    assert.equal(row.drawdown_r, round(drawdown, 4), `trade ${row.trade} drawdown R`);
    assert.equal(row.drawdown_pct, round(drawdownPct, 3), `trade ${row.trade} drawdown pct`);
  }
  return {
    filled: curve.length,
    r_net_total: round(cumulative, 4),
    max_drawdown_r: round(maxDrawdownR, 4),
    max_drawdown_pct: round(maxDrawdownPct, 2)
  };
}

test("the equity curve is the cumulative R of the filled trades and the drawdown is its largest fall", () => {
  for (const sourceKey of ["ftmo_mt5_ticks", "oanda_m5_ba"]) {
    const entry = source(sourceKey);
    for (const ruleId of ["documented_reclaim_5r", "documented_reclaim_3r"]) {
      const rule = entry.rules[ruleId];
      for (const lane of LANES) {
        const market = rule.markets[lane];
        const audited = auditCurve(market.equity_curve);
        assert.equal(audited.filled, market.filled, `${sourceKey} ${ruleId} ${lane} filled`);
        assert.equal(audited.r_net_total, market.r_net_total, `${sourceKey} ${ruleId} ${lane} R total`);
        assert.equal(audited.max_drawdown_r, market.max_drawdown_r, `${sourceKey} ${ruleId} ${lane} drawdown R`);
        assert.equal(audited.max_drawdown_pct, market.max_drawdown_pct, `${sourceKey} ${ruleId} ${lane} drawdown pct`);
        // The curve is the filled paths in date order, never the no_fill ones.
        const filledPaths = market.paths.filter((path) => path.filled);
        assert.deepEqual(market.equity_curve.map((row) => `${row.date}:${row.outcome}`), filledPaths.map((path) => `${path.date}:${path.outcome}`));
      }
      const pooled = auditCurve(rule.pooled.equity_curve);
      assert.equal(pooled.filled, rule.pooled.filled, `${sourceKey} ${ruleId} pooled filled`);
      assert.equal(pooled.r_net_total, rule.pooled.r_net_total, `${sourceKey} ${ruleId} pooled R total`);
      assert.equal(pooled.max_drawdown_r, rule.pooled.max_drawdown_r);
      assert.equal(pooled.max_drawdown_pct, rule.pooled.max_drawdown_pct);
      // Pooled in date order, lanes in the declared order, and the pooled total is the sum of the four lanes.
      assert.equal(
        rule.pooled.r_net_total,
        round(LANES.reduce((total, lane) => total + rule.markets[lane].r_net_total, 0), 4)
      );
      const dates = rule.pooled.equity_curve.map((row) => row.date);
      assert.deepEqual(dates, dates.slice().sort(), `${sourceKey} ${ruleId} pooled curve is in date order`);
      assert.equal(rule.pooled.filled, rule.pooled.target + rule.pooled.stop + rule.pooled.open);
      assert.equal(rule.pooled.orders, rule.pooled.filled + rule.pooled.no_fill);
    }
  }
  // The headline repeats the pooled figures and nothing else.
  const headline = results.headline.l2l;
  assert.equal(headline.eligible_sessions, 41);
  assert.equal(headline.arming, "first_per_pair");
  assert.equal(headline.primary_source, "ftmo_mt5_ticks");
  assert.equal(headline.alternative_source, "oanda_m5_ba");
  for (const ruleId of ["documented_reclaim_5r", "documented_reclaim_3r"]) {
    assert.equal(headline.primary[ruleId].trades, source("ftmo_mt5_ticks").rules[ruleId].pooled.filled);
    assert.equal(headline.primary[ruleId].r_net_total, source("ftmo_mt5_ticks").rules[ruleId].pooled.r_net_total);
    assert.equal(headline.alternative[ruleId].r_net_total, source("oanda_m5_ba").rules[ruleId].pooled.r_net_total);
  }
});

test("the builder refuses to run without the private package and leaves the committed artefact alone", () => {
  const before = sha256(RESULTS);
  const missing = spawnSync(process.execPath, [BUILDER], { cwd: ROOT, encoding: "utf8" });
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, /--package <dir>/);
  assert.match(missing.stderr, /private local copy/);
  const absent = spawnSync(process.execPath, [BUILDER, "--package", path.join(ROOT, "no-such-package"), "--check"], {
    cwd: ROOT,
    encoding: "utf8"
  });
  assert.equal(absent.status, 2);
  assert.match(absent.stderr, /package directory not found/);
  assert.equal(sha256(RESULTS), before, "nothing was written by the refusals");
});

