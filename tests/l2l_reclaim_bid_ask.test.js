"use strict";

/**
 * The documented L2L reclaim executed on a genuine two-sided tape.
 *
 * The rule itself is `l2l_reclaim.js` and is tested there; these tests hold the bid/ask execution layer to it:
 * when the two sides are equal it must reproduce the single-series walk path for path, and when they differ the
 * fill, the stop, the target and the session-end mark must each read the side the trade actually deals on.
 */

const test = require("node:test");
const assert = require("node:assert/strict");

const reclaim = require("../lib/layer1_backtesting/l2l_reclaim");
const bidAsk = require("../lib/layer1_backtesting/l2l_reclaim_bid_ask");

const SESSION = {
  date: "2026-10-05",
  cutoff_at_utc: "2026-10-05T04:00:00Z",
  endpoint_at_utc: "2026-10-06T04:00:00Z"
};
const POINT = 0.01;
const LADDER = [98, 99, 100, 101, 102];

/** A deterministic closing path, expanded into bars of five minutes starting at the session cutoff. */
function tapeFromCloses(closes, spread = 0) {
  const start = Date.parse(SESSION.cutoff_at_utc);
  return closes.map((close, index) => {
    const open = index === 0 ? close : closes[index - 1];
    const high = Math.max(open, close) + 0.02;
    const low = Math.min(open, close) - 0.02;
    const bid = { open, high, low, close };
    const ask = spread === 0
      ? { open, high, low, close }
      : { open: open + spread, high: high + spread, low: low + spread, close: close + spread };
    return { time_utc: new Date(start + index * 300000).toISOString(), bid, ask };
  });
}

function candlesOf(tape, side) {
  return tape.map((bar) => Object.assign({ time_utc: bar.time_utc }, bar[side]));
}

/** A seeded walk so the equivalence test exercises many shapes rather than one handpicked one. */
function walkCloses(length, seed = 7) {
  let state = seed;
  const closes = [];
  let price = 100;
  for (let index = 0; index < length; index += 1) {
    state = (state * 1103515245 + 12345) % 2147483648;
    const step = ((state / 2147483648) * 2 - 1) * 0.04;
    price = Number((price + step).toFixed(4));
    closes.push(price);
  }
  return closes;
}

test("with bid equal to ask the walk reproduces l2l_reclaim.simulateReclaims path for path", () => {
  const closes = walkCloses(220);
  const tape = tapeFromCloses(closes, 0);
  const candles = candlesOf(tape, "bid");
  for (const rule of ["documented_reclaim_5r", "documented_reclaim_3r"]) {
    for (const arming of ["per_line", "first_per_pair"]) {
      const single = reclaim.simulateReclaims({ session: SESSION, candles, levels: LADDER, point: POINT, rule, arming });
      const twoSided = bidAsk.simulateReclaimsBidAsk({ session: SESSION, tape, levels: LADDER, point: POINT, rule, arming });
      assert.ok(single.events.length > 0, `${rule} ${arming} arms at least one reclaim on the walk`);
      assert.deepEqual(
        twoSided.events.map((event) => ({ ...event })),
        single.events.map((event) => ({ ...event })),
        `${rule} ${arming}: the three legs are the single-series legs`
      );
      assert.equal(twoSided.taken, single.taken);
      assert.deepEqual(twoSided.summary, single.summary);
      const strip = (paths) => paths.map((path) => {
        const copy = Object.assign({}, path);
        delete copy.execution_basis;
        return copy;
      });
      assert.deepEqual(strip(twoSided.paths), strip(single.paths), `${rule} ${arming}: paths match`);
    }
  }
});

test("a long limit buys at the ask, so a bid that touches the line without the ask does not fill", () => {
  // Close held above 100, left below, reclaimed above; then the bid wicks down to the line while the ask stays above.
  const closes = [100.5, 100.4, 99.5, 100.3, 100.4, 100.5];
  const tape = tapeFromCloses(closes, 0.05);
  // Bar 4: push the bid low to the line while the ask low stays above it.
  tape[4].bid = { open: tape[4].bid.open, high: tape[4].bid.high, low: 100, close: tape[4].bid.close };
  tape[4].ask = { open: tape[4].ask.open, high: tape[4].ask.high, low: 100.05, close: tape[4].ask.close };
  const result = bidAsk.simulateReclaimsBidAsk({
    session: SESSION,
    tape,
    levels: LADDER,
    point: POINT,
    rule: "documented_reclaim_5r",
    arming: "per_line",
    direction: "long"
  });
  assert.equal(result.paths.length, 1);
  assert.equal(result.paths[0].direction, "long");
  assert.equal(result.paths[0].outcome, "no_fill");
  assert.equal(result.paths[0].filled, false);
  // The single-series rule on the bid tape would have filled on that bid wick.
  const bidOnly = reclaim.simulateReclaims({
    session: SESSION,
    candles: candlesOf(tape, "bid"),
    levels: LADDER,
    point: POINT,
    rule: "documented_reclaim_5r",
    arming: "per_line",
    direction: "long"
  });
  assert.notEqual(bidOnly.paths[0].outcome, "no_fill");
});

test("a long fills at the ask, targets the next line and takes its stop from the bid", () => {
  // Held above 100, left below, reclaimed above; bar 4 dips so the ask trades back to the line, bar 5 runs to 101.
  const closes = [100.5, 100.4, 99.5, 100.3, 99.9, 101.9];
  const tape = tapeFromCloses(closes, 0.05);
  const long = bidAsk.simulateReclaimsBidAsk({
    session: SESSION,
    tape,
    levels: LADDER,
    point: POINT,
    rule: "documented_reclaim_5r",
    arming: "per_line",
    direction: "long"
  });
  assert.ok(long.paths.length >= 1);
  const path = long.paths[0];
  assert.equal(path.outcome, "target");
  assert.equal(path.entry, 100);
  assert.equal(path.target_level, 101);
  // The target is 1.00 away and the stop is a fifth of that: long from 100, stop 99.80.
  assert.equal(path.stop, 99.8);
  assert.equal(path.exit, 101);
  assert.equal(path.r_gross, 5);
  assert.equal(path.r_net, 5);
  assert.equal(path.execution_basis, "bid/ask");
  assert.ok(path.fill_at_utc.endsWith("Z"));
});

test("the stop is taken first when one candle touches both, and a gap through it exits at the open", () => {
  const closes = [100.5, 100.4, 99.5, 100.3, 100.35];
  const tape = tapeFromCloses(closes, 0.05);
  // Bar 4 fills the long at 100 (ask low <= 100) and touches both the stop 99.80 and the target 101 on the bid.
  tape[4].ask = { open: 100.1, high: 100.4, low: 99.95, close: 100.3 };
  tape[4].bid = { open: 100.05, high: 101.2, low: 99.5, close: 100.2 };
  const both = bidAsk.simulateReclaimsBidAsk({
    session: SESSION,
    tape,
    levels: LADDER,
    point: POINT,
    rule: "documented_reclaim_5r",
    arming: "per_line",
    direction: "long"
  });
  assert.equal(both.paths.length, 1);
  assert.equal(both.paths[0].outcome, "stop");
  assert.equal(both.paths[0].first_event, "stop_and_target_same_candle");
  assert.equal(both.paths[0].conservative, true);

  // A gap: the next bar opens below the stop, so the exit is the open, worse than the stop price.
  const gapTape = tapeFromCloses([100.5, 100.4, 99.5, 100.3, 100.35, 99.2, 99.1], 0.05);
  gapTape[4].ask = { open: 100.1, high: 100.4, low: 99.95, close: 100.3 };
  gapTape[4].bid = { open: 100.05, high: 100.2, low: 99.9, close: 100.1 };
  gapTape[5].bid = { open: 99.2, high: 99.3, low: 99.0, close: 99.1 };
  gapTape[5].ask = { open: 99.25, high: 99.35, low: 99.05, close: 99.15 };
  const gapped = bidAsk.simulateReclaimsBidAsk({
    session: SESSION,
    tape: gapTape,
    levels: LADDER,
    point: POINT,
    rule: "documented_reclaim_5r",
    arming: "per_line",
    direction: "long"
  });
  assert.equal(gapped.paths[0].outcome, "stop");
  assert.equal(gapped.paths[0].exit, 99.2);
  assert.ok(gapped.paths[0].r_gross < -1, "a gap through the stop loses more than one R");
});

test("a target touched before the limit fills cancels the entry", () => {
  const closes = [100.5, 100.4, 99.5, 100.3];
  const tape = tapeFromCloses(closes, 0.05);
  // After the arming close the ask never comes back to the line, while the bid runs through the target.
  tape.push({
    time_utc: new Date(Date.parse(SESSION.cutoff_at_utc) + 4 * 300000).toISOString(),
    bid: { open: 100.3, high: 101.05, low: 100.25, close: 101.0 },
    ask: { open: 100.35, high: 101.1, low: 100.3, close: 101.05 }
  });
  const result = bidAsk.simulateReclaimsBidAsk({
    session: SESSION,
    tape,
    levels: LADDER,
    point: POINT,
    rule: "documented_reclaim_5r",
    arming: "per_line",
    direction: "long"
  });
  assert.equal(result.paths[0].outcome, "no_fill");
  assert.equal(result.paths[0].first_event, "cancelled_target_touched_before_fill");
  assert.equal(result.paths[0].cancelled.reason, "target_touched_before_fill");
  assert.equal(result.summary.resolved, 0);
  assert.equal(result.summary.hit_rate, null);
});
test("first_per_pair arms one setup and per_line arms every reclaim; a line off the ladder is refused", () => {
  // Five round trips across the 100 line: held above, left below, reclaimed above, on every cycle.
  const closes = [];
  for (let cycle = 0; cycle < 5; cycle += 1) closes.push(100.5, 100.4, 99.5, 100.3);
  const tape = tapeFromCloses(closes, 0.05);
  const one = bidAsk.simulateReclaimsBidAsk({
    session: SESSION, tape, levels: LADDER, point: POINT, rule: "documented_reclaim_5r", arming: "first_per_pair"
  });
  const all = bidAsk.simulateReclaimsBidAsk({
    session: SESSION, tape, levels: LADDER, point: POINT, rule: "documented_reclaim_5r", arming: "per_line"
  });
  assert.equal(one.taken, 1);
  assert.ok(all.events.length > 1, "the walk arms more than one reclaim");
  assert.ok(one.paths.length <= 1);
  const offLadder = bidAsk.simulateReclaimsBidAsk({
    session: SESSION, tape, levels: LADDER, point: POINT, rule: "documented_reclaim_5r", lines: [100.5]
  });
  assert.equal(offLadder.refusals[0].code, "line_not_on_ladder");
  assert.equal(offLadder.watched.includes(100.5), true);
  assert.equal(offLadder.ladder.includes(100.5), false);
  assert.throws(
    () => bidAsk.simulateReclaimsBidAsk({ session: SESSION, tape, levels: LADDER, point: POINT, arming: "every_line" }),
    /unknown arming mode/
  );
});

test("the session window is the rule's own: a bar at or after the endpoint is dropped and counted, never read", () => {
  const closes = walkCloses(200, 3);
  const tape = tapeFromCloses(closes, 0.05);
  const first = Date.parse(SESSION.cutoff_at_utc);
  tape.unshift({
    time_utc: new Date(first - 300000).toISOString(),
    bid: { open: 100.4, high: 100.6, low: 99.4, close: 100.5 },
    ask: { open: 100.45, high: 100.65, low: 99.45, close: 100.55 }
  });
  tape.push({
    time_utc: SESSION.endpoint_at_utc,
    bid: { open: 100.4, high: 102.0, low: 98.0, close: 100.5 },
    ask: { open: 100.45, high: 102.05, low: 98.05, close: 100.55 }
  });
  const result = bidAsk.simulateReclaimsBidAsk({
    session: SESSION, tape, levels: LADDER, point: POINT, rule: "documented_reclaim_5r", arming: "per_line"
  });
  assert.equal(result.session_bound.dropped_before_cutoff, 1);
  assert.equal(result.session_bound.dropped_at_or_after_endpoint, 1);
  assert.equal(result.session_bound.candles_in_session, tape.length - 2);
  for (const path of result.paths) {
    if (path.exit_at_utc) assert.ok(Date.parse(path.exit_at_utc) < Date.parse(SESSION.endpoint_at_utc));
    assert.ok(Date.parse(path.armed_at_utc) < Date.parse(SESSION.endpoint_at_utc));
  }
});

test("a tape that carries a bid side without an ask side is refused rather than read one-sided", () => {
  const tape = tapeFromCloses([100.5, 100.4, 99.5, 100.3], 0.05);
  delete tape[2].ask;
  assert.throws(
    () => bidAsk.simulateReclaimsBidAsk({ session: SESSION, tape, levels: LADDER, point: POINT }),
    /no finite open on its quote side/
  );
  assert.equal(bidAsk.VERSION, "l2l-reclaim-bid-ask-v1");
  assert.match(bidAsk.describeBasis().execution_basis.legs, /bid closes/);
});

