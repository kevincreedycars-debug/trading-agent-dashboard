// The daily trade review: what it reads, what it states, and the line between building a page and sending one.
//
// The PDF itself is printed by a browser and is not asserted here - a test that needs a browser belongs to the
// browser suite. What is held here is the arithmetic and the wording: which trades a day holds, which marked line a
// fill belongs to, whether the three legs were complete before the fill, how the exit is named, and that a run with
// no relay configured builds the document and sends nothing.
const test = require("node:test");
const assert = require("node:assert/strict");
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
  ["Entry", "Sequence: two checks", "before the order was placed", "Stop history", "Exit reason", "Result", "What this is not", "leave-and-reclaim", "BEFORE FILL", "BEFORE PLACING", "21:00 London", "Realised", "open P/L"].forEach(phrase => {
    assert.match(html, new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), `the document states ${phrase}`);
  });
  // The window is on the cover as instants, not only as a date: 2026-11-29 21:00Z to 2026-11-30 21:00Z.
  assert.match(html, /2026-11-29 21:00Z/);
  assert.match(html, /2026-11-30 21:00Z/);
  assert.equal((html.match(/class="page"/g) || []).length, 3, "a cover, an index and one page per trade");
  assert.match(html, /311628131/);
  // A lane that published nothing is a row with its reason, never a silence.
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
  const second = review.documentHtml(withAbsent, metaFor("2026-11-30", withAbsent));
  assert.match(second, /ftmo-3/);
  assert.match(second, /no published snapshot/);
  assert.match(second, /not published/);
  assert.match(second, /1 LANE UNPUBLISHED/);
  // A window with nothing in it is still a document, and says so rather than inventing a page per trade.
  const emptyLane = laneOf([], { notes: ["no trader state for ftmo-1 was among the files this review was built from"] });
  const empty = review.documentHtml([emptyLane], metaFor("2026-12-01", [emptyLane]));
  assert.match(empty, /no trade was opened or closed in the window/);
  assert.match(empty, /sequence complete before the order rested|BEFORE PLACING/);
  assert.equal((empty.match(/class="page"/g) || []).length, 1, "a cover with no trades and no index");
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
function openCaseFor({ trade, status = "open", snapshotUtc = null, day = "2026-11-30", bars = [HELD, EXCURSION, RECLAIM] }) {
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
    snapshotUtc
  });
}

test("a position still open at the cutoff has its own page, with floating money kept out of the realised total", () => {
  // The snapshot carrying this position was written at 21:00 itself, which is the one shape where the floating figure
  // is the cutoff's own valuation and may be called "open".
  const openCase = openCaseFor({ trade: openPosition(), snapshotUtc: "2026-11-30T21:00:20Z" });
  assert.equal(openCase.status, "open");
  assert.equal(openCase.trade.net_profit, null, "nothing has been realised on a position that is still open");
  assert.equal(openCase.trade.floating, 12.36);
  assert.equal(openCase.valuation.available_at_cutoff, true, "a snapshot written at the cutoff values the position there");
  assert.equal(openCase.valuation.read_utc, "2026-11-30T21:00:20Z");
  assert.equal(openCase.exit.label, "still open at the cutoff");
  const page = review.pageHtml(openCase, { index: 3, total: 3, generatedAt: "2026-12-01T21:00:00Z", window: review.reviewWindow("2026-11-30") });
  assert.match(page, /Open at the cutoff/);
  assert.match(page, /12\.36 open/);
  assert.match(page, /Not realised/);
  const lanes = [laneOf([openCase], { snapshot_utc: "2026-11-30T21:00:20Z" })];
  const cover = review.coverHtml(lanes, metaFor("2026-11-30", lanes));
  assert.match(cover, /Realised 0\.00/, "the realised figure does not carry the open position");
  assert.match(cover, /Open \+12\.36/, "and the floating figure is stated on its own");
  assert.match(cover, /never added together/);
});
test("a snapshot read hours after the cutoff is stated as that read, and the night's open P/L is not stated", () => {
  // The 2026-12-02 shape: the only snapshot was written 06:10 the next morning, 550 minutes after the cutoff. Its 12.36
  // is a reading of that instant, and a document that printed it as "open" reported it as the night's P/L.
  const catchUp = openCaseFor({ trade: openPosition(), snapshotUtc: "2026-12-01T06:10:00Z" });
  assert.equal(catchUp.valuation.available_at_cutoff, false);
  assert.equal(catchUp.valuation.minutes_after_cutoff, 550);
  assert.equal(catchUp.trade.floating, 12.36, "the read is still stated, as itself");
  const page = review.pageHtml(catchUp, { index: 3, total: 3, generatedAt: "2026-12-02T22:00:00Z", window: review.reviewWindow("2026-11-30") });
  assert.match(page, /12\.36 after the cutoff/);
  assert.match(page, /550 minutes after the cutoff/);
  assert.match(page, /Not the night's open P\/L/);
  // A lane whose only read is that one states no open total, and both the cover and its gap paragraph say so in words.
  const lanes = [laneOf([catchUp], {
    snapshot_utc: "2026-12-01T06:10:00Z",
    floating: null,
    later_observation: { read_utc: "2026-12-01T06:10:00Z", minutes_after_cutoff: 550, value: 12.36, positions: 1, lanes: ["ftmo-1"] }
  })];
  const cover = review.coverHtml(lanes, metaFor("2026-11-30", lanes));
  assert.match(cover, /OPEN P\/L NOT STATED/);
  assert.match(cover, /NOT STATED<\/b> on 1 position/);
  assert.match(cover, /Evidence gaps\./);
  assert.match(cover, /written 550 minutes after it/);
  assert.match(cover, /P\/L not stated/, "the cover's own summary line carries no open figure");
  assert.match(cover, /never added together/);
  // The mail skims the same facts, and says which instant the only reading belongs to.
  const mail = review.emailText(lanes, { window: review.reviewWindow("2026-11-30"), pdfName: "review.pdf" });
  assert.match(mail, /open P\/L is NOT STATED/);
  assert.match(mail, /550 minutes after the cutoff/);
  assert.match(mail, /not the night's open P\/L/);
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
  assert.match(cover, /Realised 0\.00/);
  assert.match(cover, /has closed since/);
  assert.match(cover, /not in the realised total/);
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

  // The cover carries the relay as its own row and says in words that the money is a different account's.
  const lanes = [laneOf([copied])];
  const html = review.documentHtml(lanes, { ...metaFor("2026-11-30", lanes), relay });
  assert.equal(lanes[0].realised, -13.94, "the lane's own realised figure is untouched by the copy");
  assert.match(html, /relay<\/td>/);
  assert.match(html, /#7348195/);
  assert.match(html, /The relay\./);
  assert.match(html, /never added to the lanes' totals/);
  // The document the relay reads is named in the case JSON, not on the cover: the page states the account, the copy and
  // where the pairing came from, and the provenance travels beside the PDF.
  assert.ok(!html.includes("live-ctrader-copier.json"), "no filename is printed on the cover");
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
  const html = review.documentHtml(lanes, { ...metaFor("2026-11-30", lanes), relay });
  assert.match(html, /not supplied/);
  assert.match(html, /is not on this review/);
  assert.match(html, /relay: no relay document was among the files/);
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
  const label = [...svg.matchAll(/<text x="(-?[\d.]+)" y="(-?[\d.]+)" text-anchor="(\w+)"[^>]*font-size="([\d.]+)"[^>]*data-band="(\w+)" data-box="(-?[\d.]+),(-?[\d.]+),([\d.]+),([\d.]+)"[^>]*>([^<]*)<\/text>/g)]
    .map(match => {
      const size = Number(match[4]);
      const width = 4 + match[10].length * size * 0.62;
      const x = Number(match[1]);
      const anchor = match[3];
      const left = anchor === "end" ? x - width : anchor === "start" ? x : x - width / 2;
      return {
        text: match[10],
        x,
        y: Number(match[2]),
        band: match[5],
        box: { x: Number(match[6]), y: Number(match[7]), width: Number(match[8]), height: Number(match[9]) },
        estimate: { x: left, y: Number(match[2]) - size, width, height: size + 3 }
      };
    });
  const lead = [...svg.matchAll(/<line x1="(-?[\d.]+)" y1="(-?[\d.]+)" x2="(-?[\d.]+)" y2="(-?[\d.]+)" stroke="[^"]*" stroke-width="0.9"/g)]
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



test("a verified later re-entry is one small R, and none of its own annotations come with it", () => {
  const bars = [HELD, EXCURSION, RECLAIM, bar("2026-11-30T14:00:00+00:00", 3640, 3642), bar("2026-11-30T14:05:00+00:00", 3642, 3645)];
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
  const svg = review.chartSvg(doc);
  assert.match(svg, />R<\/text>/, "the mark is a dot with an R above it");
  assert.match(svg, /r="3\.4"/, "and the dot is small");
  // The later trade's own record stays on its own page: no entry line at its fill, no stop, no target, no exit marker.
  assert.ok(!svg.includes("3630.10"), "the later trade's stop is not drawn");
  assert.ok(!svg.includes("3700.50"), "the later trade's target is not drawn");
  assert.ok(!svg.includes("3660.00"), "the later trade's exit price is not drawn");
  assert.equal((svg.match(/>fill 3639\.72<\/text>/g) || []).length, 1, "only this trade's fill is marked");
  assert.equal((svg.match(/>exit 3625\.84<\/text>/g) || []).length, 1, "only this trade's exit is marked");
  // The key names the mark once, and only where one was drawn.
  assert.match(review.chartKey(doc), /R = later re-entry taken/);
  assert.doesNotMatch(review.chartKey(caseWith()), /R = later re-entry taken/);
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
// The plot rectangles a chart declares, so a test can ask what stands outside them rather than guessing the geometry.
function plotBoxes(svg) {
  return [...svg.matchAll(/<rect x="(-?[\d.]+)" y="(-?[\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="none" data-plot="(\d+)"/g)]
    .map(match => ({ x: Number(match[1]), y: Number(match[2]), width: Number(match[3]), height: Number(match[4]) }));
}

test("each of the three legs is a numbered badge in the margin, joined to its own close", () => {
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
    // Outside the candles: a badge is a label, and every label stands in a margin band.
    assert.ok(!clash({ x: badge.x - badge.r, y: badge.y - badge.r, width: badge.r * 2, height: badge.r * 2 }, plots[0]),
      "a leg's badge stands outside the plot");
  }
  for (let i = 0; i < badges.length; i += 1) {
    for (let j = i + 1; j < badges.length; j += 1) {
      const apart = Math.hypot(badges[i].x - badges[j].x, badges[i].y - badges[j].y);
      assert.ok(apart >= 17, `two leg badges are ${apart.toFixed(1)} px apart`);
    }
  }
  // Each badge is joined to a dot at its own close: the dot is the mark, the badge is the label, and the hairline runs
  // from one to the other. The three closes are within a couple of points of each other and a candle apart.
  const dots = marks.circle.filter(circle => circle.r === 2.4);
  const insidePlot = dot => clash({ x: dot.x - 3, y: dot.y - 3, width: 6, height: 6 }, plots[0]);
  const joined = dots.filter(dot => insidePlot(dot) && marks.lead.some(line => samePoint(line.to, dot)));
  assert.equal(joined.length >= 3, true, "each leg leaves a dot at its own close, inside the candles, joined by a hairline");
  assert.equal(new Set(joined.map(dot => dot.x.toFixed(1))).size >= 3, true, "and each dot is at its own candle");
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
      assert.equal(labels.length > 0, true, `${name}, ${where}: the chart carries labels to check`);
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
  assert.match(page, /<div class="facts">[\s\S]*The numbers on the chart: the three events[\s\S]*<\/div>\s*<\/div>/);
  assert.match(page, /data-n="1">1<\/b><b>Held<\/b>/);
  assert.match(page, /data-n="2">2<\/b><b>Left<\/b>/);
  assert.match(page, /data-n="3">3<\/b><b>Reclaimed<\/b>/);
  assert.match(page, /the entry signal/);
  // The marks are named there too, once.
  assert.match(page, /▲ fill/);
  assert.match(page, /▼ exit/);
  assert.match(page, /red dashed step: the stop/);
  // Setup, signal, order and fill are separate statements, and the order is only stated where a row carries it.
  assert.match(page, /Setup, signal, order, fill/);
  assert.match(page, /The setup is the level at/);
  assert.match(page, /The signal is that sequence complete/);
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
  const lines = [];
  const saved = process.env;
  process.env = {};
  let code;
  try {
    code = await review.main(
      [
        "--date", "2026-11-30", "--feed", feedPath, "--levels", levelsPath, "--out", dir,
        "--name", "trade-review-2026-11-30-revised", "--revised",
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
  // The lane had no trader state, so the revision states that limit rather than leaving it to be found page by page.
  assert.equal(doc.revision.evidence.stop_history.pages_stated_incomplete, 1);
  assert.deepEqual(doc.revision.evidence.stop_history.lanes_stated_incomplete, ["ftmo-1"]);
  assert.match(lines.join("\n"), /revised presentation: the same window, tickets and money; layout only/);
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
    globalThis.fetch = fakeFetch([{ status: 200, body: { ok: true, message_id: "m-9", sent_to: "a17@live.co.uk", attachment: "trade-review-2026-12-04-revised.pdf" } }], seen);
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
    assert.match(seen[0].body.text, /A revised presentation of the 2026-12-04 review/);
    assert.match(seen[0].body.text, /Nothing was re-assessed and no figure changed/);
    // The audit line keeps its own record of this revision beside the day's own delivery.
    const audit = fs.readFileSync(path.join(dir, "deliveries.jsonl"), "utf8").trim().split("\n").map(line => JSON.parse(line));
    assert.equal(audit.length, 1);
    assert.equal(audit[0].send_key, "2026-12-04-rev1");
    assert.equal(audit[0].message_id, "m-9");
    assert.equal(audit[0].pdf_sha256, seen[0].body.pdf_sha256);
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
  assert.match(review.chartKey(half), /a halfway line of this lane's 0\.5L2L grid/);
  assert.match(review.chartKey(half), /Read on <b>3675\.89<\/b>/);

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
  assert.match(review.chartLegend(half), /dashed thin = halfway \(0\.5 L2L\) line/);
  assert.match(review.chartLegend(half), /heavier = the line this trade was triggered on/);
  assert.match(review.chartLegend(half), /red dashed step = the stop it actually held/);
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
  // The windows are drawn from the published candles, and the trigger is named in the left margin.
  const svg = review.detailChartSvg(doc, "entry");
  assert.ok(svg.includes(">L2L 3640.15<"));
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
  assert.ok(svg.includes(">open 3652.50<"));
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

test("the index states each trade's own page, and that page is the one it is printed on", () => {
  const cases = [
    caseWith({ trade: closedTrade({ position_id: 901, opened: { time_utc: "2026-11-30T09:00:00+00:00" }, closed: { time_utc: "2026-11-30T10:00:00+00:00" } }) }),
    caseWith({ trade: closedTrade({ position_id: 902, opened: { time_utc: "2026-11-30T11:00:00+00:00" }, closed: { time_utc: "2026-11-30T12:00:00+00:00" } }) }),
    caseWith({ trade: closedTrade({ position_id: 903, opened: { time_utc: "2026-11-30T13:00:00+00:00" }, closed: { time_utc: "2026-11-30T14:00:00+00:00" } }) })
  ];
  const lanes = [laneOf(cases)];
  const html = review.documentHtml(lanes, metaFor("2026-11-30", lanes));
  const pages = html.split('<section class="page">').slice(1);
  const rows = [...pages[1].matchAll(/ticket (\d+)[\s\S]*?\u00b7 <b>page (\d+)<\/b>/g)].map(match => ({ ticket: Number(match[1]), page: Number(match[2]) }));
  assert.equal(rows.length, cases.length, "one index row per trade");
  for (const row of rows) {
    assert.ok(pages[row.page - 1], `page ${row.page} exists`);
    assert.match(pages[row.page - 1], new RegExp(`ticket ${row.ticket}\\b`), `page ${row.page} is where ticket ${row.ticket} is printed`);
    assert.match(pages[row.page - 1], new RegExp(`page ${row.page} of ${pages.length}`), "and that page states its own number");
  }
  // The index also names the instrument group each row belongs to, so the ordering is visible rather than implied.
  assert.match(pages[1], /instrument-head[\s\S]*XAUUSD/);
});

