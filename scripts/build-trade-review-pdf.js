// The daily trade review: one annotated page per trade across every FTMO lane, for the 24 hours that end at 21:00
// Europe/London, assembled into a PDF and - when the mail route is configured - emailed at that cutoff.
//
// What it is: a reader for each account's own record, not a second opinion on it. A trade is taken from a lane's
// `closed_trades` when it was opened or closed inside the window, or from the positions still open at the cutoff.
// Its M5 candles come from the same published snapshot and the level it was triggered on from the marked ladder.
//
// The three-leg sequence the owner ruled on (2026-12-01: "the full M5 leave-and-reclaim sequence must be complete
// before entry, but its dip need not start after the previous exit") is read twice, because the two readings are
// different statements and the 2026-11-30 review showed a trade passing one and failing the other:
//
//   before the fill      - the sequence complete at the instant the account filled, which is what the lane's gate
//                          reads when it decides a ticket may go back;
//   before the placement - the sequence complete at the instant the limit was placed, which is the order resting
//                          in the market ahead of the evidence it was supposed to wait for.
//
// Both are read with the module's own `reclaimSequence`, the function the lane's gate calls, so a page cannot state
// a verdict the loop would not.
//
// Coverage: every lane in the lanes file is named on the cover. A lane with no snapshot, no M5 candles or no trader
// state on this host is stated as unavailable with the reason - it is never quietly left out - and realised money is
// kept apart from the floating profit of positions that had not closed at the cutoff.
//
// What it is not: proof that a trade was live, causal, or an edge. The charts are the snapshot's bars, the fills are
// the account's record, and nothing here reads the terminal, places an order or asks the broker anything.
//
// How a page reads: each trade page leads with what it was (instrument and direction, in words and in a symbol), what
// it made or whether it was still open, then two columns - the chart on the left with the three numbered legs, the
// stop's own path as a step line, the fill and the exit marked; the facts on the right, one compact block each for the
// entry, the two sequence checks, the stop history, the exit and the result. The chart draws fifty completed candles
// before the fill, the whole trade however long it ran, and up to fifty after the exit, never past 21:00 London; a long
// trade is split across panels rather than squeezed into one. A verified later re-entry is one small R on the original
// trade's chart and nothing more - its own page carries its own record. Filenames and the long form of every caveat
// live in the case JSON beside the PDF, not in the page.
//
// Usage:
//   node scripts/build-trade-review-pdf.js                      the 24 hours to 21:00 London today, every lane
//   node scripts/build-trade-review-pdf.js --date 2026-12-02    the window ending 21:00 London that day
//   node scripts/build-trade-review-pdf.js --send               build it and email it
//   node scripts/build-trade-review-pdf.js --send --dry-run     build it, and open the mail route as far as it goes
//                                                              without delivering a message
//   node scripts/build-trade-review-pdf.js --date 2026-12-04 --name trade-review-2026-12-04-revised --revised
//                                                              a revised presentation of a day already delivered
//
// Exit codes: 0 the review was built (and sent, if asked), 1 it could not be built or sent, 2 the command line was
// wrong. A window with no trade is a review of nothing rather than a failure: the PDF still states the window, every
// lane and what each account did or did not publish.
const fs = require("node:fs");
const path = require("node:path");

const strategy = require("../lib/l2l_strategy.js");
const mail = require("../lib/smtp_client.js");
const n8nMail = require("../lib/n8n_mail_client.js");

const REPO_ROOT = path.resolve(__dirname, "..");
const REVIEW_TIMEZONE = "Europe/London";
// The cutoff the window ends at, in the review's own timezone. Fixed at 21:00 rather than "yesterday": the window is
// the 24 hours before the moment the owner reads it, not a calendar day that changes length twice a year.
const CUTOFF_HOUR = 21;
// The lane a single-lane run is written for when nothing else is named: magic 20261004 is lane 1's own.
const DEFAULT_MAGIC = 20261004;
const DEFAULT_OUT = path.join(REPO_ROOT, ".local", "tmp", "trade-review", "daily");
const DEFAULT_FEED = path.join(REPO_ROOT, "data", "live-trading.json");
const DEFAULT_LEVELS = path.join(REPO_ROOT, "data", "l2l-levels.json");
const DEFAULT_LANES = path.join(REPO_ROOT, "config", "live-trading-lanes.json");
const BAR_MS = 5 * 60 * 1000;

const USAGE = [
  "node scripts/build-trade-review-pdf.js [options]",
  "",
  "  --date <YYYY-MM-DD>   the day whose 21:00 Europe/London cutoff ends the window (default: today there)",
  "  --lanes <path>        the lanes file (default config/live-trading-lanes.json). Every lane in it is reported",
  "  --lane-root <dir>     where the lanes' published snapshots are resolved from (default: the lanes file's parent)",
  "  --copier <path>       the cTrader relay's own document, for the account a lane is mirrored into (default:",
  "                        <lane-root>/data/live-ctrader-copier.json when a lane root is named). Each page on the",
  "                        lane the relay copies then states the destination position its ticket became",
  "  --levels <path>       the marked L2L ladder (default data/l2l-levels.json)",
  "  --state <path>        a trader state file, for placement instants and stop moves. Repeat it as <lane>=<path> to",
  "                        name one per lane; a bare path belongs to the lane whose root is this checkout ('.')",
  "  --feed <path>         one lane's published snapshot, for a single-lane run outside the lanes file",
  "  --magic <n>           that lane's magic (default 20261004)",
  "  --lane <id>           that lane's id, for the page's label (default ftmo-1)",
  "  --out <dir>           where the PDF, HTML and case JSON are written (default .local/tmp/trade-review/daily)",
  "  --name <stem>         the three files' stem (default trade-review-<day>); a revised presentation names its own",
  "  --send                email the PDF: through the n8n workflow when TRADE_REVIEW_N8N_WEBHOOK is set, otherwise",
  "                        through the relay described by the TRADE_REVIEW_SMTP_* variables",
  "  --subject <text>      the mail subject, used exactly as given (default: the day's own summary line, tagged with",
  "                        the send key). A revised presentation states its own subject",
  "  --revised             mark this build a revised presentation of a day already delivered: the case JSON carries a",
  "                        revision block, the cover says so, and the mail opens with one sentence saying what changed",
  "  --dry-run             with --send, assemble and name everything and deliver nothing",
  "  --mail-key <key>      the duplicate-protection slot to send under (default: the review day). A hand-run test",
  "                        passes its own key so it does not consume the day's slot; the scheduled wrapper never does",
  "  --missed-days <list>  comma-separated days whose review was never delivered, stated on the cover",
  "  --help                this text",
  "",
  "The window is the 24 hours from 21:00 London the day before to 21:00 London on the review day. A trade is on the",
  "review when it was opened or closed inside that window, or was still open at the cutoff. The review is built from",
  "what is published: each lane's closed trades and open positions, the snapshot's M5 candles and the marked ladder.",
  "A lane that is mirrored into the cTrader account also carries the copy of each ticket, paired by the source ticket",
  "the copier itself wrote down; the copies' money is that account's and is never added to a lane's total.",
  "It sends nothing to the terminal and places no order."
].join("\n");

class UsageError extends Error {}

function parseArgs(argv = []) {
  const options = {
    date: null,
    feed: null,
    levels: DEFAULT_LEVELS,
    lanes: DEFAULT_LANES,
    laneRoot: null,
    copier: null,
    state: [],
    magic: DEFAULT_MAGIC,
    lane: "ftmo-1",
    out: DEFAULT_OUT,
    name: null,
    send: false,
    dryRun: false,
    subject: null,
    revised: false,
    mailKey: null,
    missedDays: [],
    help: false
  };
  const take = (token, next) => {
    const value = next();
    if (value === undefined || String(value).startsWith("--")) throw new UsageError(`${token} needs a value.`);
    return String(value);
  };
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    const next = () => argv[++index];
    switch (token) {
      case "--help":
      case "-h":
        options.help = true;
        break;
      case "--date":
        options.date = take(token, next);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(options.date)) throw new UsageError(`--date ${options.date} is not a YYYY-MM-DD day.`);
        break;
      case "--feed":
        options.feed = path.resolve(REPO_ROOT, take(token, next));
        break;
      case "--levels":
        options.levels = path.resolve(REPO_ROOT, take(token, next));
        break;
      case "--state":
        options.state.push(take(token, next));
        break;
      case "--lanes":
        options.lanes = path.resolve(REPO_ROOT, take(token, next));
        break;
      case "--lane-root":
        options.laneRoot = path.resolve(REPO_ROOT, take(token, next));
        break;
      case "--copier":
        options.copier = path.resolve(REPO_ROOT, take(token, next));
        break;
      case "--magic": {
        const raw = take(token, next);
        const magic = Number(raw);
        if (!Number.isInteger(magic) || magic <= 0) throw new UsageError(`--magic ${raw} is not a magic number.`);
        options.magic = magic;
        break;
      }
      case "--lane":
        options.lane = take(token, next);
        break;
      case "--out":
        options.out = path.resolve(REPO_ROOT, take(token, next));
        break;
      case "--name": {
        const stem = take(token, next);
        if (!/^[A-Za-z0-9._-]+$/.test(stem)) throw new UsageError(`--name ${stem} is not a file stem (letters, digits, dot, dash and underscore).`);
        options.name = stem;
        break;
      }
      case "--subject":
        options.subject = take(token, next);
        break;
      case "--revised":
        options.revised = true;
        break;
      case "--send":
        options.send = true;
        break;
      case "--dry-run":
        options.dryRun = true;
        break;
      case "--mail-key":
        options.mailKey = take(token, next);
        break;
      case "--missed-days":
        options.missedDays = take(token, next)
          .split(",")
          .map(entry => entry.trim())
          .filter(entry => /^\d{4}-\d{2}-\d{2}$/.test(entry));
        break;
      default:
        throw new UsageError(`Unknown option ${token}. Run with --help.`);
    }
  }
  if (options.dryRun && !options.send) throw new UsageError("--dry-run describes a send, so it needs --send: pass both.");
  return options;
}

function readJson(filePath, what) {
  try {
    return JSON.parse(String(fs.readFileSync(filePath, "utf8")).replace(/^\uFEFF/, ""));
  } catch (error) {
    throw new Error(`${what} could not be read from ${filePath}: ${error.message}`);
  }
}

// A calendar day in the review's own timezone, which is the clock the owner reads: a trade that closed at 23:30 UTC
// in summer belongs to the day it closed on in London, not the one it closed on in UTC.
const DAY_FORMAT = new Intl.DateTimeFormat("en-CA", {
  timeZone: REVIEW_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit"
});

function reviewDay(instantMs) {
  const at = Number(instantMs);
  if (!Number.isFinite(at)) return null;
  const parts = {};
  DAY_FORMAT.formatToParts(new Date(at)).forEach(part => {
    if (part.type !== "literal") parts[part.type] = part.value;
  });
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function addDays(day, delta) {
  const [year, month, date] = String(day).split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date + Number(delta))).toISOString().slice(0, 10);
}

// The London clock's own offset at an instant, measured rather than assumed: 0 in winter, one hour in summer, and the
// two days a year the clocks move are read from the same formatter that decides which day a close belongs to. The
// millisecond part of the instant is not on the wall clock, so it is removed before the difference is taken.
const CLOCK_FORMAT = new Intl.DateTimeFormat("en-GB", {
  timeZone: REVIEW_TIMEZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit"
});

function londonOffsetMs(instantMs) {
  const whole = Number(instantMs) - (Number(instantMs) % 1000);
  const parts = {};
  CLOCK_FORMAT.formatToParts(new Date(whole)).forEach(part => {
    if (part.type !== "literal") parts[part.type] = part.value;
  });
  const wall = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
  return wall - whole;
}

// The instant at which the London clock reads `day` at the cutoff hour. A wall time is converted by taking the offset
// at a first guess and then again at the instant that guess lands on, which settles on the right side of a clock change
// without a table: 21:00 London is 21:00Z in winter and 20:00Z in summer.
function londonInstant(day, hour = CUTOFF_HOUR, minute = 0) {
  const [year, month, date] = String(day).split("-").map(Number);
  const guess = Date.UTC(year, month - 1, date, hour, minute, 0);
  let instant = guess - londonOffsetMs(guess);
  const settled = guess - londonOffsetMs(instant);
  if (settled !== instant) instant = settled;
  return instant;
}

// The reporting window: the 24 hours that end at the fixed 21:00 London cutoff on the review day. It is stated as
// instants as well as words, because the cover has to say exactly what was covered - and a window that crosses a clock
// change is 23 or 25 hours rather than 24, which the cover says rather than smoothing over.
function reviewWindow(day) {
  const to = londonInstant(day, CUTOFF_HOUR, 0);
  const from = londonInstant(addDays(day, -1), CUTOFF_HOUR, 0);
  return {
    day,
    from_ms: from,
    to_ms: to,
    from_utc: new Date(from).toISOString(),
    to_utc: new Date(to).toISOString(),
    from_london: `${addDays(day, -1)} ${String(CUTOFF_HOUR).padStart(2, "0")}:00`,
    to_london: `${day} ${String(CUTOFF_HOUR).padStart(2, "0")}:00`,
    hours: Math.round(((to - from) / 3600000) * 100) / 100
  };
}



// --- reading the artifacts --------------------------------------------------------------------------------------

function laneRecord(lanesDoc, id) {
  const row = (Array.isArray(lanesDoc?.lanes) ? lanesDoc.lanes : []).find(entry => entry && entry.id === id) || null;
  return row || {};
}

function instrumentFor(feed, symbol) {
  const rows = Array.isArray(feed?.instruments) ? feed.instruments : [];
  return rows.find(row => row && row.symbol === symbol) || null;
}

// The trade's own line. The feed's closed row carries the two prices it was placed with but not the level it was
// triggered on, so the level is the marked line the fill sits nearest - and only if the fill is nearer that line
// than any other, which is the same "closer to one price than the other" reading the stop and the target get. A
// fill that sits between two lines equally has no level, and the page says so rather than picking one.
function nearestMarkedLine(levelsDoc, symbol, price, point = null) {
  const rows = Array.isArray(levelsDoc?.instruments) ? levelsDoc.instruments : [];
  const instrument = rows.find(row => row && row.symbol === symbol) || null;
  const prices = (Array.isArray(instrument?.levels) ? instrument.levels : [])
    .map(row => Number(row?.price))
    .filter(value => Number.isFinite(value) && value > 0)
    .sort((a, b) => a - b);
  if (!prices.length || !Number.isFinite(Number(price))) return { level: null, spacing: null, marked: prices.length, reason: "no marked line is published for this pair" };
  const gaps = prices.slice(1).map((value, index) => value - prices[index]).filter(value => value > 0);
  const spacing = gaps.length ? gaps.sort((a, b) => a - b)[Math.floor(gaps.length / 2)] : null;
  let best = null;
  for (const value of prices) {
    const distance = Math.abs(Number(price) - value);
    if (best === null || distance < best.distance) best = { price: value, distance };
  }
  const pointSize = Number(point) > 0 ? Number(point) : null;
  const limit = spacing === null ? null : spacing / 2;
  if (limit === null) {
    // A ladder with one mark, or with no measurable step, cannot state where its step is: the trade is only tied to
    // the line when the fill sits on it to within a few grid points.
    const tolerance = pointSize === null ? 0 : pointSize * 5;
    return best.distance <= tolerance
      ? { level: best.price, spacing, marked: prices.length, distance: best.distance, next_gap: null, provisional: true }
      : { level: null, spacing: null, marked: prices.length, nearest: best.price, distance: best.distance, reason: `the marked ladder states no step, so a fill ${round(best.distance)} from its only line cannot be tied to it` };
  }
  if (best.distance > limit) {
    return {
      level: null,
      spacing,
      marked: prices.length,
      nearest: best.price,
      distance: best.distance,
      reason: `the fill sits ${round(best.distance)} from the nearest marked line ${round(best.price)}, past half a step (${round(limit)}) of this ladder`
    };
  }
  // A line only states which level a trade was triggered on if it can be told apart from the line beside it. The
  // test is the gap to the *second* nearest mark, not the ladder's median step: gold's nearest neighbour is 71.48
  // away and a fill 0.43 from the line is that line's, while an FX half grid puts a midpoint the same few points
  // apart as the instrument's own grid, so a fill there could be at either mark and the reading is stated as
  // provisional rather than presented as a verdict about one level.
  const others = prices.map(value => Math.abs(Number(price) - value)).filter(distance => distance >= best.distance).sort((a, b) => a - b);
  const nextGap = others.length > 1 ? others[1] : null;
  const provisional = nextGap === null || pointSize === null ? true : nextGap / pointSize < 20;
  return { level: best.price, spacing, marked: prices.length, distance: best.distance, next_gap: nextGap, provisional };
}

function round(value, digits = 2) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  const scale = 10 ** digits;
  return Math.round(number * scale) / scale;
}

// The bars a page draws: fifty completed candles before the fill, every candle the trade lived through, and up to fifty
// after the exit. The trade itself is never cut short - a page that drew only a lead-in and a lead-out could not show
// what happened in the middle of a long position.
//
// The series is also cut at the cutoff. A catch-up run reads a snapshot written after 21:00, and those candles belong
// to the next review day: drawing them would put trading the window excludes inside the window's own chart.
//
// What the series actually holds is counted as well as drawn. A snapshot can begin an hour before the fill, and it can
// end before fifty candles after the exit have finished; both are stated on the page rather than padded with candles
// that were never published.
const BARS_BEFORE_FILL = 50;
const BARS_AFTER_EXIT = 50;

function windowBars(bars, { fillMs, exitMs, capMs = null }) {
  const rows = (Array.isArray(bars) ? bars : []).filter(row => Number.isFinite(Date.parse(row?.time_utc || "")));
  const cap = Number.isFinite(capMs) ? capMs : null;
  const sorted = rows
    .slice()
    .sort((a, b) => Date.parse(a.time_utc) - Date.parse(b.time_utc))
    // A bar is in the window when it opens before the cutoff: the bar that opens at 20:55 is the last one the window
    // holds, and the one that opens at 21:00 belongs to the next day.
    .filter(row => cap === null || Date.parse(row.time_utc) < cap);
  const fillIndex = sorted.findIndex(row => Date.parse(row.time_utc) <= fillMs && Date.parse(row.time_utc) + BAR_MS > fillMs);
  const exitIndex = sorted.findIndex(row => Date.parse(row.time_utc) <= exitMs && Date.parse(row.time_utc) + BAR_MS > exitMs);
  const complete = row => Date.parse(row.time_utc) + BAR_MS <= fillMs;
  const start = Math.max(0, (fillIndex === -1 ? sorted.length - 1 : fillIndex) - BARS_BEFORE_FILL);
  const end = Math.min(sorted.length, (exitIndex === -1 ? sorted.length - 1 : exitIndex) + 1 + BARS_AFTER_EXIT);
  const drawn = sorted.slice(start, end);
  // The published candles on each side of the trade, counted before anything is dropped: how many completed candles the
  // series holds before the fill, and how many it holds after the exit and before the cutoff.
  const availableBefore = sorted.filter(complete).length;
  const availableAfter = Number.isFinite(exitMs) ? sorted.filter(row => Date.parse(row.time_utc) > exitMs).length : 0;
  const drawnBefore = drawn.filter(complete).length;
  const drawnAfter = Number.isFinite(exitMs) ? drawn.filter(row => Date.parse(row.time_utc) > exitMs).length : 0;
  const cappedByCutoff = sorted.length < rows.length && end >= sorted.length;
  return {
    rows: drawn,
    bars: sorted,
    fillIndex,
    exitIndex,
    // Whether the cutoff, rather than the exit's fifty candles, is what ended this chart. A trade that left at 04:43 is
    // drawn to 08:50 and has nothing to do with 21:00; a position still live at the cutoff is drawn up to it, and only
    // then does the chart state where the window ended.
    capped: sorted.length < rows.length,
    cut_at_cutoff: cappedByCutoff,
    cap_ms: cap,
    // The coverage the page states: requested, drawn, and what the series actually held on each side.
    requested_before: BARS_BEFORE_FILL,
    requested_after: BARS_AFTER_EXIT,
    before_fill: drawnBefore,
    after_exit: drawnAfter,
    available_before: availableBefore,
    available_after: availableAfter,
    // A side is short when the series itself runs out, not when the cutoff stops the drawing: those are different
    // statements and the page makes only the one that is true.
    missing_before: Math.max(0, BARS_BEFORE_FILL - Math.min(availableBefore, BARS_BEFORE_FILL)),
    missing_after: cappedByCutoff ? 0 : Math.max(0, BARS_AFTER_EXIT - Math.min(availableAfter, BARS_AFTER_EXIT)),
    // A fill before the series begins has no lead-in at all, which is worth stating plainly.
    fill_bar_published: fillIndex !== -1,
    exit_bar_published: Number.isFinite(exitMs) ? exitIndex !== -1 : null
  };
}

// Whether a closed trade left at one of the two prices it was placed with. Being *nearer* the stop than the target is
// not the same statement: the 27 November gold trade left at 3 661.15, which is nearer its 3 625.85 stop than the
// 3 711.63 target and 35.30 away from it - a move its record does not explain, and calling that "stopped out" would
// put a trail into the page that no row supports. So an exit is at a placed price only within a stated tolerance,
// and anything else is stated as leaving away from both.
function exitEnding(trade, point, digits = 2) {
  const exit = Number(trade?.price_close);
  const target = Number(trade?.take_profit);
  const stop = Number(trade?.stop_loss);
  const grid = Number.isFinite(Number(point)) && Number(point) > 0 ? Number(point) : null;
  // Prices at the instrument's own digits: two on gold, five on an FX pair. A sentence that says the exit is "0 points
  // from the stop 1.09" has rounded away the very difference it is describing.
  const price = value => fmt(value, digits);
  if (!Number.isFinite(exit)) return { ending: null, basis: "the account's record carries no exit price" };
  if (!Number.isFinite(target) && !Number.isFinite(stop)) {
    return { ending: null, basis: "the record carries neither a stop nor a target" };
  }
  const toTarget = Number.isFinite(target) ? Math.abs(exit - target) : Number.POSITIVE_INFINITY;
  const toStop = Number.isFinite(stop) ? Math.abs(exit - stop) : Number.POSITIVE_INFINITY;
  const spread = Number.isFinite(target) && Number.isFinite(stop) ? Math.abs(target - stop) : 0;
  // Twenty grid points, or one per cent of the distance between the two placed prices: the first covers spread and
  // slippage on a stop, the second keeps a wide ladder from making a large miss look like a hit.
  const tolerance = Math.max(grid === null ? 0 : grid * 20, spread * 0.01);
  const word = distance => (grid ? pointsText(round(distance / grid)) : `${round(distance)}`);
  const near = Math.min(toTarget, toStop);
  if (near <= tolerance) {
    if (toTarget <= toStop) {
      return { ending: "target", basis: `the exit price ${price(exit)} is ${word(toTarget)} from the take-profit ${price(target)}, inside the tolerance this reading allows` };
    }
    return { ending: "stop", basis: `the exit price ${price(exit)} is ${word(toStop)} from the stop ${price(stop)}, inside the tolerance this reading allows` };
  }
  const both = Number.isFinite(target) && Number.isFinite(stop);
  return {
    ending: "other",
    basis: `the exit price ${price(exit)} is ${word(toStop)} from the stop ${price(stop)}${both ? ` and ${word(toTarget)} from the take-profit ${price(target)}` : ""}, so neither placed price is where this trade left: the record carries no moved stop for it, and this page does not guess at one`
  };
}


// Every trade this lane has on the review: the tickets it closed inside the window (whenever they were opened) and
// the positions the cutoff caught - whether the snapshot still shows them open or they have closed since. Matched on
// the magic and on the comment prefix the loop writes, so an order a person placed by hand in the same account is not
// swept into the review.
//
// The cutoff, not the snapshot, decides the window, and it decides which bucket a ticket is in. A catch-up run reads a
// snapshot written hours after 21:00, and a trade that was open at the cutoff but has closed since is then in
// `closed_trades` with a close after the cutoff: that close, and its money, belong to the next window. It is on this
// review as a position the cutoff caught - kept in `open`, with the close it has since had stated beside it - and it is
// not counted as a close inside the window. Counting it there was how the 2 December build reported a close 2 h 52 m
// after 21:00 inside the night's realised figure.
function selectWindowTrades(feed, { window, magic, commentPrefix = "l2l-rule" }) {
  const from = Number(window?.from_ms);
  const to = Number(window?.to_ms);
  const mine = row => row && Number(row.magic) === Number(magic) && String(row.comment || "").startsWith(commentPrefix);
  const openedMs = row => Date.parse(row?.opened?.time_utc || "");
  const closed = [];
  const open = [];
  for (const row of Array.isArray(feed?.closed_trades) ? feed.closed_trades : []) {
    if (!mine(row)) continue;
    const openMs = openedMs(row);
    const closeMs = Date.parse(row?.closed?.time_utc || "");
    if (!Number.isFinite(openMs) || !Number.isFinite(closeMs)) continue;
    if (closeMs >= from && closeMs < to) {
      closed.push({ row, status: "closed", opened_before_window: openMs < from, closed_after_cutoff: false });
      continue;
    }
    // Open at the cutoff and closed since: the position the cutoff caught, not a close inside this window.
    if (openMs < to && closeMs >= to) {
      open.push({ row, status: "open", opened_before_window: openMs < from, closed_after_cutoff: true });
    }
  }
  for (const row of Array.isArray(feed?.positions) ? feed.positions : []) {
    if (!mine(row)) continue;
    const openMs = openedMs(row);
    if (!Number.isFinite(openMs) || openMs >= to) continue;
    open.push({ row, status: "open", opened_before_window: openMs < from, closed_after_cutoff: false });
  }
  return {
    closed: closed.sort((a, b) => Date.parse(a.row.closed.time_utc) - Date.parse(b.row.closed.time_utc)),
    // One list, in the order the positions were filled: whether a position is still open or has closed since is a
    // property of the position, not a second bucket a reader has to add up.
    open: open.sort((a, b) => openedMs(a.row) - openedMs(b.row))
  };
}

// The stop moves this lane wrote down for a ticket: the state file's `moves`, which is the only artifact that says a
// stop was moved rather than placed. The row carries the stop it held and the stop it was taken to (`held_stop` /
// `new_stop`); a page that printed a dash in both columns would say nothing about a trail that happened.
//
// A row is an accepted amendment only when the lane's own tooling says the stop was moved - `moved: true` and not
// refused, planned or unsent. A request the broker refused, or one that was only planned, is counted beside the line and
// never drawn as a level the stop held: a rejected request is not a stop.
function stopMovesFor(state, trade) {
  const moves = Array.isArray(state?.moves) ? state.moves : [];
  const ticket = Number(trade?.position_id ?? trade?.ticket);
  return moves
    .filter(row => row && Number.isFinite(ticket) && Number(row.ticket) === ticket)
    .map(row => {
      const from = Number(row.held_stop ?? row.from);
      const to = Number(row.new_stop ?? row.to);
      const atR = Number(row.at_r ?? row.r);
      const decision = String(row.decision || "").toLowerCase();
      const refused = row.refused === true || /refus|reject/.test(decision);
      const planned = row.planned === true || decision === "plan" || decision === "planned";
      const moved = row.moved === true || (row.moved === undefined && !refused && !planned);
      return {
        at_utc: row.at_utc || row.moved_at_utc || row.decided_at_utc || null,
        from: Number.isFinite(from) ? from : null,
        to: Number.isFinite(to) ? to : null,
        at_r: Number.isFinite(atR) ? atR : null,
        reason: row.reason || null,
        decision: row.decision || null,
        // The three flags the page needs: an amendment the stop actually took, one the broker refused, one that was
        // never sent. `accepted` is the only one that becomes a level on the chart.
        accepted: moved && row.sent !== false,
        refused,
        planned,
        sent: row.sent !== false
      };
    })
    .sort((a, b) => Date.parse(a.at_utc || 0) - Date.parse(b.at_utc || 0));
}

// The limit an entry came from. The trader writes the order's own number into the placement row, and the account fills
// that same number, so the placement is matched on the ticket when both are readable - two limits on the same pair at
// the same level are otherwise indistinguishable, and picking the wrong one would put another entry's placement time
// beside this trade's fill. The level-and-time match stays as the fallback for a state file written before tickets
// were carried.
function placementFor(state, trade, level) {
  const rows = Array.isArray(state?.placements) ? state.placements : [];
  const ticket = Number(trade?.position_id ?? trade?.ticket);
  const openedMs = Date.parse(trade?.opened?.time_utc || "");
  const placed = rows.filter(row => row && row.placed === true && Number.isFinite(Date.parse(row.placed_at_utc || "")));
  const latest = list => list.slice().sort((a, b) => Date.parse(b.placed_at_utc) - Date.parse(a.placed_at_utc))[0] || null;
  if (Number.isFinite(ticket)) {
    const byTicket = placed.filter(row => Number(row.order_ticket) === ticket);
    if (byTicket.length) return latest(byTicket);
  }
  const matching = placed
    .filter(row => row.symbol === trade.symbol)
    .filter(row => level === null || Math.abs(Number(row.level ?? row.entry) - level) < 1e-6)
    .filter(row => !Number.isFinite(openedMs) || Date.parse(row.placed_at_utc) <= openedMs);
  return latest(matching);
}


// --- the stop's own path, and the later re-entries ----------------------------------------------------------------
//
// The chart draws the stop as the step line it actually was, so this is the list of levels it held and when. The first
// level begins at the fill with the stop the account's record carries for the entry; every accepted amendment closes the
// level in force at its own instant and opens the next at the stop it was taken to; the last level runs to the exit, or
// to the cutoff for a position still open.
//
// Nothing here is inferred from the exit price. A trade that left 500 points from where it started states a path only
// where the lane's own log has a row for it: a request the broker refused or the trader only planned is counted beside
// the line and never becomes a level, and a row stamped at or after the cutoff belongs to the next review.
function stopHistory({ trade, moves, fillMs, endMs, stateSupplied = false, cutoffMs = null }) {
  const initial = Number.isFinite(Number(trade?.stop_loss)) ? Number(trade.stop_loss) : null;
  const rows = Array.isArray(moves) ? moves : [];
  const atOf = row => Date.parse(row.at_utc || "");
  const inWindow = row => !Number.isFinite(cutoffMs) || !Number.isFinite(atOf(row)) || atOf(row) < cutoffMs;
  const inside = rows.filter(inWindow);
  const afterCutoff = rows.length - inside.length;
  const accepted = inside.filter(row => row.accepted === true && Number.isFinite(row.to) && Number.isFinite(atOf(row)));
  const rejected = inside.filter(row => row.refused === true).length;
  const planned = inside.filter(row => row.planned === true && row.refused !== true).length;
  // A row that names a stop it was taken to but carries no instant cannot be placed on a chart, and the history is then
  // not whole: it is counted and stated rather than dropped silently.
  const undated = inside.filter(row => row.accepted !== false && row.refused !== true && row.planned !== true && !Number.isFinite(atOf(row))).length;
  const segments = [];
  if (initial !== null && Number.isFinite(fillMs) && Number.isFinite(endMs) && endMs > fillMs) {
    let price = initial;
    let from = fillMs;
    for (const row of accepted) {
      const at = atOf(row);
      if (!(at > from) || at >= endMs) continue;
      segments.push({ from_utc: new Date(from).toISOString(), to_utc: new Date(at).toISOString(), price });
      price = row.to;
      from = at;
    }
    segments.push({ from_utc: new Date(from).toISOString(), to_utc: new Date(endMs).toISOString(), price });
  }
  const afterEnd = accepted.filter(row => Number.isFinite(endMs) && atOf(row) >= endMs).length;
  const firstFrom = accepted.length && Number.isFinite(accepted[0].from) ? accepted[0].from : null;
  const startMatches = firstFrom === null || initial === null ? null : Math.abs(firstFrom - initial) < 1e-9;
  const complete = Boolean(stateSupplied) && undated === 0 && afterEnd === 0;
  const note = !stateSupplied
    ? "Stop history incomplete: no trader state for this lane was among the files this review was built from, so only the stop the trade was placed with is stated."
    : undated
      ? `Stop history incomplete: ${undated} amendment row${undated === 1 ? "" : "s"} for this ticket carr${undated === 1 ? "ies" : "y"} no instant, so it cannot be placed on the chart.`
      : afterEnd
        ? `Stop history incomplete: ${afterEnd} amendment row${afterEnd === 1 ? "" : "s"} for this ticket carr${afterEnd === 1 ? "ies" : "y"} an instant at or after the trade's own end.`
        : null;
  return {
    stated: Boolean(stateSupplied),
    initial,
    accepted: accepted.length,
    drawn: Math.max(0, segments.length - 1),
    rejected,
    planned,
    after_cutoff: afterCutoff,
    after_end: afterEnd,
    undated,
    segments,
    last: segments.length ? segments[segments.length - 1].price : initial,
    first_from: firstFrom,
    start_matches: startMatches,
    complete,
    note
  };
}

// The stop in force at an instant, from the same segments the chart draws: used to say what the stop was when the trade
// left, rather than printing the entry's stop as if it had never moved.
function stopAt(stops, instantMs) {
  if (!stops || !Array.isArray(stops.segments) || !Number.isFinite(instantMs)) return null;
  const hit = stops.segments.find(segment => instantMs >= Date.parse(segment.from_utc) && instantMs <= Date.parse(segment.to_utc));
  return hit ? hit.price : null;
}

// A later re-entry the original trade's chart may mark with one R, and nothing else.
//
// The evidence is the trader's own placement record: a row that says it is a re-entry (`reentry: true`), that was sent
// and filled, whose order ticket became an entry the lane's snapshot actually carries, on the same instrument, under the
// same strategy comment, and after this trade's exit. A row whose ticket never became a position was not an entry,
// whatever it says about itself, and an entry on another instrument or another strategy is another trade rather than a
// re-entry of this one. Only re-entries inside the candles this chart already draws are returned, so the window is never
// extended to reach one.
function reentriesFor({ state, trade, feed, magic, rows, fillMs, exitMs, cutoffMs }) {
  const placements = Array.isArray(state?.placements) ? state.placements : [];
  if (!placements.length || !feed || !Number.isFinite(exitMs) || !Number.isFinite(fillMs)) return [];
  const filled = new Map();
  const add = row => {
    if (!row) return;
    const ticket = row.position_id ?? row.ticket;
    const openedMs = Date.parse(row?.opened?.time_utc || "");
    if (ticket === undefined || ticket === null || !Number.isFinite(openedMs)) return;
    filled.set(String(ticket), { ticket: Number(ticket), opened_ms: openedMs, price: Number(row.price_open), side: row.side || null });
  };
  for (const row of Array.isArray(feed.closed_trades) ? feed.closed_trades : []) {
    if (Number(row?.magic) === Number(magic) && String(row?.comment || "") === String(trade.comment || "")) add(row);
  }
  for (const row of Array.isArray(feed.positions) ? feed.positions : []) {
    if (Number(row?.magic) === Number(magic) && String(row?.comment || "") === String(trade.comment || "")) add(row);
  }
  const firstMs = rows.length ? Date.parse(rows[0].time_utc) : Number.NaN;
  const lastMs = rows.length ? Date.parse(rows[rows.length - 1].time_utc) + BAR_MS : Number.NaN;
  const own = Number(trade?.position_id ?? trade?.ticket);
  const seen = new Set();
  return placements
    .filter(row => row && row.placed === true && row.sent !== false && row.reentry === true)
    .filter(row => row.symbol === trade.symbol && String(row.comment || "") === String(trade.comment || ""))
    .filter(row => Number(row.order_ticket) !== own && row.order_ticket !== null && row.order_ticket !== undefined)
    .map(row => ({ row, fill: filled.get(String(row.order_ticket)) || null }))
    .filter(entry => entry.fill)
    .filter(entry => entry.fill.opened_ms > exitMs)
    .filter(entry => !Number.isFinite(cutoffMs) || entry.fill.opened_ms < cutoffMs)
    .filter(entry => entry.fill.opened_ms >= firstMs && entry.fill.opened_ms <= lastMs)
    .filter(entry => (seen.has(String(entry.fill.ticket)) ? false : seen.add(String(entry.fill.ticket))))
    .sort((a, b) => a.fill.opened_ms - b.fill.opened_ms)
    .map(entry => ({
      ticket: entry.fill.ticket,
      filled_utc: new Date(entry.fill.opened_ms).toISOString(),
      price: Number.isFinite(entry.fill.price) ? entry.fill.price : null,
      side: entry.fill.side,
      level: Number.isFinite(Number(entry.row.level)) ? Number(entry.row.level) : null,
      order_ticket: Number(entry.row.order_ticket),
      placement_utc: entry.row.placed_at_utc || null,
      // Where this claim comes from, so the JSON states it rather than the page.
      source: "the trader's placement row marks it a re-entry and its order ticket became a filled entry in the lane's snapshot"
    }));
}

// The chart's panels: a long trade is drawn across two or three panes rather than squeezed into one, so a candle keeps a
// readable width. Each panel is a contiguous run of the same series, never a sample of it.
const MAX_BARS_PER_PANEL = 120;

function chartPanels(count) {
  const total = Math.max(0, Number(count) || 0);
  if (!total) return [];
  const panes = Math.max(1, Math.ceil(total / MAX_BARS_PER_PANEL));
  const size = Math.ceil(total / panes);
  const panels = [];
  for (let start = 0; start < total; start += size) panels.push({ start, end: Math.min(total, start + size) });
  return panels;
}

// --- the relay: which cTrader position each ticket became ---------------------------------------------------------
//
// The fourth record on the review is not a lane. It is the cTrader account the copier mirrors lane 1 into, and its
// document (`data/live-ctrader-copier.json`) is the only artifact that pairs a lane ticket with the destination
// position that ticket became. A page built from the lane alone can say what the FTMO account did and nothing at all
// about the copy, which is exactly the gap the owner asked this review to close.
//
// The pairing is on the source ticket the copier wrote down, never on the symbol and the minute: two lanes trade the
// same signal at the same level, so a pairing by symbol would tie a page to another account's copy.
//
// The copies' money stays out of the lanes' totals. It is a different account's money, and adding the two would report
// one night's result twice. A copy that closed after the cutoff is on the review as a copy the cutoff caught, with its
// money named and kept apart - the same rule the lanes' own tickets get.

function relayDocument({ copierPath, win, nowMs = Date.now() }) {
  const relay = {
    available: false,
    document: copierPath ? path.basename(copierPath) : null,
    path: copierPath || null,
    source_lane: null,
    label: null,
    destination: null,
    generated_utc: null,
    age_seconds: null,
    late_seconds: null,
    stale: null,
    stale_after_seconds: null,
    minutes_after_cutoff: null,
    counts: { closed: 0, open: 0, cancelled: 0 },
    floating: null,
    floating_basis: null,
    realised: 0,
    after_cutoff: 0,
    complete: null,
    gaps: [],
    copies: [],
    by_ticket: new Map(),
    notes: []
  };
  if (!copierPath) {
    relay.notes.push({
      text: "no relay document was among the files this review was built from, so no page states whether its ticket was copied to the cTrader account",
      quiet: false
    });
    return relay;
  }
  let doc;
  try {
    doc = readJson(copierPath, "the relay document");
  } catch (error) {
    relay.notes.push({ text: `${error.message}, so no page states whether its ticket was copied`, quiet: false });
    return relay;
  }
  relay.available = true;
  const source = doc?.source || {};
  relay.source_lane = source.lane ? String(source.lane) : null;
  relay.label = source.label || null;
  const destination = doc?.destination || {};
  relay.destination = {
    login: destination.login === undefined || destination.login === null ? null : Number(destination.login),
    broker: destination.broker || null,
    environment: destination.environment || null,
    demo: destination.demo === true
  };
  relay.generated_utc = doc.generated_at_utc || null;
  const generatedMs = Date.parse(relay.generated_utc || "");
  relay.age_seconds = Number.isFinite(generatedMs) ? Math.max(0, Math.round((Number(nowMs) - generatedMs) / 1000)) : null;
  relay.stale_after_seconds = Number.isFinite(Number(doc?.stale_after_seconds)) ? Number(doc.stale_after_seconds) : null;
  // Freshness is judged against the cutoff, not against the moment this review was built. The same document is often
  // rebuilt hours after the window it covers (the 2026-12-02 review was rebuilt 23 hours after it), and a relay read
  // taken 23 seconds after 21:00 is as close to the cutoff as the copier ever gets, however old it is by now. Judged
  // against the build clock that document looked 1403 minutes stale and the review told the owner its mapping store
  // might be behind the copier, which was the opposite of what its stamp says. A document written *before* the cutoff is
  // a gap of its own and is named below; this figure only covers one written late.
  relay.late_seconds = Number.isFinite(generatedMs) && Number.isFinite(Number(win?.to_ms))
    ? Math.round((generatedMs - Number(win.to_ms)) / 1000)
    : null;
  relay.stale = relay.late_seconds === null || relay.stale_after_seconds === null
    ? null
    : Math.max(0, relay.late_seconds) > relay.stale_after_seconds;
  relay.minutes_after_cutoff = Number.isFinite(generatedMs) && win ? Math.round((generatedMs - Number(win.to_ms)) / 60000) : null;
  const closedRows = new Map();
  for (const row of Array.isArray(doc?.closed_trades) ? doc.closed_trades : []) {
    if (row && row.position_id !== undefined && row.position_id !== null) closedRows.set(String(row.position_id), row);
  }
  const from = Number(win?.from_ms);
  const to = Number(win?.to_ms);
  // The copier writes one mapping per attempt, so a ticket can appear more than once: ticket 312219391 was copied,
  // cancelled by the destination and copied again on 2026-12-01. The attempt that counts is the one whose destination
  // position exists; a cancelled attempt is stated beside it rather than mistaken for it.
  const attemptsByTicket = new Map();
  for (const mapping of Array.isArray(doc?.mappings) ? doc.mappings : []) {
    const ticket = mapping?.source_ticket === undefined || mapping?.source_ticket === null ? "" : String(mapping.source_ticket);
    if (!ticket) continue;
    const positionId = mapping?.target_position_id === undefined || mapping?.target_position_id === null ? null : String(mapping.target_position_id);
    const orderId = mapping?.target_order_id === undefined || mapping?.target_order_id === null ? null : String(mapping.target_order_id);
    const copy = positionId ? closedRows.get(positionId) || null : null;
    const openedMs = Date.parse(copy?.opened?.time_utc || mapping?.copied_utc || "");
    const closedMs = Date.parse(copy?.closed?.time_utc || mapping?.closed_utc || "");
    const statusDetail = mapping?.status_detail || null;
    // A cancelled copy is not a copy: the destination refused it, no position was ever opened, and the mapping's own
    // close instant is when the copier gave up rather than when anything closed. Its ticket gets a page that says so
    // instead of a copy with no money in it.
    const cancelled = /cancel|reject|refus/i.test(String(statusDetail || "")) || /^cancel/i.test(String(mapping?.status || ""));
    // A destination position id is the copier's own statement that the order filled. Without one there is no position,
    // so nothing closed and nothing is open, whatever instants the mapping carries.
    const hasPosition = Boolean(positionId);
    const closedInside = hasPosition && !cancelled && Number.isFinite(closedMs) && closedMs >= from && closedMs < to;
    const openAtCutoff = hasPosition && !cancelled && Number.isFinite(openedMs) && openedMs < to && (!Number.isFinite(closedMs) || closedMs >= to);
    const volume = copy?.volume_lots ?? mapping?.volume_lots;
    const attempt = {
      status: String(mapping?.status || "unknown"),
      status_detail: statusDetail,
      cancelled,
      position_id: positionId,
      order_id: orderId,
      symbol: copy?.symbol || mapping?.symbol || null,
      side: copy?.side || mapping?.side || null,
      copied_utc: mapping?.copied_utc || null,
      opened_utc: copy?.opened?.time_utc || mapping?.copied_utc || null,
      closed_utc: copy?.closed?.time_utc || mapping?.closed_utc || null,
      volume: Number.isFinite(Number(volume)) ? Number(volume) : null,
      price_open: Number.isFinite(Number(copy?.price_open)) ? Number(copy.price_open) : null,
      price_close: Number.isFinite(Number(copy?.price_close)) ? Number(copy.price_close) : null,
      // The copy's money at the destination's own two places: this is the destination account's result on the copy,
      // not the lane's, and the two differ by a few cents on every ticket (the pair's own spread and commission).
      net_profit: copy && Number.isFinite(Number(copy.net_profit)) ? Number(copy.net_profit) : null,
      stop: Number.isFinite(Number(mapping?.stop_price)) ? Number(mapping.stop_price) : null,
      digits: Number.isFinite(Number(copy?.digits)) ? Number(copy.digits) : null,
      copy_kind: copy?.copy_kind || null,
      closed_inside_window: closedInside,
      open_at_cutoff: openAtCutoff,
      closed_after_cutoff: hasPosition && !cancelled && Number.isFinite(closedMs) && closedMs >= to,
      // No position and not cancelled: the copier sent an order and the destination has not filled it (or the broker
      // read no position for it). That is a copy still in the air, not a trade.
      working: !cancelled && !hasPosition
    };
    if (!attemptsByTicket.has(ticket)) attemptsByTicket.set(ticket, []);
    attemptsByTicket.get(ticket).push(attempt);
  }
  // A real copy outranks a cancelled one, and among real copies the one that closed inside the window is the one the
  // page is about; the rest are stated as the attempts they were.
  const rank = attempt => (attempt.cancelled ? 5 : attempt.closed_inside_window ? 0 : attempt.open_at_cutoff ? 1 : attempt.working ? 2 : 4);
  for (const [ticket, attempts] of attemptsByTicket) {
    attempts.sort((a, b) => rank(a) - rank(b) || Date.parse(b.copied_utc || 0) - Date.parse(a.copied_utc || 0));
    const chosen = attempts[0];
    relay.by_ticket.set(ticket, { chosen, others: attempts.slice(1), attempts });
    // The summary states this window and nothing else: a copy from a November night is a row in the store, not a line
    // on a review of 2 December.
    if (!chosen.closed_inside_window && !chosen.open_at_cutoff) continue;
    relay.copies.push({
      source_ticket: ticket,
      position_id: chosen.position_id,
      order_id: chosen.order_id,
      symbol: chosen.symbol,
      side: chosen.side,
      copied_utc: chosen.copied_utc,
      opened_utc: chosen.opened_utc,
      closed_utc: chosen.closed_utc,
      volume: chosen.volume,
      net_profit: chosen.net_profit,
      status: chosen.status,
      status_detail: chosen.status_detail,
      cancelled: chosen.cancelled,
      closed_inside_window: chosen.closed_inside_window,
      open_at_cutoff: chosen.open_at_cutoff,
      working: chosen.working,
      closed_after_cutoff: chosen.open_at_cutoff && chosen.closed_after_cutoff
    });
    if (chosen.closed_inside_window) {
      relay.counts.closed += 1;
      relay.realised = round(relay.realised + (chosen.net_profit || 0), 2);
    } else if (chosen.open_at_cutoff) {
      relay.counts.open += 1;
      if (chosen.closed_after_cutoff) relay.after_cutoff = round(relay.after_cutoff + (chosen.net_profit || 0), 2);
    }
  }
  // The relay's own document does not mark a position, but it does publish the destination account's balance and equity
  // at the instant it read. Equity minus balance is the floating value of every position open on that account then, so
  // the copies the cutoff caught do have a value at the read - the figure the copier's page alone never gave. It is used
  // only when the account states exactly as many open positions as this review holds open at the cutoff, so no other
  // position's money can be inside it, and it is named as the estimate the document itself calls it rather than as a mark.
  const accountBlock = (doc && doc.account) || {};
  const balance = Number(accountBlock.balance);
  const equity = Number(accountBlock.equity);
  const heldOpen = Number(accountBlock.open_positions);
  const readMs = Date.parse(accountBlock.read_at_utc || doc?.connection?.read_at_utc || "");
  if (relay.counts.open && Number.isFinite(balance) && Number.isFinite(equity) && Number.isFinite(heldOpen) && heldOpen === relay.counts.open) {
    relay.floating = round(equity - balance, 2);
    relay.floating_basis = {
      balance: round(balance, 2),
      equity: round(equity, 2),
      open_positions: heldOpen,
      read_utc: Number.isFinite(readMs) ? new Date(readMs).toISOString() : null,
      estimated: accountBlock.equity_estimated === true,
      // The document's own words for how it arrived at that equity, quoted rather than paraphrased: the review is not
      // the place to invent a reason the copier gave for its own figure.
      basis_text: typeof accountBlock.equity_basis === "string" && accountBlock.equity_basis.trim() ? accountBlock.equity_basis.trim() : null
    };
  }
  if (relay.counts.open) {
    const copiesText = relay.counts.open === 1 ? "copy" : "copies";
    const isAre = relay.counts.open === 1 ? "is" : "are";
    relay.notes.push(relay.floating === null
      ? {
        text: `the relay's document publishes a copy's prices and its close but no floating value, so the ${relay.counts.open} ${copiesText} still open ${isAre} in the open column with no P/L figure`,
        quiet: true
      }
      : {
        // Stated rather than left quiet: this is the only lane on the review whose open money has a value at an instant
        // the copier itself wrote down, and a reader comparing it with the lanes' "not stated" needs to know why it exists.
        text: `the ${relay.counts.open} ${copiesText} still open at the cutoff ${isAre} worth ${money(relay.floating)} as the destination itself read it at ${stamp(relay.floating_basis.read_utc)}: balance ${fmt(relay.floating_basis.balance, 2)} and equity ${fmt(relay.floating_basis.equity, 2)} with ${relay.floating_basis.open_positions} open positions on the account, which is every copy this review holds open${relay.floating_basis.estimated ? `, and the document marks that equity an estimate${relay.floating_basis.basis_text ? ` on its own stated basis: "${relay.floating_basis.basis_text}"` : ""}` : ""}. The copier marks no single position, so this figure is the account's open money as a whole and never one copy's share of it`,
        quiet: false
      });
  }
  const later = relay.copies.filter(copy => copy.closed_after_cutoff).length;
  if (later) {
    relay.notes.push({
      text: `${later} cop${later === 1 ? "y was" : "ies were"} still open at the cutoff and closed after it, for ${money(relay.after_cutoff)}: that money is stated beside the copy and kept out of the realised figure above, the same rule the lane's own ticket gets`,
      quiet: true
    });
  }
  // Whether the document is a whole record of this window, judged by what the copier says about its own store: an
  // undated document, one written before the cutoff, a ticket whose copy the broker never read as a position, or a
  // difference the document itself lists between its store and the destination's closes. Each is named where it is
  // counted, because "the relay is incomplete" without the reason cannot be acted on.
  const copyMs = value => Date.parse(value || "");
  const unresolved = relay.copies.filter(copy => copy.working);
  const openAtRead = relay.copies.filter(copy => copy.open_at_cutoff && !Number.isFinite(copyMs(copy.closed_utc)));
  const listed = Array.isArray(doc?.differences?.missing_copies) || Array.isArray(doc?.differences?.orphaned_mappings) || Array.isArray(doc?.differences?.unresolved_pending)
    ? (doc.differences.missing_copies || []).length + (doc.differences.orphaned_mappings || []).length + (doc.differences.unresolved_pending || []).length
    : null;
  relay.gaps = [];
  if (!Number.isFinite(generatedMs)) {
    relay.gaps.push("the document states no instant it was written, so it cannot be placed against the 21:00 cutoff");
  } else if (Number.isFinite(Number(win?.to_ms)) && generatedMs < Number(win.to_ms)) {
    relay.gaps.push(`it was written ${Math.abs(relay.minutes_after_cutoff)} minutes before the cutoff, so it states nothing after 21:00`);
  }
  if (unresolved.length) {
    relay.gaps.push(`${unresolved.length} ticket${unresolved.length === 1 ? "" : "s"} it sent (${unresolved.map(copy => copy.source_ticket).join(", ")}) has no destination position the broker read, so whether it filled is not stated`);
  }
  if (listed) {
    relay.gaps.push(`it records ${listed} difference${listed === 1 ? "" : "s"} between its mapping store and the destination's own closes`);
  }
  if (openAtRead.length && Number.isFinite(relay.minutes_after_cutoff) && relay.minutes_after_cutoff > 0) {
    relay.gaps.push(`${openAtRead.length} cop${openAtRead.length === 1 ? "y" : "ies"} it still carries as open ${openAtRead.length === 1 ? "is" : "are"} open as at ${stamp(relay.generated_utc)}, ${relay.minutes_after_cutoff} minutes after the cutoff, since the document holds no earlier read`);
  }
  relay.complete = !relay.gaps.length;
  if (relay.stale) {
    relay.notes.push({
      text: `the relay's document was written ${Math.round(relay.late_seconds / 60)} minutes after the cutoff, past the ${Math.round(relay.stale_after_seconds / 60)} minutes it allows itself, so it is a late read of the window rather than a read at 21:00`,
      quiet: false
    });
  }
  if (Number.isFinite(relay.minutes_after_cutoff) && relay.minutes_after_cutoff > 0) {
    relay.notes.push({
      text: `the relay's document was written ${relay.minutes_after_cutoff} minutes after the cutoff, so a copy that closed after 21:00 is on the review as one the cutoff caught, with its money kept apart from the copies that closed inside the window`,
      quiet: true
    });
  }
  if (!relay.source_lane) {
    relay.notes.push({ text: "the relay document names no source lane, so no page states a copy: without that name a copy cannot be told from another account's trade", quiet: false });
  }
  return relay;
}

// The copy of one ticket, as its page states it - or null when the relay does not cover this lane, in which case the
// page says nothing at all rather than a line about an account that never saw the trade.
function relayCopyFor(relay, trade, laneId) {
  if (!relay || !relay.available) return null;
  if (!relay.source_lane || String(relay.source_lane) !== String(laneId)) return null;
  const ticket = trade?.position_id ?? trade?.ticket;
  const key = ticket === undefined || ticket === null ? "" : String(ticket);
  const entry = relay.by_ticket.get(key) || null;
  const base = {
    document: relay.document,
    document_generated_utc: relay.generated_utc,
    document_stale: relay.stale,
    source_lane: relay.source_lane,
    destination: relay.destination,
    source_ticket: key,
    state: "not_copied",
    position_id: null,
    order_id: null,
    symbol: null,
    copied_utc: null,
    opened_utc: null,
    closed_utc: null,
    net_profit: null,
    volume: null,
    price_open: null,
    price_close: null,
    stop: null,
    digits: null,
    closed_after_cutoff: false,
    open_at_cutoff: false,
    cancelled: [],
    reason: null,
    floating: relay.floating,
    floating_basis: relay.floating_basis
  };
  if (!entry) {
    return {
      ...base,
      reason: "the mapping store the copier writes holds no copy of this ticket, so this page does not state that the trade reached the cTrader account"
    };
  }
  const chosen = entry.chosen;
  const cancelled = entry.others
    .filter(attempt => attempt.cancelled)
    .map(attempt => ({ position_id: attempt.position_id, order_id: attempt.order_id, copied_utc: attempt.copied_utc, status_detail: attempt.status_detail }));
  const shared = {
    position_id: chosen.position_id,
    order_id: chosen.order_id,
    symbol: chosen.symbol,
    copied_utc: chosen.copied_utc,
    opened_utc: chosen.opened_utc,
    closed_utc: chosen.closed_utc,
    net_profit: chosen.net_profit,
    volume: chosen.volume,
    price_open: chosen.price_open,
    price_close: chosen.price_close,
    stop: chosen.stop,
    digits: chosen.digits,
    open_at_cutoff: chosen.open_at_cutoff,
    cancelled,
    reason: chosen.status_detail || null
  };
  if (chosen.closed_inside_window) return { ...base, ...shared, state: "copied_closed" };
  if (chosen.open_at_cutoff) return { ...base, ...shared, state: chosen.closed_after_cutoff ? "copied_closed_later" : "copied_open", closed_after_cutoff: chosen.closed_after_cutoff };
  if (chosen.cancelled) return { ...base, ...shared, state: "cancelled" };
  if (chosen.working) return { ...base, ...shared, state: "working_order" };
  // A copy that opened and closed before the window: the store holds it, the night does not.
  return { ...base, ...shared, state: "copied_outside" };
}

// The relay's summary is counted over the lane's own cases, never over the copier's whole mapping store: a row about a
// November ticket tells the owner nothing about this night, and a refusal of a ticket with no page has no page to
// explain it. `cancelled` here is therefore the tickets whose page states a refusal, not every cancelled row on file.
function relayCaseCounts(copies) {
  const count = state => copies.filter(copy => copy.state === state).length;
  return {
    tickets: copies.length,
    cancelled: count("cancelled"),
    not_copied: count("not_copied"),
    working: count("working_order")
  };
}

// One trade as the page states it - a closed ticket or a position still open at the cutoff. Everything here is read or
// measured; nothing is inferred silently, and every field the artifacts cannot answer is null with the reason stated
// beside it in the page.
function buildCase({ trade, status = "closed", instrument, levelsDoc, lanesDoc, laneId, state, stateNote = null, feedPath, levelsPath, reviewWindow: win = null, snapshotUtc = null, relay = null, feed = null }) {
  const open = status === "open";
  const point = Number(instrument?.point);
  const digits = Number.isFinite(Number(instrument?.digits)) ? Number(instrument.digits) : 2;
  const side = trade.side === "sell" || String(trade.side).toLowerCase() === "short" ? "short" : "long";
  const fillMs = Date.parse(trade?.opened?.time_utc || "");
  const exitMs = Date.parse(trade?.closed?.time_utc || "");
  const line = nearestMarkedLine(levelsDoc, trade.symbol, trade.price_open, point);
  const bars = Array.isArray(instrument?.m5?.bars) ? instrument.m5.bars : [];
  // A reading of the three legs at one instant: only closes that had finished by then are evidence, which is the
  // reading the lane's gate makes when it decides a ticket may go back. The same function is called twice below - once
  // at the fill and once at the instant the limit was placed - because those are different questions with different
  // answers, and a page that printed one of them under the other's name was the fault this review was asked to fix.
  const readAt = whenMs => {
    if (line.level === null) return { crossed: false, reason: line.reason, bar: null, close: null, deviation: null, session: null, beyond_points: null };
    if (!Number.isFinite(whenMs)) return { crossed: false, reason: "the instant this reading is made at cannot be read", bar: null, close: null, deviation: null, session: null, beyond_points: null };
    const usable = bars.filter(row => {
      const at = Date.parse(row?.time_utc || "");
      return Number.isFinite(at) && at + BAR_MS <= whenMs;
    });
    return strategy.reclaimSequence({
      side,
      level: line.level,
      bars: usable,
      sinceMs: strategy.sessionStartMs(whenMs),
      point,
      minBreakPoints: 1,
      nowMs: whenMs,
      symbol: trade.symbol
    });
  };
  const asRecord = (read, whenMs, assessed) => ({
    assessed,
    when_utc: Number.isFinite(whenMs) ? new Date(whenMs).toISOString() : null,
    complete: read.crossed === true,
    verdict: read.crossed === true ? "complete" : assessed ? "incomplete" : "unstated",
    reason: read.reason || null,
    session: read.session || null,
    held: read.deviation?.bar || null,
    excursion: read.deviation?.excursion || null,
    excursion_points: read.deviation?.excursion_points ?? null,
    reclaim: read.bar || null,
    reclaim_beyond_points: read.beyond_points ?? null,
    missing: read.deviation?.missing ?? null
  });
  const placement = placementFor(state, trade, line.level);
  const placedMs = placement ? Date.parse(placement.placed_at_utc || "") : Number.NaN;
  const atFill = asRecord(readAt(fillMs), fillMs, line.level !== null && Number.isFinite(fillMs) && bars.length > 0);
  const atPlacement = Number.isFinite(placedMs)
    ? asRecord(readAt(placedMs), placedMs, line.level !== null && bars.length > 0)
    : {
        assessed: false,
        when_utc: null,
        complete: null,
        verdict: "unstated",
        reason: stateNote || "the trader's state file was not supplied, so the instant the limit was placed is not stated",
        session: null,
        held: null,
        excursion: null,
        excursion_points: null,
        reclaim: null,
        reclaim_beyond_points: null,
        missing: null
      };
  // One word for the pair, so a reader is never told "valid" by a page whose own second check failed.
  const verdict = atFill.verdict === "unstated"
    ? "unstated"
    : atFill.complete !== true
      ? "invalid"
      : atPlacement.assessed
        ? atPlacement.complete ? "valid" : "placed_early"
        : "fill_only";
  // A position the cutoff caught has no exit bar inside the window: the chart is drawn to the cutoff instead, so the
  // reader sees the candles the account was still living in rather than a window that stops at the fill. That holds
  // whether the position is still open at the snapshot or has closed since: a close after 21:00 is outside this window,
  // so its bar belongs to the next review.
  const closedAfterCutoff = open && Number.isFinite(exitMs);
  const chartEndMs = open ? (win ? win.to_ms : Date.parse(trade?.updated?.time_utc || "") || fillMs) : exitMs;
  const window = windowBars(bars, { fillMs, exitMs: chartEndMs, capMs: win ? win.to_ms : null });
  // The window's own arithmetic, kept as numbers so a page (and a reader of the JSON) can be told what the chart draws:
  // the candles that finished before the fill, the ones the trade lived through, and the ones after its exit.
  const drawnBeforeFill = window.rows.filter(row => Date.parse(row.time_utc) + BAR_MS <= fillMs).length;
  const drawnAfterExit = Number.isFinite(exitMs)
    ? window.rows.filter(row => Date.parse(row.time_utc) > exitMs).length
    : 0;
  const floating = open && !closedAfterCutoff ? (Number(trade.profit) || 0) + (Number(trade.swap) || 0) : null;
  // A position's own `updated` stamp is the instant it was last modified, not the instant it was last seen: measured
  // on the host on 2026-12-02, an open ticket's updated stamp equalled its fill. The snapshot's own written time is the
  // only honest "as at" for a position that has not changed since it opened, so that is what the page states.
  const lastSeenUtc = open
    ? (snapshotUtc || (closedAfterCutoff ? trade?.closed?.time_utc : trade?.updated?.time_utc) || null)
    : (trade?.updated?.time_utc || null);
  const cutoffMs = win ? Number(win.to_ms) : null;
  const readMs = Date.parse(lastSeenUtc || "");
  const minutesAfterCutoff = Number.isFinite(readMs) && Number.isFinite(cutoffMs) ? Math.round((readMs - cutoffMs) / 60000) : null;
  const closeMinutesAfterCutoff = Number.isFinite(exitMs) && Number.isFinite(cutoffMs) ? Math.round((exitMs - cutoffMs) / 60000) : null;
  // The window ends at 21:00, and no artifact in this build records a position's value at that instant unless the
  // snapshot carrying it was written within a minute of the cutoff. A catch-up build reads its snapshot hours later, and
  // the floating figure that snapshot carries is an observation after the night, not the night's own valuation: it is
  // stated beside the position and never added into a total as the cutoff's open P/L.
  const atCutoff = !closedAfterCutoff && Number.isFinite(readMs) && Number.isFinite(cutoffMs) && Math.abs(readMs - cutoffMs) <= 60000;
  const gapMinutes = Math.abs(Number(minutesAfterCutoff));
  const gapSide = Number(minutesAfterCutoff) >= 0 ? "after" : "before";
  const valuation = open
    ? {
        cutoff_utc: win ? win.to_utc : null,
        available_at_cutoff: atCutoff,
        read_utc: closedAfterCutoff ? null : lastSeenUtc,
        minutes_after_cutoff: closedAfterCutoff ? null : minutesAfterCutoff,
        // `value` is the floating figure at the read, not at the cutoff: `available_at_cutoff` is what says whether those
        // two instants are the same one, and a page that prints the first as the second is the fault this field fixes.
        value: floating === null ? null : round(floating, 2),
        reason: closedAfterCutoff
          ? "the account had closed this position by the time its record was read, so no valuation at the cutoff survives; the close it has since had is stated beside it"
          : atCutoff
            ? "the snapshot this position is stated from was written at the cutoff"
            : `no file in this build valued this position at the cutoff: the only read is ${stamp(lastSeenUtc)}, ${gapMinutes} minutes ${gapSide} it, and the floating figure is stated as that later observation`
      }
    : null;
  const exit = open
    ? closedAfterCutoff
      ? {
          ending: "closed_after_cutoff",
          basis: `closed at ${stamp(trade?.closed?.time_utc)} for ${money(trade.net_profit)}${closeMinutesAfterCutoff === null ? "" : `, ${closeMinutesAfterCutoff} minutes after the cutoff`}. That close is outside this window, so the money it made or lost belongs to the next review and not to this one.`,
          label: "open at the cutoff, closed after it"
        }
      : {
          ending: "open",
          basis: `the lane's snapshot, written ${stamp(lastSeenUtc)}, still carried this position: price ${fmt(trade.price_current, digits)}, floating ${money(floating)}${atCutoff ? "" : `, read ${gapMinutes} minutes ${gapSide} the cutoff and therefore an observation at another instant rather than the cutoff's valuation`}. No exit has happened, so no exit reason is stated.`,
          label: "still open at the cutoff"
        }
    : exitEnding(trade, point, digits);
  const moves = stopMovesFor(state, trade);
  // A catch-up build reads a trader state written long after the cutoff, and a stop that was trailed the next morning is
  // not part of this window. The rows carry their own instant (`moved_at_utc`), so the ones at or after the cutoff are
  // left off the page and counted there instead of being printed as if they belonged to the night being reviewed.
  const movesInWindow = Number.isFinite(cutoffMs)
    ? moves.filter(move => !Number.isFinite(Date.parse(move.at_utc || "")) || Date.parse(move.at_utc) < cutoffMs)
    : moves;
  const movesAfterCutoff = moves.length - movesInWindow.length;
  // The stop's own path, from the same rows the page counts: the level the entry was placed with, each accepted
  // amendment at its own instant, and the level in force at the end (the exit, or the cutoff for a position still open).
  const stops = stopHistory({
    trade,
    moves: movesInWindow,
    fillMs,
    endMs: open ? chartEndMs : exitMs,
    stateSupplied: Boolean(state),
    cutoffMs
  });
  // A later re-entry is marked only on a closed trade's chart, and only where the trader's own record and the lane's
  // snapshot agree that an entry happened inside the candles this page already draws.
  const reentries = status === "closed"
    ? reentriesFor({ state, trade, feed, magic: Number(trade.magic), rows: window.rows, fillMs, exitMs, cutoffMs })
    : [];
  const lane = laneRecord(lanesDoc, laneId);
  const risk = Number.isFinite(Number(trade.price_open)) && Number.isFinite(Number(trade.stop_loss))
    ? Math.abs(Number(trade.price_open) - Number(trade.stop_loss))
    : null;
  const net = Number(trade.net_profit);
  return {
    status,
    lane: {
      id: laneId,
      label: lane.label || null,
      grid: lane?.strategy?.grid ? `${lane.strategy.grid} grid` : null,
      account: [lane.account_login_masked, lane.account_server].filter(Boolean).join(" / ") || null,
      magic: Number(trade.magic)
    },
    trade: {
      // A closed row names its ticket `position_id`; an open one names it `ticket`. Both are the same number to the
      // account, and a page that printed NaN for every open position would be a page about the parser, not the trade.
      ticket: Number(trade.position_id ?? trade.ticket),
      symbol: trade.symbol,
      side,
      digits,
      point: Number.isFinite(point) ? point : null,
      volume: Number(trade.volume),
      comment: trade.comment || null,
      entry_price: Number(trade.price_open),
      initial_stop: Number(trade.stop_loss),
      target: Number(trade.take_profit),
      exit_price: open ? (closedAfterCutoff ? null : Number(trade.price_current)) : Number(trade.price_close),
      current_price: open && !closedAfterCutoff ? Number(trade.price_current) : null,
      opened_utc: trade?.opened?.time_utc || null,
      closed_utc: trade?.closed?.time_utc || null,
      last_seen_utc: lastSeenUtc,
      duration_seconds: Number(trade.duration_seconds),
      profit: Number(trade.profit),
      commission: Number(trade.commission),
      swap: Number(trade.swap),
      net_profit: !open && Number.isFinite(net) ? net : null,
      floating: floating === null ? null : round(floating, 2),
      // The close a position that was open at the cutoff has since had. Stated on its page and in the JSON, and kept
      // out of `net_profit` so nothing downstream can add it to the night's realised figure.
      later_close: closedAfterCutoff
        ? {
            time_utc: trade?.closed?.time_utc || null,
            price: Number.isFinite(Number(trade.price_close)) ? Number(trade.price_close) : null,
            net_profit: Number.isFinite(net) ? net : null,
            minutes_after_cutoff: closeMinutesAfterCutoff
          }
        : null,
      risk: risk === null ? null : round(risk, digits),
      // No R multiple is stated: an R needs the money risk, and the account's record carries the risk as a price
      // distance only. Dividing a money result by a price distance is a number, not a multiple of anything.
      risk_points: risk === null || !Number.isFinite(point) || point <= 0 ? null : Math.round(risk / point),
      entry_deal: trade.entry_deal ?? null,
      exit_deal: trade.exit_deal ?? null
    },
    level: {
      price: line.level,
      spacing: line.spacing === null ? null : round(line.spacing, 6),
      distance: line.distance === undefined || line.distance === null ? null : round(line.distance, digits),
      next_gap: line.next_gap === undefined || line.next_gap === null ? null : round(line.next_gap, digits),
      marked: line.marked ?? null,
      // Whether the line is a line the fill can be tied to at all, or merely the nearest mark on a ladder whose step
      // is no wider than the instrument's own grid.
      provisional: line.level === null ? false : line.provisional !== false,
      reason: line.level === null ? line.reason : null
    },
    sequence: {
      // The pair of checks, kept as two records so neither reading can be printed as the other.
      at_fill: atFill,
      at_placement: atPlacement,
      verdict,
      // The fill reading, flattened where the page has always printed it.
      complete: atFill.complete,
      reason: atFill.reason,
      session: atFill.session,
      held: atFill.held,
      excursion: atFill.excursion,
      excursion_points: atFill.excursion_points,
      reclaim: atFill.reclaim,
      reclaim_beyond_points: atFill.reclaim_beyond_points,
      missing: atFill.missing
    },
    placement: placement
      ? {
          placed_at_utc: placement.placed_at_utc,
          ticket: placement.order_ticket ?? null,
          before_fill: Number.isFinite(placedMs) && Number.isFinite(fillMs) ? placedMs < fillMs : null,
          // The fact the review turns on: the limit existed before the sequence it was supposed to wait for did.
          before_sequence: atPlacement.assessed ? atPlacement.complete !== true : null
        }
      : null,
    moves,
    // Stop moves written after the cutoff: counted, not printed - the state a catch-up build reads goes on being
    // written after the window closes, and those rows are the next day's.
    moves_after_cutoff: movesAfterCutoff,
    moves_in_window: movesInWindow,
    // The stop as a path of levels with the spans they held, which is what the chart draws as a step line. `complete` is
    // false where the lane's log is not among this build's files, so a page cannot imply a trail it did not read.
    stops,
    // Verified later re-entries on the same lane, instrument and strategy, whose fill falls inside the candles this chart
    // already draws: one small R each, and nothing else from their own pages.
    reentries,
    exit: {
      ending: exit.ending,
      basis: exit.basis,
      label: exit.ending === "stop"
        ? "stopped out"
        : exit.ending === "target"
          ? "target taken"
          : exit.ending === "other"
            ? "closed away from both"
            : exit.ending === "open"
              ? "still open at the cutoff"
              : exit.ending === "closed_after_cutoff"
                ? "open at the cutoff, closed after it"
                : "no ending readable"
    },
    window: {
      from: window.rows.length ? window.rows[0].time_utc : null,
      to: window.rows.length ? window.rows[window.rows.length - 1].time_utc : null,
      bars: window.rows.length,
      fill_index: window.fillIndex,
      exit_index: window.exitIndex,
      // What the chart draws and why it stops: fifty completed candles before the fill, the trade, up to fifty after the
      // exit, and never a candle that opens at or after the cutoff. `capped_at_cutoff` is true only where the cutoff is
      // what ended the drawing, which is when the page states the cutoff beside the last candle it holds.
      before_fill: drawnBeforeFill,
      after_exit: drawnAfterExit,
      requested_before: window.requested_before,
      requested_after: window.requested_after,
      // What the published series actually held on each side, so a page can state missing history instead of padding it.
      available_before: window.available_before,
      available_after: window.available_after,
      missing_before: window.missing_before,
      missing_after: window.missing_after,
      fill_bar_published: window.fill_bar_published,
      exit_bar_published: window.exit_bar_published,
      // How many panes the drawing was split across, and how many bars each holds: a long trade reads across panels
      // rather than as a row of one-pixel candles.
      panels: chartPanels(window.rows.length).length,
      panel_bars: MAX_BARS_PER_PANEL,
      capped_at_cutoff: Boolean(window.cut_at_cutoff),
      cutoff_utc: win ? win.to_utc : null
    },
    // Where the trade sits in the reporting window, stated on its page so a reader is never guessing which 24 hours
    // the candles belong to.
    coverage: {
      window_from_utc: win ? win.from_utc : null,
      window_to_utc: win ? win.to_utc : null,
      opened_before_window: Boolean(fillMs < Number(win?.from_ms)),
      closed_after_cutoff: Boolean(Number.isFinite(exitMs) && win && exitMs >= Number(win.to_ms)),
      closed_after_cutoff_utc: closedAfterCutoff ? trade?.closed?.time_utc || null : null
    },
    // What the build could and could not value at the cutoff. A page that leaves this out is a page whose open figure
    // silently becomes whatever the snapshot was read at, which is how a 06:10 reading was reported as the night's P/L.
    valuation,
    bars: window.rows,
    // The copy this ticket became on the relay's own account - null when the relay does not cover this lane, so a page
    // on another lane carries no line about an account that never saw the trade.
    relay: relayCopyFor(relay, trade, laneId),
    sources: {
      feed: path.basename(feedPath),
      levels: path.basename(levelsPath),
      state: state ? path.basename(state.__path || "") : null,
      state_supplied: Boolean(state)
    }
  };
}


// --- the page ---------------------------------------------------------------------------------------------------

const INK = {
  ink: "#171612",
  mid: "#3b372f",
  muted: "#6d675d",
  faint: "#9a9388",
  border: "#ded7ca",
  cream: "#faf7f1",
  gold: "#b8841a",
  red: "#a53030",
  green: "#246b48",
  navy: "#0f1b35",
  // The stop's own path: a colour no placed price uses, so a reader never mistakes a trailed stop for a level or a
  // target.
  stop: "#6f3f80"
};

const esc = value => String(value === null || value === undefined ? "" : value)
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;");

const hhmm = iso => (iso && Number.isFinite(Date.parse(iso)) ? new Date(iso).toISOString().slice(11, 16) : "—");
const dayMonth = iso => (iso && Number.isFinite(Date.parse(iso)) ? new Date(iso).toISOString().slice(0, 10) : "—");
const stamp = iso => (iso && Number.isFinite(Date.parse(iso)) ? `${dayMonth(iso)} ${hhmm(iso)}Z` : "—");

function durationText(seconds) {
  const total = Number(seconds);
  if (!Number.isFinite(total)) return "—";
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return hours ? `${hours} h ${minutes} m ${secs} s` : minutes ? `${minutes} m ${secs} s` : `${secs} s`;
}

function money(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  const sign = number < 0 ? "\u2212" : number > 0 ? "+" : "";
  return `${sign}${Math.abs(number).toFixed(2)}`;
}

// Which side of the cutoff a read sits on, in words. A snapshot written ten minutes before 21:00 and one written nine
// hours after it are both other instants than the cutoff, and a sentence that calls both "after" is about neither: the
// sign of the gap is the only thing that says which, so it is printed here rather than assumed.
function sideText(minutes) {
  const gap = Number(minutes);
  if (!Number.isFinite(gap)) return "at an instant the record does not state";
  const size = Math.abs(gap);
  return `${size} minute${size === 1 ? "" : "s"} ${gap < 0 ? "before" : "after"}`;
}

// A price at the instrument's own digits: two on gold, five on an FX pair. Printing everything to two places is how
// a 1.09361 line becomes "1.09" and a 10-point fill becomes "0.00".
function fmt(value, digits = 2) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  return number.toFixed(Number.isFinite(Number(digits)) ? Number(digits) : 2);
}

// "1 point" rather than "1 points": the counts on these pages are small, and a page that says "1 points" reads as
// machine output at exactly the moment a reader is checking a one-point reclaim.
function pointsText(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "\u2014";
  return `${number} point${number === 1 ? "" : "s"}`;
}


// The chart: the window's candles, the line the trade was triggered on, the stop's own path as a step line, the target it
// aimed at, the three legs marked where they closed, the account's own fill and exit, and - where the trader's record
// proves one - a single small R for a later re-entry. Nothing is smoothed or sampled: every bar the window carries is
// drawn, because a reader checking a reclaim against the bar before it needs both bars.
//
// A trade that ran for hours is drawn across panels of the same series rather than squeezed into one pane, so a candle
// keeps a width a reader can see. The panels share one price axis, so a level or a stop can be followed from one pane to
// the next without the axis appearing to jump. The box is the chart's own column, not a nominal 1120: every coordinate
// is 1:1 with the page.
const CHART_WIDTH = 656;
const CHART_HEIGHT = 560;

function chartSvg(caseDoc) {
  const { bars, window: win, trade, level, sequence } = caseDoc;
  const stops = caseDoc.stops && Array.isArray(caseDoc.stops.segments) ? caseDoc.stops : { segments: [] };
  const reentries = Array.isArray(caseDoc.reentries) ? caseDoc.reentries : [];
  const digits = Number.isFinite(Number(trade.digits)) ? Number(trade.digits) : 2;
  if (!bars.length) {
    // The empty chart is the same box as a drawn one, so a page with no candles lays out exactly like a page with them.
    return `<svg viewBox="0 0 ${CHART_WIDTH} ${CHART_HEIGHT}" width="${CHART_WIDTH}" height="${CHART_HEIGHT}"><rect width="${CHART_WIDTH}" height="${CHART_HEIGHT}" fill="#ffffff"/><text x="56" y="120" font-family="Georgia, serif" font-size="18" fill="${INK.muted}">No M5 candle was published for this window, so there is nothing to draw.</text></svg>`;
  }
  const stated = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
  const prices = bars.flatMap(bar => [Number(bar.high), Number(bar.low)]).filter(Number.isFinite);
  const winHigh = Math.max(...prices);
  const winLow = Math.min(...prices);
  const span = winHigh - winLow || 1;
  // A mark that was never stated has to be dropped before Number() sees it: Number(null) is 0, and a zero mark drags the
  // axis to 0 and squashes the candles into a flat line. A trade closed after the cutoff states no exit price inside this
  // window, so it carries null and must be left out of the scale entirely.
  const marks = [trade.entry_price, trade.initial_stop, trade.exit_price, level.price]
    .filter(value => value !== null && value !== undefined && value !== "")
    .map(Number)
    .filter(Number.isFinite);
  // The stop's own levels and the re-entries' fills are inside the pane too, or the step line would leave the chart.
  for (const segment of stops.segments) if (stated(segment.price)) marks.push(Number(segment.price));
  for (const entry of reentries) if (stated(entry.price)) marks.push(Number(entry.price));
  // The target is often a whole ladder step away: it is drawn only when it sits within six tenths of the window's
  // height of the candles, because a chart scaled to a target 80 points away leaves the candles a flat line.
  const targetDrawn = stated(trade.target) && Number(trade.target) <= winHigh + span * 0.6 && Number(trade.target) >= winLow - span * 0.6;
  if (targetDrawn) marks.push(Number(trade.target));
  const rawMin = Math.min(winLow, ...marks);
  const rawMax = Math.max(winHigh, ...marks);
  const pad = (rawMax - rawMin) * 0.08 || 1;
  const yMin = rawMin - pad;
  const yMax = rawMax + pad;
  // The axis labels are right-anchored to the pane and the SVG box starts at x=0, so a label wider than the gutter in
  // front of the pane is clipped by the box - and a clipped monospace label does not look clipped, it reads as another
  // price. On US100 "27500.00" printed as "7500.00", which put an axis of 7200 to 7500 on an index that never traded
  // below 27000. The gutter is measured from the widest label this chart will actually print, never fixed.
  const stepCandidates = [0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000];
  const step = stepCandidates.find(value => (yMax - yMin) / value <= 8) || 2000;
  const tickValues = [];
  for (let price = Math.ceil(yMin / step) * step; price <= yMax; price += step) tickValues.push(price);
  const widestLabel = tickValues.reduce((most, price) => Math.max(most, price.toFixed(digits).length), 0);
  const paneLeft = Math.max(56, Math.round(widestLabel * 7.3) + 14);
  const paneRight = CHART_WIDTH - 8;


  // The panes: contiguous runs of the same series, one price axis between them, each with its own time axis.
  const panels = chartPanels(bars.length);
  const axisHeight = 20;
  const panelGap = 14;
  const topPad = 14;
  const panelHeight = Math.floor((CHART_HEIGHT - topPad - panels.length * axisHeight - (panels.length - 1) * panelGap - 4) / panels.length);
  const fillMs = Date.parse(trade.opened_utc);
  const exitMs = Date.parse(trade.closed_utc);
  const isOpen = caseDoc.status === "open";
  const indexOfInstant = ms => bars.findIndex(bar => Date.parse(bar.time_utc) <= ms && Date.parse(bar.time_utc) + BAR_MS > ms);
  const fillIndex = indexOfInstant(fillMs);
  const exitIndex = indexOfInstant(exitMs);
  // The instant an x position belongs to, in the series' own bar space: a bar's left edge is its open, and a time past the
  // last bar sits past its right edge, which keeps an amendment at 20:58 on the bar that was still forming.
  const indexAt = ms => {
    if (!Number.isFinite(ms)) return Number.NaN;
    const first = Date.parse(bars[0].time_utc);
    const last = Date.parse(bars[bars.length - 1].time_utc) + BAR_MS;
    if (ms <= first) return 0;
    if (ms >= last) return bars.length;
    for (let index = bars.length - 1; index >= 0; index -= 1) {
      const at = Date.parse(bars[index].time_utc);
      if (ms >= at) return index + (ms - at) / BAR_MS;
    }
    return 0;
  };
  const geom = panels.map((panel, index) => {
    const top = topPad + index * (panelHeight + axisHeight + panelGap);
    const bottom = top + panelHeight;
    const width = (paneRight - paneLeft) / (panel.end - panel.start);
    return {
      ...panel,
      index,
      top,
      bottom,
      width,
      xBar: i => paneLeft + (i - panel.start + 0.5) * width,
      xTime: ms => paneLeft + (indexAt(ms) - panel.start) * width,
      yOf: price => bottom - ((Number(price) - yMin) / (yMax - yMin)) * (bottom - top)
    };
  });

  const parts = [`<rect x="0" y="0" width="${CHART_WIDTH}" height="${CHART_HEIGHT}" fill="#ffffff"/>`];
  const line = (x1, y1, x2, y2, colour, width = 1, dash = "") =>
    parts.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${colour}" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`);
  const text = (x, y, content, colour, size = 11, anchor = "start") =>
    parts.push(`<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${anchor}" font-family="ui-monospace, Menlo, monospace" font-size="${size}" fill="${colour}">${esc(content)}</text>`);
  const backing = (x, y, width, height = 13) =>
    parts.push(`<rect x="${x.toFixed(1)}" y="${(y - height + 3).toFixed(1)}" width="${width.toFixed(1)}" height="${height}" fill="#ffffff" opacity="0.9"/>`);
  const occupied = [];
  // The entry is returned so a mark can be stood on by its own badge and by nothing else: `clear` takes the one box a
  // candidate is allowed to touch.
  const register = (x, y, width, height) => {
    const entry = { x, y, width, height };
    occupied.push(entry);
    return entry;
  };
  const clear = (rect, except) => !occupied.some(other => other !== except &&
    Math.min(rect.x + rect.width, other.x + other.width) - Math.max(rect.x, other.x) > 1 &&
    Math.min(rect.y + rect.height, other.y + other.height) - Math.max(rect.y, other.y) > 1);
  const placeLabel = (candidates, label, colour, size = 10.5) => {
    // The box a label would occupy, kept inside the pane whatever the candidate asked for: a label wider than the room
    // to the right of its mark slides left rather than printing past the chart's own edge.
    const width = 4 + label.length * size * 0.62;
    const height = size + 3;
    const boxOf = candidate => {
      const anchor = candidate.anchor || "middle";
      let left = anchor === "end" ? candidate.x - width : anchor === "start" ? candidate.x : candidate.x - width / 2;
      left = Math.max(paneLeft + 1, Math.min(left, paneRight - 1 - width));
      const x = anchor === "end" ? left + width : anchor === "start" ? left : left + width / 2;
      return { anchor, x, y: candidate.y, rect: { x: left, y: candidate.y - size, width, height } };
    };
    const chosen = candidates.map(boxOf).find(box => clear(box.rect)) || boxOf(candidates[0]);
    backing(chosen.rect.x - 2, chosen.y + 6, width + 4);
    text(chosen.x, chosen.y, label, colour, size, chosen.anchor);
    register(chosen.rect.x, chosen.rect.y, chosen.rect.width, chosen.rect.height);
  };

  // Price grid and labels, once per pane, then the pane's own number where there is more than one.
  for (const panel of geom) {
    for (const price of tickValues) {
      const y = panel.yOf(price);
      line(paneLeft, y, paneRight, y, INK.border, 1, "2 4");
      text(paneLeft - 10, y + 4, price.toFixed(digits), INK.faint, 11, "end");
    }
    if (geom.length > 1) text(paneRight - 2, panel.top - 4, `${panel.index + 1} / ${geom.length}`, INK.faint, 9, "end");
  }

  // The trade itself, shaded from the fill bar to the exit bar - or to the last candle for a position the cutoff caught.
  const closedAfterCutoff = caseDoc.coverage?.closed_after_cutoff === true;
  const shadeTo = exitIndex !== -1 ? exitIndex : isOpen || closedAfterCutoff ? bars.length - 1 : -1;
  if (fillIndex !== -1 && shadeTo >= fillIndex) {
    for (const panel of geom) {
      const from = Math.max(fillIndex, panel.start);
      const to = Math.min(shadeTo, panel.end - 1);
      if (to < from) continue;
      const x1 = paneLeft + (from - panel.start) * panel.width;
      const x2 = paneLeft + (to - panel.start + 1) * panel.width;
      parts.push(`<rect x="${x1.toFixed(1)}" y="${panel.top}" width="${(x2 - x1).toFixed(1)}" height="${panel.bottom - panel.top}" fill="${INK.gold}" opacity="0.08"/>`);
    }
  }

  // The candles themselves: every bar, at its own open, high, low and close.
  for (const panel of geom) {
    for (let index = panel.start; index < panel.end; index += 1) {
      const bar = bars[index];
      const open = Number(bar.open);
      const close = Number(bar.close);
      const up = close >= open;
      const colour = up ? INK.green : INK.red;
      const x = panel.xBar(index);
      const width = Math.max(1, panel.width * 0.6);
      line(x, panel.yOf(bar.high), x, panel.yOf(bar.low), colour, 1.2);
      const top = panel.yOf(Math.max(open, close));
      const bottom = panel.yOf(Math.min(open, close));
      parts.push(`<rect x="${(x - width / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${width.toFixed(1)}" height="${Math.max(1, bottom - top).toFixed(1)}" fill="${up ? "#ffffff" : colour}" stroke="${colour}" stroke-width="1.2"/>`);
    }
  }

  // Every point this chart marks is reserved before the first label is placed: the three legs, the fill and the exit,
  // the carried price of a position the cutoff caught, and each later re-entry. The stop's own labels are placed before
  // the legs are drawn, and a label that was laid down earlier than a mark cannot be printed over it - it steps to its
  // next candidate - so the reservation comes first and the drawing follows.
  const carriedPrice = trade.current_price === null || trade.current_price === undefined ? Number.NaN : Number(trade.current_price);
  const barMark = (bar, extra) => {
    if (!bar) return null;
    const at = bars.findIndex(row => row.time_utc === bar.time_utc);
    if (at === -1) return null;
    const panel = geom.find(item => at >= item.start && at < item.end);
    const price = Number(bar.close);
    if (!panel || !Number.isFinite(price)) return null;
    return { bar, at, panel, price, x: panel.xBar(at), y: panel.yOf(price), ...extra };
  };
  const legMarks = [
    { bar: sequence.held, glyph: "1", colour: INK.navy, passed: true },
    { bar: sequence.excursion, glyph: "2", colour: INK.red, passed: true },
    { bar: sequence.reclaim, glyph: "3", colour: INK.green, passed: sequence.complete === true }
  ].map(leg => barMark(leg.bar, leg)).filter(Boolean);
  // Each leg keeps the box its badge would stand on, so no other label - and no other badge - is placed there.
  for (const mark of legMarks) mark.dot = register(mark.x - 5, mark.y - 5, 10, 10);
  // A later re-entry is one small dot with an R, and the dot is reserved like any other mark: the stop's labels are in
  // this chart before the R is drawn, and page 6 of the 2026-12-04 review printed one of them through a dot.
  const reentryMarks = reentries
    .filter(entry => stated(entry.price))
    .map(entry => {
      const at = indexOfInstant(Date.parse(entry.filled_utc));
      if (at === -1) return null;
      const panel = geom.find(item => at >= item.start && at < item.end);
      if (!panel) return null;
      return { entry, panel, x: panel.xBar(at), y: panel.yOf(Number(entry.price)) };
    })
    .filter(Boolean);
  for (const point of reentryMarks) point.dot = register(point.x - 4, point.y - 4, 8, 8);
  // The triangles of the fill and the exit, and the circle on a position still open, are marks too: a leg badge that
  // steps aside must not land on one of them.
  const triangleBox = (index, price, up) => {
    if (index === -1 || !stated(price)) return;
    const panel = geom.find(item => index >= item.start && index < item.end);
    if (!panel) return;
    const x = panel.xBar(index);
    const y = panel.yOf(Number(price));
    register(x - 6, up ? y - 13 : y - 1, 12, 14);
  };
  triangleBox(fillIndex, trade.entry_price, true);
  if (!isOpen) triangleBox(exitIndex, trade.exit_price, false);
  if (isOpen && Number.isFinite(carriedPrice)) {
    const x = geom[geom.length - 1].xBar(bars.length - 1);
    const y = geom[geom.length - 1].yOf(carriedPrice);
    register(x - 6, y - 6, 12, 12);
  }
  // The legs, as points, for the labels that step around them.
  const legPoints = legMarks;

  const statedLine = (price, colour, label, dash) => {
    for (const panel of geom) {
      const y = panel.yOf(price);
      if (y < panel.top - 1 || y > panel.bottom + 1) continue;
      line(paneLeft, y, paneRight, y, colour, 1.6, dash);
      if (!label) continue;
      const width = 8 + String(label).length * 6.6;
      // A label sits inside the pane at its left edge on a white backing, so it stays legible over the candles. Where a
      // leg's number is in that corner on the same row, the label goes to the right-hand end instead of over it.
      const crowded = legPoints.some(point => point.at >= panel.start && panel.xBar(point.at) < paneLeft + width + 18 && Math.abs(panel.yOf(point.price) - y) < 12);
      if (crowded) {
        backing(paneRight - width - 2, y + 4, width);
        text(paneRight - 4, y + 3.5, label, colour, 10.5, "end");
        register(paneRight - width - 2, y - 7, width, 13);
      } else {
        backing(paneLeft + 2, y + 4, width);
        text(paneLeft + 6, y + 3.5, label, colour, 10.5);
        register(paneLeft + 2, y - 7, width, 13);
      }
    }
  };
  // A price the review could not state has to be rejected before it reaches Number(): Number(null) is 0, and 0 is a
  // drawable price, so a line for a level that was never tied to the fill would be drawn at 0.00 - which on a currency
  // pair puts its label thousands of pixels below the pane, past the page.
  if (stated(level.price)) statedLine(Number(level.price), INK.gold, `level ${Number(level.price).toFixed(digits)}`, "7 5");
  if (targetDrawn) statedLine(Number(trade.target), INK.green, `target ${Number(trade.target).toFixed(digits)}`, "2 4");

  // The stop's path: one horizontal run per level it held, joined by a riser at each accepted amendment. Its style is
  // its own - a solid line in the stop colour, heavier than the level and the target - so a reader never mistakes it for
  // a placed price or for the price itself. A rejected or planned request is not among these segments: only rows the
  // lane's own record says the stop was moved to are drawn.
  for (const panel of geom) {
    stops.segments.forEach((segment, index) => {
      const startX = Math.max(paneLeft, panel.xTime(Date.parse(segment.from_utc)));
      const endX = Math.min(paneRight, panel.xTime(Date.parse(segment.to_utc)));
      if (!(endX > startX)) return;
      const y = panel.yOf(segment.price);
      if (y < panel.top - 1 || y > panel.bottom + 1) return;
      line(startX, y, endX, y, INK.stop, 2.2);
      const next = stops.segments[index + 1];
      if (next && endX < paneRight - 0.5) line(endX, y, endX, panel.yOf(next.price), INK.stop, 2.2);
      // Labelled sparingly: the level the entry was placed with, the level in force at the end, and any level that held a
      // wide stretch of the chart. The rest are stated in the facts column and in the case JSON.
      const wide = endX - startX >= 76;
      if (index === 0 || index === stops.segments.length - 1 || wide) {
        const at = Math.max(startX + 3, paneLeft + 3);
        const label = `stop ${Number(segment.price).toFixed(digits)}`;
        const nearEntry = stated(trade.entry_price) && Math.abs(y - panel.yOf(Number(trade.entry_price))) < 15;
        const nearExit = stated(trade.exit_price) && Math.abs(y - panel.yOf(Number(trade.exit_price))) < 15;
        const offset = nearEntry || nearExit ? -5 : index % 2 ? 15 : 11;
        placeLabel([
          { x: at + 2, y: y + offset, anchor: "start" },
          { x: at + 2, y: y - (offset < 0 ? -14 : 14), anchor: "start" },
          { x: at + 2, y: y + offset + 16, anchor: "start" },
          { x: at + 2, y: y - 22, anchor: "start" },
          { x: at + 2, y: y + offset + 30, anchor: "start" },
          { x: at + 2, y: y - 36, anchor: "start" },
          { x: paneRight - 2, y: y + offset, anchor: "end" }
        ], label, INK.stop, 9.5);
      }
    });
  }

  // The three legs, where they closed: the bar that held the level, the bar that left it, and the bar that came back
  // across it. The numbered circle is a label and the close is its point. While the point is clear the badge stands on
  // it; where another mark or label is already there - and two legs can close one candle and a few points apart - the
  // badge steps to the nearest free place and a hairline joins it to its own point, so no number is printed through a
  // neighbouring leg's circle. A reclaim that did not finish across the level is drawn hollow and struck, so an
  // incomplete sequence cannot be read as the leg that completed it.
  const circle = (x, y, { r = 8.5, stroke = INK.ink, dash = "", fill = "#ffffff" } = {}) =>
    parts.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="1.6"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`);
  const legMark = mark => {
    const stroke = mark.passed ? mark.colour : INK.faint;
    // A badge is 17 px square, and two of them a pixel apart read as one: the test asks for a 2 px margin as well.
    const box = (x, y) => ({ x: x - 10.5, y: y - 10.5, width: 21, height: 21 });
    const spot = [
      [0, 0], [0, -18], [0, 20], [-18, 0], [18, 0], [-15, -15], [15, -15], [-15, 17], [15, 17], [0, -34], [0, 36]
    ]
      .map(([dx, dy]) => ({ x: mark.x + dx, y: mark.y + dy, dx, dy }))
      .filter(candidate => candidate.x - 8.5 >= paneLeft - 1 && candidate.x + 8.5 <= paneRight + 1
        && candidate.y - 8.5 >= mark.panel.top - 1 && candidate.y + 8.5 <= mark.panel.bottom + 1)
      // Its own point is the one box the badge may stand on: every other mark, badge and label is stepped around.
      .find(candidate => clear(box(candidate.x, candidate.y), mark.dot))
      || { x: mark.x, y: mark.y, dx: 0, dy: 0 };
    if (spot.dx !== 0 || spot.dy !== 0) {
      circle(mark.x, mark.y, { r: 2.6, stroke, fill: stroke });
      line(mark.x, mark.y, spot.x, spot.y, stroke, 0.9);
    }
    circle(spot.x, spot.y, { r: 7.5, stroke, dash: mark.passed ? "" : "2 2" });
    text(spot.x, spot.y + 3.5, mark.passed ? mark.glyph : "\u00d7", stroke, 10.5, "middle");
    register(spot.x - 8.5, spot.y - 8.5, 17, 17);
  };
  for (const mark of legMarks) legMark(mark);

  // The account's own fill and exit: a triangle at the price each happened at, with its own instant, so the signal the
  // legs describe and the entry the account actually got are two different marks on the same chart.
  const marker = (panel, index, price, up, colour, label) => {
    const x = panel.xBar(index);
    const y = panel.yOf(price);
    const tip = up ? y - 12 : y + 12;
    parts.push(`<path d="M ${x.toFixed(1)} ${tip.toFixed(1)} l 6 ${up ? 10 : -10} l -12 0 z" fill="${colour}"/>`);
    const candidates = up
      ? [{ x, y: y - 17 }, { x: x - 9, y: y + 4, anchor: "end" }, { x: x + 9, y: y + 4, anchor: "start" }, { x, y: y + 22 }, { x, y: y - 30 }, { x: x - 9, y: y - 14, anchor: "end" }, { x, y: y - 44 }, { x, y: y + 48 }, { x: x - 9, y: y + 22, anchor: "end" }, { x: x + 9, y: y + 22, anchor: "start" }]
      : [{ x, y: y + 26 }, { x: x + 9, y: y + 4, anchor: "start" }, { x: x - 9, y: y + 4, anchor: "end" }, { x, y: y - 17 }, { x, y: y + 39 }, { x: x + 9, y: y + 18, anchor: "start" }, { x, y: y + 52 }, { x, y: y - 30 }, { x: x - 9, y: y + 22, anchor: "end" }];
    placeLabel(candidates, label, colour);
  };
  if (fillIndex !== -1) {
    const panel = geom.find(item => fillIndex >= item.start && fillIndex < item.end);
    if (panel && stated(trade.entry_price)) marker(panel, fillIndex, Number(trade.entry_price), true, INK.navy, "fill");
  }
  if (exitIndex !== -1 && !isOpen && stated(trade.exit_price)) {
    const panel = geom.find(item => exitIndex >= item.start && exitIndex < item.end);
    if (panel) marker(panel, exitIndex, Number(trade.exit_price), false, INK.mid, "exit");
  }

  // A position that had not closed has no exit bar: the last candle the snapshot published is marked, with the price
  // the account was carrying, so the chart ends where the review ends rather than where a trade did. A position that
  // has closed since carries no current price, and marking it at 0.00 would draw it off the pane: it gets no marker.
  if (isOpen && Number.isFinite(carriedPrice)) {
    const panel = geom[geom.length - 1];
    const index = bars.length - 1;
    const x = panel.xBar(index);
    const y = panel.yOf(carriedPrice);
    line(Math.max(paneLeft, x - 300), y, x, y, INK.navy, 1.2, "3 3");
    circle(x, y, { r: 6, stroke: INK.navy });
    placeLabel([{ x: paneRight, y: y - 12, anchor: "end" }, { x: paneRight, y: y + 22, anchor: "end" }, { x: paneRight, y: y - 26, anchor: "end" }, { x: paneRight, y: y + 36, anchor: "end" }], "open", INK.navy);
  }

  // One small dot and an R for each verified later re-entry, at its own fill instant and price. Nothing else of that
  // trade is drawn: no entry line, no exit, no stop, no target, no box - its own page carries all of that. The dot was
  // reserved before the first label was placed, so no label already on the chart can stand on it; the R is placed here
  // against the same list.
  for (const point of reentryMarks) {
    circle(point.x, point.y, { r: 3.4, stroke: INK.ink });
    placeLabel([{ x: point.x, y: point.y - 8 }, { x: point.x, y: point.y + 15 }, { x: point.x + 7, y: point.y + 4, anchor: "start" }, { x: point.x - 7, y: point.y + 4, anchor: "end" }, { x: point.x, y: point.y - 20 }, { x: point.x, y: point.y + 27 }], "R", INK.ink, 9.5);
  }

  // The cutoff, drawn only where the published series ran past it: the chart then ends where the window ends, not at
  // whichever candle the snapshot happened to carry.
  if (win.capped_at_cutoff) {
    const panel = geom[geom.length - 1];
    const x = paneRight - 0.5;
    line(x, panel.top, x, panel.bottom, INK.faint, 1, "4 4");
    text(x - 4, panel.top - 4, "cutoff 21:00 London", INK.faint, 10, "end");
  }

  // The time axis of each pane, labelled inward where a label would otherwise be clipped by the box.
  for (const panel of geom) {
    const every = Math.max(1, Math.round((panel.end - panel.start) / 5));
    for (let index = panel.start; index < panel.end; index += 1) {
      if ((index - panel.start) % every !== 0) continue;
      const x = panel.xBar(index);
      const anchor = x + 20 > CHART_WIDTH ? "end" : x - 20 < 0 ? "start" : "middle";
      text(x, panel.bottom + 15, hhmm(bars[index].time_utc), INK.faint, 10.5, anchor);
    }
  }

  return `<svg viewBox="0 0 ${CHART_WIDTH} ${CHART_HEIGHT}" width="${CHART_WIDTH}" height="${CHART_HEIGHT}" role="img" aria-label="candles, level, stop path, target, fill, exit and the three legs">${parts.join("")}</svg>`;
}

// What the chart draws, stated under it in one line: how many candles, which side of the trade they cover, and - where
// the published series could not cover the request - how many are missing rather than implied.
function chartCoverage(caseDoc) {
  const win = caseDoc.window || {};
  const bars = Array.isArray(caseDoc.bars) ? caseDoc.bars : [];
  if (!bars.length) return "No M5 candle was published for this window.";
  const last = bars[bars.length - 1];
  const from = hhmm(win.from);
  const to = hhmm(new Date(Date.parse(last.time_utc) + BAR_MS).toISOString());
  const open = caseDoc.status === "open";
  const trade = Math.max(0, Number(win.bars) - Number(win.before_fill) - Number(win.after_exit));
  const pieces = [
    `${win.bars} M5 candle${win.bars === 1 ? "" : "s"} · ${from}–${to} UTC`,
    `${win.before_fill} before the fill`,
    trade ? `${trade} in the ${open ? "position" : "trade"}` : null,
    !open && win.after_exit ? `${win.after_exit} after the exit` : null
  ].filter(Boolean);
  // An open position has no exit to have fifty candles after: its chart ends at the snapshot, or at the cutoff, and the
  // line says which. A closed trade states the candles it is short of on either side, because the series ran out.
  if (open) {
    pieces.push(win.capped_at_cutoff
      ? "cut at 21:00 London"
      : `the snapshot ends at ${hhmm(caseDoc.trade.last_seen_utc)}Z, before the cutoff`);
  } else {
    if (Number(win.missing_before) > 0) pieces.push(`only ${win.available_before} of the ${win.requested_before} candles before the fill were published`);
    if (Number(win.missing_after) > 0) pieces.push(`only ${win.available_after} of the ${win.requested_after} candles after the exit were published`);
    if (win.capped_at_cutoff) pieces.push("cut at 21:00 London");
  }
  return pieces.join(" · ");
}


// --- the facts a page states ------------------------------------------------------------------------------------

// The two checks as two badges, so a page can no longer be read as "valid" while its own second check failed.
const CHECK_WORD = { complete: "COMPLETE", incomplete: "NOT COMPLETE", unstated: "NOT STATED" };

function verdictBadges(caseDoc) {
  const { sequence, level } = caseDoc;
  const inferred = level && level.provisional ? " · LINE INFERRED" : "";
  const fill = sequence.at_fill;
  const placed = sequence.at_placement;
  const fillBadge = {
    label: `BEFORE FILL ${fill.verdict === "unstated" ? "NOT ASSESSED" : CHECK_WORD[fill.verdict]}${inferred}`,
    tone: fill.verdict === "complete" ? "green" : fill.verdict === "incomplete" ? (inferred ? "gold" : "red") : "gold"
  };
  const placeBadge = placed.assessed
    ? { label: `BEFORE PLACING ${CHECK_WORD[placed.verdict]}${inferred}`, tone: placed.verdict === "complete" ? "green" : "red" }
    : { label: "BEFORE PLACING NOT STATED", tone: "gold" };
  return [fillBadge, placeBadge];
}

// The full sentence about the sequence, kept for callers that want it and for the readings behind the case JSON. The
// page states the three legs once, in the chart's own numbered key, and does not repeat them in prose.
function sequenceSentence(caseDoc) {
  const { sequence, level, trade } = caseDoc;
  const digits = trade.digits ?? 2;
  if (level.price === null) return `No level can be named for this fill, so the three legs are not read: ${level.reason}.`;
  const at = bar => (bar ? `${hhmm(bar.time_utc)} (${fmt(bar.close, digits)})` : null);
  if (sequence.complete) {
    return `Held at ${at(sequence.held)}, left at ${at(sequence.excursion)} by ${pointsText(sequence.excursion_points)} of the instrument's grid, and reclaimed at ${at(sequence.reclaim)} by ${pointsText(sequence.reclaim_beyond_points)} back across the line - all three inside the ${sequence.session || "session"} session, and all three finished before the fill.`;
  }
  if (sequence.missing === "excursion") {
    return `The level was never left: no close in this session finished a point beyond ${fmt(level.price, digits)} before the newest close came back to it, so the sequence has no second leg and the fill had nothing behind it.`;
  }
  if (sequence.missing === "held") {
    return `The level was never held first: price only ever approached ${fmt(level.price, digits)} from the far side, so the move that left it was the first crossing rather than a reclaim.`;
  }
  return `The sequence had not finished when the account filled: the newest completed close before the fill, at ${at(sequence.reclaim)}, had not closed back across ${fmt(level.price, digits)} by a point, so the reclaim leg is missing.`;
}

// The sentence beside the two checks, composed from the measured instants so the difference between the readings is
// stated in words rather than left for the reader to derive from two rows of a table.
function checksSentence(caseDoc) {
  const { sequence, level, trade } = caseDoc;
  const digits = trade.digits ?? 2;
  const fill = sequence.at_fill;
  const placed = sequence.at_placement;
  if (level.price === null) return `No level can be named for this fill, so neither check can be made: ${level.reason}.`;
  const at = record => (record.when_utc ? hhmm(record.when_utc) : "\u2014");
  if (!placed.assessed) {
    return `Only the first check is made: the instant the limit was placed is not stated, so whether the order rested before the sequence completed is not stated either. At the fill the sequence was ${fill.complete ? "complete" : "not complete"}.`;
  }
  if (fill.complete && placed.complete) {
    return `The sequence was complete at ${at(placed)}, when the limit was placed, and still complete at ${at(fill)}, when the account filled: both checks pass.`;
  }
  if (fill.complete && !placed.complete) {
    const reclaimMs = fill.reclaim?.time_utc ? Date.parse(fill.reclaim.time_utc) + BAR_MS : null;
    const gap = reclaimMs === null || !Number.isFinite(Date.parse(placed.when_utc)) ? null : Math.round((reclaimMs - Date.parse(placed.when_utc)) / 60000);
    return `The limit was placed at ${at(placed)}${gap === null ? "" : `, ${gap} minutes before the sequence completed`}; the sequence completed at ${fill.reclaim ? `${hhmm(fill.reclaim.time_utc)} (its reclaim close at ${fmt(fill.reclaim.close, digits)})` : "a later close"} and the account filled at ${at(fill)}. The rule held at the fill and not at the placement: two different checks, and the page states both.`;
  }
  if (!fill.complete) {
    const why = fill.missing === "excursion"
      ? `the level was never left, so the sequence had no second leg at ${fmt(level.price, digits)}`
      : fill.missing === "held"
        ? `the level was never held first, so the move that left it was the first crossing rather than a reclaim`
        : `the newest completed close before the fill had not finished back across ${fmt(level.price, digits)}`;
    return `At the fill the sequence was not complete: ${why}. The order was placed at ${at(placed)}, and the reading there was ${placed.complete ? "complete" : "not complete"}.`;
  }
  return `The sequence was complete at the placement and not at the fill: the newest close before the fill had given ${fmt(level.price, digits)} back.`;
}

// The two checks in one line: the table above it carries each reading's own instant and verdict, so the line only says
// what the pair amounts to.
function checksShort(caseDoc) {
  const { sequence, level } = caseDoc;
  const fill = sequence.at_fill;
  const placed = sequence.at_placement;
  if (level.price === null) return "Neither check can be made: no marked level is tied to this fill.";
  if (!placed.assessed) return `Only the fill check is made: the instant the limit was placed is not stated. At the fill the signal was ${fill.complete ? "complete" : "not complete"}.`;
  if (fill.complete && placed.complete) return "Complete at the placing and again at the fill.";
  if (fill.complete && !placed.complete) {
    const reclaimMs = fill.reclaim?.time_utc ? Date.parse(fill.reclaim.time_utc) + BAR_MS : null;
    const gap = reclaimMs === null || !Number.isFinite(Date.parse(placed.when_utc)) ? null : Math.round((reclaimMs - Date.parse(placed.when_utc)) / 60000);
    return `The limit rested at ${hhmm(placed.when_utc)}Z${gap === null ? "" : `, ${gap} minutes before the signal completed`}: complete at the fill, not at the placing.`;
  }
  const missing = fill.missing === "held" ? "no held line" : fill.missing === "excursion" ? "no move off the level" : "no reclaim";
  return `Not complete at the fill (${missing}): the order was placed at ${hhmm(placed.when_utc)}Z and the reading there was ${placed.complete ? "complete" : "not complete"}.`;
}

// The two checks side by side, which is the whole point of the page: "the sequence was complete before the account
// filled" and "the sequence was complete before the limit was placed" are different statements, and a trade can pass
// the first and fail the second - the 2026-11-30 review turned on exactly that.
function checksBlock(caseDoc) {
  const { sequence, trade } = caseDoc;
  const digits = trade.digits ?? 2;
  const reading = record => {
    if (!record.assessed) return record.reason || "";
    if (record.complete) return record.reclaim ? `reclaim ${hhmm(record.reclaim.time_utc)}Z at ${fmt(record.reclaim.close, digits)}` : "complete";
    if (record.missing) return `missing leg: ${record.missing}`;
    return record.reclaim ? `newest close ${hhmm(record.reclaim.time_utc)}Z at ${fmt(record.reclaim.close, digits)}` : "";
  };
  const row = (name, record) => `<tr>
    <td class="check-name">${esc(name)}</td>
    <td class="check-when">${record.when_utc ? esc(stamp(record.when_utc)) : "\u2014"}</td>
    <td class="check-verdict" style="color:${record.verdict === "complete" ? INK.green : record.verdict === "incomplete" ? INK.red : INK.muted}">${esc(CHECK_WORD[record.verdict] || String(record.verdict).toUpperCase())}</td>
    <td class="check-note">${esc(reading(record))}</td>
  </tr>`;
  return `<section class="block">
    <h2>Sequence: two checks</h2>
    <table class="checks"><thead><tr><th>check</th><th>at</th><th>verdict</th><th>reading</th></tr></thead><tbody>${row("before the fill", sequence.at_fill)}${row("before the order was placed", sequence.at_placement)}</tbody></table>
    <p class="rule">${esc(checksShort(caseDoc))}</p>
  </section>`;
}


// The numbered key under the chart: the one place the page explains what 1, 2 and 3 are, in the direction this trade
// took, with the bar each leg closed at. The wording follows the side - a long holds above its level and reclaims back
// above it, a short holds below and reclaims back below - because "held" and "reclaimed" without a side say nothing.
function chartKey(caseDoc) {
  const { sequence, level, trade, stops } = caseDoc;
  const digits = trade.digits ?? 2;
  const long = trade.side === "long";
  const heldSide = long ? "above" : "below";
  const leftSide = long ? "below" : "above";
  const backSide = long ? "above" : "below";
  const levelText = level.price === null ? "the level" : fmt(level.price, digits);
  const item = (number, verb, text, ok) =>
    `<li${ok ? "" : " class=\"gap\""}><b>${number} ${verb}</b> — ${esc(text)}</li>`;
  const legs = [
    item("1", "Held", sequence.held
      ? `the ${hhmm(sequence.held.time_utc)}Z close (${fmt(sequence.held.close, digits)}) stayed ${heldSide} ${levelText}`
      : `no close stayed ${heldSide} ${levelText}`, Boolean(sequence.held)),
    item("2", "Left", sequence.excursion
      ? `the ${hhmm(sequence.excursion.time_utc)}Z close (${fmt(sequence.excursion.close, digits)}) finished ${leftSide}, ${sequence.excursion_points === null ? "a point" : pointsText(sequence.excursion_points)} past it`
      : `no close finished ${leftSide} ${levelText}`, Boolean(sequence.excursion)),
    item("3", "Reclaimed", sequence.reclaim
      ? sequence.complete
        ? `the ${hhmm(sequence.reclaim.time_utc)}Z close (${fmt(sequence.reclaim.close, digits)}) came back ${backSide}, ${sequence.reclaim_beyond_points === null ? "a point" : pointsText(sequence.reclaim_beyond_points)} across — the entry signal`
        : `the newest close before the fill (${hhmm(sequence.reclaim.time_utc)}Z at ${fmt(sequence.reclaim.close, digits)}) had not finished back ${backSide}`
      : `no close came back ${backSide} ${levelText}`, sequence.complete === true)
  ];
  // The marks, as one line: what was filled, where it left, what the step line is, and what an R means here.
  const marks = [];
  if (trade.entry_price !== null && trade.entry_price !== undefined) marks.push(`▲ fill ${fmt(trade.entry_price, digits)} at ${hhmm(trade.opened_utc)}Z`);
  if (trade.exit_price !== null && trade.exit_price !== undefined && caseDoc.status !== "open") marks.push(`▼ exit ${fmt(trade.exit_price, digits)} at ${hhmm(trade.closed_utc)}Z`);
  if (caseDoc.status === "open" && trade.current_price !== null && trade.current_price !== undefined) marks.push(`● open ${fmt(trade.current_price, digits)} at ${hhmm(trade.last_seen_utc)}Z`);
  if (stops && Array.isArray(stops.segments) && stops.segments.length) {
    marks.push(`step line: the stop, ${stops.drawn ? `${stops.drawn} amendment${stops.drawn === 1 ? "" : "s"}` : "no amendment recorded"}`);
  }
  if (Array.isArray(caseDoc.reentries) && caseDoc.reentries.length) marks.push("R = later re-entry taken");
  return `<div class="chart-key">
    <ol class="keys">${legs.join("")}</ol>
    <p class="marks">${marks.map(mark => esc(mark)).join(" · ")}</p>
  </div>`;
}


// What the page says about the entry: the account's own fill and instant, the line the fill belongs to, and the one-line
// conclusion the numbered key above has just shown. The three legs themselves are explained once, in that key.
function entryBlock(caseDoc) {
  const { level, sequence, trade } = caseDoc;
  const digits = trade.digits ?? 2;
  const long = trade.side === "long";
  const levelText = level.price === null
    ? `No marked level is tied to this fill — ${esc(level.reason || "the ladder does not say which line it belongs to")}.`
    : `Level <b>${fmt(level.price, digits)}</b> — the nearest marked L2L to the fill, ${fmt(level.distance, digits)} away${level.provisional ? `, with another mark only ${fmt(level.next_gap, digits)} away: the line is inferred` : ""}.`;
  const conclusion = level.price === null
    ? "The signal is not read."
    : sequence.complete
      ? `The signal was complete before the fill, and the ${long ? "buy" : "sell"} was the account's own.`
      : "The signal was not complete at the fill.";
  return `<section class="block">
    <h2>Entry</h2>
    <p class="lead">${long ? "Bought" : "Sold"} ${esc(String(trade.volume))} lot at <b>${fmt(trade.entry_price, digits)}</b> · fill <b>${esc(stamp(trade.opened_utc))}</b></p>
    <p class="line">${levelText}</p>
    <p class="rule">${esc(conclusion)}</p>
  </section>`;
}

// The stop's history as one compact statement: where it started, how many amendments the lane's own log accepted, where
// it ended up and when. The levels themselves are drawn as the step line on the chart; the long form of every row is in
// the case JSON. Where the log is not among the build's files, the page says the history is incomplete rather than
// printing the entry's stop as if it had never moved.
function stopsBlock(caseDoc) {
  const { trade, stops } = caseDoc;
  const digits = trade.digits ?? 2;
  const state = stops || {};
  const afterCutoff = Number(state.after_cutoff) || Number(caseDoc.moves_after_cutoff) || 0;
  const segments = Array.isArray(state.segments) ? state.segments : [];
  const last = segments.length ? segments[segments.length - 1] : null;
  const placed = Number.isFinite(Number(state.initial)) ? `<b>${fmt(state.initial, digits)}</b>` : "not stated";
  const amended = Number.isFinite(Number(state.drawn)) ? Number(state.drawn) : Number(state.accepted) || 0;
  const summary = amended
    ? `Placed ${placed} · ${amended} accepted amendment${amended === 1 ? "" : "s"} · last <b>${fmt(state.last, digits)}</b>${last ? ` from ${esc(stamp(last.from_utc))}` : ""}`
    : `Placed ${placed} · no amendment recorded for this ticket`;
  const notes = [];
  if (amended) notes.push("The levels are the stepped line on the chart.");
  if (Number(state.rejected)) notes.push(`${state.rejected} request${state.rejected === 1 ? "" : "s"} the broker refused ${state.rejected === 1 ? "is" : "are"} not drawn.`);
  if (Number(state.planned)) notes.push(`${state.planned} planned move${state.planned === 1 ? "" : "s"} never sent ${state.planned === 1 ? "is" : "are"} not drawn.`);
  if (afterCutoff) notes.push(`${afterCutoff} further move row${afterCutoff === 1 ? "" : "s"} for this ticket carr${afterCutoff === 1 ? "ies" : "y"} an instant at or after the cutoff and ${afterCutoff === 1 ? "is" : "are"} not on this page: this review ends at 21:00 London, and that row is the next window's.`);
  return `<section class="block">
    <h2>Stop history</h2>
    <p class="line">${summary}</p>
    ${notes.length ? `<p class="muted">${esc(notes.join(" "))}</p>` : ""}
    ${state.complete === false && state.note ? `<p class="warn">${esc(state.note)}</p>` : ""}
  </section>`;
}


// The evidence behind the exit's name, in one sentence: the distance from the placed prices, and - where the lane's log
// moved the stop - the level it was actually holding when the trade left. The exit's name itself is the one the case
// document carries (`exit.label`), and this sentence never contradicts it: it states the distances that produced it.
function exitReading(caseDoc) {
  const { trade, exit, stops } = caseDoc;
  const digits = trade.digits ?? 2;
  const exitPrice = Number(trade.exit_price);
  const stop = Number.isFinite(Number(trade.initial_stop)) ? Number(trade.initial_stop) : null;
  const target = Number.isFinite(Number(trade.target)) ? Number(trade.target) : null;
  const point = Number(trade.point);
  const grid = Number.isFinite(point) && point > 0 ? point : null;
  const distance = value => (grid ? pointsText(round(value / grid)) : String(round(value)));
  if (!Number.isFinite(exitPrice)) return "The account's record carries no exit price for this trade.";
  const fromStop = stop === null ? null : Math.abs(exitPrice - stop);
  const fromTarget = target === null ? null : Math.abs(exitPrice - target);
  const atExit = stopAt(stops, Date.parse(trade.closed_utc || ""));
  const moved = Number.isFinite(Number(atExit)) && stop !== null && Math.abs(Number(atExit) - stop) > 1e-9;
  const inForce = moved ? ` The stop in force at the exit was ${fmt(atExit, digits)}${stops && stops.segments.length ? ` (last amended ${stamp(stops.segments[stops.segments.length - 1].from_utc)})` : ""}, ${distance(Math.abs(exitPrice - Number(atExit)))} from it.` : "";
  if (exit.ending === "stop" && fromStop !== null) return `The exit ${fmt(exitPrice, digits)} is ${distance(fromStop)} from the stop ${fmt(stop, digits)} — within the tolerance this reading allows.${inForce}`;
  if (exit.ending === "target" && fromTarget !== null) return `The exit ${fmt(exitPrice, digits)} is ${distance(fromTarget)} from the take-profit ${fmt(target, digits)} — within the tolerance this reading allows.${inForce}`;
  const parts = [];
  if (fromStop !== null) parts.push(`${distance(fromStop)} from the record's stop ${fmt(stop, digits)}`);
  if (fromTarget !== null) parts.push(`${distance(fromTarget)} from the take-profit ${fmt(target, digits)}`);
  const basis = parts.length
    ? `The exit ${fmt(exitPrice, digits)} is ${parts.join(" and ")}: neither placed price is where this trade left, and the record states no reason it closed.`
    : `The exit ${fmt(exitPrice, digits)} is stated, but the record carries neither a stop nor a take-profit to read it against.`;
  return `${basis}${inForce}`;
}

// The exit: what happened, when, at what price, how long it was held - then the evidence for the name in one sentence.
// For a position the cutoff caught, the exit is the cutoff's own statement and no exit marker is drawn on its chart.
function exitBlock(caseDoc) {
  const { exit, trade, status } = caseDoc;
  const digits = trade.digits ?? 2;
  if (status === "open" && trade.later_close) {
    const closedSecs = Math.round((Date.parse(trade.later_close.time_utc || "") - Date.parse(trade.opened_utc || "")) / 1000);
    const after = trade.later_close.minutes_after_cutoff === null ? "after the cutoff" : `${trade.later_close.minutes_after_cutoff} minutes after the cutoff`;
    return `<section class="block">
      <h2>Exit reason</h2>
      <p class="lead"><b>Open at the cutoff, closed after it</b> at <b>${fmt(trade.later_close.price, digits)}</b> · <b>${esc(stamp(trade.later_close.time_utc))}</b> · ${esc(money(trade.later_close.net_profit))}</p>
      <p class="muted">${esc(`Closed ${after}, so that exit and its money belong to the next review. Held ${durationText(closedSecs)} in all.`)}</p>
    </section>`;
  }
  if (status === "open") {
    const carried = Number.isFinite(Number(trade.current_price)) ? fmt(Number(trade.current_price), digits) : "—";
    return `<section class="block">
      <h2>Exit reason</h2>
      <p class="lead"><b>Open at the cutoff</b> · carried <b>${carried}</b> · last seen <b>${esc(stamp(trade.last_seen_utc))}</b></p>
      <p class="muted">No exit has happened inside this window, so no exit reason is stated. The stop on the record is ${fmt(trade.initial_stop, digits)}, the take-profit ${fmt(trade.target, digits)}.</p>
    </section>`;
  }
  const price = Number.isFinite(Number(trade.exit_price)) ? fmt(Number(trade.exit_price), digits) : "\u2014";
  return `<section class="block">
    <h2>Exit reason</h2>
    <p class="lead"><b>${esc(exit.label)}</b> at <b>${price}</b> · <b>${esc(stamp(trade.closed_utc))}</b> · held ${esc(durationText(trade.duration_seconds))}</p>
    <p class="muted">${esc(exitReading(caseDoc))}</p>
  </section>`;
}


// The result: the money, then what it was made on. An open position states the figure it has and which instant that
// figure belongs to - the cutoff's own valuation only where the build holds one, otherwise the later read it does hold.
function resultBlock(caseDoc) {
  const { trade, status } = caseDoc;
  const digits = trade.digits ?? 2;
  const size = `${esc(String(trade.volume))} lot${Number(trade.volume) === 1 ? "" : "s"} · price risk ${trade.risk_points === null ? "\u2014" : `${trade.risk_points} points (${fmt(trade.risk, digits)})`}`;
  if (status === "open" && trade.later_close) {
    const net = Number(trade.later_close.net_profit);
    const colour = net < 0 ? INK.red : net > 0 ? INK.green : INK.muted;
    return `<section class="block">
      <h2>Result</h2>
      <p class="result" style="color:${colour}">${esc(money(trade.later_close.net_profit))} after the cutoff</p>
      <p class="muted">Not in this night's result: the position was open at 21:00 and closed at ${esc(stamp(trade.later_close.time_utc))}${trade.later_close.minutes_after_cutoff === null ? "" : `, ${trade.later_close.minutes_after_cutoff} minutes after the cutoff`}. The realised total counts only closes inside the window. ${size}.</p>
    </section>`;
  }
  if (status === "open") {
    const valuation = caseDoc.valuation || {};
    const later = valuation.available_at_cutoff !== true && Number.isFinite(Number(trade.floating)) && valuation.read_utc;
    const value = Number(trade.floating);
    const colour = value < 0 ? INK.red : value > 0 ? INK.green : INK.muted;
    const readGap = Number(valuation.minutes_after_cutoff);
    const readSide = readGap < 0 ? "before" : "after";
    const figure = valuation.available_at_cutoff === true
      ? `${esc(money(trade.floating))} open`
      : later
        ? `${esc(money(trade.floating))} ${readSide} the cutoff`
        : "cutoff P/L not stated";
    const explain = valuation.available_at_cutoff === true
      ? `Not realised: the position was still open at 21:00, and the figure is the snapshot's floating profit at that instant. Kept out of the realised total.`
      : later
        ? `Not the night's open P/L: no file in this build valued the position at 21:00, and the only read is ${stamp(valuation.read_utc)}, ${sideText(readGap)} the cutoff. Stated as that observation, never as the cutoff's.`
        : `Not realised and not valued: the position was still open at the cutoff, and no file in this build carries a floating figure for it.`;
    return `<section class="block">
      <h2>Result</h2>
      <p class="result" style="color:${colour}">${figure}</p>
      <p class="muted">${esc(explain)} ${size}.</p>
    </section>`;
  }
  const net = Number(trade.net_profit);
  const colour = net < 0 ? INK.red : net > 0 ? INK.green : INK.muted;
  return `<section class="block">
    <h2>Result</h2>
    <p class="result" style="color:${colour}">${esc(money(trade.net_profit))} net</p>
    <p class="muted">Profit ${esc(money(trade.profit))} · commission ${esc(money(trade.commission))} · swap ${esc(money(trade.swap))} · ${size}. No R multiple is stated: the record carries a price risk, not a money risk.</p>
  </section>`;
}


// The copy of this ticket on the relay's own account, stated compactly and never folded into the lane's money: the
// destination is a second account, and a page that added the two would report one night twice. The copy is described
// from its own record - its own fill, its own close, its own stop on file - and the lane's stop history is explicitly not
// drawn as the copy's, because the copier's document carries no amendment history for a copy.
function relayBlock(caseDoc) {
  const relay = caseDoc.relay;
  if (!relay) return "";
  const trade = caseDoc.trade;
  // A digit count of null is not a digit count of zero: `Number(null)` is 0 and would print a EURUSD stop as "1".
  const relayDigits = relay.digits === null || relay.digits === undefined || relay.digits === "" ? null : Number(relay.digits);
  const tradeDigits = trade.digits === null || trade.digits === undefined || trade.digits === "" ? null : Number(trade.digits);
  const digits = Number.isFinite(relayDigits) ? relayDigits : Number.isFinite(tradeDigits) ? tradeDigits : 2;
  const account = [relay.destination?.login ? `#${relay.destination.login}` : null, relay.destination?.environment || null].filter(Boolean).join(" ");
  const owned = `The copy is a trade on the destination account${account ? ` (${account})` : ""}, not this lane's, so its money is not in this lane's total.`;
  const own = relay.stop === null || relay.stop === undefined
    ? "The copy's own record states no stop."
    : `The copy's own stop on file is ${fmt(relay.stop, digits)}; the copier's document carries no amendment history, so the lane's step line is not the copy's.`;
  const size = relay.volume === null || relay.volume === undefined ? "" : ` · ${relay.volume} lot`;
  const prices = relay.price_open === null && relay.price_close === null ? "" : ` · ${fmt(relay.price_open, digits)} → ${fmt(relay.price_close, digits)}`;
  const earlier = Array.isArray(relay.cancelled) && relay.cancelled.length
    ? ` An earlier attempt (${relay.cancelled[0].position_id ? `#${relay.cancelled[0].position_id}` : `order #${relay.cancelled[0].order_id || "\u2014"}`}) was cancelled before it filled.`
    : "";
  if (relay.state === "copied_closed") {
    return `<section class="block">
      <h2>Relay: the cTrader copy</h2>
      <p class="lead"><b>#${esc(relay.position_id)}</b> copied <b>${esc(hhmm(relay.opened_utc))}Z</b> → closed <b>${esc(hhmm(relay.closed_utc))}Z</b> · <b>${esc(money(relay.net_profit))}</b> on the destination${esc(size)}${esc(prices)}</p>
      <p class="muted">Paired by the copier's own source-ticket record. ${esc(own)}${esc(earlier)} ${esc(owned)}</p>
    </section>`;
  }
  if (relay.state === "copied_closed_later") {
    return `<section class="block">
      <h2>Relay: the cTrader copy</h2>
      <p class="lead"><b>#${esc(relay.position_id)}</b> copied <b>${esc(hhmm(relay.opened_utc))}Z</b> · still open at the cutoff · closed <b>${esc(hhmm(relay.closed_utc))}Z</b> · <b>${esc(money(relay.net_profit))}</b></p>
      <p class="muted">The close is after this window, so it is stated and not counted - the same rule the lane's own ticket gets. ${esc(own)}${esc(earlier)} ${esc(owned)}</p>
    </section>`;
  }
  if (relay.state === "copied_open") {
    // The document marks no single position, but the account it read carries the whole open book's value; where that
    // value covers exactly the copies held open, the page states it as the account's own reading rather than silence.
    const openValue = Number.isFinite(Number(relay.floating)) && relay.floating_basis
      ? `The destination's own read at ${stamp(relay.floating_basis.read_utc)} puts its ${relay.floating_basis.open_positions} open positions at ${money(relay.floating)} in all (balance ${fmt(relay.floating_basis.balance, 2)}, equity ${fmt(relay.floating_basis.equity, 2)}${relay.floating_basis.estimated ? ", the equity an estimate in the document" : ""}), which is every copy the cutoff caught; the copier marks no one position, so no single copy's share of that is stated.`
      : "The document publishes no floating value for a position, so none is stated here.";
    return `<section class="block">
      <h2>Relay: the cTrader copy</h2>
      <p class="lead"><b>#${esc(relay.position_id)}</b> copied <b>${esc(hhmm(relay.opened_utc))}Z</b> · still open when the document was written, <b>${esc(stamp(relay.document_generated_utc))}</b>${esc(size)}</p>
      <p class="muted">${esc(openValue)} ${esc(own)}${esc(earlier)} ${esc(owned)}</p>
    </section>`;
  }

  if (relay.state === "cancelled") {
    // The instant the destination refused the copy is the mapping's own close instant, which is not when the copier
    // placed it: ticket 312219391 was placed at 10:42 and refused at 13:13, and a page that printed the first under
    // "cancelled" would date the refusal two and a half hours early.
    const refusedAt = relay.closed_utc || relay.copied_utc;
    const placedAt = relay.closed_utc && relay.copied_utc ? `, where the copier had placed it at ${stamp(relay.copied_utc)}` : "";
    return `<section class="block">
      <h2>Relay: the cTrader copy</h2>
      <p class="lead">The copier tried this ticket and the destination refused it: the copy${relay.order_id ? ` (order <b>#${esc(relay.order_id)}</b>)` : ""} was <b>cancelled</b> at <b>${esc(stamp(refusedAt))}</b>${esc(placedAt)}.</p>
      <p class="muted">A cancelled copy opened no position and made no money on the destination. The copier's own words: ${esc(relay.reason || "no detail was recorded")}.</p>
    </section>`;
  }
  if (relay.state === "copied_outside") {
    return `<section class="block">
      <h2>Relay: the cTrader copy</h2>
      <p class="lead"><b>#${esc(relay.position_id)}</b> copied <b>${esc(stamp(relay.copied_utc))}</b> · closed <b>${esc(stamp(relay.closed_utc))}</b> · <b>${esc(money(relay.net_profit))}</b></p>
      <p class="muted">Both instants fall outside this window, so the copy is stated for the record rather than counted in this night. ${esc(owned)}</p>
    </section>`;
  }
  if (relay.state === "working_order") {
    return `<section class="block">
      <h2>Relay: the cTrader copy</h2>
      <p class="lead">The relay holds this ticket as a working order (<b>#${esc(relay.order_id)}</b>) and the broker read no position for it: ${esc(relay.reason || "the copier's document states no reason")}.</p>
      <p class="muted">Nothing on this page states that the trade reached the cTrader account; it states what the copier's own document holds at ${esc(stamp(relay.document_generated_utc))}.</p>
    </section>`;
  }
  return `<section class="block">
    <h2>Relay: the cTrader copy</h2>
    <p class="lead">No copy of ticket ${esc(relay.source_ticket)} is in the relay's mapping store, so nothing on this page states that the trade reached the cTrader account.</p>
    <p class="muted">An absent row is not proof the copier did nothing: the store is the only record it keeps, and this page reads what is in it, as at ${esc(stamp(relay.document_generated_utc))}.${esc(earlier)}</p>
  </section>`;
}

const PAGE_CSS = `
  @page { size: A4 landscape; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #ffffff; color: ${INK.ink}; font-family: Georgia, "Times New Roman", serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .page { width: 1120px; height: 790px; padding: 26px 30px 22px; page-break-after: always; position: relative; overflow: hidden; background: #ffffff; }
  .page:last-child { page-break-after: auto; }
  header.top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1.5px solid ${INK.ink}; padding-bottom: 8px; }
  .kicker { font-family: ui-monospace, Menlo, monospace; font-size: 10.5px; letter-spacing: 0.12em; text-transform: uppercase; color: ${INK.muted}; }
  h1 { font-size: 21px; margin: 4px 0 2px; letter-spacing: -0.01em; }
  .sub { font-family: ui-monospace, Menlo, monospace; font-size: 11px; color: ${INK.muted}; }
  .badge { border: 1.4px solid ${INK.ink}; padding: 5px 10px; font-family: ui-monospace, Menlo, monospace; font-size: 10.5px; letter-spacing: 0.08em; text-transform: uppercase; }
  .badge.green { border-color: ${INK.green}; color: ${INK.green}; background: #eef5f0; }
  .badge.red { border-color: ${INK.red}; color: ${INK.red}; background: #fbeceb; }
  .badge.gold { border-color: ${INK.gold}; color: ${INK.gold}; background: #fbf4e4; }
  /* align-items: flex-start, because a stretched column reports the row's height rather than its own: the fit check
     below measures the column it has to shrink, and a stretched box never shrank (measured 2026-12-02, every page
     reported 2 px over at the floor). */
  .body { display: flex; gap: 16px; margin-top: 10px; align-items: flex-start; }
  .chart { width: 656px; flex: 0 0 656px; }
  .facts { flex: 1 1 auto; width: 380px; max-width: 380px; overflow: hidden; }
  .block { border-top: 1px solid ${INK.border}; padding: 5px 0 4px; }
  .block:first-child { border-top: 0; padding-top: 0; }
  h2 { font-family: ui-monospace, Menlo, monospace; font-size: 9.5px; letter-spacing: 0.14em; text-transform: uppercase; color: ${INK.muted}; margin: 0 0 3px; font-weight: 600; }
  p { margin: 0 0 3px; font-size: 10.5px; line-height: 1.36; }
  p.muted, .muted { color: ${INK.muted}; font-size: 9.5px; line-height: 1.34; }
  p.rule { color: ${INK.mid}; font-size: 9.5px; font-style: italic; line-height: 1.34; }
  .result { font-size: 16px; font-family: Georgia, serif; margin-bottom: 2px; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; font-family: ui-monospace, Menlo, monospace; font-size: 9px; }
  th { text-align: left; color: ${INK.faint}; font-weight: 500; text-transform: uppercase; letter-spacing: 0.06em; font-size: 8px; padding: 1px 3px; }
  td { padding: 1px 3px; border-top: 1px solid #efeae0; vertical-align: top; word-break: break-word; }
  .leg-n { color: ${INK.faint}; width: 10px; }
  .leg-name { width: 86px; }
  .leg-when { width: 40px; }
/* The five stop-move columns, sized here because table-layout: fixed splits an unsized table into five equal slivers
   and the rule cell - the only one carrying a sentence - then reads one word to a line (2026-12-01, page 4). */
.moves th:nth-child(1) { width: 40px; }
.moves th:nth-child(2), .moves th:nth-child(3) { width: 42px; }
.moves th:nth-child(4) { width: 34px; }
  .leg-close { width: 44px; text-align: right; }
  .leg-extra { color: ${INK.muted}; font-size: 8.5px; width: 52px; }
  .leg-mark { width: 10px; text-align: right; }
  footer { position: absolute; left: 30px; right: 30px; bottom: 14px; border-top: 1px solid ${INK.border}; padding-top: 6px; display: flex; justify-content: space-between; font-family: ui-monospace, Menlo, monospace; font-size: 9px; color: ${INK.faint}; }
  .summary-row { display: flex; justify-content: space-between; font-family: ui-monospace, Menlo, monospace; font-size: 10.5px; padding: 4px 0; border-top: 1px solid #efeae0; }
  .summary-row b { font-weight: 600; }
  .cover-note { font-size: 11px; line-height: 1.4; max-width: 900px; }
  .cover-note p { font-size: 11px; }
  .cover-facts { font-family: ui-monospace, Menlo, monospace; font-size: 10px; line-height: 1.5; }
/* The two checks: a fixed table, because table-layout: fixed gives an unsized four-column table four equal slivers and
   the verdict then wraps to one word a line. */
  .checks th:nth-child(1) { width: 96px; }
  .checks th:nth-child(2) { width: 62px; }
  .checks th:nth-child(3) { width: 68px; }
  .check-note { color: ${INK.muted}; font-size: 8.5px; }
  .check-verdict { font-size: 8px; letter-spacing: 0.03em; }
  .badges { display: flex; flex-direction: column; gap: 4px; align-items: flex-end; }
  .lane-head { display: flex; justify-content: space-between; font-family: ui-monospace, Menlo, monospace; font-size: 10px; letter-spacing: 0.1em; text-transform: uppercase; color: ${INK.mid}; margin: 9px 0 2px; border-bottom: 1px solid ${INK.border}; padding-bottom: 2px; }
  .lane-note { font-family: ui-monospace, Menlo, monospace; font-size: 9px; color: ${INK.red}; margin: 2px 0 0; }
  .lane-note.quiet { color: ${INK.muted}; }
  /* The cover's per-lane notes sit under the table, one per line: they are short and monospaced, and two columns made
     every one of them wrap instead of saving height. */
  .cover-notes { margin-top: 4px; }
  .cover-notes .lane-note { margin-top: 1px; }
  .coverage { font-size: 9.5px; }
  .coverage th:nth-child(1) { width: 74px; }
  .coverage th:nth-child(2) { width: 150px; }
  .coverage th:nth-child(3) { width: 96px; }
  .coverage th:nth-child(4), .coverage th:nth-child(5) { width: 56px; }
  .coverage th:nth-child(6) { width: 62px; }
  .coverage td.num { text-align: right; }
  /* A trade page leads with what it was and what it did: the direction in words and in a symbol, the closed result, or
     the fact that the position was still open at the cutoff. Colour is never the only carrier of either. */
  h1 .dir { display: inline-block; font-family: ui-monospace, Menlo, monospace; font-size: 14px; letter-spacing: 0.08em; padding: 2px 8px 3px; vertical-align: 3px; color: #ffffff; }
  h1 .dir.long { background: ${INK.green}; }
  h1 .dir.short { background: ${INK.red}; }
  .headright { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; text-align: right; }
  .net { font-family: Georgia, serif; font-size: 25px; line-height: 1.05; }
  .net.negative { color: ${INK.red}; }
  .net.positive { color: ${INK.green}; }
  .net.flat { color: ${INK.muted}; }
  .netcap { font-family: ui-monospace, Menlo, monospace; font-size: 8.5px; text-transform: uppercase; letter-spacing: 0.1em; color: ${INK.muted}; }
  .state { font-family: ui-monospace, Menlo, monospace; font-size: 12.5px; letter-spacing: 0.08em; text-transform: uppercase; color: ${INK.gold}; border: 1.4px solid ${INK.gold}; padding: 3px 8px; background: #fbf4e4; }
  .badges { display: flex; flex-direction: row; gap: 4px; align-items: flex-end; margin-top: 3px; }
  .badges .badge { font-size: 8px; padding: 2px 6px; letter-spacing: 0.06em; }
  .chart svg { display: block; }
  .chart-key { border-top: 1px solid ${INK.border}; margin-top: 2px; padding-top: 4px; }
  .keys { margin: 0; padding: 0; list-style: none; }
  .keys li { font-size: 9.5px; line-height: 1.32; color: ${INK.mid}; }
  .keys li b { font-family: ui-monospace, Menlo, monospace; letter-spacing: 0.04em; color: ${INK.ink}; }
  .keys li.gap { color: ${INK.red}; }
  .marks { margin: 3px 0 0; font-family: ui-monospace, Menlo, monospace; font-size: 8.5px; color: ${INK.muted}; }
  .chart-caption { margin: 2px 0 0; font-family: ui-monospace, Menlo, monospace; font-size: 8.5px; color: ${INK.faint}; }
  p.lead { font-size: 12px; line-height: 1.34; }
  p.warn { margin: 2px 0 0; font-size: 9px; line-height: 1.32; color: ${INK.gold}; font-style: italic; }
`;


// One trade's page. It leads with what the trade was and what it did - instrument, direction in words and a symbol, lane
// and account, and the closed result or the fact that it was open at the cutoff - then sets the chart and its numbered
// key on the left and the facts on the right. Every filename and the long form of every caveat is in the case JSON
// beside the PDF, not here.
function pageHtml(caseDoc, { index, total, generatedAt, window: win = null }) {
  const { trade, lane } = caseDoc;
  const badges = verdictBadges(caseDoc);
  const long = trade.side === "long";
  const digits = trade.digits ?? 2;
  const computed = Number(trade.net_profit);
  const tone = !Number.isFinite(computed) ? "flat" : computed < 0 ? "negative" : computed > 0 ? "positive" : "flat";
  // An open position's headline is that it is open, and the figure beneath it says which instant the figure belongs to -
  // the cutoff's own valuation only where the build holds one.
  const floating = caseDoc.valuation || {};
  const openNote = caseDoc.status !== "open"
    ? `<div class="netcap">closed result · net of costs</div>`
    : Number.isFinite(Number(trade.floating))
      ? `<div class="netcap">${esc(money(trade.floating))} ${floating.available_at_cutoff === true ? "open at the cutoff" : `${Number(floating.minutes_after_cutoff) < 0 ? "before" : "after"} the cutoff`}</div>`
      : `<div class="netcap">open P/L not stated</div>`;
  const headline = caseDoc.status === "open"
    ? `<div class="state">Open at the cutoff</div>`
    : `<div class="net ${tone}">${esc(money(trade.net_profit))}</div>`;
  const carried = caseDoc.coverage.opened_before_window ? " · opened before this window" : "";
  const later = caseDoc.coverage.closed_after_cutoff ? " · closed after the cutoff" : "";
  const sub = [
    `ticket ${trade.ticket}`,
    `${trade.volume} lot`,
    `filled ${stamp(trade.opened_utc)}`,
    caseDoc.status === "open" ? "open at the cutoff" : `closed ${stamp(trade.closed_utc)}`
  ].filter(Boolean).join(" · ");
  return `<section class="page">
    <header class="top">
      <div>
        <div class="kicker">${esc([lane.id, lane.label, lane.account, win ? `${dayMonth(win.from_utc)} ${hhmm(win.from_utc)}Z – ${dayMonth(win.to_utc)} ${hhmm(win.to_utc)}Z` : null].filter(Boolean).join(" · "))}</div>
        <h1>${esc(trade.symbol)} <span class="dir ${long ? "long" : "short"}">${long ? "\u25b2 BUY / LONG" : "\u25bc SELL / SHORT"}</span></h1>
        <div class="sub">${esc(sub)}${esc(carried)}${esc(later)}</div>
      </div>
      <div class="headright">
        ${headline}
        ${openNote}
        <div class="badges">${badges.map(badge => `<div class="badge ${badge.tone}">${esc(badge.label)}</div>`).join("")}</div>
      </div>
    </header>
    <div class="body">
      <div class="chart">
        ${chartSvg(caseDoc)}
        ${chartKey(caseDoc)}
        <p class="chart-caption">${esc(chartCoverage(caseDoc))}</p>
      </div>
      <div class="facts">
        ${entryBlock(caseDoc)}
        ${checksBlock(caseDoc)}
        ${stopsBlock(caseDoc)}
        ${exitBlock(caseDoc)}
        ${resultBlock(caseDoc)}
        ${relayBlock(caseDoc)}
      </div>
    </div>
    <footer>
      <span>${esc(`read-only · built ${stamp(generatedAt)}`)}</span>
      <span>${esc(`page ${index} of ${total}`)}</span>
    </footer>
  </section>`;
}

// The gaps a reader has to be told about, collected into one paragraph on the cover rather than left in the per-lane
// notes. A document whose open P/L is missing, whose placement instants are unstated or whose relay record stops before
// the cutoff is still worth reading, and it is only honest if it says so where its sums are stated. Each sentence names
// the ticket and the artifact, so the next build knows what to look for.
function evidenceGaps(lanes, totals, relay) {
  const gaps = [];
  if (totals.open > 0 && totals.floating === null) {
    const later = totals.later_observation;
    // One line where the cover's Money paragraph already carries the arithmetic: this paragraph exists to say which
    // positions have no cutoff value at all, not to state the later read a second time.
    gaps.push(`No position was valued at 21:00, so the night's open P/L is NOT STATED: the ${totals.open} position${totals.open === 1 ? "" : "s"} open at the cutoff carry${totals.open === 1 ? "s" : ""} only the ${later ? `${stamp(later.read_utc)} reading, ${sideText(later.minutes_after_cutoff)} the cutoff (${later.lanes.join(", ")})` : "later reading this build holds"}, and that is not the cutoff's value.`);
  }
  const unstated = lanes
    .filter(lane => lane.available)
    .flatMap(lane => lane.cases.filter(entry => entry.sequence.at_placement.assessed !== true).map(entry => ({ lane: lane.id, ticket: entry.trade.ticket })));
  if (unstated.length) {
    // Counted per lane rather than listed ticket by ticket: twenty tickets is most of a line per ticket on a cover whose
    // other sentences are the ones a reader needs, and each page already carries its own badge.
    const byLane = [...new Set(unstated.map(entry => entry.lane))].map(id => {
      const count = unstated.filter(entry => entry.lane === id).length;
      return `${id} (${count})`;
    });
    gaps.push(`Whether the order rested before the sequence completed is NOT STATED for ${unstated.length} ticket${unstated.length === 1 ? "" : "s"} - ${byLane.join(", ")}: no trader state from ${unstated.map(entry => entry.lane).filter((id, index, all) => all.indexOf(id) === index).join(", ")} was among the files this review was built from.`);
  }
  const noLevel = lanes
    .filter(lane => lane.available)
    .flatMap(lane => lane.cases.filter(entry => entry.level.price === null).map(entry => `${lane.id} ticket ${entry.trade.ticket}`));
  if (noLevel.length) gaps.push(`No marked level can be tied to ${noLevel.join(", ")}, so no sequence is stated there and that chart carries no line.`);
  const late = lanes
    .filter(lane => lane.available)
    .flatMap(lane => lane.cases.filter(entry => entry.trade.later_close).map(entry => `${lane.id} ticket ${entry.trade.ticket}, closed ${stamp(entry.trade.later_close.time_utc)} for ${money(entry.trade.later_close.net_profit)}`));
  if (late.length) gaps.push(`${late.length} position${late.length === 1 ? " was" : "s were"} open at the cutoff and ${late.length === 1 ? "has" : "have"} closed since (${late.join("; ")}): the close and its money are outside this window and are not in the realised total.`);
  if (relay && relay.available) {
    if (relay.complete === false) {
      gaps.push(`The relay's record is not whole for this window: ${relay.gaps && relay.gaps.length ? relay.gaps.join("; ") : "the copier's document does not state a close for every copy this window carries"}.`);
    }
  } else if (relay) {
    gaps.push("The relay is not on this review: no copier document was supplied, so nothing here states whether any ticket reached the cTrader account.");
  }
  return gaps;
}

// The cover: exactly which window was covered and what each lane published or failed to publish. A lane with no
// snapshot is a row on this table with the reason beside it, never a silence, and realised money is never mixed with
// the floating profit of positions that had not closed.
function coverHtml(lanes, { window: win, generatedAt, levelsPath, lanesPath, missedDays = [], totals, relay = null, revised = false }) {
  const laneRows = lanes.map(lane => `<tr>
    <td>${esc(lane.id)}${lane.enabled === false ? " · disabled" : ""}</td>
    <td>${esc(lane.account || "—")}</td>
    <td>${lane.available ? esc(`${dayMonth(lane.snapshot_utc)} ${hhmm(lane.snapshot_utc)}Z`) : "not published"}</td>
    <td class="num">${lane.available ? lane.counts.closed : "—"}</td>
    <td class="num">${lane.available ? lane.counts.open : "—"}</td>
    <td class="num">${lane.available ? esc(money(lane.realised)) : "—"}</td>
    <td class="num">${lane.available ? (lane.floating === null ? "not stated" : esc(money(lane.floating))) : "—"}</td>
  </tr>`).join("");
  // The relay is a row on this table because it is a fourth account with money of its own, and a cover that named
  // only the three lanes would leave the owner unable to tell whether anything reached the cTrader account at all.
  // It is never one of the lanes: its realised figure is not in the totals above it. Its open copies have a figure only
  // where the destination published balance and equity at a read taken while exactly those copies were open, and that
  // figure is the whole open book's - so it is stated as such, never as one copy's P/L and never added to the lanes'.
  const relayDestination = relay && relay.available
    ? [relay.source_lane ? `${relay.source_lane} →` : null, relay.destination?.login ? `#${relay.destination.login}` : null, relay.destination?.environment || null].filter(Boolean).join(" ")
    : "—";
  const relayOpenCell = !relay || !relay.available
    ? "—"
    : relay.counts.open === 0
      ? "—"
      : relay.floating === null
        ? "not stated"
        : `${money(relay.floating)}${relay.floating_basis?.estimated ? " est" : ""}`;
  const relayRow = relay ? `<tr>
    <td>relay</td>
    <td>${esc(relayDestination)}</td>
    <td>${relay.available ? esc(stamp(relay.generated_utc)) : "not supplied"}</td>
    <td class="num">${relay.available ? relay.counts.closed : "—"}</td>
    <td class="num">${relay.available ? relay.counts.open : "—"}</td>
    <td class="num">${relay.available ? esc(money(relay.realised)) : "—"}</td>
    <td class="num">${esc(relayOpenCell)}</td>
  </tr>` : "";
  const notes = lanes
    .flatMap(lane => {
      const rows = [];
      if (lane.available && !lane.cases.length) {
        rows.push({ text: `${lane.id}: no trade was opened or closed in the window, and none was open at the cutoff`, quiet: true });
      }
      lane.notes.forEach(note => rows.push({ text: `${lane.id}: ${note}`, quiet: false }));
      return rows;
    })
    .map(row => `<p class="lane-note${row.quiet ? " quiet" : ""}">${esc(row.text)}</p>`)
    .join("");
  const relayNotes = relay
    ? relay.notes.map(note => `<p class="lane-note${note.quiet ? " quiet" : ""}">${esc(`relay: ${note.text}`)}</p>`).join("")
    : "";
  // One sentence of plain arithmetic the table's relay row cannot carry: the copies' money is on that account, and the
  // two figures are not the same night counted twice. This paragraph is set above the table, so it points down at it.
  const relayText = !relay || !relay.available
    ? "The cTrader account a lane is mirrored into is not on this review: no copier document was among the files it was built from, so no page states whether any ticket reached that account. Absent evidence is stated here rather than assumed either way."
    : `Lane ${relay.source_lane || "—"} is also mirrored into a cTrader account${relay.destination?.login ? ` (#${relay.destination.login}${relay.destination.environment ? `, ${relay.destination.environment}` : ""})` : ""} by a copier that keeps its own document. The relay row below the lanes is that account's own result on the copies, paired to the lane's tickets by the source ticket the copier recorded: each page on that lane states the destination position its ticket became, and the copies' money is never added to the lanes' totals, because it is a different account's.${lanes.filter(lane => lane.id !== relay.source_lane).length ? ` ${lanes.filter(lane => lane.id !== relay.source_lane).map(lane => lane.id).join(", ")} ${lanes.filter(lane => lane.id !== relay.source_lane).length === 1 ? "is" : "are"} not copied: the document names ${relay.source_lane || "one lane"} as its only source.` : ""}`;
  const badge = totals.unavailable
    ? { label: `${totals.unavailable} LANE${totals.unavailable === 1 ? "" : "S"} UNPUBLISHED`, tone: "gold" }
    : totals.open > 0 && totals.floating === null
      ? { label: "OPEN P/L NOT STATED", tone: "gold" }
      : { label: `${lanes.length} LANES IN`, tone: "green" };
  // The open figure is a snapshot's floating value, not a 21:00 mark: a catch-up build reads snapshots written hours
  // after the cutoff (the 2026-12-02 build read the 06:10Z one, 550 minutes after it). Where no snapshot was written at
  // the cutoff the figure is not stated at all, and the reading the build does hold is named as the later observation it
  // is - printing it as "open" is exactly how +6.72 was reported as the night's open P/L.
  const latestSnapshot = (() => {
    const ms = lanes.map(lane => Date.parse(lane.snapshot_utc || "")).filter(Number.isFinite);
    return ms.length ? new Date(Math.max(...ms)).toISOString() : null;
  })();
  const latestMinutes = latestSnapshot ? Math.round((Date.parse(latestSnapshot) - win.to_ms) / 60000) : null;
  const later = totals.later_observation;
  const openSentence = !totals.open
    ? "No position was open at the cutoff."
    : totals.floating === null
      ? `Open P/L is <b>NOT STATED</b> on ${totals.open} position${totals.open === 1 ? "" : "s"} that ${totals.open === 1 ? "was" : "were"} open at the cutoff: ${latestSnapshot ? `the snapshots this review was built from were written ${sideText(latestMinutes)} it` : "no snapshot was among its files"}, and none of them valued a position at 21:00${later ? `, so the only reading is ${esc(stamp(later.read_utc))}, ${esc(sideText(later.minutes_after_cutoff))} the cutoff, where ${later.positions === 1 ? "it showed" : "they showed"} ${esc(money(later.value))}` : ""}. That other reading is stated on the pages that carry it, as another instant's observation and never as the night's open P/L.`
      : `Open ${esc(money(totals.floating))} on ${totals.open} position${totals.open === 1 ? "" : "s"} that ${totals.open === 1 ? "was" : "were"} still open at the cutoff${latestSnapshot ? `, valued by the snapshot written ${esc(sideText(latestMinutes))} it` : ""}.`;
  const missed = missedDays.length
    ? `<p><b>Not delivered.</b> No review left the host for ${esc(missedDays.join(", "))}: the run at 21:00 London did not happen and the same evening's catch-up did not reach the mailbox either. ${missedDays.length === 1 ? "That day has" : "Those days have"} no emailed review, and this line is the record of it rather than a claim that nothing happened on ${missedDays.length === 1 ? "it" : "them"}.</p>`
    : "";
  // The gaps sit above the table rather than at the foot of the page: a reader who takes one figure from this document
  // should meet the sentences that say which figures it does not have before the table of the ones it does.
  const gaps = evidenceGaps(lanes, totals, relay);
  const gapText = gaps.length
    ? `<p><b>Evidence gaps.</b> ${gaps.map(gap => esc(gap)).join(" ")}</p>`
    : "";
  return `<section class="page">
    <header class="top">
      <div>
        <div class="kicker">${esc(`Daily trade review · ${lanes.map(lane => lane.id).join(" ")} · window ending ${win.to_london} Europe/London`)}</div>
        <h1>${esc(`The ${win.hours} hours to 21:00 London, ${win.day}`)}</h1>
        <div class="sub">${esc(`${totals.closed} closed · ${totals.open} open at the cutoff · realised ${money(totals.realised)} · open ${totals.floating === null ? "P/L not stated" : money(totals.floating)}`)}</div>
      </div>
      <div class="badge ${badge.tone}">${esc(badge.label)}</div>
    </header>
    <div class="body cover-body" style="display:block">
      <div class="cover-note">
        ${revised ? `<p><b>Revised presentation.</b> This is the ${esc(win.day)} window again - the same tickets, the same money, the same evidence and the same missing evidence as the report delivered for it - laid out to be read: direction first, then the entry, the exit and the stop's own path, with a verified later re-entry as one small mark. No trade was re-assessed and no figure changed.</p>` : ""}
        <p><b>Window.</b> ${esc(`${win.from_london} → ${win.to_london} Europe/London`)}; as instants,
        ${esc(`${stamp(win.from_utc)} → ${stamp(win.to_utc)}`)}, ${win.hours} hours. The cutoff is fixed at 21:00 London,
        not a calendar day: a trade is on this review when it was <b>opened or closed inside the window</b>, or was
        <b>still open at the cutoff</b>. Each trade appears once, inside its own lane.</p>
        <p><b>Money.</b> Realised ${esc(money(totals.realised))} on ${totals.closed} closed ticket${totals.closed === 1 ? "" : "s"} -
        closes that happened inside the window. ${openSentence} The two are never added together here: one is money an
        account has taken, the other is a floating value that can still go either way, and a position that was open at the
        cutoff goes on changing after it.</p>
        ${gapText}
        <p><b>The relay.</b> ${esc(relayText)}</p>
      </div>
      <table class="coverage">
        <thead><tr><th>lane</th><th>account</th><th>snapshot</th><th>closed</th><th>open</th><th>realised</th><th>open P/L</th></tr></thead>
        <tbody>${laneRows}${relayRow}</tbody>
      </table>
      ${notes || relayNotes ? `<div class="cover-notes">${notes}${relayNotes}</div>` : ""}
      <div class="cover-note" style="margin-top:10px">
        <p><b>The rule, and the two checks.</b> The full M5 leave-and-reclaim sequence must be complete before entry: the
        level held by a close on the trade's side, left by a close at least one grid point beyond it, and reclaimed by a
        later close back across it - all three inside one trading session, and the dip need not begin after the previous
        exit. Each page states that sequence <b>twice</b>: at the fill, and at the instant the limit was placed. Those are
        different checks. A trade whose order rested before the reclaim closed can pass the first and fail the second,
        and such a page is headed <b>BEFORE PLACING NOT COMPLETE</b> rather than valid.</p>
        <p><b>What this is not.</b> The pages are built from what each lane published: its closed trades, the positions
        still open, the M5 candles beside them and the marked ladder. Nothing here proves a trade was live, causal or an
        edge, and nothing here reads the terminal, places an order or asks the broker anything.</p>
        ${missed}
        <div class="cover-facts">
          <div>Built ${esc(stamp(generatedAt))}${revised ? " · a revised presentation of a window already delivered" : ""}</div>
          <div>Filenames, hashes and the long form of every caveat: the case JSON beside this PDF.</div>
        </div>
      </div>
    </div>
    <footer>
      <span>${esc("scripts/build-trade-review-pdf.js · read-only")}</span>
      <span>${esc("page 1")}</span>
    </footer>
  </section>`;
}

// The index: every trade once, lane by lane, with its result and its two checks on the same line. Sixty rows do not fit
// one page at a readable size, so the rows are packed into as many index pages as they need and each says which part of
// the list it carries. The per-trade pages follow in this order, so the index is also the document's route through
// itself.
const MAX_INDEX_ROWS = 30;

function indexRow(entry) {
  const stated = entry.status !== "open" || entry.valuation?.available_at_cutoff === true;
  const value = entry.status === "open" ? Number(entry.trade.floating) : Number(entry.trade.net_profit);
  const colour = !stated ? INK.muted : value < 0 ? INK.red : value > 0 ? INK.green : INK.muted;
  // An open position is "open" on this line only where the build holds its value at the cutoff. A later read is labelled
  // with its own instant, and a position the account has since closed says so on the same line.
  const moneyText = !stated ? "cutoff P/L not stated" : `${money(value)}${entry.status === "open" ? " open" : ""}`;
  const later = entry.trade.later_close
    ? ` · closed ${hhmm(entry.trade.later_close.time_utc)}Z for ${money(entry.trade.later_close.net_profit)} (after the cutoff)`
    : "";
  const fill = entry.sequence.at_fill.verdict === "complete" ? "complete" : entry.sequence.at_fill.verdict;
  const placed = entry.sequence.at_placement.assessed ? (entry.sequence.at_placement.complete ? "complete" : "not complete") : "not stated";
  const long = entry.trade.side === "long";
  return `<div class="summary-row">
    <span>${esc(`${long ? "\u25b2" : "\u25bc"} ${entry.trade.symbol} ${entry.trade.side}`)} · ticket ${entry.trade.ticket} · ${esc(`${hhmm(entry.trade.opened_utc)} → ${entry.trade.closed_utc && entry.status !== "open" ? `${hhmm(entry.trade.closed_utc)}Z` : "open at the cutoff"}`)} · ${esc(entry.exit.label)}${esc(later)}</span>
    <span><b style="color:${colour}">${esc(moneyText)}</b> · fill ${esc(fill)} · placing ${esc(placed)}${entry.level.provisional ? " · line inferred" : ""}</span>
  </div>`;
}

function indexPagesOf(lanes) {
  const items = [];
  for (const lane of lanes) {
    const heading = (continued = false) => `<div class="lane-head"><span>${esc(`${lane.id} · ${lane.label || ""}${continued ? " (continued)" : ""}`)}</span><span>${esc(lane.available ? `${lane.counts.closed} closed · ${lane.counts.open} open` : "not published")}</span></div>`;
    if (!lane.available) {
      items.push({ kind: "lane", html: `${heading()}<p class="lane-note">${esc(lane.notes[0] || "no data was published for this lane")}</p>` });
      continue;
    }
    if (!lane.cases.length) {
      items.push({ kind: "lane", html: `${heading()}<p class="muted">No trade of this lane was opened or closed in the window, and none was open at the cutoff.</p>` });
      continue;
    }
    items.push({ kind: "lane", html: heading(), lane });
    for (const entry of lane.cases) items.push({ kind: "row", html: indexRow(entry), lane });
  }
  // Packed by row count: a lane heading travels with the first row it introduces, and a page that opens in the middle of
  // a lane says so.
  const pages = [];
  let page = [];
  let rows = 0;
  for (const item of items) {
    const weight = item.kind === "row" ? 1 : 0;
    if (rows + weight > MAX_INDEX_ROWS && page.length) {
      pages.push(page);
      page = [];
      rows = 0;
    }
    page.push(item);
    rows += weight;
  }
  if (page.length) pages.push(page);
  return pages.map(pageItems => {
    const parts = [];
    if (pageItems[0] && pageItems[0].kind === "row") {
      const lane = pageItems[0].lane;
      parts.push(`<div class="lane-head"><span>${esc(`${lane.id} · ${lane.label || ""} (continued)`)}</span><span>${esc(`${lane.counts.closed} closed · ${lane.counts.open} open`)}</span></div>`);
    }
    pageItems.forEach(item => parts.push(item.html));
    return parts.join("");
  });
}

function indexHtml(lanes, { window: win, generatedAt, pageNumber = 2, pageTotal = null, part = 1, parts = 1, body = null } = {}) {
  const totals = lanes.reduce((sum, lane) => ({
    closed: sum.closed + (lane.available ? lane.counts.closed : 0),
    open: sum.open + (lane.available ? lane.counts.open : 0)
  }), { closed: 0, open: 0 });
  const pages = body === null ? indexPagesOf(lanes) : null;
  const rows = body === null ? pages[Math.min(part, pages.length) - 1] || "" : body;
  const title = parts > 1 ? `Every trade in the window, lane by lane (${part} of ${parts})` : "Every trade in the window, lane by lane";
  return `<section class="page">
    <header class="top">
      <div>
        <div class="kicker">${esc(`Index · ${win.from_london} → ${win.to_london} Europe/London`)}</div>
        <h1>${esc(title)}</h1>
        <div class="sub">${esc(`${totals.closed} closed · ${totals.open} open at the cutoff · one page each, in this order`)}</div>
      </div>
    </header>
    <div class="body index-body" style="display:block">${rows}</div>
    <footer>
      <span>${esc(`generated ${stamp(generatedAt)}`)}</span>
      <span>${esc(pageTotal ? `page ${pageNumber} of ${pageTotal}` : `page ${pageNumber}`)}</span>
    </footer>
  </section>`;
}

function documentHtml(lanes, meta) {
  const cases = lanes.flatMap(lane => lane.cases);
  const indexBodies = cases.length ? indexPagesOf(lanes) : [];
  const total = 1 + indexBodies.length + cases.length;
  const pages = [coverHtml(lanes, meta)];
  indexBodies.forEach((body, offset) => pages.push(indexHtml(lanes, {
    ...meta,
    generatedAt: meta.generatedAt,
    pageNumber: 2 + offset,
    pageTotal: total,
    part: offset + 1,
    parts: indexBodies.length,
    body
  })));
  cases.forEach((entry, offset) => pages.push(pageHtml(entry, {
    index: 2 + indexBodies.length + offset,
    total,
    generatedAt: meta.generatedAt,
    window: meta.window
  })));
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"/><title>${esc(`Trade review ${meta.window.day}`)}</title><style>${PAGE_CSS}</style></head><body>${pages.join("")}</body></html>`;
}

// A page's facts column is the only block whose height cannot be known before it is laid out: a trade with three stop
// moves, two sequence checks and a long exit sentence is taller than the page, and `overflow: hidden` on the column
// would then print the bottom of it - the result line - nowhere at all. Measured on 2026-12-01: page 4 of that day's
// review put its Result block 117 px below the page edge. So the column is shrunk until it fits, by `zoom` (Chromium
// scales layout with it), down to 0.74 and no further: below that the type stops being readable.
//
// The cover's body is measured the same way and for the same reason: it holds prose, a table and a note per lane, and
// the 2026-12-02 build's cover ran 380 px past the footer once its notes said what a later read is. `overflow: hidden`
// on the sheet turned that into prose printed off the page, which no reader sees and no sum admits.
//
// The statement below is inserted at the TOP of the block, because a paragraph appended under a block that is already
// too tall is a statement printed off the page.
async function fitFactsColumns(page) {
  return page.evaluate(() => {
    const problems = [];
    const sheets = [...document.querySelectorAll(".page")];
    const blocks = [...document.querySelectorAll(".facts, .cover-body, .index-body")];
    for (const block of blocks) {
      const sheet = block.closest(".page");
      if (!sheet) continue;
      const limit = sheet.getBoundingClientRect().bottom - 34; // clear of the footer rule
      let scale = 1;
      while (block.getBoundingClientRect().bottom > limit && scale > 0.74) {
        scale = Math.max(0.74, Number((scale - 0.03).toFixed(2)));
        block.style.zoom = String(scale);
      }
      if (block.getBoundingClientRect().bottom > limit) {
        const over = Math.round(block.getBoundingClientRect().bottom - limit);
        problems.push({ page: sheets.indexOf(sheet) + 1, scale, over });
        block.insertAdjacentHTML("afterbegin", `<p class="muted"><b>Cut.</b> This block is ${over} px taller than the page even at ${Math.round(scale * 100)}%, so the last of it is cut. The case JSON beside this PDF carries every line of it.</p>`);
      }
    }
    return problems;
  });
}

async function renderPdf(html, outPath, { log = message => console.log(message), htmlPath = null } = {}) {
  // Playwright is the repository's one browser dependency and is already installed for the dashboard's own
  // screenshot suites; the PDF is printed from the same document the HTML file holds.
  const { chromium } = require("playwright");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1120, height: 790 } });
    await page.setContent(html, { waitUntil: "load" });
    const problems = await fitFactsColumns(page);
    for (const problem of problems) {
      log(`page ${problem.page}: the facts column still overflows by ${problem.over} px at ${Math.round(problem.scale * 100)}%, and the page says so`);
    }
    // The HTML written beside the PDF is replaced by the laid-out document, so the two files a reader is given show the
    // same column widths and the same shrunk columns: an HTML file at 100% next to a PDF at 88% is two different pages.
    if (htmlPath) fs.writeFileSync(htmlPath, await page.content(), "utf8");
    await page.pdf({ path: outPath, format: "A4", landscape: true, printBackground: true, preferCSSPageSize: true });
  } finally {
    await browser.close();
  }
  return outPath;
}


// --- the email --------------------------------------------------------------------------------------------------

function emailText(lanes, { window: win, pdfName, revised = false }) {
  const cases = lanes.flatMap(lane => lane.cases);
  const closed = cases.filter(entry => entry.status === "closed");
  const open = cases.filter(entry => entry.status === "open");
  const valued = open.filter(entry => entry.valuation?.available_at_cutoff === true);
  const realised = closed.reduce((total, entry) => total + (Number(entry.trade.net_profit) || 0), 0);
  const floating = valued.reduce((total, entry) => total + (Number(entry.trade.floating) || 0), 0);
  // The mail states an open figure only where every open position was valued at the cutoff. A catch-up build's later
  // read is named with its own instant instead: the one sentence a reader skims must not report it as the night's.
  const openStated = !open.length || valued.length === open.length;
  const laterReads = open
    .filter(entry => entry.valuation?.available_at_cutoff !== true && entry.valuation?.read_utc && Number.isFinite(Number(entry.trade.floating)))
    .map(entry => ({ read_utc: entry.valuation.read_utc, minutes_after_cutoff: entry.valuation.minutes_after_cutoff }));
  const latestLater = laterReads.slice().sort((a, b) => Date.parse(b.read_utc) - Date.parse(a.read_utc))[0] || null;
  const laterValue = open
    .filter(entry => entry.valuation?.available_at_cutoff !== true && Number.isFinite(Number(entry.trade.floating)))
    .reduce((total, entry) => total + Number(entry.trade.floating), 0);
  const lateCloses = open.filter(entry => entry.trade.later_close);
  const early = cases.filter(entry => entry.sequence.verdict === "placed_early");
  const invalid = cases.filter(entry => entry.sequence.verdict === "invalid");
  const laneLines = lanes.map(lane => lane.available
    ? `  ${lane.id}${lane.account ? ` (${lane.account})` : ""}: ${lane.counts.closed} closed, ${lane.counts.open} open at the cutoff, realised ${money(lane.realised)}, open ${lane.floating === null ? "P/L not stated" : money(lane.floating)}; snapshot ${stamp(lane.snapshot_utc)}`
    : `  ${lane.id}: NOT PUBLISHED - ${lane.notes[0] || "no data"}`);
  const tradeLines = cases.map(entry => {
    const value = entry.status === "open"
      ? entry.trade.later_close
        ? `open at the cutoff, closed ${stamp(entry.trade.later_close.time_utc)} for ${money(entry.trade.later_close.net_profit)} outside this window`
        : entry.valuation?.available_at_cutoff === true
          ? `${money(entry.trade.floating)} open at the cutoff`
          : `open at the cutoff with no cutoff valuation stated (${entry.valuation?.read_utc ? `the only read is ${stamp(entry.valuation.read_utc)}, ${sideText(entry.valuation.minutes_after_cutoff)} the cutoff` : "no read in this build"})`
      : `${money(entry.trade.net_profit)} net`;
    const fill = entry.sequence.at_fill.verdict === "complete" ? "complete" : entry.sequence.at_fill.verdict;
    const placed = entry.sequence.at_placement.assessed ? (entry.sequence.at_placement.complete ? "complete" : "not complete") : "not stated";
    return `  - ${entry.lane.id} ${entry.trade.symbol} ${entry.trade.side} ticket ${entry.trade.ticket}: ${value}, ${entry.exit.label}; before the fill ${fill}, before the order was placed ${placed}.`;
  });
  const lines = [
    revised ? `A revised presentation of the ${win.day} review, for the same window (${win.from_london} → ${win.to_london} Europe/London). The tickets, the money, the evidence and the missing evidence are the report already delivered for that night: what changed is how each page reads - direction first, then the entry, the exit and the stop's own path, with a verified later re-entry as one mark. Nothing was re-assessed and no figure changed.` : null,
    revised ? "" : null,
    `Daily trade review for ${win.from_london} → ${win.to_london} Europe/London (${win.from_utc} → ${win.to_utc}, ${win.hours} hours).`,
    "",
    `${cases.length} trade${cases.length === 1 ? "" : "s"} on the review: ${closed.length} closed, ${open.length} open at the cutoff.`,
    openStated
      ? `Realised ${money(realised)}; open ${money(floating)}. The two are not added together: only the first is money the accounts have taken.`
      : `Realised ${money(realised)}; open P/L is NOT STATED, because no file this review was built from valued a position at the cutoff.${latestLater ? ` The only reading of those positions is ${stamp(latestLater.read_utc)}, ${sideText(latestLater.minutes_after_cutoff)} the cutoff, where they showed ${money(laterValue)}: that is a later observation, not the night's open P/L.` : ""} The realised figure is money the accounts have taken; no open figure is added to it.`,
    "",
    "Lanes:",
    ...laneLines,
    "",
    ...(tradeLines.length ? ["Trades:", ...tradeLines] : ["No lane opened or closed a trade in this window, and none was open at the cutoff."]),
    "",
    lateCloses.length
      ? `${lateCloses.length} position${lateCloses.length === 1 ? " was" : "s were"} open at the cutoff and ${lateCloses.length === 1 ? "has" : "have"} since closed (${lateCloses.map(entry => `${entry.lane.id} ticket ${entry.trade.ticket} at ${stamp(entry.trade.later_close.time_utc)} for ${money(entry.trade.later_close.net_profit)}`).join(", ")}); those closes and their money are outside this window and are not in the realised figure.`
      : "",
    early.length
      ? `Sequence complete at the fill but not when the order was placed: ${early.map(entry => `${entry.lane.id} ticket ${entry.trade.ticket}`).join(", ")}. Those are two different checks and each page states both.`
      : "No trade was placed before the sequence completed (the placement instant is stated wherever a trader state was available).",
    invalid.length ? `Sequence incomplete at the fill: ${invalid.map(entry => `${entry.lane.id} ticket ${entry.trade.ticket}`).join(", ")}. The page states which leg is missing.` : "",
    "",
    `The attached PDF is built from what each lane published: the account's own closed trades, the positions still open at the cutoff, the M5 candles beside them and the marked ladder. Its cover states the gaps in that record. It is a reading of the record, not proof of a live trade, a causal fill or an edge.`,
    "",
    `Attachment: ${pdfName}`
  ].filter(line => line !== "" && line !== null);
  return lines.join("\n");
}

function emailConfigReport(config) {
  const described = mail.describeConfig(config);
  return {
    ...described,
    // Which of the TRADE_REVIEW_* variables are absent, by name: a report is only useful if it says which key to add.
    missing_variables: [
      described.missing.includes("host") ? "TRADE_REVIEW_SMTP_HOST" : null,
      described.missing.some(entry => entry.startsWith("port")) ? "TRADE_REVIEW_SMTP_PORT" : null,
      described.missing.includes("from") ? "TRADE_REVIEW_SMTP_FROM" : null,
      described.missing.includes("to") ? "TRADE_REVIEW_MAIL_TO" : null,
      described.missing.some(entry => entry.startsWith("password")) ? "TRADE_REVIEW_SMTP_PASSWORD" : null
    ].filter(Boolean)
  };
}

// The audit line: what went out, under which slot, which bytes and which message carried it - one JSON object per line,
// written beside the PDF. It holds no PDF bytes and no token, which is the point: a successful n8n execution no longer
// keeps the review either, so this line, the wrapper's log and the Gmail message are the whole audit trail.
function appendDeliveryRecord(pdfPath, { day, sendKey, result }) {
  const target = path.join(path.dirname(pdfPath), "deliveries.jsonl");
  const record = {
    recorded_at_utc: new Date().toISOString(),
    day,
    send_key: sendKey,
    transport: result.transport || "n8n",
    pdf_name: result.attachment || path.basename(pdfPath),
    pdf_bytes: result.pdf_bytes,
    pdf_sha256: result.pdf_sha256,
    attachment_verified: result.attachment_verified === true,
    duplicate: result.duplicate === true,
    attempts: result.attempts,
    message_id: result.message_id || null,
    delivered_at_utc: result.delivered_at_utc || null,
    recipients: result.recipients || []
  };
  fs.appendFileSync(target, `${JSON.stringify(record)}\n`, "utf8");
  return target;
}

async function deliver({ options, lanes, pdfPath, day, window: win, log }) {
  const pdfName = path.basename(pdfPath);
  const cases = lanes.flatMap(lane => lane.cases);
  const open = cases.filter(entry => entry.status === "open").length;
  const early = cases.filter(entry => entry.sequence.verdict === "placed_early").length;
  const invalid = cases.filter(entry => entry.sequence.verdict === "invalid").length;
  const subject = options.subject || `Trade review ${day}: ${cases.length - open} closed, ${open} open at cutoff, ${early} placed early${invalid ? `, ${invalid} incomplete` : ""}`;
  const text = emailText(lanes, { window: win, pdfName, revised: options.revised === true });
  // The n8n route first: it is the only mailbox the repository is already authorised to send from, and it is the route
  // the host is configured with. The SMTP relay stays as the fallback a differently-configured host can still use.
  const n8nConfig = n8nMail.readConfig(process.env);
  const n8nReport = n8nMail.describeConfig(n8nConfig);
  if (n8nReport.ok) {
    const sendKey = options.mailKey || day;
    const payload = n8nMail.buildPayload({ day, sendKey, subject: options.subject ? subject : `[trade-review-${sendKey}] ${subject}`, text, pdfPath, to: n8nConfig.to });
    if (options.dryRun) {
      log(`dry run: the review would be posted to ${n8nReport.webhook} as ${payload.pdf_name}, ${payload.pdf_bytes} bytes, sha256 ${payload.pdf_sha256.slice(0, 12)}…, under the slot ${sendKey}; nothing was sent`);
      return { sent: false, dry_run: true, configured: true, transport: "n8n", report: n8nReport, payload_summary: { day, send_key: sendKey, pdf_bytes: payload.pdf_bytes, pdf_sha256: payload.pdf_sha256 } };
    }
    log(`posting ${payload.pdf_name} to n8n: ${payload.pdf_bytes} bytes, sha256 ${payload.pdf_sha256.slice(0, 12)}…, slot ${sendKey}`);
    const result = await n8nMail.send({ config: n8nConfig, payload, log });
    if (result.duplicate) {
      // The workflow answered with the message it had already sent under this slot: a retry after an ambiguous timeout
      // lands here, and the receipt says so rather than claiming a second send that never happened.
      log(`already delivered to ${result.recipients.join(", ")} as ${result.message_id || "(no message id stated)"} at ${result.delivered_at_utc || "(no time stated)"}: slot ${sendKey} had been sent before, so nothing was posted a second time`);
    } else {
      log(`sent to ${result.recipients.join(", ")} as ${result.message_id || "(no message id stated)"} after ${result.attempts} attempt${result.attempts === 1 ? "" : "s"}${result.delivered_at_utc ? `, delivered ${result.delivered_at_utc}` : ""}${result.attachment_verified ? ", attachment sha256 confirmed by the workflow" : ""}`);
    }
    // The audit line is a record of a delivery that has already happened, so a failure to write it must not turn that
    // delivery into a failed run: the host's marker would stay unwritten and the next tick would post the same slot again.
    try {
      const audit = appendDeliveryRecord(pdfPath, { day, sendKey, result });
      log(`delivery recorded in ${relative(audit)}: day, slot, bytes, sha256, message id - no PDF bytes and no token`);
    } catch (error) {
      log(`the delivery stands and the log holds it, but the audit line could not be written: ${error.message}`);
    }
    return { ...result, configured: true, report: n8nReport };
  }
  const config = mail.readConfig(process.env);
  const report = emailConfigReport(config);
  const message = {
    ...mail.buildMessage({
      from: config.from || "trade-review@localhost",
      to: config.to || "nobody@localhost",
      subject,
      text,
      attachment: { filename: pdfName, content: fs.readFileSync(pdfPath), contentType: "application/pdf" }
    })
  };
  if (!report.ok) {
    // The message is still assembled and written beside the PDF, so the configuration can be finished and the exact
    // bytes inspected without a relay. Nothing is sent, and the missing keys are named - from both routes, because a
    // host that meant to send through n8n needs to see what n8n was missing too.
    const eml = pdfPath.replace(/\.pdf$/i, ".eml");
    fs.writeFileSync(eml, message.message, "utf8");
    const missing = report.missing_variables.concat(n8nReport.missing.map(key => (key === "webhook" ? "TRADE_REVIEW_N8N_WEBHOOK" : "TRADE_REVIEW_N8N_TOKEN")));
    log(`mail is not configured: ${missing.join(", ") || report.missing.join(", ")}. The message was written to ${relative(eml)} and nothing was sent.`);
    return { sent: false, configured: false, report: { ...report, n8n: n8nReport, missing_variables: missing }, eml };
  }
  const result = await mail.send({ config, message, dryRun: options.dryRun, log });
  if (options.dryRun) {
    const eml = pdfPath.replace(/\.pdf$/i, ".eml");
    fs.writeFileSync(eml, message.message, "utf8");
    log(`dry run: the relay's conversation reached DATA and no message was sent; the assembled message is ${relative(eml)}`);
  } else {
    log(`sent to ${result.recipients.join(", ")} as ${result.message_id}`);
  }
  return { ...result, configured: true, report };
}

function relative(target) {
  return path.relative(REPO_ROOT, target) || target;
}


// --- the run ----------------------------------------------------------------------------------------------------

// `--state` is either a bare path, which belongs to the lane whose root is this checkout ('.'), or an `id=path` pair.
// The mapping matters: the lanes trade the same signals at the same levels, so one lane's placement rows read against
// another lane's tickets would put a limit the second account never placed into its page.
function stateArgs(raw = []) {
  const byLane = new Map();
  let local = null;
  for (const entry of raw) {
    const value = String(entry);
    const eq = value.indexOf("=");
    if (eq > 0 && /^[A-Za-z0-9_-]+$/.test(value.slice(0, eq))) byLane.set(value.slice(0, eq), path.resolve(REPO_ROOT, value.slice(eq + 1)));
    else local = path.resolve(REPO_ROOT, value);
  }
  return { byLane, local };
}

// One lane as the document reads it: its own snapshot, its own magic, its own trader state when the host has one. A lane
// whose snapshot cannot be read is still returned, with the reason in `notes` and `available: false`, because a cover
// that lists only the lanes that answered is exactly the omission the owner asked to stop.
function buildLane({ def, laneRoot, levelsDoc, levelsPath, win, statePath, stateNote, relay = null }) {
  const lane = {
    id: def.id,
    label: def.label || null,
    enabled: def.enabled !== false,
    magic: Number(def.magic),
    account: [def.account_login_masked, def.account_server].filter(Boolean).join(" / ") || null,
    available: false,
    notes: [],
    cases: [],
    counts: { closed: 0, open: 0 },
    realised: 0,
    floating: 0,
    snapshot_utc: null,
    state_file: statePath || null
  };
  const published = def.published || def.feed || "data/live-trading.json";
  const feedPath = path.isAbsolute(published) ? published : path.resolve(laneRoot, published);
  lane.feed_file = feedPath;
  let feed;
  try {
    feed = readJson(feedPath, "the lane snapshot");
  } catch (error) {
    lane.notes.push(`no published snapshot: ${error.message}`);
    return lane;
  }
  lane.available = true;
  lane.snapshot_utc = feed.generated_at_utc || null;
  let state = null;
  if (statePath) {
    try {
      state = readJson(statePath, "the trader state");
      state.__path = statePath;
    } catch (error) {
      lane.notes.push(`the trader state could not be read: ${error.message}`);
    }
  }
  if (!state) lane.notes.push(stateNote || "no trader state was supplied for this lane, so its entries' placement instants and stop moves are not stated");
  const selected = selectWindowTrades(feed, { window: win, magic: lane.magic });
  const missing = new Set();
  lane.cases = selected.closed.concat(selected.open).map(entry => {
    const instrument = instrumentFor(feed, entry.row.symbol);
    if (!instrument) missing.add(entry.row.symbol);
    return buildCase({
      trade: entry.row,
      status: entry.status,
      instrument,
      levelsDoc,
      lanesDoc: { lanes: [def] },
      laneId: def.id,
      state,
      stateNote,
      feedPath,
      levelsPath,
      reviewWindow: win,
      snapshotUtc: lane.snapshot_utc,
      relay,
      feed
    });
  });
  if (missing.size) lane.notes.push(`no M5 candles were published for ${[...missing].join(", ")}, so those tickets are on the review with no chart`);
  const closedCases = lane.cases.filter(entry => entry.status === "closed");
  const openCases = lane.cases.filter(entry => entry.status === "open");
  lane.counts = { closed: closedCases.length, open: openCases.length };
  lane.realised = round(closedCases.reduce((total, entry) => total + (Number(entry.trade.net_profit) || 0), 0), 2);
  // An open figure is the cutoff's only where the build holds a valuation made at the cutoff. A catch-up build reads a
  // snapshot written hours after 21:00, and printing that read as the night's open P/L is the fault this field fixes: the
  // lane's open total is then null, and the read it does hold is stated beside it as `later_observation`.
  const valued = openCases.filter(entry => entry.valuation?.available_at_cutoff === true);
  lane.floating = !openCases.length
    ? 0
    : valued.length === openCases.length
      ? round(valued.reduce((total, entry) => total + (Number(entry.trade.floating) || 0), 0), 2)
      : null;
  const observed = openCases
    .filter(entry => entry.valuation?.available_at_cutoff !== true && entry.valuation?.read_utc && Number.isFinite(Number(entry.trade.floating)))
    .map(entry => ({ read_utc: entry.valuation.read_utc, minutes_after_cutoff: entry.valuation.minutes_after_cutoff, value: Number(entry.trade.floating) }))
    .sort((a, b) => Date.parse(b.read_utc) - Date.parse(a.read_utc));
  lane.later_observation = observed.length
    ? {
        read_utc: observed[0].read_utc,
        minutes_after_cutoff: observed[0].minutes_after_cutoff,
        value: round(observed.reduce((total, entry) => total + entry.value, 0), 2),
        positions: observed.length
      }
    : null;
  if (openCases.length && lane.floating === null) {
    lane.notes.push(lane.later_observation
      ? `open P/L is NOT STATED for this lane: no file in this build valued a position at the cutoff, and the only reading is ${stamp(lane.later_observation.read_utc)}, ${sideText(lane.later_observation.minutes_after_cutoff)} the cutoff (${money(lane.later_observation.value)} on ${lane.later_observation.positions} position${lane.later_observation.positions === 1 ? "" : "s"})`
      : "open P/L is NOT STATED for this lane: no file in this build carries a valuation for a position it held at the cutoff");
  }
  const early = lane.cases.filter(entry => entry.sequence.verdict === "placed_early").length;
  if (early) lane.notes.push(`${early} trade${early === 1 ? " was" : "s were"} placed before the sequence completed: complete at the fill, not before the order rested`);
  // A position the cutoff caught that has closed since: the close is stated on its page and its money is not in the
  // realised total above, because that total counts closes inside the window and this one is not inside it.
  const late = lane.cases.filter(entry => entry.trade.later_close);
  if (late.length) {
    const listed = late.map(entry => `ticket ${entry.trade.ticket} at ${hhmm(entry.trade.later_close.time_utc)}Z for ${money(entry.trade.later_close.net_profit)}`).join(", ");
    lane.notes.push(`${late.length} position${late.length === 1 ? " was" : "s were"} open at the cutoff and ${late.length === 1 ? "has" : "have"} closed since (${listed}): that close and its money are outside this window, so the realised figure above does not count ${late.length === 1 ? "it" : "them"}`);
  }
  const snapshotMs = Date.parse(lane.snapshot_utc || "");
  if (Number.isFinite(snapshotMs)) {
    const minutes = Math.round((win.to_ms - snapshotMs) / 60000);
    lane.notes.push(minutes >= 0
      ? `the snapshot was written ${minutes} minutes before the cutoff, so a trade opened or closed in those minutes is not in this review`
      : `the snapshot was written ${Math.abs(minutes)} minutes after the cutoff, so trades after 21:00 are excluded rather than counted as late`);
  }
  return lane;
}

async function main(argv = process.argv.slice(2), { now = () => Date.now(), log = message => console.log(message), render = renderPdf } = {}) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    if (error instanceof UsageError) {
      console.error(`usage: ${error.message}`);
      return 2;
    }
    throw error;
  }
  if (options.help) {
    log(USAGE);
    return 0;
  }
  const nowMs = now();
  const day = options.date || reviewDay(nowMs);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day))) {
    console.error(`nothing was built: ${day} is not a YYYY-MM-DD day.`);
    return 2;
  }
  const win = reviewWindow(day);
  const generatedAt = new Date(nowMs).toISOString();
  let levelsDoc;
  try {
    levelsDoc = readJson(options.levels, "the marked ladder");
  } catch (error) {
    console.error(`nothing was built: ${error.message}`);
    return 1;
  }
  const laneRoot = options.laneRoot || path.dirname(path.dirname(options.lanes));
  let defs;
  if (options.feed) {
    // A single-lane run: one snapshot named on the command line, with the lane's own magic and id.
    defs = [{ id: options.lane, label: null, magic: options.magic, published: options.feed, enabled: true }];
  } else {
    let doc;
    try {
      doc = readJson(options.lanes, "the lanes file");
    } catch (error) {
      console.error(`nothing was built: ${error.message}`);
      return 1;
    }
    defs = (Array.isArray(doc?.lanes) ? doc.lanes : []).filter(def => def && def.id);
    if (!defs.length) {
      console.error(`nothing was built: ${options.lanes} names no lane.`);
      return 1;
    }
  }
  // The relay's document sits where the copier writes it, beside the lanes it copies. A single-lane run names its own
  // snapshot and may sit anywhere, so it states a copy only when --copier names the document itself.
  const defaultCopier = options.feed ? null : path.resolve(laneRoot, "data", "live-ctrader-copier.json");
  let copierPath = options.copier || null;
  if (!copierPath && defaultCopier && fs.existsSync(defaultCopier)) copierPath = defaultCopier;
  const relay = relayDocument({ copierPath, win, nowMs });
  if (!copierPath && defaultCopier) {
    relay.notes.push({ text: `no copier document was named and none sits at ${relative(defaultCopier)}, so this review states no copy`, quiet: false });
  }
  const states = stateArgs(options.state);
  const lanes = defs.map(def => {
    const explicit = states.byLane.get(def.id);
    // A bare path belongs to the lane that runs in this checkout ('.'); another lane's trader state is a different file
    // and reading this one against its tickets would attribute a limit that account never placed.
    const local = states.local && (def.root === "." || !def.root) ? states.local : null;
    const statePath = explicit || local || null;
    const stateNote = statePath
      ? null
      : `no trader state for ${def.id} was among the files this review was built from, so whether its orders rested before the sequence completed is not stated`;
    return buildLane({ def, laneRoot, levelsDoc, levelsPath: options.levels, win, statePath, stateNote, relay });
  });
  // What the relay's own document says about this lane's tickets, counted over the lane's cases rather than over its
  // whole mapping store: a row about a November ticket would tell the owner nothing about this night.
  if (relay.available && relay.source_lane) {
    const copies = lanes
      .filter(lane => lane.id === relay.source_lane)
      .flatMap(lane => lane.cases)
      .map(entry => entry.relay)
      .filter(Boolean);
    const tally = relayCaseCounts(copies);
    // The summary's refusal count is the pages that state one, so a reader can find every copy the count names.
    relay.counts.cancelled = tally.cancelled;
    const tickets = tally.tickets;
    const plural = tickets === 1 ? "" : "s";
    const cancelled = tally.cancelled;
    if (cancelled) {
      relay.notes.push({ text: `${cancelled} of the lane's ${tickets} ticket${plural} this window ${cancelled === 1 ? "has" : "have"} a copy the destination cancelled: no position opened and no money was made on that account`, quiet: false });
    }
    const missing = tally.not_copied;
    if (missing) {
      relay.notes.push({ text: `${missing} of the lane's ${tickets} ticket${plural} this window ${missing === 1 ? "has" : "have"} no row in the copier's mapping store at all, which is not proof nothing was sent: the store is the only record the copier keeps`, quiet: false });
    }
    const working = tally.working;
    if (working) {
      relay.notes.push({ text: `${working} of the lane's ${tickets} ticket${plural} this window ${working === 1 ? "is" : "are"} held by the copier as an order the broker has not read as a position`, quiet: false });
    }
  }
  const totals = lanes.reduce((sum, lane) => ({
    closed: sum.closed + (lane.available ? lane.counts.closed : 0),
    open: sum.open + (lane.available ? lane.counts.open : 0),
    realised: round(sum.realised + (lane.available ? lane.realised : 0), 2),
    floating: 0,
    unavailable: sum.unavailable + (lane.available ? 0 : 1)
  }), { closed: 0, open: 0, realised: 0, floating: 0, unavailable: 0 });
  // The open figure is a total only where every lane that held a position valued it at the cutoff. One lane's missing
  // valuation would otherwise turn the sum into a number that silently leaves a position out, which is the one thing a
  // reader would take from the cover and be wrong about; it is null and the later reads are stated beside it instead.
  const holding = lanes.filter(lane => lane.available && lane.counts.open > 0);
  const unvalued = holding.filter(lane => lane.floating === null);
  totals.floating = !holding.length ? 0 : unvalued.length ? null : round(holding.reduce((sum, lane) => sum + lane.floating, 0), 2);
  totals.later_observation = (() => {
    const rows = lanes.filter(lane => lane.later_observation).map(lane => ({ lane: lane.id, ...lane.later_observation }));
    if (!rows.length) return null;
    const latest = rows.slice().sort((a, b) => Date.parse(b.read_utc) - Date.parse(a.read_utc))[0];
    return {
      read_utc: latest.read_utc,
      minutes_after_cutoff: latest.minutes_after_cutoff,
      value: round(rows.reduce((sum, row) => sum + row.value, 0), 2),
      positions: rows.reduce((sum, row) => sum + row.positions, 0),
      lanes: rows.map(row => row.lane)
    };
  })();
  totals.unvalued_lanes = unvalued.map(lane => lane.id);
  totals.closed_after_cutoff = lanes.reduce((sum, lane) => sum + (lane.available ? lane.cases.filter(entry => entry.trade.later_close).length : 0), 0);
  const html = documentHtml(lanes, {
    window: win,
    day,
    generatedAt,
    levelsPath: options.levels,
    lanesPath: options.lanes,
    missedDays: options.missedDays,
    totals,
    relay,
    revised: options.revised === true
  });
  fs.mkdirSync(options.out, { recursive: true });
  const base = path.join(options.out, options.name || `trade-review-${day}`);
  fs.writeFileSync(`${base}.html`, html, "utf8");
  const casesDoc = {
    schema_version: "trade-review-cases-v2",
    generated_at_utc: generatedAt,
    day,
    window: win,
    lanes_path: relative(options.lanes),
    levels_path: relative(options.levels),
    lanes: lanes.map(lane => ({
      id: lane.id,
      label: lane.label,
      account: lane.account,
      magic: lane.magic,
      enabled: lane.enabled,
      available: lane.available,
      notes: lane.notes,
      feed: lane.feed_file || null,
      snapshot_utc: lane.snapshot_utc,
      state: lane.state_file,
      counts: lane.counts,
      realised: lane.realised,
      floating: lane.floating,
      cases: lane.cases
    })),
    totals,
    // The relay's own summary, kept out of `totals` above so that nothing downstream can add the two accounts'
    // money together by reading one object: the copies' realised figure is the destination's, not the lanes'.
    relay: {
      document: relay.document,
      path: relay.path ? relative(relay.path) : null,
      available: relay.available,
      source_lane: relay.source_lane,
      label: relay.label,
      destination: relay.destination,
      generated_at_utc: relay.generated_utc,
      age_seconds: relay.age_seconds,
      late_seconds: relay.late_seconds,
      stale: relay.stale,
      stale_after_seconds: relay.stale_after_seconds,
      minutes_after_cutoff: relay.minutes_after_cutoff,
      counts: relay.counts,
      realised: relay.realised,
      floating: relay.floating,
      floating_basis: relay.floating_basis,
      after_cutoff: relay.after_cutoff,
      complete: relay.complete,
      gaps: relay.gaps,
      notes: relay.notes.map(note => note.text),
      copies: relay.copies
    }
  };
  // A revised presentation says, in the machine-readable file beside it, that it is one: which build it revises, what the
  // mail states, and exactly which stop and re-entry evidence the new drawing used and which pages state a limit on it.
  // This is the "document newly sourced evidence separately" the revision exists for - the prices and the tickets above
  // it are unchanged, and a reader can diff the two case documents and see only this block and the chart's coverage.
  if (options.revised) {
    const cases = lanes.flatMap(lane => lane.cases);
    const stopPages = cases.filter(entry => entry.stops && entry.stops.drawn > 0);
    const incomplete = cases.filter(entry => entry.stops && entry.stops.complete === false);
    const states = [...new Set(lanes.filter(lane => lane.state_file).map(lane => path.basename(lane.state_file)))];
    casesDoc.revision = {
      revised: true,
      of: `trade-review-${day}.pdf`,
      subject: options.subject || null,
      send_key: options.mailKey || null,
      note: "A revised presentation of a window already delivered: the same tickets, counts, money and evidence limits, with the pages laid out to be read. No trade was re-assessed and no figure changed.",
      evidence: {
        stop_history: {
          pages_with_amendments: stopPages.length,
          accepted_amendments: stopPages.reduce((total, entry) => total + (Number(entry.stops.drawn) || 0), 0),
          refused_or_planned_not_drawn: cases.reduce((total, entry) => total + (entry.stops?.rejected || 0) + (entry.stops?.planned || 0), 0),
          states_used: states,
          // A page whose lane had no trader state cannot draw a path, and says so; the count is stated here so the
          // revision's own limits travel with it rather than being discovered page by page.
          pages_stated_incomplete: incomplete.length,
          lanes_stated_incomplete: [...new Set(lanes.filter(lane => lane.cases.some(entry => entry.stops && entry.stops.complete === false)).map(lane => lane.id))],
          source: "the lane's trader state file: its `moves` rows, accepted only where the row says the stop was moved"
        },
        reentries: {
          markers: cases.reduce((total, entry) => total + (Array.isArray(entry.reentries) ? entry.reentries.length : 0), 0),
          pages: cases.filter(entry => Array.isArray(entry.reentries) && entry.reentries.length).length,
          source: "the trader's placement rows marked reentry, paired by order ticket to a filled entry in the same lane's snapshot, inside the chart's own post-exit candles and before the cutoff"
        }
      }
    };
  }
  fs.writeFileSync(`${base}.json`, `${JSON.stringify(casesDoc, null, 2)}\n`, "utf8");
  let pdfPath;
  try {
    pdfPath = await render(html, `${base}.pdf`, { htmlPath: `${base}.html`, log });
  } catch (error) {
    console.error(`the review was written as HTML and JSON but the PDF could not be printed: ${error.message}`);
    return 1;
  }
  log(`${relative(pdfPath)} · ${win.from_london} → ${win.to_london} Europe/London · ${totals.closed} closed, ${totals.open} open at the cutoff, realised ${money(totals.realised)}, open ${totals.floating === null ? "P/L not stated" : money(totals.floating)}${totals.later_observation ? ` (later read ${stamp(totals.later_observation.read_utc)}: ${money(totals.later_observation.value)})` : ""}`);
  if (options.revised) {
    log(`  revised presentation: the same window, tickets and money; layout only · subject "${options.subject || "(the day's own summary)"}" · slot ${options.mailKey || day}`);
  }
  lanes.forEach(lane => {
    if (!lane.available) {
      log(`  ${lane.id}: NOT PUBLISHED - ${lane.notes[0] || "no data"}`);
      return;
    }
    log(`  ${lane.id}: ${lane.counts.closed} closed, ${lane.counts.open} open, realised ${money(lane.realised)}, open ${lane.floating === null ? "P/L not stated" : money(lane.floating)}, snapshot ${stamp(lane.snapshot_utc)}`);
    lane.cases.forEach(entry => {
      // The same vocabulary the page uses: an open position's figure is stated only where the build holds a valuation at
      // the cutoff, and a close after it is named as such rather than printed as the night's open money.
      const value = entry.status !== "open"
        ? `${money(entry.trade.net_profit)} net`
        : entry.trade.later_close
          ? `closed ${stamp(entry.trade.later_close.time_utc)} for ${money(entry.trade.later_close.net_profit)}, after the cutoff`
          : entry.valuation?.available_at_cutoff === true
            ? `${money(entry.trade.floating)} open at the cutoff`
            : `open at the cutoff, P/L not stated${entry.valuation?.read_utc ? ` (later read ${stamp(entry.valuation.read_utc)}: ${money(entry.trade.floating)})` : ""}`;
      log(`    ${entry.trade.symbol} ${entry.trade.side} ${entry.trade.ticket}: ${value}, ${entry.exit.label}, before fill ${entry.sequence.at_fill.verdict}, before placing ${entry.sequence.at_placement.assessed ? entry.sequence.at_placement.verdict : "not stated"}`);
    });
    lane.notes.forEach(note => log(`    note: ${note}`));
  });
  if (relay.available) {
    log(`  relay: ${relay.source_lane || "?"} → #${relay.destination?.login ?? "?"} · ${relay.counts.closed} copies closed, ${relay.counts.open} open at the cutoff${relay.counts.cancelled ? `, ${relay.counts.cancelled} refused` : ""}, realised ${money(relay.realised)}${relay.floating === null ? "" : `, open ${money(relay.floating)}`}${relay.after_cutoff ? `, ${money(relay.after_cutoff)} closed after the cutoff` : ""} · document ${stamp(relay.generated_utc)}${relay.complete === false ? " · record not whole for this window" : ""}`);
    relay.notes.forEach(note => log(`    note: ${note.text}`));
  } else {
    log(`  relay: NOT SUPPLIED - ${relay.notes[0]?.text || "no copier document"}`);
  }
  if (!options.send) return 0;
  let delivered;
  try {
    delivered = await deliver({ options, lanes, pdfPath, day, window: win, log });
  } catch (error) {
    console.error(`the review was built but not sent: ${error.message}`);
    return 1;
  }
  return delivered.sent || delivered.dry_run ? 0 : 0;
}

module.exports = {
  USAGE,
  UsageError,
  parseArgs,
  reviewDay,
  reviewWindow,
  londonInstant,
  addDays,
  selectWindowTrades,
  nearestMarkedLine,
  exitEnding,
  sequenceSentence,
  checksSentence,
  checksShort,
  checksBlock,
  entryBlock,
  stopsBlock,
  exitBlock,
  resultBlock,
  stopMovesFor,
  placementFor,
  stopHistory,
  stopAt,
  reentriesFor,
  chartPanels,
  MAX_BARS_PER_PANEL,
  CHART_WIDTH,
  CHART_HEIGHT,
  windowBars,
  buildCase,
  buildLane,
  relayDocument,
  relayCopyFor,
  relayBlock,
  relayCaseCounts,
  evidenceGaps,
  stateArgs,
  chartSvg,
  chartKey,
  chartCoverage,
  exitReading,
  pageHtml,
  coverHtml,
  indexHtml,
  documentHtml,
  emailText,
  emailConfigReport,
  appendDeliveryRecord,
  deliver,
  main
};

if (require.main === module) {
  main().then(code => process.exit(code), error => {
    console.error(`the review failed: ${error && error.message ? error.message : error}`);
    process.exit(1);
  });
}

