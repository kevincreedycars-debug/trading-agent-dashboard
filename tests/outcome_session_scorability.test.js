"use strict";

// Which sessions can be scored, held to the clock and to the tapes. These tests exist because the count is the
// quietest number in the pack: "27 of 35" and "28 of 35" differ by one session and by one rule about where a
// boundary price lives. They also hold the absence rule: an endpoint that is missing is reported as missing with a
// reason, never as a zero, a carry or an interpolation.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.join(__dirname, "..");
const {
  londonCutoffUtc,
  sessionWindows,
  auditSession,
  auditMarket,
  crossMarket,
  REASONS
} = require(path.join(ROOT, "lib", "layer1_backtesting", "outcome_session_scorability.js"));
const { build } = require(path.join(ROOT, "scripts", "build_usd_l1_outcome_scorability.js"));

const RECORD_FILE = path.join(ROOT, "data", "usd-layer1-backtester", "h1-v1", "outcome-session-scorability-v1.json");
const DOC_FILE = path.join(ROOT, "docs", "research", "usd-session", "v2", "OUTCOME_SESSION_SCORABILITY_20261205.md");
const iso = (ms) => new Date(ms).toISOString();

test("the London 05:00 boundary follows the GMT/BST switch rather than a fixed offset", () => {
  assert.equal(iso(londonCutoffUtc(2026, 10, 13)), "2026-10-13T04:00:00.000Z", "BST is not resolved");
  // BST ends at 02:00 on the last Sunday of October, so the 25th is already GMT.
  assert.equal(iso(londonCutoffUtc(2026, 10, 25)), "2026-10-25T05:00:00.000Z");
  assert.equal(iso(londonCutoffUtc(2026, 10, 24)), "2026-10-24T04:00:00.000Z", "the day before the switch is still BST");
  assert.equal(iso(londonCutoffUtc(2026, 11, 4)), "2026-11-04T05:00:00.000Z", "GMT is not resolved");
  assert.equal(iso(londonCutoffUtc(2026, 12, 1)), "2026-12-01T05:00:00.000Z");
});

test("the 35 declared sessions are weekdays, and each session ends where the next one starts", () => {
  const windows = sessionWindows({ year: 2026, month: 10, day: 13 }, { year: 2026, month: 11, day: 30 });
  assert.equal(windows.length, 35);
  assert.equal(windows[0].start_date_london, "2026-10-13");
  assert.equal(windows[windows.length - 1].start_date_london, "2026-11-30");
  for (const window of windows) {
    assert.ok(["Mon", "Tue", "Wed", "Thu", "Fri"].includes(window.weekday), `${window.start_date_london} is a weekend`);
    assert.ok([4, 5].includes(new Date(window.start_boundary_at_utc).getUTCHours()), `${window.start_date_london} is not a London 05:00`);
  }
  for (let index = 0; index < windows.length - 1; index += 1) {
    const nextIsMonday = windows[index + 1].weekday === "Mon";
    if (nextIsMonday) continue;
    assert.equal(windows[index].end_boundary_at_utc, windows[index + 1].start_boundary_at_utc);
  }
});

// A small synthetic tape: one bar per hour across a session, with the closing bar one hour before the boundary.
function tapeAround(startAt, endAt, options = {}) {
  const bars = new Map();
  for (let at = startAt; at < endAt; at += 3600000) {
    if (options.skipEnd && at === endAt - 3600000) continue;
    if (options.skipStart && at === startAt) continue;
    bars.set(at, {
      hour_start_at_utc: iso(at),
      open: 100 + (at - startAt) / 3600000,
      high: 101,
      low: 99,
      close: 100.5 + (at - startAt) / 3600000,
      complete: !(options.incomplete && at === (options.incompleteAt || endAt - 3600000))
    });
  }
  return bars;
}

const WINDOW = {
  start_date_london: "2026-11-04",
  weekday: "Wed",
  start_boundary_at_utc: "2026-11-04T05:00:00.000Z",
  end_boundary_at_utc: "2026-11-05T05:00:00.000Z"
};
const startAt = Date.parse(WINDOW.start_boundary_at_utc);
const endAt = Date.parse(WINDOW.end_boundary_at_utc);

test("a session with both boundary prices is scorable, and its prices are the open at the start and the close into the end", () => {
  const session = auditSession(tapeAround(startAt, endAt), WINDOW);
  assert.equal(session.scorable, true);
  assert.equal(session.reason, "SCORABLE");
  assert.equal(session.start_price, 100);
  assert.equal(session.endpoint_price, 100.5 + 23, "the endpoint is not the close of the bar closing into the boundary");
  assert.equal(session.closing_bar_at_utc, "2026-11-05T04:00:00.000Z");
  assert.equal(session.bars_in_session, 24);
  assert.equal(session.nearest_print_before_endpoint, null);
});

test("an endpoint inside the weekend closure is absent with a reason, and the nearest print is disclosed but not used", () => {
  // A Friday session: its end boundary is Saturday 05:00, so no bar can close into it.
  const friday = {
    start_date_london: "2026-11-06",
    weekday: "Fri",
    start_boundary_at_utc: "2026-11-06T05:00:00.000Z",
    end_boundary_at_utc: "2026-11-07T05:00:00.000Z"
  };
  const bars = tapeAround(Date.parse(friday.start_boundary_at_utc), Date.parse(friday.end_boundary_at_utc), { skipEnd: true });
  const session = auditSession(bars, friday);
  assert.equal(session.scorable, false);
  assert.equal(session.reason, "ENDPOINT_OUTSIDE_TRADING_WEEK");
  assert.equal(session.endpoint_price, null, "a missing endpoint became a number");
  assert.equal(session.scorable === false && session.reason_text, REASONS.ENDPOINT_OUTSIDE_TRADING_WEEK);
  assert.ok(session.nearest_print_before_endpoint, "the alternative endpoint is not disclosed");
  assert.equal(session.nearest_print_before_endpoint.disclosed_not_used, true);
  // The bar closing into the boundary is absent here, so the nearest disclosed print is the 03:00Z bar: 2 hours early.
  assert.equal(session.nearest_print_before_endpoint.hours_before_endpoint, 2);
});

test("a missing endpoint on a trading day is a defect, not a weekend, and the two are never conflated", () => {
  const session = auditSession(tapeAround(startAt, endAt, { skipEnd: true }), WINDOW);
  assert.equal(session.scorable, false);
  assert.equal(session.reason, "END_BAR_MISSING");
  assert.ok(/no bar closing into the end boundary/.test(session.reason_text));
});

test("a missing start, an unfinished bar and a non-positive price each have their own reason", () => {
  assert.equal(auditSession(tapeAround(startAt, endAt, { skipStart: true }), WINDOW).reason, "START_BAR_MISSING");
  assert.equal(auditSession(tapeAround(startAt, endAt, { incomplete: true }), WINDOW).reason, "BAR_INCOMPLETE");
  const zeroed = tapeAround(startAt, endAt);
  zeroed.set(endAt - 3600000, { ...zeroed.get(endAt - 3600000), close: 0 });
  assert.equal(auditSession(zeroed, WINDOW).reason, "NON_POSITIVE_PRICE");
});

test("the market summary counts every session exactly once and settles on the intersection", () => {
  const windows = sessionWindows({ year: 2026, month: 10, day: 13 }, { year: 2026, month: 11, day: 30 });
  const good = new Map();
  for (const window of windows) {
    for (let at = Date.parse(window.start_boundary_at_utc); at < Date.parse(window.end_boundary_at_utc); at += 3600000) {
      good.set(at, { open: 1, high: 2, low: 0.5, close: 1.5, complete: true });
    }
  }
  const market = auditMarket(good, windows);
  assert.equal(market.declared_sessions, 35);
  assert.equal(market.scorable_sessions, 35);
  const thinned = new Map([...good].filter(([at]) => at !== Date.parse(windows[3].end_boundary_at_utc) - 3600000));
  const partial = auditMarket(thinned, windows);
  assert.equal(partial.scorable_sessions, 34);
  const cross = crossMarket({ A: market, B: partial });
  assert.equal(cross.scorable_in_every_market, 34, "the cross-market set is not the intersection");
  assert.deepEqual(cross.not_scorable_everywhere, [windows[3].start_date_london]);
  assert.equal(cross.agreement_across_markets, false);
});

test("the built record agrees with the committed one and with the rendered document", () => {
  const record = build();
  assert.equal(fs.readFileSync(RECORD_FILE, "utf8"), JSON.stringify(record, null, 2) + "\n");
  const doc = fs.readFileSync(DOC_FILE, "utf8");
  assert.ok(doc.includes("FOR_REVIEW"));
  assert.ok(doc.includes("## Per market"));
  assert.ok(doc.includes("## The sessions that cannot be scored, and why"));
  for (const date of record.what_changes_for_scoring.unusable_dates) assert.ok(doc.includes(date), `${date} is missing from the doc`);
});

test("28 of 35 sessions are scorable in every declared market, and the 7 that are not are the Fridays", () => {
  const record = build();
  for (const [name, market] of Object.entries(record.markets)) {
    assert.equal(market.declared_sessions, 35, `${name} declares the wrong number of sessions`);
    assert.equal(market.scorable_sessions, 28, `${name} scorable count drifted`);
    assert.equal(market.unscorable_sessions, 7);
    assert.deepEqual(market.by_reason, { SCORABLE: 28, ENDPOINT_OUTSIDE_TRADING_WEEK: 7 });
    for (const session of market.sessions.filter((candidate) => !candidate.scorable)) {
      assert.equal(session.weekday, "Fri", `${session.start_date_london} is not a Friday yet has no endpoint`);
      assert.equal(session.endpoint_price, null);
      assert.ok(session.reason_text.length > 20, "an absent endpoint has no reason");
    }
  }
  assert.equal(record.cross_market.scorable_in_every_market, 28);
  assert.equal(record.cross_market.agreement_across_markets, true);
  assert.deepEqual(record.what_changes_for_scoring.unusable_dates, [
    "2026-10-16",
    "2026-10-23",
    "2026-10-30",
    "2026-11-06",
    "2026-11-13",
    "2026-11-20",
    "2026-11-27"
  ]);
});

test("the one session on which the two endpoint rules disagree is named, not smoothed over", () => {
  const record = build();
  const reconciliation = record.reconciliation_with_the_fetch_record;
  assert.equal(reconciliation.record_sessions_with_both_boundaries, 27, "the fetch record changed and this reconciliation is stale");
  assert.equal(reconciliation.audited_scorable_sessions, 28);
  assert.equal(reconciliation.difference, 1);
  assert.deepEqual(reconciliation.disagreements.map((row) => row.session_start_london), ["2026-11-30"]);
  assert.match(reconciliation.explanation, /CLOSES into/);
  assert.match(reconciliation.explanation, /2026-12-01T04:00Z/);
});

test("a scorable count is not an accuracy figure and the provisional floor stays provisional", () => {
  const record = build();
  assert.equal(record.research_only, true);
  const claims = record.what_changes_for_scoring.still_provisional.join(" ");
  assert.match(claims, /provisional/);
  assert.match(claims, /Not calibrated/);
  assert.ok(record.what_this_does_not_establish.some((line) => /not that it could have been dealt on/.test(line)));
});
