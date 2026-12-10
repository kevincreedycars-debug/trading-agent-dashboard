// Contract tests for the L2L deviation rule: the four steps the user asked for, read from the artifacts the
// lane already publishes.
//
// The rule is arithmetic over three files - the Layer 1 calls, the marked ladder and the M5 bars - and it
// is the place where a wrong answer would be expensive, so what is asserted here is the arithmetic and the
// refusals: which stage a reading stands in, that a limit ticket is the line the candle deviated with the
// next marked line as its 5R target and the stop at one fifth of that distance, that one pair never carries
// two tickets, and that the module carries no order call at all. The page wiring is asserted at source
// level, the way the levels tests assert theirs.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  DEVIATION_TIMEFRAME,
  REWARD_R_MULTIPLE,
  LANE_MAGIC,
  STAGES,
  SIDES,
  MIN_LEVELS_PER_SIDE,
  ladderCoverage,
  normaliseDirection,
  sideForDirection,
  readLevels,
  readBars,
  nearestBelow,
  nearestAbove,
  buildPlan,
  reentryPlan,
  crossedSince,
  laneHoldings,
  holdingPlan,
  strategyReadings,
  strategySummary,
  planMarkerPrices
} = require("../lib/l2l_strategy.js");

const repoRoot = path.join(__dirname, "..");

function bar(minutes, open, high, low, close) {
  const hour = 15 + Math.floor(minutes / 60);
  const minute = String(minutes % 60).padStart(2, "0");
  return { time_utc: `2026-10-04T${String(hour).padStart(2, "0")}:${minute}:00Z`, open, high, low, close };
}

// Two marked levels 1,000 apart, the shape the user's ladders actually have, and three M5 bars that end at
// a close. Each case moves only the two closes the rule reads: the confirming candle and the one before it.
const LEVELS = [
  { price: 85500.0, role: "derived", label: "derived 85500" },
  { price: 84500.0, role: "seed", label: "seed 84500" },
  { price: 83500.0, role: "derived", label: "derived 83500" }
];

function barsEndingAt(close, options = {}) {
  const { previousClose = 84480, low = close - 200, high = close + 50, level = 84500, held = null } = options;
  // The documented rule is a three-leg reclaim: the level is *held* on the trade's own side, *left* beyond it, and
  // the newest close comes *back* across it. A block carrying only the last two legs is a first crossing, which the
  // ruleset refuses by name ("99 -> 98 -> 101 ... nothing"), so the fixture carries the held leg the rule requires.
  const side = options.side || (close >= previousClose ? "long" : "short");
  const heldClose = held === null ? (side === "long" ? level + 200 : level - 200) : held;
  return [
    bar(0, heldClose, heldClose + 40, heldClose - 40, heldClose),
    {
      time_utc: "2026-10-04T15:05:00Z",
      open: heldClose,
      high: Math.max(heldClose, previousClose) + 20,
      low: Math.min(heldClose, previousClose) - 20,
      close: previousClose
    },
    { time_utc: "2026-10-04T15:10:00Z", open: previousClose, high, low, close }
  ];
}


test("the rule's own constants are the ones the user asked for", () => {
  assert.equal(DEVIATION_TIMEFRAME, "M5");
  assert.equal(REWARD_R_MULTIPLE, 5);
  assert.deepEqual(SIDES, ["long", "short"]);
  assert.ok(STAGES.includes("confirmed") && STAGES.includes("waiting") && STAGES.includes("blocked"));
});

test("a direction is read from the dashboard's own words", () => {
  assert.equal(normaliseDirection("BULLISH"), "BULLISH");
  assert.equal(normaliseDirection("BEARISH_LEAN"), "BEARISH");
  assert.equal(normaliseDirection(" bullish "), "BULLISH");
  assert.equal(normaliseDirection("NEUTRAL"), null);
  assert.equal(normaliseDirection("PENDING"), null);
  assert.equal(normaliseDirection(null), null);
  assert.equal(sideForDirection("BULLISH"), "long");
  assert.equal(sideForDirection("BEARISH"), "short");
  assert.equal(sideForDirection("NEUTRAL"), null);
});

test("levels and bars are reduced to the rows the rule can read", () => {
  const levels = readLevels([
    { price: "84500", role: "seed" },
    { price: 85500, role: "derived" },
    { price: 0, role: "seed" },
    { price: null }
  ]);
  assert.deepEqual(levels.map(level => level.price), [85500, 84500]);
  assert.equal(levels[0].role, "derived");
  assert.equal(levels[1].role, "seed");

  // A block published newest-first still ends at the newest bar, and a row that is not a candle is dropped.
  const bars = readBars([
    bar(10, 1, 2, 0.5, 1.5),
    bar(0, 1, 2, 0.5, 1.5),
    { time_utc: "2026-10-04T15:05:00Z", open: 1, high: 2, low: null, close: 1.5 }
  ]);
  assert.equal(bars.length, 2);
  assert.equal(bars[bars.length - 1].time_utc, "2026-10-04T15:10:00Z");
});

test("the line under and the line over a price are the only two the rule needs", () => {
  const levels = readLevels(LEVELS);
  assert.equal(nearestBelow(levels, 85000).price, 84500);
  assert.equal(nearestAbove(levels, 85000).price, 85500);
  assert.equal(nearestBelow(levels, 83000), null);
  assert.equal(nearestAbove(levels, 86000), null);
});

test("an open position blocks the pair rather than doubling it", () => {
  const plan = buildPlan({
    symbol: "BTCUSD",
    direction: "BULLISH",
    levels: LEVELS,
    bars: barsEndingAt(85000),
    point: 0.01,
    position: { symbol: "BTCUSD", ticket: 1 }
  });
  assert.equal(plan.stage, "blocked");
  assert.equal(plan.available, false);
  assert.equal(plan.plan, null);
  assert.match(plan.reason, /one trade at a time/);
});

test("no call and no levels are refused, and said plainly", () => {
  const noCall = buildPlan({ symbol: "EURUSD", direction: "NEUTRAL", levels: LEVELS, bars: barsEndingAt(85000) });
  assert.equal(noCall.stage, "no-call");
  assert.equal(noCall.available, false);
  assert.equal(noCall.plan, null);
  assert.equal(noCall.side, null);
  assert.match(noCall.reason, /no direction/);

  const noLevels = buildPlan({ symbol: "XAUUSD", direction: "BULLISH", levels: [], bars: barsEndingAt(85000) });
  assert.equal(noLevels.stage, "no-levels");
  assert.match(noLevels.reason, /No L2L level is marked/);

  // A single bar is not a history: with nothing before the newest close the rule cannot say it crossed a line.
  const tooFew = buildPlan({ symbol: "US100.cash", direction: "BULLISH", levels: LEVELS, bars: barsEndingAt(85000).slice(0, 1) });
  assert.equal(tooFew.stage, "unavailable");
  assert.match(tooFew.reason, /no close can be judged/);
});

test("a close that has not cleared a line leaves the rule waiting, and says which line it is watching", () => {
  const plan = buildPlan({
    symbol: "BTCUSD",
    direction: "BULLISH",
    levels: LEVELS,
    bars: barsEndingAt(84400, { low: 84200 }),
    point: 0.01
  });
  assert.equal(plan.stage, "waiting");
  assert.equal(plan.available, false);
  assert.equal(plan.plan, null);
  assert.equal(plan.watch.level.price, 84500);
  assert.equal(plan.watch.distance.price, 100);
  assert.match(plan.reason, /Waiting for a M5 close above a marked level/);

  // A close that clears the line by less than one point of the instrument's own grid has not cleared it.
  const hairline = buildPlan({
    symbol: "BTCUSD",
    direction: "BULLISH",
    levels: LEVELS,
    bars: barsEndingAt(84500.005, { low: 84300 }),
    point: 0.01
  });
  assert.equal(hairline.stage, "waiting");
});

test("a confirmed long is a limit at the deviated line, the next marked line as its 5R target, and the stop a fifth of that distance", () => {
  const plan = buildPlan({
    symbol: "BTCUSD",
    direction: "BULLISH",
    levels: LEVELS,
    bars: barsEndingAt(84700, { low: 84400 }),
    point: 0.01
  });
  assert.equal(plan.stage, "confirmed");
  assert.equal(plan.available, true);
  assert.equal(plan.side, "long");
  assert.equal(plan.level.price, 84500);
  // The entry is the line the candle deviated: the rule buys the retrace to it, so it is a limit, not a
  // market order.
  assert.equal(plan.plan.entry, 84500);
  assert.equal(plan.plan.entry_type, "limit");
  // The target is the next line the user has marked past that entry - 85500 on this ladder - and the stop is
  // the distance that makes it worth five times the risk: 1,000 over five, so 200 behind the entry.
  assert.equal(plan.plan.target, 85500);
  assert.equal(plan.plan.target_level.price, 85500);
  assert.equal(plan.plan.target_level.role, "derived");
  assert.equal(plan.plan.reward, 1000);
  assert.equal(plan.plan.risk, 200);
  assert.equal(plan.plan.stop, 84300);
  assert.equal(plan.plan.r_multiple, 5);
  assert.equal(plan.plan.risk_points, 20000);
  assert.equal(plan.plan.reward_points, 100000);
  assert.equal(plan.confirmation.close, 84700);
  assert.equal(plan.confirmation.beyond.price, 200);
  assert.equal(plan.confirmation.time_utc, "2026-10-04T15:10:00Z");
  assert.match(plan.reason, /aims the 5R target at the next marked line 85500/);
});

test("a confirmed short is the mirror image: the next line below is the target and the stop is a fifth of it", () => {
  const plan = buildPlan({
    symbol: "EURUSD",
    direction: "BEARISH",
    levels: LEVELS,
    bars: barsEndingAt(84300, { previousClose: 84600, high: 84900, low: 84250 }),
    point: 0.01
  });
  assert.equal(plan.stage, "confirmed");
  assert.equal(plan.side, "short");
  assert.equal(plan.level.price, 84500);
  assert.equal(plan.plan.entry, 84500);
  // The same two steps as the long, mirrored: 83500 is the next line marked below the entry, so the target is
  // 1,000 away and the stop sits 200 above the entry rather than behind any high.
  assert.equal(plan.plan.target, 83500);
  assert.equal(plan.plan.reward, 1000);
  assert.equal(plan.plan.risk, 200);
  assert.equal(plan.plan.stop, 84700);
  assert.ok(plan.plan.target < plan.plan.entry);
  assert.ok(plan.plan.stop > plan.plan.entry);
});

test("a candle that opens a five-minute bucket has not closed, so it confirms nothing yet", () => {
  // The last bar of the block opens at 15:15 and closes at 84700, above the 84500 line. While its own five
  // minutes are still running its close is just the price now, so the rule reads the bar before it - the
  // 15:10 close of 84400, which has crossed nothing - rather than firing on a half-formed candle.
  const bars = barsEndingAt(84700, { low: 84400 }).slice(0, 2).concat([
    { time_utc: "2026-10-04T15:10:00Z", open: 84480, high: 84510, low: 84250, close: 84400 },
    { time_utc: "2026-10-04T15:15:00Z", open: 84400, high: 84750, low: 84400, close: 84700 }
  ]);
  const forming = buildPlan({
    symbol: "BTCUSD",
    direction: "BULLISH",
    levels: LEVELS,
    bars,
    point: 0.01,
    nowMs: Date.parse("2026-10-04T15:16:00Z")
  });
  assert.equal(forming.stage, "waiting");
  assert.equal(forming.confirmation.time_utc, "2026-10-04T15:10:00Z");

  const closed = buildPlan({
    symbol: "BTCUSD",
    direction: "BULLISH",
    levels: LEVELS,
    bars,
    point: 0.01,
    nowMs: Date.parse("2026-10-04T15:20:00Z")
  });
  assert.equal(closed.stage, "confirmed");
  assert.equal(closed.confirmation.time_utc, "2026-10-04T15:15:00Z");
});

test("the stop no longer comes from any bar, so a stale block cannot define it", () => {
  // A weekend, a dropped row: the bars before the reclaim are two days old. They do not stop the crossing from
  // confirming - the legs the rule needs are the ones inside the confirming candle's own session - and they no
  // longer have any say in where the stop goes, because the ladder sets the target and the target sets the stop.
  const stale = [
    { time_utc: "2026-10-02T20:45:00Z", open: 80050, high: 80100, low: 79900, close: 80000 },
    { time_utc: "2026-10-02T20:50:00Z", open: 80000, high: 80050, low: 79000, close: 80010 }
  ];
  // The reclaim itself: held above 84500, left below it, and the newest close back above it.
  const bars = stale.concat([
    { time_utc: "2026-10-04T15:00:00Z", open: 84600, high: 84640, low: 84560, close: 84600 },
    { time_utc: "2026-10-04T15:05:00Z", open: 84600, high: 84620, low: 84380, close: 84400 },
    { time_utc: "2026-10-04T15:10:00Z", open: 84400, high: 84800, low: 84400, close: 84700 }
  ]);
  const plan = buildPlan({ symbol: "BTCUSD", direction: "BULLISH", levels: LEVELS, bars, point: 0.01 });
  assert.equal(plan.stage, "confirmed");
  assert.equal(plan.plan.entry, 84500);
  assert.equal(plan.plan.target, 85500);
  assert.equal(plan.plan.risk, 200);
  assert.equal(plan.plan.stop, 84300);
  // The legs the reading was judged on are stated, and they are the two in the session - not the stale ones.
  assert.equal(plan.confirmation.time_utc, "2026-10-04T15:10:00Z");
  assert.equal(plan.deviation.left, true);
  assert.equal(plan.deviation.bar.time_utc, "2026-10-04T15:00:00Z");
  assert.equal(plan.deviation.excursion.time_utc, "2026-10-04T15:05:00Z");
});

test("a candle that closes past two lines at once enters at the last line it deviated, and aims at the line past that", () => {
  // One five-minute candle taking out two marked lines leaves two readings of "the level that was deviated".
  // The rule takes the *last* line it deviated - the higher one for a long, the one price finished nearest
  // past - because that is the line the retrace comes back to first, and the line beyond it is then the next
  // level marked on the chart, which is the 5R target.
  const ladder = [
    { price: 85500.0, role: "derived" },
    { price: 85000.0, role: "derived" },
    { price: 84500.0, role: "seed" },
    { price: 83500.0, role: "derived" }
  ];
  const bars = [
    { time_utc: "2026-10-04T14:55:00Z", open: 85100, high: 85140, low: 85060, close: 85100 },
    { time_utc: "2026-10-04T15:00:00Z", open: 85100, high: 85120, low: 84280, close: 84300 },
    { time_utc: "2026-10-04T15:05:00Z", open: 84300, high: 84450, low: 84250, close: 84400 },
    { time_utc: "2026-10-04T15:10:00Z", open: 84400, high: 85250, low: 84350, close: 85200 }
  ];
  const plan = buildPlan({ symbol: "BTCUSD", direction: "BULLISH", levels: ladder, bars, point: 0.01 });
  assert.equal(plan.stage, "confirmed");
  assert.equal(plan.plan.entry, 85000);
  assert.equal(plan.plan.target, 85500);
  assert.equal(plan.plan.reward, 500);
  assert.equal(plan.plan.risk, 100);
  assert.equal(plan.plan.stop, 84900);
});

test("a crossing with no line left marked past it is refused rather than aimed at nothing", () => {
  // 84500 is the top of this ladder, so the candle really did deviate a line and there is still no next
  // level to put the 5R target at. The rule says which fact is missing instead of inventing a distance.
  const ladder = [
    { price: 84500.0, role: "seed" },
    { price: 83500.0, role: "derived" }
  ];
  const plan = buildPlan({
    symbol: "BTCUSD",
    direction: "BULLISH",
    levels: ladder,
    bars: barsEndingAt(84700, { low: 84400 }),
    point: 0.01
  });
  assert.equal(plan.stage, "waiting");
  assert.equal(plan.available, false);
  assert.equal(plan.plan, null);
  assert.equal(plan.level.price, 84500);
  assert.equal(plan.confirmation.beyond.price, 200);
  assert.match(plan.reason, /the last marked line on that side/);
});

test("a next line so close that five to one puts the stop inside the grid is refused too", () => {
  // Four hundredths of a point of reward over five is eight thousandths behind the entry, which is inside
  // BTCUSD's own 0.01 grid: a stop has to be a price, so this ticket is not stated.
  const ladder = [
    { price: 84500.04, role: "derived" },
    { price: 84500.0, role: "seed" }
  ];
  const plan = buildPlan({
    symbol: "BTCUSD",
    direction: "BULLISH",
    levels: ladder,
    bars: barsEndingAt(84500.02, { low: 84400 }),
    point: 0.01
  });
  assert.equal(plan.stage, "waiting");
  assert.equal(plan.available, false);
  assert.equal(plan.plan, null);
  assert.match(plan.reason, /inside the level's own tick/);
});

test("one reading per instrument is produced for every pair the feed publishes", () => {
  const readings = strategyReadings({
    instruments: [
      { symbol: "EURUSD", dashboard_asset: "EUR", point: 0.00001, m5: { bars: barsEndingAt(84700, { low: 84400 }) } },
      { symbol: "XAUUSD", dashboard_asset: "GOLD", point: 0.01, levels: LEVELS, m5: { bars: barsEndingAt(84400, { low: 84200 }) } },
      { symbol: "US100.cash", dashboard_asset: "NQ", point: 0.1, levels: LEVELS, m5: { bars: barsEndingAt(84700, { low: 84400 }) } },
      { symbol: "BTCUSD", dashboard_asset: "BTC", point: 0.01, levels: LEVELS, m5: { bars: barsEndingAt(84700, { low: 84400 }) } }
    ],
    calls: { EUR: "BULLISH", GOLD: "BEARISH", NQ: "BULLISH", BTC: "BULLISH" },
    positions: [{ symbol: "BTCUSD", ticket: 297646459 }]
  });
  // The first instrument carries no levels of its own, which is the artifact's own empty state; the pair
  // with a stored call and no ladder is a reading, not an error.
  assert.deepEqual(readings.map(reading => reading.symbol), ["EURUSD", "XAUUSD", "US100.cash", "BTCUSD"]);
  assert.equal(readings[0].stage, "no-levels");
  assert.equal(readings[1].stage, "waiting");
  assert.equal(readings[2].stage, "confirmed");
  assert.equal(readings[3].stage, "blocked");

  const summary = strategySummary(readings);
  assert.equal(summary.instruments, 4);
  assert.equal(summary.confirmed, 1);
  assert.equal(summary.waiting, 1);
  assert.equal(summary.blocked, 1);
  assert.equal(summary.noLevels, 1);
  assert.equal(strategySummary([]).instruments, 0);
});

test("an instant handed in is handed through to every pair's reading", () => {
  // The page reads one clock for all four pairs, so a bar that is still forming on the chart is still
  // forming for every row of the rule: the same block read with and without the instant has to disagree,
  // and all four rows have to move together rather than one of them firing on a half-formed candle.
  const bars = barsEndingAt(84700, { low: 84400 }).slice(0, 2).concat([
    { time_utc: "2026-10-04T15:10:00Z", open: 84480, high: 84510, low: 84250, close: 84400 },
    { time_utc: "2026-10-04T15:15:00Z", open: 84400, high: 84750, low: 84400, close: 84700 }
  ]);
  const input = {
    instruments: ["EURUSD", "XAUUSD", "US100.cash", "BTCUSD"].map((symbol, index) => ({
      symbol,
      dashboard_asset: ["EUR", "GOLD", "NQ", "BTC"][index],
      point: 0.01,
      levels: LEVELS,
      m5: { bars }
    })),
    calls: { EUR: "BULLISH", GOLD: "BULLISH", NQ: "BULLISH", BTC: "BULLISH" }
  };
  const forming = strategyReadings({ ...input, nowMs: Date.parse("2026-10-04T15:16:00Z") });
  assert.deepEqual(forming.map(reading => reading.stage), ["waiting", "waiting", "waiting", "waiting"]);
  assert.deepEqual(forming.map(reading => reading.confirmation.time_utc), [
    "2026-10-04T15:10:00Z", "2026-10-04T15:10:00Z", "2026-10-04T15:10:00Z", "2026-10-04T15:10:00Z"
  ]);

  const closed = strategyReadings({ ...input, nowMs: Date.parse("2026-10-04T15:20:00Z") });
  assert.deepEqual(closed.map(reading => reading.stage), ["confirmed", "confirmed", "confirmed", "confirmed"]);
  // Without an instant the newest row is read as closed, which is what a caller with no clock gets.
  assert.deepEqual(strategyReadings(input).map(reading => reading.stage), ["confirmed", "confirmed", "confirmed", "confirmed"]);
});

// The trade's own re-entry, corrected by the user on 2026-10-05: "It should have re-entered at the same level it
// originally was triggered on until price crosses the next level." The entry is that level, priced with the same
// ladder arithmetic as any other ticket, and no candle is asked for a crossing - the crossing that opened the
// trade has already happened and this is still that trade.
test("the trade's own level is priced as a ticket without asking the candles for a crossing", () => {
  const plan = reentryPlan({ symbol: "BTCUSD", side: "long", entry: 84500, levels: LEVELS, point: 0.01 });
  assert.equal(plan.stage, "confirmed");
  assert.equal(plan.available, true);
  assert.equal(plan.side, "long");
  assert.equal(plan.direction, "BULLISH");
  assert.equal(plan.level.price, 84500);
  assert.equal(plan.level.role, "trade");
  assert.equal(plan.confirmation, null, "no candle is read: the level is the trade's own, not a fresh crossing");
  assert.equal(plan.plan.entry, 84500);
  assert.equal(plan.plan.entry_type, "limit");
  assert.equal(plan.plan.target, 85500);
  assert.equal(plan.plan.target_level.price, 85500);
  assert.equal(plan.plan.reward, 1000);
  assert.equal(plan.plan.risk, 200);
  assert.equal(plan.plan.stop, 84300);
  assert.equal(plan.plan.r_multiple, 5);
  assert.equal(plan.plan.risk_points, 20000);
  assert.equal(plan.plan.reward_points, 100000);
  assert.match(plan.reason, /the limit goes back to that same level/);
});

test("the trade's own level is mirrored for a short, and priced at the multiple it is given", () => {
  const levels = [{ price: 1.2 }, { price: 1.1 }, { price: 1.0 }];
  const short = reentryPlan({ symbol: "EURUSD", side: "short", entry: 1.1, levels, point: 0.00001 });
  assert.equal(short.stage, "confirmed");
  assert.equal(short.plan.target, 1.0);
  assert.equal(short.plan.reward, 0.1);
  assert.equal(short.plan.risk, 0.02);
  assert.equal(short.plan.stop, 1.12);
  assert.equal(short.plan.risk_points, 2000);
  assert.equal(short.plan.reward_points, 10000);

  const wider = reentryPlan({ symbol: "EURUSD", side: "short", entry: 1.1, levels, point: 0.00001, rMultiple: 10 });
  assert.equal(wider.plan.risk, 0.01);
  assert.equal(wider.plan.stop, 1.11);
  assert.equal(wider.plan.r_multiple, 10);
});

test("the trade's own level is refused rather than priced when the ladder cannot carry a ticket", () => {
  // The entry is the last marked line on that side: there is no next line for the target to sit on.
  const noTarget = reentryPlan({ symbol: "BTCUSD", side: "long", entry: 85500, levels: LEVELS, point: 0.01 });
  assert.equal(noTarget.stage, "waiting");
  assert.equal(noTarget.plan, null);
  assert.match(noTarget.reason, /is the last marked line on that side/);

  // A next line so close that five to one puts the stop inside the instrument's own tick.
  const inGrid = reentryPlan({ symbol: "BTCUSD", side: "long", entry: 84500, levels: [{ price: 84500.02 }], point: 0.01 });
  assert.equal(inGrid.stage, "waiting");
  assert.match(inGrid.reason, /inside the level's own tick/);

  // And the readings every caller can reach: no ladder, no side, no price.
  assert.equal(reentryPlan({ symbol: "BTCUSD", side: "long", entry: 84500, levels: [] }).stage, "no-levels");
  assert.equal(reentryPlan({ symbol: "BTCUSD", side: null, entry: 84500, levels: LEVELS }).stage, "no-call");
  assert.equal(reentryPlan({ symbol: "BTCUSD", side: "long", entry: null, levels: LEVELS }).stage, "unavailable");
  assert.equal(reentryPlan({ symbol: "BTCUSD", side: "long", entry: "not a price", levels: LEVELS }).stage, "unavailable");
});

// A put-back after an exit is new exposure unless the two newest completed candles cross the level again, which is
// what the second account's lane asks before it puts a ticket back (2026-11-11). On 2026-11-12 the owner stated the
// event more tightly: the candle before the newest has to finish at or on the near side of the level, the newest has
// to finish at least a point beyond it, and the newest has to *close* after the instant the window opens.
test("a crossing is the two newest closes straddling the level, and the newest has to close after the window", () => {
  // The level has to have been held on the trade's side before it was left, so the block opens with a close above
  // 84500; the two closes the window is judged on are still the newest two.
  const bars = [
    bar(0, 84600, 84620, 84580, 84600),
    bar(5, 84600, 84620, 84380, 84400),
    bar(10, 84400, 85140, 84300, 85100)
  ];
  const after = crossedSince({ side: "long", level: 84500, bars, sinceMs: Date.parse("2026-10-04T15:07:00Z"), point: 0.01 });
  assert.equal(after.crossed, true);
  assert.equal(after.bar.time_utc, "2026-10-04T15:10:00Z", "the newest completed candle is the one that crossed");
  assert.equal(after.close, 85100);
  assert.equal(after.previous_bar.time_utc, "2026-10-04T15:05:00Z", "the candle before it is stated beside it");
  assert.equal(after.previous_close, 84400);
  assert.equal(after.beyond_points, 60000);
  assert.equal(after.deviation.left, true);
  assert.equal(after.deviation.bar.time_utc, "2026-10-04T15:00:00Z");
  assert.match(after.reason, /finished above 84500 at 85100/);

  // The window opened after that candle closed: the crossing is behind it, so the level has not been re-armed and
  // the lane states that rather than a ticket. The candle it read is still named, so the log says what it saw.
  const behind = crossedSince({ side: "long", level: 84500, bars, sinceMs: Date.parse("2026-10-04T15:16:00Z"), point: 0.01 });
  assert.equal(behind.crossed, false);
  assert.equal(behind.bar.time_utc, "2026-10-04T15:10:00Z");
  assert.match(behind.reason, /not after 2026-10-04T15:16:00.000Z/);
  assert.match(behind.reason, /has not been crossed afresh/);
});

// The 14:01:35Z gold put-back of 2026-11-11, read as a rule. The position it belonged to was filled at 4033.29 and
// stopped out at 4045.203333; price closed below the level at 13:40, came back above it at 13:45, closed below it
// again at 13:50 and was back above it at 13:55 - the newest close at the moment the ticket went out. A gate that
// asks only whether *any* close was beyond the level since the exit arms that level; the two-candle gate does not.
test("the 14:01Z gold put-back arms nothing: the newest close had come back to the near side", () => {
  const gold = (time, open, low, close) => ({
    time_utc: `2026-11-11T${time}:00Z`,
    open,
    high: Math.max(open, close),
    low,
    close
  });
  const bars = [
    gold("13:35", 4034.86, 4033.40, 4034.86),
    gold("13:40", 4034.87, 4032.00, 4032.82),
    gold("13:45", 4032.82, 4033.10, 4034.31),
    gold("13:50", 4034.31, 4032.20, 4032.52),
    gold("13:55", 4032.52, 4032.40, 4037.84)
  ];
  const exitMs = Date.parse("2026-11-11T01:34:15Z");
  const read = crossedSince({
    side: "short",
    level: 4033.29,
    bars,
    sinceMs: exitMs,
    point: 0.01,
    nowMs: Date.parse("2026-11-11T14:01:35Z")
  });
  assert.equal(read.crossed, false, "the newest close was back above the level, so nothing armed it");
  assert.equal(read.bar.time_utc, "2026-11-11T13:55:00Z");
  assert.equal(read.close, 4037.84);
  assert.equal(read.previous_bar.time_utc, "2026-11-11T13:50:00Z");
  assert.equal(read.previous_close, 4032.52);
  assert.match(read.reason, /back on the near side/);

  // The same history read at 13:56, when 13:50 was still the newest close: that was a crossing from the near side,
  // and the ticket that went out at 14:01 was five minutes past it.
  const earlier = crossedSince({
    side: "short",
    level: 4033.29,
    bars: bars.slice(0, 4),
    sinceMs: exitMs,
    point: 0.01,
    nowMs: Date.parse("2026-11-11T13:56:00Z")
  });
  assert.equal(earlier.crossed, true);
  assert.equal(earlier.bar.time_utc, "2026-11-11T13:50:00Z");
  assert.equal(earlier.previous_close, 4034.31, "the close before it was still on the near side");
});

// The case the owner named beside it: two closes already beyond the level arm nothing, however far past it they
// finished, because a level the market has been sitting beyond has not been crossed at all.
test("two closes already beyond the level arm nothing", () => {
  const bars = [
    bar(0, 84600, 84620, 84350, 84400),
    bar(5, 84400, 84420, 84250, 84300),
    bar(10, 84300, 84320, 84200, 84250)
  ];
  const read = crossedSince({ side: "short", level: 84500, bars, sinceMs: Date.parse("2026-10-04T14:00:00Z"), point: 0.01 });
  assert.equal(read.crossed, false);
  assert.equal(read.previous_close, 84300);
  assert.equal(read.close, 84250);
  assert.match(read.reason, /already below the level/);
  assert.match(read.reason, /also below it/);
});

// One of the two candles missing is a wait rather than a crossing: an absent candle is not a close on the near side
// of the level, so the level waits for the next completed bar instead of being put back on a reading that is short.
test("one of the two newest candles missing is a wait, not a crossing", () => {
  const read = crossedSince({
    side: "long",
    level: 84500,
    bars: [bar(5, 84400, 84510, 84390, 84520)],
    sinceMs: Date.parse("2026-10-04T14:00:00Z"),
    point: 0.01
  });
  assert.equal(read.crossed, false);
  assert.match(read.reason, /not both here/);
});

test("the crossing clears the level by a point of the instrument's own grid, and a forming candle is not read", () => {
  // Half a point past the level is not past it: the rule wants the smallest distance that is a price at all.
  // The comparison is the fresh path's own (`beyond < breakMargin`), so a close and a crossing are the same
  // event in both places - which is why a distance right on the knife edge is read the same way twice rather
  // than rounded twice.
  // The block holds the level first, so the newest two closes are judged as a reclaim of it rather than as a first
  // crossing from the far side.
  const half = crossedSince({
    side: "long",
    level: 84500,
    bars: [
      bar(0, 84600, 84620, 84580, 84600),
      bar(5, 84400, 84510, 84390, 84400),
      bar(10, 84400, 84510, 84390, 84400),
      bar(15, 84400, 84502, 84390, 84500.005)
    ],
    sinceMs: Date.parse("2026-10-04T14:00:00Z"),
    point: 0.01
  });
  assert.equal(half.crossed, false);

  const whole = crossedSince({
    side: "long",
    level: 84500,
    bars: [
      bar(0, 84600, 84620, 84580, 84600),
      bar(5, 84400, 84510, 84390, 84400),
      bar(10, 84400, 84510, 84390, 84400),
      bar(15, 84400, 84520, 84390, 84500.02)
    ],
    sinceMs: Date.parse("2026-10-04T14:00:00Z"),
    point: 0.01
  });
  assert.equal(whole.crossed, true);
  assert.equal(whole.beyond_points, 2);

  // A candle whose own five minutes have not elapsed has not closed, so at 15:17 the 15:15 candle is still forming
  // and its close is the price now rather than a close beyond the level.
  const forming = crossedSince({
    side: "long",
    level: 84500,
    bars: [
      bar(0, 84600, 84620, 84580, 84600),
      bar(5, 84400, 84480, 84390, 84400),
      bar(10, 84400, 84480, 84390, 84400),
      bar(15, 84400, 85100, 84390, 85100)
    ],
    sinceMs: Date.parse("2026-10-04T14:00:00Z"),
    point: 0.01,
    nowMs: Date.parse("2026-10-04T15:17:00Z")
  });
  assert.equal(forming.crossed, false);
});

test("a short's crossing is the two newest closes straddling the level from above, and a window that cannot be stated reads nothing", () => {
  // For a sell limit at 84500 the level is held *below* it, then left above it, then reclaimed below it. A close
  // exactly on the line establishes nothing, so it sits between the legs without changing the reading.
  const bars = [
    bar(0, 84300, 84320, 84280, 84300),
    bar(5, 84300, 84620, 84280, 84600),
    bar(10, 84600, 84620, 84480, 84500),
    bar(15, 84500, 84600, 84300, 84300)
  ];
  const after = crossedSince({ side: "short", level: 84500, bars, sinceMs: Date.parse("2026-10-04T15:07:00Z"), point: 0.01 });
  assert.equal(after.crossed, true);
  assert.equal(after.bar.time_utc, "2026-10-04T15:15:00Z", "the newest candle is the one that crossed");
  assert.equal(after.previous_close, 84500, "a close at the level is the near side of it");
  assert.equal(after.deviation.left, true);
  assert.equal(after.deviation.bar.time_utc, "2026-10-04T15:00:00Z");
  assert.equal(after.deviation.excursion.time_utc, "2026-10-04T15:05:00Z");
  assert.match(after.reason, /finished below 84500 at 84300/);

  // No readable instant: a caller that cannot say when the window opens is told so rather than handed a crossing it
  // cannot place in time.
  const unstated = crossedSince({ side: "short", level: 84500, bars, sinceMs: null, point: 0.01 });
  assert.equal(unstated.crossed, false);
  assert.equal(unstated.since_utc, null);
  assert.match(unstated.reason, /no crossing since it can be stated/);

  // And no readable side or level reads nothing either.
  assert.equal(crossedSince({ side: null, level: 84500, bars, sinceMs: 0, point: 0.01 }).crossed, false);
  assert.equal(crossedSince({ side: "long", level: null, bars, sinceMs: 0, point: 0.01 }).crossed, false);
});

test("the three prices a confirmed ticket is drawn from are handed over in order", () => {
  const confirmed = buildPlan({
    symbol: "BTCUSD",
    direction: "BULLISH",
    levels: LEVELS,
    bars: barsEndingAt(84700, { low: 84400 }),
    point: 0.01
  });
  const markers = planMarkerPrices(confirmed);
  assert.deepEqual(markers.map(marker => marker.key), ["entry", "stop", "target"]);
  assert.deepEqual(markers.map(marker => marker.price), [84500, 84300, 85500]);
  const waiting = buildPlan({ symbol: "BTCUSD", direction: "BULLISH", levels: LEVELS, bars: barsEndingAt(84400) });
  assert.deepEqual(planMarkerPrices(waiting), []);
  assert.deepEqual(planMarkerPrices(null), []);
});

test("the rule places no order: it hands a plan over and nothing else", () => {
  const source = fs.readFileSync(path.join(repoRoot, "lib", "l2l_strategy.js"), "utf8");
  // Nothing here may reach a bridge, a broker endpoint or the network. Placing the ticket is the caller's
  // job - the dashboard's own order tool - so the module is safe to load on the page and in this checker.
  for (const forbidden of ["fetch(", "XMLHttpRequest", "WebSocket", "child_process", "http://", "https://", "/order", "order_send", "Ticket"]) {
    assert.equal(source.includes(forbidden), false, `the rule must not carry ${forbidden}`);
  }
  // And nothing in it can place one by accident: every exported name is a reading, and none is named like
  // something that sends.
  const exported = require("../lib/l2l_strategy.js");
  const names = Object.keys(exported);
  assert.ok(names.length >= 15);
  for (const name of names) {
    assert.equal(/order|send|submit|place|ticket/i.test(name), false, `${name} is named like a trade`);
  }
});

// The trade the account is already in, read at its own level (the user's correction of 2026-10-05): the
// number the panel stated as a far-side crossing - *waiting for a close above 31049.43* - while a limit was
// working at 30774.61. The levels are the NQ ladder of that day, and the ticket is the one the loop placed.
const NQ_LEVELS = [
  { price: 31049.43, role: "seed", kind: "L2L", timeframe: "H1", label: "next line up" },
  { price: 30774.61, role: "seed", kind: "L2L", timeframe: "H1", label: "trade level" },
  { price: 30511.2, role: "derived", kind: "L2L", timeframe: "M5", label: "below the market" }
];

// One working ticket of the lane's, in the shape the feed publishes it.
function workingOrder(overrides = {}) {
  return {
    ticket: 297942477,
    symbol: "US100.cash",
    dashboard_asset: "NQ",
    type: "ORDER_TYPE_BUY_LIMIT",
    side: "buy",
    volume: 0.01,
    price_open: 30774.61,
    stop_loss: 30719.65,
    take_profit: 31049.43,
    magic: LANE_MAGIC,
    comment: "l2l-rule-nq",
    placed: { time_server: "2026-10-05T19:11:30+00:00", time_utc: "2026-10-05T16:11:30+00:00" },
    expiration: null,
    ...overrides
  };
}

// One filled position of the lane's, in the shape the feed publishes it.
function openPosition(overrides = {}) {
  return {
    ticket: 297942478,
    symbol: "US100.cash",
    dashboard_asset: "NQ",
    side: "buy",
    volume: 0.01,
    price_open: 30775.2,
    price_current: 31000,
    stop_loss: 30719.65,
    take_profit: 31049.43,
    profit: 22.48,
    swap: 0,
    magic: LANE_MAGIC,
    comment: "l2l-rule-nq",
    opened: { time_server: "2026-10-05T19:20:00+00:00", time_utc: "2026-10-05T16:20:00+00:00" },
    updated: { time_server: "2026-10-05T19:25:00+00:00", time_utc: "2026-10-05T16:25:00+00:00" },
    ...overrides
  };
}

test("the account's rows are read as this lane's trades by magic alone", () => {
  const holdings = laneHoldings({
    orders: [
      workingOrder(),
      // Another path's ticket: not this lane's trade, so no level of it is stated as one.
      workingOrder({ ticket: 297942100, symbol: "XAUUSD", dashboard_asset: "GOLD", magic: 1 }),
      // A row with no readable level states no level to trade back to.
      workingOrder({ ticket: 297942101, symbol: "EURUSD", dashboard_asset: "EUR", price_open: null })
    ],
    positions: []
  });
  assert.deepEqual(holdings.map(row => row.symbol), ["US100.cash"]);
  assert.deepEqual(holdings.map(row => row.kind), ["order"]);
  assert.equal(holdings[0].entry, 30774.61);
  assert.equal(holdings[0].stop, 30719.65);
  assert.equal(holdings[0].target, 31049.43);
  assert.equal(holdings[0].magic, LANE_MAGIC);

  // When a limit fills, the position and the leftover order can both sit on the pair: the newer row is the
  // trade, and everything older is that same trade's own history.
  const filled = laneHoldings({
    orders: [workingOrder()],
    positions: [openPosition({ ticket: 297942479, opened: { time_utc: "2026-10-05T16:20:00+00:00" } })]
  });
  assert.equal(filled.length, 1);
  assert.equal(filled[0].kind, "position");
  assert.equal(filled[0].ticket, 297942479);
  assert.equal(filled[0].entry, 30775.2);

  // The magic is the module's constant unless a caller hands one over, and no rows at all is no holdings.
  assert.equal(LANE_MAGIC, 20261004);
  assert.deepEqual(laneHoldings({ orders: [workingOrder({ magic: 7 })] }), []);
  assert.deepEqual(laneHoldings({ orders: [workingOrder({ magic: 7 })], magic: 7 }).map(row => row.ticket), [297942477]);
  assert.deepEqual(laneHoldings({}), []);
});

test("a pair already in a trade is read at that trade's own level, not at a crossing elsewhere", () => {
  const reading = holdingPlan({
    symbol: "US100.cash",
    holding: laneHoldings({ orders: [workingOrder()] })[0],
    levels: NQ_LEVELS,
    point: 0.01,
    // The newest closed candle is 31018: between the trade's own level and the next line up, crossing
    // nothing. That is exactly the market the panel used to read as "waiting for a close above 31049.43".
    bars: [
      { time_utc: "2026-10-05T16:05:00Z", open: 30950, high: 31010, low: 30940, close: 30995 },
      { time_utc: "2026-10-05T16:10:00Z", open: 30995, high: 31020, low: 30980, close: 31005 },
      { time_utc: "2026-10-05T16:15:00Z", open: 31005, high: 31040, low: 30990, close: 31018 }
    ]
  });
  assert.equal(reading.stage, "in-trade");
  assert.ok(STAGES.includes("in-trade"));
  assert.equal(reading.available, true);
  assert.equal(reading.side, "long");
  assert.equal(reading.direction, "BULLISH");
  assert.equal(reading.level.price, 30774.61);
  assert.equal(reading.level.role, "trade");
  // The same arithmetic the loop places from: the next marked line as the target, a fifth of that distance
  // behind the entry as the stop.
  assert.equal(reading.plan.entry, 30774.61);
  assert.equal(reading.plan.target, 31049.43);
  assert.equal(reading.plan.stop, 30719.646);
  assert.equal(reading.plan.risk_points, 5496);
  assert.equal(reading.plan.reward_points, 27482);
  assert.equal(reading.plan.entry_type, "limit");
  // The account's own copy of the ticket is stated beside it, and agrees at the instrument's precision.
  assert.equal(reading.holding.ticket, 297942477);
  assert.equal(reading.holding.kind, "order");
  assert.equal(reading.holding.stop, 30719.65);
  assert.equal(reading.holding.target, 31049.43);
  assert.equal(reading.holding.stop_matches, true);
  assert.equal(reading.holding.target_matches, true);
  // The newest closed candle is still stated, as the market the trade is in rather than as a crossing.
  assert.equal(reading.confirmation.close, 31018);
  assert.equal(reading.confirmation.beyond, null);
  assert.equal(reading.watch.level.price, 31049.43);

  // The words: the trade's own level, the two endings the user named, and no far-side crossing sentence.
  assert.match(reading.reason, /stays in the trade it was triggered on at 30774\.61/);
  assert.match(reading.reason, /ticket 297942477, working buy limit/);
  assert.match(reading.reason, /until the call for NQ changes or the target is taken/);
  assert.match(reading.reason, /the ticket is a limit back at 30774\.61/);
  assert.match(reading.reason, /agrees with that arithmetic at the instrument's own precision/);
  assert.equal(reading.reason.includes("Waiting for a M5 close"), false);
});


test("a held pair is read as in-trade for every pair the feed publishes, and counted as one", () => {
  const bars = [
    { time_utc: "2026-10-05T16:05:00Z", open: 30950, high: 31010, low: 30940, close: 30995 },
    { time_utc: "2026-10-05T16:10:00Z", open: 30995, high: 31020, low: 30980, close: 31005 },
    { time_utc: "2026-10-05T16:15:00Z", open: 31005, high: 31040, low: 30990, close: 31018 }
  ];
  const input = {
    instruments: ["EURUSD", "XAUUSD", "US100.cash", "BTCUSD"].map((symbol, index) => ({
      symbol,
      dashboard_asset: ["EUR", "GOLD", "NQ", "BTC"][index],
      point: 0.01,
      levels: NQ_LEVELS,
      m5: { bars }
    })),
    calls: { EUR: "BULLISH", GOLD: "BEARISH", NQ: "BULLISH", BTC: "BULLISH" }
  };
  const readings = strategyReadings({
    ...input,
    holdings: laneHoldings({ orders: [workingOrder()] })
  });
  // Without the holding the same artifacts read NQ as waiting on a line far above the market; with it, the
  // pair is read as the trade it is in, at its own level. That difference is the whole correction.
  const without = strategyReadings(input);
  assert.equal(without[2].stage, "waiting");
  assert.match(without[2].reason, /Waiting for a M5 close above/);
  assert.equal(readings[2].stage, "in-trade");
  assert.equal(readings[2].level.price, 30774.61);
  assert.equal(/Waiting for a M5 close/.test(readings[2].reason), false);
  // Every other pair is read exactly as it was: a holding changes the pair it is on and nothing else.
  assert.deepEqual(readings.map(row => row.stage), [without[0].stage, without[1].stage, "in-trade", without[3].stage]);

  const summary = strategySummary(readings);
  assert.equal(summary.instruments, 4);
  assert.equal(summary.inTrade, 1);
  assert.equal(summary.waiting, 3);
  assert.equal(summary.confirmed, 0);
  assert.equal(strategySummary([]).inTrade, 0);

  // The chart's three lines are the trade's own ticket, with the entry named as the trade's rather than as
  // a fresh L2L crossing.


  const markers = planMarkerPrices(readings[2]);
  assert.deepEqual(markers.map(marker => marker.price), [30774.61, 30719.646, 31049.43]);
  assert.equal(markers[0].label, "trade entry 30774.61");
  assert.deepEqual(planMarkerPrices({ stage: "in-trade", plan: null }), []);
});

test("a ticket of another path's still blocks the pair, and a holding is never read as one", () => {
  const input = {
    instruments: [{ symbol: "US100.cash", dashboard_asset: "NQ", point: 0.01, levels: NQ_LEVELS, m5: { bars: [] } }],
    calls: { NQ: "BULLISH" }
  };
  // Someone else's position: the pair is capped, as it was before holdings existed.
  const foreign = strategyReadings({ ...input, positions: [openPosition({ magic: 1 })] });
  assert.equal(foreign[0].stage, "blocked");
  // This lane's position on the same pair is the trade, read at the level it was filled at.
  const ours = strategyReadings({
    ...input,
    positions: [openPosition({ magic: 1 }), openPosition()],
    holdings: laneHoldings({ positions: [openPosition()] })
  });
  assert.equal(ours[0].stage, "in-trade");
  assert.equal(ours[0].holding.kind, "position");
  assert.equal(ours[0].level.price, 30775.2);
  // A holding the caller cannot match to an instrument configures nothing: the pair keeps its own reading,
  // whatever that reading is.
  const unmatched = strategyReadings({ ...input, holdings: laneHoldings({ orders: [workingOrder({ symbol: "GBPUSD" })] }) });
  assert.equal(unmatched[0].stage, strategyReadings(input)[0].stage);
});

test("a trade whose ladder states no ticket is still read as the trade it is", () => {
  // The trade's level is the top marked line: no line above it, so no target and no ticket - but the trade
  // is on the account, and the account's own stop and target are stated rather than left out.
  const holdings = laneHoldings({ orders: [workingOrder({ price_open: 31049.43, stop_loss: 30994.5, take_profit: 31300 })] });
  const reading = holdingPlan({ symbol: "US100.cash", holding: holdings[0], levels: NQ_LEVELS, point: 0.01 });
  assert.equal(reading.stage, "in-trade");
  assert.equal(reading.available, true);
  assert.equal(reading.plan, null);
  assert.equal(reading.level.price, 31049.43);
  assert.equal(reading.holding.stop, 30994.5);
  assert.equal(reading.holding.stop_matches, null);
  assert.match(reading.reason, /The ladder states no ticket back at that level/);
  assert.match(reading.reason, /is the last marked line on that side/);
  assert.match(reading.reason, /carries stop 30994\.5 and target 31300/);
  assert.deepEqual(planMarkerPrices(reading), []);
});

test("a holding whose side or level cannot be read states what it can and no arithmetic", () => {
  assert.equal(holdingPlan({ symbol: "US100.cash", levels: NQ_LEVELS, point: 0.01 }).stage, "unavailable");
  assert.match(
    holdingPlan({ symbol: "US100.cash", levels: NQ_LEVELS, point: 0.01 }).reason,
    /no readable ticket on the account/
  );
  const noSide = holdingPlan({
    symbol: "US100.cash",
    holding: { ticket: 1, kind: "order", entry: 30774.61, stop: null, target: null, side: null },
    levels: NQ_LEVELS,
    point: 0.01
  });
  assert.equal(noSide.stage, "in-trade");
  assert.equal(noSide.plan, null);
  assert.match(noSide.reason, /The side the ticket faces cannot be read from the feed/);
  // Every stage the module can state is still the list it publishes.
  assert.deepEqual([...STAGES], ["unavailable", "no-call", "no-levels", "waiting", "confirmed", "in-trade", "blocked"]);
});

// ---- The stop is one fifth of the distance the ticket actually has to travel --------------------------
// The owner's rule of 2026-11-15 is that the stop is one fifth of the entry-to-target distance on both sides.
// The ladder on FTMO 3 is uniform, so an even ladder cannot tell "one fifth of this ticket's reward" apart from
// "one fifth of the ladder's spacing": a module that measured spacing would pass on the real ladder and be wrong
// the first time a line was marked off-grid. These two cases use an uneven ladder - a 1,500 gap either side of the
// entry and a 2,600 gap beyond the target - so the only reading that produces the asserted stops is the ticket's
// own entry-to-target distance.
const UNEVEN_LEVELS = [
  { price: 81900.0, role: "derived", label: "derived 81900" },
  { price: 83000.0, role: "seed", label: "seed 83000" },
  { price: 84500.0, role: "seed", label: "seed 84500" },
  { price: 86000.0, role: "derived", label: "derived 86000" },
  { price: 88600.0, role: "derived", label: "derived 88600" }
];

test("a buy stop sits one fifth of its own entry-to-target distance below the level", () => {
  const plan = buildPlan({
    symbol: "BTCUSD",
    direction: "BULLISH",
    levels: UNEVEN_LEVELS,
    bars: barsEndingAt(84620, { previousClose: 84480, low: 84450, high: 84660 }),
    point: 0.01,
    rMultiple: 5
  });
  assert.equal(plan.stage, "confirmed", plan.reason);
  const geometry = plan.plan;
  assert.equal(geometry.entry, 84500);
  assert.equal(geometry.target, 86000, "the target is the next marked line, not the ladder's spacing");
  assert.equal(geometry.target - geometry.entry, 1500);
  assert.equal(geometry.risk, 300, "one fifth of 1,500");
  assert.equal(geometry.stop, 84200, "84500 - 300");
  assert.equal(geometry.r_multiple, 5);
  // Stated as the arithmetic itself, so a rounding change cannot quietly satisfy the numbers above.
  assert.equal(Math.round((geometry.target - geometry.entry) / geometry.r_multiple * 100) / 100, geometry.risk);
  assert.equal(geometry.entry - geometry.risk, geometry.stop);
});

test("a sell stop sits one fifth of its own entry-to-target distance above the level", () => {
  const plan = buildPlan({
    symbol: "BTCUSD",
    direction: "BEARISH",
    levels: UNEVEN_LEVELS,
    bars: barsEndingAt(84380, { previousClose: 84520, low: 84340, high: 84550 }),
    point: 0.01,
    rMultiple: 5
  });
  assert.equal(plan.stage, "confirmed", plan.reason);
  const geometry = plan.plan;
  assert.equal(geometry.entry, 84500);
  assert.equal(geometry.target, 83000, "the target is the next marked line the other way");
  assert.equal(geometry.entry - geometry.target, 1500);
  assert.equal(geometry.risk, 300, "one fifth of 1,500");
  assert.equal(geometry.stop, 84800, "84500 + 300");
  assert.equal(geometry.r_multiple, 5);
  assert.equal(geometry.entry + geometry.risk, geometry.stop);
});

// The coverage floor that came with the automatic ladder: a reading states how much ladder stands either side of the
// price, counted on full lines only. FTMO 2's half grid is derived from those lines at read time, so its floor is the
// same as the other two accounts' and a midpoint may never make a short side look covered.
test("a reading states how much ladder stands each side of the price, on full lines only", () => {
  const levels = [];
  for (let step = 1; step <= 12; step += 1) levels.push({ price: 84500 + step * 100, role: "derived" });
  for (let step = 1; step <= 9; step += 1) levels.push({ price: 84500 - step * 100, role: "derived" });
  // A half-grid line between two full ones: drawn, and never counted as part of a side.
  levels.push({ price: 84450, role: "midpoint" });

  const coverage = ladderCoverage(levels, 84500);
  assert.equal(MIN_LEVELS_PER_SIDE, 10);
  assert.equal(coverage.levels, 21, "twenty-one full lines; the midpoint is not one of them");
  assert.equal(coverage.above, 12);
  assert.equal(coverage.below, 9);
  assert.equal(coverage.min_per_side, 10);
  assert.equal(coverage.covered, false, "nine below is short of the floor even with twelve above");
  assert.equal(coverage.next_above, 84600);
  assert.equal(coverage.next_below, 84400);
  // A price exactly on a line is neither above it nor below it, which is the strictness the floor is stated with.
  const onLine = ladderCoverage(levels, 84500);
  assert.equal(onLine.above + onLine.below, 21);

  const plan = buildPlan({
    symbol: "BTCUSD",
    direction: "BULLISH",
    levels: LEVELS,
    bars: barsEndingAt(84700),
    point: 0.01,
    rMultiple: 5
  });
  assert.equal(plan.ladder.min_per_side, 10, "every reading carries the floor it was read against");
  assert.equal(plan.ladder.price, 84700);
});

// The freshness rule that came with the automatic ladder. A generated line records the instant it became available, so
// a five-minute close that happened before that instant is not a crossing of it: the rule waits for a close made while
// the line was there, rather than turning a reclaim from before the line existed into a retrospective order.
test("a generated line cannot be crossed by a candle that closed before it existed", () => {
  const stamped = stamp => [
    { price: 85500.0, role: "derived", label: "derived 85500" },
    { price: 84500.0, role: "derived", label: "derived 84500", available_at_utc: stamp },
    { price: 83500.0, role: "derived", label: "derived 83500" }
  ];
  const read = stamp => buildPlan({
    symbol: "BTCUSD",
    direction: "BULLISH",
    levels: stamped(stamp),
    bars: barsEndingAt(84700),
    point: 0.01,
    rMultiple: 5
  });

  // Available before the confirming candle closed at 15:10: the crossing is a crossing of a line that existed.
  const existed = read("2026-10-04T15:00:00Z");
  assert.equal(existed.stage, "confirmed", existed.reason);
  assert.equal(existed.plan.entry, 84500);

  // Written after it: the close came first, so this close is not the deviation the rule prices.
  const tooLate = read("2026-10-04T17:00:00Z");
  assert.equal(tooLate.stage, "waiting");
  assert.equal(tooLate.retrospective, true);
  assert.match(tooLate.reason, /only became available at 2026-10-04T17:00:00Z/);
  assert.match(tooLate.reason, /before the line existed/);
  assert.equal(tooLate.plan, null, "a retrospective crossing states no ticket");
});

// A hand-marked line carries no generated stamp at all, and one no stamp can prove newer than a candle is read as
// always having been there: the rule must not start refusing the marked ladder it has traded since the beginning.
test("a line with no stamp of its own is not refused as retrospective", () => {
  const plan = buildPlan({
    symbol: "BTCUSD",
    direction: "BULLISH",
    levels: LEVELS,
    bars: barsEndingAt(84700),
    point: 0.01,
    rMultiple: 5
  });
  assert.equal(plan.stage, "confirmed", plan.reason);
  assert.equal(plan.retrospective, undefined);
});

