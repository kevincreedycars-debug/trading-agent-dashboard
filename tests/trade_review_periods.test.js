// The daily trade review's day, week and month to date: one arithmetic, and the rules it keeps when a set of rows is not
// whole.
//
// Everything here is what the cover's period table, each model's summary page and the mail are printed from. A tally that
// is wrong in this file is wrong in three documents at once, which is the reason the arithmetic is tested on its own:
// the printing layer has no arithmetic of its own to check it against.
const test = require("node:test");
const assert = require("node:assert/strict");

const periods = require("../lib/trade_review_periods.js");
const review = require("../scripts/build-trade-review-pdf.js");

// The review's own London clock, so a window that crosses a clock change is 23 or 25 hours here as it is on the page.
const windowsFor = day => periods.periodWindows({ day, londonInstant: review.londonInstant, cutoffHour: 21 });

// One closed ticket as the period arithmetic reads it: the instant it closed, the money it made and its own R.
const row = (over = {}) => ({
  account: "ftmo-1",
  ticket: "1",
  symbol: "XAUUSD",
  status: "closed",
  closed_ms: Date.parse("2026-12-04T10:00:00Z"),
  net: 100,
  r: 1,
  r_reason: null,
  ...over
});

const account = (over = {}) => ({
  id: "ftmo-1",
  name: "FTMO 1",
  currency: "USD",
  available: true,
  rows: [],
  history_from_ms: Date.parse("2026-11-25T00:00:00Z"),
  ...over
});

test("one rate, one wording: the percent alone and the percent with its counts come from the same rounding", () => {
  // Seven from twelve is 58.33...: one decimal where the rate is not whole. Both forms the document prints - the table's
  // column and the per-pair appendix's cell - are built here, so the two cannot drift apart in the pages.
  assert.equal(periods.winRatePercent(7, 12), "58.3%");
  assert.equal(periods.winRateText(7, 12), "58.3% (7/12)", "the counts travel with the rate where there is room for them");
  assert.equal(periods.winRatePercent(19, 51), "37.3%", "a rate that neither rounds to a whole number nor to a half");
  assert.equal(periods.winRateText(19, 51), "37.3% (19/51)");
  // A whole rate carries no decimal point at all, and a set with nothing closed has no rate: the word, not a nought.
  assert.equal(periods.winRatePercent(8, 16), "50%");
  assert.equal(periods.winRatePercent(2, 2), "100%");
  assert.equal(periods.winRateText(0, 1), "0% (0/1)");
  assert.equal(periods.winRatePercent(0, 0), "Unavailable");
  assert.equal(periods.winRateText(0, 0), "Unavailable");
  // The text form is the percent form and its counts, never a second rounding of the same fraction.
  for (const [wins, closed] of [[1, 3], [2, 3], [5, 7], [13, 41], [157, 552]]) {
    assert.equal(periods.winRateText(wins, closed), `${periods.winRatePercent(wins, closed)} (${wins}/${closed})`);
  }
});

test("the four windows are whole spans ending at the review's own 21:00 cutoff", () => {
  const [daily, wtd, mtd, roll30] = windowsFor("2026-12-04");
  assert.deepEqual([daily.key, wtd.key, mtd.key, roll30.key], ["daily", "wtd", "mtd", "roll30"]);
  assert.deepEqual([daily.label, wtd.label, mtd.label, roll30.label], ["Daily", "WTD", "MTD", "Rolling 30 days"]);
  // The four are printed in the document's order, not the calendar's: the rolling window is printed last and opens first,
  // which is the one place the row order and the arithmetic disagree.
  assert.equal(roll30.from_ms, Math.min(...[daily, wtd, mtd, roll30].map(period => period.from_ms)));
  assert.equal(daily.from_ms, Math.max(...[daily, wtd, mtd, roll30].map(period => period.from_ms)));
  assert.deepEqual([daily, wtd, mtd, roll30].map(period => period.to_ms), [daily.to_ms, daily.to_ms, daily.to_ms, daily.to_ms]);
  // The night is the review's own window, not a second opinion about where it begins.
  assert.equal(daily.from_utc, "2026-12-03T21:00:00.000Z");
  assert.equal(daily.to_utc, "2026-12-04T21:00:00.000Z");
  assert.equal(daily.hours, 24);
  // Monday's week: the review of Friday 4 December reads the week that opened at the 21:00 close of Sunday 29 November.
  assert.equal(wtd.from_day, "2026-11-29");
  assert.equal(wtd.from_utc, "2026-11-29T21:00:00.000Z");
  assert.equal(wtd.hours, 120);
  // The month to date opens at the 21:00 close of the last day of the previous month.
  assert.equal(mtd.from_day, "2026-11-30");
  assert.equal(mtd.from_utc, "2026-11-30T21:00:00.000Z");
  assert.equal(mtd.hours, 96);
  // Every period ends where the review day ends: a week is the same cut every night, not a slightly longer night.
  assert.deepEqual([wtd.to_ms, mtd.to_ms], [daily.to_ms, daily.to_ms]);
  assert.deepEqual([wtd.to_day, mtd.to_day], ["2026-12-04", "2026-12-04"]);
});

test("the rolling 30 days opens thirty reporting days back, and is not the calendar month", () => {
  const [daily, wtd, mtd, roll30] = windowsFor("2026-12-04");
  assert.equal(roll30.key, "roll30");
  assert.equal(roll30.label, "Rolling 30 days");
  // Thirty reporting days ending at 4 December's 21:00 close open at the close of 4 November: the span the window is built
  // from is 5 December's day minus twenty-nine, whose own open is the day before it.
  assert.equal(roll30.from_day, "2026-11-04");
  assert.equal(roll30.from_utc, "2026-11-04T21:00:00.000Z");
  assert.equal(roll30.hours, 720, "thirty nights of twenty-four hours");
  assert.deepEqual([roll30.to_ms, roll30.to_day], [daily.to_ms, "2026-12-04"]);
  // The month opened on 30 November and the rolling window on 4 November: two windows, two first instants, one cutoff.
  assert.equal(mtd.from_day, "2026-11-30");
  assert.ok(roll30.from_ms < mtd.from_ms);
  // A close four hours after the month opened is in the month and the rolling window alike.
  const monthOpen = row({ ticket: "1", closed_ms: Date.parse("2026-11-30T22:00:00Z") });
  assert.deepEqual([periods.inPeriod(monthOpen, mtd), periods.inPeriod(monthOpen, roll30)], [true, true]);
  // A close on 20 November is in the rolling window and in neither the week nor the month, which is the whole reason the
  // four rows are printed side by side.
  const midNovember = row({ ticket: "2", closed_ms: Date.parse("2026-11-20T10:00:00Z") });
  assert.deepEqual(
    [periods.inPeriod(midNovember, wtd), periods.inPeriod(midNovember, mtd), periods.inPeriod(midNovember, roll30)],
    [false, false, true]
  );
  // The window's first instant is in the window and the cutoff is not, exactly as the other periods are half-open.
  assert.equal(periods.inPeriod(row({ closed_ms: roll30.from_ms }), roll30), true);
  assert.equal(periods.inPeriod(row({ closed_ms: roll30.to_ms }), roll30), false);
});

test("a window that crosses a clock change is 23 or 25 hours, and the period says so", () => {
  // The clocks go back on Sunday 25 October 2026 and forward on Sunday 29 March 2026, both at 02:00 London.
  const long = windowsFor("2026-10-25")[0];
  assert.equal(long.hours, 25, "an hour gained: 24 October 21:00 BST to 25 October 21:00 GMT");
  assert.equal(long.from_utc, "2026-10-24T20:00:00.000Z");
  assert.equal(long.to_utc, "2026-10-25T21:00:00.000Z");
  assert.equal(windowsFor("2026-10-25")[1].hours, 169, "seven nights and the hour the week gained");
  // The rolling window that holds the change is 721 hours: thirty nights and the hour the clocks gave back.
  const rolling = windowsFor("2026-11-20")[3];
  assert.equal(rolling.key, "roll30");
  assert.equal(rolling.from_day, "2026-10-21");
  assert.equal(rolling.from_utc, "2026-10-21T20:00:00.000Z", "opened at 21:00 London, which was still BST");
  assert.equal(rolling.hours, 721);
  assert.equal(windowsFor("2026-10-20")[3].hours, 720, "a rolling window that holds no clock change is thirty whole nights");
  const short = windowsFor("2026-03-29")[0];
  assert.equal(short.hours, 23, "an hour given up: 28 March 21:00 GMT to 29 March 21:00 BST");
  assert.equal(short.from_utc, "2026-03-28T21:00:00.000Z");
  assert.equal(short.to_utc, "2026-03-29T20:00:00.000Z");
});

test("a row is in a period by the instant it closed, and one with no close time is in none of them", () => {
  const [, wtd, mtd] = windowsFor("2026-12-04");
  const inWeek = row({ ticket: "1", closed_ms: Date.parse("2026-11-30T22:00:00Z") });
  assert.equal(periods.inPeriod(inWeek, wtd), true, "after the week opened and before the cutoff");
  assert.equal(periods.inPeriod(inWeek, mtd), true, "and after the month opened, four hours later");
  const earlyMonday = row({ ticket: "2", closed_ms: Date.parse("2026-11-30T10:00:00Z") });
  assert.equal(periods.inPeriod(earlyMonday, wtd), true);
  assert.equal(periods.inPeriod(earlyMonday, mtd), false, "the month opened at 21:00, after this close");
  assert.equal(periods.inPeriod(row({ ticket: "3", closed_ms: null }), wtd), false, "a close this build cannot place belongs to no period");
  // Both ends are half-open: a ticket at the cutoff is the night's, never the following night's as well.
  assert.equal(periods.inPeriod(row({ closed_ms: wtd.to_ms }), wtd), false);
  assert.equal(periods.inPeriod(row({ closed_ms: wtd.from_ms }), wtd), true);
});


test("a tally states a total only over the whole set, and names the ticket it cannot add", () => {
  const rows = [
    row({ ticket: "1", net: 245, r: 2.45 }),
    row({ ticket: "2", net: -100, r: -1 }),
    row({ ticket: "3", net: 0, r: 0 }),
    row({ ticket: "4", net: null, r: null, r_reason: "no stop was accepted for this ticket" })
  ];
  const part = periods.tallyRows(rows);
  assert.equal(part.closed, 4, "the ticket with no money on it closed, and is counted");
  assert.equal(part.net, null, "a sum over three of four tickets is not the set's money");
  assert.equal(part.r, null, "and not its R either");
  assert.equal(part.unstated, 1);
  assert.deepEqual(part.complete, { net: false, r: false });
  assert.deepEqual(part.r_missing, [{ ticket: "4", reason: "no stop was accepted for this ticket" }]);
  assert.equal(part.win_rate.stated, false);
  assert.equal(part.win_rate.text, "Unavailable");

  // The same three whole tickets: every figure is stated, and the break-even is in the rate's denominator.
  const whole = periods.tallyRows(rows.slice(0, 3));
  assert.equal(whole.net, 145);
  assert.equal(whole.r, 1.45);
  assert.equal(whole.wins, 1);
  assert.equal(whole.losses, 1);
  assert.equal(whole.breakevens, 1);
  assert.equal(whole.win_rate.text, "33.3% (1/3)", "one decimal place where the rate is not whole, and the counts beside it");
  assert.deepEqual(whole.complete, { net: true, r: true });

  // A set with nothing closed in it is a stated zero for money and R, and no rate at all.
  const empty = periods.tallyRows([]);
  assert.deepEqual({ closed: empty.closed, net: empty.net, r: empty.r, open: empty.open }, { closed: 0, net: 0, r: 0, open: null });
  assert.equal(empty.win_rate.text, "Unavailable");
});

test("a position open at the cutoff is counted in the day only when it is asked for, and never as money", () => {
  const open = row({ ticket: "9", status: "open", closed_ms: null, net: null, r: null });
  const closed = row({ ticket: "1", net: 100, r: 1 });
  const day = periods.tallyRows([closed, open], { withOpen: true });
  assert.equal(day.closed, 1);
  assert.equal(day.open, 1);
  assert.equal(day.net, 100, "an open position has decided nothing and is in no money figure");
  const week = periods.tallyRows([closed, open]);
  assert.equal(week.open, null, "the week and the month were read after the fact, so they state no open count");
  assert.equal(week.closed, 1);
});

test("a record that reaches back three weeks states the week and the month and not the rolling 30 days", () => {
  // The lane's history begins on 22 November. On 4 December the week opened on 29 November and the month on 30 November -
  // both after the record began, so both are whole. The rolling window opened on 4 November, three weeks before the record
  // does: its part is not its total, so the rolling row states nothing and names the account. This is the case the four
  // rows exist for, and the one an account that reaches back only to the start of the month cannot answer.
  const [daily, wtd, mtd, roll30] = windowsFor("2026-12-04");
  const young = account({ history_from_ms: Date.parse("2026-11-22T00:00:00Z") });
  assert.deepEqual(
    [periods.coverageOf(young, daily).kind, periods.coverageOf(young, wtd).kind, periods.coverageOf(young, mtd).kind],
    ["stated", "stated", "stated"]
  );
  const rolling = periods.coverageOf(young, roll30);
  assert.equal(rolling.kind, "short");
  assert.equal(rolling.stated, false);
  assert.equal(rolling.excluded, false, "a short record is an undercount to be stated, not an account to be left out");
  assert.equal(rolling.from_utc, "2026-11-22T00:00:00.000Z");
  assert.match(rolling.reason, /oldest closed trade .* is 2026-11-22, after that period opened/);

  // Over the whole review the same account makes the rolling row unstated and leaves the week and the month standing, each
  // row's reason naming it - never a rolling figure summed over the days it happens to hold.
  const rows = [row({ ticket: "1", net: 100, r: 1, closed_ms: Date.parse("2026-11-30T22:00:00Z") })];
  const bundle = periods.periodBundle({
    periods: [daily, wtd, mtd, roll30],
    accounts: [
      account({ rows, history_from_ms: Date.parse("2026-10-01T00:00:00Z") }),
      account({ id: "ftmo-2", name: "FTMO 2", rows, history_from_ms: Date.parse("2026-11-22T00:00:00Z") })
    ]
  });
  assert.deepEqual(bundle.periods.map(period => period.key), ["daily", "wtd", "mtd", "roll30"]);
  assert.deepEqual(bundle.periods.map(period => period.coverage.stated), [true, true, true, false]);
  assert.deepEqual(bundle.periods[3].coverage.short.map(entry => entry.name), ["FTMO 2"]);
  assert.equal(bundle.periods[3].partial, true);
});

test("a caller can put one account outside the rolling window alone, and the week and the month stay stated", () => {
  // The relay's store reaches back to 22 November: it states the week and the month and stands outside the rolling window,
  // which opened on 4 November. That is one period excluded, not the account excluded from all three - the reason the
  // exclusion is stated per period rather than once for the whole record.
  const [daily, wtd, mtd, roll30] = windowsFor("2026-12-04");
  const note = { text: "the copier's store holds no copy before 2026-11-22T09:14:00.000Z, so it cannot state a period that opened earlier", exclude: true };
  const relay = account({ id: "relay", name: "cTrader relay", rows: [row({ account: "relay", ticket: "5001", net: 200, r: 2 })], period_notes: { roll30: note } });
  const bundle = periods.periodBundle({ periods: [daily, wtd, mtd, roll30], accounts: [account({ rows: [row({ ticket: "1", net: 100, r: 1 })], history_from_ms: Date.parse("2026-10-01T00:00:00Z") }), relay] });
  assert.deepEqual(bundle.periods.map(period => period.coverage.stated), [true, true, true, true]);
  assert.deepEqual(bundle.periods[3].coverage.out.map(entry => entry.name), ["cTrader relay"]);
  assert.equal(bundle.periods[3].tally.closed, 1, "the relay's copy is not in the rolling window it stands outside");
  assert.equal(bundle.periods[2].tally.closed, 2, "and it is in the month, which its record reaches");
  assert.equal(bundle.periods[1].tally.closed, 2, "and in the week");
});

test("a period is stated only where the account's record reaches back to its start", () => {
  const [daily, wtd, mtd] = windowsFor("2026-12-04");
  const record = account();
  assert.equal(periods.coverageOf(record, daily).kind, "stated");
  assert.equal(periods.coverageOf(record, wtd).kind, "stated");
  assert.equal(periods.coverageOf(record, mtd).kind, "stated");
  // A record whose oldest close is 2 December cannot say what December came to: the period opened before it began.
  const late = account({ history_from_ms: Date.parse("2026-12-02T10:00:00Z") });
  const month = periods.coverageOf(late, mtd);
  assert.equal(month.kind, "short");
  assert.equal(month.stated, false);
  assert.equal(month.excluded, false);
  assert.match(month.reason, /oldest closed trade .* is 2026-12-02, after that period opened/);
  assert.equal(periods.coverageOf(late, wtd).kind, "short", "the week opened before the record began too");
  // Nothing published is a different silence from a record that is too short.
  const absent = periods.coverageOf(account({ available: false }), wtd);
  assert.deepEqual([absent.kind, absent.stated, absent.excluded], ["absent", false, false]);
  assert.match(absent.reason, /published no record for the review/);
  // A caller's own words, and whether they put the account outside the period.
  const note = { text: "the copier's document covers one window only", exclude: true };
  const noted = periods.coverageOf(account({ period_notes: { wtd: note } }), wtd);
  assert.deepEqual([noted.kind, noted.stated, noted.excluded, noted.reason], ["noted", false, true, note.text]);
  const limited = periods.coverageOf(account({ period_notes: { wtd: { text: "only the last three days were published" } } }), wtd);
  assert.equal(limited.excluded, false, "a limit in words without an exclusion is an undercount, not an absence");
});

test("the bundle states a period over every account, or says which account it is short of", () => {
  const [daily, wtd, mtd] = windowsFor("2026-12-04");
  const rows = [
    row({ ticket: "1", net: 100, r: 1 }),
    row({ ticket: "2", net: -40, r: -0.4, closed_ms: Date.parse("2026-12-02T10:00:00Z") })
  ];
  const bundle = periods.periodBundle({
    periods: [daily, wtd, mtd],
    accounts: [account({ rows }), account({ id: "ftmo-2", name: "FTMO 2" })]
  });
  assert.equal(bundle.currency, "USD");
  assert.deepEqual(bundle.periods.map(period => period.key), ["daily", "wtd", "mtd"]);
  const week = bundle.periods[1];
  assert.equal(week.tally.closed, 2, "Monday's and Wednesday's closes, over the week the review reads");
  assert.equal(week.tally.net, 60);
  assert.equal(week.coverage.stated, true);
  // Two closes on one instrument in one period: the instrument row is the period's figures, not a second reading of them.
  assert.equal(week.instruments.length, 1);
  assert.equal(week.instruments[0].tally.closed, 2);
  assert.equal(periods.reconciles(week).ok, true);
  // A second account that published nothing is named, and the total stands: an absent account is not an undercount of the
  // accounts that did publish.
  const withAbsent = periods.periodBundle({
    periods: [daily, wtd, mtd],
    accounts: [account({ rows }), account({ id: "ftmo-2", name: "FTMO 2", available: false })]
  });
  assert.equal(withAbsent.periods[1].coverage.stated, true);
  assert.deepEqual(withAbsent.periods[1].coverage.absent.map(entry => entry.name), ["FTMO 2"]);

  // A record that opens after the week began makes the week Unavailable, and the account is the reason stated with it.
  const shortBundle = periods.periodBundle({
    periods: [daily, wtd, mtd],
    accounts: [account({ rows }), account({ id: "ftmo-2", name: "FTMO 2", history_from_ms: Date.parse("2026-12-02T10:00:00Z") })]
  });
  const shortWeek = shortBundle.periods[1];
  assert.equal(shortWeek.coverage.stated, false);
  assert.equal(shortWeek.partial, true);
  assert.deepEqual(shortWeek.coverage.short.map(entry => entry.name), ["FTMO 2"]);
  assert.equal(shortBundle.periods[0].coverage.stated, true, "the night needs no record behind it");
});

test("an account the caller puts outside a period contributes no row to it", () => {
  const [daily, wtd] = windowsFor("2026-12-04");
  const previewNote = { text: "this preview holds a chosen few of the night's trades, so it states no week or month to date", exclude: true };
  // One account in the week beside one that stands outside it: the week is stated over the account that is in it, and the
  // account that is not is named rather than added.
  const mixed = periods.periodBundle({
    periods: [daily, wtd],
    accounts: [
      account({ rows: [row({ ticket: "1", net: 100, r: 1 })] }),
      account({ id: "preview", name: "Preview", rows: [row({ ticket: "2", net: 500, r: 5 })], period_notes: { wtd: previewNote } })
    ]
  });
  const week = mixed.periods[1];
  assert.equal(week.coverage.stated, true);
  assert.equal(week.tally.closed, 1, "the preview's ticket is not a fact about the week");
  assert.equal(week.tally.net, 100);
  assert.deepEqual(week.coverage.out.map(entry => entry.name), ["Preview"]);
  assert.equal(week.coverage.short.length, 0, "an excluded account is not an undercount of the stated total");
  // Every account outside the period: there is no set left, so the period states nothing rather than a zero wearing its
  // name, and the accounts that were left out are the reason.
  const none = periods.periodBundle({
    periods: [daily, wtd],
    accounts: [account({ rows: [row({ ticket: "1", net: 100, r: 1 })], period_notes: { wtd: previewNote } })]
  });
  const noWeek = none.periods[1];
  assert.equal(noWeek.coverage.stated, false);
  assert.equal(noWeek.partial, true);
  assert.deepEqual(noWeek.coverage.out.map(entry => entry.id), ["ftmo-1"]);
  assert.deepEqual(noWeek.coverage.short.map(entry => entry.id), ["ftmo-1"], "the reason the table prints");
  assert.equal(noWeek.tally.closed, 0, "and no row of it is counted anywhere");
  assert.equal(none.periods[0].coverage.stated, true, "the night is what the preview does state");
  assert.equal(none.periods[0].tally.closed, 1);
});

test("the reconciliation refuses a period whose rows are not whole, rather than passing on part of it", () => {
  const [daily] = windowsFor("2026-12-04");
  const rows = [
    row({ ticket: "1", symbol: "XAUUSD", net: 100, r: 1 }),
    row({ ticket: "2", symbol: "EURUSD", net: -40, r: -0.4 })
  ];
  const whole = periods.periodBundle({ periods: [daily], accounts: [account({ rows })] }).periods[0];
  assert.equal(whole.instruments.length, 2, "one row per traded instrument");
  const check = periods.reconciles(whole);
  assert.deepEqual(check.diffs, []);
  assert.equal(check.ok, true);
  assert.deepEqual(check.tally, { closed: 1 + 1, open: 0, net: 60, r: 0.6 });
  // One ticket with no money on it leaves the period's net null, and the check says the rows are not whole - it does not
  // compare a partial sum and call the table reconciled.
  const short = periods.periodBundle({
    periods: [daily],
    accounts: [account({ rows: [...rows, row({ ticket: "3", symbol: "XAUUSD", net: null, r: null })] })]
  }).periods[0];
  assert.equal(short.tally.net, null);
  assert.equal(periods.reconciles(short).whole, false);
  assert.equal(periods.reconciles(short).ok, false);
});

// --- the R a period states, and the three contributions it is made of ------------------------------------------------

test("a period's R is the exact quotients added together and rounded once, not a sum of rounded rows", () => {
  // Three positions whose R is 1.004 each: their page prints 1.00 apiece, and a total summed from those printed figures
  // would be 3.00 - a tenth of an R adrift from the 3.01 the three quotients actually add to.
  const rows = [1, 2, 3].map(index => row({
    ticket: String(index),
    net: 50,
    r: 1,
    r_exact: 1.004,
    r_before: 1,
    r_before_exact: 1.006
  }));
  const tally = periods.tallyRows(rows);
  assert.equal(tally.r, 3.01, "three 1.004s are 3.012, rounded once");
  assert.equal(tally.r_exact, 3.012);
  assert.equal(tally.r_before, 3.02, "and the gross figure is rounded once too");
  // A row that carries only its printed R is summed at that R: the same rule, one rounding fewer.
  const printedOnly = periods.tallyRows([row({ r: 1.25, r_before: 1.3 })]);
  assert.equal(printedOnly.r, 1.25);
  assert.equal(printedOnly.r_before, 1.3);
});

test("a period's Net R is its winners, its losers and the charges, and the three add to it", () => {
  const rows = [
    row({ ticket: "1", net: 60, r: 3, r_exact: 3, r_before: 3.2, r_before_exact: 3.2 }),
    row({ ticket: "2", net: -20, r: -1, r_exact: -1, r_before: -1.1, r_before_exact: -1.1 }),
    row({ ticket: "3", net: -5, r: -0.25, r_exact: -0.25, r_before: -0.3, r_before_exact: -0.3 })
  ];
  const tally = periods.tallyRows(rows);
  assert.equal(tally.r_positive, 3.2, "the winners' contribution, before costs");
  assert.equal(round3(tally.r_negative), -1.4, "the losers' contribution, with its minus sign");
  assert.equal(tally.r_cost, -0.05, "what the charges took: -0.20 on the winner, +0.10 and +0.05 back on the losers");
  assert.equal(tally.r, 1.75);
  assert.equal(round3(tally.r_positive + tally.r_negative + tally.r_cost), 1.75, "the three add to the period's own Net R");
  // And the split is computed at the same precision as the total, so the printed columns can only differ by rounding.
  assert.equal(tally.r_split, null);
  assert.equal(tally.r_positive_exact, 3.2);
  assert.equal(round3(tally.r_negative_exact), -1.4);
  assert.equal(round3(tally.r_cost_exact), -0.05);
});

test("the split is not stated where a closed ticket states no gross result, and says which input is missing", () => {
  const rows = [
    row({ ticket: "1", net: 60, r: 3, r_exact: 3, r_before: 3.2, r_before_exact: 3.2 }),
    row({ ticket: "2", net: -20, r: -1, r_exact: -1, r_before: null, r_before_exact: null })
  ];
  const tally = periods.tallyRows(rows);
  assert.equal(tally.r, 2, "the net figure is still the whole set's");
  assert.equal(tally.r_before, null);
  assert.equal(tally.r_positive, null);
  assert.equal(tally.r_negative, null);
  assert.equal(tally.r_cost, null);
  assert.match(tally.r_split, /states no gross result/);
  // A period with nothing closed in it is a stated zero, not an unavailable split.
  const empty = periods.tallyRows([]);
  assert.equal(empty.r, 0);
  assert.equal(empty.r_split, null);
});
test("a copy with no evidenced original stop keeps its cash, its count and its win rate in the period, and states no R", () => {
  // The case the two coverages exist for: the relay's copies are the destination account's own recorded trades - every
  // one has an amount and an instant - but a copy whose destination stop cannot be tied to the source ticket's accepted
  // stop has no denominator, so no multiple. The week's cash, closed count and win rate are verified either way, and the
  // period states them; the R is Unavailable with the subtotal over the accounts that do state one.
  const [daily, wtd] = windowsFor("2026-12-04");
  const note = {
    text: "the relay's R is not stated for this period: 2 earlier copies are not tied to the stop its source ticket was accepted with",
    exclude_r: true,
    r_reason: "the relay's R is not stated for this period: 2 earlier copies are not tied to the stop its source ticket was accepted with"
  };
  const copy = row({ account: "relay", ticket: "5001", net: 250, r: null, r_exact: null, r_before: null, r_before_exact: null, costs_r: null, costs_r_exact: null, r_reason: "no original risk is evidenced for this copy" });
  const bundle = periods.periodBundle({
    periods: [daily, wtd],
    accounts: [
      account({ rows: [row({ ticket: "1", net: 100, r: 1 }), row({ ticket: "2", net: -40, r: -0.4 })] }),
      account({ id: "relay", name: "cTrader relay", rows: [copy], period_notes: { wtd: note } })
    ]
  });
  const week = bundle.periods[1];
  assert.equal(week.coverage.stated, true, "the week's cash is stated over both accounts");
  assert.equal(week.tally.closed, 3, "the relay's copy is a closed ticket of the week");
  assert.equal(week.tally.net, 310, "and its money is in the week's money: a missing denominator is not missing cash");
  assert.equal(week.tally.wins, 2);
  assert.equal(week.tally.losses, 1);
  assert.equal(week.tally.win_rate.text, "66.7% (2/3)", "the win rate is divided by every closed ticket, the copy included");
  assert.equal(week.tally.r, null, "R is not a figure over every account, so the period states none");
  assert.deepEqual(week.coverage.stated_by, { cash: true, counts: true, r: false, open: true });
  assert.equal(week.coverage.r.stated, false);
  assert.deepEqual(week.coverage.r.accounts, ["cTrader relay"]);
  assert.deepEqual(week.coverage.r.covered.accounts, ["FTMO 1"], "the subtotal names the accounts it covers");
  assert.equal(week.coverage.r.covered.closed, 2);
  assert.equal(week.coverage.r.covered.rated, 2);
  assert.equal(week.coverage.r.covered.r, 0.6, "the accounts' own R is a subtotal over two tickets, and says so");
  assert.deepEqual(week.coverage.out, [], "the relay is in the period, not outside it");
  assert.deepEqual(week.coverage.short, [], "and it is not an undercount of it either");
});

test("an account that is genuinely short of the period is not rescued by its cash, and a truncated export says so", () => {
  const [, wtd, , roll30] = windowsFor("2026-12-05");
  // A bounded export: the snapshot holds a fourteen-day window that begins on 21 November, and its oldest close is later
  // still. The sentence says which window it holds rather than calling that instant the account's first trade.
  const bounded = account({
    history_from_ms: Date.parse("2026-11-21T20:50:20Z"),
    history_oldest_close_ms: Date.parse("2026-11-22T08:31:26Z"),
    history_truncated: true,
    history_window_days: 14
  });
  const rolling = periods.coverageOf(bounded, roll30);
  assert.equal(rolling.kind, "short");
  assert.equal(rolling.stated, false);
  assert.deepEqual(rolling.stated_by, { cash: false, counts: false, r: false, open: false }, "a period a record does not reach states nothing at all");
  assert.match(rolling.reason, /holds a 14-day window that begins 2026-11-21, after that period opened \(its oldest closed trade is 2026-11-22\)/);
  assert.equal(periods.coverageOf(bounded, wtd).kind, "stated", "the week opened after the window begins");
  // An account that genuinely had no earlier trade keeps the plain sentence: no window is claimed where none was stated.
  const young = account({ history_from_ms: Date.parse("2026-11-22T00:00:00Z"), history_truncated: false });
  assert.match(periods.coverageOf(young, roll30).reason, /^the oldest closed trade this account's snapshot holds is 2026-11-22, after that period opened$/);
});



// The report's own instrument vocabulary, which is what a per-pair table's rows are named and ordered by: the pair the
// appendix prints and the pair the trade pages beneath it print are one pair, spelled once.
const KEYS = { keyOf: review.instrumentKey, labelOf: review.instrumentLabel, orderOf: review.instrumentOrder };

test("the lifetime is the fifth period, placed on the earliest record and offered only where a record reaches past the night", () => {
  const reach = Date.parse("2026-11-20T06:30:00Z");
  const five = periods.periodWindows({ day: "2026-12-04", londonInstant: review.londonInstant, cutoffHour: 21, recordFromMs: reach });
  assert.deepEqual(five.map(period => period.key), ["daily", "wtd", "mtd", "roll30", "lifetime"]);
  const lifetime = five[4];
  // It opens at the instant the record begins and not at a 21:00 boundary: rounding the start to one would claim a window
  // beginning before any record does.
  assert.equal(lifetime.from_ms, reach);
  assert.equal(lifetime.from_utc, "2026-11-20T06:30:00.000Z");
  assert.equal(lifetime.from_day, "2026-11-20");
  assert.equal(lifetime.record_from_utc, lifetime.from_utc);
  assert.equal(lifetime.to_ms, five[0].to_ms, "and it runs to the same cutoff as the night");
  assert.equal(lifetime.hours, Math.round(((five[0].to_ms - reach) / 3600000) * 100) / 100, "a window placed on a record is not a whole number of days");
  // The four calendar periods come out of the same arithmetic unchanged by the fifth's presence.
  assert.deepEqual(five.slice(0, 4), windowsFor("2026-12-04"));
  // A reach inside the night's own window leaves nothing for a fifth period to state: its rows would be the night's rows
  // under another name. A caller with no reach to state gets the four - a lifetime nobody can date is not a period.
  const inside = periods.periodWindows({ day: "2026-12-04", londonInstant: review.londonInstant, cutoffHour: 21, recordFromMs: Date.parse("2026-12-04T09:00:00Z") });
  assert.deepEqual(inside.map(period => period.key), ["daily", "wtd", "mtd", "roll30"]);
  assert.deepEqual(windowsFor("2026-12-04").map(period => period.key), ["daily", "wtd", "mtd", "roll30"]);
  // The builder's own entry point carries the reach through to the same five.
  assert.deepEqual(review.periodsForDay("2026-12-04", reach).map(period => period.key), ["daily", "wtd", "mtd", "roll30", "lifetime"]);
});

test("the per-pair table is the union of the pairs over the periods, a dash where a pair made no close and Unavailable where one cannot be rated", () => {
  const [daily, wtd] = windowsFor("2026-12-04");
  const rows = [
    row({ ticket: "1", closed_ms: Date.parse("2026-12-04T10:00:00Z"), net: 100, r: 1 }),
    row({ ticket: "2", closed_ms: Date.parse("2026-12-04T11:00:00Z"), net: -50, r: -0.5 }),
    row({ ticket: "3", symbol: "EURUSD", closed_ms: Date.parse("2026-12-02T10:00:00Z"), net: 60, r: 0.6 }),
    row({ ticket: "4", symbol: "US100.cash", closed_ms: Date.parse("2026-12-04T12:00:00Z"), net: null, r: null })
  ];
  const table = periods.pairRateTable(rows, { periods: [daily, wtd], keys: KEYS });
  assert.deepEqual(table.periods, [{ key: "daily", label: "Daily" }, { key: "wtd", label: "WTD" }]);
  // The pairs are the union over the periods and not the day's own: EURUSD closed nothing today and is still a row, or
  // the table would drop every pair the week, the month or the lifetime was made on.
  const pairs = [...new Set(rows.map(entry => entry.symbol))]
    .sort((a, b) => (review.instrumentOrder(a) - review.instrumentOrder(b)) || review.instrumentLabel(a).localeCompare(review.instrumentLabel(b)));
  assert.deepEqual(table.rows.map(entry => entry.key), pairs.map(review.instrumentKey), "in the report's own instrument order");
  assert.deepEqual(table.rows.map(entry => entry.label), pairs.map(review.instrumentLabel), "and in its own words");
  const cell = (symbol, column) => table.rows.find(entry => entry.key === review.instrumentKey(symbol)).cells[column];
  const gold = cell("XAUUSD", 0);
  assert.deepEqual([gold.text, gold.closed, gold.wins, gold.losses, gold.rated, gold.stated, gold.period], ["50% (1/2)", 2, 1, 1, true, true, "daily"]);
  // A dash is an absence - this pair made no close in this period - and is never Unavailable, which is a figure withheld.
  const euro = cell("EURUSD", 0);
  assert.deepEqual([euro.text, euro.closed, euro.rated, euro.stated], ["\u2014", 0, false, true]);
  assert.equal(cell("EURUSD", 1).text, "100% (1/1)", "the week reaches back past the close");
  // A close that states no money cannot be rated: the cell says Unavailable rather than counting it as a loss.
  const nasdaq = cell("US100.cash", 0);
  assert.deepEqual([nasdaq.text, nasdaq.closed, nasdaq.rated, nasdaq.stated], ["Unavailable", 1, true, false]);
});

test("the per-pair grid over the bundle is the pair table built from the rows, and each column is the period's own closes", () => {
  const five = periods.periodWindows({ day: "2026-12-04", londonInstant: review.londonInstant, cutoffHour: 21, recordFromMs: Date.parse("2026-11-20T06:30:00Z") });
  const rows = [
    row({ ticket: "1", closed_ms: Date.parse("2026-12-04T10:00:00Z"), net: 100, r: 1 }),
    row({ ticket: "2", closed_ms: Date.parse("2026-12-04T11:00:00Z"), net: -50, r: -0.5 }),
    row({ ticket: "3", symbol: "EURUSD", closed_ms: Date.parse("2026-12-02T10:00:00Z"), net: 60, r: 0.6 }),
    row({ ticket: "4", symbol: "EURUSD", closed_ms: Date.parse("2026-11-24T10:00:00Z"), net: -30, r: -0.3 })
  ];
  const bundle = periods.periodBundle({ periods: five, accounts: [account({ rows, history_from_ms: Date.parse("2026-11-24T10:00:00Z") })], keys: KEYS });
  assert.deepEqual(bundle.periods.map(period => period.key), ["daily", "wtd", "mtd", "roll30", "lifetime"]);
  // One arithmetic from either end: the grid reads the period's own instrument tallies, the table counts the rows, and a
  // page that showed one over the other would be a second count of the same trades.
  assert.deepEqual(periods.pairRateGrid(bundle.periods, { keys: KEYS }), periods.pairRateTable(rows, { periods: five, keys: KEYS }));
  // A column's closes are the period's own, so the instrument table above the pair table and the pair table are one count.
  for (const period of bundle.periods) {
    const counted = period.instruments.reduce((total, group) => total + group.tally.closed, 0);
    assert.equal(counted, period.tally.closed, `${period.key} closes`);
    assert.equal(periods.reconciles(period).ok, true, `${period.key} reconciles`);
  }
  // EURUSD's November close is in the lifetime and the rolling 30 days and in neither the week nor the month.
  const euro = periods.pairRateGrid(bundle.periods, { keys: KEYS }).rows.find(entry => entry.key === review.instrumentKey("EURUSD"));
  assert.deepEqual(euro.cells.map(entry => entry.text), ["\u2014", "100% (1/1)", "100% (1/1)", "50% (1/2)", "50% (1/2)"]);
});

// --- the rolling thirty days against the thirty before them ---------------------------------------------------------
// The one comparison the five periods cannot make. It adds no sixth row to any table: it reads the same rows over two
// windows and states the difference, and every figure in it is `tallyRows` over a window the periods table already knows.

test("the previous thirty days end where the rolling thirty days open, sixty reporting days back", () => {
  const [, , , roll30] = windowsFor("2026-12-04");
  const prior = periods.priorWindowOf(roll30, { londonInstant: review.londonInstant, cutoffHour: 21 });
  assert.deepEqual([prior.key, prior.label], ["prior30", "Previous 30 days"]);
  // Two windows that meet and do not overlap: the earlier one's last instant is the later one's first.
  assert.equal(prior.to_ms, roll30.from_ms);
  assert.equal(prior.to_utc, roll30.from_utc);
  assert.equal(prior.from_day, "2026-10-05");
  assert.equal(prior.hours, round3((prior.to_ms - prior.from_ms) / 3600000));
  assert.equal(prior.hours, 721, "the window crosses the end of British Summer Time, so it is an hour longer than 30 days");
  // The rolling window opens on 4 November and the one before it closes there; neither is the calendar month before.
  assert.equal(roll30.from_day, "2026-11-04");
  assert.notEqual(prior.from_day, windowsFor("2026-12-04")[2].from_day);
  // No rolling window, no comparison: a caller with no period to compare against gets nothing rather than a guess.
  assert.equal(periods.priorWindowOf(null, { londonInstant: review.londonInstant, cutoffHour: 21 }), null);
});

test("the rolling thirty days are compared with the thirty before them, and the comparison adds up", () => {
  const [, , , roll30] = windowsFor("2026-12-04");
  const rows = [
    row({ ticket: "1", closed_ms: Date.parse("2026-12-04T10:00:00Z"), net: 100, r: 1 }),
    row({ ticket: "2", closed_ms: Date.parse("2026-12-02T10:00:00Z"), net: -40, r: -0.4 }),
    row({ ticket: "3", closed_ms: Date.parse("2026-10-20T10:00:00Z"), net: 50, r: 0.5 }),
    row({ ticket: "4", closed_ms: Date.parse("2026-10-21T10:00:00Z"), net: 20, r: 0.2 })
  ];
  const other = [
    row({ account: "ftmo-2", ticket: "5", symbol: "EURUSD", closed_ms: Date.parse("2026-12-03T10:00:00Z"), net: -30, r: -0.3 }),
    row({ account: "ftmo-2", ticket: "6", closed_ms: Date.parse("2026-10-22T10:00:00Z"), net: -10, r: -0.1 }),
    row({ account: "ftmo-2", ticket: "7", closed_ms: Date.parse("2026-10-23T10:00:00Z"), net: 5, r: 0.05 })
  ];
  const trend = periods.trendComparison({
    latest: roll30,
    accounts: [
      account({ rows, history_from_ms: Date.parse("2026-10-01T00:00:00Z") }),
      account({ id: "ftmo-2", name: "FTMO 2", rows: other, history_from_ms: Date.parse("2026-10-01T00:00:00Z") })
    ],
    keys: KEYS,
    londonInstant: review.londonInstant,
    cutoffHour: 21
  });
  assert.equal(trend.overall.stated, true);
  assert.equal(trend.overall.reason, null);
  // The rolling side is the rolling-30-days row's own count: three closes, one winner, and the two windows' money.
  assert.deepEqual([trend.overall.now.closed, trend.overall.now.wins, trend.overall.now.net], [3, 1, 30]);
  assert.deepEqual([trend.overall.before.closed, trend.overall.before.wins, trend.overall.before.net], [4, 3, 65]);
  assert.equal(trend.overall.rate_delta_pp, -41.7, "the rate is stated in percentage points, not in per cent of a per cent");
  assert.equal(trend.overall.net_delta, -35);
  assert.equal(trend.overall.direction, "worse");
  // Each account is stated on its own record, and the two rows add to the combined one.
  assert.deepEqual(trend.accounts.map(entry => entry.name), ["FTMO 1", "FTMO 2"]);
  assert.deepEqual(trend.accounts.map(entry => entry.net_delta), [-10, -25]);
  assert.deepEqual(trend.reconciles, { now_closed: true, before_closed: true, now_wins: true, before_wins: true });
  // The pairs are the union over both windows, in the report's own instrument order, over the accounts that state both.
  assert.equal(trend.pairs.stated, true);
  assert.deepEqual(trend.pairs.scope.accounts, ["FTMO 1", "FTMO 2"]);
  const gold = trend.pairs.rows.find(entry => entry.key === review.instrumentKey("XAUUSD"));
  assert.deepEqual([gold.now.closed, gold.now.net, gold.before.closed, gold.before.net, gold.net_delta], [2, 60, 4, 65, -5]);
  // A pair with no close in the previous thirty days has arrived, not improved: its rate difference is not a figure.
  const euro = trend.pairs.rows.find(entry => entry.key === review.instrumentKey("EURUSD"));
  assert.deepEqual([euro.now.closed, euro.before.closed, euro.arrived, euro.gone], [1, 0, true, false]);
  assert.deepEqual([euro.net_delta, euro.rate_delta_pp], [-30, null], "a difference needs two figures and a missing side is not a zero");
});

test("a record that does not reach the earlier window costs its own account the comparison and nobody else's", () => {
  const [, , , roll30] = windowsFor("2026-12-04");
  const rows = [
    row({ ticket: "1", closed_ms: Date.parse("2026-12-04T10:00:00Z"), net: 100, r: 1 }),
    row({ ticket: "2", closed_ms: Date.parse("2026-10-20T10:00:00Z"), net: 50, r: 0.5 })
  ];
  const trend = periods.trendComparison({
    latest: roll30,
    accounts: [
      account({ rows, history_from_ms: Date.parse("2026-10-01T00:00:00Z") }),
      // Opens on 1 November: it states the rolling thirty days and not the thirty before them.
      account({
        id: "ftmo-2",
        name: "FTMO 2",
        rows: [row({ account: "ftmo-2", ticket: "3", closed_ms: Date.parse("2026-12-01T10:00:00Z"), net: 20, r: 0.2 })],
        history_from_ms: Date.parse("2026-11-01T00:00:00Z")
      })
    ],
    keys: KEYS,
    londonInstant: review.londonInstant,
    cutoffHour: 21
  });
  assert.equal(trend.overall.stated, false, "one account short of the earlier window is the whole comparison short of it");
  assert.equal(trend.overall.net_delta, null);
  assert.match(trend.overall.reason, /^FTMO 2: the oldest closed trade .* is 2026-11-01, after that period opened$/);
  assert.equal(trend.overall.now.closed, 2, "the rolling side is still counted, for the page to print beside the reason");
  const [first, second] = trend.accounts;
  assert.deepEqual([first.stated, first.net_delta, first.before.net], [true, 50, 50]);
  assert.deepEqual([second.stated, second.short, second.net_delta], [false, "previous", null]);
  // The pairs are counted over the accounts that can state both, and the short account is named beside them: a pair's
  // thirty days is the sum of the accounts trading it, so counting it over a short record would be a subtotal.
  assert.deepEqual(trend.pairs.scope.accounts, ["FTMO 1"]);
  assert.deepEqual(trend.pairs.scope.excluded.map(entry => entry.name), ["FTMO 2"]);
  const gold = trend.pairs.rows.find(entry => entry.key === review.instrumentKey("XAUUSD"));
  assert.deepEqual([gold.now.net, gold.before.net, gold.net_delta], [100, 50, 50]);
  // A record short of the rolling window itself says so, and names that window as the side it cannot state.
  const inside = periods.trendComparison({
    latest: roll30,
    accounts: [account({ rows, history_from_ms: Date.parse("2026-11-20T00:00:00Z") })],
    keys: KEYS,
    londonInstant: review.londonInstant,
    cutoffHour: 21
  });
  assert.deepEqual([inside.accounts[0].short, inside.accounts[0].stated], ["previous", false]);
  assert.equal(inside.pairs.stated, false, "no account states both windows, so there are no pair rows to count");
  assert.deepEqual(inside.pairs.rows, []);
});

function round3(value) {
  return Math.round(value * 1000) / 1000;
}

