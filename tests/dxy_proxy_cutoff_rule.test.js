"use strict";

/**
 * The 05:00 London cutoff rule, tested on a tape whose every value is known.
 *
 * `run-v1` read the close of the bar that *opens* at the cutoff, so every boundary price it used completed
 * an hour after the boundary. This file pins the corrected rule - the close of the bar that *ends* at the
 * cutoff - and proves four things a future edit could silently break:
 *
 *   1. the chosen bar's close is never after the boundary it is used at (`leak_hours === 0`);
 *   2. daylight saving is resolved from the calendar, so a 04:00Z cutoff reads the 03:00Z bar and a 05:00Z
 *      cutoff reads the 04:00Z bar, including the sessions either side of both switches;
 *   3. a missing bar is not borrowed from after the boundary - the walk only goes backwards and reports the
 *      staleness - and the bar that opens at the boundary is never used, even when it is the only one there;
 *   4. the run-v1 reading is still obtainable, is labelled, and is measured as one hour of lookahead.
 *
 * The synthetic cases always run. The broker-tape cases run only when the git-ignored export is present,
 * which is how this test behaves the same in a clean checkout and on the machine that holds the terminal.
 */

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

const ROOT = path.resolve(__dirname, "..");
const TAPE = path.join(ROOT, "backtester", "tmp", "ftmo_dxy_cash_h1.csv");
const TAPE_SHA256 = "c68757cbbfb202c35cc477e71a22cb7649b54758321cd9aa138e4231bde40d5f";
const HOUR_MS = 3600000;

const inputs = require("../backtester/lib/usd_layer1_backtester/inputs");
const dxy = require("../backtester/lib/usd_layer1_backtester/dxy_series");

/**
 * A tape of hourly bars starting at `startIso`, with every close a known function of the bar's index, so an
 * assertion can name the bar that was read instead of comparing two opaque numbers.
 */
function syntheticSeries(startIso, hours, { missing = [] } = {}) {
  const closes = new Map();
  const base = Date.parse(startIso);
  for (let index = 0; index < hours; index += 1) {
    const open = new Date(base + index * HOUR_MS).toISOString();
    if (missing.includes(open)) continue;
    closes.set(open, 100 + index / 100);
  }
  const stamps = Array.from(closes.keys()).sort();
  return { closes, first: stamps[0] || null, last: stamps[stamps.length - 1] || null, bars: stamps.length, file: "synthetic" };
}

const closesAt = (index) => 100 + index / 100;

test("the completed-bar read uses the bar that closes at the instant, not the one that opens there", () => {
  const series = syntheticSeries("2025-12-02T00:00:00Z", 24);
  const instant = "2025-12-02T05:00:00Z";

  const completed = inputs.priceAtCompletedBar(series, instant);
  assert.equal(completed.bar, "2025-12-02T04:00:00.000Z", "the bar stamped 04:00 is the one that closes at 05:00");
  assert.equal(completed.bar_close_utc, "2025-12-02T05:00:00.000Z");
  assert.equal(completed.lag_minutes, 0);
  assert.equal(completed.lookahead_minutes, 0);
  assert.equal(completed.price, closesAt(4));

  const published = inputs.priceAtHour(series, instant);
  assert.equal(published.bar, "2025-12-02T05:00:00.000Z", "run-v1's read takes the bar that opens at the instant");
  assert.equal(published.price, closesAt(5));
  assert.notEqual(completed.price, published.price, "the two readings must be distinguishable on a moving hour");
});

test("a 04:00Z cutoff (BST) reads the 03:00Z bar and a 05:00Z cutoff (GMT) reads the 04:00Z bar", () => {
  const summer = inputs.sessionEndpoints("2025-06-02");
  assert.equal(summer.cutoff_at_utc, "2025-06-02T04:00:00.000Z");
  assert.equal(summer.cutoff_offset_abbrev, "BST");
  const summerRead = inputs.priceAtCompletedBar(syntheticSeries("2025-06-02T00:00:00Z", 24), summer.cutoff_at_utc);
  assert.equal(summerRead.bar, "2025-06-02T03:00:00.000Z");
  assert.equal(summerRead.bar_close_utc, summer.cutoff_at_utc);
  assert.equal(summerRead.price, closesAt(3));

  const winter = inputs.sessionEndpoints("2025-12-02");
  assert.equal(winter.cutoff_at_utc, "2025-12-02T05:00:00.000Z");
  assert.equal(winter.cutoff_offset_abbrev, "GMT");
  const winterRead = inputs.priceAtCompletedBar(syntheticSeries("2025-12-02T00:00:00Z", 24), winter.cutoff_at_utc);
  assert.equal(winterRead.bar, "2025-12-02T04:00:00.000Z");
  assert.equal(winterRead.price, closesAt(4));
});

test("both daylight-saving switches are resolved by the calendar, one session at a time", () => {
  const cases = [
    { date: "2025-03-28", cutoff: "2025-03-28T05:00:00.000Z", abbrev: "GMT", bar: "2025-03-28T04:00:00.000Z" },
    { date: "2025-03-31", cutoff: "2025-03-31T04:00:00.000Z", abbrev: "BST", bar: "2025-03-31T03:00:00.000Z" },
    { date: "2025-10-24", cutoff: "2025-10-24T04:00:00.000Z", abbrev: "BST", bar: "2025-10-24T03:00:00.000Z" },
    { date: "2025-10-27", cutoff: "2025-10-27T05:00:00.000Z", abbrev: "GMT", bar: "2025-10-27T04:00:00.000Z" }
  ];
  for (const item of cases) {
    const session = inputs.sessionEndpoints(item.date);
    assert.equal(session.cutoff_at_utc, item.cutoff, `${item.date} cutoff`);
    assert.equal(session.cutoff_offset_abbrev, item.abbrev, `${item.date} offset`);
    assert.equal(session.window_hours, 24, `${item.date} window stays 24 hours: the UK switch falls on a Sunday`);
    const read = inputs.priceAtCompletedBar(syntheticSeries(`${item.date}T00:00:00Z`, 24), session.cutoff_at_utc);
    assert.equal(read.bar, item.bar, `${item.date} bar`);
    assert.equal(read.bar_close_utc, item.cutoff, `${item.date} bar closes at the cutoff`);
    assert.equal(read.lookahead_minutes, 0, `${item.date} no lookahead`);
  }
});

test("a missing bar falls back only to an earlier completed bar, never to the one opening at the cutoff", () => {
  const series = syntheticSeries("2025-12-02T00:00:00Z", 24, { missing: ["2025-12-02T04:00:00.000Z"] });
  const read = inputs.priceAtCompletedBar(series, "2025-12-02T05:00:00Z");
  assert.equal(read.bar, "2025-12-02T03:00:00.000Z", "the fallback steps back, it does not step forward onto 05:00");
  assert.equal(read.lag_minutes, 60, "the staleness is reported rather than hidden");
  assert.equal(read.price, closesAt(3));
  assert.equal(read.bar_close_utc, "2025-12-02T04:00:00.000Z");

  const nothing = inputs.priceAtCompletedBar({ closes: new Map(), bars: 0, file: "empty" }, "2025-12-02T05:00:00Z");
  assert.equal(nothing.price, null);
  assert.match(nothing.reason, /no bar completes within 60 minutes before/);
});

test("only the bar opening at the cutoff exists: the read is refused, not satisfied by the leaky bar", () => {
  const series = { closes: new Map([["2025-12-02T05:00:00.000Z", 101.5]]), bars: 1, file: "one-bar" };
  const read = inputs.priceAtCompletedBar(series, "2025-12-02T05:00:00Z");
  assert.equal(read.price, null);
  assert.equal(inputs.priceAtHour(series, "2025-12-02T05:00:00Z").price, 101.5, "run-v1's read would have used it");
});

test("buildSessionPrices reads the completed bar by default and labels the rule it used", () => {
  const series = syntheticSeries("2025-12-01T00:00:00Z", 72);
  const sessions = [inputs.sessionEndpoints("2025-12-01"), inputs.sessionEndpoints("2025-12-02")];

  const prices = dxy.buildSessionPrices({ sessions, series });
  assert.equal(prices["2025-12-01"].read_rule, "close_of_the_bar_ending_at_the_boundary");
  assert.equal(prices["2025-12-01"].open_bar, "2025-12-01T04:00:00.000Z", "cutoff 05:00Z reads the 04:00Z bar");
  assert.equal(prices["2025-12-01"].open_bar_close_utc, "2025-12-01T05:00:00.000Z");
  assert.equal(prices["2025-12-01"].leak_hours, 0);
  assert.equal(prices["2025-12-01"].present, true);
  assert.deepEqual(dxy.assertNoLookahead(prices), { violations: 0, sample: [], admissible: true });

  const published = dxy.buildSessionPrices({ sessions, series, readRule: "as_published" });
  assert.equal(published["2025-12-01"].read_rule, "close_of_the_bar_opening_at_the_boundary");
  assert.equal(published["2025-12-01"].open_bar, "2025-12-01T05:00:00.000Z");
  assert.equal(published["2025-12-01"].leak_hours, 1, "run-v1's read is one hour past the cutoff, measured");
  assert.equal(dxy.assertNoLookahead(published).violations, 2, "one per priced session");
  assert.equal(dxy.assertNoLookahead(published).admissible, false);

  const chained = prices["2025-12-02"].open;
  assert.equal(chained, prices["2025-12-01"].close, "with one rule the close of a session is the open of the next");
});

test("an unknown read rule is refused rather than silently defaulted", () => {
  assert.throws(
    () => dxy.buildSessionPrices({ sessions: [inputs.sessionEndpoints("2025-12-01")], series: null, readRule: "close_of_nearest" }),
    /unknown read rule/
  );
  assert.throws(() => dxy.buildSessionPrices({ sessions: [], series: null, readRule: 3 }), /unknown read rule/);
});

const tapePresent = fs.existsSync(TAPE);
const SKIP = tapePresent ? false : "the git-ignored broker tape is absent from this checkout";

test("the held tape still hashes to the digest the amendments pin", { skip: SKIP }, () => {
  const digest = crypto.createHash("sha256").update(fs.readFileSync(TAPE)).digest("hex");
  assert.equal(digest, TAPE_SHA256);
});

test("on the real tape the admitted read never completes after its boundary, and the run-v1 read always does", { skip: SKIP }, () => {
  const series = dxy.loadSeries();
  assert.ok(series && series.bars > 1000, "the tape loads");

  const first = series.first.slice(0, 10);
  const last = series.last.slice(0, 10);
  const sessions = [];
  for (let ms = Date.parse(`${first}T00:00:00Z`); ms <= Date.parse(`${last}T00:00:00Z`); ms += 86400000) {
    const date = new Date(ms).toISOString().slice(0, 10);
    const day = new Date(ms).getUTCDay();
    if (day >= 1 && day <= 5) sessions.push(inputs.sessionEndpoints(date));
  }

  const admissible = dxy.buildSessionPrices({ sessions, series });
  const published = dxy.buildSessionPrices({ sessions, series, readRule: "as_published" });
  const priced = Object.values(admissible).filter((entry) => entry.present).length;
  assert.ok(priced > 350, `expected a populated tape, priced ${priced}`);

  assert.equal(dxy.assertNoLookahead(admissible).violations, 0);
  const publishedLeaks = dxy.assertNoLookahead(published);
  assert.ok(publishedLeaks.violations >= priced, "every priced boundary in the run-v1 read leaks, and unpriced ones can too");
  assert.equal(publishedLeaks.admissible, false);
  for (const entry of Object.values(published)) {
    if (entry.present) assert.equal(entry.leak_hours, 1, "the run-v1 read completes one hour after the boundary");
  }

  let movedBoundaries = 0;
  for (const session of sessions) {
    const a = admissible[session.date];
    const b = published[session.date];
    if (!a || !b || !a.present || !b.present) continue;
    assert.equal(a.leak_hours, 0);
    if (a.open !== b.open || a.close !== b.close) movedBoundaries += 1;
  }
  assert.ok(movedBoundaries > 100, `the correction must move real boundaries, moved ${movedBoundaries}`);

  const rated = sessions.filter((session) => admissible[session.date].present);
  let chained = 0;
  for (let index = 1; index < rated.length; index += 1) {
    const previous = rated[index - 1];
    const current = rated[index];
    if (Date.parse(current.cutoff_at_utc) - Date.parse(previous.cutoff_at_utc) !== 24 * HOUR_MS) continue;
    assert.equal(admissible[current.date].open, admissible[previous.date].close, `${current.date} chains from ${previous.date}`);
    chained += 1;
  }
  assert.ok(chained > 250, `expected a long chain of adjacent sessions, got ${chained}`);

  const summer = rated.find((session) => session.cutoff_at_utc.includes("T04:00:00"));
  assert.ok(summer, "at least one session falls in BST");
  assert.equal(admissible[summer.date].open_bar.slice(11, 16), "03:00", "a 04:00Z cutoff reads the 03:00Z bar");
});
