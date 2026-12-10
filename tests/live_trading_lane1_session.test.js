"use strict";
// The owner's correction of 2026-12-09, held as tests. Two mismatches were found in the deployed 2026-12-08 level rules
// on FTMO 1, and he ruled both are fixes to instructions already given rather than new strategy:
//
//   A. **An earlier session's placement must not own the instrument in a new session.** At the 05:00 London boundary the
//      pair's set-up is established for the session the run is in, by the lane's existing level-selection method - the
//      three-leg M5 deviation in the Layer 1 call's direction - and frozen for that session. The same numeric level may
//      be selected again, but only because this session's own evidence selects it. A new session's setup is not a new
//      close of anything: an open position keeps its stop, its target and its R, a working limit is still reviewed
//      against the account, and the one-trade-per-instrument rule still comes first.
//   B. **A reached target locks the instrument, not only that set-up.** When the morning set-up's target is reached -
//      before an entry filled or after it - FTMO 1 takes no further entry on that instrument for the rest of the London
//      session. Another line, another set-up identifier, a refreshed call and a restart all reach the same lock; the
//      other instruments stay eligible, and FTMO 2 and FTMO 3 keep their own rules.
//
// Every case below is driven through `decide()` - the function that actually writes the row - on artifacts built by
// `lib/l2l_strategy.js`, so a reading is the module's own rather than a fixture that agrees with the code by hand.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const strategy = require("../lib/l2l_strategy.js");
const {
  ORDER_MAGIC,
  decide,
  frozenSelection,
  instrumentLock,
  parseArgs,
  placedInSession,
  readState,
  sessionSetupFor,
  standingReplacement,
  tradeCycles,
  writeState
} = require("../scripts/run-live-trading-trader.js");

// The London session these cases are judged in: 2026-12-09 opens at 05:00Z (winter) and the run is at midday, so every
// bar below is inside it and closed.
const NOW = Date.parse("2026-12-09T12:00:00Z");
const SESSION_KEY = "2026-12-09";

// One main L2L ladder, forty points a rung, which is wide enough that a five-to-one stop is a price the instrument can
// express. The numbers are the live XAUUSD shape rather than round hundreds, because a selection is compared by value.
const LADDER = [3600, 3640, 3680, 3720, 3760].map(price => ({ price, role: "main" }));

function bar(timeUtc, open, high, low, close) {
  return { time_utc: timeUtc, open, high, low, close };
}

// A confirmed long at 3640, in this session: the level held above, was left by a close below it, and the newest close
// came back over it. The newest close at 3645 is above the line and the candle before it at 3630 is below, so the
// module's own `crossed` reading picks 3640 and prices the ticket at it - target 3680, risk 8, stop 3632.
const BARS_RECLAIM_3640 = [
  bar("2026-12-09T05:00:00Z", 3660, 3670, 3645, 3650),
  bar("2026-12-09T05:05:00Z", 3650, 3652, 3625, 3630),
  bar("2026-12-09T05:10:00Z", 3630, 3650, 3628, 3645)
];

// The same three legs forty points lower: a confirmed long at 3600, target 3640.
const BARS_RECLAIM_3600 = [
  bar("2026-12-09T05:00:00Z", 3615, 3620, 3605, 3610),
  bar("2026-12-09T05:05:00Z", 3610, 3612, 3585, 3590),
  bar("2026-12-09T05:10:00Z", 3590, 3610, 3588, 3605)
];

// Nothing confirmed: the newest close is back under the line it would have to reclaim, so the row is a live reading
// rather than a ticket. This is the state a put-back used to override with the previous session's level.
const BARS_WAITING = [
  bar("2026-12-09T05:00:00Z", 3660, 3670, 3645, 3650),
  bar("2026-12-09T05:05:00Z", 3650, 3652, 3625, 3630),
  bar("2026-12-09T05:10:00Z", 3630, 3640, 3632, 3635)
];


function instrument(bars = BARS_RECLAIM_3640, over = {}) {
  return {
    symbol: "XAUUSD",
    dashboard_asset: "XAU",
    available: true,
    digits: 2,
    point: 0.01,
    contract_size: 100,
    min_lot: 0.01,
    lot_step: 0.01,
    stops_level: 0,
    quote: { bid: 3644, ask: 3644.5 },
    m5: { bars },
    levels: LADDER,
    ...over
  };
}

// The account as this run read it: nothing working and nothing open unless a case says otherwise.
function live(over = {}) {
  return { account: null, positions: [], orders: [], ours: [], ...over };
}

// `decide`'s own options, as lane 1's row states them since 2026-12-09: the two corrected rules on, the reference
// model's level rule, and both caps unlimited as the owner left them.
function options(over = {}) {
  return {
    grid: "full",
    rMultiple: 5,
    maxOpen: null,
    maxPerDay: null,
    blind: false,
    reentryCrossing: false,
    reentrySequence: true,
    requireDeviation: true,
    sessionExpiry: false,
    pauseEntries: false,
    standing: "held",
    sessionSelection: true,
    instrumentLock: true,
    lane: "ftmo-1",
    magic: ORDER_MAGIC,
    ...over
  };
}

// The reading the loop itself would take: the module's stages, the call's direction, and the asset code the calls file
// keys on. Nothing here decides anything - it is `strategyReadings` with one instrument in it.
function readings(rows = [instrument()], calls = { XAU: "BULLISH" }, nowMs = NOW) {
  return strategy.strategyReadings({
    instruments: rows,
    positions: [],
    calls,
    nowMs,
    rMultiple: 5,
    grid: "full",
    requireDeviation: true
  }).map(row => ({ ...row, asset: row.symbol === "XAUUSD" ? "XAU" : null }));
}

function decideWith({ state = {}, rows = [instrument()], calls = { XAU: "BULLISH" }, opts = {}, liveRows = null, cycles = new Map(), nowMs = NOW, boundaries = null } = {}) {
  return decide({
    readings: readings(rows, calls, nowMs),
    state: { placements: [], retired: [], ...state },
    live: liveRows || live(),
    options: options(opts),
    nowMs,
    cycles,
    instruments: rows,
    boundaries
  });
}

// The pair's trade as the loop reads it from the state file, so a case about ownership is judged on the same cycle
// object production passes in rather than on a hand-written stand-in for it.
function cyclesFor(state, rows = [instrument()], nowMs = NOW) {
  return tradeCycles({
    state: { placements: [], ...state },
    directions: { XAU: "BULLISH" },
    joined: { instruments: rows },
    closedTrades: state.closed_trades || [],
    magic: ORDER_MAGIC,
    nowMs,
    accountRows: []
  });
}

function placement(over = {}) {
  return {
    symbol: "XAUUSD",
    asset: "XAU",
    side: "long",
    signal_time_utc: "2026-12-08T10:00:00Z",
    level: 3640,
    entry: 3640,
    stop: 3632,
    target: 3680,
    risk: 8,
    r_multiple: 5,
    comment: "l2l-rule-xau",
    sent: true,
    placed: true,
    order_ticket: 900,
    placed_at_utc: "2026-12-08T10:00:00Z",
    ...over
  };
}

// A selection row as the state file carries it: one per pair per session, with the source it came from.
function selectionRow(over = {}) {
  return {
    symbol: "XAUUSD",
    side: "long",
    level: 3600,
    target: 3720,
    ticket: null,
    session: SESSION_KEY,
    session_basis: strategy.SESSION_BASIS,
    session_start_utc: "2026-12-09T05:00:00.000Z",
    session_end_utc: "2026-12-10T05:00:00.000Z",
    basis: "confirmation",
    lane: "ftmo-1",
    selected_at_utc: "2026-12-09T05:10:00.000Z",
    reason: "the fixture selection",
    ...over
  };
}

// A lock row as the state file carries it, for the cases about reading one back rather than writing one.
function lockRow(over = {}) {
  return {
    symbol: "XAUUSD",
    lane: "ftmo-1",
    session: SESSION_KEY,
    session_basis: strategy.SESSION_BASIS,
    session_start_utc: "2026-12-09T05:00:00.000Z",
    session_end_utc: "2026-12-10T05:00:00.000Z",
    side: "long",
    level: 3680,
    target: 3720,
    ticket: null,
    first_touch_utc: "2026-12-09T05:00:00.000Z",
    locked_at_utc: "2026-12-09T05:15:00.000Z",
    reason: "the fixture lock",
    ...over
  };
}

// --- A1. an earlier session's placement does not own the pair ------------------------------------------
test("A previous session's placement does not own the instrument, and this session's own set-up does", () => {
  const state = { placements: [placement()], selection: [selectionRow({ session: "2026-12-08", level: 3640, target: 3680 })] };
  const cycles = cyclesFor(state);
  assert.equal(cycles.size, 1, "the trade itself is still read, so the position and its stop are still reviewed");
  assert.equal(cycles.get("XAUUSD").trigger_level, 3640);

  // The rule as it ran before the correction: the unchanged level is put back and no fresh setup is priced.
  const before = decideWith({ state, cycles, rows: [instrument(BARS_WAITING)], opts: { sessionSelection: false, instrumentLock: false } });
  assert.equal(before.rows[0].decision, "place");
  assert.equal(before.rows[0].level, 3640, "the 2026-12-08 placement's own level, which is the mismatch the owner named");
  assert.equal(before.rows[0].event, "replacement-of-unfilled-limit");

  // The rule as corrected: yesterday's selection is not today's, the placement does not own the pair, and a reading that
  // has confirmed nothing leaves the pair with no ticket rather than inheriting one from the day before.
  const after = decideWith({ state, cycles, rows: [instrument(BARS_WAITING)] });
  assert.equal(after.rows[0].decision, "none");
  assert.equal(after.selection.carry_forward.length, 1, "the placement that was not allowed to own the pair is stated");
  assert.equal(after.selection.carry_forward[0].level, 3640);
  assert.equal(after.selection.carry_forward[0].ticket, 900);
  assert.match(after.selection.carry_forward[0].reason, /does not own XAUUSD in this one/);
  assert.equal(after.candidates.length, 0);
  assert.ok(frozenSelection({ state: { selection: [] }, symbol: "XAUUSD", session: SESSION_KEY }) === null, "yesterday's row is not this session's");
});

test("the same pair is priced at the line this session's candles select, not at the one it inherited", () => {
  const state = { placements: [placement()] };
  const cycles = cyclesFor(state);
  const after = decideWith({ state, cycles, rows: [instrument(BARS_RECLAIM_3600)] });
  assert.equal(after.rows[0].decision, "place");
  assert.equal(after.rows[0].level, 3600, "the line the session's own three legs select");
  assert.equal(after.rows[0].entry, 3600);
  assert.equal(after.rows[0].target, 3640, "the next main line above the selection");
  assert.equal(after.rows[0].event, "fresh-entry");
  assert.equal(after.selection.written.length, 1);
  assert.equal(after.selection.written[0].level, 3600);
  assert.equal(after.selection.written[0].basis, "confirmation");
  assert.equal(after.selection.written[0].session, SESSION_KEY);
  assert.equal(Object.prototype.hasOwnProperty.call(state, "selection"), false, "the decision states the row; the run is what writes it, once");
});

// --- A2. the session's selection is frozen ------------------------------------------------------------
test("the session's selection holds for the session: a later line does not take the pair", () => {
  // The selection was made at 3600 with a target at 3720, which these candles never reach - so the only question here is
  // whether a line the market crosses later in the session replaces it.
  const state = { selection: [selectionRow()] };
  const frozen = decideWith({ state, rows: [instrument(BARS_RECLAIM_3640)] });
  assert.equal(frozen.rows[0].decision, "skip");
  assert.equal(frozen.rows[0].selection_frozen, true);
  assert.equal(frozen.rows[0].selection.level, 3600);
  assert.match(frozen.rows[0].reason, /does not take the pair/);
  assert.match(frozen.rows[0].reason, /not moved as price moves/);
  assert.equal(frozen.candidates.length, 0);
  assert.equal(frozen.selection.written.length, 0, "a frozen selection is read back, not written again");

  // The same artifacts without the correction: the line the candles confirmed is priced, which is the range switch the
  // owner ruled out.
  const before = decideWith({ state, rows: [instrument(BARS_RECLAIM_3640)], opts: { sessionSelection: false } });
  assert.equal(before.rows[0].decision, "place");
  assert.equal(before.rows[0].level, 3640);
});

test("the same numeric level may be selected again, when this session's own candles select it", () => {
  // The row already says 3600 for this session and this session's candles confirm 3600: the level is not inherited, it
  // is selected a second time by the same evidence, and the ticket goes out at it.
  const state = { selection: [selectionRow({ target: 3720 })] };
  const again = decideWith({ state, rows: [instrument(BARS_RECLAIM_3600)] });
  assert.equal(again.rows[0].decision, "place");
  assert.equal(again.rows[0].level, 3600);
  assert.equal(again.rows[0].entry, 3600);

  // And a row from an earlier session is not this session's selection at all, so it freezes nothing here.
  const yesterday = { selection: [selectionRow({ session: "2026-12-08", level: 3640, target: 3680 })] };
  const fresh = decideWith({ state: yesterday, rows: [instrument(BARS_RECLAIM_3600)] });
  assert.equal(fresh.rows[0].decision, "place");
  assert.equal(fresh.rows[0].level, 3600);
  assert.equal(fresh.rows[0].selection_frozen, undefined);
});

// --- B1. the target reached before an entry filled -----------------------------------------------------
// The session's set-up is 3600 aiming at 3640, and the opening candle traded through 3640 with no ticket ever placed.
const BARS_TOUCHED_EARLY = [
  bar("2026-12-09T05:00:00Z", 3615, 3700, 3605, 3610),
  bar("2026-12-09T05:05:00Z", 3610, 3612, 3585, 3590),
  bar("2026-12-09T05:10:00Z", 3590, 3610, 3588, 3605)
];

test("a target reached before the entry filled locks the instrument for the session", () => {
  const locks = [];
  const state = { selection: [selectionRow({ level: 3600, target: 3640 })], locks };
  const locked = decideWith({ state, rows: [instrument(BARS_TOUCHED_EARLY)] });
  assert.equal(locked.rows[0].decision, "skip");
  assert.equal(locked.rows[0].instrument_locked, true);
  assert.equal(locked.candidates.length, 0, "the confirmed set-up at 3600 is not priced");
  assert.equal(locked.locks.written.length, 1);
  assert.equal(locks.length, 0, "the decision states the lock; the run is what writes it, once");
  const written = locked.locks.written[0];
  assert.equal(written.symbol, "XAUUSD");
  assert.equal(written.session, SESSION_KEY);
  assert.equal(written.session_basis, strategy.SESSION_BASIS);
  assert.equal(written.lane, "ftmo-1");
  assert.equal(written.target, 3640);
  assert.equal(written.first_touch_utc, "2026-12-09T05:00:00.000Z", "the opening candle is the bar that reached it");
  assert.match(locked.rows[0].reason, /takes no further entry/);

  // The same artifacts with the lock switched off: the confirmed set-up is priced, which is the behaviour the owner
  // corrected - one reached target retired one set-up rather than the instrument.
  const before = decideWith({ state, rows: [instrument(BARS_TOUCHED_EARLY)], opts: { instrumentLock: false } });
  assert.equal(before.rows[0].decision === "place" || before.rows[0].retired === true, true);
  assert.equal(before.locks.written.length, 0);
});


// --- B2. the target reached after the entry filled -----------------------------------------------------
// The ticket placed at 06:00 this session filled and the account's own record closed it at its take-profit, so the trade
// is over and the set-up was answered by the market. The lock has to be read off the placement the session made.
function targetFill() {
  return {
    symbol: "XAUUSD",
    magic: ORDER_MAGIC,
    comment: "l2l-rule-xau",
    price_close: 3640,
    take_profit: 3640,
    stop_loss: 3592,
    volume: 0.01,
    opened: { time_utc: "2026-12-09T06:05:00Z" },
    closed: { time_utc: "2026-12-09T08:00:00Z" }
  };
}

test("a target taken after the entry filled locks the instrument just the same", () => {
  const state = {
    placements: [placement({
      level: 3600,
      entry: 3600,
      stop: 3592,
      target: 3640,
      signal_time_utc: "2026-12-09T06:00:00Z",
      placed_at_utc: "2026-12-09T06:00:00Z",
      order_ticket: 901
    })],
    closed_trades: [targetFill()]
  };
  const cycles = cyclesFor(state);
  assert.equal(cycles.get("XAUUSD").ended, true, "the account's record ends the trade at its own take-profit");
  assert.equal(cycles.get("XAUUSD").ended_by, "target-fill");

  // The bars still carry the touch of 3640 in the opening candle, and the pair's own placement is this session's.
  const locked = decideWith({ state, cycles, rows: [instrument(BARS_TOUCHED_EARLY)] });
  assert.equal(locked.rows[0].decision, "skip");
  assert.equal(locked.rows[0].instrument_locked, true);
  assert.equal(locked.locks.written.length, 1);
  assert.equal(locked.locks.written[0].ticket, 901, "the lock names the ticket the session placed");
  assert.equal(locked.locks.written[0].level, 3600);
  assert.equal(locked.locks.written[0].target, 3640);
  assert.equal(locked.selection.written.length, 1, "the selection is read off the placement this session made");
  assert.equal(locked.selection.written[0].basis, "placement");

  // The next tick reads both back rather than writing them again, and the same instrument is still locked.
  const restart = decideWith({
    state: {
      placements: state.placements,
      closed_trades: state.closed_trades,
      selection: locked.selection.written,
      locks: locked.locks.written
    },
    cycles,
    rows: [instrument(BARS_TOUCHED_EARLY)]
  });
  assert.equal(restart.rows[0].decision, "skip");
  assert.equal(restart.rows[0].instrument_locked, true);
  assert.equal(restart.locks.written.length, 0, "a restart reads the lock back instead of re-deciding it");
  assert.equal(restart.selection.written.length, 0, "and the selection with it");
  assert.equal(restart.locks.rows.length, 1);
});

// --- B3. another set-up cannot bypass the lock ---------------------------------------------------------
test("another line, another side and a refreshed call all meet the same instrument lock", () => {
  // The lock was written by the long set-up at 3680; this run's reading is a short at 3680 with its own target, and the
  // lock holds anyway because it is keyed on the instrument and the session rather than on the set-up.
  const state = { locks: [lockRow()] };
  const shortSide = decideWith({ state, rows: [instrument(BARS_RECLAIM_3640)], calls: { XAU: "BEARISH" } });
  assert.equal(shortSide.rows[0].decision, "skip");
  assert.equal(shortSide.rows[0].instrument_locked, true);
  assert.equal(shortSide.rows[0].lock.target, 3720);
  assert.equal(shortSide.locks.written.length, 0);

  // A selection row at a third level with a third target does not matter either: the lock is asked before the setup.
  const otherLevel = decideWith({
    state: { locks: [lockRow()], selection: [selectionRow({ level: 3720, target: 3760, side: "long" })] },
    rows: [instrument(BARS_RECLAIM_3640)]
  });
  assert.equal(otherLevel.rows[0].decision, "skip");
  assert.equal(otherLevel.rows[0].instrument_locked, true);

  // A lock from another session is not this session's, so the instrument is eligible again the next morning.
  const otherSession = decideWith({ state: { locks: [lockRow({ session: "2026-12-08" })] }, rows: [instrument(BARS_RECLAIM_3640)] });
  assert.equal(otherSession.rows[0].instrument_locked, undefined);
  assert.equal(otherSession.rows[0].decision, "place");
  assert.equal(otherSession.locks.written.length, 0);
});


// --- the boundaries: late runs, and London's two offsets ------------------------------------------------
// The same three legs, in the summer session that opens at 04:00Z rather than 05:00Z.
const BARS_SUMMER_WAITING = [
  bar("2026-07-15T04:00:00Z", 3660, 3670, 3645, 3650),
  bar("2026-07-15T04:05:00Z", 3650, 3652, 3625, 3630),
  bar("2026-07-15T04:10:00Z", 3630, 3640, 3632, 3635)
];
const SUMMER_NOW = Date.parse("2026-07-15T11:00:00Z");
const SUMMER_KEY = "2026-07-15";

test("the boundary is read from the calendar, so a late run and a summer morning both land in one session", () => {
  const winter = strategy.sessionWindow(Date.parse("2026-12-09T06:00:00Z"));
  assert.equal(winter.start_utc, "2026-12-09T05:00:00.000Z");
  assert.equal(placedInSession({ placed_at_utc: "2026-12-09T04:59:59Z" }, winter), false, "one second before the open");
  assert.equal(placedInSession({ placed_at_utc: "2026-12-09T05:00:00Z" }, winter), true, "the opening instant itself");
  assert.equal(placedInSession({ placed_at_utc: "2026-12-10T05:00:00Z" }, winter), false, "the next session's first instant");
  assert.equal(placedInSession({ placed_at_utc: "not a date" }, winter), false, "an instant nobody can read is not today's");

  const summer = strategy.sessionWindow(Date.parse("2026-07-15T11:00:00Z"));
  assert.equal(summer.start_utc, "2026-07-15T04:00:00.000Z", "05:00 London is 04:00Z in BST");
  assert.equal(placedInSession({ placed_at_utc: "2026-07-15T04:30:00Z" }, summer), true);
  assert.equal(placedInSession({ placed_at_utc: "2026-07-15T03:30:00Z" }, summer), false);

  // And the decision follows the same window on a summer morning: a placement made at 04:30Z, after the session opened,
  // owns the pair, while one made an hour before it does not.
  const insideState = { placements: [placement({ placed_at_utc: "2026-07-15T04:30:00Z", signal_time_utc: "2026-07-15T04:30:00Z" })] };
  const inside = decideWith({
    state: insideState,
    rows: [instrument(BARS_SUMMER_WAITING)],
    cycles: cyclesFor(insideState, [instrument(BARS_SUMMER_WAITING)], SUMMER_NOW),
    nowMs: SUMMER_NOW
  });
  assert.equal(inside.rows[0].decision, "place", "the pair is this session's own and its level goes back");
  assert.equal(inside.rows[0].level, 3640);
  assert.equal(inside.selection.carry_forward.length, 0);

  const beforeState = { placements: [placement({ placed_at_utc: "2026-07-15T03:30:00Z", signal_time_utc: "2026-07-15T03:30:00Z" })] };
  const before = decideWith({
    state: beforeState,
    rows: [instrument(BARS_SUMMER_WAITING)],
    cycles: cyclesFor(beforeState, [instrument(BARS_SUMMER_WAITING)], SUMMER_NOW),
    nowMs: SUMMER_NOW
  });
  assert.equal(before.rows[0].decision, "none");
  assert.equal(before.selection.carry_forward.length, 1);
  assert.match(before.selection.carry_forward[0].reason, new RegExp(SUMMER_KEY));
});


// --- existing exposure: an open position and a working limit are reconciled, not closed ----------------
test("an open position and a working limit from another session are reconciled, not closed or doubled", () => {
  // A position from yesterday is still open and today's candles select 3600. The one-trade-per-instrument rule answers
  // first: no second ticket, and nothing in this decision closes the position or resets its R.
  const position = { ticket: 901, symbol: "XAUUSD", type: "POSITION_TYPE_BUY", volume: 0.01 };
  const withPosition = decideWith({
    state: { placements: [placement()] },
    rows: [instrument(BARS_RECLAIM_3600)],
    liveRows: live({ positions: [position], ours: [position] })
  });
  assert.equal(withPosition.rows[0].decision, "skip");
  assert.match(withPosition.rows[0].reason, /one trade at a time on a pair/);
  assert.equal(withPosition.candidates.length, 0);
  assert.equal(withPosition.selection.written.length, 1, "the session still selects its set-up; selection is not exposure");
  assert.equal(withPosition.selection.written[0].level, 3600);

  // A working limit from yesterday holds the pair's slot the same way. Today's candles select 3600, the stale limit is
  // still on the account, and the run answers with the one-trade rule rather than a second order - while the placement
  // behind that limit is stated as carried forward rather than put back at its own level.
  const order = { ticket: 900, symbol: "XAUUSD", type: "ORDER_TYPE_BUY_LIMIT" };
  const stale = { placements: [placement()] };
  const workingOrder = decideWith({
    state: stale,
    rows: [instrument(BARS_RECLAIM_3600)],
    cycles: cyclesFor(stale),
    liveRows: live({ orders: [order], ours: [order] })
  });
  assert.equal(workingOrder.rows[0].decision, "skip");
  assert.match(workingOrder.rows[0].reason, /one trade at a time on a pair/);
  assert.equal(workingOrder.selection.carry_forward.length, 1, "the stale placement is stated, and no second limit is sent");
  assert.equal(workingOrder.candidates.length, 0);
});


// --- FTMO 2 and FTMO 3 keep their own rules ------------------------------------------------------------
test("the two lanes that state neither rule are untouched by it", () => {
  // The line between the two called lanes, at the one function that draws it: a set-up the candles confirmed inside the
  // session's range takes a pair whose level the market has left on `bounded`, and never on `held`. The reading is built
  // by the module itself rather than by hand, so what is asked here is the shape the live planner actually returns.
  const trade = { resting: false, trigger_level: 3680, side: "long", ticket: { entry: 3680, stop: 3672, target: 3720, risk: 8, r_multiple: 5 } };
  const boundary = { lower: 3560, upper: 3680, reference_level: 3640, spacing: 40 };
  const liveReading = strategy.buildPlan({
    symbol: "XAUUSD", direction: "BULLISH", levels: LADDER, bars: BARS_RECLAIM_3640, point: 0.01, nowMs: NOW, requireDeviation: true
  });
  assert.equal(liveReading.stage, "confirmed");
  assert.equal(liveReading.plan.stage, undefined, "the module states the stage on the reading, never on its plan");
  assert.equal(liveReading.deviation.left, true, "and the three legs travel beside the ticket");
  assert.equal(standingReplacement({ reading: liveReading, trade, boundary, options: { standing: "bounded" } }).ok, true, "so a live reading is what prices the replacement");
  assert.equal(standingReplacement({ reading: liveReading, trade, boundary, options: { standing: "held" } }).ok, false, "the reference model keeps its level");
  // The same fixture handed over the way the deployed call used to ask - the plan alone, as a caller might still do - is
  // not misread: a plan with no stage is read as the reading's own ticket, and a plan that states `waiting` is refused.
  assert.equal(standingReplacement({ reading: liveReading, trade, plan: liveReading.plan, boundary, options: { standing: "bounded" } }).ok, true);
  assert.equal(standingReplacement({ reading: { ...liveReading, stage: "waiting" }, trade, plan: liveReading.plan, boundary, options: { standing: "bounded" } }).ok, false, "an unconfirmed reading prices nothing, whatever its ticket says");
  assert.equal(standingReplacement({ reading: { ...liveReading, deviation: { ...liveReading.deviation, left: false } }, trade, boundary, options: { standing: "bounded" } }).ok, false, "and neither does a sequence whose level was never left");

  // A lane-1 state - the session's selection and an instrument lock - changes nothing on a lane that states neither.
  const loaded = { placements: [placement()], selection: [selectionRow()], locks: [lockRow()] };
  const withBlocks = decideWith({ state: loaded, rows: [instrument(BARS_WAITING)], cycles: cyclesFor(loaded), opts: { sessionSelection: false, instrumentLock: false } });
  const bare = { placements: [placement()] };
  const withoutBlocks = decideWith({ state: bare, rows: [instrument(BARS_WAITING)], cycles: cyclesFor(bare), opts: { sessionSelection: false, instrumentLock: false } });
  assert.deepEqual(withBlocks.rows, withoutBlocks.rows);
  assert.equal(withBlocks.locks.written.length, 0);
  assert.equal(withBlocks.selection.written.length, 0);

  // Lane 3, with a lane 1 lock sitting in the state file: the blind lane reads no call, selects its own pair and takes
  // the deviation on its watched line. Neither corrected rule is applied to it.
  const blindRows = strategy.blindReadings({
    instruments: [instrument(BARS_RECLAIM_3640)],
    positions: [],
    pairs: { XAUUSD: strategy.watchPair({ levels: LADDER, price: 3645 }) },
    nowMs: NOW,
    rMultiple: 5
  });
  const blind = decide({
    readings: blindRows,
    state: { placements: [], retired: [], locks: [lockRow()] },
    live: live(),
    options: options({ blind: true, sessionSelection: false, instrumentLock: false, lane: "ftmo-3" }),
    nowMs: NOW,
    cycles: new Map(),
    instruments: [instrument(BARS_RECLAIM_3640)]
  });
  assert.equal(blind.rows[0].decision, "place");
  assert.equal(blind.rows[0].level, 3640);
  assert.equal(blind.rows[0].instrument_locked, undefined, "lane 1's lock is not lane 3's rule");
  assert.equal(blind.locks.written.length, 0);
});

// --- the command line, and the state file ---------------------------------------------------------------
test("the lane's own row states the two rules, and a command line that disagrees is refused", () => {
  const lane1 = parseArgs(["--once", "--lane", "ftmo-1", "--magic", String(ORDER_MAGIC)]);
  assert.equal(lane1.sessionSelection, true, "lane 1's row carries strategy.session_selection");
  assert.equal(lane1.instrumentLock, true);
  const named = parseArgs(["--once", "--lane", "ftmo-1", "--magic", String(ORDER_MAGIC), "--session-selection", "--instrument-lock"]);
  assert.equal(named.sessionSelection, true, "a command line that agrees with the row is fine");
  const lane2Args = ["--once", "--lane", "ftmo-2", "--magic", "20261005", "--expect-identity", "C:\\tmp\\lane2.json", "--grid", "half", "--r-multiple", "3", "--standing", "bounded"];
  const lane2 = parseArgs(lane2Args);
  assert.equal(lane2.sessionSelection, false, "lane 2 states neither rule");
  assert.equal(lane2.instrumentLock, false);
  const bare = parseArgs(["--once"]);
  assert.equal(bare.sessionSelection, false, "a run that names no lane prices neither rule");
  assert.equal(bare.instrumentLock, false);

  assert.throws(() => parseArgs(lane2Args.concat("--instrument-lock")), /does not trade the instrument lock rule/);
  assert.throws(() => parseArgs(["--once", "--blind", "--session-selection"]), /--blind alone/);
});

test("the state file reads the session's selection and its locks back, and a file without them reads empty", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lane1-session-"));
  const file = path.join(dir, "state.json");
  writeState(file, { placements: [], selection: [selectionRow()], locks: [lockRow()] });
  const read = readState(file);
  assert.equal(read.selection.length, 1);
  assert.equal(read.selection[0].level, 3600);
  assert.equal(read.locks.length, 1);
  assert.equal(read.locks[0].target, 3720);

  writeState(file, { placements: [] });
  const empty = readState(file);
  assert.deepEqual(empty.selection, [], "a lane whose row states neither rule keeps the file it always had");
  assert.deepEqual(empty.locks, []);
});


