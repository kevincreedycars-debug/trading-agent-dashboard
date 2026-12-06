"use strict";
// The stop rungs belong to the model, not to the trader: "twice the risk" is a different number of price points on a
// lane whose lattice keeps half the risk of the other one, so each lane states its own three numbers in
// config/live-trading-lanes.json and this file holds the reading of them.
//
// The numbers are the owner's ruling: lane 1 is the reference model, with the stop taken to breakeven at 2R and
// following the market from 3R, three times the risk behind the furthest price; lane 2's floor is 1R, its trail starts
// at 1.5R and the trailing distance is 1.5R - all three in lane 2's own R, which is half lane 1's in price. The blind
// lane states nothing and so trades this file's own numbers, which are lane 1's.
//
// Every refusal here is the run stopping before the terminal is read: a rung that is not a positive number of the
// trade's own risk, or a trail that starts before the breakeven move, is a rule nobody signed off rather than a number
// this file quietly corrects.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  ORDER_MAGIC,
  BREAKEVEN_R_MULTIPLE,
  TRAIL_FROM_R_MULTIPLE,
  TRAIL_BEHIND_R,
  DEFAULT_RUNGS,
  laneRungs,
  runRungs,
  stopReview,
  UsageError
} = require("../scripts/run-live-trading-trader.js");

const repoRoot = path.resolve(__dirname, "..");
const lanes = JSON.parse(fs.readFileSync(path.join(repoRoot, "config", "live-trading-lanes.json"), "utf8"));
const lane = id => lanes.lanes.find(row => row.id === id) || null;
const NOW = Date.parse("2026-12-04T12:00:00Z");

test("this file's own numbers are lane 1's, and a run that names no lane reads them", () => {
  assert.deepEqual({ ...DEFAULT_RUNGS }, { breakeven_r: 2, trail_from_r: 3, trail_behind_r: 3 });
  assert.equal(DEFAULT_RUNGS.breakeven_r, BREAKEVEN_R_MULTIPLE, "the three constants and the default set are one fact");
  assert.equal(DEFAULT_RUNGS.trail_from_r, TRAIL_FROM_R_MULTIPLE);
  assert.equal(DEFAULT_RUNGS.trail_behind_r, TRAIL_BEHIND_R);

  const read = runRungs(null);
  assert.deepEqual(
    { breakeven_r: read.breakeven_r, trail_from_r: read.trail_from_r, trail_behind_r: read.trail_behind_r },
    { breakeven_r: 2, trail_from_r: 3, trail_behind_r: 3 }
  );
  assert.match(read.source, /the defaults in this file/);
});

test("lane 1's row states the reference model, and lane 3's states nothing because its rungs are the defaults", () => {
  const reference = laneRungs(lane("ftmo-1"), "ftmo-1");
  assert.equal(reference.breakeven_r, 2);
  assert.equal(reference.trail_from_r, 3);
  assert.equal(reference.trail_behind_r, 3);
  assert.match(reference.source, /3 number\(s\) from ftmo-1's strategy\.rungs in config\/live-trading-lanes\.json/);

  const blind = laneRungs(lane("ftmo-3"), "ftmo-3");
  assert.equal(blind.breakeven_r, 2, "the blind lane follows lane 1's stop management");
  assert.equal(blind.trail_from_r, 3);
  assert.equal(blind.trail_behind_r, 3);
  assert.match(blind.source, /because ftmo-3 states no strategy\.rungs/);
});

test("lane 2's row states a 1R floor and a 1.5R trail, in its own R rather than lane 1's", () => {
  const half = laneRungs(lane("ftmo-2"), "ftmo-2");
  assert.equal(half.breakeven_r, 1);
  assert.equal(half.trail_from_r, 1.5);
  assert.equal(half.trail_behind_r, 1.5);
  assert.match(half.source, /3 number\(s\) from ftmo-2's strategy\.rungs/);

  // The two lanes' rungs are different numbers of price points on the same pair: the half grid places the stop half as
  // far from the entry, so lane 2's floor of one risk is 100 points where lane 1's floor of two risks is 400.
  const halfRisk = 100;
  const fullRisk = 200;
  assert.equal(half.breakeven_r * halfRisk, 100, "lane 2's floor is 100 points from the fill");
  assert.equal(laneRungs(lane("ftmo-1"), "ftmo-1").breakeven_r * fullRisk, 400, "lane 1's is twice the risk of a trade twice the size");
});

test("a key the row does not state falls back on this file's own number, and the source says which", () => {
  const partial = laneRungs({ id: "ftmo-2", strategy: { rungs: { breakeven_r: 1 } } }, "ftmo-2");
  assert.equal(partial.breakeven_r, 1);
  assert.equal(partial.trail_from_r, 3, "the two it does not state are this file's");
  assert.equal(partial.trail_behind_r, 3);
  assert.match(partial.source, /1 number\(s\) from ftmo-2's strategy\.rungs/);
  assert.match(partial.source, /and 2 from the defaults in this file/);
});

test("a rung that is not a positive number of the trade's own risk refuses the run", () => {
  // Absent is the one thing that falls back: a key the row states badly is refused rather than replaced by this file's
  // number, and a string is not a number even when it digits like one.
  for (const bad of [0, -1, "half", "2", "", null, true, {}]) {
    assert.throws(
      () => laneRungs({ strategy: { rungs: { breakeven_r: bad } } }, "ftmo-2"),
      error => error instanceof UsageError && /strategy\.rungs\.breakeven_r is .* for ftmo-2, and a rung is a positive number of times the trade's own risk/.test(error.message),
      `${JSON.stringify(bad)} is not a rung`
    );
  }
});

test("a trail that starts before the breakeven move is refused rather than reordered", () => {
  assert.throws(
    () => laneRungs({ strategy: { rungs: { breakeven_r: 2, trail_from_r: 1 } } }, "ftmo-2"),
    error => error instanceof UsageError && /puts the trail at 1R and the breakeven move at 2R/.test(error.message)
  );
});


// The same trade read under both lanes' rows: R is the fill against the stop the trade was placed with, so the rung is
// the only thing that moves. The market has reached 84700 - one of lane 2's risk above the fill, and half of one of
// lane 1's - and no further.
function candle(timeUtc, high, low) {
  return { time_utc: timeUtc, open: low, high, low, close: low };
}

function instrumentReading(over = {}) {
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
    quote: { bid: 84710, ask: 84715 },
    m5: { bars: [candle("2026-12-04T11:05:00Z", 84720, 84460)] },
    ...over
  };
}

// One closed trade from an earlier day, so the breakeven floor can be priced: the commission at 0.01 lot is the round
// trip the rule keeps clear of.
function fee() {
  return {
    position_id: 900001,
    symbol: "BTCUSD",
    dashboard_asset: "BTC",
    side: "buy",
    volume: 0.01,
    price_open: 84000,
    price_close: 84010,
    stop_loss: 83900,
    take_profit: 85000,
    profit: 0.1,
    commission: -0.25,
    swap: 0,
    net_profit: -0.15,
    magic: ORDER_MAGIC,
    comment: "l2l-rule-btc",
    deal_count: 2,
    entry_deal: 900000,
    exit_deal: 900001,
    opened: { time_server: "2026-12-02T10:00:00+00:00", time_utc: "2026-12-02T08:00:00.000Z" },
    closed: { time_server: "2026-12-02T11:00:00+00:00", time_utc: "2026-12-02T09:00:00.000Z" },
    duration_seconds: 3600
  };
}

function rowUnder(rungs) {
  return stopReview({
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
        opened: { time_utc: "2026-12-04T11:00:00.000Z" }
      }],
      account: { currency: "USD" }
    },
    joined: { instruments: [instrumentReading()] },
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
        placed_at_utc: "2026-12-04T09:00:00.000Z"
      }],
      moves: []
    },
    closedTrades: [fee()],
    nowMs: NOW,
    rungs
  })[0];
}

test("the lane's own rungs decide when the stop moves, for one trade and one market", () => {
  // 84700 is one risk above the fill of 84500, which is lane 2's floor and half of lane 1's: the same reading, two
  // answers, because the rule is the lane's.
  const half = rowUnder(laneRungs(lane("ftmo-2"), "ftmo-2"));
  assert.equal(half.decision, "move", "lane 2 takes the stop to breakeven at 1R");
  assert.equal(half.rung, "breakeven");
  assert.equal(half.risk, 200, "the risk is the trade's own on every lane");
  assert.equal(half.trigger_price, 84700);
  assert.equal(half.new_stop, 84550, "and the level is this trade's own breakeven floor");

  const full = rowUnder(laneRungs(lane("ftmo-1"), "ftmo-1"));
  assert.equal(full.decision, "keep", "lane 1 waits for 2R");
  assert.match(full.reason, /the market has to reach 84900/);

  const defaults = rowUnder(null);
  assert.equal(defaults.decision, "keep", "a run naming no lane reads this file's own numbers");
  assert.match(defaults.reason, /the market has to reach 84900/);
  assert.equal(defaults.rungs, undefined, "the row measures with the numbers the record names, and states them there");
});
