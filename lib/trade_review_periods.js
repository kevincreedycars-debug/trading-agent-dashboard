// The daily trade review's four periods, added up once for every reader.
//
// The cover states the day, the week to date, the month to date and the rolling 30 days; every model's summary page states
// the same four rows over that model alone; and the mail states the same figures again. All of them are set from the
// tallies in this file, so a reader comparing the PDF with the mail is comparing one arithmetic with itself rather than
// two.
//
// Nothing here reads a file or formats money. A row states what one ticket did - `{account, ticket, symbol, status,
// closed_ms, net, r, r_before, r_reason}` - and a tally says what a set of them came to. Which tickets belong to a period
// is decided by the instant they closed, never by the day the review was built: a ticket that closed at 21:04 on Monday
// belongs to Monday, however late the record was read.
//
// A tally refuses to become a total over part of a set. Where one closed ticket in it states no money, or no R, the sum
// is null with the ticket named, and the page prints Unavailable rather than a figure that quietly leaves a trade out.
// That rule is what makes the per-instrument rows add up to the period's own figures: both are null together, or both
// are whole.
const PERIOD_ORDER = ["daily", "wtd", "mtd", "roll30"];
const PERIOD_LABEL = { daily: "Daily", wtd: "WTD", mtd: "MTD", roll30: "Rolling 30 days" };
const DAY_MS = 24 * 60 * 60 * 1000;

function round(value, digits = 2) {
  const number = statedNumber(value);
  if (number === null) return null;
  const factor = Math.pow(10, digits);
  return Math.round(number * factor) / factor;
}

// A number a record states, or null. `null`, an absent key and a blank string are the record saying nothing; they are
// not a zero, and reading them as one would count a trade with no money on it as a breakeven.
function statedNumber(value) {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

// A day a whole number of days away, on the calendar rather than on the clock: the string is the report's own unit, and
// a UTC noon is far enough from either midnight to survive any offset.
function shiftDay(day, delta) {
  const ms = Date.parse(`${String(day)}T12:00:00Z`);
  if (!Number.isFinite(ms)) return String(day);
  return new Date(ms + delta * DAY_MS).toISOString().slice(0, 10);
}

// Monday's week. A review of Friday 4 December reads the week that began on Monday 30 November, so its window opens at
// the 21:00 close of Sunday 29 November - the instant the previous Sunday's review ended.
function weekStartOf(day) {
  const ms = Date.parse(`${String(day)}T12:00:00Z`);
  if (!Number.isFinite(ms)) return String(day);
  const weekday = new Date(ms).getUTCDay(); // Sunday is 0
  return shiftDay(day, -((weekday + 6) % 7));
}

// The calendar month to date: from the 21:00 close of the last day of the previous month.
function monthStartOf(day) {
  return `${String(day).slice(0, 7)}-01`;
}

// The rolling window's own span: the day whose 21:00 close opened the thirty reporting days this review ends. Thirty days
// ending at the review day's close is thirty-one day names, the review day included, so the opening close is that of the
// thirtieth day back - `shiftDay(day, -30)` in days, and `shiftDay(day, -29)` in the span `periodWindows` takes, because a
// span opens at the close of the day before it.
function rollingStartOf(day) {
  return shiftDay(day, -29);
}

// The four windows, as instants. Each is a run of whole days ending at the review day's own 21:00 cutoff, and each
// start is placed on the London clock through the caller's own conversion, so a period that spans a clock change is 23
// or 25 hours and the report says so rather than smoothing over it.
//
// `daily` is the review day's window exactly as `reviewWindow` states it: one period is not a second opinion about the
// night's boundaries, it is the night's boundaries.
//
// `roll30` is thirty consecutive reporting days to that same cutoff - 720 hours, or 721 where the clocks went back inside
// it. It is the sample a trader reads a month-long result from, and it is a different window from the calendar month to
// date: on 5 December the rolling figure opens on 5 November and the month's on 30 November.
function periodWindows({ day, londonInstant, cutoffHour = 21 }) {
  const startOf = span => {
    const ms = Number(londonInstant(shiftDay(span, -1), cutoffHour));
    if (!Number.isFinite(ms)) throw new Error(`the window ending ${span} could not be placed on the London clock`);
    return ms;
  };
  const build = (key, span) => {
    const from = startOf(span);
    // Every period ends where the review day ends: the week, the month and the rolling thirty days are read to the same
    // cutoff the night was.
    const to = Number(londonInstant(String(day), cutoffHour));
    if (!Number.isFinite(to)) throw new Error(`the ${day} cutoff could not be placed on the London clock`);
    return {
      key,
      label: PERIOD_LABEL[key],
      day: String(day),
      from_day: shiftDay(span, -1),
      // The period runs to the review day, whatever day it opened on - so the week's prose reads "from Sunday 29
      // November to Friday 4 December" rather than stopping a day after it started.
      to_day: String(day),
      from_ms: from,
      to_ms: to,
      from_utc: new Date(from).toISOString(),
      to_utc: new Date(to).toISOString(),
      hours: round((to - from) / 3600000, 2)
    };
  };
  return [
    build("daily", String(day)),
    build("wtd", weekStartOf(day)),
    build("mtd", monthStartOf(day)),
    build("roll30", rollingStartOf(day))
  ];
}

// A closed row is in a period by the instant it closed. An open row is not in a period at all: a position open at the
// cutoff is a fact about one instant, and this build holds only the latest snapshot - so it is counted in the day (the
// window the snapshot speaks for) and either not stated or stated as not stated in the week, the month and the rolling
// thirty days.
function inPeriod(row, period) {
  if (!period) return true;
  const ms = Number(row && row.closed_ms);
  return Number.isFinite(ms) && ms >= Number(period.from_ms) && ms < Number(period.to_ms);
}

function openRows(rows) {
  return (Array.isArray(rows) ? rows : []).filter(row => row && row.status === "open");
}

// A row's own R, at the precision it was calculated to and not the two places its page prints.
//
// A row states its R twice: `r` is the figure a page prints, rounded to two places, and `r_exact` is the quotient the
// ticket's money was divided by its risk to get, unrounded. The totals are summed from `r_exact` where a row carries it,
// so a period's figure is the arithmetic added at full precision and rounded once, rather than a sum of already-rounded
// figures that carries each row's rounding into the total. A row that states only `r` (a caller's own fixture, a row
// written before this field existed) is summed at the precision it has, which is the same rule with one rounding fewer.
function exactOf(row, key) {
  const exact = statedNumber(row && row[`${key}_exact`]);
  if (exact !== null) return exact;
  return statedNumber(row && row[key]);
}

// A set of closed rows summed at the precision they were calculated to, or null where any one of them states nothing.
function sumOf(rows, key) {
  const values = rows.map(row => exactOf(row, key));
  if (!values.length || values.some(value => value === null)) return null;
  return values.reduce((total, value) => total + value, 0);
}

// What a set of rows came to: how many closed, how many went each way, what they made, and what they summed to in R.
//
// `net` and `r` are null unless every closed row in the set states one, and the rows that keep them from being whole are
// listed: a total that silently covers part of a set is the one figure a reader would take from a table and be wrong
// about. A set with no closed row is a stated zero for money and R, an unavailable rate, and no open count unless it was
// asked for - nothing closed, so nothing went either way.
function tallyRows(rows, { period = null, withOpen = false } = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const closed = list.filter(row => row && row.status !== "open" && inPeriod(row, period));
  const open = withOpen ? openRows(list) : [];
  const money = closed.map(row => round(statedNumber(row.net), 2));
  const stated = money.filter(value => value !== null);
  const wins = stated.filter(value => value > 0).length;
  const losses = stated.filter(value => value < 0).length;
  const breakevens = stated.filter(value => value === 0).length;
  const netExact = stated.length === closed.length ? closed.reduce((total, row) => total + Number(row.net), 0) : null;
  const net = closed.length && stated.length === closed.length ? round(netExact, 2) : 0;
  const rated = closed.filter(row => exactOf(row, "r") !== null);
  const missing = closed.filter(row => exactOf(row, "r") === null);
  const rExact = closed.length && rated.length === closed.length ? sumOf(closed, "r") : null;
  const r = closed.length && rated.length === closed.length ? round(rExact, 2) : 0;
  // The same set, counted before the venue's charges: the secondary figure each model's page prints beside its net R, so a
  // reader can see what the costs took without a second page. It follows the same whole-set rule as `r` - a period whose
  // rows do not all state one states nothing - and it is null rather than zero where it is not stated, because a cost of
  // nothing and a cost this build cannot read are not the same fact.
  const ratedBefore = closed.filter(row => exactOf(row, "r_before") !== null);
  const rBeforeExact = closed.length && ratedBefore.length === closed.length ? sumOf(closed, "r_before") : null;
  const beforeRows = closed.filter(row => exactOf(row, "r_before") !== null);
  const contribution = selected => selected.reduce((total, row) => total + exactOf(row, "r_before"), 0);
  const positiveExact = rBeforeExact === null ? null : contribution(beforeRows.filter(row => exactOf(row, "r_before") > 0));
  const negativeExact = rBeforeExact === null ? null : contribution(beforeRows.filter(row => exactOf(row, "r_before") < 0));
  // The charges, each position's own: its signed costs divided by its own original risk, summed at full precision. A row
  // states that figure itself (`costs_r_exact`); a row written before the field existed falls back to the difference
  // between its two quotients, which is the same number by construction - net over risk less gross over risk is
  // (net - gross) over risk. Never a remainder worked out to make rounded columns add: the column is the record's own
  // charges, so it can be checked against the venue's statement, and the printed columns may land a hundredth away from
  // the printed total - which the page says once, in one line, rather than absorbing into this figure.
  const costOfRow = row => {
    const direct = exactOf(row, "costs_r");
    if (direct !== null) return direct;
    const after = exactOf(row, "r");
    const before = exactOf(row, "r_before");
    return after !== null && before !== null ? after - before : null;
  };
  const costParts = closed.map(costOfRow);
  const costExact = rBeforeExact === null || rExact === null || costParts.some(value => value === null)
    ? null
    : costParts.reduce((total, value) => total + value, 0);
  const netWhole = stated.length === closed.length;
  const rWhole = rated.length === closed.length;
  const decided = closed.length > 0 && netWhole;
  const value = decided ? round(wins / closed.length, 4) : null;
  return {
    period: period ? period.key : null,
    closed: closed.length,
    // Null where this build cannot state it: an open count is the cutoff's, and only the day has a cutoff of its own.
    open: withOpen ? open.length : null,
    wins,
    losses,
    breakevens,
    unstated: closed.length - stated.length,
    net: netWhole ? net : null,
    net_exact: netExact,
    r: rWhole ? r : null,
    r_exact: rExact,
    r_before: rBeforeExact === null ? null : round(rBeforeExact, 2),
    r_before_exact: rBeforeExact,
    // The split a model's page reconciles its Net R with: the winners' R, the losers' R with its minus sign, and what the
    // charges took. Each part is computed from the same exact values as the total and rounded once for printing, so at
    // full precision the three add to the period's own Net R; the printed columns can land a hundredth away from the
    // printed total, and the page says so in one line. `r_split` names what is missing when the split cannot be stated.
    r_positive: positiveExact === null ? null : round(positiveExact, 2),
    r_negative: negativeExact === null ? null : round(negativeExact, 2),
    r_cost: costExact === null ? null : round(costExact, 2),
    r_positive_exact: positiveExact,
    r_negative_exact: negativeExact,
    r_cost_exact: costExact,
    r_split: closed.length === 0
      ? null
      : rBeforeExact === null || rExact === null || costExact === null
        ? "one or more closed tickets states no gross result or no cost, so the split cannot be stated"
        : null,
    r_count: rated.length,
    r_missing: missing.map(row => ({
      ticket: row.ticket === undefined || row.ticket === null ? null : String(row.ticket),
      reason: row.r_reason || "no R is stated for this ticket"
    })),
    win_rate: {
      stated: decided,
      wins,
      losses,
      breakevens,
      closed: closed.length,
      value,
      text: decided ? `${Math.round(value * 100)}% (${wins}/${closed.length})` : "Unavailable"
    },
    complete: { net: netWhole, r: rWhole }
  };
}

// The same rows grouped the way the report reads them - one group per traded instrument, in the report's own order.
// `keyOf`, `labelOf` and `orderOf` are the report's own instrument vocabulary, passed in rather than re-implemented,
// so an instrument row can never name a different instrument than the trade pages beneath it.
function groupRows(rows, { period = null, withOpen = false, keyOf = null, labelOf = null, orderOf = null } = {}) {
  const list = (Array.isArray(rows) ? rows : []).filter(row => row && (row.status === "open" ? withOpen : inPeriod(row, period)));
  const groups = new Map();
  for (const row of list) {
    const key = String(keyOf ? keyOf(row.symbol) : row.symbol === null || row.symbol === undefined ? "" : row.symbol);
    if (!groups.has(key)) {
      groups.set(key, { key, label: String(labelOf ? labelOf(row.symbol) : row.symbol || "\u2014"), rows: [] });
    }
    groups.get(key).rows.push(row);
  }
  const rank = symbol => (orderOf ? Number(orderOf(symbol)) : 0);
  return [...groups.values()]
    .map(group => ({ ...group, order: Math.min(...group.rows.map(row => rank(row.symbol))) }))
    .sort((a, b) => (a.order - b.order) || a.label.localeCompare(b.label));
}

// One row per instrument, each carrying its own tally: the table the cover prints under the period rows.
function instrumentTallies(rows, { period = null, withOpen = false, keys = {} } = {}) {
  return groupRows(rows, { period, withOpen, keyOf: keys.keyOf, labelOf: keys.labelOf, orderOf: keys.orderOf })
    .map(group => ({
      key: group.key,
      label: group.label,
      tickets: group.rows.length,
      tally: tallyRows(group.rows, { period, withOpen })
    }));
}

// Whether a period is stated for an account at all, and if not, why.
//
// The day is always stated: it is the window this build was taken for. The week, the month and the rolling thirty days are
// only stated where the account's own snapshot reaches back to the period's start - an account whose record begins on 1
// December cannot say what its month to date was, and printing the trades it happens to hold as the month's total would be
// a figure about a shorter period wearing the month's name. The rolling window is the one that falls short most often: on 5
// December it opens on 5 November, and a record that reaches back only three weeks states the week and the month and not
// the thirty days.
//
// The kinds are not the same thing and the page says so differently. `short` is an account that published a record the
// period is longer than, and it makes a total Unavailable: adding what it holds would undercount the month. `absent` is
// an account that published nothing at all, and its money is simply not in a table that never had it - the review names
// the empty card, and the other cards' totals stay whole. `noted` is a caller saying in its own words that a period does
// not apply to that account.
//
// A `noted` account is `excluded` when the caller says the account is not in the period at all, and its rows then do not
// enter the period's totals: a copy account whose document is read for one window's copies only, or a preview that holds
// a chosen few of the night's trades, is not a shorter record of the week - it is not a record of the week. Counting its
// rows into the week would put a day's trades inside a week's total, and the note beside the table says which account
// stands outside it. A `noted` account that is not excluded is treated as `short`, because a caller who states a limit
// in words without saying the account is out of the period is describing an undercount.
// `stated_by` is the same answer per figure, because the four figures do not rest on the same evidence and one of them
// going missing must not take the other three with it. A snapshot can hold every close, every timestamp and every amount
// of money over a window and still hold no record of the stop a position was accepted with: that is a gap in R, and the
// cash, the closed count and the win rate over those same closes are as verified as they were before. So a caller states
// an R-only limit (`exclude_r`) and the account stays in the period for everything else.
function statedBy({ cash, counts, r, open }) {
  return { cash, counts, r, open };
}

function coverageOf(account, period) {
  const note = account && account.period_notes ? account.period_notes[period.key] : null;
  if (note) {
    const limit = typeof note === "string" ? { text: note } : note || {};
    const text = typeof note === "string" ? note : limit.text;
    const reason = String(text || "this account states no such period");
    const all = limit.exclude === true;
    const cash = !(all || limit.exclude_cash === true);
    // R cannot be stated over a period whose cash is not: a subtotal of the multiple would be taken over a set this
    // account has already been left out of. Where the cash is in, the R is the caller's own separate decision.
    const r = cash && !(all || limit.exclude_r === true);
    return {
      stated: cash,
      kind: "noted",
      excluded: !cash,
      reason,
      from_utc: null,
      stated_by: statedBy({ cash, counts: cash, r, open: cash }),
      reason_by: { cash: cash ? null : reason, counts: cash ? null : reason, r: r ? null : String(limit.r_reason || reason), open: cash ? null : reason }
    };
  }
  if (!account || account.available === false) {
    const reason = "this account published no record for the review";
    return {
      stated: false,
      kind: "absent",
      excluded: false,
      reason,
      from_utc: null,
      stated_by: statedBy({ cash: false, counts: false, r: false, open: false }),
      reason_by: { cash: reason, counts: reason, r: reason, open: reason }
    };
  }
  const whole = { stated: true, kind: "stated", excluded: false, reason: null, from_utc: null, stated_by: statedBy({ cash: true, counts: true, r: true, open: true }), reason_by: { cash: null, counts: null, r: null, open: null } };
  if (period.key === "daily") return whole;
  const from = Number(account.history_from_ms);
  if (!Number.isFinite(from) || Number(period.from_ms) >= from) return whole;
  // Why the record does not reach the period's first instant. A bounded export is not an account that began trading: its
  // oldest close is the window's edge, and saying "the account's first trade was here" would turn a truncation into a fact
  // about the trader. `history_truncated` is the caller's own statement that the record is a window, and it changes the
  // sentence rather than the figure - either way the period is not stated, because either way the record is short.
  const oldest = Number(account.history_oldest_close_ms);
  const start = `${new Date(from).toISOString().slice(0, 10)}`;
  const reason = account.history_truncated === true
    ? `this account's snapshot holds a ${account.history_window_days ? `${account.history_window_days}-day ` : "bounded "}window that begins ${start}, after that period opened${Number.isFinite(oldest) ? ` (its oldest closed trade is ${new Date(oldest).toISOString().slice(0, 10)})` : ""}`
    : `the oldest closed trade this account's snapshot holds is ${start}, after that period opened`;
  return {
    stated: false,
    kind: "short",
    excluded: false,
    from_utc: new Date(from).toISOString(),
    reason,
    stated_by: statedBy({ cash: false, counts: false, r: false, open: false }),
    reason_by: { cash: reason, counts: reason, r: reason, open: reason }
  };
}

// The whole report's arithmetic, once: every period, over every account and over every instrument, and each account's
// own four periods for its own summary page.
//
// The overall figures are the accounts' rows added together, so nothing here can state a headline the cards do not. A
// period is stated only where every account on it can state its own; where one cannot, the period carries the reasons
// and the page says which account it is short of rather than printing a smaller total as if it were whole.
function periodBundle({ periods = [], accounts = [], keys = {} } = {}) {
  const list = (Array.isArray(accounts) ? accounts : []).map(account => ({
    id: String(account.id),
    name: account.name || String(account.id),
    currency: account.currency ? String(account.currency).toUpperCase() : null,
    available: account.available !== false,
    rows: Array.isArray(account.rows) ? account.rows : [],
    history_from_ms: statedNumber(account.history_from_ms),
    history_oldest_close_ms: statedNumber(account.history_oldest_close_ms),
    history_truncated: account.history_truncated === true,
    history_window_days: statedNumber(account.history_window_days),
    period_notes: account.period_notes || null
  }));
  const currencies = [...new Set(list.map(account => account.currency).filter(Boolean))];
  // One money for the whole table, or none: two currencies are never added, and an account that states none is never
  // quietly taken to be dollars.
  const currency = currencies.length === 1 && list.every(account => account.currency) ? currencies[0] : null;
  const withOpenFor = period => period.key === "daily";
  const perAccount = list.map(account => ({
    id: account.id,
    name: account.name,
    currency: account.currency,
    available: account.available,
    periods: periods.map(period => ({
      ...period,
      tally: tallyRows(account.rows, { period, withOpen: withOpenFor(period) }),
      instruments: instrumentTallies(account.rows, { period, withOpen: withOpenFor(period), keys }),
      coverage: coverageOf(account, period)
    }))
  }));
  const overall = periods.map(period => {
    const withOpen = withOpenFor(period);
    const coverage = list.map(account => ({ id: account.id, name: account.name, ...coverageOf(account, period) }));
    // Two different silences. An account that published nothing is a card this review names and a total it leaves
    // standing; an account whose record is shorter than the period would make the total an undercount, so the period
    // states no figure at all rather than a smaller one wearing the period's name.
    const short = coverage.filter(entry => entry.stated_by.cash === false && entry.kind !== "absent" && entry.excluded !== true);
    const absent = coverage.filter(entry => entry.kind === "absent");
    // An account the caller put outside the period contributes no row to it. Its rows are its own account's trades, and
    // counting them here would state a period over a set that is not the period - the note beside the table names it.
    const out = coverage.filter(entry => entry.excluded === true);
    const included = list.filter(account => !out.some(entry => entry.id === account.id));
    const rows = included.flatMap(account => account.rows);
    // Where every account on the review stands outside the period, there is no set left for the period to be stated over:
    // the rows that remain are nobody's, and a zero printed as the week would be a figure about an empty set wearing the
    // week's name. The accounts that were left out are the reason it is not stated, so they stand in `short` as well -
    // the entry a table prints when it says why it holds no figures.
    const allOut = list.length > 0 && out.length === list.length;
    const unstated = allOut ? out : short;
    const tally = tallyRows(rows, { period, withOpen });
    // R is its own coverage. An account can stand in the period for its money, its closed count and its win rate while
    // stating no multiple - a copy whose original stop is not evidenced is exactly that - and the answer is not to drop
    // the account's verified cash from the period. What is never done is printing the remaining accounts' R as the
    // period's: the figure is Unavailable, and `r_covered` states the subtotal, which accounts it covers and why the rest
    // is missing, so a reader can see the size of the sample without mistaking it for the whole.
    const rMissing = coverage.filter(entry => entry.excluded !== true && entry.stated_by.cash === true && entry.stated_by.r === false);
    // R can also be incomplete with no account excluded at all: one closed ticket inside a whole account states no
    // original risk, and a sum over the others would be a subtotal taken inside an account rather than between accounts.
    // Both are the same answer to a reader - the period states no R, and the note says what it could state - so both are
    // handled here rather than only the account-level case.
    const rIncomplete = tally.complete.r !== true;
    const needsRCoverage = rMissing.length > 0 || rIncomplete;
    const rTally = needsRCoverage ? tallyRows(included.filter(account => coverageOf(account, period).stated_by.r === true).flatMap(account => account.rows), { period, withOpen }) : null;
    if (needsRCoverage) {
      tally.r = null;
      tally.r_exact = null;
      tally.r_before = null;
      tally.r_before_exact = null;
      tally.r_positive = null;
      tally.r_negative = null;
      tally.r_cost = null;
      tally.r_positive_exact = null;
      tally.r_negative_exact = null;
      tally.r_cost_exact = null;
      tally.r_split = "R is not stated over every account in this period";
      tally.complete.r = false;
    }
    const rCoverage = {
      stated: !needsRCoverage,
      accounts: rMissing.map(entry => entry.name),
      // Which tickets inside the accounts that state R state none of it: the count the note prints when there is no
      // account-level exclusion, and zero where every ticket is rated.
      missing_tickets: needsRCoverage ? (tally.r_missing || []).length : 0,
      whole: needsRCoverage ? rTally.complete.r === true : true,
      reason: needsRCoverage
        ? ([...new Set(rMissing.map(entry => entry.reason_by.r).filter(Boolean))].join("; ")
          || `${(tally.r_missing || []).length} closed ticket${(tally.r_missing || []).length === 1 ? "" : "s"} in this period state${(tally.r_missing || []).length === 1 ? "s" : ""} no original risk${tally.r_missing && tally.r_missing.length ? ` (${tally.r_missing[0].reason})` : ""}`)
        : null,
      covered: needsRCoverage ? {
        accounts: included.filter(account => coverageOf(account, period).stated_by.r === true).map(account => account.name),
        closed: rTally.closed,
        rated: rTally.r_count,
        r: rTally.r,
        r_before: rTally.r_before,
        wins: rTally.wins,
        losses: rTally.losses,
        breakevens: rTally.breakevens,
        whole: rTally.complete.r === true
      } : null
    };
    if (rCoverage.covered) tally.r_covered = rCoverage.covered;
    return {
      ...period,
      tally,
      instruments: instrumentTallies(rows, { period, withOpen, keys }),
      coverage: {
        stated: unstated.length === 0,
        short: unstated,
        absent,
        out,
        unstated,
        stated_by: { cash: unstated.length === 0, counts: unstated.length === 0, r: unstated.length === 0 && rCoverage.stated, open: unstated.length === 0 },
        r: rCoverage
      },
      partial: unstated.length > 0
    };
  });
  return { currency, currencies, mixed_currencies: currencies.length > 1 ? currencies : null, periods: overall, accounts: perAccount };
}

// An instrument table is only worth printing if it adds up to the figures above it. This is that check, kept beside the
// arithmetic that has to satisfy it: the rows' closed counts, open counts, money and R against the period's own.
//
// The R is compared at full precision - each instrument's exact sum against the period's - because both are rounded once
// for printing, and comparing two rounded figures would report a rounding residue as a table that does not add up.
function reconciles(period) {
  const rows = Array.isArray(period && period.instruments) ? period.instruments : [];
  const tally = period && period.tally ? period.tally : { closed: 0, open: 0, net: 0, r: 0 };
  const whole = rows.every(row => row.tally.complete.net && row.tally.complete.r);
  const sum = key => rows.reduce((total, row) => total + Number(row.tally[key] === null ? Number.NaN : row.tally[key]), 0);
  const sumExact = key => (rows.some(row => row.tally[key] === null) ? Number.NaN : rows.reduce((total, row) => total + Number(row.tally[key]), 0));
  const diffs = [];
  const compare = (what, left, right) => {
    if (!Number.isFinite(left) || !Number.isFinite(right)) return;
    if (round(left, 2) !== round(right, 2)) diffs.push({ what, rows: round(left, 2), period: round(right, 2) });
  };
  compare("closed", sum("closed"), tally.closed);
  compare("net", sum("net"), tally.net);
  // The R first at full precision, then as printed: the printed check is the one a reader can make by eye, and where the
  // two disagree it is a rounding residue the page states rather than an arithmetic fault it hides.
  const exactRows = sumExact("r_exact");
  const exactPeriod = Number(tally.r_exact);
  if (Number.isFinite(exactRows) && Number.isFinite(exactPeriod) && Math.abs(exactRows - exactPeriod) > 1e-9) {
    diffs.push({ what: "r", rows: round(exactRows, 2), period: round(exactPeriod, 2) });
  }
  if (tally.open !== null && tally.open !== undefined) compare("open", sum("open"), tally.open);
  const counts = rows.reduce((total, row) => total + row.tally.closed, 0);
  return {
    ok: whole && diffs.length === 0 && counts === Number(tally.closed),
    whole,
    diffs,
    rows: rows.length,
    tally: { closed: tally.closed, open: tally.open === undefined ? null : tally.open, net: tally.net, r: tally.r }
  };
}

module.exports = {
  PERIOD_ORDER,
  PERIOD_LABEL,
  round,
  shiftDay,
  weekStartOf,
  monthStartOf,
  rollingStartOf,
  periodWindows,
  inPeriod,
  tallyRows,
  groupRows,
  instrumentTallies,
  coverageOf,
  periodBundle,
  reconciles
};
