"use strict";
// The owner's two rulings of 2026-12-05, held as tests. A stop's rungs are measured only from the prices a position
// printed after it filled - never from the bar the order was placed in, from the level the order asked for, or from
// another position's history - and a set-up whose target the trading session has already reached is retired for that
// session rather than entered or re-entered later in it.
//
// Every fixture here is dated at the same instant, so a window is a statement rather than "whenever this ran": the run
// is at 2026-12-04T12:00Z, and the trading session (05:00 to 05:00 London, GMT in December) opened at
// 2026-12-04T05:00Z and closes at 2026-12-05T05:00Z.
const test = require("node:test");
const assert = require("node:assert/strict");

const {
  ORDER_MAGIC,
  barsSince,
  marketExtreme,
  marketHasReached,
  fillRisk,
  fillReading,
  serverOffsetSeconds,
  stopReview,
  reviewPendings,
  decide,
  blindWatchPairs,
  retiredSetup,
  targetTouchedInSession,
  setupIdentity,
  BREAKEVEN_R_MULTIPLE,
  TRAIL_FROM_R_MULTIPLE,
  TRAIL_BEHIND_R
} = require("../scripts/run-live-trading-trader.js");
const { sessionStartMs: SESSION_START_OF } = require("../lib/l2l_strategy.js");

const NOW = Date.parse("2026-12-04T12:00:00Z");
const SESSION_START = Date.parse("2026-12-04T05:00:00Z");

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

// The account's own record of what a round trip costs on this pair: -0.25 on the 0.01 lot, so the breakeven floor is
// 50 points past the fill (0.25 of fee plus the 0.25 the trade keeps, at a cent a point).
function fee(over = {}) {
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
    opened: { time_server: "2026-12-02T10:00:00+00:00", time_utc: "2026-12-02T08:00:00+00:00" },
    closed: { time_server: "2026-12-02T11:00:00+00:00", time_utc: "2026-12-02T09:00:00+00:00" },
    duration_seconds: 3600,
    ...over
  };
}

function placement(over = {}) {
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
    order_ticket: 700001,
    sent: true,
    placed: true,
    placed_at_utc: "2026-12-04T09:00:00.000Z",
    ...over
  };
}

function position(over = {}) {
  return {
    ticket: 700001,
    symbol: "BTCUSD",
    side: "buy",
    magic: ORDER_MAGIC,
    volume: 0.01,
    price_open: 84500,
    stop_loss: 84300,
    profit: 0,
    opened: { time_utc: "2026-12-04T11:00:00.000Z" },
    ...over
  };
}

function review({ bars = [], live = null, state = null, closedTrades = null, feed = null, nowMs = NOW, joined = null, rungs = null } = {}) {
  return stopReview({
    live: live || { positions: [position()], account: { currency: "USD" } },
    joined: joined || { instruments: [instrument({ m5: { bars } })] },
    state: state || { placements: [placement()], moves: [] },
    closedTrades: closedTrades || [fee()],
    feed,
    nowMs,
    rungs
  });
}

test("prices printed before the fill do not reach a rung, however far past it they went", () => {
  // The order was left at 09:00 and the position filled at 11:00. Between those two instants the market traded up to
  // 85200 - well past the trigger - and it is back below the entry when the position opens. A loop that measures from
  // the placement sees a trade that has already run to its rung; a loop that measures from the fill sees a trade that
  // has run nowhere at all.
  const bars = [
    candle("2026-12-04T09:05:00Z", 85200, 84400),
    candle("2026-12-04T10:55:00Z", 85150, 84500),
    candle("2026-12-04T11:05:00Z", 84600, 84450),
    candle("2026-12-04T11:10:00Z", 84580, 84440)
  ];
  const placedAt = Date.parse("2026-12-04T09:00:00Z");
  const filledAt = Date.parse("2026-12-04T11:00:00Z");
  const btc = instrument({ m5: { bars } });

  assert.equal(marketExtreme("long", btc, placedAt), 85200, "the placement's own window carries the pre-fill high");
  assert.equal(marketExtreme("long", btc, filledAt), 84600, "the fill's window carries only what came after it");
  assert.equal(marketHasReached("long", 84900, btc, placedAt), true, "measured from the placement, the rung looks reached");
  assert.equal(marketHasReached("long", 84900, btc, filledAt), false, "measured from the fill, it is not");

  const row = review({ bars })[0];
  assert.equal(row.decision, "keep", "so the stop stays where it was placed");
  assert.equal(row.fill_at_utc, "2026-12-04T11:00:00.000Z", "and the row states the instant everything is measured from");
  assert.equal(row.risk, 200);
  assert.match(row.reason, /the market has to reach 84900/);
});

test("a fill partway through a candle does not inherit that candle's high", () => {
  // The fill landed at 11:02:30, inside the 11:00 candle. That candle's high is 85200 and its low 84500, and bar data
  // cannot say which of the two was printed first: the whole candle is excluded rather than read as post-entry
  // evidence, and the rung waits for a bar that starts after the fill.
  const bars = [
    candle("2026-12-04T11:00:00Z", 85200, 84500),
    candle("2026-12-04T11:05:00Z", 84620, 84490)
  ];
  const filledAt = Date.parse("2026-12-04T11:02:30Z");
  const btc = instrument({ m5: { bars } });
  assert.equal(barsSince(btc, filledAt).length, 1, "only the bar that opens after the fill is evidence");
  assert.equal(marketExtreme("long", btc, filledAt), 84620);

  const row = review({
    bars,
    live: { positions: [position({ opened: { time_utc: "2026-12-04T11:02:30.000Z" } })], account: { currency: "USD" } }
  })[0];
  assert.equal(row.decision, "keep");
  assert.equal(row.fill_at_utc, "2026-12-04T11:02:30.000Z");
  assert.match(row.reason, /the market has to reach 84900/);
});

test("the risk and the rungs are the fill's, not the level the order asked for", () => {
  // A limit left at 84500 that filled at 84560: the position never traded at 84500, so R is 84560 - 84300 = 260 and the
  // 2R rung is 85080. Measured from the order's own level the rung would be 84900, and the quote below would already
  // have taken the stop to breakeven on a trade that has not run two of its own risk.
  const btc = instrument({ quote: { bid: 85070, ask: 85075 } });
  const row = review({
    live: { positions: [position({ price_open: 84560 })], account: { currency: "USD" } },
    joined: { instruments: [btc] }
  })[0];
  assert.equal(row.entry, 84500, "the level the order asked for is kept as the record");
  assert.equal(row.fill, 84560, "and the price the position actually opened at is what is measured");
  assert.equal(row.risk, 260);
  assert.equal(row.trigger_price, null, "nothing is asked for while the market is short of the rung");
  assert.equal(row.decision, "keep");
  assert.match(row.reason, /the market has to reach 85080/);
  assert.equal(fillRisk({ fill: 84560, initialStop: 84300 }), 260, "the risk is the fill against the original stop");
  assert.equal(fillRisk({ fill: 84500, initialStop: null }), null, "and an unstated stop is not a risk");
});

test("a re-entry starts its own tracking and inherits nothing from the position before it", () => {
  // Ticket 700001 was taken to the trail at 4R earlier in the day. Ticket 700002 is the re-entry at the same level,
  // filled at 11:00 with nothing favourable printed since: it is on its first rung, its own window is empty, and the
  // earlier trade's high is not part of it.
  const bars = [
    candle("2026-12-04T02:00:00Z", 86100, 85000),
    candle("2026-12-04T11:05:00Z", 84600, 84450)
  ];
  const state = {
    placements: [
      placement({ order_ticket: 700001, placed_at_utc: "2026-12-04T01:30:00.000Z" }),
      placement({ order_ticket: 700002, reentry: true, placed_at_utc: "2026-12-04T10:30:00.000Z" })
    ],
    moves: [
      { ticket: 700001, rung: "breakeven", new_stop: 84550, moved_at_utc: "2026-12-04T02:10:00.000Z" },
      { ticket: 700001, rung: "trail", new_stop: 85500, best_price: 86100, at_r: 3, moved_at_utc: "2026-12-04T02:20:00.000Z" }
    ]
  };
  const row = review({
    bars,
    state,
    live: { positions: [position({ ticket: 700002 })], account: { currency: "USD" } }
  })[0];
  assert.equal(row.ticket, 700002);
  assert.equal(row.rung, null, "the newer ticket carries no rung of the earlier trade's");
  assert.equal(row.best_price, 84600, "and only its own reading - the bar after its fill - rather than the earlier trade's 86100");
  assert.equal(row.decision, "keep");
  assert.equal(
    marketExtreme("long", instrument({ m5: { bars } }), Date.parse("2026-12-04T11:00:00Z")),
    84600,
    "the earlier high is outside this ticket's window"
  );
});

// --- what the row says about how it read the market ---------------------------------------------------------------
test("the candle the fill landed in is named on the row rather than counted as a move after it", () => {
  // The fill landed at 11:02:30, inside the 11:00 candle. That candle's high is 85200 and its low is 84500, and bar
  // data cannot say which of the two was printed first, so the row states the candle, that it is excluded, and the
  // window the rungs were read in - a reader shown a high without that note would take it as evidence the market ran
  // after the fill.
  const bars = [candle("2026-12-04T11:00:00Z", 85200, 84500), candle("2026-12-04T11:05:00Z", 84620, 84490)];
  const row = review({
    bars,
    live: { positions: [position({ opened: { time_utc: "2026-12-04T11:02:30.000Z" } })], account: { currency: "USD" } }
  })[0];
  assert.equal(row.fill_candle.time_utc, "2026-12-04T11:00:00.000Z");
  assert.equal(row.fill_candle.closes_at_utc, "2026-12-04T11:05:00.000Z");
  assert.equal(row.fill_candle.ambiguous, true, "neither extreme can be dated against the fill");
  assert.equal(row.window.overlap_excluded, true);
  assert.equal(row.window.overlap_bar_utc, "2026-12-04T11:00:00.000Z");
  assert.equal(row.window.bars, 1, "only the bar that opens at or after the fill is a reading");
  assert.equal(row.window.first_bar_utc, "2026-12-04T11:05:00.000Z");
  assert.equal(row.window.from_utc, "2026-12-04T11:02:30.000Z");
  assert.match(row.window.note, /holds prices from both sides of it/);
});

// Lane 2's rungs, so the trail can be reached by a shorter run: the floor is 1R and the trail starts at 1.5R, both in
// the risk this trade's fill fixed.
const LANE2_RUNGS = { breakeven_r: 1, trail_from_r: 1.5, trail_behind_r: 1.5 };

test("a sighting an earlier run wrote down keeps a rung this snapshot's own bars no longer reach", () => {
  // The run at 11:30 saw 84950 - almost two and a half of this trade's risk - and wrote the price down. By noon this
  // snapshot's own bars carry nothing above 84600 and the quote stands at 84700, one risk above the fill and short of
  // the 1.5 the trail starts at: read from this snapshot alone the stop would stay where it is, and the rung the
  // earlier run had already reached would be lost to a later run whose window has moved past it.
  const bars = [candle("2026-12-04T11:05:00Z", 84600, 84450)];
  const breakeven = { ticket: 700001, rung: "breakeven", new_stop: 84550, moved_at_utc: "2026-12-04T11:20:00.000Z" };
  const fills = {
    "700001": {
      ticket: 700001,
      seen_at_utc: "2026-12-04T11:00:00.000Z",
      price_open: 84500,
      initial_stop: 84300,
      best: { ticket: 700001, side: "long", price: 84950, at_utc: "2026-12-04T11:30:00.000Z" }
    }
  };
  const live = { positions: [position({ stop_loss: 84550 })], account: { currency: "USD" } };
  const joined = { instruments: [instrument({ quote: { bid: 84700, ask: 84705 }, m5: { bars } })] };

  const remembered = review({ bars, live, joined, rungs: LANE2_RUNGS, state: { placements: [placement()], moves: [breakeven], fills } })[0];
  assert.equal(remembered.stored_sighting.price, 84950);
  assert.match(remembered.best_source, /a sighting an earlier run recorded at 2026-12-04T11:30:00.000Z/);
  assert.equal(remembered.best_price, 84950, "the earlier run's sighting is what the rungs are measured from");
  assert.equal(remembered.decision, "move");
  assert.equal(remembered.rung, "trail");
  assert.equal(remembered.new_stop, 84650, "1.5 risks behind that price, above the 84550 the stop already holds");
  assert.equal(remembered.at_r, 0.75, "the level is 0.75 of the risk above the fill, 1.5 risks below the price");
  assert.equal(remembered.observation, null, "the sighting stands further out than this run's own reading, so nothing new is written");

  const bare = review({ bars, live, joined, rungs: LANE2_RUNGS, state: { placements: [placement()], moves: [breakeven], fills: {} } })[0];
  assert.equal(bare.stored_sighting.price, null);
  assert.equal(bare.best_price, 84700, "without it, the snapshot's own quote is all there is");
  assert.equal(bare.decision, "keep");
  assert.match(bare.reason, /the trail starts at 1\.5 times the 200 its fill fixed, which is 84800/);
  assert.equal(bare.observation.price, 84700, "and this run's own reading is written down for the next one");
  assert.equal(bare.observation.at_utc, new Date(NOW).toISOString());
  assert.match(bare.observation.basis, /taken with the fill already open/);
});

test("a sighting dated before the fill is refused and the row says why", () => {
  // The price was recorded at 10:00, an hour before the position filled: it is the limit's own pre-entry price rather
  // than this trade's run, so it is not evidence for any rung.
  const bars = [candle("2026-12-04T11:05:00Z", 84600, 84450)];
  const fills = {
    "700001": { ticket: 700001, seen_at_utc: "2026-12-04T11:00:00.000Z", best: { price: 86000, at_utc: "2026-12-04T10:00:00.000Z" } }
  };
  const row = review({
    bars,
    rungs: LANE2_RUNGS,
    live: { positions: [position({ stop_loss: 84550 })], account: { currency: "USD" } },
    joined: { instruments: [instrument({ quote: { bid: 84700, ask: 84705 }, m5: { bars } })] },
    state: { placements: [placement()], moves: [{ ticket: 700001, rung: "breakeven", new_stop: 84550, moved_at_utc: "2026-12-04T11:20:00.000Z" }], fills }
  })[0];
  assert.equal(row.stored_sighting.price, null);
  assert.match(row.stored_sighting.refusal, /which is before the position filled at 2026-12-04T11:00:00\.000Z/);
  assert.equal(row.best_price, 84700, "so the reading is this snapshot's own");
  assert.equal(row.decision, "keep");
});

test("a restart keeps the original risk, and a moved stop does not redefine it", () => {
  const bars = [candle("2026-12-04T11:05:00Z", 84900, 84450)];
  const state = {
    placements: [placement()],
    moves: [{ ticket: 700001, rung: "breakeven", new_stop: 84550, moved_at_utc: "2026-12-04T11:10:00.000Z" }]
  };
  // The terminal holds the floor the first rung left, not the stop the trade was placed with. Reading R off the
  // held stop would be a trade whose risk had shrunk to 50 points, and the trail would follow a price that never ran.
  const row = review({
    bars,
    state,
    live: { positions: [position({ stop_loss: 84550 })], account: { currency: "USD" } }
  })[0];
  assert.equal(row.initial_stop, 84300, "the original stop is still the trade's own");
  assert.equal(row.risk, 200, "and it is what R is measured from, after the restart and after the move");
  assert.equal(row.decision, "keep");
  assert.match(row.reason, /already been taken to breakeven/, "the rung the state file remembers is read back");

  // A snapshot that states no open time for the position falls back to the instant this loop first saw it filled -
  // at or after the fill, never before - and says so.
  const remembered = review({
    bars,
    state: { ...state, fills: { "700001": { ticket: 700001, seen_at_utc: "2026-12-04T11:00:00.000Z", price_open: 84500, initial_stop: 84300 } } },
    live: { positions: [position({ stop_loss: 84550, opened: undefined })], account: { currency: "USD" } }
  })[0];
  assert.match(remembered.fill_basis, /first saw this ticket as a position/);
  assert.equal(remembered.risk, 200);
  assert.equal(remembered.fill_at_utc, "2026-12-04T11:00:00.000Z");
});

test("a stop the terminal already holds past the trail's level is left where it stands", () => {
  // The trail would stand 3R - 600 points - behind a furthest price of 86100, which is 85500. The position's own stop
  // is already at 86000, so there is nothing to send: the stop the market has to come back through is the one already
  // placed, and writing 85500 over it would hand back 500 points of protection the trade had already earned.
  const bars = [candle("2026-12-04T11:05:00Z", 86100, 84450)];
  const row = review({
    bars,
    joined: { instruments: [instrument({ quote: { bid: 86100, ask: 86105 }, m5: { bars } })] },
    state: {
      placements: [placement()],
      moves: [{ ticket: 700001, rung: "trail", new_stop: 86000, moved_at_utc: "2026-12-04T11:20:00.000Z" }]
    },
    live: { positions: [position({ stop_loss: 86000 })], account: { currency: "USD" } }
  })[0];
  assert.equal(row.decision, "keep");
  assert.equal(row.new_stop, null, "and no level is sent at all");
  assert.equal(row.held_stop, 86000);
  assert.equal(row.best_price, 86100, "the reading behind the refusal is on the row");
  assert.match(row.reason, /at or past it/, "the reason is that the stop already stands there");
});

test("the trail never walks a stop back, whatever price this run reads", () => {
  // A stop on a trade is only ever a step forward, and the step is measured against what the terminal actually holds
  // rather than against what an earlier run meant to send. Every reading from one rung below the trade to well past
  // its target is checked here, on both a long and a short, so a rung that slipped back would fail as a loosened stop
  // rather than as a wording change.
  const sides = [
    { side: "long", stop: 84300, prices: [84600, 84900, 85200, 85500, 85900, 86400], better: (a, b) => a > b },
    { side: "short", stop: 84700, prices: [84400, 84100, 83800, 83500, 83100, 82600], better: (a, b) => a < b }
  ];
  for (const lane of sides) {
    for (const held of [lane.stop, 84500, 84600, 85000]) {
      for (const price of lane.prices) {
        const isShort = lane.side === "short";
        const state = {
          placements: [placement({ side: lane.side, entry: 84500, level: 84500, stop: lane.stop, target: isShort ? 83500 : 85500 })],
          moves: [{ ticket: 700001, rung: "trail", new_stop: held, moved_at_utc: "2026-12-04T11:20:00.000Z" }]
        };
        const positionRow = position({
          side: isShort ? "sell" : "buy",
          price_open: 84500,
          stop_loss: held
        });
        const row = review({
          state,
          joined: {
            instruments: [instrument({
              quote: { bid: price, ask: price },
              m5: { bars: [isShort ? candle("2026-12-04T11:05:00Z", 84600, price) : candle("2026-12-04T11:05:00Z", price, 84400)] }
            })]
          },
          live: { positions: [positionRow], account: { currency: "USD" } }
        })[0];
        if (row.decision !== "move") {
          assert.equal(row.new_stop, null, `${lane.side} ${price}: a keep sends no level`);
          continue;
        }
        assert.ok(
          row.new_stop !== null && lane.better(row.new_stop, held),
          `${lane.side} at ${price} with the stop held at ${held}: ${row.new_stop} would be a loosened stop`
        );
        assert.ok(
          row.new_stop !== null && lane.better(row.new_stop, lane.stop),
          `${lane.side} at ${price}: ${row.new_stop} is behind the stop the trade was placed with`
        );
      }
    }
  }
});

test("a short's rungs are measured from its own fill and its own risk, and the opposite side is not shared", () => {
  const shortPlacement = placement({ side: "short", entry: 85500, stop: 85700, target: 84500, level: 85500, order_ticket: 700003 });
  const shortPosition = position({ ticket: 700003, side: "sell", price_open: 85500, stop_loss: 85700 });
  const call = ({ low, ask }) => review({
    state: { placements: [shortPlacement], moves: [] },
    live: { positions: [shortPosition], account: { currency: "USD" } },
    joined: { instruments: [instrument({ quote: { bid: ask - 10, ask }, m5: { bars: [candle("2026-12-04T11:05:00Z", 85600, low)] } })] }
  })[0];

  const short = call({ low: 85150, ask: 85170 });
  assert.equal(short.side, "short");
  assert.equal(short.risk, 200, "the fill against the stop above it");
  assert.equal(short.decision, "keep");
  assert.match(short.reason, /the market has to reach 85100/, "2R below the fill is where the first rung is");

  const reached = call({ low: 85090, ask: 85110 });
  assert.equal(reached.decision, "move");
  assert.equal(reached.rung, "breakeven");
  assert.equal(reached.trigger_price, 85100);
  assert.equal(reached.new_stop, 85450, "and breakeven on a short is the fill less the 50 points its own exit costs");
});

test("the broker's own clock is converted with the feed's offset, and refused when no offset is stated", () => {
  const server = Math.floor(Date.parse("2026-12-04T13:00:00Z") / 1000);
  const feed = { server_offset_seconds: 7200, positions: [] };
  const read = fillReading({ position: { ticket: 5, opened_server: server }, feed });
  assert.equal(read.at_utc, "2026-12-04T11:00:00.000Z", "13:00 on a UTC+2 server is 11:00 in the bars' own time");
  assert.equal(serverOffsetSeconds(feed), 7200);
  assert.equal(serverOffsetSeconds({ time_server: "2026-12-04T14:00:00Z", generated_at_utc: "2026-12-04T12:00:00Z" }), 7200, "and the two instants the feed writes are the same offset");
  const unstated = fillReading({ position: { ticket: 5, opened_server: server } });
  assert.equal(unstated.at_ms, null, "a terminal time with no stated offset is not a time this loop may place");
  assert.match(unstated.refusal, /states no offset/);
  // The feed's own position row writes the instant twice, so no conversion is needed and none is made.
  const fromFeed = fillReading({
    position: { ticket: 5 },
    feed: { positions: [{ ticket: 5, opened: { time_server: "2026-12-04T12:30:00Z", time_utc: "2026-12-04T10:30:00Z" } }] }
  });
  assert.equal(fromFeed.at_utc, "2026-12-04T10:30:00.000Z");
});

test("a fill that cannot be dated is recorded and left alone, and the row says why", () => {
  const bars = [candle("2026-12-04T11:05:00Z", 85200, 84450)];
  const first = review({
    bars,
    live: { positions: [position({ opened: undefined })], account: { currency: "USD" } },
    nowMs: NOW
  })[0];
  assert.equal(first.decision, "keep", "no window, no amendment");
  assert.equal(first.fill_at_utc, null);
  assert.match(first.reason, /first run to see this ticket as a position/);
  assert.equal(first.fill_record.ticket, 700001);
  assert.equal(first.fill_record.seen_at_utc, new Date(NOW).toISOString(), "the sighting is what the next run measures from");

  // The next run reads the sighting back: the pre-fill high at 11:05 is still outside the window, and the row says
  // which basis it used rather than claiming a fill time it does not have.
  const second = review({
    bars,
    state: { placements: [placement()], moves: [], fills: { "700001": first.fill_record } },
    live: { positions: [position({ opened: undefined })], account: { currency: "USD" } },
    nowMs: NOW
  })[0];
  assert.match(second.fill_basis, /first saw this ticket as a position/);
  assert.equal(second.fill_at_utc, new Date(NOW).toISOString());
  assert.equal(second.decision, "keep");
  assert.match(second.reason, /the market has to reach 84900/);
});

// --- the session's own history: a target it has already reached retires the set-up ---------------------------------
function reading(over = {}) {
  return {
    symbol: "BTCUSD",
    asset: "BTC",
    stage: "confirmed",
    side: "long",
    level: { price: 84500 },
    confirmation: { time_utc: "2026-12-04T11:50:00+00:00", close: 84500, beyond: { points: 40 } },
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

function decideWith({ bars, state, readings = [reading()], options = OPTIONS } = {}) {
  return decide({
    readings,
    state: state || { placements: [], moves: [] },
    live: { ours: [], positions: [], orders: [] },
    options,
    nowMs: NOW,
    instruments: [instrument({ m5: { bars } })]
  });
}

test("a target the session has already reached retires the set-up for the rest of it", () => {
  // The session opened at 05:00Z (05:00 London in December). Its very first candle - the opening bar - traded up to
  // 85600, through the 85500 the long set-up aims at, and price then came back down to the entry level. Nothing was
  // taken at the time, and the set-up is still confirmed at 11:50 - but the move it was left for has already been
  // made, so no ticket goes out for it.
  const bars = [
    candle("2026-12-04T05:00:00Z", 85600, 84400),
    candle("2026-12-04T11:45:00Z", 84600, 84400),
    candle("2026-12-04T11:50:00Z", 84550, 84450)
  ];
  const decision = decideWith({ bars });
  assert.equal(decision.candidates.length, 0, "the confirmed reading places nothing");
  assert.equal(decision.rows[0].decision, "skip");
  assert.equal(decision.rows[0].retired, true);
  assert.match(decision.rows[0].reason, /retired for this session/);
  assert.equal(decision.retirements.length, 1, "and the retirement is written down");
  assert.equal(decision.retirements[0].first_touch_utc, "2026-12-04T05:00:00.000Z");
  assert.equal(decision.retirements[0].session, "2026-12-04", "the session is the London date its 05:00 boundary fell on");
  assert.equal(decision.retirements[0].session_basis, "london-05:00");
  assert.equal(decision.retirements[0].session_start_utc, "2026-12-04T05:00:00.000Z");
  assert.equal(decision.retirements[0].session_end_utc, "2026-12-05T05:00:00.000Z");
  assert.equal(decision.session, "2026-12-04");

  // The retirement survives a restart, and a refreshed signal for the same set-up does not revive it: the row is
  // read back from the state file, and nothing new is written.
  const again = decideWith({ bars, state: { placements: [], moves: [], retired: decision.retirements } });
  assert.equal(again.rows[0].retired, true);
  assert.equal(again.retirements.length, 0, "a set-up already retired is not retired twice");
  assert.match(again.rows[0].reason, /retired for this session/);
});

test("a stop-out alone does not retire the set-up, and neither does another level or the opposite side", () => {
  // The session's own low ran well past the stop below the entry, which is a stop-out and not an answer to the
  // target: the set-up keeps its ticket.
  const stoppedOut = [
    candle("2026-12-04T05:00:00Z", 84600, 83000),
    candle("2026-12-04T11:50:00Z", 84550, 84450)
  ];
  const decision = decideWith({ bars: stoppedOut });
  assert.equal(decision.candidates.length, 1, "the target was never reached, so the set-up is live");
  assert.equal(decision.retirements.length, 0);

  const rows = [
    { symbol: "BTCUSD", side: "long", level: 84500, target: 85500, session: "2026-12-04", session_basis: "london-05:00", first_touch_utc: "2026-12-04T05:00:00.000Z" }
  ];
  const ask = over => retiredSetup({ state: { retired: rows }, session: "2026-12-04", symbol: "BTCUSD", side: "long", level: 84500, target: 85500, ...over });
  assert.ok(ask({}), "the same set-up is retired");
  assert.equal(ask({ side: "short" }), null, "the opposite direction is a different set-up");
  assert.equal(ask({ level: 83500 }), null, "another level is a different set-up");
  assert.equal(ask({ target: 86500 }), null, "another target is a different set-up");
  assert.equal(ask({ session: "2026-12-05" }), null, "and a new session retires nothing");
  assert.equal(ask({ symbol: "XAUUSD" }), null, "as does another pair");
  assert.equal(
    setupIdentity({ symbol: "BTCUSD", side: "long", level: 84500, target: 85500 }),
    "BTCUSD|long|84500.00000000|85500.00000000",
    "the identity is the pair, the side, the level and the target"
  );
  // A row that states no target - the blind lane's - matches its line and direction whatever target a plan works out.
  const blindRows = [{ symbol: "BTCUSD", side: "long", level: 83500, target: null, session: "2026-12-04" }];
  assert.ok(retiredSetup({ state: { retired: blindRows }, symbol: "BTCUSD", side: "long", level: 83500, target: 84800, session: "2026-12-04" }));
  assert.equal(retiredSetup({ state: { retired: blindRows }, symbol: "BTCUSD", side: "short", level: 83500, target: 84800, session: "2026-12-04" }), null);
});

test("a target reached before the limit was even left still takes that limit out", () => {
  // The window a standing limit's target is judged in is the session, not the instant the ticket went out: the touch
  // at 05:05 - its opening bar - happened hours before this limit was placed at 10:00, and it answers the same move.
  const bars = [
    candle("2026-12-04T05:05:00Z", 85600, 84400),
    candle("2026-12-04T11:50:00Z", 84550, 84450)
  ];
  const live = {
    orders: [{ ticket: 700010, symbol: "BTCUSD", magic: ORDER_MAGIC, type: "ORDER_TYPE_BUY_LIMIT", side: "buy", price_open: 84500, take_profit: 85500 }]
  };
  const joined = { instruments: [instrument({ quote: { bid: 84500, ask: 84505 }, m5: { bars } })] };
  const cycles = new Map([["BTCUSD", { placed_at_utc: "2026-12-04T10:00:00.000Z", target: 85500 }]]);
  const row = reviewPendings({
    live,
    joined,
    calls: { directions: { BTC: "BULLISH_LEAN" } },
    cycles,
    magic: ORDER_MAGIC,
    nowMs: NOW
  })[0];
  assert.equal(row.decision, "cancel");
  assert.equal(row.target_reached, true);
  assert.equal(row.target_line, 85500);
  assert.match(row.reason, /has been reached without the entry filling/);

  // The same order on a session whose own candles never reached the target stands: the window is history, and a
  // window with no touch in it retires nothing.
  const quiet = reviewPendings({
    live,
    joined: { instruments: [instrument({ quote: { bid: 84500, ask: 84505 }, m5: { bars: [candle("2026-12-04T11:50:00Z", 84550, 84450)] } })] },
    calls: { directions: { BTC: "BULLISH_LEAN" } },
    cycles,
    magic: ORDER_MAGIC,
    nowMs: NOW
  })[0];
  assert.equal(quiet.decision, "keep");
});

test("the blind lane's pair moves out to the next lines when both of its set-ups are retired", () => {
  const levels = [
    { price: 85500, role: "seed", label: "85500" },
    { price: 84500, role: "seed", label: "84500" },
    { price: 83500, role: "seed", label: "83500" }
  ];
  const joined = {
    instruments: [{
      symbol: "BTCUSD",
      dashboard_asset: "BTC",
      available: true,
      point: 0.01,
      levels,
      m5: { bars: [candle("2026-12-04T11:55:00Z", 84400, 84000)] }
    }]
  };
  const retired = [
    { symbol: "BTCUSD", side: "long", level: 83500, target: null, session: "2026-12-04" },
    { symbol: "BTCUSD", side: "short", level: 83500, target: null, session: "2026-12-04" },
    { symbol: "BTCUSD", side: "long", level: 84500, target: null, session: "2026-12-04" },
    { symbol: "BTCUSD", side: "short", level: 84500, target: null, session: "2026-12-04" }
  ];
  const state = {
    blind: { BTCUSD: { price: 84000, lower: { price: 83500 }, upper: { price: 84500 }, selected_at_utc: "2026-12-04T08:00:00.000Z" } },
    retired
  };
  const watch = blindWatchPairs({ state, joined, cycles: new Map(), nowMs: NOW });
  assert.equal(watch.pairs.BTCUSD.upper.price, 85500, "the pair is re-selected out past both retired lines");
  assert.equal(watch.pairs.BTCUSD.lower, null, "and nothing is left below the price");
  assert.equal(watch.events[0].action, "reselect");
  assert.match(watch.events[0].reason, /both set-ups on the pair have had their target reached/);

  // One side retired is not enough: the pair stays, the retired side is refused by the decision, and the other one
  // still trades.
  const half = blindWatchPairs({
    state: { blind: state.blind, retired: retired.filter(row => row.level === 83500) },
    joined,
    cycles: new Map(),
    nowMs: NOW
  });
  assert.equal(half.pairs.BTCUSD.lower.price, 83500);
  assert.equal(half.pairs.BTCUSD.upper.price, 84500);
  assert.equal(half.events[0].action, "kept");
});

test("a target reading with no session or no bars retires nothing", () => {
  const btc = instrument({ m5: { bars: [candle("2026-12-04T11:50:00Z", 85600, 84400)] } });
  assert.equal(targetTouchedInSession({ side: "long", target: 85500, instrument: btc, sessionStartMs: null, nowMs: NOW }).touched, null);
  assert.equal(targetTouchedInSession({ side: "long", target: 85500, instrument: instrument(), sessionStartMs: SESSION_START, nowMs: NOW }).touched, null);
  assert.equal(targetTouchedInSession({ side: "long", target: null, instrument: btc, sessionStartMs: SESSION_START, nowMs: NOW }).touched, null);
  const touched = targetTouchedInSession({ side: "long", target: 85500, instrument: btc, sessionStartMs: SESSION_START_OF(NOW), nowMs: NOW });
  assert.equal(touched.touched, true);
  assert.equal(touched.first_utc, "2026-12-04T11:50:00.000Z");
  assert.equal(SESSION_START_OF(NOW), SESSION_START, "the session this file's fixtures are dated in");
});

// --- a session the snapshot cannot see the whole of: a hole, not a verdict ------------------------------------------
// The state of the reading is stated by `targetTouchedInSession` itself: `covered` when the snapshot's oldest bar opens
// at or before the session's first instant, `partial` when the history begins later, `no-bars` when the pair carries
// none. Only a touch retires a level, so the last two leave the answer unknown - and an unknown answer is not a reason
// to refuse a ticket. It is written down on the decision, and the set-up is judged exactly as it was judged before the
// distinction existed.
test("a snapshot whose history begins after the session opened states the hole and judges the set-up as before", () => {
  const history = [candle("2026-12-04T11:45:00Z", 84600, 83000), candle("2026-12-04T11:50:00Z", 84550, 84450)];
  const quietBefore = candle("2026-12-04T02:00:00Z", 84500, 84200);
  const partial = decideWith({ bars: history });
  const covered = decideWith({ bars: [quietBefore, ...history] });

  assert.equal(partial.target_coverage.length, 1, "the stretch before the first bar is stated rather than assumed empty");
  const hole = partial.target_coverage[0];
  assert.equal(hole.status, "partial");
  assert.equal(hole.symbol, "BTCUSD");
  assert.equal(hole.side, "long");
  assert.equal(hole.level, 84500);
  assert.equal(hole.target, 85500);
  assert.equal(hole.session, "2026-12-04");
  assert.equal(hole.earliest_bar_utc, "2026-12-04T11:45:00.000Z");
  assert.equal(hole.session_start_utc, "2026-12-04T05:00:00.000Z");
  assert.match(hole.reason, /begins at 2026-12-04T11:45:00\.000Z, after the session opened at 2026-12-04T05:00:00\.000Z/);
  assert.match(hole.reason, /not a statement that the target was untouched/);

  // The hole changes what the run says, never what it does: the same rows, the same decision, no retirement.
  assert.deepEqual(
    partial.rows.map(row => [row.symbol, row.decision]),
    covered.rows.map(row => [row.symbol, row.decision]),
    "the set-up is judged as it was before the distinction existed"
  );
  assert.equal(partial.rows[0].retired, undefined, "nothing is retired on a history this run cannot answer for");
  assert.equal(partial.retirements.length, 0);
  assert.equal(covered.target_coverage.length, 0, "a history that reaches back past the session has no hole");
  assert.equal(covered.rows[0].decision, partial.rows[0].decision);
});

test("a pair with no bars at all states that hole too, and a covered session that never reached the target states none", () => {
  const none = decideWith({ bars: [] });
  assert.equal(none.target_coverage.length, 1);
  assert.equal(none.target_coverage[0].status, "no-bars");
  assert.equal(none.target_coverage[0].earliest_bar_utc, null);
  assert.match(none.target_coverage[0].reason, /carries no M5 bars for BTCUSD/);
  assert.equal(none.retirements.length, 0);

  const covered = decideWith({
    bars: [candle("2026-12-03T22:00:00Z", 84500, 84200), candle("2026-12-04T11:50:00Z", 84550, 84450)]
  });
  assert.equal(covered.target_coverage.length, 0, "the session's whole history is in the snapshot and the target was not in it");
  assert.equal(covered.retirements.length, 0);
});


