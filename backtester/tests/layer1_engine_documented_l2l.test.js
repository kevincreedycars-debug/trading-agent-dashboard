"use strict";

/**
 * The documented L2L rule's acceptance test (research only).
 *
 * Every expected price in this file is computed here, from the fixture's declared ladder and grid point, by code that
 * does not call the rule. The outcome is walked independently too (`independentlyWalk`), so a bug that moved both the
 * rule and its expectation would still fail. The fixture labels the rule version it exercises; the assertions name the
 * owner's sequence, not the frozen mechanics test's trade-through.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const reclaim = require("../../lib/layer1_backtesting/l2l_reclaim");
const testModules = require("../../lib/layer1_backtesting/test_modules");
const cli = require("../scripts/run_l1_engine");

const ROOT = path.resolve(__dirname, "..", "..");
const FIXTURE = path.join(ROOT, "backtester", "fixtures", "engine-demo", "documented-l2l-dataset-v1.json");
const dataset = JSON.parse(fs.readFileSync(FIXTURE, "utf8").replace(/^\uFEFF/, ""));
const [LONG_SESSION, SHORT_SESSION] = dataset.sessions;
const ENTRY = 1.1;
const POINT = 0.00001;
const FULL_TARGET = 1.10421; // the next line above 1.10000, read here rather than by the rule
const FULL_REWARD = FULL_TARGET - ENTRY;
const FULL_RISK = FULL_REWARD / 5;
const FULL_STOP = ENTRY - FULL_RISK;
const HALF_TARGET = (ENTRY + FULL_TARGET) / 2; // the midpoint between the entry and the next marked line
const HALF_REWARD = HALF_TARGET - ENTRY;
const HALF_RISK = HALF_REWARD / 3;
const HALF_STOP = ENTRY - HALF_RISK;

function simulate(session, rule, direction) {
  const market = session.trade_paths.EURUSD;
  return reclaim.simulateReclaims({
    session,
    candles: market.candles,
    levels: market.levels,
    point: market.point,
    rule,
    arming: market.arming,
    lines: market.reclaim_lines,
    direction
  });
}

/**
 * A deliberately separate walk of the same tape: limit after the arming close, target before fill cancels, stop first
 * on a contested candle. It shares no code with the module under test.
 */
function independentlyWalk({ candles, armIndex, entry, stop, target, side }) {
  for (let index = armIndex + 1; index < candles.length; index += 1) {
    const candle = candles[index];
    const filled = side === "long" ? candle.low <= entry : candle.high >= entry;
    if (!filled) {
      const targetTouched = side === "long" ? candle.high >= target : candle.low <= target;
      if (targetTouched) return { outcome: "no_fill", fill_at_utc: null, exit: null, reason: "target before fill" };
      continue;
    }
    for (let walk = index; walk < candles.length; walk += 1) {
      const bar = candles[walk];
      const stopHit = side === "long" ? bar.low <= stop : bar.high >= stop;
      const targetHit = side === "long" ? bar.high >= target : bar.low <= target;
      if (stopHit) return { outcome: "stop", fill_at_utc: candle.time_utc, exit: stop, reason: "stop" };
      if (targetHit) return { outcome: "target", fill_at_utc: candle.time_utc, exit: target, reason: "target" };
    }
    return { outcome: "open", fill_at_utc: candle.time_utc, exit: null, reason: "session ended" };
  }
  return { outcome: "no_fill", fill_at_utc: null, exit: null, reason: "never filled" };
}

test("the fixture's 5R ticket is the ladder's own arithmetic, not a risk multiple", () => {
  const result = simulate(LONG_SESSION, "documented_reclaim_5r", "long");
  assert.equal(result.paths.length, 1);
  const [path] = result.paths;
  assert.equal(path.direction, "long");
  assert.equal(path.entry, ENTRY);
  assert.equal(path.target, FULL_TARGET);
  assert.equal(path.reward, Number(FULL_REWARD.toFixed(6)));
  assert.equal(path.risk, Number(FULL_RISK.toFixed(6)));
  assert.ok(Math.abs(path.stop - FULL_STOP) < 1e-9, `${path.stop} is ${FULL_STOP}`);
  assert.equal(path.outcome, "target");
  assert.equal(path.r_gross, 5);
  // The stop is a fifth of the entry-to-target distance, not the excursion's own size.
  const excursionLow = Math.min(...LONG_SESSION.trade_paths.EURUSD.candles.map((candle) => candle.low));
  assert.notEqual(Number((ENTRY - excursionLow).toFixed(6)), path.risk);

  const independent = independentlyWalk({
    candles: LONG_SESSION.trade_paths.EURUSD.candles,
    armIndex: 3,
    entry: ENTRY,
    stop: FULL_STOP,
    target: FULL_TARGET,
    side: "long"
  });
  assert.equal(path.outcome, independent.outcome);
  assert.equal(path.fill_at_utc, independent.fill_at_utc);
  assert.equal(path.exit, independent.exit);
});

test("the half grid aims at the midpoint and stops at a third", () => {
  const result = simulate(LONG_SESSION, "documented_reclaim_3r", "long");
  const [path] = result.paths;
  assert.equal(path.target, HALF_TARGET);
  assert.equal(path.reward, Number(HALF_REWARD.toFixed(6)));
  assert.equal(path.risk, Number(HALF_RISK.toFixed(6)));
  assert.equal(path.stop, Number(HALF_STOP.toFixed(6)));
  assert.equal(path.outcome, "target");
  assert.equal(path.r_gross, 3);
});

test("the arming close can never fill the limit it creates", () => {
  const market = SHORT_SESSION.trade_paths.EURUSD;
  const result = simulate(SHORT_SESSION, "documented_reclaim_5r", "short");
  const [path] = result.paths;
  assert.equal(path.direction, "short");
  assert.equal(path.entry, 1.10421);
  assert.equal(path.armed_at_utc, "2026-03-31T04:15:00Z");
  // The 04:15 candle's high (1.10465) is through the entry (1.10421): if the fill scan included the arming bar this
  // would fill a bar earlier and the record would claim a limit that did not exist yet.
  const arming = market.candles.find((candle) => candle.time_utc === "2026-03-31T04:15:00Z");
  assert.ok(arming.high > path.entry);
  assert.equal(path.fill_at_utc, "2026-03-31T04:20:00Z");
  assert.equal(path.outcome, "stop");
  assert.ok(Math.abs(path.stop - 1.105052) < 1e-9);
  assert.equal(path.r_gross, -1);

  const independent = independentlyWalk({
    candles: market.candles,
    armIndex: 3,
    entry: 1.10421,
    stop: 1.105052,
    target: 1.1,
    side: "short"
  });
  assert.equal(path.outcome, independent.outcome);
  assert.equal(path.fill_at_utc, independent.fill_at_utc);
});

function bar(time, close, high = close, low = close) {
  return { time_utc: time, open: close, high, low, close };
}

function longEvents(candles, line = 100, point = 1) {
  return reclaim.reclaimsAtLine({ candles, line, point, sides: ["long"] });
}

test("the three legs are closed M5 closes in order, and a wick or a first approach states nothing", () => {
  const bounded = reclaim.sessionTape({
    candles: LONG_SESSION.trade_paths.EURUSD.candles,
    session: LONG_SESSION
  }).candles;
  const [event] = longEvents(bounded, ENTRY, POINT);
  assert.deepEqual(
    { held: event.held_at_utc, left: event.left_at_utc, reclaimed: event.armed_at_utc },
    { held: "2026-03-30T04:05:00Z", left: "2026-03-30T04:10:00Z", reclaimed: "2026-03-30T04:15:00Z" }
  );

  // A wick beyond the line with the close back inside establishes nothing.
  const wickOnly = [bar("2026-05-01T04:00:00Z", 99.5, 101.5, 99.4), bar("2026-05-01T04:05:00Z", 99.8, 99.9, 99.7)];
  assert.equal(longEvents(wickOnly).length, 0);

  // 99 -> 98 -> 101: approached from the far side only, never held.
  assert.equal(
    longEvents([bar("2026-05-01T04:00:00Z", 99), bar("2026-05-01T04:05:00Z", 98), bar("2026-05-01T04:10:00Z", 101)]).length,
    0
  );
  // 102 -> 100 -> 101: a close on the line left nothing behind.
  assert.equal(
    longEvents([bar("2026-05-01T04:00:00Z", 102), bar("2026-05-01T04:05:00Z", 100), bar("2026-05-01T04:10:00Z", 101)]).length,
    0
  );
  // 102 -> 99 -> 98 -> 101: several closes beyond the line are one excursion, and the reclaim is one event.
  const replayed = [
    bar("2026-05-01T04:00:00Z", 102),
    bar("2026-05-01T04:05:00Z", 99),
    bar("2026-05-01T04:10:00Z", 98),
    bar("2026-05-01T04:15:00Z", 101)
  ];
  const [excursion] = longEvents(replayed);
  assert.equal(excursion.held_index, 0);
  assert.equal(excursion.left_index, 2);
  assert.equal(excursion.armed_index, 3);
});

test("the session bound drops bars outside 05:00-to-05:00 London and counts them", () => {
  const result = simulate(LONG_SESSION, "documented_reclaim_5r", "long");
  assert.equal(result.session_bound.candles_in_session, 7);
  assert.equal(result.session_bound.dropped_before_cutoff, 1);
  assert.equal(result.session_bound.dropped_at_or_after_endpoint, 1);
  assert.equal(result.session_bound.rule.includes("05:00 London"), true);
});

test("both arming modes are implemented and the unresolved choice is declared, not assumed", () => {
  const twoReclaims = [
    bar("2026-05-01T04:00:00Z", 102),
    bar("2026-05-01T04:05:00Z", 99),
    bar("2026-05-01T04:10:00Z", 101),
    bar("2026-05-01T04:15:00Z", 102.5),
    bar("2026-05-01T04:20:00Z", 98.5),
    bar("2026-05-01T04:25:00Z", 101),
    bar("2026-05-01T04:30:00Z", 102.5)
  ];
  const session = {
    date: "2026-05-01",
    cutoff_at_utc: "2026-05-01T04:00:00Z",
    endpoint_at_utc: "2026-05-02T04:00:00Z"
  };
  const base = {
    session,
    candles: twoReclaims,
    levels: [100, 101],
    point: 1,
    rule: "documented_reclaim_5r",
    lines: [100],
    direction: "long"
  };
  const perLine = reclaim.simulateReclaims(base);
  const firstPerPair = reclaim.simulateReclaims(Object.assign({}, base, { arming: "first_per_pair" }));
  assert.equal(perLine.events.length, 2);
  assert.equal(perLine.taken, 2);
  assert.equal(firstPerPair.events.length, 2);
  assert.equal(firstPerPair.taken, 1);
  assert.equal(perLine.arming, "per_line");
  assert.equal(firstPerPair.arming, "first_per_pair");
  assert.ok(reclaim.UNRESOLVED.one_active_setup_per_pair.includes("Both are implemented as ARMING_MODES"));
  assert.equal(dataset.sessions[0].trade_paths.EURUSD.arming, "per_line");
});

test("a line without a target and a stop under one grid point are refused rather than widened", () => {
  const session = {
    date: "2026-05-01",
    cutoff_at_utc: "2026-05-01T04:00:00Z",
    endpoint_at_utc: "2026-05-02T04:00:00Z"
  };
  const candles = [
    bar("2026-05-01T04:00:00Z", 102),
    bar("2026-05-01T04:05:00Z", 99),
    bar("2026-05-01T04:10:00Z", 101)
  ];
  const noTarget = reclaim.simulateReclaims({
    session,
    candles,
    levels: [100],
    point: 0.5,
    rule: "documented_reclaim_5r",
    lines: [100],
    direction: "long"
  });
  assert.equal(noTarget.paths.length, 0);
  assert.equal(noTarget.refusals[0].code, "no_target");

  const tight = reclaim.simulateReclaims({
    session,
    candles,
    levels: [100, 100.4],
    point: 0.5,
    rule: "documented_reclaim_5r",
    lines: [100],
    direction: "long"
  });
  assert.equal(tight.paths.length, 0);
  assert.equal(tight.refusals[0].code, "stop_under_point");
});

test("the engine runs the documented fixture end to end, and its record names the rule's version", () => {
  const declaration = cli.resolve({ asset: "usd-documented-l2l" });
  const record = cli.execute(declaration, {});
  assert.equal(record.state, "completed");
  assert.equal(record.identity.backtest.id, "usd-l1-documented-l2l-synthetic");
  assert.deepEqual(record.identity.configuration.test_modules, ["l2l_documented_reclaim", "l2l_documented_half"]);

  const [first, second] = record.decisions;
  const modulesOf = (decision) => decision.tests.trade_paths.modules;
  const long5 = modulesOf(first).find((module) => module.id === "l2l_documented_reclaim");
  const short5 = modulesOf(second).find((module) => module.id === "l2l_documented_reclaim");
  assert.equal(long5.paths[0].outcome, "target");
  assert.equal(long5.paths[0].r_gross, 5);
  assert.equal(short5.paths[0].outcome, "stop");
  assert.equal(short5.paths[0].r_gross, -1);
  assert.equal(long5.documented[0].rule.version, reclaim.RULE_VERSION);
  assert.equal(long5.documented[0].arming, "per_line");
  assert.equal(long5.documented[0].events[0].reclaimed_at_utc, "2026-03-30T04:15:00Z");
  assert.equal(record.result.accounting.currency, "GBP");
  assert.equal(record.result.accounting.modules.length, 2);

  // The fixture is synthetic, so the publisher gate would accept it - but this record is an acceptance proof and is
  // never published. The claim is still proxy and publication is withheld by the record itself.
  assert.equal(record.labels.synthetic, true);
  assert.equal(record.result.scoring.claim, "proxy");
  assert.equal(record.result.scoring.published, false);
});

test("the frozen mechanics fixture is labelled as generic, not as the documented strategy", () => {
  const mechanics = testModules.byId("l2l_full_5r");
  assert.ok(mechanics.label.includes("Generic mechanics test"));
  assert.equal(mechanics.mechanics_only, true);
  assert.ok(mechanics.note.includes("GENERIC MECHANICS TEST"));
  const documented = testModules.byId("l2l_documented_reclaim");
  assert.equal(documented.simulation, "documented_reclaim_5r");
  assert.equal(documented.agreed, false);
  assert.ok(documented.note.includes("never defaulted"));
  const tape = JSON.parse(
    fs.readFileSync(path.join(ROOT, "backtester", "fixtures", "engine-demo", "trade-path-dataset-v1.json"), "utf8")
  );
  assert.equal(tape.backtest.label, "Synthetic end-to-end demonstration of the two frozen path rules");
  assert.ok(tape.backtest.note.includes("not the documented L2L strategy"));
  assert.ok(tape.labels.mechanics_only.includes("NOT THE DOCUMENTED STRATEGY"));
});
