"use strict";
// The owner's session definition of 2026-12-06, held as tests: **05:00 to 05:00 in London on the next local date**, for
// both the target-already-hit check and the session the levels are judged in. The window is resolved from the calendar
// with the platform's own zone data, so a run that starts a minute or an hour after the boundary reads the same session
// as one that starts on it, and the opening bar - the session's first five minutes - is always inside it.
//
// Six things are stated here, one per requirement: the boundary in winter and summer; a target touched only in the
// opening bar; a run that starts several minutes late; the two daylight-saving sessions; retirement across a restart and
// across a change of definition; and the facts that silence is not "untouched" while post-fill stop history stays
// separate from session history.
const test = require("node:test");
const assert = require("node:assert/strict");

const strategy = require("../lib/l2l_strategy.js");
const {
  ORDER_MAGIC,
  decide,
  marketHasReached,
  retiredSetup,
  stopReview,
  targetTouchedInSession,
  tradeDayKey,
  windowSilence
} = require("../scripts/run-live-trading-trader.js");

function candle(timeUtc, high, low) {
  return { time_utc: timeUtc, open: low, high, low, close: low };
}

function instrument(over = {}) {
  return {
    symbol: "BTCUSD",
    dashboard_asset: "BTC",
    available: true,
    digits: 2,
    point: 0.01,
    contract_size: 1,
    min_lot: 0.01,
    lot_step: 0.01,
    stops_level: 0,
    quote: { bid: 84500, ask: 84500 },
    m5: { bars: [] },
    ...over
  };
}

function reading(over = {}) {
  return {
    symbol: "BTCUSD",
    asset: "BTC",
    stage: "confirmed",
    side: "long",
    level: { price: 84500 },
    confirmation: { time_utc: "2026-12-06T09:00:00+00:00", close: 84500, beyond: { points: 40 } },
    plan: { entry: 84500, stop: 84300, target: 85500, risk: 200, r_multiple: 5, side: "long" },
    reason: "the fixture reading is confirmed",
    ...over
  };
}

const OPTIONS = {
  grid: "full",
  rMultiple: 5,
  maxOpen: null,
  maxPerDay: null,
  blind: false,
  reentryCrossing: true,
  requireDeviation: true,
  sessionExpiry: false,
  pauseEntries: false
};

function decideWith({ bars, nowMs, state, readings = [reading()], instruments = null } = {}) {
  return decide({
    readings,
    state: state || { placements: [], moves: [] },
    live: { ours: [], positions: [], orders: [] },
    options: OPTIONS,
    nowMs,
    instruments: instruments || [instrument({ m5: { bars } })]
  });
}

// --- 1. the boundary, in both offsets ---------------------------------------------------------------
test("the session opens at 05:00 London: 05:00Z in winter and 04:00Z in summer", () => {
  // Winter, GMT: the session that opens on 6 December 2026 starts at 05:00Z and ends at 05:00Z on the 7th.
  const winter = strategy.sessionWindow(Date.parse("2026-12-06T17:51:31.400Z"));
  assert.equal(winter.key, "2026-12-06");
  assert.equal(winter.start_utc, "2026-12-06T05:00:00.000Z");
  assert.equal(winter.end_utc, "2026-12-07T05:00:00.000Z");
  assert.equal(winter.basis, "london-05:00");
  // Summer, BST: the same wall-clock hour is 04:00Z, and nothing hardcodes one UTC instant all year.
  const summer = strategy.sessionWindow(Date.parse("2026-07-15T12:00:00Z"));
  assert.equal(summer.key, "2026-07-15");
  assert.equal(summer.start_utc, "2026-07-15T04:00:00.000Z");
  assert.equal(summer.end_utc, "2026-07-16T04:00:00.000Z");
  // One minute before the boundary is the previous session; the boundary itself is the new one.
  assert.equal(strategy.tradingSessionKey(Date.parse("2026-12-06T04:59:59Z")), "2026-12-05");
  assert.equal(strategy.tradingSessionKey(Date.parse("2026-12-06T05:00:00Z")), "2026-12-06");
  // The trader's placement counter is the same window, not a second one.
  assert.equal(tradeDayKey("2026-12-07T04:59:00Z"), "2026-12-06");
  assert.equal(tradeDayKey("2026-12-07T05:00:00Z"), "2026-12-07");
});

// --- 2. the opening bar ---------------------------------------------------------------------------
test("a target touched only in the session's opening bar retires the set-up", () => {
  // The first five minutes of 6 December printed 85600 against a 85500 target, and price has been below it since. The
  // window must start at the session's own first instant - 05:00Z - for that bar to be in it at all: this is the hole
  // the old walk-back from the run's own phase left open.
  const bars = [
    candle("2026-12-06T05:00:00Z", 85600, 84400),
    candle("2026-12-06T05:05:00Z", 84600, 84400),
    candle("2026-12-06T09:00:00Z", 84550, 84450)
  ];
  const decision = decideWith({ bars, nowMs: Date.parse("2026-12-06T09:07:31.400Z") });
  assert.equal(decision.session, "2026-12-06");
  assert.equal(decision.retirements.length, 1);
  assert.equal(decision.retirements[0].first_touch_utc, "2026-12-06T05:00:00.000Z", "the opening bar is the touch");
  assert.equal(decision.retirements[0].session_start_utc, "2026-12-06T05:00:00.000Z");
  assert.equal(decision.rows[0].retired, true);
  assert.equal(decision.candidates.length, 0);

  // A touch one bar earlier than that - before the session opened - is another session's evidence and retires nothing.
  const before = decideWith({
    bars: [candle("2026-12-06T04:55:00Z", 85600, 84400), candle("2026-12-06T09:00:00Z", 84550, 84450)],
    nowMs: Date.parse("2026-12-06T09:07:31.400Z")
  });
  assert.equal(before.retirements.length, 0, "04:55Z is the previous session's bar");
  assert.equal(before.rows[0].decision, "place");
});


// --- 3. a run that starts late reads the same window -------------------------------------------------
test("a run starting several minutes after the boundary reads the whole session, opening bar included", () => {
  const bars = [
    candle("2026-12-06T05:00:00Z", 85600, 84400),
    candle("2026-12-06T05:05:00Z", 84600, 84400),
    candle("2026-12-06T09:00:00Z", 84550, 84450)
  ];
  // Three runs of the same slot: one on the boundary, one 37 minutes late, one with a phase that lands in the middle
  // of a bar. All three must be given the same window, and the same touch.
  const windows = [
    Date.parse("2026-12-06T09:00:00.000Z"),
    Date.parse("2026-12-06T09:07:31.400Z"),
    Date.parse("2026-12-06T09:37:59.999Z")
  ].map(nowMs => {
    const decision = decideWith({ bars, nowMs });
    assert.equal(decision.retirements.length, 1, "the opening bar is read whatever the run's own phase");
    return decision.retirements[0];
  });
  assert.deepEqual(
    windows.map(row => [row.session_start_utc, row.first_touch_utc]),
    [
      ["2026-12-06T05:00:00.000Z", "2026-12-06T05:00:00.000Z"],
      ["2026-12-06T05:00:00.000Z", "2026-12-06T05:00:00.000Z"],
      ["2026-12-06T05:00:00.000Z", "2026-12-06T05:00:00.000Z"]
    ]
  );
  // The window is on the five-minute grid the candles are published on, so the opening bar is never half-read.
  const start = strategy.sessionStartMs(Date.parse("2026-12-06T09:37:59.999Z"));
  assert.equal(start % (5 * 60 * 1000), 0, "the boundary is on the bar grid");
});

// --- 4. the two changeover sessions ---------------------------------------------------------------
test("the changeover sessions are 23 and 25 hours long, and both are read from their own 05:00", () => {
  const spring = strategy.sessionWindow(Date.parse("2026-03-28T12:00:00Z"));
  assert.equal(spring.key, "2026-03-28");
  assert.equal(spring.start_utc, "2026-03-28T05:00:00.000Z", "05:00 GMT");
  assert.equal(spring.end_utc, "2026-03-29T04:00:00.000Z", "05:00 BST");
  assert.equal((spring.end_ms - spring.start_ms) / 3600000, 23);
  const autumn = strategy.sessionWindow(Date.parse("2026-10-24T12:00:00Z"));
  assert.equal(autumn.key, "2026-10-24");
  assert.equal(autumn.start_utc, "2026-10-24T04:00:00.000Z", "05:00 BST");
  assert.equal(autumn.end_utc, "2026-10-25T05:00:00.000Z", "05:00 GMT");
  assert.equal((autumn.end_ms - autumn.start_ms) / 3600000, 25);

  // A retirement written at the far end of the 25-hour session is still that session's, and one read after the boundary
  // is the next session's: the extra hour is the boundary moving, not the day quietly getting longer.
  const rows = [{
    symbol: "BTCUSD",
    side: "long",
    level: 84500,
    target: 85500,
    session: "2026-10-24",
    session_basis: "london-05:00",
    first_touch_utc: "2026-10-24T04:00:00.000Z",
    retired_at_utc: "2026-10-25T04:59:00.000Z"
  }];
  const lateInTheSession = strategy.sessionWindow(Date.parse("2026-10-25T04:59:00Z"));
  assert.equal(lateInTheSession.key, "2026-10-24");
  assert.ok(retiredSetup({
    state: { retired: rows },
    symbol: "BTCUSD",
    side: "long",
    level: 84500,
    target: 85500,
    session: lateInTheSession.key,
    sessionWindow: lateInTheSession
  }));
  const nextSession = strategy.sessionWindow(Date.parse("2026-10-25T05:01:00Z"));
  assert.equal(nextSession.key, "2026-10-25");
  assert.equal(retiredSetup({
    state: { retired: rows },
    symbol: "BTCUSD",
    side: "long",
    level: 84500,
    target: 85500,
    session: nextSession.key,
    sessionWindow: nextSession
  }), null);
});

// --- 5. a restart, and a change of definition -------------------------------------------------------
test("a retirement survives a restart, is not written twice, and lapses at the next boundary", () => {
  const bars = [
    candle("2026-12-06T05:00:00Z", 85600, 84400),
    candle("2026-12-06T09:00:00Z", 84550, 84450),
    candle("2026-12-07T06:00:00Z", 84600, 84500)
  ];
  const first = decideWith({ bars, nowMs: Date.parse("2026-12-06T09:07:31.400Z") });
  assert.equal(first.retirements.length, 1);

  // The state file is the memory: the next run reads the row back, refuses the same ticket again, and writes nothing new.
  const restarted = decideWith({
    bars,
    nowMs: Date.parse("2026-12-06T09:12:30.000Z"),
    state: { placements: [], moves: [], retired: first.retirements }
  });
  assert.equal(restarted.rows[0].retired, true);
  assert.equal(restarted.retirements.length, 0, "a set-up already retired is not retired twice");
  assert.match(restarted.rows[0].reason, /retired for this session/);

  // One minute after the next boundary the row is an earlier session's and retires nothing, and the fresh crossing at
  // 06:00Z is placed.
  const tomorrow = decideWith({
    bars,
    nowMs: Date.parse("2026-12-07T05:01:00.000Z"),
    state: { placements: [], moves: [], retired: first.retirements },
    readings: [reading({ confirmation: { time_utc: "2026-12-07T06:00:00+00:00", close: 84500, beyond: { points: 40 } } })]
  });
  assert.equal(tomorrow.session, "2026-12-07");
  assert.equal(tomorrow.rows[0].retired, undefined, "the session rolled, so the retirement lapsed");
});

test("a row written under the old broker-midnight definition is migrated by its instant, not by its key", () => {
  // Before this change the session key was the broker server's calendar day (Europe/Prague), whose midnight is 23:00 in
  // London. A row written at 23:30Z on 6 December carries session "2026-12-07" for that reason, and reads at 23:30Z as
  // session "2026-12-06" under this definition: comparing keys alone would either revive the set-up or drop the row.
  const legacy = [{
    symbol: "BTCUSD",
    side: "long",
    level: 84500,
    target: 85500,
    session: "2026-12-07",
    first_touch_utc: "2026-12-06T23:25:00.000Z",
    retired_at_utc: "2026-12-06T23:30:00.000Z"
  }];
  const ask = sessionWindow => retiredSetup({
    state: { retired: legacy },
    symbol: "BTCUSD",
    side: "long",
    level: 84500,
    target: 85500,
    session: sessionWindow.key,
    sessionWindow
  });
  // Still inside the session the row belongs to: the retirement keeps its force.
  const sameSession = strategy.sessionWindow(Date.parse("2026-12-07T04:00:00Z"));
  assert.equal(sameSession.key, "2026-12-06");
  assert.ok(ask(sameSession), "a retirement already in force is not dropped by the change of definition");
  // One minute after the boundary it is an earlier session's and lapses, rather than being read against a key that now
  // means a different day.
  const after = strategy.sessionWindow(Date.parse("2026-12-07T05:01:00Z"));
  assert.equal(ask(after), null);
  // A row that carries no instant at all has nothing to migrate by, so the old key comparison stands rather than the
  // row being discarded: dropping a retirement is the one outcome that revives a set-up the rule had answered.
  const undated = [{ symbol: "BTCUSD", side: "long", level: 84500, target: 85500, session: "2026-12-07" }];
  assert.ok(retiredSetup({
    state: { retired: undated },
    symbol: "BTCUSD",
    side: "long",
    level: 84500,
    target: 85500,
    session: "2026-12-07",
    sessionWindow: after
  }));
});

// --- 6. silence is not "untouched", and stop history is not session history --------------------------
test("a stretch with no bars is read from the snapshot: a closure, this pair's hole, or unexplained", () => {
  const from = Date.parse("2026-12-06T05:00:00Z");
  const to = Date.parse("2026-12-06T09:00:00Z");
  const btc = instrument({ m5: { bars: [] } });
  const other = instrument({ symbol: "XAUUSD", dashboard_asset: "GOLD", m5: { bars: [candle("2026-12-06T06:00:00Z", 3800, 3790)] } });
  // One pair printed and this one did not: the market was open, and the hole is this pair's history.
  assert.equal(windowSilence({ instruments: [btc, other], instrument: btc, fromMs: from, toMs: to }).state, "pair-missing");
  // Nothing printed anywhere: the market itself was shut, and a target cannot have been reached in it.
  assert.equal(windowSilence({ instruments: [btc, instrument({ symbol: "XAUUSD" })], instrument: btc, fromMs: from, toMs: to }).state, "market-shut");

  // The decision states which of the two it read, and never "untouched": a pair that printed nothing while the market
  // was open is a hole in the record.
  const quiet = [candle("2026-12-06T04:00:00Z", 84500, 84300)];
  const hole = decideWith({
    bars: quiet,
    nowMs: Date.parse("2026-12-06T09:07:31.400Z"),
    instruments: [instrument({ m5: { bars: quiet } }), other]
  });
  assert.equal(hole.target_coverage.length, 1);
  assert.equal(hole.target_coverage[0].state, "pair-missing");
  assert.match(hole.target_coverage[0].evidence, /XAUUSD printed bars/);
  assert.match(hole.target_coverage[0].reason, /not a statement that it was untouched/);

  // A closure is not a hole and is not retired either: the session printed nothing on any pair, so there is nothing to
  // report and nothing to retire.
  const closed = decideWith({
    bars: quiet,
    nowMs: Date.parse("2026-12-06T09:07:31.400Z"),
    instruments: [instrument({ m5: { bars: quiet } }), instrument({ symbol: "XAUUSD", dashboard_asset: "GOLD" })]
  });
  assert.equal(closed.target_coverage.length, 0, "a market that printed nothing is a closure, not missing history");
  assert.equal(closed.retirements.length, 0);
  assert.equal(closed.rows[0].decision, "place");
});

test("post-fill stop history starts at the fill, whatever the session printed before it", () => {
  // The session's opening bar ran far past the 2R rung, and the position filled hours later. The stop does not move:
  // the session is what the target-already-hit check reads, and this is a different window.
  const bars = [
    candle("2026-12-06T05:00:00Z", 85600, 84400),
    candle("2026-12-06T09:05:00Z", 84600, 84450)
  ];
  const btc = instrument({ m5: { bars } });
  const fillAt = Date.parse("2026-12-06T09:00:00Z");
  assert.equal(marketHasReached("long", 84900, btc, strategy.sessionStartMs(fillAt)), true, "the session's window carries the opening high");
  assert.equal(marketHasReached("long", 84900, btc, fillAt), false, "the fill's window carries only what came after it");

  const [row] = stopReview({
    live: {
      positions: [{
        ticket: 700001,
        symbol: "BTCUSD",
        side: "buy",
        magic: ORDER_MAGIC,
        volume: 0.01,
        price_open: 84500,
        stop_loss: 84300,
        profit: 0,
        opened: { time_utc: "2026-12-06T09:00:00.000Z" }
      }],
      account: { currency: "USD" }
    },
    joined: { instruments: [btc] },
    state: {
      placements: [{
        symbol: "BTCUSD",
        asset: "BTC",
        side: "long",
        level: 84500,
        entry: 84500,
        stop: 84300,
        target: 85500,
        risk: 200,
        r_multiple: 5,
        order_ticket: 700001,
        sent: true,
        placed: true,
        placed_at_utc: "2026-12-06T08:00:00.000Z"
      }],
      moves: []
    },
    closedTrades: [],
    nowMs: Date.parse("2026-12-06T09:07:31.400Z")
  });
  assert.equal(row.decision, "keep", "the opening bar's high is not this position's move");
  assert.equal(row.fill_at_utc, "2026-12-06T09:00:00.000Z");
  assert.match(row.reason, /the market has to reach 84900/);
});
