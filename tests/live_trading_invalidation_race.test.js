"use strict";
// The owner's ruling of 2026-12-06, held as tests, and the distinctions that came with it.
//
// A set-up that ends while its limit is in the market is cancelled; the cancellation is reconciled against the
// broker's own account; and a fill that won the race is closed at the market **only** when the ordering is
// confirmed - the target was reached before the fill. The tests are the distinctions rather than the words:
//
//   * an after-fill target attainment is a valid trade and is never closed;
//   * an ordering the snapshot cannot establish closes nothing and says so;
//   * a ticket on another lane's magic, another symbol or the other side is never touched;
//   * a close the account does not confirm is retried, and the same close is never sent twice;
//   * the outstanding rows are written before the cancellation is sent, so a restart picks the race back up;
//   * a direction change closes a directional lane's position, and the blind lane inherits no call requirement.
//
// Every fixture is dated: the run is 2026-12-04T12:00Z and the trading session (Europe/Prague midnight) opened
// at 2026-12-03T23:00Z.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const {
  ORDER_MAGIC,
  ORDER_TOOL_RELATIVE,
  HALF_LANE_MAGIC,
  parseArgs,
  targetOrdering,
  invalidationRow,
  openInvalidations,
  reconcileInvalidations,
  applyInvalidationRows,
  reviewPositions,
  runOnce,
  readState,
  writeState
} = require("../scripts/run-live-trading-trader.js");

const repoRoot = path.join(__dirname, "..");
const NOW = Date.parse("2026-12-04T12:00:00Z");
const SESSION_START = Date.parse("2026-12-03T23:00:00Z");
const DECIDED_AT = "2026-12-04T11:55:00.000Z";

function candle(timeUtc, high, low, close = low) {
  return { time_utc: timeUtc, open: low, high, low, close };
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
    quote: { bid: 84700, ask: 84705 },
    m5: { bars: [] },
    ...over
  };
}

// The account's own statement of a position this lane holds: the ticket the limit carried, filled at 11:00Z.
function position(over = {}) {
  return {
    ticket: 700001,
    symbol: "BTCUSD",
    side: "buy",
    magic: ORDER_MAGIC,
    volume: 0.01,
    price_open: 84500,
    stop_loss: 84300,
    take_profit: 85500,
    profit: 0.2,
    opened: { time_utc: "2026-12-04T11:00:00.000Z" },
    ...over
  };
}

// The same ticket still resting: the cancellation did not land.
function workingOrder(over = {}) {
  return {
    ticket: 700001,
    symbol: "BTCUSD",
    type: "ORDER_TYPE_BUY_LIMIT",
    side: "buy",
    volume: 0.01,
    price_open: 84500,
    stop_loss: 84300,
    take_profit: 85500,
    magic: ORDER_MAGIC,
    ...over
  };
}

function statusStdout({ positions = [], orders = [], account = {} } = {}) {
  const record = {
    at_utc: new Date(NOW).toISOString(),
    tool: ORDER_TOOL_RELATIVE,
    action: "status",
    account: { login_masked: "***614", server: "FTMO-Server", positions_open: positions.length, orders_open: orders.length, ...account },
    ticket_filter: null,
    positions,
    orders
  };
  return `STATUS ${positions.length} position(s), ${orders.length} pending order(s)\n${JSON.stringify(record)}\n`;
}

function closeStdout({ ticket = 700001, done = true, message = null } = {}) {
  const record = {
    at_utc: new Date(NOW).toISOString(),
    tool: ORDER_TOOL_RELATIVE,
    action: "close",
    plan: { action: "close", ticket, requested_lots: "the position's whole volume", magic: ORDER_MAGIC },
    position: { ticket, symbol: "BTCUSD", side: "buy", volume: 0.01, price_open: 84500 },
    partial: false,
    answer: {
      sent: true,
      retcode: done ? 10009 : 10018,
      retcode_name: done ? "TRADE_RETCODE_DONE" : "TRADE_RETCODE_MARKET_CLOSED",
      done,
      order: done ? ticket : null,
      volume: done ? 0.01 : null,
      price: done ? 84600 : null
    },
    attempts: 1
  };
  if (!done && message) record.message = message;
  return `CLOSE BTCUSD buy 0.01 lot at the market (ticket ${ticket})\n${JSON.stringify(record)}\n`;
}

function refusedStdout({ action = "open", message = "refused: nothing is placed by this fixture" } = {}) {
  return `refused\n${JSON.stringify({ at_utc: new Date(NOW).toISOString(), tool: ORDER_TOOL_RELATIVE, action, refused: true, message })}\n`;
}

// A stand-in for the Python tool. `statuses` is the account read once per `status` call, in order - the first
// read a run makes is the gate's, the next is the reconciliation's, and the last is the confirming read after a
// close - and the last entry repeats. Nothing here touches MT5, a terminal or a broker.
function fakeSpawn({ statuses = [], answers = {}, onAction = null } = {}) {
  const calls = [];
  let index = 0;
  const spawn = (command, args) => {
    calls.push({ command, args });
    const action = args[1];
    if (onAction) onAction(action, args);
    if (action === "status") {
      const next = statuses.length ? statuses[Math.min(index, statuses.length - 1)] : { stdout: statusStdout() };
      index += 1;
      if (next?.fail) return { status: 1, stdout: "", stderr: "the terminal is not answering" };
      return { status: 0, stdout: next?.stdout ?? statusStdout(), stderr: "" };
    }
    return { status: 0, stdout: answers[action] ?? refusedStdout({ action }), stderr: "" };
  };
  spawn.calls = calls;
  spawn.actions = () => calls.map(call => call.args[1]);
  return spawn;
}

function options(over = {}) {
  return {
    ...parseArgs(["--once"]),
    magic: ORDER_MAGIC,
    confirmLive: true,
    terminal: null,
    journal: "tmp/fixture-orders.log",
    ...over
  };
}

// One outstanding row, as the run that decided the cancellation wrote it: the target was reached in the
// session, the ticket was left long at 84500 aiming at 85500, and the removal was sent at 11:55Z.
function outstanding(over = {}) {
  return invalidationRow({
    row: {
      ticket: 700001,
      symbol: "BTCUSD",
      asset: "BTC",
      side: "long",
      entry: 84500,
      target: 85500,
      basis: "target-reached",
      comment: "l2l-btc",
      reached_at_utc: "2026-12-04T09:00:00.000Z",
      ...over
    },
    nowMs: Date.parse(DECIDED_AT),
    session: "2026-12-04"
  });
}

function reconcile({ statuses = [], answers = {}, state = null, bars = null, joined = null, feed = null, over = {} } = {}) {
  const spawn = fakeSpawn({ statuses, answers });
  const result = reconcileInvalidations({
    options: options(over),
    joined: joined || { instruments: [instrument({ m5: { bars: bars || [] } })] },
    feed,
    state: state || { placements: [], closes: [], invalidation: [outstanding()] },
    spawn,
    now: () => NOW,
    sessionStartMs: SESSION_START,
    nowMs: NOW
  });
  return { result, spawn };
}

// --- the ordering, on its own ---------------------------------------------------------------------------------
test("the ordering says which side of the fill the target was reached on, and refuses to guess", () => {
  // One bar that reaches 85500 before the 11:00 fill, and a later one that would reach it anyway.
  const beforeAndAfter = instrument({
    m5: {
      bars: [
        candle("2026-12-03T23:00:00Z", 84600, 84400),
        candle("2026-12-04T09:00:00Z", 85600, 84500),
        candle("2026-12-04T11:05:00Z", 85700, 84400)
      ]
    }
  });
  const before = targetOrdering({
    side: "long",
    target: 85500,
    instrument: beforeAndAfter,
    sessionStartMs: SESSION_START,
    fillMs: Date.parse("2026-12-04T11:02:30Z")
  });
  assert.equal(before.ordering, "before-fill", "a bar before the fill reached the target");
  assert.equal(before.first_utc, "2026-12-04T09:00:00.000Z");
  assert.equal(before.status, "covered");

  // The same pair with the touch only after the fill: the trade filled first and then reached its target.
  const afterOnly = instrument({
    m5: { bars: [candle("2026-12-03T23:00:00Z", 84600, 84400), candle("2026-12-04T11:05:00Z", 85700, 84400)] }
  });
  const after = targetOrdering({
    side: "long",
    target: 85500,
    instrument: afterOnly,
    sessionStartMs: SESSION_START,
    fillMs: Date.parse("2026-12-04T11:00:00Z")
  });
  assert.equal(after.ordering, "after-fill");
  assert.match(after.basis, /the history covers the whole session/);

  // A history that begins after the session opened leaves a hole, and a hole is not an answer.
  const lateHistory = instrument({
    m5: { bars: [candle("2026-12-04T10:00:00Z", 84800, 84400), candle("2026-12-04T11:05:00Z", 84850, 84400)] }
  });
  const hole = targetOrdering({
    side: "long",
    target: 85500,
    instrument: lateHistory,
    sessionStartMs: SESSION_START,
    fillMs: Date.parse("2026-12-04T11:00:00Z")
  });
  assert.equal(hole.ordering, null);
  assert.match(hole.reason, /the snapshot's history begins at .*after the session opened/);

  // No bars at all: the account's own record of the target trade is the only thing left to read, and it has to
  // place that close before the fill to count.
  const stated = targetOrdering({
    side: "long",
    target: 85500,
    instrument: instrument(),
    sessionStartMs: SESSION_START,
    fillMs: Date.parse("2026-12-04T11:00:00Z"),
    reachedAtUtc: "2026-12-04T09:30:00.000Z"
  });
  assert.equal(stated.ordering, "before-fill");
  assert.equal(stated.status, "stated");

  // A fill instant that is not stated at all falls back to the instant the set-up was decided, which a fill
  // cannot precede.
  const undated = targetOrdering({
    side: "long",
    target: 85500,
    instrument: beforeAndAfter,
    sessionStartMs: SESSION_START,
    fillMs: null,
    placedMs: Date.parse(DECIDED_AT)
  });
  assert.equal(undated.ordering, "before-fill", "a touch before the decision is before any fill of that ticket");
  assert.equal(undated.until_utc, DECIDED_AT);
});

// --- the race, lost: the fill is invalid, so it is closed -----------------------------------------------------
test("a fill that won the race to a cancellation is closed at the market and the account confirms it", () => {
  const { result, spawn } = reconcile({
    bars: [candle("2026-12-03T23:00:00Z", 84600, 84400), candle("2026-12-04T09:00:00Z", 85600, 84500)],
    statuses: [
      { stdout: statusStdout({ positions: [position()] }) }, // the cancellation lost the race
      { stdout: statusStdout({}) }                           // the close, confirmed by the account
    ],
    answers: { close: closeStdout() }
  });

  assert.equal(result.rows.length, 1);
  const row = result.rows[0];
  assert.equal(row.ordering, "before-fill");
  assert.equal(row.fill_at_utc, "2026-12-04T11:00:00.000Z");
  assert.equal(row.fill_basis, "the UTC instant the snapshot states for this position's fill");
  assert.equal(row.outcome, "closed");
  assert.equal(row.state, "done");
  assert.match(row.reason, /closed at the market/);

  assert.equal(result.closes.length, 1);
  assert.equal(result.closes[0].sent, true);
  assert.equal(result.closes[0].closed, true);
  assert.equal(result.closes[0].verified, true, "the account, not the retcode, is what verifies the close");
  assert.equal(result.closes[0].event, "closed-invalid-late-fill");
  assert.deepEqual(result.resolved, [700001]);
  assert.equal(result.reviewed, 1);
  // One read to see the account, one close, one read to confirm it: nothing else was sent.
  assert.deepEqual(spawn.actions(), ["status", "close", "status"]);
  const closeArgs = spawn.calls[1].args.join(" ");
  assert.match(closeArgs, /--ticket 700001/);
  assert.match(closeArgs, /--confirm-live/);
  assert.match(closeArgs, /--comment l2l-btc/);
});

// --- the race, won: the fill is valid, and nothing may close it ----------------------------------------------
test("a target reached after a valid fill is left alone: that is the ordinary way a trade wins", () => {
  const { result, spawn } = reconcile({
    bars: [candle("2026-12-03T23:00:00Z", 84600, 84400), candle("2026-12-04T11:05:00Z", 85700, 84400)],
    statuses: [{ stdout: statusStdout({ positions: [position()] }) }]
  });

  const row = result.rows[0];
  assert.equal(row.ordering, "after-fill");
  assert.equal(row.outcome, "target-after-fill");
  assert.equal(row.state, "done");
  assert.match(row.reason, /valid fill attaining its own target/);
  assert.equal(result.closes.length, 0);
  assert.deepEqual(spawn.actions(), ["status"], "no close was sent");
});

// --- an ordering nobody can read is not an invalidation ------------------------------------------------------
test("an ordering the snapshot cannot establish closes nothing and says which hole it read", () => {
  const { result, spawn } = reconcile({
    // The history begins at 10:00Z, after the session opened, and nothing in it reaches the target.
    bars: [candle("2026-12-04T10:00:00Z", 84800, 84400), candle("2026-12-04T11:05:00Z", 84850, 84400)],
    statuses: [{ stdout: statusStdout({ positions: [position()] }) }]
  });

  const row = result.rows[0];
  assert.equal(row.ordering, null);
  assert.equal(row.outcome, "ordering-unknown");
  assert.equal(row.state, "done");
  assert.match(row.reason, /cannot establish whether the target was reached before the fill/);
  assert.match(row.reason, /the snapshot's history begins at 2026-12-04T10:00:00\.000Z/);
  assert.match(row.reason, /keeps the stop and target it was placed with/);
  assert.equal(result.closes.length, 0);
  assert.deepEqual(spawn.actions(), ["status"]);
});

// --- never another lane's, another pair's or the other side's ------------------------------------------------
test("a ticket that does not match the set-up's own identity is never closed", () => {
  const foreignMagic = reconcile({
    bars: [candle("2026-12-04T09:00:00Z", 85600, 84500)],
    statuses: [{ stdout: statusStdout({ positions: [position({ magic: HALF_LANE_MAGIC })] }) }]
  });
  assert.equal(foreignMagic.result.rows[0].outcome, "not-ours");
  assert.match(foreignMagic.result.rows[0].reason, /does not carry this lane's own magic/);
  assert.equal(foreignMagic.result.rows[0].state, "waiting", "the row waits rather than being marked answered");
  assert.equal(foreignMagic.result.closes.length, 0);
  assert.deepEqual(foreignMagic.spawn.actions(), ["status"]);

  const otherSymbol = reconcile({
    bars: [candle("2026-12-04T09:00:00Z", 85600, 84500)],
    statuses: [{ stdout: statusStdout({ positions: [position({ symbol: "XAUUSD" })] }) }]
  });
  assert.equal(otherSymbol.result.rows[0].outcome, "not-ours");
  assert.match(otherSymbol.result.rows[0].reason, /this row was written for BTCUSD/);
  assert.equal(otherSymbol.result.closes.length, 0);

  const otherSide = reconcile({
    bars: [candle("2026-12-04T09:00:00Z", 85600, 84500)],
    statuses: [{ stdout: statusStdout({ positions: [position({ side: "sell" })] }) }]
  });
  assert.equal(otherSide.result.rows[0].outcome, "not-ours");
  assert.match(otherSide.result.rows[0].reason, /written for a long set-up/);
  assert.equal(otherSide.result.closes.length, 0);
});

// --- a cancellation that did not land ----------------------------------------------------------------------
test("a ticket the account still shows as working waits for the next review rather than being closed", () => {
  const { result, spawn } = reconcile({
    bars: [candle("2026-12-04T09:00:00Z", 85600, 84500)],
    statuses: [{ stdout: statusStdout({ orders: [workingOrder()] }) }]
  });

  const row = result.rows[0];
  assert.equal(row.outcome, "cancel-unconfirmed");
  assert.equal(row.state, "waiting");
  assert.match(row.reason, /still a working BTCUSD order/);
  assert.equal(result.closes.length, 0);
  assert.deepEqual(spawn.actions(), ["status"]);
});

// --- the account's own endings -----------------------------------------------------------------------------
test("a ticket that filled and has already finished is reported as such rather than closed again", () => {
  const filledAndClosed = reconcile({
    statuses: [{ stdout: statusStdout({}) }],
    feed: {
      closed_trades: [
        {
          position_id: 700001,
          symbol: "BTCUSD",
          price_open: 84500,
          price_close: 85510,
          stop_loss: 84300,
          take_profit: 85500,
          magic: ORDER_MAGIC,
          opened: { time_utc: "2026-12-04T11:00:00.000Z" },
          closed: { time_utc: "2026-12-04T11:20:00.000Z" }
        }
      ]
    }
  });
  assert.equal(filledAndClosed.result.rows[0].outcome, "filled-and-closed");
  assert.equal(filledAndClosed.result.rows[0].closed_at_utc, "2026-12-04T11:20:00.000Z");
  assert.equal(filledAndClosed.result.closes.length, 0);
  assert.deepEqual(filledAndClosed.spawn.actions(), ["status"]);

  const plainCancel = reconcile({ statuses: [{ stdout: statusStdout({}) }] });
  assert.equal(plainCancel.result.rows[0].outcome, "cancel-confirmed");
  assert.match(plainCancel.result.rows[0].reason, /the cancellation landed before it filled/);
});

// --- retries, and no duplicate action ---------------------------------------------------------------------
test("a close the account does not confirm is retried on the next run, once per run", () => {
  const first = reconcile({
    bars: [candle("2026-12-04T09:00:00Z", 85600, 84500)],
    statuses: [
      { stdout: statusStdout({ positions: [position()] }) },  // the filled ticket
      { stdout: statusStdout({ positions: [position()] }) }   // the close did not take
    ],
    answers: { close: closeStdout() }
  });
  assert.equal(first.result.rows[0].outcome, "close-unconfirmed");
  assert.equal(first.result.rows[0].state, "waiting");
  assert.equal(first.result.rows[0].attempts, 1);
  assert.equal(first.result.closes[0].verified, false);
  assert.deepEqual(first.result.resolved, []);
  assert.match(first.result.rows[0].reason, /the account still shows it/);

  // The row the failed run wrote is what the next run reads back. The second attempt lands and is confirmed.
  const state = { placements: [], closes: [], invalidation: [] };
  applyInvalidationRows(state, first.result.rows);
  assert.equal(openInvalidations(state).length, 1, "the outstanding row survives a restart");

  const spawn = fakeSpawn({
    statuses: [{ stdout: statusStdout({ positions: [position()] }) }, { stdout: statusStdout({}) }],
    answers: { close: closeStdout() }
  });
  const second = reconcileInvalidations({
    options: options(),
    joined: { instruments: [instrument({ m5: { bars: [candle("2026-12-04T09:00:00Z", 85600, 84500)] } })] },
    state,
    spawn,
    now: () => NOW,
    sessionStartMs: SESSION_START,
    nowMs: NOW
  });
  assert.equal(second.rows[0].outcome, "closed");
  assert.equal(second.rows[0].attempts, 2);
  assert.equal(second.closes.length, 1, "exactly one close per run, never two");
  assert.deepEqual(spawn.actions(), ["status", "close", "status"]);
});

test("a row already answered is history and nothing is sent for it again", () => {
  const state = { placements: [], closes: [], invalidation: [{ ...outstanding(), state: "done", outcome: "closed" }] };
  const spawn = fakeSpawn({ statuses: [{ stdout: statusStdout({ positions: [position()] }) }] });
  const result = reconcileInvalidations({
    options: options(),
    joined: { instruments: [instrument({ m5: { bars: [candle("2026-12-04T09:00:00Z", 85600, 84500)] } })] },
    state,
    spawn,
    now: () => NOW,
    sessionStartMs: SESSION_START,
    nowMs: NOW
  });
  assert.equal(result.reviewed, 0);
  assert.equal(result.rows.length, 0);
  assert.deepEqual(spawn.actions(), [], "the account was not even read: there was nothing outstanding");
  assert.equal(openInvalidations(state).length, 0);
});

test("an unarmed run states the close it would send and sends nothing", () => {
  const { result, spawn } = reconcile({
    bars: [candle("2026-12-04T09:00:00Z", 85600, 84500)],
    statuses: [{ stdout: statusStdout({ positions: [position()] }) }],
    over: { confirmLive: false }
  });
  assert.equal(result.rows[0].outcome, "planned");
  assert.match(result.rows[0].reason, /not armed/);
  assert.equal(result.closes[0].planned, true);
  assert.equal(result.closes[0].sent, false);
  assert.deepEqual(spawn.actions(), ["status"]);
});

test("an unreadable account leaves every row waiting rather than closing anything", () => {
  const { result, spawn } = reconcile({ statuses: [{ fail: true }] });
  assert.equal(result.rows[0].outcome, "account-unreadable");
  assert.equal(result.rows[0].state, "waiting");
  assert.match(result.rows[0].reason, /waits for the next run/);
  assert.deepEqual(spawn.actions(), ["status"]);
});


// --- a direction change, and the blind lane's freedom from one ---------------------------------------------
test("a turned call closes a directional lane's position, and the blind lane inherits no call requirement", () => {
  const joined = { instruments: [instrument()] };
  const turned = reviewPositions({ live: { positions: [position()] }, joined, calls: { directions: { BTC: "BEARISH_LEAN" } }, magic: ORDER_MAGIC });
  assert.equal(turned[0].decision, "close");
  assert.match(turned[0].reason, /has turned/);

  const standing = reviewPositions({ live: { positions: [position()] }, joined, calls: { directions: { BTC: "BULLISH_LEAN" } }, magic: ORDER_MAGIC });
  assert.equal(standing[0].decision, "keep");

  // The blind lane reads no call at all: its run hands this review an empty directions block, and a position
  // there is never closed for want of a direction it was never opened on.
  const blind = reviewPositions({ live: { positions: [position()] }, joined, calls: { directions: {} }, magic: ORDER_MAGIC });
  assert.equal(blind[0].decision, "keep");
  assert.match(blind[0].reason, /not a call that has turned/);
});

// --- the run itself: the row is written before the send, and the close follows -------------------------------
function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "live-trading-invalidation-"));
}

const LADDER = [
  { price: 85500, role: "derived", label: "derived 85500", anchor_high: 85500, anchor_low: 83500, spacing_price: 2000 },
  { price: 84500, role: "seed", label: "seed 84500" },
  { price: 83500, role: "derived", label: "derived 83500", anchor_high: 85500, anchor_low: 83500, spacing_price: 2000 }
];

const RACE_BARS = [
  candle("2026-12-03T23:00:00Z", 84600, 84400),
  candle("2026-12-04T09:00:00Z", 85600, 84500),
  candle("2026-12-04T11:05:00Z", 84800, 84440)
];

function writeFixtures(dir, { bars = RACE_BARS } = {}) {
  fs.writeFileSync(path.join(dir, "layer1.json"), JSON.stringify({
    dashboard_meta: { last_updated_et: new Date(NOW).toISOString() },
    agents: [{
      agent: "BTC",
      sealed_at: "2026-12-03T20:03:58.859949+00:00",
      effective_status: "ACTIVE",
      forecast_window_end: "2026-12-05T04:00:00.000Z",
      calls: { "24h": { direction: "BULLISH_LEAN" } },
      priority_call: { direction: "BULLISH_LEAN" }
    }]
  }), "utf8");
  fs.writeFileSync(path.join(dir, "l2l-levels.json"), JSON.stringify({
    schema_version: "l2l-levels-v1",
    generated_at_utc: "2026-12-04T11:00:00Z",
    instruments: [{ symbol: "BTCUSD", dashboard_asset: "BTC", levels: LADDER }]
  }), "utf8");
  fs.writeFileSync(path.join(dir, "live-trading.json"), JSON.stringify({
    schema_version: "live-trading-feed-v4",
    generated_at_utc: new Date(NOW - 30000).toISOString(),
    stale_after_seconds: 900,
    read_only: true,
    order_functions_called: false,
    positions: [],
    closed_trades: [],
    instruments: [{
      symbol: "BTCUSD",
      dashboard_asset: "BTC",
      available: true,
      digits: 2,
      point: 0.01,
      contract_size: 1,
      min_lot: 0.01,
      lot_step: 0.01,
      stops_level: 0,
      quote: { bid: 84700, ask: 84705, spread_points: 1, market_state: "open" },
      m5: { bars }
    }]
  }), "utf8");
}

function optionsFor(dir) {
  const options = parseArgs([
    "--once",
    "--confirm-live",
    "--published", repoRoot,
    "--calls", path.join(dir, "layer1.json"),
    "--levels", path.join(dir, "l2l-levels.json"),
    "--feed", path.join(dir, "live-trading.json")
  ]);
  options.log = path.join(dir, "trader.log");
  options.lock = path.join(dir, "trader.lock");
  options.state = path.join(dir, "trader-state.json");
  options.journal = path.join(dir, "orders.log");
  options.statusOut = path.join(dir, "trader-status.json");
  options.closeRequests = "off";
  return options;
}

const PLACED = {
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
  placed_at_utc: "2026-12-04T08:40:00.000Z",
  comment: "l2l-btc"
};


test("the run writes the row before it sends, and closes the fill the cancellation lost to", () => {
  const dir = tempDir();
  writeFixtures(dir);
  const statePath = path.join(dir, "trader-state.json");
  fs.writeFileSync(statePath, JSON.stringify({ placements: [PLACED] }, null, 2), "utf8");

  let persistedAtCancel = null;
  const spawn = fakeSpawn({
    statuses: [
      { stdout: statusStdout({ orders: [workingOrder()] }) },   // gate 3: the limit is still resting
      { stdout: statusStdout({ positions: [position()] }) },    // the reconciliation: it filled instead
      { stdout: statusStdout({}) }                              // the close, confirmed
    ],
    answers: {
      cancel: `CANCEL BTCUSD buy 0.01 lot pending entry at 84500 (ticket 700001)\n${JSON.stringify({ at_utc: new Date(NOW).toISOString(), tool: ORDER_TOOL_RELATIVE, action: "cancel", order: { ticket: 700001 }, answer: { sent: true, retcode: 10013, retcode_name: "TRADE_RETCODE_INVALID", done: false, order: null }, message: "refused: the order is no longer on the account" })}\n`,
      close: closeStdout()
    },
    onAction: action => {
      if (action !== "cancel") return;
      persistedAtCancel = JSON.parse(fs.readFileSync(statePath, "utf8"));
    }
  });

  const { record } = runOnce(optionsFor(dir), { spawn, now: () => NOW });

  // (1) The row was already in the state file when the removal was sent: a run that dies between the two leaves
  //     something for the next tick to pick up.
  assert.ok(persistedAtCancel, "the cancel was sent");
  assert.equal(persistedAtCancel.invalidation.length, 1);
  assert.equal(persistedAtCancel.invalidation[0].ticket, 700001);
  assert.equal(persistedAtCancel.invalidation[0].basis, "target-reached");
  assert.equal(persistedAtCancel.invalidation[0].state, "waiting");
  assert.equal(persistedAtCancel.invalidation[0].cancel, null, "written before the answer arrived");

  // (2) The reconciliation closed it, the account confirmed it, and the run says so.
  assert.equal(record.status, "closed");
  assert.match(record.reason, /closed at the market because the set-up they filled on had been invalidated/);
  assert.equal(record.invalidations.reviewed, 1);
  assert.equal(record.invalidations.closed, 1);
  assert.equal(record.invalidations.rows[0].outcome, "closed");
  assert.equal(record.invalidations.rows[0].ordering, "before-fill");
  assert.equal(record.invalidations.verify.read, true);
  assert.deepEqual(record.invalidations.unresolved, []);

  const after = readState(statePath);
  assert.equal(after.invalidation.length, 1);
  assert.equal(after.invalidation[0].state, "done");
  assert.equal(after.invalidation[0].outcome, "closed");
  assert.equal(after.closes.length, 1);
  assert.equal(after.closes[0].ticket, 700001);
  assert.equal(after.closes[0].event, "closed-invalid-late-fill");
  assert.equal(after.placements.length, 1, "the original placement is untouched");

  // (3) The journal of calls: the gate read, the removal, the reconciliation's read, the close, the confirming
  //     read. Nothing was sent twice and no second removal was attempted.
  assert.deepEqual(spawn.actions(), ["status", "cancel", "status", "close", "status"]);
});

test("a restart picks up the row an earlier run wrote and needs no new cancellation", () => {
  const dir = tempDir();
  writeFixtures(dir);
  const statePath = path.join(dir, "trader-state.json");
  fs.writeFileSync(statePath, JSON.stringify({
    placements: [PLACED],
    invalidation: [{
      ...outstanding(),
      cancel: { sent: true, done: false, refused: false, retcode_name: "TRADE_RETCODE_INVALID", tool_exit: 0, at_utc: DECIDED_AT, reason: "the order was no longer on the account" }
    }]
  }, null, 2), "utf8");

  const spawn = fakeSpawn({
    statuses: [
      { stdout: statusStdout({ positions: [position()] }) },  // the account, on the restarted run's own gate read
      { stdout: statusStdout({ positions: [position()] }) },  // the reconciliation sees the same position
      { stdout: statusStdout({}) }                            // and the close is confirmed
    ],
    answers: { close: closeStdout() }
  });

  const { record } = runOnce(optionsFor(dir), { spawn, now: () => NOW });

  assert.equal(record.status, "closed");
  assert.equal(record.invalidations.rows[0].outcome, "closed");
  assert.equal(record.invalidations.rows[0].attempts, 1);
  assert.equal(record.pendings.cancellations.length, 0, "nothing was left to cancel: the row was the record");
  assert.deepEqual(spawn.actions(), ["status", "status", "close", "status"]);

  const after = readState(statePath);
  assert.equal(after.invalidation[0].state, "done");
  assert.equal(after.invalidation[0].outcome, "closed");
});

test("an outstanding row survives the state file round trip", () => {
  const dir = tempDir();
  const statePath = path.join(dir, "state.json");
  const state = { placements: [], closes: [], invalidation: [{ ...outstanding(), state: "waiting", outcome: "close-unconfirmed", attempts: 1 }] };
  writeState(statePath, state);
  const back = readState(statePath);
  assert.equal(back.invalidation.length, 1);
  assert.equal(back.invalidation[0].outcome, "close-unconfirmed");
  assert.equal(back.invalidation[0].attempts, 1);
  assert.equal(openInvalidations(back).length, 1);
});

