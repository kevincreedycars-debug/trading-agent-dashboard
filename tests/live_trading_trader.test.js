// Contract tests for the automatic order loop, and for the boundary that keeps it a caller rather than a
// second sender.
//
// The loop places real tickets, so what is asserted here is what stands between a confirmed row and a send:
// the arming flag, the freshness and terminal gates, the size it never chooses (the tool's own volume_min),
// one ticket per signal bar and one per pair, the hand cap it can be given rather than a cap it keeps across
// pairs, the daily count it keeps, and the fact that it names no
// order call of its own. The readings themselves are the module's, and tests/l2l_strategy.test.js holds
// those; these tests hold the loop that reads them.
const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const {
  ORDER_MAGIC,
  ORDER_TOOL_RELATIVE,
  USAGE,
  UsageError,
  parseArgs,
  nextRunAt,
  layer1Call,
  layer1Validity,
  readCalls,
  levelsFor,
  joinLevels,
  pendingDirection,
  rowDirection,
  marketHasReached,
  marketExtreme,
  priceOnDigits,
  breakevenFloor,
  roundTripCommission,
  stopClearsMarket,
  closedAtItsTarget,
  tradeCycles,
  reviewPendings,
  reviewPositions,
  stopReview,
  placementRisk,
  movedTickets,
  BREAKEVEN_R_MULTIPLE,
  TRAIL_FROM_R_MULTIPLE,
  TRAIL_BEHIND_R,
  MIN_BREAKEVEN_NET,
  HALF_LANE_MAGIC,
  parseToolRecord,
  liveFromStatus,
  decide,
  readState,
  writeState,
  runOnce,
  main,
  TRADE_DAY_TIMEZONE,
  TRADE_DAY_START_HOUR,
  tradeDayKey,
  placementsToday,
  codeIdentity,
  sessionOpeningBar,
  morningBoundary,
  frozenBoundaries,
  standingReplacement,
  confirmedSetUp
} = require("../scripts/run-live-trading-trader.js");

const repoRoot = path.join(__dirname, "..");
// The session clock the sequence window is opened on: the module's own, so the test states where a session begins
// without restating the timezone arithmetic in the test file.
const { buildPlan, strategyReadings, sessionStartMs: SESSION_START } = require("../lib/l2l_strategy.js");
const runnerPath = path.join(repoRoot, "scripts", "run-live-trading-trader.js");
const runnerSource = fs.readFileSync(runnerPath, "utf8");
const orderToolSource = fs.readFileSync(path.join(repoRoot, "tools", "mt5-bridge", "live-trading-order.py"), "utf8");
const scriptSource = fs.readFileSync(path.join(repoRoot, "script.js"), "utf8");
// The instant every fixture is read at, so a run is reproducible rather than "whenever it was run".
const NOW = Date.parse("2026-10-05T06:00:00Z");
// Three marked levels 1,000 apart, and three M5 bars ending at a close: the same shape the rule's own tests
// use, so a ticket asserted here is the ticket asserted there.
const LEVELS = [
  // The two generated lines carry the provenance the file's own lines carry: without it the coverage plan cannot
  // measure a step, and a ladder it cannot measure is one the run cannot extend. The anchors are the user's own
  // pair and the step is the distance between them, so the fixture is a ladder a real publish could have produced.
  {
    price: 85500.0,
    role: "derived",
    label: "derived 85500",
    anchor_high: 85500,
    anchor_low: 83500,
    spacing_price: 2000
  },
  { price: 84500.0, role: "seed", label: "seed 84500" },
  {
    price: 83500.0,
    role: "derived",
    label: "derived 83500",
    anchor_high: 85500,
    anchor_low: 83500,
    spacing_price: 2000
  }
];

function bar(minutes, open, high, low, close) {
  const hour = 15 + Math.floor(minutes / 60);
  const minute = String(minutes % 60).padStart(2, "0");
  return { time_utc: `2026-10-04T${String(hour).padStart(2, "0")}:${minute}:00Z`, open, high, low, close };
}

function barsEndingAt(close, { previousClose = 84480, low = close - 300, heldClose = close } = {}) {
  // Three legs, in the order the rule reads them: a close on the trade's own side of the level (the level was
  // held), a close beyond the far side (the excursion), and the newest close back across the level (the reclaim).
  // The held leg closes at the price the newest close does, so one fixture serves a long and a short: whichever
  // side the newest close finishes on is the side the level was held on. Since 2026-11-24 this is the entry rule
  // on every lane, so a fixture that only crossed the level would state no ticket.
  return [
    bar(0, heldClose, Math.max(heldClose, close), Math.min(heldClose, low), heldClose),
    { time_utc: "2026-10-04T15:05:00Z", open: heldClose, high: Math.max(heldClose, previousClose), low: Math.min(previousClose, low), close: previousClose },
    { time_utc: "2026-10-04T15:10:00Z", open: previousClose, high: close + 50, low, close }
  ];
}

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "live-trading-trader-"));
}

// The calls artifact, with the 24h call the page falls back to and a priority call beside it.
function callsFixture({ sealed = "2026-10-04T20:03:58.859949+00:00", ends = "2026-10-06T04:00:00.000Z", status = "ACTIVE", btcEnds = "2026-10-05T20:04:34.483Z", btcDirection = "BULLISH_LEAN" } = {}) {
  const agent = (name, direction, expiry) => ({
    agent: name,
    sealed_at: sealed,
    effective_status: status,
    forecast_window_end: expiry,
    expires_at: expiry,
    calls: { "24h": { direction } },
    priority_call: { direction }
  });
  return {
    dashboard_meta: { last_updated_et: "2026-10-04T20:05:41.007Z" },
    agents: [
      agent("EUR", "BEARISH_LEAN", ends),
      agent("GOLD", "BULLISH_LEAN", ends),
      agent("NQ", "BULLISH", ends),
      agent("BTC", btcDirection, btcEnds)
    ]
  };
}

// Only BTCUSD carries a ladder in this fixture; the other three are refusals the rule states itself.
function levelsFixture() {
  return {
    schema_version: "l2l-levels-v1",
    generated_at_utc: "2026-10-04T16:14:19Z",
    instruments: [
      { symbol: "EURUSD", dashboard_asset: "EUR", levels: [] },
      { symbol: "XAUUSD", dashboard_asset: "GOLD", levels: [] },
      { symbol: "US100.cash", dashboard_asset: "NQ", levels: [] },
      { symbol: "BTCUSD", dashboard_asset: "BTC", levels: LEVELS }
    ]
  };
}

// One M5 block per instrument. Only BTC's newest close is beyond a marked level, so one pair is confirmed
// and the other three are refusals the rule reaches by itself. `closedTrades` is the account's own record of
// tickets this lane placed that have finished, which is the only artifact that says how one ended.
function feedFixture({ generatedAtMs = NOW - 30000, close = 84700, previousClose = 84480, positions = [], closedTrades = [] } = {}) {
  // Each instrument quotes at its own newest close. The coverage plan reads the quote before the bars, so a snapshot
  // that quoted every pair at the one price would be stating a gold price of 84,700 against a 4,100 ladder.
  const instrument = (symbol, asset, point, bars) => ({
    symbol,
    dashboard_asset: asset,
    available: true,
    digits: 2,
    point,
    contract_size: 1,
    min_lot: 0.01,
    lot_step: 0.01,
    stops_level: 0,
    quote: {
      bid: bars[bars.length - 1].close,
      ask: bars[bars.length - 1].close,
      spread_points: 1,
      time_server: "2026-10-05T06:00:00Z",
      time_utc: "2026-10-05T06:00:00Z",
      market_state: "open"
    },
    m5: { bars }
  });
  return {
    schema_version: "live-trading-feed-v4",
    generated_at_utc: new Date(generatedAtMs).toISOString(),
    stale_after_seconds: 900,
    read_only: true,
    order_functions_called: false,
    positions,
    closed_trades: closedTrades,
    instruments: [
      instrument("EURUSD", "EUR", 0.00001, barsEndingAt(1.1, { previousClose: 1.099 })),
      instrument("XAUUSD", "GOLD", 0.01, barsEndingAt(4100, { previousClose: 4099 })),
      instrument("US100.cash", "NQ", 0.01, barsEndingAt(31000, { previousClose: 30999 })),
      instrument("BTCUSD", "BTC", 0.01, barsEndingAt(close, { previousClose }))
    ]
  };
}

// The state file as a run that has already placed one ticket leaves it: the trade a pair is in. Written before a
// run rather than after one, so a test can start from a pair that is already in a trade.
function stateWithPlacement(dir, over = {}) {
  const placed = {
    symbol: "BTCUSD",
    asset: "BTC",
    side: "long",
    signal_time_utc: "2026-10-04T15:10:00Z",
    level: 84500,
    entry: 84500,
    stop: 84300,
    target: 85500,
    risk: 200,
    r_multiple: 5,
    expire_minutes: null,
    comment: "l2l-rule-btc",
    sent: true,
    placed: true,
    refused: false,
    retcode_name: "TRADE_RETCODE_DONE",
    order_ticket: 278466201,
    deal: null,
    tool_exit: 0,
    placed_at_utc: new Date(NOW - 3600000).toISOString(),
    reason: null,
    ...over
  };
  fs.writeFileSync(path.join(dir, "trader-state.json"), `${JSON.stringify({ placements: [placed] }, null, 2)}\n`, "utf8");
  return placed;
}

// One closed trade of this lane's own, as the feed's history carries it: the two prices that were placed with it,
// the one price it closed at - at its target by default, so the trade it belongs to is over - and the deal times
// that tie it to the ticket that produced it.
function closedTrade(over = {}) {
  return {
    position_id: 278466201,
    symbol: "BTCUSD",
    dashboard_asset: "BTC",
    side: "buy",
    volume: 0.01,
    price_open: 84500,
    price_close: 85510,
    stop_loss: 84300,
    take_profit: 85500,
    profit: 0.1,
    commission: 0,
    swap: 0,
    net_profit: 0.1,
    magic: ORDER_MAGIC,
    comment: "l2l-rule-btc",
    deal_count: 2,
    entry_deal: 278466200,
    exit_deal: 278466201,
    opened: { time_server: "2026-10-05T05:05:00+00:00", time_utc: "2026-10-05T05:05:00+00:00" },
    closed: { time_server: "2026-10-05T05:40:00+00:00", time_utc: "2026-10-05T05:40:00+00:00" },
    duration_seconds: 2100,
    ...over
  };
}

// What a round trip on the fixture pair costs, as the account's own records state it: -0.25 booked on the entry deal
// and the exit deal together, on the 0.01 lot this lane trades. It carries a ticket from before the fixtures' own, so
// the fee is read off the account without being mistaken for the end of the trade these tests are watching, and it is
// the number the breakeven levels below are measured against - 0.25 of fee plus the 0.25 the owner keeps is 50 points
// at a cent a point, so a fill of 84500 is held at 84550.
function pricedFee(over = {}) {
  return closedTrade({
    position_id: 278466100,
    entry_deal: 278466099,
    exit_deal: 278466100,
    price_open: 84000,
    price_close: 84010,
    stop_loss: 83800,
    take_profit: 85000,
    profit: 0.1,
    commission: -0.25,
    net_profit: 0.1,
    opened: { time_server: "2026-10-03T09:05:00+00:00", time_utc: "2026-10-03T09:05:00+00:00" },
    closed: { time_server: "2026-10-03T10:05:00+00:00", time_utc: "2026-10-03T10:05:00+00:00" },
    ...over
  });
}

function writeFixtures(dir, { calls = callsFixture(), levels = levelsFixture(), feed = feedFixture() } = {}) {
  const callsPath = path.join(dir, "layer1.json");
  const levelsPath = path.join(dir, "l2l-levels.json");
  const feedPath = path.join(dir, "live-trading.json");
  fs.writeFileSync(callsPath, JSON.stringify(calls), "utf8");
  fs.writeFileSync(levelsPath, JSON.stringify(levels), "utf8");
  fs.writeFileSync(feedPath, JSON.stringify(feed), "utf8");
  return { callsPath, levelsPath, feedPath };
}

// A run's options point at the fixtures and at temp paths for its own log, lock, state and journal, so a test
// never writes into the repository and never touches the published artifacts.
function optionsFor(dir, over = {}) {
  const options = parseArgs([
    "--once",
    "--published", repoRoot,
    "--calls", path.join(dir, "layer1.json"),
    "--levels", path.join(dir, "l2l-levels.json"),
    "--feed", path.join(dir, "live-trading.json")
  ]);
  options.log = path.join(dir, "trader.log");
  options.lock = path.join(dir, "trader.lock");
  options.state = path.join(dir, "trader-state.json");
  options.journal = path.join(dir, "orders.log");
  // The page's heartbeat, written beside the run's log rather than into the repository's own tmp/, so a test
  // can read what a run would have published without a suite racing another suite's file.
  options.statusOut = path.join(dir, "trader-status.json");
  // The close-request log is off here unless a test asks for it: reading it means asking the remote for the
  // published branch, and no test may reach the network or act on whatever is committed there. The runs that
  // exercise it pass a path and the exec stub that answers the git read.
  return { ...options, closeRequests: "off", ...over };
}

// The flags a spawn's argument list carries, so a test can assert what the loop actually asked the tool for
// rather than what its source appears to say.
function flagMap(args) {
  const map = {};
  for (let index = 0; index < args.length; index += 1) {
    const token = args[index];
    if (!String(token).startsWith("--")) continue;
    const next = args[index + 1];
    map[token] = index + 1 < args.length && !String(next).startsWith("--") ? next : true;
  }
  return map;
}

// The account as the tool's read-only `status` prints it: the human line, then the record on its own line.
function statusStdout({ positions = [], orders = [], account = {} } = {}) {
  // Every fixture position states the instant it filled, because a terminal states it and the stop rungs are now
  // measured from the fill rather than from the order's placement. One default instant, so a test that cares
  // about the window states its own; a test that wants a position with no stated open time deletes `opened`.
  const filled = positions.map(row => (row && row.opened === undefined
    ? { ...row, opened: { time_utc: "2026-10-05T05:05:00.000Z", time_server: "2026-10-05T07:05:00.000Z" } }
    : row));
  const record = {
    at_utc: new Date(NOW).toISOString(),
    tool: ORDER_TOOL_RELATIVE,
    action: "status",
    account: {
      login_masked: "***614",
      server: "FTMO-Server",
      balance: 9997.55,
      equity: 9997.55,
      positions_open: positions.length,
      orders_open: orders.length,
      ...account
    },
    ticket_filter: null,
    positions: filled,
    orders
  };
  return `STATUS ${positions.length} position(s), ${orders.length} pending order(s)\n${JSON.stringify(record)}\n`;
}

// What the tool prints when a ticket is left: the human line, then the record.
function sentStdout(over = {}) {
  const record = {
    at_utc: new Date(NOW).toISOString(),
    tool: ORDER_TOOL_RELATIVE,
    action: "open",
    plan: {
      action: "open",
      symbol: "BTCUSD",
      side: "buy",
      entry: "pending limit at --entry-price",
      entry_price: 84500,
      expire_minutes: 30,
      requested_lots: "symbol volume_min (the smallest size it accepts)"
    },
    entry_type: "pending limit",
    entry_price: 84500,
    request: { action: 5, symbol: "BTCUSD", volume: 0.01, type: 2, price: 84500, sl: 84300, tp: 85500, magic: ORDER_MAGIC },
    answer: {
      sent: true,
      retcode: 10009,
      retcode_name: "TRADE_RETCODE_DONE",
      done: true,
      deal: 278466200,
      order: 278466201,
      volume: 0.01,
      price: 84500,
      comment: "l2l-rule-btc",
      filling_mode: 1,
      request_id: null
    },
    answer_raw: { retcode: 10009 },
    attempts: 1,
    ...over
  };
  return `OPEN BTCUSD buy 0.01 lot pending limit at 84500 (minimum for this symbol: 0.01)\n${JSON.stringify(record)}\n`;
}

// What the tool prints when a working limit is taken out: the human line, then the record.
function cancelledStdout(row = {}) {
  const order = {
    ticket: 278466201,
    symbol: "BTCUSD",
    type: "ORDER_TYPE_BUY_LIMIT",
    side: "buy",
    volume: 0.01,
    price_open: 84500,
    stop_loss: 84300,
    take_profit: 85500,
    comment: "l2l-rule-btc",
    magic: ORDER_MAGIC,
    ...row
  };
  const record = {
    at_utc: new Date(NOW).toISOString(),
    tool: ORDER_TOOL_RELATIVE,
    action: "cancel",
    plan: { action: "cancel", ticket: order.ticket, trader_action: "TRADE_ACTION_REMOVE on a working pending order" },
    order,
    request: { action: 8, order: order.ticket, magic: ORDER_MAGIC },
    answer: {
      sent: true,
      retcode: 10009,
      retcode_name: "TRADE_RETCODE_DONE",
      done: true,
      deal: null,
      order: order.ticket,
      volume: null,
      price: null,
      comment: null,
      filling_mode: null,
      request_id: null
    },
    answer_raw: { retcode: 10009 },
    attempts: 1
  };
  return `CANCEL ${order.symbol} ${order.side} ${order.volume} lot pending entry at ${order.price_open} (ticket ${order.ticket})\n${JSON.stringify(record)}\n`;
}

// What the tool prints when a position is closed at the market: the human line, then the record. The shape is
// `close_order`'s own - the position it reached, the deal request and the answer - so a test reads the loop's
// send exactly the way the terminal's answer arrives.
function closedStdout(row = {}) {
  const position = {
    ticket: 278466300,
    symbol: "BTCUSD",
    side: "buy",
    volume: 0.01,
    price_open: 84500,
    profit: 0.4,
    swap: 0,
    ...row
  };
  const record = {
    at_utc: new Date(NOW).toISOString(),
    tool: ORDER_TOOL_RELATIVE,
    action: "close",
    plan: { action: "close", ticket: position.ticket, requested_lots: "the position's whole volume", magic: ORDER_MAGIC },
    position,
    partial: false,
    request: { action: 1, symbol: position.symbol, volume: position.volume, position: position.ticket },
    answer: {
      sent: true,
      retcode: 10009,
      retcode_name: "TRADE_RETCODE_DONE",
      done: true,
      order: position.ticket,
      volume: position.volume,
      price: 84700,
      comment: "l2l-rule-btc",
      request_id: null
    },
    answer_raw: { retcode: 10009 },
    attempts: 1
  };
  return `CLOSE ${position.symbol} ${position.side} ${position.volume} lot at the market (ticket ${position.ticket})\n${JSON.stringify(record)}\n`;
}

// What the tool prints when a position's levels are moved: the human lines, then the record `modify_order` writes -
// the position it reached, the `SLTP` request and the answer - so the loop's third kind of send is read here the way
// the terminal's own answer arrives rather than the way the source appears to say.
function modifiedStdout(row = {}) {
  const position = {
    ticket: 278466201,
    symbol: "BTCUSD",
    side: "buy",
    volume: 0.01,
    price_open: 84500,
    stop_loss: 84300,
    take_profit: 85500,
    profit: 1.2,
    swap: 0,
    ...row
  };
  const record = {
    at_utc: new Date(NOW).toISOString(),
    tool: ORDER_TOOL_RELATIVE,
    action: "modify",
    plan: {
      action: "modify",
      ticket: position.ticket,
      stop_loss: 84500,
      take_profit: "the position's own target, carried through unchanged",
      trader_action: "TRADE_ACTION_SLTP on an open position",
      comment: "l2l-rule-btc",
      magic: ORDER_MAGIC
    },
    position,
    reference_price: 84950,
    request: { action: 6, symbol: position.symbol, position: position.ticket, sl: 84500, tp: 85500, magic: ORDER_MAGIC },
    answer: {
      sent: true,
      retcode: 10009,
      retcode_name: "TRADE_RETCODE_DONE",
      done: true,
      deal: null,
      order: position.ticket,
      volume: null,
      price: null,
      comment: null,
      request_id: null
    },
    answer_raw: { retcode: 10009 },
    attempts: 1
  };
  return `MODIFY ${position.symbol} ${position.side} position ${position.ticket}: stop-loss ${position.stop_loss} -> 84500 (take-profit 85500)\n${JSON.stringify(record)}\n`;
}

// A stand-in for the Python tool: it answers the read-only `status` call and, when the run sends, the send
// itself. Nothing here touches MT5, a terminal or a broker.
function fakeSpawn({ status = {}, send = { exitCode: 0, stdout: sentStdout() }, fail = null } = {}) {
  const calls = [];
  const spawn = (command, args) => {
    calls.push({ command, args });
    if (fail) return { error: new Error(fail), status: null, stdout: "", stderr: "" };
    const action = args[1];
    if (action === "status") return { status: 0, stdout: statusStdout(status), stderr: "" };
    return { status: send.exitCode, stdout: send.stdout, stderr: send.stderr || "" };
  };
  spawn.calls = calls;
  return spawn;
}

test("the usage states the arming flag, the sources and the caps, and offers no way to size a trade", () => {
  assert.match(USAGE, /--confirm-live/);
  assert.match(USAGE, /--published <dir>/);
  assert.match(USAGE, /--expire-minutes <n>/);
  assert.match(USAGE, /carries no expiry/, "the usage states that the rule's entry has no expiry");
  assert.match(USAGE, /tmp\/live-trading-trader\.log/);
  assert.match(USAGE, /sends nothing/);
  assert.match(USAGE, /--close-ticket <n>/, "the one hand act this loop takes is stated");
  assert.match(USAGE, /Needs --once/, "and that it is a hand act rather than a cadence");
  assert.match(USAGE, /--close-requests <path>/, "the page's own close request is stated too");
  assert.match(USAGE, /twice the risk it was placed with/, "the first stop adjustment is stated as automatic rather than as a flag");
  assert.match(USAGE, /has the stop follow the market instead/, "and that from three times that risk the stop trails rather than sitting at the entry");
  assert.equal(/--lots|--max-lots/.test(USAGE), false, "the loop must not offer a size of its own");
  assert.equal(/--take-profit|--stop-loss|--breakeven/.test(USAGE), false, "a level this loop sets is the rule's own, not the caller's");
  assert.equal(/"--lots"|"--max-lots"/.test(runnerSource), false, "the loop must not pass a size to the tool");
});

test("a bad command line is a usage error, and a cadence that chases itself is refused", async () => {
  assert.throws(() => parseArgs(["--nope"]), UsageError);
  assert.throws(() => parseArgs(["--settle-seconds", "300"]), UsageError);
  assert.throws(() => parseArgs(["--once", "--loop"]), UsageError);
  assert.throws(() => parseArgs(["--max-open", "0"]), UsageError);
  assert.throws(() => parseArgs(["--expire-minutes", "0"]), UsageError);
  assert.throws(() => parseArgs(["--loop", "--close-ticket", "278466300"]), UsageError, "a hand act is one ticket rather than a cadence");
  assert.throws(() => parseArgs(["--once", "--close-ticket", "0"]), UsageError);
  assert.throws(() => parseArgs(["--once", "--close-ticket", "not-a-ticket"]), UsageError);
  assert.equal(parseArgs(["--once", "--close-ticket", "278466300"]).closeTicket, 278466300);
  assert.equal(parseArgs(["--once"]).closeTicket, null, "and without it a run judges as it always did");
  assert.equal(await main(["--nope"]), 2);
  assert.equal(await main(["--help"]), 0);
});

test("a Layer 1 call is a direction only while its own window is open", () => {
  const calls = callsFixture();
  const live = layer1Call(calls.agents[0], NOW);
  assert.equal(live.asset, "EUR");
  assert.equal(live.published, "BEARISH_LEAN");
  assert.equal(live.direction, "BEARISH_LEAN");
  assert.equal(live.live, true);
  assert.equal(live.expires_at, "2026-10-06T04:00:00.000Z");

  // A call whose window has closed is kept as what was published and refused as a direction.
  const closed = layer1Call(callsFixture({ btcEnds: "2026-10-05T04:00:00.000Z" }).agents[3], NOW);
  assert.equal(closed.published, "BULLISH_LEAN");
  assert.equal(closed.direction, null);
  assert.equal(closed.live, false);

  // An expired status is a refusal even with a window still in front of it.
  const expired = layer1Call(callsFixture({ status: "EXPIRED" }).agents[2], NOW);
  assert.equal(expired.direction, null);
  assert.equal(expired.status, "EXPIRED");

  // An agent the artifact says nothing about carries no direction at all.
  assert.equal(layer1Call({ agent: "SILVER" }, NOW).published, null);
  assert.equal(layer1Call(undefined, NOW).published, null);
});

test("the validity fields fall back the way the page's own reading falls back", () => {
  const agent = {
    agent: "NQ",
    calls: { "24h": { direction: "BULLISH", forecast_window_end: "2026-10-06T04:00:00.000Z", effective_status: "ACTIVE" } }
  };
  const validity = layer1Validity(agent);
  assert.equal(validity.forecast_window_end, "2026-10-06T04:00:00.000Z");
  assert.equal(validity.effective_status, "ACTIVE");
  assert.equal(layer1Call(agent, NOW).direction, "BULLISH");
  // The page reads the same fields, and the loop is held to that reading rather than to a second idea of it.
  assert.match(runnerSource, /agent\?\.priority_call\?\.direction \|\| agent\?\.calls\?\.\["24h"\]\?\.direction \|\| null/);
  assert.match(runnerSource, /validity\.forecast_window_end \|\| validity\.expires_at \|\| null/);
  assert.match(scriptSource, /agent\?\.priority_call\?\.direction \|\| getCall\(agent, "24h"\)\.direction \|\| null/);
  assert.match(scriptSource, /const expiresAt = validity\?\.forecast_window_end \|\| validity\?\.expires_at \|\| null/);
});

test("the calls are keyed by the dashboard's asset code", () => {
  const calls = readCalls(callsFixture(), NOW);
  assert.deepEqual(Object.keys(calls.directions), ["EUR", "GOLD", "NQ", "BTC"]);
  assert.equal(calls.directions.BTC, "BULLISH_LEAN");
  assert.equal(calls.directions.EUR, "BEARISH_LEAN");
  assert.equal(calls.generated_at_utc, "2026-10-04T20:05:41.007Z");
  assert.equal(readCalls({}, NOW).rows.length, 0);
});

test("the ladder is joined onto the feed the way the page joins it", () => {
  const joined = joinLevels(feedFixture(), levelsFixture());
  assert.equal(joined.instruments.length, 4);
  const bySymbol = {};
  joined.instruments.forEach(instrument => { bySymbol[instrument.symbol] = instrument; });
  assert.equal(bySymbol.BTCUSD.levels.length, 3);
  assert.deepEqual(bySymbol.EURUSD.levels, []);
  assert.equal(joined.levels_generated_at_utc, "2026-10-04T16:14:19Z");
  // A symbol the ladder says nothing about keeps no levels key at all, and a price that is not a number is
  // dropped - the same filter the page applies, and the rule's own reader then drops anything not positive.
  const unmarked = joinLevels({ instruments: [{ symbol: "GBPUSD" }] }, levelsFixture());
  assert.equal("levels" in unmarked.instruments[0], false);
  assert.deepEqual(levelsFor({ levels: [{ price: "not a price" }, { price: 1.5 }] }), [{ price: 1.5 }]);
  assert.deepEqual(levelsFor({}), []);
});

test("the tool's own record is read from its last JSON line, refusals included", () => {
  assert.equal(parseToolRecord('STATUS 0 position(s), 0 pending order(s)\n{"action":"status"}').action, "status");
  assert.equal(parseToolRecord('refused: something\n{"refused":true,"message":"no"}').refused, true);
  assert.equal(parseToolRecord("not json at all"), null);
  assert.equal(parseToolRecord(""), null);
  assert.equal(parseToolRecord(undefined), null);
});

test("a ticket carrying this lane's magic is what makes the account read back as busy", () => {
  const live = liveFromStatus({
    action: "status",
    account: { login_masked: "***614" },
    positions: [{ ticket: 1, symbol: "BTCUSD", magic: ORDER_MAGIC }],
    orders: [
      { ticket: 2, symbol: "EURUSD", magic: ORDER_MAGIC, type: "ORDER_TYPE_SELL_LIMIT" },
      { ticket: 3, symbol: "XAUUSD", magic: 1 }
    ]
  });
  assert.equal(live.ours.length, 2);
  assert.deepEqual(live.ours.map(row => row.symbol), ["BTCUSD", "EURUSD"]);
  assert.equal(live.positions.length, 1);
  assert.equal(live.orders.length, 2);
  assert.equal(liveFromStatus({ action: "open" }), null);
  assert.equal(liveFromStatus(null), null);
});

test("an unarmed run states the ticket it would place and sends nothing", () => {
  const dir = tempDir();
  writeFixtures(dir);
  const spawn = fakeSpawn();
  const { code, record } = runOnce(optionsFor(dir), { spawn, now: () => NOW });

  assert.equal(code, 0);
  assert.equal(record.status, "planned");
  assert.equal(record.armed, false);
  // One call to the tool: the read-only status. Nothing was sent, so nothing was spent.
  assert.equal(spawn.calls.length, 1);
  assert.equal(spawn.calls[0].args[1], "status");
  assert.equal(record.rule.confirmed, 1);
  assert.equal(record.rule.instruments, 4);
  assert.equal(record.rule.noLevels, 3);

  const row = record.rule.rows.find(entry => entry.symbol === "BTCUSD");
  assert.equal(row.asset, "BTC");
  assert.equal(row.stage, "confirmed");
  assert.equal(row.decision, "place");
  assert.equal(row.side, "long");
  assert.deepEqual([row.entry, row.stop, row.target], [84500, 84300, 85500]);
  assert.equal(row.r_multiple, 5);

  assert.equal(record.placements.length, 1);
  assert.equal(record.placements[0].planned, true);
  assert.equal(record.placements[0].sent, false);
  assert.equal(record.placements[0].comment, "l2l-rule-btc");
  assert.equal(record.state.written, false);
  assert.equal(fs.existsSync(path.join(dir, "trader-state.json")), false, "a plan-only run must not spend a signal");
  assert.equal(fs.existsSync(path.join(dir, "trader.lock")), false, "the lock is released");
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "trader.log"), "utf8").trim()).status, "planned");
});

test("an armed run places the ticket the rule states, at the instrument's own minimum", () => {
  const dir = tempDir();
  writeFixtures(dir);
  const spawn = fakeSpawn();
  const { code, record } = runOnce(optionsFor(dir, { confirmLive: true }), { spawn, now: () => NOW });

  assert.equal(code, 0);
  assert.equal(record.status, "placed");
  assert.equal(spawn.calls.length, 2, "the terminal is read once, then one ticket is sent");
  assert.equal(spawn.calls[0].args[1], "status", "the read-only read comes first");

  const args = spawn.calls[1].args;
  assert.equal(args[1], "open");
  assert.ok(args[0].endsWith("live-trading-order.py"), "the sender is the one file that may send");
  const flags = flagMap(args);
  assert.equal(flags["--symbol"], "BTCUSD");
  assert.equal(flags["--side"], "buy");
  assert.equal(flags["--entry-price"], "84500");
  assert.equal(flags["--stop-loss"], "84300");
  assert.equal(flags["--take-profit"], "85500");
  assert.equal(flags["--comment"], "l2l-rule-btc");
  assert.equal(flags["--confirm-live"], true);
  assert.equal("--expire-minutes" in flags, false, "the rule's entry carries no expiry: the review removes it instead");
  assert.equal("--lots" in flags, false, "the size is the tool's own default, the symbol minimum");
  assert.equal("--max-lots" in flags, false);

  assert.equal(record.placements[0].placed, true);
  assert.equal(record.placements[0].order_ticket, 278466201);
  assert.equal(record.placements[0].deal, 278466200);
  assert.equal(record.placements[0].retcode_name, "TRADE_RETCODE_DONE");
  assert.equal(record.placements[0].reason, null);
  assert.equal(record.terminal.account, "***614");

  const state = readState(path.join(dir, "trader-state.json"));
  assert.equal(state.placements.length, 1);
  assert.equal(state.placements[0].placed, true);
  assert.equal(state.placements[0].signal_time_utc, "2026-10-04T15:10:00Z");
  assert.equal(state.placements[0].order_ticket, 278466201);
  assert.equal(record.state.held, 1);
});

// A crossing is spent once: the M5 bar that produced a ticket never produces a second trade. What the pair still
// holds while that trade is standing is the level it was triggered at, and the user corrected that on 2026-10-05:
// the limit goes back at that same level rather than waiting for a line a fresh candle crossed.
test("a spent signal bar is not a second trade, and the pair's own trade is what holds its level", () => {
  const dir = tempDir();
  writeFixtures(dir);
  const options = optionsFor(dir, { confirmLive: true });
  const first = runOnce(options, { spawn: fakeSpawn(), now: () => NOW });
  assert.equal(first.record.status, "placed");
  const statePath = path.join(dir, "trader-state.json");
  assert.equal(readState(statePath).placements.length, 1);

  // The ticket is working in the account, so nothing is placed and nothing is spent: the live read, not the state
  // file, is what holds the pair.
  const heldSpawn = fakeSpawn({
    status: { orders: [{ ticket: 278466201, symbol: "BTCUSD", type: "ORDER_TYPE_BUY_LIMIT", magic: ORDER_MAGIC, price_open: 84500 }] }
  });
  const held = runOnce(options, { spawn: heldSpawn, now: () => NOW });
  assert.equal(held.code, 0);
  assert.equal(held.record.status, "nothing_to_place");
  assert.equal(heldSpawn.calls.length, 1, "the terminal is read and nothing is sent");
  const heldRow = held.record.rule.rows.find(entry => entry.symbol === "BTCUSD");
  assert.equal(heldRow.decision, "skip");
  assert.equal(heldRow.reentry, true, "the pair's own trade is what is judged, not the candles");
  assert.equal(heldRow.trade.trigger_level, 84500);
  assert.equal(heldRow.trade.ended, false);
  assert.match(heldRow.reason, /already carries a ticket from this loop/);
  assert.equal(held.record.rule.taken_today, 1);
  assert.equal(readState(statePath).placements.length, 1);

  // The market has taken the ticket out, and the call and the target both still stand: the trade is still the
  // pair's own, so the limit goes back at the level it was triggered at - a re-entry, which the day's count of
  // trades does not count against.
  const againSpawn = fakeSpawn();
  const again = runOnce(options, { spawn: againSpawn, now: () => NOW });
  assert.equal(again.code, 0);
  assert.equal(again.record.status, "placed");
  assert.equal(againSpawn.calls.length, 2, "the terminal is read, then the same level is put back");
  const flags = flagMap(againSpawn.calls[1].args);
  assert.equal(flags["--symbol"], "BTCUSD");
  assert.equal(flags["--entry-price"], "84500", "the level it was triggered at, not a line a fresh candle crossed");
  assert.equal(flags["--stop-loss"], "84300");
  assert.equal(flags["--take-profit"], "85500");
  assert.equal(again.record.placements[0].reentry, true);
  assert.equal(
    again.record.placements[0].last_exit_utc,
    null,
    "a level that never left states no exit on the placement rather than leaving the field out"
  );
  assert.equal(
    again.record.placements[0].crossing,
    null,
    "and asks the candles nothing, because the trade is still the pair's own"
  );
  assert.equal(again.record.rule.taken_today, 1, "a re-entry is not a trade the day opened");
  assert.equal(
    again.record.rule.reentries_today,
    0,
    "the day as the run decided it: both counts are read before this run's own ticket lands"
  );
  const state = readState(statePath);
  assert.equal(state.placements.length, 2);
  assert.equal(state.placements[1].reentry, true);
  assert.equal(state.placements[1].signal_time_utc, "2026-10-04T15:10:00Z", "the trade's own signal bar, not a new one");
});

// The user's correction of 2026-10-05, stated as the cases it turns on: the level a trade was triggered at stays
// its entry while the call stands and its target has not been taken, and the two things that end it take the level
// out of the market - the call changing, and the account's own record of the target being taken.
// `closedAtItsTarget` is the reading the second of those rests on.
test("how a closed trade ended is read from the two prices that were placed with it", () => {
  // Today's two NQ trades exactly as data/live-trading.json carries them: the first closed at its target, the
  // second at its stop, and each exit sits a fraction of a point either side of the price it reached.
  assert.equal(closedAtItsTarget({ price_close: 30807.93, stop_loss: 30768.13, take_profit: 30807.01 }), true);
  assert.equal(closedAtItsTarget({ price_close: 30720.13, stop_loss: 30719.65, take_profit: 31049.43 }), false);
  // A record that does not say - neither price placed, a hand close, or nothing at all - ends nothing.
  assert.equal(closedAtItsTarget({ price_close: 85000, stop_loss: null, take_profit: null }), false);
  assert.equal(closedAtItsTarget({ price_close: null, stop_loss: 84300, take_profit: 85500 }), false);
  assert.equal(closedAtItsTarget(null), false);
});

test("a pair's trade is the newest ticket this loop placed on it", () => {
  const joined = joinLevels(feedFixture(), levelsFixture());
  const cycles = tradeCycles({
    state: {
      placements: [
        { symbol: "BTCUSD", asset: "BTC", side: "long", level: 83500, placed: true, placed_at_utc: "2026-10-05T04:00:00.000Z" },
        { symbol: "BTCUSD", asset: "BTC", side: "long", level: 84500, placed: true, placed_at_utc: "2026-10-05T05:00:00.000Z" },
        { symbol: "EURUSD", asset: "EUR", side: "short", level: 1.1, placed: false, placed_at_utc: null }
      ]
    },
    directions: { BTC: "BULLISH_LEAN", EUR: "BEARISH_LEAN" },
    joined,
    closedTrades: [],
    nowMs: NOW
  });

  assert.deepEqual(Array.from(cycles.keys()), ["BTCUSD"], "a ticket that was never placed is not a trade");
  const cycle = cycles.get("BTCUSD");
  assert.equal(cycle.trigger_level, 84500, "the newest level this loop placed at");
  assert.equal(cycle.target, 85500);
  assert.equal(cycle.ended, false);
  assert.equal(cycle.resting, true, "84500 sits under the market the feed reports");
  assert.equal(cycle.ticket.entry, 84500);
  assert.equal(cycle.ticket.stop, 84300);
});

test("the level a trade was triggered at stays the entry, whether or not a fresh candle crossed one", () => {
  const dir = tempDir();
  // Both closes are already above the trade's level, so no candle has crossed anything: the module reads the pair
  // as `waiting`, and the trade's own level is still what the loop leaves a limit at.
  writeFixtures(dir, { feed: feedFixture({ close: 84700, previousClose: 84600 }) });
  stateWithPlacement(dir);
  const spawn = fakeSpawn();
  const { code, record } = runOnce(optionsFor(dir, { confirmLive: true }), { spawn, now: () => NOW });

  assert.equal(code, 0);
  assert.equal(record.status, "placed");
  assert.equal(spawn.calls.length, 2, "the terminal is read, then the limit goes back at the level");
  const flags = flagMap(spawn.calls[1].args);
  assert.equal(flags["--symbol"], "BTCUSD");
  assert.equal(flags["--side"], "buy");
  assert.equal(flags["--entry-price"], "84500", "the level it was triggered at");
  assert.equal(flags["--stop-loss"], "84300");
  assert.equal(flags["--take-profit"], "85500", "the next marked line past that level");

  const row = record.rule.rows.find(entry => entry.symbol === "BTCUSD");
  assert.equal(row.stage, "waiting", "the module's own reading is still stated beside the decision");
  assert.equal(row.reentry, true);
  assert.equal(row.decision, "place");
  assert.equal(row.entry, 84500);
  assert.equal(row.trade.trigger_level, 84500);
  assert.equal(row.trade.ended, false);
  assert.equal(record.placements[0].reentry, true);
  assert.equal(record.rule.taken_today, 1, "the day's one trade, not two");
  assert.equal(record.trades.rows[0].trigger_level, 84500);
});

test("a trade whose target the account has already taken is over, and its level is not re-entered", () => {
  const dir = tempDir();
  writeFixtures(dir, { feed: feedFixture({ close: 84700, previousClose: 84600, closedTrades: [closedTrade()] }) });
  stateWithPlacement(dir);
  const spawn = fakeSpawn();
  const { code, record } = runOnce(optionsFor(dir, { confirmLive: true }), { spawn, now: () => NOW });

  assert.equal(code, 0);
  assert.equal(record.status, "nothing_to_place");
  assert.equal(spawn.calls.length, 1, "nothing was sent");
  const row = record.rule.rows.find(entry => entry.symbol === "BTCUSD");
  assert.equal(row.decision, "none");
  assert.equal(row.trade.ended, true);
  assert.equal(row.trade.ended_by, "target-fill");
  assert.match(row.trade.reason, /has taken its target/);
  assert.match(row.trade.reason, /closing at 85510/);
});

test("a trade a person closed away from its stop and its target is over, and the loop does not reopen it", () => {
  const dir = tempDir();
  // The exit sits nearer neither the 84300 stop nor the 85500 target: nothing the market did ended this trade, a
  // person did. A stop-out is the rule's own re-arm (the next test), but a hand close is not a ticket this loop
  // puts back, so the level waits for a fresh crossing instead of reopening the trade someone chose to end.
  writeFixtures(dir, {
    feed: feedFixture({ close: 84700, previousClose: 84600, closedTrades: [closedTrade({ price_close: 84900 })] })
  });
  stateWithPlacement(dir);
  const spawn = fakeSpawn();
  const { code, record } = runOnce(optionsFor(dir, { confirmLive: true }), { spawn, now: () => NOW });

  assert.equal(code, 0);
  assert.equal(record.status, "nothing_to_place");
  assert.equal(spawn.calls.length, 1, "nothing was put back");
  const row = record.rule.rows.find(entry => entry.symbol === "BTCUSD");
  assert.equal(row.reentry, undefined, "the trade is ended rather than re-entered");
  assert.equal(row.trade.ended, true);
  assert.equal(row.trade.ended_by, "hand-close");
  assert.match(row.trade.reason, /taken out by hand/);
});

test("a trade the market stopped out is still the level's own, and it is put back", () => {
  const dir = tempDir();
  // The exit sits at the stop, which is the ending the user kept alive: the level stays active and the same ticket
  // goes back at the level it was triggered on. Nothing here changes for a stop-out.
  writeFixtures(dir, {
    feed: feedFixture({ close: 84700, previousClose: 84600, closedTrades: [closedTrade({ price_close: 84320 })] })
  });
  stateWithPlacement(dir);
  const spawn = fakeSpawn();
  const { code, record } = runOnce(optionsFor(dir, { confirmLive: true }), { spawn, now: () => NOW });

  assert.equal(code, 0);
  assert.equal(record.status, "placed");
  const row = record.rule.rows.find(entry => entry.symbol === "BTCUSD");
  assert.equal(row.trade.ended, false);
  assert.equal(row.reentry, true);
  assert.equal(row.decision, "place");
});

test("a close this lane wrote down by hand ends the trade even when the account's own record is out of the window", () => {
  const dir = tempDir();
  writeFixtures(dir, { feed: feedFixture({ close: 84700, previousClose: 84600 }) });
  stateWithPlacement(dir);
  // The close landed in an earlier run and is in this lane's state: the account's history no longer carries it,
  // and the loop still knows the ticket was taken out by a person rather than by its stop.
  const statePath = path.join(dir, "trader-state.json");
  const state = JSON.parse(fs.readFileSync(statePath, "utf8"));
  state.closes = [
    {
      ticket: 278466300,
      symbol: "BTCUSD",
      action: "close",
      done: true,
      done_at_utc: "2026-10-05T05:30:00.000Z",
      comment: "l2l-rule-asked"
    }
  ];
  fs.writeFileSync(statePath, `${JSON.stringify(state, null, 2)}\n`, "utf8");
  const spawn = fakeSpawn();
  const { record } = runOnce(optionsFor(dir, { confirmLive: true }), { spawn, now: () => NOW });

  const row = record.rule.rows.find(entry => entry.symbol === "BTCUSD");
  assert.equal(row.trade.ended, true);
  assert.equal(row.trade.ended_by, "hand-close");
  assert.equal(record.status, "nothing_to_place");
});

test("a trade whose call has changed is over, and its level is not re-entered", () => {
  const dir = tempDir();
  writeFixtures(dir, {
    calls: callsFixture({ btcDirection: "BEARISH_LEAN" }),
    feed: feedFixture({ close: 84600, previousClose: 84400 })
  });
  stateWithPlacement(dir);
  const spawn = fakeSpawn();
  const { code, record } = runOnce(optionsFor(dir, { confirmLive: true }), { spawn, now: () => NOW });

  assert.equal(code, 0);
  assert.equal(spawn.calls.length, 1, "nothing was sent");
  const row = record.rule.rows.find(entry => entry.symbol === "BTCUSD");
  assert.equal(row.reentry, undefined, "no trade of this pair's own is standing");
  assert.equal(row.trade.ended, true);
  assert.equal(row.trade.ended_by, "call");
  assert.match(row.trade.reason, /call this trade was left for has ended/);
});

// The endings the user has stated, in his own words. On 2026-10-05: "the levels are permanent, they are activated
// when a deviation happens on the 5m in line with the Layer 1 call. They stay active even if a SL is hit, they
// ractivate when a 5m candle deviates again they are only deactivated if the TP is hit or the daily call direction
// changes." On 2026-10-06 he restated the same lifetime: "just when the conditions are set for an entry you set
// the limit and wait for it to be hit or invalidated either by price hitting the TP without it touching the limit
// or if the directioncal call changed during the day, if it did then exit the position." The tests below pin the
// three endings that leaves: the call changing or turning, the account's own record of the target being taken, and
// a market that has reached the target while the entry is still only a working limit - the move the level was left
// for has happened without it. What is still not an ending is a stop-out or a *marked line* being passed on its
// own: the level is permanent and the same one is re-entered while its call stands.
test("a market that has reached the trade's target while the entry is still only a limit ends its turn", () => {
  const dir = tempDir();
  // The newest BTC close is 85700, at and past the 85500 line the trade is aiming at, and the entry never filled:
  // the deviation this level waits on has already happened without it, so the level's turn is over and nothing is
  // put back at 84500. The reading is the price the target sits at, taken from the quote and the bars since the
  // ticket was left - not a candle's close read as a line, which is the reading the 2026-10-05 ruling removed.
  writeFixtures(dir, { feed: feedFixture({ close: 85700, previousClose: 85600 }) });
  stateWithPlacement(dir);
  const spawn = fakeSpawn();
  const { code, record } = runOnce(optionsFor(dir, { confirmLive: true }), { spawn, now: () => NOW });

  assert.equal(code, 0);
  assert.equal(record.status, "nothing_to_place");
  assert.equal(spawn.calls.length, 1, "nothing was sent");
  const row = record.rule.rows.find(entry => entry.symbol === "BTCUSD");
  assert.equal(row.reentry, undefined, "no trade of this pair's own is standing");
  assert.equal(row.trade.ended, true);
  assert.equal(row.trade.ended_by, "target-touched");
  assert.equal(row.trade.target_reached, true);
  assert.match(row.trade.reason, /target reached without its entry filling/);
});

test("a working limit whose target the market has reached comes out, read from the order's own take-profit", () => {
  const dir = tempDir();
  // The same reading on the account's own row, with no state file at all: the take-profit the terminal was given
  // when the ticket was left is the price the review reads, so a ticket this loop placed days ago - outside what
  // the state file still holds - is judged on the account's own numbers rather than on a recomputed ladder.
  writeFixtures(dir, { feed: feedFixture({ close: 85700, previousClose: 85600 }) });
  const spawn = fakeSpawn({
    status: {
      orders: [{
        ticket: 278466201,
        symbol: "BTCUSD",
        type: "ORDER_TYPE_BUY_LIMIT",
        side: "buy",
        magic: ORDER_MAGIC,
        price_open: 84500,
        stop_loss: 84300,
        take_profit: 85500
      }]
    },
    send: { exitCode: 0, stdout: cancelledStdout() }
  });
  const { code, record } = runOnce(optionsFor(dir, { confirmLive: true }), { spawn, now: () => NOW });

  assert.equal(code, 0);
  assert.equal(record.status, "cancelled");
  assert.deepEqual(spawn.calls.map(call => call.args[1]), ["status", "cancel", "status"], "read, remove, reconcile");
  const row = record.pendings.rows[0];
  assert.equal(row.decision, "cancel");
  assert.equal(row.target_reached, true);
  assert.equal(row.target_line, 85500);
  assert.match(row.reason, /has been reached without the entry filling/);
  assert.equal(record.pendings.cancellations[0].cancelled, true);
  assert.equal(record.rule.open_tickets, 0, "the ticket that came out is not counted as working");
});

test("the target reading is the quote and the bars the snapshot carries since the ticket was left", () => {
  const instrument = {
    quote: { bid: 100, ask: 100.5 },
    m5: {
      bars: [
        { time_utc: "2026-10-05T04:00:00Z", high: 120, low: 90 },
        { time_utc: "2026-10-05T06:00:00Z", high: 105, low: 99 }
      ]
    }
  };
  // A touch between two runs: the quote is back under the target, and the bar the ticket was left before reached it.
  assert.equal(marketHasReached("long", 110, instrument, Date.parse("2026-10-05T03:00:00Z")), true);
  // The same ticket left after that bar: only the newest bar counts, and its high is under the target.
  assert.equal(marketHasReached("long", 110, instrument, Date.parse("2026-10-05T05:00:00Z")), false);
  // A touch exactly at the price is a touch: that is what a take-profit is.
  assert.equal(marketHasReached("long", 105, instrument, Date.parse("2026-10-05T05:00:00Z")), true);
  // A short's target is reached at the low, and the quote is read before the bars.
  assert.equal(marketHasReached("short", 100.5, instrument, Date.parse("2026-10-05T03:00:00Z")), true);
  assert.equal(marketHasReached("short", 101, instrument, null), true, "the ask at 100.5 is already through 101");
  assert.equal(marketHasReached("short", 95, instrument, Date.parse("2026-10-05T03:00:00Z")), true, "the 04:00 bar's low of 90 is through 95");
  // A window that cannot be dated reads no bars at all: the bar list reaches back over two days of prices, and
  // every one of them may have been printed before the thing this run is measuring even existed. The quote is a
  // reading of this instant and is always inside the window; the bars are not, so they are not read.
  assert.equal(marketHasReached("short", 85, instrument, null), false, "an undated window is the quote and nothing else");
  assert.equal(marketHasReached("long", 110, instrument, null), false);
  // A bar whose own time cannot be read is not evidence either, for the same reason.
  const undated = { quote: {}, m5: { bars: [{ high: 200, low: 90 }] } };
  assert.equal(marketHasReached("long", 110, undated, Date.parse("2026-10-04T00:00:00Z")), null);
  // Nothing readable is not a reading that ends anything.
  assert.equal(marketHasReached("long", 110, { quote: {}, m5: { bars: [] } }, null), null);
  assert.equal(marketHasReached("long", null, instrument, null), null);
  assert.equal(marketHasReached("long", 110, null, null), null);
});


test("the trade's level is not left when the market is on the far side of it", () => {

  const dir = tempDir();
  // The market has fallen through the level: a buy limit at 84500 would be a buy now, so nothing is sent and the
  // pair waits for the price to trade back to it.
  writeFixtures(dir, { feed: feedFixture({ close: 84000, previousClose: 83900 }) });
  stateWithPlacement(dir);
  const spawn = fakeSpawn();
  const { code, record } = runOnce(optionsFor(dir, { confirmLive: true }), { spawn, now: () => NOW });

  assert.equal(code, 0);
  assert.equal(record.status, "nothing_to_place");
  assert.equal(spawn.calls.length, 1, "a limit that cannot rest where the market is, is not sent");
  const row = record.rule.rows.find(entry => entry.symbol === "BTCUSD");
  assert.equal(row.reentry, true);
  assert.equal(row.decision, "skip");
  assert.equal(row.trade.resting, false);
  assert.equal(row.trade.market, 84000);
  assert.match(row.reason, /far side of the market \(84000\)/);
});

test("a working limit comes out when the account's own record says its trade took the target", () => {
  const dir = tempDir();
  writeFixtures(dir, { feed: feedFixture({ close: 84700, previousClose: 84600, closedTrades: [closedTrade()] }) });
  stateWithPlacement(dir);
  const spawn = fakeSpawn({
    status: { orders: [{ ticket: 278466201, symbol: "BTCUSD", type: "ORDER_TYPE_BUY_LIMIT", magic: ORDER_MAGIC, price_open: 84500 }] },
    send: { exitCode: 0, stdout: cancelledStdout() }
  });
  const { code, record } = runOnce(optionsFor(dir, { confirmLive: true }), { spawn, now: () => NOW });

  assert.equal(code, 0);
  assert.equal(record.status, "cancelled");
  // The account is read, the limit comes out, and the account is read again to reconcile that removal against
  // it: the reconciliation is what makes a fill the removal lost the race to a fact rather than a guess.
  assert.deepEqual(spawn.calls.map(call => call.args[1]), ["status", "cancel", "status"], "read, remove, reconcile");
  const row = record.pendings.rows[0];
  assert.equal(row.decision, "cancel");
  assert.equal(row.target_line, 85500);
  assert.match(row.reason, /has taken its target/);
  assert.equal(record.pendings.cancellations[0].cancelled, true);
});

test("a ticket already working on a pair stops a second one, read live rather than from the snapshot", () => {
  const dir = tempDir();
  writeFixtures(dir);
  const spawn = fakeSpawn({
    status: { orders: [{ ticket: 278466201, symbol: "BTCUSD", type: "ORDER_TYPE_BUY_LIMIT", magic: ORDER_MAGIC, price_open: 84500 }] }
  });
  const { code, record } = runOnce(optionsFor(dir, { confirmLive: true }), { spawn, now: () => NOW });

  assert.equal(code, 0);
  assert.equal(record.status, "nothing_to_place");
  assert.equal(spawn.calls.length, 1);
  assert.equal(record.terminal.orders_open, 1);
  assert.equal(record.terminal.ours, 1);
  const row = record.rule.rows.find(entry => entry.symbol === "BTCUSD");
  assert.equal(row.decision, "skip");
  assert.match(row.reason, /already carries a ticket from this loop/);
});

// A working limit is still working only because price has not come back to it, and the level it sits at is
// permanent: the user's ruling leaves exactly one thing that takes it out of the market, the call it was left for
// changing or ending. That is judged from the artifact the rule itself reads and ends with the loop taking its own
// ticket back out through the tool's cancel; a candle closing past a line on the far side of the limit is not a
// reason, which is the test below it.
test("a working limit is taken back out when the call it was left for has ended", () => {
  const dir = tempDir();
  // BTC's call has flipped: the buy limit waits on a direction that is not standing any more.
  writeFixtures(dir, { calls: callsFixture({ btcDirection: "BEARISH_LEAN" }) });
  const spawn = fakeSpawn({
    status: { orders: [{ ticket: 278466201, symbol: "BTCUSD", type: "ORDER_TYPE_BUY_LIMIT", magic: ORDER_MAGIC, price_open: 84500 }] },
    send: { exitCode: 0, stdout: cancelledStdout() }
  });
  const { code, record } = runOnce(optionsFor(dir, { confirmLive: true }), { spawn, now: () => NOW });

  assert.equal(code, 0);
  assert.equal(record.status, "cancelled");
  assert.deepEqual(spawn.calls.map(call => call.args[1]), ["status", "cancel", "status"], "read, remove, reconcile");
  assert.ok(spawn.calls[1].args[0].endsWith("live-trading-order.py"), "the removal goes through the one file that may send");
  const flags = flagMap(spawn.calls[1].args);
  assert.equal(flags["--ticket"], "278466201");
  assert.equal(flags["--comment"], "l2l-rule-btc");
  assert.equal(flags["--confirm-live"], true);

  assert.equal(record.pendings.reviewed, 1);
  assert.equal(record.pendings.rows[0].decision, "cancel");
  assert.match(record.pendings.rows[0].reason, /call this entry was left for has ended/);
  assert.equal(record.pendings.cancellations[0].cancelled, true);
  assert.equal(record.pendings.cancellations[0].retcode_name, "TRADE_RETCODE_DONE");

  // A removal is written down as its own kind of event, beside the placements, so the next reader can tell
  // the two apart.
  const state = readState(path.join(dir, "trader-state.json"));
  assert.equal(state.placements.length, 0);
  assert.equal(state.cancellations.length, 1);
  assert.equal(state.cancellations[0].ticket, 278466201);
  assert.match(state.cancellations[0].reason, /has ended/);
  assert.equal(record.state.cancellations_held, 1);
});

test("a working limit is kept when a marked line further out has been passed", () => {
  const dir = tempDir();
  // A sell limit left above the market, with the market then closing below a line on the far side of it. That
  // used to read as "the deviation is behind the market now" and take the limit out; the user ruled on 2026-10-05
  // that the levels are permanent, so a candle's close on its own decides nothing and the limit stays where it is.
  // The reading that does end a limit of this kind is the price the order's own take-profit sits at being reached,
  // and this account's row states no take-profit at all - so there is nothing here for that reading to read.
  writeFixtures(dir, { calls: callsFixture({ btcDirection: "BEARISH_LEAN" }), feed: feedFixture({ close: 83400 }) });
  const spawn = fakeSpawn({
    status: { orders: [{ ticket: 278466202, symbol: "BTCUSD", type: "ORDER_TYPE_SELL_LIMIT", magic: ORDER_MAGIC, price_open: 85500 }] }
  });
  const { code, record } = runOnce(optionsFor(dir, { confirmLive: true }), { spawn, now: () => NOW });

  assert.equal(code, 0);
  assert.equal(record.status, "nothing_to_place");
  assert.equal(spawn.calls.length, 1, "the terminal is read and nothing is sent");
  const row = record.pendings.rows[0];
  assert.equal(row.side, "short");
  assert.equal(row.ticket, 278466202);
  assert.equal(row.decision, "keep");
  assert.match(row.reason, /still standing/);
  assert.equal(row.passed_line, undefined, "no candle reading is left in the review");
  assert.equal(record.pendings.cancellations.length, 0);
});

test("a working limit whose call still stands and whose lines are all in front of it is left where it is", () => {
  const dir = tempDir();
  writeFixtures(dir);
  const spawn = fakeSpawn({
    status: { orders: [{ ticket: 278466201, symbol: "BTCUSD", type: "ORDER_TYPE_BUY_LIMIT", magic: ORDER_MAGIC, price_open: 84500 }] }
  });
  const { code, record } = runOnce(optionsFor(dir, { confirmLive: true }), { spawn, now: () => NOW });

  assert.equal(code, 0);
  assert.equal(record.status, "nothing_to_place");
  assert.equal(spawn.calls.length, 1, "a limit still waiting on a live call is not touched");
  assert.equal(record.pendings.reviewed, 1);
  assert.equal(record.pendings.rows[0].decision, "keep");
  assert.equal(record.pendings.cancellations.length, 0);
  assert.match(record.pendings.rows[0].reason, /still standing/);
  assert.equal(fs.existsSync(path.join(dir, "trader-state.json")), false, "nothing was done, so nothing is written");
  const row = record.rule.rows.find(entry => entry.symbol === "BTCUSD");
  assert.match(row.reason, /already carries a ticket from this loop/);
});

test("a limit removed in a run frees its slot in that same run", () => {
  const dir = tempDir();
  const levels = levelsFixture();
  // GOLD is confirmed in this reading, and the BTC limit whose call has flipped is what comes out: the review runs
  // before the day's decisions, so the pair the limit was holding is judged on the account as it stands after the
  // removal - with the slot free in the same run rather than a bar later.
  levels.instruments[1].levels = [
    // Provenance on the generated line, as the published file carries it, so the coverage plan can measure a step and
    // extend this two-line ladder: a ladder it cannot measure is one the run will not trade.
    { price: 4105.0, role: "derived", anchor_high: 4105.0, anchor_low: 4099.5, spacing_price: 5.5 },
    { price: 4099.5, role: "seed" }
  ];
  writeFixtures(dir, { calls: callsFixture({ btcDirection: "BEARISH_LEAN" }), levels });
  const spawn = fakeSpawn({
    status: { orders: [{ ticket: 278466201, symbol: "BTCUSD", type: "ORDER_TYPE_BUY_LIMIT", magic: ORDER_MAGIC, price_open: 84500 }] },
    send: { exitCode: 0, stdout: cancelledStdout() }
  });
  const { code, record } = runOnce(optionsFor(dir, { confirmLive: true }), { spawn, now: () => NOW });

  assert.equal(code, 0);
  assert.equal(record.status, "placed");
  assert.deepEqual(spawn.calls.map(call => call.args[1]), ["status", "cancel", "status", "open"], "read, remove, reconcile, then place");
  assert.equal(record.rule.open_tickets, 0, "the ticket that was removed is not counted as working");
  assert.equal(record.placements.length, 1);
  assert.equal(record.placements[0].symbol, "XAUUSD");
  assert.equal(record.placements[0].entry, 4099.5);
  const openFlags = flagMap(spawn.calls[3].args);
  assert.equal(openFlags["--symbol"], "XAUUSD");
  assert.equal(openFlags["--side"], "buy");
  assert.equal("--expire-minutes" in openFlags, false, "the entry the loop leaves carries no expiry");
  assert.equal(readState(path.join(dir, "trader-state.json")).cancellations.length, 1);
});

test("an explicit --expire-minutes is the only way a placed limit gets one", () => {
  const dir = tempDir();
  writeFixtures(dir);
  const spawn = fakeSpawn();
  const { record } = runOnce(optionsFor(dir, { confirmLive: true, expireMinutes: 30 }), { spawn, now: () => NOW });

  assert.equal(record.status, "placed");
  assert.equal(flagMap(spawn.calls[1].args)["--expire-minutes"], "30");
  assert.equal(record.placements[0].expire_minutes, 30);
});

test("a removal that was sent and did not land fails the run rather than passing quietly", () => {
  const dir = tempDir();
  writeFixtures(dir, { calls: callsFixture({ btcDirection: "BEARISH_LEAN" }) });
  const refusedByBroker = JSON.stringify({
    at_utc: new Date(NOW).toISOString(),
    tool: ORDER_TOOL_RELATIVE,
    action: "cancel",
    plan: { action: "cancel", ticket: 278466201 },
    request: { action: 8, order: 278466201 },
    answer: { sent: true, retcode: 10027, retcode_name: "TRADE_RETCODE_DISABLE_TRADE", done: false },
    attempts: 1
  });
  const spawn = fakeSpawn({
    status: { orders: [{ ticket: 278466201, symbol: "BTCUSD", type: "ORDER_TYPE_BUY_LIMIT", magic: ORDER_MAGIC, price_open: 84500 }] },
    send: { exitCode: 4, stdout: `CANCEL BTCUSD buy pending entry at 84500 (ticket 278466201)\n${refusedByBroker}\n` }
  });
  const { code, record } = runOnce(optionsFor(dir, { confirmLive: true }), { spawn, now: () => NOW });

  assert.equal(code, 1);
  assert.equal(record.status, "send_failed");
  assert.equal(record.pendings.cancellations[0].cancelled, false);
  assert.equal(record.pendings.cancellations[0].retcode_name, "TRADE_RETCODE_DISABLE_TRADE");
  assert.match(record.reason, /removal\(s\) did not land/);
});

test("an unarmed run states the removal it would send, sends nothing and writes nothing", () => {
  const dir = tempDir();
  writeFixtures(dir, { calls: callsFixture({ btcDirection: "BEARISH_LEAN" }) });
  const spawn = fakeSpawn({
    status: { orders: [{ ticket: 278466201, symbol: "BTCUSD", type: "ORDER_TYPE_BUY_LIMIT", magic: ORDER_MAGIC, price_open: 84500 }] }
  });
  const { record } = runOnce(optionsFor(dir), { spawn, now: () => NOW });

  assert.equal(record.status, "planned");
  assert.equal(spawn.calls.length, 1, "only the read-only status was called");
  assert.equal(record.pendings.rows[0].decision, "cancel");
  assert.equal(record.pendings.cancellations[0].planned, true);
  assert.equal(record.pendings.cancellations[0].sent, false);
  assert.equal(record.pendings.cancellations[0].cancelled, false);
  assert.equal(record.state.written, false);
  assert.equal(fs.existsSync(path.join(dir, "trader-state.json")), false, "looking must not leave a mark either");
});

test("a position whose call has turned is exited, and one whose call still stands is left alone", () => {
  const rows = reviewPositions({
    live: {
      positions: [
        { ticket: 11, symbol: "BTCUSD", side: "buy", magic: ORDER_MAGIC, volume: 0.01, price_open: 84500, profit: 0.4 },
        { ticket: 12, symbol: "EURUSD", side: "sell", magic: ORDER_MAGIC, volume: 0.01, price_open: 1.1 },
        { ticket: 13, symbol: "US100.cash", side: "sell", magic: 1, volume: 0.01, price_open: 31000 },
        { ticket: 14, symbol: "GBPUSD", side: "buy", magic: ORDER_MAGIC, volume: 0.01, price_open: 1.2 }
      ]
    },
    joined: joinLevels(feedFixture(), levelsFixture()),
    calls: readCalls(callsFixture({ btcDirection: "BEARISH_LEAN" }), NOW)
  });

  assert.equal(rows.length, 3, "a position another path opened is not this loop's to judge");
  const btc = rows.find(row => row.symbol === "BTCUSD");
  assert.equal(btc.decision, "close");
  assert.equal(btc.side, "long");
  assert.equal(btc.volume, 0.01);
  assert.match(btc.reason, /call this position was opened for has turned/);
  const eur = rows.find(row => row.symbol === "EURUSD");
  assert.equal(eur.decision, "keep", "a short position under a bearish call is the pair's own and stays");
  assert.match(eur.reason, /still standing/);
  const orphan = rows.find(row => row.symbol === "GBPUSD");
  assert.equal(orphan.decision, "keep");
  assert.match(orphan.reason, /snapshot carries no GBPUSD pair/);
});

test("a call that has ended is not a call that has turned, so a position is left to its own stop and target", () => {
  // The window the call was sealed in has closed: the resting limit comes out on that reading, and the position is
  // not exited on it - the user's instruction names a call that *changed*, and a lapsed call is not one.
  const rows = reviewPositions({
    live: { positions: [{ ticket: 21, symbol: "BTCUSD", side: "buy", magic: ORDER_MAGIC, volume: 0.01, price_open: 84500 }] },
    joined: joinLevels(feedFixture(), levelsFixture()),
    calls: readCalls(callsFixture({ btcEnds: "2026-10-04T04:00:00.000Z" }), NOW)
  });

  assert.equal(rows.length, 1);
  assert.equal(rows[0].decision, "keep");
  assert.match(rows[0].reason, /call that has ended is not a call that has turned/);
});


test("an armed run exits the position its pair's call has turned against", () => {
  const dir = tempDir();
  writeFixtures(dir, { calls: callsFixture({ btcDirection: "BEARISH_LEAN" }) });
  const spawn = fakeSpawn({
    status: {
      positions: [{ ticket: 278466300, symbol: "BTCUSD", side: "buy", magic: ORDER_MAGIC, volume: 0.01, price_open: 84500, profit: 0.4 }]
    },
    send: { exitCode: 0, stdout: closedStdout() }
  });
  const { code, record } = runOnce(optionsFor(dir, { confirmLive: true }), { spawn, now: () => NOW });

  assert.equal(code, 0);
  assert.equal(record.status, "closed");
  assert.deepEqual(spawn.calls.map(call => call.args[1]), ["status", "close"], "the terminal is read, then the position is exited");
  assert.equal(record.positions.reviewed, 1);
  assert.equal(record.positions.rows[0].decision, "close");
  assert.equal(record.positions.closes[0].closed, true);
  const flags = flagMap(spawn.calls[1].args);
  assert.equal(flags["--ticket"], "278466300", "the exit names the position, not a pending order");
  assert.equal(flags["--comment"], "l2l-rule-btc");
  assert.equal(flags["--confirm-live"], true);
  // The pair still carries the position in this run's own read, so nothing new is placed on it until the account
  // itself says the exit has landed; the state records the send, so a reader can tell that it happened.
  assert.equal(readState(path.join(dir, "trader-state.json")).closes.length, 1);
  const btc = record.rule.rows.find(entry => entry.symbol === "BTCUSD");
  assert.match(btc.reason, /already holds an open position/);
});

test("an unarmed run states the exit it would send and sends nothing", () => {
  const dir = tempDir();
  writeFixtures(dir, { calls: callsFixture({ btcDirection: "BEARISH_LEAN" }) });
  const spawn = fakeSpawn({
    status: {
      positions: [{ ticket: 278466300, symbol: "BTCUSD", side: "buy", magic: ORDER_MAGIC, volume: 0.01, price_open: 84500 }]
    }
  });
  const { record } = runOnce(optionsFor(dir), { spawn, now: () => NOW });

  assert.equal(record.status, "planned");
  assert.equal(spawn.calls.length, 1, "only the read-only status was called");
  assert.equal(record.positions.rows[0].decision, "close");
  assert.equal(record.positions.closes[0].planned, true);
  assert.equal(record.positions.closes[0].sent, false);
  assert.equal(record.positions.closes[0].closed, false);
  assert.equal(record.state.written, false);
  assert.equal(fs.existsSync(path.join(dir, "trader-state.json")), false, "looking must not leave a mark either");
});

test("a close that was sent and did not land fails the run rather than passing quietly", () => {
  const dir = tempDir();
  writeFixtures(dir, { calls: callsFixture({ btcDirection: "BEARISH_LEAN" }) });
  const refusedByBroker = JSON.stringify({
    at_utc: new Date(NOW).toISOString(),
    tool: ORDER_TOOL_RELATIVE,
    action: "close",
    plan: { action: "close", ticket: 278466300 },
    request: { action: 1, position: 278466300 },
    answer: { sent: true, retcode: 10027, retcode_name: "TRADE_RETCODE_DISABLE_TRADE", done: false },
    attempts: 1
  });
  const spawn = fakeSpawn({
    status: {
      positions: [{ ticket: 278466300, symbol: "BTCUSD", side: "buy", magic: ORDER_MAGIC, volume: 0.01, price_open: 84500 }]
    },
    send: { exitCode: 4, stdout: `CLOSE BTCUSD buy 0.01 lot at the market (ticket 278466300)\n${refusedByBroker}\n` }
  });
  const { code, record } = runOnce(optionsFor(dir, { confirmLive: true }), { spawn, now: () => NOW });

  assert.equal(code, 1);
  assert.equal(record.status, "send_failed");
  assert.equal(record.positions.closes[0].closed, false);
  assert.equal(record.positions.closes[0].retcode_name, "TRADE_RETCODE_DISABLE_TRADE");
  assert.match(record.reason, /exit\(s\) did not land/);
});

test("an order's own type says which way it waits, and another path's ticket is not this loop's to remove", () => {

  assert.equal(pendingDirection({ type: "ORDER_TYPE_BUY_LIMIT" }), "long");
  assert.equal(pendingDirection({ type: "ORDER_TYPE_BUY_STOP" }), "long");
  assert.equal(pendingDirection({ type: "ORDER_TYPE_SELL_LIMIT" }), "short");
  assert.equal(pendingDirection({ type: "ORDER_TYPE_SELL_STOP" }), "short");
  assert.equal(pendingDirection({ type: "ORDER_TYPE_BUY" }), "long");
  assert.equal(pendingDirection({ type: "something else" }), null);
  assert.equal(pendingDirection(null), null);

  const rows = reviewPendings({
    live: {
      orders: [
        { ticket: 1, symbol: "BTCUSD", type: "ORDER_TYPE_BUY_LIMIT", magic: ORDER_MAGIC, price_open: 84500 },
        { ticket: 2, symbol: "EURUSD", type: "ORDER_TYPE_SELL_LIMIT", magic: 1, price_open: 1.1 }
      ]
    },
    joined: joinLevels(feedFixture(), levelsFixture()),
    calls: readCalls(callsFixture(), NOW),
    nowMs: NOW
  });
  assert.equal(rows.length, 1, "a ticket another path placed is not this loop's to judge");
  assert.equal(rows[0].ticket, 1);
  assert.equal(rows[0].asset, "BTC");
  assert.equal(rows[0].side, "long");

  // A pair the snapshot does not carry is left alone rather than removed on a reading that is missing.
  const orphan = reviewPendings({
    live: { orders: [{ ticket: 3, symbol: "GBPUSD", type: "ORDER_TYPE_BUY_LIMIT", magic: ORDER_MAGIC, price_open: 1.2 }] },
    joined: joinLevels(feedFixture(), levelsFixture()),
    calls: readCalls(callsFixture(), NOW),
    nowMs: NOW
  });
  assert.equal(orphan[0].decision, "keep");
  assert.match(orphan[0].reason, /snapshot carries no GBPUSD pair/);
});

test("the caps the loop keeps hold before anything is placed, and the cap it does not keep is per pair", () => {
  const readings = [{
    symbol: "BTCUSD",
    asset: "BTC",
    stage: "confirmed",
    side: "long",
    plan: { entry: 84500, stop: 84300, target: 85500, risk: 200, r_multiple: 5 },
    confirmation: { time_utc: "2026-10-04T15:10:00Z" },
    reason: "confirmed"
  }];
  const clean = decide({ readings, state: { placements: [] }, live: { ours: [] }, options: { maxOpen: 1, maxPerDay: 4 }, nowMs: NOW });
  assert.equal(clean.candidates.length, 1);
  assert.equal(clean.taken_today, 0);
  assert.equal(clean.open_tickets, 0);

  const full = decide({
    readings,
    state: { placements: [] },
    live: { ours: [{ ticket: 1, symbol: "EURUSD" }] },
    options: { maxOpen: 1, maxPerDay: 4 },
    nowMs: NOW
  });
  assert.equal(full.candidates.length, 0);
  assert.match(full.rows[0].reason, /--max-open is 1/);

  const daySpent = decide({
    readings,
    state: { placements: [{ symbol: "NQ", placed: true, placed_at_utc: new Date(NOW).toISOString(), signal_time_utc: "2026-10-04T14:00:00Z" }] },
    live: { ours: [] },
    options: { maxOpen: 4, maxPerDay: 1 },
    nowMs: NOW
  });
  assert.equal(daySpent.candidates.length, 0);
  assert.match(daySpent.rows[0].reason, /--max-per-day is 1/);
  assert.equal(daySpent.taken_today, 1);

  // A ticket the tool refused never became a trade, so it does not spend the day's cap - while its signal bar
  // stays spent, which is a different question, answered by the signal key.
  const refusedToday = decide({
    readings,
    state: { placements: [{ symbol: "NQ", placed: false, placed_at_utc: new Date(NOW).toISOString(), signal_time_utc: "2026-10-04T14:00:00Z" }] },
    live: { ours: [] },
    options: { maxOpen: 1, maxPerDay: 1 },
    nowMs: NOW
  });
  assert.equal(refusedToday.candidates.length, 1);
  assert.equal(refusedToday.taken_today, 0);

  // The hold the user restated on 2026-10-06 - "each asset can have only one pending order running at a time" -
  // is one ticket per pair, and it is the rule's own. With no hand cap asked for, another pair's working ticket
  // does not hold this one back: what holds a pair back is that *pair* already carrying a ticket.
  const perPair = decide({
    readings,
    state: { placements: [] },
    live: { ours: [{ ticket: 1, symbol: "EURUSD" }] },
    options: { maxOpen: null, maxPerDay: 4 },
    nowMs: NOW
  });
  assert.equal(perPair.candidates.length, 1, "another pair's ticket is not this pair's business");
  assert.equal(perPair.rows[0].decision, "place");
  assert.equal(perPair.open_tickets, 1, "the working ticket is still counted and still stated");
});

test("a stale snapshot, a terminal that cannot be read or a missing artifact stops the run", () => {
  // A snapshot outside its own freshness window is refused before the terminal is even read.
  const staleDir = tempDir();
  writeFixtures(staleDir, { feed: feedFixture({ generatedAtMs: NOW - 3600000 }) });
  const staleSpawn = fakeSpawn();
  const stale = runOnce(optionsFor(staleDir), { spawn: staleSpawn, now: () => NOW });
  assert.equal(stale.code, 1);
  assert.equal(stale.record.status, "refused");
  assert.match(stale.record.reason, /not fresh/);
  assert.equal(staleSpawn.calls.length, 0, "nothing is read from a snapshot that is not a reading of the market");

  // A terminal that cannot be read leaves the account unknown, so nothing is sent into it.
  const deadDir = tempDir();
  writeFixtures(deadDir);
  const dead = runOnce(optionsFor(deadDir), { spawn: fakeSpawn({ fail: "spawn ENOENT" }), now: () => NOW });
  assert.equal(dead.code, 1);
  assert.equal(dead.record.status, "refused");
  assert.match(dead.record.reason, /terminal could not be read/);
  assert.match(dead.record.reason, /spawn ENOENT/);
  assert.equal(dead.record.placements.length, 0);

  // An artifact that is not there names itself rather than being reported as "an artifact".
  const missingDir = tempDir();
  writeFixtures(missingDir);
  fs.unlinkSync(path.join(missingDir, "l2l-levels.json"));
  const absent = runOnce(optionsFor(missingDir), { spawn: fakeSpawn(), now: () => NOW });
  assert.equal(absent.code, 1);
  assert.equal(absent.record.status, "refused");
  assert.match(absent.record.reason, /marked ladder could not be read/);
  assert.match(absent.record.reason, /l2l-levels\.json/);
});

test("a ticket the tool refuses spends the signal and is not a failed run", () => {
  const dir = tempDir();
  writeFixtures(dir);
  const refusal = JSON.stringify({
    at_utc: new Date(NOW).toISOString(),
    tool: ORDER_TOOL_RELATIVE,
    action: "open",
    plan: { symbol: "BTCUSD", side: "buy" },
    refused: true,
    message: "refused: a buy limit at 84500 is at or above the market (84700), so the retrace it waits for has already happened. Nothing was sent.",
    note: "nothing was sent; this record is the whole of what happened."
  });
  const spawn = fakeSpawn({ send: { exitCode: 3, stdout: `refused: a buy limit at 84500 is at or above the market\n${refusal}\n` } });
  const { code, record } = runOnce(optionsFor(dir, { confirmLive: true }), { spawn, now: () => NOW });

  assert.equal(code, 0, "the market saying no is not a cadence that has broken");
  assert.equal(record.status, "refused");
  assert.equal(record.placements[0].refused, true);
  assert.equal(record.placements[0].placed, false);
  assert.match(record.placements[0].reason, /retrace it waits for has already happened/);
  // The attempt is written down, so a spent signal is not offered again on the next tick.
  assert.equal(readState(path.join(dir, "trader-state.json")).placements.length, 1);
  const againSpawn = fakeSpawn();
  const again = runOnce(optionsFor(dir, { confirmLive: true }), { spawn: againSpawn, now: () => NOW });
  assert.equal(again.record.status, "nothing_to_place");
  assert.equal(againSpawn.calls.length, 1);
});

test("a ticket that was sent and did not land fails the run", () => {
  const dir = tempDir();
  writeFixtures(dir);
  const refusedByBroker = JSON.stringify({
    at_utc: new Date(NOW).toISOString(),
    tool: ORDER_TOOL_RELATIVE,
    action: "open",
    plan: { symbol: "BTCUSD", side: "buy" },
    request: { action: 5, symbol: "BTCUSD", price: 84500 },
    answer: { sent: true, retcode: 10027, retcode_name: "TRADE_RETCODE_DISABLE_TRADE", done: false },
    attempts: 1
  });
  const spawn = fakeSpawn({ send: { exitCode: 4, stdout: `OPEN BTCUSD buy pending limit at 84500\n${refusedByBroker}\n` } });
  const { code, record } = runOnce(optionsFor(dir, { confirmLive: true }), { spawn, now: () => NOW });

  assert.equal(code, 1);
  assert.equal(record.status, "send_failed");
  assert.equal(record.placements[0].placed, false);
  assert.equal(record.placements[0].refused, false);
  assert.equal(record.placements[0].retcode_name, "TRADE_RETCODE_DISABLE_TRADE");
});

test("the loop names no order call of its own, and marks its tickets with the tool's own number", () => {
  const ORDER_CALL = /\b(order_send|order_check|order_calc|positions_modify|positions_close|order_close|order_cancel)\s*\(/;
  assert.equal(ORDER_CALL.test(runnerSource), false, "a second sender is a second thing that can send");
  assert.equal(ORDER_CALL.test(scriptSource), false, "the page must not reach a broker either");
  assert.match(orderToolSource, /^MAGIC = \d+$/m);
  assert.equal(Number(orderToolSource.match(/^MAGIC = (\d+)$/m)[1]), ORDER_MAGIC, "one magic, so a read-back can say who placed what");
  assert.match(runnerSource, /^const ORDER_MAGIC = 20261004;$/m);
  assert.match(runnerSource, /^const ORDER_TOOL_RELATIVE = "tools\/mt5-bridge\/live-trading-order\.py";$/m);
  assert.equal(/MetaTrader5|import mt5/.test(runnerSource), false, "the loop never touches the terminal library itself");
  assert.equal(ORDER_TOOL_RELATIVE, "tools/mt5-bridge/live-trading-order.py");
});

test("the cadence lands after the bar close and after the feed's own run", () => {
  assert.equal(new Date(nextRunAt(Date.parse("2026-10-05T06:02:00Z"), 300, 90)).toISOString(), "2026-10-05T06:06:30.000Z");
  assert.equal(new Date(nextRunAt(Date.parse("2026-10-05T06:06:40Z"), 300, 90)).toISOString(), "2026-10-05T06:11:30.000Z");
});


test("the breakeven rung is read from the trade's own placement, once, and never from the stop the terminal holds", () => {
  // The placement a trade was opened from: the entry, the stop and the target it was placed with, and its own risk.
  // This row is the source of the numbers, because the first move this loop makes is what overwrites the terminal's
  // stop - a stop at breakeven would read as a trade with no risk at all.
  const placement = {
    symbol: "BTCUSD",
    asset: "BTC",
    side: "long",
    entry: 84500,
    stop: 84300,
    target: 85500,
    risk: 200,
    r_multiple: 5,
    order_ticket: 278466201,
    sent: true,
    placed: true,
    placed_at_utc: "2026-10-05T05:00:00.000Z"
  };
  const state = { placements: [placement], cancellations: [], closes: [], moves: [] };
  const position = over => ({
    ticket: 278466201,
    symbol: "BTCUSD",
    side: "buy",
    magic: ORDER_MAGIC,
    volume: 0.01,
    price_open: 84500,
    stop_loss: 84300,
    // When this position filled: the terminal states it, and every rung below is measured from it rather than
    // from the instant the order was placed an hour earlier.
    opened: { time_utc: "2026-10-05T05:05:00.000Z" },
    ...over
  });
  const review = ({ at = 84950, held = {}, heldState = state, closing = [], feed = null } = {}) => stopReview({
    live: { positions: [position(held)] },
    joined: joinLevels(feed || feedFixture({ close: at, closedTrades: [pricedFee()] }), levelsFixture()),
    state: heldState,
    closing,
    closedTrades: [pricedFee()]
  });

  assert.equal(BREAKEVEN_R_MULTIPLE, 2, "the first rung is the rule's own and it is a constant rather than a flag");
  assert.equal(TRAIL_FROM_R_MULTIPLE, 3, "the trail starts at three times the risk, which is the user's own number");
  assert.equal(TRAIL_BEHIND_R, 3, "and the stop stays the trade's own risk behind the furthest price it reaches");
  assert.equal(placementRisk(placement), 200, "the placement states its risk");
  assert.equal(placementRisk({ entry: 84500, stop: 84300 }), 200, "and the distance it placed is the risk when it states none");
  assert.equal(placementRisk({ entry: 84500, stop: 84500, target: 85500, r_multiple: 5 }), 200, "and its target over its multiple when the stop was placed at the entry");
  assert.equal(placementRisk({ entry: 84500 }), null, "a row stating no risk is not a number a stop may be moved against");
  assert.equal(movedTickets({ moves: [{ ticket: 278466201, moved_at_utc: "2026-10-05T05:30:00.000Z" }] }).get(278466201).ticket, 278466201);

  const move = review();
  assert.equal(move.length, 1);
  assert.equal(move[0].decision, "move");
  assert.equal(move[0].risk, 200, "the risk is the placement's own rather than the stop the terminal holds now");
  assert.equal(move[0].trigger_price, 84900);
  assert.equal(move[0].new_stop, 84550, "breakeven is the floor past the fill - the entry plus what the exit costs and the +0.25 the trade keeps - rather than the entry itself");
  assert.equal(move[0].fill, 84500, "read from the fill the terminal reports, not from the level the entry was requested at");
  assert.equal(move[0].breakeven_net, 0.25, "and the level leaves exactly the +0.25 the owner asked for after this fixture's costs");
  assert.equal(move[0].breakeven_costs.commission, 0.25, "the round trip the account's own closed record states for this pair, counted once");
  assert.equal(move[0].breakeven_costs.total, 0.25, "and nothing else is added to it: the 20-point execution allowance is gone");
  assert.equal(move[0].breakeven_costs.slippage, undefined, "so the costs this level is measured against carry no allowance at all");
  assert.equal(move[0].target, 85500, "and the target is carried through rather than restated");
  assert.equal(move[0].exit_price, 84950);
  assert.match(move[0].reason, /has run to 2 times the 200 its fill of 84500 at 2026-10-05T05:05:00.000Z fixed/);
  assert.match(move[0].reason, /leaves \+0.25 after the 0.25 this exit costs/);
  assert.match(move[0].reason, /commission 0.25 booked on the entry and the exit/);
  assert.match(move[0].reason, /From 3 times that risk the stop follows the market instead/);
  assert.equal(move[0].rung, "breakeven", "and the row says which rung it asked for, so the state file can too");

  // A stop the terminal already carries at the entry is raised to the floor rather than left there: the entry is a
  // level the trade pays money to leave once a commission is in it. The rung is spent either way, so the top-up spends
  // no rung and is asked for once - the next run reads the floor on the terminal and asks for nothing.
  const held = review({ held: { stop_loss: 84500 } });
  assert.equal(held[0].decision, "move");
  assert.equal(held[0].topped_up, true, "the row says the breakeven rung was already taken and the stop is raised to the floor");
  assert.equal(held[0].new_stop, 84550);
  assert.equal(held[0].rung, "breakeven", "and the rung it states is the one the state file already holds");
  assert.match(held[0].reason, /already past its breakeven rung/);
  const spent = review({ heldState: { ...state, moves: [{ ticket: 278466201, moved_at_utc: "2026-10-05T05:30:00.000Z" }] } });
  assert.equal(spent[0].decision, "move", "a stop still at the placement's own level is raised to the floor the rung should have left");
  assert.equal(spent[0].topped_up, true);
  assert.equal(spent[0].new_stop, 84550);
  const atFloor = review({
    held: { stop_loss: 84550 },
    heldState: { ...state, moves: [{ ticket: 278466201, moved_at_utc: "2026-10-05T05:30:00.000Z" }] }
  });
  assert.equal(atFloor[0].decision, "keep", "a stop already at the floor is the one the market has to come back through");
  assert.match(atFloor[0].reason, /already been taken to breakeven/);

  // Never back, and that is what makes removing the allowance safe: a stop placed under the old 20-point rule stands
  // further from the entry than this floor does, so it is already ahead of it. The floor is where a trade that has not
  // reached its rung is taken; it never walks a stop that is already placed back towards the entry.
  const ahead = review({
    held: { stop_loss: 84600 },
    heldState: { ...state, moves: [{ ticket: 278466201, rung: "breakeven", new_stop: 84600, moved_at_utc: "2026-10-05T05:30:00.000Z" }] }
  });
  assert.equal(ahead[0].decision, "keep", "a stop already ahead of the floor is left exactly where it stands");
  assert.equal(ahead[0].new_stop, null, "and nothing is sent for it");

  // Short of the level, on the same trade, nothing is sent: the market has to reach it first.
  const short = review({ at: 84800 });
  assert.equal(short[0].decision, "keep");
  assert.match(short[0].reason, /the market has to reach 84900/);

  // The second rung: once the trade has run to three times its risk the stop stops sitting at the entry and follows
  // the market instead, staying the trade's own risk behind the furthest price it has reached since it was placed.
  // That distance is the one the trade was placed with, so the level arrives at the entry exactly as the trade
  // becomes three times its risk up - the step the breakeven rung has already made - and every further move of the
  // price carries the stop up with it: four times up is entry + 1R, four and a quarter times up entry + 1.25R.
  const spentState = {
    ...state,
    moves: [{ ticket: 278466201, rung: "breakeven", new_stop: 84500, moved_at_utc: "2026-10-05T05:30:00.000Z" }]
  };
  // At exactly three times its risk the trail's own level is the entry the stop already holds, so the trail asks for
  // nothing; the stop sitting at the entry is raised to the floor instead, which is the one amendment left for it.
  const atTrailStart = review({ at: 85100, held: { stop_loss: 84500 }, heldState: spentState });
  assert.equal(atTrailStart[0].decision, "move");
  assert.equal(atTrailStart[0].topped_up, true, "the trail's own level is the level the stop already holds, so the floor is what moves it");
  assert.equal(atTrailStart[0].new_stop, 84550);
  const trail = review({ at: 85300, held: { stop_loss: 84500 }, heldState: spentState });
  assert.equal(trail[0].decision, "move");
  assert.equal(trail[0].rung, "trail", "the row says this is the trail's rung rather than the breakeven one");
  assert.equal(trail[0].best_price, 85300, "with the fixture's bars all older than the ticket, the quote is the furthest price");
  assert.equal(trail[0].new_stop, 84700, "so a trade four times its risk up is held at entry + 1R");
  assert.equal(trail[0].at_r, 1, "and the row states how many R from the entry the stop now stands");
  assert.equal(trail[0].trigger_price, 85100, "beside the level the trail starts at");
  assert.match(trail[0].reason, /has run to 4 times the 200 its fill fixed/);
  assert.match(trail[0].reason, /stays 3 times that risk behind it/);
  const between = review({ at: 85350, held: { stop_loss: 84500 }, heldState: spentState });
  assert.equal(between[0].new_stop, 84750, "and a price between two whole R keeps the same distance rather than a rung below it");
  assert.equal(between[0].at_r, 1.25);

  // Never back: the level the terminal already holds is the one the market has to come back through, so a run that
  // sees the same furthest price again asks for nothing.
  const heldAtTrail = review({ at: 85300, held: { stop_loss: 84900 }, heldState: spentState });
  assert.equal(heldAtTrail[0].decision, "keep");
  assert.match(heldAtTrail[0].reason, /the position's own stop is 84900, at or past it/);

  // The furthest price is read from the bars as well as the quote, so a spike between two runs is not missed.
  const barOnly = feedFixture({ close: 84600 });
  const barInstruments = barOnly.instruments.find(instrument => instrument.symbol === "BTCUSD");
  barInstruments.m5.bars = barInstruments.m5.bars.concat([
    { time_utc: "2026-10-05T05:20:00Z", open: 84600, high: 85250, low: 84550, close: 84600 }
  ]);
  const fromBars = review({ feed: barOnly, held: { stop_loss: 84500 }, heldState: spentState });
  assert.equal(fromBars[0].best_price, 85250, "a touch between two runs reaches the trail through the bar");
  assert.equal(fromBars[0].new_stop, 84650);

  // A level is written on the symbol's own grid, and a snapshot that states no grid is not one to guess.
  assert.equal(priceOnDigits({ digits: 5 }, 1.124764), 1.12476, "the digits the feed states are the scale the stop is written on");
  assert.equal(priceOnDigits({ point: 0.01 }, 84900.4567), 84900.46, "and the point is the same fallback the rule's module reads");
  assert.equal(priceOnDigits({}, 1.5), null, "a snapshot stating neither is not a scale to guess");
  const unscaled = feedFixture({ close: 85150 });
  const plain = unscaled.instruments.find(instrument => instrument.symbol === "BTCUSD");
  delete plain.digits;
  delete plain.point;
  const noScale = review({ feed: unscaled, held: { stop_loss: 84500 }, heldState: spentState });
  assert.equal(noScale[0].decision, "keep");
  assert.match(noScale[0].reason, /states neither the BTCUSD digits nor its point/);

  // And the trail never asks for a level at or past the target: that price answers the trade by itself.
  const beyond = review({ at: 86200, held: { stop_loss: 84500 }, heldState: spentState });
  assert.equal(beyond[0].decision, "keep");
  assert.match(beyond[0].reason, /at or past the target 85500/);

  // The reading the trail is measured from, on its own: the quote and the bars' extremes from the bar the ticket was
  // placed in onwards, and nothing before it.
  const extremes = {
    quote: { bid: 100, ask: 101 },
    m5: {
      bars: [
        { time_utc: "2026-10-05T04:00:00Z", high: 200, low: 300 },
        { time_utc: "2026-10-05T05:10:00Z", high: 150, low: 90 }
      ]
    }
  };
  const since = Date.parse("2026-10-05T05:00:00Z");
  assert.equal(marketExtreme("long", extremes, since), 150, "a long's furthest price is the highest high in the window");
  assert.equal(marketExtreme("short", extremes, since), 90, "and a short's is the lowest low");
  assert.equal(marketExtreme("long", { quote: { bid: 160 } }, since), 160, "the quote is read beside the bars");
  assert.equal(marketExtreme("long", {}, since), null, "and no market at all is not a price to trail behind");


  // A position this same run is exiting keeps its stop, and a ticket the state file says nothing about is not moved
  // against a number this loop does not have.
  const exiting = review({ closing: [278466201] });
  assert.equal(exiting[0].decision, "keep");
  assert.match(exiting[0].reason, /already exiting BTCUSD/);
  const unknown = stopReview({
    live: { positions: [position({ ticket: 999 })] },
    joined: joinLevels(feedFixture({ close: 84950 }), levelsFixture()),
    state
  });
  assert.equal(unknown[0].decision, "keep");
  assert.match(unknown[0].reason, /no placement for ticket 999/);

  // A pair the snapshot does not carry, another path's position, and a position whose direction the terminal does
  // not state: none of them is moved.
  const orphan = stopReview({
    live: { positions: [position({ ticket: 999, symbol: "GBPUSD" })] },
    joined: joinLevels(feedFixture({ close: 84950 }), levelsFixture()),
    state: { ...state, placements: [{ ...placement, order_ticket: 999, symbol: "GBPUSD", entry: 1.2, stop: 1.19, target: 1.25, risk: 0.01 }] }
  });
  assert.equal(orphan[0].decision, "keep");
  assert.match(orphan[0].reason, /snapshot carries no GBPUSD pair/);
  assert.equal(stopReview({
    live: { positions: [position({ ticket: 5, magic: 1 })] },
    joined: joinLevels(feedFixture({ close: 84950 }), levelsFixture()),
    state
  }).length, 0, "a position another path placed is not this loop's to amend");
  const unstated = stopReview({
    live: { positions: [{ ticket: 278466201, symbol: "BTCUSD", magic: ORDER_MAGIC, volume: 0.01 }] },
    joined: joinLevels(feedFixture({ close: 84950 }), levelsFixture()),
    state
  });
  assert.equal(unstated[0].decision, "keep");
  assert.match(unstated[0].reason, /nothing here knows which way it waits/);
});

test("an unarmed run states the stop it would take to breakeven and writes nothing", () => {
  const dir = tempDir();
  stateWithPlacement(dir);
  writeFixtures(dir, { feed: feedFixture({ close: 84950, closedTrades: [pricedFee()] }) });
  const spawn = fakeSpawn({
    status: { positions: [{ ticket: 278466201, symbol: "BTCUSD", side: "buy", magic: ORDER_MAGIC, volume: 0.01, price_open: 84500, stop_loss: 84300, profit: 1.2 }] }
  });
  const { code, record } = runOnce(optionsFor(dir), { spawn, now: () => NOW });

  assert.equal(code, 0);
  assert.equal(record.status, "planned");
  assert.equal(spawn.calls.length, 1, "only the read-only status was called: looking sends no move");
  assert.equal(record.stops.reviewed, 1);
  assert.equal(record.stops.rows[0].decision, "move");
  assert.equal(record.stops.moves[0].planned, true);
  assert.equal(record.stops.moves[0].sent, false);
  assert.equal(record.stops.moves[0].moved, false);
  assert.equal(record.stops.moves[0].new_stop, 84550);
  assert.equal(record.state.written, false);
  assert.equal(readState(path.join(dir, "trader-state.json")).moves.length, 0, "a plan is not a move");
});

test("an armed run moves the stop of a trade that has run to twice its risk, and never asks twice", () => {
  const dir = tempDir();
  stateWithPlacement(dir);
  writeFixtures(dir, { feed: feedFixture({ close: 84950, closedTrades: [pricedFee()] }) });
  const spawn = fakeSpawn({
    status: { positions: [{ ticket: 278466201, symbol: "BTCUSD", side: "buy", magic: ORDER_MAGIC, volume: 0.01, price_open: 84500, stop_loss: 84300, profit: 1.2 }] },
    send: { exitCode: 0, stdout: modifiedStdout() }
  });
  const { code, record } = runOnce(optionsFor(dir, { confirmLive: true }), { spawn, now: () => NOW });

  assert.equal(code, 0);
  assert.equal(record.status, "stop_moved");
  assert.deepEqual(spawn.calls.map(call => call.args[1]), ["status", "modify"], "the terminal is read, then the stop is moved");
  assert.equal(record.stops.moves[0].moved, true);
  assert.equal(record.stops.moves[0].new_stop, 84550);
  assert.equal(record.stops.moves[0].retcode_name, "TRADE_RETCODE_DONE");
  assert.equal(record.stops.moves[0].comment, "l2l-rule-btc");
  const flags = flagMap(spawn.calls[1].args);
  assert.equal(flags["--ticket"], "278466201", "the move names the position rather than a pending order");
  assert.equal(flags["--stop-loss"], "84550", "and the level it asks for is the floor past the entry, not the entry itself");
  assert.equal(flags["--comment"], "l2l-rule-btc");
  assert.equal(flags["--confirm-live"], true);
  assert.equal(flags["--take-profit"], undefined, "the target is the position's own and is not restated");
  // The move is written down, so a run that reads the account between the send and its landing cannot ask again.
  const held = readState(path.join(dir, "trader-state.json"));
  assert.equal(held.moves.length, 1);
  assert.equal(held.moves[0].ticket, 278466201);
  assert.equal(held.moves[0].new_stop, 84550);

  // The next run reads the terminal with the stop the move left there - the floor, not the entry - and asks for
  // nothing at all: the stop the trade now holds is the level that pays for its own exit.
  const settledSpawn = fakeSpawn({
    status: { positions: [{ ticket: 278466201, symbol: "BTCUSD", side: "buy", magic: ORDER_MAGIC, volume: 0.01, price_open: 84500, stop_loss: 84550, profit: 1.4 }] }
  });
  const settled = runOnce(optionsFor(dir, { confirmLive: true }), { spawn: settledSpawn, now: () => NOW });
  assert.equal(settled.record.stops.rows[0].decision, "keep");
  assert.match(settled.record.stops.rows[0].reason, /already been taken to breakeven/);
  assert.equal(settled.record.stops.rows[0].net_at_held_stop, 0.25, "and the row states the money that stop leaves rather than only where it stands");
  assert.equal(settledSpawn.calls.length, 1, "the trail asks for nothing until the price runs past three times the risk");

  // A terminal still holding the stop at the entry - the state file says the rung is spent, the level says it was
  // taken to the entry itself - is raised to the floor: a stop at the entry is a small loss once the fee is paid, and
  // that is the whole reading this loop now makes. It is asked for once, and once landed the next run is quiet.
  const againSpawn = fakeSpawn({
    status: { positions: [{ ticket: 278466201, symbol: "BTCUSD", side: "buy", magic: ORDER_MAGIC, volume: 0.01, price_open: 84500, stop_loss: 84500, profit: 1.4 }] },
    send: { exitCode: 0, stdout: modifiedStdout({ stop_loss: 84550 }) }
  });
  const again = runOnce(optionsFor(dir, { confirmLive: true }), { spawn: againSpawn, now: () => NOW });
  assert.equal(again.record.stops.rows[0].decision, "move");
  assert.equal(again.record.stops.rows[0].topped_up, true, "the row says this was the floor topping up a spent rung rather than the rung being asked for again");
  assert.equal(again.record.stops.rows[0].new_stop, 84550);
  assert.equal(flagMap(againSpawn.calls[1].args)["--stop-loss"], "84550");
  assert.equal(readState(path.join(dir, "trader-state.json")).moves.length, 2, "and the top-up is written down like any other move");
});

test("an armed run trails a trade that has run past three times its risk, the stop keeping the distance it was placed with", () => {
  const dir = tempDir();
  // The breakeven move is already in the state file and already on the terminal, so this trade is on its second
  // rung: four times its risk up, and the stop follows to the trade's own risk behind the furthest price - which is
  // entry + 1R, the same distance it was placed behind the entry.
  const placed = stateWithPlacement(dir);
  fs.writeFileSync(
    path.join(dir, "trader-state.json"),
    `${JSON.stringify({
      placements: [placed],
      moves: [{
        ticket: 278466201,
        rung: "breakeven",
        new_stop: 84500,
        moved: true,
        moved_at_utc: new Date(NOW - 1800000).toISOString()
      }]
    }, null, 2)}\n`,
    "utf8"
  );
  writeFixtures(dir, { feed: feedFixture({ close: 85300 }) });
  const spawn = fakeSpawn({
    status: { positions: [{ ticket: 278466201, symbol: "BTCUSD", side: "buy", magic: ORDER_MAGIC, volume: 0.01, price_open: 84500, stop_loss: 84500, profit: 6.5 }] },
    send: { exitCode: 0, stdout: modifiedStdout({ stop_loss: 84700 }) }
  });
  const { code, record } = runOnce(optionsFor(dir, { confirmLive: true }), { spawn, now: () => NOW });

  assert.equal(code, 0);
  assert.equal(record.status, "stop_moved");
  assert.equal(record.stops.rows[0].rung, "trail");
  assert.equal(record.stops.rows[0].best_price, 85300, "the furthest price is the one the snapshot's own quote states");
  assert.deepEqual(spawn.calls.map(call => call.args[1]), ["status", "modify"], "the terminal is read, then the stop follows the market");
  const flags = flagMap(spawn.calls[1].args);
  assert.equal(flags["--stop-loss"], "84700", "the level asked for is the trade's own risk behind the furthest price, not the entry");
  assert.equal(flags["--take-profit"], undefined, "and the target is still the position's own");
  // Both rungs are written down, in the order they were asked for: the breakeven row is what says the trade is past
  // its first rung, and the trail's own row is the level the stop now holds.
  const moves = readState(path.join(dir, "trader-state.json")).moves;
  assert.equal(moves.length, 2);
  assert.equal(moves[0].rung, "breakeven");
  assert.equal(moves[1].rung, "trail");
  assert.equal(moves[1].new_stop, 84700);
  assert.equal(moves[1].at_r, 1);
});

test("a stop move that was sent and did not land fails the run rather than passing quietly", () => {
  const dir = tempDir();
  stateWithPlacement(dir);
  writeFixtures(dir, { feed: feedFixture({ close: 84950, closedTrades: [pricedFee()] }) });
  const refusedByBroker = JSON.stringify({
    at_utc: new Date(NOW).toISOString(),
    tool: ORDER_TOOL_RELATIVE,
    action: "modify",
    plan: { action: "modify", ticket: 278466201 },
    request: { action: 6, position: 278466201, sl: 84500 },
    answer: { sent: true, retcode: 10016, retcode_name: "TRADE_RETCODE_INVALID_STOPS", done: false },
    attempts: 1
  });
  const spawn = fakeSpawn({
    status: { positions: [{ ticket: 278466201, symbol: "BTCUSD", side: "buy", magic: ORDER_MAGIC, volume: 0.01, price_open: 84500, stop_loss: 84300 }] },
    send: { exitCode: 4, stdout: `MODIFY BTCUSD buy position 278466201: stop-loss 84300 -> 84500\n${refusedByBroker}\n` }
  });
  const { code, record } = runOnce(optionsFor(dir, { confirmLive: true }), { spawn, now: () => NOW });

  assert.equal(code, 1);
  assert.equal(record.status, "send_failed");
  assert.equal(record.stops.moves[0].moved, false);
  assert.equal(record.stops.moves[0].retcode_name, "TRADE_RETCODE_INVALID_STOPS");
  assert.match(record.reason, /stop move\(s\) did not land/);
  assert.equal(readState(path.join(dir, "trader-state.json")).moves.length, 0, "a move that did not land is not a rung that has been spent");
});


test("a hand-run close states the act it would send, reads no artifact and leaves the account alone", () => {
  // No fixtures at all in this directory: the three artifacts are not this act's business, and a run that reached for
  // them would refuse on the missing files rather than state the act.
  const dir = tempDir();
  const spawn = fakeSpawn({
    status: { positions: [{ ticket: 278466300, symbol: "BTCUSD", side: "buy", magic: ORDER_MAGIC, volume: 0.01, price_open: 84500, profit: 0.4 }] }
  });
  const { code, record } = runOnce(optionsFor(dir, { closeTicket: 278466300 }), { spawn, now: () => NOW });

  assert.equal(code, 0);
  assert.equal(record.status, "planned");
  assert.deepEqual(spawn.calls.map(call => call.args[1]), ["status"], "the account is read and nothing is sent without the arming flag");
  assert.equal(record.hand.ticket, 278466300);
  assert.equal(record.hand.artifacts_read, false, "the rule is not asked about an act that is not its");
  assert.equal(record.hand.kind, "position");
  assert.equal(record.hand.symbol, "BTCUSD");
  assert.equal(record.hand.side, "long");
  assert.equal(record.hand.ours, true);
  assert.equal(record.hand.action, "close");
  assert.equal(record.hand.sent, false);
  assert.equal(record.hand.done, false);
  assert.match(record.reason, /--confirm-live was not passed/);
  assert.equal(record.rule, undefined, "the rule was never asked");
  assert.equal(fs.existsSync(path.join(dir, "trader-state.json")), false, "looking must not leave a mark either");
});

test("an armed hand-run close exits the named position, writes it down, and does nothing else that run", () => {
  const dir = tempDir();
  const spawn = fakeSpawn({
    status: { positions: [{ ticket: 278466300, symbol: "BTCUSD", side: "buy", magic: ORDER_MAGIC, volume: 0.01, price_open: 84500, profit: 0.4 }] },
    send: { exitCode: 0, stdout: closedStdout() }
  });
  const { code, record } = runOnce(optionsFor(dir, { confirmLive: true, closeTicket: 278466300 }), { spawn, now: () => NOW });

  assert.equal(code, 0);
  assert.equal(record.status, "closed");
  assert.deepEqual(spawn.calls.map(call => call.args[1]), ["status", "close"], "the terminal is read, then the position is exited");
  assert.equal(record.hand.done, true);
  assert.equal(record.hand.retcode_name, "TRADE_RETCODE_DONE");
  assert.match(record.reason, /position 278466300 was taken out by hand/);
  const flags = flagMap(spawn.calls[1].args);
  assert.equal(flags["--ticket"], "278466300");
  assert.equal(flags["--comment"], "l2l-rule-hand", "the ticket says who asked for it");
  assert.equal(flags["--confirm-live"], true);
  // Nothing else this run: no review, no removal, no ticket, no rule and no stop.
  assert.equal(record.rule, undefined, "the rule was never asked");
  assert.equal(record.positions, undefined);
  assert.equal(record.pendings, undefined);
  assert.equal(record.stops, undefined, "and no stop was reviewed on the way out");
  assert.deepEqual(record.placements, [], "nothing was placed");
  const held = readState(path.join(dir, "trader-state.json"));
  assert.equal(held.closes.length, 1);
  assert.equal(held.closes[0].ticket, 278466300);
  assert.equal(held.closes[0].comment, "l2l-rule-hand");
  assert.equal(held.placements.length, 0, "a hand act is not a trade this loop placed");
  assert.equal(held.moves.length, 0);
});


test("a hand run takes a working limit back out when the ticket turns out to be an order rather than a position", () => {
  const dir = tempDir();
  const spawn = fakeSpawn({
    status: { orders: [{ ticket: 278466201, symbol: "BTCUSD", type: "ORDER_TYPE_BUY_LIMIT", magic: ORDER_MAGIC, volume: 0.01, price_open: 84500 }] },
    send: { exitCode: 0, stdout: cancelledStdout() }
  });
  const { code, record } = runOnce(optionsFor(dir, { confirmLive: true, closeTicket: 278466201 }), { spawn, now: () => NOW });

  assert.equal(code, 0);
  assert.equal(record.status, "cancelled");
  assert.equal(record.hand.kind, "working_limit", "one flag, and the ticket's own kind decides the action");
  assert.equal(record.hand.side, "long");
  assert.equal(record.hand.action, "cancel");
  assert.deepEqual(spawn.calls.map(call => call.args[1]), ["status", "cancel"]);
  const flags = flagMap(spawn.calls[1].args);
  assert.equal(flags["--ticket"], "278466201");
  assert.equal(flags["--comment"], "l2l-rule-hand");
  assert.equal(flags["--confirm-live"], true);
  const held = readState(path.join(dir, "trader-state.json"));
  assert.equal(held.cancellations.length, 1);
  assert.equal(held.cancellations[0].ticket, 278466201);
  assert.equal(held.closes.length, 0);
});

test("a hand run on a ticket that is not this loop's own, or is not on the account, sends nothing", () => {
  const dir = tempDir();
  // Another lane's magic: the reason says which of the two facts failed rather than reporting it as "not found".
  const otherSpawn = fakeSpawn({
    status: { positions: [{ ticket: 11, symbol: "EURUSD", side: "buy", magic: 1, volume: 0.01, price_open: 1.1 }] }
  });
  const other = runOnce(optionsFor(dir, { confirmLive: true, closeTicket: 11 }), { spawn: otherSpawn, now: () => NOW });
  assert.equal(other.code, 0);
  assert.equal(other.record.status, "nothing_to_close");
  assert.equal(other.record.hand.ours, false);
  assert.equal(other.record.hand.action, null);
  assert.equal(otherSpawn.calls.length, 1, "another path's position is not this loop's to take out");
  assert.match(other.record.reason, /does not carry this loop's own magic/);

  // A ticket the account does not carry at all is not a failure: there is simply nothing to be out of.
  const absentSpawn = fakeSpawn();
  const absent = runOnce(optionsFor(dir, { confirmLive: true, closeTicket: 4242 }), { spawn: absentSpawn, now: () => NOW });
  assert.equal(absent.code, 0);
  assert.equal(absent.record.status, "nothing_to_close");
  assert.equal(absentSpawn.calls.length, 1);
  assert.match(absent.record.reason, /not an open order or position on this account/);
  assert.equal(fs.existsSync(path.join(dir, "trader-state.json")), false, "a ticket that was not there leaves no mark");
});

test("a hand run whose terminal cannot be read, or whose send was refused, sends nothing it cannot stand behind", () => {
  const dir = tempDir();
  const dead = runOnce(optionsFor(dir, { confirmLive: true, closeTicket: 278466300 }), { spawn: fakeSpawn({ fail: "spawn ENOENT" }), now: () => NOW });
  assert.equal(dead.code, 1);
  assert.equal(dead.record.status, "refused");
  assert.match(dead.record.reason, /terminal could not be read/);
  assert.match(dead.record.reason, /spawn ENOENT/);
  assert.equal(dead.record.hand, undefined, "a ticket that could not be looked up has no act stated");

  // The tool's own guard, rather than this loop's: the run states the refusal and does not pass it off as a close.
  const refusedSpawn = fakeSpawn({
    status: { positions: [{ ticket: 278466300, symbol: "BTCUSD", side: "buy", magic: ORDER_MAGIC, volume: 0.01, price_open: 84500 }] },
    send: {
      exitCode: 3,
      stdout: `refused: the terminal will not take that\n${JSON.stringify({
        at_utc: new Date(NOW).toISOString(),
        tool: ORDER_TOOL_RELATIVE,
        action: "close",
        plan: { action: "close", ticket: 278466300 },
        refused: true,
        message: "refused: position 278466300 is not there any more; nothing was sent.",
        note: "nothing was sent; this record is the whole of what happened."
      })}\n`
    }
  });
  const refused = runOnce(optionsFor(dir, { confirmLive: true, closeTicket: 278466300 }), { spawn: refusedSpawn, now: () => NOW });
  assert.equal(refused.code, 0, "the market saying no is not a cadence that has broken");
  assert.equal(refused.record.status, "refused");
  assert.equal(refused.record.hand.refused, true);
  assert.equal(refused.record.hand.done, false);
  assert.match(refused.record.reason, /is not there any more/);
  assert.equal(fs.existsSync(path.join(dir, "trader-state.json")), false, "a refused close is not a close");
});

// The dashboard's own close request: one row in data/live-trading-close-request.json, committed to the
// published branch by the page's Open positions table and read here on the tick after it lands. What these
// tests hold: the ask is read out of the branch rather than waited for, the ticket still has to be this
// lane's own, an ask outside its window or already answered is not acted on, an ask is answered once, and a
// run with nothing waiting judges the market exactly as it always did.
function requestDocument(rows) {
  return `${JSON.stringify({
    schema_version: "live-trading-close-request-v2",
    updated_at_utc: new Date(NOW).toISOString(),
    note: "Close requests asked for by hand from the live dashboard's Open positions table.",
    request_count: rows.length,
    requests: rows
  }, null, 2)}\n`;
}

function askRow({
  ticket = 278466300,
  minutesAgo = 2,
  symbol = "BTCUSD",
  side = "buy",
  volume = 0.01,
  lane = "ftmo-1",
  masked = "***614",
  server = "FTMO-Server",
  requestId = null,
  expiresInMinutes = 30
} = {}) {
  const stamp = new Date(NOW - minutesAgo * 60000).toISOString().replace(/\.\d{3}Z$/, "Z");
  const expiry = new Date(NOW - minutesAgo * 60000 + expiresInMinutes * 60000)
    .toISOString()
    .replace(/\.\d{3}Z$/, "Z");
  return {
    request_id: requestId || `close-${lane}-${ticket}-${stamp.replace(/[^0-9A-Za-z]/g, "")}-a1b2`,
    ticket,
    symbol,
    side,
    volume,
    requested_at_utc: stamp,
    expires_at_utc: expiry,
    requested_by: "dashboard",
    account: { lane, login_masked: masked, server },
    note: "Close pressed in the Open positions table."
  };
}

// The two git reads the loop makes for the log, answered without a repository: the fetch, then the file out
// of FETCH_HEAD. Anything else fails, so a test can see the loop ask for exactly what it should.
function requestExec(document, { fetchFails = false, showFails = false } = {}) {
  const calls = [];
  const exec = (command, args) => {
    calls.push([command, ...args].join(" "));
    if (args.includes("fetch")) {
      return fetchFails ? { status: 128, stdout: "", stderr: "no such remote" } : { status: 0, stdout: "", stderr: "" };
    }
    if (args.includes("show")) {
      return showFails ? { status: 128, stdout: "", stderr: "not in that tree" } : { status: 0, stdout: document, stderr: "" };
    }
    return { status: 128, stdout: "", stderr: `unexpected git call: ${args.join(" ")}` };
  };
  exec.calls = calls;
  return exec;
}

function withRequestLog(dir, path_) {
  fs.mkdirSync(path.dirname(path_), { recursive: true });
  fs.writeFileSync(path_, requestDocument([askRow()]), "utf8");
  return dir;
}

test("an ask from the page takes the named ticket out on the tick after it lands, and nothing else that run", () => {
  const dir = tempDir();
  // No fixtures at all: the ask is answered before the three artifacts are read, the way a hand act is.
  const spawn = fakeSpawn({
    status: { positions: [{ ticket: 278466300, symbol: "BTCUSD", side: "buy", magic: ORDER_MAGIC, volume: 0.01, price_open: 84500, profit: 0.4 }] },
    send: { exitCode: 0, stdout: closedStdout() }
  });
  const exec = requestExec(requestDocument([askRow()]));
  const { code, record } = runOnce(
    optionsFor(dir, { confirmLive: true, lane: "ftmo-1", closeRequests: "data/live-trading-close-request.json" }),
    { spawn, exec, now: () => NOW }
  );

  assert.equal(code, 0);
  assert.equal(record.status, "closed");
  assert.match(exec.calls[0], /^git -C .+ fetch --quiet origin main$/, "the published branch is what is asked for the log");
  assert.match(exec.calls[1], /^git -C .+ show FETCH_HEAD:data\/live-trading-close-request\.json$/);
  assert.equal(record.close_requests.enabled, true);
  assert.equal(record.close_requests.source, "FETCH_HEAD:data/live-trading-close-request.json");
  assert.equal(record.close_requests.published, 1);
  assert.equal(record.close_requests.asked.ticket, 278466300);
  assert.equal(record.close_requests.taken.outcome, "closed");
  assert.deepEqual(spawn.calls.map(call => call.args[1]), ["status", "close"], "the terminal is read, then the position is exited");
  assert.equal(flagMap(spawn.calls[1].args)["--comment"], "l2l-rule-asked", "the ticket says it was asked for, not that a hand did it");
  assert.equal(flagMap(spawn.calls[1].args)["--ticket"], "278466300");
  assert.match(record.reason, /in answer to the dashboard's close request asked at/);
  assert.equal(record.rule, undefined, "the market is not judged on the run that answers an ask");
  assert.deepEqual(record.placements, [], "nothing was placed");
  const held = readState(path.join(dir, "trader-state.json"));
  assert.equal(held.closes.length, 1);
  assert.equal(held.closes[0].ticket, 278466300);
  assert.equal(held.closes[0].comment, "l2l-rule-asked");
  assert.equal(held.closes[0].request_id, askRow().request_id, "the state says which press produced the row");
  assert.equal(held.closes[0].requested_by, "dashboard");
  assert.equal(held.close_requests.length, 1);
  assert.equal(held.close_requests[0].outcome, "closed");
  assert.equal(held.close_requests[0].source, "FETCH_HEAD:data/live-trading-close-request.json");
});

test("an ask older than its window, or one already answered, is not acted on and the market is judged as always", () => {
  // Past the half hour the loop acts within: the row is there and readable, and it is not an instruction to
  // this tick. A position opened since must not be closed by an ask nobody meant for it.
  const staleDir = tempDir();
  writeFixtures(staleDir);
  const staleSpawn = fakeSpawn();
  const stale = runOnce(
    optionsFor(staleDir, { confirmLive: true, lane: "ftmo-1", closeRequests: "data/live-trading-close-request.json" }),
    { spawn: staleSpawn, exec: requestExec(requestDocument([askRow({ minutesAgo: 45 })])), now: () => NOW }
  );
  assert.equal(stale.record.close_requests.published, 1, "the row was seen");
  assert.equal(stale.record.close_requests.taken, null, "and was not taken");
  assert.equal(stale.record.close_requests.asked, null);
  assert.equal(stale.record.close_requests.answered[0].outcome, "expired", "and it is written down as expired rather than passed over");
  assert.equal(staleSpawn.calls.some(call => call.args[1] === "close"), false);
  assert.equal(stale.record.status, "placed", "the tick traded exactly as it would have with no ask at all");

  // Answered on an earlier tick: the page's log is append-only, so the state file is what makes an ask a
  // one-shot. The same row is read again and left alone.
  const answeredDir = tempDir();
  writeFixtures(answeredDir);
  const ask = askRow();
  fs.writeFileSync(
    path.join(answeredDir, "trader-state.json"),
    `${JSON.stringify({ placements: [], close_requests: [{ request_id: ask.request_id, ticket: ask.ticket, outcome: "closed" }] }, null, 2)}\n`,
    "utf8"
  );
  const answeredSpawn = fakeSpawn();
  const answered = runOnce(
    optionsFor(answeredDir, { confirmLive: true, lane: "ftmo-1", closeRequests: "data/live-trading-close-request.json" }),
    { spawn: answeredSpawn, exec: requestExec(requestDocument([ask])), now: () => NOW }
  );
  assert.equal(answered.record.close_requests.published, 1);
  assert.equal(answered.record.close_requests.taken, null);
  assert.equal(answeredSpawn.calls.some(call => call.args[1] === "close"), false, "an ask is answered once");
  assert.equal(answered.record.status, "placed");
});

test("an ask naming a ticket that is not this loop's own is written down as answered and takes nothing out", () => {
  const dir = tempDir();
  const spawn = fakeSpawn({
    status: { positions: [{ ticket: 11, symbol: "EURUSD", side: "buy", magic: 1, volume: 0.01, price_open: 1.1 }] }
  });
  const document = requestDocument([askRow({ ticket: 11, symbol: "EURUSD" })]);
  const first = runOnce(
    optionsFor(dir, { confirmLive: true, lane: "ftmo-1", closeRequests: "data/live-trading-close-request.json" }),
    { spawn, exec: requestExec(document), now: () => NOW }
  );
  assert.equal(first.code, 0);
  assert.equal(first.record.status, "nothing_to_close");
  assert.equal(first.record.close_requests.taken.outcome, "nothing_to_close");
  assert.equal(spawn.calls.length, 1, "another path's ticket is not this loop's to take out");
  const held = readState(path.join(dir, "trader-state.json"));
  assert.equal(held.close_requests.length, 1);
  assert.equal(held.close_requests[0].outcome, "nothing_to_close");
  assert.equal(held.closes.length, 0, "nothing was closed, so nothing is recorded as closed");

  // The next tick reads the same row and does not ask the account about it again: it moves on to the market.
  const secondSpawn = fakeSpawn();
  const second = runOnce(
    optionsFor(dir, { confirmLive: true, lane: "ftmo-1", closeRequests: "data/live-trading-close-request.json" }),
    { spawn: secondSpawn, exec: requestExec(document), now: () => NOW }
  );
  assert.equal(secondSpawn.calls.length, 0, "an answered ask is not looked at a second time");
  assert.equal(second.record.close_requests.taken, null);
  assert.match(second.record.reason, /Layer 1 calls could not be read/, "the run carried on to the market and refused there");
});

test("the log is read from the published branch, and the checkout's own copy is what a machine with no remote falls back on", () => {
  const dir = tempDir();
  const copied = path.join(dir, "data", "live-trading-close-request.json");
  withRequestLog(dir, copied);
  const spawn = fakeSpawn({
    status: { positions: [{ ticket: 278466300, symbol: "BTCUSD", side: "buy", magic: ORDER_MAGIC, volume: 0.01, price_open: 84500 }] },
    send: { exitCode: 0, stdout: closedStdout() }
  });
  const offline = runOnce(
    optionsFor(dir, {
      published: dir,
      confirmLive: true,
      lane: "ftmo-1",
      closeRequests: "data/live-trading-close-request.json"
    }),
    { spawn, exec: requestExec("", { fetchFails: true, showFails: true }), now: () => NOW }
  );
  assert.equal(offline.record.status, "closed", "the ask in the checkout's copy is still answered");
  assert.match(offline.record.close_requests.source, /live-trading-close-request\.json$/, "the checkout's own copy is what was read");
  assert.equal(/FETCH_HEAD/.test(offline.record.close_requests.source), false, "and not the branch, which could not be asked");
  assert.match(offline.record.reason, /in answer to the dashboard's close request/);
});

test("an ask asked on the other lane is written down as another account's and takes nothing out", () => {
  const dir = tempDir();
  const spawn = fakeSpawn({
    status: { positions: [{ ticket: 278466300, symbol: "BTCUSD", side: "buy", magic: ORDER_MAGIC, volume: 0.01, price_open: 84500 }] }
  });
  // The same published log carries a row from account 2. This loop runs lane 1, so the row is not its own: it
  // says so, writes that down once, and sends nothing - the account's own ticket is still there afterwards.
  const document = requestDocument([askRow({ lane: "ftmo-2", masked: "***777" })]);
  const tick = runOnce(
    optionsFor(dir, { confirmLive: true, lane: "ftmo-1", closeRequests: "data/live-trading-close-request.json" }),
    { spawn, exec: requestExec(document), now: () => NOW }
  );
  assert.equal(tick.record.close_requests.taken, null);
  assert.equal(tick.record.close_requests.answered[0].outcome, "foreign_account");
  assert.match(tick.record.close_requests.answered[0].reason, /asked on lane ftmo-2/);
  assert.equal(spawn.calls.filter(call => call.args.includes("close")).length, 0, "nothing was sent");
  const held = readState(path.join(dir, "trader-state.json"));
  assert.equal(held.close_requests.length, 1);
  assert.equal(held.close_requests[0].outcome, "foreign_account");
  assert.equal(held.close_requests[0].account.lane, "ftmo-2", "the answer names whose row it was");

  // A second tick does not write the same answer again: an answer is one row, like a close.
  const again = runOnce(
    optionsFor(dir, { confirmLive: true, lane: "ftmo-1", closeRequests: "data/live-trading-close-request.json" }),
    { spawn: fakeSpawn(), exec: requestExec(document), now: () => NOW }
  );
  assert.equal(again.record.close_requests.answered.length, 0);
});

test("an ask whose account the terminal does not report is refused even on the right lane", () => {
  const dir = tempDir();
  // The row names lane 1 but a login the terminal does not have - a copied row, or a terminal logged into the
  // other account since the ask was written. The account identity, not the lane alone, is what decides it.
  const spawn = fakeSpawn({
    status: {
      account: { login_masked: "***999", server: "FTMO-Server" },
      positions: [{ ticket: 278466300, symbol: "BTCUSD", side: "buy", magic: ORDER_MAGIC, volume: 0.01, price_open: 84500 }]
    }
  });
  const tick = runOnce(
    optionsFor(dir, { confirmLive: true, lane: "ftmo-1", closeRequests: "data/live-trading-close-request.json" }),
    { spawn, exec: requestExec(requestDocument([askRow()])), now: () => NOW }
  );
  assert.equal(tick.record.close_requests.taken.outcome, "foreign_account");
  assert.match(tick.record.close_requests.taken.reason, /\*\*\*614.*\*\*\*999/);
  assert.equal(spawn.calls.filter(call => call.args.includes("close")).length, 0, "nothing was sent");
});

test("an ask already answered through a close this lane wrote is refused as a replay, once", () => {
  const dir = tempDir();
  const row = askRow();
  fs.mkdirSync(path.join(dir, "data"), { recursive: true });
  // The state holds the close that came from this id, but not the answer row itself: the tick after the close
  // knows the ask is spent, says so once, and neither acts on it nor writes that answer every five minutes.
  fs.writeFileSync(
    path.join(dir, "trader-state.json"),
    `${JSON.stringify({
      placements: [],
      closes: [{ ticket: row.ticket, symbol: row.symbol, action: "close", done: true, done_at_utc: "2026-10-05T05:30:00.000Z", request_id: row.request_id }]
    }, null, 2)}\n`,
    "utf8"
  );
  const spawn = fakeSpawn();
  const tick = runOnce(
    optionsFor(dir, { confirmLive: true, lane: "ftmo-1", closeRequests: "data/live-trading-close-request.json" }),
    { spawn, exec: requestExec(requestDocument([row])), now: () => NOW }
  );
  assert.equal(tick.record.close_requests.taken, null, "an answered ask is not acted on again");
  assert.equal(tick.record.close_requests.answered[0].outcome, "replay");
  assert.equal(spawn.calls.filter(call => call.args.includes("close")).length, 0);
  const held = readState(path.join(dir, "trader-state.json"));
  assert.equal(held.close_requests.length, 1);
  assert.equal(held.close_requests[0].outcome, "replay");
  const next = runOnce(
    optionsFor(dir, { confirmLive: true, lane: "ftmo-1", closeRequests: "data/live-trading-close-request.json" }),
    { spawn: fakeSpawn(), exec: requestExec(requestDocument([row])), now: () => NOW }
  );
  assert.equal(next.record.close_requests.answered.length, 0, "the replay is written once, not every tick");
});

test("a loop that was not told its lane cannot claim an ask, and says why", () => {
  const dir = tempDir();
  const spawn = fakeSpawn();
  const tick = runOnce(
    optionsFor(dir, { confirmLive: true, closeRequests: "data/live-trading-close-request.json" }),
    { spawn, exec: requestExec(requestDocument([askRow()])), now: () => NOW }
  );
  assert.match(tick.record.close_requests.error, /was not told which lane/);
  assert.equal(tick.record.close_requests.taken, null);
  assert.equal(spawn.calls.filter(call => call.args.includes("close")).length, 0, "nothing was sent");
});

test("a log that cannot be read is a note in the record rather than a refusal, and off means no read at all", () => {
  const dir = tempDir();
  writeFixtures(dir);
  const brokenSpawn = fakeSpawn();
  const broken = runOnce(
    optionsFor(dir, { confirmLive: true, lane: "ftmo-1", closeRequests: "data/live-trading-close-request.json" }),
    { spawn: brokenSpawn, exec: requestExec("{\"schema_version\":\"l2l-levels-v1\"}"), now: () => NOW }
  );
  assert.equal(broken.record.status, "placed", "a log the loop cannot read does not stop it trading");
  assert.equal(broken.record.close_requests.published, null);
  assert.match(broken.record.close_requests.error, /not a close-request document/);
  assert.equal(broken.record.close_requests.taken, null);

  const offSpawn = fakeSpawn();
  const off = runOnce(optionsFor(dir, { confirmLive: true }), { spawn: offSpawn, exec: unreachableExec(), now: () => NOW });
  assert.equal(off.record.close_requests.enabled, false, "off is stated rather than left to be guessed at");
  assert.equal(off.record.status, "placed");
});

function unreachableExec() {
  return () => {
    throw new Error("the close-request log is off, so no git call may happen");
  };
}

test("the three new command-line switches are read, and the defaults are the published branch and the page's path", () => {
  assert.equal(parseArgs(["--once"]).closeRequests, "data/live-trading-close-request.json");
  assert.equal(parseArgs(["--once"]).requestsRemote, "origin");
  assert.equal(parseArgs(["--once"]).requestsBranch, "main");
  assert.equal(parseArgs(["--once", "--close-requests", "off"]).closeRequests, "off");
  assert.equal(parseArgs(["--once", "--close-requests", "tmp/asks.json"]).closeRequests, "tmp/asks.json");
  assert.equal(parseArgs(["--once", "--requests-remote", "upstream"]).requestsRemote, "upstream");
  assert.equal(parseArgs(["--once", "--requests-branch", "release"]).requestsBranch, "release");
  assert.throws(() => parseArgs(["--once", "--close-requests"]), UsageError);
});


test("a stop move the tool refused does not spend the rung, and the next run asks again", () => {
  const dir = tempDir();
  stateWithPlacement(dir);
  writeFixtures(dir, { feed: feedFixture({ close: 84950, closedTrades: [pricedFee()] }) });
  const refusal = JSON.stringify({
    at_utc: new Date(NOW).toISOString(),
    tool: ORDER_TOOL_RELATIVE,
    action: "modify",
    plan: { action: "modify", ticket: 278466201, stop_loss: 84500 },
    refused: true,
    message: "refused: the new stop sits 0.0 from the market and BTCUSD will not accept a level closer than 5.0 to it; nothing was sent.",
    note: "nothing was sent; this record is the whole of what happened."
  });
  const spawn = fakeSpawn({
    status: { positions: [{ ticket: 278466201, symbol: "BTCUSD", side: "buy", magic: ORDER_MAGIC, volume: 0.01, price_open: 84500, stop_loss: 84300 }] },
    send: { exitCode: 3, stdout: `refused: the new stop sits too close to the market\n${refusal}\n` }
  });
  const { code, record } = runOnce(optionsFor(dir, { confirmLive: true }), { spawn, now: () => NOW });

  assert.equal(code, 0, "the market saying no is not a cadence that has broken");
  assert.equal(record.status, "refused");
  assert.equal(record.stops.moves[0].refused, true);
  assert.equal(record.stops.moves[0].moved, false);
  assert.match(record.stops.moves[0].tool_reason, /will not accept a level closer than/);
  assert.match(record.reason, /no rung was spent/);
  assert.equal(readState(path.join(dir, "trader-state.json")).moves.length, 0, "the trade keeps the stop it was placed with");

  // The rung belongs to the terminal's own answer: a request it refused has not moved anything, so the next run asks
  // again rather than leaving the trade carrying the stop it was placed with for good.
  const againSpawn = fakeSpawn({
    status: { positions: [{ ticket: 278466201, symbol: "BTCUSD", side: "buy", magic: ORDER_MAGIC, volume: 0.01, price_open: 84500, stop_loss: 84300 }] },
    send: { exitCode: 0, stdout: modifiedStdout() }
  });
  const again = runOnce(optionsFor(dir, { confirmLive: true }), { spawn: againSpawn, now: () => NOW });
  assert.equal(again.record.stops.rows[0].decision, "move");
  assert.equal(again.record.status, "stop_moved");
  assert.equal(readState(path.join(dir, "trader-state.json")).moves.length, 1);
});


// The daily cap is a London session, not a UTC day and not the broker's midnight: 05:00 to 05:00 London, the window
// the strategy's own levels are judged in (owner, 2026-12-06). The instants below state both offsets and both clock
// changes, because a boundary that is right in winter and wrong in summer is not a boundary.
test("the daily cap counts placements in the 05:00-to-05:00 London session, DST included", () => {
  assert.equal(TRADE_DAY_TIMEZONE, "Europe/London");
  assert.equal(TRADE_DAY_START_HOUR, 5);

  // Winter: London is UTC+0, so the session opens at 05:00Z on the 15th and runs to 05:00Z on the 16th.
  const winterLate = "2026-01-15T05:30:00.000Z";
  assert.equal(tradeDayKey(winterLate), "2026-01-15");
  assert.equal(tradeDayKey("2026-01-15T04:55:00Z"), "2026-01-14", "before the boundary is still the day before");
  assert.equal(tradeDayKey("2026-01-15T05:00:00Z"), "2026-01-15");
  const winterState = { placements: [{ symbol: "BTCUSD", placed: true, placed_at_utc: winterLate }] };
  // 04:10Z on the 16th is still inside the session that opened at 05:00Z on the 15th - and it is *not* the same UTC
  // day as the placement, which is the case a midnight counter gets wrong.
  assert.equal(placementsToday(winterState, Date.parse("2026-01-16T04:10:00Z")), 1);
  assert.equal(placementsToday(winterState, Date.parse("2026-01-16T05:10:00Z")), 0);
  assert.equal(placementsToday(winterState, Date.parse("2026-01-15T04:50:00Z")), 0);

  // Summer: London is UTC+1, so the same wall-clock hour arrives at 04:00Z instead.
  const summerLate = "2026-07-14T04:30:00.000Z";
  assert.equal(tradeDayKey(summerLate), "2026-07-14");
  assert.equal(tradeDayKey("2026-07-14T03:55:00Z"), "2026-07-13");
  assert.equal(placementsToday({ placements: [{ placed: true, placed_at_utc: summerLate }] }, Date.parse("2026-07-15T03:30:00Z")), 1);
  assert.equal(placementsToday({ placements: [{ placed: true, placed_at_utc: summerLate }] }, Date.parse("2026-07-15T04:30:00Z")), 0);

  // Spring forward, 2026-03-29 (01:00Z jumps 01:00 GMT to 02:00 BST): the session that opens that morning opens at
  // 05:00 BST, which is 04:00Z, and the session before it opened at 05:00Z. The changeover session is 23 hours long.
  assert.equal(tradeDayKey("2026-03-29T03:59:00Z"), "2026-03-28");
  assert.equal(tradeDayKey("2026-03-29T04:00:00Z"), "2026-03-29");
  assert.equal(tradeDayKey("2026-03-28T05:00:00Z"), "2026-03-28");
  // Autumn back, 2026-10-25 (01:00Z takes 02:00 BST back to 01:00 GMT): the repeated hour stays one session, and the
  // session that opens that morning opens at 05:00 GMT, which is 05:00Z. That one is 25 hours long.
  assert.equal(tradeDayKey("2026-10-24T03:59:00Z"), "2026-10-23");
  assert.equal(tradeDayKey("2026-10-24T04:00:00Z"), "2026-10-24");
  assert.equal(tradeDayKey("2026-10-25T00:59:00Z"), "2026-10-24");
  assert.equal(tradeDayKey("2026-10-25T01:30:00Z"), "2026-10-24", "the repeated hour is still the same session");
  assert.equal(tradeDayKey("2026-10-25T04:59:00Z"), "2026-10-24");
  assert.equal(tradeDayKey("2026-10-25T05:00:00Z"), "2026-10-25");

  // A placement whose stamp cannot be read is not one of today's, and a re-entry is still not a trade the day
  // opened: both rules the UTC counter had are kept rather than lost in the change of clock.
  const unreadable = { placements: [{ placed: true, placed_at_utc: null }, { placed: true, placed_at_utc: "not a date" }] };
  assert.equal(tradeDayKey(null), null);
  assert.equal(tradeDayKey(""), null);
  assert.equal(placementsToday(unreadable, Date.parse("2026-10-05T06:00:00Z")), 0);
  const mixed = {
    placements: [
      { placed: true, placed_at_utc: "2026-10-05T05:00:00Z" },
      { placed: true, reentry: true, placed_at_utc: "2026-10-05T05:30:00Z" }
    ]
  };
  assert.equal(placementsToday(mixed, Date.parse("2026-10-05T06:00:00Z")), 1);
});

// The count is on the row the loop writes as well as in the decision, so a reader of the log knows which session the
// number belongs to, on whose clock, and where that session's two ends fell - without inferring any of it.
test("the run record states the trade day, its clock and both ends of the window", () => {
  const dir = tempDir();
  const spawn = fakeSpawn({ status: { positions: [], orders: [], history: [] } });
  const result = runOnce(optionsFor(dir, {}), { spawn, now: () => NOW });
  assert.equal(result.record.caps.trade_day, "2026-10-05");
  assert.equal(result.record.caps.trade_day_timezone, "Europe/London");
  assert.equal(result.record.caps.trade_day_start_hour, 5);
  assert.equal(result.record.caps.trade_day_basis, "london-05:00");
  assert.equal(result.record.caps.trade_day_window.start_utc, "2026-10-05T04:00:00.000Z", "05:00 BST");
  assert.equal(result.record.caps.trade_day_window.end_utc, "2026-10-06T04:00:00.000Z");
  // The owner removed the daily entry limit on 2026-11-14, so the record says no cap rather than four: the day and
  // its clock are still stated, because the count beside them is reporting rather than a gate.
  assert.equal(result.record.caps.max_per_day, null);
});

// Arming belongs to the registration, not to the file's defaults. The script that registers the live task must not
// rewrite the wrapper the scheduler runs unless it is really registering one: on 2026-10-24 a read-only inspection
// did, the production wrapper lost --confirm-live, --max-open 1 and --expire-minutes 30, and the task went on logging
// a tidy "planned" line for two days. These assertions hold the order that prevents a repeat, and the backup that
// makes a disarm reversible if it ever happens again.
test("the registration script rewrites the live wrapper only when it registers, and keeps the one it replaces", () => {
  const registrationSource = fs.readFileSync(
    path.join(repoRoot, "scripts", "register-live-trading-trader-task.ps1"),
    "utf8"
  );
  const showBranch = registrationSource.indexOf("if ($Show) {");
  const testBranch = registrationSource.indexOf("if ($Test) {");
  const liveWrite = registrationSource.indexOf("Write-Wrapper $wrapperPath");
  assert.ok(showBranch > 0, "the script keeps its -Show branch");
  assert.ok(testBranch > 0, "the script keeps its -Test branch");
  assert.ok(liveWrite > showBranch, "-Show is answered before the live wrapper is written");
  assert.ok(liveWrite > testBranch, "-Test is answered before the live wrapper is written");
  assert.match(registrationSource, /live_wrapper_armed/, "the plan states whether the live wrapper is armed");
  assert.match(
    registrationSource,
    /Copy-Item -LiteralPath \$wrapperPath -Destination \$backupPath/,
    "the wrapper being replaced is kept as a backup"
  );
});

// A lane's private identity file is ACL'd to Administrators and SYSTEM, and a task registered at the engine's default
// run level runs with the filtered token in which that group is deny-only: lane 3's first armed tick was refused with
// identity_missing and sent nothing, and the journal shows the refusal rather than a placement. The run level is a
// registration switch so that no existing lane's principal changes because this file did.
test("a lane whose identity file admits Administrators only is registered elevated, and only when asked", () => {
  const source = fs.readFileSync(path.join(repoRoot, "scripts", "register-live-trading-trader-task.ps1"), "utf8");
  assert.match(source, /\[switch\] \$Elevated/, "the run level is a registration flag rather than a default");
  assert.match(source, /run_level\s+=/, "the plan states the run level the registration would write");
  const principalBranch = source.indexOf("$principalArgument = @{}");
  assert.ok(principalBranch > 0, "one place builds the principal the registration carries");
  const elevatedCall = source.indexOf("New-ScheduledTaskPrincipal");
  assert.ok(elevatedCall > principalBranch, "the principal is built where the registration's switch decides it");
  assert.match(
    source.slice(elevatedCall, elevatedCall + 200),
    /-UserId \$elevatedUser -LogonType Interactive -RunLevel Highest/,
    "the elevated branch names the interactive user at Highest"
  );
  assert.equal(
    /-RunLevel Highest/.test(source.slice(0, principalBranch)),
    false,
    "no earlier line asks for Highest, so a registration without the switch is the one it always was"
  );
  assert.match(
    source,
    /-Description \$description @principalArgument/,
    "the task is registered with the principal the switch built, and with nothing when it did not"
  );
});


// two machines can hold the same lane, each with its own lock, and a lock on one of them says nothing about the
// other: the computer name in the heartbeat is the only evidence of which one actually ran. The absolute path
// is deliberately left out, because it would name the operator's Windows profile on a public page.
test("the heartbeat names the host that wrote it and the cadence it sits on", () => {
  const dir = tempDir();
  const spawn = fakeSpawn({ status: { positions: [], orders: [], history: [] } });
  runOnce(optionsFor(dir, {}), { spawn, now: () => NOW });
  const status = JSON.parse(fs.readFileSync(path.join(dir, "trader-status.json"), "utf8"));

  assert.equal(status.host.computer, os.hostname(), "the heartbeat must name the computer that wrote it");
  assert.equal(status.host.platform, process.platform);
  assert.equal(status.host.checkout, path.basename(repoRoot), "the checkout is named by its folder, not by its path");
  assert.equal(status.expected_interval_seconds, 300, "the heartbeat states the cadence the page should judge it on");
  assert.equal(
    JSON.stringify(status.host).includes(repoRoot),
    false,
    "the heartbeat must not publish an absolute path"
  );
});

// A heartbeat that says a loop is alive says nothing about which loop. The host's trader was replaced by hand on
// 2026-11-05 and no record could have shown it: the checkout's HEAD still named the 2026-11-02 commit. Two digests
// travel for two questions: the blob is the version, comparable with `git rev-parse origin/main:<path>` from any
// checkout, and the sha256 is the bytes on this disk, which a checkout converting line endings would state
// differently. Neither is taken on trust - both are recomputed here from the file itself.
test("the heartbeat names the code that wrote it, and the checkout's own label beside it", () => {
  const dir = tempDir();
  const spawn = fakeSpawn({ status: { positions: [], orders: [], history: [] } });
  runOnce(optionsFor(dir, {}), { spawn, now: () => NOW });
  const status = JSON.parse(fs.readFileSync(path.join(dir, "trader-status.json"), "utf8"));
  const ownBytes = fs.readFileSync(path.join(repoRoot, "scripts", "run-live-trading-trader.js"));
  const expected = crypto.createHash("sha256").update(ownBytes).digest("hex");
  const expectedBlob = spawnSync("git", ["-C", repoRoot, "hash-object", "scripts/run-live-trading-trader.js"], {
    encoding: "utf8"
  });

  assert.equal(status.code.script, "scripts/run-live-trading-trader.js", "the block names the file it hashes");
  assert.match(status.code.sha256, /^[0-9a-f]{64}$/, "the digest is a plain sha256 anybody can recompute");
  assert.equal(status.code.sha256, expected, "the digest is of the file that is on disk, not of a fixture");
  assert.equal(
    status.code.git_blob,
    expectedBlob.status === 0 ? String(expectedBlob.stdout).trim() : null,
    "the blob is git's own id for the file, which is the value a commit's tree states"
  );
  assert.equal(
    JSON.stringify(status.code).includes(repoRoot),
    false,
    "the block names the file relatively, so the heartbeat does not publish an absolute path"
  );
  const head = spawnSync("git", ["-C", repoRoot, "rev-parse", "--short", "HEAD"], { encoding: "utf8" });
  const expectedHead = head.status === 0 ? String(head.stdout).trim() : null;
  assert.equal(
    status.code.checkout_head,
    expectedHead,
    "the checkout's HEAD is carried as a label, and is null rather than invented where git cannot answer"
  );
});

// The digest is taken from the bytes handed to it, so the case can use a file with a known answer rather than
// waiting for the loop's own file to change. "abc" is the published sha256 of those three bytes, its git blob is
// `f2ba8f84`, and a git that cannot be run leaves both the blob and the label null rather than guessing.
test("the code digests are what a reader would compute, and a git that cannot run leaves nulls", () => {
  const dir = tempDir();
  const script = path.join(dir, "run-live-trading-trader.js");
  fs.writeFileSync(script, "abc");
  const failing = () => ({ error: new Error("git is not installed"), status: null, stdout: "", stderr: "" });

  const identity = codeIdentity({ scriptPath: script, repoRoot: dir, exec: failing });

  assert.equal(identity.sha256, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(identity.git_blob, null, "the blob comes from git, so no git means no blob");
  assert.equal(identity.checkout_head, null, "a label git could not produce is null, never a guess");
  assert.equal(identity.script, "scripts/run-live-trading-trader.js");

  // The same bytes, with git actually asked: this is the loop's own command against a file whose content the case
  // chose, so the value is git's rather than the loop's reading of git.
  const real = codeIdentity({ scriptPath: script, repoRoot });
  assert.equal(real.git_blob, "f2ba8f84ab5c1bce84a7b441cb1959cfc7093b7f", "git's own id for the three bytes");
  assert.match(real.checkout_head, /^[0-9a-f]{7,40}$/, "the checkout's short HEAD is reported beside it");

  const missing = codeIdentity({ scriptPath: path.join(dir, "absent.js"), repoRoot: dir, exec: failing });
  assert.equal(missing.sha256, null, "a file that cannot be read is null rather than an invented digest");
  assert.equal(missing.git_blob, null);
});

// A self test that can arm is not a test, and a self test that runs against the live state spends the signal
// bar the real loop was about to trade on. The registration script used to pass the registration's own arming
// flag into the wrapper it ran, so `-Arm -Test` could have placed a ticket while proving the launcher.
test("the launcher self test never arms and never runs against the live state", () => {
  const registrationSource = fs.readFileSync(
    path.join(repoRoot, "scripts", "register-live-trading-trader-task.ps1"),
    "utf8"
  );
  const testBranch = registrationSource.slice(
    registrationSource.indexOf("if ($Test) {"),
    registrationSource.indexOf("# The one place the live wrapper is written")
  );
  assert.ok(testBranch.length > 0, "the script keeps its -Test branch");
  assert.equal(/\$armArgument/.test(testBranch), false, "the self test must not reuse the registration's arming flag");
  assert.match(testBranch, /Get-WrapperLines "" \$selfTestPaths/, "the self test runs unarmed with its own paths");
  assert.match(testBranch, /self_test_armed\s+= false/, "the self test says in its output that it is unarmed");
  assert.match(testBranch, /productionBefore = Get-ProductionFingerprint/);
  assert.match(testBranch, /self_test_production_unchanged/);
  assert.match(testBranch, /throw "The self test changed the live wrapper/, "a changed wrapper fails the test");
  assert.match(testBranch, /throw "The self test changed the definition of task/, "a changed task definition fails the test");
  assert.equal(
    /Register-ScheduledTask -TaskName \$TaskName\b/.test(testBranch),
    false,
    "the self test must never register the production task name"
  );
});


// -Show is the inspection an operator runs against a live machine, so the only acceptable proof is that the
// wrapper and the checkout are exactly as they were. This runs the real script against a throwaway checkout
// and compares a hash of the wrapper before and after, rather than trusting a comment that says it is read-only.
test("a read-only -Show leaves the live wrapper and the checkout untouched", { skip: process.platform !== "win32" }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "live-trading-show-"));
  fs.mkdirSync(path.join(dir, "scripts"), { recursive: true });
  fs.mkdirSync(path.join(dir, "tools", "mt5-bridge"), { recursive: true });
  fs.mkdirSync(path.join(dir, "config"), { recursive: true });
  fs.mkdirSync(path.join(dir, "tmp"), { recursive: true });
  fs.copyFileSync(runnerPath, path.join(dir, "scripts", "run-live-trading-trader.js"));
  fs.copyFileSync(
    path.join(repoRoot, "tools", "mt5-bridge", "live-trading-order.py"),
    path.join(dir, "tools", "mt5-bridge", "live-trading-order.py")
  );
  fs.writeFileSync(
    path.join(dir, "config", "live-trading-lanes.json"),
    JSON.stringify({ schema_version: 1, lanes: [{ id: "ftmo-1", label: "FTMO account 1", root: "." }] }, null, 2)
  );
  const wrapperPath = path.join(dir, "tmp", "live-trading-trader-run.cmd");
  const wrapper = [
    "@echo off",
    "rem production wrapper fixture: the flags below are what the page must be able to read back",
    "cd /d \"" + dir + "\"",
    "\"" + process.execPath + "\" \"" + path.join(dir, "scripts", "run-live-trading-trader.js") +
      "\" --once --align --settle-seconds 90 --confirm-live --quiet --lane \"ftmo-1\" --expire-minutes 30 --max-open 1 --max-per-day 4"
  ].join("\r\n");
  fs.writeFileSync(wrapperPath, wrapper + "\r\n", "ascii");
  const digest = () => crypto.createHash("sha256").update(fs.readFileSync(wrapperPath)).digest("hex");
  const before = digest();
  const filesBefore = fs.readdirSync(path.join(dir, "tmp")).sort();

  const run = () => spawnSync("powershell", [
    "-NoProfile",
    "-ExecutionPolicy", "Bypass",
    "-File", path.join(repoRoot, "scripts", "register-live-trading-trader-task.ps1"),
    "-Show",
    "-RepoRoot", dir,
    "-TaskName", "LiveTradingTraderTick019-ReadOnlyProbe"
  ], { encoding: "utf8", timeout: 60000 });

  const first = run();
  assert.equal(first.status, 0, first.stderr || first.stdout);
  assert.match(first.stdout, /armed\s+= false/, "-Show reports the registration it would make, which is unarmed");
  assert.match(first.stdout, /live_wrapper_armed\s+= true/, "-Show reads the arming out of the wrapper that exists");
  assert.match(first.stdout, /max_per_day\s+= unlimited/, "-Show states the registration's own answer - no cap - rather than a hidden default");
  // The wrapper's own flags are not in the plan - the plan is what a registration would write - so -Show names
  // the wrapper by hash instead, which is what the effective-config script reads back in full.
  assert.match(first.stdout, /wrapper_sha256\s+= [a-f0-9]{64}/, "-Show names the wrapper it read, by hash");

  const second = run();
  assert.equal(second.status, 0, second.stderr || second.stdout);
  assert.equal(digest(), before, "the live wrapper must be byte-for-byte what it was");
  assert.deepEqual(fs.readdirSync(path.join(dir, "tmp")).sort(), filesBefore, "a read-only run must add no file to tmp/");
  assert.equal(
    second.stdout.replace(/\r\n/g, "\n"),
    first.stdout.replace(/\r\n/g, "\n"),
    "-Show must answer the same question the same way, with no state of its own"
  );
});


// The ladder's coverage, on the loop's own tick. The publisher maintains the published grid, but a lane must not read a
// ladder that stops short of its own price just because the publisher's cadence has not run since the price moved, so
// the tick plans the same extension in memory before it reads a single entry - and writes nothing, because the
// publisher stays the one writer.
test("the tick extends the ladder in memory to ten lines a side before it reads an entry, and writes no levels", () => {
  const dir = tempDir();
  const written = writeFixtures(dir);
  const before = fs.readFileSync(written.levelsPath, "utf8");
  const spawn = fakeSpawn();
  const { code, record } = runOnce(optionsFor(dir), { spawn, now: () => NOW });

  assert.equal(code, 0, record.reason);
  assert.equal(record.coverage.status, "extended");
  assert.equal(record.coverage.extended, true);
  assert.equal(record.coverage.min_per_side, 10);
  assert.equal(record.coverage.lane, null);
  assert.deepEqual(record.coverage.failures, []);
  assert.deepEqual(record.coverage.entries_withheld, []);

  const btc = record.coverage.rows.find(row => row.symbol === "BTCUSD");
  assert.equal(btc.covered, true);
  assert.ok(btc.above >= 10 && btc.below >= 10, `ten each side, got ${btc.above} up and ${btc.below} down`);
  assert.ok(btc.added_above > 0 && btc.added_below > 0, "the fixture's three lines were short on both sides");

  // Nothing was written into the ladder: the plan is a reading of it, not an edit to it.
  assert.equal(fs.readFileSync(written.levelsPath, "utf8"), before);

  // And the heartbeat states the floor beside the lane, so the page can say the ladder was covered rather than infer it.
  const heartbeat = JSON.parse(fs.readFileSync(path.join(dir, "trader-status.json"), "utf8"));
  assert.equal(heartbeat.coverage.status, "extended");
  assert.equal(heartbeat.coverage.min_per_side, 10);
  assert.deepEqual(heartbeat.coverage.short, []);
  assert.deepEqual(heartbeat.coverage.entries_withheld, []);
});

// The floor withholds entries rather than the whole run. An asset whose ladder cannot be measured and extended is not
// entry-evaluated - it is short, and the rule says so in the heartbeat - while the account is still read and everything
// this loop already has working is still managed. A coverage problem must never be a reason to stop protecting an
// account.
test("an asset whose ladder cannot reach ten lines a side takes no entry, and the account is still read", () => {
  const dir = tempDir();
  const levels = levelsFixture();
  // One generated line with no provenance and no second seed: the plan has no step to repeat, so GOLD cannot be
  // brought to the floor and is stated as short rather than traded on a grid that stops at its price.
  levels.instruments[1].levels = [{ price: 4100.0, role: "derived", label: "derived 4100" }];
  writeFixtures(dir, { levels });
  const spawn = fakeSpawn();
  const { code, record } = runOnce(optionsFor(dir), { spawn, now: () => NOW });

  assert.equal(code, 0, record.reason);
  assert.deepEqual(record.coverage.entries_withheld, ["XAUUSD"]);
  assert.equal(record.coverage.status, "failed");
  const gold = record.coverage.failures.find(failure => failure.symbol === "XAUUSD");
  assert.ok(gold, "the failure names the asset");
  assert.match(gold.reason, /seed/i);

  // GOLD is not read at all this run; the pairs that are covered are, and BTC's ticket is still stated.
  assert.equal(record.rule.rows.some(row => row.symbol === "XAUUSD"), false);
  assert.equal(record.rule.rows.some(row => row.symbol === "BTCUSD"), true);
  // The account was read: the terminal gate ran before any of this, and a short ladder did not skip it.
  assert.equal(spawn.calls[0].args[1], "status");
  assert.equal(record.terminal.account, "***614");
});


// --reentry-sequence, the owner's ruling of 2026-12-01: "the full M5 leave-and-reclaim sequence must be complete
// before entry, but its dip need not start after the previous exit." It is --reentry-crossing's gate with the
// window opened at the first candle of the session rather than at the exit that ended the previous attempt, so
// the put-back is judged on the three legs the rule already reads and on nothing about the exit. The three
// 2026-11-30 put-backs at one gold level are the case it exists for: the 13:24Z fill rested with no completed close
// under the level behind it at all, and the 15:10Z and 18:01Z fills were complete sequences whose dips had begun
// nine and five minutes before the exits they followed.
function sequenceBars(rows) {
  return rows.map(row => ({
    time_utc: row[0],
    open: row[1],
    high: Math.max(row[1], row[2]) + 40,
    low: Math.min(row[1], row[2]) - 40,
    close: row[2]
  }));
}

// A snapshot whose BTC candles are exactly the ones a test names, quoted at the newest of them, so the resting
// check reads the same price the confirming close did.
function feedWithBars(bars, { closedTrades = [], close = null } = {}) {
  const feed = feedFixture({ closedTrades, close: close === null ? bars[bars.length - 1].close : close, previousClose: bars[bars.length - 2].close });
  const btc = feed.instruments.find(row => row.symbol === "BTCUSD");
  btc.m5 = { bars };
  btc.quote = { ...btc.quote, bid: bars[bars.length - 1].close, ask: bars[bars.length - 1].close };
  return feed;
}

// The previous attempt ended at its own stop, which is the ending the level lives through: opened after the
// ticket was placed, closed at a price nearer the stop than the target.
function stoppedTrade({ opened = "2026-10-05T05:02:00+00:00", closed = "2026-10-05T05:20:00+00:00" } = {}) {
  return closedTrade({ price_close: 84320, opened: { time_server: opened, time_utc: opened }, closed: { time_server: closed, time_utc: closed } });
}



test("a put-back with no completed close on the far side of the level is refused, and the candle gate says why", () => {
  const dir = tempDir();
  // The 13:24Z fill's shape: every close this session finished above the 84500 level, so the line was never left
  // and nothing was reclaimed - the ticket that filled had no sequence behind it at all. The three closes are the
  // session's own, and the exit that ended the previous attempt left the trade alive, so this is the put-back path.
  const bars = sequenceBars([
    ["2026-10-05T05:00:00Z", 84560, 84580],
    ["2026-10-05T05:05:00Z", 84580, 84610],
    ["2026-10-05T05:10:00Z", 84610, 84620]
  ]);
  writeFixtures(dir, { feed: feedWithBars(bars, { closedTrades: [stoppedTrade()] }) });
  stateWithPlacement(dir);
  const spawn = fakeSpawn();
  const { code, record } = runOnce(optionsFor(dir, { confirmLive: true, reentrySequence: true }), { spawn, now: () => NOW });

  assert.equal(code, 0);
  assert.equal(record.status, "nothing_to_place");
  assert.equal(spawn.calls.length, 1, "nothing was sent");
  const row = record.rule.rows.find(entry => entry.symbol === "BTCUSD");
  assert.equal(row.decision, "skip");
  assert.equal(row.trade.crossing.crossed, false);
  assert.equal(row.trade.crossing.since_basis, "session");
  assert.match(row.reason, /the level was approached and touched but never left/);
  // And the lane's rule is stated in the heartbeat rather than only in the task's command line.
  assert.equal(record.strategy.reentry, "sequence");
  assert.equal(record.strategy.deviation_guard, true);
  assert.equal(record.strategy.deviation_guard_window, "session");
});

test("a sequence whose dip began before the previous exit is placed, and the same fixture is refused by the exit window", () => {
  const dir = tempDir();
  // The 15:10Z and 18:01Z fills' shape: the level was held, left by 80 points and reclaimed - and all three closes
  // finished before the exit that ended the previous attempt at 05:20, because the dip that set them up began while
  // the stopped trade was still open. The owner's sentence of 2026-12-01 is that this is still the sequence: only
  // its completion before the entry is required, not that its dip began after the exit.
  const bars = sequenceBars([
    ["2026-10-05T05:00:00Z", 84520, 84580],
    ["2026-10-05T05:05:00Z", 84580, 84420],
    ["2026-10-05T05:10:00Z", 84420, 84620]
  ]);
  const feed = feedWithBars(bars, { closedTrades: [stoppedTrade({ closed: "2026-10-05T05:20:00+00:00" })] });

  // The exit window refuses it: the confirming close finished at 05:15, before the 05:20 exit, so it cannot confirm
  // a crossing after that exit. This is the reading the owner ruled out on 2026-12-01 - it would have thrown away a
  // complete sequence because of when the previous trade happened to end.
  const exitWindowDir = tempDir();
  writeFixtures(exitWindowDir, { feed });
  stateWithPlacement(exitWindowDir);
  const refused = runOnce(optionsFor(exitWindowDir, { confirmLive: true, reentryCrossing: true }), { spawn: fakeSpawn(), now: () => NOW });
  const refusedRow = refused.record.rule.rows.find(entry => entry.symbol === "BTCUSD");
  assert.equal(refused.record.status, "nothing_to_place");
  assert.equal(refusedRow.decision, "skip");
  assert.equal(refusedRow.trade.crossing.crossed, false);
  assert.match(refusedRow.reason, /not after/);

  // The session window places it: the same three closes, judged against the session's first candle.
  writeFixtures(dir, { feed });
  stateWithPlacement(dir);
  const spawn = fakeSpawn();
  const { code, record } = runOnce(optionsFor(dir, { confirmLive: true, reentrySequence: true }), { spawn, now: () => NOW });

  assert.equal(code, 0, `${record.status}: ${record.reason}`);
  assert.equal(record.status, "placed");
  const row = record.rule.rows.find(entry => entry.symbol === "BTCUSD");
  assert.equal(row.decision, "place");
  assert.equal(row.reentry, true);
  assert.equal(row.trade.crossing.crossed, true);
  assert.equal(row.trade.crossing.bar_time_utc, "2026-10-05T05:10:00Z");
  assert.equal(row.trade.last_exit_utc, "2026-10-05T05:20:00.000Z");
  assert.equal(row.trade.ended, false);
  // The ticket is still the same trade put back at the same level, and the day's count of opened trades does not
  // move when one is put back: the run that placed nothing and the run that placed agree on it.
  assert.equal(record.rule.taken_today, refused.record.rule.taken_today);
});



test("without the flag the level is still put back whatever the candles are doing, which is the rule that filled at 13:24", () => {
  const dir = tempDir();
  // The same no-sequence fixture as above with no flag: lane 1's rule to date, and the reading the owner asked to
  // have corrected rather than to keep. It is asserted here so the change is known to be opt-in and the lane's
  // behaviour cannot move without the flag being on its task.
  const bars = sequenceBars([
    ["2026-10-05T05:00:00Z", 84560, 84580],
    ["2026-10-05T05:05:00Z", 84580, 84610],
    ["2026-10-05T05:10:00Z", 84610, 84620]
  ]);
  writeFixtures(dir, { feed: feedWithBars(bars, { closedTrades: [stoppedTrade()] }) });
  stateWithPlacement(dir);
  const spawn = fakeSpawn();
  const { code, record } = runOnce(optionsFor(dir, { confirmLive: true }), { spawn, now: () => NOW });

  assert.equal(code, 0);
  const row = record.rule.rows.find(entry => entry.symbol === "BTCUSD");
  assert.equal(row.decision, "place");
  assert.equal(row.trade.crossing, null, "no candle is asked for without the flag");
  assert.equal(record.strategy.reentry, "level");
  assert.equal(record.strategy.deviation_guard_window, null);
});

test("the blind lane refuses --reentry-sequence rather than stating a second gate for the same read", () => {
  assert.throws(
    () => parseArgs(["--blind", "--reentry-sequence"]),
    error => error instanceof UsageError && /pass --blind alone rather than both/.test(error.message)
  );
  assert.equal(parseArgs(["--reentry-sequence"]).reentrySequence, true);
  assert.equal(parseArgs([]).reentrySequence, false, "a lane that names no flag keeps its level back as it always has");
});

test("the session's first candle is where the sequence window opens, and an instant that cannot be read has none", () => {
  // London is the loop's own clock, so 06:00Z on 5 October is 07:00 BST and the session began at 05:00 BST, which is
  // 04:00Z - on the same five-minute grid the candles are published on.
  assert.equal(new Date(SESSION_START(Date.parse("2026-10-05T06:00:00Z"))).toISOString(), "2026-10-05T04:00:00.000Z");
  assert.equal(new Date(SESSION_START(Date.parse("2026-10-05T23:00:00Z"))).toISOString(), "2026-10-05T04:00:00.000Z");
  // After the clocks go back the same wall-clock hour is 05:00Z: the boundary is the platform's arithmetic, not a
  // stored offset.
  assert.equal(new Date(SESSION_START(Date.parse("2026-10-26T06:00:00Z"))).toISOString(), "2026-10-26T05:00:00.000Z");
  assert.equal(SESSION_START(Number.NaN), null);
  assert.equal(SESSION_START("not a time"), null);
});

test("a reclaim price walked up to over several closes still counts, which the two-candle crossing gate would refuse", () => {
  const dir = tempDir();
  // 84500 held at 05:00, left at 05:05, and reclaimed by a close at 05:10 that the next close carried on above.
  // The three legs are complete and the newest close is back above the level - the owner's requirement of
  // 2026-12-01 - but `crossedSince`'s two-candle event is not there, because the newest close finished above the
  // level after a close that had already come back: exactly the shape of the 15:10Z and 18:01Z fills of 2026-11-30,
  // whose reclaims both had a close above the level in front of them. A gate that refused this would have thrown
  // away the two fills the owner keeps as valid.
  const bars = sequenceBars([
    ["2026-10-05T05:00:00Z", 84520, 84580],
    ["2026-10-05T05:05:00Z", 84580, 84420],
    ["2026-10-05T05:10:00Z", 84420, 84600],
    ["2026-10-05T05:15:00Z", 84600, 84620]
  ]);
  const feed = feedWithBars(bars, { closedTrades: [stoppedTrade({ closed: "2026-10-05T05:30:00+00:00" })] });

  // The two-candle gate refuses it: the newest close came back across the line and the one before it had already
  // finished above it, so on that reading nothing was crossed.
  const crossingDir = tempDir();
  writeFixtures(crossingDir, { feed });
  stateWithPlacement(crossingDir);
  const refused = runOnce(optionsFor(crossingDir, { confirmLive: true, reentryCrossing: true }), { spawn: fakeSpawn(), now: () => NOW });
  assert.equal(refused.record.status, "nothing_to_place");

  // The sequence gate places it, and states the three legs it read.
  writeFixtures(dir, { feed });
  stateWithPlacement(dir);
  const spawn = fakeSpawn();
  const { code, record } = runOnce(optionsFor(dir, { confirmLive: true, reentrySequence: true }), { spawn, now: () => NOW });

  assert.equal(code, 0, `${record.status}: ${record.reason}`);
  assert.equal(record.status, "placed");
  const row = record.rule.rows.find(entry => entry.symbol === "BTCUSD");
  assert.equal(row.decision, "place");
  assert.equal(row.trade.crossing.crossed, true);
  assert.equal(row.trade.crossing.bar_time_utc, "2026-10-05T05:15:00Z");
  assert.equal(row.trade.crossing.previous_bar_time_utc, "2026-10-05T05:05:00Z", "the leg before the reclaim is the excursion");
  assert.equal(row.trade.crossing.since_basis, "session");

test("the breakeven floor is the fill plus the trade's own costs and the +0.25 to be kept, with no execution allowance, and it is refused rather than guessed at", () => {
  // BTCUSD at this lane's own scale: one lot is one unit of the pair, so a 0.01 lot is worth 0.01 per price unit and
  // the point is the cent the ladder is marked in.
  const btc = { symbol: "BTCUSD", digits: 2, point: 0.01, contract_size: 1, stops_level: 0 };
  assert.equal(MIN_BREAKEVEN_NET, 0.25, "the owner's own number is a constant of this file rather than a flag");

  // A long's floor stands past the fill far enough that the gain covers the round-trip commission and the swap already
  // paid, and still leaves the +0.25: 0.2 + 0.05 = 0.25 to pay, 0.5 to make, 50 of price at 0.01 a unit. There is no
  // allowance in that sum: the 20 points the floor used to hold back were removed on 2026-12-05, so the level is the
  // costs and the quarter and nothing else.
  const long = breakevenFloor({ side: "long", entry: 84500, volume: 0.01, instrument: btc, commission: 0.2, swap: -0.05 });
  assert.equal(long.costs.commission, 0.2);
  assert.equal(long.costs.swap, 0.05, "a swap the position has paid is a cost");
  assert.equal(long.costs.slippage, undefined, "and no execution allowance is counted beside it");
  assert.equal(long.costs.total, 0.25);
  assert.equal(long.required, 0.5, "the +0.25 to keep plus the 0.25 this exit costs");
  assert.equal(long.offset, 50);
  assert.equal(long.level, 84550, "written on the pair's own 0.01 grid");
  assert.equal(long.net, 0.25, "and the level it writes leaves exactly the floor, never less");
  assert.equal(long.refusal, null);

  // A short's floor is the same distance the other way round, so the mirror image is the same money.
  const short = breakevenFloor({ side: "short", entry: 84500, volume: 0.01, instrument: btc, commission: 0.2, swap: -0.05 });
  assert.equal(short.level, 84450);
  assert.equal(short.net, 0.25);

  // The same rule on a pair whose contract size is its own: EURUSD is 100,000 a lot, so a 0.01 lot is 1,000 a price
  // unit and a point is 0.00001 - a cent of money. A round trip the account states as 0.06 is 6 points, so the floor is
  // 31 points past a fill of 1.25 on the pair's fifth digit, and the level leaves the same +0.25.
  const eurusd = { symbol: "EURUSD", digits: 5, point: 0.00001, contract_size: 100000, stops_level: 0 };
  const fx = breakevenFloor({ side: "long", entry: 1.25, volume: 0.01, instrument: eurusd, commission: 0.06 });
  assert.equal(fx.money_per_price, 1000, "one price unit on a 0.01 lot is a thousand units of the pair");
  assert.equal(fx.offset, 0.00031, "0.31 of money at a thousand a unit");
  assert.equal(fx.level, 1.25031, "and 31 points, not the 45 the old 20-point allowance made it");
  assert.equal(fx.net, 0.25);
  const fxShort = breakevenFloor({ side: "short", entry: 1.25, volume: 0.01, instrument: eurusd, commission: 0.06 });
  assert.equal(fxShort.level, 1.24969);

  // A bigger size carries a bigger fee, so the level moves out with it: 0.03 lot is 0.03 a price unit, the quarter plus
  // 0.15 of fee is 0.4 to make, which is 13.33 points - so the level is the first whole step that covers it.
  const bigger = breakevenFloor({ side: "long", entry: 84500, volume: 0.03, instrument: btc, commission: 0.15 });
  assert.equal(bigger.required, 0.4);
  assert.equal(bigger.level, 84513.34, "the first step past the requirement, rounded in the trade's favour");
  assert.ok(bigger.net >= MIN_BREAKEVEN_NET, "and the level it writes never leaves less than the floor");
  assert.ok(13.33 * 0.03 - bigger.costs.total < MIN_BREAKEVEN_NET, "one step short would have been short of it");

  // A requirement that does not land on the grid is rounded up in the profitable direction, and the written level is
  // checked again after the digits are applied rather than trusted from the division: on EURUSD 0.4633 of money is
  // 46.33 points, which is not a level, so it is written at the 47th - and the 46th would have been short.
  const oddFee = breakevenFloor({ side: "long", entry: 1.25, volume: 0.01, instrument: eurusd, commission: 0.2133 });
  assert.equal(oddFee.required, 0.4633);
  assert.equal(oddFee.level, 1.25047, "the first whole point past the requirement");
  assert.equal(oddFee.net, 0.26, "slightly more than the quarter, which is what rounding towards profit means");
  assert.ok(0.00046 * 1000 - oddFee.costs.total < MIN_BREAKEVEN_NET, "and one point short would have been short of it");

  // A swap the position has earned is not counted as income: the floor is what the trade keeps when the account
  // stands against it, not a projection of what the carry might be worth.
  const earned = breakevenFloor({ side: "long", entry: 84500, volume: 0.01, instrument: btc, swap: 0.4 });
  assert.equal(earned.costs.swap, 0);
  assert.equal(earned.level, 84525, "25 points: the quarter alone, with a fee the account states as zero");
  assert.equal(earned.net, 0.25);
  // What cannot be measured is refused, and the refusal names the one fact that decided it, so the stop stays put
  // rather than being sent at a level whose cost this loop cannot read.
  const unmeasured = breakevenFloor({ side: "long", entry: 84500, volume: 0.01, instrument: { symbol: "BTCUSD", digits: 2, point: 0.01 } });
  assert.equal(unmeasured.level, null);
  assert.match(unmeasured.refusal, /states no BTCUSD contract size/);
  const noVolume = breakevenFloor({ side: "long", entry: 84500, volume: null, instrument: btc });
  assert.equal(noVolume.level, null);
  assert.match(noVolume.refusal, /states no volume/);
  const noGrid = breakevenFloor({ side: "long", entry: 84500, volume: 0.01, instrument: { symbol: "BTCUSD", digits: 2, contract_size: 1 } });
  assert.equal(noGrid.level, null);
  assert.match(noGrid.refusal, /neither the BTCUSD point nor its tick size/);
  const noSide = breakevenFloor({ entry: 84500, volume: 0.01, instrument: btc });
  assert.equal(noSide.level, null);
  assert.match(noSide.refusal, /states no side/);

  // A fee the account's records do not state is not a fee of nothing: the caller says whether one was read, and an
  // unstated one refuses the level rather than counting it as zero and calling the result breakeven.
  const unstatedFee = breakevenFloor({ side: "long", entry: 84500, volume: 0.01, instrument: btc, commissionObserved: false });
  assert.equal(unstatedFee.level, null);
  assert.equal(unstatedFee.costs, null, "and no cost is published for a level that was not written");
  assert.match(unstatedFee.refusal, /no closed BTCUSD trade states a commission/);
  assert.match(unstatedFee.refusal, /would leave less than the \+0\.25 it is meant to keep/);
  const statedZero = breakevenFloor({ side: "long", entry: 84500, volume: 0.01, instrument: btc, commission: 0, commissionObserved: true });
  assert.equal(statedZero.level, 84525, "a zero the account actually books is a measured zero, so the level stands");

  // The pair's own currency, when the snapshot states one: the floor is money in the account's currency, and nothing
  // here converts, so a pair priced in another one is refused rather than measured at a rate nobody stated.
  const otherCurrency = breakevenFloor({
    side: "long", entry: 84500, volume: 0.01, instrument: { ...btc, currency_profit: "EUR" }, accountCurrency: "USD"
  });
  assert.equal(otherCurrency.level, null);
  assert.match(otherCurrency.refusal, /priced in EUR and the account holds USD/);
  const sameCurrency = breakevenFloor({ side: "long", entry: 84500, volume: 0.01, instrument: { ...btc, currency_profit: "USD" }, accountCurrency: "USD" });
  assert.equal(sameCurrency.level, 84525, "and one quoted in the account's own currency is measured as usual");

  // The commission is the account's own, read per lot from the closed trades the snapshot carries, and taken as the
  // median so one unusual record cannot set the fee for every trade after it. The fee is the round trip the tool books
  // on the entry and the exit deal together, so it enters the floor once and is never counted twice.
  const closed = [
    { symbol: "BTCUSD", volume: 0.02, commission: -0.4 },
    { symbol: "BTCUSD", volume: 0.01, commission: -0.25 },
    { symbol: "XAUUSD", volume: 0.01, commission: -1 }
  ];
  const commission = roundTripCommission(closed, "BTCUSD", 0.01);
  assert.equal(commission.samples, 2, "another pair's fee is not this pair's");
  assert.equal(commission.per_lot, 20);
  assert.equal(commission.money, 0.2);
  assert.deepEqual(
    roundTripCommission([], "BTCUSD", 0.01),
    { per_lot: 0, samples: 0, observed: false, money: 0 },
    "no history is no fee measured - and the record says so rather than showing a zero the floor would read as one"
  );

  // A level is only worth sending where the terminal can hold it: behind the market the way round this trade needs,
  // and at least the pair's own stated stop distance back from the price it would be filled at. Those are execution
  // settings and are untouched by the floor's own arithmetic.
  assert.equal(stopClearsMarket({ side: "long", level: 84550, exitPrice: 84950, instrument: btc }).ok, true);
  assert.equal(stopClearsMarket({ side: "long", level: 84550, exitPrice: 84525, instrument: btc }).ok, false, "a long's stop above the bid would be closed on the spot");
  assert.equal(stopClearsMarket({ side: "short", level: 84450, exitPrice: 84400, instrument: btc }).ok, true);
  const wide = { ...btc, stops_level: 1000 };
  const tight = stopClearsMarket({ side: "long", level: 84550, exitPrice: 84530, instrument: wide });
  assert.equal(tight.ok, false, "a level inside the pair's own stop distance is one the terminal refuses");
  assert.equal(tight.minimum, 10, "which is the stated points on the pair's own point");
  assert.equal(stopClearsMarket({ side: "long", level: 84550, exitPrice: null, instrument: btc }).ok, true, "an unstated quote leaves the distance to the tool");
});

});



test("the breakeven move a run sends writes the floor from the account's own commission and the position's own swap, on every lane", () => {
  const dir = tempDir();
  stateWithPlacement(dir);
  // The account's own closed trades say what a round trip costs on this pair: 0.4 on the 0.01 lot this lane trades.
  writeFixtures(dir, { feed: feedFixture({ close: 84950, closedTrades: [closedTrade({ commission: -0.4, net_profit: -0.3 })] }) });
  const spawn = fakeSpawn({
    status: {
      positions: [{ ticket: 278466201, symbol: "BTCUSD", side: "buy", magic: ORDER_MAGIC, volume: 0.01, price_open: 84500, stop_loss: 84300, swap: -0.1 }]
    },
    send: { exitCode: 0, stdout: modifiedStdout({ stop_loss: 84575 }) }
  });
  const { code, record } = runOnce(optionsFor(dir, { confirmLive: true }), { spawn, now: () => NOW });

  assert.equal(code, 0, `${record.status}: ${record.reason}`);
  const row = record.stops.rows[0];
  assert.equal(row.breakeven_costs.commission, 0.4, "the fee is the account's own record rather than a number this file assumes");
  assert.equal(row.breakeven_costs.swap, 0.1, "and the swap this position has already paid is added to it");
  assert.equal(row.breakeven_costs.total, 0.5);
  assert.equal(row.breakeven_costs.required, 0.75, "the +0.25 to keep plus the 0.5 this exit costs");
  assert.equal(row.breakeven_stop, 84575, "the fill plus 75 of price, which is 0.75 at 0.01 a unit");
  assert.equal(row.breakeven_net, 0.25);
  assert.equal(row.new_stop, 84575);
  assert.equal(record.stops.moves[0].moved, true);
  assert.equal(flagMap(spawn.calls[1].args)["--stop-loss"], "84575");
  assert.match(row.reason, /leaves \+0.25 after the 0.5 this exit costs \(commission 0.4 booked on the entry and the exit, swap 0.1 already paid\)/);

  // The same position at the same costs gets the same level under the half lane's magic: the magic decides which
  // positions this path is responsible for, not what a breakeven stop is worth. The blind L2L lane reaches this same
  // review through the same run, so what this asserts is that no lane carries an arithmetic of its own.
  const levels = [ORDER_MAGIC, HALF_LANE_MAGIC].map(magic => stopReview({
    live: { positions: [{ ticket: 278466201, symbol: "BTCUSD", side: "buy", magic, volume: 0.01, price_open: 84500, swap: -0.1, opened: { time_utc: "2026-10-05T05:05:00.000Z" } }] },
    joined: joinLevels(feedFixture({ close: 84950 }), levelsFixture()),
    state: { placements: [stateWithPlacement(dir)] },
    magic,
    closedTrades: [closedTrade({ commission: -0.4 })]
  })[0].breakeven_stop);
  assert.deepEqual(levels, [84575, 84575], "one floor for lane 1 and the half lane alike");
});

test("a fill the snapshot cannot date is written down by the run that first sees it, and the next run measures from there", () => {
  // The terminal states no open time for this position and the feed carries no row for it, so this run cannot tell the
  // prices printed before the fill from the ones after it. It records the instant it first saw the ticket as a
  // position - at or after the fill, never before - and sends nothing. The next run opens its window there.
  const dir = tempDir();
  stateWithPlacement(dir);
  writeFixtures(dir, { feed: feedFixture({ close: 84950, closedTrades: [pricedFee()] }) });
  const undated = { ticket: 278466201, symbol: "BTCUSD", side: "buy", magic: ORDER_MAGIC, volume: 0.01, price_open: 84500, stop_loss: 84300, opened: null };
  const spawn = fakeSpawn({ status: { positions: [undated] }, send: { exitCode: 0, stdout: modifiedStdout() } });
  const first = runOnce(optionsFor(dir, { confirmLive: true }), { spawn, now: () => NOW }).record;

  assert.equal(first.stops.rows[0].decision, "keep");
  assert.equal(first.stops.rows[0].fill_at_utc, null);
  assert.match(first.stops.rows[0].reason, /first run to see this ticket as a position/);
  assert.equal(first.state.written, true, "the sighting is written even though nothing was sent");
  assert.equal(first.state.fills_held, 1);
  assert.deepEqual(spawn.calls.map(call => call.args[1]), ["status"], "no amendment is attempted on a market this run cannot date");
  const written = readState(path.join(dir, "trader-state.json"));
  assert.equal(written.fills["278466201"].seen_at_utc, new Date(NOW).toISOString());
  assert.equal(written.fills["278466201"].initial_stop, 84300, "with the stop the trade was placed with, so the next run has its R");
  assert.equal(written.moves.length, 0);

  // The next run reads the sighting back, measures from it - the fixture's bars are older than that instant, so the
  // quote is the only reading - and takes the stop to the floor.
  const secondSpawn = fakeSpawn({
    status: { positions: [undated] },
    send: { exitCode: 0, stdout: modifiedStdout() }
  });
  const second = runOnce(optionsFor(dir, { confirmLive: true }), { spawn: secondSpawn, now: () => NOW }).record;
  assert.equal(second.status, "stop_moved");
  assert.equal(second.stops.rows[0].fill_at_utc, new Date(NOW).toISOString());
  assert.match(second.stops.rows[0].fill_basis, /first saw this ticket as a position/);
  assert.equal(second.stops.moves[0].new_stop, 84550);
  assert.equal(readState(path.join(dir, "trader-state.json")).moves.length, 1);
});

test("a set-up the session has already answered is retired on the state file and read back after a restart", () => {
  // The retirement is the session's own memory rather than this run's: it is written where the placements are, it
  // survives a restart, and a refreshed signal for the same level, direction and target reads it back.
  const dir = tempDir();
  const retirement = {
    symbol: "BTCUSD",
    side: "long",
    level: 84500,
    target: 85500,
    session: tradeDayKey(NOW),
    session_start_utc: new Date(SESSION_START(NOW)).toISOString(),
    first_touch_utc: "2026-10-05T02:05:00.000Z",
    retired_at_utc: new Date(NOW).toISOString(),
    bars_in_session: 20,
    reason: "the fixture session reached the target"
  };
  writeState(path.join(dir, "trader-state.json"), { placements: [], retired: [retirement] });
  const back = readState(path.join(dir, "trader-state.json"));
  assert.equal(back.retired.length, 1);
  assert.equal(back.retired[0].first_touch_utc, "2026-10-05T02:05:00.000Z");
  assert.equal(back.retired[0].session, tradeDayKey(NOW));
  assert.deepEqual(back.fills, {}, "and a file that has never seen a fill keeps the shape it had");
});


// ---- The owner's instruction of 2026-12-08 ----------------------------------------------------------------
// FTMO 1 keeps the level a stop-out leaves standing and the session's stop is its target; FTMO 2's reservation is
// not indefinite, but a replacement may only sit inside one full spacing either side of the main L2L line nearest
// the 05:00 London opening price; the blind lane re-selects its own pair and keeps invalidated set-ups dead. The
// boundary is the one number the owner was asked for on 2026-12-08, and his answer named the reference: the line,
// not the price. His worked example is XAUUSD that morning - 05:00 open 3775.23, main ladder 3568.67 to 3926.07 in
// steps of 71.48, nearest main line 3783.11 - so the range is 3711.63 to 3854.59 from the line, and these tests
// hold the code to it.
const GOLD_LADDER = [3568.67, 3640.15, 3711.63, 3783.11, 3854.59, 3926.07];

// The session's opening bar and the quote that follows it: the opening price is the owner's own 3775.23, and the
// ladder is the gold one above, so the reading below is the example rather than a shape like it.
function goldInstrument({ open = 3775.23, bars = null } = {}) {
  const rows = bars || [
    { time_utc: "2026-12-08T05:00:00+00:00", open, high: open + 4, low: open - 3, close: open + 2 },
    { time_utc: "2026-12-08T05:05:00+00:00", open: open + 2, high: open + 3, low: open - 1, close: open + 1 }
  ];
  return {
    symbol: "XAUUSD",
    dashboard_asset: "GOLD",
    digits: 2,
    point: 0.01,
    levels: GOLD_LADDER.map(price => ({ price, role: "seed", label: `seed ${price}` })),
    quote: { bid: open + 1, ask: open + 1 },
    m5: { bars: rows }
  };
}

// The session the example belongs to: 05:00 London on 8 December is 05:00Z, because London is on GMT in December.
const GOLD_SESSION_START = Date.parse("2026-12-08T05:00:00Z");

test("the morning boundary is the main line nearest the 05:00 price, one full spacing either side of it", () => {
  const instrument = goldInstrument();
  const bar = sessionOpeningBar({ instrument, sessionStartMs: GOLD_SESSION_START });
  assert.equal(bar.basis, "opening-bar", "the candle that starts at the session's own first instant is the price");
  assert.equal(bar.price, 3775.23);
  const boundary = morningBoundary({ symbol: "XAUUSD", instrument, sessionStartMs: GOLD_SESSION_START });
  assert.equal(boundary.reference_price, 3775.23);
  assert.equal(boundary.reference_level, 3783.11, "the line, not the price: the owner's answer of 2026-12-08");
  assert.equal(boundary.reference_side, "line-above-price", "the line the price sits nearest is above it");
  assert.equal(boundary.spacing, 71.48, "one full main-line spacing, measured where the price is");
  assert.equal(boundary.lower, 3711.63);
  assert.equal(boundary.upper, 3854.59);
  assert.equal(boundary.ladder_lines, 6);
  assert.match(boundary.reason, /both ends included/);
});



test("a session whose opening candle is not in the snapshot states why, rather than inventing a reference", () => {
  // The bars all predate the session and the snapshot carries none inside it: the price the pair opened at cannot
  // be read, so neither the line nearest it nor the spacing around it can be stated. That is a reading no ticket
  // may be priced against, and it is a different fact from the range refusing a set-up.
  const stale = goldInstrument({ bars: [{ time_utc: "2026-12-07T04:00:00+00:00", open: 3750, high: 3760, low: 3740, close: 3755 }] });
  const boundary = morningBoundary({ symbol: "XAUUSD", instrument: stale, sessionStartMs: GOLD_SESSION_START });
  assert.equal(boundary.reference_level, undefined);
  assert.match(boundary.missing, /no M5 candle at or after the session's first instant/);
  // A snapshot whose opening candle is missing but whose history reaches into the session uses the first candle it
  // does carry, and states which of the two the price came from.
  const late = goldInstrument({ bars: [{ time_utc: "2026-12-08T05:10:00+00:00", open: 3776.4, high: 3780, low: 3770, close: 3778 }] });
  const fromFirst = morningBoundary({ symbol: "XAUUSD", instrument: late, sessionStartMs: GOLD_SESSION_START });
  assert.equal(fromFirst.reference_basis, "first-bar");
  assert.equal(fromFirst.reference_price, 3776.4);
  assert.equal(fromFirst.reference_level, 3783.11, "the same line the opening candle would have named");
});

test("the morning reference is frozen for the session and read back after a restart", () => {
  const sessionWindow = { key: "2026-12-08", start_ms: GOLD_SESSION_START, start_utc: "2026-12-08T05:00:00.000Z", end_utc: "2026-12-09T05:00:00.000Z" };
  const first = frozenBoundaries({ state: { boundaries: [] }, joined: { instruments: [goldInstrument()] }, sessionWindow, nowMs: GOLD_SESSION_START + 3600000 });
  assert.equal(first.events[0].action, "written");
  assert.equal(first.written.length, 1);
  assert.equal(first.written[0].session, "2026-12-08");
  assert.equal(first.written[0].lower, 3711.63);
  // A later tick reads a market that has travelled and a ladder that has grown a line, and the row it already wrote
  // is the one it prices inside: the reference does not follow price, and a restart does not reselect it.
  const travelled = goldInstrument({ open: 3900 });
  travelled.levels.unshift({ price: 3997.55, role: "derived", label: "derived 3997.55" });
  const second = frozenBoundaries({ state: { boundaries: first.written }, joined: { instruments: [travelled] }, sessionWindow, nowMs: GOLD_SESSION_START + 7200000 });
  assert.equal(second.events[0].action, "kept");
  assert.equal(second.written.length, 0, "nothing is rewritten");
  assert.equal(second.rows.XAUUSD.reference_level, 3783.11, "the line the morning fixed, not the one 3900 is nearest");
  assert.equal(second.rows.XAUUSD.upper, 3854.59);
  // A row from an earlier session is not this session's boundary: the reading is taken again.
  const nextSession = { ...sessionWindow, key: "2026-12-09", start_ms: GOLD_SESSION_START + 86400000 };
  const nextMorning = goldInstrument({ bars: [{ time_utc: "2026-12-09T05:00:00+00:00", open: 3900, high: 3904, low: 3897, close: 3901 }] });
  const third = frozenBoundaries({ state: { boundaries: first.written }, joined: { instruments: [nextMorning] }, sessionWindow: nextSession, nowMs: nextSession.start_ms + 60000 });
  assert.equal(third.events[0].action, "written");
  assert.equal(third.rows.XAUUSD.reference_level, 3926.07, "the next morning's own line, read at its own price");
  assert.equal(third.written[0].session, "2026-12-09");
});

// The reading `lib/l2l_strategy.js`'s `buildPlan()` hands the trader when it states a confirmed set-up, in the shape it
// actually returns one: the stage and the three legs (`confirmation`, `deviation`) sit *beside* the ticket, and the
// ticket itself (`plan`) carries no stage at all. Anything that asks the plan for a stage is asking a question no live
// reading can answer, which is the defect of 2026-12-09 this fixture now states.
function confirmedReading(price) {
  return {
    stage: "confirmed",
    side: "long",
    level: { price },
    confirmation: { time_utc: "2026-12-08T05:55:00Z", close: price, beyond: { points: 7 } },
    deviation: {
      left: true,
      bar: { time_utc: "2026-12-08T05:20:00Z", close: price + 26.8 },
      close: price + 26.8,
      beyond_points: 2680,
      excursion: { time_utc: "2026-12-08T05:40:00Z", close: price - 71.48 },
      excursion_points: 7148,
      session: "2026-12-08",
      missing: null
    },
    plan: {
      side: "long",
      entry: price,
      stop: price - 14.3,
      target: price + 71.48,
      risk: 14.3,
      reward: 71.48,
      r_multiple: 5,
      entry_type: "limit"
    },
    reason: `the candles confirmed a long at ${price}`
  };
}

test("a replacement is judged against the morning range, and the reference model asks no question", () => {
  const boundary = { lower: 3711.63, upper: 3854.59, reference_level: 3783.11, reference_price: 3775.23, spacing: 71.48 };
  const trade = { resting: false, trigger_level: 3783.11, side: "long" };
  const reading = confirmedReading(3854.59);
  const plan = reading.plan;
  const bounded = { standing: "bounded" };
  const inside = standingReplacement({ reading, trade, plan, boundary, options: bounded });
  assert.equal(inside.ok, true, "the boundary level itself is inside the range");
  assert.equal(inside.level, 3854.59);
  assert.match(inside.note, /morning range 3711\.63 to 3854\.59/);
  const outside = standingReplacement({ reading: confirmedReading(3855.6), trade, boundary, options: bounded });
  assert.equal(outside.ok, false);
  assert.match(outside.note, /runs from 3711\.63 to 3854\.59/);
  assert.match(outside.note, /does not take a pair this lane has already priced/);
  assert.equal(/closed at the market|locks the day/i.test(outside.note), false, "and it neither closes the position nor locks the day out");
  // The reference model asks nothing: no boundary, no note, and the put-back row reads as it always did.
  assert.deepEqual(standingReplacement({ reading, trade, plan, boundary, options: { standing: "held" } }), { ok: false, note: null });
  // Nor is a pair replaced at the level it is standing on, or while its ticket can still rest there.
  assert.deepEqual(standingReplacement({ reading: confirmedReading(3783.11), trade, boundary, options: bounded }), { ok: false, note: null });
  assert.deepEqual(standingReplacement({ reading, trade: { ...trade, resting: true }, boundary, options: bounded }), { ok: false, note: null });
  // A boundary that could not be read says so, and keeps the standing level.
  const unread = standingReplacement({ reading, trade, plan, boundary: { missing: "the snapshot carries no opening bar" }, options: bounded });
  assert.equal(unread.ok, false);
  assert.match(unread.note, /the snapshot carries no opening bar/);
});
test("only a reading the candles confirmed on all three legs prices a replacement, and a plan never states the stage", () => {
  const boundary = { lower: 3711.63, upper: 3854.59, reference_level: 3783.11, reference_price: 3775.23, spacing: 71.48 };
  const trade = { resting: false, trigger_level: 3783.11, side: "long" };
  const bounded = { standing: "bounded" };
  const live = confirmedReading(3854.59);
  // The ticket the planner hands over is the reading's own `plan`, and it carries no stage: the stage is the reading's.
  assert.equal(live.plan.stage, undefined, "the module states the stage on the reading, never on the ticket");
  assert.equal(confirmedSetUp(live).entry, 3854.59, "so the reading itself is what releases the pair");
  assert.equal(standingReplacement({ reading: live, trade, boundary, options: bounded }).ok, true);
  // A reading that has not reached `confirmed` prices nothing, whatever ticket travels with it.
  for (const stage of ["waiting", "blocked", "no-call", "no-levels", "unavailable", null, undefined]) {
    assert.equal(confirmedSetUp({ ...live, stage }), null, `stage ${stage} is not a confirmation`);
    assert.equal(standingReplacement({ reading: { ...live, stage }, trade, boundary, options: bounded }).ok, false);
  }
  // The three legs are required one by one - held, left, reclaimed - so a sequence that has not completed one of them
  // is a reading the crossing gate refuses rather than a replacement, however confirmed its stage says it is.
  const cut = [
    ["a level never left", reading => ({ ...reading, deviation: { ...reading.deviation, left: false } })],
    ["no held close", reading => ({ ...reading, deviation: { ...reading.deviation, bar: null } })],
    ["no excursion", reading => ({ ...reading, deviation: { ...reading.deviation, excursion: null, excursion_points: null } })],
    ["no deviation at all", reading => ({ ...reading, deviation: null })],
    ["no reclaim candle", reading => ({ ...reading, confirmation: null })],
    ["a reclaim with no instant", reading => ({ ...reading, confirmation: { ...reading.confirmation, time_utc: null } })]
  ];
  for (const [name, breakIt] of cut) {
    const reading = breakIt(live);
    assert.equal(confirmedSetUp(reading), null, `${name} is not a confirmation`);
    assert.equal(standingReplacement({ reading, trade, boundary, options: bounded }).ok, false, `${name} prices nothing`);
  }
  // A plan that states a stage of its own has to agree with the reading. The live planner's states none, and the
  // module's own confirmed ticket is still read as the reading's.
  assert.equal(confirmedSetUp(live, { ...live.plan, stage: "waiting" }), null, "confirmed beside waiting is not one set-up");
  assert.equal(confirmedSetUp(live, { ...live.plan, stage: "confirmed" }), live.plan);
  assert.equal(confirmedSetUp({ ...live, plan: null }), null, "a confirmation with no ticket is no set-up");
});



// One pair's standing trade as `decide` reads it: the level a stop-out left standing at 84500, with the market at
// 84400, so the level is on the far side of it and nothing of the trade is on the account. This is the exact case
// the owner's question of 2026-12-08 was about - an empty pair held by a line the market has walked away from.
function standingTrade(over = {}) {
  return {
    symbol: "BTCUSD",
    asset: "BTC",
    side: "long",
    trigger_level: 84500,
    target: 85500,
    resting: false,
    resting_reason: "The level this trade was triggered at, 84500, is on the far side of the market (84400) for a long entry: a buy limit at that level would be a buy now, so the retrace it waits for has already happened and this pair waits for the price to trade back to 84500.",
    // The put-back this level would be priced with, which is what a real cycle carries: the same line, the stop a
    // fifth of the ladder below it and the line above as the target.
    ticket: { entry: 84500, stop: 84300, target: 85500, risk: 200, r_multiple: 5 },
    ticket_stage: "confirmed",
    ticket_reason: null,
    signal_time_utc: "2026-10-05T05:10:00Z",
    placed_at_utc: "2026-10-05T05:10:00Z",
    order_ticket: 278466201,
    last_exit_utc: null,
    crossing: null,
    ended: false,
    ended_by: null,
    reason: "the trade is still the pair's own",
    ...over
  };
}

// The reading the candles have just confirmed, in the shape `lib/l2l_strategy.js` returns one: the stage and the three
// legs beside the ticket, and a ticket priced by the ladder the fixtures carry - the entry is the line, the stop a fifth
// of a 1000-point ladder below it and the target the line above. The plan carries no stage, because the module never
// puts one there.
function confirmedAt(price, over = {}) {
  return {
    symbol: "BTCUSD",
    asset: "BTC",
    stage: "confirmed",
    side: "long",
    level: { price },
    confirmation: { time_utc: "2026-10-05T05:55:00Z", close: price, beyond: { points: 100 } },
    deviation: {
      left: true,
      bar: { time_utc: "2026-10-05T05:20:00Z", close: price + 300 },
      close: price + 300,
      beyond_points: 30000,
      excursion: { time_utc: "2026-10-05T05:40:00Z", close: price - 500 },
      excursion_points: 50000,
      session: "2026-10-05",
      missing: null
    },
    plan: { entry: price, stop: price - 200, target: price + 1000, risk: 200, r_multiple: 5, reason: "the candles confirmed it" },
    reason: `the candles confirmed a long at ${price}`,
    ...over
  };
}

// The placement a stop-out leaves behind: the pair's ticket at 84500, placed this morning, never filled.
function standingPlacement(over = {}) {
  return {
    symbol: "BTCUSD",
    asset: "BTC",
    side: "long",
    level: 84500,
    entry: 84500,
    stop: 84300,
    target: 85500,
    risk: 200,
    r_multiple: 5,
    placed: true,
    refused: false,
    order_ticket: 278466201,
    signal_time_utc: "2026-10-05T05:10:00Z",
    placed_at_utc: "2026-10-05T05:10:00Z",
    reentry: false,
    ...over
  };
}

// The one call the owner's 2026-12-08 reading is judged on, run through `decide` exactly as a live run runs it: the
// state file as a placed ticket leaves it, the account flat, and the morning range this session froze. `placements`
// and the cycle are the state file's own rows, so a case about a restart passes back what an earlier run wrote.
function decideOn({
  reading = confirmedAt(83500),
  cycle = standingTrade(),
  boundary = { lower: 83500, upper: 85500, reference_level: 84500, reference_price: 84400, spacing: 1000 },
  standing = "bounded",
  ours = [],
  retiredRows = [],
  placements = null
} = {}) {
  const instrument = {
    symbol: "BTCUSD",
    dashboard_asset: "BTC",
    digits: 2,
    point: 0.01,
    levels: LEVELS,
    quote: { bid: 84400, ask: 84400 },
    m5: { bars: [] }
  };
  const state = {
    placements: placements || [standingPlacement()],
    retired: retiredRows
  };
  return decide({
    readings: [reading],
    state,
    live: { ours },
    options: { ...parseArgs(["--once"]), standing },
    nowMs: NOW,
    cycles: new Map([["BTCUSD", cycle]]),
    callSealedMs: {},
    instruments: [instrument],
    boundaries: boundary === null ? null : { BTCUSD: boundary }
  });
}


test("FTMO 2 prices a confirmed set-up inside the morning range in place of a level the market has left", () => {
  const decision = decideOn();
  const row = decision.rows[0];
  assert.equal(row.decision, "place", "the pair is released to a set-up the candles confirmed");
  assert.equal(row.event, "replacement-of-standing-level");
  assert.equal(row.level, 83500, "the boundary level itself is permitted");
  assert.equal(row.entry, 83500);
  assert.equal(row.target, 84500);
  assert.equal(row.replaced_standing.level, 84500, "and the level it replaced travels with the ticket");
  assert.equal(row.replaced_standing.ticket, 278466201);
  assert.equal(row.replaced_standing.boundary.lower, 83500);
  assert.equal(row.reentry, undefined, "a replacement is a trade of its own rather than the same one put back");
  assert.equal(decision.candidates.length, 1);
});

test("FTMO 2 keeps its standing level for a set-up outside the morning range, and closes nothing", () => {
  const decision = decideOn({ reading: confirmedAt(83300) });
  const row = decision.rows[0];
  assert.equal(row.decision, "skip");
  assert.equal(decision.candidates.length, 0);
  assert.match(row.reason, /far side of the market/);
  assert.match(row.reason, /runs from 83500 to 85500/);
  assert.equal(row.level, 84500, "the pair is still the standing level's");
  assert.equal(row.replaced_standing, undefined);
});

test("the reference model keeps the level a stop-out left standing, whatever the candles confirm elsewhere", () => {
  const decision = decideOn({ standing: "held" });
  const row = decision.rows[0];
  assert.equal(row.decision, "skip", "lane 1's reading is unchanged by the owner's change to lane 2");
  assert.equal(row.reentry, true);
  assert.match(row.reason, /far side of the market/);
  assert.equal(/morning range/.test(row.reason), false, "and it states nothing about a range it does not price in");
  assert.equal(row.level, 84500);
});

test("a pair that still carries this loop's own ticket is never priced twice over", () => {
  const decision = decideOn({ ours: [{ symbol: "BTCUSD", ticket: 278466201, type: "ORDER_TYPE_BUY_LIMIT" }] });
  const row = decision.rows[0];
  assert.equal(row.decision, "skip");
  assert.match(row.reason, /already carries a ticket from this loop/);
  assert.equal(decision.candidates.length, 0, "so no second exposure can arise from a replacement");
});

test("with no morning range read, FTMO 2 keeps its standing level and says the range could not be read", () => {
  const decision = decideOn({ boundary: null });
  const row = decision.rows[0];
  assert.equal(row.decision, "skip");
  assert.match(row.reason, /no boundary was taken for this pair/);
});

// --- the live planner's own reading, end to end ---------------------------------------------------------
// Everything above hands `decide` a reading described in this file. The cases below hand it the one the *planner*
// returns - `buildPlan()` over the loop's own ladder, the session's own bars and the call's own direction - because
// the 2026-12-09 defect lived exactly in that gap: the fixtures stated a stage on the ticket, the planner states it
// on the reading, and a rule that only the fixture could satisfy was never reachable on FTMO 2.
const SESSION_AT = minutes => new Date(SESSION_START(NOW) + minutes * 60000).toISOString();

// One set-up as the module reads it: the level held, left, and reclaimed in the call's direction.
function plannedReading(direction, bars, over = {}) {
  return {
    ...buildPlan({
      symbol: "BTCUSD",
      direction,
      levels: LEVELS,
      bars,
      point: 0.01,
      rMultiple: 5,
      nowMs: NOW,
      requireDeviation: true,
      ...over
    }),
    asset: "BTC"
  };
}

// The morning range the run itself would freeze, read by `morningBoundary()` from the session's opening bar rather
// than written down here: the main line nearest that price and one full spacing either side of it.
function boundaryOf(bars) {
  return morningBoundary({
    symbol: "BTCUSD",
    instrument: { symbol: "BTCUSD", digits: 2, point: 0.01, levels: LEVELS, m5: { bars } },
    sessionStartMs: SESSION_START(NOW)
  });
}

const LONG_SEQUENCE = sequenceBars([
  [SESSION_AT(0), 83600, 83600],
  [SESSION_AT(40), 83600, 83700],
  [SESSION_AT(45), 83700, 83200],
  [SESSION_AT(50), 83200, 83600]
]);

test("the set-up the live planner confirms takes the pair the market has left, end to end", () => {
  const reading = plannedReading("BULLISH", LONG_SEQUENCE);
  // The shape the defect turned on: the reading is `confirmed` with all three legs beside it, and the ticket it
  // carries states no stage, so nothing may ask the ticket which stage it is.
  assert.equal(reading.stage, "confirmed");
  assert.equal(reading.plan.stage, undefined);
  assert.equal(reading.deviation.left, true);
  assert.equal(reading.confirmation.time_utc, SESSION_AT(50));
  assert.equal(confirmedSetUp(reading), reading.plan, "the reading itself is what releases the pair");
  // The morning range is the module's own reading of the same bars: the line nearest the 83600 the session opened at
  // is 83500, and one full spacing either side makes it 82500 to 84500.
  const boundary = boundaryOf(LONG_SEQUENCE);
  assert.deepEqual(
    [boundary.reference_price, boundary.reference_level, boundary.spacing, boundary.lower, boundary.upper],
    [83600, 83500, 1000, 82500, 84500]
  );
  const decision = decideOn({ reading, boundary });
  const row = decision.rows[0];
  assert.equal(row.decision, "place", "a reading no fixture built releases the pair");
  assert.equal(row.event, "replacement-of-standing-level");
  assert.equal(row.level, 83500);
  assert.equal(row.entry, 83500);
  assert.equal(row.stop, 83300);
  assert.equal(row.target, 84500);
  assert.equal(row.r_multiple, 5);
  assert.equal(row.confirmation_time_utc, SESSION_AT(50), "and the candle that authorised it is the reading's own");
  assert.equal(row.replaced_standing.level, 84500, "the level it replaced travels with the ticket");
  assert.equal(row.replaced_standing.ticket, 278466201);
  assert.equal(row.replaced_standing.boundary.lower, 82500);
  assert.equal(row.replaced_standing.boundary.upper, 84500);
  assert.equal(decision.candidates.length, 1);
});

test("a live reading the candles have not confirmed prices no replacement, end to end", () => {
  // The same sequence with the newest close back under 83500: the level was left and not reclaimed, so the module
  // states a live reading rather than a ticket - and a pair whose standing level the market has left keeps it.
  const reading = plannedReading("BULLISH", sequenceBars([
    [SESSION_AT(0), 83600, 83600],
    [SESSION_AT(40), 83600, 83700],
    [SESSION_AT(45), 83700, 83200],
    [SESSION_AT(50), 83200, 83400]
  ]));
  assert.equal(reading.stage, "waiting");
  assert.equal(reading.plan, null);
  const decision = decideOn({ reading, boundary: boundaryOf(LONG_SEQUENCE) });
  const row = decision.rows[0];
  assert.equal(row.decision, "skip");
  assert.equal(decision.candidates.length, 0);
  assert.equal(row.replaced_standing, undefined);
  assert.match(row.reason, /far side of the market/, "the put-back's own refusal, unchanged");
  assert.equal(/morning range/.test(row.reason), false, "an unconfirmed reading asks no question about a range");
});

test("a short set-up at the upper end of the morning range replaces the level the market has walked away from", () => {
  // The other direction, at the other end of the range: the session opened at 84600, so the morning's line is 84500
  // and its range runs 83500 to 85500. The candles then confirmed a short at 85500 - the range's own upper end.
  const bars = sequenceBars([
    [SESSION_AT(0), 84600, 84600],
    [SESSION_AT(40), 84600, 85300],
    [SESSION_AT(45), 85300, 85700],
    [SESSION_AT(50), 85700, 85400]
  ]);
  const reading = plannedReading("BEARISH", bars);
  assert.equal(reading.stage, "confirmed");
  assert.equal(reading.side, "short");
  assert.equal(reading.plan.entry, 85500);
  assert.equal(reading.plan.stop, 85700);
  assert.equal(reading.plan.target, 84500);
  const boundary = boundaryOf(bars);
  assert.deepEqual([boundary.reference_level, boundary.lower, boundary.upper], [84500, 83500, 85500]);
  // The trade this pair is in: a sell limit at 84500 that never filled, with the market now above it.
  const trade = standingTrade({
    side: "short",
    trigger_level: 84500,
    target: 83500,
    ticket: { entry: 84500, stop: 84700, target: 83500, risk: 200, r_multiple: 5 }
  });
  const decision = decideOn({ reading, boundary, cycle: trade });
  const row = decision.rows[0];
  assert.equal(row.decision, "place");
  assert.equal(row.side, "short");
  assert.equal(row.level, 85500, "the boundary's own upper end is inside the range, both ends included");
  assert.equal(row.entry, 85500);
  assert.equal(row.stop, 85700);
  assert.equal(row.target, 84500);
  assert.equal(row.replaced_standing.level, 84500);
});

test("a pair that already carries exposure prices no replacement, however confirmed the reading is", () => {
  const reading = plannedReading("BULLISH", LONG_SEQUENCE);
  const boundary = boundaryOf(LONG_SEQUENCE);
  // An open position answers first and stops the reading before it can confirm anything.
  const blocked = plannedReading("BULLISH", LONG_SEQUENCE, { position: { ticket: 278466201 } });
  assert.equal(blocked.stage, "blocked");
  const openPosition = decideOn({ reading: blocked, boundary });
  assert.equal(openPosition.rows[0].decision, "skip");
  assert.equal(openPosition.candidates.length, 0);
  assert.equal(openPosition.rows[0].replaced_standing, undefined);
  // A working ticket from this loop already holds the pair's slot.
  const working = decideOn({ reading, boundary, ours: [{ symbol: "BTCUSD", ticket: 278466201, type: "ORDER_TYPE_BUY_LIMIT" }] });
  assert.equal(working.rows[0].decision, "skip");
  assert.match(working.rows[0].reason, /already carries a ticket from this loop/);
  assert.equal(working.candidates.length, 0);
  // A restart reads the row an earlier placement left in the state file, and the confirming candle that authorised it
  // is spent: one bar authorises one placement per pair, so the same set-up cannot price a second ticket.
  const restarted = decideOn({
    reading,
    boundary,
    placements: [
      standingPlacement(),
      standingPlacement({ order_ticket: 278466202, signal_time_utc: reading.confirmation.time_utc })
    ]
  });
  assert.equal(restarted.rows[0].decision, "skip");
  assert.match(restarted.rows[0].reason, /has already been taken on BTCUSD/);
  assert.equal(restarted.candidates.length, 0);
});

test("a target the session has already reached still retires the set-up a replacement would have priced", () => {
  const decision = decideOn({
    retiredRows: [{
      symbol: "BTCUSD",
      side: "long",
      level: 83500,
      target: 84500,
      session: tradeDayKey(NOW),
      session_basis: "london-05:00",
      first_touch_utc: "2026-10-05T05:20:00.000Z",
      retired_at_utc: "2026-10-05T05:20:00.000Z",
      reason: "this session's own candles reached the target"
    }]
  });
  const row = decision.rows[0];
  assert.equal(row.decision, "skip");
  assert.equal(row.retired, true, "the session's own answer outranks the replacement");
  assert.equal(decision.candidates.length, 0);
});

// --- FTMO 2's own ladder, read by the loop's own planner call ---------------------------------------------
// The live lanes hand `decide` what `strategyReadings()` returns, with the loop's own arguments (the three-leg
// signature stated rather than asked for, and the lane's grid and r multiple). The cases above read the marked
// ladder; FTMO 2 trades `--grid half`, so its lines are the marked three *and* the midpoints between them, and a
// replacement can cross from one kind of line to the other. Both crossings are stated through that same call, so
// what the decision is tested against is the planner's reading of the lane's own ladder rather than a fixture's.
function laneTwoReading(direction, bars, over = {}) {
  const [reading] = strategyReadings({
    instruments: [{ symbol: "BTCUSD", dashboard_asset: "BTC", digits: 2, point: 0.01, levels: LEVELS, m5: { bars } }],
    positions: [],
    calls: { BTC: direction },
    nowMs: NOW,
    rMultiple: 3,
    grid: "half",
    requireDeviation: true,
    sessionExpiry: false,
    ...over
  });
  return { ...reading, asset: "BTC" };
}

test("on the half grid a midpoint takes the pair from a main line, and a main line takes it back from a midpoint", () => {
  // The candles held 84000 from above, left it by 100 points and reclaimed it: the confirmed line is the midpoint
  // between the 84500 seed and the 83500 line, not either of the marked lines beside it.
  const midpointBars = sequenceBars([
    [SESSION_AT(0), 84600, 84600],
    [SESSION_AT(40), 84600, 84600],
    [SESSION_AT(45), 84600, 83900],
    [SESSION_AT(50), 83900, 84200]
  ]);
  const midpointReading = laneTwoReading("BULLISH", midpointBars);
  assert.equal(midpointReading.stage, "confirmed");
  assert.equal(midpointReading.level.role, "midpoint");
  assert.equal(midpointReading.level.price, 84000);
  assert.equal(midpointReading.plan.entry, 84000);
  assert.equal(midpointReading.plan.target, 84500, "a midpoint's target is the marked line above it");
  // The morning range is measured on the marked lines alone: the session opened at 84600, so the line nearest it is
  // 84500 and one full main-line spacing either side makes the range 83500 to 85500. The midpoints never move it.
  const boundary = boundaryOf(midpointBars);
  assert.deepEqual(
    [boundary.reference_level, boundary.lower, boundary.upper],
    [84500, 83500, 85500],
    "the morning range is read off the marked lines, never off the midpoints"
  );
  const gaveUpMain = decideOn({ reading: midpointReading, boundary });
  const fromMain = gaveUpMain.rows[0];
  assert.equal(fromMain.decision, "place", "a midpoint the candles confirmed takes the pair");
  assert.equal(fromMain.event, "replacement-of-standing-level");
  assert.equal(fromMain.level, 84000);
  assert.equal(fromMain.entry, 84000);
  assert.equal(fromMain.target, 84500);
  assert.equal(fromMain.r_multiple, 3, "the lane's own three-to-one, not the reference model's five");
  assert.equal(Math.round(fromMain.stop * 100) / 100, 83833.33, "a fifth of the midpoint-to-marked-line distance behind it");
  assert.equal(fromMain.replaced_standing.level, 84500, "a main line gives the pair up to a midpoint inside the range");
  assert.equal(fromMain.replaced_standing.ticket, 278466201);
  assert.equal(gaveUpMain.candidates.length, 1);
});

test("a main line takes the pair back from a midpoint the market has left, and the ticket aims at that midpoint", () => {
  // The other way across the half grid: the market has left a midpoint this pair took earlier, and the candles have
  // confirmed the marked line below it. The reading is still the loop's own, on the ladder the lane trades.
  const reading = laneTwoReading("BULLISH", LONG_SEQUENCE);
  assert.equal(reading.stage, "confirmed");
  assert.equal(reading.level.price, 83500);
  assert.equal(reading.level.role, "derived");
  assert.equal(reading.plan.target, 84000, "on the half grid the next line above 83500 is the midpoint");
  const boundary = boundaryOf(LONG_SEQUENCE);
  assert.deepEqual([boundary.reference_level, boundary.lower, boundary.upper], [83500, 82500, 84500]);
  const decision = decideOn({
    reading,
    boundary,
    cycle: standingTrade({
      trigger_level: 84000,
      ticket: { entry: 84000, stop: 83833.33, target: 85000, risk: 166.67, r_multiple: 3 }
    })
  });
  const row = decision.rows[0];
  assert.equal(row.decision, "place", "a marked line the candles confirmed takes the pair back");
  assert.equal(row.level, 83500, "the range's own lower end is permitted, both ends included");
  assert.equal(row.entry, 83500);
  assert.equal(row.target, 84000, "and the ticket aims at the midpoint it replaced");
  assert.equal(row.replaced_standing.level, 84000, "the midpoint gives the pair back to the marked line");
  assert.equal(decision.candidates.length, 1);
});


test("a sequence the candles never completed prices no replacement, and a target retired in an earlier session retires nothing today", () => {
  // The closes held 84000, walked down only as far as 84100 and came back to 84200: the midpoint was never left, so
  // the newest candle crossed no line at all and the planner states a live reading rather than a ticket.
  const neverLeft = sequenceBars([
    [SESSION_AT(0), 84600, 84600],
    [SESSION_AT(40), 84600, 84600],
    [SESSION_AT(45), 84600, 84100],
    [SESSION_AT(50), 84100, 84200]
  ]);
  const reading = laneTwoReading("BULLISH", neverLeft);
  assert.equal(reading.stage, "waiting");
  assert.equal(reading.plan, null);
  assert.equal(reading.deviation, null, "no leg of the sequence was completed, so none is stated");
  const refused = decideOn({ reading, boundary: boundaryOf(neverLeft) });
  assert.equal(refused.rows[0].decision, "skip");
  assert.equal(refused.rows[0].replaced_standing, undefined);
  assert.equal(/morning range/.test(refused.rows[0].reason), false, "an unconfirmed reading asks no range question");
  assert.equal(refused.candidates.length, 0);

  // A target reached in an earlier session is not this session's: the retirement lapses at the session boundary, so
  // a set-up the candles confirm today prices the pair again rather than being retired by yesterday's answer.
  const placed = decideOn({
    reading: plannedReading("BULLISH", LONG_SEQUENCE),
    boundary: boundaryOf(LONG_SEQUENCE),
    retiredRows: [{
      symbol: "BTCUSD",
      side: "long",
      level: 83500,
      target: 84500,
      session: "2026-10-04",
      session_basis: "london-05:00",
      first_touch_utc: "2026-10-04T06:20:00.000Z",
      retired_at_utc: "2026-10-04T06:20:00.000Z",
      reason: "the previous session's own candles reached the target"
    }]
  });
  assert.equal(placed.rows[0].decision, "place", "yesterday's retired set-up does not retire today's");
  assert.equal(placed.rows[0].retired, undefined);
  assert.equal(placed.rows[0].replaced_standing.level, 84500);
  assert.equal(placed.candidates.length, 1);
});


test("--standing names the two level rules, and a lane is held to its own row", () => {
  assert.match(USAGE, /--standing <held\|bounded>/, "the rule is stated where a reader looks for it");
  assert.equal(parseArgs(["--once"]).standing, "held", "the reference model is the default, so lane 1's command line is unchanged");
  assert.equal(parseArgs(["--once", "--standing", "bounded"]).standing, "bounded");
  assert.throws(() => parseArgs(["--once", "--standing", "trailing"]), UsageError);
  assert.throws(() => parseArgs(["--once", "--blind", "--standing", "bounded"]), UsageError, "the blind lane re-selects its own pair");
  // Lane 2's row states `bounded`, so a run that would price the reference model on it is refused before anything is
  // sent - and the refusal names the flag to pass.
  const dir = tempDir();
  const identity = path.join(dir, "identity.json");
  fs.writeFileSync(identity, "{}", "utf8");
  const lane2 = ["--once", "--lane", "ftmo-2", "--magic", "20261005", "--expect-identity", identity, "--grid", "half", "--r-multiple", "3", "--reentry-sequence"];
  assert.equal(parseArgs([...lane2, "--standing", "bounded"]).standing, "bounded");
  assert.throws(() => parseArgs(lane2), /pass --standing bounded/);
  assert.throws(() => parseArgs([...lane2, "--standing", "held"]), /pass --standing bounded/);
  // Lane 1's row says `held`, which its own task states by saying nothing; asking it to price inside a range is refused.
  assert.throws(() => parseArgs(["--once", "--lane", "ftmo-1", "--standing", "bounded", "--reentry-sequence"]), /pass --standing held/);
});

test("a bounded lane freezes the morning range in its state file, and the reference model grows no such block", () => {
  // The session's own opening bar, priced where the fixtures' ladder can answer it: 84600 opens the session with the
  // nearest main line at 84500, so a full spacing is 1000 either side and the range is 83500 to 85500.
  const start = SESSION_START(NOW);
  const iso = at => new Date(at).toISOString().replace(".000Z", "Z");
  const bars = sequenceBars([
    [iso(start), 84600, 84600],
    [iso(start + 5 * 60000), 84600, 84620]
  ]);
  const dir = tempDir();
  writeFixtures(dir, { feed: feedWithBars(bars) });
  const first = runOnce(optionsFor(dir, { confirmLive: true, standing: "bounded" }), { spawn: fakeSpawn(), now: () => NOW });
  const btc = first.record.boundaries.rows.find(row => row.symbol === "BTCUSD");
  assert.equal(btc.reference_price, 84600, "the price the session opened at");
  assert.equal(btc.reference_level, 84500, "the main line nearest it");
  assert.equal(btc.spacing, 1000);
  assert.equal(btc.lower, 83500);
  assert.equal(btc.upper, 85500);
  assert.equal(first.record.rule.standing, "bounded", "the run states the rule it priced with");
  const stored = readState(path.join(dir, "trader-state.json"));
  assert.equal(stored.boundaries.length, 1);
  assert.equal(stored.boundaries[0].session, tradeDayKey(NOW));
  // The next tick reads the same row back rather than reading the morning again, so a restart cannot move it.
  const second = runOnce(optionsFor(dir, { confirmLive: true, standing: "bounded" }), { spawn: fakeSpawn(), now: () => NOW + 300000 });
  assert.equal(second.record.boundaries.events.find(row => row.symbol === "BTCUSD").action, "kept");
  assert.equal(readState(path.join(dir, "trader-state.json")).boundaries.length, 1, "and nothing is written twice");

  // The reference model asks no boundary question at all: no block in its record and none in its state file.
  const heldDir = tempDir();
  writeFixtures(heldDir);
  const held = runOnce(optionsFor(heldDir, { confirmLive: true }), { spawn: fakeSpawn(), now: () => NOW });
  assert.equal(held.record.boundaries, undefined);
  assert.equal(held.record.rule.standing, "held");
  const heldState = JSON.parse(fs.readFileSync(path.join(heldDir, "trader-state.json"), "utf8"));
  assert.equal("boundaries" in heldState, false, "a lane that holds its level never grows the block");
});

