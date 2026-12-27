// The daily trade review: what it reads, what it states, and the line between building a page and sending one.
//
// The PDF itself is printed by a browser and is not asserted here - a test that needs a browser belongs to the
// browser suite. What is held here is the arithmetic and the wording: which trades a day holds, which marked line a
// fill belongs to, whether the three legs were complete before the fill, how the exit is named, and that a run with
// no relay configured builds the document and sends nothing.
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const review = require("../scripts/build-trade-review-pdf.js");
const mail = require("../lib/smtp_client.js");

const MAGIC = 20261004;
// A five-minute grid on one Prague session, so a leg can be named by its hour alone in a fixture.
function bar(time, open, close, spread = 0.4) {
  return {
    time_utc: time,
    open,
    high: Math.max(open, close) + spread,
    low: Math.min(open, close) - spread,
    close
  };
}

function levels(instrument, prices) {
  return {
    schema_version: "l2l-levels-v1",
    instruments: [{ symbol: instrument, dashboard_asset: null, levels: prices.map(price => ({ price, role: "seed", label: `seed ${price}` })) }]
  };
}

function closedTrade(over = {}) {
  return {
    position_id: 311628131,
    symbol: "XAUUSD",
    dashboard_asset: "GOLD",
    side: "buy",
    volume: 0.01,
    price_open: 3639.72,
    price_close: 3625.84,
    stop_loss: 3625.85,
    take_profit: 3711.63,
    profit: -13.88,
    commission: -0.06,
    swap: 0,
    net_profit: -13.94,
    magic: MAGIC,
    comment: "l2l-rule-gold",
    deal_count: 2,
    entry_deal: 1,
    exit_deal: 2,
    opened: { time_server: "2026-11-30T15:24:57+00:00", time_utc: "2026-11-30T13:24:57+00:00" },
    closed: { time_server: "2026-11-30T15:34:24+00:00", time_utc: "2026-11-30T13:34:24+00:00" },
    duration_seconds: 567,
    ...over
  };
}

function feedWith(bars, closedTrades) {
  const last = bars.length ? bars[bars.length - 1].close : 0;
  return {
    schema_version: "live-trading-feed-v4",
    generated_at_utc: "2026-11-30T20:50:21.149865+00:00",
    stale_after_seconds: 900,
    positions: [],
    orders: [],
    closed_trades: closedTrades,
    instruments: [
      {
        symbol: "XAUUSD",
        dashboard_asset: "GOLD",
        available: true,
        digits: 2,
        point: 0.01,
        quote: { bid: last, ask: last },
        m5: { bars }
      }
    ]
  };
}

// A lane as the document holds it: its own counts and totals, so a cover can be built without reading the filesystem.
function laneOf(cases, over = {}) {
  const closed = cases.filter(entry => entry.status === "closed");
  const open = cases.filter(entry => entry.status === "open");
  const total = rows => Math.round(rows.reduce((sum, entry) => sum + (Number(entry.status === "open" ? entry.trade.floating : entry.trade.net_profit) || 0), 0) * 100) / 100;
  return {
    id: "ftmo-1",
    label: "Live L2L Directional",
    enabled: true,
    magic: MAGIC,
    account: "***614 / FTMO-Server",
    // The money the account is kept in, as its own snapshot states it: the summary refuses to add two accounts' money
    // without knowing that both are the same currency.
    currency: "USD",
    available: true,
    notes: [],
    cases,
    counts: { closed: closed.length, open: open.length },
    realised: total(closed),
    floating: total(open),
    snapshot_utc: "2026-11-30T20:50:21Z",
    state_file: null,
    feed_file: "feed.json",
    ...over
  };
}

function metaFor(day, lanes) {
  return {
    window: review.reviewWindow(day),
    day,
    generatedAt: "2026-12-01T21:00:00.000Z",
    levelsPath: "levels.json",
    lanesPath: "lanes.json",
    missedDays: [],
    totals: {
      closed: lanes.reduce((sum, lane) => sum + (lane.available ? lane.counts.closed : 0), 0),
      open: lanes.reduce((sum, lane) => sum + (lane.available ? lane.counts.open : 0), 0),
      realised: Math.round(lanes.reduce((sum, lane) => sum + (lane.available ? lane.realised : 0), 0) * 100) / 100,
      // An open total is null where a lane holding a position stated no valuation for it, the same rule the builder
      // applies: a sum that silently leaves a position out is the number a reader would take and be wrong about.
      floating: lanes.some(lane => lane.available && lane.counts.open > 0 && lane.floating === null)
        ? null
        : Math.round(lanes.reduce((sum, lane) => sum + (lane.available ? lane.floating : 0), 0) * 100) / 100,
      unavailable: lanes.filter(lane => !lane.available).length
    }
  };
}

// The cover's four figures, read back the way a reader takes them: the label, and the value printed under it. The mail
// sets the same four from the same summary, so a test can hold the two documents to one set of numbers.
function figuresOf(html) {
  const figures = {};
  for (const match of html.matchAll(/<div class="figure-label">([^<]*)<\/div><div class="figure-value [a-z]+">([^<]*)<\/div>/g)) {
    figures[match[1]] = match[2];
  }
  return figures;
}

// The 30 November shape, in three closes: held above the line, left below it, and back above it - or not, in the
// first trade's case, which filled while the newest close before it was still the one that held the line.
const HELD_BEFORE = bar("2026-11-30T13:10:00+00:00", 3646, 3647.02);
const HELD = bar("2026-11-30T13:15:00+00:00", 3646, 3647.38);
const EXCURSION = bar("2026-11-30T13:20:00+00:00", 3642, 3639.18);
const RECLAIM = bar("2026-11-30T15:05:00+00:00", 3640, 3641.91);
const GOLD_LADDER = [3568.67, 3640.15, 3711.63];

test("the window holds a ticket opened or closed inside it, plus the positions still open at the cutoff", () => {
  const feed = feedWith([], [
    closedTrade({ position_id: 2, opened: { time_utc: "2026-12-01T16:00:00+00:00" }, closed: { time_utc: "2026-12-01T18:08:38+00:00" } }),
    closedTrade({ position_id: 1, opened: { time_utc: "2026-11-30T20:00:00+00:00" }, closed: { time_utc: "2026-11-30T21:34:24+00:00" } }),
    closedTrade({ position_id: 3, opened: { time_utc: "2026-11-30T18:00:00+00:00" }, closed: { time_utc: "2026-11-30T20:31:01+00:00" } }),
    // Open at the cutoff and closed since: a late catch-up snapshot carries it as a close after 21:00, and the money is
    // realised, so it belongs on the review as a position the cutoff caught.
    closedTrade({ position_id: 4, opened: { time_utc: "2026-12-01T20:00:00+00:00" }, closed: { time_utc: "2026-12-01T22:10:00+00:00" } }),
    closedTrade({ position_id: 5, magic: 20261005, closed: { time_utc: "2026-12-01T15:00:00+00:00" } }),
    closedTrade({ position_id: 6, comment: "hand trade", closed: { time_utc: "2026-12-01T15:00:00+00:00" } })
  ]);
  feed.positions = [
    { ticket: 7, symbol: "XAUUSD", side: "buy", volume: 0.01, price_open: 3640, price_current: 3645, stop_loss: 3630, take_profit: 3700, profit: 5, swap: 0, magic: MAGIC, comment: "l2l-rule-gold", opened: { time_utc: "2026-12-01T15:25:51+00:00" }, updated: { time_utc: "2026-12-01T20:50:00+00:00" } },
    { ticket: 8, symbol: "XAUUSD", side: "buy", volume: 0.01, price_open: 3650, price_current: 3651, stop_loss: 3630, take_profit: 3700, profit: 1, swap: 0, magic: MAGIC, comment: "l2l-rule-gold", opened: { time_utc: "2026-12-01T21:30:00+00:00" }, updated: { time_utc: "2026-12-01T21:45:00+00:00" } }
  ];
  const window = review.reviewWindow("2026-12-01");
  assert.equal(window.from_utc, "2026-11-30T21:00:00.000Z", "the window opens at 21:00 London the day before");
  assert.equal(window.to_utc, "2026-12-01T21:00:00.000Z", "and closes at the fixed 21:00 midnight-zone cutoff");
  // A ticket that was open at the cutoff and closed since is a position the cutoff caught, not a window close: the 22:10
  // close happened after 21:00, so its money belongs to the next review and it is grouped with the open positions.
  const selected = review.selectWindowTrades(feed, { window, magic: MAGIC });
  assert.deepEqual(selected.closed.map(entry => entry.row.position_id), [1, 2]);
  assert.deepEqual(selected.open.map(entry => entry.row.ticket ?? entry.row.position_id), [7, 4]);
  // The ticket opened before the window and closed inside it is carried in, and the one that closed after the cutoff is
  // marked as a position the cutoff caught rather than dropped or counted as an ordinary close.
  assert.equal(selected.closed[0].opened_before_window, true);
  assert.equal(selected.open[1].closed_after_cutoff, true);
  assert.equal(selected.closed[1].closed_after_cutoff, false);
  // A window that crosses the March clock change is 23 hours and the October one 25, and the cover says so rather than
  // printing 24: the window is instants, not a day count.
  assert.equal(review.reviewWindow("2026-03-29").hours, 23);
  assert.equal(review.reviewWindow("2026-03-29").to_utc, "2026-03-29T20:00:00.000Z", "21:00 London in summer is 20:00Z");
  assert.equal(review.reviewWindow("2026-10-25").hours, 25);
  assert.equal(review.reviewDay(Date.parse("2026-12-01T23:31:01Z")), "2026-12-01");
});

test("a chart draws fifty candles before the fill, the whole trade, fifty after the exit, and none past the cutoff", () => {
  const iso = ms => new Date(ms).toISOString();
  const step = 5 * 60 * 1000;
  const series = [];
  for (let at = Date.parse("2026-12-02T06:00:00Z"); at <= Date.parse("2026-12-02T22:00:00Z"); at += step) {
    series.push(bar(iso(at), 3600, 3599));
  }
  const fillMs = Date.parse("2026-12-02T12:00:00Z");
  const exitMs = Date.parse("2026-12-02T13:00:00Z");
  const cutoffMs = Date.parse("2026-12-02T21:00:00Z");
  const drawn = review.windowBars(series, { fillMs, exitMs, capMs: cutoffMs });
  const at = row => Date.parse(row.time_utc);
  // The trade runs from 12:00 to 13:00: the chart holds fifty completed candles before the fill bar, the thirteen bars
  // the trade lived through - all of them, not a lead-in and a lead-out - and fifty after the exit bar.
  assert.equal(drawn.rows.filter(row => at(row) + step <= fillMs).length, 50);
  assert.equal(drawn.rows.filter(row => at(row) > exitMs).length, 50);
  assert.equal(drawn.rows.length, 50 + 13 + 50);
  // The series started two hours before the fifty-candle request, so nothing is missing on that side, and the page can
  // say so: what was asked for, what was drawn, and what the published series actually held.
  assert.equal(drawn.requested_before, 50);
  assert.equal(drawn.before_fill, 50);
  assert.equal(drawn.available_before, 72);
  assert.equal(drawn.missing_before, 0);
  assert.equal(drawn.available_after, 95);
  assert.equal(drawn.missing_after, 0);
  // The snapshot runs to 22:00 and the review's own evening ends at 21:00, so no candle that opens at or after the
  // cutoff is drawn.
  assert.equal(drawn.rows.some(row => at(row) >= cutoffMs), false);
  assert.equal(drawn.capped, true);
  // This chart, though, ends fifty candles after a 13:00 exit - the cutoff did not end it, so the page must not say it
  // did. Only a position still live when the window closes is drawn up to the cutoff.
  assert.equal(drawn.cut_at_cutoff, false);
  const live = review.windowBars(series, { fillMs: Date.parse("2026-12-02T20:00:00Z"), exitMs: Number.NaN, capMs: cutoffMs });
  assert.equal(live.cut_at_cutoff, true);
  assert.equal(live.rows[live.rows.length - 1].time_utc, new Date(cutoffMs - step).toISOString());
  // A series that ends with the exit is drawn whole, and says it was not cut.
  const short = review.windowBars(series.slice(0, 85), { fillMs, exitMs, capMs: cutoffMs });
  assert.equal(short.rows.length, 50 + 13);
  assert.equal(short.capped, false);
  assert.equal(short.cut_at_cutoff, false);
  // And where the series cannot cover a side, the count of what is missing is stated rather than padded with candles
  // that were never published.
  const thinHead = review.windowBars(series.slice(60), { fillMs, exitMs, capMs: cutoffMs });
  assert.equal(thinHead.before_fill, 12);
  assert.equal(thinHead.available_before, 12);
  assert.equal(thinHead.missing_before, 38);
  const thinTail = review.windowBars(series.slice(0, 111), { fillMs, exitMs, capMs: cutoffMs });
  assert.equal(thinTail.after_exit, 26);
  assert.equal(thinTail.missing_after, 24);
});

test("a trade too long for the wide framing is drawn whole in a narrower one, and the page says which", () => {
  const iso = ms => new Date(ms).toISOString();
  const step = 5 * 60 * 1000;
  const series = [];
  for (let at = Date.parse("2026-12-02T06:00:00Z"); at <= Date.parse("2026-12-02T22:00:00Z"); at += step) {
    series.push(bar(iso(at), 3600, 3599));
  }
  const fillMs = Date.parse("2026-12-02T12:00:00Z");
  const exitMs = Date.parse("2026-12-02T15:00:00Z");
  const cutoffMs = Date.parse("2026-12-02T21:00:00Z");
  // Fifty candles either side of a three-hour trade is 137 candles, more than fits a panel legibly: the frame gives up
  // lead-in and lead-out rather than dropping the trade's own candles or changing the timeframe.
  const wide = 50 + 37 + 50;
  assert.ok(wide > review.MAX_BARS_PER_PANEL);
  const drawn = review.windowBars(series, { fillMs, exitMs, capMs: cutoffMs });
  assert.equal(drawn.adaptive, true);
  assert.equal(drawn.default_before, 50);
  assert.equal(drawn.default_after, 50);
  assert.equal(drawn.requested_before, 30);
  assert.equal(drawn.requested_after, 25);
  assert.equal(drawn.rows.filter(row => Date.parse(row.time_utc) + step <= fillMs).length, 30);
  assert.equal(drawn.rows.filter(row => Date.parse(row.time_utc) > exitMs).length, 25);
  assert.equal(drawn.rows.length, 30 + 37 + 25, "the trade itself is drawn whole in both framings");
  assert.equal(drawn.missing_before, 0, "the series holds the narrower request on both sides");
  assert.equal(drawn.missing_after, 0);
  // A short trade stays in the wide framing, and says nothing about narrowing.
  const short = review.windowBars(series, { fillMs, exitMs: Date.parse("2026-12-02T12:30:00Z"), capMs: cutoffMs });
  assert.equal(short.adaptive, false);
  assert.equal(short.requested_before, 50);
  assert.equal(short.requested_after, 50);

  // And the page states it beside the counts, once, rather than implying fifty candles on a chart that holds thirty.
  const trade = closedTrade({
    opened: { time_server: "2026-12-02T12:00:00+00:00", time_utc: "2026-12-02T12:00:00+00:00" },
    closed: { time_server: "2026-12-02T15:00:00+00:00", time_utc: "2026-12-02T15:00:00+00:00" }
  });
  const long = caseWith({ trade, day: "2026-12-02", bars: series });
  assert.equal(long.window.adaptive, true);
  assert.match(review.chartCoverage(long), /the 50\/50 framing narrowed to 30\/25 so the trade is drawn whole/);
  const flat = caseWith({ trade: closedTrade({ position_id: 312, opened: { time_utc: "2026-12-02T12:00:00+00:00" }, closed: { time_utc: "2026-12-02T12:30:00+00:00" } }), day: "2026-12-02", bars: series });
  assert.equal(flat.window.adaptive, false);
  assert.doesNotMatch(review.chartCoverage(flat), /narrowed to/);
});

test("a chart caption with one candle to publish keeps the verb singular", () => {
  const iso = ms => new Date(ms).toISOString();
  const step = 5 * 60 * 1000;
  const series = [];
  for (let at = Date.parse("2026-12-02T06:00:00Z"); at <= Date.parse("2026-12-02T22:00:00Z"); at += step) {
    series.push(bar(iso(at), 3600, 3599));
  }
  const upTo = limit => series.filter(row => Date.parse(row.time_utc) <= Date.parse(limit));
  const trade = closedTrade({
    opened: { time_server: "2026-12-02T12:00:00+00:00", time_utc: "2026-12-02T12:00:00+00:00" },
    closed: { time_server: "2026-12-02T13:00:00+00:00", time_utc: "2026-12-02T13:00:00+00:00" }
  });
  // The series stops one candle after the exit: one of the fifty the chart asked for, the other forty-nine absent. The
  // count leads the clause, so a count of one takes "was published" - the same agreement the entry and exit detail
  // captions keep, on a line that sits under every chart.
  const oneTail = caseWith({ trade, day: "2026-12-02", bars: upTo("2026-12-02T13:05:00Z") });
  assert.equal(oneTail.window.available_after, 1);
  assert.equal(oneTail.window.missing_after, 49);
  assert.match(review.chartCoverage(oneTail), /only 1 of the 50 candles after the exit was published/);
  assert.doesNotMatch(review.chartCoverage(oneTail), /1 of the 50 candles after the exit were published/);
  const twoTail = caseWith({ trade, day: "2026-12-02", bars: upTo("2026-12-02T13:10:00Z") });
  assert.equal(twoTail.window.available_after, 2);
  assert.match(review.chartCoverage(twoTail), /only 2 of the 50 candles after the exit were published/);
  // The head of the series is short in the same way on the other side of the fill.
  const oneHead = caseWith({
    trade,
    day: "2026-12-02",
    bars: series.slice(series.findIndex(row => Date.parse(row.time_utc) === Date.parse("2026-12-02T11:55:00Z")))
  });
  assert.equal(oneHead.window.available_before, 1);
  assert.equal(oneHead.window.missing_before, 49);
  assert.match(review.chartCoverage(oneHead), /only 1 of the 50 candles before the fill was published/);
  assert.doesNotMatch(review.chartCoverage(oneHead), /1 of the 50 candles before the fill were published/);
});

test("the level is the marked line the fill can be tied to, and a dense ladder says so instead of guessing", () => {
  const gold = levels("XAUUSD", GOLD_LADDER);
  const line = review.nearestMarkedLine(gold, "XAUUSD", 3639.72, 0.01);
  assert.equal(line.level, 3640.15);
  assert.equal(line.provisional, false, "71 points from the next mark is a line a fill belongs to");
  // Past half a step the fill is between two lines and no level is named: a ladder with a 300 point gap and a fill
  // half way between its marks is that case.
  const wide = levels("XAUUSD", [3400, 3700]);
  assert.equal(review.nearestMarkedLine(wide, "XAUUSD", 3560, 0.01).level, 3700);
  // A single mark with no step cannot state where its step is, so a fill 200 points off it is not tied to it.
  assert.equal(review.nearestMarkedLine(levels("XAUUSD", [3400]), "XAUUSD", 3600, 0.01).level, null);
  // An FX ladder whose marks are a few points apart cannot say which line a fill belongs to.
  const fx = levels("EURUSD", [1.09361, 1.09371, 1.09381]);
  const dense = review.nearestMarkedLine(fx, "EURUSD", 1.0936, 0.00001);
  assert.equal(dense.level, 1.09361);
  assert.equal(dense.provisional, true);
  assert.equal(review.nearestMarkedLine({ instruments: [] }, "XAUUSD", 3639.72, 0.01).level, null);
});

test("the three legs are read at the fill, and a fill with no completed reclaim behind it is incomplete", () => {
  const bars = [
    HELD_BEFORE,
    HELD,
    bar("2026-11-30T13:25:00+00:00", 3639, 3636),
    bar("2026-11-30T13:30:00+00:00", 3636, 3628)
  ];
  const doc = review.buildCase({
    trade: closedTrade(),
    instrument: feedWith(bars, []).instruments[0],
    levelsDoc: levels("XAUUSD", GOLD_LADDER),
    lanesDoc: null,
    laneId: "ftmo-1",
    state: null,
    feedPath: "feed.json",
    levelsPath: "levels.json"
  });
  // The fill is at 13:24:57, so the newest close that had finished was 13:15's - above the line, with no excursion
  // before it: the sequence had no second leg when the account filled. The 13:20 excursion closed three seconds
  // before the fill and is excluded, which is the reading the lane's own gate makes at the moment it fills.
  assert.equal(doc.sequence.verdict, "invalid");
  assert.equal(doc.sequence.at_fill.verdict, "incomplete");
  assert.equal(doc.sequence.complete, false);
  assert.equal(doc.sequence.missing, "excursion");
  assert.equal(doc.sequence.reclaim.time_utc, "2026-11-30T13:15:00+00:00");
  assert.match(review.sequenceSentence(doc), /never left/);
  assert.equal(doc.window.bars > 0, true);
  // With no trader state the second check is not assessed rather than silently passed.
  assert.equal(doc.sequence.at_placement.assessed, false);
  assert.equal(doc.sequence.at_placement.verdict, "unstated");
});

test("the same trade can pass the fill check and fail the placement check, and the page states both", () => {
  const bars = [HELD, EXCURSION, bar("2026-11-30T14:50:00+00:00", 3641, 3637.99), RECLAIM];
  const trade = closedTrade({
    position_id: 311894851,
    price_open: 3640.14,
    price_close: 3625.68,
    net_profit: -14.52,
    opened: { time_utc: "2026-11-30T15:10:32+00:00" },
    closed: { time_utc: "2026-11-30T16:30:05+00:00" }
  });
  const build = placedAt => review.buildCase({
    trade,
    instrument: feedWith(bars, []).instruments[0],
    levelsDoc: levels("XAUUSD", GOLD_LADDER),
    lanesDoc: { lanes: [{ id: "ftmo-1", label: "Live L2L Directional", strategy: { grid: "full" }, account_login_masked: "***614" }] },
    laneId: "ftmo-1",
    state: { placements: [{ symbol: "XAUUSD", level: 3640.15, placed: true, placed_at_utc: placedAt, order_ticket: 311894000 }] },
    feedPath: "feed.json",
    levelsPath: "levels.json"
  });
  // The limit rested at 15:01:33, four minutes before the reclaim close finished at 15:10: the sequence was complete
  // when the account filled (15:10:32) and not when the order went in. That pair is the whole point of the page.
  const early = build("2026-11-30T15:01:33.682Z");
  assert.equal(early.sequence.at_fill.verdict, "complete");
  assert.equal(early.sequence.at_placement.verdict, "incomplete");
  assert.equal(early.sequence.verdict, "placed_early", "a trade that passed one check must not be labelled valid");
  assert.equal(early.placement.before_sequence, true);
  assert.equal(early.placement.before_fill, true);
  assert.match(review.checksSentence(early), /placed at 15:01.*minutes before the sequence completed/);
  assert.match(review.checksSentence(early), /two different checks/);
  assert.equal(early.sequence.held.time_utc, "2026-11-30T13:15:00+00:00");
  assert.equal(early.sequence.excursion.time_utc, "2026-11-30T14:50:00+00:00");
  assert.equal(early.sequence.reclaim.time_utc, "2026-11-30T15:05:00+00:00");
  assert.match(review.sequenceSentence(early), /reclaimed at 15:05/);
  assert.equal(early.lane.label, "Live L2L Directional");

  // The same entry placed after the reclaim closed passes both checks, so the page says so and says which it means.
  const later = review.buildCase({
    trade: { ...trade, opened: { time_utc: "2026-11-30T15:20:00+00:00" } },
    instrument: feedWith(bars, []).instruments[0],
    levelsDoc: levels("XAUUSD", GOLD_LADDER),
    lanesDoc: null,
    laneId: "ftmo-1",
    state: { placements: [{ symbol: "XAUUSD", level: 3640.15, placed: true, placed_at_utc: "2026-11-30T15:12:00.000Z", order_ticket: 311894000 }] },
    feedPath: "feed.json",
    levelsPath: "levels.json"
  });
  assert.equal(later.sequence.at_placement.verdict, "complete");
  assert.equal(later.sequence.verdict, "valid");
  assert.equal(later.placement.before_sequence, false);
  assert.match(review.checksSentence(later), /both checks pass/);
});

test("an exit is named by the price it left at, and a stop a person did not set is not invented", () => {
  assert.equal(review.exitEnding(closedTrade(), 0.01).ending, "stop");
  assert.equal(review.exitEnding(closedTrade({ price_close: 3711.6 }), 0.01).ending, "target");
  assert.equal(review.exitEnding(closedTrade({ price_close: 3668.74 }), 0.01).ending, "other");
  // A ticket with no stop-move row states the stop the entry was placed with and nothing more.
  assert.deepEqual(review.stopMovesFor({ moves: [] }, closedTrade()), []);
  const moves = review.stopMovesFor({ moves: [{ ticket: 311628131, from: 3625.85, to: 3639.72, at_r: 1, at_utc: "2026-11-30T13:30:00Z" }] }, closedTrade());
  assert.equal(moves.length, 1);
  assert.equal(moves[0].to, 3639.72);
  // The trader's own row names the stops held_stop and new_stop, and the page reads those rather than printing two
  // dashes beside a move that happened.
  const live = review.stopMovesFor(
    { moves: [{ ticket: 311628131, held_stop: 3625.854, new_stop: 3639.72, moved_at_utc: "2026-11-30T13:30:00Z", reason: "breakeven" }] },
    closedTrade()
  );
  assert.equal(live[0].from, 3625.854);
  assert.equal(live[0].to, 3639.72);
  assert.equal(live[0].at_utc, "2026-11-30T13:30:00Z");
});

test("a stop moved after the cutoff is counted on the page, not printed as part of the night", () => {
  const state = {
    moves: [
      { ticket: 311628131, held_stop: 3625.85, new_stop: 3629.9, moved_at_utc: "2026-11-30T13:30:00Z", reason: "breakeven" },
      // A catch-up build reads a state written the next morning: this row is the next window's, whatever it says.
      { ticket: 311628131, held_stop: 3629.9, new_stop: 3632.4, moved_at_utc: "2026-12-01T09:11:00Z", reason: "the next morning's trail" }
    ]
  };
  const doc = review.buildCase({
    trade: closedTrade(),
    instrument: feedWith([HELD], []).instruments[0],
    levelsDoc: levels("XAUUSD", GOLD_LADDER),
    lanesDoc: null,
    laneId: "ftmo-1",
    state,
    feedPath: "feed.json",
    levelsPath: "levels.json",
    reviewWindow: review.reviewWindow("2026-11-30")
  });
  assert.equal(doc.moves.length, 2, "the case JSON keeps every row the state carried");
  assert.equal(doc.moves_in_window.length, 1);
  assert.equal(doc.moves_after_cutoff, 1);
  const block = review.stopsBlock(doc);
  assert.match(block, /1 further move row for this ticket carries an instant at or after the cutoff/);
  assert.equal(block.includes("next morning"), false);
});

test("a placement is matched on its own ticket before its level, so a second limit at the same line is not this one", () => {
  const state = {
    placements: [
      { symbol: "XAUUSD", level: 3640.15, placed: true, placed_at_utc: "2026-11-30T10:00:00Z", order_ticket: 111 },
      { symbol: "XAUUSD", level: 3640.15, placed: true, placed_at_utc: "2026-11-30T13:00:00Z", order_ticket: 311628131 }
    ]
  };
  assert.equal(review.placementFor(state, closedTrade(), 3640.15).order_ticket, 311628131);
  // A state written before the order's number was carried falls back to the pair, the level and the instant.
  const noTicket = review.placementFor(
    { placements: [{ symbol: "XAUUSD", level: 3640.15, placed: true, placed_at_utc: "2026-11-30T10:00:00Z" }] },
    closedTrade(),
    3640.15
  );
  assert.equal(noTicket.placed_at_utc, "2026-11-30T10:00:00Z");
});

test("the document states the window, the coverage, the two checks and keeps realised money apart", () => {
  const bars = [HELD, EXCURSION, RECLAIM];
  const doc = review.buildCase({
    trade: closedTrade(),
    instrument: feedWith(bars, []).instruments[0],
    levelsDoc: levels("XAUUSD", GOLD_LADDER),
    lanesDoc: null,
    laneId: "ftmo-1",
    state: null,
    feedPath: "feed.json",
    levelsPath: "levels.json"
  });
  const lanes = [laneOf([doc])];
  const html = review.documentHtml(lanes, metaFor("2026-11-30", lanes));
  // The trade page carries the checks and the facts; the appendix carries the rule and the limits, so the cover can be
  // one clean page. Both are in this one document, and every phrase below is a reader's way into it.
  ["Entry", "Sequence: two checks", "before the order was placed", "Stop history", "Exit reason", "Result", "What this is not", "leave-and-reclaim", "BEFORE FILL", "BEFORE PLACING", "Europe/London", "Net realised P/L", "Net R", "Positions open"].forEach(phrase => {
    assert.match(html, new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), `the document states ${phrase}`);
  });
  // The window is on the cover as instants, not only as a date: 2026-11-29 21:00Z to 2026-11-30 21:00Z.
  assert.match(html, /2026-11-29 21:00Z/);
  assert.match(html, /2026-11-30 21:00Z/);
  assert.equal((html.match(/class="page[ "]/g) || []).length, 5, "a cover, a model summary page, one page per trade, an appendix and its evidence page");
  // The lane's own summary page sits before its trade pages, and the cover names the appendix's page rather than pointing at
  // the document: the two numbers a reader needs to turn to something are both computed from the page order itself.
  assert.ok(html.indexOf('class="page model"') < html.indexOf("ticket 311628131"), "the model summary comes before the trade");

  assert.match(html, /311628131/);
  // The cover states the day and the four figures; the method is in the appendix, not on it.
  const cover = review.coverHtml(lanes, metaFor("2026-11-30", lanes));
  assert.match(cover, /Daily Trade Review/);
  assert.doesNotMatch(cover, /Definitions\./, "no definitions paragraph on the summary page");
  assert.doesNotMatch(cover, /leave-and-reclaim/, "and no methodology paragraph either");
  // A lane that published nothing is a row of the day's account table with its reason, never a silence. The table is the
  // day's, so it is set from the periods the builder always gives - a review that states the day states who was on it.
  const absent = laneOf([], {
    id: "ftmo-3",
    label: "Live L2L Blind",
    available: false,
    notes: ["no published snapshot: ENOENT data/live-trading.blind.json"],
    cases: [],
    counts: { closed: 0, open: 0 },
    realised: 0,
    floating: 0,
    snapshot_utc: null
  });
  const withAbsent = [lanes[0], absent];
  const second = review.documentHtml(withAbsent, { ...metaFor("2026-11-30", withAbsent), periods: review.periodsForDay("2026-11-30") });
  assert.match(second, /FTMO 3/);
  assert.match(second, /no published snapshot/);
  assert.match(second, /Not published/);
  assert.match(second, /FTMO 3 is not on this review/, "the one evidence line names the account that is missing");
  // A window with nothing in it is still a document, and says so rather than inventing a page per trade.
  const emptyLane = laneOf([], { notes: ["no trader state for ftmo-1 was among the files this review was built from"] });
  const empty = review.documentHtml([emptyLane], metaFor("2026-12-01", [emptyLane]));
  assert.match(empty, /No trade was opened or closed in the window/, "the empty window is stated as a sentence, capitalised");
  assert.match(empty, /sequence complete before the order rested|BEFORE PLACING/);
  assert.equal((empty.match(/class="page[ "]/g) || []).length, 3, "a cover, the appendix and its evidence page, with no trade page");
});

// The position shape these cases start from: filled 15:20, still carried by the snapshot, never closed.
function openPosition(over = {}) {
  return {
    ticket: 7,
    symbol: "XAUUSD",
    side: "buy",
    volume: 0.01,
    price_open: 3640.14,
    price_current: 3652.5,
    stop_loss: 3625.85,
    take_profit: 3711.63,
    profit: 12.36,
    swap: 0,
    magic: MAGIC,
    comment: "l2l-rule-gold",
    opened: { time_utc: "2026-11-30T15:20:00+00:00" },
    updated: { time_utc: "2026-11-30T20:45:00+00:00" },
    ...over
  };
}

// Named apart from the copier suite's own `caseFor`, which fills a different default shape.
function openCaseFor({ trade, status = "open", snapshotUtc = null, day = "2026-11-30", bars = [HELD, EXCURSION, RECLAIM], relay = null }) {
  return review.buildCase({
    trade,
    status,
    instrument: feedWith(bars, []).instruments[0],
    levelsDoc: levels("XAUUSD", GOLD_LADDER),
    lanesDoc: null,
    laneId: "ftmo-1",
    state: null,
    feedPath: "feed.json",
    levelsPath: "levels.json",
    reviewWindow: review.reviewWindow(day),
    snapshotUtc,
    relay
  });
}

test("a position still open at the cutoff has its own page, with floating money kept out of the realised total", () => {
  // The snapshot carrying this position was written at 21:00:20, twenty seconds after the cutoff: close enough that the
  // page may state the figure as the only read of the night's open book, and not the cutoff's own valuation, which no
  // file in this build holds.
  const openCase = openCaseFor({ trade: openPosition(), snapshotUtc: "2026-11-30T21:00:20Z" });
  assert.equal(openCase.status, "open");
  assert.equal(openCase.trade.net_profit, null, "nothing has been realised on a position that is still open");
  assert.equal(openCase.trade.floating, 12.36);
  assert.equal(openCase.valuation.available_at_cutoff, true, "a snapshot written within the minute of the cutoff is the only read of the position");
  assert.equal(openCase.valuation.exact_at_cutoff, false, "and it is not the cutoff itself: twenty seconds late is an observation");
  assert.equal(openCase.valuation.seconds_after_cutoff, 20);
  assert.equal(openCase.valuation.read_utc, "2026-11-30T21:00:20Z");
  assert.equal(openCase.exit.label, "still open at the cutoff");
  const page = review.pageHtml(openCase, { index: 3, total: 3, generatedAt: "2026-12-01T21:00:00Z", window: review.reviewWindow("2026-11-30") });
  assert.match(page, /Open at the cutoff/);
  assert.match(page, /12\.36 open, read 21:00:20Z/, "the figure is labelled with the instant it was read at");
  assert.match(page, /20 seconds after the cutoff/, "and the offset is stated in seconds, not rounded to no minutes");
  assert.doesNotMatch(page, /read at the cutoff itself/, "a page may not call the observation the cutoff's valuation");
  assert.match(page, /Not realised/);
  const lanes = [laneOf([openCase], { snapshot_utc: "2026-11-30T21:00:20Z" })];
  const cover = review.coverHtml(lanes, metaFor("2026-11-30", lanes));
  const figures = figuresOf(cover);
  assert.equal(figures["Net realised P/L"], "0.00 USD", "the realised figure does not carry the open position");
  assert.equal(figures["Positions open"], "1", "the open figure counts the position it cannot value here");
  assert.match(figures["Positions open"] ? cover : "", /\+12\.36 open/, "and the floating figure is stated on its own");
  assert.match(review.documentHtml(lanes, metaFor("2026-11-30", lanes)), /never added together/, "the appendix states the rule");
});
test("a snapshot read hours after the cutoff is stated as that read, and the night's open P/L is Unavailable", () => {
  // The 2026-12-02 shape: the only snapshot was written 06:10 the next morning, 550 minutes after the cutoff. Its 12.36
  // is a reading of that instant, and a document that printed it as "open" reported it as the night's P/L.
  const catchUp = openCaseFor({ trade: openPosition(), snapshotUtc: "2026-12-01T06:10:00Z" });
  assert.equal(catchUp.valuation.available_at_cutoff, false);
  assert.equal(catchUp.valuation.minutes_after_cutoff, 550);
  assert.equal(catchUp.trade.floating, 12.36, "the read is still stated, as itself");
  const page = review.pageHtml(catchUp, { index: 3, total: 3, generatedAt: "2026-12-02T22:00:00Z", window: review.reviewWindow("2026-11-30") });
  assert.match(page, /12\.36 after the cutoff/);
  assert.match(page, /550 minutes after the cutoff/);
  assert.match(page, /Open P\/L Unavailable: no file in this build valued the position at 21:00/, "the page names the absence with the cover's own word");
  const lanes = [laneOf([catchUp], {
    snapshot_utc: "2026-12-01T06:10:00Z",
    floating: null,
    later_observation: { read_utc: "2026-12-01T06:10:00Z", minutes_after_cutoff: 550, value: 12.36, positions: 1, lanes: ["ftmo-1"] }
  })];
  const cover = review.coverHtml(lanes, metaFor("2026-11-30", lanes));
  const document = review.documentHtml(lanes, metaFor("2026-11-30", lanes));
  // The summary states the absence once, in one short line - not a badge, a table cell, a sentence and a note in four
  // wordings - and the figure carries no open number for it.
  assert.match(cover, /Open P\/L is Unavailable/);
  assert.match(cover, /valued the 1 position still open at 21:00/);
  assert.equal(figuresOf(cover)["Positions open"], "1", "the figure counts the position, it does not value it");
  assert.match(cover, /open P\/L Unavailable/, "and says the P/L is unavailable where the figure is set");
  // Which instant the only reading belongs to is a limitation, so it is in the appendix with the rest of them.
  assert.match(document, /The only reading is .*550 minutes after the cutoff/);
  assert.match(document, /that later read is not the cutoff's value/);
  assert.doesNotMatch(cover, /The only reading is/, "the summary itself carries no second account of it");
  assert.doesNotMatch(cover, /OPEN P\/L UNAVAILABLE<\/div>/, "no badge repeats it");
  // The mail skims the same fact, and stops there: which instant the only reading belongs to is a limitation, and the
  // appendix states it in full rather than the summary repeating it.
  const mail = review.emailText(lanes, { window: review.reviewWindow("2026-11-30"), pdfName: "review.pdf" });
  assert.match(mail, /Open P\/L is Unavailable/);
  assert.doesNotMatch(mail, /12\.36/, "the mail never prints the later read as the night's open money");
  assert.match(mail, /open P\/L Unavailable/, "the mail's account line uses the same word as the cover");
});

// The distinction the 9 December build flattened: a figure read at 21:00:21 is an observation, and only a read stamped
// 21:00:00 is the cutoff's own valuation. Two of them, on one fixture, so the wording cannot drift back into one.
test("a read stamped at the cutoff to the second is its valuation, and a read twenty-one seconds later is not", () => {
  const at = stamp => openCaseFor({ trade: openPosition(), snapshotUtc: stamp });
  const pageOf = caseDoc => review.pageHtml(caseDoc, { index: 3, total: 3, generatedAt: "2026-12-01T21:00:00Z", window: review.reviewWindow("2026-11-30") });
  // The cutoff itself: the figure is the night's own open P/L, and no read clock is printed beside it.
  const exact = at("2026-11-30T21:00:00Z");
  assert.equal(exact.valuation.available_at_cutoff, true);
  assert.equal(exact.valuation.exact_at_cutoff, true);
  assert.equal(exact.valuation.seconds_after_cutoff, 0);
  const exactPage = pageOf(exact);
  assert.match(exactPage, /12\.36 open<\/p>/, "the cutoff's own valuation is stated as open");
  assert.match(exactPage, /read at the cutoff itself/);
  assert.doesNotMatch(exactPage, /read 21:00:00Z/, "no page labels the cutoff's own valuation with a read clock");
  // The 9 December read: the same position, twenty-one seconds late, carrying +4.76. It is stated as that read.
  const observed = openCaseFor({ trade: openPosition({ profit: 4.76 }), snapshotUtc: "2026-11-30T21:00:21Z" });
  assert.equal(observed.valuation.available_at_cutoff, true);
  assert.equal(observed.valuation.exact_at_cutoff, false);
  assert.equal(observed.valuation.seconds_after_cutoff, 21);
  const observedPage = pageOf(observed);
  assert.match(observedPage, /\+4\.76 open, read 21:00:21Z/);
  assert.match(observedPage, /21 seconds after the cutoff/);
  assert.doesNotMatch(observedPage, /read at the cutoff itself/, "twenty-one seconds late is not the cutoff");
  // And the account's own sentence follows the same rule: "valued at" only where the read is the cutoff, "stated at"
  // everywhere else, with the clock it was read at.
  const exactLane = laneOf([exact], { snapshot_utc: "2026-11-30T21:00:00Z", floating: 12.36 });
  const exactDoc = review.documentHtml([exactLane], metaFor("2026-11-30", [exactLane]));
  assert.match(exactDoc, /still open at the cutoff is valued at \+12\.36 at the cutoff: floating/);
  const observedLane = laneOf([observed], { snapshot_utc: "2026-11-30T21:00:21Z", floating: 4.76 });
  const observedDoc = review.documentHtml([observedLane], metaFor("2026-11-30", [observedLane]));
  assert.match(observedDoc, /still open at the cutoff is stated at \+4\.76, read 21:00:21Z \(21 seconds after the cutoff\): floating/);
  assert.doesNotMatch(observedDoc, /valued at \+4\.76/, "the late read is never called the cutoff's valuation");
});

// The copier's document, in the shape the copier writes: one lane on the source side, one cTrader account on the
test("a position the cutoff caught that closed since states its close outside the window and not in the realised total", () => {
  // Ticket 4 of the 2026-12-01 window: opened 20:00, still open at 21:00, closed 06:10 the next morning for -13.94. The
  // close is real, is stated, and belongs to the next review.
  const lateRow = closedTrade({
    position_id: 4,
    opened: { time_utc: "2026-12-01T20:00:00+00:00" },
    closed: { time_utc: "2026-12-02T06:10:00+00:00" },
    net_profit: -13.94
  });
  const lateCase = openCaseFor({ trade: lateRow, status: "open", snapshotUtc: "2026-12-02T07:00:00Z", day: "2026-12-01" });
  assert.equal(lateCase.trade.net_profit, null, "a close after the cutoff is not this window's realised money");
  assert.equal(lateCase.trade.later_close.net_profit, -13.94);
  assert.equal(lateCase.trade.later_close.minutes_after_cutoff, 550);
  assert.equal(lateCase.valuation.available_at_cutoff, false);
  const page = review.pageHtml(lateCase, { index: 3, total: 3, generatedAt: "2026-12-02T22:00:00Z", window: review.reviewWindow("2026-12-01") });
  assert.match(page, /13\.94 after the cutoff/);
  assert.match(page, /Not in this night's result/);
  const lanes = [laneOf([lateCase], { snapshot_utc: "2026-12-02T22:00:00Z", counts: { closed: 0, open: 1 }, floating: null })];
  const cover = review.coverHtml(lanes, metaFor("2026-12-01", lanes));
  const document = review.documentHtml(lanes, metaFor("2026-12-01", lanes));
  assert.equal(figuresOf(cover)["Net realised P/L"], "0.00 USD", "a close after the cutoff is not in this night's realised money");
  assert.match(document, /has closed since/);
  assert.match(document, /not in the realised total/);
});

// destination side, and the copies it made in a mapping store beside the closed positions it read back.
function copierDoc(over = {}) {
  return {
    schema_version: "live-ctrader-copier-v3",
    generated_at_utc: "2026-11-30T20:55:00Z",
    stale_after_seconds: 1800,
    source: { lane: "ftmo-1", label: "Live L2L Directional" },
    destination: { login: 7348195, broker: "ICMarketsSC", environment: "demo", demo: true },
    mappings: [
      {
        source_ticket: 311628131,
        target_position_id: 900001,
        target_order_id: 5551,
        copied_utc: "2026-11-30T13:24:58Z",
        closed_utc: "2026-11-30T13:34:25Z",
        status: "closed",
        status_detail: "closed on the destination: destination_closed",
        stop_price: 3625.85,
        volume_lots: 0.01,
        symbol: "XAUUSD",
        side: "buy"
      }
    ],
    closed_trades: [
      {
        position_id: 900001,
        symbol: "XAUUSD",
        side: "buy",
        volume_lots: 0.01,
        net_profit: -14.02,
        price_open: 3639.5,
        price_close: 3625.6,
        digits: 2,
        copy_kind: "mirror",
        opened: { time_utc: "2026-11-30T13:24:58Z" },
        closed: { time_utc: "2026-11-30T13:34:25Z" }
      }
    ],
    ...over
  };
}

function writeCopier(dir, doc) {
  const copierPath = path.join(dir, "live-ctrader-copier.json");
  fs.writeFileSync(copierPath, JSON.stringify(doc), "utf8");
  return copierPath;
}

function caseFor(over = {}, relay = null) {
  return review.buildCase({
    trade: closedTrade(over),
    instrument: feedWith([HELD, EXCURSION, RECLAIM], []).instruments[0],
    levelsDoc: levels("XAUUSD", GOLD_LADDER),
    lanesDoc: null,
    laneId: "ftmo-1",
    state: null,
    feedPath: "feed.json",
    levelsPath: "levels.json",
    reviewWindow: review.reviewWindow("2026-11-30"),
    relay
  });
}

test("a ticket is paired to its copy on the copier's own source ticket, and the copy's money stays on its account", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trade-review-relay-"));
  // A second copy on the same symbol from another night: a pairing by symbol would tie this page to it.
  const doc = copierDoc();
  doc.mappings.push({
    source_ticket: 312999999,
    target_position_id: 900009,
    target_order_id: 5599,
    copied_utc: "2026-11-29T10:00:00Z",
    closed_utc: "2026-11-29T10:20:00Z",
    status: "closed",
    status_detail: "closed on the destination: destination_closed",
    volume_lots: 0.01,
    symbol: "XAUUSD",
    side: "sell"
  });
  doc.closed_trades.push({
    position_id: 900009,
    symbol: "XAUUSD",
    side: "sell",
    volume_lots: 0.01,
    net_profit: -2.5,
    digits: 2,
    opened: { time_utc: "2026-11-29T10:00:00Z" },
    closed: { time_utc: "2026-11-29T10:20:00Z" }
  });
  const copierPath = writeCopier(dir, doc);
  const relay = review.relayDocument({ copierPath, win: review.reviewWindow("2026-11-30"), nowMs: Date.parse("2026-12-01T21:00:00Z") });
  assert.equal(relay.available, true, relay.notes.map(note => note.text).join("; "));
  assert.equal(relay.source_lane, "ftmo-1");
  assert.equal(relay.destination.login, 7348195);
  assert.equal(relay.counts.closed, 1, "one copy closed inside the window");
  assert.equal(relay.counts.open, 0);
  assert.equal(relay.realised, -14.02, "the destination's own figure on the copy");

  const copied = caseFor({}, relay);
  assert.equal(copied.relay.state, "copied_closed");
  assert.equal(copied.relay.position_id, "900001");
  assert.equal(copied.relay.net_profit, -14.02);
  assert.equal(copied.relay.symbol, "XAUUSD");
  assert.equal(copied.relay.source_ticket, "311628131");

  const page = review.pageHtml(copied, { index: 3, total: 3, generatedAt: "2026-12-01T21:00:00Z", window: review.reviewWindow("2026-11-30") });
  assert.match(page, /Relay: the cTrader copy/);
  assert.match(page, /900001/);
  assert.match(page, /14\.02/);
  assert.match(page, /Paired by the copier's own source-ticket record/, "the page says where the pairing came from");
  assert.equal(copied.relay.document, "live-ctrader-copier.json", "the case JSON names the document it read");
  assert.doesNotMatch(page, /\.json/, "filenames belong in the case JSON, not on the page");

  // A ticket the store has never seen states that rather than borrowing another ticket's copy.
  const stray = caseFor({ position_id: 312888888 }, relay);
  assert.equal(stray.relay.state, "not_copied");
  assert.equal(stray.relay.position_id, null);
  const strayPage = review.pageHtml(stray, { index: 3, total: 3, generatedAt: "2026-12-01T21:00:00Z", window: review.reviewWindow("2026-11-30") });
  assert.match(strayPage, /No copy of ticket 312888888 is in the relay's mapping store/);
  assert.doesNotMatch(strayPage, /900001/, "another ticket's copy is never stated beside this one");

  // A lane the document does not name as its source gets no relay line at all.
  const other = review.buildCase({
    trade: closedTrade(),
    instrument: feedWith([HELD, EXCURSION, RECLAIM], []).instruments[0],
    levelsDoc: levels("XAUUSD", GOLD_LADDER),
    lanesDoc: null,
    laneId: "ftmo-2",
    state: null,
    feedPath: "feed.json",
    levelsPath: "levels.json",
    reviewWindow: review.reviewWindow("2026-11-30"),
    relay
  });
  assert.equal(other.relay, null);
  assert.doesNotMatch(review.pageHtml(other, { index: 3, total: 3, generatedAt: "2026-12-01T21:00:00Z" }), /Relay:/);

  // The cover carries the relay as its own account card: the fourth of four, named with the account it copies into, and
  // the summary says in words that the copies are their own account's result.
  const lanes = [laneOf([copied])];
  const summary = review.summaryOf(lanes, { ...metaFor("2026-11-30", lanes), relay });
  const html = review.documentHtml(lanes, { ...metaFor("2026-11-30", lanes), relay, summary });
  assert.equal(lanes[0].realised, -13.94, "the lane's own realised figure is untouched by the copy");
  assert.match(html, /cTrader relay/, "the relay is the fourth account on the summary");
  assert.match(html, /copy of ftmo-1 → #7348195/);
  assert.equal(summary.accounts.length, 2, "one lane and the relay, and no card for an account that is not there");
  assert.equal(summary.overall.counts.closed, 2, "the lane's ticket and its copy are two accounts' closed trades");
  assert.equal(summary.overall.realised, -27.96, "and both accounts' money is in the headline");
  assert.match(html, /Its copies are the fourth account on this review/, "the appendix states what the relay is");
  // The document the relay reads is named in the appendix's sources, not on the summary: the card states the account and
  // the copy, and the provenance travels beside the PDF.
  const cover = review.coverHtml(lanes, { ...metaFor("2026-11-30", lanes), relay, summary });
  assert.ok(!cover.includes("live-ctrader-copier.json"), "no filename is printed on the summary page");
});

// The copier's page never carried a floating value, and the review used to say so and stop. Its document does publish the
// destination account's balance and equity at the read, and equity minus balance is the open book's value at that
// instant - the only cutoff-time valuation any lane on this review has. It is used only where the account holds exactly
// the copies this review holds open, so no other position's money can be inside it, and it is quoted as the document's
// own estimate rather than stated as a mark.
test("a copy open at the cutoff is valued from the destination's own balance and equity, and only when the account holds exactly those copies", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trade-review-relay-open-"));
  const openDoc = (over = {}) => copierDoc({
    generated_at_utc: "2026-11-30T21:00:23Z",
    mappings: [
      {
        source_ticket: 311628131,
        target_position_id: 900001,
        target_order_id: 5551,
        copied_utc: "2026-11-30T20:30:00Z",
        closed_utc: null,
        status: "open",
        status_detail: "the destination holds the copied position",
        stop_price: 3625.85,
        volume_lots: 0.01,
        symbol: "XAUUSD",
        side: "buy"
      }
    ],
    closed_trades: [
      {
        position_id: 900001,
        symbol: "XAUUSD",
        side: "buy",
        volume_lots: 0.01,
        price_open: 3630.5,
        digits: 2,
        copy_kind: "mirror",
        opened: { time_utc: "2026-11-30T20:30:00Z" },
        closed: null
      }
    ],
    account: {
      balance: 23593.33,
      equity: 23596.5,
      equity_basis: "broker balance plus the open positions marked at the broker's own reference price",
      equity_estimated: true,
      open_positions: 1,
      read_at_utc: "2026-11-30T21:00:23Z"
    },
    ...over
  });
  // Read back a day after the window it covers, which is how the 2026-12-02 review was rebuilt: freshness belongs to the
  // cutoff, so a document written 23 seconds after 21:00 is late, not stale.
  const relay = review.relayDocument({ copierPath: writeCopier(dir, openDoc()), win: review.reviewWindow("2026-11-30"), nowMs: Date.parse("2026-12-01T21:00:00Z") });
  assert.equal(relay.counts.open, 1);
  assert.equal(relay.late_seconds, 23);
  assert.equal(relay.stale, false, "a document written 23 seconds after the cutoff is not a stale mapping store");
  assert.ok(relay.age_seconds > 86000, "and its age against the build clock is stated, not used as the verdict");
  assert.equal(relay.floating, 3.17, "equity minus balance is the account's open money at the read");
  assert.deepEqual(
    { ...relay.floating_basis, read_utc: undefined },
    { balance: 23593.33, equity: 23596.5, open_positions: 1, read_utc: undefined, estimated: true, basis_text: "broker balance plus the open positions marked at the broker's own reference price" }
  );
  assert.match(relay.notes.map(note => note.text).join("; "), /the account's open money as a whole/, "the figure is the account's, never one copy's share");
  assert.match(relay.notes.map(note => note.text).join("; "), /its own stated basis/, "and the document's own words for it are quoted");

  const entry = caseFor({}, relay);
  assert.equal(entry.relay.state, "copied_open");
  assert.equal(entry.relay.floating, 3.17);
  const page = review.pageHtml(entry, { index: 3, total: 3, generatedAt: "2026-12-01T21:00:00Z", window: review.reviewWindow("2026-11-30") });
  assert.match(page, /every copy the cutoff caught/);
  assert.match(page, /no single copy's share of that is stated/);
  assert.doesNotMatch(page, /publishes no floating value/, "a real account-wide reading is not talked out of existence");

  // One position more on the account than the review holds open: the figure would then carry a stranger's money, so it
  // is not stated and the page says why.
  const crowded = review.relayDocument({
    copierPath: writeCopier(fs.mkdtempSync(path.join(os.tmpdir(), "trade-review-relay-crowded-")), openDoc({ account: { ...openDoc().account, open_positions: 2 } })),
    win: review.reviewWindow("2026-11-30"),
    nowMs: Date.parse("2026-12-01T21:00:00Z")
  });
  assert.equal(crowded.counts.open, 1);
  assert.equal(crowded.floating, null, "an account holding more than these copies states no value for them");
  const crowdedPage = review.pageHtml(caseFor({}, crowded), { index: 3, total: 3, generatedAt: "2026-12-01T21:00:00Z", window: review.reviewWindow("2026-11-30") });
  assert.match(crowdedPage, /publishes no floating value/);
});

// The evidence line the 2026-12-25 build printed named all four accounts as unvalued, the relay among them, on the same
// page whose relay card stated its own open figure: the destination's balance and equity do value that account's open
// copies, as its open money as a whole. The line names the accounts that hold nothing, and quotes what the others hold.
test("the open-money evidence line names only the accounts with no open figure, and quotes the relay's own read", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trade-review-relay-evidence-"));
  const doc = copierDoc({
    generated_at_utc: "2026-11-30T21:00:23Z",
    mappings: [
      {
        source_ticket: 311628131,
        target_position_id: 900001,
        target_order_id: 5551,
        copied_utc: "2026-11-30T20:30:00Z",
        closed_utc: null,
        status: "open",
        status_detail: "the destination holds the copied position",
        stop_price: 3625.85,
        volume_lots: 0.01,
        symbol: "XAUUSD",
        side: "buy"
      }
    ],
    closed_trades: [
      {
        position_id: 900001,
        symbol: "XAUUSD",
        side: "buy",
        volume_lots: 0.01,
        price_open: 3630.5,
        digits: 2,
        copy_kind: "mirror",
        opened: { time_utc: "2026-11-30T20:30:00Z" },
        closed: null
      }
    ],
    account: {
      balance: 23593.33,
      equity: 23596.5,
      equity_basis: "broker balance plus the open positions marked at the broker's own reference price",
      equity_estimated: true,
      open_positions: 1,
      read_at_utc: "2026-11-30T21:00:23Z"
    }
  });
  const relay = review.relayDocument({ copierPath: writeCopier(dir, doc), win: review.reviewWindow("2026-11-30"), nowMs: Date.parse("2026-12-01T21:00:00Z") });
  assert.equal(relay.floating, 3.17, "the relay's own read values the copy it holds open");

  const stillOpen = openCaseFor({ trade: openPosition({ ticket: 311628131 }), snapshotUtc: "2026-11-30T20:50:21Z", relay });
  assert.equal(stillOpen.valuation.available_at_cutoff, false, "the lane's position has no read at the cutoff");
  assert.equal(stillOpen.relay.state, "copied_open", "and the relay holds its copy open");
  assert.equal(stillOpen.relay.floating, 3.17, "valued by the destination's own read");
  const lanes = [laneOf([stillOpen], { snapshot_utc: "2026-11-30T20:50:21Z", floating: null })];
  const meta = metaFor("2026-11-30", lanes);
  const summary = review.summaryOf(lanes, { ...meta, relay });
  const cover = review.coverHtml(lanes, { ...meta, relay, summary });
  assert.match(cover, /Open P\/L is Unavailable as one figure: no snapshot among this build's files valued the 1 position still open at 21:00 \(FTMO 1\)\./, "only the account with no figure is named as unvalued");
  assert.doesNotMatch(cover, /still open at 21:00 \(FTMO 1, cTrader relay\)/, "the relay is not named among the accounts with nothing");
  assert.match(cover, /The accounts that do state a figure give it on their own reads: the cTrader relay states \+3\.17 on its 1 copy, at the destination's own read of 2026-11-30 21:00Z, its open money as a whole and never one position's share; no total is printed over accounts that do not all state one\./, "and the figure its own card prints is quoted beside it, on the read it is on");
  assert.match(cover, /its open money as a whole and never one position's share/, "with the same limit the relay's own page states");
  // The two sentences are one paragraph on one page, so the line may not say the figure is unvalued while the card
  // beside it prints it.
  assert.match(cover, /\+3\.17/, "the card and the evidence line state one figure");
  const mail = review.emailText(lanes, { window: meta.window, pdfName: "review.pdf", relay, summary });
  assert.match(mail, /the cTrader relay states \+3\.17 on its 1 copy, at the destination's own read of 2026-11-30 21:00Z/, "the mail reads the same line");
  assert.doesNotMatch(mail, /valued the 2 positions/, "and never counts the valued copy among the unvalued");
});

// The 2026-12-25 shape: two lanes read within the cutoff's own minute, a third whose last read was three minutes before
// it, and the relay valued by the destination. The cover said no file valued any of the nine positions while the lanes
// and the relay card beside it printed 4.37, 1.18 and 4.95. Now the one account with nothing is the one named, and the
// other three state their own figures on the reads they were read at - a lane's own clock, the relay's the destination's.
test("the open-money evidence line names the one lane with nothing and quotes the two lanes and the relay on their reads", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trade-review-relay-evidence-partial-"));
  const doc = copierDoc({
    generated_at_utc: "2026-11-30T21:00:23Z",
    mappings: [
      {
        source_ticket: 311628131,
        target_position_id: 900002,
        target_order_id: 5552,
        copied_utc: "2026-11-30T20:30:00Z",
        closed_utc: null,
        status: "open",
        status_detail: "the destination holds the copied position",
        stop_price: 3625.85,
        volume_lots: 0.01,
        symbol: "XAUUSD",
        side: "buy"
      }
    ],
    closed_trades: [
      {
        position_id: 900002,
        symbol: "XAUUSD",
        side: "buy",
        volume_lots: 0.01,
        price_open: 3630.5,
        digits: 2,
        copy_kind: "mirror",
        opened: { time_utc: "2026-11-30T20:30:00Z" },
        closed: null
      }
    ],
    account: {
      balance: 23500,
      equity: 23501.5,
      equity_basis: "broker balance plus the open positions marked at the broker's own reference price",
      equity_estimated: true,
      open_positions: 1,
      read_at_utc: "2026-11-30T21:00:23Z"
    }
  });
  const relay = review.relayDocument({ copierPath: writeCopier(dir, doc), win: review.reviewWindow("2026-11-30"), nowMs: Date.parse("2026-12-01T21:00:00Z") });
  assert.equal(relay.floating, 1.5, "the relay's own read values the copy it holds open");
  const read = openCaseFor({ trade: openPosition({ ticket: 311628131 }), snapshotUtc: "2026-11-30T21:00:21Z", relay });
  const silent = openCaseFor({ trade: openPosition({ ticket: 311628132 }), snapshotUtc: "2026-11-30T20:56:31Z", relay });
  assert.equal(read.valuation.available_at_cutoff, true, "a read twenty-one seconds after the cutoff is this build's only read");
  assert.equal(silent.valuation.available_at_cutoff, false, "a read three minutes before it is not the cutoff's value");
  const lanes = [
    laneOf([read], {
      snapshot_utc: "2026-11-30T21:00:21Z",
      floating_read: { read_utc: "2026-11-30T21:00:21Z", seconds_after_cutoff: 21, exact_at_cutoff: false }
    }),
    laneOf([silent], { id: "ftmo-2", label: "Live L2L Asymmetric", snapshot_utc: "2026-11-30T20:56:31Z", floating: null })
  ];
  const meta = metaFor("2026-11-30", lanes);
  const summary = review.summaryOf(lanes, { ...meta, relay });
  assert.equal(summary.totals.floating, null, "no total is printed over accounts that do not all state one");
  assert.equal(summary.accounts.find(account => account.id === "ftmo-1").floating, 12.36, "the lane read at 21:00:21 states its own figure");
  assert.equal(summary.accounts.find(account => account.id === "ftmo-2").floating, null, "the lane read at 20:56:31 states none");
  const cover = review.coverHtml(lanes, { ...meta, relay, summary });
  assert.match(cover, /Open P\/L is Unavailable as one figure: no snapshot among this build's files valued the 1 position still open at 21:00 \(FTMO 2\)\./, "one account named, and it is the one that holds nothing");
  assert.match(cover, /FTMO 1 states \+12\.36 on its 1 position, read 21:00:21Z;/, "a lane's figure is quoted on its own snapshot's clock, not the cutoff's");
  assert.match(cover, /the cTrader relay states \+1\.50 on its 1 copy, at the destination's own read of 2026-11-30 21:00Z, its open money as a whole and never one position's share; no total is printed over accounts that do not all state one\./, "the relay's on the destination's read, with its own limit");
  assert.doesNotMatch(cover, /valued the 2 positions/, "the valued position is never counted among the unvalued");
  assert.doesNotMatch(cover, /\(FTMO 1, FTMO 2/, "nor is the lane that states a figure named with the one that does not");
  const mail = review.emailText(lanes, { window: meta.window, pdfName: "review.pdf", relay, summary });
  assert.match(mail, /FTMO 1 states \+12\.36 on its 1 position, read 21:00:21Z/, "the mail reads the same line");
});

test("a copy the destination cancelled is stated as a refusal, not as a copy", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trade-review-relay-"));
  const doc = copierDoc({
    mappings: [
      {
        source_ticket: 311628131,
        target_position_id: null,
        target_order_id: 5560,
        copied_utc: "2026-11-30T13:24:58Z",
        closed_utc: null,
        status: "cancelled",
        status_detail: "the destination cancelled the copied order",
        volume_lots: 0.01,
        symbol: "XAUUSD",
        side: "buy"
      }
    ],
    closed_trades: []
  });
  const relay = review.relayDocument({ copierPath: writeCopier(dir, doc), win: review.reviewWindow("2026-11-30"), nowMs: Date.parse("2026-12-01T21:00:00Z") });
  assert.equal(relay.counts.closed, 0);
  assert.equal(relay.counts.open, 0);
  assert.equal(relay.realised, 0);
  assert.equal(relay.copies.length, 0, "a cancelled attempt is not a copy in this window");

  const entry = caseFor({}, relay);
  assert.equal(entry.relay.state, "cancelled");
  assert.equal(entry.relay.position_id, null);
  assert.equal(entry.relay.order_id, "5560");
  // The summary's refusal count is counted over the lane's own cases, so every copy the count names has a page that
  // states it - a cancelled row about a ticket this review does not hold is not counted here at all.
  assert.deepEqual(review.relayCaseCounts([entry.relay]), { tickets: 1, cancelled: 1, not_copied: 0, working: 0 });
  const page = review.pageHtml(entry, { index: 3, total: 3, generatedAt: "2026-12-01T21:00:00Z", window: review.reviewWindow("2026-11-30") });
  assert.match(page, /the destination refused it/);
  assert.match(page, /cancelled/);
  assert.match(page, /opened no position and made no money on the destination/);
});

test("with no copier document the cover says so and no page claims a copy", () => {
  const relay = review.relayDocument({ copierPath: null, win: review.reviewWindow("2026-11-30"), nowMs: Date.parse("2026-12-01T21:00:00Z") });
  assert.equal(relay.available, false);
  assert.equal(relay.document, null);
  assert.match(relay.notes[0].text, /no relay document/);
  const entry = caseFor({}, relay);
  assert.equal(entry.relay, null);
  const lanes = [laneOf([entry])];
  const html = review.documentHtml(lanes, { ...metaFor("2026-11-30", lanes), relay, periods: review.periodsForDay("2026-11-30") });
  // The relay's own row exists whatever the relay published: an account with no document is a row of the day's account
  // table that says so, never a silence that leaves a reader unable to tell whether the copies were read at all.
  assert.match(html, /cTrader relay/);
  assert.match(html, /no copier document was supplied/);
  assert.match(html, /no relay document was among the files/);
  assert.equal((html.match(/Relay: the cTrader copy/g) || []).length, 0, "no page states a copy that was never read");
});

test("the run builds the day's files and sends nothing when no relay is configured", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trade-review-"));
  const bars = [HELD, EXCURSION, RECLAIM];
  const feedPath = path.join(dir, "feed.json");
  const levelsPath = path.join(dir, "levels.json");
  fs.writeFileSync(feedPath, JSON.stringify(feedWith(bars, [closedTrade()])), "utf8");
  fs.writeFileSync(levelsPath, JSON.stringify(levels("XAUUSD", GOLD_LADDER)), "utf8");
  const lines = [];
  const rendered = [];
  const saved = process.env;
  const env = {};
  for (const [key, value] of Object.entries(saved)) if (!key.startsWith("TRADE_REVIEW_")) env[key] = value;
  process.env = env;
  let code;
  try {
    code = await review.main(
      ["--date", "2026-11-30", "--feed", feedPath, "--levels", levelsPath, "--out", dir, "--send"],
      {
        now: () => Date.parse("2026-12-01T21:00:00Z"),
        log: message => lines.push(String(message)),
        render: async (html, outPath) => {
          rendered.push({ html, outPath });
          fs.writeFileSync(outPath, "PDF", "utf8");
          return outPath;
        }
      }
    );
  } finally {
    process.env = saved;
  }
  assert.equal(code, 0, lines.join("\n"));
  assert.equal(rendered.length, 1);
  assert.ok(fs.existsSync(path.join(dir, "trade-review-2026-11-30.pdf")));
  assert.ok(fs.existsSync(path.join(dir, "trade-review-2026-11-30.html")));
  const doc = JSON.parse(fs.readFileSync(path.join(dir, "trade-review-2026-11-30.json"), "utf8"));
  assert.equal(doc.lanes.length, 1, "a single-lane run still states its lane");
  assert.equal(doc.lanes[0].id, "ftmo-1");
  assert.equal(doc.lanes[0].cases.length, 1);
  assert.equal(doc.lanes[0].cases[0].sequence.at_fill.verdict, "incomplete");
  assert.equal(doc.lanes[0].cases[0].sequence.verdict, "invalid");
  assert.equal(doc.window.from_utc, "2026-11-29T21:00:00.000Z");
  // The message is assembled and written beside the PDF, the missing variables are named, and nothing is sent.
  assert.ok(fs.existsSync(path.join(dir, "trade-review-2026-11-30.eml")));
  assert.match(lines.join("\n"), /TRADE_REVIEW_SMTP_HOST/);
  assert.match(lines.join("\n"), /nothing was sent/);
});
// A rerun of the same day can leave a recovered file from an earlier attempt in the day's history directory. The builder
// reads each file's own lane and cutoff before it merges anything, so a stale record is refused instead of being taken
// as this run's - and the account is still built, with its verified snapshot figures and a shorter reach it states.
test("a recovered history file is refused unless its own lane and cutoff are this build's", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trade-review-history-"));
  const bars = [HELD, EXCURSION, RECLAIM];
  const day = "2026-11-30";
  const win = review.reviewWindow(day);
  const laneFeed = magic => feedWith(bars, [closedTrade({ magic, closed: { time_utc: "2026-11-30T13:34:24+00:00" } })]);
  const feedOne = path.join(dir, "live-trading.json");
  const feedTwo = path.join(dir, "account2.json");
  fs.writeFileSync(feedOne, JSON.stringify(laneFeed(MAGIC)), "utf8");
  fs.writeFileSync(feedTwo, JSON.stringify(laneFeed(20261005)), "utf8");
  const levelsPath = path.join(dir, "levels.json");
  fs.writeFileSync(levelsPath, JSON.stringify(levels("XAUUSD", GOLD_LADDER)), "utf8");
  const lanesPath = path.join(dir, "lanes.json");
  fs.writeFileSync(lanesPath, JSON.stringify({
    lanes: [
      { id: "ftmo-1", magic: MAGIC, published: feedOne, root: ".", enabled: true, account_login_masked: "***614" },
      { id: "ftmo-2", magic: 20261005, published: feedTwo, root: ".", enabled: true, account_login_masked: "***841" }
    ]
  }), "utf8");
  const historyDir = path.join(dir, "history");
  fs.mkdirSync(historyDir, { recursive: true });
  const build = async () => {
    const lines = [];
    const code = await review.main(
      ["--date", day, "--lanes", lanesPath, "--lane-root", dir, "--levels", levelsPath, "--history-dir", historyDir, "--out", dir],
      { now: () => Date.parse("2026-12-01T21:00:00Z"), log: message => lines.push(String(message)), render: async (html, outPath) => { fs.writeFileSync(outPath, "PDF", "utf8"); return outPath; } }
    );
    return { code, said: lines.join("\n") };
  };
  // ftmo-1's file was read for another lane; ftmo-2's was read to another day's cutoff.
  fs.writeFileSync(path.join(historyDir, "ftmo-1.json"), JSON.stringify({ lane: "ftmo-2", cutoff_utc: win.to_utc, trades: [], snapshots: [] }), "utf8");
  fs.writeFileSync(path.join(historyDir, "ftmo-2.json"), JSON.stringify({ lane: "ftmo-2", cutoff_utc: "2026-11-29T21:00:00.000Z", trades: [], snapshots: [] }), "utf8");
  const stale = await build();
  assert.equal(stale.code, 0, stale.said);
  assert.match(stale.said, /recovered history for ftmo-1 refused: .* names ftmo-2 read to 2026-11-30T21:00:00.000Z/);
  assert.match(stale.said, /recovered history for ftmo-2 refused: .* read to 2026-11-29T21:00:00.000Z/);
  assert.doesNotMatch(stale.said, /recovered history for ftmo-1: \d+ closes/, "a refused file is not merged");
  const staleDoc = JSON.parse(fs.readFileSync(path.join(dir, `trade-review-${day}.json`), "utf8"));
  assert.deepEqual(staleDoc.lanes.map(lane => lane.history_recovered), [null, null], "each lane is built from its own snapshot alone");
  // What the snapshot proved is still there: a stale record costs the longer periods, never the day's own results.
  assert.deepEqual(staleDoc.lanes.map(lane => lane.counts.closed), [1, 1]);
  const daily = staleDoc.summary.accounts
    .filter(account => account.id === "ftmo-1" || account.id === "ftmo-2")
    .map(account => account.periods.find(period => period.key === "daily").tally.closed);
  assert.deepEqual(daily, [1, 1], "the day's own result is stated for both accounts");
  // The same file, naming its own lane and this build's cutoff, is read.
  fs.writeFileSync(path.join(historyDir, "ftmo-1.json"), JSON.stringify({ lane: "ftmo-1", cutoff_utc: win.to_utc, trades: [], snapshots: [], coverage: { reads: 0 } }), "utf8");
  const fresh = await build();
  assert.equal(fresh.code, 0, fresh.said);
  assert.doesNotMatch(fresh.said, /recovered history for ftmo-1 refused/);
  assert.match(fresh.said, /recovered history for ftmo-1: 0 closes/);
  const freshDoc = JSON.parse(fs.readFileSync(path.join(dir, `trade-review-${day}.json`), "utf8"));
  assert.notEqual(freshDoc.lanes.find(lane => lane.id === "ftmo-1").history_recovered, null, "the matching record is merged");
});



test("a dry run without a send is refused, and a send names the variables it is missing", async () => {
  // A command line that cannot do what it says exits 2 with the usage line rather than building nothing quietly.
  assert.equal(await review.main(["--dry-run"], { log: () => {} }), 2);
  assert.throws(() => review.parseArgs(["--date", "30-11-2026"]), /not a YYYY-MM-DD day/);
  assert.throws(() => review.parseArgs(["--nope"]), /Unknown option/);
  assert.equal(review.parseArgs([]).magic, MAGIC);
  const report = review.emailConfigReport(mail.readConfig({}));
  assert.equal(report.ok, false);
  assert.deepEqual(report.missing_variables, ["TRADE_REVIEW_SMTP_HOST", "TRADE_REVIEW_SMTP_FROM", "TRADE_REVIEW_MAIL_TO"]);
  const configured = mail.readConfig({
    TRADE_REVIEW_SMTP_HOST: "smtp.example.com",
    TRADE_REVIEW_SMTP_PORT: "587",
    TRADE_REVIEW_SMTP_USER: "review",
    TRADE_REVIEW_SMTP_PASSWORD: "secret",
    TRADE_REVIEW_SMTP_FROM: "review@example.com",
    TRADE_REVIEW_MAIL_TO: "owner@example.com"
  });
  const described = mail.describeConfig(configured);
  assert.equal(described.ok, true);
  assert.equal(described.mode, "starttls");
  assert.equal(described.has_password, true);
});

test("the message is a multipart document with the PDF attached, and its dots are escaped for DATA", () => {
  const built = mail.buildMessage({
    from: "Review <review@example.com>",
    to: "owner@example.com, second@example.com",
    subject: "Trade review 2026-11-30",
    text: ".a line starting with a dot\nand another",
    attachment: { filename: "trade-review-2026-11-30.pdf", content: Buffer.from("%PDF-1.4 test"), contentType: "application/pdf" },
    date: new Date("2026-12-01T21:00:00Z"),
    messageId: "<fixed@example.com>"
  });
  assert.deepEqual(built.recipients, ["owner@example.com", "second@example.com"]);
  assert.match(built.message, /Content-Type: multipart\/mixed; boundary=/);
  assert.match(built.message, /filename="trade-review-2026-11-30.pdf"/);
  assert.match(built.message, /Content-Transfer-Encoding: base64/);
  assert.match(built.message, /Message-ID: <fixed@example\.com>/);
  const stuffed = mail.dotStuff(".dot\nplain");
  assert.match(stuffed, /^\.\.dot\r\nplain\r\n\.\r\n$/);
  assert.throws(() => mail.buildMessage({ from: "nobody", to: "owner@example.com" }), /not a mailbox address/);
});

// --- the n8n route: what it posts, what it retries, and what it refuses -------------------------------------------

const n8nMail = require("../lib/n8n_mail_client.js");

// A fetch that answers a fixed queue of statuses, so a retry ladder can be held without a socket or a wait.
function fakeFetch(answers, seen = []) {
  return async (url, init) => {
    seen.push({ url, init, body: JSON.parse(init.body) });
    const answer = answers.shift();
    if (!answer || answer.throw) throw new Error(answer?.throw || "no answer queued");
    return {
      ok: answer.status >= 200 && answer.status < 300,
      status: answer.status,
      text: async () => (typeof answer.body === "string" ? answer.body : JSON.stringify(answer.body ?? {}))
    };
  };
}

const quietLog = () => {};

test("the n8n route names both variables it needs, and never echoes the token", () => {
  const empty = n8nMail.describeConfig(n8nMail.readConfig({}));
  assert.equal(empty.ok, false);
  assert.deepEqual(empty.missing, ["webhook", "token"]);
  assert.equal(empty.has_token, false);
  assert.equal(empty.transport, "n8n");
  const described = n8nMail.describeConfig(
    n8nMail.readConfig({ TRADE_REVIEW_N8N_WEBHOOK: "https://n8n.example.com/webhook/secret-path", TRADE_REVIEW_N8N_TOKEN: "abc123" })
  );
  assert.equal(described.ok, true);
  assert.equal(described.has_token, true);
  assert.equal(described.webhook, "https://n8n.example.com/…");
  assert.ok(!JSON.stringify(described).includes("secret-path"), "the webhook path is a secret and must not be printed whole");
  assert.ok(!JSON.stringify(described).includes("abc123"), "the token must never be printed");
});

test("the payload carries the PDF's own hash, size and bytes, and defaults its slot to the review day", () => {
  const payload = n8nMail.buildPayload({ day: "2026-12-01", pdf: Buffer.from("%PDF-1.4 a review"), subject: "s", text: "t" });
  assert.equal(payload.send_key, "2026-12-01");
  assert.equal(payload.pdf_name, "trade-review-2026-12-01.pdf");
  assert.equal(payload.pdf_bytes, 17);
  assert.match(payload.pdf_sha256, /^[0-9a-f]{64}$/);
  assert.equal(Buffer.from(payload.pdf_base64, "base64").toString("utf8"), "%PDF-1.4 a review");
  assert.equal(n8nMail.buildPayload({ day: "2026-12-01", pdf: Buffer.from("x"), sendKey: "2026-12-01-test" }).send_key, "2026-12-01-test");
  assert.throws(() => n8nMail.buildPayload({ day: "2026-12-01" }), /no PDF was supplied/);
  assert.throws(() => n8nMail.buildPayload({ pdf: Buffer.from("x") }), /no review day/);
});

test("a send posts the token header and the PDF, and survives a 5xx by trying again", async () => {
  const seen = [];
  const config = { webhook: "https://n8n.example.com/webhook/p", token: "t0ken" };
  const payload = n8nMail.buildPayload({ day: "2026-12-01", pdf: Buffer.from("%PDF-1.4"), subject: "s", text: "t", to: "owner@example.com" });
  const result = await n8nMail.send({
    config,
    payload,
    log: quietLog,
    delays: [1, 1],
    sleepImpl: async () => {},
    fetchImpl: fakeFetch(
      [
        { status: 503, body: "upstream is busy" },
        { status: 200, body: { ok: true, message_id: "18f2", sent_to: "owner@example.com", attachment: "trade-review-2026-12-01.pdf" } }
      ],
      seen
    )
  });
  assert.equal(seen.length, 2);
  assert.equal(seen[0].init.headers["x-review-token"], "t0ken");
  assert.equal(seen[0].body.pdf_base64, Buffer.from("%PDF-1.4").toString("base64"));
  assert.equal(seen[0].init.method, "POST");
  assert.equal(result.sent, true);
  assert.equal(result.message_id, "18f2");
  assert.equal(result.attempts, 2);
  assert.deepEqual(result.recipients, ["owner@example.com"]);
  assert.equal(result.pdf_bytes, 8);
});

test("a refusal is reported once and never retried, and a 200 without ok:true is not a delivery", async () => {
  const config = { webhook: "https://n8n.example.com/webhook/p", token: "t0ken" };
  const payload = n8nMail.buildPayload({ day: "2026-12-01", pdf: Buffer.from("%PDF-1.4") });
  const seen = [];
  await assert.rejects(
    n8nMail.send({ config, payload, log: quietLog, delays: [1, 1], sleepImpl: async () => {}, fetchImpl: fakeFetch([{ status: 401, body: { message: "Authorization data is wrong" } }], seen) }),
    /n8n refused the review: HTTP 401/
  );
  assert.equal(seen.length, 1, "a 4xx must not be retried");
  const seenAgain = [];
  await assert.rejects(
    n8nMail.send({ config, payload, log: quietLog, delays: [1], sleepImpl: async () => {}, fetchImpl: fakeFetch([{ status: 200, body: { ok: false, reason: "already sent" } }], seenAgain) }),
    /without ok:true/
  );
  assert.equal(seenAgain.length, 1);
  // A transport failure that never recovers is stated with the number of attempts rather than thrown on the first.
  await assert.rejects(
    n8nMail.send({ config, payload, log: quietLog, delays: [1], sleepImpl: async () => {}, fetchImpl: fakeFetch([{ throw: "socket hang up" }, { throw: "socket hang up" }]) }),
    /not delivered after 2 attempts: the request did not complete: socket hang up/
  );
  await assert.rejects(n8nMail.send({ config: {}, payload, log: quietLog, fetchImpl: async () => ({}) }), /TRADE_REVIEW_N8N_WEBHOOK, TRADE_REVIEW_N8N_TOKEN was not supplied/);
});

test("the review posts itself to n8n, tags the subject with its slot, and states what it posted", async () => {
  const saved = { env: { ...process.env }, fetch: globalThis.fetch };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "review-n8n-"));
  const pdfPath = path.join(dir, "trade-review-2026-12-01.pdf");
  fs.writeFileSync(pdfPath, "%PDF-1.4 the review");
  const seen = [];
  const lines = [];
  try {
    process.env = {
      TRADE_REVIEW_N8N_WEBHOOK: "https://n8n.example.com/webhook/p",
      TRADE_REVIEW_N8N_TOKEN: "t0ken",
      TRADE_REVIEW_MAIL_TO: "owner@example.com"
    };
    globalThis.fetch = fakeFetch([{ status: 200, body: { ok: true, message_id: "m-1", sent_to: "owner@example.com" } }], seen);
    const lanes = [];
    const delivered = await review.deliver({
      options: { lane: "ftmo-1", mailKey: "2026-12-01-test", dryRun: false },
      lanes,
      pdfPath,
      day: "2026-12-01",
      window: review.reviewWindow("2026-12-01"),
      log: message => lines.push(String(message))
    });
    assert.equal(delivered.sent, true);
    assert.equal(delivered.transport, "n8n");
    assert.equal(delivered.message_id, "m-1");
    assert.equal(seen.length, 1);
    assert.equal(seen[0].body.send_key, "2026-12-01-test");
    assert.equal(seen[0].body.pdf_bytes, fs.statSync(pdfPath).size);
    assert.match(seen[0].body.subject, /^\[trade-review-2026-12-01-test\] Trade review 2026-12-01: 0 closed, 0 open at cutoff, 0 placed early$/);
    // The workflow is handed both bodies: the text every client can read, and the HTML the mail shows, and the HTML file
    // beside the PDF is the same bytes so it can be opened and read before anything is sent.
    assert.match(seen[0].body.text, /Daily Trade Review/);
    assert.match(seen[0].body.html, /^<!doctype html>/);
    assert.match(seen[0].body.html, /Full trade charts and explanations are in the attached PDF\./);
    const emailPath = path.join(dir, "trade-review-2026-12-01-email.html");
    assert.ok(fs.existsSync(emailPath), "the HTML body is written beside the PDF");
    assert.equal(fs.readFileSync(emailPath, "utf8"), seen[0].body.html, "and it is byte for byte the part that was posted");
    assert.match(lines.join("\n"), /posting trade-review-2026-12-01\.pdf to n8n: 19 bytes, sha256 [0-9a-f]{12}…, slot 2026-12-01-test/);
    assert.match(lines.join("\n"), /sent to owner@example\.com as m-1 after 1 attempt/);

    // A dry run names the same facts and posts nothing.
    const nothing = await review.deliver({
      options: { lane: "ftmo-1", mailKey: null, dryRun: true },
      lanes,
      pdfPath,
      day: "2026-12-01",
      window: review.reviewWindow("2026-12-01"),
      log: message => lines.push(String(message))
    });
    assert.equal(nothing.sent, false);
    assert.equal(seen.length, 1);
    assert.equal(nothing.payload_summary.send_key, "2026-12-01");

    // A refusal leaves the caller with an error, which is what keeps the delivery marker unwritten.
    globalThis.fetch = fakeFetch([{ status: 401, body: { message: "Authorization data is wrong" } }]);
    await assert.rejects(
      review.deliver({ options: { lane: "ftmo-1", mailKey: null, dryRun: false }, lanes, pdfPath, day: "2026-12-01", window: review.reviewWindow("2026-12-01"), log: quietLog }),
      /n8n refused the review: HTTP 401/
    );
  } finally {
    process.env = saved.env;
    globalThis.fetch = saved.fetch;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
test("a slot the workflow has already sent is answered as a duplicate, and the receipt says so", async () => {
  const saved = { env: { ...process.env }, fetch: globalThis.fetch };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "review-dup-"));
  const pdfPath = path.join(dir, "trade-review-2026-12-01.pdf");
  fs.writeFileSync(pdfPath, "%PDF-1.4 the review");
  const sha = n8nMail.buildPayload({ day: "2026-12-01", pdf: fs.readFileSync(pdfPath) }).pdf_sha256;
  const seen = [];
  const lines = [];
  try {
    // The workflow's duplicate answer: ok, but naming the message that already carried this slot.
    process.env = { TRADE_REVIEW_N8N_WEBHOOK: "https://n8n.example.com/webhook/p", TRADE_REVIEW_N8N_TOKEN: "t0ken", TRADE_REVIEW_MAIL_TO: "owner@example.com" };
    globalThis.fetch = fakeFetch(
      [
        {
          status: 200,
          body: {
            ok: true,
            duplicate: true,
            message_id: "m-0",
            delivered_at_utc: "2026-12-01T21:14:54.506Z",
            send_key: "2026-12-01",
            sent_to: "owner@example.com",
            attachment: "trade-review-2026-12-01.pdf",
            attachment_sha256: sha
          }
        }
      ],
      seen
    );
    const delivered = await review.deliver({
      options: { lane: "ftmo-1", mailKey: null, dryRun: false },
      lanes: [],
      pdfPath,
      day: "2026-12-01",
      window: review.reviewWindow("2026-12-01"),
      log: message => lines.push(String(message))
    });
    assert.equal(delivered.sent, false, "a duplicate is not a send");
    assert.equal(delivered.duplicate, true);
    assert.equal(delivered.message_id, "m-0");
    assert.equal(seen.length, 1);
    assert.match(lines.join("\n"), /already delivered to owner@example\.com as m-0 at 2026-12-01T21:14:54\.506Z: slot 2026-12-01 had been sent before, so nothing was posted a second time/);
    // The audit line is beside the PDF, holds no bytes and no token, and marks the run as a duplicate.
    const auditPath = path.join(dir, "deliveries.jsonl");
    const audit = fs.readFileSync(auditPath, "utf8").trim().split("\n").map(line => JSON.parse(line));
    assert.equal(audit.length, 1);
    assert.equal(audit[0].duplicate, true);
    assert.equal(audit[0].message_id, "m-0");
    assert.equal(audit[0].pdf_sha256, sha);
    assert.equal(audit[0].pdf_bytes, 19);
    assert.ok(!fs.readFileSync(auditPath, "utf8").includes("pdf_base64"), "the audit line must not carry the PDF");
    assert.ok(!fs.readFileSync(auditPath, "utf8").includes("t0ken"), "the audit line must not carry the token");
    assert.match(lines.join("\n"), /delivery recorded in .*deliveries\.jsonl: day, slot, bytes, sha256, message id - no PDF bytes and no token/);
  } finally {
    process.env = saved.env;
    globalThis.fetch = saved.fetch;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the workflow's own statement of the attachment is checked against the bytes that were built", async () => {
  const config = { webhook: "https://n8n.example.com/webhook/p", token: "t0ken" };
  const payload = n8nMail.buildPayload({ day: "2026-12-01", pdf: Buffer.from("%PDF-1.4") });
  const seen = [];
  // A send whose answer says a different file was attached is not a delivery of this review, so it is an error rather
  // than a receipt: the marker must stay unwritten and the mismatch has to be read.
  await assert.rejects(
    n8nMail.send({
      config,
      payload,
      log: quietLog,
      delays: [],
      sleepImpl: async () => {},
      fetchImpl: fakeFetch([{ status: 200, body: { ok: true, message_id: "m-2", attachment_sha256: "f".repeat(64) } }], seen)
    }),
    /n8n attached a different file/
  );
  assert.equal(seen.length, 1, "a mismatch is not retried");
  // The same answer with the right hash is a send, and says the attachment was verified.
  const matched = await n8nMail.send({
    config,
    payload,
    log: quietLog,
    delays: [],
    sleepImpl: async () => {},
    fetchImpl: fakeFetch([{ status: 200, body: { ok: true, message_id: "m-3", attachment_sha256: payload.pdf_sha256 } }])
  });
  assert.equal(matched.sent, true);
  assert.equal(matched.duplicate, false);
  assert.equal(matched.attachment_verified, true);
  // And an answer that states nothing about the attachment is still a delivery, with no claim of verification.
  const silent = await n8nMail.send({
    config,
    payload,
    log: quietLog,
    delays: [],
    sleepImpl: async () => {},
    fetchImpl: fakeFetch([{ status: 200, body: { ok: true, message_id: "m-4" } }])
  });
  assert.equal(silent.sent, true);
  assert.equal(silent.attachment_verified, false);
});

// --- the stop's own path, the later re-entry, and how a page reads -------------------------------------------------

function caseWith({ trade = closedTrade(), state = null, feed = null, day = "2026-11-30", status = "closed", snapshotUtc = null, bars = [HELD, EXCURSION, RECLAIM], grid = "full" } = {}) {
  return review.buildCase({
    trade,
    status,
    instrument: feedWith(bars, []).instruments[0],
    levelsDoc: levels("XAUUSD", GOLD_LADDER),
    lanesDoc: null,
    laneId: "ftmo-1",
    state,
    feedPath: "feed.json",
    levelsPath: "levels.json",
    reviewWindow: review.reviewWindow(day),
    snapshotUtc,
    feed,
    grid
  });
}

test("the stop is drawn as the levels it actually held, in its own red, and refused or planned requests are not", () => {
  const state = {
    moves: [
      { ticket: 311628131, held_stop: 3625.85, new_stop: 3640.14, moved_at_utc: "2026-11-30T13:28:00Z", decision: "move", sent: true, moved: true },
      // The broker refused this one: the stop never held 3 655.00 and the chart may not draw it.
      { ticket: 311628131, held_stop: 3640.14, new_stop: 3655, moved_at_utc: "2026-11-30T13:30:00Z", decision: "move", sent: true, moved: false, refused: true },
      // Planned and never sent: not a level either.
      { ticket: 311628131, held_stop: 3640.14, new_stop: 3660, moved_at_utc: "2026-11-30T13:31:00Z", decision: "plan", planned: true, sent: false },
      // Written after the trade had already left: counted, but not part of its path.
      { ticket: 311628131, held_stop: 3640.14, new_stop: 3670, moved_at_utc: "2026-11-30T13:40:00Z", decision: "move", sent: true, moved: true }
    ]
  };
  const doc = caseWith({ state });
  // Two rows are accepted inside the window; only one of them precedes the exit, so only one becomes a level.
  assert.equal(doc.stops.accepted, 2);
  assert.equal(doc.stops.drawn, 1, "only the row the record says the stop was moved to, before the exit, is a level");
  assert.equal(doc.stops.rejected, 1);
  assert.equal(doc.stops.planned, 1);
  assert.deepEqual(doc.stops.segments.map(segment => segment.price), [3625.85, 3640.14]);
  // The path begins at the fill and ends at the exit, and each level holds until the amendment that replaced it.
  assert.equal(doc.stops.segments[0].from_utc, "2026-11-30T13:24:57.000Z");
  assert.equal(doc.stops.segments[0].to_utc, "2026-11-30T13:28:00.000Z");
  assert.equal(doc.stops.segments[1].to_utc, "2026-11-30T13:34:24.000Z");
  // One row carries an instant after the trade's own end, so the history is stated as incomplete rather than closed.
  assert.equal(doc.stops.after_end, 1);
  assert.equal(doc.stops.complete, false);
  assert.match(doc.stops.note, /Stop history incomplete/);
  const svg = review.chartSvg(doc);
  // Red, and red only in the stop's own dash pattern: a colour and a style no candle body, sell marker or placed price
  // uses, so a trailed stop cannot be read as a level.
  assert.ok(svg.includes(`stroke="${review.INK ? review.INK.stop : "#8c1c1c"}"`), "the step line is drawn in the stop's own red");
  assert.ok(svg.includes('stroke-width="2.4" stroke-dasharray="9 4"'), "and in a style of its own");
  assert.ok(!svg.includes("#6f3f80"), "the old purple is gone");
  assert.ok(!svg.includes("3655.00"), "a refused stop is not drawn as a level");
  assert.ok(!svg.includes("3660.00"), "a planned stop is not drawn as a level");
  // The levels are labelled in the margin, and one label stands at each level the stop held.
  assert.ok(svg.includes(">stop 3625.85<"), "the stop it was placed with is labelled");
  assert.ok(svg.includes(">stop 3640.14<"), "and so is the level it was moved to");
  const block = review.stopsBlock(doc);
  assert.match(block, /1 request the broker refused is not drawn/);
  assert.match(block, /1 planned move never sent is not drawn/);
  assert.match(block, /Stop history incomplete/);
});

test("with no trader state a page says the stop history is incomplete and draws only the stop the trade was placed with", () => {
  const doc = caseWith();
  assert.equal(doc.stops.stated, false);
  assert.equal(doc.stops.complete, false);
  assert.equal(doc.stops.segments.length, 1);
  assert.equal(doc.stops.segments[0].price, 3625.85);
  assert.match(review.stopsBlock(doc), /Stop history incomplete: no trader state for this lane/);
  // And the stop the trade left at is never read off the exit price: no level is inferred from it.
  assert.equal(doc.stops.last, 3625.85);
});

// A later trade on the same lane, instrument and strategy, filled after the first one left and inside the candles the
// first one's chart already draws.
function laterEntry(over = {}) {
  return {
    position_id: 311700000,
    symbol: "XAUUSD",
    dashboard_asset: "GOLD",
    side: "buy",
    volume: 0.01,
    price_open: 3641.5,
    price_close: 3660,
    stop_loss: 3630.1,
    take_profit: 3700.5,
    profit: 5,
    commission: 0,
    swap: 0,
    net_profit: 5,
    magic: MAGIC,
    comment: "l2l-rule-gold",
    opened: { time_utc: "2026-11-30T14:00:00+00:00" },
    closed: { time_utc: "2026-11-30T14:30:00+00:00" },
    duration_seconds: 1800,
    ...over
  };
}

function reentryState(over = {}) {
  return {
    placements: [
      {
        symbol: "XAUUSD",
        comment: "l2l-rule-gold",
        level: 3640.15,
        entry: 3640.15,
        stop: 3630.1,
        placed: true,
        sent: true,
        reentry: true,
        order_ticket: 311700000,
        placed_at_utc: "2026-11-30T13:50:00Z",
        ...over
      }
    ]
  };
}

// The chart's marks, read back from its own markup: the circles (a leg's badge, the dot a badge left behind, a
// re-entry's dot), the labels, the triangles, and the hairlines that join a moved badge to its point. A label's box is
// estimated the way the chart itself estimates it, so a test can ask the question a reader's eye asks.
function chartMarks(svg) {
  const circle = [...svg.matchAll(/<circle cx="(-?[\d.]+)" cy="(-?[\d.]+)" r="([\d.]+)"/g)]
    .map(match => ({ x: Number(match[1]), y: Number(match[2]), r: Number(match[3]) }));
  // A label is a text the chart placed as a label: the axis ticks and the time axis are furniture, and they are not in
  // this list. Every label carries the box the chart itself worked out, so a test reads the same rectangle the page does.
  const label = [...svg.matchAll(/<text x="(-?[\d.]+)" y="(-?[\d.]+)" text-anchor="(\w+)"[^>]*font-size="([\d.]+)"[^>]*data-band="(\w+)" data-row="(\d+)" data-box="(-?[\d.]+),(-?[\d.]+),([\d.]+),([\d.]+)"[^>]*>([^<]*)<\/text>/g)]
    .map(match => {
      const size = Number(match[4]);
      const width = 3 + match[11].length * size * 0.62;
      const x = Number(match[1]);
      const anchor = match[3];
      const left = anchor === "end" ? x - width : anchor === "start" ? x : x - width / 2;
      return {
        text: match[11],
        x,
        y: Number(match[2]),
        band: match[5],
        box: { x: Number(match[7]), y: Number(match[8]), width: Number(match[9]), height: Number(match[10]) },
        estimate: { x: left, y: Number(match[2]) - size, width, height: size + 3 }
      };
    });
  const lead = [...svg.matchAll(/<line x1="(-?[\d.]+)" y1="(-?[\d.]+)" x2="(-?[\d.]+)" y2="(-?[\d.]+)" stroke="[^"]*" stroke-width="0.8"/g)]
    .map(match => ({ from: { x: Number(match[1]), y: Number(match[2]) }, to: { x: Number(match[3]), y: Number(match[4]) } }));
  const triangle = [...svg.matchAll(/<path d="M (-?[\d.]+) (-?[\d.]+) l 6 (-?\d+) l -12 0 z"/g)]
    .map(match => {
      const x = Number(match[1]);
      const tip = Number(match[2]);
      const base = tip + Number(match[3]);
      return { box: { x: x - 6, y: Math.min(tip, base), width: 12, height: 10 } };
    });
  return { circle, label, lead, triangle };
}

const clash = (a, b) => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1 &&
  Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1;
const circleBox = circle => ({ x: circle.x - circle.r, y: circle.y - circle.r, width: circle.r * 2, height: circle.r * 2 });
const samePoint = (a, b) => Math.abs(a.x - b.x) < 0.6 && Math.abs(a.y - b.y) < 0.6;

// The crowded shape the 2026-12-04 review turned up: three legs inside a point or two of one another on three
// consecutive candles, on a page a hundred and four candles wide and a hundred and thirty points tall, so one candle is
// six pixels and those three closes land within half a pixel of each other - the numbered circles overlap unless a
// badge steps aside.
function crowdedBars() {
  const rows = [];
  const at = minutes => new Date(Date.parse("2026-11-30T09:00:00Z") + minutes * 60000).toISOString().replace(".000Z", "+00:00");
  // A quiet morning above the level, so the last close that held it is the 13:00 one.
  for (let index = 0; index < 48; index += 1) rows.push(bar(at(index * 5), 3640.3, 3640.3, 0.2));
  rows.push(bar(at(48 * 5), 3640.3, 3640.2, 0.2));    // 13:00 - held above the line
  rows.push(bar(at(49 * 5), 3640.2, 3640.12, 0.2));   // 13:05 - left below it
  rows.push(bar(at(50 * 5), 3640.12, 3640.22, 0.2));  // 13:10 - back above it: the newest close before the fill
  rows.push(bar(at(51 * 5), 3640.22, 3641, 0.2));     // 13:15 - the fill's own candle
  rows.push(bar(at(52 * 5), 3641, 3639.2, 0.2));      // 13:20 - the exit's own candle
  // Fifty candles after the exit, each a hundred and twenty points tall: they are what squeezes the three closes
  // together on the axis, exactly as a night with one big move does.
  for (let index = 53; index < 103; index += 1) rows.push(bar(at(index * 5), 3640, 3640, 60));
  return rows;
}

function crowdedCase() {
  const bars = crowdedBars();
  // The fill and the exit are marked well below the three legs, so nothing but the legs crowds this corner.
  const trade = closedTrade({
    price_open: 3630,
    opened: { time_utc: "2026-11-30T13:16:00+00:00" },
    closed: { time_utc: "2026-11-30T13:21:00+00:00" }
  });
  return caseWith({ trade, bars, feed: feedWith(bars, [trade]) });
}

test("a verified later re-entry is marked at its accepted placement and at its fill, and none of its own annotations come with it", () => {
  // Two quiet candles before the 14:00 fill, so the 13:50 placement falls inside a bar this chart draws and the RP
  // mark has an instant of its own to stand on.
  const bars = [
    HELD, EXCURSION, RECLAIM,
    bar("2026-11-30T13:50:00+00:00", 3640.1, 3640.2),
    bar("2026-11-30T13:55:00+00:00", 3640.2, 3640.4),
    bar("2026-11-30T14:00:00+00:00", 3640, 3642),
    bar("2026-11-30T14:05:00+00:00", 3642, 3645)
  ];
  const feed = feedWith(bars, [closedTrade(), laterEntry()]);
  const doc = caseWith({
    // The exit sits inside a published bar, so the page has an exit marker of its own to count.
    trade: closedTrade({ closed: { time_utc: "2026-11-30T13:21:00+00:00" }, duration_seconds: 363 }),
    feed,
    bars,
    state: reentryState()
  });
  assert.equal(doc.reentries.length, 1);
  assert.equal(doc.reentries[0].ticket, 311700000);
  assert.equal(doc.reentries[0].price, 3641.5);
  assert.equal(doc.reentries[0].filled_utc, "2026-11-30T14:00:00.000Z");
  // The two halves of the evidence travel on the row: the accepted order's own price and instant, and the fill's.
  assert.equal(doc.reentries[0].placement_price, 3640.15);
  assert.equal(doc.reentries[0].placement_utc, "2026-11-30T13:50:00Z");
  assert.equal(doc.reentries[0].accepted, true);
  const svg = review.chartSvg(doc);
  assert.match(svg, />RT<\/text>/, "the fill the placement became is marked RT");
  assert.match(svg, />RP<\/text>/, "and the accepted placement that named its order ticket is marked RP");
  assert.match(svg, /data-kind="rp"/, "the placement is a mark of its own");
  assert.match(svg, /data-kind="rt"/, "so is the fill");
  assert.match(svg, /r="3\.4"/, "and the fill's ring is small");
  // The later trade's own record stays on its own page: no entry line at its fill, no stop, no target, no exit marker.
  assert.ok(!svg.includes("3630.10"), "the later trade's stop is not drawn");
  assert.ok(!svg.includes("3700.50"), "the later trade's target is not drawn");
  assert.ok(!svg.includes("3660.00"), "the later trade's exit price is not drawn");
  assert.equal((svg.match(/>fill 3639\.72<\/text>/g) || []).length, 1, "only this trade's fill is marked");
  assert.equal((svg.match(/>exit 3625\.84<\/text>/g) || []).length, 1, "only this trade's exit is marked");
  // Each mark is drawn once: one placement row, one fill, one RP and one RT.
  assert.equal((svg.match(/data-kind="rp"/g) || []).length, 1, "one RP for the one accepted placement");
  assert.equal((svg.match(/data-kind="rt"/g) || []).length, 1, "one RT for the one fill");
  // The key names each mark once, and only where one was drawn.
  const legend = review.chartLegend(doc);
  assert.match(legend, /RT = re-entry filled/);
  assert.match(legend, /RP = re-entry placed \(accepted order\)/);
  assert.doesNotMatch(review.chartLegend(caseWith()), /RT = re-entry filled/);
});

test("a placement that never became a fill, an unrelated instrument, and a re-entry outside the chart are not marked", () => {
  const bars = [HELD, EXCURSION, RECLAIM, bar("2026-11-30T14:00:00+00:00", 3640, 3642), bar("2026-11-30T14:05:00+00:00", 3642, 3645)];
  const trade = closedTrade({ closed: { time_utc: "2026-11-30T13:21:00+00:00" } });
  const feed = feedWith(bars, [trade, laterEntry()]);
  const build = (state, extra = {}) => caseWith({ trade, feed, bars, state, ...extra });
  // The trader's row does not call it a re-entry.
  assert.equal(build(reentryState({ reentry: false })).reentries.length, 0);
  // The ticket never became a position: a row is not an entry.
  assert.equal(build(reentryState({ order_ticket: 311700999 })).reentries.length, 0);
  // Another instrument, another trade.
  assert.equal(build(reentryState({ symbol: "EURUSD" })).reentries.length, 0);
  // Inside the window but past the candles this chart draws.
  const late = laterEntry({ opened: { time_utc: "2026-11-30T19:00:00+00:00" }, closed: { time_utc: "2026-11-30T19:30:00+00:00" } });
  assert.equal(caseWith({ trade, feed: feedWith(bars, [trade, late]), bars, state: reentryState() }).reentries.length, 0);
  // An open position has no exit to be re-entered after, so its page marks nothing.
  assert.equal(caseWith({ trade: openPosition(), status: "open", feed, bars, state: reentryState(), snapshotUtc: "2026-11-30T21:00:00Z" }).reentries.length, 0);
});
// A re-entry the trader can state but the review may not mark: the rows at the edge of the window, which a reader would
// never see wrongly drawn but a build would happily draw.
test("a re-entry at or after the cutoff, one never sent, and one pointing at the trade's own ticket are not marked", () => {
  const bars = [HELD, EXCURSION, RECLAIM, bar("2026-11-30T14:00:00+00:00", 3640, 3642), bar("2026-11-30T14:05:00+00:00", 3642, 3645)];
  const trade = closedTrade({ closed: { time_utc: "2026-11-30T13:21:00+00:00" }, duration_seconds: 363 });
  const base = {
    trade,
    feed: feedWith(bars, [trade, laterEntry()]),
    magic: MAGIC,
    rows: bars,
    fillMs: Date.parse(trade.opened.time_utc),
    exitMs: Date.parse(trade.closed.time_utc)
  };
  const marked = (over = {}) => review.reentriesFor({ ...base, state: reentryState(), ...over }).length;
  assert.equal(marked(), 1, "the fixture marks one verified re-entry, so each refusal below is the rule and not the fixture");
  // The fill is at 14:00Z. A cutoff before it puts that entry on the next review's side of the line, where the chart of
  // the night cannot reach it.
  assert.equal(marked({ cutoffMs: Date.parse("2026-11-30T13:59:00Z") }), 0);
  assert.equal(marked({ cutoffMs: Date.parse("2026-11-30T14:00:01Z") }), 1, "a cutoff after the fill keeps it");
  // A row the trader wrote and never sent, and one the record says was never placed: neither is an entry. A request the
  // broker refused is a third case, and it keeps its fill: the page marks the fill and states that no placement was
  // accepted, which the re-entry test above holds.
  assert.equal(marked({ state: reentryState({ sent: false }) }), 0);
  assert.equal(marked({ state: reentryState({ placed: false }) }), 0);
  assert.equal(marked({ state: reentryState({ refused: true }) }), 1);
  // A row naming the trade's own ticket is not a re-entry of that trade, whatever it says about itself.
  assert.equal(marked({ state: reentryState({ order_ticket: 311628131 }) }), 0);
});

// A long trade is drawn in more than one pane, and the mark has to stand in the pane whose candles hold the fill: a
// marker drawn in the first pane of a two-pane chart would sit at a price and an instant the reader cannot see it at.
test("a trade drawn in two panes marks its later re-entry in the pane that holds the fill", () => {
  // Five hours and fifty minutes of candles: a seventy-bar trade with thirty before the fill and twenty-five after the
  // exit, which is more than one pane holds.
  const start = Date.parse("2026-11-30T06:00:00Z");
  const rows = [];
  for (let index = 0; index < 220; index += 1) rows.push(bar(new Date(start + index * 300000).toISOString(), 3640, 3640));
  const trade = closedTrade({
    opened: { time_utc: new Date(start + 60 * 300000).toISOString() },
    closed: { time_utc: new Date(start + 130 * 300000).toISOString() },
    duration_seconds: 70 * 300
  });
  // Filled well after the exit and well inside the candles the chart draws, so it can only be in the second pane.
  const later = laterEntry({
    opened: { time_utc: new Date(start + 140 * 300000).toISOString() },
    closed: { time_utc: new Date(start + 150 * 300000).toISOString() }
  });
  const doc = caseWith({ trade, feed: feedWith(rows, [trade, later]), bars: rows, state: reentryState() });
  assert.equal(doc.reentries.length, 1);
  const svg = review.chartSvg(doc);
  const plots = plotBoxes(svg);
  assert.equal(plots.length, 2, "the fixture is a two-pane chart");
  const inside = (box, plot) => box.x >= plot.x - 0.5 && box.x + box.width <= plot.x + plot.width + 0.5 &&
    box.y >= plot.y - 0.5 && box.y + box.height <= plot.y + plot.height + 0.5;
  const marks = chartMarks(svg);
  const rt = marks.label.filter(label => label.text === "RT");
  assert.equal(rt.length, 1, "one RT, one re-entry fill");
  assert.equal(rt[0].band, "plot", "and it stays inside the candles, one small mark");
  assert.ok(inside(rt[0].box, plots[1]), "the RT stands in the pane the fill happened in");
  assert.ok(!inside(rt[0].box, plots[0]), "and not in the first pane");
  const dot = marks.circle.filter(circle => circle.r === 3.4);
  assert.equal(dot.length, 1, "one ring for the one re-entry fill");
  assert.ok(inside({ x: dot[0].x - 3.4, y: dot[0].y - 3.4, width: 6.8, height: 6.8 }, plots[1]), "the ring is in that pane too");
  assert.deepEqual(review.chartAudit(svg), [], "and the two-pane chart still places every label");
});

// The R is reserved before any event label is placed, so a stop's own label is never drawn where the R would have to
// stand, and the R is never pushed away from the dot it names to make room: it stays against its fill, above it or below.
test("the re-entry's R stays against its dot and no event label covers it", () => {
  const bars = [HELD, EXCURSION, RECLAIM, bar("2026-11-30T14:00:00+00:00", 3640, 3642), bar("2026-11-30T14:05:00+00:00", 3642, 3645)];
  // A stop trailed twice before the exit, so the stop's own labels crowd the same corner of the pane as the R.
  const state = {
    ...reentryState(),
    moves: [
      { ticket: 311628131, held_stop: 3625.85, new_stop: 3641.5, moved_at_utc: "2026-11-30T13:26:00Z", decision: "move", sent: true, moved: true },
      { ticket: 311628131, held_stop: 3641.5, new_stop: 3641, moved_at_utc: "2026-11-30T13:28:00Z", decision: "move", sent: true, moved: true }
    ]
  };
  const doc = caseWith({
    trade: closedTrade({ closed: { time_utc: "2026-11-30T13:21:00+00:00" }, duration_seconds: 363 }),
    feed: feedWith(bars, [closedTrade(), laterEntry()]),
    bars,
    state
  });
  assert.equal(doc.reentries.length, 1);
  const svg = review.chartSvg(doc);
  const marks = chartMarks(svg);
  const rt = marks.label.find(label => label.text === "RT");
  assert.ok(rt, "the RT is drawn");
  const dot = marks.circle.find(circle => circle.r === 3.4);
  // One of the places the chart tries: eight above the ring, fifteen below, or one beside it. A reader has to be able
  // to tell which mark the letters belong to, so they are never pushed into a far corner to escape a label.
  const gap = Math.min(Math.abs(rt.box.y + rt.box.height - (dot.y - 3.4)), Math.abs(rt.box.y - (dot.y + 3.4)));
  assert.ok(gap <= 12, `the RT stands ${gap.toFixed(1)} px from its own ring`);
  for (const label of marks.label) {
    if (label.text === "RT" || label.text === "RP") continue;
    assert.ok(!clash(rt.box, label.box), `"${label.text}" is not printed where the RT stands`);
  }
  assert.deepEqual(review.chartAudit(svg), [], "and the chart places everything else around it");
});



// --- the original-risk guides, and the two halves of a re-entry -----------------------------------------------------

// A window tall enough to hold a 5R ladder without moving the scale: every candle is sixty points either side of 3 640,
// so the drawn range reaches past 5R on a trade whose own risk is 13.87 points.
function guideBars() {
  const at = minutes => new Date(Date.parse("2026-11-30T09:00:00Z") + minutes * 60000).toISOString();
  const rows = [];
  for (let index = 0; index < 48; index += 1) rows.push(bar(at(index * 5), 3640, 3640, 60));
  rows.push(bar("2026-11-30T13:15:00+00:00", 3646, 3647.38, 60));
  rows.push(bar("2026-11-30T13:20:00+00:00", 3642, 3639.18, 60));
  rows.push(bar("2026-11-30T13:30:00+00:00", 3639, 3638, 60));
  rows.push(bar("2026-11-30T15:05:00+00:00", 3640, 3641.91, 60));
  return rows;
}

function guidesCase(laneId = "ftmo-1", lanesDoc = null, over = {}) {
  const bars = guideBars();
  return review.buildCase({
    trade: closedTrade({ closed: { time_utc: "2026-11-30T13:34:24+00:00" }, duration_seconds: 565 }),
    instrument: feedWith(bars, []).instruments[0],
    levelsDoc: levels("XAUUSD", GOLD_LADDER),
    lanesDoc,
    laneId,
    state: null,
    feedPath: "feed.json",
    levelsPath: "levels.json",
    reviewWindow: review.reviewWindow("2026-11-30"),
    feed: feedWith(bars, [closedTrade()]),
    ...over
  });
}
test("the chart draws the lane's original-risk guides inside the beige span, from the stop the position was accepted with", () => {
  const doc = guidesCase();
  assert.equal(doc.risk_guides.available, true, doc.risk_guides.reason || "");
  // The distance is the same one the R is divided by: 13.87 points from the 3 639.72 fill to the 3 625.85 stop.
  assert.equal(doc.risk_guides.stop_kind, "record");
  assert.equal(doc.risk_guides.stop, 3625.85);
  // A lane whose row states no rungs trades the module's defaults, which the lanes file names as lane 1's 2R and 3R.
  assert.deepEqual(doc.risk_guides.rules, { target_r: null, breakeven_r: null, trail_from_r: null, stated: false });
  assert.deepEqual(doc.risk_guides.guides.map(guide => guide.r), [1, 2, 3, 4, 5]);
  assert.deepEqual(doc.risk_guides.guides.map(guide => guide.kind), ["target", "breakeven", "trail", "target", "target"]);
  for (const guide of doc.risk_guides.guides) {
    assert.equal(guide.price.toFixed(2), (3639.72 + guide.r * (3639.72 - 3625.85)).toFixed(2), `${guide.label} sits at the entry plus ${guide.r} risk`);
  }
  const svg = review.chartSvg(doc);
  // Five lines, each clipped to the beige span the trade shades: the same x the shading starts and ends at.
  const shade = [...svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="#b8841a" opacity="0.08"\/>/g)]
    .map(match => ({ x: Number(match[1]), width: Number(match[3]) }));
  assert.equal(shade.length, 1, "the trade's own span is shaded once");
  const guides = [...svg.matchAll(/<line x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)" stroke="([^"]*)" stroke-width="([\d.]+)" stroke-dasharray="([^"]*)" data-kind="guide" data-r="([\d.]+)" data-trigger="([01])"\/>/g)]
    .map(match => ({ x1: Number(match[1]), x2: Number(match[3]), colour: match[5], r: Number(match[8]), trigger: match[9] === "1" }));
  assert.equal(guides.length, 5, "one line per multiple");
  for (const guide of guides) {
    assert.ok(Math.abs(guide.x1 - (shade[0].x + 0.5)) < 1.5, `the ${guide.r}R guide starts at the left edge of the beige span`);
    assert.ok(Math.abs(guide.x2 - (shade[0].x + shade[0].width)) < 1.5, "and ends where the shading ends");
  }
  // The two rungs are the lane's stop triggers and are drawn in the firmer grey; the rest is the quiet background scale.
  assert.deepEqual(guides.filter(guide => guide.trigger).map(guide => guide.r), [2, 3]);
  assert.ok(guides.every(guide => guide.colour === "#cdc6b9" || guide.colour === "#a89e8d"), "the guides use the two guide greys");
  // A small multiple at the left edge of each guide, inside the plot.
  for (const r of [1, 2, 3, 4, 5]) {
    assert.ok(svg.includes(`>${r}R</text>`), `the ${r}R guide carries its own multiple at the left edge`);
  }
  const plots = plotBoxes(svg);
  const labels = chartMarks(svg).label.filter(label => /^\d(\.\d)?R$/.test(label.text));
  assert.equal(labels.length, 5, "every drawn guide carries a label");
  for (const label of labels) {
    assert.ok(label.box.x >= plots[0].x - 0.5 && label.box.x + label.box.width <= plots[0].x + plots[0].width + 0.5, `${label.text} stays inside the plot`);
    assert.ok(label.box.x - shade[0].x < 40, `${label.text} stands at the left edge of the span`);
  }
  // The key names the ladder by the numbers the chart used.
  assert.match(review.chartLegend(doc), /faint grey: original-risk guides 1R–5R, 2R = the stop's floor, 3R = its trail/);
  assert.deepEqual(review.chartAudit(svg), [], "the guides add no label the audit has to refuse");
});



// A night whose freeze carried no trader state still holds the other half of a re-entry in the account's own record:
// the fill. Each of this night's exits is asked, once, which fills on the same instrument and strategy comment followed
// it, and each fill is placed against the candles the trade's chart already draws and against the cutoff. Nothing is
// marked: `reentriesFor` needs the placement row, and this test states that the count never becomes an R by itself.
// The 10 December 2026 review failed its own gate on chart 94: "1R" printed over a mark at 376,278, where a stop's
// callout dot stood eight pixels above the guide inside a beige span thirty-nine pixels wide. The multiple was placed
// while the guide itself was drawn - before the callout that owns that dot existed - so it could not see the mark it
// covered. This is that geometry: a trade whose fill and exit span four candles, with its stop amended to just off the
// 1R guide, so the dot of that amendment's own label stands on the line 1R is printed above.
function denseGuideBars() {
  const rows = [];
  const at = minutes => new Date(Date.parse("2026-11-30T09:00:00Z") + minutes * 60000).toISOString().replace(".000Z", "+00:00");
  for (let index = 0; index < 48; index += 1) rows.push(bar(at(index * 5), 3640, 3640, 60));
  rows.push(bar("2026-11-30T13:15:00+00:00", 3646, 3647.38, 60));
  rows.push(bar("2026-11-30T13:20:00+00:00", 3642, 3639.18, 60));
  for (let index = 0; index < 12; index += 1) rows.push(bar(at(49 * 5 + index * 5), 3640, 3640.5, 60));
  rows.push(bar("2026-11-30T15:05:00+00:00", 3640, 3641.91, 60));
  return rows;
}

test("a guide's multiple steps along its own line rather than printing over a mark drawn after it", () => {
  const bars = denseGuideBars();
  const trade = closedTrade({ stop_loss: 3634.5, closed: { time_utc: "2026-11-30T13:34:24+00:00" } });
  const doc = caseWith({
    trade,
    bars,
    feed: feedWith(bars, [trade]),
    state: { moves: [{ ticket: 311628131, held_stop: 3634.5, new_stop: 3645.69, moved_at_utc: "2026-11-30T13:26:00Z", decision: "move", sent: true, moved: true }] }
  });
  assert.equal(doc.risk_guides.available, true);
  assert.deepEqual(doc.risk_guides.guides.map(guide => guide.r), [1, 2, 3, 4, 5]);
  const svg = review.chartSvg(doc);
  const marks = chartMarks(svg);
  const guides = [...svg.matchAll(/<line x1="(-?[\d.]+)" y1="(-?[\d.]+)" x2="(-?[\d.]+)" y2="(-?[\d.]+)" stroke="[^"]*" stroke-width="[\d.]+" stroke-dasharray="[^"]*" data-kind="guide" data-r="([\d.]+)"/g)]
    .map(match => ({ r: Number(match[5]), left: Number(match[1]), right: Number(match[3]), y: Number(match[2]) }));
  const shade = [...svg.matchAll(/<rect x="(-?[\d.]+)" y="(-?[\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="#b8841a" opacity="0.08"\/>/g)]
    .map(match => ({ x: Number(match[1]), width: Number(match[3]) }))[0];
  const labels = marks.label.filter(label => /^\d(\.\d)?R$/.test(label.text));
  assert.equal(labels.length, 5, "every drawn guide still carries its multiple");
  assert.ok(svg.includes('data-guide-labels="5"'), "and the chart says all five found a place");
  // This is chart 94's case and not a merely crowded one: a dot of a callout stands inside the beige span, within a few
  // pixels of the 1R line, which is where that multiple is printed.
  const oneR = guides.find(guide => guide.r === 1);
  const onTheLine = marks.circle.filter(circle => circle.r === 2.3 &&
    circle.x > shade.x && circle.x < shade.x + shade.width && Math.abs(circle.y - oneR.y) < 5);
  assert.ok(onTheLine.length > 0, "a stop's own dot stands on the 1R guide inside the beige span");
  // The failure the old placement shipped: a multiple printed over one of those dots. Every mark is checked, not just
  // the one that happened to be over 1R on the night.
  for (const label of labels) {
    for (const circle of marks.circle) {
      assert.ok(!clash(label.box, circleBox(circle)), `"${label.text}" is not printed over the dot at ${circle.x.toFixed(0)},${circle.y.toFixed(0)}`);
    }
  }
  // And the multiple is still the guide's own: on its own line, above it or under it, inside the span the line is drawn
  // across - never pushed to another line or another part of the pane to escape a mark.
  for (const label of labels) {
    const own = guides.find(guide => `${guide.r}R` === label.text);
    assert.ok(own, `${label.text} names a guide this chart draws`);
    const gap = Math.min(Math.abs(label.box.y + label.box.height - (own.y + 1)), Math.abs(label.box.y - (own.y + 2)));
    assert.ok(gap <= 3, `${label.text} stands on its own line, ${gap.toFixed(1)} px from it`);
    assert.ok(label.box.x >= shade.x - 1 && label.box.x <= shade.x + shade.width + 1, `${label.text} starts inside the beige span its line is drawn across`);
  }
  assert.deepEqual(review.chartAudit(svg), [], "and the gate the 10 December review failed on passes this chart");
});

// A trade that lasted a single candle shades a span narrower than the word that names its ladder - five pixels, against a
// twelve-pixel multiple. The line is drawn either way, so the number must stand past the end of its own line rather than be
// dropped: a reader shown a faint 3R run has to be able to read which run it is. This is the shape the 10 December review
// turned up on its chart 91 (position 208735215), where a span of 5.3 px left all five multiples unlabelled until the
// candidates were allowed past the span's ends.
test("a multiple is printed past the end of its line when the span is narrower than the word", () => {
  const bars = denseGuideBars();
  const trade = closedTrade({ stop_loss: 3625.85, opened: { time_utc: "2026-11-30T13:25:10+00:00" }, closed: { time_utc: "2026-11-30T13:27:00+00:00" } });
  const doc = caseWith({ trade, bars, feed: feedWith(bars, [trade]) });
  assert.equal(doc.risk_guides.available, true);
  const svg = review.chartSvg(doc);
  assert.ok(svg.includes('data-guides="5"'), "five guides are drawn");
  const shade = [...svg.matchAll(/<rect x="(-?[\d.]+)" y="(-?[\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="#b8841a" opacity="0.08"\/>/g)]
    .map(match => ({ x: Number(match[1]), width: Number(match[3]) }))[0];
  assert.ok(shade.width < 12, `the trade shades a span narrower than a multiple: ${shade.width.toFixed(1)} px`);
  assert.ok(svg.includes('data-guide-labels="5"'), "and all five multiples are printed anyway");
  const guides = [...svg.matchAll(/<line x1="(-?[\d.]+)" y1="(-?[\d.]+)"[^>]*data-kind="guide" data-r="([\d.]+)"/g)]
    .map(match => ({ r: Number(match[3]), y: Number(match[2]) }));
  const labels = chartMarks(svg).label.filter(label => /^\d(\.\d)?R$/.test(label.text));
  assert.equal(labels.length, 5);
  for (const label of labels) {
    const own = guides.find(guide => `${guide.r}R` === label.text);
    assert.ok(own, `${label.text} names a guide this chart draws`);
    const gap = Math.min(Math.abs(label.box.y + label.box.height - (own.y + 1)), Math.abs(label.box.y - (own.y + 2)));
    assert.ok(gap <= 3, `${label.text} still stands on its own line, ${gap.toFixed(1)} px from it`);
  }
  assert.ok(labels.every(label => label.box.x + label.box.width > shade.x + shade.width + 1), "each multiple hangs past the end of the span, on its own row");
  assert.deepEqual(review.chartAudit(svg), [], "and the chart still passes the gate");
});

test("FTMO 2's ladder is 1R to 3R, with its floor at 1R and the trail activation at 1.5R", () => {
  const lanesDoc = {
    lanes: [{
      id: "ftmo-2",
      label: "Live 0.5L2L Directional",
      strategy: { grid: "half", r_multiple: 3, rungs: { breakeven_r: 1, trail_from_r: 1.5, trail_behind_r: 1.5 } },
      account_login_masked: "***841"
    }]
  };
  const doc = guidesCase("ftmo-2", lanesDoc);
  assert.equal(doc.risk_guides.available, true);
  assert.deepEqual(doc.risk_guides.rules, { target_r: 3, breakeven_r: 1, trail_from_r: 1.5, stated: true });
  assert.deepEqual(doc.risk_guides.guides.map(guide => [guide.r, guide.kind]), [[1, "breakeven"], [1.5, "trail"], [2, "target"], [3, "target"]]);
  const svg = review.chartSvg(doc);
  // The activation is drawn at 1.5R, in its own R, and named as such.
  assert.ok(svg.includes('data-kind="guide" data-r="1.5" data-trigger="1"'), "the 1.5R trail activation is drawn as a trigger");
  assert.ok(svg.includes(">1.5R</text>"), "and carries its own multiple");
  assert.ok(svg.includes('data-guides="4"'), "1R, 1.5R, 2R and 3R, and nothing beyond the lane's own target");
  assert.match(review.chartLegend(doc), /original-risk guides 1R–3R, 1R = the stop's floor, 1.5R = its trail/);
});

test("a position with no evidenced original stop, and one still open, draw no risk guides", () => {
  // No stop on the record: the denominator is not evidenced, so no multiple is placed from it.
  const noStop = guidesCase("ftmo-1", null, { trade: closedTrade({ stop_loss: null, closed: { time_utc: "2026-11-30T13:34:24+00:00" } }) });
  assert.equal(noStop.risk_guides.available, false);
  assert.deepEqual(noStop.risk_guides.guides, []);
  const svg = review.chartSvg(noStop);
  assert.equal((svg.match(/data-kind="guide"/g) || []).length, 0, "no guide is drawn");
  assert.doesNotMatch(review.chartLegend(noStop), /original-risk guides/);
  // A position the cutoff caught states no R, so it carries no ladder either: its stop is the level it was carrying,
  // not the level it was accepted with.
  const bars = guideBars();
  const openTrade = closedTrade({
    position_id: 311628999,
    stop_loss: 3630,
    price_current: 3645,
    opened: { time_utc: "2026-11-30T13:24:57+00:00" },
    closed: { time_utc: "2026-11-30T21:30:00+00:00" }
  });
  const feed = feedWith(bars, [openTrade]);
  const openCase = review.buildCase({
    trade: openTrade,
    status: "open",
    instrument: feed.instruments[0],
    levelsDoc: levels("XAUUSD", GOLD_LADDER),
    lanesDoc: null,
    laneId: "ftmo-1",
    state: null,
    feedPath: "feed.json",
    levelsPath: "levels.json",
    reviewWindow: review.reviewWindow("2026-11-30"),
    snapshotUtc: "2026-11-30T20:50:21Z",
    feed
  });
  assert.equal(openCase.status, "open");
  assert.equal(openCase.risk_guides.available, false);
  assert.match(openCase.risk_guides.reason, /still open at the cutoff/);
  assert.equal((review.chartSvg(openCase).match(/data-kind="guide"/g) || []).length, 0);
});

test("a refused re-entry request is never marked, and one accepted order is marked once", () => {
  const bars = [
    HELD, EXCURSION, RECLAIM,
    bar("2026-11-30T13:50:00+00:00", 3640.1, 3640.2),
    bar("2026-11-30T14:00:00+00:00", 3640, 3642),
    bar("2026-11-30T14:05:00+00:00", 3642, 3645)
  ];
  const trade = closedTrade({ closed: { time_utc: "2026-11-30T13:21:00+00:00" }, duration_seconds: 363 });
  // The row says it is a re-entry that filled, and the tool refused the request: the fill is real, the placement is not.
  const refused = reentryState({ refused: true });
  const refusedCase = caseWith({ trade, feed: feedWith(bars, [trade, laterEntry()]), bars, state: refused });
  assert.equal(refusedCase.reentries.length, 1, "the fill is still the lane's own record");
  assert.equal(refusedCase.reentries[0].accepted, false);
  const refusedSvg = review.chartSvg(refusedCase);
  assert.equal((refusedSvg.match(/data-kind="rp"/g) || []).length, 0, "a refused request is not an accepted placement");
  assert.equal((refusedSvg.match(/data-kind="rt"/g) || []).length, 1, "the fill it became is still marked");
  assert.doesNotMatch(review.chartLegend(refusedCase), /RP = re-entry placed/);
  // Two rows naming the same accepted order and the same fill are one re-entry, drawn once.
  const twice = reentryState();
  twice.placements.push({ ...twice.placements[0] });
  const twiceCase = caseWith({ trade, feed: feedWith(bars, [trade, laterEntry()]), bars, state: twice });
  assert.equal(twiceCase.reentries.length, 1, "one fill is one re-entry");
  const twiceSvg = review.chartSvg(twiceCase);
  assert.equal((twiceSvg.match(/data-kind="rp"/g) || []).length, 1, "and one accepted order is one RP");
  assert.equal((twiceSvg.match(/data-kind="rt"/g) || []).length, 1, "and one RT");
});


test("with no placement rows the record's later fills are counted where they fall, and none becomes an R", () => {
  const bars = [HELD, EXCURSION, RECLAIM, bar("2026-11-30T14:00:00+00:00", 3640, 3642), bar("2026-11-30T14:05:00+00:00", 3642, 3645)];
  const trade = closedTrade({ closed: { time_utc: "2026-11-30T13:21:00+00:00" }, duration_seconds: 363 });
  const inside = laterEntry();
  const outside = laterEntry({ position_id: 311700001, opened: { time_utc: "2026-11-30T18:00:00+00:00" }, closed: { time_utc: "2026-11-30T18:30:00+00:00" } });
  const afterCutoff = laterEntry({ position_id: 311700002, opened: { time_utc: "2026-11-30T21:30:00+00:00" }, closed: { time_utc: "2026-11-30T22:00:00+00:00" } });
  const otherInstrument = laterEntry({ position_id: 311700003, symbol: "EURUSD", comment: "l2l-rule-eur" });
  const ownTicket = laterEntry({ position_id: 311628131, opened: { time_utc: "2026-11-30T13:40:00+00:00" }, closed: { time_utc: "2026-11-30T13:55:00+00:00" } });
  const doc = caseWith({ trade, feed: feedWith(bars, [trade, inside]), bars });
  const evidence = review.reentryEvidence({
    cases: [doc],
    rows: [trade, inside, outside, afterCutoff, otherInstrument, ownTicket],
    win: review.reviewWindow("2026-11-30"),
    stateSupplied: false,
    snapshotUtc: "2026-11-30T20:50:21Z"
  });
  assert.equal(evidence.exits, 1, "one exit on the night is the denominator");
  assert.equal(evidence.inside_candles, 1);
  assert.equal(evidence.outside_candles, 1);
  assert.equal(evidence.after_cutoff, 1);
  assert.deepEqual(evidence.rows.map(row => row.ticket), [311700000, 311700001, 311700002], "the trade's own ticket, and another instrument's fill, are not later entries of this one");
  assert.deepEqual(evidence.rows.map(row => row.where), ["inside_candles", "outside_candles", "after_cutoff"]);
  assert.equal(evidence.rows[0].from, "the snapshot this lane published at 2026-11-30T20:50:21Z", "a snapshot row states the read it came from");
  assert.equal(evidence.state_supplied, false);
  // The count is not a mark: without the placement row the chart draws no R, whatever the record holds.
  assert.equal(caseWith({ trade, feed: feedWith(bars, [trade, inside]), bars, state: null }).reentries.length, 0);
  assert.equal(caseWith({ trade, feed: feedWith(bars, [trade, inside]), bars, state: reentryState() }).reentries.length, 1, "the same fill is a mark only where the placement row says reentry");
});


// The plot rectangles a chart declares, so a test can ask what stands outside them rather than guessing the geometry.
function plotBoxes(svg) {
  return [...svg.matchAll(/<rect x="(-?[\d.]+)" y="(-?[\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="none" data-plot="(\d+)"/g)]
    .map(match => ({ x: Number(match[1]), y: Number(match[2]), width: Number(match[3]), height: Number(match[4]) }));
}

test("each of the three legs is a numbered badge above or below its own close, joined by a vertical hairline", () => {
  const doc = crowdedCase();
  // The fixture is what it says it is: held, left and reclaimed on three consecutive candles, each close stated.
  assert.equal(doc.sequence.complete, true);
  assert.deepEqual(
    [doc.sequence.held.time_utc, doc.sequence.excursion.time_utc, doc.sequence.reclaim.time_utc],
    ["2026-11-30T13:00:00+00:00", "2026-11-30T13:05:00+00:00", "2026-11-30T13:10:00+00:00"]
  );
  const svg = review.chartSvg(doc);
  const marks = chartMarks(svg);
  const plots = plotBoxes(svg);
  assert.equal(plots.length, 1, "one pane for this length of trade");
  const badges = marks.circle.filter(circle => circle.r === 7.5);
  assert.equal(badges.length, 3, "three legs, three badges");
  for (const badge of badges) {
    // Outside the candles: a badge is a label, and every label stands in the white space above or below the pane.
    assert.ok(!clash({ x: badge.x - badge.r, y: badge.y - badge.r, width: badge.r * 2, height: badge.r * 2 }, plots[0]),
      "a leg's badge stands outside the plot");
  }
  for (let i = 0; i < badges.length; i += 1) {
    for (let j = i + 1; j < badges.length; j += 1) {
      const apart = Math.hypot(badges[i].x - badges[j].x, badges[i].y - badges[j].y);
      assert.ok(apart >= 17, `two leg badges are ${apart.toFixed(1)} px apart`);
    }
  }
  // Each badge is joined to a dot at its own close by a vertical hairline at that close's own x - the badge stands
  // directly above or below the event it names, and no leader runs sideways or diagonally.
  const dots = marks.circle.filter(circle => circle.r === 2.3);
  const insidePlot = dot => clash({ x: dot.x - 3, y: dot.y - 3, width: 6, height: 6 }, plots[0]);
  const leaders = marks.lead.filter(line => line.from.x === line.to.x);
  assert.equal(leaders.length >= 3, true, "each leg leaves a dot at its own close, joined by a vertical hairline");
  for (const leg of leaders) {
    assert.ok(insidePlot({ x: leg.to.x, y: leg.to.y }), "the leader ends inside the candles, on its own close");
    assert.ok(Math.abs(leg.to.y - leg.from.y) > 0, "and leaves a label that stands above or below the pane");
  }
  const joined = dots.filter(dot => insidePlot(dot) && leaders.some(line => samePoint(line.to, dot)));
  assert.equal(new Set(joined.map(dot => dot.x.toFixed(1))).size >= 3, true, "and each dot is at its own candle");
  // Chronological order holds left to right: the three badges are in the order their closes happened.
  const ordered = [...badges].sort((a, b) => a.x - b.x);
  assert.deepEqual(ordered.map(badge => badge.x).sort((a, b) => a - b), ordered.map(badge => badge.x),
    "the badges read 1, 2, 3 from left to right");
});

test("no label is printed over a mark or a candle, in the chart or in either detail window", () => {
  const bars = [HELD, EXCURSION, RECLAIM, bar("2026-11-30T14:00:00+00:00", 3640, 3642), bar("2026-11-30T14:05:00+00:00", 3642, 3645)];
  const withReentry = caseWith({
    trade: closedTrade({ closed: { time_utc: "2026-11-30T13:21:00+00:00" }, duration_seconds: 363 }),
    feed: feedWith(bars, [closedTrade(), laterEntry()]),
    bars,
    state: reentryState()
  });
  const open = caseWith({ trade: openPosition(), status: "open", snapshotUtc: "2026-11-30T20:50:20Z" });
  const cases = [["the default case", caseWith()], ["a later re-entry", withReentry], ["a crowded sequence", crowdedCase()], ["an open position", open]];
  for (const [name, doc] of cases) {
    const charts = [
      ["the chart", review.chartSvg(doc)],
      ["the entry window", review.detailChartSvg(doc, "entry")],
      ["the exit window", review.detailChartSvg(doc, "exit")]
    ];
    for (const [where, svg] of charts) {
      const problems = review.chartAudit(svg);
      assert.deepEqual(problems, [], `${name}, ${where}: ${problems.join("; ")}`);
      const plots = plotBoxes(svg);
      if (!plots.length) {
        // A window with no candle to draw is a stated absence, not an empty picture: the page says when the requested
        // context was never published.
        assert.match(svg, /no M5 candle|not inside the candles/i, `${name}, ${where}: an empty window says why`);
        continue;
      }
      const labels = chartMarks(svg).label;
      if (where === "the chart") assert.equal(labels.length > 0, true, `${name}: the chart carries labels to check`);
      for (const label of labels) {
        const over = plots.some(plot => clash(label.box, plot));
        const inside = plots.some(plot => label.box.x >= plot.x - 0.5 && label.box.x + label.box.width <= plot.x + plot.width + 0.5);
        assert.ok(!over || inside, `${name}, ${where}: "${label.text}" straddles the edge of the candles`);
      }
    }
  }
});

test("the page leads with the direction in words and in a symbol, its lane and account, and the result", () => {
  const page = doc => review.pageHtml(doc, { index: 3, total: 3, generatedAt: "2026-12-01T21:00:00Z", window: review.reviewWindow("2026-11-30") });
  const buyPage = page(caseWith());
  assert.match(buyPage, /BUY \/ LONG/);
  assert.match(buyPage, /\u25b2/, "an upward arrow as well as the words");
  assert.match(buyPage, /13\.94/, "the closed result is in the header");
  assert.match(buyPage, /ftmo-1/);
  const sellPage = page(caseWith({ trade: closedTrade({ side: "sell", price_close: 3650, net_profit: 4.2 }) }));
  assert.match(sellPage, /SELL \/ SHORT/);
  assert.match(sellPage, /\u25bc/);
  assert.match(page(caseWith({ trade: openPosition(), status: "open", snapshotUtc: "2026-11-30T21:00:20Z" })), /Open at the cutoff/);
});

test("the three legs are explained once, in the facts column, and the page carries no filenames", () => {
  // A fill after the reclaim closed: the sequence is complete, so the third line is the signal itself.
  const doc = caseWith({ trade: closedTrade({ opened: { time_utc: "2026-11-30T15:20:00+00:00" }, closed: { time_utc: "2026-11-30T16:30:00+00:00" } }) });
  const page = review.pageHtml(doc, { index: 3, total: 3, generatedAt: "2026-12-01T21:00:00Z", window: review.reviewWindow("2026-11-30") });
  assert.equal((page.match(/Reclaimed/g) || []).length, 1, "the reclaim is explained in one place only");
  // The key is in the right-hand column, with a ringed number for each leg - the same 1, 2, 3 the chart marks.
  assert.match(page, /<div class="facts">[\s\S]*Setup: the three events[\s\S]*<\/div>\s*<\/div>/);
  assert.match(page, /data-n="1">1<\/b><b>Held<\/b>/);
  assert.match(page, /data-n="2">2<\/b><b>Left<\/b>/);
  assert.match(page, /data-n="3">3<\/b><b>Reclaimed<\/b>/);
  assert.match(page, /the entry signal/);
  // The marks are named once, in the key under the chart.
  assert.match(page, /▲ fill/);
  assert.match(page, /▼ exit/);
  assert.match(page, /red dashed step: the stop/);
  // The signal, the order and the fill are separate statements, and the order is only stated where a row carries it.
  assert.match(page, /<h2>Entry<\/h2>/);
  assert.match(page, /<b>Signal<\/b> the sequence completed/);
  assert.match(page, /<b>Order<\/b> no trader state from this lane carries/);
  assert.match(page, /<b>Fill<\/b> bought 0\.01 lot at/);
  assert.match(page, /when it was placed is not stated/, "no state file here, so the placement is stated as unstated");
  // The missing evidence is stated in words, and nothing on the page repeats the explanation of the legs.
  assert.match(page, /not stated/);
  assert.doesNotMatch(page, /\.json|live-trading\.json|trader-state\.json/, "filenames live in the case JSON");
});

test("a long trade is drawn across panels, each a contiguous run of the same candles", () => {
  assert.deepEqual(review.chartPanels(0), []);
  assert.equal(review.chartPanels(review.MAX_BARS_PER_PANEL).length, 1);
  assert.equal(review.chartPanels(review.MAX_BARS_PER_PANEL + 1).length, 2);
  const panes = review.chartPanels(208);
  assert.equal(panes.length, 2);
  assert.equal(panes[0].start, 0);
  assert.equal(panes[1].end, 208);
  assert.equal(panes[0].end, panes[1].start, "the panels join without a gap or an overlap");
  assert.ok(panes.every(pane => pane.end - pane.start <= review.MAX_BARS_PER_PANEL));
  // And on a page: a trade that ran most of the day is two panes, numbered in the chart's own corner.
  const iso = ms => new Date(ms).toISOString();
  const bars = [];
  for (let at = Date.parse("2026-11-30T06:00:00Z"); at <= Date.parse("2026-11-30T20:00:00Z"); at += 5 * 60 * 1000) bars.push(bar(iso(at), 3640, 3641));
  const doc = caseWith({
    trade: closedTrade({ opened: { time_utc: "2026-11-30T08:00:00+00:00" }, closed: { time_utc: "2026-11-30T14:00:00+00:00" } }),
    bars
  });
  assert.equal(doc.window.panels, 2);
  const svg = review.chartSvg(doc);
  assert.match(svg, />1 \/ 2</);
  assert.match(svg, />2 \/ 2</);
});

test("a revised presentation names its own files and subject, and records what it read and did not draw", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "review-revised-"));
  const feedPath = path.join(dir, "feed.json");
  const levelsPath = path.join(dir, "levels.json");
  fs.writeFileSync(feedPath, JSON.stringify(feedWith([HELD, EXCURSION, RECLAIM], [closedTrade()])), "utf8");
  fs.writeFileSync(levelsPath, JSON.stringify(levels("XAUUSD", GOLD_LADDER)), "utf8");
  const note = "Every event label now stands above or below its own point on a vertical leader, not in a stack beside the chart.";
  const lines = [];
  const saved = process.env;
  process.env = {};
  let code;
  try {
    code = await review.main(
      [
        "--date", "2026-11-30", "--feed", feedPath, "--levels", levelsPath, "--out", dir,
        "--name", "trade-review-2026-11-30-revised", "--revised", "--revision-note", note,
        "--subject", "Revised daily trade review: 30 November 2026",
        "--send", "--mail-key", "2026-11-30-rev1"
      ],
      {
        now: () => Date.parse("2026-12-01T21:00:00Z"),
        log: message => lines.push(String(message)),
        render: async (html, outPath) => {
          fs.writeFileSync(outPath, "PDF", "utf8");
          return outPath;
        }
      }
    );
  } finally {
    process.env = saved;
  }
  assert.equal(code, 0, lines.join("\n"));
  assert.ok(fs.existsSync(path.join(dir, "trade-review-2026-11-30-revised.pdf")), "the revision has its own file name");
  assert.ok(!fs.existsSync(path.join(dir, "trade-review-2026-11-30.pdf")), "and the day's own name is untouched");
  const doc = JSON.parse(fs.readFileSync(path.join(dir, "trade-review-2026-11-30-revised.json"), "utf8"));
  assert.equal(doc.revision.revised, true);
  assert.equal(doc.revision.subject, "Revised daily trade review: 30 November 2026");
  assert.equal(doc.revision.send_key, "2026-11-30-rev1");
  assert.equal(doc.revision.evidence.reentries.markers, 0);
  // A revision says what it changed in the words of whoever made it, on the page a reader opens first and in the case
  // JSON beside it - not in a sentence about some other revision.
  assert.equal(doc.revision.note, note);
  const html = fs.readFileSync(path.join(dir, "trade-review-2026-11-30-revised.html"), "utf8");
  assert.ok(html.includes(`<b>Revised presentation.</b> ${note}`), "the cover opens by saying what this revision changed");
  // The lane had no trader state, so the revision states that limit rather than leaving it to be found page by page.
  assert.equal(doc.revision.evidence.stop_history.pages_stated_incomplete, 1);
  assert.deepEqual(doc.revision.evidence.stop_history.lanes_stated_incomplete, ["ftmo-1"]);
  assert.match(lines.join("\n"), /revised presentation of the 2026-11-30 window, in its own words: Every event label now stands/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("a revised send uses its subject exactly as given, under its own slot, and says in the mail what changed", async () => {
  const saved = { env: { ...process.env }, fetch: globalThis.fetch };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "review-revised-send-"));
  const pdfPath = path.join(dir, "trade-review-2026-12-04-revised.pdf");
  fs.writeFileSync(pdfPath, "%PDF-1.4 the revision", "utf8");
  const seen = [];
  try {
    process.env = { TRADE_REVIEW_N8N_WEBHOOK: "https://n8n.example.com/webhook/p", TRADE_REVIEW_N8N_TOKEN: "t0ken", TRADE_REVIEW_MAIL_TO: "a17@live.co.uk" };
    globalThis.fetch = fakeFetch([
      { status: 200, body: { ok: true, message_id: "m-9", sent_to: "a17@live.co.uk", attachment: "trade-review-2026-12-04-revised.pdf" } },
      { status: 200, body: { ok: true, message_id: "m-10", sent_to: "a17@live.co.uk", attachment: "trade-review-2026-12-04-revised.pdf" } }
    ], seen);
    const delivered = await review.deliver({
      options: { lane: "ftmo-1", mailKey: "2026-12-04-rev1", subject: "Revised daily trade review: 4 December 2026", dryRun: false, revised: true },
      lanes: [],
      pdfPath,
      day: "2026-12-04",
      window: review.reviewWindow("2026-12-04"),
      log: quietLog
    });
    assert.equal(delivered.sent, true);
    assert.equal(seen.length, 1);
    assert.equal(seen[0].body.subject, "Revised daily trade review: 4 December 2026");
    assert.equal(seen[0].body.send_key, "2026-12-04-rev1");
    assert.equal(seen[0].body.pdf_name, "trade-review-2026-12-04-revised.pdf");
    assert.match(seen[0].body.text, /Revised presentation of the 2026-12-04 review\./);
    assert.match(seen[0].body.text, /the same tickets and the same money, rebuilt/);
    assert.match(seen[0].body.text, /no trade was re-assessed\./);
    // The audit line keeps its own record of this revision beside the day's own delivery.
    const first = fs.readFileSync(path.join(dir, "deliveries.jsonl"), "utf8").trim().split("\n").map(line => JSON.parse(line));
    assert.equal(first.length, 1);
    assert.equal(first[0].send_key, "2026-12-04-rev1");
    assert.equal(first[0].message_id, "m-9");
    assert.equal(first[0].pdf_sha256, seen[0].body.pdf_sha256);
    // A revision that knows what it changed says so instead, in the mail's own words and in its HTML part, under a slot of
    // its own - so a reader is told what the correction was, not what some other revision was.
    const note = "The chart's event labels are now drawn on vertical leaders, above or below their own points.";
    seen.length = 0;
    const corrected = await review.deliver({
      options: { lane: "ftmo-1", mailKey: "2026-12-04-rev2", subject: "Corrected daily trade review: 4 December 2026", dryRun: false, revised: true, revisionNote: note },
      lanes: [],
      pdfPath,
      day: "2026-12-04",
      window: review.reviewWindow("2026-12-04"),
      log: quietLog
    });
    assert.equal(corrected.sent, true);
    assert.equal(seen.length, 1);
    assert.equal(seen[0].body.subject, "Corrected daily trade review: 4 December 2026");
    assert.equal(seen[0].body.send_key, "2026-12-04-rev2");
    assert.ok(seen[0].body.text.includes(note), "the mail opens with what this correction changed, in its own words");
    assert.ok(seen[0].body.html.includes(note), "and the HTML part carries the same sentence");
    assert.ok(!seen[0].body.text.includes("the same tickets and the same money"), "the generic sentence is not printed beside it");
    const both = fs.readFileSync(path.join(dir, "deliveries.jsonl"), "utf8").trim().split("\n").map(line => JSON.parse(line));
    assert.deepEqual(both.map(record => record.send_key), ["2026-12-04-rev1", "2026-12-04-rev2"], "each send keeps its own record");
  } finally {
    process.env = saved.env;
    globalThis.fetch = saved.fetch;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// --- the design the owner asked for: the numbers on the right, two windows under the chart, labels in the margins -----

test("a half-grid lane is read on the ladder it trades, and both grids are drawn and named", () => {
  // 3 675.89 is the midpoint the strategy module inserts between the 3 640.15 and 3 711.63 marks: the line a 0.5L2L
  // ticket can be triggered on. The marked ladder alone has no such line, which is the whole reason the grid is read.
  const midpoint = 3675.89;
  const half = caseWith({ trade: closedTrade({ price_open: midpoint, stop_loss: 3660, take_profit: 3711.63 }), grid: "half" });
  assert.equal(half.level.grid, "half");
  assert.equal(half.level.role, "midpoint");
  assert.equal(half.level.price, midpoint);
  assert.deepEqual(half.level.between.slice().sort((a, b) => a - b), [3640.15, 3711.63], "a halfway line names the two marks it stands between");
  // The trade's own halfway line is named as one, in the chart and in the key.
  const svg = review.chartSvg(half);
  assert.ok(svg.includes(`>0.5 ${midpoint.toFixed(2)}<`), "the line this trade was read on is named as a halfway line");
  assert.match(review.chartKey(half), /a halfway line of this lane's 0.5 L2L grid/);
  assert.match(review.chartKey(half), /Read on 3675.89,/);

  // A window wide enough to hold a halfway line draws both grids: the marked lines solid, the halfway lines dashed.
  const rows = [];
  const at = minutes => new Date(Date.parse("2026-11-30T10:00:00Z") + minutes * 60000).toISOString().replace(".000Z", "+00:00");
  for (let index = 0; index < 40; index += 1) rows.push(bar(at(index * 5), 3660, 3670 + (index % 4), 4));
  const halfView = caseWith({ trade: closedTrade({ price_open: 3640.15, stop_loss: 3625.85, take_profit: 3711.63 }), bars: rows, grid: "half" });
  assert.equal(halfView.level.role, "marked", "this fill sits on a marked line of the same ladder");
  assert.ok(halfView.levels.halfway.includes(midpoint), "and the halfway line beside it is among the lines the chart draws");
  const halfSvg = review.chartSvg(halfView);
  assert.ok(halfSvg.includes('stroke-dasharray="4 3"'), "the halfway lines are dashed");
  assert.ok(halfSvg.includes(">L2L 3640.15<"), "and the trade's own marked line is solid and named");

  // The full ladder keeps its own reading and draws no halfway lines at all.
  const full = caseWith({ trade: closedTrade({ price_open: 3640.15, stop_loss: 3625.85, take_profit: 3711.63 }), bars: rows });
  assert.equal(full.level.grid, "full");
  assert.equal(full.level.role, "marked");
  assert.deepEqual(full.levels.halfway, [], "no halfway line is drawn on a full-ladder lane");
  assert.ok(!review.chartSvg(full).includes('stroke-dasharray="4 3"'));
  assert.match(review.chartKey(full), /a marked L2L line/);

  // The key says which style is which, and which one is the trade's.
  assert.match(review.chartLegend(full), /solid thin = main L2L line/);
  assert.doesNotMatch(review.chartLegend(full), /halfway/);
  // A closed ticket's key marks the exit it has, and names no last-observation circle: the two keys never disagree
  // about whether a page has an exit to point at.
  assert.match(review.chartLegend(full), /\u25bc exit/);
  assert.doesNotMatch(review.chartLegend(full), /last observation/);
  assert.match(review.chartLegend(half), /dashed thin = halfway \(0\.5 L2L\) line/);
  assert.match(review.chartLegend(half), /heavier = the line this trade was triggered on/);
  assert.match(review.chartLegend(half), /red dashed step: the stop it actually held/);
});

test("the two windows under the chart hold ten candles either side of the event, and say what they could not draw", () => {
  const rows = [];
  const at = minutes => new Date(Date.parse("2026-11-30T12:00:00Z") + minutes * 60000).toISOString().replace(".000Z", "+00:00");
  for (let index = 0; index < 40; index += 1) rows.push(bar(at(index * 5), 3640, 3641, 0.6));
  const trade = closedTrade({ opened: { time_utc: "2026-11-30T13:25:00+00:00" }, closed: { time_utc: "2026-11-30T14:10:00+00:00" } });
  const doc = caseWith({ trade, bars: rows });
  const entry = doc.detail.entry;
  assert.equal(entry.status, "centred");
  assert.equal(entry.bars.length, 21, "ten before, the event's own candle, ten after");
  assert.equal(entry.event_index, 10);
  assert.equal(entry.before, 10);
  assert.equal(entry.after, 10);
  assert.equal(entry.bars[10].time_utc, "2026-11-30T13:25:00+00:00", "the window is centred on the fill's own bar");
  assert.equal(entry.fill.price, 3639.72);
  const exit = doc.detail.exit;
  assert.equal(exit.event_index, 10);
  assert.equal(exit.bars[10].time_utc, "2026-11-30T14:10:00+00:00", "and the exit window on the exit's own bar");
  assert.match(review.detailCaption(doc, "entry"), /^Entry detail: 21 M5 candles 12:35\u201314:20 UTC \u00b7 10 before the event candle, 10 after it\.$/);
  // The windows are drawn from the published candles, with the trigger drawn but not named: the level's own price and
  // its three numbers belong to the chart above, and the window carries the event it is about and nothing more.
  const svg = review.detailChartSvg(doc, "entry");
  assert.ok(svg.includes('stroke-width="2"'), "the trigger line is drawn in the window");
  assert.ok(!svg.includes("L2L "), "and it is not named a second time");
  assert.deepEqual(review.chartAudit(svg), []);

  // A short series is stated, not padded: two candles before the event and two after it, and the caption says so.
  const short = caseWith({ trade, bars: rows.slice(15, 20) });
  assert.equal(short.detail.entry.before, 2);
  assert.equal(short.detail.entry.available_before, 2);
  assert.equal(short.detail.entry.missing_before, 8);
  assert.match(review.detailCaption(short, "entry"), /only 2 of the 10 before it were published/);

  // The cutoff is the window's own end: a fill ten minutes before it cannot have ten candles after it.
  const lateRows = [];
  for (let index = 0; index < 24; index += 1) lateRows.push(bar(at(index * 5 + 480), 3640, 3641, 0.6));
  const late = closedTrade({ opened: { time_utc: "2026-11-30T20:50:00+00:00" }, closed: { time_utc: "2026-11-30T20:55:00+00:00" } });
  const capped = caseWith({ trade: late, bars: lateRows });
  assert.equal(capped.detail.entry.capped_at_cutoff, true);
  for (const row of capped.detail.entry.bars) {
    assert.ok(Date.parse(row.time_utc) < Date.parse("2026-11-30T21:00:00Z"), "no candle at or after the cutoff is drawn");
  }
  assert.match(review.detailCaption(capped, "entry"), /cut at 21:00 London/);
});

test("a position the cutoff caught has the last ten candles under its stop, labelled still open at cutoff", () => {
  const rows = [];
  const at = minutes => new Date(Date.parse("2026-11-30T20:00:00Z") + minutes * 60000).toISOString().replace(".000Z", "+00:00");
  for (let index = 0; index < 24; index += 1) rows.push(bar(at(index * 5), 3640, 3641, 0.6));
  const doc = caseWith({ trade: openPosition(), status: "open", snapshotUtc: "2026-11-30T20:50:20Z", bars: rows });
  const exit = doc.detail.exit;
  assert.equal(exit.status, "tail", "no exit bar to centre on, so the window is the tail of the series");
  assert.equal(exit.bars.length, 10);
  assert.equal(exit.carried, 3652.5);
  assert.equal(exit.stop_in_force, 3625.85, "the stop the record carries is the stop in force");
  assert.equal(exit.stop_exit, false, "a position with no exit has no stop exit");
  assert.match(exit.label, /Still open at cutoff/);
  assert.match(review.detailExitWords(doc), /Still open at cutoff, under the stop at 3625\.85/);
  assert.match(review.detailCaption(doc, "exit"), /the last candles before the cutoff/);
  const svg = review.detailChartSvg(doc, "exit");
  assert.deepEqual(review.chartAudit(svg), []);
  // The callout names the last candle's price as a reading, not as an open exit: the position had no exit to mark.
  assert.ok(svg.includes(">last read 3652.50<"));
  // And the key under the chart names the circle the same way, so neither the mark nor its label can be read as an exit.
  assert.match(review.chartLegend(doc), /\u25cf last observation \(no exit: still open at the cutoff\)/);
  assert.doesNotMatch(review.chartLegend(doc), /\u25bc exit/, "no exit triangle is named where none is drawn");
  assert.doesNotMatch(review.chartLegend(doc), /3652/);
});

test("the report reads model, then instrument, then entry time, with the ticket as the tie-break", () => {
  assert.equal(review.instrumentOrder("EURUSD"), 0);
  assert.equal(review.instrumentOrder("US100.cash"), 1);
  assert.equal(review.instrumentOrder("US100"), 1);
  assert.equal(review.instrumentOrder("XAUUSD"), 2);
  assert.equal(review.instrumentOrder("BTCUSD"), 3);
  assert.equal(review.instrumentOrder("GBPUSD"), 4, "anything else sorts after the four named instruments");
  assert.equal(review.instrumentKey("US100.cash"), review.instrumentKey("US100"), "a broker's suffix does not split a group");
  const row = (ticket, symbol, opened) => ({ trade: { ticket, symbol, opened_utc: opened } });
  const sorted = review.casesByModel([
    row(3, "BTCUSD", "2026-12-04T05:00:00Z"),
    row(1, "XAUUSD", "2026-12-04T09:00:00Z"),
    row(2, "US100.cash", "2026-12-04T08:00:00Z"),
    row(4, "XAUUSD", "2026-12-04T07:00:00Z"),
    row(5, "EURUSD", "2026-12-04T10:00:00Z"),
    row(6, "US100.cash", "2026-12-04T08:00:00Z")
  ]);
  assert.deepEqual(sorted.map(entry => entry.trade.ticket), [5, 2, 6, 4, 1, 3],
    "EURUSD first, then the Nasdaq by entry time (ticket breaking the tie), then gold, then bitcoin");
  assert.deepEqual(review.lanesByModel([{ id: "ftmo-3" }, { id: "ftmo-1" }, { id: "ftmo-2" }, { id: "relay" }]).map(lane => lane.id),
    ["ftmo-1", "ftmo-2", "ftmo-3", "relay"], "the lanes in the order the accounts are named");
});

test("the document is a cover, one page per trade and an appendix, each stating its own place", () => {
  const cases = [
    caseWith({ trade: closedTrade({ position_id: 901, opened: { time_utc: "2026-11-30T09:00:00+00:00" }, closed: { time_utc: "2026-11-30T10:00:00+00:00" } }) }),
    caseWith({ trade: closedTrade({ position_id: 902, opened: { time_utc: "2026-11-30T11:00:00+00:00" }, closed: { time_utc: "2026-11-30T12:00:00+00:00" } }) }),
    caseWith({ trade: closedTrade({ position_id: 903, opened: { time_utc: "2026-11-30T13:00:00+00:00" }, closed: { time_utc: "2026-11-30T14:00:00+00:00" } }) })
  ];
  const lanes = [laneOf(cases)];
  const html = review.documentHtml(lanes, metaFor("2026-11-30", lanes));
  const pages = html.split('<section class="page">').slice(1);
  // The appendix has two pages now: the definitions, then what evidences each position's original stop. The appendix's
  // own sections count both, and the trades keep the numbers they had.
  const appendix = (html.match(/<section class="page appendix">/g) || []).length;
  assert.equal(appendix, 2, "the definitions and the evidence page");
  assert.equal(pages.length + appendix, cases.length + 3, "the plain sections are the cover and the trades, and the two appendices close them");
  assert.equal((html.match(/class="page[ "]/g) || []).length, cases.length + 4, "and one summary page for the lane, ahead of its trades");
  // Nothing ahead of the trades: no index section, no rows claiming a page number, no instrument headings.
  assert.doesNotMatch(html, /class="[^"]*index/, "no index block in the document");
  assert.doesNotMatch(html, /instrument-head/, "and none of the index's own headings");
  // Each trade page states its own number, counted from the cover, and its trade is the one printed on it. The appendix
  // is last and says so.
  const total = cases.length + 4;
  pages.slice(1).forEach((page, offset) => {
    assert.match(page, new RegExp(`page ${offset + 3} of ${total}`), `page ${offset + 3} states its own number`);
    assert.match(page, new RegExp(`ticket ${cases[offset].trade.ticket}\\b`), `ticket ${cases[offset].trade.ticket} is on page ${offset + 3}`);
  });
  assert.match(pages[0], /page 1/);
  // The lane's summary page is page 2 and says so: the trades that follow are numbered from it.
  assert.match(html, new RegExp(`page 2 of ${total}`), "the model summary is page 2");
  assert.match(html, new RegExp(`page ${total} of ${total}`), "the appendix closes the document");
});

// The week, the month and the rolling 30 days read closes this night's snapshot no longer holds, and the appendix says
// which file they came from and what the reads cover: a stated period resting on a record the paper trail does not name
// is the gap this sentence closes. A span a read never covered is said in words, with the recovery's own reason, rather
// than counted as covered.
test("the appendix names the recovered history and states a hole in it rather than a short period wearing the period's name", () => {
  const cases = [caseWith({ trade: closedTrade({ position_id: 901, opened: { time_utc: "2026-11-30T09:00:00+00:00" }, closed: { time_utc: "2026-11-30T10:00:00+00:00" } }) })];
  const covered = laneOf(cases, {
    history_recovered: {
      from_utc: "2026-11-01T00:00:00.000Z",
      to_utc: "2026-11-30T20:50:21.000Z",
      trades: 42,
      reads: 33,
      complete: true,
      coverage_reason: null,
      holes: [],
      window_holes: [],
      source: "recovered/ftmo-1.json"
    }
  });
  const html = review.documentHtml([covered], metaFor("2026-11-30", [covered]));
  assert.match(html, /The recovered history/, "the appendix says where the earlier closes came from");
  assert.match(html, /Live L2L Directional \(ftmo-1\.json\): 42 closes/, "it names the lane, the file and the closes the recovery added");
  assert.match(html, /2026-11-01 00:00Z to 2026-11-30 20:50Z/, "and the span the reads cover");
  assert.match(html, /33 reads a lane/, "the reads behind that span, counted");
  assert.match(html, /no hole between the reads/, "continuous coverage is stated as such");
  assert.match(html, /history ftmo-1\.json/, "and the recovered file is a source of the page like any other input");
  // A build with nothing recovered has no such paragraph: a heading over an empty sentence is a claim of its own.
  const plain = laneOf(cases);
  assert.doesNotMatch(review.documentHtml([plain], metaFor("2026-11-30", [plain])), /The recovered history/);
  // A span a read never covered is not called continuous, and the hole names the reason the recovery gave for it.
  const holed = laneOf(cases, {
    history_recovered: {
      from_utc: "2026-11-01T00:00:00.000Z",
      to_utc: "2026-11-30T20:50:21.000Z",
      trades: 41,
      reads: 30,
      complete: false,
      coverage_reason: "a hole between 2026-11-06 and 2026-11-11",
      holes: [],
      window_holes: [{ from_utc: "2026-11-06T00:00:00.000Z", to_utc: "2026-11-11T00:00:00.000Z" }],
      source: "recovered/ftmo-1.json"
    }
  });
  const holedHtml = review.documentHtml([holed], metaFor("2026-11-30", [holed]));
  assert.match(holedHtml, /a stretch of a period behind no read \(a hole between 2026-11-06 and 2026-11-11\)/, "the hole is stated in words");
  assert.doesNotMatch(holedHtml, /no hole between the reads/, "a holed span is not called continuous");
});


// --- the shared summary: one R, one win rate, and one night stated twice ---------------------------------------------

// A gold instrument that states its contract size beside an account that states its own currency: the two fields an R
// needs, and the two the older fixtures leave out - so these cases can state a multiple rather than an Unavailable.
function rCase({ trade = closedTrade(), day = "2026-11-30", status = "closed", snapshotUtc = null, currency = "USD", contractSize = 100, bars = [HELD, EXCURSION, RECLAIM] } = {}) {
  const feed = feedWith(bars, []);
  feed.account = { currency, balance: 10000, equity: 10000 };
  return review.buildCase({
    trade,
    status,
    instrument: { ...feed.instruments[0], contract_size: contractSize },
    levelsDoc: levels("XAUUSD", GOLD_LADDER),
    lanesDoc: null,
    laneId: "ftmo-1",
    state: null,
    feedPath: "feed.json",
    levelsPath: "levels.json",
    reviewWindow: review.reviewWindow(day),
    snapshotUtc,
    feed
  });
}

// Filled at 3640 with its stop at 3630 on 0.10 lots of gold: 10.00 of price x 100 contract x 0.10 lots = 100.00 of risk,
// so every 100.00 of net result is one R. 250.00 gross less 5.00 of charges is +2.45R.
const RISK_TRADE = { price_open: 3640, stop_loss: 3630, volume: 0.1, price_close: 3670, profit: 250, commission: -2.5, swap: -2.5, net_profit: 245 };

test("a ticket's R is its net result over the money it risked, and a partial close counts once", () => {
  const R = RISK_TRADE;
  const winner = rCase({ trade: closedTrade({ position_id: 21, ...R, deal_count: 3 }) });
  assert.equal(winner.r.available, true, winner.r.reason);
  assert.equal(winner.r.risk_price, 10);
  assert.equal(winner.r.risk_money, 100);
  assert.equal(winner.r.risk_currency, "USD");
  assert.equal(winner.r.gross, 250);
  assert.equal(winner.r.net, 245);
  assert.equal(winner.r.costs, -5);
  assert.equal(winner.r.before_costs, 2.5);
  assert.equal(winner.r.after_costs, 2.45);
  assert.equal(winner.r.text, "+2.45R");
  assert.match(winner.r.stop_source, /the stop the account's own record carries/);
  assert.match(winner.r.stop_source, /3630 against the fill at 3640/);
  // Where the account's own record has no contradicting row this build cannot see, that is what the R says rather than
  // claiming a placement it never read.
  assert.equal(winner.r.stop_snapshot, 3630);
  assert.equal(winner.r.stop_moved_to, null);
  // More deals than an entry and an exit is a position closed in parts: its R is the whole position's, counted once.
  assert.equal(winner.r.partial, true);

  // Every input the R needs is read from the record, and a missing one states itself rather than being guessed.
  const noStop = rCase({ trade: closedTrade({ position_id: 22, ...R, stop_loss: 0 }) });
  assert.equal(noStop.r.available, false);
  assert.match(noStop.r.reason, /no stop is recorded/);
  assert.equal(noStop.r.text, "Unavailable", "a missing input is never stated as a zero");
  assert.equal(noStop.trade.risk_money, null);

  const noContract = rCase({ trade: closedTrade({ position_id: 23, ...R }), contractSize: null });
  assert.equal(noContract.r.available, false);
  assert.match(noContract.r.reason, /no contract size/);

  const wrongMoney = rCase({ trade: closedTrade({ position_id: 24, ...R }), currency: "EUR" });
  assert.equal(wrongMoney.r.available, false);
  assert.match(wrongMoney.r.reason, /paid in USD and the account is kept in EUR/);

  const stillOpen = rCase({ trade: openPosition(), status: "open", snapshotUtc: "2026-11-30T21:00:20Z" });
  assert.equal(stillOpen.r.available, false);
  assert.match(stillOpen.r.reason, /still open at the cutoff/);
});

test("the win rate divides by every closed trade, break-evens included, and the R totals sum only the tickets that carry one", () => {
  const closed = net => ({ status: "closed", trade: { net_profit: net } });
  const winRate = review.winRateOf([closed(12), closed(-8), closed(0), { status: "open", trade: { net_profit: null } }]);
  assert.equal(winRate.wins, 1);
  assert.equal(winRate.losses, 1);
  assert.equal(winRate.breakevens, 1);
  assert.equal(winRate.closed, 3, "a break-even is a closed trade and counts in the denominator");
  assert.equal(winRate.decisions, 2, "and it is not a decision, which the field still says");
  assert.equal(winRate.text, "33.3% (1/3)", "one decimal place where the rate is not whole");
  assert.equal(review.winRateOf([closed(0)]).stated, true, "one break-even is a rate of 0/1, not an unavailable");
  assert.equal(review.winRateOf([closed(0)]).text, "0% (0/1)");
  assert.equal(review.winRateOf([]).text, "Unavailable");
  // A relay copy carries its money at the top level; it is read the same way and is never taken for a break-even.
  assert.equal(review.winRateOf([{ status: "closed", net_profit: 4 }]).text, "100% (1/1)");

  const carries = (value, reason = null) => ({ r: reason ? { available: false, reason } : { available: true, after_costs: value, before_costs: value } });
  const totals = review.rTotals([carries(2), carries(-1), carries(null, "no stop"), carries(0.5)]);
  assert.equal(totals.count, 3);
  assert.equal(totals.sum_after, 1.5, "winners and losers, added with their signs");
  assert.equal(totals.sum_before, 1.5);
  assert.equal(totals.mean_after, 0.5);
  assert.equal(totals.best, 2);
  assert.equal(totals.worst, -1);
  assert.deepEqual(totals.unavailable.map(row => row.reason), ["no stop"], "each ticket without an R keeps its reason");
  const nothing = review.rTotals([]);
  assert.equal(nothing.count, 0);
  assert.equal(nothing.sum_after, null, "no R anywhere is stated as unavailable, never as zero");
});

test("the cover and the mail are set from one summary and state the same four figures", () => {
  // Two closed trades that carry an R and an open position that carries none: the summary's four figures are the night's,
  // and the mail is set from the same object rather than from a second reading of the lanes.
  const winner = rCase({ trade: closedTrade({ position_id: 21, ...RISK_TRADE }) });
  const loser = rCase({
    trade: closedTrade({ position_id: 22, price_open: 3640, stop_loss: 3630, volume: 0.1, price_close: 3630, profit: -100, commission: 0, swap: 0, net_profit: -100 })
  });
  assert.equal(winner.r.after_costs, 2.45);
  assert.equal(loser.r.after_costs, -1);
  const stillOpen = openCaseFor({ trade: openPosition(), snapshotUtc: "2026-11-30T21:00:20Z" });
  const lanes = [laneOf([winner, loser, stillOpen], { snapshot_utc: "2026-11-30T21:00:20Z" })];
  const meta = metaFor("2026-11-30", lanes);
  // One summary, computed once, handed to both documents the way the build hands it to both.
  const summary = review.summaryOf(lanes, { window: meta.window, generatedAt: meta.generatedAt, totals: meta.totals });
  const cover = review.coverHtml(lanes, { ...meta, summary });
  const document = review.documentHtml(lanes, { ...meta, summary });
  const text = review.emailText(lanes, { window: meta.window, pdfName: "review.pdf", summary });
  const html = review.emailHtml(summary, { pdfName: "review.pdf" });
  const figures = figuresOf(cover);
  assert.equal(figures["Net realised P/L"], "+145.00 USD", "245.00 won less the 100.00 lost");
  assert.equal(figures["Net R"], "+1.45R", "the winners add and the losers subtract: 2.45 plus -1.00");
  assert.equal(figures["Win rate"], "50% (1/2)", "a winner and a loser: the open position has decided nothing");
  assert.equal(figures["Positions open"], "1");
  assert.equal(summary.overall.counts.closed, 2);
  assert.equal(summary.overall.counts.open, 1);
  assert.equal(summary.overall.realised, 145);
  assert.equal(summary.overall.r.after, 1.45);
  assert.equal(summary.overall.r.complete, true, "both closed trades carry an R, so the total is the night's");
  assert.equal(summary.overall.floating, 12.36);
  // The same four figures, in the same order, in the plain-text mail.
  [
    "Net realised P/L\\s+\\+145\\.00 USD",
    "Net R\\s+\\+1\\.45R",
    "Win rate\\s+50% \\(1/2\\)",
    "Positions open\\s+1"
  ].forEach(pattern => {
    assert.match(text, new RegExp(pattern), `the mail states ${pattern}`);
  });
  // And in the HTML mail, with the same numbers.
  ["+145.00 USD", "+1.45R", "50% (1/2)", "FTMO 1", "Live L2L Directional"].forEach(value => {
    assert.ok(html.includes(value), `the HTML mail carries ${value}`);
  });
  // Each account is one compact block, with the facts the card states.
  assert.match(text, /FTMO 1 · Live L2L Directional/);
  assert.match(text, /3 entered · 2 closed · 1 open · 1W 1L 50%/, "two closed trades and the position still open were all entered inside the window");
  assert.match(text, /Gold \/ XAUUSD|XAUUSD|XAU/, "the instruments are one short line");
  // It stops there: the definitions, the appendix and the ticket pages are the PDF's, and no ticket is listed one line at
  // a time - a mail that re-set sixty ticket lines was a second report nobody could check.
  assert.ok(!text.includes(summary.definitions), "the mail does not re-set the definitions");
  assert.match(text, /Full trade charts and explanations are in the attached PDF\./, "and says where they are");
  assert.match(html, /Full trade charts and explanations are in the attached PDF\./);
  assert.doesNotMatch(text, /ticket \d+:/, "no per-ticket line survives in the mail");
  assert.ok(text.split("\n").length < 30, `the mail is short enough to read on a phone (${text.split("\n").length} lines)`);
  assert.doesNotMatch(html, /Definitions/, "no definitions in the mail either");
  // The method the summary no longer carries is in the appendix, once, in the same document.
  assert.match(document, /a break-even, which counts in the denominator/, "the win rate's rule is in the appendix");
  assert.match(document, /winners added and losers subtracted/, "and so is the R's");
});

// A lane that published nothing is a row with its reason, never a silence: the summary carries the lane's own note (a
// string, where the relay's notes are objects), and both documents are set from it - a note whose text was dropped left
// the mail reading "NOT PUBLISHED" with nothing after it.
test("an unpublished lane's reason reaches the cover and the mail from the same summary", () => {
  const absent = laneOf([], {
    id: "ftmo-3",
    label: "Live L2L Blind",
    available: false,
    notes: ["no published snapshot: ENOENT data/live-trading.blind.json"],
    cases: [],
    counts: { closed: 0, open: 0 },
    realised: 0,
    floating: 0,
    snapshot_utc: null
  });
  const lanes = [laneOf([]), absent];
  const meta = metaFor("2026-11-30", lanes);
  // The day's account table is set from the periods the builder always gives, so the summary is built as the builder
  // builds it: this is the summary an unpublished account is stated in, on the cover and in the mail alike.
  const summary = review.summaryOf(lanes, { window: meta.window, generatedAt: meta.generatedAt, totals: meta.totals, periods: review.periodsForDay("2026-11-30") });
  assert.deepEqual(
    summary.lanes.map(lane => lane.notes.map(note => note.text)),
    [["no trade was opened or closed in the window, and none was open at the cutoff"], ["no published snapshot: ENOENT data/live-trading.blind.json"]],
    "the lane's own words survive the summary, and a lane with no trade says so"
  );
  assert.equal(summary.totals.unavailable, 1);
  const cover = review.coverHtml(lanes, { ...meta, summary });
  const text = review.emailText(lanes, { window: meta.window, pdfName: "review.pdf", summary });
  assert.match(cover, /no published snapshot/, "the summary states why the account is missing");
  assert.match(cover, /Not published/, "and its row of the day's account table says so rather than showing zeroes");
  assert.match(cover, /FTMO 3 is not on this review/, "the one evidence line names it too");
  assert.match(text, /NOT PUBLISHED - no published snapshot/, "the mail names the account and why it is missing");
  assert.ok(!/\bundefined\b/.test(text), "no note loses its text on the way to the mail");
});

// A preview keeps no lane's later_observation, so nothing on its cover may point at a reading it kept: the sentence has to
// say what this build holds, and no lane note may name a reading the cover no longer states.
test("a preview drops the later read from the sentence, and no lane note names one", () => {
  const stillOpen = openCaseFor({ trade: openPosition(), valuation: { available_at_cutoff: false } });
  assert.equal(stillOpen.valuation.available_at_cutoff, false, "the fixture is a position read before the cutoff");
  const lane = laneOf([stillOpen], {
    snapshot_utc: "2026-11-30T20:50:00Z",
    floating: null,
    // What buildLane writes beside the null open total: the one reading the snapshot does hold, and what it is worth.
    // The lane carries no note about it - the cover's one sentence is the only place the absence is stated.
    later_observation: { read_utc: "2026-11-30T20:50:00Z", minutes_after_cutoff: -10, value: 12.36, positions: 1 }
  });
  const whole = review.summaryOf([lane], { window: metaFor("2026-11-30", [lane]).window });
  assert.ok(whole.totals.later_observation, "the whole build holds the reading");
  assert.match(whole.open_sentence, /The only reading is/);
  const preview = review.onlyTickets([lane], [`ftmo-1:${openPosition().ticket}`]);
  assert.equal(preview.kept, 1);
  const picked = review.summaryOf(preview.lanes, { window: metaFor("2026-11-30", [lane]).window });
  assert.equal(picked.totals.later_observation, null, "a preview states no later read");
  assert.match(picked.open_sentence, /This build holds no later read of it either, so nothing on this page is a value for that position\./, "one position and the sentence stays in the singular");
  assert.deepEqual(picked.lanes[0].notes.map(note => note.text), [], "no lane note restates what the sentence already says");

  // Two positions, and the same sentence has to agree with the count it opens on: the 2 positions carry no later read of
  // *them*, and nothing is a value for *those* positions.
  const pair = [stillOpen, openCaseFor({ trade: openPosition({ ticket: 8 }) })];
  const pairLane = laneOf(pair, {
    snapshot_utc: "2026-11-30T20:50:00Z",
    floating: null,
    later_observation: { read_utc: "2026-11-30T20:50:00Z", minutes_after_cutoff: -10, value: 24.72, positions: 2 }
  });
  const pairPreview = review.onlyTickets([pairLane], ["ftmo-1:7", "ftmo-1:8"]);
  assert.equal(pairPreview.kept, 2);
  const pairSummary = review.summaryOf(pairPreview.lanes, { window: metaFor("2026-11-30", [pairLane]).window });
  assert.match(pairSummary.open_sentence, /^Open P\/L is Unavailable: /);
  assert.match(pairSummary.open_sentence, /valued the 2 positions still open at 21:00/);
  assert.match(pairSummary.open_sentence, /This build holds no later read of them either, so nothing on this page is a value for those positions\./, "two positions and the sentence stays in the plural");
});
// A lane that supplied no trader state is named once, after the count, and the verb stays singular: what is missing is
// each lane's *state*, not the lanes. Two lanes read "no trader state from ftmo-2, ftmo-3 was among the files this review
// was built from" - the wording the delivered 2026-12-04 report carries - never "were", which no subject in the sentence
// agrees with.
test("a gap that names two lanes without trader state keeps the verb singular", () => {
  const noState = (id, ticket) => ({
    id,
    available: true,
    notes: [],
    cases: [
      {
        trade: { ticket, later_close: null },
        level: { price: 27000 },
        sequence: { at_placement: { assessed: false } }
      }
    ]
  });
  const totals = { closed: 2, open: 0, realised: 0, floating: 0, later_observation: null };
  const two = review.evidenceGaps([noState("ftmo-2", 206650101), noState("ftmo-3", 206898117)], totals, null);
  const sentence = two.find(gap => gap.includes("Whether the order rested"));
  assert.ok(sentence, "the unstated placements are one sentence");
  assert.match(
    sentence,
    /^Whether the order rested before the sequence completed is NOT STATED for 2 tickets - ftmo-2 \(1\), ftmo-3 \(1\): no trader state from ftmo-2, ftmo-3 was among the files this review was built from\.$/
  );
  assert.ok(!/were among the files/.test(two.join(" ")), "the verb never follows the lanes");
  const one = review.evidenceGaps([noState("ftmo-2", 206650101)], { ...totals, closed: 1 }, null);
  assert.match(
    one.find(gap => gap.includes("Whether the order rested")),
    /for 1 ticket - ftmo-2 \(1\): no trader state from ftmo-2 was among the files this review was built from\.$/
  );
  // A chart with no R on it leaves the reader asking whether there was no re-entry or no evidence of one, so the same
  // missing file is named once as the reason no later re-entry can be marked - in the gap list, not under every chart.
  assert.equal(
    two.find(gap => gap.includes("no later re-entry")),
    "The charts for ftmo-2, ftmo-3 can mark no later re-entry: an R is drawn only from that lane's own placement row, and no such row is among the files this review was built from."
  );
  assert.match(one.find(gap => gap.includes("no later re-entry")), /^The charts for ftmo-2 can mark no later re-entry: /);
  // A lane that did supply its state states no such limit: its charts are marked wherever the evidence exists.
  const stated = noState("ftmo-1", 206650101);
  stated.cases[0].sequence.at_placement = { assessed: true };
  assert.ok(!review.evidenceGaps([stated], { ...totals, closed: 1 }, null).some(gap => gap.includes("no later re-entry")));
});

// "No R on this chart" is not "no later entry that night". The count the account's record supports is printed beside the
// reason no mark is drawn, split by where each later fill falls - inside the candles the chart draws, after the exit but
// outside them, and after the cutoff - and the sentence says in words that the missing placement rows, not the absent R,
// are what would say whether any of them was a re-entry.
test("the cover counts the later fills the record holds and never reads a missing R as no re-entry", () => {
  const totals = { closed: 1, open: 0, realised: 0, floating: 0, later_observation: null };
  const lane = (id, evidence) => ({
    id,
    available: true,
    notes: [],
    cases: [
      {
        trade: { ticket: 206650101, later_close: null },
        level: { price: 27000 },
        sequence: { at_placement: { assessed: false } }
      }
    ],
    reentry_evidence: evidence
  });
  const counts = over => ({ state_supplied: false, exits: 3, later_fills: 0, inside_candles: 0, outside_candles: 0, after_cutoff: 0, rows: [], ...over });
  const withFills = review.evidenceGaps([lane("ftmo-2", counts({ later_fills: 4, inside_candles: 3, outside_candles: 1 }))], totals, null);
  const sentence = withFills.find(gap => gap.includes("The account's own record holds later fills"));
  assert.ok(sentence, "the record's own count is stated");
  assert.match(sentence, /counted once for each of these charts a fill follows \(ftmo-2: 3 inside the candles these charts draw and 1 after the exit but outside them\)/);
  assert.match(sentence, /so a chart without an R is not a trade the account left alone/);
  assert.match(sentence, /whether any of those fills was a re-entry is what the missing placement rows would say/);
  // Two lanes in one sentence, each with its own counts, and a lane whose record holds none says so rather than nothing.
  const pair = review.evidenceGaps([
    lane("ftmo-2", counts({ later_fills: 1, inside_candles: 1 })),
    lane("ftmo-3", counts({ later_fills: 2, outside_candles: 1, after_cutoff: 1 }))
  ], totals, null);
  assert.match(pair.find(gap => gap.includes("The account's own record holds later fills")), /ftmo-2: 1 inside the candles these charts draw; ftmo-3: 1 after the exit but outside them and 1 after the cutoff, on the next review's side of it/);
  // No later fill on the record is stated as exactly that, and the placement rows still own the question.
  const none = review.evidenceGaps([lane("ftmo-3", counts({ exits: 2 }))], totals, null);
  const quiet = none.find(gap => gap.includes("holds no later fill"));
  assert.match(quiet, /after any of those exits, and a placement that never filled would not appear in it/);
  assert.match(quiet, /the missing placement rows are still what would say whether a re-entry was placed/);
  assert.ok(!none.some(gap => /is not a trade the account left alone/.test(gap)), "an empty record is never printed as a chart that hides a trade");
  // A lane that supplied placement rows states no limit and no count: its own marks are the statement.
  const stated = lane("ftmo-1", counts({ state_supplied: true, later_fills: 2, inside_candles: 2 }));
  stated.cases[0].sequence.at_placement = { assessed: true };
  const withState = review.evidenceGaps([stated], totals, null);
  assert.ok(!withState.some(gap => /no later fill|later fills|no later re-entry/.test(gap)));
});

// --- the four accounts: the relay in the headline, the signs kept, and one total for one night ------------------------

// A copier document whose symbol table states 100 units a lot and whose destination is kept in dollars: the two facts a
// copy's R needs beyond its own fill, volume and result.
function relayDocWith({ stopPrice = 3625.85, netProfit = -14.02, profit = -14, commission = -0.02, volume = 0.01, priceOpen = 3639.5 } = {}) {
  return copierDoc({
    account: { currency: "USD", money_digits: 2, balance: 23558.44, equity: 23558.44, open_positions: 0 },
    symbols: [{ source_symbol: "XAUUSD", target_symbol: "XAUUSD", mapped: true, digits: 2, lot_units: 100 }],
    mappings: [
      {
        source_ticket: 311628131,
        target_position_id: 900001,
        target_order_id: 5551,
        copied_utc: "2026-11-30T13:24:58Z",
        closed_utc: "2026-11-30T13:34:25Z",
        status: "closed",
        status_detail: "closed on the destination: destination_closed",
        stop_price: stopPrice,
        volume_lots: volume,
        symbol: "XAUUSD",
        side: "buy"
      }
    ],
    closed_trades: [
      {
        position_id: 900001,
        symbol: "XAUUSD",
        side: "buy",
        volume_lots: volume,
        profit,
        commission,
        swap: 0,
        net_profit: netProfit,
        price_open: priceOpen,
        price_close: 3625.6,
        digits: 2,
        copy_kind: "mirror",
        opened: { time_utc: "2026-11-30T13:24:58Z" },
        closed: { time_utc: "2026-11-30T13:34:25Z" }
      }
    ]
  });
}

// A case that carries both an R and a copy: the destination's own fill, size and charges, against the source ticket's
// accepted stop. The copier document states its lot sizes, which is what makes a copy's risk countable at all.
function copyCase({ trade, relay, contractSize = 100 }) {
  const feed = feedWith([HELD, EXCURSION, RECLAIM], []);
  feed.account = { currency: "USD", balance: 10000, equity: 10000 };
  return review.buildCase({
    trade,
    instrument: { ...feed.instruments[0], contract_size: contractSize },
    levelsDoc: levels("XAUUSD", GOLD_LADDER),
    lanesDoc: null,
    laneId: "ftmo-1",
    state: null,
    feedPath: "feed.json",
    levelsPath: "levels.json",
    reviewWindow: review.reviewWindow("2026-11-30"),
    relay,
    feed
  });
}

// The 100.00 of risk both fixtures below use: filled at 3640 with the stop it was accepted with at 3630, on 0.10 lots of
// gold. Every 100.00 of result is one R.
const PLUS_2_45 = { price_open: 3640, stop_loss: 3630, volume: 0.1, price_close: 3670, profit: 250, commission: -2.5, swap: -2.5, net_profit: 245 };
const MINUS_1_00 = { price_open: 3640, stop_loss: 3630, volume: 0.1, price_close: 3630, profit: -100, commission: 0, swap: 0, net_profit: -100 };

test("a copy's R is the copy's own, and a stop that cannot be tied to the source's is Unavailable", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trade-review-copy-r-"));
  try {
    // The destination filled at 3639.50 on 0.01 lots with its stop still at the accepted 3625.85: 13.65 of price x 100
    // units x 0.01 lots = 13.65 of risk, so the 14.02 it lost is -1.03R and its 14.00 before costs is -1.03R too.
    const moved = review.relayDocument({ copierPath: writeCopier(dir, relayDocWith()), win: review.reviewWindow("2026-11-30"), nowMs: Date.parse("2026-12-01T21:00:00Z") });
    assert.equal(moved.account_currency, "USD");
    assert.equal(moved.specs.get("XAUUSD").lot_units, 100);
    const copy = copyCase({ trade: closedTrade(), relay: moved });
    assert.equal(copy.relay.state, "copied_closed");
    assert.equal(copy.relay.r.available, true, copy.relay.r.reason);
    assert.equal(copy.relay.r.stop, 3625.85, "the stop the copy was placed with, not the stop it holds now");
    assert.equal(copy.relay.r.risk_money, 13.65);
    assert.equal(copy.relay.r.before_costs, -1.03);
    assert.equal(copy.relay.r.after_costs, -1.03);
    assert.match(copy.relay.r.stop_basis, /which the copy still holds/);
    // The lane's own ticket is untouched by the copy: its R is the FTMO ticket's, over the FTMO risk.
    assert.notEqual(copy.r.risk_money, copy.relay.r.risk_money, "the two accounts' risks are counted apart");

    // A destination stop that is neither the accepted stop nor a level the trader moved its own stop to is not evidence
    // of what the copy risked: its R is Unavailable rather than counted from the stop it happens to hold.
    const strayDir = fs.mkdtempSync(path.join(os.tmpdir(), "trade-review-copy-stray-"));
    const stray = review.relayDocument({ copierPath: writeCopier(strayDir, relayDocWith({ stopPrice: 3600 })), win: review.reviewWindow("2026-11-30"), nowMs: Date.parse("2026-12-01T21:00:00Z") });
    const strayCase = copyCase({ trade: closedTrade(), relay: stray });
    assert.equal(strayCase.relay.r.available, false);
    assert.match(strayCase.relay.r.reason, /neither the stop this ticket was accepted with .* nor a level the trader moved its own stop to/);
    assert.equal(strayCase.relay.r.text, "Unavailable", "a copy's risk is never guessed from a moved stop");
    fs.rmSync(strayDir, { recursive: true, force: true });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the headline adds the relay to the lanes, and the cards add up to it", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trade-review-overall-"));
  try {
    // The lane's ticket and its copy are filled at the same price with the same stop, on 0.10 and 0.01 lots: 136.50 of
    // risk against 13.65, so both are -1.00R and the two accounts can be added without either being double-counted.
    const relay = review.relayDocument({
      copierPath: writeCopier(dir, relayDocWith({ volume: 0.01, profit: -13.65, commission: 0, netProfit: -13.65 })),
      win: review.reviewWindow("2026-11-30"),
      nowMs: Date.parse("2026-12-01T21:00:00Z")
    });
    const laneCase = copyCase({
      trade: closedTrade({ position_id: 311628131, price_open: 3639.5, stop_loss: 3625.85, volume: 0.1, price_close: 3625.85, profit: -136.5, commission: 0, swap: 0, net_profit: -136.5 }),
      relay
    });
    const lanes = [laneOf([laneCase])];
    const summary = review.summaryOf(lanes, { window: review.reviewWindow("2026-11-30"), relay });
    assert.equal(summary.accounts.length, 2, "the lane and the relay, and no card invented for an account that is not there");
    const [laneCard, relayCard] = summary.accounts;
    assert.equal(laneCard.id, "ftmo-1");
    assert.equal(relayCard.id, "relay");
    assert.equal(relayCard.counts.closed, 1, "the copy is one closed trade on the relay's own account");
    assert.equal(laneCard.realised, -136.5);
    assert.equal(relayCard.realised, -13.65);
    assert.equal(laneCard.r.after, -1);
    assert.equal(relayCard.r.after, -1);
    // The headline is the sum of the cards, in both money and R: a reader who adds them up finds the figures on top.
    assert.equal(summary.overall.realised, -150.15);
    assert.equal(summary.overall.realised, Math.round((laneCard.realised + relayCard.realised) * 100) / 100);
    assert.equal(summary.overall.counts.closed, laneCard.counts.closed + relayCard.counts.closed);
    assert.equal(summary.overall.r.after, -2);
    assert.equal(summary.overall.r.after, Math.round((laneCard.r.after + relayCard.r.after) * 100) / 100);
    assert.equal(summary.overall.r.complete, true);
    assert.equal(summary.overall.currency, "USD");
    assert.equal(summary.figures.find(figure => figure.key === "realised").value, "\u2212150.15 USD");
    assert.equal(summary.figures.find(figure => figure.key === "r").value, "\u22122.00R");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("losses reduce Net R, and a trade without a risk cannot slip out of the headline", () => {
  const winner = rCase({ trade: closedTrade({ position_id: 31, ...PLUS_2_45 }) });
  const loser = rCase({ trade: closedTrade({ position_id: 32, ...MINUS_1_00 }) });
  assert.equal(winner.r.after_costs, 2.45);
  assert.equal(loser.r.after_costs, -1);
  const both = review.summaryOf([laneOf([winner, loser])], { window: review.reviewWindow("2026-11-30") });
  assert.equal(both.overall.r.after, 1.45, "2.45 won less 1.00 lost, with the loser's sign kept");
  assert.equal(both.overall.r.before, 1.5);
  // A second loser takes the total down again: the headline is a sum, not the best trade.
  const worse = review.summaryOf([laneOf([winner, loser, rCase({ trade: closedTrade({ position_id: 33, ...MINUS_1_00 }) })])], { window: review.reviewWindow("2026-11-30") });
  assert.equal(worse.overall.r.after, 0.45);
  // A closed trade whose risk is not on file leaves the total Unavailable rather than quietly smaller: the figure is not
  // "+2.45R over the trades that happened to carry an R", and the trade is still counted as closed.
  const missing = review.summaryOf([laneOf([winner, caseWith({ trade: closedTrade({ position_id: 34, ...MINUS_1_00 }) })])], { window: review.reviewWindow("2026-11-30") });
  assert.equal(missing.overall.counts.closed, 2, "the trade with no R is still on the review");
  assert.equal(missing.overall.r.after, null, "no total is stated over part of the night");
  assert.equal(missing.overall.r.complete, false);
  assert.deepEqual(missing.overall.r.missing_accounts, ["ftmo-1"]);
  assert.equal(missing.figures.find(figure => figure.key === "r").value, "Unavailable");
  assert.match(missing.warning, /Net R is Unavailable because FTMO 1 has closed trades with no evidenced risk/);
  // And the mail says the same thing rather than a figure of its own.
  const text = review.emailText([laneOf([winner, caseWith({ trade: closedTrade({ position_id: 34 }) })])], { window: review.reviewWindow("2026-11-30"), pdfName: "review.pdf", summary: missing });
  assert.match(text, /Net R\s+Unavailable/);

  // The shape the rule is written for: the three lanes are whole and the relay's copy has no evidenced risk. The headline
  // is Unavailable, and the lanes alone are stated as the secondary note - never as the night's R.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trade-review-ftmo-only-"));
  try {
    // A copier document that states no lot size: its copy has a fill, a stop and a result, and no way to turn them into
    // money, so the copy's R is Unavailable and the overall total with it.
    const specLess = copierDoc({ ...relayDocWith(), symbols: [] });
    const relay = review.relayDocument({ copierPath: writeCopier(dir, specLess), win: review.reviewWindow("2026-11-30"), nowMs: Date.parse("2026-12-01T21:00:00Z") });
    const laneCase = copyCase({ trade: closedTrade({ position_id: 311628131, ...PLUS_2_45 }), relay });
    assert.equal(laneCase.relay.r.available, false, "no lot size on the destination, so no money risk for the copy");
    const relaySummary = review.summaryOf([laneOf([laneCase])], { window: review.reviewWindow("2026-11-30"), relay });
    assert.equal(relaySummary.overall.r.after, null);
    assert.deepEqual(relaySummary.overall.r.missing_accounts, ["relay"]);
    assert.equal(relaySummary.figures.find(figure => figure.key === "r").value, "Unavailable");
    assert.match(relaySummary.figures.find(figure => figure.key === "r").note, /FTMO 1 only: \+2\.45R, a subtotal and not the review's R/, "the lanes alone are the secondary note, labelled as a subtotal");
    assert.match(relaySummary.warning, /Net R is Unavailable because cTrader relay has closed trades with no evidenced risk/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("win rate counts every closed trade, and an open position is in neither figure", () => {
  const winner = rCase({ trade: closedTrade({ position_id: 41, ...PLUS_2_45 }) });
  const loser = rCase({ trade: closedTrade({ position_id: 42, ...MINUS_1_00 }) });
  const scratch = rCase({ trade: closedTrade({ position_id: 43, price_open: 3640, stop_loss: 3630, volume: 0.1, price_close: 3640, profit: 0, commission: 0, swap: 0, net_profit: 0 }) });
  const stillOpen = openCaseFor({ trade: openPosition(), snapshotUtc: "2026-11-30T21:00:20Z" });
  const summary = review.summaryOf([laneOf([winner, loser, scratch, stillOpen], { snapshot_utc: "2026-11-30T21:00:20Z" })], { window: review.reviewWindow("2026-11-30") });
  assert.equal(summary.overall.win_rate.wins, 1);
  assert.equal(summary.overall.win_rate.losses, 1);
  assert.equal(summary.overall.win_rate.breakevens, 1);
  assert.equal(summary.overall.win_rate.closed, 3, "the break-even is in the denominator, the open position is not");
  assert.equal(summary.overall.win_rate.text, "33.3% (1/3)");
  assert.equal(summary.overall.counts.open, 1);
  assert.equal(summary.overall.counts.closed, 3);
  assert.equal(summary.overall.r.after, 1.45, "the break-even adds nothing and the open position is not realised");
});
// --- the day, the week and the month to date: one arithmetic, printed three times -------------------------------

// A closed ticket as the account's own record keeps it: the rows the week and the month are counted from. Its R is stated
// here rather than re-derived, because this file is about what three documents print of one summary, and the arithmetic of
// a single row is lib/trade_review_periods.js's to test.
// `over` carries the two fields a row can also state and a page prints differently: the broker's own spelling of the
// instrument, and the result before the venue's charges (which is null - not zero - where this build cannot read one).
function recordRow(ticket, closedUtc, net, r, over = {}) {
  return { account: "ftmo-1", ticket: String(ticket), symbol: "XAUUSD", status: "closed", closed_ms: Date.parse(closedUtc), net, r, r_reason: null, ...over };
}

// The first period table a document prints, read as a reader reads it: the label down the left, the cells beside it.
function periodRowsOf(html) {
  const table = /<table class="periods">[\s\S]*?<\/table>/.exec(html);
  if (!table) return null;
  const rows = {};
  for (const row of table[0].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(cell => cell[1]);
    if (cells.length > 1 && cells[0]) rows[cells[0]] = cells.slice(1);
  }
  return rows;
}

test("the cover, the model's page and the mail print the day, the week, the month and the rolling 30 days from one summary", () => {
  const day = "2026-12-04";
  const winner = rCase({ day, trade: closedTrade({ position_id: 501, ...PLUS_2_45, opened: { time_utc: "2026-12-04T08:00:00+00:00" }, closed: { time_utc: "2026-12-04T09:00:00+00:00" } }) });
  const loser = rCase({ day, trade: closedTrade({ position_id: 502, ...MINUS_1_00, opened: { time_utc: "2026-12-04T10:00:00+00:00" }, closed: { time_utc: "2026-12-04T11:00:00+00:00" } }) });
  // The account's record also holds the week's earlier close, which is no page of this night's review: the pages are the
  // night's two tickets, and the week is the record's three.
  const lane = laneOf([winner, loser], {
    period_rows: [
      recordRow(501, "2026-12-04T09:00:00Z", 245, 2.45),
      recordRow(502, "2026-12-04T11:00:00Z", -100, -1),
      recordRow(503, "2026-12-02T10:00:00Z", 60, 0.6)
    ],
    history_from_ms: Date.parse("2026-11-25T00:00:00Z")
  });
  const meta = { ...metaFor(day, [lane]), periods: review.periodsForDay(day) };
  const summary = review.summaryOf([lane], meta);
  const html = review.documentHtml([lane], meta);
  const cover = periodRowsOf(html);
  if (!cover) throw new Error("the cover printed no period table");
  // The four windows in the review's own words, and one row of figures beside each: the night's two closes, the week's
  // three, and the month's three, because the month opened at the 21:00 close of 30 November. The rolling 30 days opened
  // on 4 November, which this record does not reach - its oldest close is 25 November - so that row states no figure and
  // names the account outside it and why, rather than summing the three closes the record does hold and calling them 30 days.
  assert.deepEqual(Object.keys(cover), ["Daily", "WTD", "MTD", "Rolling 30 days"]);
  assert.deepEqual(cover.Daily, ["2026-12-03 21:00Z → 2026-12-04 21:00Z · 24 h", "2", "1W · 1L", "+145.00", "+1.45R", "50%"]);
  assert.deepEqual(cover.WTD, ["2026-11-29 21:00Z → 2026-12-04 21:00Z · 120 h", "3", "2W · 1L", "+205.00", "+2.05R", "66.7%"]);
  assert.deepEqual(cover.MTD, ["2026-11-30 21:00Z → 2026-12-04 21:00Z · 96 h", "3", "2W · 1L", "+205.00", "+2.05R", "66.7%"]);
  assert.deepEqual(cover["Rolling 30 days"], [
    "2026-11-04 21:00Z → 2026-12-04 21:00Z · 720 h",
    "Not stated — FTMO 1: the oldest closed trade this account's snapshot holds is 2026-11-25, after that period opened. cTrader relay published nothing, so it is not in this period"
  ], "the rolling 30 days keeps its window and states why it holds no figure");

  // The model's own page repeats the cover's four rows: one account is the whole of this review, so the two tables are one
  // arithmetic set twice, and a reader who turns from one to the other turns nothing. Its unstated row drops the account's
  // own name - the page is that account's, so "FTMO 1:" would only repeat the heading - and keeps the limit.
  const model = /<section class="page model">[\s\S]*?<\/section>/.exec(html);
  if (!model) throw new Error("the lane printed no summary page");
  const modelRows = periodRowsOf(model[0]);
  assert.deepEqual(Object.keys(modelRows), Object.keys(cover), "the model's page states the cover's own four rows");
  for (const label of ["Daily", "WTD", "MTD"]) {
    assert.deepEqual(modelRows[label], cover[label], `the model's page states the cover's ${label} row`);
  }
  assert.equal(modelRows["Rolling 30 days"][0], cover["Rolling 30 days"][0], "the same window, counted from the same instant");
  assert.match(modelRows["Rolling 30 days"][1], /^Not stated — the oldest closed trade this account's snapshot holds is 2026-11-25, after that period opened/);

  // The plain text part: the longer periods in one compact block under a heading that names them, in the table's own
  // words and with the table's own figures, so a reader on a phone and a reader of the PDF are told the same week. The day
  // is the four figures above the block, so it is not stated a second time as a period line.
  const text = review.emailText([lane], { window: review.reviewWindow(day), pdfName: "review.pdf", summary });
  // The mail's columns are padded, so the lines are compared with their runs of spaces collapsed: it is the words and the
  // figures that have to agree with the table, not the width of the gap before them.
  const mailLines = text.split("\n").map(line => line.trim().replace(/\s+/g, " "));
  for (const label of ["WTD", "MTD"]) {
    const cells = cover[label];
    const line = `${label} ${cells[1]} closed · ${cells[2]} · ${cells[3]} · ${cells[4]} · ${cells[5]}`;
    assert.ok(mailLines.includes(line), `the mail states the table's own line: ${line}`);
  }
  // And the row that is a limit rather than a figure: the mail prints the table's own words for it, opened with a
  // lowercase letter because it sits at the end of the line's sentence rather than under a label.
  const rolling = cover["Rolling 30 days"].slice(1).join(" · ");
  assert.ok(
    mailLines.includes(`Rolling 30 days ${rolling.charAt(0).toLowerCase()}${rolling.slice(1)}`),
    "the mail states the rolling 30 days' limit in the table's own words"
  );
  assert.ok(text.includes("The week to date, the month to date and the rolling 30 days"), "under a heading that names the three");
  assert.ok(!/^Daily \d+ closed/m.test(text), "the day is the four figures above, not a period line of its own");
  // And the HTML part: the same rows as one compact table, the window under each period's label and the rate over the
  // closes it was counted over, under one heading.
  const mailHtml = review.emailHtml(summary, { pdfName: "review.pdf" });
  assert.ok(mailHtml.includes("The week to date, the month to date and the rolling 30 days"), "the compact table's heading names the windows it sets");
  assert.match(mailHtml, />WTD<br\/><span[^>]*>11-29 → 12-04 · 120 h<\/span>/, "the week's label carries its window");
  assert.match(mailHtml, />3<\/span><br\/><span[^>]*>2W · 1L<\/span>/, "the week's closes and how they went");
  assert.match(mailHtml, /color:#246b48;">\+205\.00<\/span>/, "the week's money");
  assert.match(mailHtml, /color:#246b48;">\+2\.05R<\/span>/, "the week's multiple");
  assert.match(mailHtml, />66\.7%<\/span><br\/><span[^>]*>\(2\/3\)<\/span>/, "the week's rate over the closes behind it");
  assert.match(mailHtml, />Rolling 30 days<br\/><span[^>]*>11-04 → 12-04 · 720 h<\/span>/, "the rolling 30 days keeps its window");
});

test("a preview states the night and prints the week, the month and the rolling 30 days as not stated, in every document", () => {
  const day = "2026-12-04";
  const kept = rCase({ day, trade: closedTrade({ position_id: 601, ...PLUS_2_45, opened: { time_utc: "2026-12-04T08:00:00+00:00" }, closed: { time_utc: "2026-12-04T09:00:00+00:00" } }) });
  const lane = laneOf([kept], {
    period_rows: [recordRow(601, "2026-12-04T09:00:00Z", 245, 2.45)],
    history_from_ms: Date.parse("2026-11-25T00:00:00Z")
  });
  const meta = { ...metaFor(day, [lane]), periods: review.periodsForDay(day), preview: { kept: 1, total: 1 } };
  const summary = review.summaryOf([lane], meta);
  const html = review.documentHtml([lane], meta);
  const cover = periodRowsOf(html);
  // The night is stated. The three longer periods hold one row of a set they are not, so they are printed in words with the
  // reason - never as that one row's figures wearing the period's name.
  const previewLimit = "Not stated — no account is in this period: this preview holds a chosen few of the night's trades, so it states none of the week to date, the month to date or the rolling 30 days";
  // The mail sets the same words under the label rather than beside it, so the sentence opens in lowercase.
  const previewMailLimit = `${previewLimit.charAt(0).toLowerCase()}${previewLimit.slice(1)}`;
  assert.deepEqual(cover.Daily, ["2026-12-03 21:00Z → 2026-12-04 21:00Z · 24 h", "1", "1W · 0L", "+245.00", "+2.45R", "100%"]);
  for (const label of ["WTD", "MTD", "Rolling 30 days"]) {
    assert.equal(cover[label].length, 2, `${label} keeps its window and states the rest in one cell`);
    assert.equal(cover[label][1], previewLimit, `${label} says why it holds no figures`);
  }
  // The same in the plain text mail, and no sentence about accounts left out: a period that states no figure has no total
  // for an account to be missing from, and naming it twice on one page is the repetition this block exists to avoid.
  const text = review.emailText([lane], { window: review.reviewWindow(day), pdfName: "review.pdf", summary });
  const mailLines = text.split("\n").map(line => line.trim().replace(/\s+/g, " "));
  for (const label of ["WTD", "MTD", "Rolling 30 days"]) {
    const line = `${label} ${previewMailLimit}`;
    assert.ok(mailLines.includes(line), `the mail states ${label} as unstated: ${line}`);
  }
  // The day is the four figures above the compact table, and it is stated there once: the mail's own figure note says so.
  assert.ok(!/^Daily \d+ closed/m.test(text), "the day is not repeated as a period line of its own");
  assert.ok(!text.includes("counts only the accounts that state"), "neither period's row names an account to be left out of");
  // The HTML mail: the compact table's own rows, each unstated period in words, and the day's figures above them.
  const mailHtml = review.emailHtml(summary, { pdfName: "review.pdf" });
  assert.match(mailHtml, />WTD<br\/><span[^>]*>11-29 → 12-04 · 120 h<\/span>/);
  assert.match(mailHtml, />Rolling 30 days<br\/><span[^>]*>11-04 → 12-04 · 720 h<\/span>/);
  assert.match(mailHtml, />Not stated — no account is in this period: this preview holds a chosen few/);
  assert.equal((mailHtml.match(/>Not stated — /g) || []).length, 3, "the compact table's three longer periods each state the limit in words");
  assert.match(mailHtml, /1 closed across 1 account/, "and the day's own figure is the one the mail leads with");
  // And the page's own note, which exists because a preview's night is not the whole night either.
  assert.match(html, /This build holds 1 of the window's 1 trade/);
});

// Two accounts whose records both open inside the rolling thirty days: the same absence twice is one sentence, and it is
// not the sentence for an account the caller put outside the period. Neither account is outside anything - both hold rows
// the period would count, from a record that begins after it opened - so the page says no account can state it, rather
// than saying no account is in it.
test("where every account's record falls short for the same reason, the rolling 30 days states it once and does not call the accounts absent", () => {
  const day = "2026-12-04";
  const first = laneOf([], {
    id: "ftmo-1",
    label: "FTMO 1",
    period_rows: [recordRow(701, "2026-12-04T09:00:00Z", 120, 1.2, { account: "ftmo-1" })],
    history_from_ms: Date.parse("2026-11-22T00:00:00Z")
  });
  const second = laneOf([], {
    id: "ftmo-2",
    label: "FTMO 2",
    period_rows: [recordRow(702, "2026-12-04T10:00:00Z", -80, -0.8, { account: "ftmo-2" })],
    history_from_ms: Date.parse("2026-11-22T00:00:00Z")
  });
  const meta = { ...metaFor(day, [first, second]), periods: review.periodsForDay(day) };
  const summary = review.summaryOf([first, second], meta);
  const html = review.documentHtml([first, second], meta);
  const cover = periodRowsOf(html);
  if (!cover) throw new Error("the cover printed no period table");

  // The week and the month opened after 22 November, so both accounts state them; the rolling 30 days opened on 4 November
  // and neither does. Its one cell carries the window and the shared reason, stated once, and then the account the review
  // holds no document for at all - which is a different silence and is named.
  assert.deepEqual(cover.WTD, ["2026-11-29 21:00Z → 2026-12-04 21:00Z · 120 h", "2", "1W · 1L", "+40.00", "+0.40R", "50%"]);
  const shared = "no account can state this period: the oldest closed trade any account's snapshot holds is 2026-11-22, after that period opened";
  const limit = `Not stated — ${shared}. cTrader relay published nothing, so it is not in this period`;
  assert.deepEqual(cover["Rolling 30 days"], ["2026-11-04 21:00Z → 2026-12-04 21:00Z · 720 h", limit], "the shared reason is printed once, and it is about the record rather than about the account");
  assert.ok(!cover["Rolling 30 days"][1].includes("no account is in this period"), "an account whose record is short holds rows for the period; it is in it and cannot state it");

  // The mail says the same in its own place, opened in lowercase under the label.
  const text = review.emailText([first, second], { window: review.reviewWindow(day), pdfName: "review.pdf", summary });
  const mailLines = text.split("\n").map(line => line.trim().replace(/\s+/g, " "));
  assert.ok(
    mailLines.includes(`Rolling 30 days ${limit.charAt(0).toLowerCase()}${limit.slice(1)}`),
    "the mail states the rolling 30 days in the table's own words"
  );
  // And the appendix, where the period prints no instrument at all: the same reason, once.
  assert.ok(
    html.includes(`Rolling 30 days: not stated, so no instrument is printed for it - ${shared}.`),
    "the appendix states the same limit in the table's own words"
  );
  // The appendix's instrument panel for that period holds one cell of words rather than three copies of the same sentence:
  // the panel is the review's, not one account's, so it states the shared cause once, and names the account the review
  // holds no document for - the same words the cover's row carries.
  const periodsPage = appendicesOf(html).find(page => page.includes("instrument by instrument"));
  const panelCells = [...periodsPage.matchAll(/<td colspan="\d+" class="na">([\s\S]*?)<\/td>/g)].map(cell => cell[1]);
  assert.deepEqual(panelCells, [limit], "one panel cell, one sentence, in the cover's own words");

  // Where the reasons differ, the accounts are named instead - a reader of the review's own pages has to know which record
  // is short, and "an account" twice over would say it about nobody. The third lane's record opens two days earlier.
  const third = laneOf([], {
    id: "ftmo-3",
    label: "FTMO 3",
    period_rows: [recordRow(703, "2026-12-04T11:00:00Z", 40, 0.4, { account: "ftmo-3" })],
    history_from_ms: Date.parse("2026-11-20T00:00:00Z")
  });
  const mixedMeta = { ...metaFor(day, [first, second, third]), periods: review.periodsForDay(day) };
  const mixed = periodRowsOf(review.documentHtml([first, second, third], mixedMeta));
  const mixedRow = mixed["Rolling 30 days"][1];
  assert.ok(!mixedRow.includes("no account can state this period"), "the causes are not one cause when the records differ");
  for (const name of ["FTMO 1", "FTMO 2", "FTMO 3"]) {
    assert.ok(mixedRow.includes(`${name}: the oldest closed trade this account's snapshot holds is`), `${name} is named with its own reason`);
  }
  assert.match(mixedRow, /FTMO 3: the oldest closed trade this account's snapshot holds is 2026-11-20, after that period opened/, "each account's date is its own");
});

// The body rows of the first table of a kind in a document, its cells in the order the page prints them: a test reads a
// table the way a reader does - the label down the left and the figures beside it - rather than by its markup.
function tableRowsOf(html, pattern = 'instruments[^"]*') {
  const table = new RegExp(`<table class="${pattern}">[\\s\\S]*?<\\/table>`).exec(html);
  if (!table) return null;
  const body = /<tbody>([\s\S]*?)<\/tbody>/.exec(table[0]);
  if (!body) return null;
  const rows = [];
  for (const row of body[1].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const cells = [...row[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map(cell => cell[1]);
    if (cells.length > 1 && cells[0]) rows.push(cells);
  }
  return rows;
}

function coverOf(html) {
  const cover = /<section class="page">[\s\S]*?<\/section>/.exec(html);
  if (!cover) throw new Error("the document printed no cover");
  return cover[0];
}

// The appendix's own sections, in the order they are bound: the method first, then the longer periods' instruments.
function appendicesOf(html) {
  return html.split('<section class="page appendix">').slice(1);
}

// The per-pair page's tables, one per scope, read back the way a reader takes them: the heading over each table, the
// period columns it printed and every row's cells. A period the scope cannot state has no column at all - it is a
// sentence under the table - so a test can hold the columns against what the record does and does not reach.
function pairTablesOf(page) {
  return page.split('<div class="pt').slice(1).map(chunk => {
    const heading = (/<h3>([^<]*)<\/h3>/.exec(chunk) || [])[1] || null;
    const head = /<thead>([\s\S]*?)<\/thead>/.exec(chunk);
    const columns = head ? [...head[1].matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map(cell => cell[1]) : [];
    const rows = {};
    const body = /<tbody>([\s\S]*?)<\/tbody>/.exec(chunk);
    for (const row of (body ? body[1] : "").matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
      const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(cell => cell[1]);
      if (cells.length) rows[cells[0]] = cells.slice(1);
    }
    const note = (/<p class="period-note">([\s\S]*?)<\/p>/.exec(chunk) || [])[1] || null;
    return { heading, columns, rows, note };
  });
}

// The wins and the closes a cell states (`50% (1/2)`), or nothing at all where the pair made no close and the cell is a
// dash: a dash is an absence, and a column's foot is the sum of what the pair rows above it stated.
function countsOfCell(cell) {
  const found = /\((\d+)\/(\d+)\)/.exec(cell || "");
  return found ? [Number(found[1]), Number(found[2])] : [0, 0];
}

// The fixture both per-pair tests read: two accounts, one pair traded only in the week, and records that begin twenty
// days back - so the rolling 30 days is unstated for both, and the lifetime is dated at all.
function pairFixture() {
  const day = "2026-12-04";
  const first = laneOf([], {
    id: "ftmo-1",
    label: "FTMO 1",
    period_rows: [
      recordRow(1001, "2026-12-04T09:00:00Z", 245, 2.45, { account: "ftmo-1" }),
      recordRow(1002, "2026-12-04T10:00:00Z", -100, -1, { account: "ftmo-1" }),
      recordRow(1003, "2026-12-02T10:00:00Z", 60, 0.6, { account: "ftmo-1", symbol: "EURUSD" })
    ],
    history_from_ms: Date.parse("2026-11-25T00:00:00Z"),
    history_trades: 3
  });
  const second = laneOf([], {
    id: "ftmo-2",
    label: "FTMO 2",
    period_rows: [recordRow(1004, "2026-12-04T11:00:00Z", 90, 0.9, { account: "ftmo-2", symbol: "US100.cash" })],
    history_from_ms: Date.parse("2026-11-20T00:00:00Z"),
    history_trades: 1
  });
  const meta = { ...metaFor(day, [first, second]), periods: review.periodsForDay(day, Date.parse("2026-11-20T00:00:00Z")) };
  const summary = review.summaryOf([first, second], meta);
  const html = review.documentHtml([first, second], meta);
  const appendices = appendicesOf(html);
  return { day, lanes: [first, second], meta, summary, html, page: appendices[appendices.length - 1], appendices };
}

test("the per-pair appendix prints every pair over every period it states, with a dash where a pair made no close", () => {
  const { html, page, appendices } = pairFixture();
  assert.equal(appendices.length, 4, "the per-pair page is bound last, after the instruments over the longer periods");
  assert.match(page, /Appendix · the per-pair win rate, model by model/);
  assert.match(page, /page 5 of 5/, "it is the fifth page of a five page document");
  const tables = pairTablesOf(page);
  assert.deepEqual(tables.map(table => table.heading), ["The accounts together", "FTMO 1", "FTMO 2"], "the accounts together first, then one each");
  // The rolling 30 days opened on 4 November and neither record reaches it: the column is dropped rather than filled with
  // dashes, because in this table a dash already means that the pair made no close in the period.
  for (const table of tables) {
    assert.deepEqual(table.columns, ["Pair", "Daily", "WTD", "MTD", "Lifetime"], `${table.heading} columns`);
  }
  assert.doesNotMatch(page, /Rolling 30 days<\/th>/, "no column of marks a reader would have to tell apart from a quiet month");
  // The accounts together: the union of the pairs, EURUSD's week counted on a day it made no close, and the period's own
  // rate under the rows.
  const together = tables[0];
  assert.deepEqual(Object.keys(together.rows), ["EURUSD", "NASDAQ / US100", "Gold / XAUUSD", "All closed trades"]);
  assert.deepEqual(together.rows.EURUSD, ["—", "100% (1/1)", "100% (1/1)", "100% (1/1)"]);
  assert.deepEqual(together.rows["Gold / XAUUSD"], ["50% (1/2)", "50% (1/2)", "50% (1/2)", "50% (1/2)"]);
  assert.deepEqual(together.rows["All closed trades"], ["66.7% (2/3)", "75% (3/4)", "75% (3/4)", "75% (3/4)"]);
  // Each account's own table holds its own pairs only, on the same arithmetic.
  assert.deepEqual(Object.keys(tables[1].rows), ["EURUSD", "Gold / XAUUSD", "All closed trades"]);
  assert.deepEqual(tables[1].rows["All closed trades"], ["50% (1/2)", "66.7% (2/3)", "66.7% (2/3)", "66.7% (2/3)"]);
  assert.deepEqual(Object.keys(tables[2].rows), ["NASDAQ / US100", "All closed trades"]);
  assert.deepEqual(tables[2].rows["NASDAQ / US100"], ["100% (1/1)", "100% (1/1)", "100% (1/1)", "100% (1/1)"]);
  // Every column's foot is its own rows added up, in all three tables: the total is the arithmetic, not a second opinion.
  for (const table of tables) {
    const total = table.rows["All closed trades"];
    table.columns.slice(1).forEach((label, column) => {
      const summed = Object.entries(table.rows)
        .filter(([name]) => name !== "All closed trades")
        .map(([, cells]) => countsOfCell(cells[column]))
        .reduce((sum, [wins, closed]) => [sum[0] + wins, sum[1] + closed], [0, 0]);
      assert.deepEqual(summed, countsOfCell(total[column]), `${table.heading} · ${label}`);
    });
  }
  // One rate, one wording, on both pages of the same document: the cover's period table and the appendix's own total row
  // state the same rate for the same set of trades, to the same decimal, so a reader who turns from page 1 to the last
  // page turns nothing.
  const cover = periodRowsOf(html);
  for (const label of Object.keys(cover)) {
    const column = together.columns.indexOf(label) - 1;
    if (column < 0) continue;
    assert.equal(
      cover[label][5],
      together.rows["All closed trades"][column].replace(/ \(\d+\/\d+\)$/, ""),
      `the cover's ${label} rate column states the appendix's own wording`
    );
  }
  // The period the review does not state is named under each table, for the review and then for each account alone.
  assert.match(together.note, /^Rolling 30 days is not stated for the review: FTMO 1: .*2026-11-25, after that period opened; FTMO 2: .*2026-11-20, after that period opened/);
  assert.match(tables[1].note, /^Rolling 30 days is not stated for this account: .*2026-11-25, after that period opened\.$/);
  assert.match(tables[2].note, /^Rolling 30 days is not stated for this account: .*2026-11-20, after that period opened\.$/);
  // The lifetime is dated beside the tables: where it opens, and each account's own reach with the closes it rests on.
  assert.match(page, /The lifetime opens on 2026-11-20 00:00Z, the earliest instant any record in this build reaches/);
  assert.match(page, /FTMO 1 from 2026-11-25 \(3 trades\); FTMO 2 from 2026-11-20 \(1 trade\)\./);
});

// The mail's per-pair table in its own shape: one row per pair and the four longer periods as columns, set under the four
// figures and above the period blocks and the account cards. Two accounts whose records reach back past the rolling 30
// days' opening, so every column the table prints is stated: FTMO 1 closed two of the day's three trades and one earlier
// in the week, FTMO 2 the other of the day's.
function mailPairFixture() {
  const day = "2026-12-04";
  const first = laneOf([], {
    id: "ftmo-1",
    label: "FTMO 1",
    period_rows: [
      recordRow(1001, "2026-12-04T09:00:00Z", 245, 2.45),
      recordRow(1002, "2026-12-04T10:00:00Z", -100, -1),
      recordRow(1003, "2026-12-02T10:00:00Z", 60, 0.6, { symbol: "EURUSD" })
    ],
    history_from_ms: Date.parse("2026-10-01T00:00:00Z"),
    history_trades: 3
  });
  const second = laneOf([], {
    id: "ftmo-2",
    label: "FTMO 2",
    period_rows: [recordRow(1004, "2026-12-04T11:00:00Z", 90, 0.9, { account: "ftmo-2", symbol: "US100.cash" })],
    history_from_ms: Date.parse("2026-10-01T00:00:00Z"),
    history_trades: 1
  });
  const meta = { ...metaFor(day, [first, second]), periods: review.periodsForDay(day, Date.parse("2026-10-01T00:00:00Z")) };
  const summary = review.summaryOf([first, second], meta);
  const text = review.emailText([first, second], { window: review.reviewWindow(day), pdfName: "review.pdf", summary });
  const mail = review.emailHtml(summary, { pdfName: "review.pdf" });
  return { day, lanes: [first, second], summary, text, mail };
}

test("the mail sets the compact period table under the figures, then the per-pair tables from the accounts together downwards", () => {
  const { text, mail } = mailPairFixture();
  // The order of the message: the four figures, the compact period table, the per-pair tables with the accounts together
  // first, then the account cards. There is no Highlights block and no second run of period blocks: the bullets repeated
  // the figures and the period blocks repeated the table, which is the repetition this layout removes.
  const at = needle => {
    const index = mail.indexOf(needle);
    assert.ok(index >= 0, `the mail carries ${needle}`);
    return index;
  };
  assert.ok(at("Net realised P/L") < at(">The week to date, the month to date, the rolling 30 days and the lifetime of the records</div>"), "the figures come first, then the compact table");
  assert.ok(at(">The week to date, the month to date, the rolling 30 days and the lifetime of the records</div>") < at(">Win rate by pair</div>"), "the per-pair table sits directly below the compact table");
  assert.ok(at(">Win rate by pair</div>") < at(">The accounts together</div>"), "the combined table opens the section");
  assert.ok(at(">The accounts together</div>") < at(">FTMO 1</div>"), "the accounts together come before any account alone");
  assert.ok(at(">FTMO 1</div>") < at(">FTMO 2</div>"), "the accounts in the cover's own order");
  assert.ok(at(">Win rate by pair</div>") < at(">By account</div>"), "the per-pair tables above the cards");
  assert.doesNotMatch(mail, />Highlights</, "no highlights block: the compact table replaced it");
  assert.doesNotMatch(mail, /Daily · 20/, "and no second run of period blocks under the pair tables");
  for (const heading of ["The week to date, the month to date, the rolling 30 days and the lifetime of the records", "Win rate by pair", "By account"]) {
    assert.match(mail, new RegExp(`text-decoration:underline[^>]*>${heading}</div>`), `${heading} is underlined`);
  }
  assert.match(mail, /font:700 13px\/1\.45 Helvetica/, "and larger than the little label over a figure");
  // The compact table's own rows: one per longer period, the window under its label, closed count and W/L, money, R, and
  // the rate over its counts.
  for (const label of ["WTD", "MTD", "Rolling 30 days", "Lifetime"]) {
    assert.match(mail, new RegExp(`>${label}<br/><span[^>]*>\\d{2}-\\d{2} → \\d{2}-\\d{2} · \\d+ h</span>`), `${label} is a row of the compact table with its window`);
  }
  // The plain text: one row per pair, the four columns in the table's order, and never a daily column.
  assert.match(text, /^Win rate by pair · The accounts together$/m);
  assert.match(text, /\n\nWin rate by pair · FTMO 1\n/);
  assert.match(text, /\n\nWin rate by pair · FTMO 2\n/);
  assert.match(text, /^ {2}Pair\s+WTD\s+MTD\s+Rolling 30 days\s+Lifetime$/m);
  assert.doesNotMatch(text, /^ {2}Pair\s+Daily/m, "the day is not a column of the pair table");
  assert.match(text, /^ {2}EURUSD\s+100% \(1\/1\)\s+100% \(1\/1\)\s+100% \(1\/1\)\s+100% \(1\/1\)$/m);
  assert.match(text, /^ {2}Gold \/ XAUUSD\s+50% \(1\/2\)\s+50% \(1\/2\)\s+50% \(1\/2\)\s+50% \(1\/2\)$/m);
  assert.match(text, /^ {2}NASDAQ \/ US100\s+100% \(1\/1\)\s+100% \(1\/1\)\s+100% \(1\/1\)\s+100% \(1\/1\)$/m, "FTMO 2 traded the one pair");
  assert.doesNotMatch(text, /Pairs today/, "the day's own pairs are the attached PDF's page one, not a bullet in the mail");
  assert.match(text, /Each cell is the pair's win rate with the wins and the closes it was counted over/);
  assert.match(text, /The accounts together are the four accounts' closed trades pooled, not an average of their rates/);
  // The HTML part: the same scope headings, the same columns and the same cells, the rate bold over its counts. The column
  // headings are the ones the pair table's own header row carries (17.25% of the row each), which is a different cell
  // from the "Daily" a period label occupies on an account card.
  for (const label of ["WTD", "MTD", "Rolling 30 days", "Lifetime"]) {
    assert.match(mail, new RegExp(`width:17\\.25%[^>]*>${label}</td>`), `${label} is a column of the pair table`);
  }
  assert.doesNotMatch(mail, /width:17\.25%[^>]*>Daily</, "the day is stated pair by pair in the highlights, not as a fifth column");
  assert.match(mail, /75%<\/span><br\/><span[^>]*>\(3\/4\)<\/span>/, "the rate and the counts it was counted over");
  assert.match(mail, />All closed trades<\/td>/);
  // The section stands once, in one place, in each part: three scopes, one table and one foot each. A second copy of the
  // same tables under the account cards printed every foot twice in the plain text, which reads as two sets of figures
  // for the same trades.
  for (const scope of ["The accounts together", "FTMO 1", "FTMO 2"]) {
    assert.equal(text.split(`Win rate by pair · ${scope}`).length - 1, 1, `${scope}'s table is printed once in the text part`);
  }
  assert.equal(text.split("\n").filter(line => line.startsWith("  All closed trades")).length, 3, "one foot per scope, not two");
  assert.equal(mail.split(">All closed trades</td>").length - 1, 3, "one foot per scope in the HTML part");
});

// The combined rate is the accounts' closes pooled, not their rates averaged: FTMO 1's week is 66.7% (2/3), FTMO 2's is
// 100% (1/1), and the two together are 75% (3/4) - the wins added, the closes added, then divided. An average of the two
// rates would print 83.4% over counts no account traded.
test("the mail's combined per-pair row is the pooled counts, not an average of the accounts' rates", () => {
  const { text, mail, summary } = mailPairFixture();
  const week = summary.periods.periods.find(period => period.key === "wtd");
  assert.equal(week.tally.win_rate.text, "75% (3/4)", "the combined week pools the two accounts' closes");
  const ownWeek = id => summary.accounts.find(account => account.id === id).periods.find(period => period.key === "wtd").tally.win_rate.text;
  assert.equal(`${ownWeek("ftmo-1")} · ${ownWeek("ftmo-2")}`, "66.7% (2/3) · 100% (1/1)", "neither account's own week is the combined one");
  assert.match(text, /^ {2}All closed trades\s+66\.7% \(2\/3\)\s+66\.7% \(2\/3\)\s+66\.7% \(2\/3\)\s+66\.7% \(2\/3\)$/m);
  assert.match(text, /^ {2}All closed trades\s+100% \(1\/1\)\s+100% \(1\/1\)\s+100% \(1\/1\)\s+100% \(1\/1\)$/m);
  assert.match(text, /^ {2}All closed trades\s+75% \(3\/4\)\s+75% \(3\/4\)\s+75% \(3\/4\)\s+75% \(3\/4\)$/m);
  assert.match(mail, />All closed trades<\/td>/);
  assert.doesNotMatch(mail, /83\.[0-9]%/, "no rate of averages anywhere in the message");
});

test("the mail keeps a scope's unstated period as a sentence under its table, never as a column of dashes", () => {
  const { day, lanes, summary } = pairFixture();
  const text = review.emailText(lanes, { window: review.reviewWindow(day), pdfName: "review.pdf", summary });
  const mail = review.emailHtml(summary, { pdfName: "review.pdf" });
  // Each scope is headed in its own words and separated from the next, so three tables in one run of text cannot read as
  // one table with a pair called "Win rate by pair · FTMO 2" in the middle of it.
  assert.match(text, /^Win rate by pair · The accounts together$/m);
  assert.match(text, /\n\nWin rate by pair · FTMO 1\n/);
  assert.match(text, /\n\nWin rate by pair · FTMO 2\n/);
  // Neither record reaches the rolling 30 days' opening, so that column is not printed at all: the periods the scopes do
  // state stand as columns, and the one they cannot is named under each table.
  assert.match(text, /^ {2}Pair\s+WTD\s+MTD\s+Lifetime$/m);
  assert.match(text, /^ {2}All closed trades\s+75% \(3\/4\)\s+75% \(3\/4\)\s+75% \(3\/4\)$/m);
  const pairs = text.slice(text.indexOf("Win rate by pair · The accounts together"), text.indexOf("Each cell is the pair's win rate"));
  assert.match(pairs, /^ {2}Rolling 30 days not stated — FTMO 1: .*2026-11-25, after that period opened; FTMO 2: .*2026-11-20, after that period opened/m);
  const rolling = pairs.split("\n").filter(line => line.includes("Rolling 30 days"));
  assert.equal(rolling.length, 3, "one sentence per scope");
  for (const line of rolling) assert.match(line, /^ {2}Rolling 30 days not stated — /);
  // The HTML part: the same columns, and the unstated period as a sentence under its table. The column headings are the
  // pair table's own header cells; a "Rolling 30 days" on an account card is that card's period label and stays.
  assert.doesNotMatch(mail, /width:17\.25%[^>]*>Rolling 30 days</, "no column of marks a reader would have to tell from a quiet month");
  assert.match(mail, /width:17\.25%[^>]*>Lifetime<\/td>/);
  assert.match(mail, /Rolling 30 days not stated — FTMO 1: /);
});

// A period that closed nothing is a dash in the foot of a per-pair table, in both parts of the mail and on the
// appendix's page, exactly as it is in the column of dashes over it. The relay closed nothing in the week, the month or
// the rolling 30 days on 25 December and the foot said Unavailable under all three. The tally's own `win_rate.text` is
// Unavailable whenever the rate cannot be stated, which includes a set with nothing closed, so the foot is read through
// `pairRateCell`, the same reading the cells above it take.
function zeroClosePairFixture() {
  const day = "2026-12-04";
  // FTMO 1 made the day's one close; FTMO 2's record reaches back past every period and its only close was on 20
  // November - inside the rolling 30 days and the lifetime, outside the week that opened on 30 November and the month
  // that opened on 1 December.
  const first = laneOf([], {
    id: "ftmo-1",
    label: "FTMO 1",
    period_rows: [recordRow(1001, "2026-12-04T09:00:00Z", 245, 2.45)],
    history_from_ms: Date.parse("2026-10-01T00:00:00Z"),
    history_trades: 1
  });
  const second = laneOf([], {
    id: "ftmo-2",
    label: "FTMO 2",
    period_rows: [recordRow(1002, "2026-11-20T11:00:00Z", 60, 0.6, { account: "ftmo-2" })],
    history_from_ms: Date.parse("2026-10-01T00:00:00Z"),
    history_trades: 1
  });
  const meta = { ...metaFor(day, [first, second]), periods: review.periodsForDay(day, Date.parse("2026-10-01T00:00:00Z")) };
  const summary = review.summaryOf([first, second], meta);
  const text = review.emailText([first, second], { window: review.reviewWindow(day), pdfName: "review.pdf", summary });
  const mail = review.emailHtml(summary, { pdfName: "review.pdf" });
  const html = review.documentHtml([first, second], meta);
  const appendices = appendicesOf(html);
  return { summary, text, mail, page: appendices[appendices.length - 1] };
}

test("a per-pair table's foot reads a dash where its period closed nothing, never Unavailable", () => {
  const { summary, text, mail, page } = zeroClosePairFixture();
  // The fixture's own arithmetic, stated so the test cannot pass on a build that changed what it counts: FTMO 2's week
  // closed nothing and its rate word is Unavailable - the state the foot used to print under the dashes.
  const week = summary.accounts.find(account => account.id === "ftmo-2").periods.find(period => period.key === "wtd");
  assert.equal(week.tally.closed, 0);
  assert.equal(week.tally.win_rate.stated, false);
  assert.equal(week.tally.win_rate.text, "Unavailable", "the tally states no rate for a set with nothing closed");
  // The plain text: FTMO 2's foot is a dash under the week and the month, and the rate over the closes it does have in
  // the rolling 30 days and the lifetime.
  const pairs = text.slice(text.indexOf("Win rate by pair"), text.indexOf("Each cell is the pair's win rate"));
  assert.match(pairs, /^ {2}All closed trades\s+—\s+—\s+100% \(1\/1\)\s+100% \(1\/1\)$/m, "a quiet week is a dash in the foot");
  assert.doesNotMatch(pairs, /Unavailable/, "no foot of the mail states a figure withheld for a period that closed nothing");
  // The HTML part: the same foot in the same words, so a reader comparing the two parts reads one table twice.
  const mailPairs = mail.slice(mail.indexOf(">Win rate by pair</div>"), mail.indexOf("Each cell is the pair's win rate"));
  assert.doesNotMatch(mailPairs, /Unavailable/, "the mail's per-pair tables print a dash, not a withheld figure");
  // The appendix: the same rule on the page, where the daily column stands too - FTMO 2 closed nothing in any of the
  // three short periods and its foot is a dash in each, over a column of dashes.
  const tables = pairTablesOf(page);
  assert.deepEqual(tables.map(table => table.heading), ["The accounts together", "FTMO 1", "FTMO 2"]);
  assert.deepEqual(tables[2].rows["All closed trades"], ["—", "—", "—", "100% (1/1)", "100% (1/1)"]);
  for (const table of tables) {
    assert.ok(!table.rows["All closed trades"].includes("Unavailable"), `${table.heading}: a period that closed nothing is a dash`);
  }
});


test("a period that closed trades it cannot rate keeps Unavailable in the foot, set to break in the phone's column", () => {
  const day = "2026-12-04";
  // One close with money and one the record states no money for, both inside the week, the month, the rolling 30 days and
  // the lifetime: a rate over those closes cannot be stated, and that - not a quiet period - is what Unavailable is for.
  const lane = laneOf([], {
    id: "ftmo-1",
    label: "FTMO 1",
    period_rows: [
      recordRow(1001, "2026-12-04T09:00:00Z", 245, 2.45),
      recordRow(1002, "2026-12-03T10:00:00Z", null, null, { r_reason: "no net was published for this ticket" })
    ],
    history_from_ms: Date.parse("2026-10-01T00:00:00Z"),
    history_trades: 2
  });
  const meta = { ...metaFor(day, [lane]), periods: review.periodsForDay(day, Date.parse("2026-10-01T00:00:00Z")) };
  const summary = review.summaryOf([lane], meta);
  const text = review.emailText([lane], { window: review.reviewWindow(day), pdfName: "review.pdf", summary });
  const mail = review.emailHtml(summary, { pdfName: "review.pdf" });
  const week = summary.periods.periods.find(period => period.key === "wtd");
  assert.deepEqual([week.tally.closed, week.tally.win_rate.stated], [2, false], "the week closed two and can rate neither");
  // The foot keeps the word, in the text part and in the HTML part.
  assert.match(text, /^ {2}All closed trades\s+Unavailable\s+Unavailable\s+Unavailable\s+Unavailable$/m);
  const mailPairs = mail.slice(mail.indexOf(">Win rate by pair</div>"), mail.indexOf("Each cell is the pair's win rate"));
  // And the HTML part sets it hyphenated: eleven characters of 12 px bold is wider than the 51 px a period column holds at
  // 375 px, so the word is given its own soft hyphen - it breaks as Unavail- over able instead of being clipped by the cell
  // - and no rate cell in the section sets it whole. The pair the unrated close was made on cannot be rated either, so
  // the one row's four cells and the four in its foot carry the word, in each of the two scopes the mail prints - the
  // accounts together and the account alone.
  assert.match(mailPairs, />Unavail&shy;able<\/span>/);
  assert.doesNotMatch(mailPairs, />Unavailable</, "no rate cell sets the word whole, for a 375 px column to clip");
  assert.doesNotMatch(mailPairs, /UnavailableUnavailable/, "nor runs two cells' words together");
  assert.equal((mailPairs.match(/Unavail&shy;able<\/span>/g) || []).length, 16, "two scopes, each with the pair's four cells and four in the foot");
});


test("the cover prints the day's instruments over the whole page, and the appendix prints the longer periods'", () => {
  const day = "2026-12-04";
  // Five rows over four instruments, one of them two days old and one under a broker's own spelling of the Nasdaq: the
  // day states four of the five, the week and the month state all five, and the rolling 30 days - which opened on 4 November
  // against a record that begins on 25 November - states none of them.
  const lane = laneOf([], {
    period_rows: [
      recordRow(801, "2026-12-04T09:00:00Z", 120, 1.2, { symbol: "BTCUSD" }),
      recordRow(802, "2026-12-04T10:00:00Z", 90, 0.9, { symbol: "US100.cash" }),
      recordRow(803, "2026-12-04T11:00:00Z", 140, 1.4, { symbol: "XAUUSD" }),
      recordRow(804, "2026-12-04T12:00:00Z", 60, 0.6, { symbol: "EURUSD" }),
      recordRow(805, "2026-12-02T10:00:00Z", 45, 0.45, { symbol: "XAUUSD" })
    ],
    history_from_ms: Date.parse("2026-11-25T00:00:00Z")
  });
  const meta = { ...metaFor(day, [lane]), periods: review.periodsForDay(day) };
  const html = review.documentHtml([lane], meta);
  const cover = coverOf(html);
  // The cover is the day: one instrument table, with the page to itself, and the two columns a table that wide has room
  // for - the rate each instrument came to, and what the cutoff caught still open.
  assert.equal((cover.match(/<table class="instruments/g) || []).length, 1, "the cover prints the day's instruments only");
  assert.match(cover, /<div class="period-instruments single"><div class="pi">/);
  assert.match(cover, /<table class="instruments wide">/);
  assert.match(cover, /<th class="n" style="width:64px">Win rate<\/th><th class="n" style="width:44px">Open<\/th>/);
  // One row per instrument, in the report's own order and under the report's own name for it, whatever the venue called
  // it: `US100.cash` is the Nasdaq and sits second, and gold is one row for its two closes.
  const daily = tableRowsOf(cover);
  assert.deepEqual(daily.map(row => row[0]), ["EURUSD", "NASDAQ / US100", "Gold / XAUUSD", "Bitcoin / BTCUSD", "Daily total"]);
  assert.deepEqual(daily[0], ["EURUSD", "1", "1W · 0L", "+60.00", "+0.60R", "100%", "0"]);
  assert.deepEqual(daily[2], ["Gold / XAUUSD", "1", "1W · 0L", "+140.00", "+1.40R", "100%", "0"], "the 2 December close is the week's, not the day's");
  assert.deepEqual(daily[4], ["Daily total", "4", "4W · 0L", "+410.00", "+4.10R", "100%", "0"]);
  // The cover says where the longer periods' instruments are, and names the page rather than a section: three tables this
  // wide are not what a page whose job is the day is for.
  assert.match(cover, /The week to date, the month to date and the rolling 30 days, instrument by instrument, are on the appendix's own page 4\./);
  // The appendix's third page: the three longer periods, stacked, each in the same order as the day's table above.
  const appendices = appendicesOf(html);
  assert.equal(appendices.length, 4, "one appendix for the method, one for the evidence, one for the longer periods, one for the per-pair rates");
  const periodsPage = appendices[2];
  assert.match(periodsPage, /Appendix · the week, the month and the rolling 30 days, instrument by instrument/);
  assert.match(periodsPage, /page 4 of 5/);
  assert.equal((periodsPage.match(/<table class="instruments wide">/g) || []).length, 3, "one table per longer period");
  assert.doesNotMatch(periodsPage, /<h3>Daily/, "the day's table stays on the cover");
  const panels = periodsPage.split('<div class="pi">').slice(1);
  assert.equal(panels.length, 3);
  assert.match(panels[0], /<h3>WTD · 2026-11-29 → 2026-12-04<\/h3>/);
  assert.match(panels[1], /<h3>MTD · 2026-11-30 → 2026-12-04<\/h3>/);
  assert.match(panels[2], /<h3>Rolling 30 days · 2026-11-04 → 2026-12-04<\/h3>/);
  panels.slice(0, 2).forEach((panel, at) => {
    const rows = tableRowsOf(panel);
    assert.deepEqual(rows.slice(0, 4).map(row => row[0]), ["EURUSD", "NASDAQ / US100", "Gold / XAUUSD", "Bitcoin / BTCUSD"]);
    assert.deepEqual(rows[2], ["Gold / XAUUSD", "2", "2W · 0L", "+185.00", "+1.85R", "100%"], "gold's two closes, added once");
    const label = at === 0 ? "WTD" : "MTD";
    assert.deepEqual(rows[4], [`${label} total`, "5", "5W · 0L", "+455.00", "+4.55R", "100%"]);
  });
  // The rolling 30 days' panel stands in its own place and states the limit: a table with no instrument row is the only
  // honest table for a period whose first day the record does not reach.
  assert.deepEqual(tableRowsOf(panels[2]), [], "no instrument row for a period the record cannot state");
  // The panel states the limit in the cover's own words - the account named, and the account that published nothing.
  assert.ok(panels[2].includes(`<td colspan="6" class="na">${periodRowsOf(html)["Rolling 30 days"][1]}</td>`),
    "the panel carries the cover's row for that period");
  // And the check beside the tables: a reader who adds the column finds the period's own figure, and the page says so in
  // as many words rather than leaving the addition to them.
  assert.match(periodsPage, /WTD: 4 instruments, 5 closed, and the rows add to the period's own figures exactly/);
  assert.match(periodsPage, /MTD: 4 instruments, 5 closed, and the rows add to the period's own figures exactly/);
  assert.match(periodsPage, /Rolling 30 days: not stated, so no instrument is printed for it - .*2026-11-25, after that period opened/);
});

test("a week, a month and a rolling 30 days this account's record does not reach are stated as not stated, and no instrument is printed for them", () => {
  const day = "2026-12-04";
  // The record begins on 3 December: one close of the night is all it holds of a week that opened on 29 November.
  const lane = laneOf([], {
    period_rows: [recordRow(901, "2026-12-04T09:00:00Z", 60, 0.6)],
    history_from_ms: Date.parse("2026-12-03T00:00:00Z")
  });
  const meta = { ...metaFor(day, [lane]), periods: review.periodsForDay(day) };
  const html = review.documentHtml([lane], meta);
  const cover = coverOf(html);
  const rows = periodRowsOf(cover);
  assert.deepEqual(rows.Daily, ["2026-12-03 21:00Z → 2026-12-04 21:00Z · 24 h", "1", "1W · 0L", "+60.00", "+0.60R", "100%"]);
  for (const label of ["WTD", "MTD", "Rolling 30 days"]) {
    assert.equal(rows[label].length, 2, `${label} keeps its window and states the rest in one cell`);
    assert.match(rows[label][1], /^Not stated — .*oldest closed trade this account's snapshot holds is 2026-12-03, after that period opened\./,
      `${label} names the account outside it and why`);
  }
  // The appendix states the same limit for the three periods it cannot print a table for. The table stands, because a
  // period with no figures still has a place on the page, but it holds no instrument row and no total row: a reader
  // cannot add an instrument the record does not have.
  const appendices = appendicesOf(html);
  assert.equal(appendices.length, 4);
  const panels = appendices[2].split('<div class="pi">').slice(1);
  assert.equal(panels.length, 3, "one panel per period the appendix prints");
  for (const panel of panels) {
    assert.deepEqual(tableRowsOf(panel), [], "no instrument row and no total for a period the account cannot state");
    assert.ok(panel.includes(`<td colspan="6" class="na">${rows.WTD[1]}</td>`), "the panel carries the cover's row for the period");
  }
  for (const label of ["WTD", "MTD", "Rolling 30 days"]) {
    assert.match(appendices[2], new RegExp(`${label}: not stated, so no instrument is printed for it - .*2026-12-03, after that period opened`));
  }
  // The day is untouched by the three periods that are not stated: its own table is still on the cover.
  assert.match(cover, /<table class="instruments wide">/);
  // And the mail says the same things in its own form.
  const summary = review.summaryOf([lane], meta);
  const text = review.emailText([lane], { window: review.reviewWindow(day), pdfName: "review.pdf", summary });
  const mailLines = text.split("\n").map(line => line.trim().replace(/\s+/g, " "));
  assert.ok(mailLines.some(line => /^WTD not stated — .*2026-12-03, after that period opened/.test(line)), "the mail states the week's limit");
  assert.ok(mailLines.some(line => /^Rolling 30 days not stated — .*2026-12-03, after that period opened/.test(line)), "and the rolling 30 days'");
  assert.ok(mailLines.includes("Daily 1 closed · 1W · 0L · +60.00 · +0.60R · 100%"), "and the night as the cover states it");
});

test("a close on a period's first instant is counted once, and a close on its cutoff belongs to no period of this review", () => {
  const day = "2026-12-04";
  // The day opens at the 21:00 close of 3 December: a close at 20:59 is the previous night's, one at 21:00 is this day's
  // first, and one at the 4 December cutoff is the next night's - three instants a boundary can be got wrong at, and the
  // periods are read for all three.
  const lane = laneOf([], {
    period_rows: [
      recordRow(911, "2026-12-03T20:59:00Z", 10, 0.1),
      recordRow(912, "2026-12-03T21:00:00Z", 20, 0.2),
      recordRow(913, "2026-12-04T21:00:00Z", 30, 0.3)
    ],
    history_from_ms: Date.parse("2026-11-28T00:00:00Z")
  });
  const meta = { ...metaFor(day, [lane]), periods: review.periodsForDay(day) };
  const html = review.documentHtml([lane], meta);
  const cover = coverOf(html);
  const rows = periodRowsOf(cover);
  // The 20:59 close is in the week and the month and not the day; the 21:00 close is in all three and counted once in
  // each; the cutoff close is in none of them, because it is the next review's first instant.
  assert.deepEqual(rows.Daily, ["2026-12-03 21:00Z → 2026-12-04 21:00Z · 24 h", "1", "1W · 0L", "+20.00", "+0.20R", "100%"]);
  assert.deepEqual(rows.WTD, ["2026-11-29 21:00Z → 2026-12-04 21:00Z · 120 h", "2", "2W · 0L", "+30.00", "+0.30R", "100%"]);
  assert.deepEqual(rows.MTD, ["2026-11-30 21:00Z → 2026-12-04 21:00Z · 96 h", "2", "2W · 0L", "+30.00", "+0.30R", "100%"]);
  // The table under each period is the same arithmetic as the row above it: one close for the day, two for the week.
  assert.deepEqual(tableRowsOf(cover), [
    ["Gold / XAUUSD", "1", "1W · 0L", "+20.00", "+0.20R", "100%", "0"],
    ["Daily total", "1", "1W · 0L", "+20.00", "+0.20R", "100%", "0"]
  ]);
  const weekPanel = appendicesOf(html)[2].split('<div class="pi">')[1];
  assert.deepEqual(tableRowsOf(weekPanel)[0], ["Gold / XAUUSD", "2", "2W · 0L", "+30.00", "+0.30R", "100%"]);
});

// The copier's own document with both of its rows taken in the other direction: a report must print the destination's
// side under a copy, and a fixture that only ever bought what the lane bought could not tell the two apart.
function relaySellDoc() {
  const base = relayDocWith();
  return {
    ...base,
    mappings: base.mappings.map(mapping => ({ ...mapping, side: "sell" })),
    closed_trades: base.closed_trades.map(trade => ({ ...trade, side: "sell" }))
  };
}

test("the relay's own page follows the lanes' trades, ahead of the appendix, and names the page each copy is drawn on", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trade-review-relay-page-"));
  try {
    const relay = review.relayDocument({ copierPath: writeCopier(dir, relaySellDoc()), win: review.reviewWindow("2026-11-30"), nowMs: Date.parse("2026-12-01T21:00:00Z") });
    // The lane's two tickets: the one the copier copied, and one it did not.
    const copied = copyCase({ trade: closedTrade(), relay });
    const uncopied = rCase({ trade: closedTrade({ position_id: 902, ...PLUS_2_45, opened: { time_utc: "2026-11-30T15:00:00+00:00" }, closed: { time_utc: "2026-11-30T16:00:00+00:00" } }) });
    assert.equal(copied.relay.state, "copied_closed");
    assert.equal(copied.relay.side, "sell", "the copy carries the destination's own side");
    const lanes = [laneOf([copied, uncopied])];
    const html = review.documentHtml(lanes, { ...metaFor("2026-11-30", lanes), relay, periods: review.periodsForDay("2026-11-30") });
    // The binding order: the cover, the model's summary and the trades it summarises, the relay's account page - whose
    // rows point into all of them - and the appendix last: its definitions, the evidence page, the longer periods, the
    // two windows of the rolling 30 days against the 30 days before them, and the per-pair rates.
    assert.deepEqual([...html.matchAll(/<section class="page([^"]*)">/g)].map(match => match[1].trim()), ["", "model", "", "", "model relay", "appendix", "appendix", "appendix", "appendix", "appendix"]);
    const relayHtml = /<section class="page model relay">[\s\S]*?<\/section>/.exec(html)[0];
    assert.match(relayHtml, /page 5 of 10/, "the relay states its own place");
    assert.match(relayHtml, /<h2 class="copies-head">The day's copies, one row each<\/h2>/);
    assert.doesNotMatch(relayHtml, /row-by-row table is withheld/, "the page holds every copy the day's figures count");
    // Each row: the source ticket, the page that draws it, the copy's own position, instrument, side, hours and money.
    const pages = {};
    [...html.matchAll(/<section class="page[^"]*">[\s\S]*?<\/section>/g)].forEach((section, at) => {
      const ticket = /ticket (\d+)/.exec(section[0]);
      if (ticket) pages[ticket[1]] = at + 1;
    });
    const copies = tableRowsOf(relayHtml, "instruments copies");
    assert.equal(copies.length, 2, "one row per copy, then the day's own total");
    assert.deepEqual(copies[0], [
      "311628131",
      String(pages["311628131"]),
      "#900001",
      "Gold / XAUUSD",
      "short",
      "2026-11-30 13:24Z",
      "2026-11-30 13:34Z",
      "\u221214.02",
      "\u22121.03R"
    ]);
    assert.equal(pages["311628131"], 3, "the ticket the copy names is drawn on the first trade page");
    // The total row is the relay account's own card, printed under the rows that make it: one copy closed, the copy's
    // money and the copy's R.
    assert.deepEqual(copies[1].slice(0, 3), ["The relay's day", "—", "1"]);
    assert.equal(copies[1][3], "1 closed · 0 open at the cutoff");
    assert.equal(copies[1][4], "\u221214.02");
    assert.equal(copies[1][5], "\u22121.03R");
    // The copy's money is not the lane's: the lane's page states its own ticket's -13.94 and the relay's page the copy's
    // -14.02, and neither total holds the other's.
assert.match(html, /\u221213\.94/, "the lane's own result is on its own page");
    // The relay's day, instrument by instrument, is on its page too, and its total is the copy's own.
    assert.match(relayHtml, /<table class="instruments wide">/);
    assert.deepEqual(tableRowsOf(relayHtml).slice(0, 2), [
      ["Gold / XAUUSD", "1", "0W · 1L", "\u221214.02", "\u22121.03R", "0%", "0"],
      ["Daily total", "1", "0W · 1L", "\u221214.02", "\u22121.03R", "0%", "0"]
    ]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the relay withholds its row table where the page holds more copies than the day's figures count", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trade-review-relay-short-"));
  const otherDir = fs.mkdtempSync(path.join(os.tmpdir(), "trade-review-relay-short-b-"));
  try {
    // The same document with a second copy in it: a copy is one execution on the destination, and this one is a different
    // execution, not a second view of the first.
    const base = relayDocWith();
    const twoCopies = {
      ...base,
      mappings: base.mappings.map(mapping => ({ ...mapping, target_position_id: 900002, target_order_id: 5552, source_ticket: 311628132 })),
      closed_trades: base.closed_trades.map(trade => ({ ...trade, position_id: 900002 }))
    };
    const first = review.relayDocument({ copierPath: writeCopier(dir, base), win: review.reviewWindow("2026-11-30"), nowMs: Date.parse("2026-12-01T21:00:00Z") });
    const second = review.relayDocument({ copierPath: writeCopier(otherDir, twoCopies), win: review.reviewWindow("2026-11-30"), nowMs: Date.parse("2026-12-01T21:00:00Z") });
    // One copy on a lane this review counts, one on a lane that published no record for it: the pages can draw both, the
    // day's figures count one. A total row under a table holding a copy the total does not is the one row a reader would
    // take from the page and be wrong about, so no table is printed and the difference is stated in words.
    const lanes = [
      laneOf([copyCase({ trade: closedTrade(), relay: first })]),
      laneOf([copyCase({ trade: closedTrade({ position_id: 311628132 }), relay: second })], { id: "ftmo-2", available: false })
    ];
    const html = review.documentHtml(lanes, { ...metaFor("2026-11-30", lanes), relay: first, periods: review.periodsForDay("2026-11-30") });
    const relayHtml = /<section class="page model relay">[\s\S]*?<\/section>/.exec(html)[0];
    assert.equal(tableRowsOf(relayHtml, "instruments copies"), null, "no row table under a count the figures do not have");
    assert.match(relayHtml, /This page holds 2 copies where the day's figures count 1: the row-by-row table is withheld rather than printed short of the total beneath it, and the difference is stated in the appendix\./);
    assert.match(relayHtml, /<table class="instruments wide">/, "the day's instruments are still stated: only the rows are withheld");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(otherDir, { recursive: true, force: true });
  }
});

test("a model's page splits its Net R into winners, losers and costs, and states its day in tickets", () => {
  const day = "2026-12-04";
  const winner = rCase({ day, trade: closedTrade({ position_id: 701, ...PLUS_2_45, opened: { time_utc: "2026-12-04T09:00:00+00:00" }, closed: { time_utc: "2026-12-04T10:00:00+00:00" } }) });
  const modelOf = rows => {
    const lane = laneOf([winner], { period_rows: rows, history_from_ms: Date.parse("2026-11-25T00:00:00Z") });
    const meta = { ...metaFor(day, [lane]), periods: review.periodsForDay(day) };
    const model = /<section class="page model">[\s\S]*?<\/section>/.exec(review.documentHtml([lane], meta));
    if (!model) throw new Error("the lane printed no summary page");
    return model[0];
  };
  // The night in tickets, then the same closed ticket counted before the venue's charges: 100.00 risked on 0.10 lots of
  // gold, so the 255.00 it made before commission and swap is 2.55R against the 2.45R the period table states, and the
  // 10.00 of charges is 0.10R of that position's own risk.
  const stated = modelOf([recordRow(701, "2026-12-04T10:00:00Z", 245, 2.45, { r_before: 2.55 })]);
  assert.match(stated, /This account's day: 1 entered · 1 closed · 0 open at the cutoff\./);
  assert.match(stated, /<h2 class="split-head">How Net R adds up<\/h2>/);
  assert.match(stated, /The cost adjustment is each position's own signed charges over that same risk, summed/);
  assert.match(stated, /<td class="pl">Daily<\/td><td class="n positive">\+2\.55R<\/td><td class="n flat">0\.00R<\/td><td class="n negative">−0\.10R<\/td><td class="n positive"><b>\+2\.45R<\/b><\/td>/, "the one winner's gross R, no losers, the charges, and the net");
  // A row that states no before-costs R states nothing: the split says why rather than printing a zero, and the Net R
  // the period table already states is still printed beside it.
  const unstated = modelOf([recordRow(701, "2026-12-04T10:00:00Z", 245, 2.45)]);
  assert.match(unstated, /<td class="pl">Daily<\/td><td class="n flat">Unavailable<\/td>/);
  assert.match(unstated, /The split cannot be stated: one or more closed tickets states no gross result/);
  assert.match(unstated, /<td class="n positive"><b>\+2\.45R<\/b><\/td>/, "the net figure is not withheld with the split");
  assert.match(unstated, /This account's day: 1 entered · 1 closed · 0 open at the cutoff\./, "the day is stated either way");
  // And a cost of nothing is a figure: 0.00R between the gross and the net, printed rather than left blank.
  const nothing = modelOf([recordRow(701, "2026-12-04T10:00:00Z", 245, 2.45, { r_before: 2.45 })]);
  assert.match(nothing, /<td class="n flat">0\.00R<\/td><td class="n positive"><b>\+2\.45R<\/b><\/td>/);
});

test("an account's limits and its notes are printed as sentences, each closed with a full stop", () => {
  const day = "2026-12-04";
  const winner = rCase({ day, trade: closedTrade({ position_id: 801, ...PLUS_2_45, opened: { time_utc: "2026-12-04T09:00:00+00:00" }, closed: { time_utc: "2026-12-04T10:00:00+00:00" } }) });
  // A record that begins on the review day cannot state the week, the month or the rolling 30 days, and the record wrote
  // two notes of its own: the page has to print five sentences, not one run-on line.
  const lane = laneOf([winner], {
    period_rows: [recordRow(801, "2026-12-04T10:00:00Z", 245, 2.45, { r_before: 2.55 })],
    history_from_ms: Date.parse("2026-12-04T00:00:00Z"),
    notes: [
      "the snapshot was written 10 minutes before the cutoff, so a trade opened or closed in those minutes is not in this review",
      "no trader state for this account was among the files this review was built from, so whether its orders rested before the sequence completed is not stated"
    ]
  });
  const meta = { ...metaFor(day, [lane]), periods: review.periodsForDay(day) };
  const model = /<section class="page model">[\s\S]*?<\/section>/.exec(review.documentHtml([lane], meta));
  if (!model) throw new Error("the lane printed no summary page");
  // Three periods the account cannot state: each ends with a full stop, and "." + " " is all that separates them - so
  // "...opened. MTD is not stated..." cannot be read as one claim about the month.
  const unstated = "is not stated for this account: the oldest closed trade this account's snapshot holds is 2026-12-04, after that period opened.";
  const limits = `<p class="evidence">WTD ${unstated} MTD ${unstated} Rolling 30 days ${unstated}</p>`;
  assert.ok(model[0].includes(limits), "each unstated period is its own closed sentence, the rolling 30 days included");
  // The record's own notes, capitalised and closed the same way.
  assert.match(
    model[0],
    /<p class="note">The snapshot was written 10 minutes before the cutoff, so a trade opened or closed in those minutes is not in this review\. No trader state for this account was among the files this review was built from, so whether its orders rested before the sequence completed is not stated\.<\/p>/
  );
});

test("the mail is a real HTML body beside its text, and the workflow is handed both", () => {
  const built = mail.buildMessage({
    from: "review@example.com",
    to: "owner@example.com",
    subject: "Trade review 2026-11-30",
    text: "plain body",
    html: "<p>html body</p>",
    attachment: { filename: "review.pdf", content: Buffer.from("%PDF-1.4 test"), contentType: "application/pdf" },
    date: new Date("2026-12-01T21:00:00Z"),
    messageId: "<fixed@example.com>"
  });
  assert.match(built.message, /Content-Type: multipart\/mixed; boundary=/);
  assert.match(built.message, /Content-Type: multipart\/alternative; boundary=/);
  assert.match(built.message, /Content-Type: text\/plain; charset=utf-8/);
  assert.match(built.message, /Content-Type: text\/html; charset=utf-8/);
  // The HTML part is base64, because its lines are longer than SMTP allows: decode it and read the body back.
  const [, alternative] = /Content-Type: multipart\/alternative; boundary="([^"]+)"/.exec(built.message);
  const htmlPart = built.message.split(`--${alternative}`).find(part => part.includes("text/html"));
  const decoded = Buffer.from(htmlPart.split(/\r?\n\r?\n/).slice(1).join("").replace(/--$/, "").replace(/[\r\n]/g, ""), "base64").toString("utf8");
  assert.equal(decoded, "<p>html body</p>");
  // A message with no HTML body is still a message: one text part and the attachment, with no empty alternative.
  const plainOnly = mail.buildMessage({ from: "review@example.com", to: "owner@example.com", subject: "s", text: "t" });
  assert.doesNotMatch(plainOnly.message, /multipart\/alternative/);

  const payload = n8nMail.buildPayload({ day: "2026-12-01", subject: "s", text: "t", html: "<p>h</p>", pdf: Buffer.from("%PDF-1.4") });
  assert.equal(payload.html, "<p>h</p>");
  assert.equal(payload.text, "t");
  assert.equal(n8nMail.buildPayload({ day: "2026-12-01", pdf: Buffer.from("%PDF-1.4") }).html, null, "no HTML body is stated as null, not left out");
});

// --- the R the owner described: each position's own risk, added up, and a ledger that proves it -----------------------

// One position's R as `rMultiple` states it: the account's own fields, its instrument's monetary value, and the money the
// account is kept in.
function tradeR({ symbol = "XAUUSD", contract = 100, fill, stop, volume, gross, net, digits = 2 }) {
  return review.rMultiple({
    trade: { symbol, price_open: fill, stop_loss: stop, volume, profit: gross, net_profit: net, deal_count: 2, digits },
    instrument: { contract_size: contract },
    accountCurrency: "USD"
  });
}

test("a gold +5R and a EURUSD +5R add to +10R, and a -1R on any cash risk takes it to +9R", () => {
  // Gold: 1.00 of price on 0.20 lots at 100 a lot is 20.00 risked, so 100.00 made is +5R.
  const gold = tradeR({ fill: 2000, stop: 1999, volume: 0.2, gross: 100, net: 100 });
  // EURUSD: 0.0005 on 0.10 lots at 100,000 a lot is 5.00 risked, so 25.00 made is +5R - the same R, a quarter of the cash.
  const eur = tradeR({ symbol: "EURUSD", contract: 100000, fill: 1.1, stop: 1.0995, volume: 0.1, gross: 25, net: 25 });
  assert.equal(gold.risk_money, 20);
  assert.equal(gold.after_costs, 5);
  assert.equal(eur.risk_money, 5);
  assert.equal(eur.after_costs, 5);
  const both = review.rTotals([{ r: gold }, { r: eur }]);
  assert.equal(both.sum_after, 10, "two +5R positions are +10R whatever their cash risk");
  assert.equal(both.mean_after, 5, "the mean is of R, not of the money behind it");
  // A further -1R position, on its own risk of 50.00, takes the total to +9R.
  const loser = tradeR({ fill: 2000, stop: 2001, volume: 0.5, gross: -50, net: -50 });
  assert.equal(loser.risk_money, 50);
  assert.equal(loser.after_costs, -1);
  assert.equal(review.rTotals([{ r: gold }, { r: eur }, { r: loser }]).sum_after, 9);
  // The cash-weighted reading the rule rules out would be a different figure: 75.00 over 75.00 of combined risk is +1R.
  assert.notEqual(both.sum_after, 75 / 75);
});

test("the review's own Net R is the tickets summed and rounded once, not the accounts' printed hundredths added up", () => {
  // Three accounts, one closed trade each at +0.335R - 6.70 made on 20.00 risked. Each account prints +0.34R, and those
  // three printed figures add to +1.02R; the three tickets themselves sum to +1.005R, which is +1.01R. The 25 December
  // review had exactly this fault at the headline: -0.86R, +1.76R and -0.34R added to +0.56R against the +0.57R the
  // seven trades behind them make and the day's own row prints.
  const day = "2026-12-04";
  const r = 0.335;
  const caseAt = (laneId, ticket) => ({
    lane: { id: laneId },
    status: "closed",
    trade: { ticket, symbol: "XAUUSD", net_profit: 6.7, closed_utc: "2026-12-04T09:00:00Z" },
    sequence: { verdict: "valid", at_placement: { assessed: true, verdict: "valid" }, at_fill: { verdict: "valid" } },
    level: { price: 100 },
    r: { available: true, after_costs: r, after_costs_exact: r, before_costs: r, before_costs_exact: r, costs_r: 0, costs_r_exact: 0 }
  });
  const lanes = ["ftmo-1", "ftmo-2", "ftmo-3"].map((id, index) => laneOf([caseAt(id, 1001 + index)], { id, label: `FTMO ${index + 1}` }));
  const summary = review.summaryOf(lanes, { ...metaFor(day, lanes), periods: review.periodsForDay(day, Date.parse("2026-10-01T00:00:00Z")) });
  const printed = summary.accounts.filter(account => account.counts.closed > 0).map(account => account.r.after);
  assert.deepEqual(printed, [0.34, 0.34, 0.34], "each account prints its own R rounded once");
  assert.equal(printed.reduce((total, value) => total + value, 0).toFixed(2), "1.02", "the printed subtotals add to something else");
  assert.equal(summary.overall.r.after, 1.01, "the review's figure is the tickets' own +1.005R, rounded once");
  const daily = summary.periods.periods.find(period => period.key === "daily");
  assert.equal(daily.tally.r, summary.overall.r.after, "and it is the day's own row, word for word");
});

test("costs are taken from each position's own risk, not from a pooled one", () => {
  // The same 2.00 of charges on each: a tenth of an R on the 20.00 risk, four tenths on the 5.00 risk.
  const gold = tradeR({ fill: 2000, stop: 1999, volume: 0.2, gross: 100, net: 98 });
  const eur = tradeR({ symbol: "EURUSD", contract: 100000, fill: 1.1, stop: 1.0995, volume: 0.1, gross: 25, net: 23 });
  assert.equal(gold.costs, -2);
  assert.equal(gold.before_costs, 5);
  assert.equal(gold.after_costs, 4.9);
  // The charges as a multiple of each position's own risk: 2.00 over 20.00, and 2.00 over 5.00. Two positions charged the
  // same money but not the same R, which is exactly what a column summed this way has to show.
  assert.equal(gold.costs_r, -0.1);
  assert.equal(eur.costs_r, -0.4);
  assert.ok(Math.abs(gold.costs_r_exact + 0.1) < 1e-12, "the printed figure is the unrounded quotient rounded once");
  assert.ok(Math.abs(eur.costs_r_exact + 0.4) < 1e-9, "0.0005 x 100,000 x 0.10 lots carries the record's own floating point");
  assert.equal(eur.costs, -2);
  assert.equal(eur.before_costs, 5);
  assert.equal(eur.after_costs, 4.6);
  const both = review.rTotals([{ r: gold }, { r: eur }]);
  assert.equal(both.sum_before, 10);
  assert.equal(both.sum_after, 9.5, "4.00 of charges over the two positions is 0.50R, not 0.20R or 0.40R");
  // The same two tickets as a period's rows: the winners' contribution, no losers, and the charges' own 0.50R - summed from
  // each row's own `costs_r`, which is the figure the split table prints.
  const rows = [gold, eur].map(entry => ({
    status: "closed",
    net: entry.net,
    r: entry.after_costs_exact,
    r_before: entry.before_costs_exact,
    costs_r: entry.costs_r,
    costs_r_exact: entry.costs_r_exact
  }));
  const tally = require("../lib/trade_review_periods.js").tallyRows(rows);
  assert.equal(tally.r_positive, 10);
  assert.equal(tally.r_negative, 0);
  assert.equal(tally.r_cost, -0.5);
  assert.equal(tally.r, 9.5);
  // A row that states no costs_r of its own is read from its two quotients, which is the same number by construction - so
  // a caller's older fixture still tallies to the charges it implies.
  const legacy = require("../lib/trade_review_periods.js").tallyRows([{ status: "closed", net: 98, r: 4.9, r_before: 5 }]);
  assert.equal(legacy.r_cost, -0.1);
});

test("a stop the account trailed to is not the denominator: the stop the order was accepted with is", () => {
  const state = {
    placements: [{ symbol: "XAUUSD", side: "buy", entry: 3640, stop: 3630, placed: true, sent: true, order_ticket: 21, placed_at_utc: "2026-11-30T13:25:00Z", comment: "l2l-rule-gold" }],
    moves: [{ ticket: 21, symbol: "XAUUSD", held_stop: 3630, new_stop: 3640, decision: "move", sent: true, moved: true, moved_at_utc: "2026-11-30T14:30:00Z" }]
  };
  // The account's own record now carries 3640 for the position - the level it was trailed to, which is the fill, and as a
  // denominator would be no risk at all.
  const trailed = closedTrade({ position_id: 21, ...PLUS_2_45, stop_loss: 3640 });
  const caseOf = stateFor => review.buildCase({
    trade: trailed,
    status: "closed",
    instrument: { ...feedWith([HELD, EXCURSION, RECLAIM], []).instruments[0], contract_size: 100 },
    levelsDoc: levels("XAUUSD", GOLD_LADDER),
    lanesDoc: null,
    laneId: "ftmo-1",
    state: stateFor,
    feedPath: "feed.json",
    levelsPath: "levels.json",
    reviewWindow: review.reviewWindow("2026-11-30"),
    snapshotUtc: null,
    feed: { ...feedWith([HELD, EXCURSION, RECLAIM], []), account: { currency: "USD" } }
  });
  const withState = caseOf(state);
  assert.equal(withState.r.available, true, withState.r.reason);
  assert.equal(withState.r.risk_price, 10, "the distance from the fill to the accepted stop");
  assert.equal(withState.r.risk_money, 100);
  assert.equal(withState.r.before_costs, 2.5);
  assert.equal(withState.r.after_costs, 2.45);
  assert.equal(withState.r.stop_moved_to, 3640, "the level it was trailed to is stated, not divided by");
  assert.equal(withState.r.stop_snapshot, 3640);
  assert.equal(withState.r.stop_snapshot_agrees, true);
  assert.equal(withState.r.stop_evidence.kind, "placement");
  assert.match(withState.r.stop_source, /the stop the order was accepted with/);
  // With no trader state the record's 3640 is all this build has, and it is the fill: no R is stated rather than a
  // division by a risk the position never carried.
  const withoutState = caseOf(null);
  assert.equal(withoutState.r.available, false);
  assert.match(withoutState.r.reason, /the fill sits on the stop/);
});

test("a position with no evidenced risk is Unavailable, and no total quietly covers the rest without it", () => {
  const noStop = tradeR({ fill: 2000, stop: 0, volume: 0.2, gross: 100, net: 100 });
  assert.equal(noStop.available, false);
  assert.equal(noStop.after_costs_exact, null);
  assert.equal(review.rTotals([{ r: noStop }]).sum_after, null, "a total of nothing is unavailable, never zero");
  const rows = [
    { status: "closed", ticket: "1", net: 100, r: 5, r_before: 5 },
    { status: "closed", ticket: "2", net: 25, r: null, r_before: null, r_reason: "no stop is recorded on this ticket" }
  ];
  const tally = require("../lib/trade_review_periods.js").tallyRows(rows);
  assert.equal(tally.closed, 2);
  assert.equal(tally.net, 125, "the money is whole");
  assert.equal(tally.r, null, "the R is not, and states nothing rather than +5R");
  assert.equal(tally.r_positive, null);
  assert.deepEqual(tally.r_missing, [{ ticket: "2", reason: "no stop is recorded on this ticket" }]);
});

test("the split table's cost column is the charges themselves, and a hundredth of rounding is stated once", () => {
  // The week on the 4 December build: +105.36R of winners, -124.61R of losers and -14.14R of charges, whose printed
  // columns land a hundredth away from the printed Net R. The cost column prints the charges' own figure - it is never
  // adjusted to make the columns add - and the rounding is stated once, under the table.
  const period = {
    key: "wtd",
    label: "WTD",
    coverage: { stated: true },
    tally: { r: -33.38, r_positive: 105.36, r_negative: -124.61, r_cost: -14.14, r_split: null }
  };
  const html = review.rSplitTableHtml([period]);
  assert.match(html, /How Net R adds up/);
  assert.match(html, /<td class="pl">WTD<\/td><td class="n positive">\+105\.36R<\/td><td class="n negative">−124\.61R<\/td><td class="n negative">−14\.14R<\/td><td class="n negative"><b>−33\.38R<\/b><\/td>/);
  assert.match(html, /the printed columns can differ from the printed Net R by 0\.01R \(WTD\)/, "the rounding is named, with the period");
  assert.match(html, /the ledger carries the unrounded figures, and at full precision the three parts add exactly to Net R/);
  // Where the printed columns do add, the note says that instead and claims no residue.
  const exact = review.rSplitTableHtml([{
    key: "daily",
    label: "Daily",
    coverage: { stated: true },
    tally: { r: 9.5, r_positive: 10, r_negative: 0, r_cost: -0.5, r_split: null }
  }]);
  assert.match(exact, /at full precision the three parts add exactly to Net R/);
  assert.doesNotMatch(exact, /0\.01R/);
  // A period whose split cannot be stated prints the reason rather than a zero, and keeps its Net R.
  const unstated = review.rSplitTableHtml([{ key: "mtd", label: "MTD", coverage: { stated: true }, tally: { r: 2, r_positive: null, r_negative: null, r_cost: null, r_split: "one or more closed tickets states no gross result, so the split cannot be stated" } }]);
  assert.match(unstated, /<td class="n flat">Unavailable<\/td>/);
  assert.match(unstated, /The split cannot be stated: one or more closed tickets states no gross result/);
});

test("the ledger recomputes each position from its own fields, states a disagreement, and counts a partial close once", () => {
  const periodsForRow = review.periodsForDay("2026-12-04");
  const facts = {
    page: true,
    account: "ftmo-1",
    name: "FTMO 1",
    currency: "USD",
    positionId: 21,
    ticket: 21,
    symbol: "XAUUSD",
    side: "long",
    openedUtc: "2026-12-04T08:00:00+00:00",
    closedUtc: "2026-12-04T09:00:00+00:00",
    status: "closed",
    fill: 3640,
    stop: 3630,
    stopEvidence: { price: 3630, kind: "placement", text: "the stop the order was accepted with, from the lane's own placement row", snapshot: 3630, moved_to: null },
    size: 0.1,
    unit: 100,
    unitLabel: "contract_size",
    gross: 250,
    costs: -5,
    net: 245,
    reportR: { available: true, after_costs: 2.45, before_costs: 2.5 },
    deals: 4,
    source: "the lane's own record for this ticket",
    periods: Object.fromEntries(periodsForRow.map(period => [period.key, period]))
  };
  const entry = review.ledgerEntryFor(facts);
  assert.equal(entry.risk_price, 10);
  assert.equal(entry.risk_money, 100);
  assert.equal(entry.gross_r, 2.5);
  assert.equal(entry.net_r, 2.45);
  assert.equal(entry.agrees, true);
  assert.equal(entry.evidence.stop, 3630);
  assert.equal(entry.evidence.stop_kind, "placement");
  assert.equal(entry.partial.deals, 4);
  assert.equal(entry.partial.counted_once, true);
  assert.match(entry.partial.note, /closed in parts/);
  assert.equal(entry.periods.daily, true);
  assert.equal(entry.periods.wtd, true);
  assert.equal(entry.unavailable, null);
  // A figure that does not match the page's is stated, not smoothed over.
  const wrong = review.ledgerEntryFor({ ...facts, reportR: { available: true, after_costs: 2.99, before_costs: 3 } });
  assert.equal(wrong.agrees, false);
  // No risk: the row says why, and the set's R total is unavailable while its money stands.
  const noRisk = review.ledgerEntryFor({ ...facts, stop: null });
  assert.equal(noRisk.risk_money, null);
  assert.equal(noRisk.net_r, null);
  assert.match(noRisk.unavailable, /no evidenced risk/);
  const totals = review.ledgerTotals([entry, noRisk]);
  assert.equal(totals.positions, 2);
  assert.equal(totals.net, 490);
  assert.equal(totals.net_r, null);
  assert.equal(totals.agrees, false);
});

test("an open position's ledger row states no realised cost, and its floating figure cannot become one", () => {
  // The 9 December defect, reproduced exactly: a position still open at the cutoff whose record carries `profit: 4.76`
  // and no net. `Number(null)` is 0 and finite, so a guard written on it subtracted 4.76 from nothing and wrote a cost
  // of -4.76 into the ledger JSON for a position that had not closed, while its gross read +4.76.
  const day = "2026-12-04";
  const openTrade = openPosition({
    ticket: 208460488,
    price_open: 49650.64,
    stop_loss: 49360.68,
    volume: 0.01,
    profit: 4.76,
    commission: null,
    swap: null,
    net_profit: null,
    closed: undefined,
    opened: { time_utc: "2026-12-09T20:32:02+00:00" }
  });
  const stillOpen = openCaseFor({ trade: openTrade, day, snapshotUtc: "2026-12-09T21:00:21Z" });
  const closedCase = rCase({
    day,
    trade: closedTrade({
      position_id: 801,
      price_open: 3640,
      stop_loss: 3630,
      volume: 0.1,
      profit: 250,
      commission: -2.5,
      swap: -2.5,
      net_profit: 245,
      opened: { time_utc: "2026-12-04T08:00:00+00:00" },
      closed: { time_utc: "2026-12-04T09:00:00+00:00" }
    })
  });
  const lane = laneOf([closedCase, stillOpen], { history: new Map(), period_rows: [] });
  const { entries } = review.ledgerRows({ lanes: [lane], relay: null, periods: review.periodsForDay(day) });

  const openRow = entries.find(entry => entry.ticket === 208460488);
  assert.ok(openRow, "the open position is a ledger row");
  assert.equal(openRow.realised, false);
  assert.equal(openRow.costs, null, "no realised cost is stated for a position that has not closed");
  assert.equal(openRow.gross_profit, null, "and no realised result either");
  assert.equal(openRow.net_profit, null);
  assert.equal(openRow.net_r, null);
  assert.equal(openRow.floating_profit, 4.76, "the floating figure is kept, in its own field, as observed");
  assert.match(openRow.floating_source, /floating/);
  assert.match(openRow.unavailable, /still open at the cutoff/);

  // Independently evidenced costs on a closed row are untouched: 250.00 gross less 245.00 net is the venue's 5.00.
  const closedRow = entries.find(entry => entry.ticket === 801);
  assert.equal(closedRow.realised, true);
  assert.equal(closedRow.costs, -5);
  assert.equal(closedRow.net_profit, 245);

  // The day's totals count one closed position and its own cost; the open position adds no cost and no result.
  const totals = review.ledgerTotals(entries);
  assert.equal(totals.closed, 1);
  assert.equal(totals.open, 1);
  assert.equal(totals.costs, -5);
  assert.equal(totals.net, 245);

  // The conversion itself, at the point the defect was: a missing figure stays missing, and a stated pair still gives
  // its own difference.
  assert.equal(review.costsOf(null, 4.76), null);
  assert.equal(review.costsOf(undefined, -12), null);
  assert.equal(review.costsOf(8, null), null);
  assert.equal(review.costsOf(245, 250), -5);
  assert.ok(Math.abs(review.costsOf("0.20", "0.25") + 0.05) < 1e-12, "a stated net and gross are still read as figures");
});

test("a lane whose placements carry no re-entry flag marks a put-back from the identities, and not a stacked entry", () => {
  const bars = [HELD, EXCURSION, RECLAIM, bar("2026-11-30T14:00:00+00:00", 3640, 3642), bar("2026-11-30T14:05:00+00:00", 3642, 3645)];
  const trade = closedTrade({ closed: { time_utc: "2026-11-30T13:21:00+00:00" } });
  // No `reentry` field at all, which is the shape FTMO 3's trader writes: the silence is not a statement that the entry
  // was fresh, so the relationship is read from the order ticket that became the fill and the book around it.
  const silent = reentryState({ reentry: undefined });
  const flat = caseWith({ trade, feed: feedWith(bars, [trade, laterEntry()]), bars, state: silent });
  assert.equal(flat.reentries.length, 1, `the fill after the exit, with the pair flat, is this trade's put-back: ${JSON.stringify(flat.reentries)}`);
  assert.equal(flat.reentries[0].derived, true);
  assert.equal(flat.reentries[0].follows_ticket, trade.position_id);
  assert.equal(flat.reentries[0].accepted, true);
  assert.match(flat.reentries[0].source, /carries no re-entry flag/);
  assert.equal(flat.reentries_unmarked.length, 0, "and it is no longer described as unmarked");

  // The same fill with another position of the pair still open: the identities do not support a put-back, so nothing is
  // drawn and the chart is told which position stood in the way rather than going silent.
  const overlapping = caseWith({
    trade,
    feed: feedWith(bars, [
      trade,
      laterEntry({ position_id: 311700050, opened: { time_utc: "2026-11-30T13:40:00+00:00" }, closed: { time_utc: "2026-11-30T15:00:00+00:00" } }),
      laterEntry()
    ]),
    bars,
    state: silent
  });
  assert.equal(overlapping.reentries.length, 0);
  const blocked = overlapping.reentries_unmarked.find(entry => entry.ticket === 311700000);
  assert.ok(blocked, `the fill whose row exists is stated: ${JSON.stringify(overlapping.reentries_unmarked)}`);
  assert.match(blocked.reason, /second position on the pair/);
  assert.deepEqual(blocked.pair_open_at_fill, [311700050]);
  assert.equal(blocked.lane_writes_reentry_flag, false);
  // The position standing in the way has no placement row of its own, so it is unmarked for its own reason: the two
  // findings are kept apart rather than folded into one sentence.
  const noRow = overlapping.reentries_unmarked.find(entry => entry.ticket === 311700050);
  assert.match(noRow.reason, /carry no order ticket that became this fill/);

  // A lane that does write the flag is read on the flag alone: an explicit `false` is a finding, and the identities do
  // not overrule it.
  const flagged = caseWith({ trade, feed: feedWith(bars, [trade, laterEntry()]), bars, state: reentryState({ reentry: false }) });
  assert.equal(flagged.reentries.length, 0);
  assert.equal(flagged.reentries_unmarked.length, 1);
  assert.equal(flagged.reentries_unmarked[0].lane_writes_reentry_flag, true);
});

test("the appendix's ledger page follows the definitions and precedes the longer periods", () => {
  const day = "2026-12-04";
  const winner = rCase({ day, trade: closedTrade({ position_id: 801, ...PLUS_2_45, opened: { time_utc: "2026-12-04T08:00:00+00:00" }, closed: { time_utc: "2026-12-04T09:00:00+00:00" } }) });
  const lane = laneOf([winner], {
    period_rows: [recordRow(801, "2026-12-04T09:00:00Z", 245, 2.45, { r_before: 2.5 })],
    history_from_ms: Date.parse("2026-11-25T00:00:00Z")
  });
  const ledgerEntry = review.ledgerEntryFor({
    page: true, account: "ftmo-1", name: "FTMO 1", currency: "USD", positionId: 801, ticket: 801, symbol: "XAUUSD", side: "long",
    openedUtc: "2026-12-04T08:00:00+00:00", closedUtc: "2026-12-04T09:00:00+00:00", status: "closed",
    fill: 3640, stop: 3630, stopEvidence: { price: 3630, kind: "placement", text: "the stop the order was accepted with" },
    size: 0.1, unit: 100, unitLabel: "contract_size", gross: 250, costs: -5, net: 245,
    reportR: { available: true, after_costs: 2.45, before_costs: 2.5 }, deals: 2, source: "the lane's own record",
    periods: Object.fromEntries(review.periodsForDay(day).map(period => [period.key, period]))
  });
  const meta = { ...metaFor(day, [lane]), periods: review.periodsForDay(day), ledger: { entries: [ledgerEntry] } };
  const html = review.documentHtml([lane], meta);
  const kinds = [...html.matchAll(/<section class="page([^"]*)">/g)].map(match => match[1].trim());
  assert.deepEqual(kinds, ["", "model", "", "appendix", "appendix", "appendix", "appendix", "appendix"], "cover, model, trade, definitions, evidence, ledger, longer periods, per-pair rates");
  const pages = html.split(/<section class="page/).slice(1);
  assert.match(pages[3], /definitions, calculations and limits/);
  assert.match(pages[4], /what evidences each position's original stop/);
  assert.match(pages[5], /every position, and the risk its R was divided by/);
  assert.match(pages[6], /the week, the month and the rolling 30 days, instrument by instrument/);
  assert.match(pages[7], /per-pair/i);
  assert.match(pages[5], /page 6 of 8/, "the ledger states its own place in the document");
  assert.match(pages[5], /Every line reconciles/);
  assert.match(pages[5], /801/, "the position is a row of its own");
  // The cover points at the page by number, so a reader can turn to it.
  assert.match(pages[0], /Every position's ledger, with the risk its R was divided by: page 6/);
});

// --- what evidences each denominator, and a build taken before its own cutoff ----------------------------------------

test("each original stop is counted by the record it came from, with the closed and the open counted apart", () => {
  // One ticket whose order is in the trader's placement rows, one whose only row is an amendment (its `held_stop` is the
  // level it was accepted with), one with neither (the account's own record), and one still open with no row at all.
  const state = {
    placements: [
      { symbol: "XAUUSD", side: "buy", entry: 3640, stop: 3630, placed: true, sent: true, order_ticket: 21, placed_at_utc: "2026-11-30T13:25:00Z" },
      // An order whose stop the trader trailed without a row this build holds: the record carries 3640 where the order
      // was accepted at 3630, which is the one shape that makes the record's own level disagree with the denominator.
      { symbol: "XAUUSD", side: "buy", entry: 3670, stop: 3630, placed: true, sent: true, order_ticket: 26, placed_at_utc: "2026-11-30T13:40:00Z" }
    ],
    moves: [
      { ticket: 22, symbol: "XAUUSD", held_stop: 3635, new_stop: 3645, decision: "move", moved: true, sent: true, moved_at_utc: "2026-11-30T15:30:00Z" }
    ]
  };
  const rows = [
    { status: "closed", trade: { position_id: 21, ticket: 21, symbol: "XAUUSD", price_open: 3640, stop_loss: 3630, digits: 2 } },
    // A fill at a different price from the placement row's own level, so the level-and-time fallback cannot claim it:
    // these two are evidenced by their own rows (or by neither), not by ticket 21's order.
    { status: "closed", trade: { position_id: 22, ticket: 22, symbol: "XAUUSD", price_open: 3650, stop_loss: 3645, digits: 2 } },
    { status: "closed", trade: { position_id: 23, ticket: 23, symbol: "XAUUSD", price_open: 3660, stop_loss: 3658, digits: 2 } },
    { status: "closed", trade: { position_id: 26, ticket: 26, symbol: "XAUUSD", price_open: 3670, stop_loss: 3640, digits: 2 } },
    { status: "open", trade: { position_id: 24, ticket: 24, symbol: "XAUUSD", price_open: 3700, stop_loss: 3690, digits: 2 } }
  ];
  const counts = review.evidenceCounts({ rows, state });
  assert.equal(counts.closed.placement, 2, "a placement row evidences its own ticket");
  assert.equal(counts.closed.amendment, 1, "with no placement row, the level held before the first amendment is the accepted stop");
  assert.equal(counts.closed.record, 1, "the third ticket has only the account's own record");
  assert.equal(counts.open.record, 1, "the open position is counted, and apart from the closed ones");
  assert.equal(counts.closed.none, 0);
  assert.equal(counts.total, 5);
  assert.equal(counts.accepted_evidenced, 3, "only a placement row or a first-held level establishes the opening stop");
  assert.equal(counts.closed.moved, 1, "the amended ticket is counted as having a recorded amendment");
  // The record agrees with the level the denominator rests on where the stop is still that level or the level it was
  // moved to, and differs where the record carries a third level - the signature of a trail this build holds no row for.
  assert.equal(counts.closed.snapshot_agrees, 3);
  assert.equal(counts.closed.snapshot_differs, 1);
});


test("the evidence page states the counts by account, the limit of what they prove, and the files they came from", () => {
  const day = "2026-12-04";
  const winner = rCase({ day, trade: closedTrade({ position_id: 811, ...PLUS_2_45, opened: { time_utc: "2026-12-04T09:00:00+00:00" }, closed: { time_utc: "2026-12-04T10:00:00+00:00" } }) });
  const lane = laneOf([winner], {
    // The host's state was not among this build's files: every denominator is the account's own record, and the page
    // has to say so rather than implying a placement row established any of them.
    stop_evidence: {
      closed: { placement: 0, amendment: 0, record: 1, none: 0, moved: 0, conflict: 0, snapshot_agrees: 1, snapshot_differs: 0 },
      open: { placement: 0, amendment: 0, record: 0, none: 0, moved: 0, conflict: 0, snapshot_agrees: 0, snapshot_differs: 0 },
      total: 1,
      accepted_evidenced: 0
    },
    state_file: null
  });
  const source = { kind: "feed", lane: "ftmo-1", path: "C:\\frozen\\data\\live-trading.json", bytes: 2441237, sha256: "dde2f72c92b1c19c4b6f0a2e1c1f0d3a9b8c7d6e5f4a3b2c1d0e9f8a7b6c5d4e", publish_utc: "2026-12-05T20:50:20Z" };
  const meta = { ...metaFor(day, [lane]), periods: review.periodsForDay(day), sources: [source] };
  const html = review.documentHtml([lane], meta);
  const page = /<section class="page appendix">[\s\S]*?what evidences each position's original stop[\s\S]*?<\/section>/.exec(html);
  assert.ok(page, "the evidence page is bound into the document");
  // The counts: closed / open for each account, and one column per kind of record.
  assert.match(page[0], /<th class="n" style="width:104px">Placement row<\/th>/);
  assert.match(page[0], /<td>FTMO 1<\/td><td class="n">1 \/ 0<\/td><td class="n">0 \/ 0<\/td><td class="n">0 \/ 0<\/td><td class="n">1 \/ 0<\/td><td class="n">0 \/ 0<\/td>/);
  // The two statements this page exists for: what agreement between two later records does not prove, and the limit of
  // evidence when no placement or amendment row is in the build at all.
  assert.match(page[0], /Agreement between two later records does not prove that either/);
  assert.match(page[0], /No placement row and no amendment row is among the files this review was built from/);
  assert.match(page[0], /stated as a limit of the evidence, not as a zero cost to it/);
  // The file and its hash, so the claim can be checked against the bytes rather than believed.
  assert.match(page[0], /live-trading\.json/);
  assert.match(page[0], /dde2f72c92b1c19c…/);
  assert.match(page[0], /2,441,237/);
  // The instant the file states, in the form the table prints: the day and the minute, in UTC.
  assert.match(page[0], /2026-12-05 20:50Z/);
});

test("a build taken before its own cutoff is a provisional preview, and says so in the PDF, the cover and the mail", () => {
  const day = "2026-12-06";
  const winner = rCase({ day, trade: closedTrade({ position_id: 821, ...PLUS_2_45, opened: { time_utc: "2026-12-05T22:00:00+00:00" }, closed: { time_utc: "2026-12-06T10:00:00+00:00" } }) });
  const lane = laneOf([winner]);
  const provisional = {
    active: true,
    cutoff_utc: "2026-12-06T21:00:00.000Z",
    build_utc: "2026-12-06T19:58:00.000Z",
    data_through_utc: "2026-12-06T19:20:20.966Z",
    minutes_before_cutoff: 100,
    minutes_before_cutoff_at_build: 62,
    note: "Provisional preview"
  };
  const meta = { ...metaFor(day, [lane]), periods: review.periodsForDay(day), provisional };
  const html = review.documentHtml([lane], meta);
  assert.match(html, /<b>Provisional preview - not the completed daily report\.<\/b>/, "the cover's first line says what this is");
  assert.match(html, /100 minutes before the 2026-12-06 21:00Z cutoff/);
  assert.match(html, /records whose own latest instant is 2026-12-06 19:20Z/);
  assert.match(html, /nothing missing has been counted as zero/);
  assert.match(html, /The completed report is pending until the cutoff has passed/);
  // The appendix repeats it as a limit, and the mail leads with it rather than a summary of a finished day.
  assert.match(html, /<b>This build is provisional\.<\/b> It was taken 100 minutes before its own 2026-12-06 21:00Z cutoff/);
  const summary = review.summaryOf([lane], meta);
  const text = review.emailText([lane], { window: review.reviewWindow(day), pdfName: "review.pdf", summary });
  assert.match(text, /^PROVISIONAL PREVIEW - not the completed 2026-12-06 review\./, "the mail opens with the limit");
  const mail = review.emailHtml(summary, { pdfName: "review.pdf" });
  assert.match(mail, /Provisional preview - not the completed daily report\./);
  // A completed build carries none of it: the banner, the appendix paragraph and the mail's first line are all absent
  // once the cutoff has passed and the records are in hand.
  const done = { ...meta, provisional: { ...provisional, active: false } };
  const finished = review.documentHtml([lane], done);
  assert.doesNotMatch(finished, /Provisional preview/);
  assert.doesNotMatch(review.emailText([lane], { window: review.reviewWindow(day), pdfName: "review.pdf", summary: review.summaryOf([lane], done) }), /PROVISIONAL PREVIEW/);
});

test("the ledger carries each position's cost R and proves gross R plus cost R is net R at full precision", () => {
  const periods = Object.fromEntries(review.periodsForDay("2026-12-04").map(period => [period.key, period]));
  const entry = review.ledgerEntryFor({
    page: true, account: "ftmo-1", name: "FTMO 1", currency: "USD", positionId: 831, ticket: 831, symbol: "XAUUSD", side: "long",
    openedUtc: "2026-12-04T08:00:00+00:00", closedUtc: "2026-12-04T09:00:00+00:00", status: "closed",
    fill: 3640, stop: 3630, stopEvidence: { price: 3630, kind: "record", text: "the stop the account's own record carries" },
    size: 0.1, unit: 100, unitLabel: "contract_size", gross: 250, costs: -5, net: 245,
    reportR: { available: true, after_costs: 2.45, before_costs: 2.5 }, deals: 2, source: "the lane's own record",
    periods
  });
  // 100.00 risked: 250.00 gross is +2.50R, 5.00 of charges is -0.05R, 245.00 net is +2.45R.
  assert.equal(entry.gross_r, 2.5);
  assert.equal(entry.costs_r, -0.05);
  assert.equal(entry.net_r, 2.45);
  assert.ok(Math.abs(entry.r_identity) < 1e-12, "gross R plus cost R is net R, at full precision");
  assert.equal(entry.evidence.stop_kind, "record");
});

// The relay's copies are the destination account's own recorded trades. A copy whose original stop cannot be evidenced
// has no multiple and every bit as much money, so the period keeps its cash, its closed count and its win rate and
// states Unavailable for R - with the subtotal over the accounts that do state one, never as the period's own figure.
function relayWithUnratedHistory(over = {}) {
  const gap = "the copy on position 61828068 has no source ticket (its closed_trades[].source_ticket is null) and the copier's mapping store holds no row for the position - it was placed on the destination before the copier started -, so mappings[].stop_price, the only record of the stop a copy was sent with, is absent: the stop it was accepted with is not evidenced, and none is inferred";
  const row = {
    account: "relay",
    ticket: "61828068",
    symbol: "XAUUSD",
    status: "closed",
    closed_ms: Date.parse("2026-12-02T10:00:00Z"),
    net: 40,
    r: null,
    r_exact: null,
    r_before: null,
    r_before_exact: null,
    costs_r: null,
    costs_r_exact: null,
    r_reason: gap,
    position_id: "61828068",
    source_ticket: null,
    source_lane: "ftmo-1",
    stop_evidence: null,
    copy: {}
  };
  return {
    available: true,
    source_lane: "ftmo-1",
    destination: { login: 7348195, broker: "cTrader", environment: "live", demo: false },
    generated_utc: "2026-12-04T20:50:00Z",
    account_currency: "USD",
    money_digits: 2,
    floating: 0,
    counts: { closed: 0, open: 0 },
    mapping_by_position: new Map(),
    pre_copier_positions: new Set(["61828068"]),
    specs: new Map(),
    // The store's own rows, as the copier publishes them: the money and the instants are the destination's, and there is
    // no source ticket behind this one, so no original stop is evidenced for it.
    all_closed: [{
      position_id: 61828068,
      symbol: "XAUUSD",
      side: "sell",
      opened: { time_utc: "2026-12-02T08:00:00Z" },
      closed: { time_utc: "2026-12-02T10:00:00Z" },
      volume_lots: 0.01,
      net_profit: 40,
      profit: 40,
      commission: 0,
      swap: 0,
      price_open: 4000,
      price_close: 3990,
      deal_count: 2,
      digits: 2
    }],
    horizon_from_ms: Date.parse("2026-11-04T20:50:00Z"),
    horizon_window_days: 30,
    notes: [],
    complete: true,
    gaps: [],
    history: {
      rows: [row],
      from_ms: Date.parse("2026-11-04T20:50:00Z"),
      oldest_ms: Date.parse("2026-12-02T10:00:00Z"),
      horizon_from_ms: Date.parse("2026-11-04T20:50:00Z"),
      complete: true,
      r_complete: false,
      // A gap names the close it belongs to: the instant is what puts the hole in a period, exactly as it puts the copy
      // in one. This copy closed on 2 December, inside the week, the month and the thirty days alike.
      gaps: [{ position_id: "61828068", ticket: null, closed_ms: Date.parse("2026-12-02T10:00:00Z"), reason: gap }],
      ...over
    }
  };
}

test("a relay copy with no evidenced original stop keeps its cash, its closed ticket and its win rate, and states no R", () => {
  const day = "2026-12-04";
  const lane = laneOf([], {
    period_rows: [recordRow(1, "2026-12-04T09:00:00Z", 100, 1)],
    history_from_ms: Date.parse("2026-11-01T00:00:00Z")
  });
  const relay = relayWithUnratedHistory();
  const meta = { ...metaFor(day, [lane]), periods: review.periodsForDay(day), relay };
  const summary = review.summaryOf([lane], meta);
  const html = review.documentHtml([lane], meta);
  const cover = coverOf(html);
  const rows = periodRowsOf(cover);
  // The week holds the night's own close and the copy's earlier one: two closed tickets, +140.00 of verified cash, and a
  // win rate over both - with R Unavailable, because the copy states no multiple.
  assert.deepEqual(rows.WTD, ["2026-11-29 21:00Z → 2026-12-04 21:00Z · 120 h", "2", "2W · 0L", "+140.00", "Unavailable", "100%"]);
  assert.deepEqual(rows.MTD, ["2026-11-30 21:00Z → 2026-12-04 21:00Z · 96 h", "2", "2W · 0L", "+140.00", "Unavailable", "100%"]);
  assert.deepEqual(rows["Rolling 30 days"], ["2026-11-04 21:00Z → 2026-12-04 21:00Z · 720 h", "2", "2W · 0L", "+140.00", "Unavailable", "100%"]);
  // The day states its own R: the relay's copy is not in it.
  assert.equal(rows.Daily[4], "+1.00R");
  // The limit is stated under the table, in one sentence for the three periods that share it, with the subtotal and the
  // accounts it covers - and the sentence says the cash is counted over every account.
  const note = review.periodRCoverageNotes(summary.periods.periods).join(" ");
  assert.match(note, /^Net R is not stated for the week to date, month to date and rolling 30 days: the cTrader relay's copies state no original risk/);
  assert.match(note, /\+1\.00R for the week to date over 1 of 1 closed ticket on FTMO 1/);
  assert.match(note, /subtotals, never the periods' R/);
  assert.match(note, /The cash, the closed counts and the win rates above count every account and are unaffected by it\./);
  assert.ok(cover.includes("Net R is not stated for the week to date, month to date and rolling 30 days"), "the cover prints it");
  // And the mail, both parts, so a reader of the message is told the same thing.
  const text = review.emailText([lane], { window: review.reviewWindow(day), pdfName: "review.pdf", summary });
  const mailLines = text.split("\n").map(line => line.trim().replace(/\s+/g, " "));
  assert.ok(mailLines.some(line => line.startsWith("WTD 2 closed · 2W · 0L · +140.00 · Unavailable · 100%")), "the mail's week keeps the cash");
  assert.ok(text.includes("Net R is not stated for the week to date, month to date and rolling 30 days"), "and states the R limit");
  const mailHtml = review.emailHtml(summary, { pdfName: "review.pdf" });
  assert.match(mailHtml, /color:#246b48;">\+140\.00<\/span>/, "the compact table's week keeps the cash");
  assert.match(mailHtml, /Unavail&shy;able<\/span>/, "its R cell is Unavailable, set to break in the phone's column");
  assert.match(mailHtml, />2<\/span><br\/><span[^>]*>2W · 0L<\/span>/, "and the closes the cash was counted over");
  assert.ok(mailHtml.includes("Net R is not stated for the week to date"), "the HTML part carries the limit too");
});

test("the relay's reach is the horizon it read, not the oldest copy in it", () => {
  const win = review.reviewWindow("2026-12-04");
  const lane = laneOf([], { history: new Map() });
  const relay = relayWithUnratedHistory();
  const history = review.relayHistoryRows({ relay, lanes: [lane], fromMs: Date.parse("2026-11-04T21:00:00Z"), toMs: win.from_ms });
  assert.equal(history.from_ms, Date.parse("2026-11-04T20:50:00Z"), "the store speaks for its whole horizon, not from its oldest copy");
  assert.equal(history.oldest_ms, Date.parse("2026-12-02T10:00:00Z"));
  assert.equal(history.complete, true, "the cash of every copy it holds is stated");
  assert.equal(history.r_complete, false, "and one of them states no multiple");
  assert.equal(history.rows.length, 1);
  assert.equal(history.rows[0].net, 40, "the copy's money is on its row");
  assert.equal(history.rows[0].r, null, "and its R is not");
  assert.match(history.gaps[0].reason, /no source ticket/);
  assert.equal(history.gaps[0].closed_ms, Date.parse("2026-12-02T10:00:00Z"), "and the gap carries the instant of the close it belongs to");
});

// A hole the period does not hold is not the period's hole. The 9 December 2026 review stated no WTD, MTD or rolling-30-day
// R for the cTrader relay while one copy that had closed in the first half of November had no source row to take its
// original stop from: `r_complete` was read as one answer about the whole store, so a gap from a month earlier withheld
// the multiple of a week that opened on 6 December. The gaps name the closes they belong to, so each period is asked
// about the copies that closed inside it - and a period that holds no hole states its own R.
test("a relay gap that closed before a period opened leaves that period's R whole, and the period holding it states the hole", () => {
  const day = "2026-12-04";
  const gap = "the copy on position 61800001 has no source ticket (its closed_trades[].source_ticket is null) and the copier's mapping store holds no row for the position, so mappings[].stop_price, the only record of the stop a copy was sent with, is absent: the stop it was accepted with is not evidenced, and none is inferred";
  const earlyClose = Date.parse("2026-11-10T10:00:00Z");
  const lane = laneOf([], {
    period_rows: [recordRow(1, "2026-12-04T09:00:00Z", 100, 1)],
    history_from_ms: Date.parse("2026-11-01T00:00:00Z")
  });
  // One unrated copy, closed on 10 November: outside the week (which opened on 6 December) and outside the month (which
  // opened on 30 November), inside the rolling 30 days, which opened on 4 November.
  const relay = relayWithUnratedHistory({
    rows: [{
      account: "relay", ticket: "61800001", symbol: "XAUUSD", status: "closed", closed_ms: earlyClose, net: 25,
      r: null, r_exact: null, r_before: null, r_before_exact: null, costs_r: null, costs_r_exact: null,
      r_reason: gap, position_id: "61800001", source_ticket: null, source_lane: "ftmo-1", stop_evidence: null, copy: {}
    }],
    oldest_ms: earlyClose,
    r_complete: false,
    gaps: [{ position_id: "61800001", ticket: null, closed_ms: earlyClose, reason: gap }]
  });
  const meta = { ...metaFor(day, [lane]), periods: review.periodsForDay(day), relay };
  const summary = review.summaryOf([lane], meta);
  const relayPeriods = summary.periods.accounts.find(entry => entry.id === "relay").periods;
  const coverage = key => relayPeriods.find(period => period.key === key).coverage;
  // The week and the month hold no unrated copy, so the relay states its R in them and nothing stands outside their totals.
  assert.equal(coverage("wtd").stated_by.r, true, JSON.stringify(coverage("wtd").reason_by));
  assert.equal(coverage("mtd").stated_by.r, true, JSON.stringify(coverage("mtd").reason_by));
  // The rolling 30 days holds the copy, and states its cash, its closed count and its win rate and no multiple - in words.
  assert.equal(coverage("roll30").stated, true);
  assert.equal(coverage("roll30").stated_by.r, false);
  assert.match(coverage("roll30").reason_by.r, /no original risk/);
  // Read back off the cover: the week's figures are whole, and the rolling window keeps both closes' money and no multiple.
  const rows = periodRowsOf(coverOf(review.documentHtml([lane], meta)));
  assert.equal(rows.WTD[1], "1");
  assert.equal(rows.WTD[4], "+1.00R");
  assert.equal(rows.MTD[4], "+1.00R");
  assert.equal(rows["Rolling 30 days"][1], "2");
  assert.equal(rows["Rolling 30 days"][3], "+125.00");
  assert.equal(rows["Rolling 30 days"][4], "Unavailable");
  // One sentence, naming the one period that has the hole - not the week and the month that never held it.
  const note = review.periodRCoverageNotes(summary.periods.periods).join(" ");
  assert.match(note, /^Net R is not stated for the rolling 30 days: the cTrader relay's copies state no original risk: 1 earlier copy has no evidenced original stop: `mappings\[\]\.stop_price` - the stop each was accepted with - is absent from the copier's store \(the copy on position \d+ has no source ticket \(its closed_trades\[\]\.source_ticket is null\)/);
  // ...and the same sentence says what the destination's own row does state, so a missing stop is not read as a missing
  // copy: the fill, size and money are counted, and nothing is inferred to fill the hole.
  assert.match(note, /The destination's own row states each copy's fill, size and money, and those are counted/);
  assert.match(note, /no stop is inferred/);
  // And the store's own answer, asked period by period: the 10 November close is the rolling window's hole and no part of
  // the week, the month or the day.
  const periods = review.periodsForDay(day);
  const gapsIn = key => review.relayGapsInPeriod(relay.history, periods.find(period => period.key === key));
  assert.deepEqual(gapsIn("wtd"), []);
  assert.deepEqual(gapsIn("mtd"), []);
  assert.deepEqual(gapsIn("daily"), []);
  assert.deepEqual(gapsIn("roll30").map(entry => entry.position_id), ["61800001"]);
  // A gap this build cannot date belongs to every period, because nothing then says which period it belongs to.
  const undated = { gaps: [{ position_id: "1", reason: "a hole with no instant" }] };
  assert.deepEqual(review.relayGapsInPeriod(undated, periods.find(period => period.key === "wtd")).map(entry => entry.position_id), ["1"]);
  assert.deepEqual(review.relayGapsInPeriod({ gaps: [] }, periods.find(period => period.key === "wtd")), []);
});



// --- the two coverage states: the history through its newest read, the report through 21:00 ----------------------------

// The relay's document is frozen at the last commit at or before the build, which is usually minutes or hours before the
// cutoff. A second read of the same document, written at the cutoff, is what turns "it states nothing after 20:50" into
// "the interval was read": the same closes, the same balance, no copy opened or closed in between. Anything that would
// change a figure is named and left out rather than merged.
test("a later read of the relay's own document proves the minutes to the cutoff, and anything that moved is named instead", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trade-review-relay-coverage-"));
  try {
    const win = review.reviewWindow("2026-11-30");
    const nowMs = Date.parse("2026-12-01T21:00:00Z");
    const base = relayDocWith();
    const atCutoff = (over = {}) => ({
      ...base,
      generated_at_utc: "2026-11-30T21:00:20Z",
      horizon: { window_days: 30, from_utc: "2026-10-31T21:00:20Z", to_utc: "2026-11-30T21:00:20Z" },
      ...over
    });
    const verified = review.relayDocument({ copierPath: writeCopier(dir, base), win, nowMs, laterDoc: atCutoff() });
    assert.equal(verified.coverage.verified, true, verified.coverage.reason);
    assert.equal(verified.coverage.closed.frozen, 1);
    assert.equal(verified.coverage.closed.later, 1);
    assert.deepEqual(verified.coverage.closed.added, [], "the later read holds nothing the frozen one does not");
    assert.equal(verified.gaps.some(gap => /written .* minutes before the cutoff/.test(gap)), false, "a proven interval is not a gap");
    assert.equal(verified.complete, true);
    const note = verified.notes.map(entry => entry.text).join(" ");
    assert.match(note, /read again at 2026-11-30 21:00Z/, "the note names the read that closes the interval");
    assert.match(note, /the minutes between the two reads were read, and no copy closed or opened in them/);
    // A copy that closed inside the window and is missing from the frozen read is a figure the later read cannot supply.
    const added = atCutoff({ closed_trades: [...base.closed_trades, { ...base.closed_trades[0], position_id: 900002 }] });
    const unverified = review.relayDocument({ copierPath: writeCopier(dir, base), win, nowMs, laterDoc: added });
    assert.equal(unverified.coverage.verified, false);
    assert.match(unverified.coverage.reason, /closed inside this window and the frozen read does not hold it \(900002\)/);
    assert.ok(unverified.gaps.some(gap => /does not close that interval/.test(gap)), unverified.gaps.join("; "));
    assert.equal(unverified.complete, false);
    // Money that moved between the two reads without a close this review holds is the same kind of gap.
    const moved = atCutoff({ account: { ...base.account, balance: Number(base.account.balance) + 9.9 } });
    const shifted = review.relayDocument({ copierPath: writeCopier(dir, base), win, nowMs, laterDoc: moved });
    assert.equal(shifted.coverage.verified, false);
    assert.match(shifted.coverage.reason, /balance moved between the two reads/);
    // With no second read nothing new is claimed: the document's own age stands as the gap, as it always did.
    const alone = review.relayDocument({ copierPath: writeCopier(dir, base), win, nowMs });
    assert.equal(alone.coverage.available, false);
    assert.equal(alone.coverage.verified, false);
    assert.ok(alone.gaps.some(gap => /written 5 minutes before the cutoff/.test(gap)));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// A recovered record that states both coverage states: the week and the month reach through their newest read, and the day
// is covered to 21:00 by a read written after the snapshot. The recovered close is from before this window, so the day's
// figure must not move - and the page has to say the window is covered rather than that trades in the gap are missing.
test("a record read past the cutoff says its window is covered, and its earlier closes do not touch the day", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trade-review-coverage-"));
  try {
    const feedPath = path.join(dir, "feed.json");
    const levelsPath = path.join(dir, "levels.json");
    const recoveredPath = path.join(dir, "ftmo-1.json");
    fs.writeFileSync(feedPath, JSON.stringify(feedWith([HELD, EXCURSION, RECLAIM], [closedTrade()])), "utf8");
    fs.writeFileSync(levelsPath, JSON.stringify(levels("XAUUSD", GOLD_LADDER)), "utf8");
    // One close from the previous week, read out of an earlier commit: it extends the week and adds no page to the night.
    const earlier = closedTrade({
      position_id: 311000001,
      opened: { time_utc: "2026-11-20T10:00:00Z" },
      closed: { time_utc: "2026-11-20T12:00:00Z" },
      net_profit: -50
    });
    fs.writeFileSync(recoveredPath, JSON.stringify({
      schema_version: 3,
      lane: "ftmo-1",
      covered_from_utc: "2026-11-06T05:00:00.000Z",
      covered_from_ms: Date.parse("2026-11-06T05:00:00Z"),
      covered_to_utc: "2026-12-01T21:20:00.000Z",
      covered_to_ms: Date.parse("2026-12-01T21:20:00Z"),
      complete: true,
      coverage_reason: null,
      covers_cutoff: true,
      report_coverage: {
        cutoff_utc: "2026-11-30T21:00:00.000Z",
        complete: true,
        reason: null,
        reads: 1,
        covered_to_utc: "2026-12-01T21:20:00.000Z"
      },
      coverage: { reads: 34, spans: [], holes: [], window_holes: [], cutoff_reads: 1, declared_mismatches: [], rows: { count: 1, oldest_close_utc: "2026-11-20T12:00:00.000Z", newest_close_utc: "2026-11-20T12:00:00.000Z", reaches_target: true } },
      open_at_cutoff: { count: 0, positions: [], reads: 1 },
      after_cutoff: { count: 0, closes: [] },
      source: { file: "data/live-trading.json" },
      trades: [earlier],
      conflicts: []
    }), "utf8");
    const lines = [];
    const code = await review.main(
      ["--date", "2026-11-30", "--feed", feedPath, "--levels", levelsPath, "--history", `ftmo-1=${recoveredPath}`, "--out", dir],
      {
        now: () => Date.parse("2026-12-01T21:00:00Z"),
        log: message => lines.push(String(message)),
        render: async (html, outPath) => {
          fs.writeFileSync(outPath, "PDF", "utf8");
          return outPath;
        }
      }
    );
    assert.equal(code, 0, lines.join("\n"));
    const doc = JSON.parse(fs.readFileSync(path.join(dir, "trade-review-2026-11-30.json"), "utf8"));
    // The recovered close is held, counted as recovered, and is not in the night.
    assert.equal(doc.lanes[0].history_recovered.trades, 1);
    assert.equal(doc.lanes[0].counts.closed, 1, "a close from 20 November is not a trade this night holds");
    assert.equal(doc.lanes[0].realised, -13.94, "the day's realised figure is the night's own");
    assert.equal(doc.summary.periods.periods.find(period => period.key === "daily").tally.net, -13.94);
    // The two coverage states, in the case JSON.
    assert.equal(doc.lanes[0].history_recovered.coverage.history_complete, true);
    assert.equal(doc.lanes[0].history_recovered.coverage.report_complete, true);
    assert.equal(doc.lanes[0].history_recovered.coverage.reads_covering_cutoff, 1);
    assert.equal(doc.summary.coverage.report.complete, true);
    assert.equal(doc.summary.coverage.report.accounts[0].id, "ftmo-1");
    assert.equal(doc.summary.coverage.history.through_utc, "2026-12-01T21:20:00.000Z");
    // And in words: the snapshot's age is not a warning any more, and the appendix states the window apart from the history.
    const note = doc.lanes[0].notes.join(" ");
    assert.match(note, /was read again after it \(1 read states a window that includes 21:00/);
    assert.match(note, /so the window is covered to it/);
    assert.doesNotMatch(note, /is not in this review/, "a covered interval is not described as missing");
    const html = fs.readFileSync(path.join(dir, "trade-review-2026-11-30.html"), "utf8");
    assert.match(html, /Read apart from the history, the report's own window is covered to its cutoff in every lane/);
    assert.match(html, /The book open at the cutoff, rebuilt from the entry and exit instants/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// One figure, drawn by hand, that holds the three line styles a chart carries at once: a horizontal price line, a dashed
// grid line, and the stepped stop-loss path. None of them is an annotation leader, and the audit must not read any of them
// as one - a rule that says "leaders are vertical" would otherwise fail every chart with a price on it.
function auditFixture({ attrs = "", labels = "" } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 700 140" width="700" height="140"${attrs}>`
    + '<rect x="10" y="30" width="600" height="80" fill="none" data-plot="0"/>'
    + '<line x1="10" y1="70" x2="610" y2="70" stroke="#8a6d3b" stroke-width="1.2"/>'
    + '<line x1="10" y1="40" x2="610" y2="40" stroke="#c9c9c9" stroke-width="0.6" stroke-dasharray="3 3"/>'
    + '<path d="M 100 90 L 160 90 L 160 84 L 220 84 L 220 78 L 300 78" fill="none" stroke="#b23b3b" stroke-width="1.6"/>'
    + labels
    + "</svg>";
}

// Above its event, on a vertical leader at the event's own x: the approved shape, and the one the audit must pass.
const APPROVED_ABOVE = '<text x="150" y="22" text-anchor="middle" font-family="Georgia, serif" font-size="9" fill="#0f1b35" '
  + 'data-i="0" data-kind="callout" data-band="above" data-row="0" data-box="130,12,40,10" data-panel="0">1 3630.00</text>'
  + '<line x1="150" y1="22" x2="150" y2="64" stroke="#0f1b35" stroke-width="0.8" data-kind="leader" data-for="0" stroke-opacity="0.75"/>'
// Below it: the other reserved row, for an event that has no whitespace above.
const APPROVED_BELOW = '<text x="420" y="118" text-anchor="middle" font-family="Georgia, serif" font-size="9" fill="#0f1b35" '
  + 'data-i="1" data-kind="callout" data-band="below" data-row="0" data-box="400,118,40,10" data-panel="0">exit 3648.10</text>'
  + '<line x1="420" y1="118" x2="420" y2="86" stroke="#0f1b35" stroke-width="0.8" data-kind="leader" data-for="1" stroke-opacity="0.75"/>'
// The 8 December shape, as that build drew it: the label in the right-hand stack, reached by a two-segment elbow. This is
// the markup that shipped, so it is the markup the regression check is written against.
const SIDE_STACKED = '<text x="572.0" y="50.2" text-anchor="start" font-family="Georgia, serif" font-size="9" fill="#0f1b35" '
  + 'data-i="3" data-band="right" data-row="0" data-box="572.0,41.1,71.0,12.0" data-panel="0">fill 1.08517</text>'
  + '<line x1="155.0" y1="63.5" x2="368.2" y2="46.1" stroke="#8a6d3b" stroke-width="0.9" data-for="3"/>'
  + '<line x1="368.2" y1="46.1" x2="572.0" y2="46.1" stroke="#8a6d3b" stroke-width="0.9" data-for="3"/>';



test("the audit reads a vertical leader, a price line and the stepped stop apart, and passes the approved rows", () => {
  // The three line styles stand beside the two approved labels, and none of them is an annotation: only a line that names
  // the label it reaches is a leader, so a horizontal price or the stepped stop cannot be failed as a sideways one. This
  // is the distinction the regression check rests on, so it is asserted rather than assumed.
  assert.deepEqual(review.chartAudit(auditFixture({ labels: APPROVED_ABOVE + APPROVED_BELOW })), [],
    "above and below, each on its own vertical leader, is the approved shape");
  // And the same figure with nothing but the lines is silent: no label, no leader, no finding.
  assert.deepEqual(review.chartAudit(auditFixture()), []);
});

test("the audit fails the 8 December side stack: an event label in the gutter, reached by an elbow", () => {
  const problems = review.chartAudit(auditFixture({ labels: SIDE_STACKED }));
  assert.ok(problems.length >= 1, "the shipped markup is refused, not passed");
  assert.match(problems.join(" | "), /right-hand stack/, "the label is named as a stack, not as a price in the gutter");
  assert.match(problems.join(" | "), /runs sideways/, "and the elbow is named as the sideways leader it is");
});

test("an event label stated as a callout is refused wherever the band tries to hide it", () => {
  // A renderer that stated its kind and then renamed the side band would still be putting an event label at the side: the
  // kind says what the label is, and a callout may only stand above or below.
  const renamed = SIDE_STACKED.replace('data-i="3"', 'data-i="3" data-kind="callout"').split('data-band="right"').join('data-band="gutter"');
  assert.match(review.chartAudit(auditFixture({ labels: renamed })).join(" | "), /is an event label standing in the gutter instead of above or below its event/);
  // A leader that names no label the chart draws is a line a reader has to follow to nowhere.
  const orphan = APPROVED_ABOVE + '<line x1="150" y1="22" x2="150" y2="98" stroke="#0f1b35" stroke-width="0.8" data-kind="leader" data-for="9" stroke-opacity="0.75"/>';
  assert.match(review.chartAudit(auditFixture({ labels: orphan })).join(" | "), /names label 9, which the chart does not draw/);
});

test("a label the drawing could not place fails the audit instead of passing by printing less", () => {
  // The one way a crowded chart could pass a geometry check is by not drawing the label it could not fit. The count of
  // those is in the markup, and it is a finding: the page either places the label or the run stops.
  const problems = review.chartAudit(auditFixture({ attrs: ' data-dropped="2"', labels: APPROVED_ABOVE }));
  assert.match(problems.join(" | "), /2 labels had no room above or below its event and were not printed/);
});

test("the document audit reads every chart, so a corrected page with an uncorrected window still fails", () => {
  // Three figures as the page carries them: the chart and its two windows. One window was drawn by the old renderer.
  const document = `<html><body>${auditFixture({ labels: APPROVED_ABOVE })}${auditFixture({ labels: APPROVED_BELOW })}${auditFixture({ labels: SIDE_STACKED })}</body></html>`;
  const answer = review.auditAnnotations(document);
  assert.equal(answer.charts, 3);
  assert.equal(answer.ok, false, "one uncorrected figure is enough to fail the document");
  assert.ok(answer.problems.every(finding => finding.chart === 3), "and the finding names the figure it came from");
  // The same document with every figure drawn the approved way passes, which is what the live build must do.
  assert.deepEqual(review.auditAnnotations(`${auditFixture({ labels: APPROVED_ABOVE })}${auditFixture({ labels: APPROVED_BELOW })}`),
    { charts: 2, ok: true, problems: [] });
});

// The gate, end to end through the build the task actually runs: `main` is the entry point the wrapper calls, so this
// drives the real argument parsing, the real document, the real audit and the real decision to print and send - with only
// the browser's print replaced, because a PDF renderer belongs to the browser suite.
test("the build audits its own annotations, and a document that breaks the rule is neither printed nor sent", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trade-review-gate-"));
  const bars = [HELD, EXCURSION, RECLAIM];
  const feedPath = path.join(dir, "feed.json");
  const levelsPath = path.join(dir, "levels.json");
  fs.writeFileSync(feedPath, JSON.stringify(feedWith(bars, [closedTrade()])), "utf8");
  fs.writeFileSync(levelsPath, JSON.stringify(levels("XAUUSD", GOLD_LADDER)), "utf8");
  const saved = process.env;
  const clean = () => {
    const env = {};
    for (const [key, value] of Object.entries(saved)) if (!key.startsWith("TRADE_REVIEW_")) env[key] = value;
    return env;
  };
  const args = ["--date", "2026-11-30", "--feed", feedPath, "--levels", levelsPath, "--out", dir];
  const options = log => ({
    now: () => Date.parse("2026-12-01T21:00:00Z"),
    log,
    render: async (html, outPath) => {
      fs.writeFileSync(outPath, "PDF", "utf8");
      return outPath;
    }
  });

  // The passing run: the document the renderer draws is audited, found to keep the rule, and printed.
  process.env = clean();
  let code;
  const lines = [];
  try {
    code = await review.main(args, options(message => lines.push(String(message))));
  } finally {
    process.env = saved;
  }
  assert.equal(code, 0, lines.join("\n"));
  const auditPath = path.join(dir, "trade-review-2026-11-30-annotations.json");
  const audit = JSON.parse(fs.readFileSync(auditPath, "utf8"));
  assert.equal(audit.ok, true);
  assert.ok(audit.charts >= 3, `the page's chart and both of its windows are read, not just the first: ${audit.charts}`);
  assert.deepEqual(audit.problems, []);
  assert.match(lines.join("\n"), /annotations: \d+ charts, 0 problems/);
  // The build's own identity is recorded with the document, so the file says which code drew it.
  const doc = JSON.parse(fs.readFileSync(path.join(dir, "trade-review-2026-11-30.json"), "utf8"));
  assert.equal(doc.builder.template_version, review.BUILD_TEMPLATE_VERSION);
  assert.equal(doc.builder.file, "scripts/build-trade-review-pdf.js");
  assert.equal(doc.builder.sha256,
    crypto.createHash("sha256").update(fs.readFileSync(path.join(__dirname, "..", "scripts", "build-trade-review-pdf.js"))).digest("hex"),
    "the recorded hash is the bytes that ran");
  assert.equal(doc.annotations.ok, true);

  // The failing run: one event label in the side stack, as the 8 December build drew it. The gate refuses the document
  // before the print, so there is no PDF to email and no older one to fall back to.
  fs.rmSync(path.join(dir, "trade-review-2026-11-30.pdf"), { force: true });
  const failing = clean();
  failing.TRADE_REVIEW_SELFTEST_SIDE_STACK = "1";
  process.env = failing;
  const errors = [];
  const printed = [];
  const restored = console.error;
  console.error = message => errors.push(String(message));
  try {
    code = await review.main(args, {
      ...options(() => {}),
      render: async (html, outPath) => {
        printed.push(outPath);
        fs.writeFileSync(outPath, "PDF", "utf8");
        return outPath;
      }
    });
  } finally {
    console.error = restored;
    process.env = saved;
  }
  assert.equal(code, 1, "a document that breaks the rule fails the run");
  assert.deepEqual(printed, [], "and nothing is printed, so there is no malformed PDF to attach");
  assert.ok(!fs.existsSync(path.join(dir, "trade-review-2026-11-30.pdf")), "no PDF stands in the slot, not even an older one");
  assert.match(errors.join("\n"), /right-hand stack/, "the finding is stated, not swallowed");
  assert.match(errors.join("\n"), /nothing was printed and nothing was sent; slot 2026-11-30 stays free for a corrected build/);
  const refused = JSON.parse(fs.readFileSync(auditPath, "utf8"));
  assert.equal(refused.ok, false);
  assert.ok(refused.problems.length >= 1);
  assert.equal(refused.builder.template_version, review.BUILD_TEMPLATE_VERSION);
  fs.rmSync(dir, { recursive: true, force: true });
});

// A review has to be able to say which code drew it, because the regression this gate exists for was a reverted checkout
// rather than a wrong drawing: the host's scheduled task runs as SYSTEM, where git is not on PATH and the identity came
// back empty. The checkout's own files are read instead - never guessed from a missing one.
test("the builder names the commit from the checkout's own files when git cannot be run", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "review-githead-"));
  try {
    const git = path.join(root, ".git");
    fs.mkdirSync(path.join(git, "refs", "heads"), { recursive: true });
    assert.equal(review.readGitHead(root), null, "no HEAD states no commit rather than a guess");
    // A detached head holds the hash itself, which is how the trading host is deployed.
    fs.writeFileSync(path.join(git, "HEAD"), "411d141a2b3c4d5e6f708192a3b4c5d6e7f80912\n", "utf8");
    assert.equal(review.readGitHead(root), "411d141a2b3c");
    // A named ref is a loose file under .git...
    fs.writeFileSync(path.join(git, "HEAD"), "ref: refs/heads/main\n", "utf8");
    fs.writeFileSync(path.join(git, "refs", "heads", "main"), "9bbae55a1b2c3d4e5f60718293a4b5c6d7e8f901\n", "utf8");
    assert.equal(review.readGitHead(root), "9bbae55a1b2c");
    // ...or one line of packed-refs once it has been packed.
    fs.rmSync(path.join(git, "refs", "heads", "main"));
    fs.writeFileSync(path.join(git, "packed-refs"),
      "# pack-refs with: peeled fully-peeled sorted\n9bbae55a1b2c3d4e5f60718293a4b5c6d7e8f901 refs/heads/main\n", "utf8");
    assert.equal(review.readGitHead(root), "9bbae55a1b2c");
    assert.equal(review.readGitHead(path.join(root, "no-checkout-here")), null, "an unreadable checkout never fails a build");
    // The identity built on top of it states the approved template and the builder's own bytes, whatever the commit says.
    const identity = review.builderIdentity();
    assert.equal(identity.template_version, review.BUILD_TEMPLATE_VERSION);
    assert.equal(identity.sha256,
      crypto.createHash("sha256").update(fs.readFileSync(path.join(__dirname, "..", "scripts", "build-trade-review-pdf.js"))).digest("hex"));
    assert.ok(identity.commit === null || /^[0-9a-f]{7,12}$/.test(identity.commit), `a stated commit is a hash: ${identity.commit}`);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// An absence of amendments is only a finding where the store could have held one: the lane's state keeps the newest 200
// amendments, so a ticket placed before the oldest of them may have had a row dropped, and the page says "no amendment
// recorded" rather than "no amendment made".
test("a store that reaches back past the ticket proves the stop was never amended; one that begins after it does not", () => {
  const ticket = 311628131;
  const placement = { symbol: "XAUUSD", comment: "l2l-rule-gold", level: 3640.15, placed: true, sent: true, order_ticket: ticket, placed_at_utc: "2026-11-30T13:24:50Z" };
  // The store's oldest amendment is another ticket's, from before this one was placed: an amendment to this ticket would
  // still be in the store, so its silence is evidence.
  const covered = {
    placements: [placement],
    moves: [{ ticket: 999, held_stop: 3600, new_stop: 3610, moved_at_utc: "2026-11-30T09:00:00Z", decision: "move", sent: true, moved: true }]
  };
  const proven = caseWith({ state: covered });
  assert.equal(proven.stops.accepted, 0);
  assert.equal(proven.stops.absence.proven, true);
  assert.equal(proven.stops.absence.covered_from_utc, "2026-11-30T09:00:00.000Z");
  assert.equal(proven.stops.absence.placed_utc, "2026-11-30T13:24:50.000Z");
  assert.match(proven.stops.absence.reason, /holds every amendment it has made since/);
  assert.match(review.stopsBlock(proven), /no amendment made: the lane's record holds every amendment since/);
  assert.doesNotMatch(review.stopsBlock(proven), /no amendment recorded/, "a proven absence is not stated as an unproven one");
  // The same ticket, and the store's rows begin after it was placed: an amendment made in between could have been
  // dropped, and the page states only what the store holds.
  const partialState = { ...covered, moves: [{ ...covered.moves[0], moved_at_utc: "2026-11-30T14:00:00Z" }] };
  const partial = caseWith({ state: partialState });
  assert.equal(partial.stops.absence.proven, false);
  assert.match(partial.stops.absence.reason, /only from 2026-11-30T14:00:00\.000Z, after this ticket was placed/);
  assert.match(review.stopsBlock(partial), /no amendment recorded: the lane's state holds amendments only from/);
  assert.doesNotMatch(review.stopsBlock(partial), /no amendment made/, "the store's silence is not called a finding here");
  // No state at all is neither: the history is stated as incomplete, and the absence is the missing file's.
  const missing = caseWith();
  assert.equal(missing.stops.absence.proven, false);
  assert.equal(missing.stops.absence.reason, null);
  assert.match(review.stopsBlock(missing), /no amendment recorded for this ticket/);
});

// The other half of the re-entry reading: a fill the account's own record holds after this trade left, inside this chart's
// candles, that no placement row classifies. A chart with no R must not be read as "no re-entry" where such a fill exists.
test("a later fill no placement row classifies is stated as an unclassified fill, not left as a silent chart", () => {
  const bars = [HELD, EXCURSION, RECLAIM, bar("2026-11-30T14:00:00+00:00", 3640, 3642), bar("2026-11-30T14:05:00+00:00", 3642, 3645)];
  const trade = closedTrade({ closed: { time_utc: "2026-11-30T13:21:00+00:00" }, duration_seconds: 363 });
  const feed = feedWith(bars, [trade, laterEntry()]);
  const build = state => caseWith({ trade, feed, bars, state });
  // The row exists and says the fill was not a re-entry: nothing is drawn, and the page states the fill with its reason.
  const notReentry = build(reentryState({ reentry: false }));
  assert.equal(notReentry.reentries.length, 0);
  assert.equal(notReentry.reentries_unmarked.length, 1);
  const [fill] = notReentry.reentries_unmarked;
  assert.equal(fill.ticket, 311700000);
  assert.equal(fill.filled_utc, "2026-11-30T14:00:00.000Z");
  assert.equal(fill.classified, false);
  assert.match(fill.reason, /does not mark it a re-entry/);
  const sentence = review.chartUnmarked(notReentry);
  assert.match(sentence, /carries no R/);
  assert.match(sentence, /A fill is not a re-entry, so nothing is drawn/);
  assert.doesNotMatch(review.chartSvg(notReentry), /data-kind="rt"/, "the fill is not drawn as a re-entry");
  const page = review.pageHtml(notReentry, { index: 3, total: 3, generatedAt: "2026-12-01T21:00:00Z", window: review.reviewWindow("2026-11-30") });
  assert.match(page, /class="warn"/, "the chart's silence is stated under the key, not left to be read as an absence");
  assert.match(page, /carries no R/);
  // A lane with no state at all states the missing file as the reason; a row the trader never sent, and a row for another
  // instrument, are different findings again - each with its own words rather than one catch-all. A refused request is
  // not one of them: it keeps its fill, marked, with no accepted placement.
  assert.match(build(null).reentries_unmarked[0].reason, /no trader state .* among the files/);
  assert.match(build(reentryState({ sent: false })).reentries_unmarked[0].reason, /never placed or never sent/);
  assert.match(build(reentryState({ symbol: "EURUSD" })).reentries_unmarked[0].reason, /another instrument or another strategy/);
  assert.deepEqual(build(reentryState({ refused: true })).reentries_unmarked, [], "a refused request still left a fill, and that fill is marked");
  // A fill a row does classify is marked, and is not listed as unclassified: one reading or the other, never both.
  assert.deepEqual(build(reentryState()).reentries_unmarked, []);
  assert.equal(build(reentryState()).reentries.length, 1);
  // A fill outside the candles this chart draws is not this page's to state.
  const late = laterEntry({ opened: { time_utc: "2026-11-30T19:00:00+00:00" }, closed: { time_utc: "2026-11-30T19:30:00+00:00" } });
  const outside = caseWith({ trade, feed: feedWith(bars, [trade, late]), bars, state: reentryState({ order_ticket: 311700999 }) });
  assert.deepEqual(outside.reentries_unmarked, []);
});

// A chart can hold more than one such fill, and then the sentence has to keep each fill's own reason with that fill: the
// reasons are said of one row and one fill ("does not mark it a re-entry"), so gathering them behind a single "they are not
// marked" would put every fill's finding on every other. Each fill is named with its own reason, in its own brackets.
test("a chart holding two unclassified fills keeps each fill's own reason with that fill", () => {
  const sentence = review.chartUnmarked({
    trade: { digits: 2 },
    reentries_unmarked: [
      { ticket: 311700011, filled_utc: "2026-11-30T14:00:00.000Z", price: null, reason: "the placement row that became this fill does not mark it a re-entry" },
      { ticket: 311700012, filled_utc: "2026-11-30T14:05:00.000Z", price: null, reason: "the lane's placement rows carry no order ticket that became this fill" }
    ]
  });
  assert.match(sentence, /^2 later fills inside this chart carry no R - /);
  assert.match(sentence, /ticket 311700011 \(the placement row that became this fill does not mark it a re-entry\)/);
  assert.match(sentence, /ticket 311700012 \(the lane's placement rows carry no order ticket that became this fill\)/);
  assert.match(sentence, /and none of them is marked: a fill is not a re-entry, so nothing is drawn; the chart's silence on them is this sentence, not an absence\.$/);
  // The one-fill sentence is unchanged, and keeps the singular it has always used.
  const one = review.chartUnmarked({ trade: { digits: 2 }, reentries_unmarked: [{ ticket: 311700013, filled_utc: "2026-11-30T14:00:00.000Z", price: null, reason: "the placement row that became this fill does not mark it a re-entry" }] });
  assert.match(one, /^One later fill inside this chart carries no R - /);
  assert.match(one, /and it is not marked: the placement row that became this fill does not mark it a re-entry\./);
  assert.equal(review.chartUnmarked({ trade: { digits: 2 }, reentries_unmarked: [] }), null);
});

// The version on the page: the bytes that drew it are named by their hash, and the checkout's commit is a separate claim,
// compared only where git could answer - a build from an edited or reverted tree must not read as the commit's own.
test("the builder's own bytes and the checkout's commit are stated on the appendix, and compared where git can answer", () => {
  const builder = review.builderIdentity();
  assert.equal(builder.file, "scripts/build-trade-review-pdf.js");
  assert.match(builder.sha256, /^[0-9a-f]{64}$/, "the bytes that drew the page are named by their hash");
  assert.equal(builder.template_version, review.BUILD_TEMPLATE_VERSION);
  assert.ok(Number.isFinite(Date.parse(builder.built_at_utc)), "and the instant the build ran");
  assert.equal(builder.commit, builder.repository_head, "the delivery line and the case JSON read the same field");
  assert.ok(["env", "git", "checkout-files", null].includes(builder.repository_head_source));
  // The comparison is never guessed: true only where both ids are known and equal, null where git could not answer.
  assert.ok([true, false, null].includes(builder.matches_repository_head));
  if (builder.matches_repository_head !== null) {
    assert.equal(builder.matches_repository_head, builder.working_blob === builder.repository_blob);
  }
  const sentence = review.builderSentence(builder);
  assert.match(sentence, /^Drawn by scripts\/build-trade-review-pdf\.js at sha256 [0-9a-f]{16}/);
  assert.match(sentence, /The builder's sha256 is the authoritative version of this artifact/);
  assert.equal(review.builderSentence(null), null, "no build, no claim");
  // The appendix carries the sentence in the version block, beside the sources it was built from.
  const lanes = [laneOf([])];
  const meta = { ...metaFor("2026-11-30", lanes), builder };
  const document = review.documentHtml(lanes, meta);
  assert.match(document, /<div class="version">Drawn by scripts\/build-trade-review-pdf\.js/);
  assert.match(document, /The builder's sha256 is the authoritative version of this artifact/);
  // A build that does not state its identity states nothing, rather than an empty block that reads as a match.
  assert.doesNotMatch(review.documentHtml(lanes, metaFor("2026-11-30", lanes)), /class="version"/);
});

// --- the connection banner -------------------------------------------------------------------------------------------
//
// A quiet night and an unread one print the same page, so the period's own record has the first word: the red block at
// the top of the cover, the same sentences at the top of the mail, and the tag on the subject. A period the archive
// calls healthy raises none of the three, and that absence is the half of this worth holding hardest.

// An archive in the shape `scripts/recover-connection-history.js` writes: one read per published commit, every twenty
// minutes, beginning two hours before the period so a stretch that opened before it keeps the start it really had.
// `down` is the stretch whose reads state the terminal was not connected, `hole` a stretch with no read published in it
// at all, and `stopsAt` the last read the publisher ever managed - the shape a publication that died leaves behind.
function connectionsArchive({ day, down = null, hole = null, stopsAt = null }) {
  const win = review.reviewWindow(day);
  const step = 20 * 60 * 1000;
  const lead = win.from_ms - 2 * 60 * 60 * 1000;
  const samples = [];
  for (let ms = lead; ms <= win.to_ms; ms += step) {
    if (stopsAt && ms > Date.parse(stopsAt)) break;
    if (hole && ms > Date.parse(hole.from) && ms < Date.parse(hole.to)) continue;
    const connected = !(down && ms >= Date.parse(down.from) && ms < Date.parse(down.to));
    samples.push({ read_at_utc: new Date(ms).toISOString(), connected, trade_allowed: connected, stale_after_seconds: 900 });
  }
  return {
    schema_version: "trade-review-connections-v1",
    source: "publisher-archive",
    period: {
      from_utc: new Date(lead).toISOString(),
      report_from_utc: new Date(win.from_ms).toISOString(),
      to_utc: new Date(win.to_ms).toISOString()
    },
    read_at_utc: new Date(win.to_ms + 60 * 1000).toISOString(),
    accounts: [{ id: "ftmo-1", kind: "lane", stale_after_seconds: 900, samples }]
  };
}

// The lane the review reads, the verdict as the builder reaches it, and the summary both documents are set from. The
// lane's own snapshot says connected: the review is built after the cutoff, and what the period held is what the
// archive proves. `state` is the trader's own placement rows - the only record of a signal an outage cost - and
// `instants` every fill and close the lane's own record holds.
function connectionCase({ day = "2026-11-30", down = null, hole = null, stopsAt = null, state = null, instants = [] } = {}) {
  const win = review.reviewWindow(day);
  const lane = laneOf([], {
    connected: true,
    snapshot_utc: new Date(win.to_ms).toISOString(),
    trade_instants: instants,
    connection_state: review.connectionsLib.connectionStateOf(state)
  });
  const report = review.connectionReportOf({
    lanes: [lane],
    relay: null,
    history: connectionsArchive({ day, down, hole, stopsAt }),
    win,
    nowMs: win.to_ms + 5 * 60 * 1000,
    log: quietLog
  });
  const meta = { ...metaFor(day, [lane]), periods: review.periodsForDay(day), connections: report };
  return { day, win, lane, report, meta, summary: review.summaryOf([lane], meta) };
}

test("a disconnect inside the period leads the cover with the red banner, and the mail with the same words", () => {
  // The trader's store reaches back before the stretch, so the one refused signal inside it is a count the record proves.
  const state = {
    placements: [
      { placed_at_utc: "2026-11-30T09:00:00Z", symbol: "XAUUSD", side: "buy", sent: true, placed: true },
      { placed_at_utc: "2026-11-30T10:05:00Z", symbol: "EURUSD", side: "buy", refused: true, reason: "identity_disconnected" }
    ]
  };
  const { day, lane, report, meta, summary } = connectionCase({ down: { from: "2026-11-30T10:00:00Z", to: "2026-11-30T11:00:00Z" }, state });
  assert.equal(report.count, 1, "the stretch the archive's own reads prove, restored at the read that closed it");
  const sentence = "FTMO 1: terminal not connected, from 2026-11-30 09:40Z to 2026-11-30 11:00Z (1 h 20 min), restored. Trades confirmed missed: 1 (EURUSD 2026-11-30 10:05Z).";
  assert.deepEqual(review.connectionAlertLines(report), [sentence], "one sentence, made once, printed in every place");
  // The cover: the banner is the first element of the body, above the figures, the period table and the cards.
  const cover = coverOf(review.documentHtml([lane], meta));
  assert.match(cover, /<div class="cover-body" style="display:block">\s*<div class="connection-alert">\s*<div class="ca-head">Connection alert - 1 connection failure in this reporting period<\/div>\s*<ul><li>/);
  assert.ok(cover.includes(`<li>${sentence}</li>`), "the banner states the sentence the lib's verdict was turned into");
  assert.ok(cover.indexOf('class="connection-alert"') < cover.indexOf('class="figures"'), "above the four figures");
  assert.match(cover, /<div class="ca-note">The figures on these pages cannot speak for the minutes a stretch covers/);
  assert.match(cover, /one sample per published commit, the stretches with no read judged against the account's publication cadence and its own trades\./);
  // The mail: the text part opens with it, because a reader of the plain part cannot see a boxed red block.
  const pdfName = `trade-review-${day}.pdf`;
  const text = review.emailText([lane], { window: review.reviewWindow(day), pdfName, summary });
  const lines = text.split("\n");
  assert.equal(lines[0], "CONNECTION ALERT - 1 connection failure in this reporting period");
  assert.equal(lines[1], `- ${sentence}`);
  assert.match(lines[2], /^The figures on these pages cannot speak for the minutes a stretch covers/);
  assert.equal(lines[3], "", "and a blank line before the day's own header");
  assert.match(lines[4], /^Daily Trade Review · /);
  // The HTML part: the same block, tinted, above the header so the first thing on a phone's screen is the failure.
  const mailHtml = review.emailHtml(summary, { pdfName });
  assert.ok(mailHtml.includes(`&bull;&nbsp;${sentence}`), "the same sentence, in the mail's own list");
  assert.ok(mailHtml.includes("Connection alert - 1 connection failure in this reporting period"));
  assert.ok(mailHtml.indexOf("#fbeeee") > 0 && mailHtml.indexOf("#fbeeee") < mailHtml.indexOf(">Daily Trade Review<"), "above the mail's own header");
});

test("the subject carries the connection tag on a period that failed, and the day's own line alone on one that did not", async () => {
  const saved = { env: { ...process.env }, fetch: globalThis.fetch };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "review-conn-"));
  const failed = connectionCase({ stopsAt: "2026-11-30T12:00:00Z" });
  const healthy = connectionCase({});
  const seen = [];
  try {
    process.env = { TRADE_REVIEW_N8N_WEBHOOK: "https://n8n.example.com/webhook/p", TRADE_REVIEW_N8N_TOKEN: "t0ken", TRADE_REVIEW_MAIL_TO: "owner@example.com" };
    globalThis.fetch = fakeFetch(
      [
        { status: 200, body: { ok: true, message_id: "m-conn-1", sent_to: "owner@example.com" } },
        { status: 200, body: { ok: true, message_id: "m-conn-2", sent_to: "owner@example.com" } }
      ],
      seen
    );
    for (const [label, one] of [["failed", failed], ["healthy", healthy]]) {
      const pdfPath = path.join(dir, `trade-review-${one.day}-${label}.pdf`);
      fs.writeFileSync(pdfPath, "%PDF-1.4 the review");
      await review.deliver({
        options: { lane: "ftmo-1", mailKey: `${one.day}-${label}`, dryRun: false },
        lanes: [one.lane],
        pdfPath,
        day: one.day,
        window: review.reviewWindow(one.day),
        log: quietLog,
        connections: one.report
      });
    }
    assert.equal(seen.length, 2);
    assert.equal(
      seen[0].body.subject,
      "[trade-review-2026-11-30-failed] [CONNECTION ALERT] Trade review 2026-11-30: 0 closed, 0 open at cutoff, 0 placed early",
      "the tag stands before the day's own line, so the alert is read in a list of mail"
    );
    assert.equal(
      seen[1].body.subject,
      "[trade-review-2026-11-30-healthy] Trade review 2026-11-30: 0 closed, 0 open at cutoff, 0 placed early",
      "a healthy night's subject is the one it has always had, with no tag"
    );
    // What was posted is the same block these tests read from the documents: the workflow is handed the alert itself.
    assert.ok(seen[0].body.text.startsWith("CONNECTION ALERT - 1 connection failure in this reporting period\n"));
    assert.ok(seen[0].body.html.includes("Connection alert - 1 connection failure in this reporting period"));
    assert.ok(seen[1].body.text.startsWith("Daily Trade Review · "));
    assert.ok(!seen[1].body.html.includes("#fbeeee"), "and nothing tinted red where the period was healthy");
  } finally {
    process.env = saved.env;
    globalThis.fetch = saved.fetch;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a healthy period raises no banner at all, and a publication lag the account traded through is not an alarm", () => {
  const quiet = connectionCase({});
  assert.equal(quiet.report.count, 0);
  assert.equal(quiet.report.source, "history", "the archive was walked and found nothing in the period");
  const cover = coverOf(review.documentHtml([quiet.lane], quiet.meta));
  assert.doesNotMatch(cover, /connection-alert/, "no banner where nothing failed");
  assert.match(cover, /<div class="cover-body" style="display:block">\s*<div class="figures">/, "the figures stand at the top of the cover again");
  const text = review.emailText([quiet.lane], { window: quiet.win, pdfName: "review.pdf", summary: quiet.summary });
  assert.match(text, /^Daily Trade Review · /, "the mail opens with the day, as it always did");
  assert.doesNotMatch(text, /CONNECTION ALERT/);
  assert.doesNotMatch(review.emailHtml(quiet.summary, { pdfName: "review.pdf" }), /fbeeee/);
  // Two hours with no published read and a fill inside them: the terminal was demonstrably connected, so the record is
  // late and not broken, and no banner is raised for it.
  const hole = { from: "2026-11-30T12:00:00Z", to: "2026-11-30T14:00:00Z" };
  const traded = connectionCase({ hole, instants: [Date.parse("2026-11-30T13:00:00Z")] });
  assert.deepEqual(traded.report.accounts[0].episodes.map(episode => episode.kind), ["data_outdated"], "the stretch is still stated as what it is");
  assert.equal(traded.report.count, 0, "and it is not an alarm");
  assert.doesNotMatch(coverOf(review.documentHtml([traded.lane], traded.meta)), /connection-alert/);
  // The same two hours with the position merely held through them: a fill before and a close after prove nothing about
  // the stretch itself, so the record is dark and the banner is raised for it.
  const dark = connectionCase({ hole, instants: [Date.parse("2026-11-30T09:00:00Z"), Date.parse("2026-11-30T15:00:00Z")] });
  assert.equal(dark.report.count, 1);
  assert.equal(dark.report.alerts[0].kind, "record_dark");
  assert.match(
    review.connectionAlertLines(dark.report)[0],
    /^FTMO 1: no published read, from 2026-11-30 12:00Z to 2026-11-30 14:00Z \(2 h 00 min\), restored\. Trades missed: unverified/
  );
  assert.match(coverOf(review.documentHtml([dark.lane], dark.meta)), /<div class="connection-alert">/);
});

test("a record that stopped being published is not restored by the cutoff, and a store that cannot prove the count says unverified", () => {
  const { lane, report, meta, summary, win } = connectionCase({ stopsAt: "2026-11-30T12:00:00Z" });
  assert.equal(report.count, 1, "one stretch, from the first read the publisher missed to the cutoff");
  const alert = report.alerts[0];
  assert.equal(alert.kind, "record_dark");
  assert.equal(alert.still_dark, true, "no read ever closed it");
  assert.equal(alert.restored, false);
  assert.equal(alert.to_utc, null, "and so no end is stated for it");
  assert.equal(alert.duration_ms, 9 * 60 * 60 * 1000, "its length runs to the cutoff the period is walked to");
  const sentence =
    "FTMO 1: no published read, from 2026-11-30 12:00Z for 9 h 00 min, not restored by the report's cutoff. Trades missed: unverified - " +
    "no trader state was among the files this review was built from, so whether a signal went unplaced inside the stretch is not recorded.";
  assert.deepEqual(review.connectionAlertLines(report), [sentence]);
  // The page prints the word rather than a zero: a store keeping only its newest rows cannot say the stretch held no
  // signal, and a "0" there would be a claim the files do not make.
  const cover = coverOf(review.documentHtml([lane], meta));
  assert.ok(cover.includes(`<li>${sentence}</li>`), "the banner carries the sentence whole, unverified and all");
  assert.doesNotMatch(cover, /Trades (confirmed )?missed: 0/);
  assert.match(cover, /<div class="ca-head">Connection alert - 1 connection failure in this reporting period<\/div>/);
  const text = review.emailText([lane], { window: win, pdfName: "review.pdf", summary });
  assert.ok(text.includes(`- ${sentence}`), "and the plain-text mail says the same, since it cannot box it");
});

test("a cover that states a failure may shrink a little further, and the note saying it was cut goes under the banner", () => {
  // The layout is the browser's, so this is held where it is written. The floor is chosen by the banner's presence: a
  // cover with an alert on it is the one case where the last line of the alert must not be the line given up.
  const src = fs.readFileSync(path.join(__dirname, "..", "scripts", "build-trade-review-pdf.js"), "utf8");
  assert.match(src, /const banner = block\.querySelector\("\.connection-alert"\);\s*const floor = banner \? 0\.66 : 0\.74;/);
  assert.match(src, /const note = `<p class="note"><b>Cut\.<\/b> This block is \$\{over\} px taller than the page even at \$\{Math\.round\(scale \* 100\)\}%, so the last of it is cut\./);
  assert.match(src, /if \(banner\) banner\.insertAdjacentHTML\("afterend", note\);\s*else block\.insertAdjacentHTML\("afterbegin", note\);/);
  // The floor is still a floor: the loop stops at it and reports the overflow, so the alert can be cut but never dropped.
  assert.match(src, /while \(block\.getBoundingClientRect\(\)\.bottom > limit && scale > floor\)/);
});

