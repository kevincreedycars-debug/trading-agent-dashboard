"use strict";

/**
 * The four-condition backtest report over sealed dataset version 12.
 *
 * The report is committed beside the record it reads, so these tests hold it to the record: the session and
 * gate counts must reconcile, the two directional conditions must quote the executable's own scoring figures,
 * the two L2L mechanics tests must be reported blocked with the exact tapes, ladders and setups they lack,
 * and the build must reproduce the committed bytes without reading anything private.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const REPORT = path.join(ROOT, "data/usd-layer1-inputs/usd-25f-v12-four-condition-report-v1.json");
const EXECUTABLE = path.join(ROOT, "data/usd-layer1-inputs/usd-25f-intended-executable-v12.json");
const BUILDER = path.join(ROOT, "scripts/build_usd_25f_v12_four_condition_report.js");
const report = JSON.parse(fs.readFileSync(REPORT, "utf8"));
const executable = JSON.parse(fs.readFileSync(EXECUTABLE, "utf8"));

const sha256 = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const condition = (id) => report.conditions.find((row) => row.id === id);
const market = (key) => (condition(2).markets || []).find((row) => row.key === key);

test("the report names the sealed dataset it reads and pins the records it was built from", () => {
  assert.equal(report.schema_version, "usd-l1-usd-25f-four-condition-report-v1");
  assert.equal(report.research_only, true);
  assert.equal(report.source.seal_id, "h1-v12");
  assert.equal(report.source.dataset_version, 12);
  assert.equal(report.source.executable_record, "data/usd-layer1-inputs/usd-25f-intended-executable-v12.json");
  assert.equal(report.source.executable_sha256, sha256(EXECUTABLE));
  assert.equal(report.source.seal_record_sha256,
    sha256(path.join(ROOT, "data/usd-layer1-inputs/usd-25f-dataset-v12-seal-record-v1.json")));
  assert.equal(report.source.window.sessions, 521);
  assert.equal(report.source.window.first_session, "2024-12-02");
  assert.equal(report.source.window.last_session, "2026-11-30");
  assert.equal(report.source.scoring_version, executable.scoring.version);
});

test("the session counts are the record's own, and the calls, trades and abstentions add up", () => {
  assert.equal(report.sessions.run, 521);
  assert.deepEqual(report.sessions.outcomes, { allowed: 17, blocked: 318, abstained: 186 });
  assert.equal(report.sessions.calls, 109);
  assert.equal(report.sessions.bullish, 54);
  assert.equal(report.sessions.bearish, 55);
  assert.equal(report.sessions.calls, report.sessions.bullish + report.sessions.bearish);
  assert.equal(report.sessions.trades, 17);
  assert.equal(report.sessions.trades, report.sessions.outcomes.allowed);
  assert.deepEqual(report.sessions.bands, { 1: 15, 2: 65, 3: 25, 4: 4, 5: 0 });
  assert.equal(Object.values(report.sessions.bands).reduce((a, b) => a + b, 0), report.sessions.calls);
  assert.equal(report.sessions.abstentions.total, 186);
  assert.equal(report.sessions.abstentions.deadband_no_call, 94);
  assert.equal(report.sessions.abstentions.called_but_abstained, 92);
  assert.equal(report.sessions.abstentions.deadband_no_call + report.sessions.abstentions.called_but_abstained, 186);
  assert.equal(report.sessions.outcomes.allowed + report.sessions.outcomes.abstained + report.sessions.outcomes.blocked, 521);
  assert.equal(report.sessions.sessions_with_all_twelve_signals, 278);
  assert.equal(report.sessions.calls_on_all_twelve_signals, 54);
});

test("E2 and E3 reconcile to the blocked count: 316 + 6 - 4 = 318", () => {
  const gate = report.gate_reconciliation;
  assert.deepEqual(gate.gate_states, { open: 205, closed: 312, undefined: 4 });
  assert.equal(gate.E2.sessions_blocked, 316);
  assert.equal(gate.E2.gate_closed, 312);
  assert.equal(gate.E2.gate_undefined, 4);
  assert.equal(gate.E2.check, true);
  assert.equal(gate.E2.sessions_blocked, gate.E2.gate_closed + gate.E2.gate_undefined);
  assert.equal(gate.E3.sessions_blocked, 6);
  assert.equal(gate.E3.also_blocked_at_E2, 4);
  assert.equal(gate.E3.E3_only, 2);
  assert.equal(gate.blocked_union.arithmetic, "316 + 6 - 4 = 318");
  assert.equal(gate.blocked_union.blocked_outcome, 318);
  assert.equal(gate.blocked_union.holds, true);
  assert.equal(gate.blocked_with_a_band, 1);
  assert.deepEqual(gate.failed_checks, executable.run.failed_checks);
  assert.deepEqual(gate.by_outcome_and_failed_check, {
    "abstained|E5": 94,
    "abstained|E6": 92,
    "allowed|": 17,
    "blocked|E2+E3+E5": 4,
    "blocked|E2+E5": 312,
    "blocked|E3+E5": 1,
    "blocked|E3+E6": 1
  });
  assert.equal(gate.E5_and_E6.E5, 411);
  assert.equal(gate.E5_and_E6.E6, 93);
});


test("condition 1 is the FTMO DXY.cash benchmark, quoted exactly as the executable scored it", () => {
  const first = condition(1);
  const scored = executable.scoring.benchmarks.find((row) => row.key === "DXY");
  assert.equal(first.status, "scored");
  assert.equal(first.outcome_tape.sealed_input, "ice");
  assert.match(first.outcome_tape.provenance, /not the ICE cash DXY/);
  assert.equal(first.benchmark.key, "DXY");
  assert.equal(first.benchmark.usd_bullish_predicts, "UP");
  assert.equal(first.benchmark.flat_band_pct, 0.086);
  assert.equal(first.benchmark.calls, 109);
  assert.equal(first.benchmark.scored, 84);
  assert.equal(first.benchmark.hit, 37);
  assert.equal(first.benchmark.miss, 47);
  assert.equal(first.benchmark.flat, 18);
  assert.equal(first.benchmark.no_outcome, 7);
  assert.equal(first.benchmark.accuracy_pct, 44.05);
  assert.equal(first.benchmark.wilson_lower_95_pct, 33.92);
  for (const field of ["calls", "hit", "miss", "flat", "no_outcome", "scored", "accuracy_pct", "wilson_lower_95_pct"]) {
    assert.equal(first.benchmark[field], scored[field], field);
  }
  assert.equal(first.benchmark.by_data_completeness.all_twelve_signals.scored, 41);
  assert.equal(first.benchmark.by_data_completeness.all_twelve_signals.accuracy_pct, 51.22);
  assert.equal(first.benchmark.by_data_completeness.short_of_twelve.scored, 43);
});

test("condition 2 scores EUR/USD, XAU/USD and NAS100 on the sealed series and declares BTC/USD unscored", () => {
  const second = condition(2);
  assert.equal(second.status, "scored_on_three_of_four");
  assert.deepEqual(second.markets.map((row) => row.key), ["EURUSD", "XAUUSD", "NAS100"]);
  const eur = market("EURUSD");
  assert.equal(eur.flat_band_pct, 0.1);
  assert.equal(eur.scored, 69);
  assert.equal(eur.accuracy_pct, 46.38);
  assert.equal(eur.wilson_lower_95_pct, 35.11);
  const gold = market("XAUUSD");
  assert.equal(gold.flat_band_pct, 0.152);
  assert.equal(gold.calls, 109);
  assert.equal(gold.scored, 85);
  assert.equal(gold.hit, 50);
  assert.equal(gold.miss, 35);
  assert.equal(gold.flat, 21);
  assert.equal(gold.no_outcome, 3);
  assert.equal(gold.accuracy_pct, 58.82);
  assert.equal(gold.wilson_lower_95_pct, 48.2);
  assert.equal(gold.is_official_benchmark, false);
  const nasdaq = market("NAS100");
  assert.equal(nasdaq.flat_band_pct, 0.21);
  assert.equal(nasdaq.calls, 109);
  assert.equal(nasdaq.scored, 89);
  assert.equal(nasdaq.hit, 46);
  assert.equal(nasdaq.miss, 43);
  assert.equal(nasdaq.flat, 14);
  assert.equal(nasdaq.no_outcome, 6);
  assert.equal(nasdaq.accuracy_pct, 51.69);
  assert.equal(nasdaq.wilson_lower_95_pct, 41.45);
  assert.equal(nasdaq.is_official_benchmark, false);
  assert.match(nasdaq.label, /broker CFD quote/);
  for (const row of second.markets) {
    assert.equal(row.scored, row.hit + row.miss, `${row.key} scored is hit plus miss`);
    assert.equal(row.calls, row.hit + row.miss + row.flat + row.no_outcome, `${row.key} calls add up`);
    assert.equal(row.calls, 109);
    assert.equal(row.by_data_completeness.all_twelve_signals.calls + row.by_data_completeness.short_of_twelve.calls, 109);
  }
  assert.equal(second.unavailable.length, 1);
  const btc = second.unavailable[0];
  assert.equal(btc.key, "BTCUSD");
  assert.equal(btc.status, "not_scored_no_sealed_outcome_tape");
  assert.equal(btc.sessions_required, 521);
  assert.equal(btc.sessions_with_an_outcome, 0);
  assert.deepEqual(btc.date_range, { first_session: "2024-12-02", last_session: "2026-11-30" });
  assert.match(btc.missing_coverage, /no BTC\/USD series of any timeframe/);
  // The three scored markets are the ones the executable's own scoring block carries.
  for (const row of second.markets) {
    const scored = executable.scoring.benchmarks.find((entry) => entry.key === row.key);
    assert.equal(row.accuracy_pct, scored.accuracy_pct, row.key);
    assert.equal(row.scored, scored.scored, row.key);
  }
});


test("conditions 3 and 4 are blocked with no simulated trade, R multiple, drawdown or equity curve", () => {
  for (const [id, rule, target] of [[3, "full_5r", 5], [4, "half_3r", 3]]) {
    const row = condition(id);
    assert.equal(row.status, "blocked");
    assert.equal(row.rule.rule, rule);
    assert.equal(row.rule.target_r, target);
    assert.equal(row.rule.stop_r, 1);
    assert.equal(row.trades, 0);
    assert.equal(row.win_rate, null);
    assert.equal(row.r_gross_total, null);
    assert.equal(row.r_net_total, null);
    assert.equal(row.max_drawdown_pct, null);
    assert.deepEqual(row.equity_curve, []);
    assert.ok(row.blocked_on.length > 0);
    assert.equal(row.audit, "l2l_availability");
  }
  assert.equal(condition(3).rule.ladder, "original_levels");
  assert.equal(condition(4).rule.ladder, "levels_plus_midpoints");
});

test("the L2L availability audit names the tapes, ladders and setups each market lacks", () => {
  const audit = report.l2l_availability;
  assert.equal(audit.verdict, "blocked_no_simulation_run");
  assert.equal(audit.sessions_in_window, 521);
  assert.deepEqual(audit.markets.map((row) => row.key), ["EURUSD", "XAUUSD", "NAS100", "BTCUSD"]);
  for (const row of audit.markets) {
    assert.equal(row.five_minute_tape.sessions_in_window, 0, `${row.key} has no sealed five-minute tape`);
    assert.equal(row.setups_declared, 0, `${row.key} declares no setup`);
    assert.equal(row.trades, 0);
    assert.equal(row.equity_curve.length, 0);
    assert.equal(row.pre_session_ladder.snapshot_file, "l2l-levels-2026-10-04T16-14-19Z.json");
    assert.equal(row.pre_session_ladder.levels_in_that_snapshot, 22);
    assert.equal(row.pre_session_ladder.first_session_this_can_price, "2026-10-05");
    assert.equal(row.pre_session_ladder.sessions_in_window_it_can_price, 41);
    assert.equal(row.pre_session_ladder.called_sessions_in_window_it_can_price, 6);
  }
  assert.equal(audit.markets.find((row) => row.key === "EURUSD").one_hour_tape_with_ohlc.bars, 13341);
  assert.equal(audit.markets.find((row) => row.key === "XAUUSD").one_hour_tape_with_ohlc.bars, 0);
  assert.equal(audit.markets.find((row) => row.key === "NAS100").one_hour_tape_with_ohlc.bars, 0);
  assert.equal(audit.markets.find((row) => row.key === "BTCUSD").outcome_tape, null);
  assert.equal(audit.markets.find((row) => row.key === "NAS100").matrix_ladder_symbol, "US100.cash");
  assert.equal(audit.markets.find((row) => row.key === "EURUSD").matrix_ladder_symbol, "EURUSD");
  assert.deepEqual(audit.five_minute_archive.coverage.sessions_held, ["2026-11-04", "2026-11-05", "2026-11-06"]);
  assert.equal(audit.five_minute_archive.coverage.instruments_with_bid_ask, 0);
  assert.equal(audit.ladder_evidence.snapshots.length, 1);
  assert.match(audit.blocking_rule, /setups_declared: 0/);
  assert.ok(audit.what_would_unblock.length >= 3);
});

test("the missing-data list gives an instrument, a timeframe, a date range and a coverage figure for every gap", () => {
  const rows = report.missing_data;
  assert.ok(rows.length >= 7, "the BTC/USD tape, four five-minute tapes, the ladder and the setups");
  for (const row of rows) {
    assert.ok(row.instrument.length > 0, "every gap names its instrument");
    assert.ok(row.timeframe.length > 0, "every gap names its timeframe");
    assert.equal(row.date_range.first_session, "2024-12-02");
    assert.equal(row.date_range.last_session, "2026-11-30");
    assert.ok(Number.isInteger(row.sessions_covered) && row.sessions_covered >= 0);
    assert.equal(row.sessions_required, 521);
    assert.ok(row.sessions_covered <= row.sessions_required);
    assert.ok(row.missing_coverage.length > 20);
  }
  const btc = rows.find((row) => row.condition === 2 && row.instrument === "BTC/USD");
  assert.equal(btc.sessions_covered, 0);
  const ladder = rows.find((row) => row.timeframe === "pre-session level ladder snapshot");
  assert.equal(ladder.sessions_covered, 41);
  const setups = rows.find((row) => /declared setup/.test(row.timeframe));
  assert.equal(setups.sessions_covered, 0);
});

test("a fresh build reproduces the committed report byte for byte", () => {
  const result = spawnSync(process.execPath, [BUILDER, "--check"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(result.status, 0, `build --check failed: ${result.stdout}${result.stderr}`);
});
