'use strict';

// Which of the declared outcome sessions can actually be scored, per market, and why the rest cannot.
//
// The window declares a session as London 05:00 to London 05:00, thirty-five weekday start dates from 2026-10-13 to
// 2026-11-30. Two prices decide a session: the price at the start boundary and the price at the end boundary. This
// module finds both in a cached H1 tape, refuses to guess either, and states the reason for every absence.
//
// The endpoint rule matters and is stated once, here: the price at a boundary is the CLOSE of the bar that closes
// into it, i.e. the bar timestamped one hour before the boundary. The open of the bar timestamped at the boundary is
// the same instant and is used only where no such bar can exist, which happens exactly once in this window, on the
// final session, because the bar opening at its end boundary lies outside the requested fetch window.
//
// A session is scorable only when both prices exist and are complete. Nothing is carried forward, interpolated or
// replaced by the nearest print: an absent endpoint is an absence with a reason.

const fs = require('node:fs');

const DAY_MS = 86400000;
const HOUR_MS = 3600000;

const REASONS = {
  SCORABLE: 'both boundary prices present and complete',
  START_BAR_MISSING: 'the tape carries no bar at the start boundary, so there is no opening price',
  END_BAR_MISSING: 'the tape carries no bar closing into the end boundary, so there is no closing price',
  ENDPOINT_OUTSIDE_TRADING_WEEK:
    'the bar closing into the end boundary would fall inside the weekend closure of a 24/5 market, so the session has no endpoint print at the declared boundary at all',
  BAR_INCOMPLETE: 'the boundary bar is present but not closed, so its price is provisional',
  NON_POSITIVE_PRICE: 'the boundary price is zero or negative, which cannot be a ratio base'
};

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// London 05:00 on a calendar date, as a UTC instant. The offset is resolved by asking the platform which instant
// formats as 05:00 in Europe/London, so the GMT/BST switch is never hardcoded.
function londonCutoffUtc(year, month, day) {
  for (const offsetMinutes of [0, 60, 120]) {
    const candidate = Date.UTC(year, month - 1, day, 5, 0) - offsetMinutes * 60000;
    const local = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/London',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(new Date(candidate));
    if (local === '05:00') return candidate;
  }
  throw new Error(`no instant formats as 05:00 Europe/London on ${year}-${month}-${day}`);
}

// Every weekday start date from one date to another inclusive, each carrying its own two boundaries. The two
// boundaries are resolved separately, which is what makes a session spanning the DST switch 25 or 23 hours long
// rather than a silent 24.
function sessionWindows(startDate, endDate) {
  const windows = [];
  const from = Date.UTC(startDate.year, startDate.month - 1, startDate.day);
  const to = Date.UTC(endDate.year, endDate.month - 1, endDate.day);
  for (let cursor = from; cursor <= to; cursor += DAY_MS) {
    const date = new Date(cursor);
    const weekday = date.getUTCDay();
    if (weekday === 0 || weekday === 6) continue;
    const next = new Date(cursor + DAY_MS);
    windows.push({
      start_date_london: date.toISOString().slice(0, 10),
      weekday: WEEKDAY_NAMES[weekday],
      start_boundary_at_utc: new Date(londonCutoffUtc(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate())).toISOString(),
      end_boundary_at_utc: new Date(
        londonCutoffUtc(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate())
      ).toISOString()
    });
  }
  return windows;
}

// The cached H1 tapes: one row per hour with an iso timestamp, OHLC and a `complete` flag.
function readTape(csvPath) {
  const lines = fs.readFileSync(csvPath, 'utf8').trim().split(/\r?\n/);
  const bars = new Map();
  for (const line of lines.slice(1)) {
    const fields = line.split(',');
    if (fields.length < 9) continue;
    const timestamp = Date.parse(fields[1]);
    if (!Number.isFinite(timestamp)) continue;
    bars.set(timestamp, {
      hour_start_at_utc: new Date(timestamp).toISOString(),
      open: Number(fields[3]),
      high: Number(fields[4]),
      low: Number(fields[5]),
      close: Number(fields[6]),
      complete: fields[8] === 'true'
    });
  }
  return bars;
}

const boundaryPrice = (bar, field) => {
  if (!bar) return { present: false, usable: false, value: null };
  const value = Number(bar[field]);
  const usable = bar.complete && Number.isFinite(value) && value > 0;
  return { present: true, usable, value: Number.isFinite(value) ? value : null, complete: bar.complete };
};

// One session, one market. Both prices are looked up; an absent one is reported as absent, with the reason.
function auditSession(bars, window) {
  const startAt = Date.parse(window.start_boundary_at_utc);
  const endAt = Date.parse(window.end_boundary_at_utc);
  // The bar that closes into the end boundary opens an hour before it.
  const closingBarAt = endAt - HOUR_MS;
  const startBar = bars.get(startAt);
  const endBar = bars.get(closingBarAt);
  const startPrice = boundaryPrice(startBar, 'open');
  const endPrice = boundaryPrice(endBar, 'close');

  const inSession = [...bars.keys()].filter((timestamp) => timestamp >= startAt && timestamp < endAt).sort((a, b) => a - b);
  const beforeEnd = [...bars.keys()].filter((timestamp) => timestamp < endAt).sort((a, b) => a - b).pop();

  let reason = 'SCORABLE';
  if (!startPrice.present) reason = 'START_BAR_MISSING';
  else if (!startPrice.complete) reason = 'BAR_INCOMPLETE';
  else if (!startPrice.usable) reason = 'NON_POSITIVE_PRICE';
  else if (!endPrice.present) {
    // Is the missing bar's own hour inside the market's weekend closure? A bar timestamped on a Saturday or Sunday
    // in UTC cannot exist for a 24/5 instrument, so the absent endpoint is structural rather than a tape defect.
    const weekday = new Date(closingBarAt).getUTCDay();
    reason = weekday === 0 || weekday === 6 ? 'ENDPOINT_OUTSIDE_TRADING_WEEK' : 'END_BAR_MISSING';
  } else if (!endPrice.complete) reason = 'BAR_INCOMPLETE';
  else if (!endPrice.usable) reason = 'NON_POSITIVE_PRICE';

  return {
    start_date_london: window.start_date_london,
    weekday: window.weekday,
    start_boundary_at_utc: window.start_boundary_at_utc,
    end_boundary_at_utc: window.end_boundary_at_utc,
    start_price_at_utc: startPrice.present ? new Date(startAt).toISOString() : null,
    start_price: startPrice.value,
    closing_bar_at_utc: endPrice.present ? new Date(closingBarAt).toISOString() : null,
    endpoint_price: endPrice.value,
    bars_in_session: inSession.length,
    first_bar_at_utc: inSession.length ? new Date(inSession[0]).toISOString() : null,
    last_bar_at_utc: inSession.length ? new Date(inSession[inSession.length - 1]).toISOString() : null,
    scorable: reason === 'SCORABLE',
    reason,
    reason_text: REASONS[reason],
    // When the declared endpoint is absent, the tape's last print before it is disclosed so the alternative can be
    // ruled on deliberately. It is disclosed, not used: no scored value is built from it here.
    nearest_print_before_endpoint: endPrice.present
      ? null
      : beforeEnd
        ? {
            bar_at_utc: new Date(beforeEnd).toISOString(),
            close: bars.get(beforeEnd).close,
            hours_before_endpoint: Number(((endAt - beforeEnd) / HOUR_MS).toFixed(1)),
            disclosed_not_used: true
          }
        : null
  };
}

function auditMarket(bars, windows) {
  const sessions = windows.map((window) => auditSession(bars, window));
  const byReason = {};
  for (const session of sessions) byReason[session.reason] = (byReason[session.reason] || 0) + 1;
  const barCounts = sessions.map((session) => session.bars_in_session).sort((a, b) => a - b);
  return {
    declared_sessions: sessions.length,
    scorable_sessions: sessions.filter((session) => session.scorable).length,
    unscorable_sessions: sessions.filter((session) => !session.scorable).length,
    by_reason: byReason,
    bars_per_session: barCounts.length
      ? { min: barCounts[0], median: barCounts[Math.floor(barCounts.length / 2)], max: barCounts[barCounts.length - 1] }
      : null,
    coverage: { first_bar_at_utc: sessions.find((s) => s.first_bar_at_utc)?.first_bar_at_utc || null, last_bar_at_utc: sessions.map((s) => s.last_bar_at_utc).filter(Boolean).pop() || null },
    sessions
  };
}

// The sessions every declared market can score: the intersection, because a cross-market rule keyed on one date
// cannot use a date on which any of its legs is unpriced.
function crossMarket(markets) {
  const names = Object.keys(markets);
  const sets = names.map((name) => new Set(markets[name].sessions.filter((s) => s.scorable).map((s) => s.start_date_london)));
  const intersection = [...sets[0] || []].filter((date) => sets.every((set) => set.has(date))).sort();
  const union = [...new Set(sets.flatMap((set) => [...set]))].sort();
  const absentAnywhere = [...new Set(markets[names[0]]?.sessions.map((s) => s.start_date_london) || [])]
    .filter((date) => !intersection.includes(date))
    .sort();
  return {
    markets: names,
    scorable_in_every_market: intersection.length,
    scorable_dates: intersection,
    scorable_in_some_market: union.length,
    not_scorable_everywhere: absentAnywhere,
    agreement_across_markets: names.every((name) => markets[name].scorable_sessions === markets[names[0]].scorable_sessions)
  };
}

module.exports = {
  REASONS,
  DAY_MS,
  HOUR_MS,
  WEEKDAY_NAMES,
  londonCutoffUtc,
  sessionWindows,
  readTape,
  auditSession,
  auditMarket,
  crossMarket
};
