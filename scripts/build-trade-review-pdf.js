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
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const strategy = require("../lib/l2l_strategy.js");
const mail = require("../lib/smtp_client.js");
const n8nMail = require("../lib/n8n_mail_client.js");
// The day, the week to date, the month to date and the rolling 30 days, added up in one place: the cover, every model's
// summary page and the mail are all set from the same tallies, so the two documents cannot state different figures for one
// night.
const { periodWindows, periodBundle, trendComparison, reconciles, winRateText, winRatePercent, pairRateTable, pairRateGrid, pairRateCell } = require("../lib/trade_review_periods.js");
// Whether each account's terminal was connected over the reporting period, from the sampled publication archive
// `scripts/recover-connection-history.js` writes: one place decides what is a failure, and the cover, the mail and this
// run's log all state the same verdicts.
const connectionsLib = require("../lib/trade_review_connections.js");
const { connectionAlerts, connectionStateOf, isAlertKind } = connectionsLib;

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
// The page template's own version, bumped by hand whenever the drawing or the page's furniture changes. It is not a
// substitute for the file's hash: it exists so a delivered PDF can be told from one built by a template that has since
// moved, without needing the checkout that built it. The document's annotation rule is part of this number - the
// 8 December review was drawn by an older template that put its event labels in the right-hand stack.
const BUILD_TEMPLATE_VERSION = "trade-review-template-3-vertical-leaders";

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
  "  --revision-note <s>   that sentence, in the caller's own words: what this revision changed. Without it the build says",
  "                        the one thing every revision can - the same window, tickets and money, and every difference",
  "                        from the first copy stated on the page it is on",
  "  --dry-run             with --send, assemble and name everything and deliver nothing",
  "  --mail-key <key>      the duplicate-protection slot to send under (default: the review day). A hand-run test",
  "                        passes its own key so it does not consume the day's slot; the scheduled wrapper never does",
  "  --only <lane:ticket,…> build only these tickets, as a preview of a layout rather than the day's review; each lane's",
  "                        counts and money are recomputed from what is left and the cover says it is a preview",
  "  --missed-days <list>  comma-separated days whose review was never delivered, stated on the cover",
  "  --history <lane=path> closes an earlier published snapshot still holds for one lane, recovered by",
  "                        scripts/recover-trade-history.js: the record's own rows, extending the week, the month and the",
  "                        rolling 30 days back past this snapshot's bounded window, and adding no page to the night",
  "  --history-dir <dir>   one <lane>.json in that directory, read the same way",
  "  --connections <path>  the sampled publication archive scripts/recover-connection-history.js writes: one read per",
  "                        published commit, from which each account's connection over the period is judged. A period in",
  "                        which any account's terminal was disconnected, or published nothing at all, raises the red",
  "                        banner at the top of the cover, the block at the top of the mail and the [CONNECTION ALERT] tag",
  "                        on the subject; a healthy period raises nothing",
  "  --copier-later <path> the relay's own document as it was read at the cutoff, when the one named by --copier was",
  "                        written before it: used only to prove the relay's record covers the minutes to 21:00, never",
  "                        to restate a copy's money or a position's floating value",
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
    copierLater: null,
    state: [],
    magic: DEFAULT_MAGIC,
    lane: "ftmo-1",
    out: DEFAULT_OUT,
    name: null,
    send: false,
    dryRun: false,
    subject: null,
    revised: false,
    revisionNote: null,
    mailKey: null,
    missedDays: [],
    only: [],
    history: [],
    historyDir: null,
    connections: null,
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
      case "--copier-later":
        options.copierLater = path.resolve(REPO_ROOT, take(token, next));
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
      case "--revision-note":
        options.revisionNote = take(token, next).trim();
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
      case "--history": {
        const raw = take(token, next);
        if (!/^[A-Za-z0-9._-]+=(.+)$/.test(raw)) throw new UsageError(`--history ${raw} is not a lane=path pair.`);
        options.history.push(raw);
        break;
      }
      case "--history-dir":
        options.historyDir = path.resolve(REPO_ROOT, take(token, next));
        break;
      case "--connections":
        options.connections = path.resolve(REPO_ROOT, take(token, next));
        break;
      case "--only":
        options.only = take(token, next)
          .split(",")
          .map(entry => entry.trim())
          .filter(Boolean);
        for (const key of options.only) {
          if (!/^[A-Za-z0-9._-]+:\d+$/.test(key)) throw new UsageError(`--only ${key} is not a lane:ticket key.`);
        }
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

// A file this build read, as the audit states it: its path, its size and the sha256 of the exact bytes read. A reader
// with the same file can check that the denominator a page prints came from the bytes named here, rather than from a
// copy that happened to be on disk an hour later.
function fileFacts(target) {
  try {
    const bytes = fs.readFileSync(target);
    return { path: target, bytes: bytes.length, sha256: crypto.createHash("sha256").update(bytes).digest("hex") };
  } catch {
    return { path: target, bytes: null, sha256: null };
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

// The date in the words a reader takes a summary from, and the short form the reporting-period line uses. Spelled here
// rather than through a locale, so the same day reads the same way on every host that builds a review.
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function dayParts(day) {
  const [year, month, date] = String(day).split("-").map(Number);
  return { year, month, date, at: Date.UTC(year, month - 1, date) };
}

// "4 December" - the day and the month, with no zero-padded number in front of it.
function shortDate(day) {
  const parts = dayParts(day);
  if (!Number.isFinite(parts.at)) return String(day || "—");
  return `${parts.date} ${MONTH_NAMES[parts.month - 1] || ""}`.trim();
}

// "Friday 4 December 2026" - the review's own date, as a person would say it.
function longDate(day) {
  const parts = dayParts(day);
  if (!Number.isFinite(parts.at)) return String(day || "—");
  return `${WEEKDAY_NAMES[new Date(parts.at).getUTCDay()]} ${parts.date} ${MONTH_NAMES[parts.month - 1] || ""} ${parts.year}`.trim();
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

// The review day's periods: the night itself, the week to date, the month to date and the rolling 30 days, each placed on
// the London clock with the same cutoff the night uses - and, where the builder has read how far back its records reach,
// the lifetime of those records. The arithmetic is lib/trade_review_periods.js; this only names the day and hands it the
// reach the lanes reported. `recordFromMs` is null until the lanes are built, so the four calendar periods can be placed
// and checked against the window before any record is read, and the fifth joins them once a record can date it.
function periodsForDay(day, recordFromMs = null) {
  return periodWindows({ day, londonInstant, cutoffHour: CUTOFF_HOUR, recordFromMs });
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
// triggered on, so the level is the line the fill sits nearest - and only if the fill is nearer that line than any
// other, which is the same "closer to one price than the other" reading the stop and the target get. A fill that sits
// between two lines equally has no level, and the page says so rather than picking one.
//
// The ladder read is the lane's own grid, and the grid is read by the strategy module's own function: the marked ladder
// for the two lanes that trade it, and the marked ladder with a midpoint between every adjacent pair for the second
// account. That distinction is evidence, not decoration - a 0.5L2L ticket is triggered on a midpoint, and a review that
// tied such a fill to a marked line seven hundred points away would read three legs at bars the lane never looked at.
// Which line was used is stated with the reading (`grid`, `role`), so nothing is relabelled quietly.
function nearestMarkedLine(levelsDoc, symbol, price, point = null, grid = "full") {
  const rows = Array.isArray(levelsDoc?.instruments) ? levelsDoc.instruments : [];
  const instrument = rows.find(row => row && row.symbol === symbol) || null;
  const ladder = strategy.gridLevels(Array.isArray(instrument?.levels) ? instrument.levels : [], grid);
  const markedPrices = (Array.isArray(instrument?.levels) ? instrument.levels : [])
    .map(row => Number(row?.price))
    .filter(value => Number.isFinite(value) && value > 0);
  const priced = ladder
    .map(row => ({ price: Number(row.price), role: row.role, label: row.label || null }))
    .filter(row => Number.isFinite(row.price) && row.price > 0)
    .sort((a, b) => a.price - b.price);
  const prices = priced.map(row => row.price);
  const gridName = strategy.normaliseGrid(grid);
  const word = gridName === "half" ? "line of this lane's grid" : "marked line";
  const kindOf = row => ({
    grid: gridName,
    role: row.role === "midpoint" ? "midpoint" : "marked",
    label: row.label || null,
    // A midpoint names the two marked lines it stands between, so a page can say where the level came from.
    between: row.role === "midpoint"
      ? markedPrices.slice().sort((a, b) => Math.abs(a - row.price) - Math.abs(b - row.price)).slice(0, 2)
      : null
  });
  if (!prices.length || !Number.isFinite(Number(price))) {
    return { level: null, spacing: null, marked: prices.length, grid: gridName, role: null, label: null, between: null, reason: "no marked line is published for this pair" };
  }
  const gaps = prices.slice(1).map((value, index) => value - prices[index]).filter(value => value > 0);
  const spacing = gaps.length ? gaps.sort((a, b) => a - b)[Math.floor(gaps.length / 2)] : null;
  let best = null;
  for (const row of priced) {
    const distance = Math.abs(Number(price) - row.price);
    if (best === null || distance < best.distance) best = { ...row, distance };
  }
  const pointSize = Number(point) > 0 ? Number(point) : null;
  const limit = spacing === null ? null : spacing / 2;
  if (limit === null) {
    // A ladder with one mark, or with no measurable step, cannot state where its step is: the trade is only tied to
    // the line when the fill sits on it to within a few grid points.
    const tolerance = pointSize === null ? 0 : pointSize * 5;
    return best.distance <= tolerance
      ? { level: best.price, spacing, marked: prices.length, distance: best.distance, next_gap: null, provisional: true, ...kindOf(best) }
      : { level: null, spacing: null, marked: prices.length, nearest: best.price, distance: best.distance, reason: `the ladder states no step, so a fill ${round(best.distance)} from its only ${word} cannot be tied to it`, grid: gridName, role: null, label: null, between: null };
  }
  if (best.distance > limit) {
    return {
      level: null,
      spacing,
      marked: prices.length,
      nearest: best.price,
      distance: best.distance,
      reason: `the fill sits ${round(best.distance)} from the nearest ${word} ${round(best.price)}, past half a step (${round(limit)}) of this ladder`,
      grid: gridName,
      role: null,
      label: null,
      between: null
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
  return { level: best.price, spacing, marked: prices.length, distance: best.distance, next_gap: nextGap, provisional, ...kindOf(best) };
}

// The ladder rows an instrument was marked with, on the grid a lane reads them on: the marked lines themselves, plus -
// on the half lane - the midpoint between every adjacent pair, which is what that lane's own gate reads.
function ladderRows(levelsDoc, symbol, grid = "full") {
  const rows = Array.isArray(levelsDoc?.instruments) ? levelsDoc.instruments : [];
  const instrument = rows.find(row => row && row.symbol === symbol) || null;
  return strategy.gridLevels(Array.isArray(instrument?.levels) ? instrument.levels : [], grid)
    .map(row => ({ price: Number(row.price), role: row.role === "midpoint" ? "midpoint" : "marked", label: row.label || null }))
    .filter(row => Number.isFinite(row.price) && row.price > 0)
    .sort((a, b) => b.price - a.price);
}

// The rungs a chart draws: every line inside the window's own price range, and at most `limit` just outside it on each
// side - the ones that explain where the trigger came from, and no more. A ladder drawn end to end is the clutter this
// page exists to remove.
function nearbyLines(rows, { low, high, limit = 2 }) {
  const list = Array.isArray(rows) ? rows : [];
  const inside = list.filter(row => row.price >= low && row.price <= high);
  const above = list.filter(row => row.price > high).sort((a, b) => a.price - b.price).slice(0, limit);
  const below = list.filter(row => row.price < low).sort((a, b) => b.price - a.price).slice(0, limit);
  return inside.concat(above, below).sort((a, b) => b.price - a.price);
}


function round(value, digits = 2) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  const scale = 10 ** digits;
  return Math.round(number * scale) / scale;
}

// --- R, and the money risk it is divided by ------------------------------------------------------------------------
//
// An R is a result over the money the trade was placed at risk with. The account's record states the risk as a price
// distance - the stop the ticket was accepted with, and the price it actually filled at - so the money risk is that
// distance times the instrument's contract size times the lot size, in the currency the instrument pays its profit in.
// Every one of those facts is read, never guessed: where any is missing the ticket states `Unavailable` and the reason.
// A zero or unknown risk rendered as "0R" is a figure a reader would take and be wrong about, so it is not printed.
const PROFIT_CURRENCY_BY_SYMBOL = {
  // The CFDs these lanes trade, whose symbols do not end in a currency code: they are quoted and settled in dollars,
  // which is also the accounts' own currency. A symbol that is neither named here nor shaped like a pair states no
  // currency rather than borrowing the account's, and its tickets then state no R.
  XAUUSD: "USD",
  XAGUSD: "USD",
  BTCUSD: "USD",
  ETHUSD: "USD",
  US100: "USD",
  "US100.CASH": "USD",
  US30: "USD",
  "US30.CASH": "USD",
  US500: "USD",
  "US500.CASH": "USD",
  NAS100: "USD"
};

function profitCurrency(symbol) {
  const key = String(symbol === null || symbol === undefined ? "" : symbol).trim().toUpperCase();
  if (!key) return null;
  if (PROFIT_CURRENCY_BY_SYMBOL[key]) return PROFIT_CURRENCY_BY_SYMBOL[key];
  // A pair states its own: EURUSD pays in dollars, GBPJPY in yen.
  return /^[A-Z]{6}$/.test(key) ? key.slice(3) : null;
}

// An R in the one form the page and the mail both print: the sign, two places, and the letter. A value that is not
// stated is `Unavailable` - never a zero, which would read as a break-even trade.
function rText(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "Unavailable";
  const sign = number < 0 ? "\u2212" : number > 0 ? "+" : "";
  return `${sign}${Math.abs(number).toFixed(2)}R`;
}

// The stop the risk is measured from is the one the position was *accepted* with, which `stopEvidence` names along with
// the record it was read from - the trader's own placement row, or the stop held before its first amendment. A stop the
// account later trailed to is not a denominator: it is stated beside the R as what the stop was moved to, so a reader can
// see that the position's risk was taken from the level it opened with rather than from the level it ended on.
//
// `after_costs_exact` and `before_costs_exact` are the same quotients unrounded: the pages print two places, and the
// period totals add these, so a total is rounded once rather than once per ticket.
//
// `costs_r` is the third of those quotients and the one the "How Net R adds up" tables print: this position's own signed
// charges - its net result less its gross result - divided by its own original risk. It is calculated here, at full
// precision, from the position's own record, and never back-solved from a set of rounded columns: a cost column that was
// whatever made the printed columns add could not be checked against the venue's own charges.
function costsInR({ net, gross, riskMoney }) {
  const money = Number.isFinite(gross) && Number.isFinite(net) ? net - gross : null;
  const r = money === null || !(Number(riskMoney) > 0) ? null : money / Number(riskMoney);
  return {
    money_exact: money,
    money: money === null ? null : round(money, 2),
    r_exact: r,
    r: r === null ? null : round(r, 2)
  };
}

function rMultiple({ trade, instrument, accountCurrency = null, status = "closed", stopEvidence = null }) {
  const base = {
    available: false,
    reason: null,
    risk_price: null,
    risk_money: null,
    risk_money_exact: null,
    risk_currency: null,
    account_currency: accountCurrency ? String(accountCurrency).toUpperCase() : null,
    gross: null,
    net: null,
    costs: null,
    costs_money_exact: null,
    costs_r: null,
    costs_r_exact: null,
    before_costs: null,
    after_costs: null,
    before_costs_exact: null,
    after_costs_exact: null,
    // More deals than an entry and an exit is a position that was partly closed: its R is the whole position's, stated
    // with the fact so a reader is never told a partial is a separate ticket.
    partial: Number(trade && trade.deal_count) > 2,
    stop_source: null,
    stop_snapshot: null,
    stop_snapshot_agrees: null,
    stop_moved_to: null,
    stop_evidence: null,
    text: "Unavailable"
  };
  const unavailable = reason => ({ ...base, reason });
  if (!trade) return unavailable("no trade is recorded, so there is no risk to divide a result by");
  if (status === "open") return unavailable("the position was still open at the cutoff, so no result is realised and no R is stated");
  const fill = Number(trade.price_open);
  const snapshotStop = Number(trade.stop_loss);
  const evidenceStop = stopEvidence ? statedNumber(stopEvidence.price) : null;
  const stop = evidenceStop === null ? snapshotStop : evidenceStop;
  const volume = Number(trade.volume);
  const contract = Number(instrument && instrument.contract_size);
  const gross = Number(trade.profit);
  const net = Number(trade.net_profit);
  const currency = profitCurrency(trade.symbol);
  if (!Number.isFinite(stop) || stop <= 0) return unavailable("no stop is recorded on this ticket, so there is no risk to divide by");
  if (!Number.isFinite(fill) || fill <= 0) return unavailable("no fill is recorded on this ticket, so the distance to its own stop cannot be read");
  if (!Number.isFinite(volume) || volume <= 0) return unavailable("no lot size is recorded on this ticket, so the money risk cannot be counted");
  if (!Number.isFinite(contract) || contract <= 0) return unavailable(`the account's record states no contract size for ${trade.symbol}, so a money risk cannot be counted`);
  if (!currency) return unavailable(`the currency ${trade.symbol}'s profit is paid in is not stated by this record, so no money risk in the account's money can be counted`);
  if (!base.account_currency) return unavailable("the account's own currency is not in this build, so its risk and its result cannot be put in the same money");
  if (currency !== base.account_currency) return unavailable(`the result is paid in ${currency} and the account is kept in ${base.account_currency}, so a multiple of the risk would mix two currencies`);
  const riskPrice = Math.abs(fill - stop);
  if (!(riskPrice > 0)) return unavailable("the fill sits on the stop, so the money risk is zero and an R would divide by it");
  if (!Number.isFinite(net)) return unavailable("the record states no net result for this ticket, so there is nothing to divide by its risk");
  const riskMoney = riskPrice * contract * volume;
  const netR = net / riskMoney;
  const grossR = Number.isFinite(gross) ? gross / riskMoney : null;
  const charges = costsInR({ net, gross, riskMoney });
  // The account's own record should still carry the level the position ended holding: the stop it was accepted with where
  // the stop never moved, and the level it was moved to where it did. A record that carries neither is stated as the
  // disagreement it is, rather than silently divided by.
  const tolerance = 0.5 * Math.pow(10, -Math.max(0, Math.min(8, Number(trade.digits) || 2)));
  const movedTo = stopEvidence ? statedNumber(stopEvidence.moved_to) : null;
  const expected = movedTo !== null ? movedTo : stopEvidence ? statedNumber(stopEvidence.price) : null;
  const agrees = stopEvidence && Number.isFinite(snapshotStop) && expected !== null
    ? Math.abs(snapshotStop - expected) <= tolerance
    : null;
  return {
    ...base,
    available: true,
    risk_price: round(riskPrice, 6),
    risk_money: round(riskMoney, 2),
    risk_money_exact: riskMoney,
    risk_currency: currency,
    gross: Number.isFinite(gross) ? round(gross, 2) : null,
    net: round(net, 2),
    costs: charges.money,
    costs_money_exact: charges.money_exact,
    costs_r: charges.r,
    costs_r_exact: charges.r_exact,
    before_costs: Number.isFinite(gross) ? round(grossR, 2) : null,
    after_costs: round(netR, 2),
    before_costs_exact: Number.isFinite(gross) ? grossR : null,
    after_costs_exact: netR,
    stop_snapshot: Number.isFinite(snapshotStop) ? snapshotStop : null,
    stop_snapshot_agrees: agrees,
    stop_moved_to: stopEvidence ? statedNumber(stopEvidence.moved_to) : null,
    stop_evidence: stopEvidence || null,
    stop_source: stopEvidence && stopEvidence.text
      ? `${stopEvidence.text}: ${stop} against the fill at ${fill}`
      : `the stop the ticket was placed with, ${stop}, and the price it filled at, ${fill}`,
    text: rText(round(netR, 2))
  };
}

// How often a closed trade went the right way, over every closed trade there was.
//
// The owner's rule (2026-12-04): a close of exactly zero at the account's money precision is a break-even, so it is not
// a win - and it still counts in the denominator, because the rate says "of every trade closed", not "of the trades that
// went one way or the other". An open position has decided nothing and is in neither figure. A window with no closed
// trade states `Unavailable` rather than a percentage of nothing.
function winRateOf(cases) {
  const list = Array.isArray(cases) ? cases : [];
  // A relay copy carries its money at the top level and a lane's ticket under `trade`, so both shapes are read here: a
  // copy whose result was looked for in the wrong place would have counted as a break-even.
  const netOf = entry => {
    const raw = entry && entry.trade ? entry.trade.net_profit : entry && entry.net_profit;
    return raw === null || raw === undefined || raw === "" ? Number.NaN : Number(raw);
  };
  const closed = list.filter(entry => entry && entry.status !== "open" && Number.isFinite(netOf(entry)));
  const wins = closed.filter(entry => netOf(entry) > 0).length;
  const losses = closed.filter(entry => netOf(entry) < 0).length;
  const breakevens = closed.length - wins - losses;
  return {
    wins,
    losses,
    breakevens,
    // The two names the trade pages already read: the trades that went one way or the other, and the break-evens.
    decisions: wins + losses,
    scratch: breakevens,
    closed: closed.length,
    value: closed.length ? round(wins / closed.length, 4) : null,
    stated: closed.length > 0,
    // The one wording the periods module prints too: the rate to one decimal place where it is not whole, and the counts
    // beside it. `winRateText` is that shared formatter, so the cover's overall rate and the per-pair table's cells
    // cannot state one rate two ways.
    text: winRateText(wins, closed.length),
    basis: "wins over every closed trade, with a break-even counted in the denominator; an open position has decided nothing"
  };
}

// The lane's, and the window's, R totals: how many tickets carry one, the sum gross and net of charges, the mean, and
// the best and worst ticket - each null where no ticket carries an R, so a total of nothing is stated as unavailable
// rather than as zero.
//
// The sum is over the unrounded quotients each ticket's R was calculated as, rounded once at the end: a headline that
// added seventy-three already-rounded figures would carry seventy-three roundings into one number. A ticket whose R
// carries only its printed value is summed at that value, which is the same rule with one rounding fewer.
function rTotals(cases) {
  const list = Array.isArray(cases) ? cases : [];
  const rows = list.filter(entry => entry.r && entry.r.available === true);
  const exact = (entry, key) => {
    const value = Number(entry.r[`${key}_exact`]);
    if (Number.isFinite(value)) return value;
    // A row that states no such figure states nothing: a missing gross result is not a gross result of zero, and adding
    // it as one is how a total comes to cover part of a set without saying so.
    const printed = entry.r[key];
    if (printed === null || printed === undefined || printed === "") return null;
    const number = Number(printed);
    return Number.isFinite(number) ? number : null;
  };
  // The set's total at full precision, before any rounding. It is what the review's own figure is added up from: the
  // accounts' printed hundredths are for printing, and a headline built out of them is a different number from the
  // tickets' own. On 25 December the three FTMO accounts read −0.86R, +1.76R and −0.34R - three roundings of
  // −0.8559R, +1.7633R and −0.3362R - which add to +0.56R, while the seven closed trades behind them sum to +0.5712R
  // and the day's own period row prints +0.57R. One set of tickets, one total: summed here, rounded once.
  const total = key => {
    if (!rows.length) return null;
    const values = rows.map(entry => exact(entry, key));
    if (values.some(value => value === null)) return null;
    return values.reduce((accumulator, value) => accumulator + value, 0);
  };
  const sum = key => {
    const value = total(key);
    return value === null ? null : round(value, 2);
  };
  const values = rows.map(entry => exact(entry, "after_costs")).filter(Number.isFinite);
  return {
    count: rows.length,
    sum_before: sum("before_costs"),
    sum_after: sum("after_costs"),
    sum_before_exact: total("before_costs"),
    sum_after_exact: total("after_costs"),
    mean_after: values.length ? round(values.reduce((total, value) => total + value, 0) / values.length, 2) : null,
    best: values.length ? round(Math.max(...values), 2) : null,
    worst: values.length ? round(Math.min(...values), 2) : null,
    // Every ticket that could not carry an R, with the reason, so the cover can state how many and the case JSON can
    // say why ticket by ticket.
    unavailable: list
      .filter(entry => !(entry.r && entry.r.available === true))
      .map(entry => ({
        lane: entry.lane && entry.lane.id ? entry.lane.id : null,
        ticket: entry.trade ? entry.trade.ticket : null,
        reason: (entry.r && entry.r.reason) || "no R is stated"
      }))
  };
}

// The bars a page draws: fifty completed candles before the fill, every candle the trade lived through, and up to fifty
// after the exit. The trade itself is never cut short - a page that drew only a lead-in and a lead-out could not show
// what happened in the middle of a long position.
//
// The series is also cut at the cutoff. A catch-up run reads a snapshot written after 21:00, and those candles belong
// to the next review day: drawing them would put trading the window excludes inside the window's own chart.
//
// The frame is fixed and the trade is not, so a long position is what gives way: where the fifty-and-fifty framing would
// push the chart past the candles a legible panel holds, the lead-in narrows to thirty and the lead-out to twenty-five.
// What is never done is change the timeframe or shorten the trade, and the page states which framing it used.
//
// What the series actually holds is counted as well as drawn. A snapshot can begin an hour before the fill, and it can
// end before fifty candles after the exit have finished; both are stated on the page rather than padded with candles
// that were never published.
// One ticket as the period tables count it.
//
// The period arithmetic counts rows, not cases: the instant a ticket closed, the money it made and its own R. That is
// deliberate - a row is the whole of what a period needs and nothing else, so a total over rows cannot start to depend
// on a chart, a stop history or a page's prose.
//
// `null` is the record saying nothing, and it stays null. Read as a zero, a ticket with no money on it would be counted
// as a break-even, and a ticket with no R would quietly shrink the R total it is not in: both are the faults the tally's
// completeness rule exists to stop.
function statedNumber(value) {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function periodRowOf(account, entry) {
  const trade = entry && entry.trade ? entry.trade : {};
  const open = !entry || entry.status === "open";
  const closedMs = Date.parse(trade.closed_utc || "");
  return {
    account: String(account),
    ticket: trade.ticket === null || trade.ticket === undefined ? null : String(trade.ticket),
    symbol: trade.symbol || null,
    status: open ? "open" : "closed",
    closed_ms: open || !Number.isFinite(closedMs) ? null : closedMs,
    net: open ? null : statedNumber(trade.net_profit),
    r: entry && entry.r && entry.r.available === true ? statedNumber(entry.r.after_costs) : null,
    // The same figure unrounded, so the period's total is the quotient added and rounded once rather than the sum of
    // rounded rows. Both travel on the row: the page prints `r`, the tally sums `r_exact`.
    r_exact: entry && entry.r && entry.r.available === true ? statedNumber(entry.r.after_costs_exact) : null,
    // The same ticket's R before the venue's charges, carried beside its net R so a period's tally can state both: the
    // model pages print the net figure and the gross one, and neither is re-derived from a page's prose.
    r_before: entry && entry.r && entry.r.available === true ? statedNumber(entry.r.before_costs) : null,
    r_before_exact: entry && entry.r && entry.r.available === true ? statedNumber(entry.r.before_costs_exact) : null,
    // The charges themselves in this ticket's own R, as `costsInR` calculated them: what the "How Net R adds up" cost
    // column sums. Carried on the row rather than recomputed by the tally, so the column is the record's own arithmetic.
    costs_r: entry && entry.r && entry.r.available === true ? statedNumber(entry.r.costs_r) : null,
    costs_r_exact: entry && entry.r && entry.r.available === true ? statedNumber(entry.r.costs_r_exact) : null,
    r_reason: entry && entry.r && entry.r.available === true ? null : (entry && entry.r && entry.r.reason) || "no R is stated for this ticket"
  };
}

// One closed ticket as the account's own record keeps it, whether or not it closed inside this night's window. The rows
// the week, the month and the rolling 30 days are counted from have to be the record's closes, not the pages this review
// happens to show: a week summed over the night's own pages is the night wearing the week's name.
//
// Its R is the same arithmetic its page states - `rMultiple` over the record row itself, with the same instrument spec, the
// same account currency and the same evidenced original stop `buildCase` passes - so a ticket in a table and the page
// printed for it can never state two different multiples.
function closedPeriodRow(lane, feed, row, state = null) {
  const closedMs = Date.parse(row && row.closed ? row.closed.time_utc || "" : "");
  const instrument = instrumentFor(feed, row && row.symbol);
  const stopEvidence = originalStopEvidence({ trade: row, state });
  const r = rMultiple({ trade: row, instrument, accountCurrency: lane.currency, status: "closed", stopEvidence });
  return {
    account: String(lane.id),
    ticket: row && (row.position_id ?? row.ticket) !== undefined && (row.position_id ?? row.ticket) !== null ? String(row.position_id ?? row.ticket) : null,
    symbol: (row && row.symbol) || null,
    status: "closed",
    closed_ms: Number.isFinite(closedMs) ? closedMs : null,
    net: statedNumber(row && row.net_profit),
    r: r.available === true ? statedNumber(r.after_costs) : null,
    r_exact: r.available === true ? statedNumber(r.after_costs_exact) : null,
    r_before: r.available === true ? statedNumber(r.before_costs) : null,
    r_before_exact: r.available === true ? statedNumber(r.before_costs_exact) : null,
    costs_r: r.available === true ? statedNumber(r.costs_r) : null,
    costs_r_exact: r.available === true ? statedNumber(r.costs_r_exact) : null,
    r_reason: r.available === true ? null : r.reason,
    // The account's own identity of the position and what its denominator rests on, so the week's rows and the day's
    // pages are evidenced by one record rather than two.
    position_id: row && row.position_id !== undefined ? row.position_id : null,
    stop_evidence: stopEvidence
  };
}

// The instrument vocabulary the period tables group on: the report's own, so an instrument row can never name a
// different instrument than the trade pages beneath it.
const PERIOD_KEYS = { keyOf: instrumentKey, labelOf: instrumentLabel, orderOf: instrumentOrder };

const BARS_BEFORE_FILL = 50;
const BARS_AFTER_EXIT = 50;
// The narrower framing, used only when the wide one would not fit. The lead-in gives up more than the lead-out because
// the trade's own candles are the ones a reader is reading.
const FITTED_BARS_BEFORE = 30;
const FITTED_BARS_AFTER = 25;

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
  const centre = fillIndex === -1 ? sorted.length - 1 : fillIndex;
  const last = exitIndex === -1 ? sorted.length - 1 : exitIndex;
  const frameOf = (before, after) => {
    const start = Math.max(0, centre - before);
    const end = Math.min(sorted.length, last + 1 + after);
    return { before, after, start, end, rows: sorted.slice(start, end) };
  };
  const wide = frameOf(BARS_BEFORE_FILL, BARS_AFTER_EXIT);
  // The wide framing draws more candles than a panel can hold legibly: narrow the lead-in and the lead-out rather than
  // the trade, and say so on the page.
  const adaptive = wide.rows.length > MAX_BARS_PER_PANEL;
  const frame = adaptive ? frameOf(FITTED_BARS_BEFORE, FITTED_BARS_AFTER) : wide;
  const drawn = frame.rows;
  const start = frame.start;
  const end = frame.end;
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
    // The coverage the page states: requested, drawn, and what the series actually held on each side. `adaptive` and the
    // two default figures are here so the caption can say which of the two framings the frame is drawn in, rather than
    // implying fifty candles on a chart that holds thirty.
    adaptive,
    requested_before: frame.before,
    requested_after: frame.after,
    default_before: BARS_BEFORE_FILL,
    default_after: BARS_AFTER_EXIT,
    before_fill: drawnBefore,
    after_exit: drawnAfter,
    available_before: availableBefore,
    available_after: availableAfter,
    // A side is short when the series itself runs out, not when the cutoff stops the drawing: those are different
    // statements and the page makes only the one that is true.
    missing_before: Math.max(0, frame.before - Math.min(availableBefore, frame.before)),
    missing_after: cappedByCutoff ? 0 : Math.max(0, frame.after - Math.min(availableAfter, frame.after)),
    // A fill before the series begins has no lead-in at all, which is worth stating plainly.
    fill_bar_published: fillIndex !== -1,
    exit_bar_published: Number.isFinite(exitMs) ? exitIndex !== -1 : null
  };
}

// The candles around one event in the chart: ten completed M5 candles before the bar the event fell in, that bar, and
// ten after it - never a candle that opens at or after the cutoff. What the published series actually holds is counted
// rather than padded, so a window that could not be filled states how short it is instead of implying candles nobody
// published.
function contextWindow(bars, { eventMs, capMs = null, before = CONTEXT_BARS, after = CONTEXT_BARS }) {
  const rows = (Array.isArray(bars) ? bars : [])
    .filter(row => Number.isFinite(Date.parse(row?.time_utc || "")))
    .sort((a, b) => Date.parse(a.time_utc) - Date.parse(b.time_utc));
  const capped = Number.isFinite(capMs) ? rows.filter(row => Date.parse(row.time_utc) < capMs) : rows;
  const cutByCap = capped.length < rows.length;
  const eventIndex = Number.isFinite(eventMs)
    ? capped.findIndex(row => Date.parse(row.time_utc) <= eventMs && Date.parse(row.time_utc) + BAR_MS > eventMs)
    : -1;
  const empty = note => ({
    status: "none",
    event_utc: Number.isFinite(eventMs) ? new Date(eventMs).toISOString() : null,
    event_index: -1,
    bars: [],
    requested_before: before,
    requested_after: after,
    before: 0,
    after: 0,
    available_before: 0,
    available_after: 0,
    missing_before: before,
    missing_after: after,
    capped_at_cutoff: cutByCap,
    from_utc: null,
    to_utc: null,
    note
  });
  if (eventIndex === -1) {
    return empty(cutByCap
      ? "the event is not inside the candles this window may draw: it happened at or after the 21:00 London cutoff, or before the published series begins."
      : "no M5 candle was published for the bar this event fell in, so the window has no centre to draw.");
  }
  const start = Math.max(0, eventIndex - before);
  const end = Math.min(capped.length, eventIndex + 1 + after);
  const drawn = capped.slice(start, end);
  const availableBefore = eventIndex;
  const availableAfter = capped.length - eventIndex - 1;
  // A side is short when the series itself runs out, not when the cutoff stops the drawing: those are different
  // statements, and the caption makes only the one that is true.
  const cappedByCutoff = cutByCap && end >= capped.length;
  return {
    status: "centred",
    event_utc: new Date(eventMs).toISOString(),
    event_index: eventIndex - start,
    bars: drawn,
    requested_before: before,
    requested_after: after,
    before: eventIndex - start,
    after: end - eventIndex - 1,
    available_before: availableBefore,
    available_after: availableAfter,
    missing_before: Math.max(0, before - Math.min(availableBefore, before)),
    missing_after: cappedByCutoff ? 0 : Math.max(0, after - Math.min(availableAfter, after)),
    capped_at_cutoff: cappedByCutoff,
    from_utc: drawn.length ? drawn[0].time_utc : null,
    to_utc: drawn.length ? drawn[drawn.length - 1].time_utc : null,
    note: null
  };
}

// The last candles a position published before the cutoff: what the exit window shows for a position the cutoff caught,
// where there is no exit bar inside the window to centre on.
function tailWindow(bars, { capMs = null, count = CONTEXT_BARS }) {
  const rows = (Array.isArray(bars) ? bars : [])
    .filter(row => Number.isFinite(Date.parse(row?.time_utc || "")))
    .sort((a, b) => Date.parse(a.time_utc) - Date.parse(b.time_utc));
  const capped = Number.isFinite(capMs) ? rows.filter(row => Date.parse(row.time_utc) < capMs) : rows;
  const drawn = capped.slice(Math.max(0, capped.length - count));
  return {
    status: drawn.length ? "tail" : "none",
    event_utc: null,
    event_index: -1,
    bars: drawn,
    requested_before: count,
    requested_after: 0,
    before: drawn.length,
    after: 0,
    available_before: capped.length,
    available_after: 0,
    missing_before: Math.max(0, count - drawn.length),
    missing_after: 0,
    capped_at_cutoff: capped.length < rows.length,
    from_utc: drawn.length ? drawn[0].time_utc : null,
    to_utc: drawn.length ? drawn[drawn.length - 1].time_utc : null,
    note: drawn.length ? null : "no M5 candle was published before the cutoff, so there is no window to draw."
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

// The risk a position was placed at, evidenced rather than assumed.
//
// The account's snapshot states a stop for a closed position, but it states the level the position's order was left
// holding - after any amendment the trader sent. A trailed stop is not a denominator: dividing a result by the distance to
// a breakeven stop divides by a risk the position was never placed at. So the stop is read from the two records that do
// state the original: the lane's own placement row, which carries the stop the order was sent with, and the first
// amendment's `held_stop`, which is the level in force before it moved. Where neither exists, the level the account's own
// record carries is used and named as exactly that - the account's stop, with no placement or amendment row to contradict
// it.
//
// The result is the evidence itself, not just a number: `kind` says which record the stop came from, `snapshot` and
// `moved_to` say what the position ended up holding, and `conflict` is set where two records that should agree do not - so
// the appendix can state a disagreement instead of choosing silently between two levels.
function originalStopEvidence({ trade, state, level = null }) {
  const moves = stopMovesFor(state, trade).filter(move => move.accepted === true && Number.isFinite(move.from));
  const placement = placementFor(state, trade, level);
  // A raw record row calls the account's stop `stop_loss`; a case's own trade block calls it `initial_stop`. Both are the
  // level the position ended holding, which is what the record evidences.
  const rawStop = trade && trade.stop_loss !== undefined && trade.stop_loss !== null ? trade.stop_loss : trade && trade.initial_stop;
  const snapshot = Number(rawStop);
  const digits = Number.isFinite(Number(trade?.digits)) ? Number(trade.digits) : 2;
  const tolerance = 0.5 * Math.pow(10, -Math.max(0, Math.min(8, digits)));
  const placed = placement && Number.isFinite(Number(placement.stop)) ? Number(placement.stop) : null;
  const firstHeld = moves.length ? Number(moves[0].from) : null;
  const movedTo = moves.length ? Number(moves[moves.length - 1].to) : null;
  const base = {
    snapshot: Number.isFinite(snapshot) ? snapshot : null,
    moved_to: movedTo,
    amendments: moves.length,
    placement_stop: placed,
    first_held: firstHeld,
    conflict: placed !== null && firstHeld !== null && Math.abs(placed - firstHeld) > tolerance
  };
  if (placed !== null) {
    return {
      ...base,
      price: placed,
      kind: "placement",
      text: "the stop the order was accepted with, from the lane's own placement row"
    };
  }
  if (firstHeld !== null) {
    return {
      ...base,
      price: firstHeld,
      kind: "amendment",
      text: `the stop held before this ticket's first amendment (${moves.length} amendment${moves.length === 1 ? "" : "s"} since), which is the level it was accepted with`
    };
  }
  if (Number.isFinite(snapshot)) {
    return {
      ...base,
      price: snapshot,
      kind: "record",
      text: "the stop the account's own record carries, with no placement or amendment row in this build to contradict it"
    };
  }
  return {
    ...base,
    price: null,
    kind: "none",
    text: null
  };
}

// What evidences each position's original stop, counted by account and by the record the level was read from.
//
// The level a position's R is divided by is the stop the order was accepted with. Three records can establish it, in
// this order of strength:
//
//   1. `placement` - the trader's own placement row, written when the order was accepted. It is the only record that
//      states the accepted stop by construction.
//   2. `amendment` - where no placement row survives (an order placed before tickets were carried), the stop held before
//      the ticket's first accepted amendment. A level is amended from the level in force, so that `from` is the accepted
//      stop.
//   3. `record` - the stop the account's own record carries. It is what the position ended holding: where the stop never
//      moved it is the accepted level, and where it did it is the level it was moved to. On its own it cannot prove the
//      stop was never moved, so a position evidenced this way is stated as such and never as "accepted".
//
// Agreement between two later records does not prove the stop was never moved: a snapshot's stop and a later amendment
// agree by construction where the trader trailed the stop to the level the position ended on, which is exactly what a
// moved stop looks like. So the counts keep "the snapshot agrees with the level this denominator rests on" separate from
// "a placement row establishes the opening level", and a reader can see how many of an account's denominators rest on
// each.
function evidenceCounts({ rows = [], state = null }) {
  const bucket = () => ({ placement: 0, amendment: 0, record: 0, none: 0, moved: 0, conflict: 0, snapshot_agrees: 0, snapshot_differs: 0 });
  const out = { closed: bucket(), open: bucket(), total: 0, accepted_evidenced: 0 };
  for (const row of Array.isArray(rows) ? rows : []) {
    const trade = row && row.trade ? row.trade : {};
    // A page's own evidence block is the record of what its R was divided by; a caller without one (an open position,
    // whose R is unavailable) has the same evidence worked out from its row here.
    const evidence = row && row.evidence && row.evidence.kind ? row.evidence : originalStopEvidence({ trade, state });
    const kind = ["placement", "amendment", "record"].includes(evidence.kind) ? evidence.kind : "none";
    const target = row && row.status === "open" ? out.open : out.closed;
    target[kind] += 1;
    out.total += 1;
    if (kind === "placement" || kind === "amendment") out.accepted_evidenced += 1;
    if (Number(evidence.amendments) > 0) target.moved += 1;
    if (evidence.conflict === true) target.conflict += 1;
    // A case's trade block keeps the account's stop as `initial_stop`; a raw record row calls it `stop_loss`.
    const snapshot = Number(trade.stop_loss !== undefined && trade.stop_loss !== null ? trade.stop_loss : trade.initial_stop);
    const digits = Number.isFinite(Number(trade.digits)) ? Number(trade.digits) : 2;
    const tolerance = 0.5 * Math.pow(10, -Math.max(0, Math.min(8, digits)));
    // No evidenced level is no comparison: a null price is not a stop at zero, and counting it as a difference would
    // report a disagreement where there is only an absence.
    const expected = evidence.price === null || evidence.price === undefined
      ? null
      : evidence.moved_to !== null && evidence.moved_to !== undefined ? Number(evidence.moved_to) : Number(evidence.price);
    if (Number.isFinite(snapshot) && expected !== null && Number.isFinite(expected)) {
      if (Math.abs(snapshot - expected) <= tolerance) target.snapshot_agrees += 1;
      else target.snapshot_differs += 1;
    }
  }
  return out;
}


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
    // A placement can only be tied to a ticket whose own open instant is known: without it, a same-symbol order is just
    // an order, and reading its stop as this ticket's would put another entry's risk under this result.
    .filter(row => Number.isFinite(openedMs) && Date.parse(row.placed_at_utc) <= openedMs);
  return latest(matching);
}


// What a lane's state store can and cannot prove. It keeps the newest 200 placements and the newest 200 amendments, so a
// missing amendment row is evidence only for a ticket placed at or after the store's own oldest amendment: before that
// instant a row may simply have been dropped, and "no amendment recorded" would then be a claim the store cannot support.
// The court of record for a ticket's whole life is the lane's append-only order journal, which is not one of this build's
// files; where the store does not reach back, the page says so rather than reading its silence as a trade untouched.
function stateCoverageOf(state) {
  const placements = Array.isArray(state?.placements) ? state.placements.filter(row => row && row.placed === true) : [];
  const moves = Array.isArray(state?.moves) ? state.moves : [];
  const earliest = list => list.reduce((found, row) => {
    const ms = Date.parse(row?.placed_at_utc || row?.moved_at_utc || row?.at_utc || "");
    if (!Number.isFinite(ms)) return found;
    return found === null || ms < found ? ms : found;
  }, null);
  const amendmentsFrom = earliest(moves);
  const placementsFrom = earliest(placements);
  return {
    supplied: Boolean(state),
    placements: placements.length,
    amendments: moves.length,
    placements_from_utc: placementsFrom === null ? null : new Date(placementsFrom).toISOString(),
    amendments_from_utc: amendmentsFrom === null ? null : new Date(amendmentsFrom).toISOString()
  };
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
function stopHistory({ trade, moves, fillMs, endMs, stateSupplied = false, cutoffMs = null, coverage = null, placedMs = null }) {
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
  // Whether the silence is evidence. The store holds every amendment it has made since `amendments_from_utc`; a ticket
  // placed at or after that instant would still have its amendment, so none recorded means none made. A ticket placed
  // before it may have had one dropped, and the page says "no amendment recorded" and no more.
  const placedAt = Number.isFinite(placedMs) ? new Date(placedMs).toISOString() : (moves.find(row => Number.isFinite(Date.parse(row.placed_at_utc || "")))?.placed_at_utc || null);
  const coverageFrom = coverage && coverage.amendments_from_utc ? Date.parse(coverage.amendments_from_utc) : NaN;
  const absenceProven = Boolean(stateSupplied) && accepted.length === 0 && undated === 0
    && Number.isFinite(placedMs) && Number.isFinite(coverageFrom) && placedMs >= coverageFrom;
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
    note,
    // The absence, stated as what the store can support: proven by a store that reaches back past the placement, or
    // unproven where the store's own oldest amendment is later than the ticket and a dropped row cannot be ruled out.
    absence: {
      proven: absenceProven,
      placed_utc: placedAt,
      covered_from_utc: coverage && coverage.amendments_from_utc ? coverage.amendments_from_utc : null,
      reason: accepted.length || !stateSupplied
        ? null
        : absenceProven
          ? `the lane's state holds every amendment it has made since ${coverage.amendments_from_utc}, and none names this ticket`
          : coverage && coverage.amendments_from_utc
            ? `the lane's state holds amendments only from ${coverage.amendments_from_utc}, after this ticket was placed, so an earlier amendment would not be in it`
            : "the lane's state holds no amendment rows at all, so its silence cannot be read as this trade having been untouched"
    },
    coverage: coverage || null
  };
}

// The stop in force at an instant, from the same segments the chart draws: used to say what the stop was when the trade
// left, rather than printing the entry's stop as if it had never moved.
function stopAt(stops, instantMs) {
  if (!stops || !Array.isArray(stops.segments) || !Number.isFinite(instantMs)) return null;
  const hit = stops.segments.find(segment => instantMs >= Date.parse(segment.from_utc) && instantMs <= Date.parse(segment.to_utc));
  return hit ? hit.price : null;
}

// The stop rungs a lane trades, as its own lanes-file row states them.
//
// The lane file is the record of which lattice an account runs: `r_multiple` is the target it aims at, and `rungs`
// says where its stop goes to the floor and where it starts to trail. A lane that states no rungs trades the module's
// defaults, which are lane 1's 2R and 3R - the file says so itself, and the blind lane follows lane 1's stop
// management. Nothing here is assumed for a lane file that will not read: `stated` says which numbers the file gave.
const LADDER_DEFAULTS = { target_r: 5, breakeven_r: 2, trail_from_r: 3 };
function laneRungs(strategy) {
  const rungs = strategy && typeof strategy.rungs === "object" && strategy.rungs ? strategy.rungs : {};
  const positive = value => (Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : null);
  return {
    target_r: positive(strategy && strategy.r_multiple),
    breakeven_r: positive(rungs.breakeven_r),
    trail_from_r: positive(rungs.trail_from_r),
    stated: Boolean(strategy && (strategy.r_multiple !== undefined || strategy.rungs))
  };
}

// The original-risk guides a chart draws: the R multiples inside the trade's own shaded span.
//
// The distance is the same one the position's result is divided by - the fill to the stop the position was accepted
// with, taken from `rMultiple`'s own evidence - so a guide can never be placed from a stop the position was not
// placed at, and an open position (whose R is not stated at all) carries none. A long guides upwards from its fill
// and a short downwards: 1R sits one risk distance from the fill, and each further multiple beyond it.
//
// The lane's own rungs are carried as trigger guides, because a lane's stop does not move at an arbitrary multiple:
// lane 1 and lane 3 take the stop to the floor at 2R and trail from 3R, and lane 2's floor is 1R with its trail from
// 1.5R, all in its own R. Those are read from the lane's row rather than restated here.
//
// The relay is not a lane of its own: its copies are drawn on the lane-1 pages they mirror, so the ladder that
// applies to them is the source lane's, and `lane` says which row supplied it. This build draws no chart on the
// destination's account, and the JSON states that rather than leaving a reader to infer a range the relay never had.
function riskGuides({ trade, status = "closed", stopEvidence = null, lane }) {
  const rules = laneRungs(lane && lane.strategy);
  const evidence = stopEvidence || null;
  // A case's trade block calls the fill `entry_price`; the account's raw row calls it `price_open`. Both are the price
  // this position was filled at, and a guide placed from anything else would not be its own risk.
  const entry = statedNumber(trade && (trade.entry_price ?? trade.price_open));
  const stop = evidence ? statedNumber(evidence.price) : null;
  const out = {
    available: false,
    reason: null,
    basis: null,
    lane: lane && lane.id ? String(lane.id) : null,
    rules: {
      target_r: rules.target_r,
      breakeven_r: rules.breakeven_r,
      trail_from_r: rules.trail_from_r,
      stated: rules.stated
    },
    entry: entry,
    stop,
    stop_kind: evidence ? evidence.kind : null,
    risk_price: null,
    direction: null,
    guides: []
  };
  if (entry === null) return { ...out, reason: "the record states no fill, so no risk multiple can be placed from it" };
  if (stop === null) return { ...out, reason: "the position's original stop is not evidenced, so no risk multiple can be placed" };
  // A position the cutoff caught carries the level it was holding, not the level it was accepted with, and it has no
  // realised R to measure against: no ladder is drawn on it.
  if (status === "open") {
    return { ...out, reason: "the position was still open at the cutoff, so the stop on the record is the level it was carrying rather than the one it was accepted with" };
  }
  const risk = Math.abs(entry - stop);
  if (!(risk > 0)) return { ...out, reason: "the fill sits on its own stop, so there is no risk distance to multiply" };
  const long = /^(buy|long)$/i.test(String(trade && trade.side ? trade.side : ""));
  const direction = long ? 1 : -1;
  const target = rules.target_r !== null ? rules.target_r : LADDER_DEFAULTS.target_r;
  const triggers = [
    { value: rules.breakeven_r !== null ? rules.breakeven_r : LADDER_DEFAULTS.breakeven_r, kind: "breakeven" },
    { value: rules.trail_from_r !== null ? rules.trail_from_r : LADDER_DEFAULTS.trail_from_r, kind: "trail" }
  ].filter(row => Number.isFinite(row.value) && row.value > 0);
  // One line per multiple: a rung that falls on a whole R is drawn once and named as the trigger it is, so a chart
  // cannot print two guides on one price.
  const byMultiple = new Map();
  for (let multiple = 1; multiple <= target; multiple += 1) {
    byMultiple.set(multiple, { r: multiple, kind: "target" });
  }
  for (const trigger of triggers) {
    byMultiple.set(trigger.value, { r: trigger.value, kind: trigger.kind });
  }
  const guides = [...byMultiple.values()]
    .sort((a, b) => a.r - b.r)
    .map(guide => ({
      r: guide.r,
      kind: guide.kind,
      label: `${guide.r}R`,
      price: entry + direction * guide.r * risk
    }));
  return {
    ...out,
    available: true,
    basis: `the lane's own ladder: a ${target}R target, the stop floor at ${triggers.find(row => row.kind === "breakeven") ? triggers.find(row => row.kind === "breakeven").value : LADDER_DEFAULTS.breakeven_r}R and its trail from ${triggers.find(row => row.kind === "trail") ? triggers.find(row => row.kind === "trail").value : LADDER_DEFAULTS.trail_from_r}R${rules.stated ? "" : ", the module's defaults for a lane whose row states none"}`,
    risk_price: risk,
    direction: long ? "up" : "down",
    guides
  };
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
  const filled = laneFillsFor({ trade, feed, magic });
  const firstMs = rows.length ? Date.parse(rows[0].time_utc) : Number.NaN;
  const lastMs = rows.length ? Date.parse(rows[rows.length - 1].time_utc) + BAR_MS : Number.NaN;
  const own = Number(trade?.position_id ?? trade?.ticket);
  const seen = new Set();
  // A lane whose trader writes no `reentry` flag at all is not a lane that says its entries were fresh: every row is
  // silent, so the silence carries no finding. Where that is the shape of the rows, the relationship is read from the
  // identities the rows and the account's own record do hold - the order ticket that became a fill, its instant, and
  // the book around it. The rule both callers' lanes run is one trade at a time on a pair, so a fill on this instrument
  // and strategy that opens after this trade's exit with nothing else of the pair open is this trade's put-back; one
  // that opens while another position of the pair is still open is a second position, and it is left unmarked.
  const recordsFlag = placements.some(row => row && typeof row.reentry === "boolean");
  const openAt = ms => [...filled.values()].filter(fill => fill.opened_ms <= ms && (fill.closed_ms === null || fill.closed_ms > ms));
  return placements
    .filter(row => row && row.placed === true && row.sent !== false && (row.reentry === true || (!recordsFlag && row.reentry === undefined)))
    .filter(row => row.symbol === trade.symbol && String(row.comment || "") === String(trade.comment || ""))
    .filter(row => Number(row.order_ticket) !== own && row.order_ticket !== null && row.order_ticket !== undefined)
    .map(row => ({ row, fill: filled.get(String(row.order_ticket)) || null }))
    .filter(entry => entry.fill)
    .filter(entry => entry.fill.opened_ms > exitMs)
    .filter(entry => !Number.isFinite(cutoffMs) || entry.fill.opened_ms < cutoffMs)
    .filter(entry => entry.fill.opened_ms >= firstMs && entry.fill.opened_ms <= lastMs)
    .map(entry => ({ ...entry, derived: entry.row.reentry !== true, others: openAt(entry.fill.opened_ms).filter(fill => fill.ticket !== entry.fill.ticket && fill.ticket !== own) }))
    .filter(entry => !entry.derived || entry.others.length === 0)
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
      // The price the accepted order was placed at, on the row's own terms: the level it names, or the entry it
      // carries where no level is stated. It is what the RP mark stands on, and it is drawn only where the row
      // states one - a placement with no price is not placed at a price this page may invent.
      placement_price: Number.isFinite(Number(entry.row.level ?? entry.row.entry)) ? Number(entry.row.level ?? entry.row.entry) : null,
      // The row's own acceptance, carried rather than assumed: a request the tool refused, or one that was never
      // sent, is not a placement and is never drawn as one.
      accepted: entry.row.placed === true && entry.row.sent !== false && entry.row.refused !== true,
      // Where this claim comes from, so the JSON states it rather than the page.
      source: entry.derived
        ? "the placement row that became this fill carries no re-entry flag (this lane's trader writes none), and the lane's own record shows the position this fill follows - the chart's own trade, exited before the fill - with no other position of the pair open when it filled"
        : "the trader's placement row marks it a re-entry and its order ticket became a filled entry in the lane's snapshot",
      derived: entry.derived,
      follows_ticket: entry.derived ? own : null
    }));
}

// The fills a lane's own record holds, keyed by the ticket they opened: the snapshot's closed trades and its open
// positions, restricted to this trade's magic and strategy comment. Shared by the two readings of a later entry - the one
// that can mark a chart, and the one that states a fill the trader's rows do not classify.
function laneFillsFor({ trade, feed, magic }) {
  const filled = new Map();
  if (!feed) return filled;
  const add = row => {
    if (!row) return;
    const ticket = row.position_id ?? row.ticket;
    const openedMs = Date.parse(row?.opened?.time_utc || "");
    if (ticket === undefined || ticket === null || !Number.isFinite(openedMs)) return;
    // `closed_ms` is null for a position still open: it is what tells a put-back after an exit from a second position
    // stacked on a pair that was already in a trade, so it is carried rather than left to be re-read per chart.
    const closedMs = Date.parse(row?.closed?.time_utc || "");
    filled.set(String(ticket), {
      ticket: Number(ticket),
      opened_ms: openedMs,
      closed_ms: Number.isFinite(closedMs) ? closedMs : null,
      price: Number(row.price_open),
      side: row.side || null
    });
  };
  for (const row of Array.isArray(feed.closed_trades) ? feed.closed_trades : []) {
    if (Number(row?.magic) === Number(magic) && String(row?.comment || "") === String(trade.comment || "")) add(row);
  }
  for (const row of Array.isArray(feed.positions) ? feed.positions : []) {
    if (Number(row?.magic) === Number(magic) && String(row?.comment || "") === String(trade.comment || "")) add(row);
  }
  return filled;
}

// The other half of the re-entry reading, and the one a chart cannot draw: fills the lane's record holds inside this
// chart's window that no placement row classifies. A chart carrying no R is read as "no re-entry" unless the page says
// otherwise, and the account's own record can say otherwise - a fill after the exit that no row marks as a re-entry, or
// whose row was refused, or not sent, or (where the lane's state is in this build) has no row at all. Each fill is stated
// with the reason it is not drawn, and nothing is marked: a fill on the screen is not a re-entry.
function unmarkedFillsFor({ state, trade, feed, magic, rows, fillMs, exitMs, cutoffMs, reentries = [] }) {
  const record = Array.isArray(rows) ? rows : [];
  if (!record.length || !Number.isFinite(exitMs) || !Number.isFinite(fillMs)) return [];
  const marked = new Set((reentries || []).map(entry => String(entry.ticket)));
  const placements = Array.isArray(state?.placements) ? state.placements : [];
  const byTicket = new Map();
  for (const row of placements) {
    if (row?.order_ticket === null || row?.order_ticket === undefined) continue;
    byTicket.set(String(row.order_ticket), row);
  }
  const own = Number(trade?.position_id ?? trade?.ticket);
  const firstMs = Date.parse(record[0].time_utc);
  const lastMs = Date.parse(record[record.length - 1].time_utc) + BAR_MS;
  // The same shape of evidence `reentriesFor` reads: a lane whose rows carry no `reentry` field at all is silent rather
  // than negative, so a fill it leaves unmarked is one the identities do not support - the pair was still in a trade
  // when this fill happened - and the sentence says that instead of blaming a flag this lane never writes.
  const recordsFlag = placements.some(row => row && typeof row.reentry === "boolean");
  const fills = [...laneFillsFor({ trade, feed, magic }).values()];
  const openAt = ms => fills.filter(fill => fill.opened_ms <= ms && (fill.closed_ms === null || fill.closed_ms > ms));
  const kept = [];
  for (const fill of fills) {
    if (fill.ticket === own || marked.has(String(fill.ticket))) continue;
    if (!(fill.opened_ms > exitMs)) continue;
    if (Number.isFinite(cutoffMs) && fill.opened_ms >= cutoffMs) continue;
    if (!(fill.opened_ms >= firstMs && fill.opened_ms <= lastMs)) continue;
    const row = byTicket.get(String(fill.ticket)) || null;
    const others = openAt(fill.opened_ms).filter(other => other.ticket !== fill.ticket && other.ticket !== own);
    kept.push({
      ticket: fill.ticket,
      filled_utc: new Date(fill.opened_ms).toISOString(),
      price: Number.isFinite(fill.price) ? fill.price : null,
      side: fill.side,
      // Why no R is drawn for it. The cases are different findings, and the page prints which one it is rather than one
      // catch-all: a row that is missing, a row that says the order was never placed or sent, a row for another
      // instrument, a second position on a pair that was already trading, and a lane that supplied no rows at all. A
      // request the broker refused is not in this list: the fill it names is still the lane's own record, so its page
      // marks the fill and states that no placement was accepted (see `reentriesFor`).
      reason: !state
        ? "no trader state from this lane is among the files this review was built from, so nothing here says a re-entry was placed"
        : !row
          ? "the lane's placement rows carry no order ticket that became this fill"
          : row.placed !== true || row.sent === false
            ? "the placement row that would have opened it says the order was never placed or never sent"
            : row.symbol !== trade.symbol || String(row.comment || "") !== String(trade.comment || "")
              ? "the placement row that became this fill is for another instrument or another strategy, so it is not this trade's re-entry"
              : row.reentry !== true && !recordsFlag && others.length
                ? `another position on ${trade.symbol} under the same strategy (ticket ${others[0].ticket}) was open when this fill happened, so this fill is a second position on the pair and not this trade's put-back`
                : row.reentry !== true
                  ? "the placement row that became this fill does not mark it a re-entry"
                  : "the placement row for this fill states no instant this page can draw it at",
      classified: false,
      // What the identities could and could not establish, so the JSON carries the finding rather than the sentence.
      pair_open_at_fill: others.map(other => other.ticket),
      lane_writes_reentry_flag: recordsFlag
    });
  }
  kept.sort((a, b) => Date.parse(a.filled_utc) - Date.parse(b.filled_utc));
  return kept;
}


// What the account's own record says about later entries, when the trader's placement rows are missing --------------
//
// An R needs both halves: the placement row that says a fill was a re-entry, and the fill itself. Where a night's freeze
// carried no trader state, the second half is still there - every close and every open position the account published,
// plus every close the recovered history holds - and a chart that simply shows no R leaves the reader unable to tell "no
// re-entry" from "no evidence of one". This counts the later fills the record does hold after each of this night's exits,
// split by where they fall: inside the candles the trade's chart already draws (where an R would stand), after the exit
// but outside those candles, and at or after the cutoff (the next night's). It marks nothing and classifies nothing: the
// row that would say a fill was a re-entry is exactly the row that is missing, and a placement that never filled would
// not appear in this record at all.
function reentryEvidence({ cases, rows, win, stateSupplied, snapshotUtc }) {
  const record = Array.isArray(rows) ? rows : [];
  const cutoffMs = Number(win?.to_ms);
  const fills = record
    .map(row => ({
      ticket: Number(row?.position_id ?? row?.ticket),
      symbol: row?.symbol || null,
      comment: String(row?.comment || ""),
      opened_ms: Date.parse(row?.opened?.time_utc || ""),
      from: row?.recovered_from
        ? `commit ${String(row.recovered_from).slice(0, 8)}`
        : snapshotUtc ? `the snapshot this lane published at ${snapshotUtc}` : null
    }))
    .filter(fill => Number.isFinite(fill.opened_ms) && Number.isFinite(fill.ticket));
  const exits = (Array.isArray(cases) ? cases : [])
    .filter(entry => entry && entry.trade && Number.isFinite(Date.parse(entry.trade?.closed_utc || "")));
  const seen = new Set();
  const kept = [];
  for (const entry of exits) {
    const trade = entry.trade;
    const exitMs = Date.parse(trade.closed_utc);
    const firstMs = Date.parse(entry.window?.from || "");
    const lastMs = Date.parse(entry.window?.to || "");
    for (const fill of fills) {
      if (fill.ticket === Number(trade.ticket)) continue;
      if (fill.symbol !== trade.symbol || fill.comment !== String(trade.comment || "")) continue;
      if (!(fill.opened_ms > exitMs)) continue;
      const key = `${trade.ticket}:${fill.ticket}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const inside = Number.isFinite(firstMs) && Number.isFinite(lastMs) && fill.opened_ms >= firstMs && fill.opened_ms <= lastMs + BAR_MS;
      const where = Number.isFinite(cutoffMs) && fill.opened_ms >= cutoffMs
        ? "after_cutoff"
        : inside ? "inside_candles" : "outside_candles";
      kept.push({
        ticket: fill.ticket,
        after_ticket: Number(trade.ticket),
        symbol: fill.symbol,
        opened_utc: new Date(fill.opened_ms).toISOString(),
        where,
        from: fill.from
      });
    }
  }
  kept.sort((a, b) => Date.parse(a.opened_utc) - Date.parse(b.opened_utc));
  return {
    state_supplied: Boolean(stateSupplied),
    exits: exits.length,
    later_fills: kept.length,
    inside_candles: kept.filter(row => row.where === "inside_candles").length,
    outside_candles: kept.filter(row => row.where === "outside_candles").length,
    after_cutoff: kept.filter(row => row.where === "after_cutoff").length,
    rows: kept,
    source: "the lane's own record - its snapshot's closes and open positions plus every close the recovered history holds - paired by instrument and strategy comment with a trade's exit on this night; it proves a fill, never that the fill was a re-entry"
  };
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

// --- the order the report reads in --------------------------------------------------------------------------------
//
// Model, then instrument, then the instant the trade was actually filled. The model order is the order the accounts are
// named in: the two directional lanes on the marked ladder and its half grid, the blind lane, and then the cTrader relay,
// whose copies are stated on the lane it mirrors rather than as a lane of their own. Within a lane the instruments come
// in a fixed order - EURUSD, NASDAQ/US100, gold, bitcoin, then anything else by name - matched through the broker's own
// aliases (`US100.cash` is the Nasdaq, `XAUUSD` is gold) while the report keeps the symbol the account actually used.
// Within an instrument the sort is by entry time, earliest first, with the ticket as the tie-break so two fills in the
// same minute cannot swap places between builds.
const MODEL_ORDER = ["ftmo-1", "ftmo-2", "ftmo-3"];
const INSTRUMENT_ORDER = [
  { key: "EURUSD", label: "EURUSD", test: /^(EURUSD|EUR\s*\/\s*USD|EURUSDT)$/ },
  { key: "NASDAQ", label: "NASDAQ / US100", test: /^(US100|NAS100|USTEC|NDX|NASDAQ|US100CASH|NAS100CASH|US100USD)$/ },
  { key: "GOLD", label: "Gold / XAUUSD", test: /^(XAUUSD|GOLD|XAUUSDT)$/ },
  { key: "BITCOIN", label: "Bitcoin / BTCUSD", test: /^(BTCUSD|BTC|XBTUSD|BTCUSDT)$/ }
];

// A broker's own spelling of an instrument, folded to the name this report sorts on: case, spaces, slashes, dots and
// hyphens are dropped, and the suffix a cash or spot contract carries with them, so `US100.cash` and `US100` sort
// together. The symbol printed on the page is untouched.
function instrumentKey(symbol) {
  return String(symbol === null || symbol === undefined ? "" : symbol)
    .toUpperCase()
    .replace(/[\s/._-]+/g, "")
    .replace(/(CASH|SPOT|PRO)$/, "");
}

function instrumentOrder(symbol) {
  const hit = INSTRUMENT_ORDER.findIndex(entry => entry.test.test(instrumentKey(symbol)));
  return hit === -1 ? INSTRUMENT_ORDER.length : hit;
}

function instrumentLabel(symbol) {
  const hit = INSTRUMENT_ORDER[instrumentOrder(symbol)];
  return hit ? hit.label : String(symbol);
}

// The same instrument, in the two or three characters a card has room for: the four names a reader already knows from
// the charts, and the account's own symbol for anything else. The short form is for the summary only - a trade page
// prints the symbol the account actually used.
const SHORT_INSTRUMENT = { EURUSD: "EURUSD", NASDAQ: "US100", GOLD: "XAU", BITCOIN: "BTC" };

function instrumentShort(symbol) {
  const hit = INSTRUMENT_ORDER[instrumentOrder(symbol)];
  if (!hit) return String(symbol === null || symbol === undefined ? "" : symbol);
  return SHORT_INSTRUMENT[hit.key] || hit.label;
}

// The lanes in model order: the named ones first and in the order above, then any lane this build does not know, by id.
function lanesByModel(lanes) {
  const rank = lane => {
    const at = MODEL_ORDER.indexOf(String(lane && lane.id));
    return at === -1 ? MODEL_ORDER.length : at;
  };
  return lanes.slice().sort((a, b) => rank(a) - rank(b) || String(a.id).localeCompare(String(b.id)));
}

// One lane's cases in report order: instrument, then entry instant, then ticket.
function casesByModel(cases) {
  const openedMs = entry => Date.parse(entry?.trade?.opened_utc || "");
  return cases.slice().sort((a, b) => {
    const byInstrument = instrumentOrder(a.trade.symbol) - instrumentOrder(b.trade.symbol);
    if (byInstrument) return byInstrument;
    const byName = instrumentKey(a.trade.symbol).localeCompare(instrumentKey(b.trade.symbol));
    if (byName) return byName;
    const at = openedMs(a);
    const bt = openedMs(b);
    if (Number.isFinite(at) && Number.isFinite(bt) && at !== bt) return at - bt;
    if (Number.isFinite(at) !== Number.isFinite(bt)) return Number.isFinite(at) ? -1 : 1;
    return Number(a.trade.ticket) - Number(b.trade.ticket);
  });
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

// --- the relay's window: proving the minutes between its frozen read and the cutoff --------------------------------
//
// The freeze takes the relay's document as the last commit at or before the build, which is usually minutes or hours before
// 21:00, so the same question the lanes' recovered history answers is asked of it: what happened between the read this
// review names and the cutoff? A document written *after* the cutoff states a thirty-day horizon that reaches back over the
// interval, so it evidences those minutes instead of assuming them quiet. What it must not do is restate anything the
// frozen read already said: the copies' money and any floating value stay the frozen read's, and the later document is used
// only to prove that nothing closed, opened or moved in between. Anything that would change a figure - a close inside the
// window it does not hold, a copy opened in the gap, a revised amount, a balance that moved - is named and left for the
// reader rather than merged, because a relay row taken from a different read than the one the review names is the fault
// this check exists to catch.
function relayCoverage({ doc, laterDoc, win }) {
  const coverage = {
    available: Boolean(laterDoc),
    verified: false,
    frozen_read_utc: doc?.generated_at_utc || null,
    read_utc: laterDoc?.generated_at_utc || null,
    cutoff_utc: win ? win.to_utc : null,
    horizon_to_utc: laterDoc?.horizon?.to_utc || null,
    closed: { frozen: 0, later: 0, newest_utc: null, added: [], dropped: [], revised: [] },
    copies: { frozen: 0, later: 0, added: [] },
    open_positions: { frozen: null, later: null },
    cash: { frozen: null, later: null },
    reason: null
  };
  if (!laterDoc) {
    coverage.reason = "no later read of the relay's own document was supplied, so the minutes between the read this review names and the cutoff are not covered";
    return coverage;
  }
  const cutoffMs = Number(win?.to_ms);
  const readMs = Date.parse(coverage.read_utc || "");
  const horizonToMs = Date.parse(coverage.horizon_to_utc || "");
  const rowsOf = source => {
    const map = new Map();
    for (const row of source && Array.isArray(source.closed_trades) ? source.closed_trades : []) {
      if (!row || row.position_id === undefined || row.position_id === null) continue;
      map.set(String(row.position_id), row);
    }
    return map;
  };
  const frozen = rowsOf(doc);
  const later = rowsOf(laterDoc);
  const closedMs = row => Date.parse(row?.closed?.time_utc || "");
  coverage.closed.frozen = frozen.size;
  coverage.closed.later = later.size;
  const closes = [...later.values()].map(closedMs).filter(Number.isFinite);
  coverage.closed.newest_utc = closes.length ? new Date(Math.max(...closes)).toISOString() : null;
  for (const [id, row] of frozen) {
    const other = later.get(id);
    if (!other) {
      coverage.closed.dropped.push({ position_id: id, closed_utc: row?.closed?.time_utc || null });
      continue;
    }
    if (Number(other.net_profit) !== Number(row.net_profit) || Number(other.profit) !== Number(row.profit) || closedMs(other) !== closedMs(row)) {
      coverage.closed.revised.push({
        position_id: id,
        frozen: { closed_utc: row?.closed?.time_utc || null, net_profit: row.net_profit },
        later: { closed_utc: other?.closed?.time_utc || null, net_profit: other.net_profit }
      });
    }
  }
  for (const [id, row] of later) {
    if (frozen.has(id)) continue;
    const ms = closedMs(row);
    coverage.closed.added.push({
      position_id: id,
      closed_utc: row?.closed?.time_utc || null,
      net_profit: Number.isFinite(Number(row.net_profit)) ? Number(row.net_profit) : null,
      // A close before the cutoff is inside this review's window and the frozen document is short of it; one at or after it
      // belongs to the next night and is not a gap in this one.
      inside_window: Number.isFinite(ms) && Number.isFinite(cutoffMs) && ms < cutoffMs
    });
  }
  const ticketsOf = source => new Set((source && Array.isArray(source.mappings) ? source.mappings : [])
    .map(mapping => (mapping && mapping.source_ticket !== undefined && mapping.source_ticket !== null ? String(mapping.source_ticket) : null))
    .filter(Boolean));
  const frozenTickets = ticketsOf(doc);
  const laterTickets = ticketsOf(laterDoc);
  coverage.copies.frozen = frozenTickets.size;
  coverage.copies.later = laterTickets.size;
  coverage.copies.added = [...laterTickets].filter(ticket => !frozenTickets.has(ticket));
  const accountOf = source => (source && source.account) || {};
  const openOf = source => {
    const value = Number(accountOf(source).open_positions);
    return Number.isFinite(value) ? value : null;
  };
  const cashOf = source => ({
    balance: Number.isFinite(Number(accountOf(source).balance)) ? Number(accountOf(source).balance) : null,
    equity: Number.isFinite(Number(accountOf(source).equity)) ? Number(accountOf(source).equity) : null
  });
  coverage.open_positions = { frozen: openOf(doc), later: openOf(laterDoc) };
  coverage.cash = { frozen: cashOf(doc), later: cashOf(laterDoc) };
  // The checks, in the order a reader would ask them. Each one is a reason the later read cannot carry the claim; with none
  // failing, the interval is evidenced: the later read was written at or after the cutoff, its own horizon reaches it, every
  // close the frozen read held is still there unchanged, no close inside this window is missing, no ticket was sent in the
  // gap, the open count did not rise, and no money moved between the two reads.
  const insideAdds = coverage.closed.added.filter(entry => entry.inside_window);
  // What the two reads say about the interval itself, apart from whether the money in it is final: no ticket mapped, no
  // position closed, none dropped. A later settlement of an *earlier* row (a commission revised at 21:10 on a November
  // close) leaves this quiet while still meaning the frozen read's cash is not the settled one, and the two findings are
  // kept apart rather than folded into one "not covered".
  coverage.events = {
    copies_added: coverage.copies.added.length,
    closes_added: coverage.closed.added.length,
    closes_added_inside_window: insideAdds.length,
    closes_dropped: coverage.closed.dropped.length,
    closes_revised: coverage.closed.revised.length
  };
  coverage.interval_quiet = coverage.events.copies_added === 0 && coverage.events.closes_added === 0 && coverage.events.closes_dropped === 0;
  coverage.revised = coverage.closed.revised.map(entry => ({
    position_id: entry.position_id,
    frozen_net: entry.frozen.net_profit,
    later_net: entry.later.net_profit,
    difference: Number.isFinite(Number(entry.later.net_profit)) && Number.isFinite(Number(entry.frozen.net_profit))
      ? round(Number(entry.later.net_profit) - Number(entry.frozen.net_profit), 2)
      : null
  }));
  const { balance: frozenBalance } = coverage.cash.frozen;
  const { balance: laterBalance } = coverage.cash.later;
  if (!Number.isFinite(readMs)) {
    coverage.reason = "the later document states no instant it was written, so it cannot be placed against the cutoff";
  } else if (Number.isFinite(cutoffMs) && readMs < cutoffMs) {
    coverage.reason = `the later document was written ${Math.round((cutoffMs - readMs) / 60000)} minutes before the cutoff, so it states nothing after 21:00 either`;
  } else if (!Number.isFinite(horizonToMs) || (Number.isFinite(cutoffMs) && horizonToMs < cutoffMs)) {
    coverage.reason = "the later document states a horizon that ends before the cutoff, so the minutes to 21:00 are outside it";
  } else if (coverage.closed.dropped.length) {
    coverage.reason = `${coverage.closed.dropped.length} close${coverage.closed.dropped.length === 1 ? "" : "s"} the frozen read held (${coverage.closed.dropped.map(entry => entry.position_id).join(", ")}) is not in the later one`;
  } else if (coverage.closed.revised.length) {
    coverage.reason = `${coverage.closed.revised.length} close${coverage.closed.revised.length === 1 ? " was" : "s were"} stated differently by the two reads (${coverage.closed.revised.map(entry => entry.position_id).join(", ")})`;
  } else if (insideAdds.length) {
    coverage.reason = `${insideAdds.length} cop${insideAdds.length === 1 ? "y" : "ies"} closed inside this window and the frozen read does not hold ${insideAdds.length === 1 ? "it" : "them"} (${insideAdds.map(entry => entry.position_id).join(", ")})`;
  } else if (coverage.copies.added.length) {
    coverage.reason = `${coverage.copies.added.length} ticket${coverage.copies.added.length === 1 ? "" : "s"} the frozen read does not map (${coverage.copies.added.join(", ")}) was sent between the two reads`;
  } else if (Number.isFinite(coverage.open_positions.frozen) && Number.isFinite(coverage.open_positions.later) && coverage.open_positions.later > coverage.open_positions.frozen) {
    coverage.reason = `the later read holds ${coverage.open_positions.later} open position${coverage.open_positions.later === 1 ? "" : "s"} where the frozen one held ${coverage.open_positions.frozen}, so a copy opened in the gap`;
  } else if (Number.isFinite(frozenBalance) && Number.isFinite(laterBalance) && frozenBalance !== laterBalance) {
    coverage.reason = `the destination's balance moved between the two reads (${fmt(frozenBalance, 2)} to ${fmt(laterBalance, 2)}) without a close this review holds`;
  } else {
    coverage.verified = true;
  }
  return coverage;
}

function relayDocument({ copierPath, win, nowMs = Date.now(), laterDoc = null }) {
  const relay = {
    available: false,
    // The document's own statement of its link to the destination, for the connection monitor: `connection.connected`
    // is the copier's own reading of the bridge beside it, and a missing one is null rather than false - an absent
    // statement is not a disconnection.
    connected: null,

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
    // The destination's whole closed book inside the document's own horizon, and the mapping row behind each position:
    // what the relay's week to date, month to date and rolling 30 days are counted from, and the store's own identity of
    // every copy. The copies in `copies` are this window's; these are what the document holds, so a longer period can be
    // stated from it.
    all_closed: [],
    mapping_by_position: new Map(),
    // The horizon the copier says it read the destination's history over: the instant before which its store states
    // nothing, which is not the oldest copy in it.
    horizon_from_ms: null,
    horizon_window_days: null,
    // The destination positions the copier itself classifies as placed before it started: their money is the account's,
    // and they have no source ticket to read an original stop from.
    pre_copier_positions: new Set(),
    history: null,
    // The destination's own statement of the money the copies are kept in, the places it keeps it at, and the lot size of
    // each symbol it trades. A copy's R is not the source ticket's R: the copy filled at its own price, on its own size,
    // and those two facts are only convertible to money through these - never through the FTMO lane's own spec file.
    account_currency: null,
    money_digits: 2,
    specs: new Map(),
    // The interval between the read this review names and the cutoff, as a later read of the same document evidences it.
    // Null when no later read was supplied; `verified` is the whole claim, and `reason` says what failed when it is false.
    coverage: null,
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
  relay.connected = doc?.connection && typeof doc.connection.connected === "boolean" ? doc.connection.connected : null;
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
  // Whether a later read of the same document proves the interval between this read and the cutoff. Computed here, beside
  // the document it is about, so the gap list below can use it: a read written before the cutoff is no longer a gap in the
  // window when a later read states the same closes and the same open book.
  relay.coverage = relayCoverage({ doc, laterDoc, win });
  // The store's own statement of how far back it read, and over how many days. It is the reach the relay's cash rests
  // on; the oldest copy inside the horizon is a fact about the account's activity, not about the store's coverage.
  const horizon = doc?.horizon || null;
  if (horizon) {
    relay.horizon_from_ms = Date.parse(horizon.from_utc || "");
    relay.horizon_window_days = Number.isFinite(Number(horizon.window_days)) ? Number(horizon.window_days) : null;
  }
  for (const id of Array.isArray(doc?.pre_copier?.position_ids) ? doc.pre_copier.position_ids : []) {
    if (id !== undefined && id !== null) relay.pre_copier_positions.add(String(id));
  }
  const accountBlock = (doc && doc.account) || {};
  relay.account_currency = accountBlock.currency
    ? String(accountBlock.currency).toUpperCase()
    : doc?.connection?.currency
      ? String(doc.connection.currency).toUpperCase()
      : null;
  relay.money_digits = Number.isFinite(Number(accountBlock.money_digits)) ? Number(accountBlock.money_digits) : 2;
  for (const row of Array.isArray(doc?.symbols) ? doc.symbols : []) {
    const symbol = row && row.target_symbol ? String(row.target_symbol).toUpperCase() : "";
    if (!symbol) continue;
    relay.specs.set(symbol, {
      lot_units: Number.isFinite(Number(row.lot_units)) && Number(row.lot_units) > 0 ? Number(row.lot_units) : null,
      digits: Number.isFinite(Number(row.digits)) ? Number(row.digits) : null
    });
  }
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
  // The store's own identity of each copy: the position on the destination, and the lane ticket it came from. A mapping
  // row per destination position is the copier's statement that this position is this ticket's copy - so a row the
  // destination closed is attributable to a source ticket rather than guessed at from a symbol and an instant.
  for (const mapping of Array.isArray(doc?.mappings) ? doc.mappings : []) {
    const positionId = mapping?.target_position_id === undefined || mapping?.target_position_id === null ? null : String(mapping.target_position_id);
    if (!positionId) continue;
    relay.mapping_by_position.set(positionId, mapping);
  }
  relay.all_closed = [...closedRows.values()];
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
      // The copy's own three lines of money, so its R can be stated gross and net of the charges the destination
      // actually took: the gross result, and the commission and swap it paid on top.
      profit: copy && Number.isFinite(Number(copy.profit)) ? Number(copy.profit) : null,
      commission: copy && Number.isFinite(Number(copy.commission)) ? Number(copy.commission) : null,
      swap: copy && Number.isFinite(Number(copy.swap)) ? Number(copy.swap) : null,
      // The destination's stop as the mapping store last wrote it. It is the stop the copy holds *now*, which is not
      // the stop it was placed with once the copier has trailed it: the risk behind a copy's R is decided in
      // `copyRisk`, from this value, the source ticket's accepted stop and the source's own amendments.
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
      profit: chosen.profit,
      commission: chosen.commission,
      swap: chosen.swap,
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
  const covered = relay.coverage && relay.coverage.verified === true;
  if (!Number.isFinite(generatedMs)) {
    relay.gaps.push("the document states no instant it was written, so it cannot be placed against the 21:00 cutoff");
  } else if (Number.isFinite(Number(win?.to_ms)) && generatedMs < Number(win.to_ms) && !covered) {
    relay.gaps.push(`it was written ${Math.abs(relay.minutes_after_cutoff)} minutes before the cutoff, so it states nothing after 21:00${relay.coverage && relay.coverage.available ? `, and the later read does not close that interval (${relay.coverage.reason})` : ""}`);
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
  // The coverage the later read buys, stated with its own evidence rather than left implicit in the absence of a gap: which
  // two reads bracket the interval, what the later one holds, and that nothing moved between them. It is quiet only in the
  // sense that the cover does not carry it - the appendix does, and the case JSON carries every field it is set from.
  if (relay.coverage && relay.coverage.available === true) {
    const c = relay.coverage;
    const seconds = Number.isFinite(Date.parse(c.read_utc || "")) && Number.isFinite(Number(win?.to_ms))
      ? Math.round((Date.parse(c.read_utc) - Number(win.to_ms)) / 1000)
      : null;
    const held = Number.isFinite(c.open_positions.later) ? c.open_positions.later : null;
    if (c.verified) {
      const before = Number.isFinite(relay.minutes_after_cutoff) && relay.minutes_after_cutoff < 0
        ? `was written ${Math.abs(relay.minutes_after_cutoff)} minutes before the cutoff`
        : "is the read this review names";
      relay.notes.push({
        text: `the relay's document ${before}, and the same document read again at ${stamp(c.read_utc)}${seconds === null ? "" : `, ${seconds} seconds after it`}, states the same ${c.closed.later} closes - the newest ${stamp(c.closed.newest_utc)} - the same balance (${fmt(c.cash.later.balance, 2)}), the same ${held === null ? "open count" : `${held} open position${held === 1 ? "" : "s"}`} and no ticket it had not already mapped: the minutes between the two reads were read, and no copy closed or opened in them`,
        quiet: false
      });
    } else {
      relay.notes.push({
        text: `the relay's record is not proven to cover the cutoff: ${c.reason}${c.events && c.interval_quiet ? `. The two reads do agree on the interval itself: between ${stamp(c.frozen_read_utc)} and ${stamp(c.read_utc)} no ticket was mapped, no position closed and none was dropped (${c.events.closes_added} closes added, ${c.events.closes_dropped} dropped, ${c.events.copies_added} tickets newly mapped, by event time), so what the later read changes is an earlier row's amount rather than what happened after 21:00` : ""}`,
        quiet: false
      });
    }
  }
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
    // The direction the copy was taken in, as the destination's own row states it: a page that printed the lane's side
    // under a copy's ticket would be stating the source's record on the destination's page.
    side: null,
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
    side: chosen.side || null,
    copied_utc: chosen.copied_utc,
    opened_utc: chosen.opened_utc,
    closed_utc: chosen.closed_utc,
    net_profit: chosen.net_profit,
    profit: chosen.profit,
    commission: chosen.commission,
    swap: chosen.swap,
    volume: chosen.volume,
    price_open: chosen.price_open,
    price_close: chosen.price_close,
    stop: chosen.stop,
    digits: chosen.digits,
    // The destination's own money and lot sizes, carried on the copy so its R can be counted from the account that
    // held it rather than from the lane it was copied off.
    account_currency: relay.account_currency,
    money_digits: relay.money_digits,
    spec: relay.specs.get(String(chosen.symbol || "").toUpperCase()) || null,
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

// The copy's own R, and the evidence it rests on.
//
// A copy is not the lane's ticket: the destination filled it at its own price, on its own lot size, and took its own
// commission and swap. So its R is that result over the money *the copy* was placed at risk with, and every input comes
// from a record that states it - the destination's fill and size, the destination's own lot size for the symbol, and the
// stop the copy was placed with.
//
// That last one needs care, because the copier mirrors the trader's stop amendments: its mapping store holds the stop
// the copy has *now*, so on a trailed copy it is a moved stop. The stop the copy was placed with is the source ticket's
// accepted stop (the one the lane's own risk is counted from), and the mapping store evidences it: where the stop was
// never moved the mapping still holds that same price, and where it was trailed the mapping holds exactly the level the
// trader moved its own stop to. Where neither is true the copy's original risk is not evidenced, and its R is
// Unavailable rather than guessed from whatever the stop happens to be now.
// `stopEvidence` is the source ticket's own risk evidence - the stop its order was accepted with, read from the lane's
// placement or amendment record. It is the level the copy was placed at, because the copier mirrors the order the trader
// sent; the destination's own fill and lot size are what turn that level into the copy's money risk.
function copyRisk({ copy, trade, moves = [], stopEvidence = null }) {
  const base = {
    available: false,
    reason: null,
    source_ticket: copy ? copy.source_ticket : null,
    position_id: copy ? copy.position_id : null,
    symbol: copy ? copy.symbol : null,
    stop: null,
    mapping_stop: copy ? copy.stop : null,
    stop_basis: null,
    risk_price: null,
    risk_money: null,
    risk_money_exact: null,
    risk_currency: null,
    account_currency: copy && copy.account_currency ? copy.account_currency : null,
    gross: null,
    net: null,
    costs: null,
    costs_money_exact: null,
    costs_r: null,
    costs_r_exact: null,
    before_costs: null,
    after_costs: null,
    before_costs_exact: null,
    after_costs_exact: null,
    // What the destination's own record does evidence, field by field, so a copy with no original risk is a stated
    // absence rather than an unexplained one. Every input here is the destination's: the copy's fill, its lot size, the
    // destination's lot units for the symbol and the money the venue charged and paid. The stop is the one field that
    // comes from the copier's store, and it is named rather than inferred: a level derived from the fill and the money
    // would be a stop no record holds.
    evidence: {
      fill: copy && Number.isFinite(Number(copy.price_open)) ? Number(copy.price_open) : null,
      fill_source: "the destination's own closed-trade row for this position (`closed_trades[].price_open`)",
      size: copy && Number.isFinite(Number(copy.volume)) ? Number(copy.volume) : null,
      size_source: "the destination's own closed-trade row (`closed_trades[].volume_lots`)",
      monetary_value: copy && copy.spec && Number.isFinite(Number(copy.spec.lot_units)) ? Number(copy.spec.lot_units) : null,
      monetary_value_source: "the destination's stated lot units for the symbol (`symbols[].lot_units`)",
      stop_field: "mappings[].stop_price",
      stop_present: Boolean(copy && Number.isFinite(Number(copy.stop)) && Number(copy.stop) > 0),
      source_ticket: copy ? copy.source_ticket : null,
      sources_checked: [
        "the copier's mapping store, keyed by the destination position (`mappings[].stop_price`)",
        "the destination's own closed-trade row for the position (`closed_trades[]`: fill, close, size, commission, swap, money and both instants, and no stop field)",
        "the copier's list of positions it found already placed on the destination (`pre_copier.position_ids`)",
        "the source lane's own record for the ticket the mapping names, where the mapping names one"
      ],
      inferred_stop: false
    },
    text: "Unavailable"
  };
  const unavailable = reason => ({ ...base, reason });
  if (!copy) return unavailable("the relay carries no copy of this ticket, so no copy's result is realised");
  // A copy with no source ticket has no `mappings` row at all, so the one field that could evidence the stop it was
  // accepted with is absent, and the destination's own closed-trade row states the fill, the size, the money and the
  // instants but never a stop. That is a missing field in a named record, not a missing relationship: the copy is this
  // position's own, and its cash is counted. Only its multiple is unstated, and no stop is inferred to state one.
  if ((copy.source_ticket === null || copy.source_ticket === undefined) && !base.evidence.stop_present) {
    return unavailable(`the copy on position ${copy.position_id} has no source ticket (its \`closed_trades[].source_ticket\` is null) and the copier's mapping store holds no row for the position, so \`mappings[].stop_price\` - the only record of the stop a copy was sent with - is absent. The destination's own row states the fill, the lot size and the money, and those are counted; the stop it was accepted with is not evidenced, and none is inferred from them`);
  }
  if (copy.state === "copied_open" || copy.state === "copied_closed_later") {
    return unavailable("the copy was still open at the cutoff, so no result is realised and no R is stated");
  }
  if (copy.state !== "copied_closed") return unavailable("the copy did not close inside this window, so it has no result in it");
  const fill = Number(copy.price_open);
  const evidenceStop = stopEvidence ? statedNumber(stopEvidence.price) : null;
  const stop = evidenceStop === null ? Number(trade ? trade.stop_loss : Number.NaN) : evidenceStop;
  const volume = Number(copy.volume);
  const units = Number(copy.spec && copy.spec.lot_units);
  const net = Number(copy.net_profit);
  const gross = Number(copy.profit);
  const currency = profitCurrency(copy.symbol);
  if (!Number.isFinite(stop) || stop <= 0) return unavailable("the source ticket records no stop, so the copy's original risk cannot be read");
  if (!Number.isFinite(fill) || fill <= 0) return unavailable("the destination records no fill for the copy, so its distance to its own stop cannot be read");
  if (!Number.isFinite(volume) || volume <= 0) return unavailable("the copy's lot size is not on file, so its money risk cannot be counted");
  if (!Number.isFinite(units) || units <= 0) return unavailable(`the destination states no lot size for ${copy.symbol}, so a money risk cannot be counted`);
  if (!currency) return unavailable(`the currency ${copy.symbol}'s profit is paid in is not stated, so no money risk can be counted`);
  if (!copy.account_currency) return unavailable("the destination's own currency is not in this build, so its risk and its result cannot be put in the same money");
  if (currency !== copy.account_currency) return unavailable(`the copy is paid in ${currency} and the account is kept in ${copy.account_currency}, so a multiple of the risk would mix two currencies`);
  if (!Number.isFinite(net)) return unavailable("the destination states no net result for the copy, so there is nothing to divide by its risk");
  const digits = Number.isFinite(Number(copy.digits)) ? Number(copy.digits) : Number.isFinite(Number(copy.spec && copy.spec.digits)) ? Number(copy.spec.digits) : 2;
  const tolerance = 0.5 * Math.pow(10, -digits);
  const mappingStop = Number(copy.stop);
  const stillAccepted = Number.isFinite(mappingStop) && Math.abs(mappingStop - stop) <= tolerance;
  const amendment = stillAccepted
    ? null
    : moves.find(move => move.accepted && Number.isFinite(Number(move.to)) && Number.isFinite(mappingStop) && Math.abs(Number(move.to) - mappingStop) <= tolerance) || null;
  if (!stillAccepted && !amendment) {
    return unavailable(`the destination's stop (${fmt(mappingStop, digits)}) is neither the stop this ticket was accepted with (${fmt(stop, digits)}) nor a level the trader moved its own stop to, so the copy's original risk is not evidenced`);
  }
  const riskPrice = Math.abs(fill - stop);
  if (!(riskPrice > 0)) return unavailable("the copy's fill sits on its stop, so the money risk is zero and an R would divide by it");
  const riskMoney = riskPrice * units * volume;
  const netR = net / riskMoney;
  const grossR = Number.isFinite(gross) ? gross / riskMoney : null;
  // The copy's own charges in the copy's own R: its commission and swap over the risk it was placed at, which is the
  // distance from its own fill to the stop its source ticket was accepted with. Never the source lane's costs.
  const charges = costsInR({ net, gross, riskMoney });
  return {
    ...base,
    available: true,
    stop: round(stop, digits),
    // The record the accepted stop was read from, carried on the copy's R exactly as it is on a lane ticket's.
    stop_evidence: stopEvidence || null,
    stop_basis: stillAccepted
      ? "the stop the ticket was accepted with, which the copy still holds"
      : "the stop the ticket was accepted with; the copier has since trailed the copy's stop to the same level the trader moved its own to",
    risk_price: round(riskPrice, 6),
    risk_money: round(riskMoney, 2),
    risk_money_exact: riskMoney,
    risk_currency: currency,
    gross: Number.isFinite(gross) ? round(gross, 2) : null,
    net: round(net, 2),
    costs: charges.money,
    costs_money_exact: charges.money_exact,
    costs_r: charges.r,
    costs_r_exact: charges.r_exact,
    before_costs: Number.isFinite(gross) ? round(grossR, 2) : null,
    after_costs: round(netR, 2),
    before_costs_exact: Number.isFinite(gross) ? grossR : null,
    after_costs_exact: netR,
    text: rText(round(netR, 2))
  };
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

// The relay's week to date, month to date and rolling 30 days, from the copier's own store.
//
// The copier's document reads a thirty-day horizon of the destination account, so a copy that closed on Monday sits in
// the same store as the one that closed at the cutoff: its own fill, its own lot size, its own commission and swap, and
// the mapping row that ties it to the lane ticket it copied. What a two-page reading of the store could not do is state
// the week - its rows have to be matched to the stop each source ticket was accepted with, and that is in the lane's own
// record, not in the destination's.
//
// So each row is matched by the copier's own `source_ticket` to the source lane's history, and its R is the copy's own:
// the destination's fill and lot size over the distance from that fill to the level the source order was accepted with.
// A row whose source ticket is not in the lane's record, or whose stop cannot be tied to the accepted level or to an
// amendment the trader made, is stated with no R and listed in `gaps` - never dropped, and never given a denominator
// borrowed from another position. The rows carry what the appendix's ledger prints, so the page and the JSON are one
// reading of one record.
function relayHistoryRows({ relay, lanes, fromMs, toMs }) {
  const out = { rows: [], from_ms: null, to_ms: Number(toMs), oldest_ms: null, horizon_from_ms: null, gaps: [], complete: null, r_complete: null, cash_note: null, cash_missing: 0 };
  if (!relay || !relay.available) {
    out.gaps.push({ position_id: null, reason: "the copier's document was not read, so no longer period can be stated for the relay" });
    out.complete = false;
    out.r_complete = false;
    return out;
  }
  const sourceLane = (Array.isArray(lanes) ? lanes : []).find(lane => String(lane.id) === String(relay.source_lane || "")) || null;
  if (!sourceLane) {
    out.gaps.push({ position_id: null, reason: "the copier's document names no source lane this review holds, so a copy cannot be matched to the ticket it copied" });
    out.complete = false;
    out.r_complete = false;
    return out;
  }
  // How far back the store itself speaks for. The copier states the horizon it read the destination's history over, and
  // that horizon - not the oldest copy in it - is the instant before which the store says nothing. A destination that
  // made no trade for four days is not an account with a four-day hole: the store read those days and found nothing,
  // which is a verified absence of activity, while a store that begins after a period opened cannot state that period.
  out.horizon_from_ms = Number.isFinite(Number(relay.horizon_from_ms)) ? Number(relay.horizon_from_ms) : null;
  const closes = (relay.all_closed || [])
    .map(row => ({ row, ms: Date.parse(row?.closed?.time_utc || "") }))
    .filter(entry => Number.isFinite(entry.ms))
    .sort((a, b) => a.ms - b.ms);
  out.oldest_ms = closes.length ? closes[0].ms : null;
  if (!closes.length) {
    // An empty store over a stated horizon is a verified quiet account: the read covered the window and found no close.
    // Without a horizon it is a store this build cannot read, which is a different fact and is stated as one.
    if (out.horizon_from_ms !== null) {
      out.from_ms = out.horizon_from_ms;
      out.complete = true;
      out.r_complete = true;
      out.cash_note = "the store holds no closed copy at all, so every longer period it reaches is a stated zero";
      return out;
    }
    out.gaps.push({ position_id: null, reason: "the copier's store holds no closed copy, so no longer period can be stated for the relay" });
    out.complete = false;
    out.r_complete = false;
    return out;
  }
  out.from_ms = out.horizon_from_ms !== null ? Math.min(out.horizon_from_ms, out.oldest_ms) : out.oldest_ms;
  const scanFrom = Math.min(Number(fromMs), out.from_ms);
  for (const { row, ms } of closes) {
    if (!(ms >= scanFrom && ms < Number(toMs))) continue;
    const positionId = row.position_id === undefined || row.position_id === null ? null : String(row.position_id);
    const mapping = positionId ? relay.mapping_by_position.get(positionId) || null : null;
    const ticket = mapping && mapping.source_ticket !== undefined && mapping.source_ticket !== null
      ? String(mapping.source_ticket)
      : row.source_ticket !== undefined && row.source_ticket !== null ? String(row.source_ticket) : null;
    const source = ticket ? (sourceLane.history ? sourceLane.history.get(ticket) : null) : null;
    const spec = relay.specs.get(String(row.symbol || "").toUpperCase()) || null;
    const copy = {
      source_ticket: ticket,
      position_id: Number(positionId),
      symbol: row.symbol || null,
      side: row.side || null,
      copied_utc: mapping ? mapping.copied_utc || null : null,
      opened_utc: row?.opened?.time_utc || null,
      closed_utc: row?.closed?.time_utc || null,
      volume: Number.isFinite(Number(row.volume_lots)) ? Number(row.volume_lots) : null,
      net_profit: Number.isFinite(Number(row.net_profit)) ? Number(row.net_profit) : null,
      profit: Number.isFinite(Number(row.profit)) ? Number(row.profit) : null,
      commission: Number.isFinite(Number(row.commission)) ? Number(row.commission) : null,
      swap: Number.isFinite(Number(row.swap)) ? Number(row.swap) : null,
      price_open: Number.isFinite(Number(row.price_open)) ? Number(row.price_open) : null,
      price_close: Number.isFinite(Number(row.price_close)) ? Number(row.price_close) : null,
      stop: mapping && Number.isFinite(Number(mapping.stop_price)) ? Number(mapping.stop_price) : null,
      digits: Number.isFinite(Number(row.digits)) ? Number(row.digits) : null,
      spec,
      account_currency: relay.account_currency,
      state: "copied_closed"
    };
    const moves = source && Array.isArray(source.move_tos) ? source.move_tos.map(to => ({ accepted: true, to })) : [];
    const r = copyRisk({ copy, trade: source ? source.row : null, moves, stopEvidence: source ? source.stopEvidence : null });
    const periodRow = {
      account: "relay",
      ticket: positionId,
      symbol: copy.symbol,
      status: "closed",
      closed_ms: ms,
      net: statedNumber(row.net_profit),
      r: r.available === true ? statedNumber(r.after_costs) : null,
      r_exact: r.available === true ? statedNumber(r.after_costs_exact) : null,
      r_before: r.available === true ? statedNumber(r.before_costs) : null,
      r_before_exact: r.available === true ? statedNumber(r.before_costs_exact) : null,
      costs_r: r.available === true ? statedNumber(r.costs_r) : null,
      costs_r_exact: r.available === true ? statedNumber(r.costs_r_exact) : null,
      r_reason: r.available === true ? null : r.reason,
      position_id: positionId,
      source_ticket: ticket,
      source_lane: sourceLane.id,
      stop_evidence: source ? source.stopEvidence : null,
      copy
    };
    out.rows.push(periodRow);
    if (!source) {
      // The precise gap, with what the destination's own record does state. The missing field is the same one for every
      // row here - the stop the position was accepted with - and a copy can be short of it in two different ways: a
      // mapping that names a ticket the source lane does not hold, or no mapping row at all (a position the copier
      // found already placed, or a standalone setup test). Naming which of those it is matters, because "before the
      // copier started" is a provenance and not a reason the destination's own stop is unreadable: the copier's store
      // keeps `stop_price` only for the orders it sent, and the destination's closed-trade row states the fill, the size
      // and the money but never the stop. So the evidence is listed, field by field, instead of asserted.
      const preCopier = relay.pre_copier_positions && relay.pre_copier_positions.has(String(positionId));
      const setupTest = String(row.copy_kind || "") === "setup-test";
      const provenance = mapping
        ? "mapped copy whose source ticket this review does not hold"
        : preCopier
          ? "destination position placed before the copier started"
          : setupTest
            ? "standalone setup test on the destination"
            : "destination close with no mapping row";
      out.gaps.push({
        position_id: positionId,
        ticket,
        // The instant the gap's copy closed. A gap is a fact about one copy, and a copy belongs to a period by its close,
        // so the instant travels with the gap: a period can then ask which holes are its own instead of inheriting every
        // hole in the store (2026-12-09).
        closed_ms: ms,
        reason: ticket
          ? `the copy on position ${positionId} names source ticket ${ticket}, which ${sourceLane.name || sourceLane.id}'s record does not hold`
          : `the copy on position ${positionId} has no source ticket (its closed_trades[].source_ticket is null) and the copier's mapping store holds no row for the position${preCopier ? " - it was placed on the destination before the copier started -" : setupTest ? " - it is a standalone setup test on the destination -" : ""}, so mappings[].stop_price, the only record of the stop a copy was sent with, is absent: the stop it was accepted with is not evidenced, and none is inferred`,
        // The precise field that is missing, where it was looked for, and what the destination's own record does state -
        // so the gap is a named absence rather than a summary. The copy's cash, size and fill are all evidenced here and
        // are counted in the period; only the multiple is unstated.
        missing: {
          field: "mappings[].stop_price",
          value: null,
          why: "the copier writes a stop price only for the orders it sent, and this position has no mapping row because it was not sent by the copier"
        },
        sources_checked: [
          "the copier's mapping store, keyed by the destination position (`mappings[].stop_price`)",
          "the destination's own closed-trade row for the position (`closed_trades[]`: fill, close, size, commission, swap, money and both instants, and no stop field)",
          "the copier's list of positions it found already placed on the destination (`pre_copier.position_ids`)",
          "the source lane's own record for the ticket the mapping names, where the mapping names one"
        ],
        risk: { available: false, inferred_stop: false, reason: "no accepted stop is in either record, so the copy's original risk and its R are Unavailable; its cash is counted" },
        // What the destination's own record states, so the gap is checkable rather than a sentence: the fill, the size,
        // the money and the two instants are all there, and the one field that is not is named.
        destination: {
          provenance,
          copy_kind: row.copy_kind || null,
          order_id: row.order_id !== undefined && row.order_id !== null ? String(row.order_id) : null,
          fill: Number.isFinite(Number(row.price_open)) ? Number(row.price_open) : null,
          close: Number.isFinite(Number(row.price_close)) ? Number(row.price_close) : null,
          size: Number.isFinite(Number(row.volume_lots)) ? Number(row.volume_lots) : null,
          net_profit: Number.isFinite(Number(row.net_profit)) ? Number(row.net_profit) : null,
          opened_utc: row?.opened?.time_utc || null,
          closed_utc: row?.closed?.time_utc || null,
          mapping: mapping
            ? {
                source_ticket: mapping.source_ticket !== undefined && mapping.source_ticket !== null ? String(mapping.source_ticket) : null,
                stop_price: Number.isFinite(Number(mapping.stop_price)) ? Number(mapping.stop_price) : null,
                copied_utc: mapping.copied_utc || null
              }
            : null
        },
        missing_field: "the stop the position was accepted with",
        sources_checked: [
          "the copier's mapping store (`mappings[].stop_price`), which states the stop only for the orders the copier sent",
          "the destination's own closed trade, which states the fill, the size, the money and both instants and no stop",
          ticket
            ? `source ticket ${ticket} in ${sourceLane.name || sourceLane.id}'s recovered record`
            : "the source lane's recovered record, which has no ticket to look up for this position"
        ],
        // Stated rather than implied: no record this build holds carries the level, and its cash, its count and its win
        // rate are still in the period.
        stop_recoverable: false
      });
    } else if (r.available !== true) {
      out.gaps.push({ position_id: positionId, ticket, closed_ms: ms, reason: r.reason });
    }
  }
  // Two completeness answers, because they rest on different evidence and only one of them is about money. The cash is
  // whole where every copy the store holds states an amount and an instant: that is all a verified P/L needs. The multiple
  // also needs the stop each copy's source ticket was accepted with, and a copy whose destination stop cannot be tied to
  // that level states no R - a gap in R and in nothing else. Reading the two as one was how a whole account's verified
  // money came to be withheld from a period over a denominator that period never used.
  const cashMissing = out.rows.filter(row => row.net === null || !Number.isFinite(Number(row.closed_ms)));
  out.cash_missing = cashMissing.length;
  out.complete = cashMissing.length === 0;
  out.r_complete = out.gaps.length === 0;
  if (!out.complete) out.cash_note = `${cashMissing.length} closed cop${cashMissing.length === 1 ? "y" : "ies"} in the store states no money or no instant, so its cash is not a whole period's`;
  return out;
}

// The copies whose R is a gap *inside one period*: a gap names the close it belongs to, and a close's instant is what puts
// it in a period - the same rule the rows themselves are read with. A gap this build cannot date is answered as a gap in
// every period, because nothing then says which period it belongs to; that is the conservative reading and it keeps a
// store read without the field from claiming a period it cannot prove.
function relayGapsInPeriod(history, period) {
  const gaps = history && Array.isArray(history.gaps) ? history.gaps : [];
  if (!gaps.length) return [];
  if (gaps.some(gap => !Number.isFinite(Number(gap && gap.closed_ms)))) return gaps;
  const from = Number(period && period.from_ms);
  const to = Number(period && period.to_ms);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return gaps;
  return gaps.filter(gap => Number(gap.closed_ms) >= from && Number(gap.closed_ms) < to);
}

// measured; nothing is inferred silently, and every field the artifacts cannot answer is null with the reason stated
// beside it in the page.
function buildCase({ trade, status = "closed", instrument, levelsDoc, lanesDoc, laneId, state, stateNote = null, feedPath, levelsPath, reviewWindow: win = null, snapshotUtc = null, relay = null, feed = null, grid = "full" }) {
  const open = status === "open";
  const point = Number(instrument?.point);
  const digits = Number.isFinite(Number(instrument?.digits)) ? Number(instrument.digits) : 2;
  const side = trade.side === "sell" || String(trade.side).toLowerCase() === "short" ? "short" : "long";
  const fillMs = Date.parse(trade?.opened?.time_utc || "");
  const exitMs = Date.parse(trade?.closed?.time_utc || "");
  // The grid this lane trades: the marked ladder itself, or that ladder with a midpoint between every adjacent pair.
  // It decides which line the fill is tied to, so it is read from the lane's own strategy block and never guessed here.
  const gridName = strategy.normaliseGrid(grid);
  const line = nearestMarkedLine(levelsDoc, trade.symbol, trade.price_open, point, gridName);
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
  // ...but "within the minute" is not "at the cutoff". The 9 December build read its snapshot at 21:00:21 and called the
  // +4.76 that snapshot carried the cutoff's valuation; twenty-one seconds late is an observation of a position still
  // open, and the two fields below are what let every page say which one it is printing.
  const exactAtCutoff = !closedAfterCutoff && Number.isFinite(readMs) && Number.isFinite(cutoffMs) && readMs === cutoffMs;
  const secondsAfterCutoff = Number.isFinite(readMs) && Number.isFinite(cutoffMs) ? Math.round((readMs - cutoffMs) / 1000) : null;
  const gapMinutes = Math.abs(Number(minutesAfterCutoff));
  const gapSide = Number(minutesAfterCutoff) >= 0 ? "after" : "before";
  const valuation = open
    ? {
        cutoff_utc: win ? win.to_utc : null,
        available_at_cutoff: atCutoff,
        exact_at_cutoff: exactAtCutoff,
        read_utc: closedAfterCutoff ? null : lastSeenUtc,
        minutes_after_cutoff: closedAfterCutoff ? null : minutesAfterCutoff,
        seconds_after_cutoff: closedAfterCutoff ? null : secondsAfterCutoff,
        // `value` is the floating figure at the read, not at the cutoff: `available_at_cutoff` is what says whether those
        // two instants are the same one, and a page that prints the first as the second is the fault this field fixes.
        value: floating === null ? null : round(floating, 2),
        reason: closedAfterCutoff
          ? "the account had closed this position by the time its record was read, so no valuation at the cutoff survives; the close it has since had is stated beside it"
          : exactAtCutoff
            ? "a record was read at the cutoff itself and carried this position"
            : atCutoff
              ? `the only read is ${stamp(lastSeenUtc)} (${clock(lastSeenUtc)}), ${offsetText(secondsAfterCutoff)} the cutoff, so the floating figure is that observation of a position still open and not a valuation made at 21:00`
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
  // What this lane's state can prove about an absence of amendments, alongside the stop's own path.
  const stateCoverage = stateCoverageOf(state);
  const stops = stopHistory({
    trade,
    moves: movesInWindow,
    fillMs,
    endMs: open ? chartEndMs : exitMs,
    stateSupplied: Boolean(state),
    cutoffMs,
    coverage: stateCoverage,
    placedMs: Number.isFinite(Date.parse(placement?.placed_at_utc || "")) ? Date.parse(placement.placed_at_utc) : null
  });
  // A later re-entry is marked only on a closed trade's chart, and only where the trader's own record and the lane's
  // snapshot agree that an entry happened inside the candles this page already draws.
  const reentries = status === "closed"
    ? reentriesFor({ state, trade, feed, magic: Number(trade.magic), rows: window.rows, fillMs, exitMs, cutoffMs })
    : [];
  // ...and the fills in the same window that no placement row classifies, so a chart with no R is never silently read as
  // a trade the account left alone. Closed trades only: a position still open has had no exit for a later entry to follow.
  const reentriesUnmarked = status === "closed"
    ? unmarkedFillsFor({ state, trade, feed, magic: Number(trade.magic), rows: window.rows, fillMs, exitMs, cutoffMs, reentries })
    : [];
  // --- the grid this page draws, and the two windows under the chart ------------------------------------------------
  //
  // The ladder is the lane's own grid, read by the module that reads it for the lane's gate: the marked lines, and - on
  // the half lane - the midpoint between every adjacent pair. Each line keeps its own `role`, so the page can say
  // whether the trade was triggered on a marked line or on a halfway line, and draw the two differently. Nothing here is
  // invented: every price is a marked price or the exact midpoint `lib/l2l_strategy.halfGrid` inserts between two of
  // them, and where the trader's own placement row records the same price the page says so.
  const ladder = ladderRows(levelsDoc, trade.symbol, gridName);
  const tradeLevelPrice = line.level === null || line.level === undefined ? null : Number(line.level);
  const priceBoxOf = rowsTo => {
    const lows = (Array.isArray(rowsTo) ? rowsTo : []).map(row => Number(row.low)).filter(Number.isFinite);
    const highs = (rowsTo || []).map(row => Number(row.high)).filter(Number.isFinite);
    if (!lows.length || !highs.length) return null;
    const low = Math.min(...lows);
    const high = Math.max(...highs);
    const reach = (high - low) * 0.15 || Math.abs(high) * 0.001 || 1;
    return { low: low - reach, high: high + reach };
  };
  const windowLevels = rowsTo => {
    const box = priceBoxOf(rowsTo);
    if (!box) return [];
    // Only the rungs this window can actually explain: the trigger, and the lines within three quarters of the window's
    // own height of its candles. A rung a hundred points away on a twenty-point window squashes the candles into a band
    // the width of a pencil, which is the opposite of what a zoomed window is for.
    const span = Math.max(1e-9, box.high - box.low);
    const reach = span * 0.75;
    return nearbyLines(ladder, { low: box.low - reach, high: box.high + reach, limit: 1 })
      .filter(row => tradeLevelPrice !== null && Math.abs(row.price - tradeLevelPrice) < 1e-9
        || (row.price >= box.low - reach && row.price <= box.high + reach))
      .map(row => {
      const trigger = tradeLevelPrice !== null && Math.abs(row.price - tradeLevelPrice) < 1e-9;
      return {
        price: row.price,
        kind: trigger ? "trigger" : row.role === "midpoint" ? "half" : "main",
        role: row.role,
        label: trigger ? `${row.role === "midpoint" ? "0.5" : "L2L"} ${row.price.toFixed(digits)}` : null
      };
    });
  };
  const stopsInside = rowsTo => {
    if (!Array.isArray(rowsTo) || !rowsTo.length) return [];
    const from = Date.parse(rowsTo[0].time_utc);
    const to = Date.parse(rowsTo[rowsTo.length - 1].time_utc) + BAR_MS;
    return stops.segments.map(segment => {
      const start = Math.max(Date.parse(segment.from_utc), from);
      const end = Math.min(Date.parse(segment.to_utc), to);
      if (!(end > start)) return null;
      return {
        price: Number(segment.price),
        from_utc: new Date(start).toISOString(),
        to_utc: new Date(end).toISOString(),
        // A level that is not the stop the trade was placed with is a change the lane's log recorded, and the window
        // says so wherever it draws it.
        changed: Number.isFinite(Number(trade.stop_loss)) && Math.abs(Number(segment.price) - Number(trade.stop_loss)) > 1e-9
      };
    }).filter(Boolean);
  };
  // The chart's own ladder: the lines within reach of the candles it draws, marked and halfway kept apart so they can
  // be drawn in two styles.
  const chartLevels = (() => {
    const box = priceBoxOf(window.rows);
    if (!box) return { grid: gridName, marked: [], halfway: [] };
    const near = nearbyLines(ladder, { ...box, limit: 2 });
    return {
      grid: gridName,
      marked: near.filter(row => row.role !== "midpoint").map(row => row.price),
      halfway: near.filter(row => row.role === "midpoint").map(row => row.price)
    };
  })();
  const entryContext = contextWindow(bars, { eventMs: fillMs, capMs: cutoffMs });
  // A position the cutoff caught has no exit bar inside this window: its own window is the last ten candles published
  // before 21:00, under the stop it was carrying.
  const exitContext = open ? tailWindow(bars, { capMs: cutoffMs }) : contextWindow(bars, { eventMs: exitMs, capMs: cutoffMs });
  const signalIndex = atFill.reclaim && entryContext.bars.length
    ? entryContext.bars.findIndex(row => row.time_utc === atFill.reclaim.time_utc)
    : -1;
  const stopAtExit = stopAt(stops, open ? chartEndMs : exitMs);
  // Whether the exit sits at the stop that was in force when it happened. `exitEnding` reads the stop the trade was
  // placed with; a stop the lane trailed afterwards is a different level, so where the lane's log is complete and the
  // exit price sits on that level within the same tolerance, that is the evidenced reason - and where neither reading
  // supports a stop, the window says the reason is not recorded rather than naming one.
  const exitGrid = Number.isFinite(point) && point > 0 ? point * 20 : 0;
  const placedSpread = Number.isFinite(Number(trade.price_open)) && Number.isFinite(Number(trade.stop_loss)) && Number.isFinite(Number(trade.take_profit))
    ? Math.abs(Number(trade.take_profit) - Number(trade.stop_loss)) * 0.01
    : 0;
  const exitTolerance = Math.max(exitGrid, placedSpread);
  const atMovedStop = !open
    && stops.complete === true
    && Number.isFinite(Number(stopAtExit))
    && Number.isFinite(Number(trade.price_close))
    && Math.abs(Number(trade.price_close) - Number(stopAtExit)) <= exitTolerance;
  const stopExitEvidenced = !open && (exit.ending === "stop" || atMovedStop);
  const exitDetailLabel = open
    ? "Still open at cutoff"
    : stopExitEvidenced
      ? "stopped out"
      : exit.ending === "target"
        ? "target taken"
        : "closed away from both placed prices, and the record states no reason";
  const detail = {
    entry: {
      ...entryContext,
      kind: "entry",
      levels: windowLevels(entryContext.bars),
      stops: stopsInside(entryContext.bars),
      fill: entryContext.event_index >= 0 ? { price: Number(trade.price_open), at_utc: trade?.opened?.time_utc || null } : null,
      signal: signalIndex >= 0
        ? { number: 3, index: signalIndex, price: Number(atFill.reclaim.close), at_utc: atFill.reclaim.time_utc, complete: atFill.complete === true }
        : null
    },
    exit: {
      ...exitContext,
      kind: "exit",
      label: exitDetailLabel,
      // Only what the record supports: a "stop exit" needs the exit price to sit at the stop the reading was made
      // against, and the reading says which stop that was.
      stop_exit: stopExitEvidenced,
      stop_in_force: Number.isFinite(Number(stopAtExit)) ? Number(stopAtExit) : null,
      levels: windowLevels(exitContext.bars),
      stops: stopsInside(exitContext.bars),
      exit: !open && exitContext.event_index >= 0 ? { price: Number(trade.price_close), at_utc: trade?.closed?.time_utc || null } : null,
      carried: open && Number.isFinite(Number(trade.price_current)) ? Number(trade.price_current) : null
    }
  };
  const lane = laneRecord(lanesDoc, laneId);

  const risk = Number.isFinite(Number(trade.price_open)) && Number.isFinite(Number(trade.stop_loss))
    ? Math.abs(Number(trade.price_open) - Number(trade.stop_loss))
    : null;
  const net = Number(trade.net_profit);
  // The R the page states: the result over the money the trade was placed at risk with. Every input is read from the
  // record - the stop the ticket was accepted with, the price it filled at, the lot size, the instrument's contract size
  // and the account's currency - and `rMultiple` states which one is missing rather than dividing by a guess.
  //
  // The stop itself is evidenced before it is divided by: `originalStopEvidence` reads the level the order was accepted
  // with from the lane's own placement or amendment record, so a stop the account trailed afterwards cannot become the
  // denominator. Where the two records disagree the evidence says so, and the page and the case JSON carry it.
  const accountCurrency = feed && feed.account && feed.account.currency ? String(feed.account.currency).toUpperCase() : null;
  const stopEvidence = originalStopEvidence({ trade, state, level: line.level });
  const r = rMultiple({ trade, instrument, accountCurrency, status, stopEvidence });
  // The original-risk ladder this page may draw inside the trade's own span: the lane's own multiples, from the same
  // evidenced stop the R is divided by. Stated on the case so the page, the JSON and the chart are one reading.
  const guides = riskGuides({ trade, status, stopEvidence, lane });
  // The copy this ticket became, and the R of that copy: its own fill, its own size and its own charges over the money
  // it was placed at risk with. Stated on the copy beside the lane ticket's own R, never mixed into it.
  const relayCopy = relayCopyFor(relay, trade, laneId);
  if (relayCopy) relayCopy.r = copyRisk({ copy: relayCopy, trade, moves: stopMovesFor(state, trade), stopEvidence });
  return {
    status,
    lane: {
      id: laneId,
      label: lane.label || null,
      grid: lane?.strategy?.grid ? `${lane.strategy.grid} grid` : `${gridName} grid`,
      // The strategy knobs this lane runs on, so a page can say which grid it was read against and which R multiple the
      // lane aims at. Both are the lane's own recorded configuration, not a reading of the trade.
      strategy: {
        grid: gridName,
        grid_label: gridName === "half" ? "0.5L2L" : "L2L",
        r_multiple: Number.isFinite(Number(lane?.strategy?.r_multiple)) ? Number(lane.strategy.r_multiple) : null,
        // The rungs this lane's own row states: where its stop goes to the floor and where it trails from. Carried
        // here so a chart can draw the triggers the lane really trades rather than a ladder this page invented.
        ladder: laneRungs(lane?.strategy),
        blind: lane?.strategy?.blind === true
      },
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
      // The money risk the R is divided by - the price distance above, times the instrument's contract size, times the
      // lot size - and the currency all three of them are counted in. Null where the R states Unavailable.
      risk_money: r.available === true ? r.risk_money : null,
      contract_size: Number.isFinite(Number(instrument?.contract_size)) && Number(instrument.contract_size) > 0 ? Number(instrument.contract_size) : null,
      account_currency: accountCurrency,
      profit_currency: r.risk_currency || profitCurrency(trade.symbol),
      // The price-distance counterpart of the risk, kept for the page's own sentences about the stop.
      risk_points: risk === null || !Number.isFinite(point) || point <= 0 ? null : Math.round(risk / point),
      entry_deal: trade.entry_deal ?? null,
      exit_deal: trade.exit_deal ?? null
    },
    // The ticket's own R multiple: gross and net of the charges the account recorded, over the money risk above. A
    // position still open at the cutoff, a ticket with no recorded stop, and an instrument whose contract size or profit
    // currency is not stated all carry `available: false` and the reason, and the page prints `Unavailable` for them.
    r,
    // The risk ladder the chart draws inside the beige span - 1R to the lane's own target, with the lane's stop
    // triggers named - and the reason it is absent where the denominator is not evidenced.
    risk_guides: guides,
    level: {
      price: line.level,
      spacing: line.spacing === null ? null : round(line.spacing, 6),
      distance: line.distance === undefined || line.distance === null ? null : round(line.distance, digits),
      next_gap: line.next_gap === undefined || line.next_gap === null ? null : round(line.next_gap, digits),
      marked: line.marked ?? null,
      // Which ladder the reading stands on, and whether the line it names is a marked line or a halfway line - the two
      // are drawn differently and named differently, and a page that blurred them would be relabelling one as the other.
      grid: line.grid || gridName,
      role: line.role || null,
      label: line.label || null,
      between: line.between || null,
      // Whether the line is a line the fill can be tied to at all, or merely the nearest mark on a ladder whose step
      // is no wider than the instrument's own grid.
      provisional: line.level === null ? false : line.provisional !== false,
      reason: line.level === null ? line.reason : null
    },
    // The rungs the chart draws: the marked ladder, and the halfway lines on the half lane. Both are the lane's own
    // grid; the trade's own line is drawn heavier and labelled, and every other rung is left unlabelled.
    levels: chartLevels,
    // The three numbered events, exactly as the chart marks them: each one is a close, which is what the rule reads. The
    // order and the fill are separate events with their own instants, stated below and on the page beside them.
    events: [
      { number: 1, key: "held", word: "Held", meaning: "the close that held the level on the trade's side", bar: atFill.held, points: null, passed: Boolean(atFill.held) },
      { number: 2, key: "left", word: "Left", meaning: "the close that finished beyond the level, by at least one grid point", bar: atFill.excursion, points: atFill.excursion_points, passed: Boolean(atFill.excursion) },
      { number: 3, key: "reclaimed", word: "Reclaimed", meaning: "the close that came back across the level: the signal completes on this bar", bar: atFill.reclaim, points: atFill.reclaim_beyond_points, passed: atFill.complete === true }
    ],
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
          // The price the limit was placed at, on the grid this lane reads. Where the trader's own row states the same
          // price as the line the fill is tied to, the page can say so; where it states another, both are printed.
          price: Number.isFinite(Number(placement.level ?? placement.entry)) ? Number(placement.level ?? placement.entry) : null,
          grid: gridName,
          minutes_before_fill: Number.isFinite(placedMs) && Number.isFinite(fillMs) ? Math.round((fillMs - placedMs) / 60000) : null,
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
    // The fills inside the same window that no placement row classifies, each with the reason it carries no R. Stated so a
    // chart without an R is "no re-entry" only where the record holds none, and "a fill the rows do not explain" where it does.
    reentries_unmarked: reentriesUnmarked,
    // The two zoomed windows under the chart: ten candles either side of the fill, and ten either side of the exit - or,
    // for a position the cutoff caught, the last ten candles published before 21:00 under the stop it was carrying.
    detail,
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
      // Which framing this chart is drawn in. `adaptive` is true where the trade is long enough that fifty candles either
      // side would not fit a legible panel, and the frame was narrowed to the two defaults below rather than the trade
      // being shortened or the timeframe changed.
      adaptive: Boolean(window.adaptive),
      default_before: window.default_before,
      default_after: window.default_after,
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
    relay: relayCopy,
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
  // The stop's own path: red, and dashed where it is drawn - a colour and a style that no placed price, no candle body
  // and no sell marker uses, so a reader never mistakes a trailed stop for a level or for a target.
  stop: "#8c1c1c",
  // The original-risk guides inside the trade's beige span: a grey quiet enough to read as a background scale rather
  // than a price, and one shade firmer where the lane's own row says its stop moves (its floor and its trail).
  guide: "#cdc6b9",
  guideTrigger: "#a89e8d"
};

const esc = value => String(value === null || value === undefined ? "" : value)
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;");

const hhmm = iso => (iso && Number.isFinite(Date.parse(iso)) ? new Date(iso).toISOString().slice(11, 16) : "—");
const dayMonth = iso => (iso && Number.isFinite(Date.parse(iso)) ? new Date(iso).toISOString().slice(0, 10) : "—");
const stamp = iso => (iso && Number.isFinite(Date.parse(iso)) ? `${dayMonth(iso)} ${hhmm(iso)}Z` : "—");
// A read's own instant to the second. `stamp` prints minutes, and a snapshot written at 21:00:21 is the instant this
// review's one open position was valued at - printed as "21:00Z" it reads as the cutoff itself, which is the mislabel the
// observation fields exist to prevent.
const clock = iso => (iso && Number.isFinite(Date.parse(iso)) ? `${new Date(iso).toISOString().slice(11, 19)}Z` : "—");
// How far a read sits from the cutoff, in the unit it actually differs by: 21 seconds is not "0 minutes", and a page that
// rounded the difference away would be calling an observation the cutoff's own valuation.
function offsetText(seconds) {
  const gap = Number(seconds);
  if (!Number.isFinite(gap)) return "at an instant the record does not state";
  if (gap === 0) return "at the cutoff";
  const size = Math.abs(gap);
  const rounded = size < 90 ? `${size} second${size === 1 ? "" : "s"}` : `${Math.round(size / 60)} minute${Math.round(size / 60) === 1 ? "" : "s"}`;
  return `${rounded} ${gap < 0 ? "before" : "after"}`;
}

// An account's notes are sentences the record stated, joined here into one paragraph: each begins with a capital and
// ends with a full stop, so a reader can tell where one caveat ends and the next begins without a list marker.
function sentencesOf(texts) {
  return (texts || [])
    .map(text => String(text === null || text === undefined ? "" : text).trim())
    .filter(Boolean)
    .map(text => text.charAt(0).toUpperCase() + text.slice(1))
    .map(text => (/[.!?]$/.test(text) ? text : `${text}.`))
    .join(" ");
}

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


// --- the chart ---------------------------------------------------------------------------------------------------
//
// One frame, three figures: the trade's own chart, and the two zoomed windows beneath it - ten candles either side of
// the fill, and ten either side of the exit (or of the last candle the cutoff caught). The main chart is the figure a
// reader works from and gets most of the column; the two windows are supporting views and are drawn small.
//
// Every callout stands in white space directly ABOVE or BELOW the event it belongs to: a dot at the event, a thin
// vertical leader at the event's own x, and the label in one of the rows reserved above or below the pane. The nearer
// edge of the pane is tried first, so a leader is never longer than half a pane; a label that would touch a neighbour
// moves a few pixels along its row, then to the next row, then to the other side. Because every leader is vertical and
// stands at its own event's x, two callouts cannot cross - and there is no stack of labels down either margin.
//
// The level's own price stands in a gutter on the right, beside the line it names, so the plot carries no price text at
// all. What the frame draws is what the page states: the window's candles, the line the trade was triggered on and the
// grid around it (the marked ladder, and the halfway lines the second account trades), the stop's own path in its own
// red, the target, the three legs, the account's fill and exit - and one small R for a verified later re-entry.
const CHART_WIDTH = 736;
const CHART_HEIGHT = 496;
const DETAIL_WIDTH = 352;
// The two detail windows are the page's elastic height: the chart column (main chart, its caption band, the legend and
// these two windows) has to clear the footer rule on the tallest page, and one ticket's caption takes two lines where the
// other fifty-nine take one. Measured on the 2026-12-04 build: 128 px of window put the column 17.2 px past the footer on
// that page and 6.1 px past it on the others; 116 px, with the caption band reserved at two lines, puts every page at
// the same height and 2.8 px inside the room the footer keeps. The main chart, its price scale and every label in it are
// untouched, and no type size or sentence changed.
const DETAIL_HEIGHT = 116;
// Ten candles either side of the event, in each detail window. Named here because the page states the number.
const CONTEXT_BARS = 10;
// The white space a callout stands in: one row above or below a pane, and the gap between two rows. A row is reserved
// before a candle is drawn, so a label never lands on one - the height a crowded corner needs is taken from the frame
// rather than from the type size.
const LABEL_ROW_HEIGHT = 13;
const LABEL_ROW_GAP = 4;
// The gutter on the right, where the level's own price stands beside the line it labels: wide enough for
// "L2L 26927.13" at the size these charts print, and never over a candle.
const LINE_GUTTER = 78;

// The price range a figure draws: the candles it holds, plus every mark that has to stay inside the box.
function priceRange(bars, extraPrices = []) {
  const stated = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
  const prices = bars.flatMap(bar => [Number(bar.high), Number(bar.low)]).filter(Number.isFinite);
  const candleHigh = prices.length ? Math.max(...prices) : 0;
  const candleLow = prices.length ? Math.min(...prices) : 0;
  const marks = (Array.isArray(extraPrices) ? extraPrices : []).filter(stated).map(Number).filter(Number.isFinite);
  const rawMin = Math.min(candleLow, ...marks);
  const rawMax = Math.max(candleHigh, ...marks);
  const pad = (rawMax - rawMin) * 0.08 || 1;
  return { candleHigh, candleLow, min: rawMin - pad, max: rawMax + pad };
}

// Round prices on the axis: a step of 1e-4 on EURUSD rather than 0.5, which would put no tick in the range at all. The
// step is chosen so the pane always carries the number of ticks it has room for - about one every 55 px, three at least -
// because a fallback to min/mid/max prints prices nobody trades at (27 325.35 on an index whose ladder is 27 100,
// 27 200 ...), which reads as a bug in the axis, and six ticks in a detail window's short pane reads as a grid.
function tickPrices(yMin, yMax, digits, hint = 5) {
  const range = yMax - yMin;
  if (!(range > 0)) return [];
  const places = Math.min(8, Math.max(0, Number(digits) || 2) + 2);
  const wanted = Math.max(3, Math.min(6, Number(hint) || 5));
  const targets = [];
  for (let offset = 0; offset <= 3; offset += 1) {
    if (wanted + offset <= 6) targets.push(wanted + offset);
    if (wanted - offset >= 3) targets.push(wanted - offset);
  }
  for (const target of targets) {
    const raw = range / target;
    const magnitude = 10 ** Math.floor(Math.log10(raw));
    for (const multiplier of [1, 2, 2.5, 5, 10]) {
      const step = multiplier * magnitude;
      if (!(step >= raw)) continue;
      const list = [];
      for (let price = Math.ceil(yMin / step) * step; price <= yMax + step * 1e-9; price += step) {
        list.push(Number(price.toFixed(places)));
        if (list.length > 9) break;
      }
      if (list.length >= 3 && list.length <= 6) return list;
    }
  }
  return [yMin, (yMin + yMax) / 2, yMax].map(value => Number(value.toFixed(places)));
}

// Two boxes clash when they share more than a point in both directions: half a pixel of contact is not a collision.
function boxesClash(a, b) {
  return Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1 &&
    Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1;
}

// A line segment and a box, for the leader check: an elbow may not run through a label that is not its own. Clipped
// against the box the way a graphics library would clip it, so an axis-aligned run and a diagonal are both tested. The
// box is inset by a pixel first: a hairline that grazes a label's edge is not a hairline running through the number.
function segmentCrossesBox(from, to, box, inset = 0) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  let t0 = 0;
  let t1 = 1;
  const clip = (p, q) => {
    if (Math.abs(p) < 1e-9) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };
  const left = box.x + inset;
  const right = box.x + box.width - inset;
  const top = box.y + inset;
  const bottom = box.y + box.height - inset;
  if (!(right > left) || !(bottom > top)) return false;
  if (!clip(-dx, from.x - left)) return false;
  if (!clip(dx, right - from.x)) return false;
  if (!clip(-dy, from.y - top)) return false;
  if (!clip(dy, bottom - from.y)) return false;
  return t1 - t0 > 0.001;
}


// The frame: the box, the measured price axis, the panes, the white space above and below each pane, and the gutter on
// the right. It owns every string drawn, so a caller writes candles and marks while the frame keeps the ledger of what
// stands where - which is also the ledger the audit of a finished chart reads back.
function chartFrame({
  width,
  height,
  bars,
  digits,
  range,
  panels,
  rows = { above: 2, below: 2 },
  axis = true,
  axisHeight = 16,
  gutterRight = 0,
  topPad = 5,
  panelGap = 8
}) {
  const parts = [];
  const labels = [];
  const reserved = [];
  const leaders = [];
  const problems = [];
  const pending = [];
  // A guide's own multiple, queued rather than placed while its line is drawn: the marks it must not cover - every
  // event's dot, the fill and exit triangles, the leg badges, a re-entry's ring - stand only once the callouts that own
  // them have been placed, which is after the guides. Queued here and placed by `flush`, the number reads the finished
  // ledger of boxes, so it can never be printed over a mark that was drawn later.
  const guideQueue = [];
  const guidePlaced = [];
  const debug = Boolean(process.env.TRADE_REVIEW_CHART_DEBUG);
  const noteDrop = message => {
    problems.push(message);
    if (debug) console.error(`[chart] ${message}`);
  };
  const rowStride = LABEL_ROW_HEIGHT + LABEL_ROW_GAP;
  const rowCount = name => Math.max(0, Number(rows[name]) || 0);
  // How much of the frame's height one pane's rows take, on each side. Above: a gap, the rows, a pixel of slack.
  // Below: the same, standing after the pane's own time axis.
  const aboveExtent = rowCount("above") ? 4 + LABEL_ROW_HEIGHT + (rowCount("above") - 1) * rowStride + 1 : 0;
  const belowExtent = rowCount("below") ? LABEL_ROW_HEIGHT + (rowCount("below") - 1) * rowStride + 2 : 0;
  const count = Math.max(1, panels.length);
  const overhead = aboveExtent + axisHeight + (rowCount("below") ? 1 : 0) + belowExtent;
  const plotHeight = Math.max(48, Math.floor((height - topPad - 3 - count * overhead - (count - 1) * panelGap) / count));
  // The axis is measured from the widest label it will print, and carries about one tick every 55 px of pane: a short
  // pane gets three, a tall one six, and neither gets a grid.
  const ticks = tickPrices(range.min, range.max, digits, Math.round(plotHeight / 55));
  const widest = ticks.reduce((most, price) => Math.max(most, Number(price).toFixed(digits).length), 0);
  const axisWidth = axis ? Math.max(34, Math.round(widest * 6.9) + 10) : 0;
  const plotLeft = axisWidth + 6;
  const plotRight = width - gutterRight;

  // The instant an x position belongs to, in the series' own bar space: a bar's left edge is its open, and a time past
  // the last bar sits past its right edge, which keeps an amendment at 20:58 on the bar that was still forming.
  const indexAt = ms => {
    if (!Number.isFinite(ms) || !bars.length) return Number.NaN;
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
  const indexOfInstant = ms => {
    if (!Number.isFinite(ms)) return -1;
    return bars.findIndex(bar => Date.parse(bar.time_utc) <= ms && Date.parse(bar.time_utc) + BAR_MS > ms);
  };
  const geom = panels.map((panel, index) => {
    const top = topPad + aboveExtent + index * (plotHeight + axisHeight + overhead - aboveExtent + panelGap);
    const bottom = top + plotHeight;
    const paneWidth = (plotRight - plotLeft) / Math.max(1, panel.end - panel.start);
    // The centre of one label row: rows are counted outward from the pane, and row 0 stands nearest it.
    const rowCentre = (side, row) => (side === "above"
      ? top - 4 - LABEL_ROW_HEIGHT / 2 - row * rowStride
      : bottom + axisHeight + 1 + LABEL_ROW_HEIGHT / 2 + row * rowStride);
    return {
      ...panel,
      index,
      top,
      bottom,
      width: paneWidth,
      rowCentre,
      xBar: i => plotLeft + (i - panel.start + 0.5) * paneWidth,
      xTime: ms => plotLeft + (indexAt(ms) - panel.start) * paneWidth,
      yOf: price => bottom - ((Number(price) - range.min) / (range.max - range.min)) * (bottom - top)
    };
  });
  const panelOfIndex = index => geom.find(item => index >= item.start && index < item.end) || null;
  const panelOfY = y => geom.find(item => y >= item.top - 1 && y <= item.bottom + 1) || null;


  const svgLine = (x1, y1, x2, y2, colour, thickness = 1, dash = "", extra = "") =>
    parts.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${colour}" stroke-width="${thickness}"${dash ? ` stroke-dasharray="${dash}"` : ""}${extra}/>`);
  const svgText = (x, y, content, colour, size = 11, anchor = "start", extra = "") =>
    parts.push(`<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${anchor}" font-family="Georgia, 'Times New Roman', serif" font-size="${size}" fill="${colour}"${extra}>${esc(content)}</text>`);
  const svgCircle = (x, y, { r = 7.5, stroke = INK.ink, dash = "", fill = "#ffffff", thickness = 1.6 } = {}) =>
    parts.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${thickness}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`);
  const svgRect = (x, y, w, h, fill, opacity = null) =>
    parts.push(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${fill}"${opacity === null ? "" : ` opacity="${opacity}"`}/>`);

  // The frame's own furniture: the background, one plot rectangle per pane (drawn as markup so the audit can read it
  // back), the price grid and its labels, and the pane number where there is more than one. A tick's own label is
  // reserved, so a callout that reaches the left of the plot steps over the axis rather than printing on it.
  svgRect(0, 0, width, height, "#ffffff");
  for (const panel of geom) {
    parts.push(`<rect x="${plotLeft.toFixed(1)}" y="${panel.top.toFixed(1)}" width="${(plotRight - plotLeft).toFixed(1)}" height="${(panel.bottom - panel.top).toFixed(1)}" fill="none" data-plot="${panel.index}"/>`);
    for (const price of ticks) {
      const y = panel.yOf(price);
      svgLine(plotLeft, y, plotRight, y, INK.border, 1, "2 4");
      const text = Number(price).toFixed(digits);
      svgText(axisWidth + 4, y + 4, text, INK.faint, 10, "end");
      reserved.push({ x: axisWidth + 4 - (text.length * 6.2 + 3), y: y - 5.5, width: text.length * 6.2 + 3, height: 11 });
    }
    if (geom.length > 1) svgText(plotRight - 2, panel.top - 4, `${panel.index + 1} / ${geom.length}`, INK.faint, 9, "end");
  }

  const clashAny = rect => labels.some(entry =>
    boxesClash({ x: rect.x - 3, y: rect.y - 1, width: rect.width + 6, height: rect.height + 2 }, entry.rect)) ||
    reserved.some(entry => boxesClash(rect, entry));
  // A label's box may stand over a hairline already drawn - the label is painted last, on its own white ground - but it
  // may not stand over another label or over the furniture the frame reserved.
  const freeBox = rect => rect.x >= 1 && rect.x + rect.width <= width - 1 && !clashAny(rect);

  // A callout: a label in the first free row directly above or below its own event, joined to the event by a vertical
  // hairline at the event's own x and closed with a dot on the event itself. A numbered badge is the same thing with a
  // ring round its number. The box is returned so the audit reads the same rectangle the page prints.
  //
  // Placement is tried twice. First for a slot whose column no nearer label already stands in, so the leader reaches its
  // own dot without passing anyone; then, for a cluster of closes a candle or two apart, for any free slot at all - the
  // label is painted last, on its own white ground, so a hairline that passes behind it is masked rather than printed
  // across the number. That is what lets five events at one instant share a column without either one's leader reading
  // as the other's.
  function callout({ anchor, text, colour, size = 9.5, shape = null, ghost = false, side = "auto", panel = null, quiet = false }) {
    const badge = shape === "circle";
    // A badge is a 15 px ring in an 18 px box, so two of them in one row stand a clear two pixels apart and two in
    // neighbouring rows never touch either.
    const boxWidth = badge ? 18 : 3 + String(text).length * size * 0.62;
    const boxHeight = badge ? 16 : size + 3;
    const home = panel || panelOfY(anchor.y) || geom[0];
    // The nearer edge of the pane first: a leader that has to cross a whole pane is a line the reader has to follow.
    const nearest = anchor.y - home.top <= home.bottom - anchor.y ? "above" : "below";
    const first = side === "auto" ? nearest : side;
    const order = [first, first === "above" ? "below" : "above"];
    // A label may move along its row, but no further than its own box: the leader has to land under it.
    const step = 4;
    const reach = Math.max(0, Math.floor((boxWidth / 2 - 1) / step));
    const shifts = [0];
    for (let hop = 1; hop <= reach; hop += 1) shifts.push(hop * step, -hop * step);
    // The candidates are ranked rather than taken in order: the near side of the pane first, then the nearest row, then
    // the smallest step along it, and only after all of those a slot whose leader has to pass behind another label. So a
    // masked slot two rows above its event beats an unmasked one at the far side of the pane - the label stays near what
    // it names, which is the whole point of the row.
    let best = null;
    for (const name of order) {
      for (let row = 0; row < rowCount(name); row += 1) {
        for (const shift of shifts) {
          const centre = home.rowCentre(name, row);
          const rect = { x: anchor.x + shift - boxWidth / 2, y: centre - boxHeight / 2, width: boxWidth, height: boxHeight };
          if (!freeBox(rect)) continue;
          // The leader: a vertical hairline from the label's own edge to the event, at the event's x. A slot whose leader
          // would run through a label that is not its own is still usable - that label is painted over the line - but it
          // costs more, so it is chosen only when nothing nearer is free.
          const edge = name === "above" ? rect.y + rect.height : rect.y;
          const lead = { from: { x: anchor.x, y: edge }, to: { x: anchor.x, y: anchor.y } };
          const crossings = labels.filter(entry => entry.band !== "plot" && segmentCrossesBox(lead.from, lead.to, entry.rect, 1));
          // A hairline already drawn through this slot is the other direction of the same problem: the label is painted
          // over it, which masks it, but a slot no line runs through is worth more.
          const overlaid = leaders.some(existing => segmentCrossesBox(existing.from, existing.to, rect, 1));
          const cost = (name === first ? 0 : 1000) + row * 12 + Math.abs(shift) +
            (crossings.length ? 150 : 0) + (overlaid ? 150 : 0);
          if (!best || cost < best.cost) best = { rect, name, row, edge, lead, crossings, overlaid, cost };
          if (cost === 0) break;
        }
        if (best && best.cost === 0) break;
      }
      if (best && best.cost < 1000) break;
    }
    if (!best) {
      if (quiet) return null;
      noteDrop(`the label "${text}" found no room above or below its event`);
      return null;
    }
    // A label this leader passes behind will be painted over it: both are marked, so the audit knows the crossing is a
    // masked one and not a callout printed across another's number.
    for (const entry of best.crossings) entry.masked = true;
    const index = labels.length;
    labels.push({
      index, kind: "callout", rect: best.rect, band: best.name, row: best.row, panel: home.index,
      text, colour, size, badge, ghost, masked: best.crossings.length > 0 || best.overlaid, anchor
    });
    if (Math.abs(anchor.y - best.edge) > 1) {
      // `data-kind="leader"` says what this hairline is: an annotation leader, not a price line, not the stop's own path.
      // The audit needs that distinction to be in the markup rather than inferred from a stroke width, because a rule that
      // says "leaders are vertical" must not read a horizontal grid line or a stepped stop as a leader that broke it.
      svgLine(anchor.x, best.edge, anchor.x, anchor.y, colour, 0.8, "", ` data-kind="leader" data-for="${index}" stroke-opacity="0.75"`);
      leaders.push({ from: best.lead.from, to: best.lead.to, index });
    }
    svgCircle(anchor.x, anchor.y, { r: 2.3, stroke: colour, fill: colour, thickness: 1 });
    // The dot is a mark too: a label that has to live inside the plot - the R - must step around it.
    reserved.push({ x: anchor.x - 2.3, y: anchor.y - 2.3, width: 4.6, height: 4.6 });
    return best.rect;
  }

  // The level's price, in the gutter on the right at the line's own height: the line ends, its price begins, and nothing
  // is printed over a candle. A label that would sit on a neighbour steps a text line away and keeps a hairline at the
  // line's own price, so a nudged price still says which line it belongs to.
  function lineLabel({ y, text, colour, size = 9 }) {
    if (!gutterRight) {
      noteDrop(`the line label "${text}" has no gutter to stand in`);
      return null;
    }
    const boxWidth = 3 + String(text).length * size * 0.62;
    const boxHeight = size + 3;
    const left = plotRight + 5;
    if (left + boxWidth > width - 1) {
      noteDrop(`the line label "${text}" is wider than the gutter`);
      return null;
    }
    const home = panelOfY(Math.min(Math.max(y, geom[0].top), geom[geom.length - 1].bottom));
    const steps = [0];
    for (let hop = 1; hop <= 8; hop += 1) steps.push(hop * (boxHeight + 1), -hop * (boxHeight + 1));
    for (const hop of steps) {
      const centre = y + hop;
      const rect = { x: left, y: centre - boxHeight / 2, width: boxWidth, height: boxHeight };
      if (home && (rect.y < home.top - 2 || rect.y + rect.height > home.bottom + 2)) continue;
      if (!freeBox(rect)) continue;
      const tick = { from: { x: plotRight, y }, to: { x: left - 1, y } };
      if (labels.some(entry => segmentCrossesBox(tick.from, tick.to, entry.rect))) continue;
      const index = labels.length;
      labels.push({ index, kind: "line", rect, band: "right", row: hop === 0 ? 0 : 1, panel: home ? home.index : geom[0].index, text, colour, size, masked: false });
      svgLine(tick.from.x, tick.from.y, tick.to.x, tick.to.y, colour, 0.8, "", ` data-tick="${index}"`);
      return rect;
    }
    noteDrop(`the line label "${text}" found no room in the gutter`);
    return null;
  }

  // A label that has to sit inside the plot - the R of a later re-entry, or the small multiple beside a risk guide,
  // which stays one small mark - is placed against the boxes already reserved, and only where it touches nothing. Its
  // `kind` travels in the markup so an audit and a test can tell a guide's label from an event's; `quiet` is for the
  // guide labels, whose line is drawn whether or not there was room for the word beside it. `leadersMayPass` is for
  // those same multiples: one stands on its own line and a leader may run behind it, because the label is painted last
  // on its own white ground and `paint` marks it masked - the approved look. An event label is never allowed that, so
  // the default refuses a slot a leader runs through.
  function inlineLabel({ anchor, text, colour, size = 9, candidates = [], reservedBoxes = [], kind = "inline", quiet = false, leadersMayPass = false }) {
    const boxWidth = 3 + String(text).length * size * 0.62;
    const boxHeight = size + 3;
    for (const candidate of candidates) {
      const anchorSide = candidate.anchor || "middle";
      const left = anchorSide === "end" ? candidate.x - boxWidth : anchorSide === "start" ? candidate.x : candidate.x - boxWidth / 2;
      const rect = { x: left, y: candidate.y - size, width: boxWidth, height: boxHeight };
      if (rect.x < plotLeft + 1 || rect.x + rect.width > plotRight - 1) continue;
      const home = panelOfY(candidate.y);
      if (!home || rect.y < home.top + 1 || rect.y + rect.height > home.bottom - 1) continue;
      if (reservedBoxes.some(box => boxesClash(rect, box))) continue;
      if (clashAny(rect)) continue;
      // A leader already drawn is a line this label may not be printed across: the leader belongs to another label, and
      // a letter sitting on one reads as part of that other callout.
      if (!leadersMayPass && leaders.some(lead => segmentCrossesBox(lead.from, lead.to, rect))) continue;
      const index = labels.length;
      labels.push({ index, kind, rect, band: "plot", row: 0, panel: home.index, text, colour, size, masked: false, x: candidate.x, y: candidate.y, anchorSide });
      return rect;
    }
    if (!quiet) noteDrop(`the label "${text}" found no room inside the plot`);
    return null;
  }

  // Every label is painted here, after every mark, leader and line: each stands on its own white ground, so one callout's
  // hairline is masked where it passes behind another callout's number rather than printed across it.
  function paint() {
    // A leader that reaches its own event may pass behind a label that is not a callout's - a guide's small multiple,
    // a re-entry's RP or RT - and every label here stands on its own white ground, so the line is interrupted rather
    // than printed across the number. Those are marked as masked here, once every leader is known; a leader that runs
    // through another *callout* is still a failure, because two event labels read as one.
    // The decision is made on the numbers the markup prints, not on the frame's full-precision ones: the audit reads
    // each box and leader back from `data-box` and the line's own attributes, both rounded to a tenth of a pixel, and a
    // hairline that grazes an edge at one precision must not read as crossing at the other.
    const auditOf = value => Math.round(value * 10) / 10;
    for (const entry of labels) {
      if (entry.kind === "callout" || entry.masked) continue;
      const box = {
        x: auditOf(entry.rect.x),
        y: auditOf(entry.rect.y),
        width: auditOf(entry.rect.width),
        height: auditOf(entry.rect.height)
      };
      const crossing = leaders.filter(lead => segmentCrossesBox(
        { x: auditOf(lead.from.x), y: auditOf(lead.from.y) },
        { x: auditOf(lead.to.x), y: auditOf(lead.to.y) },
        box,
        1
      ));
      if (crossing.length) entry.masked = true;
    }
    for (const entry of labels) {
      const { rect } = entry;
      // `data-kind` is the label's own kind, stated in the markup so the audit can hold each one to the rule that kind
      // is drawn by: a callout stands above or below its event, a line's price stands in the gutter, and the R is the one
      // label allowed inside the candles. Without it an audit can only guess from a band name, and a renderer that put an
      // event label in the right-hand stack would be indistinguishable from one that put a price there.
      const data = ` data-i="${entry.index}" data-kind="${entry.kind}" data-band="${entry.band}" data-row="${entry.row}" data-box="${rect.x.toFixed(1)},${rect.y.toFixed(1)},${rect.width.toFixed(1)},${rect.height.toFixed(1)}" data-panel="${entry.panel}"${entry.masked ? " data-masked=\"1\"" : ""}`;
      if (entry.kind === "inline") {
        svgRect(rect.x - 0.5, rect.y, rect.width + 1, rect.height, "#ffffff");
        svgText(entry.x, entry.y, entry.text, entry.colour, entry.size, entry.anchorSide, data);
        continue;
      }
      if (entry.badge) {
        svgCircle(rect.x + rect.width / 2, rect.y + rect.height / 2, { r: 7.5, stroke: entry.colour, dash: entry.ghost ? "2 2" : "" });
        svgText(rect.x + rect.width / 2, rect.y + rect.height / 2 + 3.5, entry.text, entry.colour, 10.5, "middle", data);
        continue;
      }
      svgRect(rect.x - 1, rect.y, rect.width + 2, rect.height, "#ffffff");
      svgText(rect.x + rect.width / 2, rect.y + rect.height / 2 + entry.size * 0.35, entry.text, entry.colour, entry.size, "middle", data);
    }
  }


  return {
    width,
    height,
    parts,
    geom,
    ticks,
    range,
    rows,
    axisWidth,
    plotLeft,
    plotRight,
    labels,
    problems,
    indexAt,
    indexOfInstant,
    panelOfIndex,
    panelOfY,
    line: svgLine,
    text: svgText,
    circle: svgCircle,
    rect: svgRect,
    // A label whose place in the queue matters less than the numbers on the chart is deferred: the frame collects it and
    // prints it at the end, so the numbered badges and the fill and exit are placed first and everything else flows
    // around them. A line's own price is deferred the same way, into the gutter.
    defer: spec => {
      pending.push({ callout: spec });
      return pending.length;
    },
    flush: () => {
      pending.splice(0).forEach(spec => (spec.line ? lineLabel(spec.line) : callout(spec.callout)));
      // The guide multiples go last of all, after every callout and every deferred stop label is on the chart: placed
      // against that finished ledger, a number cannot be printed over a dot, a triangle, a badge or another label,
      // however crowded the pane. A leader may pass behind one - the multiple belongs on its own line, at the span's
      // left edge - and `paint` marks it masked, which is the approved look and what the audit reads.
      for (const spec of guideQueue.splice(0)) {
        const box = inlineLabel({ ...spec, kind: "guide", quiet: true, leadersMayPass: true });
        guidePlaced.push({ r: spec.r, text: spec.text, box, labelled: Boolean(box) });
      }
    },
    callout,
    lineLabel,
    inlineLabel,
    // A guide's multiple, queued for `flush`: the caller says where the number may stand (every candidate on its own
    // line, inside the beige span it is drawn across), and the frame says whether one was free.
    guideLabel: spec => {
      guideQueue.push(spec);
      return guideQueue.length;
    },
    // What became of each queued multiple, in the order they were queued: the chart's own JSON and markup state how many
    // of its drawn guides carried their number, and a test reads the same list.
    guidePlacements: () => guidePlaced.slice(),
    paint,
    reserve: box => {
      reserved.push(box);
      return box;
    },
    // The candles, at their own open, high, low and close: every bar, never a sample of them.
    candles: () => {
      for (const panel of geom) {
        for (let index = panel.start; index < panel.end; index += 1) {
          const bar = bars[index];
          if (!bar) continue;
          const open = Number(bar.open);
          const close = Number(bar.close);
          const up = close >= open;
          const shade = up ? INK.green : INK.red;
          const x = panel.xBar(index);
          const bodyWidth = Math.max(1, panel.width * 0.6);
          svgLine(x, panel.yOf(bar.high), x, panel.yOf(bar.low), shade, 1.2);
          const top = panel.yOf(Math.max(open, close));
          const bottom = panel.yOf(Math.min(open, close));
          parts.push(`<rect x="${(x - bodyWidth / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${bodyWidth.toFixed(1)}" height="${Math.max(1, bottom - top).toFixed(1)}" fill="${up ? "#ffffff" : shade}" stroke="${shade}" stroke-width="1.2"/>`);
        }
      }
    },
    // A horizontal price line across every pane it crosses. Its price is printed once, in the gutter beside the first
    // pane the line reaches, because the same price named twice on one chart is a label spent for nothing - and it is
    // deferred, so the numbered badges are placed before it.
    priceLine: ({ price, colour, dash = "", thickness = 1.2, label = null, size = 9 }) => {
      let labelled = false;
      for (const panel of geom) {
        const y = panel.yOf(price);
        if (y < panel.top - 1 || y > panel.bottom + 1) continue;
        svgLine(plotLeft, y, plotRight, y, colour, thickness, dash);
        if (label && !labelled) {
          labelled = true;
          pending.push({ line: { y, text: label, colour, size } });
        }
      }
    },
    // The time axis of each pane, labelled inward where a label would otherwise be clipped by the box, and spaced by the
    // room a label needs rather than by a fixed count - a narrow pane cannot carry six stamps across it.
    timeAxis: () => {
      for (const panel of geom) {
        const span = Math.max(1, panel.end - panel.start);
        let every = Math.max(1, Math.ceil(42 / Math.max(1, panel.width)));
        if (span / every < 3) every = Math.max(1, Math.floor(span / 3));
        for (let index = panel.start; index < panel.end; index += 1) {
          if ((index - panel.start) % every !== 0) continue;
          const x = panel.xBar(index);
          const anchorSide = x + 20 > width ? "end" : x - 20 < 0 ? "start" : "middle";
          svgText(x, panel.bottom + 11, hhmm(bars[index] && bars[index].time_utc), INK.faint, 9.5, anchorSide);
        }
      }
    }
  };
}


// What the audit reads back from a finished figure: every label's own box, the row it stands in, and the plot it must
// stay out of. A page's charts are markup, so this is the check that measures what a reader sees - and it runs over
// every chart the tests and the layout scans build, the two detail windows included.
//
// The rules are the ones the drawing keeps: a label never stands in the candles, never stands on another label, and no
// leader runs through a label that is not its own. A callout's leader is vertical by construction, so a leader that
// crosses into another label's box is the one failure a reader would see as two callouts reading as one.
function chartAudit(svg) {
  const problems = [];
  // A label the chart could not place is a label a reader does not see: it is counted here rather than dropped in
  // silence, so a crowded page cannot pass a scan by printing less.
  const dropped = Number((svg.match(/data-dropped="(\d+)"/) || [])[1] || 0);
  if (dropped > 0) problems.push(`${dropped} label${dropped === 1 ? "" : "s"} had no room above or below its event and ${dropped === 1 ? "was" : "were"} not printed`);
  const plots = [...svg.matchAll(/<rect x="(-?[\d.]+)" y="(-?[\d.]+)" width="([\d.]+)" height="([\d.]+)" fill="none" data-plot="(\d+)"/g)]
    .map(match => ({ x: Number(match[1]), y: Number(match[2]), width: Number(match[3]), height: Number(match[4]), panel: Number(match[5]) }));
  const labels = [...svg.matchAll(/<text x="(-?[\d.]+)" y="(-?[\d.]+)" text-anchor="\w+" font-family="[^"]*" font-size="([\d.]+)" fill="[^"]*" data-i="(\d+)"(?: data-kind="(\w+)")? data-band="(\w+)" data-row="(\d+)" data-box="(-?[\d.]+),(-?[\d.]+),([\d.]+),([\d.]+)" data-panel="(\d+)"( data-masked="1")?>([^<]*)<\/text>/g)]
    .map(match => ({
      index: Number(match[4]),
      // The kind a renderer states for its own label, or null for markup drawn before the kind was stated: a null kind is
      // itself a finding below, because a renderer that cannot say what a label is cannot be held to where it may stand.
      kind: match[5] || null,
      band: match[6],
      row: Number(match[7]),
      masked: Boolean(match[13]),
      panel: Number(match[12]),
      text: match[14],
      rect: { x: Number(match[8]), y: Number(match[9]), width: Number(match[10]), height: Number(match[11]) }
    }));
  const circles = [...svg.matchAll(/<circle cx="(-?[\d.]+)" cy="(-?[\d.]+)" r="([\d.]+)"/g)]
    .map(match => ({ x: Number(match[1]), y: Number(match[2]), r: Number(match[3]) }));
  const triangles = [...svg.matchAll(/<path d="M (-?[\d.]+) (-?[\d.]+) l 6 (-?\d+) l -12 0 z"/g)]
    .map(match => {
      const tip = Number(match[2]);
      const base = tip + Number(match[3]);
      return { x: Number(match[1]) - 6, y: Math.min(tip, base), width: 12, height: 10 };
    });
  // A leader, whatever width it was drawn at: the `data-kind` says what it is, and `data-for` says whose it is. Widened
  // past the hairline's own 0.8 so a renderer that draws its leader at another width is still read - an elbow is an elbow
  // at any weight, and the sideways leader is exactly what this has to catch.
  const leads = [...svg.matchAll(/<line x1="(-?[\d.]+)" y1="(-?[\d.]+)" x2="(-?[\d.]+)" y2="(-?[\d.]+)" stroke="[^"]*" stroke-width="[\d.]+"[^>]*data-for="(\d+)"/g)]
    .map(match => ({ from: { x: Number(match[1]), y: Number(match[2]) }, to: { x: Number(match[3]), y: Number(match[4]) }, label: Number(match[5]) }));
  const inside = (rect, box) => rect.x >= box.x - 0.5 && rect.y >= box.y - 0.5 &&
    rect.x + rect.width <= box.x + box.width + 0.5 && rect.y + rect.height <= box.y + box.height + 0.5;
  // The approved rule, read back out of the markup: an event's label stands above or below its own point, reached by a
  // thin vertical leader at the event's own x, and never in a stack at the side. Each test below is a failure that has
  // actually shipped - the 8 December review put every event label in the right-hand gutter and ran a two-segment elbow
  // from it to the point - so they are stated here as rules rather than left to the drawing to keep by construction.
  for (const label of labels) {
    if (label.kind === "callout" && label.band !== "above" && label.band !== "below") {
      const where = label.band === "right" || label.band === "left" ? `the ${label.band}-hand stack` : `the ${label.band}`;
      problems.push(`"${label.text}" is an event label standing in ${where} instead of above or below its event`);
    }
    // No kind stated at all: older markup, and an event word in a side band is the side stack whatever the band is called.
    // A price in the gutter carries no letters, so this cannot mistake a price label for an event one.
    if (!label.kind && (label.band === "right" || label.band === "left") && /[A-Za-z]/.test(label.text)) {
      problems.push(`"${label.text}" is an event label standing in the ${label.band}-hand stack instead of above or below its event`);
    }
    if (!label.kind && label.band === "plot" && /[A-Za-z]/.test(label.text) && label.text !== "R") {
      problems.push(`"${label.text}" is an event label printed inside the candles`);
    }
  }
  // A leader is the line from a label to its own point: vertical, and landing on the box of the label it names. A leader
  // that runs sideways is the elbow of the side-stack fallback; one that lands elsewhere is a line a reader has to follow
  // to the wrong number. The stepped stop path and the horizontal price and grid lines carry no `data-for`, so neither is
  // read as a leader and neither can be failed here.
  for (const lead of leads) {
    if (Math.abs(lead.from.x - lead.to.x) > 0.6) {
      problems.push(`a label's leader runs sideways from ${lead.from.x.toFixed(0)},${lead.from.y.toFixed(0)} to ${lead.to.x.toFixed(0)},${lead.to.y.toFixed(0)} instead of straight down to its event`);
      continue;
    }
    const own = labels.find(label => label.index === lead.label) || null;
    if (!own) {
      problems.push(`a leader at x ${lead.from.x.toFixed(0)} names label ${lead.label}, which the chart does not draw`);
      continue;
    }
    // The leader stands at the event's own x, and the label may have been nudged along its row - no further than its own
    // box, which is what the drawing guarantees. So the leader has to land inside the box of the label it names, and on
    // that box's nearer edge: a line that starts beside the box is a label reached from the side.
    const touchesOwnBox = lead.from.x >= own.rect.x - 1.2 && lead.from.x <= own.rect.x + own.rect.width + 1.2 &&
      (Math.abs(lead.from.y - own.rect.y) <= 1.5 || Math.abs(lead.from.y - (own.rect.y + own.rect.height)) <= 1.5);
    if (!touchesOwnBox) {
      problems.push(`a leader at x ${lead.from.x.toFixed(0)} does not land on "${own.text}", whose box is ${own.rect.x.toFixed(0)}-${(own.rect.x + own.rect.width).toFixed(0)}: a label reached from the side is the side stack`);
    }
  }
  for (const label of labels) {
    const home = plots.find(plot => plot.panel === label.panel) || null;
    if (label.band === "plot") {
      if (home && !inside(label.rect, home)) problems.push(`"${label.text}" is printed outside the plot it belongs to`);
      for (const circle of circles) {
        if (boxesClash(label.rect, { x: circle.x - circle.r, y: circle.y - circle.r, width: circle.r * 2, height: circle.r * 2 })) {
          problems.push(`"${label.text}" is printed over a mark at ${circle.x.toFixed(0)},${circle.y.toFixed(0)}`);
        }
      }
      for (const triangle of triangles) {
        if (boxesClash(label.rect, triangle)) problems.push(`"${label.text}" is printed over a triangle`);
      }
    } else {
      // A callout stands above or below its pane, in a row of its own; a line's price stands in the gutter beside it.
      for (const plot of plots) {
        if (boxesClash(label.rect, plot)) problems.push(`"${label.text}" stands in the candles of pane ${plot.panel + 1}`);
      }
      if (label.rect.x < -0.5 || label.rect.x + label.rect.width > Number((svg.match(/viewBox="0 0 ([\d.]+)/) || [])[1] || 1e6) + 0.5) {
        problems.push(`"${label.text}" runs outside the chart's own box`);
      }
    }
    for (const other of labels) {
      if (other.index === label.index) continue;
      if (boxesClash(label.rect, other.rect)) problems.push(`"${label.text}" is printed over "${other.text}"`);
    }
    for (const lead of leads) {
      if (lead.label === label.index) continue;
      // A label painted over a leader it does not own is masked, not mangled: the label stands on its own white ground, so
      // the reader sees the line stop at the number and start again below it. That is stated once, in the count below.
      if (label.masked) continue;
      if (segmentCrossesBox(lead.from, lead.to, label.rect, 1)) problems.push(`a leader runs through "${label.text}"`);
    }
  }
  return problems;
}

// Every chart a finished document carries, audited as one answer. This is the check the build runs before it prints or
// sends anything: the per-chart audit above says what is wrong with one figure, and this says whether the document the
// reader is about to receive holds a figure that breaks the rule. It reads the HTML the PDF is printed from, so it
// measures exactly the markup that becomes the page - not a fixture, and not a chart re-drawn by the test suite.
//
// The two detail windows and every crowded multi-pane chart are included by construction: the scan is over every `<svg>`
// in the document, so a renderer that corrected its main chart and left a fallback in a detail window is caught here.
function auditAnnotations(html) {
  if (process.env.TRADE_REVIEW_CHART_DUMP) {
    // A finished document, written out before the gate reads it: a chart that fails the audit can then be inspected as
    // the markup the reader would have received. Off unless the variable is set, and it writes one file.
    try { fs.writeFileSync(process.env.TRADE_REVIEW_CHART_DUMP, String(html), "utf8"); } catch (error) { /* a dump is a courtesy */ }
  }
  const charts = [...String(html).matchAll(/<svg[\s\S]*?<\/svg>/g)].map(match => match[0]);
  const problems = [];
  charts.forEach((svg, index) => {
    // Each finding names the figure by the order it appears in the document - a page's chart first, then the two windows
    // under it - so a failure in the log can be found on the page it came from.
    for (const problem of chartAudit(svg)) problems.push({ chart: index + 1, problem });
  });
  return {
    charts: charts.length,
    ok: problems.length === 0,
    problems
  };
}

// The self-test the suite uses to prove the gate is wired into the build rather than merely exported from it: one event
// label in the right-hand stack, with an elbow, drawn into the first chart of the document the run is about to print. It
// is read only when `TRADE_REVIEW_SELFTEST_SIDE_STACK=1`, and it cannot weaken a run - the one thing it can do is make
// one fail, which is exactly what a gate that is really in the path must do.
function injectSideStackFault(html) {
  const fault = '<text x="572.0" y="50.2" text-anchor="start" font-family="Georgia, serif" font-size="9" fill="#0f1b35"' +
    ' data-i="97" data-kind="callout" data-band="right" data-row="0" data-box="572.0,41.1,71.0,12.0" data-panel="0">fill 1.08517</text>';
  const at = String(html).indexOf("</svg>");
  return at < 0 ? String(html) : `${String(html).slice(0, at)}${fault}${String(html).slice(at)}`;
}

// The fills after this trade's exit that the account's own record holds inside this chart and no placement row explains.
// One sentence, printed under the key only where such a fill exists: "no R" and "no re-entry" are different findings, and
// this is the line that keeps a chart's silence from being read as the second when it is the first.
function chartUnmarked(caseDoc) {
  const fills = Array.isArray(caseDoc.reentries_unmarked) ? caseDoc.reentries_unmarked : [];
  if (!fills.length) return null;
  const describe = fill => {
    // A null price is "no price on the record", and `Number(null)` is 0: the guard has to name the null, or the page would
    // state a fill at 0.00 that the record never carried.
    const price = fill.price === null || fill.price === undefined || fill.price === "" ? NaN : Number(fill.price);
    const at = Number.isFinite(price) ? ` at ${fmt(price, caseDoc.trade.digits ?? 2)}` : "";
    return `a fill at ${stamp(fill.filled_utc)} on ticket ${fill.ticket}${at}`;
  };
  if (fills.length === 1) {
    const [fill] = fills;
    const why = fill.reason ? `: ${fill.reason}` : "";
    return `One later fill inside this chart carries no R - ${describe(fill)} - and it is not marked${why}. A fill is not a re-entry, so nothing is drawn; the chart's silence on it is this sentence, not an absence.`;
  }
  // More than one: each fill carries its own reason in brackets, because a reason such as "does not mark it a re-entry" is
  // said of one row and one fill. A sentence that gathered those reasons behind "they are not marked" would attribute to
  // every fill the finding that only one of them carries.
  const described = fills.map(fill => `${describe(fill)}${fill.reason ? ` (${fill.reason})` : ""}`);
  return `${fills.length} later fills inside this chart carry no R - ${described.join(", ")} - and none of them is marked: a fill is not a re-entry, so nothing is drawn; the chart's silence on them is this sentence, not an absence.`;
}


// The chart's own key, in one short line under it: what each mark and each line style is. Kept out of the plot, so no key
// has to stand on a candle either, and it is the one place the triangles and the R are named.
function chartLegend(caseDoc, chart = null) {
  // A page names only the marks its chart draws. A position the cutoff caught has no exit bar inside its window, so no
  // exit triangle is drawn: the key names the circle as the last observation and says in the same line that there was no
  // exit, so the circle cannot be read as one. The exit is named only where an exit price is on the record.
  const open = caseDoc.status === "open";
  const exitPrice = caseDoc.trade ? caseDoc.trade.exit_price : null;
  const exitDrawn = !open && exitPrice !== null && exitPrice !== undefined && Number.isFinite(Number(exitPrice));
  const marks = ["\u25b2 fill"];
  if (exitDrawn) marks.push("\u25bc exit");
  if (open) marks.push("\u25cf last observation (no exit: still open at the cutoff)");
  const reentries = Array.isArray(caseDoc.reentries) ? caseDoc.reentries : [];
  if (reentries.length) {
    // The two words are named only where the chart can draw them: RT is the fill the lane's record holds, and RP is
    // the accepted placement row that names the order ticket it came from. Nothing here claims the other.
    const placements = reentries.filter(entry => entry.accepted !== false && Number.isFinite(Number(entry.placement_price)) && Number.isFinite(Date.parse(entry.placement_utc || "")));
    if (placements.length) marks.push("\u25a1 RP = re-entry placed (accepted order)");
    marks.push("\u25cb RT = re-entry filled");
  }
  const entries = ["solid thin = main L2L line"];
  if (caseDoc.levels && caseDoc.levels.grid === "half") entries.push("dashed thin = halfway (0.5 L2L) line");
  entries.push("heavier = the line this trade was triggered on");
  entries.push("red dashed step: the stop it actually held");
  // The guides, named by the ladder's own numbers so the key cannot drift from the chart: the lane's target multiple,
  // its stop floor and the multiple its trail starts from.
  const guides = caseDoc.risk_guides && caseDoc.risk_guides.available === true ? caseDoc.risk_guides : null;
  if (guides) {
    const target = guides.rules && guides.rules.target_r !== null ? guides.rules.target_r : 5;
    const floor = guides.rules && guides.rules.breakeven_r !== null ? guides.rules.breakeven_r : 2;
    const trail = guides.rules && guides.rules.trail_from_r !== null ? guides.rules.trail_from_r : 3;
    // What the figure actually drew, read back from its own markup: a guide further from the trade than the window's
    // candles reach is left off the chart, and a key that named it anyway would be naming a line the reader cannot see.
    const drawn = chart ? Number((chart.match(/data-guides="(\d+)"/) || [])[1]) : null;
    const offScale = chart ? Number((chart.match(/data-guides-off-scale="(\d+)"/) || [])[1]) : null;
    const partial = Number.isFinite(drawn) && Number.isFinite(offScale) && offScale > 0
      ? ` (${drawn} of ${drawn + offScale} drawn: ${offScale === 1 ? "one sits" : `${offScale} sit`} outside this window's price range)`
      : "";
    entries.push(`faint grey: original-risk guides 1R\u2013${target}R${floor === trail ? `, ${floor}R = the stop's floor and its trail` : `, ${floor}R = the stop's floor, ${trail}R = its trail`}${partial}`);
  }
  // The numbers are the setup's own three closes and nothing else. The order and the fill have their own marks and their
  // own words down the page, and a reader who took "1" for an order or a fill would be reading a different trade.
  const events = "1 held \u00b7 2 left \u00b7 3 reclaimed = the setup's three closes, never the order and never the fill";
  return `${events} \u00b7 ${marks.join(" \u00b7 ")} \u00b7 ${entries.join(" \u00b7 ")}`;
}


// The trade's own chart.
function chartSvg(caseDoc) {
  const { bars, window: win, trade, level, sequence } = caseDoc;
  const stops = caseDoc.stops && Array.isArray(caseDoc.stops.segments) ? caseDoc.stops : { segments: [] };
  const grid = caseDoc.levels || {};
  const reentries = Array.isArray(caseDoc.reentries) ? caseDoc.reentries : [];
  const digits = Number.isFinite(Number(trade.digits)) ? Number(trade.digits) : 2;
  if (!bars.length) {
    // The empty chart is the same box as a drawn one, so a page with no candles lays out exactly like a page with them.
    return `<svg viewBox="0 0 ${CHART_WIDTH} ${CHART_HEIGHT}" width="${CHART_WIDTH}" height="${CHART_HEIGHT}"><rect width="${CHART_WIDTH}" height="${CHART_HEIGHT}" fill="#ffffff"/><text x="56" y="120" font-family="Georgia, serif" font-size="18" fill="${INK.muted}">No M5 candle was published for this window, so there is nothing to draw.</text></svg>`;
  }
  const stated = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
  // A mark that was never stated has to be dropped before Number() sees it: Number(null) is 0, and a zero mark drags
  // the axis to 0 and squashes the candles into a flat line. A trade closed after the cutoff states no exit price
  // inside this window, so it carries null and is left out of the scale entirely.
  const marks = [trade.entry_price, trade.initial_stop, trade.exit_price, level.price];
  for (const segment of stops.segments) marks.push(segment.price);
  for (const entry of reentries) marks.push(entry.price);
  const candleHigh = bars.reduce((most, bar) => Math.max(most, Number(bar.high)), -Infinity);
  const candleLow = bars.reduce((least, bar) => Math.min(least, Number(bar.low)), Infinity);
  const candleSpan = (candleHigh - candleLow) || 1;
  // The original-risk guides this chart can place without moving its own scale. A multiple further out than the
  // candles' own reach by more than six tenths of their span is left off, exactly as a distant target is, because a
  // chart scaled to a 5R guide eighty points away draws the trade as a flat line. What is left off is counted, not
  // silently dropped, and the JSON carries the whole ladder either way.
  const guidesDoc = caseDoc.risk_guides && caseDoc.risk_guides.available === true ? caseDoc.risk_guides : null;
  const guideReach = candleSpan * 0.6;
  const guidesDrawn = (guidesDoc && Array.isArray(guidesDoc.guides) ? guidesDoc.guides : []).filter(guide =>
    Number.isFinite(Number(guide.price)) &&
    Number(guide.price) <= candleHigh + guideReach &&
    Number(guide.price) >= candleLow - guideReach);
  const guidesOffScale = (guidesDoc && Array.isArray(guidesDoc.guides) ? guidesDoc.guides.length : 0) - guidesDrawn.length;
  for (const guide of guidesDrawn) marks.push(Number(guide.price));
  // The target is often a whole ladder step away: it is drawn only when it sits within six tenths of the window's
  // height of the candles, because a chart scaled to a target 80 points away leaves the candles a flat line.
  const targetDrawn = stated(trade.target) && Number(trade.target) <= candleHigh + candleSpan * 0.6 && Number(trade.target) >= candleLow - candleSpan * 0.6;
  if (targetDrawn) marks.push(Number(trade.target));
  const range = priceRange(bars, marks);
  const panels = chartPanels(bars.length);
  const frame = chartFrame({
    width: CHART_WIDTH,
    height: CHART_HEIGHT,
    bars,
    digits,
    range,
    panels,
    // A single pane has room for three rows above and three below; a long trade split across two panes keeps two rows
    // each, because the panes are shorter and the callouts on such a chart are few. Either way the rows are reserved
    // before a candle is drawn: a crowded corner costs white space, never type size.
    rows: panels.length > 1 ? { above: 2, below: 2 } : { above: 3, below: 3 },
    gutterRight: LINE_GUTTER
  });
  const { geom } = frame;
  const fillMs = Date.parse(trade.opened_utc);
  const exitMs = Date.parse(trade.closed_utc);
  const isOpen = caseDoc.status === "open";
  const fillIndex = frame.indexOfInstant(fillMs);
  const exitIndex = frame.indexOfInstant(exitMs);
  const carried = stated(trade.current_price) ? Number(trade.current_price) : Number.NaN;

  // The trade itself, shaded from the fill bar to the exit bar - or to the last candle for a position the cutoff caught.
  const closedAfterCutoff = caseDoc.coverage && caseDoc.coverage.closed_after_cutoff === true;
  const shadeTo = exitIndex !== -1 ? exitIndex : isOpen || closedAfterCutoff ? bars.length - 1 : -1;
  // The span each pane shades, kept so the risk guides can be clipped to the same beige area they belong to.
  const shadeSpans = [];
  if (fillIndex !== -1 && shadeTo >= fillIndex) {
    for (const panel of geom) {
      const from = Math.max(fillIndex, panel.start);
      const to = Math.min(shadeTo, panel.end - 1);
      if (to < from) continue;
      const x1 = panel.xBar(from) - panel.width / 2;
      const x2 = panel.xBar(to) + panel.width / 2;
      frame.rect(x1, panel.top, x2 - x1, panel.bottom - panel.top, INK.gold, 0.08);
      shadeSpans.push({ panel, x1, x2 });
    }
  }

  // The original-risk guides, inside the beige area and only there: a faint grey run from the fill's own bar to the
  // bar the trade ended on, with a small multiple at its left edge. They are drawn before the candles so a candle
  // body stays readable where one crosses a guide, and they carry no label anywhere else - the numbers that matter on
  // this chart are in the gutter, and these are a background scale rather than a price.
  //
  // A lane's own stop triggers are drawn one shade firmer and dashed differently, because they are not an arbitrary
  // multiple: they are where that lane's record says its stop moves, and the key under the chart says so.
  // The points a guide's small multiple has to step around. The fill and exit triangles, the three leg badges and each
  // re-entry mark stand in the same part of the pane the guide's number does, and a number printed over one of them is
  // exactly the fault the chart audit exists to catch - so the boxes are gathered here, before the labels are placed.
  const markBoxes = [];
  const pushBox = (index, price, box) => {
    if (index === -1 || !stated(price)) return;
    const panel = frame.panelOfIndex(index);
    if (!panel) return;
    const x = panel.xBar(index);
    const y = panel.yOf(Number(price));
    markBoxes.push({ x: x + box.x, y: y + box.y, width: box.width, height: box.height });
  };
  pushBox(fillIndex, trade.entry_price, { x: -6, y: -13, width: 12, height: 14 });
  if (!isOpen) pushBox(exitIndex, trade.exit_price, { x: -6, y: -1, width: 12, height: 14 });
  for (const leg of [sequence.held, sequence.excursion, sequence.reclaim]) {
    if (!leg) continue;
    const at = bars.findIndex(row => row.time_utc === leg.time_utc);
    if (at !== -1) pushBox(at, Number(leg.close), { x: -7.5, y: -7.5, width: 15, height: 15 });
  }
  for (const entry of reentries) {
    if (!stated(entry.price)) continue;
    const at = frame.indexOfInstant(Date.parse(entry.filled_utc));
    pushBox(at, Number(entry.price), { x: -4.5, y: -4.5, width: 9, height: 9 });
    if (entry.accepted === false || !stated(entry.placement_price)) continue;
    const placedAt = frame.indexOfInstant(Date.parse(entry.placement_utc || ""));
    pushBox(placedAt, Number(entry.placement_price), { x: -4, y: -4, width: 8, height: 8 });
  }

  for (const guide of guidesDrawn) {
    const trigger = guide.kind === "breakeven" || guide.kind === "trail";
    const colour = trigger ? INK.guideTrigger : INK.guide;
    const dash = trigger ? "3 2" : "1 3";
    // Every pane this line is drawn in, drawn now: its multiple is queued, not placed, because the marks it must not
    // cover are drawn after the guides. The 2026-12-10 review failed its audit on exactly that order - chart 94 carried
    // "1R" over the dot at 376,278, a stop's own callout dot eight pixels above the guide, which did not exist yet when
    // the number was placed.
    const spots = [];
    for (const span of shadeSpans) {
      const y = span.panel.yOf(Number(guide.price));
      if (y < span.panel.top + 1 || y > span.panel.bottom - 1) continue;
      frame.line(span.x1 + 0.5, y, span.x2, y, colour, trigger ? 1 : 0.9, dash, ` data-kind="guide" data-r="${guide.r}" data-trigger="${trigger ? "1" : "0"}"`);
      spots.push({ left: span.x1, right: span.x2, y });
    }
    if (!spots.length) continue;
    // The multiple stands at the left edge of the beige area, above its own line, and only where it touches nothing: the
    // line is drawn either way, and the JSON says whether the word found room. Every candidate is on the guide's own
    // line - a number that stepped up or down away from it would read as the label of the line it moved towards. Inside
    // the span the line is drawn across first, from either end; then the same line read from below, which still belongs
    // to this line alone; and, because a trade that lasted a candle or two shades a span narrower than the word itself,
    // the multiple may hang past either end of its line on the line's own row rather than be dropped. A line is drawn
    // whether or not the word beside it found room, and the number that names it is information, not decoration.
    const width = 3 + String(guide.label).length * 7.5 * 0.62;
    const candidates = [];
    for (const below of [false, true]) {
      for (const spot of spots) {
        const row = below ? spot.y + 9.5 : spot.y - 2;
        for (let x = spot.left + 2; x + width <= spot.right + 1; x += 8) candidates.push({ x, y: row, anchor: "start" });
        for (let x = spot.right; x - width >= spot.left - 1; x -= 8) candidates.push({ x, y: row, anchor: "end" });
      }
    }
    for (const below of [false, true]) {
      for (const spot of spots) {
        const row = below ? spot.y + 9.5 : spot.y - 2;
        for (let step = 2; step <= 96; step += 8) {
          candidates.push({ x: spot.left + step, y: row, anchor: "start" });
          candidates.push({ x: spot.right - step, y: row, anchor: "end" });
        }
      }
    }
    frame.guideLabel({ r: guide.r, text: guide.label, colour: INK.faint, size: 7.5, candidates, reservedBoxes: markBoxes });
  }

  // The grid the trade was read against, drawn but not labelled line by line: the trade's own line carries the one
  // label, because a price on every rung is the clutter this redesign was asked to remove. A halfway line is dashed
  // and a marked line is solid, and the key under the chart says which is which.
  const triggerPrice = level.price === null || level.price === undefined ? null : Number(level.price);
  const drawGrid = (prices, dash, width) => {
    for (const value of Array.isArray(prices) ? prices : []) {
      if (!stated(value)) continue;
      if (triggerPrice !== null && Math.abs(Number(value) - triggerPrice) < 1e-9) continue;
      frame.priceLine({ price: Number(value), colour: INK.gold, dash, thickness: width });
    }
  };
  drawGrid(grid.marked, "", 1);
  drawGrid(grid.halfway, "4 3", 1);

  frame.candles();


  // The stop's own path: one horizontal run per level it held, joined by a riser at each accepted amendment. Its style
  // is its own - red, dashed, heavier than any placed price - so a reader never mistakes it for a level, a target or a
  // candle. It is never moved to make room for a label: the label moves instead, above or below the pane. Only rows the
  // lane's own record says the stop was moved to are drawn; a refused or planned request is not a stop.
  for (const panel of geom) {
    stops.segments.forEach((segment, index) => {
      const startX = Math.max(frame.plotLeft, panel.xTime(Date.parse(segment.from_utc)));
      const endX = Math.min(frame.plotRight, panel.xTime(Date.parse(segment.to_utc)));
      if (!(endX > startX)) return;
      const y = panel.yOf(segment.price);
      if (y < panel.top - 1 || y > panel.bottom + 1) return;
      frame.line(startX, y, endX, y, INK.stop, 2.4, "9 4");
      const next = stops.segments[index + 1];
      if (next && endX < frame.plotRight - 0.5) frame.line(endX, y, endX, panel.yOf(next.price), INK.stop, 2.4, "9 4");
    });
  }
  // One label per *named* level: the stop the trade was placed with, the level in force at the end, and any level that
  // held a wide stretch of the chart. The rest are risers a reader can see and a count the facts column states - twelve
  // stop labels on one pane is exactly the clutter this redesign exists to remove.
  const drawnWidthOf = index => {
    const segment = stops.segments[index];
    if (!segment) return 0;
    return geom.reduce((width, panel) => {
      const startX = Math.max(frame.plotLeft, panel.xTime(Date.parse(segment.from_utc)));
      const endX = Math.min(frame.plotRight, panel.xTime(Date.parse(segment.to_utc)));
      return width + Math.max(0, endX - startX);
    }, 0);
  };
  const lastStopIndex = stops.segments.length - 1;
  const stopLabels = stops.segments.map((segment, index) => {
    const named = index === 0 || index === lastStopIndex || drawnWidthOf(index) >= 90;
    if (!named) return null;
    const at = index === 0 && fillIndex !== -1 ? fillIndex : frame.indexOfInstant(Date.parse(segment.from_utc));
    const home = at === -1 ? geom[0] : frame.panelOfIndex(at);
    if (!home) return null;
    const y = home.yOf(segment.price);
    if (y < home.top - 1 || y > home.bottom + 1) return null;
    const x = at === -1 ? frame.plotLeft + 2 : Math.max(frame.plotLeft + 2, Math.min(frame.plotRight - 2, home.xBar(at)));
    return { price: Number(segment.price), x, y, changed: index > 0 };
  }).filter(Boolean);

  // The line the trade was triggered on, heavier than its neighbours, and the target it aimed at. Each price stands in
  // the gutter beside the end of its own line, so the plot carries no price text at all.
  if (triggerPrice !== null) {
    const label = grid.grid === "half" && level.role === "midpoint" ? `0.5 ${triggerPrice.toFixed(digits)}` : `L2L ${triggerPrice.toFixed(digits)}`;
    frame.priceLine({ price: triggerPrice, colour: INK.gold, thickness: 2.2, label, size: 9 });
  }
  if (targetDrawn) frame.priceLine({ price: Number(trade.target), colour: INK.green, dash: "2 4", thickness: 1.4, label: `TP ${fmt(trade.target, digits)}`, size: 9 });

  // Every point this chart marks is reserved before the first label is placed, and each label then stands in a band:
  // the three legs, the fill and the exit, the carried price of a position the cutoff caught, and each later re-entry.
  const markerAt = (index, price) => {
    if (index === -1 || !stated(price)) return null;
    const panel = frame.panelOfIndex(index);
    if (!panel) return null;
    return { panel, index, price: Number(price), x: panel.xBar(index), y: panel.yOf(Number(price)) };
  };
  const fillPoint = markerAt(fillIndex, trade.entry_price);
  const exitPoint = isOpen ? null : markerAt(exitIndex, trade.exit_price);
  // Each verified re-entry is two evidenced marks, not one: the accepted order's own placement (RP) and the fill it
  // became (RT). Both stand at their own instant and price, they are paired by the order ticket the placement row
  // carries, and neither is drawn unless the record states its instant and price inside the candles this chart already
  // draws. A row the tool refused, or one it never sent, is not a placement and is filtered out here as well as in
  // `reentriesFor`, so a rejected request can never be marked as an accepted one.
  const reentryMarks = reentries
    .filter(entry => stated(entry.price))
    .map(entry => {
      const fill = markerAt(frame.indexOfInstant(Date.parse(entry.filled_utc)), entry.price);
      if (!fill) return null;
      const placement = entry.accepted === false ||
        !stated(entry.placement_price) ||
        !Number.isFinite(Date.parse(entry.placement_utc || ""))
        ? null
        : markerAt(frame.indexOfInstant(Date.parse(entry.placement_utc)), entry.placement_price);
      return { entry, fill, placement };
    })
    .filter(Boolean);
  const reentryPoints = reentryMarks.map(mark => mark.fill);
  const lastPanel = geom[geom.length - 1];
  const openPoint = isOpen && Number.isFinite(carried)
    ? { panel: lastPanel, index: bars.length - 1, price: carried, x: lastPanel.xBar(bars.length - 1), y: lastPanel.yOf(carried) }
    : null;

  const legMarks = [
    { bar: sequence.held, glyph: "1", colour: INK.navy, passed: true },
    { bar: sequence.excursion, glyph: "2", colour: INK.red, passed: true },
    { bar: sequence.reclaim, glyph: "3", colour: INK.green, passed: sequence.complete === true }
  ].map(leg => {
    if (!leg.bar) return null;
    const at = bars.findIndex(row => row.time_utc === leg.bar.time_utc);
    if (at === -1) return null;
    const panel = frame.panelOfIndex(at);
    const price = Number(leg.bar.close);
    if (!panel || !Number.isFinite(price)) return null;
    return { ...leg, panel, index: at, price, x: panel.xBar(at), y: panel.yOf(price) };
  }).filter(Boolean);
  // The boxes the marks themselves occupy, so a label that has to live inside the plot - the R of a re-entry - steps
  // around them. Nothing else is printed in the plot: every other label is in a band.
  for (const mark of legMarks) frame.reserve({ x: mark.x - 3, y: mark.y - 3, width: 6, height: 6 });
  for (const point of reentryPoints) frame.reserve({ x: point.x - 4.5, y: point.y - 4.5, width: 9, height: 9 });
  for (const mark of reentryMarks) {
    if (!mark.placement) continue;
    frame.reserve({ x: mark.placement.x - 4, y: mark.placement.y - 4, width: 8, height: 8 });
  }
  if (fillPoint) frame.reserve({ x: fillPoint.x - 6, y: fillPoint.y - 13, width: 12, height: 14 });
  if (exitPoint) frame.reserve({ x: exitPoint.x - 6, y: exitPoint.y - 1, width: 12, height: 14 });
  if (openPoint) frame.reserve({ x: openPoint.x - 6, y: openPoint.y - 6, width: 12, height: 12 });

  // The labels, in the rows above and below the panes: the three legs as numbered badges first, then the account's fill
  // and exit, then - deferred, so the numbers keep the rows they need - the stop's levels. Each is joined to its own
  // event by a vertical hairline at that event's x, so read left to right the rows follow the trade: the held close,
  // the close that left, the reclaim, the fill, then whatever the stop did and where the trade ended.
  for (const label of stopLabels) {
    frame.defer({ anchor: { x: label.x, y: label.y }, text: `stop ${label.price.toFixed(digits)}`, colour: INK.stop, size: 9 });
  }
  legMarks.slice().sort((a, b) => a.index - b.index).forEach(mark => {
    frame.callout({
      anchor: { x: mark.x, y: mark.y },
      text: mark.passed ? mark.glyph : "\u00d7",
      colour: mark.passed ? mark.colour : INK.faint,
      shape: "circle",
      ghost: !mark.passed,
      panel: mark.panel
    });
  });
  // The account's own fill and exit: a triangle at the price each happened at, with its own price on the label, so the
  // signal the legs describe and the entry the account actually got are two different marks on the same chart.
  const triangle = point => {
    const up = point.kind === "fill";
    const tip = up ? point.y - 12 : point.y + 12;
    frame.parts.push(`<path d="M ${point.x.toFixed(1)} ${tip.toFixed(1)} l 6 ${up ? 10 : -10} l -12 0 z" fill="${point.colour}"/>`);
    frame.callout({ anchor: { x: point.x, y: point.y }, text: point.text, colour: point.colour, size: 9, panel: point.panel });
  };
  if (fillPoint) triangle({ ...fillPoint, kind: "fill", colour: INK.navy, text: `fill ${fmt(trade.entry_price, digits)}` });
  if (exitPoint) triangle({ ...exitPoint, kind: "exit", colour: INK.mid, text: `exit ${fmt(trade.exit_price, digits)}` });

  // A position that had not closed has no exit bar: the last candle the snapshot published is marked, with the price
  // the account was carrying, so the chart ends where the review ends rather than where a trade did. The label says
  // "last read", never "open": a reader who took the last observation for an exit would be reading a trade that has not
  // happened. A position that has closed since carries no current price, and marking it at 0.00 would draw it off the
  // pane: it gets no marker.
  if (openPoint) {
    frame.line(Math.max(frame.plotLeft, openPoint.x - 26), openPoint.y, openPoint.x, openPoint.y, INK.navy, 1.2, "3 3");
    frame.circle(openPoint.x, openPoint.y, { r: 6, stroke: INK.navy });
    frame.callout({ anchor: { x: openPoint.x, y: openPoint.y }, text: `last read ${carried.toFixed(digits)}`, colour: INK.navy, size: 9, panel: openPoint.panel });
  }

  // The accepted re-entry placement (RP) and the fill it became (RT), each at its own instant and price, joined by a
  // faint dotted line because the pairing itself is evidence: the placement row names the order ticket and the lane's
  // record shows that ticket filling. Nothing else of that trade is drawn - no entry line, no exit, no stop, no target,
  // no box - its own page carries all of that. RP is a hollow square and RT a small ring, so a reader can tell the
  // order from the fill at a glance, and the two words stay inside the plot because these marks are deliberately quiet.
  for (const mark of reentryMarks) {
    const { fill, placement, entry } = mark;
    if (placement) {
      frame.line(placement.x, placement.y, fill.x, fill.y, INK.faint, 0.8, "1 3", ` data-kind="reentry-link" data-order="${entry.order_ticket}"`);
      frame.parts.push(`<rect x="${(placement.x - 3).toFixed(1)}" y="${(placement.y - 3).toFixed(1)}" width="6" height="6" fill="#ffffff" stroke="${INK.ink}" stroke-width="1.2" data-kind="rp" data-order="${entry.order_ticket}"/>`);
      frame.inlineLabel({
        anchor: { x: placement.x, y: placement.y },
        text: "RP",
        colour: INK.mid,
        size: 8.5,
        kind: "reentry",
        quiet: true,
        reservedBoxes: [{ x: placement.x - 3, y: placement.y - 3, width: 6, height: 6 }],
        candidates: [
          { x: placement.x, y: placement.y - 8 },
          { x: placement.x, y: placement.y + 15 },
          { x: placement.x + 7, y: placement.y + 4, anchor: "start" },
          { x: placement.x - 7, y: placement.y + 4, anchor: "end" },
          { x: placement.x, y: placement.y - 20 }
        ]
      });
    }
    frame.parts.push(`<circle cx="${fill.x.toFixed(1)}" cy="${fill.y.toFixed(1)}" r="3.4" fill="#ffffff" stroke="${INK.ink}" stroke-width="1.6" data-kind="rt" data-ticket="${fill.ticket}"/>`);
    frame.inlineLabel({
      anchor: { x: fill.x, y: fill.y },
      text: "RT",
      colour: INK.ink,
      size: 8.5,
      kind: "reentry",
      quiet: true,
      reservedBoxes: [{ x: fill.x - 3.4, y: fill.y - 3.4, width: 6.8, height: 6.8 }],
      candidates: [
        { x: fill.x, y: fill.y - 8 },
        { x: fill.x, y: fill.y + 15 },
        { x: fill.x + 7, y: fill.y + 4, anchor: "start" },
        { x: fill.x - 7, y: fill.y + 4, anchor: "end" },
        { x: fill.x, y: fill.y - 20 },
        { x: fill.x, y: fill.y + 27 }
      ]
    });
  }

  // The cutoff, drawn only where the published series ran past it: the chart then ends where the window ends, not at
  // whichever candle the snapshot happened to carry.
  if (win.capped_at_cutoff) {
    const x = frame.plotRight - 0.5;
    frame.line(x, lastPanel.top, x, lastPanel.bottom, INK.faint, 1, "4 4");
    frame.callout({ anchor: { x: x - 1, y: lastPanel.top + 7 }, text: "cutoff 21:00", colour: INK.faint, size: 8.5, panel: lastPanel });
  }

  frame.timeAxis();
  // Everything deferred - the stop's levels, then the guides' multiples - is printed now, around the badges and the fill
  // and exit labels that were placed first, and then every label is painted on its own white ground over the leaders it
  // may pass behind. The multiples are read back after the flush, because that is when the frame knows which of them
  // found a place on their own line.
  frame.flush();
  const guideLabelsPlaced = frame.guidePlacements();
  frame.paint();
  return `<svg viewBox="0 0 ${CHART_WIDTH} ${CHART_HEIGHT}" width="${CHART_WIDTH}" height="${CHART_HEIGHT}" role="img" data-dropped="${frame.problems.length}" data-dropped-note="${esc(frame.problems.join(" / "))}" data-labels="${frame.labels.length}" data-guides="${guidesDrawn.length}" data-guides-off-scale="${guidesOffScale}" data-guide-labels="${guideLabelsPlaced.filter(entry => entry.labelled).length}" data-reentries="${reentryMarks.length}" data-reentry-placements="${reentryMarks.filter(mark => mark.placement).length}" aria-label="candles, the level and its grid, the original-risk guides, the stop path in red, the target, the fill, the exit, the three legs, and the accepted re-entry placements and fills">${frame.parts.join("")}</svg>`;
}

// A detail window: ten candles either side of one event, drawn from the same published M5 series the big chart draws -
// actual candles, not a sketch - with the event itself, the levels that matter to it and the stop's own path inside
// that window. 'entry' centres on the fill; 'exit' centres on the exit, or, for a position the cutoff caught, on the
// last ten candles it published.
function detailChartSvg(caseDoc, which) {
  const trade = caseDoc.trade || {};
  const digits = Number.isFinite(Number(trade.digits)) ? Number(trade.digits) : 2;
  const detail = caseDoc.detail && caseDoc.detail[which] ? caseDoc.detail[which] : null;
  const bars = detail && Array.isArray(detail.bars) ? detail.bars : [];
  const title = which === "entry" ? "entry detail" : "exit detail";
  if (!bars.length) {
    return `<svg viewBox="0 0 ${DETAIL_WIDTH} ${DETAIL_HEIGHT}" width="${DETAIL_WIDTH}" height="${DETAIL_HEIGHT}" role="img" aria-label="${title}: nothing to draw"><rect width="${DETAIL_WIDTH}" height="${DETAIL_HEIGHT}" fill="#ffffff"/><text x="12" y="${DETAIL_HEIGHT / 2}" font-family="Georgia, serif" font-size="11.5" fill="${INK.muted}">${esc(detail && detail.note ? detail.note : "No M5 candle was published around this event.")}</text></svg>`;
  }
  const stated = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
  const levels = (Array.isArray(detail.levels) ? detail.levels : []);
  const stops = Array.isArray(detail.stops) ? detail.stops : [];
  // A window is about the candles around its event, so a line is drawn only when it is near them: a rung 150 points away
  // would otherwise set the range and squeeze twenty-one candles into a flat band the reader cannot read anything from.
  const span = (() => {
    const highs = bars.map(row => Number(row.high)).filter(Number.isFinite);
    const lows = bars.map(row => Number(row.low)).filter(Number.isFinite);
    const high = highs.length ? Math.max(...highs) : 0;
    const low = lows.length ? Math.min(...lows) : 0;
    return { high, low, size: (high - low) || 1 };
  })();
  const near = value => stated(value) && Number(value) >= span.low - span.size * 0.35 && Number(value) <= span.high + span.size * 0.35;
  const drawnLevels = levels.filter(line => near(line.price));
  const extra = [detail.fill && detail.fill.price, detail.exit && detail.exit.price, detail.carried];
  for (const line of drawnLevels) extra.push(line.price);
  for (const segment of stops) extra.push(segment.price);
  const range = priceRange(bars, extra.filter(stated));
  const frame = chartFrame({
    width: DETAIL_WIDTH,
    height: DETAIL_HEIGHT,
    bars,
    digits,
    range,
    panels: [{ start: 0, end: bars.length }],
    // One row either side: a detail window carries the event and its price, and nothing the chart above has not already
    // named. Its job is to show the candles around the moment, not to repeat the callouts.
    rows: { above: 1, below: 1 },
    axisHeight: 14,
    topPad: 4,
    panelGap: 4
  });
  const panel = frame.geom[0];
  // The grid around this event, drawn but not labelled: the trade's own line heavier, a halfway line dashed, the rest of
  // the ladder thin. The key under the main chart says which is which, and the events themselves carry the only text.
  for (const line of drawnLevels) {
    if (!stated(line.price)) continue;
    const trigger = line.kind === "trigger";
    frame.priceLine({
      price: Number(line.price),
      colour: INK.gold,
      dash: trigger ? "" : line.kind === "half" ? "4 3" : "",
      thickness: trigger ? 2 : 1
    });
  }
  frame.candles();
  // The stop's own path inside this window, in its own red.
  for (const segment of stops) {
    const startX = Math.max(frame.plotLeft, panel.xTime(Date.parse(segment.from_utc)));
    const endX = Math.min(frame.plotRight, panel.xTime(Date.parse(segment.to_utc)));
    if (!(endX > startX)) continue;
    const y = panel.yOf(segment.price);
    if (y < panel.top - 1 || y > panel.bottom + 1) continue;
    frame.line(startX, y, endX, y, INK.stop, 2.2, "9 4");
  }
  // The event itself: a triangle at its price and one short callout above or below it. A detail window says the price
  // this window is about; it does not reprint the three numbers the chart above already carries.
  const eventIndex = Number.isFinite(Number(detail.event_index)) ? Number(detail.event_index) : -1;
  const marker = detail.fill || detail.exit || null;
  if (marker && eventIndex >= 0 && stated(marker.price)) {
    const x = panel.xBar(eventIndex);
    const y = panel.yOf(Number(marker.price));
    const up = Boolean(detail.fill);
    const tip = up ? y - 10 : y + 10;
    frame.parts.push(`<path d="M ${x.toFixed(1)} ${tip.toFixed(1)} l 5 ${up ? 9 : -9} l -10 0 z" fill="${up ? INK.navy : INK.mid}"/>`);
    frame.callout({ anchor: { x, y }, text: `${up ? "fill" : "exit"} ${fmt(marker.price, digits)}`, colour: up ? INK.navy : INK.mid, size: 8.5, panel });
  }
  if (!marker && stated(detail.carried) && bars.length) {
    const x = panel.xBar(bars.length - 1);
    const y = panel.yOf(Number(detail.carried));
    frame.circle(x, y, { r: 4.5, stroke: INK.navy });
    frame.callout({ anchor: { x, y }, text: `last read ${fmt(detail.carried, digits)}`, colour: INK.navy, size: 8.5, panel });
  }
  frame.timeAxis();
  frame.flush();
  frame.paint();
  return `<svg viewBox="0 0 ${DETAIL_WIDTH} ${DETAIL_HEIGHT}" width="${DETAIL_WIDTH}" height="${DETAIL_HEIGHT}" role="img" data-dropped="${frame.problems.length}" data-dropped-note="${esc(frame.problems.join(" / "))}" data-labels="${frame.labels.length}" aria-label="${esc(title)}: ${bars.length} M5 candles around the event">${frame.parts.join("")}</svg>`;
}

// What a detail window shows, stated under it: the candles it holds, which side of the event they run, and - where the
// published series could not fill the request - how many are missing rather than implied. A window the cutoff cut says
// so; a window with no context at all says that instead of drawing an empty box with no explanation.
function detailCaption(caseDoc, which) {
  const detail = caseDoc.detail ? caseDoc.detail[which] : null;
  const name = which === "entry" ? "Entry detail" : "Exit detail";
  if (!detail) return `${name}: not built.`;
  if (!Array.isArray(detail.bars) || !detail.bars.length) return `${name}: ${detail.note || "no M5 candle was published around this event."}`;
  const from = hhmm(detail.bars[0].time_utc);
  const to = hhmm(new Date(Date.parse(detail.bars[detail.bars.length - 1].time_utc) + BAR_MS).toISOString());
  const pieces = [`${detail.bars.length} M5 candles ${from}–${to} UTC`];
  if (detail.status === "tail") pieces.push("the last candles before the cutoff");
  else pieces.push(`${detail.before} before the event candle, ${detail.after} after it`);
  if (Number(detail.missing_before) > 0) pieces.push(`only ${detail.available_before} of the ${detail.requested_before} before it ${detail.available_before === 1 ? "was" : "were"} published`);
  if (Number(detail.missing_after) > 0) pieces.push(`only ${detail.available_after} of the ${detail.requested_after} after it ${detail.available_after === 1 ? "was" : "were"} published`);
  if (detail.capped_at_cutoff) pieces.push("cut at 21:00 London");
  return `${name}: ${pieces.join(" · ")}.`;
}

// What the exit window says in words about why the trade left, and only what the record supports: a stop exit where
// the exit price sits at the stop that was in force, a target where it sits at the take-profit, and otherwise the plain
// statement that no reason is recorded rather than a name nothing behind it.
function detailExitWords(caseDoc) {
  const detail = caseDoc.detail ? caseDoc.detail.exit : null;
  const trade = caseDoc.trade || {};
  const digits = Number.isFinite(Number(trade.digits)) ? Number(trade.digits) : 2;
  if (!detail) return "";
  if (caseDoc.status === "open") {
    const stop = detail.stop_in_force === null || detail.stop_in_force === undefined ? null : Number(detail.stop_in_force);
    const history = caseDoc.stops && caseDoc.stops.complete === false ? " (the stop history is not whole)" : "";
    return stop === null
      ? `Still open at cutoff; no stop in force is on the record${history}.`
      : `Still open at cutoff, under the stop at ${fmt(stop, digits)}${history}.`;
  }
  if (detail.stop_exit) return `Stopped out at ${fmt(detail.stop_in_force, digits)}: the exit price sits at the stop in force.`;
  if (caseDoc.exit && caseDoc.exit.ending === "target") return "Target taken: the exit price sits at the take-profit.";
  return "No exit reason is recorded: the exit is away from both placed prices, and no stop evidence covers it.";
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
    // The count leads, so the verb follows it: "only 1 of the 50 candles after the exit was published", never "were" -
    // the agreement the entry and exit detail captions already keep, on a line a reader meets right under the chart.
    if (Number(win.missing_before) > 0) pieces.push(`only ${win.available_before} of the ${win.requested_before} candles before the fill ${Number(win.available_before) === 1 ? "was" : "were"} published`);
    if (Number(win.missing_after) > 0) pieces.push(`only ${win.available_after} of the ${win.requested_after} candles after the exit ${Number(win.available_after) === 1 ? "was" : "were"} published`);
    if (win.capped_at_cutoff) pieces.push("cut at 21:00 London");
  }
  // A long trade is drawn in a narrower frame rather than with its own candles dropped: the page says so here, once,
  // beside the counts rather than in a note of its own.
  if (win.adaptive) pieces.push(`the ${win.default_before}/${win.default_after} framing narrowed to ${win.requested_before}/${win.requested_after} so the trade is drawn whole`);

  return pieces.join(" · ");
}


// --- the facts a page states ------------------------------------------------------------------------------------

// The two checks as one line of type under the result, so a page can no longer be read as "valid" while its own second
// check failed: the same two words the column states in full further down, in the same colours, without a pair of boxes
// shouting over the chart.
const CHECK_WORD = { complete: "COMPLETE", incomplete: "NOT COMPLETE", unstated: "NOT STATED" };

function verdictLine(caseDoc) {
  const { sequence, level } = caseDoc;
  const inferred = level && level.provisional ? " (line inferred)" : "";
  const word = record => (record.verdict === "complete" ? "complete" : record.verdict === "incomplete" ? "not complete" : "not assessed");
  const tone = record => (record.verdict === "complete" ? "ok" : record.verdict === "incomplete" ? "bad" : "unknown");
  const fill = sequence.at_fill;
  const placed = sequence.at_placement;
  const placing = placed.assessed
    ? `<span class="${tone(placed)}">${esc(word(placed))}</span>`
    : `<span class="unknown">not stated</span>`;
  return `before fill <span class="${tone(fill)}">${esc(word(fill))}</span> \u00b7 before placing ${placing}${esc(inferred)}`;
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

// The two checks as two short lines, which is the whole point of the page: "the sequence was complete before the
// account filled" and "the sequence was complete before the limit was placed" are different statements, and a trade can
// pass the first and fail the second - the 2026-11-30 review turned on exactly that. Each line carries its own instant
// and its own verdict, and the one sentence under them says only what the pair amounts to.
function checksBlock(caseDoc) {
  const { sequence, trade } = caseDoc;
  const digits = trade.digits ?? 2;
  const reading = record => {
    if (!record.assessed) return record.reason || "";
    if (record.complete) return record.reclaim ? `the reclaim at ${hhmm(record.reclaim.time_utc)}Z (${fmt(record.reclaim.close, digits)})` : "complete";
    if (record.missing) return `missing leg: ${record.missing}`;
    return record.reclaim ? `newest close ${hhmm(record.reclaim.time_utc)}Z at ${fmt(record.reclaim.close, digits)}` : "";
  };
  const line = (name, record) => {
    const colour = record.verdict === "complete" ? INK.green : record.verdict === "incomplete" ? INK.red : INK.muted;
    const verdict = CHECK_WORD[record.verdict] || String(record.verdict).toUpperCase();
    const when = record.when_utc ? `at ${esc(stamp(record.when_utc))} \u00b7 ` : "";
    const note = reading(record);
    return `<p class="check"><b>${esc(name)}</b> <span style="color:${colour}">${esc(verdict)}</span> \u00b7 ${when}${esc(note)}</p>`;
  };
  return `<section class="block">
    <h2>Sequence: two checks</h2>
    <p class="note">The same three closes read twice: at the fill, and before the order was placed.</p>
    ${line("BEFORE FILL", sequence.at_fill)}
    ${line("BEFORE PLACING", sequence.at_placement)}
    <p class="note">${esc(checksShort(caseDoc))}</p>
  </section>`;
}


// The numbered events, in the right-hand column: the one place the page explains what 1, 2 and 3 are, each tied to the
// true event it marks. They are closes - the rule reads closes - and the order and the fill are separate events with
// their own instants, stated in the block below rather than folded into these three. Nothing is relabelled: the numbers
// keep the meaning they have always had on this chart, and the words follow the side (a long holds above its level and
// reclaims back above it, a short holds below and reclaims back below), because "held" without a side says nothing.
function chartKey(caseDoc) {
  const { sequence, level, trade } = caseDoc;
  const digits = trade.digits ?? 2;
  const long = trade.side === "long";
  const heldSide = long ? "above" : "below";
  const leftSide = long ? "below" : "above";
  const backSide = long ? "above" : "below";
  const levelText = level.price === null ? "the level" : fmt(level.price, digits);
  const lineWords = level.price === null
    ? `No marked line is tied to this fill - ${esc(level.reason || "the ladder does not say which line it belongs to")} - so 1, 2 and 3 are not read.`
    : `Read on ${fmt(level.price, digits)}, ${level.role === "midpoint"
      ? "a halfway line of this lane's 0.5 L2L grid"
      : "a marked L2L line"}, ${fmt(level.distance, digits)} from the fill${level.provisional ? `, with another line only ${fmt(level.next_gap, digits)} away, so the line is inferred` : ""}.`;
  const item = (number, colour, verb, text, ok) =>
    `<li${ok ? "" : " class=\"gap\""}><b class="n" style="color:${colour};border-color:${ok ? colour : INK.faint}" data-n="${number}">${number}</b><b>${verb}</b> ${text}</li>`;
  const legs = [
    item("1", INK.navy, "Held", sequence.held
      ? `the ${hhmm(sequence.held.time_utc)}Z close at ${fmt(sequence.held.close, digits)} stayed ${heldSide} it - the close that established the level on this trade's side`
      : `no close stayed ${heldSide} ${levelText}`, Boolean(sequence.held)),
    item("2", INK.red, "Left", sequence.excursion
      ? `the ${hhmm(sequence.excursion.time_utc)}Z close at ${fmt(sequence.excursion.close, digits)} finished ${leftSide}, ${sequence.excursion_points === null ? "a point" : pointsText(sequence.excursion_points)} past it`
      : `no close finished ${leftSide} ${levelText}`, Boolean(sequence.excursion)),
    item("3", INK.green, "Reclaimed", sequence.reclaim
      ? sequence.complete
        ? `the ${hhmm(sequence.reclaim.time_utc)}Z close at ${fmt(sequence.reclaim.close, digits)} came back ${backSide}, ${sequence.reclaim_beyond_points === null ? "a point" : pointsText(sequence.reclaim_beyond_points)} across - the entry signal`
        : `the newest close before the fill (${hhmm(sequence.reclaim.time_utc)}Z at ${fmt(sequence.reclaim.close, digits)}) had not finished back ${backSide}`
      : `no close came back ${backSide} ${levelText}`, sequence.complete === true)
  ];
  return `<section class="block">
    <h2>Setup: the three events</h2>
    <p class="note">${lineWords}</p>
    <ol class="keys">${legs.join("")}</ol>
  </section>`;
}

// The order and the fill, stated separately from the three closes above: what triggered the signal, when and where the
// limit was placed, and when and at what price the account actually filled. Three labelled lines, each said once, so a
// reader can tell the order the trader placed from the fill the account got.
function orderBlock(caseDoc) {
  const { level, sequence, trade, placement } = caseDoc;
  const digits = trade.digits ?? 2;
  const long = trade.side === "long";
  const signal = level.price === null
    ? "no signal is read: no line is tied to this fill."
    : sequence.complete
      ? `the sequence completed${sequence.reclaim ? ` at ${hhmm(sequence.reclaim.time_utc)}Z` : ""}, on number 3's close.`
      : "not complete when the account filled, so what the rule asked for is stated above rather than met.";
  // The placement is evidence of its own: the trader's row says when the limit went in and at what price. Where no state
  // file carries that row, the page says it is not stated instead of inferring an instant from the fill.
  const order = placement && Number.isFinite(Date.parse(placement.placed_at_utc || ""))
    ? `a limit at ${placement.price === null || placement.price === undefined ? "\u2014" : fmt(placement.price, digits)}, placed ${esc(stamp(placement.placed_at_utc))}${placement.minutes_before_fill === null ? "" : placement.minutes_before_fill === 0 ? ", in the same minute as the fill" : `, ${Math.abs(placement.minutes_before_fill)} minutes ${placement.minutes_before_fill > 0 ? "before" : "after"} the fill`}.`
    : "no trader state from this lane carries the limit's placement row, so when it was placed is not stated.";
  const fill = `${long ? "bought" : "sold"} ${esc(String(trade.volume))} lot at ${fmt(trade.entry_price, digits)}, ${esc(stamp(trade.opened_utc))}.`;
  return `<section class="block">
    <h2>Entry</h2>
    <p><b>Signal</b> ${signal}</p>
    <p><b>Order</b> ${order}</p>
    <p><b>Fill</b> ${fill}</p>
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
  const placed = Number.isFinite(Number(state.initial)) ? fmt(state.initial, digits) : "not stated";
  const amended = Number.isFinite(Number(state.drawn)) ? Number(state.drawn) : Number(state.accepted) || 0;
  const absence = state.absence || null;
  const summary = amended
    ? `placed ${placed} \u00b7 ${amended} accepted amendment${amended === 1 ? "" : "s"} \u00b7 last ${fmt(state.last, digits)}${last ? ` from ${esc(stamp(last.from_utc))}` : ""}`
    : absence && absence.proven === true
      // The store reaches back past this ticket: its silence is a finding, and the page states it as one.
      ? `placed ${placed} \u00b7 no amendment made: the lane's record holds every amendment since ${esc(stamp(absence.covered_from_utc))}, and none is for this ticket`
      : absence && absence.reason
        // The store's rows begin after the ticket was placed, so its silence proves nothing and the page says only what it has.
        ? `placed ${placed} \u00b7 no amendment recorded: ${esc(absence.reason)}`
        : `placed ${placed} \u00b7 no amendment recorded for this ticket`;
  const notes = [];
  if (amended) notes.push("The levels are the red step on the chart.");
  if (Number(state.rejected)) notes.push(`${state.rejected} request${state.rejected === 1 ? "" : "s"} the broker refused ${state.rejected === 1 ? "is" : "are"} not drawn.`);
  if (Number(state.planned)) notes.push(`${state.planned} planned move${state.planned === 1 ? "" : "s"} never sent ${state.planned === 1 ? "is" : "are"} not drawn.`);
  if (afterCutoff) notes.push(`${afterCutoff} further move row${afterCutoff === 1 ? "" : "s"} for this ticket carr${afterCutoff === 1 ? "ies" : "y"} an instant at or after the cutoff and ${afterCutoff === 1 ? "is" : "are"} not on this page: this review ends at 21:00 London, and that row is the next window's.`);
  return `<section class="block">
    <h2>Stop history</h2>
    <p>${summary}</p>
    ${notes.length ? `<p class="note">${esc(notes.join(" "))}</p>` : ""}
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
      <p><b>Open at the cutoff, closed after it</b> at ${fmt(trade.later_close.price, digits)} \u00b7 ${esc(stamp(trade.later_close.time_utc))} \u00b7 ${esc(money(trade.later_close.net_profit))}</p>
      <p class="note">${esc(`Closed ${after}, so that exit and its money belong to the next review. Held ${durationText(closedSecs)} in all.`)}</p>
    </section>`;
  }
  if (status === "open") {
    const carried = Number.isFinite(Number(trade.current_price)) ? fmt(Number(trade.current_price), digits) : "\u2014";
    return `<section class="block">
      <h2>Exit reason</h2>
      <p><b>Open at the cutoff</b> \u00b7 carried ${carried} \u00b7 last seen ${esc(stamp(trade.last_seen_utc))}</p>
      <p class="note">No exit has happened inside this window, so no exit reason is stated. The stop on the record is ${fmt(trade.initial_stop, digits)}, the take-profit ${fmt(trade.target, digits)}.</p>
    </section>`;
  }
  const price = Number.isFinite(Number(trade.exit_price)) ? fmt(Number(trade.exit_price), digits) : "\u2014";
  return `<section class="block">
    <h2>Exit reason</h2>
    <p><b>${esc(exit.label)}</b> at ${price} \u00b7 ${esc(stamp(trade.closed_utc))} \u00b7 held ${esc(durationText(trade.duration_seconds))}</p>
    <p class="note">${esc(exitReading(caseDoc))}</p>
  </section>`;
}


// The result: the money, then what it was made on. An open position states the figure it has and which instant that
// figure belongs to - the cutoff's own valuation only where the build holds one, otherwise the later read it does hold.
// The R stated beside a result: the multiple, the money it was divided by, and - where the ticket had partial closes -
// the fact that the position is counted once rather than once per deal. Where no R can be stated the sentence is the
// reason, because a page that printed "0R" for a ticket with no recorded stop would be stating a break-even trade.
function rSentence(caseDoc) {
  const r = caseDoc.r || {};
  if (r.available !== true) return `No R is stated: ${r.reason || "the risk this ticket was placed with is not stated"}.`;
  const parts = [`${rText(r.after_costs)} net of the charges`];
  if (Number.isFinite(Number(r.before_costs)) && Number(r.before_costs) !== Number(r.after_costs)) parts.push(`${rText(r.before_costs)} before them`);
  const riskText = `${Number(r.risk_money).toFixed(2)} ${r.risk_currency} at risk`;
  return `${parts.join(", ")} on ${riskText}${r.partial ? ", counted once for the position's partial closes" : ""}.`;
}

function resultBlock(caseDoc) {
  const { trade, status } = caseDoc;
  const digits = trade.digits ?? 2;
  const size = `${esc(String(trade.volume))} lot${Number(trade.volume) === 1 ? "" : "s"} \u00b7 price risk ${trade.risk_points === null ? "\u2014" : `${trade.risk_points} points (${fmt(trade.risk, digits)})`}`;
  if (status === "open" && trade.later_close) {
    const net = Number(trade.later_close.net_profit);
    const colour = net < 0 ? INK.red : net > 0 ? INK.green : INK.muted;
    return `<section class="block">
      <h2>Result</h2>
      <p class="result" style="color:${colour}">${esc(money(trade.later_close.net_profit))} after the cutoff</p>
      <p class="note">Not in this night's result: the position was open at 21:00 and closed at ${esc(stamp(trade.later_close.time_utc))}${trade.later_close.minutes_after_cutoff === null ? "" : `, ${trade.later_close.minutes_after_cutoff} minutes after the cutoff`}. The realised total counts only closes inside the window. ${size}. ${esc(rSentence(caseDoc))}</p>
    </section>`;
  }
  if (status === "open") {
    const valuation = caseDoc.valuation || {};
    // Three states, not two: the cutoff's own valuation (a read stamped at 21:00 to the second), an observation at another
    // instant that is close enough to the cutoff to be the only read of the night's open book, and no figure at all. The
    // middle one is the 9 December case - 21:00:21 - and it is printed as that read's observation, never as 21:00's value.
    const exact = valuation.exact_at_cutoff === true;
    const observed = valuation.available_at_cutoff === true && !exact;
    const later = valuation.available_at_cutoff !== true && Number.isFinite(Number(trade.floating)) && valuation.read_utc;
    const value = Number(trade.floating);
    const colour = value < 0 ? INK.red : value > 0 ? INK.green : INK.muted;
    const readGap = Number(valuation.minutes_after_cutoff);
    const readSide = readGap < 0 ? "before" : "after";
    const figure = exact
      ? `${esc(money(trade.floating))} open`
      : observed
        ? `${esc(money(trade.floating))} open, read ${esc(clock(valuation.read_utc))}`
        : later
          ? `${esc(money(trade.floating))} ${readSide} the cutoff`
          : "cutoff P/L unavailable";
    const explain = exact
      ? `Not realised: the position was still open at 21:00, and the figure is the record's floating profit read at the cutoff itself. Kept out of the realised total.`
      : observed
        ? `Not realised: the position was still open at 21:00, and this is the floating profit on the only read of it - ${esc(stamp(valuation.read_utc))} (${esc(clock(valuation.read_utc))}), ${esc(offsetText(valuation.seconds_after_cutoff))} the cutoff. The report's cutoff stays at 21:00; the figure is labelled with the instant it was observed at, and it is kept out of the realised total.`
        : later
          ? `Open P/L Unavailable: no file in this build valued the position at 21:00, and the only read is ${stamp(valuation.read_utc)}, ${sideText(readGap)} the cutoff. Stated as that observation, never as the cutoff's.`
          : `Open P/L Unavailable: the position was still open at the cutoff, and no file in this build carries a floating figure for it.`;
    return `<section class="block">
      <h2>Result</h2>
      <p class="result" style="color:${colour}">${figure}</p>
      <p class="note">${esc(explain)} ${size}. ${esc(rSentence(caseDoc))}</p>
    </section>`;
  }
  const net = Number(trade.net_profit);
  const colour = net < 0 ? INK.red : net > 0 ? INK.green : INK.muted;
  return `<section class="block">
    <h2>Result</h2>
    <p class="result" style="color:${colour}">${esc(money(trade.net_profit))} net</p>
    <p class="note">Profit ${esc(money(trade.profit))} \u00b7 commission ${esc(money(trade.commission))} \u00b7 swap ${esc(money(trade.swap))} \u00b7 ${size}. ${esc(rSentence(caseDoc))}</p>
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
      <p><b>#${esc(relay.position_id)}</b> copied <b>${esc(hhmm(relay.opened_utc))}Z</b> → closed <b>${esc(hhmm(relay.closed_utc))}Z</b> · <b>${esc(money(relay.net_profit))}</b> on the destination${esc(size)}${esc(prices)}</p>
      <p class="note">Paired by the copier's own source-ticket record. ${esc(own)}${esc(earlier)} ${esc(owned)}</p>
    </section>`;
  }
  if (relay.state === "copied_closed_later") {
    return `<section class="block">
      <h2>Relay: the cTrader copy</h2>
      <p><b>#${esc(relay.position_id)}</b> copied <b>${esc(hhmm(relay.opened_utc))}Z</b> · still open at the cutoff · closed <b>${esc(hhmm(relay.closed_utc))}Z</b> · <b>${esc(money(relay.net_profit))}</b></p>
      <p class="note">The close is after this window, so it is stated and not counted - the same rule the lane's own ticket gets. ${esc(own)}${esc(earlier)} ${esc(owned)}</p>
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
      <p><b>#${esc(relay.position_id)}</b> copied <b>${esc(hhmm(relay.opened_utc))}Z</b> · still open when the document was written, <b>${esc(stamp(relay.document_generated_utc))}</b>${esc(size)}</p>
      <p class="note">${esc(openValue)} ${esc(own)}${esc(earlier)} ${esc(owned)}</p>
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
      <p>The copier tried this ticket and the destination refused it: the copy${relay.order_id ? ` (order <b>#${esc(relay.order_id)}</b>)` : ""} was <b>cancelled</b> at <b>${esc(stamp(refusedAt))}</b>${esc(placedAt)}.</p>
      <p class="note">A cancelled copy opened no position and made no money on the destination. The copier's own words: ${esc(relay.reason || "no detail was recorded")}.</p>
    </section>`;
  }
  if (relay.state === "copied_outside") {
    return `<section class="block">
      <h2>Relay: the cTrader copy</h2>
      <p><b>#${esc(relay.position_id)}</b> copied <b>${esc(stamp(relay.copied_utc))}</b> · closed <b>${esc(stamp(relay.closed_utc))}</b> · <b>${esc(money(relay.net_profit))}</b></p>
      <p class="note">Both instants fall outside this window, so the copy is stated for the record rather than counted in this night. ${esc(owned)}</p>
    </section>`;
  }
  if (relay.state === "working_order") {
    return `<section class="block">
      <h2>Relay: the cTrader copy</h2>
      <p>The relay holds this ticket as a working order (<b>#${esc(relay.order_id)}</b>) and the broker read no position for it: ${esc(relay.reason || "the copier's document states no reason")}.</p>
      <p class="note">Nothing on this page states that the trade reached the cTrader account; it states what the copier's own document holds at ${esc(stamp(relay.document_generated_utc))}.</p>
    </section>`;
  }
  return `<section class="block">
    <h2>Relay: the cTrader copy</h2>
    <p>No copy of ticket ${esc(relay.source_ticket)} is in the relay's mapping store, so nothing on this page states that the trade reached the cTrader account.</p>
    <p class="note">An absent row is not proof the copier did nothing: the store is the only record it keeps, and this page reads what is in it, as at ${esc(stamp(relay.document_generated_utc))}.${esc(earlier)}</p>
  </section>`;
}

const PAGE_CSS = `
  @page { size: A4 landscape; margin: 0; }
  * { box-sizing: border-box; }
  /* One family, and a three-step hierarchy: 10.5px for what a reader reads, 9px for an evidence note, 9px uppercase bold
     for a heading. Bold is spent on headings and on the result the page exists to state, and on nothing else. */
  body { margin: 0; background: #ffffff; color: ${INK.ink}; font-family: Georgia, "Times New Roman", serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .page { width: 1120px; height: 790px; padding: 18px 30px 16px; page-break-after: always; position: relative; overflow: hidden; background: #ffffff; }
  .page:last-child { page-break-after: auto; }
  header.top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1.5px solid ${INK.ink}; padding-bottom: 5px; }
  .kicker { font-size: 9px; letter-spacing: 0.1em; text-transform: uppercase; color: ${INK.muted}; }
  h1 { font-size: 20px; margin: 3px 0 1px; letter-spacing: -0.01em; }
  .sub { font-size: 9.5px; color: ${INK.muted}; }
  /* The cover's own badge: one boxed statement of the window's shape. A trade page states the same two checks as a line
     of text, not as boxes. */
  .badge { border: 1.2px solid ${INK.mid}; padding: 4px 9px; font-size: 9px; letter-spacing: 0.08em; text-transform: uppercase; }
  .badge.green { border-color: ${INK.green}; color: ${INK.green}; background: #eef5f0; }
  .badge.red { border-color: ${INK.red}; color: ${INK.red}; background: #fbeceb; }
  .badge.gold { border-color: ${INK.gold}; color: ${INK.gold}; background: #fbf4e4; }
  /* align-items: flex-start, because a stretched column reports the row's height rather than its own: the fit check
     below measures the column it has to shrink, and a stretched box never shrank (measured 2026-12-02, every page
     reported 2 px over at the floor). */
  .body { display: flex; gap: 16px; margin-top: 4px; align-items: flex-start; }
  /* The main chart takes three quarters of the chart column's height and its full width; the two detail windows share
     what is left, side by side beneath it. The column is exactly as wide as the figure it holds (736 px), so nothing
     overflows into the facts column: 736 + 16 gap + 308 = the page's 1060 px of content. */
  .chart { width: 736px; flex: 0 0 736px; }
  .chart svg { display: block; }
  /* The column is exactly as tall as the page leaves it, so every band in it has a height that cannot depend on the page:
     the caption takes one line on fifty-nine of the sixty trade pages and two on the one whose window it describes in
     more words, so it is always given two. The 8 px of the column's own gaps went with it - 2 above the column, 1 under
     the chart, 1 under its caption, 3 above the detail windows and 1 above their captions - so no chart, no axis and no
     line of text is a pixel smaller than it was. */
  .chart-caption { margin: 1px 0 0; min-height: 22px; font-size: 8.5px; line-height: 1.3; color: ${INK.faint}; }
  .chart-legend { margin: 0; font-size: 8.5px; line-height: 1.3; color: ${INK.muted}; }
  .details { display: flex; gap: 12px; margin-top: 0; }
  .detail { margin: 0; width: 352px; flex: 0 0 352px; }
  .detail svg { display: block; border-top: 1px solid ${INK.border}; }
  .detail figcaption { margin: 0; font-size: 8px; line-height: 1.3; color: ${INK.faint}; }
  .facts { flex: 1 1 auto; width: 308px; max-width: 308px; overflow: hidden; }
  .block { border-top: 1px solid ${INK.border}; padding: 5px 0 3px; }
  .block:first-child { border-top: 0; padding-top: 0; }
  h2 { font-size: 9px; letter-spacing: 0.12em; text-transform: uppercase; color: ${INK.mid}; margin: 0 0 2px; font-weight: 700; }
  p { margin: 0 0 3px; font-size: 10.5px; line-height: 1.4; }
  p.note { color: ${INK.muted}; font-size: 9px; line-height: 1.36; }
  p.check { font-size: 10px; line-height: 1.38; }
  p.check b { font-weight: 400; letter-spacing: 0.05em; }
  .result { font-size: 15px; font-weight: 700; margin: 0 0 1px; }
  .keys { margin: 0; padding: 0; list-style: none; }
  .keys li { font-size: 10.5px; line-height: 1.38; margin-bottom: 1px; }
  .keys li b { font-weight: 700; }
  .keys li b.n { display: inline-block; width: 13px; height: 13px; margin-right: 4px; border: 1.3px solid; border-radius: 50%; font-size: 8px; line-height: 11px; text-align: center; vertical-align: 1px; font-weight: 400; }
  .keys li.gap { color: ${INK.red}; }
  p.warn { margin: 2px 0 0; font-size: 9px; line-height: 1.32; color: ${INK.gold}; font-style: italic; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 9px; }
  th { text-align: left; color: ${INK.faint}; font-weight: 400; text-transform: uppercase; letter-spacing: 0.06em; font-size: 8px; padding: 1px 3px; }
  td { padding: 1px 3px; border-top: 1px solid #efeae0; vertical-align: top; word-break: break-word; }
  footer { position: absolute; left: 30px; right: 30px; bottom: 12px; border-top: 1px solid ${INK.border}; padding-top: 5px; display: flex; justify-content: space-between; font-size: 8.5px; color: ${INK.faint}; }
  /* The cover states the night, not the method: a title, the date, one period line, four figures and four account cards.
     Everything a reader might want to check - the definitions, the gaps, the per-ticket detail - is in the appendix and
     the case JSON, so nothing here has to be small to fit. */
  .cover-date { font-size: 13px; margin: 2px 0 0; letter-spacing: 0.01em; }
  .cover-period { font-size: 9.5px; color: ${INK.muted}; margin: 1px 0 0; }
  .built { font-size: 8.5px; color: ${INK.faint}; text-align: right; line-height: 1.4; }
  .lane-note { font-size: 9px; color: ${INK.red}; margin: 2px 0 0; }
  .lane-note.quiet { color: ${INK.muted}; }
  /* The four figures: one label, one number, one line saying what it counts. The number carries its own unit, and its
     colour is repeated by the sign in front of it, so nothing here depends on colour to be read. */
  .figures { display: flex; gap: 12px; margin: 12px 0 6px; }
  .figure { flex: 1 1 0; border-top: 2px solid ${INK.ink}; padding: 5px 0 0; }
  .figure-label { font-size: 8.5px; text-transform: uppercase; letter-spacing: 0.11em; color: ${INK.mid}; }
  .figure-value { font-size: 27px; line-height: 1.1; letter-spacing: -0.015em; margin: 2px 0 1px; }
  .figure-value.negative { color: ${INK.red}; }
  .figure-value.positive { color: ${INK.green}; }
  .figure-value.flat { color: ${INK.ink}; }
  .figure-note { font-size: 9px; line-height: 1.35; color: ${INK.muted}; }
  /* Page one's dashboard: two columns under the period table, because the two questions it answers are different ones.
     The left column is the day itself - the accounts, one row each, then the day's instruments at the width a seven
     column table needs. The right column is the rolling 30 days against the 30 days before them: the one comparison no
     single-window row on this page can make, since every other panel here reads one window at a time. A grid rather
     than a table, so each column is only as tall as its own rows are. */
  .dashboard { display: grid; grid-template-columns: 1fr 420px; gap: 10px 18px; margin: 12px 0 0; align-items: start; }
  .dashboard .dash-left, .dashboard .dash-right { min-width: 0; }
  .dash-title { margin: 0 0 3px; font-size: 8.5px; text-transform: uppercase; letter-spacing: 0.11em; color: ${INK.mid}; font-weight: 400; }
  .dash-window { font-size: 8.5px; line-height: 1.42; color: ${INK.muted}; margin: 0 0 4px; }
  /* A second line inside a cell: the count behind the money, or the account's own venue name. Small enough that the
     figure above it stays the thing read first, and allowed to wrap so that a longer tally bends inside its column
     rather than running over the column beside it. */
  .dash-sub { font-size: 8px; line-height: 1.32; color: ${INK.muted}; font-weight: 400; letter-spacing: 0; text-transform: none; white-space: normal; }
  .dash-left .period-instruments { margin: 12px 0 0; }
  table.accounts, table.trend { width: 100%; border-collapse: collapse; table-layout: fixed; }
  .dash-right .period-note { margin: 5px 0 0; font-size: 8.5px; line-height: 1.42; }
  /* The rolling 30 days against the 30 days before, as a picture in the narrow column: one bar per comparison, its
     length the size of the change from the zero line in the middle of the track and its colour the direction - green
     for a better window, red for a worse one, with the figure beside it so nothing depends on the colour. The two
     windows' own money sits under the name and the count, the rate and the Net R behind each bar are the appendix's
     table, pointed at in the note below the picture. */
  .bars { margin: 3px 0 0; }
  .bar-group { font-size: 8px; text-transform: uppercase; letter-spacing: .1em; color: ${INK.mid}; padding: 7px 0 2px; }
  .bar-row { display: grid; grid-template-columns: 106px 1fr 58px; gap: 6px; align-items: center; padding: 1.5px 0; }
  .bar-name { font-size: 9.5px; font-weight: 700; letter-spacing: .02em; white-space: nowrap; }
  .bar-name .dash-sub { font-weight: 400; }
  .bar-track { position: relative; height: 11px; background: #f1ece2; }
  .bar-zero { position: absolute; left: 50%; top: 0; bottom: 0; width: 1px; background: #cfc6b4; }
  .bar-fill { position: absolute; top: 2px; bottom: 2px; }
  .bar-fill.positive { background: ${INK.green}; }
  .bar-fill.negative { background: ${INK.red}; }
  .bar-val { text-align: right; font-size: 9.5px; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .bar-val.positive { color: ${INK.green}; }
  .bar-val.negative { color: ${INK.red}; }
  .bar-note { font-size: 8.5px; line-height: 1.4; color: ${INK.muted}; padding: 3px 0 0; }
  /* Page one's own two tables - the accounts, and the day's pairs under them - are the night in figures, and the cover
     is the page read at arm's length: their cells are set larger than the same tables on a model's page or in the
     appendix. The relay's paragraph is in the appendix now, and the lines it took on this page are what pays for the
     larger type. */
  .dashboard table.accounts td, .dashboard table.instruments td { font-size: 12.5px; padding-top: 3.5px; padding-bottom: 3.5px; }
  .dashboard table.accounts th, .dashboard table.instruments th { font-size: 8.5px; }
  .dashboard table.accounts .dash-sub, .dashboard table.instruments .dash-sub { font-size: 8.5px; }
  /* One short evidence line under the dashboard: what the four figures cannot say for themselves. */
  .evidence { margin: 9px 0 0; border-left: 3px solid ${INK.gold}; padding: 2px 0 2px 9px; font-size: 9px; line-height: 1.45; color: ${INK.mid}; }
  .evidence b { color: ${INK.ink}; }
  .evidence .more { color: ${INK.muted}; }
  /* The periods: one row each, the window it covers and the five figures a reader takes from it. Column widths are
     fixed so the day, the week, the month, the rolling 30 days and the lifetime line up under the same headings, and a
     period that cannot be stated holds one wide cell in words rather than a row of dashes that could be read as zero. */
  .period-block { margin: 12px 0 0; }
  table.periods, table.instruments, table.r-split, table.ledger { width: 100%; border-collapse: collapse; }
  table.periods caption { caption-side: top; text-align: left; font-size: 8.5px; text-transform: uppercase; letter-spacing: 0.11em; color: ${INK.mid}; padding: 0 0 3px; }
  table.periods th, table.instruments th, table.r-split th, table.ledger th, table.accounts th, table.trend th { font-size: 8px; text-transform: uppercase; letter-spacing: 0.08em; color: ${INK.muted}; font-weight: 400; text-align: left; border-bottom: 1.4px solid ${INK.ink}; padding: 3px 4px; }
  table.periods td, table.instruments td, table.r-split td, table.ledger td, table.accounts td, table.trend td { font-size: 10.5px; padding: 3px 4px; border-bottom: 1px solid #efeae0; vertical-align: baseline; }
  table.periods td.pl, table.r-split td.pl, table.accounts td.pl, table.trend td.pl { font-weight: 700; letter-spacing: 0.02em; white-space: nowrap; }
  table.periods td.win { font-size: 9px; color: ${INK.muted}; white-space: nowrap; }
  table.periods th.n, table.periods td.n, table.instruments td.n, table.r-split th.n, table.r-split td.n, table.ledger th.n, table.ledger td.n, table.accounts th.n, table.accounts td.n, table.trend th.n, table.trend td.n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  table.periods td.negative, table.instruments td.negative, table.r-split td.negative, table.ledger td.negative, table.accounts td.negative, table.trend td.negative { color: ${INK.red}; }
  table.periods td.positive, table.instruments td.positive, table.r-split td.positive, table.ledger td.positive, table.accounts td.positive, table.trend td.positive { color: ${INK.green}; }
  table.periods tr.partial td, table.instruments td.na, table.r-split tr.partial td, table.accounts tr.partial td, table.trend tr.partial td, table.accounts td.na, table.trend td.na { font-size: 9px; line-height: 1.4; color: ${INK.gold}; }
  table.instruments tr.total td, table.ledger tr.total td, table.accounts tr.total td, table.trend tr.total td { border-top: 1.4px solid ${INK.ink}; border-bottom: none; font-weight: 700; }
  /* The comparison panel is the narrow column, so its cells are a shade smaller than the day's own table: the same
     figures, at the size 384 px holds without a cell wrapping into its neighbour. */
  table.trend td { font-size: 9.5px; padding: 2.5px 3px; }
  table.trend th { font-size: 7.5px; padding: 2px 3px; }
  /* A pair written as the venue writes it - "Gold / XAUUSD" - so it wraps inside its column instead of overrunning it. */
  table.trend td.pk { font-weight: 700; line-height: 1.25; }
  /* A file hash on the evidence page: small, monospaced, and read as a check rather than as prose. */
  table.instruments td.hash { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 8.5px; color: ${INK.muted}; }
  /* The split of Net R: one line per period, the two gross contributions and the charges between them. It sits under the
     period table it explains, at the same width, so the two read as one block rather than as two tables of figures. */
  h2.split-head { margin: 9px 0 2px; }
  table.r-split td { font-size: 10px; padding: 2px 4px; }
  table.r-split th { padding: 2px 4px; }
  /* The appendix's position ledger: one row per position over the day, grouped by account. It is printed at the size of a
     table a reader checks rather than reads, and its own heading says which money it is in. */
  table.ledger { table-layout: auto; }
  table.ledger th { padding: 2px 4px; }
  table.ledger td { font-size: 9px; padding: 0.5px 4px; line-height: 1.28; }
  table.ledger tr.account td { font-size: 8.5px; text-transform: uppercase; letter-spacing: 0.08em; color: ${INK.mid}; border-bottom: 1px solid ${INK.border}; padding-top: 3px; }
  table.ledger tr.total td { font-size: 9px; }
  .ledger-panels { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; align-items: start; }
  .ledger-panels .lp h3 { margin: 0 0 3px; font-size: 8.5px; text-transform: uppercase; letter-spacing: 0.11em; color: ${INK.mid}; font-weight: 400; }
  .open-tag { font-size: 7px; text-transform: uppercase; letter-spacing: 0.08em; color: ${INK.muted}; }
  .period-note { font-size: 9px; line-height: 1.45; color: ${INK.muted}; margin: 5px 0 0; }
  /* A model's page: the periods over the account, then the same periods over its instruments side by side, because a
     trader reading its week wants every instrument's week at once rather than a table per instrument. */
  .period-instruments { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px; margin: 12px 0 0; }
  /* A panel that has the page to itself: the cover's day, and the appendix's longer periods. */
  .period-instruments.single { grid-template-columns: 1fr; }
  .period-instruments .pi h3 { margin: 0 0 3px; font-size: 8.5px; text-transform: uppercase; letter-spacing: 0.11em; color: ${INK.mid}; font-weight: 400; }
  .period-instruments.stack { display: block; }
  /* The stacked panels are the tall half of a model's page: five panels on 9 December (2026-12-09, FTMO 3) ran 49 px past
     the page at the 0.74 floor once the lifetime joined the periods, which is a cut and not a smaller type. The gap under
     each panel is 5 px rather than 9 and an instrument row is 2 px of padding rather than 3, which puts that page back
     inside the floor with room to spare and costs no line of it. */
  .period-instruments.stack .pi { margin: 0 0 5px; }
  table.instruments td, table.instruments th { padding-top: 2px; padding-bottom: 2px; }
  .period-instruments.stack .pi:last-child { margin-bottom: 0; }
  /* The per-pair win rate: one row per pair, one column per period, and the period's own rate under its rows so a reader
     can add a column up and find the figure the cover states. A dash is a pair that made no close in that period, which
     is a statement about the pair and not a nought - see pairRateCell in lib/trade_review_periods.js. */
  table.pairs { width: 100%; border-collapse: collapse; }
  table.pairs caption { caption-side: top; text-align: left; font-size: 8.5px; text-transform: uppercase; letter-spacing: 0.11em; color: ${INK.mid}; padding: 0 0 3px; }
  table.pairs th { font-size: 8px; text-transform: uppercase; letter-spacing: 0.08em; color: ${INK.muted}; font-weight: 400; text-align: left; border-bottom: 1.4px solid ${INK.ink}; padding: 3px 4px; }
  table.pairs td { font-size: 10px; padding: 2.5px 4px; border-bottom: 1px solid #efeae0; vertical-align: baseline; }
  table.pairs td.pl { font-weight: 700; letter-spacing: 0.02em; white-space: nowrap; }
  table.pairs th.n, table.pairs td.n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  table.pairs td.dash { color: ${INK.faint}; }
  table.pairs tr.total td { border-top: 1.4px solid ${INK.ink}; border-bottom: none; font-weight: 700; }
  .pair-tables { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 18px; margin: 10px 0 0; align-items: start; }
  .pair-tables .pt h3 { margin: 0 0 3px; font-size: 8.5px; text-transform: uppercase; letter-spacing: 0.11em; color: ${INK.mid}; font-weight: 400; }
  .pair-tables .pt.full { grid-column: 1 / -1; }
  p.banner { font-size: 9.5px; line-height: 1.4; border-left: 2.5px solid ${INK.gold}; padding: 1px 0 1px 7px; margin: 6px 0 0; color: ${INK.muted}; }
  /* A connection failure inside the period: the one block on these pages a reader must not have to look for, so it is
     the first element of the cover, full width, tinted red and boxed on all four sides - a shape and a colour no other
     block in the document uses, and still legible in black and white because the heading says what it is in words. */
  .connection-alert { border: 1px solid ${INK.stop}; border-left: 4px solid ${INK.stop}; background: #fbeeee; padding: 7px 10px 8px; margin: 0 0 9px; }
  .connection-alert .ca-head { font-size: 9.5px; line-height: 1.35; letter-spacing: 0.09em; text-transform: uppercase; font-weight: 700; color: ${INK.stop}; }
  .connection-alert ul { margin: 4px 0 0; padding-left: 13px; }
  .connection-alert li { font-size: 9.5px; line-height: 1.42; color: ${INK.ink}; margin: 0 0 2px; }
  .connection-alert .ca-note { font-size: 8.5px; line-height: 1.42; color: ${INK.mid}; margin: 5px 0 0; }
  p.open-sentence { font-size: 10px; line-height: 1.4; margin: 4px 0 3px; }
  p.gaps { font-size: 9.5px; line-height: 1.45; color: ${INK.gold}; margin: 3px 0 0; }
  /* The appendix: the same page, set for reading rather than for a glance. Everything the cover leaves out lives here, so
     the summary itself never has to be small to fit. */
  .appendix h2 { margin: 9px 0 3px; }
  .appendix p { font-size: 9.5px; line-height: 1.45; margin: 0 0 5px; }
  .appendix .source { font-size: 8.5px; line-height: 1.5; color: ${INK.muted}; margin-top: 8px; border-top: 1px solid ${INK.border}; padding-top: 6px; }
.appendix .source .version { margin-top: 3px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 8px; line-height: 1.4; word-break: break-word; }
  /* A trade page leads with what it was and what it did: the direction in words and in a symbol, the closed result, or
     the fact that the position was still open at the cutoff. Colour is never the only carrier of either. */
  h1 .dir { display: inline-block; font-size: 12px; letter-spacing: 0.09em; padding: 2px 7px 3px; vertical-align: 3px; color: #ffffff; font-weight: 400; }
  h1 .dir.long { background: ${INK.green}; }
  h1 .dir.short { background: ${INK.red}; }
  .headright { display: flex; flex-direction: column; align-items: flex-end; gap: 1px; text-align: right; }
  .net { font-size: 24px; line-height: 1.05; }
  .net.negative { color: ${INK.red}; }
  .net.positive { color: ${INK.green}; }
  .net.flat { color: ${INK.muted}; }
  .netcap { font-size: 8.5px; text-transform: uppercase; letter-spacing: 0.1em; color: ${INK.muted}; }
  /* A position still open at the cutoff: words, in the page's own colour for a state rather than for a result. */
  .state { font-size: 13px; letter-spacing: 0.06em; color: ${INK.gold}; }
  /* The two checks, as one line under the result: the same two words a reader finds again in the column below. */
  .verdicts { font-size: 9px; color: ${INK.muted}; letter-spacing: 0.02em; }
  .verdicts .ok { color: ${INK.green}; }
  .verdicts .bad { color: ${INK.red}; }
  .verdicts .unknown { color: ${INK.gold}; }
`;


// One trade's page. It leads with what the trade was and what it did - instrument, direction in words and a symbol, lane
// and account, and the closed result or the fact that it was open at the cutoff - then sets the chart and its numbered
// key on the left and the facts on the right. Every filename and the long form of every caveat is in the case JSON
// beside the PDF, not here.
function pageHtml(caseDoc, { index, total, generatedAt, window: win = null }) {
  const { trade, lane } = caseDoc;
  // The figure is built once: the key under it names exactly what this chart drew, which it can only know from the
  // markup the drawing produced (a guide that did not fit the window's price range is not in it).
  const chart = chartSvg(caseDoc);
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
      ? `<div class="netcap">${esc(money(trade.floating))} ${floating.exact_at_cutoff === true ? "open at the cutoff" : floating.available_at_cutoff === true ? `open, read ${esc(clock(floating.read_utc))}` : `${Number(floating.minutes_after_cutoff) < 0 ? "before" : "after"} the cutoff`}</div>`
      : `<div class="netcap">open P/L unavailable</div>`;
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
        <div class="verdicts">${verdictLine(caseDoc)}</div>
      </div>
    </header>
    <div class="body">
      <div class="chart">
        ${chart}
        <p class="chart-caption">${esc(chartCoverage(caseDoc))}</p>
        <p class="chart-legend">${esc(chartLegend(caseDoc, chart))}</p>
        ${chartUnmarked(caseDoc) ? `<p class="warn">${esc(chartUnmarked(caseDoc))}</p>` : ""}
        <div class="details">
          <figure class="detail">
            ${detailChartSvg(caseDoc, "entry")}
            <figcaption>${esc(detailCaption(caseDoc, "entry"))}</figcaption>
          </figure>
          <figure class="detail">
            ${detailChartSvg(caseDoc, "exit")}
            <figcaption>${esc(detailCaption(caseDoc, "exit"))} ${esc(detailExitWords(caseDoc))}</figcaption>
          </figure>
        </div>
      </div>
      <div class="facts">
        ${chartKey(caseDoc)}
        ${orderBlock(caseDoc)}
        ${exitBlock(caseDoc)}
        ${stopsBlock(caseDoc)}
        ${resultBlock(caseDoc)}
        ${checksBlock(caseDoc)}
        ${relayBlock(caseDoc)}
      </div>
    </div>
    <footer>
      <span>${esc(`read-only · built ${stamp(generatedAt)}`)}</span>
      <span>${esc(`page ${index} of ${total}`)}</span>
    </footer>
  </section>`;
}

// A lane's own summary, recomputed from the cases a preview keeps: the same arithmetic `buildLane` did over the whole
// day, over the tickets still on the page, so a preview's cover states the money of what it actually shows.
function caseTotals(cases) {
  const closed = cases.filter(entry => entry.status !== "open");
  const open = cases.filter(entry => entry.status === "open");
  const valued = open.filter(entry => entry.valuation && entry.valuation.available_at_cutoff === true);
  return {
    counts: { closed: closed.length, open: open.length },
    realised: round(closed.reduce((sum, entry) => sum + (Number(entry.trade.net_profit) || 0), 0), 2),
    floating: !open.length ? 0 : valued.length === open.length ? round(valued.reduce((sum, entry) => sum + (Number(entry.trade.floating) || 0), 0), 2) : null
  };
}
// The read this build holds of positions it could not value at the cutoff: one figure, the latest instant, and the lanes
// it came from. Stated as another instant's observation, never as the cutoff's value.
function laterObservationOf(lanes) {
  const rows = (Array.isArray(lanes) ? lanes : [])
    .filter(lane => lane.available && lane.later_observation)
    .map(lane => ({ lane: lane.id, ...lane.later_observation }));
  if (!rows.length) return null;
  const latest = rows.slice().sort((a, b) => Date.parse(b.read_utc) - Date.parse(a.read_utc))[0];
  return {
    read_utc: latest.read_utc || null,
    minutes_after_cutoff: Number.isFinite(Number(latest.minutes_after_cutoff)) ? Number(latest.minutes_after_cutoff) : null,
    value: round(rows.reduce((total, row) => total + (Number(row.value) || 0), 0), 2),
    positions: rows.reduce((total, row) => total + (Number(row.positions) || 0), 0),
    lanes: rows.map(row => row.lane)
  };
}

// One summary, computed once, that the cover page and the mail are both set from: the counts, the money, the R totals,
// the win rate, and the sentences that say what each of them counts. Two readers of one night cannot be given two
// accounts of it, so the arithmetic is here and the two documents only lay it out.
function summaryOf(lanes, meta = {}) {
  const rows = Array.isArray(lanes) ? lanes.slice() : [];
  const win = meta.window || null;
  const relay = meta.relay || null;
  const available = rows.filter(lane => lane.available);
  const cases = available.flatMap(lane => lane.cases || []);
  // A trade is "entered" here when the account opened it inside the window. One carried in from before it is on the
  // review because it closed inside the window, and it is not counted as an entry the night did not have.
  const insideWindow = iso => {
    const ms = Date.parse(iso || "");
    return Boolean(win) && Number.isFinite(ms) && ms >= Number(win.from_ms) && ms < Number(win.to_ms);
  };
  const closed = cases.filter(entry => entry.status !== "open");
  const open = cases.filter(entry => entry.status === "open");
  const valued = open.filter(entry => entry.valuation && entry.valuation.available_at_cutoff === true);
  const realised = round(closed.reduce((total, entry) => total + (Number(entry.trade.net_profit) || 0), 0), 2);
  // The open figure is a total only where every position is valued at the cutoff: a sum that silently leaves one out is
  // the one figure a reader would take from the cover and be wrong about.
  const floating = !open.length ? 0 : valued.length === open.length ? round(valued.reduce((total, entry) => total + (Number(entry.trade.floating) || 0), 0), 2) : null;
  const r = rTotals(cases);
  const winRate = winRateOf(cases);
  const later = meta.totals && meta.totals.later_observation !== undefined
    ? meta.totals.later_observation
    : laterObservationOf(available);
  const totals = {
    lanes: rows.length,
    tickets: cases.length,
    closed: closed.length,
    open: open.length,
    valued_open: valued.length,
    unavailable: rows.filter(lane => !lane.available).length,
    realised,
    floating,
    placed_early: cases.filter(entry => entry.sequence && entry.sequence.verdict === "placed_early").length,
    incomplete: cases.filter(entry => entry.sequence && entry.sequence.at_fill && entry.sequence.at_fill.verdict === "incomplete").length,
    later_closes: cases.filter(entry => entry.trade && entry.trade.later_close).length,
    later_observation: later || null
  };
  // The R figure is a sum of ticket R over the closed tickets that carry one, and it is stated as that wherever it
  // appears: a figure introduced as "over 58 tickets whose risk is on file" was read as a return on the accounts. The
  // scope names the closed tickets it covers, the note under the figure says it is not an account return, and the
  // definitions state how many closed tickets carry no R - each with its reason on its own page.
  const closedWithoutR = closed.filter(entry => !(entry.r && entry.r.available === true)).length;
  const rAllClosed = totals.closed > 0 && r.count === totals.closed;
  const rTickets = `closed ticket${totals.closed === 1 ? "" : "s"}`;
  const rScope = totals.closed === 1 ? "the one" : rAllClosed ? `all ${totals.closed}` : `${r.count} of the ${totals.closed}`;
  const rHeadline = r.count ? `${rText(r.sum_after)} summed over ${rScope} ${rTickets}` : "no R stated";
  const rNote = r.count
    ? `sum of ticket R, never an account return${closedWithoutR ? `; ${closedWithoutR} ${rTickets} with no R` : ""}`
    : "no closed ticket's money risk is on file";
  const laneRows = rows.map(lane => {
    // One row per ticket on this account. A snapshot that lists a position twice - or a preview that repeats one - would
    // otherwise count one trade twice in the card and in the headline; a partial close is one ticket here already, its
    // `deal_count` saying how many deals it took.
    const mine = [];
    const duplicates = [];
    const seenTickets = new Set();
    for (const entry of lane.cases || []) {
      const raw = entry && entry.trade ? entry.trade.ticket : null;
      const ticket = raw === null || raw === undefined ? `row-${mine.length}` : String(raw);
      if (seenTickets.has(ticket)) {
        duplicates.push(ticket);
        continue;
      }
      seenTickets.add(ticket);
      mine.push(entry);
    }
    const mineClosed = mine.filter(entry => entry.status !== "open");
    const mineOpen = mine.filter(entry => entry.status === "open");
    const mineValued = mineOpen.filter(entry => entry.valuation && entry.valuation.available_at_cutoff === true);
    const mineR = rTotals(mine);
    return {
      id: lane.id,
      label: lane.label || null,
      account: lane.account || null,
      currency: lane.currency ? String(lane.currency).toUpperCase() : null,
      enabled: lane.enabled !== false,
      available: Boolean(lane.available),
      snapshot_utc: lane.snapshot_utc || null,
      counts: { closed: mineClosed.length, open: mineOpen.length, entered: mine.filter(entry => insideWindow(entry.trade && entry.trade.opened_utc)).length },
      realised: round(mineClosed.reduce((total, entry) => total + (Number(entry.trade.net_profit) || 0), 0), 2),
      floating: !mineOpen.length ? 0 : mineValued.length === mineOpen.length ? round(mineValued.reduce((total, entry) => total + (Number(entry.trade.floating) || 0), 0), 2) : null,
      // Which instant that open figure belongs to. A lane whose every open position was read at 21:00:00 exactly is the
      // cutoff's own valuation; one read at 21:00:21 is an observation, and the account page prints that read's clock
      // rather than calling the figure the cutoff's.
      floating_read: (() => {
        if (!mineOpen.length || mineValued.length !== mineOpen.length) return null;
        const reads = mineValued.map(entry => ({
          read_utc: entry.valuation.read_utc || null,
          seconds_after_cutoff: Number.isFinite(Number(entry.valuation.seconds_after_cutoff)) ? Number(entry.valuation.seconds_after_cutoff) : null,
          exact: entry.valuation.exact_at_cutoff === true
        }));
        const latest = reads.slice().sort((a, b) => Date.parse(b.read_utc || "") - Date.parse(a.read_utc || ""))[0] || reads[0];
        return {
          read_utc: latest.read_utc,
          seconds_after_cutoff: latest.seconds_after_cutoff,
          exact_at_cutoff: reads.every(read => read.exact)
        };
      })(),
      r: {
        count: mineR.count,
        before: mineR.sum_before,
        after: mineR.sum_after,
        // The account's own totals at full precision, kept so the review's figure is the sum of the tickets and not the
        // sum of the accounts' printed hundredths. Never printed: the page shows `before` and `after`.
        before_exact: mineR.sum_before_exact,
        after_exact: mineR.sum_after_exact,
        mean: mineR.mean_after,
        best: mineR.best,
        worst: mineR.worst,
        unavailable: mineR.unavailable
      },
      // Every closed trade carries an R, or the account's own R is not a whole account's result and the cover says so.
      // A closed trade with no R leaves `after` a sum over part of the account, so the account is not complete however
      // large the count is.
      r_complete: mineClosed.length > 0 && mineR.count === mineClosed.length && Number.isFinite(mineR.sum_after),
      win_rate: winRateOf(mine),
      instruments: [...new Set(mine.map(entry => instrumentShort(entry.trade.symbol)))],
      duplicates,
      // The rows the period tables count, and how far back this account's own record reaches: the two things the day, the
      // week and the month are added up from. They are removed from the account before this summary is returned, so the
      // case JSON keeps one copy of each ticket - its page - rather than two.
      // The rows the period tables count: every close this account's record holds for this lane plus the positions the
      // cutoff caught open, and how far back that record reaches. A lane built without them (a caller that only wants the
      // night) falls back to the window's own cases, which states the day and says nothing of the week.
      period_rows: Array.isArray(lane.period_rows) ? lane.period_rows : mine.map(entry => periodRowOf(lane.id, entry)),
      history_from_ms: Number.isFinite(Number(lane.history_from_ms)) ? Number(lane.history_from_ms) : null,
      history_oldest_close_ms: Number.isFinite(Number(lane.history_oldest_close_ms)) ? Number(lane.history_oldest_close_ms) : null,
      history_truncated: lane.history_truncated === true,
      history_window_days: Number.isFinite(Number(lane.history_window_days)) ? Number(lane.history_window_days) : null,
      history_recovered: lane.history_recovered || null,
      history_trades: Number(lane.history_trades) || 0,
      // What the account's own record says about later entries after this night's exits, counted where no trader state
      // supplied the placement rows that would mark an R: the fills it holds, where each falls against the drawn candles
      // and the cutoff, and the file or commit each was read from. It marks no chart and classifies nothing.
      reentry_evidence: lane.reentry_evidence || null,
      // What evidences each position's original stop on this account, and the trader state file the levels came from
      // when there was one. The appendix's evidence page is set from these counts.
      stop_evidence: lane.stop_evidence || null,
      state_file: lane.state_file || null,
      state_latest_utc: lane.state_latest_utc || null,
      state_rows: Number(lane.state_rows) || 0,
      period_notes: null,
      // A lane whose window held no trade says so in words - zeroes alone can read as a failure to publish - and its own
      // notes follow. Both are the account's own words, carried to the appendix and to the mail.
      notes: [
        ...(lane.available && !mine.length ? [{ text: "no trade was opened or closed in the window, and none was open at the cutoff", quiet: true }] : []),
        ...(lane.notes || []).map(note => (typeof note === "string" ? { text: note, quiet: false } : { text: note.text, quiet: note.quiet === true }))
      ]
    };
  });
  const relayRow = relay ? {
    available: Boolean(relay.available),
    source_lane: relay.source_lane || null,
    destination: relay.destination || null,
    generated_utc: relay.generated_utc || null,
    closed: relay.counts ? relay.counts.closed : null,
    open: relay.counts ? relay.counts.open : null,
    realised: Number.isFinite(Number(relay.realised)) ? Number(relay.realised) : null,
    floating: Number.isFinite(Number(relay.floating)) ? Number(relay.floating) : null,
    floating_estimated: Boolean(relay.floating_basis && relay.floating_basis.estimated),
    complete: relay.complete !== false,
    notes: (relay.notes || []).map(note => ({ text: note.text, quiet: note.quiet === true }))
  } : null;
  const badge = totals.unavailable
    ? { label: `${totals.unavailable} LANE${totals.unavailable === 1 ? "" : "S"} UNPUBLISHED`, tone: "gold" }
    : totals.open > 0 && totals.floating === null
      ? { label: "OPEN P/L UNAVAILABLE", tone: "gold" }
      : { label: `${rows.length} LANES IN`, tone: "green" };
  // --- the four accounts, and the one night they add up to ----------------------------------------------------------
  //
  // The relay is the fourth account and not an appendix to the first: its copies are trades the owner took on an account
  // he funds, so their money and their R belong in the headline. What they are not is a second record of a lane's trade:
  // a copy is its own execution, at its own price, size and costs, and the two accounts are counted once each - by
  // account and by the trade's identity on that account. A retried copy cannot become two trades: `relay.copies` holds
  // one chosen attempt per source ticket and this list keeps one row per copy.
  const relayCases = [];
  const seenCopies = new Set();
  for (const lane of available) {
    for (const entry of lane.cases || []) {
      const copy = entry.relay;
      if (!copy) continue;
      if (copy.state !== "copied_closed" && copy.state !== "copied_open" && copy.state !== "copied_closed_later") continue;
      const ticket = copy.source_ticket === null || copy.source_ticket === undefined ? `position-${copy.position_id}` : String(copy.source_ticket);
      if (seenCopies.has(ticket)) continue;
      seenCopies.add(ticket);
      relayCases.push({
        status: copy.state === "copied_closed" ? "closed" : "open",
        lane: { id: "relay" },
        copy,
        trade: {
          ticket: Number(String(ticket).replace(/^position-/, "")),
          symbol: copy.symbol,
          opened_utc: copy.opened_utc,
          closed_utc: copy.closed_utc,
          // A copy the cutoff caught that closed afterwards has closed outside this window: its money is stated beside
          // it and is not in the night's realised figure, exactly as a lane's own late close is treated.
          net_profit: copy.state === "copied_closed" ? copy.net_profit : null,
          later_close: copy.state === "copied_closed_later" ? { time_utc: copy.closed_utc, net_profit: copy.net_profit } : null
        },
        r: copy.r || { available: false, reason: "no R was counted for this copy" }
      });
    }
  }
  const relayClosed = relayCases.filter(entry => entry.status === "closed");
  const relayOpen = relayCases.filter(entry => entry.status === "open");
  const relayR = rTotals(relayCases);
  // The relay's week, month and rolling thirty days are read from the copier's own store, which holds the destination's
  // closes over its stated horizon. Its cash is stated wherever that store reaches the period's first instant and every
  // copy in it states an amount and an instant; its R only where every copy could also be matched to the stop its source
  // ticket was accepted with - `relayHistoryRows` keeps those two answers apart, because they rest on different records.
  // A period with an R gap states its money, its closed count and its win rate and no multiple: the copies happened, and
  // what they made is on the destination's statement whatever the source stop was.
  const relayHistory = relay && relay.history && Array.isArray(relay.history.rows) ? relay.history : null;
  const relayHistoryWhole = Boolean(relayHistory && relayHistory.complete === true && Number.isFinite(Number(relayHistory.from_ms)));
  // Which of the longer periods the relay can state, period by period, and which of its figures. Two different limits,
  // and they are not the same sentence: a store that does not reach a period's first instant states none of that period -
  // the money would be the part wearing the whole's name - while a store that does reach it but cannot tie some earlier
  // copy to the stop its source ticket was accepted with states the period's cash, its counts and its win rate and no R.
  // The second is the common case: the destination's closes are its own recorded trades, and the denominator for a
  // multiple is the one thing a copy's destination record cannot supply on its own.
  //
  // The R limit is asked of the period, not of the store: a copy that closed on 10 November states no hole in the week
  // that opened on 6 December. Reading `r_complete` as one whole-history answer withheld WTD and MTD R on 9 December 2026
  // over copies that had closed a month earlier - a period's multiple withheld by a gap the period never held.
  const periodProse = key => (key === "wtd" ? "week to date" : key === "mtd" ? "month to date" : key === "roll30" ? "rolling 30 days" : key === "lifetime" ? "lifetime of the records" : String(key));
  const periodNameList = list => (list.length <= 1 ? String(list[0] || "") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`);
  const relayPeriods = (() => {
    const longer = (Array.isArray(meta.periods) ? meta.periods : []).filter(period => period && period.key !== "daily");
    const notes = {};
    const stated = [];
    const cashStated = [];
    if (relay && relay.available) {
      for (const period of longer) {
        const cashWhole = Boolean(relayHistory && relayHistory.complete === true && Number.isFinite(Number(relayHistory.from_ms)));
        const periodGaps = relayGapsInPeriod(relayHistory, period);
        const rWhole = Boolean(cashWhole && periodGaps.length === 0);
        if (!cashWhole) {
          const gapReason = relayHistory && Array.isArray(relayHistory.gaps) && relayHistory.gaps.length
            ? relayHistory.gaps[0].reason
            : null;
          notes[period.key] = {
            text: relayHistory && Number.isFinite(Number(relayHistory.from_ms)) && Number(relayHistory.from_ms) > Number(period.from_ms)
              ? `the copier's store holds no copy before ${new Date(Number(relayHistory.from_ms)).toISOString()}, so it cannot state a period that opened earlier`
              : gapReason
                ? `the copier's store cannot state this period's money: ${gapReason}`
                : "the copier's store does not reach back to the period's first instant",
            exclude: true
          };
          continue;
        }
        cashStated.push(period.key);
        if (!rWhole) {
          const count = periodGaps.length;
          const example = count
            ? (count === 1 ? ` (${periodGaps[0].reason})` : ` (for example, ${periodGaps[0].reason})`)
            : "";
          // What the period is short of, stated as the gap it is: these copies' cash, their closed count and their win
          // rate are all stated, and what is missing is the stop each was accepted with. Saying they are "not tied to
          // the stop their source tickets were accepted with" was wrong for the ones that have no source ticket at all -
          // four placed before the copier started and two standalone setup tests - so the sentence names the missing
          // field instead of a provenance that does not apply to every row.
          const short = `${count} earlier cop${count === 1 ? "y has" : "ies have"} no evidenced original stop: \`mappings[].stop_price\` - the stop each was accepted with - is absent from the copier's store${example}. The destination's own row states each copy's fill, size and money, and those are counted; only the multiple is not, and no stop is inferred`;
          // The lifetime's own limit, which is not a period boundary and so is not stated anywhere else: the window opens
          // at the earliest instant any lane's record reaches, and the copier's store reads its own stated horizon back
          // from the cutoff. Where that horizon opens after the window does, the relay's lifetime is the whole of the
          // store and nothing before it, and the note has to say so - otherwise a lifetime read off the relay's card
          // would be taken for the lanes', which reach further. The cash, the closed count and the win rate are still
          // stated: they are the store's own, and a record's whole is a fact about that record.
          const horizonLimit = period.key === "lifetime"
            ? ` Its lifetime is the store's own reach: the copier reads ${relay.horizon_window_days ? `${relay.horizon_window_days} days` : "a stated horizon"}${Number.isFinite(Number(relayHistory.horizon_from_ms)) ? ` back to ${new Date(Number(relayHistory.horizon_from_ms)).toISOString()}` : ""}, after that window opened at ${period.from_utc} on the earliest lane record, so the relay holds nothing earlier and its lifetime is every copy the store has.`
            : "";
          notes[period.key] = {
            text: `${short}${horizonLimit}`,
            // The money, the closed count and the win rate are stated; only the multiple is not. This is the distinction
            // the note exists for: a missing denominator is not a missing account.
            exclude_r: true,
            r_reason: `the cTrader relay's copies state no original risk: ${short}`
          };
          continue;
        }
        stated.push(period.key);
      }
    }
    const keys = Object.keys(notes);
    const cashOut = keys.filter(key => notes[key].exclude === true);
    const rOut = keys.filter(key => notes[key].exclude !== true);
    return {
      notes: keys.length ? notes : null,
      outKeys: keys,
      cashOutKeys: cashOut,
      rOutKeys: rOut,
      statedKeys: stated,
      cashStatedKeys: cashStated,
      outLabel: cashOut.length ? periodNameList(cashOut.map(periodProse)) : null,
      rOutLabel: rOut.length ? periodNameList(rOut.map(periodProse)) : null,
      statedLabel: stated.length ? periodNameList(stated.map(periodProse)) : null,
      cashStatedLabel: cashStated.length ? periodNameList(cashStated.map(periodProse)) : null
    };
  })();
  const relayPeriodNotes = relayPeriods.notes;
  const relayStatedPeriodKeys = relayPeriods.statedKeys;
  const relayCashStatedKeys = relayPeriods.cashStatedKeys;
  const relayStatedPeriodCount = relayPeriods.statedKeys.length;
  const relayAccount = {
    id: "relay",
    name: "cTrader relay",
    label: relay && relay.available
      ? `copy of ${relay.source_lane || "the lane"}${relay.destination && relay.destination.login ? ` → #${relay.destination.login}` : ""}`
      : relay
        ? "the copier's document could not be read"
        : "no copier document was supplied",
    detail: relay && relay.available && relay.destination ? [relay.destination.broker, relay.destination.environment].filter(Boolean).join(" ") || null : null,
    currency: relay && relay.available ? relay.account_currency || null : null,
    available: Boolean(relay && relay.available),
    snapshot_utc: relay ? relay.generated_utc || null : null,
    counts: {
      entered: relayCases.filter(entry => insideWindow(entry.trade.opened_utc)).length,
      closed: relayClosed.length,
      open: relayOpen.length
    },
    realised: round(relayClosed.reduce((total, entry) => total + (Number(entry.trade.net_profit) || 0), 0), 2),
    floating: !relayOpen.length ? 0 : relay && Number.isFinite(Number(relay.floating)) ? Number(relay.floating) : null,
    // A copy still open at the cutoff is marked at the copier's own read, not at 21:00: the relay's document states the
    // instant it was read, and the page prints that instant beside the figure rather than calling it the cutoff's.
    floating_read: !relayOpen.length || !relay || !Number.isFinite(Number(relay.floating))
      ? null
      : {
          read_utc: relay.read_at_utc || relay.generated_utc || null,
          seconds_after_cutoff: Number.isFinite(Number(relay.seconds_after_cutoff))
            ? Number(relay.seconds_after_cutoff)
            : Number.isFinite(Number(relay.minutes_after_cutoff)) ? Number(relay.minutes_after_cutoff) * 60 : null,
          exact_at_cutoff: false
        },
    r: {
      count: relayR.count,
      before: relayR.sum_before,
      after: relayR.sum_after,
      before_exact: relayR.sum_before_exact,
      after_exact: relayR.sum_after_exact,
      mean: relayR.mean_after,
      best: relayR.best,
      worst: relayR.worst,
      unavailable: relayR.unavailable
    },
    r_complete: relayClosed.length > 0 && relayR.count === relayClosed.length && Number.isFinite(relayR.sum_after),
    win_rate: winRateOf(relayCases),
    instruments: [...new Set(relayCases.map(entry => instrumentShort(entry.trade.symbol)))],
    notes: [
      ...(relayPeriods.cashOutKeys.length
        ? [{
            text: `its ${relayPeriods.cashOutLabel} ${relayPeriods.cashOutKeys.length === 1 ? "is" : "are"} not stated: ${relayPeriodNotes[relayPeriods.cashOutKeys[0]].text}`,
            quiet: false
          }]
        : []),
      ...(relayPeriods.rOutKeys.length
        ? [{
            text: `its ${relayPeriods.rOutLabel} ${relayPeriods.rOutKeys.length === 1 ? "states" : "state"} cash, closed count and win rate and no R: ${relayPeriodNotes[relayPeriods.rOutKeys[0]].text}`,
            quiet: false
          }]
        : []),
      ...(relayHistoryWhole && relayPeriods.cashStatedKeys.length
        ? [{ text: `its ${relayPeriods.cashStatedLabel} ${relayPeriods.cashStatedKeys.length === 1 ? "is" : "are"} counted from the copier's own store, which reads ${relay.horizon_window_days ? `${relay.horizon_window_days} days` : "a stated horizon"} of the destination account back to ${relayHistory.from_ms ? new Date(Number(relayHistory.from_ms)).toISOString() : "its own horizon start"}: ${relayHistory.rows.length} copies the destination closed before this window opened`, quiet: true }]
        : []),
      ...(relay
        ? (relay.notes || []).map(note => ({ text: note.text, quiet: note.quiet === true }))
        : [{ text: "no copier document was supplied, so nothing here states whether any ticket reached the cTrader account", quiet: false }])
    ],
    copies: relayCases.length,
    // The copies' rows for the period tables. The day's rows are the window's copies, counted exactly as the pages above
    // count them; the longer periods add every copy the destination closed earlier, read from the copier's own store.
    // A copy with no evidenced original stop carries its money and no R, which is a row those periods can count for cash
    // and not for the multiple - the accounting keeps the two apart rather than dropping the copy from both.
    period_rows: relayCases.map(entry => periodRowOf("relay", entry)).concat(relayHistoryWhole ? relayHistory.rows : []),
    history_from_ms: relayHistoryWhole ? Number(relayHistory.from_ms) : null,
    history_oldest_close_ms: relayHistory ? relayHistory.oldest_ms : null,
    // The store's horizon is a window, not the account's first trade: a period opening before it is one the relay cannot
    // state, and the sentence says which window it holds rather than calling that instant the account's first activity.
    history_truncated: Boolean(relayHistory && relayHistory.horizon_from_ms !== null),
    history_window_days: relay && relay.horizon_window_days ? relay.horizon_window_days : null,
    history_trades: relayCases.length + (relayHistoryWhole ? relayHistory.rows.length : 0),
    period_notes: relayPeriodNotes,
    // What the longer periods rest on, for the appendix: the store's own horizon, how many copies the longer windows hold,
    // which periods it does not reach back to, and any copy whose risk could not be evidenced. The relay page states the
    // same thing in one sentence.
    history: relayHistory
      ? {
          stated: relayHistoryWhole,
          from_utc: Number.isFinite(Number(relayHistory.from_ms)) ? new Date(Number(relayHistory.from_ms)).toISOString() : null,
          horizon_from_utc: Number.isFinite(Number(relayHistory.horizon_from_ms)) ? new Date(Number(relayHistory.horizon_from_ms)).toISOString() : null,
          oldest_close_utc: Number.isFinite(Number(relayHistory.oldest_ms)) ? new Date(Number(relayHistory.oldest_ms)).toISOString() : null,
          copies: relayHistory.rows.length,
          complete: relayHistory.complete === true,
          r_complete: relayHistory.r_complete === true,
          cash_note: relayHistory.cash_note || null,
          short_of: relayPeriods.cashOutKeys,
          r_short_of: relayPeriods.rOutKeys,
          gaps: relayHistory.gaps
        }
      : null,
    // What the copier's own document counts for this window, beside what the pages hold: a difference is stated in the
    // appendix rather than silently reconciled.
    document_copies: relay && relay.available && relay.counts ? Number(relay.counts.closed) + Number(relay.counts.open) : null
  };
  const accountName = id => {
    const match = /^ftmo-(\d+)$/i.exec(String(id || ""));
    return match ? `FTMO ${match[1]}` : String(id || "account");
  };
  const accounts = laneRows
    .map(row => ({ ...row, name: accountName(row.id), detail: row.account }))
    .concat([relayAccount]);
  // --- what evidences each denominator, per account ----------------------------------------------------------------
  //
  // Every R on these pages is a result divided by a position's own original risk, and that risk is a price distance to
  // the stop the order was accepted with. This block counts, per account and per position status, which record that
  // level was read from: the trader's placement row, the level held before the first amendment, or the account's own
  // record alone. It is stated on the appendix's evidence page, with the files and their hashes, so a reader can see how
  // much of a Net R rests on a record that establishes the opening level and how much rests on one that does not.
  const emptyCounts = () => ({ placement: 0, amendment: 0, record: 0, none: 0, moved: 0, conflict: 0, snapshot_agrees: 0, snapshot_differs: 0 });
  const relayEvidence = (() => {
    const out = { closed: emptyCounts(), open: emptyCounts(), total: relayCases.length, accepted_evidenced: 0 };
    for (const entry of relayCases) {
      const evidence = entry.r && entry.r.stop_evidence ? entry.r.stop_evidence : null;
      const kind = evidence && ["placement", "amendment", "record"].includes(evidence.kind) ? evidence.kind : "none";
      const target = entry.status === "open" ? out.open : out.closed;
      target[kind] += 1;
      if (kind === "placement" || kind === "amendment") out.accepted_evidenced += 1;
      if (evidence && Number(evidence.amendments) > 0) target.moved += 1;
      if (evidence && evidence.conflict === true) target.conflict += 1;
    }
    return out;
  })();
  const evidenceAccounts = accounts.map(account => {
    const counts = account.id === "relay" ? relayEvidence : (account.stop_evidence || null);
    const source = account.id === "relay"
      ? "the copier's mapping store, matched to the stop the source ticket was accepted with"
      : account.state_file ? "the lane's trader state, and the account's own record where the state holds no row" : "the account's own record only";
    return {
      id: account.id,
      name: account.name,
      closed: account.counts.closed,
      open: account.counts.open,
      state_file: account.state_file || null,
      source,
      counts: counts || { closed: emptyCounts(), open: emptyCounts(), total: account.counts.closed + account.counts.open, accepted_evidenced: 0 }
    };
  });
  const evidenceSum = key => evidenceAccounts.reduce((total, account) => total + Number(account[key] || 0), 0);
  const evidenceBucket = (status, kind) => evidenceAccounts.reduce((total, account) => total + Number((account.counts[status] || {})[kind] || 0), 0);
  const placed = evidenceBucket("closed", "placement") + evidenceBucket("open", "placement");
  const amended = evidenceBucket("closed", "amendment") + evidenceBucket("open", "amendment");
  const recorded = evidenceBucket("closed", "record") + evidenceBucket("open", "record");
  const noneEvidenced = evidenceBucket("closed", "none") + evidenceBucket("open", "none");
  const evidenceTotal = placed + amended + recorded + noneEvidenced;
  const evidence = {
    accounts: evidenceAccounts,
    sources: Array.isArray(meta.sources) ? meta.sources : [],
    totals: { positions: evidenceTotal, placement: placed, amendment: amended, record: recorded, none: noneEvidenced, closed: evidenceSum("closed"), open: evidenceSum("open") },
    // The rule, in the words the page prints: what each kind of record proves, and what agreement between two later
    // records does not.
    rule: "A position's R is its net result over the distance from the price it actually filled at to the stop its order was accepted with, times the instrument's monetary value and the lot size. That stop is established, in order of strength, by the trader's own placement row for the order; where no placement row survives, by the stop held before the ticket's first accepted amendment, which is the level it was accepted with; and failing both, by the stop the account's own record carries. The last is what the position ended holding: where the stop never moved it is the accepted level, and where it moved it is the level it was moved to - so on its own it cannot prove the stop was never moved. Agreement between two later records does not prove that either: a snapshot's stop and a later amendment agree by construction where the trader trailed the stop to the level the position ended on.",
    limit: placed + amended === 0 && evidenceTotal > 0
      ? `No placement row and no amendment row is among the files this review was built from, so none of the ${evidenceTotal} position${evidenceTotal === 1 ? "" : "s"} here has its opening stop established by the order's own record: every denominator is the stop the account's record carries. For a position whose stop never moved that is the accepted level; for one whose stop was trailed it is not, and the R beside it says so rather than presenting the level as accepted. This is stated as a limit of the evidence, not as a zero cost to it.`
      : recorded > 0
        ? `${recorded} of the ${evidenceTotal} position${evidenceTotal === 1 ? "" : "s"} here rest${recorded === 1 ? "s" : ""} on the account's own record alone rather than on a placement row or the level held before a first amendment, because no such row is in this build for ${recorded === 1 ? "it" : "them"}.`
        : null
  };
  // --- the day, the week, the month, the rolling 30 days and the lifetime, added up once -------------------------------
  //
  // The cover compares the five periods; every model's summary page makes the same five rows over that model's own
  // account; and the mail states them again. All of them are set from `periods` below, which is the only place any of
  // these figures is added - and the per-instrument tables are grouped with this report's own instrument vocabulary, so
  // an instrument row and the trade pages beneath it can never name different instruments. The fifth is the lifetime of
  // the records, and it is there only when the lanes' own records state where they begin: `meta.periods` carries it when
  // the builder placed it, and a build whose records reach no further back than the night has four rows and no fifth.
  //
  // A preview states the night only. It holds a chosen few of the night's trades, so a week, a month, thirty days or a
  // lifetime summed over them would be a figure about a shorter period wearing the period's name: every account is put
  // outside all four longer periods, and each one's note says why in the same words the record itself uses.
  // The sentence names exactly the longer periods this build would have stated - four rows, or five - so a preview of a
  // record that reaches no further back than the night does not tell its reader about a lifetime that is not on the page.
  const longerNames = (Array.isArray(meta.periods) ? meta.periods : [])
    .filter(period => period && period.key !== "daily")
    .map(period => periodRunText([period]))
    .filter(Boolean);
  const longerRun = longerNames.length <= 1
    ? (longerNames[0] || "a longer period")
    : `${longerNames.slice(0, -1).join(", ")} or ${longerNames[longerNames.length - 1]}`;
  const previewNote = meta.preview
    ? { text: `this preview holds a chosen few of the night's trades, so it states none of ${longerRun}`, exclude: true }
    : null;
  if (previewNote) {
    for (const account of accounts) account.period_notes = { ...(account.period_notes || {}), wtd: previewNote, mtd: previewNote, roll30: previewNote, lifetime: { ...previewNote } };
  }
  const periods = Array.isArray(meta.periods) && meta.periods.length
    ? periodBundle({
        periods: meta.periods,
        // The rows, the arithmetic's own inputs and nothing else: what an account states of a period is decided by its
        // rows and by how far back its record reaches, never by what a page happens to print.
        accounts: accounts.map(account => ({
          id: account.id,
          name: account.name,
          currency: account.currency,
          available: account.available,
          rows: account.period_rows || [],
          history_from_ms: account.history_from_ms,
          history_oldest_close_ms: account.history_oldest_close_ms,
          history_truncated: account.history_truncated === true,
          history_window_days: account.history_window_days,
          // Whether this account's record is a recovered history and how many trades it holds in all: the lifetime row's
          // own note reads them, so a reader can see the reach behind the figure rather than inferring it from a count.
          history_recovered: account.history_recovered === true || Boolean(account.history_recovered && account.history_recovered.available),
          history_trades: account.history_trades === undefined ? null : account.history_trades,
          period_notes: account.period_notes
        })),
        keys: PERIOD_KEYS
      })
    : null;
  if (periods) {
    // Each period's instrument rows are checked against its own figures, and the check travels with the period: a table
    // that does not add up is a fault this build states, not one a reader has to go looking for.
    for (const period of periods.periods) period.reconciles = reconciles(period);
    for (const entry of periods.accounts) {
      for (const period of entry.periods) period.reconciles = reconciles(period);
    }
    for (const account of accounts) {
      const own = periods.accounts.find(entry => entry.id === account.id);
      account.periods = own ? own.periods : [];
    }
  }
  // The per-pair win rate, once per table: one for the accounts added together and one for each account alone, each over
  // the periods the review states. They are built from the period instrument tables the summary already holds, so a cell
  // and the instrument row above it are one count - and a table is built even when a period is unstated for an account,
  // because the dash and the note say which cell that is rather than the table losing its column.
  const pairTables = periods
    ? {
        overall: pairRateGrid(periods.periods, { keys: PERIOD_KEYS }),
        accounts: accounts.map(account => ({
          id: account.id,
          name: account.name,
          table: pairRateGrid(account.periods || [], { keys: PERIOD_KEYS })
        }))
      }
    : null;
  // The rolling thirty days against the thirty before them, over the same rows and the same windows the period table
  // counts. Built here, before the rows are let go, so the comparison and the rolling-30-days row above it cannot be two
  // counts of one window. A preview states no comparison, for the same reason it states no longer period at all.
  const roll30 = periods ? periods.periods.find(period => period.key === "roll30") : null;
  const trend = roll30 && !previewNote
    ? trendComparison({
        latest: roll30,
        accounts: accounts.map(account => ({
          id: account.id,
          name: account.name,
          available: account.available,
          rows: account.period_rows || [],
          history_from_ms: account.history_from_ms,
          history_oldest_close_ms: account.history_oldest_close_ms,
          history_truncated: account.history_truncated === true,
          history_window_days: account.history_window_days,
          period_notes: account.period_notes
        })),
        keys: PERIOD_KEYS,
        londonInstant,
        cutoffHour: CUTOFF_HOUR
      })
    : null;
  // The rows have done their work. The summary keeps one copy of each ticket - its page - and not a second in its totals.
  for (const account of accounts) delete account.period_rows;
  // Every figure below is a sum over the accounts' own figures, so the headline and the cards can never disagree: a
  // reader who adds the four cards up finds the figures at the top of the page.
  const counted = accounts.filter(account => account.available);
  const currencies = [...new Set(counted.map(account => account.currency).filter(Boolean))];
  const unnamedCurrency = counted.some(account => !account.currency);
  const currency = currencies.length === 1 && !unnamedCurrency ? currencies[0] : null;
  const summed = key => round(counted.reduce((total, account) => total + Number(account[key] || 0), 0), 2);
  const overallCounts = {
    accounts: counted.length,
    declared: accounts.length,
    entered: counted.reduce((total, account) => total + account.counts.entered, 0),
    closed: counted.reduce((total, account) => total + account.counts.closed, 0),
    open: counted.reduce((total, account) => total + account.counts.open, 0)
  };
  const winCount = key => counted.reduce((total, account) => total + account.win_rate[key], 0);
  const overallWins = winCount("wins");
  const overallLosses = winCount("losses");
  const overallBreakevens = winCount("breakevens");
  const overallWinRate = {
    wins: overallWins,
    losses: overallLosses,
    breakevens: overallBreakevens,
    closed: overallWins + overallLosses + overallBreakevens,
    decisions: overallWins + overallLosses,
    scratch: overallBreakevens,
    value: overallWins + overallLosses + overallBreakevens ? round(overallWins / (overallWins + overallLosses + overallBreakevens), 4) : null,
    stated: overallWins + overallLosses + overallBreakevens > 0,
    text: overallWins + overallLosses + overallBreakevens
      ? winRateText(overallWins, overallWins + overallLosses + overallBreakevens)
      : "Unavailable",
    basis: "wins over every closed trade across the accounts on this review, with break-evens counted in the denominator"
  };
  const closedAccounts = counted.filter(account => account.counts.closed > 0);
  const missingR = closedAccounts.filter(account => !account.r_complete);
  const lanesWithClosed = counted.filter(account => account.id !== "relay" && account.counts.closed > 0);
  const lanesComplete = lanesWithClosed.length > 0 && lanesWithClosed.every(account => account.r_complete);
  // The lanes alone, stated only as the secondary note the rule allows: partial coverage is never printed as the night's
  // R. Null where even that is not whole.
  // The review's own R, added up from each account's unrounded total and rounded once at the end: the same rule the
  // accounts apply to their tickets. Rounding each account first and adding the printed hundredths is a different
  // number - on 25 December −0.86R, +1.76R and −0.34R add to +0.56R against the seven tickets' own +0.5712R, which is
  // the day's +0.57R - and one night cannot state two Net R figures, so it is summed here and nowhere else. An account
  // with no closed trade contributes nothing; one that closed trades and states no total of its own makes the night's
  // total unstated rather than smaller.
  const exactRSum = (accounts, key) => {
    const values = accounts.map(account => {
      if (!account.counts || !account.counts.closed) return 0;
      const value = account.r ? account.r[key] : null;
      return value === null || value === undefined || !Number.isFinite(Number(value)) ? null : Number(value);
    });
    return values.some(value => value === null) ? null : round(values.reduce((total, value) => total + value, 0), 2);
  };
  const ftmoOnlyR = lanesComplete ? exactRSum(lanesWithClosed, "after_exact") : null;
  const rComplete = closedAccounts.length > 0 && missingR.length === 0;
  const overallR = {
    after: rComplete ? exactRSum(counted, "after_exact") : null,
    before: rComplete ? exactRSum(counted, "before_exact") : null,
    count: counted.reduce((total, account) => total + account.r.count, 0),
    closed: overallCounts.closed,
    complete: rComplete,
    covered_accounts: closedAccounts.filter(account => account.r_complete).map(account => account.id),
    missing_accounts: missingR.map(account => account.id),
    ftmo_only: ftmoOnlyR
  };
  const overallFloating = overallCounts.open === 0
    ? 0
    : counted.every(account => account.floating !== null)
      ? round(counted.reduce((total, account) => total + Number(account.floating || 0), 0), 2)
      : null;
  const overallRealised = currencies.length > 1 ? null : summed("realised");
  // The subtotal a reader can have, labelled as a subtotal: the accounts that do state a multiple, named, and never the
  // review's own R. A sum over three of four accounts printed as the headline would be the one figure a reader takes away.
  const coveredNames = closedAccounts.filter(account => account.r_complete).map(account => account.name);
  const overallRNote = rComplete
    ? `after costs, over all ${overallCounts.closed} closed trades${overallR.before === null ? "" : ` · before costs ${rText(overallR.before)}`}`
    : !closedAccounts.length
      ? "Unavailable: no closed trade on this review carries a result to divide by a risk"
      : `Unavailable: ${missingR.map(account => account.name).join(", ")} ${missingR.length === 1 ? "has" : "have"} closed trades with no R${ftmoOnlyR === null || !coveredNames.length ? "" : ` · ${sentenceList(coveredNames)} only: ${rText(ftmoOnlyR)}, a subtotal and not the review's R`}`;
  const overall = {
    currency,
    mixed_currencies: currencies.length > 1 ? currencies : null,
    counts: overallCounts,
    realised: overallRealised,
    floating: overallFloating,
    win_rate: overallWinRate,
    r: overallR,
    r_note: overallRNote,
    duplicates: accounts.reduce((total, account) => total + (account.duplicates ? account.duplicates.length : 0), 0)
  };
  // The four figures the cover and the mail both lead with, set once here. The unit is in the value for the money, so a
  // reader never has to guess whether -18.99 is dollars, and every figure keeps its sign.
  const figures = [
    {
      key: "realised",
      label: "Net realised P/L",
      value: overallRealised === null ? "Unavailable" : `${money(overallRealised)}${currency ? ` ${currency}` : ""}`,
      note: `${overallCounts.closed} closed across ${overallCounts.accounts} account${overallCounts.accounts === 1 ? "" : "s"}`,
      tone: overallRealised === null ? "flat" : overallRealised < 0 ? "negative" : overallRealised > 0 ? "positive" : "flat"
    },
    {
      key: "r",
      label: "Net R",
      value: overallR.after === null ? "Unavailable" : rText(overallR.after),
      note: overallRNote,
      tone: overallR.after === null ? "flat" : overallR.after < 0 ? "negative" : overallR.after > 0 ? "positive" : "flat"
    },
    {
      key: "win_rate",
      label: "Win rate",
      value: overallWinRate.stated ? overallWinRate.text : "Unavailable",
      note: `${overallWins} win${overallWins === 1 ? "" : "s"} · ${overallLosses} loss${overallLosses === 1 ? "" : "es"}${overallBreakevens ? ` · ${overallBreakevens} break-even${overallBreakevens === 1 ? "" : "s"}` : ""}`,
      tone: "flat"
    },
    {
      key: "open",
      label: "Positions open",
      value: String(overallCounts.open),
      note: overallCounts.open === 0 ? "none at the cutoff" : overallFloating === null ? "open P/L Unavailable" : `${money(overallFloating)} open`,
      tone: "flat"
    }
  ];
  // One short evidence line, and no more: what a reader cannot see in the four figures, in the words the appendix repeats
  // in full. Three sentences at most - a cover that argues with itself about its own gaps is the fault this replaces.
  const warningParts = [];
  // Only the accounts whose records were expected on this review: a relay with no copier document states that on its own
  // card, and naming it again here would be the same absence in two wordings on one page.
  const unpublished = accounts.filter(account => !account.available && account.id !== "relay");
  for (const account of unpublished) {
    const why = account.notes && account.notes.length ? account.notes[0].text : "no data was published for it";
    warningParts.push(`${account.name} is not on this review: ${why}.`);
  }
  if (!rComplete) {
    warningParts.push(`Net R is Unavailable because ${missingR.map(account => account.name).join(", ")} ${missingR.length === 1 ? "has" : "have"} closed trades with no evidenced risk; ${ftmoOnlyR === null ? "no part of the night is stated as a total" : `the three FTMO accounts alone are ${rText(ftmoOnlyR)}`}.`);
  }
  if (overallCounts.open > 0 && overallFloating === null) {
    // Only the accounts that carry no open figure are named as unvalued. The 2026-12-25 build named all four, the
    // relay among them, on the same page whose relay card printed its own +4.95 - and on a build whose lanes read
    // +4.37 and +1.18 twenty-one seconds after the cutoff: the destination's balance and equity do value that account's
    // open copies, as its open money as a whole, so a line saying no file valued them argues with the card beside it.
    // The sentence keeps the accounts with nothing, and states what the others hold, each on the read its figure is on:
    // the relay's the destination's own, a lane's the snapshot that carried it, with that read's clock where it is not
    // the cutoff itself.
    const openAccounts = counted.filter(account => account.counts.open > 0);
    const unvalued = openAccounts.filter(account => account.floating === null || account.floating === undefined);
    const stated = openAccounts.filter(account => account.floating !== null && account.floating !== undefined);
    const unvaluedOpen = unvalued.reduce((total, account) => total + account.counts.open, 0);
    const statedText = stated.map(account => {
      const count = account.counts.open;
      const copy = account.id === "relay";
      const read = account.floating_read || null;
      const unit = copy ? (count === 1 ? "copy" : "copies") : (count === 1 ? "position" : "positions");
      const when = !read || !read.read_utc
        ? ""
        : copy
          ? `, at the destination's own read of ${stamp(read.read_utc)}`
          : read.exact_at_cutoff
            ? ", at the cutoff"
            : `, read ${clock(read.read_utc)}`;
      const tail = copy ? ", its open money as a whole and never one position's share" : "";
      const subject = copy ? `the ${account.name}` : account.name;
      return `${subject} states ${money(account.floating)} on its ${count} ${unit}${when}${tail}`;
    }).join("; ");
    warningParts.push(unvaluedOpen > 0
      ? `Open P/L is Unavailable as one figure: no snapshot among this build's files valued the ${unvaluedOpen} position${unvaluedOpen === 1 ? "" : "s"} still open at 21:00${unvalued.length ? ` (${unvalued.map(account => account.name).join(", ")})` : ""}${statedText ? `. The accounts that do state a figure give it on their own reads: ${statedText}; no total is printed over accounts that do not all state one` : ""}.`
      : `Open P/L is stated account by account rather than as one figure: ${statedText}.`);
  }
  if (relay && relay.available && relay.complete === false) {
    warningParts.push(`The relay's record: ${relay.gaps.length ? `${relay.gaps[0]}.` : "it does not close every copy this window carries."}`);
  }
  const warning = warningParts.slice(0, 3).join(" ");
  const dayLabel = win ? longDate(win.day) : "";
  const periodLine = win
    ? `Reporting period: ${shortDate(addDays(win.day, -1))} 21:00 → ${shortDate(win.day)} 21:00 Europe/London · ${win.hours} hours`
    : "Reporting period: the 24 hours to 21:00 London.";
  // The instants behind the open sentence: the snapshot this build actually read, and how far it sits from the cutoff.
  const latestSnapshot = (() => {
    const ms = rows.map(lane => Date.parse(lane.snapshot_utc || "")).filter(Number.isFinite);
    return ms.length ? new Date(Math.max(...ms)).toISOString() : null;
  })();
  const latestMinutes = latestSnapshot && win ? Math.round((Date.parse(latestSnapshot) - Number(win.to_ms)) / 60000) : null;
  const positions = count => `${count} position${count === 1 ? "" : "s"}`;
  const moneySentence = `Realised ${money(realised)} on ${totals.closed} closed ticket${totals.closed === 1 ? "" : "s"}: closes that happened inside the window.`;
  // A snapshot's floating value is not a 21:00 mark: a catch-up build reads snapshots written hours after the cutoff (the
  // 2026-12-02 build read the 06:10Z one, 550 minutes after it). Where no snapshot was written at the cutoff the figure
  // is unavailable, and the reading the build does hold is named as the later observation it is - printing it as "open"
  // is exactly how a later read was once reported as the night's open P/L. One sentence says all of this: it names the
  // lanes whose positions are unvalued, and no lane note and no gap line repeats it. The read is named only where this
  // build holds one: a preview keeps no lane's later_observation, and a sentence pointing at "that later read" when none
  // was stated says nothing a reader can check.
  const openLanes = available.filter(lane => (lane.cases || []).some(entry => entry.status === "open")).map(lane => lane.id);
  const openSentence = !totals.open
    ? "No position was open at the cutoff."
    : floating === null
      ? `Open P/L is Unavailable: ${latestSnapshot ? `the snapshots this review was built from were written ${sideText(latestMinutes)} the cutoff, so none of them` : "no snapshot among this review's files"} valued the ${positions(totals.open)} still open at 21:00${openLanes.length ? ` (${openLanes.join(", ")})` : ""}. ${later ? `The only reading is ${stamp(later.read_utc)}, ${sideText(later.minutes_after_cutoff)} the cutoff, where ${later.positions === 1 ? "it showed" : "they showed"} ${money(later.value)}; that ${Number(later.minutes_after_cutoff) > 0 ? "later" : "earlier"} read is not the cutoff's value.` : `This build holds no later read of ${totals.open === 1 ? "it" : "them"} either, so nothing on this page is a value for ${totals.open === 1 ? "that position" : "those positions"}.`}`
      : `Open ${money(floating)} on the ${positions(totals.open)} still open at the cutoff${latestSnapshot ? `, valued by the snapshot written ${sideText(latestMinutes)} it` : ""}.`;
  const windowSentence = win
    ? `Window: ${win.from_london} → ${win.to_london} Europe/London (${stamp(win.from_utc)} → ${stamp(win.to_utc)}), ${win.hours} hours. A trade is on this review when it was opened or closed inside that window, or was still open at its 21:00 cutoff; each trade appears once, inside its own account, and the pages follow account, then instrument, then entry time.`
    : "Window: the 24 hours to 21:00 London.";
  // Whether the records state a start for a lifetime row to open on: the definitions name the number of periods the
  // document actually holds, so a review whose records reach no further back than the day says four and not five.
  const hasLifetime = Boolean(periods && Array.isArray(periods.periods) && periods.periods.some(period => period && period.key === "lifetime"));
  // The method, once, in the place a reader goes to check it: what each figure counts, what it is not, and where it is
  // unavailable. The cover states the numbers and one short warning; this is the long form the rule asks to keep off it.
  const definitionsList = [
    windowSentence,
    // The periods, in the words the cover's table and each model's page are read in: what each window is, that a
    // trade is in one by the instant it closed, when a period is not stated at all, and which account stands outside one.
    `${hasLifetime ? "The five periods" : "The four periods"}. Daily is this review's own window; week to date opens at the 21:00 close of the Sunday before, month to date at the 21:00 close of the last day of the previous month, the rolling 30 days at the 21:00 close thirty days before this review's${hasLifetime ? ", and the lifetime of the records at the earliest instant any account's record in this build reaches" : ""}: each runs to the same cutoff, and each prints the hours it held. The month to date and the rolling window are different windows and normally open on different days: on 5 December the month opens on 30 November and the rolling 30 days on 5 November. A closed trade is in a period by the instant it closed. A day is always stated, and so is the lifetime where a record states a start for it to open on - a week, a month or a rolling 30 days only where every account's record reaches back to its first instant, and where one falls short the period is not stated - its reason printed in place of a smaller figure wearing the period's name.${hasLifetime ? " Lifetime is the reach of the records in this build and not an account's whole trading life: the day each account's record begins, whether that record is a bounded export and how many trades it holds in all are stated on the per-pair appendix page and in the case JSON beside this PDF. Where no record states a start, there is no lifetime row at all rather than one that opened where this build's reads happen to begin." : ""} The cTrader relay's longer periods are counted from the copier's own store, which holds the destination's closes over the thirty days it reads: each copy is matched by its source ticket to the stop that ticket was accepted with, and where the store does not reach back to a period's first instant the relay is named as not stated beside that period rather than counted for the part it holds.`,
    `The four accounts. The overall figures add the three FTMO lanes and the cTrader account the first lane is copied into - four accounts, each with its own money, its own executions and its own costs. A lane's trade and the copy it became are two accounts' results and both count; a copy recorded twice, a retried copy or a snapshot that lists one position twice counts once, and a position closed in parts is one trade.`,
    `Net realised P/L is the sum of every closed trade's net result on the account that held it, after commission, swap and the account's other recorded charges. Each account's money is kept in the currency its own record states${currency ? ` - all four declare ${currency}` : " - and unlike currencies are never added together"}; a conversion would be a new claim about the rate, and none is made here.`,
    `Net R is the sum of every closed trade's signed R, winners added and losers subtracted, after costs. It is summed position R: each position's own original risk is its denominator, whatever the position's size, so a five-R win on a small risk and a five-R win on a large one each add five - never a total profit over a total risk, an average risk, an account's balance or an account percentage return. One trade's R is its net result over the money it was placed at risk with: the distance from the stop it was accepted with to the price it actually filled at, times the instrument's contract size and the lot size, in the account's own money. Never a moved stop, never the current stop and never a target; each re-entry carries its own risk; a partial close counts once, its whole net over the risk it opened with. A copy's R is the copy's own - its own fill, its own size, its own commission and swap - over the risk it was placed at, which is the stop its source ticket was accepted with, evidenced by the copier's own store. Where any input is missing the trade's R is Unavailable and the overall Net R is Unavailable with it: a total over part of the night is not the night's result. Missing costs are not zero. Each model's page splits its Net R into the winners' R, the losers' R and what the charges took, and the appendix's ledger prints every position's fill, accepted stop, risk, money and R.`,
    `Win rate is wins over every closed trade across those accounts, after costs: a positive net result is a win, a negative one a loss, and zero at the account's money precision a break-even, which counts in the denominator. A position still open at the cutoff has decided nothing and is in neither figure.`,
    `Open P/L is a floating value at 21:00, stated only where a snapshot was written at the cutoff. Where none was, it is Unavailable - never zero, and never another instant's reading presented as the cutoff's. Realised and open money are never added together: one is money an account has taken, the other can still go either way.`,
    `The rule, and the two checks. The full M5 leave-and-reclaim sequence must be complete before entry: the level held by a close on the trade's side, left by a close at least one grid point beyond it, and reclaimed by a later close back across it, all three inside one trading session, and the dip need not begin after the previous exit. Each page states that sequence twice - at the fill, and at the instant the limit was placed - because those are different checks: a trade whose order rested before the reclaim closed can pass the first and fail the second, and its page is headed BEFORE PLACING NOT COMPLETE rather than valid.`,
    `What this is not. The pages are built from what each account published: its closed trades, the positions still open, the M5 candles beside them and the marked ladder. Nothing here proves a trade was live, causal or an edge, and nothing here reads the terminal, places an order or asks the broker anything.`
  ];
  const definitions = definitionsList.join(" ");
  const relaySentence = !relay
    ? "No copier document was supplied, so nothing here states whether any ticket reached the cTrader account."
    : !relay.available
      ? "The copier's document could not be read, so nothing here states whether any ticket reached the cTrader account."
      : `Lane ${relay.source_lane || "\u2014"} is mirrored into a cTrader account${relay.destination && relay.destination.login ? ` (#${relay.destination.login})` : ""}. Its copies are the fourth account on this review: their money and their R are in the overall figures, and each copy is stated on the lane ticket it came from. Its day is the copies that closed inside this window; its week to date, month to date and rolling 30 days are counted from the copier's own store, which reads thirty days of the destination account, and each of those copies is matched by its source ticket to the stop that ticket was accepted with.`;
  // The two coverage states, once, for the case JSON and anything set from this summary: which accounts' records reach the
  // cutoff and which reach only as far as their newest read. Kept out of the figures - no number is computed from it here -
  // because it is a statement about what the numbers cover, and the appendix and each account's notes say it in words.
  const coveredLanes = (Array.isArray(lanes) ? lanes : []).filter(lane => lane && lane.history_recovered && lane.history_recovered.coverage);
  const historyThrough = coveredLanes
    .map(lane => Date.parse(lane.history_recovered.coverage.history_through_utc || ""))
    .filter(Number.isFinite);
  const coverage = coveredLanes.length
    ? {
        cutoff_utc: win ? win.to_utc : null,
        history: {
          complete: coveredLanes.every(lane => lane.history_recovered.coverage.history_complete === true),
          through_utc: historyThrough.length ? new Date(Math.max(...historyThrough)).toISOString() : null,
          accounts: coveredLanes.map(lane => ({
            id: lane.id,
            complete: lane.history_recovered.coverage.history_complete === true,
            reason: lane.history_recovered.coverage.history_complete === true ? null : lane.history_recovered.coverage.reason || null
          }))
        },
        report: {
          complete: coveredLanes.every(lane => lane.history_recovered.coverage.report_complete === true),
          through_utc: win ? win.to_utc : null,
          accounts: coveredLanes.map(lane => ({
            id: lane.id,
            complete: lane.history_recovered.coverage.report_complete === true,
            last_read_utc: lane.history_recovered.coverage.history_through_utc || null,
            reads_covering_cutoff: lane.history_recovered.coverage.reads_covering_cutoff,
            reason: lane.history_recovered.coverage.report_complete === true ? null : lane.history_recovered.coverage.reason || null
          })),
          relay: relay && relay.coverage && relay.coverage.available === true
            ? { verified: relay.coverage.verified === true, read_utc: relay.coverage.read_utc, reason: relay.coverage.verified === true ? null : relay.coverage.reason }
            : null
        }
      }
    : null;
  return {
    window: win,
    generated_utc: meta.generatedAt || null,
    revised: meta.revised === true,
    preview: meta.preview || null,
    day_label: dayLabel,
    period_line: periodLine,
    lanes: laneRows,
    relay: relayRow,
    accounts,
    // The periods, once: the cover's comparison, each model's own rows and the mail's lines are all set from this
    // and from nothing else. `currency` is the one money the table is kept in, or null where the accounts do not share it.
    periods,
    // The per-pair win rates: the same periods, the pair as the row, one table for the accounts together and one each.
    pair_tables: pairTables,
    // The rolling thirty days against the thirty before them, per account, combined and per pair: the one comparison the
    // five periods cannot make. Null where the review holds no rolling window to compare against.
    trend,
    period_currency: periods ? periods.currency : null,
    period_currencies: periods ? periods.currencies : [],
    overall,
    figures,
    warning,
    // Whether any account's connection failed inside this window, as `lib/trade_review_connections.js` judged it: the
    // cover sets its banner and the mail its block from this one object, so a report of a night with a failure carries
    // the same sentences as its case JSON. Null where the build was given no connection history at all.
    connections: meta.connections || null,
    totals,
    r,
    r_headline: rHeadline,
    r_note: rNote,
    win_rate: winRate,
    gaps: evidenceGaps(rows, totals, relay),
    evidence,
    // A build taken before its own cutoff states how far its records actually reach, and says that the missing hours are
    // missing rather than zero. Null on a build taken after the cutoff, which is every complete daily review.
    provisional: meta.provisional || null,
    // The two coverage states behind the periods: the history's reach through its newest read, and the report's own window
    // through the cutoff, per account. Null where the recovered files state neither.
    coverage,
    badge,
    definitions,
    definitions_list: definitionsList,
    money_sentence: moneySentence,
    open_sentence: openSentence,
    relay_sentence: relaySentence
  };
}



// The preview filter: only the tickets named as `lane:ticket`, with each lane's counts and money recomputed from what is
// left. Nothing about a kept page changes; what changes is how many pages there are.
function onlyTickets(lanes, keys) {
  const wanted = new Set(keys);
  const seen = new Set();
  const kept = lanes.map(lane => {
    const cases = lane.cases.filter(entry => {
      const key = `${lane.id}:${entry.trade.ticket}`;
      if (!wanted.has(key)) return false;
      seen.add(key);
      return true;
    });
    return {
      ...lane,
      cases,
      ...caseTotals(cases),
      later_observation: null,
      // A preview keeps no lane's later_observation, so the open sentence on its cover names no reading either. A note
      // that named one would then point at a figure the build no longer states, so it is replaced by the note a lane with
      // no reading gets: the two sentences on one page have to agree about what this build holds.
      notes: (lane.notes || []).slice(),
      preview_total: lane.available ? lane.cases.length : 0
    };
  });
  return {
    lanes: kept,
    missing: keys.filter(key => !seen.has(key)),
    kept: kept.reduce((sum, lane) => sum + lane.cases.length, 0),
    total: kept.reduce((sum, lane) => sum + lane.preview_total, 0)
  };
}


// The gaps a reader has to be told about, collected into one paragraph on the cover rather than left in the per-lane
// notes. A document whose placement instants are unstated or whose relay record stops before the cutoff is still worth
// reading, and it is only honest if it says so where its sums are stated. Each sentence names the ticket and the
// artifact, so the next build knows what to look for. An open position with no 21:00 value is not listed here: the one
// sentence beneath the table already says it, and a second account of the same absence only invited a reader to compare
// two wordings of it.
function evidenceGaps(lanes, totals, relay) {
  const gaps = [];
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
    // The lanes that left no state are named after the count, and the verb stays singular: it is the lane's *state*
    // that is missing, not the lanes - "no trader state from ftmo-2, ftmo-3 was among the files this review was built
    // from", never "were".
    const stateLanes = [...new Set(unstated.map(entry => entry.lane))];
    gaps.push(`Whether the order rested before the sequence completed is NOT STATED for ${unstated.length} ticket${unstated.length === 1 ? "" : "s"} - ${byLane.join(", ")}: no trader state from ${stateLanes.join(", ")} was among the files this review was built from.`);
    // The same missing file costs the reader the re-entry mark, and a chart that simply carries no R leaves them asking
    // whether there was no re-entry or no evidence of one. The sentence says which, in the one place the review collects
    // what it cannot state - not under every chart, where the same absence would be printed once per page.
    gaps.push(`The charts for ${stateLanes.join(", ")} can mark no later re-entry: an R is drawn only from that lane's own placement row, and no such row is among the files this review was built from.`);
    // ...and what the account's own record still says, because a page with no R must not be read as a night with no later
    // entry. Counted for the lanes that supplied no state and closed a trade inside the window: a lane with placement rows
    // marks its own charts and states no limit here. The three places a later fill can fall are named separately, so
    // "outside the chart" is never printed as "none", and the missing rows stay the reason none is marked.
    const counted = stateLanes
      .map(id => lanes.find(lane => lane.id === id))
      .filter(lane => lane && lane.reentry_evidence && lane.reentry_evidence.state_supplied !== true && lane.reentry_evidence.exits > 0);
    if (counted.length) {
      const described = counted.map(lane => {
        const evidence = lane.reentry_evidence;
        const parts = [];
        if (evidence.inside_candles) parts.push(`${evidence.inside_candles} inside the candles these charts draw`);
        if (evidence.outside_candles) parts.push(`${evidence.outside_candles} after the exit but outside them`);
        if (evidence.after_cutoff) parts.push(`${evidence.after_cutoff} after the cutoff, on the next review's side of it`);
        return `${lane.id}: ${parts.length ? parts.join(" and ") : "none"}`;
      });
      const anyLater = counted.some(lane => {
        const evidence = lane.reentry_evidence;
        return evidence.inside_candles + evidence.outside_candles + evidence.after_cutoff > 0;
      });
      gaps.push(anyLater
        ? `The account's own record holds later fills on the same instrument and comment after those exits, counted once for each of these charts a fill follows (${described.join("; ")}), so a chart without an R is not a trade the account left alone: whether any of those fills was a re-entry is what the missing placement rows would say, and a placement that never filled would not appear in this record at all.`
        : `The account's own record holds no later fill on the same instrument and comment after any of those exits, and a placement that never filled would not appear in it: the missing placement rows are still what would say whether a re-entry was placed.`);
    }
  }
  // The lanes that did supply their own rows and still hold later fills no row classifies: the per-page sentence states
  // each one, and this is where the review collects them so the count is visible without turning every chart page.
  const unclassified = lanes
    .filter(lane => lane.available)
    .flatMap(lane => lane.cases
      .filter(entry => Array.isArray(entry.reentries_unmarked) && entry.reentries_unmarked.length)
      .flatMap(entry => entry.reentries_unmarked.map(fill => `${lane.id} ticket ${entry.trade.ticket}: a later fill at ${stamp(fill.filled_utc)} on ticket ${fill.ticket}, not marked because ${fill.reason}`)));
  if (unclassified.length) gaps.push(`${unclassified.length} later fill${unclassified.length === 1 ? "" : "s"} inside a trade's chart ${unclassified.length === 1 ? "is" : "are"} held by the account's own record and classified by no placement row (${unclassified.join("; ")}): no R is drawn for ${unclassified.length === 1 ? "it" : "them"}, and this review does not call ${unclassified.length === 1 ? "it" : "them"} a re-entry.`);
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

// --- the periods as a page prints them -------------------------------------------------------------------------------
//
// Every figure here is read from `summary.periods`, which is added up once in `summaryOf`. Nothing on a page counts a row,
// so the cover, each model's summary page and the mail cannot state different arithmetics of one night.
//
// A period that is not stated is printed as not stated, in words, with the reason - never as the smaller figure the rows
// happen to make. That is the same rule `trade_review_periods` applies to the arithmetic, kept at the printing end: a
// table is where a reader takes a number from, so a table is where the number's limits have to be.

// The window in the two instants it is made of, and the hours it actually held: a week that crosses the clock change is
// 169 hours, and the page says 169 rather than asserting seven times twenty-four.
function periodWindowText(period) {
  return `${period.from_day} ${hhmm(period.from_utc)}Z → ${period.to_day} ${hhmm(period.to_utc)}Z · ${period.hours} h`;
}

function periodWlb(tally) {
  return `${tally.wins}W · ${tally.losses}L${tally.breakevens ? ` · ${tally.breakevens}BE` : ""}`;
}

// The rate in a table's own column, where the wins and the closes already stand in columns of their own: the shared
// rounding of lib/trade_review_periods.js, without the counts repeated, so the cover's WTD cell and the per-pair page's
// WTD cell for the same set of trades read `37.3%` and not `37%` against `37.3% (19/51)`.
function periodRateText(tally) {
  return tally.win_rate.stated && Number.isFinite(Number(tally.win_rate.value))
    ? winRatePercent(tally.win_rate.wins, tally.win_rate.closed)
    : "—";
}

// The money and the R a period states, in the page's own vocabulary: a figure, or Unavailable where the period's rows are
// not whole. The reader of a table does not have to know which of the two rules produced Unavailable; the note under the
// table names the ticket or the account, and the case JSON names the reason.
function periodNetText(tally) {
  return tally.net === null ? "Unavailable" : money(tally.net);
}

function periodRText(tally) {
  return tally.r === null ? "Unavailable" : rText(tally.r);
}

// The same closed tickets counted before the venue's charges, as one figure: the secondary number the appendix and the
// mail quote beside the net one. Null where the period's rows do not all state one - a dash in a table of figures reads as
// a zero, and this is a figure the build either knows or does not know.
function periodBeforeText(tally) {
  const value = tally ? tally.r_before : null;
  return value === null || value === undefined || !Number.isFinite(Number(value)) ? null : rText(Number(value));
}

// Why a period is not stated, in one sentence: the accounts that cannot state it, each with its own reason, and the
// accounts that stand outside it - an account absent from the review is named too, because a table that silently holds
// three of four accounts is the omission the cover exists to stop.
function periodLimitText(period, { overall = true } = {}) {
  const coverage = period.coverage || {};
  const parts = [];
  const short = Array.isArray(coverage.short) ? coverage.short : [];
  if (short.length) {
    if (!overall) {
      // An account's own page is about that account, so its reason is stated without naming it again.
      parts.push(short.map(entry => entry.reason).join("; "));
    } else if (coverage.stated === false && short.length > 1 && short.every(entry => entry.reason === short[0].reason)) {
      // Every account is outside the period for one cause, which is one fact about the period rather than the same sentence
      // once per account: naming them all here would print the reason as many times as there are accounts in the review.
      //
      // The two causes are not the same fact. An account the caller put outside the period is not in it - a preview's rows
      // are a chosen few of the night's trades, and the period is over a set they are not. An account whose record is
      // shorter than the period is in it and cannot state it: the rolling thirty days is the period this happens on, where
      // every snapshot opens inside the window, and saying no account is in the period would name the wrong absence.
      const outOfPeriod = short.every(entry => entry.excluded === true);
      // The per-account reason is written about one account ("this account's snapshot"), and a sentence about the period as a
      // whole cannot say "this account" to a reader holding the review: where the shared cause is a record that falls short,
      // the same words are said about any account's snapshot. An excluded account's reason is a note about a set of rows, so
      // it is quoted as written.
      const shared = short.every(entry => entry.kind === "short") ? short[0].reason.replace(/\bthis account's\b/g, "any account's") : short[0].reason;
      parts.push(`${outOfPeriod ? "no account is in this period" : "no account can state this period"}: ${shared}`);
    } else {
      parts.push(short.map(entry => `${entry.name}: ${entry.reason}`).join("; "));
    }
  }
  if (overall) {
    const absent = Array.isArray(coverage.absent) ? coverage.absent : [];
    if (absent.length) parts.push(`${absent.map(entry => entry.name).join(", ")} published nothing, so ${absent.length === 1 ? "it is" : "they are"} not in this period`);
  }
  return parts.join(". ");
}

// The list a sentence names, in a reader's own words: "FTMO 1", "FTMO 1 and FTMO 2", "FTMO 1, FTMO 2 and FTMO 3".
function sentenceList(names) {
  const list = (Array.isArray(names) ? names : []).filter(Boolean).map(String);
  if (!list.length) return "";
  if (list.length === 1) return list[0];
  return `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}

// The one figure a period states over part of its accounts, and never as the period's own: R.
//
// A period's cash, its closed count and its win rate are stated wherever the accounts can state them, and a missing
// multiple is not a reason to blank any of the three. R is different: a copy with no evidenced original stop has no
// multiple, and a sum over the accounts that do have one is a subtotal. Printing it under the period's name would be the
// one figure a reader could take from the table and be wrong about, so the cell says Unavailable and this note says
// exactly what the subtotal is, over how many closed tickets and over which accounts.
function periodProseName(period) {
  if (!period) return "period";
  return period.key === "daily"
    ? "day"
    : period.key === "wtd"
      ? "week to date"
      : period.key === "mtd"
        ? "month to date"
        : period.key === "roll30"
          ? "rolling 30 days"
          : String(period.label || period.key).toLowerCase();
}

// One sentence per cause, naming every period it applies to: three periods that are short of the same account's R are one
// fact about the review, not the same paragraph three times under one table.
function periodRCoverageNotes(periods) {
  const groups = new Map();
  for (const period of Array.isArray(periods) ? periods : []) {
    const coverage = period && period.coverage;
    if (!coverage || coverage.stated === false || !coverage.r || coverage.r.stated !== false) continue;
    const signature = String(coverage.r.reason || "");
    const group = groups.get(signature) || { reason: coverage.r.reason, periods: [] };
    group.periods.push(period);
    groups.set(signature, group);
  }
  return [...groups.values()].map(group => {
    const labels = sentenceList(group.periods.map(periodProseName));
    const scopes = [];
    let anySubtotal = false;
    for (const period of group.periods) {
      const covered = period.coverage.r.covered || null;
      if (!covered || covered.whole !== true || covered.r === null || covered.r === undefined) continue;
      const accounts = Array.isArray(covered.accounts) ? covered.accounts : [];
      scopes.push(`${rText(Number(covered.r))} for the ${periodProseName(period)} over ${covered.rated} of ${covered.closed} closed ticket${covered.closed === 1 ? "" : "s"} on ${sentenceList(accounts)}`);
      anySubtotal = true;
    }
    const scope = anySubtotal
      ? `The subtotals this build can state are ${sentenceList(scopes)} - subtotals, never the periods' R.`
      : `No subtotal is stated for the ${labels} either: the ticket${group.periods.some(period => (period.coverage.r.missing_tickets || 0) > 1) ? "s" : ""} without an original risk ${group.periods.some(period => (period.coverage.r.missing_tickets || 0) > 1) ? "are" : "is"} inside the periods themselves.`;
    return `Net R is not stated for the ${labels}: ${group.reason}. ${scope} The cash, the closed counts and the win rates above count every account and are unaffected by it.`;
  });
}


// week and a month that leave the same account out are one sentence rather than two - and stated under the table rather
// than in the appendix, because a reader adding the day's cards together has to know the week's total is not that sum.
function periodOutsText(periods) {
  const groups = new Map();
  for (const period of Array.isArray(periods) ? periods : []) {
    // A period that states no figure needs no note about which accounts its total leaves out: the row itself says why it
    // holds none, and naming the same account twice on one page is the repetition this block exists to avoid.
    if (period && period.coverage && period.coverage.stated === false) continue;
    const out = period && period.coverage && Array.isArray(period.coverage.out) ? period.coverage.out : [];
    if (!out.length) continue;
    const signature = JSON.stringify(out.map(entry => [entry.id || entry.name, entry.reason]));
    const group = groups.get(signature) || { labels: [], out };
    group.labels.push(period.label);
    groups.set(signature, group);
  }
  return [...groups.values()].map(group => {
    const one = group.labels.length === 1;
    // Three or more labels read "WTD, MTD and Rolling 30 days"; two keep the plain "WTD and MTD" they have always had.
    const named = one ? group.labels[0] : `${group.labels.slice(0, -1).join(", ")} and ${group.labels[group.labels.length - 1]}`;
    return `${named} count${one ? "s" : ""} only the accounts that state ${one ? "it" : "them"}: ${group.out.map(entry => `${entry.name} (${entry.reason})`).join("; ")}.`;
  }).join(" ");
}

// The same limit in one line, for the page that has no room for the reason: which periods' Net R is not stated, and the
// account that cannot state the risk its copies were placed with. The long form above - the field that is absent, the
// copy it is absent from and the subtotal this build can state - is the appendix's, under the relay's own heading, and
// the cover and the mail point at it rather than printing it. Grouped the same way as the long form, so the periods it
// names are the periods that note explains.
function periodRCoverageShort(periods) {
  const groups = new Map();
  for (const period of Array.isArray(periods) ? periods : []) {
    const coverage = period && period.coverage;
    if (!coverage || coverage.stated === false || !coverage.r || coverage.r.stated !== false) continue;
    const accounts = Array.isArray(coverage.r.accounts) ? coverage.r.accounts.filter(Boolean) : [];
    const tickets = Number(coverage.r.missing_tickets) || 0;
    const signature = JSON.stringify([accounts, tickets]);
    const group = groups.get(signature) || { accounts, tickets, periods: [] };
    group.periods.push(period);
    groups.set(signature, group);
  }
  return [...groups.values()].map(group => {
    const labels = sentenceList(group.periods.map(periodProseName));
    const who = sentenceList(group.accounts) || "an account";
    if (!group.tickets) return `Net R is not stated for the ${labels}: ${who} states no original risk for its copies.`;
    return `Net R is not stated for the ${labels}: ${who} ${group.accounts.length === 1 ? "states" : "state"} no original risk on ${group.tickets} closed trade${group.tickets === 1 ? "" : "s"}.`;
  });
}

// The periods as one table. `rows` are the period objects themselves - the review's own from
// `summary.periods.periods`, or one account's own from `account.periods` - so one function prints the cover and
// every model's page, and both are read off the same numbers.
function periodTableHtml(periods, { caption = null, overall = true } = {}) {
  const list = Array.isArray(periods) ? periods.filter(Boolean) : [];
  if (!list.length) return "";
  // The label column holds "Rolling 30 days", so it is wide enough for the longest name rather than for the shortest.
  const head = `<tr><th style="width:96px">Period</th><th>Window</th><th style="width:62px" class="n">Closed</th><th style="width:118px">W / L / BE</th><th style="width:96px" class="n">Net P/L</th><th style="width:84px" class="n">Net R</th><th style="width:64px" class="n">Win rate</th></tr>`;
  const body = list.map(period => {
    const tally = period.tally;
    const stated = !period.coverage || period.coverage.stated !== false;
    const label = `<td class="pl">${esc(period.label)}</td>`;
    const window = `<td class="win">${esc(periodWindowText(period))}</td>`;
    if (!stated) {
      const reason = periodLimitText(period, { overall }) || (period.coverage && period.coverage.reason) || "not stated";
      return `<tr class="partial">${label}${window}<td colspan="5" class="na">Not stated — ${esc(reason)}</td></tr>`;
    }
    const net = periodNetText(tally);
    const r = periodRText(tally);
    const tone = value => (value === null ? "flat" : value < 0 ? "negative" : value > 0 ? "positive" : "flat");
    return `<tr>${label}${window}<td class="n">${tally.closed}</td><td>${esc(periodWlb(tally))}</td><td class="n ${tone(tally.net)}">${esc(net)}</td><td class="n ${tone(tally.r)}">${esc(r)}</td><td class="n">${esc(periodRateText(tally))}</td></tr>`;
  }).join("");
  return `<table class="periods">${caption ? `<caption>${esc(caption)}</caption>` : ""}<thead>${head}</thead><tbody>${body}</tbody></table>`;
}

// The three contributions a period's Net R is made of, as one small table: what the winners added, what the losers took,
// and what the venue's charges cost over the same tickets.
//
// The two gross columns are the positions' own R before the charges - the winners' contributions in one, the losers' in
// the other with their minus sign, because a reader has to be able to add the columns rather than work out which way each
// one runs. The cost column is not a remainder: it is each position's own signed charges divided by that position's own
// original risk, summed at full precision and rounded once, exactly as the two gross columns are. So the column states
// what the venue actually charged, can be checked against its statement, and takes the same from a small-risk position as
// from a large one. Each figure is rounded once from the full-precision sum, so a printed row can land a hundredth away
// from its printed Net R; the page says that in one line, and the ledger carries the unrounded figures the columns came
// from, where the three parts add exactly.
//
// The table states the day, the week, the month, the rolling 30 days - and the lifetime where the record dates one - for
// one account: it is the same periods as the table above it, over the same rows - so a model's page answers "why is that the Net R?" in one line per period and no
// prose.
function rSplitTableHtml(periods, { caption = "How Net R adds up" } = {}) {
  const list = Array.isArray(periods) ? periods.filter(period => period && period.tally) : [];
  if (!list.length) return "";
  const tone = value => (value === null || value === undefined ? "flat" : value < 0 ? "negative" : value > 0 ? "positive" : "flat");
  const cell = value => (value === null || value === undefined ? "Unavailable" : rText(Number(value)));
  const residues = [];
  const body = list.map(period => {
    const tally = period.tally;
    const label = `<td class="pl">${esc(period.label)}</td>`;
    if (period.coverage && period.coverage.stated === false) {
      return `<tr class="partial">${label}<td colspan="4" class="na">Not stated — ${esc(period.coverage.reason || "this period is not stated")}</td></tr>`;
    }
    const stated = [tally.r_positive, tally.r_negative, tally.r_cost, tally.r].every(value => value !== null && value !== undefined);
    if (stated) {
      const printed = round(Number(tally.r_positive) + Number(tally.r_negative) + Number(tally.r_cost), 2);
      if (Math.abs(printed - Number(tally.r)) >= 0.005) residues.push(period.label);
    }
    return `<tr>${label}<td class="n ${tone(tally.r_positive)}">${esc(cell(tally.r_positive))}</td><td class="n ${tone(tally.r_negative)}">${esc(cell(tally.r_negative))}</td><td class="n ${tone(tally.r_cost)}">${esc(cell(tally.r_cost))}</td><td class="n ${tone(tally.r)}"><b>${esc(cell(tally.r))}</b></td></tr>`;
  }).join("");
  const reasons = [...new Set(list.filter(period => period.tally.r_split).map(period => period.tally.r_split))];
  const head = `<tr><th>Period</th><th class="n" style="width:118px">Positive gross R</th><th class="n" style="width:118px">Negative gross R</th><th class="n" style="width:112px">Cost adjustment R</th><th class="n" style="width:92px">Net R</th></tr>`;
  const rounding = residues.length
    ? ` Each figure is rounded once from the full-precision sum, so the printed columns can differ from the printed Net R by 0.01R (${esc(residues.join(", "))}); the ledger carries the unrounded figures, and at full precision the three parts add exactly to Net R.`
    : " Each figure is rounded once from the full-precision sum, and at full precision the three parts add exactly to Net R.";
  return `<h2 class="split-head">${esc(caption)}</h2>
    <table class="r-split"><thead>${head}</thead><tbody>${body}</tbody></table>
    <p class="period-note">Each position's R is its own net result over its own original risk. The cost adjustment is each position's own signed charges over that same risk, summed: a 0.07R cost takes the same from this column whether it fell on a 5.00R win or a 9.00R win, whatever the cash behind each. Positive and negative R are added together after costs, never weighted by cash value.${rounding}${reasons.length ? ` The split cannot be stated: ${esc(reasons.join("; "))}.` : ""}</p>`;
}

// One period's instruments: the rows that have to add up to the period's own figures, and - where they do not - the fault
// stated on the page rather than left for a reader to find by addition. `wide` adds the two columns a model's page has room
// for: the rate each instrument's closed trades came to, and the positions still open at the cutoff (which only the day can
// state, because only the day has a cutoff of its own).
//
// `overall` says whose period this table is. Over the review's accounts together, an unstated period has to name each
// account that cannot state it - a reader has no other page to turn to for which one it is. A model's own page is about
// that model, so its reason is stated without repeating the account's name as if it were news.
function instrumentTableHtml(period, { wide = false, overall = true } = {}) {
  if (!period) return "";
  const rows = Array.isArray(period.instruments) ? period.instruments : [];
  const stated = !period.coverage || period.coverage.stated !== false;
  // Only the day has a cutoff of its own, so only the day can state a position as open: the week, the month and the
  // rolling 30 days are read afterwards, in one pass over the record, and a column of dashes there would be read as
  // "nothing was open".
  const openColumn = wide && period.key === "daily";
  const span = 5 + (wide ? 1 : 0) + (openColumn ? 1 : 0);
  const head = `<tr><th>Instrument</th><th class="n" style="width:${wide ? 56 : 44}px">Closed</th><th style="width:${wide ? 108 : 96}px">W / L / BE</th><th class="n" style="width:${wide ? 88 : 78}px">Net P/L</th><th class="n" style="width:${wide ? 76 : 66}px">Net R</th>${wide ? `<th class="n" style="width:64px">Win rate</th>` : ""}${openColumn ? `<th class="n" style="width:44px">Open</th>` : ""}</tr>`;
  const tone = value => (value === null ? "flat" : value < 0 ? "negative" : value > 0 ? "positive" : "flat");
  const cells = tally => `<td class="n">${tally.closed}</td><td>${esc(periodWlb(tally))}</td><td class="n ${tone(tally.net)}">${esc(periodNetText(tally))}</td><td class="n ${tone(tally.r)}">${esc(periodRText(tally))}</td>${wide ? `<td class="n">${esc(periodRateText(tally))}</td>` : ""}${openColumn ? `<td class="n">${tally.open === null ? "—" : tally.open}</td>` : ""}`;
  const bodyText = !stated
    ? `<tr><td colspan="${span}" class="na">Not stated — ${esc(periodLimitText(period, { overall }) || (period.coverage && period.coverage.reason) || "not stated")}</td></tr>`
    : rows.length === 0
      ? `<tr><td colspan="${span}" class="na">No trade closed in this period.</td></tr>`
      : rows.map(row => `<tr><td>${esc(row.label)}</td>${cells(row.tally)}</tr>`).join("");
  // The total row is the period's own figure, printed beside the rows that make it: a reader can add the column and find it,
  // which is what `reconciles` asserts in the arithmetic and this row states on the page.
  const total = stated && rows.length
    ? `<tr class="total"><td>${esc(period.label)} total</td>${cells(period.tally)}</tr>`
    : "";
  return `<table class="instruments${wide ? " wide" : ""}"><thead>${head}</thead><tbody>${bodyText}${total}</tbody></table>`;
}

// The same table for each period, side by side on the cover and stacked on a model's page: one function, so the four
// accounts' instruments and one account's instruments are the same arithmetic in the same columns.
//
// `wide` is for a panel that has the page to itself - the cover's day, a model's page, the relay's page, the appendix's
// longer periods - and adds the rate each instrument's closed trades came to, plus the cutoff's open count for the day.
// A single panel takes the whole width (`single`), because a seven-column table in a third of the page is a column of
// truncated instrument names; a narrow panel keeps the five columns it can print at a legible size.
function instrumentGridHtml(periods, { stacked = false, wide = false, overall = true } = {}) {
  const list = Array.isArray(periods) ? periods.filter(Boolean) : [];
  if (!list.length) return "";
  const panels = list.map(period => `<div class="pi">
      <h3>${esc(period.label)} · ${esc(period.from_day)} → ${esc(period.to_day)}</h3>
      ${instrumentTableHtml(period, { wide: stacked || wide, overall })}
    </div>`).join("");
  return `<div class="period-instruments${stacked ? " stack" : ""}${list.length === 1 ? " single" : ""}">${panels}</div>`;
}

// What a block of period rows is called, in one phrase: the five where the lifetime of the records is one of them, and
// the four where the records state no reach for a fifth to open on. One function, so the cover's caption, each model's
// caption, the appendix's heading and the mail's own line cannot name different numbers of periods for one review.
function periodRunText(periods) {
  // The prose name of each window, by way of its key: a table's column heading is short enough to sit over a column
  // ("Daily", "WTD") and too short to read as prose, and the two windows that are initialisms in a heading are whole
  // phrases in a sentence. "Lifetime" alone reads as the account's whole life rather than as the reach of its record,
  // which is the one way this period can be over-read; everywhere it is named in a sentence it is named in full.
  const PROSE = {
    daily: "the day",
    wtd: "the week to date",
    mtd: "the month to date",
    roll30: "the rolling 30 days",
    lifetime: "the lifetime of the records"
  };
  const names = (Array.isArray(periods) ? periods : [])
    .filter(Boolean)
    .map(period => {
      if (period.key && PROSE[period.key]) return PROSE[period.key];
      const label = String(period.label || "").trim();
      return label ? `the ${label.toLowerCase()}` : null;
    })
    .filter(Boolean);
  if (!names.length) return "";
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function periodsHeading(periods) {
  const run = periodRunText(periods);
  return run ? run.charAt(0).toUpperCase() + run.slice(1) : "";
}

// Which columns of a per-pair table are printed, and which are not stated for this scope. A period a scope cannot state
// is named in a sentence under the table rather than printed as a column of dashes: in this table a dash already means
// something else - that this pair made no close in that period - and one mark for two statements is how a quiet period
// comes to be read as a withheld one, or the other way round.
function pairRateColumnsOf(table, periods) {
  const columns = table && Array.isArray(table.periods) ? table.periods : [];
  const list = Array.isArray(periods) ? periods.filter(Boolean) : [];
  const stated = [];
  const out = [];
  columns.forEach((column, index) => {
    const period = list.find(entry => entry.key === column.key) || null;
    if (period && period.coverage && period.coverage.stated === false) {
      out.push({
        key: column.key,
        label: column.label,
        reason: periodLimitText(period) || (period.coverage && period.coverage.reason) || "not stated"
      });
    } else {
      stated.push({ key: column.key, label: column.label, index });
    }
  });
  return { stated, out };
}

// One per-pair win-rate table: the pairs as rows, the periods as columns, and the period's own rate beneath its rows.
//
// The cells are the pair's own rate over that period's closed trades, in the vocabulary `pairRateCell` states: the rate
// with the wins and the closes it came from, or a dash where the pair made no close. The row under them is the period's
// own rate - the figure the cover and every model's page print for that period - so a reader adding a column up finds
// the total waiting rather than having to take it on trust.
//
// That foot is read through `pairRateCell` like every cell above it, so the two vocabularies cannot part company: a
// period that closed nothing reads a dash in the foot as it does in the column of dashes over it, and Unavailable is
// kept for the period that closed trades and cannot rate them. Reading the tally's own `win_rate.text` printed
// Unavailable under a whole column of dashes on the relay's quiet week.
function pairRateTableHtml(table, periods, { overall = true } = {}) {
  const rows = table && Array.isArray(table.rows) ? table.rows : [];
  const columns = pairRateColumnsOf(table, periods);
  if (!rows.length || !columns.stated.length) return "";
  const list = Array.isArray(periods) ? periods.filter(Boolean) : [];
  const head = `<tr><th>Pair</th>${columns.stated.map(column => `<th class="n">${esc(column.label)}</th>`).join("")}</tr>`;
  const body = rows.map(row => `<tr><td class="pl">${esc(row.label)}</td>${columns.stated.map(column => {
    const cell = row.cells[column.index] || { rated: false, text: "\u2014" };
    return `<td class="n${cell.rated ? "" : " dash"}">${esc(cell.text)}</td>`;
  }).join("")}</tr>`).join("");
  const total = `<tr class="total"><td>All closed trades</td>${columns.stated.map(column => {
    const period = list.find(entry => entry.key === column.key) || null;
    const cell = pairRateCell(column.key, period ? period.tally : null);
    return `<td class="n${cell.rated ? "" : " dash"}">${esc(cell.text)}</td>`;
  }).join("")}</tr>`;
  const notes = columns.out.map(column => `${column.label} is not stated${overall ? " for the review" : " for this account"}: ${column.reason}`);
  return `<table class="pairs"><thead>${head}</thead><tbody>${body}${total}</tbody></table>${
    notes.length ? `<p class="period-note">${esc(sentencesOf(notes))}</p>` : ""}`;
}

// The lifetime's own sentence, from the period's `records`: where the window opened and how far back each account's
// record reaches behind it. A lifetime read as "since the accounts began" is the one way this row can mislead, so the
// page states the reach beside the figures rather than leaving it to be inferred from a count.
function lifetimeReachText(period, { accounts = [] } = {}) {
  const records = period && period.records ? period.records : null;
  if (!records) return "";
  const rows = Array.isArray(records.accounts) ? records.accounts : [];
  const reach = rows
    .filter(entry => entry && entry.from_utc)
    .map(entry => {
      const account = accounts.find(item => item && item.id === entry.id) || null;
      const name = account ? account.name : entry.name || entry.id;
      const trades = entry.trades === null || entry.trades === undefined ? null : `${entry.trades} trade${Number(entry.trades) === 1 ? "" : "s"}`;
      const limit = entry.truncated && entry.window_days
        ? ` (a ${entry.window_days}-day export)`
        : entry.truncated
          ? " (a bounded export)"
          : "";
      const parts = [trades, entry.recovered ? "recovered history" : null].filter(Boolean).join(", ");
      return `${name} from ${dayMonth(entry.from_utc)}${limit}${parts ? ` (${parts})` : ""}`;
    });
  const opened = records.earliest_from_utc ? ` The lifetime opens on ${stamp(records.earliest_from_utc)}, the earliest instant any record in this build reaches, and runs to this review's cutoff.` : "";
  return opened && reach.length ? `${opened} Each account's lifetime is its own record to that cutoff: ${reach.join("; ")}.` : opened;
}

// One model's own page: the same periods as the cover, over this account alone, and its instruments period by
// period. It sits immediately before the account's trade pages, so a reader who wants to know what the model did this
// week reads it here and then turns through the trades it is made of - and every figure on it is the figure the cover's
// period rows already carry for that account.
function modelSummaryHtml(account, { summary, meta, index, total }) {
  const win = summary.window;
  const periods = Array.isArray(account.periods) ? account.periods : [];
  const daily = periods.find(period => period.key === "daily") || null;
  const generatedAt = meta.generatedAt || summary.generated_utc;
  const notes = (account.notes || []).filter(note => !note.quiet).map(note => note.text);
  const quiet = (account.notes || []).filter(note => note.quiet).map(note => note.text);
  // The account's own limits: which of its periods it cannot state. The words are the coverage block's own, because the
  // cover is set from the same block for the four accounts together.
  const limits = periods
    .filter(period => period.coverage && period.coverage.stated === false)
    .map(period => `${period.label} is not stated for this account: ${period.coverage.reason}`);
  if (!account.available) limits.unshift("This account published no record for the review, so it states no period at all.");
  const instruments = periods.length ? instrumentGridHtml(periods, { stacked: true, overall: false }) : "";
  // The two figures the table cannot hold: this account's day in tickets (what was entered, what closed, what the cutoff
  // caught), and the same closed tickets counted before the venue's charges. Both are the account's own - `account.counts`
  // and the tallies the four rows were printed from - so neither is counted a second time here.
  const counts = account.counts || { entered: 0, closed: 0, open: 0 };
  // The open figure and the instant it belongs to, in one sentence: a lane read at 21:00:21 is stated as that read - the
  // 9 December build called the same +4.76 "valued at 4.76" and a reader took it for 21:00's own valuation.
  const readOf = account.floating_read || null;
  const when = !readOf
    ? ":"
    : readOf.exact_at_cutoff
      ? " at the cutoff:"
      : `, read ${clock(readOf.read_utc)} (${offsetText(readOf.seconds_after_cutoff)} the cutoff):`;
  const openClause = counts.open
    ? ` The ${counts.open === 1 ? "position" : "positions"} still open at the cutoff ${counts.open === 1 ? "is" : "are"} ${readOf && !readOf.exact_at_cutoff ? "stated at" : "valued at"} ${account.floating === null || account.floating === undefined ? "Unavailable" : money(account.floating)}${account.floating === null || account.floating === undefined ? ":" : when} floating, not realised, and out of every figure on this page.`
    : "";
  const dayLine = `This account's day: ${counts.entered} entered · ${counts.closed} closed · ${counts.open} open at the cutoff.${openClause}`;
  const split = rSplitTableHtml(periods);
  const detail = [
    account.label ? esc(account.label) : null,
    account.detail ? esc(account.detail) : null,
    account.currency ? esc(account.currency) : null,
    account.r_complete === false ? "one or more of its closed tickets states no R" : null
  ].filter(Boolean).join(" · ");
  return `<section class="page model">
    <header class="top">
      <div>
        <div class="kicker">${esc([account.id, win ? win.day : null, "model summary"].filter(Boolean).join(" · "))}</div>
        <h1>${esc(account.name)}${account.label ? ` <span class="dir">${esc(account.label)}</span>` : ""}</h1>
        <div class="sub">${esc(`${summary.day_label} · ${daily ? periodWindowText(daily) : "no period stated"}`)}</div>
      </div>
      <div class="headright">
        <div class="built">Built ${esc(stamp(generatedAt))}<br/>${esc(detail || "the account's own record")}</div>
      </div>
    </header>
    <div class="cover-body" style="display:block">
      ${periodTableHtml(periods, { caption: `${account.name}, over ${periodRunText(periods) || "the periods this account states"}`, overall: false })}
      <p class="period-note">${esc(dayLine)}</p>
      ${split}
      ${limits.length ? `<p class="evidence">${esc(sentencesOf(limits))}</p>` : ""}
      ${instruments}
      ${quiet.length ? `<p class="note">${esc(sentencesOf(quiet))}</p>` : ""}
      ${notes.length ? `<p class="note">${esc(sentencesOf(notes))}</p>` : ""}
      <p class="note">The trades behind these periods follow on the next pages; the cover's own rows are these four accounts added together.</p>
    </div>
    <footer>
      <span>${esc(`read-only · built ${stamp(generatedAt)}`)}</span>
      <span>${esc(index && total ? `page ${index} of ${total}` : "")}</span>
    </footer>
  </section>`;
}

// The cover: the day, the four figures and the four accounts. One clean page - a title, the date, one reporting-period
// line, the night's four figures and a card per account, with one short evidence line under them. The method, the gaps
// and the per-ticket detail are in the appendix and the case JSON, and the mail is set from this same summary, so the two
// documents can never state different numbers for one night.
// An account's Net R as its card prints it: the account's own figure where every closed ticket on it states one, and the
// scope it actually covers where one does not. A sum over two of three closed trades is not the account's Net R, and a
// figure printed under the account's name without its scope is the partial total this rule exists to keep off the page.
function accountRText(account) {
  const r = account && account.r ? account.r : { after: null, count: 0, before: null };
  if (r.after === null) return "Unavailable";
  const closed = Number(account.counts ? account.counts.closed : 0) || 0;
  return account.r_complete === true || r.count >= closed ? rText(r.after) : `${rText(r.after)} over ${r.count} of ${closed} closed`;
}

// The sentence a revised presentation opens with, in the page's banner, the mail and the case JSON. A caller that knows
// what it changed says so in its own words; without one the build states the only thing any revision can carry: the same
// window, the same tickets and the same money, with every difference from the first copy stated on the page it is on.
function revisionSentence(day, note = null) {
  const given = note === null || note === undefined ? "" : String(note).trim();
  if (given) return given;
  return `This is the ${day} window again: the same tickets and the same money, rebuilt. Where a figure reads differently from the first copy, the page it is on says why, and no trade was re-assessed.`;
}

// --- the connection banner ------------------------------------------------------------------------------------------
//
// One failure reads the same in three places: the red block at the top of the cover, the block at the top of the mail,
// and the line this run logs. The words are made once, here, out of the verdict the lib states, so one outage is never
// described two ways and the account, the span, the duration and the missed trades cannot drift apart between them. A
// period the verdict calls healthy raises nothing at all: no banner, no block, no tag on the subject.

// A stretch's length in the units a reader thinks in: minutes under an hour, hours and minutes above it. Stated to the
// rounded minute, because an outage's start and end are true to the second and its length to the second is noise.
function connectionDuration(ms) {
  const minutes = Math.round(Number(ms) / 60000);
  if (!Number.isFinite(minutes)) return null;
  if (minutes < 1) return "under a minute";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours ? `${hours} h ${String(rest).padStart(2, "0")} min` : `${minutes} min`;
}

// What is known about the trades the stretch cost: a count the record proves, or the word unverified with the reason the
// lib reached it - a store that keeps only its newest rows cannot say a stretch held none, and zero printed there would
// be a claim the record does not make.
function connectionMissedText(alert) {
  if (alert.missed_trades === "unverified") return `Trades missed: unverified${alert.missed_basis ? ` - ${alert.missed_basis}.` : "."}`;
  if (alert.missed_trades === null || alert.missed_trades === undefined) return "";
  if (Number(alert.missed_trades) === 0) return "Trades missed: none confirmed - the trader's own placement rows show no unanswered signal and no refusal for a disconnected terminal inside it.";
  const n = Number(alert.missed_trades);
  return `Trades confirmed missed: ${n}${Array.isArray(alert.missed_rows) && alert.missed_rows.length ? ` (${alert.missed_rows.map(row => `${row.symbol || "a signal"} ${stamp(row.at_utc)}`).join("; ")})` : ""}.`;
}

// One alert as a sentence: the account, what the evidence called it, when it began and whether it was restored, how long
// it lasted, and what is confirmed about the trades inside it.
function connectionAlertSentence(alert) {
  const name = alert.account_name || alert.account || "the account";
  const label = String(alert.kind_label || alert.kind || "connection failure").toLowerCase();
  const open = alert.still_down === true || alert.still_dark === true;
  const duration = connectionDuration(alert.duration_ms);
  const span = alert.from_utc
    ? open
      ? `from ${stamp(alert.from_utc)}${duration ? ` for ${duration}` : ""}, not restored by the report's cutoff`
      : `from ${stamp(alert.from_utc)} to ${stamp(alert.to_utc)}${duration ? ` (${duration})` : ""}, restored`
    : `${alert.last_down_utc ? `its read at ${stamp(alert.last_down_utc)} states it is not connected` : "it states it is not connected"}, and no archived read dates the start`;
  const before = alert.began_before_period ? ", already down when the period opened" : "";
  const head = `${name}: ${label}, ${span}${before}.`;
  const missed = connectionMissedText(alert);
  return `${head}${missed ? ` ${missed}` : ""}`;
}

function connectionAlertLines(report) {
  const alerts = report && Array.isArray(report.alerts) ? report.alerts : [];
  return alerts.map(connectionAlertSentence);
}

// The heading, and the one sentence that says why a reader is being told: these figures cannot speak for the minutes a
// stretch covers, so they are stated beside them rather than left for the reader to notice.
function connectionAlertHeadline(report) {
  const n = report && Number.isFinite(Number(report.count)) ? Number(report.count) : 0;
  return `Connection alert - ${n} connection failure${n === 1 ? "" : "s"} in this reporting period`;
}

function connectionAlertNote(report) {
  const source = report && report.source === "history"
    ? "Read from the publisher's own archive: one sample per published commit, the stretches with no read judged against the account's publication cadence and its own trades."
    : "No archived read was supplied for this build, so only the snapshots in hand were read and no stretch is dated.";
  return `The figures on these pages cannot speak for the minutes a stretch covers: a signal that came while the terminal was disconnected left no trade here, and the trades missed are counted only where the record can prove them. ${source}`;
}

// The cover's form of it: the first element of the body, full width, boxed and tinted red. Returns "" when the period
// was healthy, which is what keeps the block off the page entirely rather than printing it empty.
function connectionAlertHtml(report) {
  const alerts = report && Array.isArray(report.alerts) ? report.alerts : [];
  if (!alerts.length) return "";
  const items = connectionAlertLines(report).map(line => `<li>${esc(line)}</li>`).join("");
  return `<div class="connection-alert">
        <div class="ca-head">${esc(connectionAlertHeadline(report))}</div>
        <ul>${items}</ul>
        <div class="ca-note">${esc(connectionAlertNote(report))}</div>
      </div>`;
}

// The mail's form of it, in inline styles because several clients drop a <style> block: the same heading, the same
// sentences, the same note, and a row of its own above the header so the first thing on a phone's screen is the failure.
function connectionAlertEmailHtml(report, { ink, mid, stop, sans }) {
  const alerts = report && Array.isArray(report.alerts) ? report.alerts : [];
  if (!alerts.length) return "";
  const items = connectionAlertLines(report)
    .map(line => `<div style="font:400 12px/1.45 ${sans};color:${ink};padding-top:4px;">&bull;&nbsp;${esc(line)}</div>`)
    .join("");
  return `<tr><td style="padding:18px 20px 0;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;background:#fbeeee;border:1px solid ${stop};border-left:4px solid ${stop};">
            <tr><td style="padding:9px 11px 10px;">
              <div style="font:700 11px/1.4 ${sans};letter-spacing:.08em;text-transform:uppercase;color:${stop};">${esc(connectionAlertHeadline(report))}</div>
              ${items}
              <div style="font:400 11px/1.45 ${sans};color:${mid};padding-top:6px;">${esc(connectionAlertNote(report))}</div>
            </td></tr>
          </table>
        </td></tr>`;
}

// The accounts the connection monitor reads and the verdict over them, in the order the cover states its accounts: every
// enabled lane, then the relay. A parked lane publishes nothing, so it has no archive to read and no stretch to state -
// the same rule the recovery script applies to the archive, so the two sides agree on which accounts can fail. The
// lanes' own record is what makes a stretch a verdict: the snapshot's statement of its terminal, every fill and close
// instant it holds, and the trader state's placement rows, which are the only count of the signals an outage cost.
function connectionReportOf({ lanes, relay, history = null, win, nowMs = Date.now(), log = () => {} }) {
  const accounts = [];
  for (const lane of Array.isArray(lanes) ? lanes : []) {
    if (!lane || !lane.id || lane.enabled === false) continue;
    const match = /^ftmo-(\d+)$/i.exec(String(lane.id));
    accounts.push({
      id: lane.id,
      name: match ? `FTMO ${match[1]}` : String(lane.id),
      kind: "lane",
      connected: typeof lane.connected === "boolean" ? lane.connected : null,
      snapshot_utc: lane.snapshot_utc || null,
      trade_instants: Array.isArray(lane.trade_instants) ? lane.trade_instants : [],
      state: lane.connection_state || { supplied: false, store_from_ms: null, missed: [] }
    });
  }
  if (relay) {
    // The relay's stretches are decided by the copier's own heartbeat and its last successful poll, not by trades, so no
    // instants are handed over: a gap in its polls is the copier's own statement about itself.
    accounts.push({
      id: "relay",
      name: "cTrader relay",
      kind: "relay",
      connected: typeof relay.connected === "boolean" ? relay.connected : null,
      snapshot_utc: relay.generated_utc || null,
      trade_instants: [],
      state: { supplied: false, store_from_ms: null, missed: [] }
    });
  }
  const report = connectionAlerts({
    history: history || null,
    accounts,
    period: { from_ms: Number(win.from_ms), to_ms: Number(win.to_ms) },
    nowMs
  });
  log(report.count
    ? `connection monitor: ${report.count} failure${report.count === 1 ? "" : "s"} in this period, from ${report.source === "history" ? `the archive (${accounts.filter(account => account.kind === "lane").length + 1} accounts walked)` : "the snapshots in hand"}`
    : `connection monitor: no failure in this period across ${report.accounts.length} account${report.accounts.length === 1 ? "" : "s"} (${report.source === "history" ? "archive walked" : report.source === "current" ? "snapshots in hand" : "nothing to read"})`);
  for (const alert of report.alerts) log(`  ! ${connectionAlertSentence(alert)}`);
  return report;
}

// --- page one's dashboard: the day by account, the day by instrument, and the rolling 30 days against the 30 before -----
//
// Three panels under the four figures. Every cell is read off `summary.periods` and `summary.trend`: the account rows are
// the daily period's own per-account rows, so they add to the day's total row and to the figures above it, and the
// comparison is the object the case JSON carries, so a reader can check every cell of it without re-deriving a window.
// Nothing here counts anything of its own, and a figure the record cannot state is the word for it, never a nought.

// One side of a comparison: the window's money, and under it the count, the rate and the multiple behind it. A window
// with no closed trade says that rather than printing a rate over nothing; a side the record cannot state is one word.
function trendSideCell(side) {
  if (!side || side.net === null || side.net === undefined) return `<td class="n flat">Unavailable</td>`;
  const tone = side.net < 0 ? "negative" : side.net > 0 ? "positive" : "flat";
  const parts = [`${side.closed} closed`];
  if (side.closed) {
    parts.push(side.rate_text);
    if (side.r !== null && side.r !== undefined) parts.push(rText(side.r));
  }
  return `<td class="n ${tone}">${esc(money(side.net))}<div class="dash-sub">${esc(side.closed ? parts.join(" · ") : "no closed trade")}</div></td>`;
}

// What the two windows came to apart: the money first, then the multiple and the rate in their own units - R in R and the
// rate in points of it, which is the only way a 2.4-point gain is not read as 2.4%. A comparison that cannot be stated
// is a dash, which in this table already means "not stated" and never a nought.
function trendDeltaCell(entry) {
  if (entry.net_delta === null || entry.net_delta === undefined) return `<td class="n flat">—</td>`;
  const parts = [];
  if (entry.r_delta !== null && entry.r_delta !== undefined) parts.push(rText(entry.r_delta));
  if (entry.rate_delta_pp !== null && entry.rate_delta_pp !== undefined) {
    parts.push(`${entry.rate_delta_pp > 0 ? "+" : entry.rate_delta_pp < 0 ? "\u2212" : ""}${Math.abs(entry.rate_delta_pp).toFixed(1)} pp`);
  }
  const tone = entry.net_delta < 0 ? "negative" : entry.net_delta > 0 ? "positive" : "flat";
  return `<td class="n ${tone}">${esc(money(entry.net_delta))}${parts.length ? `<div class="dash-sub">${esc(parts.join(" · "))}</div>` : ""}</td>`;
}

// A list of names as one English phrase: two accounts read "FTMO 2 and FTMO 3", three read "a, b and c".
function namesText(names) {
  const list = (Array.isArray(names) ? names : []).filter(Boolean).map(String);
  return list.length <= 1 ? list[0] || "" : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}

// The rolling 30 days against the 30 days before them, as a picture: one bar per comparison, its length the size of the
// change and its colour the direction, with the two windows' own money beside the name so a bar read on its own is still
// readable. The figures behind every bar - each window's closed count, win rate, Net R and the change in each of them -
// are the appendix's table (`trendAppendixHtml`), and the note under the picture says which page that is, so the cover
// shows the comparison and the appendix holds the accounting.
//
// The scope is the pairs', and the label's job is to say so. A pair's two windows are the sum of the accounts that trade
// it, so the comparison is counted over the accounts whose records state both windows - on the 25 December review FTMO 1
// and the cTrader relay, FTMO 2 and FTMO 3 publishing a record that opens inside the earlier window. `pairs.scope` is the
// lib's verdict, so the label is set from it rather than typed here, and an account's own bar is drawn only where it is
// stated.
function trendPanelHtml(trend, { accounts = [], appendixPage = null } = {}) {
  const rows = trend && Array.isArray(trend.accounts) ? trend.accounts : [];
  const overall = trend ? trend.overall : null;
  const pairs = trend ? trend.pairs || null : null;
  const pairRows = pairs && pairs.stated && Array.isArray(pairs.rows) ? pairs.rows : [];
  const scope = pairs && pairs.scope ? pairs.scope : null;
  if (!rows.length || !overall || !pairRows.length) return "";
  const stated = rows.filter(entry => entry.stated);
  const short = rows.filter(entry => !entry.stated);
  const tone = value => (value === null || value === undefined ? "flat" : value < 0 ? "negative" : value > 0 ? "positive" : "flat");
  // One scale for the whole picture, so two bars can be compared by their length: the widest change fills half the track.
  const widest = Math.max(0, ...[...stated.map(entry => entry.net_delta), ...pairRows.map(row => row.net_delta)]
    .filter(value => value !== null && value !== undefined && Number.isFinite(Number(value)))
    .map(value => Math.abs(Number(value))));
  const moneySide = side => (side && side.net !== null && side.net !== undefined ? money(side.net) : "no closed trade");
  const barRow = entry => {
    const value = entry.net_delta;
    const width = widest > 0 && value !== null && value !== undefined ? Math.max(0.8, (Math.abs(Number(value)) / widest) * 50) : 0;
    const fill = width ? `<div class="bar-fill ${tone(value)}" style="${Number(value) < 0 ? "right:50%;" : "left:50%;"}width:${width.toFixed(2)}%;"></div>` : "";
    return `<div class="bar-row">
        <div class="bar-name">${esc(entry.label || entry.name)}<div class="dash-sub">${esc(`now ${moneySide(entry.now)} · before ${moneySide(entry.before)}`)}</div></div>
        <div class="bar-track"><div class="bar-zero"></div>${fill}</div>
        <div class="bar-val ${tone(value)}">${esc(value === null || value === undefined ? "not stated" : money(value))}</div>
      </div>`;
  };
  // What an account that cannot state the earlier window says here: its name and the day its record opens, which is the
  // fact behind the limit. The sentence in the record's own words is the appendix's row.
  const begins = reason => {
    const match = /begins (\d{4}-\d{2}-\d{2})/.exec(String(reason || ""));
    return match ? match[1] : null;
  };
  const opened = short.map(entry => begins(entry.reason));
  const shortText = short.length
    ? `${namesText(short.map(entry => entry.name))} ${short.length === 1 ? "states" : "state"} no 30 days before${opened.every(Boolean) ? ` — the record opens on ${namesText(opened)}, after that window opened` : ""}.`
    : "";
  const scopeLabel = scope && Array.isArray(scope.accounts) && scope.accounts.length ? `Pairs · ${namesText(scope.accounts)} only` : "Pairs";
  const excluded = scope && Array.isArray(scope.excluded) ? scope.excluded : [];
  const scopeNote = excluded.length
    ? `${namesText(scope.accounts)} are the accounts that state both windows: ${namesText(excluded.map(entry => entry.name))} ${excluded.length === 1 ? "states" : "state"} no 30 days before, so no pair is counted over ${excluded.length === 1 ? "it" : "them"} and the accounts together state no comparison either.`
    : "";
  const behind = appendixPage ? ` The two windows behind every bar - closed count, win rate, Net R and what each changed by - are in the appendix, page ${appendixPage}.` : "";
  return `<h2 class="dash-title">Rolling 30 days against the 30 days before</h2>
      <p class="dash-window">${esc(`Last 30 days ${periodWindowText(trend.latest)}. The 30 days before ${periodWindowText(trend.prior)}.`)}</p>
      <div class="bars">
        <div class="bar-group">Accounts · change in net P/L</div>
        ${stated.map(barRow).join("")}
        ${shortText ? `<div class="bar-note">${esc(shortText)}</div>` : ""}
        <div class="bar-group">${esc(scopeLabel)}</div>
        ${pairRows.map(barRow).join("")}
        ${scopeNote || behind ? `<div class="bar-note">${esc(`${scopeNote}${behind}`.trim())}</div>` : ""}
      </div>`;
}

// The accounting behind the cover's bars, on a page of its own in the appendix: the same comparison in the tables it was
// counted in - each account's two windows and the row the accounts together would make, then the same pair by pair over
// the accounts whose records state both. Nothing here is a second count of the bars: both are set from `summary.trend`,
// built once in lib/trade_review_periods.js from the rows the period tables print, so a bar and its row cannot disagree.
// A page of its own because the longer periods' instrument page is full: the comparison needs the room the bars saved.
function trendAppendixHtml(trend, { accounts = [], summary = null, meta = {}, index = null, total: pageTotal = null } = {}) {
  const rows = trend && Array.isArray(trend.accounts) ? trend.accounts : [];
  const overall = trend ? trend.overall : null;
  if (!rows.length || !overall) return "";
  const labelOf = name => {
    const match = accounts.find(account => account && account.name === name);
    return match && match.label ? `${esc(name)}<div class="dash-sub">${esc(match.label)}</div>` : esc(name);
  };
  const body = rows.map(entry => {
    const name = `<td class="pl">${labelOf(entry.name)}</td>`;
    if (entry.stated) return `<tr>${name}${trendSideCell(entry.now)}${trendSideCell(entry.before)}${trendDeltaCell(entry)}</tr>`;
    const which = entry.short === "rolling" ? "the rolling 30 days" : "the 30 days before";
    return `<tr class="partial">${name}${trendSideCell(entry.now)}<td colspan="2" class="na trend-na">${esc(`Not stated — ${which}: ${entry.reason || "the record does not reach it"}`)}</td></tr>`;
  }).join("");
  const short = rows.filter(entry => !entry.stated).map(entry => entry.name);
  const total = overall.stated
    ? `<tr class="total"><td>All accounts</td>${trendSideCell(overall.now)}${trendSideCell(overall.before)}${trendDeltaCell(overall)}</tr>`
    : `<tr class="total"><td>All accounts</td>${trendSideCell(overall.now)}<td colspan="2" class="na trend-na">${esc(
        `Not stated — this comparison is stated only where every account states both windows: ${namesText(short)} ${short.length === 1 ? "does" : "do"} not, and each of their rows gives its own reason. A sum over the accounts that can state both would be a subtotal, and not the review's 30 days.`
      )}</td></tr>`;
  const head = `<tr><th style="width:104px">Account</th><th class="n">Last 30 days</th><th class="n">30 days before</th><th class="n" style="width:88px">Change</th></tr>`;
  const pairs = trend.pairs || null;
  const pairRows = pairs && pairs.stated && Array.isArray(pairs.rows) ? pairs.rows : [];
  const scope = pairs && pairs.scope ? pairs.scope : null;
  const pairBlock = pairRows.length
    ? `<h3>Pairs, the same two windows</h3>
        <table class="trend"><thead><tr><th style="width:104px">Pair</th><th class="n">Last 30 days</th><th class="n">30 days before</th><th class="n" style="width:88px">Change</th></tr></thead>
          <tbody>${pairRows.map(row => `<tr><td class="pk">${esc(row.label)}</td>${trendSideCell(row.now)}${trendSideCell(row.before)}${trendDeltaCell(row)}</tr>`).join("")}</tbody></table>`
    : "";
  const excluded = scope && Array.isArray(scope.excluded) ? scope.excluded.map(entry => entry.name) : [];
  const pairNote = pairRows.length && scope && Array.isArray(scope.accounts) && scope.accounts.length
    ? `Pair by pair the comparison is counted over ${namesText(scope.accounts)} only${excluded.length ? `, since ${namesText(excluded)} ${excluded.length === 1 ? "states" : "state"} no earlier window` : ""}. Wins, losses and break-evens behind every cell here are in the case JSON beside this PDF.`
    : "";
  const generatedAt = meta.generatedAt || (summary ? summary.generated_utc : null);
  const dayLabel = summary ? summary.day_label : "";
  const periodLine = summary ? summary.period_line : "";
  const counts = summary ? summary.overall.counts : null;
  return `<section class="page appendix">
    <header class="top">
      <div>
        <h1>Appendix &middot; the rolling 30 days against the 30 days before</h1>
        <div class="cover-period">${esc(`${dayLabel} · ${periodLine}`)}</div>
      </div>
      <div class="built">Built ${esc(stamp(generatedAt))}</div>
    </header>
    <div class="cover-body" style="display:block">
      <p>${esc(`Two windows of the same length, one after the other, over the same rows the period tables count. Last 30 days ${periodWindowText(trend.latest)}. The 30 days before ${periodWindowText(trend.prior)}. Each cell states that window's net realised money, the closes it was counted over, the rate and - where it is stated - its Net R; the last column is the change between the two, in money, in R and in points of the rate. A comparison is stated only where the record reaches both windows: an account that cannot is named in its own row with the reason, and the accounts together then state no figure rather than a subtotal over the ones that can.`)}</p>
      <p>These are the figures the cover draws as bars, page 1: a bar's length is the change in the last column and its colour the direction, and its two windows' money is printed under its name. The bars and these tables are one object, built once in lib/trade_review_periods.js from the rows the instrument tables above count, so a bar and its row cannot disagree.</p>
      <table class="trend"><thead>${head}</thead><tbody>${body}${total}</tbody></table>
      ${pairBlock}
      ${pairNote ? `<p class="period-note">${esc(pairNote)}</p>` : ""}
      <div class="source">
        <div>Every cell is that window's own tally: the closes that fell inside it by the instant they closed, the money they realised, the rate over those closes and the Net R where every close carries an evidenced risk. The change is the later window less the earlier one, in the currency, in R and in points of the rate - the three are never mixed.</div>
      </div>
    </div>
    <footer>
      <span>${esc(counts ? `${counts.accounts} accounts · ${counts.closed} closed · ${counts.open} open at the cutoff · read-only` : "read-only")}</span>
      <span>${esc(index && pageTotal ? `page ${index} of ${pageTotal}` : "")}</span>
    </footer>
  </section>`;
}

// The day, account by account: what each account closed, what it made, the multiple and the rate behind it, and what it
// still had open at the cutoff - with the row the figures above are the sum of. A row's figures are that account's own
// daily period, so they are the numbers its own model page prints. An account that published nothing keeps its row and
// says why: a table that dropped it would read as an account with a quiet night, and the day's total would silently
// become a total over the accounts that happened to report.
function accountDayTableHtml(summary) {
  const periodRows = summary.periods && Array.isArray(summary.periods.periods) ? summary.periods.periods : [];
  const day = periodRows.find(period => period.key === "daily") || null;
  const rows = summary.periods && Array.isArray(summary.periods.accounts) ? summary.periods.accounts : [];
  const accounts = Array.isArray(summary.accounts) ? summary.accounts : [];
  if (!day || !accounts.length) return "";
  const unit = summary.periods.currency && !summary.periods.mixed_currencies ? ` (${summary.periods.currency})` : "";
  const head = `<tr><th>Account</th><th class="n" style="width:68px">Trades</th><th class="n" style="width:46px">Closed</th><th style="width:86px">W / L / BE</th><th class="n" style="width:78px">Net P/L${esc(unit)}</th><th class="n" style="width:66px">Net R</th><th class="n" style="width:56px">Win rate</th><th class="n" style="width:80px">Open</th></tr>`;
  const tone = value => (value === null || value === undefined ? "flat" : value < 0 ? "negative" : value > 0 ? "positive" : "flat");
  const cells = (tally, counts) => `<td class="n">${counts ? `${counts.entered} entered` : "—"}</td><td class="n">${tally.closed}</td><td>${esc(periodWlb(tally))}</td><td class="n ${tone(tally.net)}">${esc(periodNetText(tally))}</td><td class="n ${tone(tally.r)}">${esc(periodRText(tally))}</td><td class="n">${esc(periodRateText(tally))}</td>`;
  // What the cutoff caught, and what it was worth where a file in this build valued it: a count with no valuation is the
  // figure of positions and the word for the money, never a nought standing in for a price nobody read.
  const openCell = (tally, floating) => {
    const count = tally.open === null || tally.open === undefined ? "—" : String(tally.open);
    const sub = !tally.open ? "" : floating === null || floating === undefined ? "P/L Unavailable" : `${money(floating)} floating`;
    return `<td class="n">${esc(count)}${sub ? `<div class="dash-sub">${esc(sub)}</div>` : ""}</td>`;
  };
  const body = accounts.map(account => {
    const own = rows.find(entry => entry.id === account.id) || null;
    const daily = own && Array.isArray(own.periods) ? own.periods.find(period => period.key === "daily") || null : null;
    const name = `<td class="pl">${esc(account.name)}${account.label ? `<div class="dash-sub">${esc(account.label)}</div>` : ""}</td>`;
    if (!account.available || !daily || (daily.coverage && daily.coverage.stated === false)) {
      const why = account.available
        ? periodLimitText(daily, { overall: false }) || "this account states no such period"
        : `Not published. ${account.notes && account.notes.length ? account.notes[0].text : "no data was published for it"}`;
      return `<tr class="partial">${name}<td colspan="7" class="na">${esc(why)}</td></tr>`;
    }
    return `<tr>${name}${cells(daily.tally, account.counts || null)}${openCell(daily.tally, account.floating)}</tr>`;
  }).join("");
  const total = `<tr class="total"><td>All accounts</td>${cells(day.tally, summary.overall && summary.overall.counts ? summary.overall.counts : null)}${openCell(day.tally, summary.overall ? summary.overall.floating : null)}</tr>`;
  return `<table class="accounts"><thead>${head}</thead><tbody>${body}${total}</tbody></table>`;
}

// The dashboard itself: the day's two tables in the wide column and the comparison in the narrow one. Returns "" where
// there is neither a day to state nor a comparison to make, so a window with nothing in it prints no empty grid.
function dashboardHtml(summary, { trendAppendixPage = null } = {}) {
  const periodRows = summary.periods && Array.isArray(summary.periods.periods) ? summary.periods.periods : [];
  const dailyRow = periodRows.find(period => period.key === "daily") || null;
  const table = accountDayTableHtml(summary);
  const trend = trendPanelHtml(summary.trend || null, { accounts: summary.accounts || [], appendixPage: trendAppendixPage });
  const instruments = dailyRow ? instrumentGridHtml([dailyRow], { wide: true }) : "";
  if (!table && !trend) return "";
  const unit = summary.periods && summary.periods.currency && !summary.periods.mixed_currencies ? ` · ${summary.periods.currency}` : "";
  return `<div class="dashboard">
      <div class="dash-left">
        ${table ? `<h2 class="dash-title">${esc(`The day, account by account${unit}`)}</h2>${table}` : ""}
        ${instruments}
      </div>
      <div class="dash-right">${trend}</div>
    </div>`;
}

function coverHtml(lanes, meta) {
  const summary = meta.summary || summaryOf(lanes, meta);
  const { window: win, overall } = summary;
  const { missedDays = [], preview = null, revised = false, revisionNote = null } = meta;
  const generatedAt = meta.generatedAt || summary.generated_utc;
  const figures = summary.figures
    .map(figure => `<div class="figure"><div class="figure-label">${esc(figure.label)}</div><div class="figure-value ${figure.tone}">${esc(figure.value)}</div><div class="figure-note">${esc(figure.note)}</div></div>`)
    .join("");
  // A preview and a revision are the two states of the build itself, so each gets one line and no more; a day whose
  // review never left the host is stated here because the figures on this page are that day's, not a later one's.
  const previewLine = preview
    ? `<p class="banner"><b>Preview.</b> This build holds ${preview.kept} of the window's ${preview.total} trade${preview.total === 1 ? "" : "s"}${preview.requested ? `, the ${preview.requested} chosen for this preview` : ""}, so every count and every sum on these pages is of those trades and not of the night. It exists to look at the layout on real trades before the day is rebuilt; it was not delivered, and it replaces nothing.</p>`
    : "";
  const revisedLine = revised
    ? `<p class="banner"><b>Revised presentation.</b> ${esc(revisionSentence(win.day, revisionNote))}</p>`
    : "";
  const missedLine = missedDays.length
    ? `<p class="banner"><b>Not delivered.</b> No review left the host for ${esc(missedDays.join(", "))}: the run at 21:00 London did not happen and the same evening's catch-up did not reach the mailbox either.</p>`
    : "";
  // A build taken before its own cutoff is a preview of a day still in progress, and says so in the first line a reader
  // sees: how far its records reach, that the missing hours are not zero, and that the completed report is still pending.
  const provisional = meta.provisional || summary.provisional || null;
  const provisionalLine = provisional && provisional.active
    ? `<p class="banner"><b>Provisional preview - not the completed daily report.</b> Built ${esc(stamp(provisional.build_utc || generatedAt))}, ${provisional.minutes_before_cutoff === null ? "before" : `${Math.abs(Number(provisional.minutes_before_cutoff))} minutes before`} the ${esc(stamp(provisional.cutoff_utc))} cutoff, from records whose own latest instant is ${esc(provisional.data_through_utc ? stamp(provisional.data_through_utc) : "not stated")}. Trades and closes after that instant are not in these figures, and nothing missing has been counted as zero: a quiet stretch and an unread one look the same here only because the record has not spoken yet. The completed report is pending until the cutoff has passed and the records published at it are in hand.</p>`
    : "";
  // Where the long form is. The page number is the appendix's own, so a reader can turn to it rather than be told that
  // definitions exist somewhere.
  // The periods, stated on the page a reader opens first: the day is the night's own window, and the week, the month,
  // the rolling 30 days - and the lifetime where the records date one - are the same four accounts over longer windows.
  // Every figure in the table is read from
  // `summary.periods`, and a period that cannot be stated is printed in words with its reason rather than as whatever the
  // rows happen to make, so the table never says less than it knows.
  const periodRows = summary.periods && Array.isArray(summary.periods.periods) ? summary.periods.periods : [];
  const periodNotes = periodRows
    .filter(period => period.coverage && period.coverage.stated === false)
    .map(period => `${period.label} is not stated: ${periodLimitText(period)}. A partial period printed as a figure would be read as the period.`);
  const outs = periodOutsText(periodRows);
  if (outs) periodNotes.push(outs);
  // A period's cash can be whole while its R is a subtotal - a copy with no evidenced original stop states money and no
  // multiple - and the note says which, so the subtotal is never read as the period's own figure. The reason itself is
  // long - the field that is absent, the copy it is absent from and the subtotal that can be stated - so the cover
  // states the fact in one line and the appendix prints the paragraph, under the relay's own heading; this is the page
  // a reader opens to see the night, and the reasoning behind a limit belongs where the method already is.
  const rShort = periodRCoverageShort(periodRows);
  if (rShort.length) {
    periodNotes.push(`${rShort.join(" ")} The reason in full, and the subtotal this build can state, are in the appendix, page ${meta.appendixPage || 2}.`);
  }
  // The day's own instruments, at the width a seven-column table needs: which pair, what it closed, how it went, what it
  // made, the rate and what the cutoff caught. It sits in the dashboard under the account rows, as the second half of
  // the day. The longer periods, instrument by instrument, are on the appendix's own page - one table each, over the same
  // accounts - because a table this wide per period is not what a page whose job is the day is for; the per-pair win rate
  // over every period is on the appendix's last page.
  const longerRows = periodRows.filter(period => period.key !== "daily");
  const periodAppendix = meta.periodAppendixPage || null;
  const rateAppendix = meta.rateAppendixPage || null;
  const longerNames = periodRunText(longerRows);
  const longerNote = longerRows.length && periodAppendix && longerNames
    ? ` ${longerNames.charAt(0).toUpperCase() + longerNames.slice(1)}, instrument by instrument, are on the appendix's own page ${periodAppendix}.`
    : "";
  const rateNote = rateAppendix
    ? ` The per-pair win rate - the accounts together and each account alone - over ${longerRows.length ? "every period this review states" : "the day"} is on page ${rateAppendix}.`
    : "";
  const periodBlock = periodRows.length
    ? `<div class="period-block">
        ${periodTableHtml(periodRows, { caption: `${periodsHeading(periodRows)} — the review's accounts together` })}
        ${periodNotes.length ? `<p class="period-note">${periodNotes.map(text => esc(text)).join(" ")}</p>` : ""}
        <p class="period-note">These are the same rows each model's summary page prints for itself: the accounts added together, period by period, so the day's column adds to the figures above.${esc(longerNote)}${esc(rateNote)}</p>
      </div>`
    : "";
  const more = `Full method, definitions and limits: appendix, page ${meta.appendixPage || 2}.${meta.evidencePage ? ` What evidences each position's original stop, with counts by account and the hash of every file the denominators were read from: page ${meta.evidencePage}.` : ""}${meta.ledgerPage ? ` Every position's ledger, with the risk its R was divided by: page ${meta.ledgerPage}.` : ""} The case JSON beside this PDF carries every figure and every caveat in full.`;
  return `<section class="page">
    <header class="top">
      <div>
        <h1>Daily Trade Review</h1>
        <div class="cover-date">${esc(summary.day_label)}</div>
        <div class="cover-period">${esc(summary.period_line)}</div>
      </div>
      <div class="built">Built ${esc(stamp(generatedAt))}${revised ? "<br/>a revised presentation of a window already delivered" : ""}</div>
    </header>
    <div class="cover-body" style="display:block">
      ${connectionAlertHtml(meta.connections || summary.connections || null)}${previewLine}${revisedLine}${provisionalLine}${missedLine}
      <div class="figures">${figures}</div>
      ${periodBlock}
      ${dashboardHtml(summary, { trendAppendixPage: meta.trendAppendixPage || meta.periodAppendixPage || null })}
      ${summary.warning ? `<p class="evidence"><b>Evidence.</b> ${esc(summary.warning)} <span class="more">${esc(more)}</span></p>` : `<p class="evidence"><span class="more">${esc(more)}</span></p>`}
    </div>
    <footer>
      <span>${esc(`${overall.counts.accounts} accounts · ${overall.counts.closed} closed · ${overall.counts.open} open at the cutoff · read-only`)}</span>
      <span>${esc("page 1")}</span>
    </footer>
  </section>`;
}

// The appendix: the method, the gaps and each account's own notes, in the long form the cover deliberately leaves out.
// It is the last page of the document, so every trade keeps the page number it had before the summary was redesigned.
// What the longer periods draw on beyond the night's own snapshot. A lane snapshot is a bounded export - fourteen days - so
// its oldest close is that window's edge, not the account's first trade; a close this night's no longer holds is read back
// out of an earlier published commit, and the appendix names the file and the span those reads cover rather than leaving a
// reader to assume the snapshot was the whole record. Nothing here restates a figure: the periods table is the accounting,
// and this is where its earlier closes came from.
function recoveredHistoryHtml(recovered) {
  if (!recovered || !recovered.lanes.length) return "";
  const laneSentence = recovered.lanes
    .map(lane => {
      const span = lane.from && lane.to ? `${stamp(lane.from)} to ${stamp(lane.to)}` : "an unstated span";
      const coverage = lane.complete
        ? lane.holes
          ? `${lane.holes} stretch${lane.holes === 1 ? "" : "es"} of a period behind no read`
          : "no hole between the reads"
        : `a stretch of a period behind no read${lane.reason ? ` (${lane.reason})` : ""}`;
      return `${lane.label}${lane.file ? ` (${lane.file})` : ""}: ${lane.trades} close${lane.trades === 1 ? "" : "s"}, covering ${span}, ${coverage}`;
    })
    .join("; ");
  const reads = recovered.lanes.map(lane => lane.reads).filter(Number.isFinite);
  const readsSaid = reads.length ? `${Math.min(...reads)} reads a lane` : "a run of reads a lane";
  // The report's own window, stated apart from the history's, because the two end in different places: a record can reach
  // the period's first instant and still stop short of 21:00, and it is that second claim the day's figures rest on.
  const covered = recovered.lanes.filter(lane => lane.report_complete === true);
  const short = recovered.lanes.filter(lane => lane.report_complete !== true && lane.report_complete !== undefined);
  const windowSentence = !recovered.lanes.some(lane => lane.report_complete !== undefined)
    ? ""
    : covered.length === recovered.lanes.length
      ? `Read apart from the history, the report's own window is covered to its cutoff in every lane: the reads written after each snapshot state windows that include 21:00 - ${recovered.lanes.map(lane => `${lane.label} (${stamp(lane.history_through_utc)})`).join(", ")} - so the minutes between each snapshot and the cutoff were read and hold no close. That is a separate claim from the history's reach and it is why the day, the week, the month and the rolling 30 days are stated to 21:00 rather than only to the newest snapshot.`
      : `${covered.length ? `The report's own window is covered to its cutoff for ${covered.map(lane => lane.label).join(", ")}. ` : ""}For ${short.map(lane => lane.label).join(", ")} it is not: ${short.map(lane => lane.report_reason || "the reads state no window that includes the cutoff").join("; ")}. Those accounts' day, week, month and rolling figures are therefore stated through the last read and are partial, while the metrics that do not depend on the missing minutes stand as stated.`;
  // The book the cutoff caught, rebuilt from the instants rather than from a valuation, and compared with what each snapshot
  // itself carried: the one check that a position opened between a snapshot and the cutoff was not lost.
  const books = recovered.lanes.filter(lane => lane.open_at_cutoff).map(lane => {
    const positions = lane.open_at_cutoff.positions || [];
    const list = positions.length
      ? positions.map(row => `${row.position_id}${row.symbol ? ` ${row.symbol}` : ""} (opened ${stamp(row.opened_utc)})`).join(", ")
      : "none";
    const same = lane.open_at_cutoff.agrees === true
      ? "which is the same book its snapshot carried"
      : lane.open_at_cutoff.agrees === false
        ? `which differs from the ${lane.open_at_cutoff.snapshot_count} position${lane.open_at_cutoff.snapshot_count === 1 ? "" : "s"} its snapshot carried`
        : "with no snapshot book to compare it against";
    return `${lane.label}: ${list}, ${same}`;
  });
  const bookSentence = books.length
    ? ` The book open at the cutoff, rebuilt from the entry and exit instants those reads evidence rather than from a floating value: ${books.join("; ")}.`
    : "";
  const windowText = windowSentence ? ` ${windowSentence}` : "";
  return `<h2>The recovered history</h2>
      <p>${esc(`The snapshots this review was built from are a bounded export - fourteen days - so the oldest close in one is that window's edge, not the account's first trade. The week, the month and the rolling 30 days also read closes recovered from the publisher's own commits: ${readsSaid}, stepping back from the cutoff, their rows unioned and the windows those reads state merged into the span they cover. Lane by lane: ${laneSentence}. A close recovered this way is the account's own row - its fill, its stop, its money and its instants - and it extends the week, the month and the rolling 30 days without adding a page to the night, because a close from an earlier review's window is not a trade this one holds. Where the reads left a stretch of a period behind no read, the period is stated in words instead of as a smaller figure wearing its name; the case JSON beside this PDF carries each lane's spans, its holes and the reason.${windowText}${bookSentence}`)}</p>`;
}
function appendixHtml(summary, meta) {
  const { overall, accounts } = summary;
  const { missedDays = [], revised = false } = meta;
  const generatedAt = meta.generatedAt || summary.generated_utc;
  const relay = meta.relay || null;
  // What the periods cannot state, in full: the reason a period's Net R is Unavailable, which field of the copier's
  // store is absent and the subtotal this build can state in its place. The cover and the mail state the fact in one
  // line and point here; this is the page a reader turns to when they want the reasoning rather than the figure.
  const rCoverage = periodRCoverageNotes(summary.periods && summary.periods.periods);
  const definitions = summary.definitions_list.map(text => `<p>${esc(text)}</p>`).join("");
  const gaps = summary.gaps.length
    ? summary.gaps.map(gap => `<p>${esc(gap)}</p>`).join("")
    : `<p>Nothing material: every account named here published its own record, every closed trade that can carry an R has one, and no position at the cutoff is left unvalued.</p>`;
  // Each account's own notes, in its own words: the snapshot's age, the stop history it could not state, the copy the
  // destination refused. The cover says one thing about each account; this is everything the record said.
  const notes = accounts
    .filter(account => (account.notes || []).length)
    .map(account => `<p><b>${esc(account.name)}.</b> ${esc(sentencesOf(account.notes.map(note => note.text)))}</p>`)
    .join("");
  // Anything the accounts' own arithmetic cannot reconcile: a copier store that holds a different number of copies than
  // the pages do, or a record this summary had to drop as a duplicate. Stated here rather than smoothed over.
  const audit = [];
  const relayAccount = accounts.find(account => account.id === "relay") || null;
  if (relayAccount && relayAccount.available && relayAccount.document_copies !== null && relayAccount.document_copies !== relayAccount.copies) {
    audit.push(`The copier's own document counts ${relayAccount.document_copies} copies of the lane's tickets in this window; the pages hold ${relayAccount.copies}. A copy whose source ticket is not on this review is not counted in the relay's card, and the difference is stated rather than reconciled by guesswork.`);
  }
  if (overall.duplicates) {
    audit.push(`${overall.duplicates} duplicate record${overall.duplicates === 1 ? " was" : "s were"} dropped: one row per account and trade identity counts a trade once, however many times a store or a snapshot lists it.`);
  }
  if (overall.mixed_currencies) {
    audit.push(`The accounts state ${overall.mixed_currencies.join(", ")}: the money figures are not added across currencies, and no conversion is applied.`);
  }
  if (overall.counts.declared > overall.counts.accounts) {
    audit.push(`${overall.counts.declared - overall.counts.accounts} account${overall.counts.declared - overall.counts.accounts === 1 ? " is" : "s are"} not published on this review, so the overall figures cover the ${overall.counts.accounts} that are.`);
  }
  const missed = missedDays.length
    ? `<h2>Not delivered</h2><p>No review left the host for ${esc(missedDays.join(", "))}: the run at 21:00 London did not happen and the same evening's catch-up did not reach the mailbox either. ${missedDays.length === 1 ? "That day has" : "Those days have"} no emailed review, and this line is the record of it rather than a claim that nothing happened on ${missedDays.length === 1 ? "it" : "them"}.</p>`
    : "";
  const sources = [
    meta.lanesPath ? `lanes ${path.basename(meta.lanesPath)}` : null,
    meta.levelsPath ? `ladder ${path.basename(meta.levelsPath)}` : null,
    relay && relay.document ? `relay ${relay.document}` : null,
    meta.recovered && meta.recovered.lanes.length
      ? `history ${meta.recovered.lanes.map(lane => lane.file).filter(Boolean).join(" · ")}`
      : null
  ].filter(Boolean).join(" · ");
  const index = meta.index || null;
  const total = meta.total || null;
  return `<section class="page appendix">
    <header class="top">
      <div>
        <h1>Appendix · definitions, calculations and limits</h1>
        <div class="cover-period">${esc(`${summary.day_label} · ${summary.period_line}`)}</div>
      </div>
      <div class="built">Built ${esc(stamp(generatedAt))}${revised ? "<br/>a revised presentation of a window already delivered" : ""}</div>
    </header>
    <div class="cover-body" style="display:block">
      <h2>Definitions</h2>
      ${definitions}
      <h2>The relay${rCoverage.length ? ", and what its copies cannot state" : ""}</h2>
      <p>${esc(summary.relay_sentence)}</p>
      ${rCoverage.map(text => `<p>${esc(text)}</p>`).join("")}
      <h2>What this build does not hold</h2>
      <p>${esc(summary.open_sentence)}</p>
      ${summary.provisional && summary.provisional.active ? `<p><b>This build is provisional.</b> It was taken ${summary.provisional.minutes_before_cutoff === null ? "before" : `${Math.abs(Number(summary.provisional.minutes_before_cutoff))} minutes before`} its own ${esc(stamp(summary.provisional.cutoff_utc))} cutoff, from records whose latest instant is ${esc(summary.provisional.data_through_utc ? stamp(summary.provisional.data_through_utc) : "not stated")}. The hours between that instant and the cutoff are missing, not quiet: nothing in them is counted as zero, and the completed report is pending.</p>` : ""}
      ${gaps}
      ${recoveredHistoryHtml(meta.recovered)}
      ${audit.length ? `<h2>Reconciliation</h2>${audit.map(line => `<p>${esc(line)}</p>`).join("")}` : ""}
      ${notes ? `<h2>The accounts, in the record's own words</h2><div>${notes}</div>` : ""}
      ${missed}
      <div class="source">
        <div>Sources: ${esc(sources || "the build's own artifacts")}. Filenames, hashes, every deal and the long form of every caveat: the case JSON beside this PDF.</div>
        <div>Built by scripts/build-trade-review-pdf.js from what the accounts published. It is a reading of the record: read-only, and it places no order.</div>
        ${meta.builder ? `<div class="version">${esc(builderSentence(meta.builder))}</div>` : ""}
      </div>
    </div>
    <footer>
      <span>${esc(`${overall.counts.accounts} accounts · ${overall.counts.closed} closed · ${overall.counts.open} open at the cutoff · read-only`)}</span>
      <span>${esc(index && total ? `page ${index} of ${total}` : "")}</span>
    </footer>
  </section>`;
}


// The evidence page: which record establishes each position's original stop, counted by account and status, and the
// files the denominators were read from with their hashes.
//
// It exists because the sentence it replaces did not say enough: an approximate count ("41 tickets, 16 on ftmo-2 and at
// most 27 on ftmo-3, evidenced by the account's own record") left a reader unable to tell how many positions, of which
// kind, rested on which record, or whether a ticket still open at the cutoff was counted with the closed ones. This page
// states the counts per account, splits closed from open, separates the three kinds of record, and prints the files and
// hashes so the claim can be checked rather than believed.
function evidenceHtml(summary, meta) {
  const evidence = summary && summary.evidence ? summary.evidence : null;
  if (!evidence) return "";
  const generatedAt = meta.generatedAt || summary.generated_utc;
  const accounts = Array.isArray(evidence.accounts) ? evidence.accounts : [];
  const cell = value => (value === null || value === undefined ? "—" : String(value));
  const row = account => {
    const closed = account.counts && account.counts.closed ? account.counts.closed : {};
    const open = account.counts && account.counts.open ? account.counts.open : {};
    const pair = key => `${cell(closed[key] || 0)} / ${cell(open[key] || 0)}`;
    return `<tr><td>${esc(account.name)}</td><td class="n">${cell(account.closed)} / ${cell(account.open)}</td><td class="n">${pair("placement")}</td><td class="n">${pair("amendment")}</td><td class="n">${pair("record")}</td><td class="n">${pair("none")}</td></tr>`;
  };
  const totals = evidence.totals || {};
  const totalRow = `<tr class="total"><td>All accounts</td><td class="n">${cell(totals.closed)} / ${cell(totals.open)}</td><td class="n">${cell(totals.placement)}</td><td class="n">${cell(totals.amendment)}</td><td class="n">${cell(totals.record)}</td><td class="n">${cell(totals.none)}</td></tr>`;
  const table = `<table class="instruments">
      <thead><tr><th>Account</th><th class="n" style="width:86px">Closed / open</th><th class="n" style="width:104px">Placement row</th><th class="n" style="width:112px">Before 1st amendment</th><th class="n" style="width:96px">Account record</th><th class="n" style="width:96px">Not evidenced</th></tr></thead>
      <tbody>${accounts.map(row).join("")}${totalRow}</tbody>
    </table>`;
  const sumOf = (status, key) => accounts.reduce((total, account) => total + Number((account.counts && account.counts[status] ? account.counts[status][key] : 0) || 0), 0);
  const moved = sumOf("closed", "moved") + sumOf("open", "moved");
  const agrees = sumOf("closed", "snapshot_agrees") + sumOf("open", "snapshot_agrees");
  const differs = sumOf("closed", "snapshot_differs") + sumOf("open", "snapshot_differs");
  const stateNotes = accounts
    .filter(account => account.state_file)
    .map(account => `${account.name}'s trader state (${path.basename(account.state_file)}) is the trader's own record of what it placed and moved; where it holds no row for a ticket, that ticket's stop is the account's own record and the count above says so.`);
  const sources = Array.isArray(evidence.sources) ? evidence.sources : [];
  const sourceRows = sources.map(source => `<tr><td>${esc(source.kind)}${source.lane ? ` · ${esc(source.lane)}` : ""}</td><td>${esc(path.basename(String(source.path || "")))}</td><td class="n">${source.bytes === null || source.bytes === undefined ? "—" : Number(source.bytes).toLocaleString("en-US")}</td><td class="hash">${esc(source.sha256 ? `${String(source.sha256).slice(0, 16)}…` : "—")}</td><td>${esc(stamp(source.publish_utc || source.latest_action_utc))}</td></tr>`).join("");
  const sourceTable = sources.length
    ? `<table class="instruments">
        <thead><tr><th>File</th><th>Name</th><th class="n" style="width:74px">Bytes</th><th style="width:132px">sha256</th><th style="width:152px">Its own instant</th></tr></thead>
        <tbody>${sourceRows}</tbody>
      </table>
      <p class="period-note">Each hash is of the exact bytes this build read, so a reader holding the same file can check that the fill, the stop and the size a page prints came from it. The full hashes, and every row they evidence, are in the case JSON and the ledger beside this PDF.</p>`
    : `<p class="period-note">No file is recorded for this build, so nothing here can be checked against the bytes it was read from.</p>`;
  return `<section class="page appendix">
    <header class="top">
      <div>
        <h1>Appendix &middot; what evidences each position's original stop</h1>
        <div class="cover-period">${esc(`${summary.day_label} · ${summary.period_line}`)}</div>
      </div>
      <div class="built">Built ${esc(stamp(generatedAt))}</div>
    </header>
    <div class="cover-body" style="display:block">
      <p>${esc(evidence.rule)}</p>
      <h2>The counts, by account, and by the record the level came from</h2>
      ${table}
      <p class="period-note">Each pair is <b>closed / open</b>: a position still open at the cutoff carries no realised R, and it is counted here so the denominators the pages do print can be read against the whole account. ${moved ? `${moved} position${moved === 1 ? " has" : "s have"} a recorded stop amendment; where the amendment record establishes the opening level it is counted in the before-1st-amendment column, and the level the stop was moved to is printed on the position's own page rather than used as its denominator. ` : ""}${agrees + differs ? `The stop the account's own record carries is the level this denominator rests on, or the level it was moved to, for ${agrees} position${agrees === 1 ? "" : "s"}${differs ? `; for ${differs} it is a third level, which is what a trail looks like where this build holds no row for it - the R is still divided by the opening level, and the difference is stated rather than resolved` : ""}. Agreement between the two here is not evidence that the stop never moved: it is the expected shape when a stop has been trailed to the level the position ended on. ` : ""}${evidence.limit ? esc(evidence.limit) : ""}</p>
      ${stateNotes.length ? `<p class="period-note">${stateNotes.map(text => esc(text)).join(" ")}</p>` : ""}
      <h2>The files these denominators were read from</h2>
      ${sourceTable}
    </div>
    <footer>
      <span>${esc(`${totals.positions || 0} positions · ${totals.closed || 0} closed · ${totals.open || 0} open at the cutoff · read-only`)}</span>
      <span>${esc(meta.index && meta.total ? `page ${meta.index} of ${meta.total}` : "")}</span>
    </footer>
  </section>`;
}

// --- the relay's own page, and the longer periods in the appendix ------------------------------------------------------
//
// The relay is the fourth account, and a reader who wants to know what the copier did should not have to reconstruct it
// from fifteen copies scattered through the three lanes' pages. So it gets a page of its own, after the lanes' trades and
// before the appendix: the same three rows as every other account's page (its week and its month are not stated, and the
// page says so rather than printing the day under a longer period's name), its instruments for the day, and one row per
// copy, each pointing at the page that draws the ticket it copied.
//
// The rows are read from the same entries `summaryOf` counted - the same states, the same one-attempt-per-source-ticket
// rule - and the page refuses to print the table unless its row count is the account's own `copies`: a table that
// disagreed with the card above it would be two figures for one account.
function relayCopyRows(lanes) {
  const rows = [];
  const seen = new Set();
  for (const lane of Array.isArray(lanes) ? lanes : []) {
    for (const entry of lane.cases || []) {
      const copy = entry && entry.relay;
      if (!copy) continue;
      if (copy.state !== "copied_closed" && copy.state !== "copied_open" && copy.state !== "copied_closed_later") continue;
      const source = copy.source_ticket === null || copy.source_ticket === undefined ? `position-${copy.position_id}` : String(copy.source_ticket);
      // One row per copy, keyed on the copy's own identity on the destination account: a copy is one execution, and two
      // cases that name it - the same ticket drawn by two lanes, a retried copy the store kept twice - are two places to
      // look for it, not two copies. The page link is keyed with the lane, because the ticket is drawn on that lane's page
      // and a ticket number is the venue's, so two venues can print the same one.
      const identity = copy.position_id === null || copy.position_id === undefined ? `${lane.id}:${source}` : String(copy.position_id);
      if (seen.has(identity)) continue;
      seen.add(identity);
      rows.push({ ...copy, source, lane: lane.id, key: `${lane.id}:${source}` });
    }
  }
  // The report's own reading order, applied to copies: the instant the copy opened, then the ticket it copied.
  return rows.sort((a, b) => Date.parse(a.opened_utc || 0) - Date.parse(b.opened_utc || 0) || a.key.localeCompare(b.key));
}

function relaySummaryHtml(account, { summary, meta, index, total, copies = [], ticketPages = null }) {
  const win = summary.window;
  const periods = Array.isArray(account.periods) ? account.periods : [];
  const daily = periods.find(period => period.key === "daily") || null;
  const generatedAt = meta.generatedAt || summary.generated_utc;
  const counts = account.counts || { entered: 0, closed: 0, open: 0 };
  const notes = (account.notes || []).filter(note => !note.quiet).map(note => note.text);
  const limits = periods
    .filter(period => period.coverage && period.coverage.stated === false)
    .map(period => `${period.label} is not stated for this account: ${period.coverage.reason}`);
  // A period whose cash, count and rate are stated while its R is not is a different limit from a period that is not
  // stated at all, and the page says which: the copies happened and what they made is on the destination's statement,
  // whatever their source stops were.
  for (const period of periods) {
    if (period.coverage && period.coverage.stated !== false && period.coverage.stated_by && period.coverage.stated_by.r === false) {
      limits.push(`${period.label}: the cash, the closed count and the win rate are stated and the R is not - ${period.coverage.reason_by.r || "no original risk is evidenced for one or more copies"}`);
    }
  }
  const split = rSplitTableHtml(periods);
  const relayRead = account.floating_read || null;
  const relayWhen = !relayRead
    ? ":"
    : relayRead.exact_at_cutoff
      ? " at the cutoff:"
      : `, read ${clock(relayRead.read_utc)} (${offsetText(relayRead.seconds_after_cutoff)} the cutoff):`;
  const openClause = counts.open
    ? ` The ${counts.open === 1 ? "copy" : "copies"} still open at the cutoff ${counts.open === 1 ? "is" : "are"} ${relayRead && !relayRead.exact_at_cutoff ? "stated at" : "valued at"} ${account.floating === null || account.floating === undefined ? "Unavailable" : money(account.floating)}${account.floating === null || account.floating === undefined ? ":" : relayWhen} floating, not realised, and out of every figure on this page.`
    : "";
  const dayLine = `This account's day: ${counts.entered} entered · ${counts.closed} closed · ${counts.open} open at the cutoff.${openClause}`;
  const sideOf = copy => (copy.side === "sell" || String(copy.side || "").toLowerCase() === "short" ? "short" : copy.side ? "long" : "—");
  const pageOf = copy => (ticketPages ? ticketPages.get(copy.key) : null) || null;
  const copyRows = copies.map(copy => {
    const closed = copy.closed_utc ? stamp(copy.closed_utc) : "open at the cutoff";
    const net = copy.state === "copied_closed"
      ? money(copy.net_profit)
      : copy.state === "copied_closed_later"
        ? `${money(copy.net_profit)} after the cutoff`
        : "—";
    const r = copy.r && copy.r.available === true ? rText(copy.r.after_costs) : "Unavailable";
    const page = pageOf(copy);
    return `<tr>
      <td>${esc(copy.source)}</td>
      <td class="n">${esc(page ? String(page) : "—")}</td>
      <td class="n">${esc(copy.position_id === null || copy.position_id === undefined ? "—" : `#${copy.position_id}`)}</td>
      <td>${esc(instrumentLabel(copy.symbol) || "—")}</td>
      <td>${esc(sideOf(copy))}</td>
      <td>${esc(copy.opened_utc ? stamp(copy.opened_utc) : "—")}</td>
      <td>${esc(closed)}</td>
      <td class="n">${esc(net)}</td>
      <td class="n">${esc(r)}</td>
    </tr>`;
  }).join("");
  const copiesTable = copies.length && copies.length === account.copies
    ? `<table class="instruments copies">
        <thead><tr><th>Source ticket</th><th class="n" style="width:46px">Page</th><th class="n" style="width:62px">Copy</th><th>Instrument</th><th style="width:62px">Side</th><th style="width:126px">Opened</th><th style="width:126px">Closed</th><th class="n" style="width:104px">Net P/L</th><th class="n" style="width:86px">Net R</th></tr></thead>
        <tbody>${copyRows}
          <tr class="total"><td>The relay's day</td><td class="n">—</td><td class="n">${copies.length}</td><td colspan="4">${esc(`${counts.closed} closed · ${counts.open} open at the cutoff`)}</td><td class="n">${esc(account.realised === null || account.realised === undefined ? "Unavailable" : money(account.realised))}</td><td class="n">${esc(account.r_complete === true && account.r.after !== null && account.r.after !== undefined ? rText(account.r.after) : "Unavailable")}</td></tr>
        </tbody>
      </table>`
    : `<p class="period-note">This page holds ${copies.length} cop${copies.length === 1 ? "y" : "ies"} where the day's figures count ${account.copies}: the row-by-row table is withheld rather than printed short of the total beneath it, and the difference is stated in the appendix.</p>`;
  return `<section class="page model relay">
    <header class="top">
      <div>
        <div class="kicker">${esc(["relay", win ? win.day : null, "copy account"].filter(Boolean).join(" · "))}</div>
        <h1>${esc(account.name)}</h1>
        <div class="sub">${esc([account.label, daily ? periodWindowText(daily) : null].filter(Boolean).join(" · "))}</div>
      </div>
      <div class="headright">
        <div class="built">Built ${esc(stamp(generatedAt))}<br/>${esc([account.detail, account.currency].filter(Boolean).join(" · ") || "the copier's own document")}</div>
      </div>
    </header>
    <div class="cover-body" style="display:block">
      ${periodTableHtml(periods, { caption: `${account.name}, over ${periodRunText(periods) || "the periods this account states"}`, overall: false })}
      <p class="period-note">${esc(dayLine)}</p>
      ${split}
      ${limits.length ? `<p class="evidence">${esc(sentencesOf(limits))}</p>` : ""}
      ${daily ? instrumentGridHtml([daily], { wide: true, overall: false }) : ""}
      <h2 class="copies-head">The day's copies, one row each</h2>
      ${copiesTable}
      <p class="note">A copy is a trade on the destination account, not a second record of the lane's ticket: its own fill, its own size and its own commission and swap, so its money is not in the lane's total and the lane's money is not in this one. Each row names the page that draws the ticket it copied.${account.r_complete === false && account.counts.closed ? ` The day's Net R is Unavailable rather than the sum over ${account.r.count} of its ${account.counts.closed} copies: the copy whose original risk is not evidenced states its money and no R, and the reason is on its own page and below.` : ""}</p>
      ${notes.length ? `<p class="note">${esc(sentencesOf(notes))}</p>` : ""}
    </div>
    <footer>
      <span>${esc(`read-only · built ${stamp(generatedAt)}`)}</span>
      <span>${esc(index && total ? `page ${index} of ${total}` : "")}</span>
    </footer>
  </section>`;
}

// The appendix's second page: the week, the month and the rolling 30 days, instrument by instrument, over the four
// accounts together. The day's own table is on the cover, where a reader opens the review; what a model's page states only
// for its own account is stated here for all of them. Each period's rows are checked against the period's own figures and
// the check is printed, because a table a reader adds up by hand must either add up or say that it does not.
function appendixPeriodsHtml(summary, meta) {
  const periods = summary.periods && Array.isArray(summary.periods.periods) ? summary.periods.periods.filter(Boolean) : [];
  const longer = periods.filter(period => period.key !== "daily");
  if (!longer.length) return "";
  const generatedAt = meta.generatedAt || summary.generated_utc;
  const index = meta.index || null;
  const total = meta.total || null;
  const { overall } = summary;
  const statements = periods.map(period => {
    if (period.coverage && period.coverage.stated === false) {
      return `${period.label}: not stated, so no instrument is printed for it - ${periodLimitText(period) || (period.coverage && period.coverage.reason) || "no account is in this period"}.`;
    }
    const check = period.reconciles || {};
    const rows = Number(check.rows || 0);
    const instruments = `${rows} instrument${rows === 1 ? "" : "s"}`;
    if (check.ok) {
      return `${period.label}: ${instruments}, ${period.tally.closed} closed, and the rows add to the period's own figures exactly - closed, net realised P/L, Net R and the rate.`;
    }
    const diffs = Array.isArray(check.diffs) && check.diffs.length
      ? check.diffs.map(diff => `${diff.what} ${diff.rows} in the rows against ${diff.period} in the period`).join("; ")
      : "one or more of the rows is not whole, so they are not added to a total";
    return `${period.label}: ${instruments}, ${period.tally.closed} closed, and the rows do not add up - ${diffs}. The difference is stated rather than smoothed over, and the case JSON beside this PDF carries every row.`;
  });
  return `<section class="page appendix">
    <header class="top">
      <div>
        <h1>Appendix · ${esc(longer.some(period => period.key === "lifetime") ? "the week to date, the month to date, the rolling 30 days and the lifetime of the records" : "the week, the month and the rolling 30 days")}, instrument by instrument</h1>
        <div class="cover-period">${esc(`${summary.day_label} · ${summary.period_line}`)}</div>
      </div>
      <div class="built">Built ${esc(stamp(generatedAt))}</div>
    </header>
    <div class="cover-body" style="display:block">
      <p>The day's own instrument table is on the cover, page 1. What follows is the same four accounts over ${longer.length === 3 ? "the three longer windows" : `the ${longer.length} longer windows`}, one table each: every instrument's closed trades, how they went, what they realised, the rate they came to and the Net R they were worth. An instrument is named in the report's own vocabulary - one row per instrument, whatever the venue called it - so a row here and the trade pages this page sums can never name different instruments.</p>
      ${instrumentGridHtml(longer, { stacked: true })}
      <h2>Do the rows add up?</h2>
      ${statements.map(text => `<p>${esc(text)}</p>`).join("")}
      <div class="source">
        <div>A period's instrument rows are grouped and tallied once, in lib/trade_review_periods.js, from the same rows its own figures are counted from: the two cannot be computed differently, and the check above is that arithmetic reading itself back.</div>
        <div>The week opens at the 21:00 close of the sixth day before the review's day, the month at the 21:00 close of the day before the first of its month, and the rolling 30 days at the 21:00 close thirty days before the review's${longer.some(period => period.key === "lifetime") ? "; the lifetime opens at the earliest instant any record in this build reaches, and each account's own lifetime is its record to the same cutoff" : ""}; an account whose record does not reach that far back makes the period unstated rather than contributing the part it holds, and the period says which account and why.</div>
      </div>
    </div>
    <footer>
      <span>${esc(`${overall.counts.accounts} accounts · ${overall.counts.closed} closed · ${overall.counts.open} open at the cutoff · read-only`)}</span>
      <span>${esc(index && total ? `page ${index} of ${total}` : "")}</span>
    </footer>
  </section>`;
}

// The last page of the appendix: the per-pair win rate over every period the review states - the accounts together
// first, then each account alone.
//
// It is the instrument tables on the previous page read the other way round: those answer "what did this instrument
// make", this one "how often did this pair win", and both are counted from the same rows, so a pair's count here and
// its count there are the same count. The row under each table is the period's own rate, which is the figure the cover
// and every model's page print, so the columns can be added up rather than taken on trust.
function appendixPairRatesHtml(summary, meta) {
  const tables = summary.pair_tables || null;
  const overallHtml = tables ? pairRateTableHtml(tables.overall, summary.periods && summary.periods.periods, { overall: true }) : "";
  const accounts = tables && Array.isArray(tables.accounts) ? tables.accounts : [];
  const panels = accounts.map(entry => {
    const account = (summary.accounts || []).find(item => item && item.id === entry.id) || null;
    const html = pairRateTableHtml(entry.table, account && account.periods, { overall: false });
    return html ? `<div class="pt"><h3>${esc(entry.name)}</h3>${html}</div>` : "";
  }).filter(Boolean);
  if (!overallHtml && !panels.length) return "";
  const periods = summary.periods && Array.isArray(summary.periods.periods) ? summary.periods.periods.filter(Boolean) : [];
  const lifetime = periods.find(period => period.key === "lifetime") || null;
  const reach = lifetimeReachText(lifetime, { accounts: summary.accounts || [] });
  const generatedAt = meta.generatedAt || summary.generated_utc;
  const index = meta.index || null;
  const total = meta.total || null;
  const { overall } = summary;
  return `<section class="page appendix">
    <header class="top">
      <div>
        <h1>Appendix · the per-pair win rate, model by model</h1>
        <div class="cover-period">${esc(`${summary.day_label} · ${summary.period_line}`)}</div>
      </div>
      <div class="built">Built ${esc(stamp(generatedAt))}</div>
    </header>
    <div class="cover-body" style="display:block">
      <p>One row per pair, one column per period: the rate that pair's closed trades came to in that period, with the wins and the closes it was counted over beside it, so that one win from one close cannot be read as the same rate as forty from forty. The same pairs are counted in the instrument tables on the previous page - a pair's closes here and its closes there are the same closes - and the row at the foot of each table is the period's own rate, the figure the cover and every model's page print for it.</p>
      <div class="pair-tables">
        <div class="pt full"><h3>The accounts together</h3>${overallHtml}</div>
        ${panels.join("")}
      </div>
      ${reach ? `<p class="period-note">${esc(reach.trim())}</p>` : ""}
      <div class="source">
        <div>A dash is a pair that closed nothing in that period - an absence, and never a nought. Break-even trades are counted in the denominator exactly as they are in the period's own rate, and a period an account cannot state is named under its table rather than printed as a column of marks that could be read as either.</div>
        <div>Every cell is built once, in lib/trade_review_periods.js, from the same instrument tallies the previous page prints: the per-pair tables and the instrument tables cannot be computed differently, and the foot of each column is that arithmetic reading itself back.</div>
      </div>
    </div>
    <footer>
      <span>${esc(`${overall.counts.accounts} accounts · ${overall.counts.closed} closed · ${overall.counts.open} open at the cutoff · read-only`)}</span>
      <span>${esc(index && total ? `page ${index} of ${total}` : "")}</span>
    </footer>
  </section>`;
}

// The charges a record states: its net less its gross, and only where it states both. `Number(null)` is 0 and finite, so
// a guard written on `Number.isFinite(Number(value))` reads a missing net as zero and turns an open position's floating
// figure into a cost - which is exactly how -4.76 reached the 9 December ledger. `statedNumber` is the one conversion
// that keeps a missing figure missing, and `costsOf` is the one place a ledger row's costs are derived.
function costsOf(netValue, grossValue) {
  const net = statedNumber(netValue);
  const gross = statedNumber(grossValue);
  return net === null || gross === null ? null : net - gross;
}

// --- the audit ledger: every position, and the calculation behind its R ------------------------------------------------
//
// A table of R values that was set from the same field the page was set from proves nothing: it is one reading printed
// twice. So each line here is recomputed from what the account published - the price the entry filled at, the stop the
// order was accepted with, the lot size, and the instrument's monetary value per lot - and then compared with the figure
// the page states. `agrees` is that comparison: a row whose own arithmetic and the report's figure differ says so, and a
// row with no evidenced risk states that rather than being left out.
//
// The periods are attributed by the instant a position closed, and a position still open at the cutoff is in the
// day's pages and in no period at all - it has not closed, so no period has it. A position closed in parts is one row:
// its realised result is the whole position's, counted once over the risk it opened with, and `partial.deals` says how
// many deals made it.
function ledgerEntryFor(facts) {
  const {
    page, account, name, currency, positionId, ticket, symbol, side, openedUtc, closedUtc, status,
    fill, stop, stopEvidence, size, unit, unitLabel, gross, costs, net, floating, floatingSource, reportR, deals, source, periods
  } = facts;
  const closed = status !== "open";
  const riskPrice = Number.isFinite(fill) && Number.isFinite(stop) ? Math.abs(fill - stop) : null;
  const riskMoney = riskPrice !== null && Number.isFinite(unit) && unit > 0 && Number.isFinite(size) && size > 0 ? riskPrice * unit * size : null;
  const grossR = closed && riskMoney > 0 && Number.isFinite(gross) ? gross / riskMoney : null;
  const netR = closed && riskMoney > 0 && Number.isFinite(net) ? net / riskMoney : null;
  // The charges in this row's own R: its signed costs over its own original risk. The printed cost column of every
  // "How Net R adds up" table is the sum of these, so the ledger can state the same figure the page does - and the
  // unrounded one, which is what a reader checking a hundredth of rounding needs.
  const costsR = closed && riskMoney > 0 && Number.isFinite(gross) && Number.isFinite(net) ? (net - gross) / riskMoney : null;
  const closedMs = Date.parse(closedUtc || "");
  const inPeriod = key => Boolean(closed && periods && periods[key] && Number.isFinite(closedMs)
    && closedMs >= Number(periods[key].from_ms) && closedMs < Number(periods[key].to_ms));
  const stated = reportR && reportR.available === true ? Number(reportR.after_costs) : null;
  const agrees = netR === null ? stated === null : stated !== null && Math.abs(round(netR, 2) - stated) <= 0.005;
  return {
    page: Boolean(page),
    account,
    account_name: name || account,
    currency: currency || null,
    position_id: positionId === undefined ? null : positionId,
    ticket: ticket === undefined ? null : ticket,
    symbol: symbol || null,
    side: side || null,
    status: closed ? "closed" : "open",
    opened_utc: openedUtc || null,
    closed_utc: closedUtc || null,
    // Where every input came from: the fill, the accepted stop and the record it was read from, the size, the monetary
    // value per lot and the money all three are counted in.
    evidence: {
      fill: Number.isFinite(fill) ? fill : null,
      fill_source: "the price the entry filled at, in the account's own record",
      stop: Number.isFinite(stop) ? stop : null,
      stop_kind: stopEvidence && stopEvidence.kind ? stopEvidence.kind : null,
      stop_source: stopEvidence && stopEvidence.text ? stopEvidence.text : null,
      stop_snapshot: stopEvidence ? statedNumber(stopEvidence.snapshot) : null,
      stop_moved_to: stopEvidence ? statedNumber(stopEvidence.moved_to) : null,
      stop_conflict: Boolean(stopEvidence && stopEvidence.conflict),
      size: Number.isFinite(size) ? size : null,
      size_source: unitLabel === "lot_units" ? "the copy's own lot size on the destination account" : "the filled entry deal's volume, in lots",
      monetary_value: Number.isFinite(unit) ? unit : null,
      monetary_value_source: unitLabel === "lot_units" ? "the destination's stated lot units for the symbol" : "the instrument's contract size as the account published it",
      currency: currency || null
    },
    risk_price: riskPrice === null ? null : round(riskPrice, 6),
    risk_money: riskMoney === null ? null : round(riskMoney, 2),
    // Realised money only. A position still open at the cutoff has realised nothing: the figure its record carries is
    // the floating result on the last read of it, and it is stated in `floating` with the read it came from. Reading
    // `Number(null)` as a figure is how that floating 4.76 became a fabricated cost of -4.76 on 2026-12-09, so the
    // money fields are gated on the row having closed.
    gross_profit: closed && Number.isFinite(gross) ? round(gross, 2) : null,
    costs: closed && Number.isFinite(costs) ? round(costs, 2) : null,
    net_profit: closed && Number.isFinite(net) ? round(net, 2) : null,
    realised: closed,
    floating_profit: closed || !Number.isFinite(floating) ? null : round(floating, 2),
    floating_source: closed || floatingSource === null || floatingSource === undefined ? null : floatingSource,
    gross_r: grossR === null ? null : round(grossR, 2),
    net_r: netR === null ? null : round(netR, 2),
    costs_r: costsR === null ? null : round(costsR, 2),
    gross_r_exact: grossR,
    net_r_exact: netR,
    costs_r_exact: costsR,
    // Gross R plus cost R less net R, at full precision: zero on a whole row, and the figure that proves the printed
    // hundredth is rounding rather than a missing pound.
    r_identity: costsR === null || grossR === null || netR === null ? null : grossR + costsR - netR,
    report_gross_r: reportR && reportR.available === true && reportR.before_costs !== null ? Number(reportR.before_costs) : null,
    report_net_r: stated,
    agrees,
    periods: {
      daily: inPeriod("daily"),
      wtd: inPeriod("wtd"),
      mtd: inPeriod("mtd"),
      roll30: inPeriod("roll30"),
      rule: "a position is in a period by the instant it closed; a position still open at the cutoff is in no period"
    },
    partial: {
      deals: Number.isFinite(Number(deals)) ? Number(deals) : null,
      counted_once: true,
      note: Number(deals) > 2
        ? "closed in parts: the realised result is the whole position's, counted once over the risk it opened with"
        : "one entry and one exit"
    },
    source: source || null,
    unavailable: !closed
      ? "still open at the cutoff, so there is no realised result and no R"
      : riskMoney === null ? "no evidenced risk, so no R is stated" : null
  };
}

// Every position the review holds, as ledger entries: the day's pages first - each account's closed and open positions -
// and then the closes an account's record holds earlier in the week or the month, which are in the period tables and are
// not pages of this night.
//
// The facts come from the account's own row, never from the page: the case's trade block for the positions the review
// printed, and the lane's record for the closes before the window. `page` says which of the two a row is, so the printed
// appendix can show the day and the JSON can carry every period without either having to guess.
function ledgerRows({ lanes, relay, periods }) {
  const keys = Object.fromEntries((Array.isArray(periods) ? periods : []).map(period => [period.key, period]));
  const entries = [];
  const relayPart = ledgerRelayEntries({ lanes, relay, periods: keys });
  for (const lane of Array.isArray(lanes) ? lanes : []) {
    const history = lane.history instanceof Map ? lane.history : new Map();
    const periodRows = new Map((lane.period_rows || []).map(row => [String(row.ticket), row]));
    const printed = new Set();
    for (const entry of lane.cases || []) {
      const trade = entry.trade || {};
      const ticket = trade.ticket;
      printed.add(String(ticket));
      const record = history.get(String(ticket)) || null;
      const stopEvidence = entry.r && entry.r.stop_evidence ? entry.r.stop_evidence : record ? record.stopEvidence : null;
      const accepted = stopEvidence ? statedNumber(stopEvidence.price) : null;
      // A position the cutoff caught realises nothing. Its record's `profit` is the floating figure on the read the
      // snapshot was taken at, so it is passed as `floating` and the realised fields stay empty - the page prints this
      // row's money columns as em dashes, and the ledger's JSON says the same rather than inventing a cost from null.
      const rowClosed = Boolean(trade.closed_utc) && entry.status !== "open";
      entries.push(ledgerEntryFor({
        page: true,
        account: lane.id,
        name: lane.name,
        currency: lane.currency,
        positionId: ticket,
        ticket,
        symbol: trade.symbol,
        side: trade.side,
        openedUtc: trade.opened_utc,
        closedUtc: trade.closed_utc,
        status: entry.status,
        fill: Number(trade.entry_price),
        stop: accepted !== null ? accepted : Number(trade.initial_stop),
        stopEvidence,
        size: Number(trade.volume),
        unit: Number(trade.contract_size),
        unitLabel: "contract_size",
        gross: rowClosed ? statedNumber(trade.profit) : null,
        costs: rowClosed ? costsOf(trade.net_profit, trade.profit) : null,
        net: rowClosed ? statedNumber(trade.net_profit) : null,
        floating: rowClosed ? null : statedNumber(trade.profit),
        floatingSource: rowClosed
          ? null
          : "the floating result the account's own record states for a position still open at the cutoff, on the read this review was built from: it is not realised, is in no period and is in no cost",
        reportR: entry.r || null,
        deals: record ? record.row.deal_count : null,
        source: record ? "the lane's own record for this ticket" : "the review's page for this ticket",
        periods: keys
      }));
    }
    for (const [ticket, record] of history) {
      if (printed.has(String(ticket))) continue;
      const row = record.row || {};
      const periodRow = periodRows.get(String(ticket)) || null;
      entries.push(ledgerEntryFor({
        page: false,
        account: lane.id,
        name: lane.name,
        currency: lane.currency,
        positionId: row.position_id === undefined ? ticket : row.position_id,
        ticket,
        symbol: row.symbol,
        side: row.side,
        openedUtc: row?.opened?.time_utc || null,
        closedUtc: row?.closed?.time_utc || null,
        status: "closed",
        fill: Number(row.price_open),
        stop: (record.stopEvidence ? statedNumber(record.stopEvidence.price) : null) !== null
          ? statedNumber(record.stopEvidence.price)
          : Number(row.stop_loss),
        stopEvidence: record.stopEvidence,
        size: Number(row.volume),
        unit: Number(record.contract_size),
        unitLabel: "contract_size",
        gross: statedNumber(row.profit),
        costs: costsOf(row.net_profit, row.profit),
        net: statedNumber(row.net_profit),
        reportR: periodRow ? { available: periodRow.r !== null, after_costs: periodRow.r, before_costs: periodRow.r_before } : null,
        deals: row.deal_count,
        source: "the lane's own record: a close before this window, in the week, the month and the rolling 30 days",
        periods: keys
      }));
    }
  }
  return { entries: entries.concat(relayPart.entries), excluded: relayPart.excluded };
}

// The relay's positions in the same form: its copies in this window, and the copies its store holds from earlier in the
// week or the month. A copy's risk is its own - the destination's fill and lot size - over the level its source ticket
// was accepted with, so the denominator is never the lane's own money risk.
function ledgerRelayEntries({ lanes, relay, periods }) {
  const copies = [];
  for (const lane of Array.isArray(lanes) ? lanes : []) {
    for (const entry of lane.cases || []) {
      const copy = entry.relay;
      if (!copy || (copy.state !== "copied_closed" && copy.state !== "copied_open")) continue;
      copies.push({ copy, page: true, reportR: copy.r || null, stopEvidence: copy.r ? copy.r.stop_evidence : null });
    }
  }
  // The copies before this window are in the ledger only where the periods counted them. Where the copier's store cannot
  // tie an earlier copy to the stop its source ticket was accepted with, the relay states no longer period at all, so
  // those copies are not positions any period was counted from and the ledger does not print them as if they were. A
  // whole store that does not reach as far back as one period's first instant is a different matter: its copies are in the
  // periods it does state, so they are printed here, and the ledger's own note names the period the relay stands outside.
  // The count and the reason are returned with the entries, and the ledger page states them.
  const historyWhole = relay && relay.history && relay.history.complete === true;
  const historyRows = relay && relay.history && Array.isArray(relay.history.rows) ? relay.history.rows : [];
  for (const row of historyWhole ? historyRows : []) {
    if (copies.some(entry => String(entry.copy.position_id) === String(row.position_id))) continue;
    copies.push({ copy: row.copy, page: false, reportR: { available: row.r !== null, after_costs: row.r, before_costs: row.r_before }, stopEvidence: row.stop_evidence });
  }
  const excluded = historyWhole ? null : historyRows.length
    ? {
        copies: historyRows.length,
        reason: relay.history && relay.history.cash_note
          ? relay.history.cash_note
          : "the copier's store does not state a whole period's money"
      }
    : null;
  const entries = copies.map(({ copy, page, reportR, stopEvidence }) => {
    const stated = Boolean(reportR && reportR.available === true);
    const direct = stopEvidence ? statedNumber(stopEvidence.price) : null;
    const fromCopy = copy.r && copy.r.stop_evidence ? statedNumber(copy.r.stop_evidence.price) : null;
    const resolved = direct !== null ? direct : fromCopy !== null ? fromCopy : copy.r && Number.isFinite(Number(copy.r.stop)) ? Number(copy.r.stop) : Number.NaN;
    // A copy whose page states no R has no evidenced original risk, and the ledger does not invent one from a level the
    // page refused: its risk and its R are null, which is what "no R is stated" means on both sides of the check.
    const stop = stated ? resolved : null;
    return ledgerEntryFor({
      page,
      account: "relay",
      name: "cTrader relay",
      currency: copy.account_currency,
      positionId: copy.position_id,
      ticket: copy.source_ticket,
      symbol: copy.symbol,
      side: copy.side,
      openedUtc: copy.opened_utc,
      closedUtc: copy.closed_utc,
      status: copy.state === "copied_open" ? "open" : "closed",
      fill: Number(copy.price_open),
      stop,
      stopEvidence: stopEvidence || (copy.r && copy.r.stop_evidence) || null,
      size: Number(copy.volume),
      unit: Number(copy.spec && copy.spec.lot_units),
      unitLabel: "lot_units",
      gross: copy.state === "copied_open" ? null : statedNumber(copy.profit),
      costs: copy.state === "copied_open" ? null : costsOf(copy.net_profit, copy.profit),
      net: copy.state === "copied_open" ? null : statedNumber(copy.net_profit),
      floating: copy.state === "copied_open" ? statedNumber(copy.profit) : null,
      floatingSource: copy.state === "copied_open"
        ? "the copy's floating result on the destination's own read, for a position still open at the cutoff: not realised, and in no total"
        : null,
      reportR,
      deals: copy.deal_count,
      source: "the destination account's own record, matched to its source ticket by the copier's mapping store",
      periods
    });
  });
  return { entries, excluded };
}

// What a set of ledger rows comes to, for the printed subtotals: money summed as money, R summed as the positions' own R
// and never as a result over a summed risk. A total is null where any row in the set does not state it, so a subtotal can
// never cover part of the rows beneath it.
function ledgerTotals(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const closed = list.filter(row => row.status !== "open");
  // A row that states no figure states nothing: `null` read as a zero is how a subtotal comes to cover part of its rows.
  const number = (row, key) => (row[key] === null || row[key] === undefined || row[key] === "" ? null : Number(row[key]));
  const moneyOf = key => {
    // Money is realised money: a position still open at the cutoff has none, and is not a zero in the day's total.
    if (!closed.length) return null;
    const values = closed.map(row => number(row, key));
    return values.some(value => !Number.isFinite(value)) ? null : round(values.reduce((total, value) => total + value, 0), 2);
  };
  const rOf = exactKey => {
    if (!closed.length) return null;
    const values = closed.map(row => number(row, exactKey));
    return values.some(value => !Number.isFinite(value)) ? null : round(values.reduce((total, value) => total + value, 0), 2);
  };
  return {
    positions: list.length,
    closed: closed.length,
    open: list.length - closed.length,
    risk: moneyOf("risk_money"),
    gross: moneyOf("gross_profit"),
    costs: moneyOf("costs"),
    net: moneyOf("net_profit"),
    gross_r: rOf("gross_r_exact"),
    net_r: rOf("net_r_exact"),
    // Each row's own charges over its own risk, summed: the same figure the "How Net R adds up" cost column prints, and
    // the ledger's own proof that the column is the record's charges rather than whatever made rounded columns add.
    costs_r: rOf("costs_r_exact"),
    // The largest |gross R + cost R - net R| over the rows, at full precision. Zero over a whole set: a hundredth on a
    // page is rounding, not a missing pound.
    identity_max: (() => {
      const values = closed.map(row => number(row, "r_identity")).filter(value => Number.isFinite(value)).map(Math.abs);
      return values.length === closed.length ? (values.length ? Math.max(...values) : 0) : null;
    })(),
    missing_r: closed.filter(row => row.net_r === null).length,
    agrees: list.every(row => row.agrees === true),
    disagreeing: list.filter(row => row.agrees !== true).map(row => `${row.account}:${row.position_id}`)
  };
}

// The appendix's ledger page: every position of the day, one row each, grouped by account, with the risk its R was
// divided by and the money and R both readings agree on.
//
// It prints the day - the positions the pages above it are about - and nothing more, because the week's and the month's
// rows are the same arithmetic over more positions and would double the page count for figures the period tables already
// state. The whole ledger, every period the review states, is in the case JSON and the CSV beside the PDF.
function ledgerHtml(ledger, { summary, meta, index = null, total = null }) {
  const entries = (ledger && Array.isArray(ledger.entries) ? ledger.entries : []).filter(entry => entry.page === true);
  if (!entries.length) return "";
  const generatedAt = meta.generatedAt || summary.generated_utc;
  const { overall } = summary;
  const moneyOr = value => (value === null || value === undefined ? "—" : money(Number(value)));
  // A risk is a sum of money a reader checks, not a result: it carries no plus sign, and it is the same size whether the
  // position won or lost.
  const riskOr = value => (value === null || value === undefined ? "—" : Number(value).toFixed(2));
  const rOr = value => (value === null || value === undefined ? "—" : rText(Number(value)));
  const tone = value => (value === null || value === undefined ? "flat" : value < 0 ? "negative" : value > 0 ? "positive" : "flat");
  const row = entry => {
    const open = entry.status === "open";
    const ticket = entry.ticket === null || entry.ticket === undefined ? entry.position_id || "—" : entry.ticket;
    return `<tr><td>${esc(String(ticket))}${open ? " <span class=\"open-tag\">open</span>" : ""}</td><td class="n">${riskOr(entry.risk_money)}</td><td class="n ${tone(entry.gross_profit)}">${open ? "—" : moneyOr(entry.gross_profit)}</td><td class="n ${tone(entry.costs)}">${open ? "—" : moneyOr(entry.costs)}</td><td class="n ${tone(entry.net_profit)}">${open ? "—" : moneyOr(entry.net_profit)}</td><td class="n ${tone(entry.gross_r)}">${open ? "—" : rOr(entry.gross_r)}</td><td class="n ${tone(entry.net_r)}">${open ? "—" : rOr(entry.net_r)}</td></tr>`;
  };
  const groups = (summary.accounts || [])
    .map(account => ({ id: account.id, name: account.name, rows: entries.filter(entry => entry.account === account.id) }))
    .filter(group => group.rows.length);
  const panel = groupList => `<table class="ledger">
      <thead><tr><th style="width:74px">Ticket</th><th class="n" style="width:66px">Original risk</th><th class="n" style="width:62px">Gross P/L</th><th class="n" style="width:52px">Costs</th><th class="n" style="width:62px">Net P/L</th><th class="n" style="width:56px">Gross R</th><th class="n" style="width:56px">Net R</th></tr></thead>
      <tbody>${groupList.map(group => {
        const totals = ledgerTotals(group.rows);
        const name = group.name || group.id;
        return `<tr class="account"><td colspan="7">${esc(`${name} · ${totals.closed} closed${totals.open ? ` · ${totals.open} open` : ""}`)}</td></tr>
          ${group.rows.map(row).join("")}
          <tr class="total"><td>${esc(`${name} total`)}</td><td class="n">${esc(riskOr(totals.risk))}</td><td class="n ${tone(totals.gross)}">${esc(moneyOr(totals.gross))}</td><td class="n ${tone(totals.costs)}">${esc(moneyOr(totals.costs))}</td><td class="n ${tone(totals.net)}">${esc(moneyOr(totals.net))}</td><td class="n ${tone(totals.gross_r)}">${esc(rOr(totals.gross_r))}</td><td class="n ${tone(totals.net_r)}">${esc(rOr(totals.net_r))}</td></tr>`;
      }).join("")}</tbody>
    </table>`;
  const halves = [groups.slice(0, 2), groups.slice(2)];
  const all = ledgerTotals(entries);
  const every = ledger && Array.isArray(ledger.entries) ? ledger.entries : [];
  const allPeriods = ledgerTotals(every);
  const disagreements = every.filter(entry => entry.agrees !== true);
  const missing = every.filter(entry => entry.status !== "open" && entry.net_r === null).length;
  const currency = summary.overall.currency || summary.period_currency || "USD";
  const agreement = disagreements.length
    ? `<b>${disagreements.length} line${disagreements.length === 1 ? "" : "s"} do not reconcile</b> (${esc(disagreements.slice(0, 6).map(entry => `${entry.account}:${entry.position_id}`).join(", "))}${disagreements.length > 6 ? ", \u2026" : ""}): the ledger's own arithmetic and the figure the page states differ, and the difference is stated here rather than smoothed over.`
    : `Every line reconciles: the ledger's own arithmetic and the figure each page states agree to two places, over all ${every.length} positions this build holds.`;
  const panelTitles = [
    `${groups[0] ? groups[0].name : "The first account"} and ${groups[1] ? groups[1].name : "the second"}`,
    `${groups[2] ? groups[2].name : "The third account"} and ${groups[3] ? groups[3].name : "the relay"}`
  ];
  const opening = `<p>One row per position over the day, grouped by account. <b>Original risk</b> is the money a position was placed at risk with: the distance from the price it actually filled at to the stop its order was accepted with, times the instrument's monetary value and the lot size, in ${esc(currency)}. <b>Gross P/L</b> is the result before the venue's charges and <b>Costs</b> is what it charged, so <b>Net P/L</b> is gross plus costs; <b>Gross R</b> and <b>Net R</b> divide those two by that same risk. A position closed in parts is one row, its whole result counted once; one still open at the cutoff has no realised result and no R, and shows none.</p>`;
  const closing = `<b>The day, both halves added together:</b> ${all.positions} positions, ${all.closed} closed and ${all.open} open; original risk ${esc(riskOr(all.risk))} ${esc(currency)}; gross ${esc(moneyOr(all.gross))} and costs ${esc(moneyOr(all.costs))}, net ${esc(moneyOr(all.net))} ${esc(currency)}; Gross R ${esc(rOr(all.gross_r))} and Net R ${esc(rOr(all.net_r))} - the cover's own figures, arrived at row by row. <b>Cost R</b> over the same rows is ${esc(rOr(all.costs_r))}: each row's own charges divided by its own original risk, summed - the figure each model's "How Net R adds up" table prints as its cost adjustment - and Gross R plus Cost R is Net R at full precision (largest row difference ${all.identity_max === null ? "—" : Number(all.identity_max).toExponential(1)}, which is floating-point arithmetic and not a missing pound). ${agreement}${missing ? ` ${missing} closed position${missing === 1 ? " states" : "s state"} no R, and each is named in the case JSON with its reason.` : ""} The week's, the month's and the rolling 30 days' rows are the same arithmetic over more positions: the calculation ledger beside this PDF carries every position those periods are counted from - ${allPeriods.positions} rows in all, each with the fill, the accepted stop and the record it was read from - and the CSV beside it holds the same rows in a spreadsheet's form, with every R unrounded.${ledger.excluded && ledger.excluded.copies ? ` ${ledger.excluded.copies} earlier cop${ledger.excluded.copies === 1 ? "y is" : "ies are"} not in this ledger and in no period: ${esc(ledger.excluded.reason)} - the relay states no longer period rather than a figure over the copies whose risk it can evidence.` : ""}`;
  return `<section class="page appendix">
    <header class="top">
      <div>
        <h1>Appendix &middot; every position, and the risk its R was divided by</h1>
        <div class="cover-period">${esc(`${summary.day_label} · ${summary.period_line}`)}</div>
      </div>
      <div class="built">Built ${esc(stamp(generatedAt))}</div>
    </header>
    <div class="cover-body" style="display:block">
      ${opening}
      <div class="ledger-panels">
        <div class="lp"><h3>${esc(panelTitles[0])}</h3>${halves[0].length ? panel(halves[0]) : ""}</div>
        <div class="lp"><h3>${esc(panelTitles[1])}</h3>${halves[1].length ? panel(halves[1]) : ""}</div>
      </div>
      <p class="period-note">${closing}</p>
    </div>
    <footer>
      <span>${esc(`${overall.counts.accounts} accounts · ${overall.counts.closed} closed · ${overall.counts.open} open at the cutoff · read-only`)}</span>
      <span>${esc(index && total ? `page ${index} of ${total}` : "")}</span>
    </footer>
  </section>`;
}

function documentHtml(lanes, meta) {
  // One summary for the whole artefact. The cover is set from it here and the mail is set from it in `deliver`, so the two
  // cannot state different counts, money, R or win rates for one night.
  const summary = meta.summary || summaryOf(lanes, meta);
  const accountsById = new Map((summary.accounts || []).map(account => [account.id, account]));
  // One cover, then each model's own summary page and the trades it summarises, then the copier's account page, then the
  // appendix - definitions first, the longer periods' instruments last. A model's page travels immediately before its
  // trade pages, so the week's figure for one account is where that account's trades begin rather than a column a reader
  // has to hold in their head while turning pages; the relay comes after all three because its copies point into all
  // three, and its rows name the page each one is drawn on.
  const modelPages = lanes.filter(lane => (lane.cases || []).length && accountsById.has(lane.id)).length;
  const caseCount = lanes.reduce((sum, lane) => sum + (lane.cases || []).length, 0);
  const relayAccount = (summary.accounts || []).find(account => account.id === "relay" && account.available !== false) || null;
  const relayCopies = relayAccount ? relayCopyRows(lanes) : [];
  const relayPages = relayAccount && relayCopies.length ? 1 : 0;
  // A second appendix page only when the week or the month is a period of its own: a table per period, over the four
  // accounts, which is what the cover's day-only instrument table points to.
  const periodRows = summary.periods && Array.isArray(summary.periods.periods) ? summary.periods.periods.filter(Boolean) : [];
  const periodPages = periodRows.some(period => period.key !== "daily") ? 1 : 0;
  // The position ledger is a page of its own, after the definitions and before the longer periods: a reader checking a
  // figure on a model's page turns to the row it came from rather than to a file beside the PDF.
  const ledgerPages = meta.ledger && Array.isArray(meta.ledger.entries) && meta.ledger.entries.some(entry => entry.page === true) ? 1 : 0;
  // The evidence page sits between the definitions and the ledger: one table of what establishes each denominator and one
  // of the files those denominators were read from, so the paper trail is inside the document a reader is holding.
  const evidencePages = summary.evidence && Array.isArray(summary.evidence.accounts) && summary.evidence.accounts.length ? 1 : 0;
  // The per-pair win rate is the appendix's last page, and only where the review states more than the day: on a
  // day-only document the cover's own instrument table already answers for the day, and a second table of the same rows
  // would be a page that says nothing the cover has not said.
  const pairRows = summary.pair_tables && summary.pair_tables.overall && Array.isArray(summary.pair_tables.overall.rows)
    ? summary.pair_tables.overall.rows.length
    : 0;
  const pairPages = periodPages && pairRows ? 1 : 0;
  // The rolling 30 days against the 30 days before, with the figures behind the cover's bars: a page of its own, after
  // the longer periods' instruments and before the per-pair rates, because it is the one comparison no single-window
  // table can make and the cover states it as a picture rather than as two tables.
  const trendPages = periodPages && summary.trend && summary.trend.pairs && summary.trend.pairs.stated ? 1 : 0;
  const appendixPages = 1 + evidencePages + ledgerPages + periodPages + trendPages + pairPages;
  const total = 1 + modelPages + caseCount + relayPages + appendixPages;
  const appendixPage = total - periodPages - trendPages - pairPages - ledgerPages - evidencePages;
  const evidencePage = evidencePages ? appendixPage + 1 : null;
  const ledgerPage = ledgerPages ? appendixPage + evidencePages + 1 : null;
  const periodAppendixPage = periodPages ? appendixPage + evidencePages + ledgerPages + 1 : null;
  const trendAppendixPage = trendPages ? periodAppendixPage + 1 : null;
  const rateAppendixPage = pairPages ? total : null;
  // The recovered history, as the appendix states it: which file supplied the closes the night's own snapshot no longer
  // held, how many of them it added, the span the reads cover and whether that span is continuous. Read off the lanes, so
  // a build with no recovered history names none and a build whose reads left a hole says so in the same sentence.
  const recoveredLanes = lanes.filter(lane => lane.history_recovered);
  const recovered = recoveredLanes.length
    ? {
        lanes: recoveredLanes.map(lane => {
          const history = lane.history_recovered;
          const coverage = history.coverage || null;
          const openAt = history.open_at_cutoff || null;
          // The snapshot's own book, so the rebuilt one can be compared with it: two sets of ticket numbers, one from the
          // instants and one from the file the night was read from. A position opened in the gap between them appears in the
          // first alone - which is the whole reason the reconstruction exists.
          const snapshotOpen = (lane.cases || []).filter(entry => entry.status === "open").map(entry => String(entry.trade.ticket));
          const rebuilt = openAt ? openAt.positions.map(row => String(row.position_id)) : null;
          return {
            id: lane.id,
            label: lane.label || lane.id,
            file: history.source ? path.basename(String(history.source)) : null,
            reads: Number.isFinite(Number(history.reads)) ? Number(history.reads) : null,
            trades: Number(history.trades) || 0,
            from: history.from_utc || null,
            to: history.to_utc || null,
            complete: history.complete === true,
            holes: Array.isArray(history.window_holes) ? history.window_holes.length : 0,
            reason: history.coverage_reason || null,
            // The report's own window, which is a different claim from the history's: undefined when the recovered file
            // predates the two-state record, so a build reading an older file says nothing new rather than the wrong thing.
            report_complete: coverage ? coverage.report_complete === true : undefined,
            report_reason: coverage ? coverage.reason || null : null,
            history_through_utc: coverage ? coverage.history_through_utc || null : null,
            open_at_cutoff: openAt
              ? {
                  count: openAt.count,
                  positions: openAt.positions,
                  agrees: rebuilt !== null && rebuilt.length === snapshotOpen.length && rebuilt.every(id => snapshotOpen.includes(id)),
                  snapshot_count: snapshotOpen.length
                }
              : null
          };
        }),
        complete: recoveredLanes.every(lane => lane.history_recovered.complete === true)
      }
    : null;
  let page = 1;
  const pages = [coverHtml(lanes, { ...meta, summary, appendixPage, evidencePage, ledgerPage, periodAppendixPage, trendAppendixPage, rateAppendixPage, total })];
  // The ticket a copy names is drawn on exactly one page; the map is built while the pages are, so the relay's rows state
  // where to look rather than asking a reader to find the ticket in a hundred pages.
  const ticketPages = new Map();
  lanes.forEach(lane => {
    const entries = lane.cases || [];
    if (!entries.length) return;
    const account = accountsById.get(lane.id);
    if (account) {
      page += 1;
      pages.push(modelSummaryHtml(account, { summary, meta, index: page, total }));
    }
    entries.forEach(entry => {
      page += 1;
      const ticket = entry && entry.trade ? entry.trade.ticket : null;
      if (ticket !== null && ticket !== undefined) {
        const key = `${lane.id}:${ticket}`;
        if (!ticketPages.has(key)) ticketPages.set(key, page);
      }
      pages.push(pageHtml(entry, {
        index: page,
        total,
        generatedAt: meta.generatedAt,
        window: meta.window
      }));
    });
  });
  if (relayPages) {
    page += 1;
    pages.push(relaySummaryHtml(relayAccount, { summary, meta, index: page, total, copies: relayCopies, ticketPages }));
  }
  page += 1;
  pages.push(appendixHtml(summary, { ...meta, summary, recovered, index: page, total }));
  if (evidencePages) {
    page += 1;
    pages.push(evidenceHtml(summary, { ...meta, summary, index: page, total }));
  }
  if (ledgerPages) {
    page += 1;
    pages.push(ledgerHtml(meta.ledger, { summary, meta, index: page, total }));
  }
  if (periodPages) {
    page += 1;
    pages.push(appendixPeriodsHtml(summary, { ...meta, summary, index: page, total }));
  }
  if (trendPages) {
    page += 1;
    pages.push(trendAppendixHtml(summary.trend, { accounts: summary.accounts || [], summary, meta, index: page, total }));
  }
  if (pairPages) {
    page += 1;
    pages.push(appendixPairRatesHtml(summary, { ...meta, summary, index: page, total }));
  }
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"/><title>${esc(`Trade review ${meta.window.day}`)}</title><style>${PAGE_CSS}</style></head><body>${pages.join("")}</body></html>`;
}

// A page's facts column is the only block whose height cannot be known before it is laid out: a trade with three stop
// moves, two sequence checks and a long exit sentence is taller than the page, and `overflow: hidden` on the column
// would then print the bottom of it - the result line - nowhere at all. Measured on 2026-12-01: page 4 of that day's
// review put its Result block 117 px below the page edge. So the column is shrunk until it fits, by `zoom` (Chromium
// scales layout with it), down to 0.74 and no further: below that the type stops being readable.
//
// The cover's summary block and the appendix are measured the same way: they hold prose and cards whose height depends on
// how long the night's sentences turn out to be, and `overflow: hidden` on the sheet would turn a too-tall block into text
// printed off the page, which no reader sees and no sum admits. Both are `-- -body` blocks, so both are measured here: the
// 2026-12-02 cover ran 380 px past the footer once its notes said what a later read is.
//
// The statement below is inserted at the TOP of the block, because a paragraph appended under a block that is already
// too tall is a statement printed off the page.
//
// A cover that has to state a connection failure is allowed past 0.74, to 0.66: the red banner is the one block on
// these pages a reader must not be able to miss, and the choice at the bottom of this loop is between printing the
// last line of the alert off the page and giving up a few more per cent of the cover's type. Measured on the 2026-12-09
// failing fixture: a cover that fits at 0.76 with no banner fits at 0.70 with three failures on it. The floor is still a
// floor, and a cover that cannot fit at it says so in words, under the banner rather than above it so that the first
// thing on a page stating a failure remains the failure.
async function fitFactsColumns(page) {
  return page.evaluate(() => {
    const problems = [];
    const sheets = [...document.querySelectorAll(".page")];
    const blocks = [...document.querySelectorAll(".facts, .cover-body")];
    for (const block of blocks) {
      const sheet = block.closest(".page");
      if (!sheet) continue;
      const limit = sheet.getBoundingClientRect().bottom - 34; // clear of the footer rule
      const banner = block.querySelector(".connection-alert");
      const floor = banner ? 0.66 : 0.74;
      let scale = 1;
      while (block.getBoundingClientRect().bottom > limit && scale > floor) {
        scale = Math.max(floor, Number((scale - 0.03).toFixed(2)));
        block.style.zoom = String(scale);
      }
      if (block.getBoundingClientRect().bottom > limit) {
        const over = Math.round(block.getBoundingClientRect().bottom - limit);
        problems.push({ page: sheets.indexOf(sheet) + 1, scale, over });
        const note = `<p class="note"><b>Cut.</b> This block is ${over} px taller than the page even at ${Math.round(scale * 100)}%, so the last of it is cut. The case JSON beside this PDF carries every line of it.</p>`;
        if (banner) banner.insertAdjacentHTML("afterend", note);
        else block.insertAdjacentHTML("afterbegin", note);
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
//
// The mail is the same summary as the cover, in the form a phone can read: a title, the date, one reporting-period
// line, four figures, four account blocks and one pointer to the PDF. It is not a second report. No ticket is listed, no
// definition is re-set and no diagnostic is printed: a line in a mail has no page behind it, and a reader who wants the
// evidence opens the attachment.

// The four figures in the order the cover sets them, as plain-text columns: two spaces, the label, the figure, and what
// it counts. Padding rather than separators so the eye can run down the values.
function emailFigureLines(summary) {
  const pad = (text, width) => `${text}${" ".repeat(Math.max(0, width - text.length))}`;
  return summary.figures.map(figure => `  ${pad(figure.label, 18)}${pad(figure.value, 14)}${figure.note}`);
}

// One period in the mail's one-line form: the figures the cover's table sets, in the order the table sets them. A period
// that is not stated says so in words, exactly as the table's row does, because a mail that printed the rows it happens to
// hold would be a figure about a shorter period wearing the period's name.
function emailPeriodText(period) {
  const tally = period.tally;
  const stated = !period.coverage || period.coverage.stated !== false;
  if (!stated) {
    const reason = periodLimitText(period, { overall: true }) || (period.coverage && period.coverage.reason) || "not stated";
    return `not stated — ${reason}`;
  }
  return `${tally.closed} closed · ${periodWlb(tally)} · ${periodNetText(tally)} · ${periodRText(tally)} · ${periodRateText(tally)}`;
}

// What the mail states of the per-pair win rate: the same cells the PDF's per-pair page prints, scope by scope - the
// accounts together first, then each account in the order the cover states them - one row per pair and one column per
// period, and only the periods each scope can state, with the ones it cannot named under its own table.
//
// The columns are the four a reader compares a pair over: the week to date, the month to date, the rolling 30 days and
// the lifetime of the records. The day is not a column here: the day's own pairs are stated in the highlights above this
// table, and a fifth column at 375 px turns every cell of it into a fragment.
//
// The foot of each table is the period's own rate - the figure the cover prints for it - in the vocabulary of the cells
// over it (`pairRateCell`), so a period that closed nothing reads a dash there and Unavailable stays for a period that
// closed trades it cannot rate. For the accounts together that foot is the four accounts' closed trades pooled, never an
// average of their rates, so a small account cannot weigh as much as a large one.
function emailPairScopes(summary) {
  const tables = summary.pair_tables || null;
  if (!tables) return [];
  const scopes = [{
    name: "The accounts together",
    table: tables.overall,
    periods: summary.periods && Array.isArray(summary.periods.periods) ? summary.periods.periods : []
  }];
  for (const entry of Array.isArray(tables.accounts) ? tables.accounts : []) {
    const account = (summary.accounts || []).find(item => item && item.id === entry.id) || null;
    scopes.push({ name: entry.name, table: entry.table, periods: account && Array.isArray(account.periods) ? account.periods : [] });
  }
  return scopes
    .map(scope => {
      const rows = scope.table && Array.isArray(scope.table.rows) ? scope.table.rows : [];
      const columns = pairRateColumnsOf(scope.table, scope.periods);
      const stated = columns.stated.filter(column => MAIL_PAIR_KEYS.includes(column.key));
      const out = columns.out.filter(column => MAIL_PAIR_KEYS.includes(column.key));
      if (!rows.length || !stated.length) return null;
      const list = Array.isArray(scope.periods) ? scope.periods.filter(Boolean) : [];
      // The foot is the period's own rate in the cells' own vocabulary (`pairRateCell`), so a period that closed
      // nothing reads a dash under the column of dashes over it - as the cover prints a dash for the same period - and
      // Unavailable is kept for the period that closed trades and cannot rate them.
      const totalOf = column => pairRateCell(column.key, (list.find(entry => entry.key === column.key) || {}).tally).text;
      return {
        name: scope.name,
        columns: stated.map(column => ({ key: column.key, label: column.label, index: column.index })),
        rows: rows.map(row => ({
          label: row.label,
          cells: stated.map(column => row.cells[column.index] || { rated: false, text: "\u2014" })
        })),
        total: stated.map(totalOf),
        outs: out.map(column => `${column.label} not stated — ${column.reason}`)
      };
    })
    .filter(Boolean);
}

// The column keys the mail's per-pair table prints, in the order it prints them, and the sentence under the tables that
// says what a cell and a dash mean and how the combined rate is counted.
const MAIL_PAIR_KEYS = ["wtd", "mtd", "roll30", "lifetime"];
const MAIL_PAIR_NOTE = "Each cell is the pair's win rate with the wins and the closes it was counted over: 29.6% (8/27) is 8 wins in 27 closed trades. A dash is a pair that closed nothing in that period, never a nought. The accounts together are the four accounts' closed trades pooled, not an average of their rates, and the foot of each table is the period's own rate.";

// The per-pair table in the plain-text part: the same scope headings, the same columns and the same cells as the HTML
// part, padded into columns so a reader without a browser sees the week, the month, the thirty days and the lifetime
// beside each other on the pair's own line.
function emailPairLines(summary) {
  const scopes = emailPairScopes(summary);
  if (!scopes.length) return [];
  const lines = [];
  const pad = (text, width) => `${text}${" ".repeat(Math.max(0, width - text.length))}`;
  for (const scope of scopes) {
    // A blank line between the scopes: three tables in one run of text would read as one table with a pair called
    // "Win rate by pair · FTMO 2" in the middle of it.
    if (lines.length) lines.push("");
    lines.push(`Win rate by pair · ${scope.name}`);
    const labelWidth = Math.max(scope.rows.reduce((widest, row) => Math.max(widest, row.label.length), 0), "All closed trades".length) + 2;
    const widths = scope.columns.map((column, index) => Math.max(
      column.label.length,
      scope.total[index].length,
      ...scope.rows.map(row => String(row.cells[index].text || "\u2014").length)
    ) + 2);
    const rowText = (label, cells, width) => `  ${pad(label, labelWidth)}${cells.map((cell, index) => pad(cell, widths[index])).join("").replace(/\s+$/, "")}`;
    lines.push(rowText("Pair", scope.columns.map(column => column.label), labelWidth));
    for (const row of scope.rows) lines.push(rowText(row.label, row.cells.map(cell => String(cell.text || "\u2014")), labelWidth));
    lines.push(rowText("All closed trades", scope.total, labelWidth));
    for (const note of scope.outs) lines.push(`  ${note}`);
  }
  return lines;
}

// The period lines and the sentence naming the accounts that stand outside one: the same block the cover prints, in
// the plain text part, so a reader without a browser gets the day, the week, the month, the rolling 30 days - and the
// lifetime where the records date one - and
// nothing smaller - and the lifetime of the records where the document states one.
function emailPeriodLines(summary, { keys = null } = {}) {
  const all = summary.periods && Array.isArray(summary.periods.periods) ? summary.periods.periods : [];
  // The compact table the HTML part sets prints the four longer windows; the day is the four figures above it. A caller
  // that names no keys gets every period the review holds, in the review's own order.
  const periods = keys ? all.filter(period => period && keys.includes(period.key)) : all;
  if (!periods.length) return [];
  // The label column is as wide as the longest name in it - "Rolling 30 days" where that period is on the review.
  const labelWidth = periods.reduce((widest, period) => Math.max(widest, String(period.label || "").length), 0) + 2;
  const pad = (text, width) => `${text}${" ".repeat(Math.max(0, width - text.length))}`;
  const outs = periodOutsText(periods);
  // A period whose cash is whole and whose R is a subtotal says so here too, in the same one line the HTML part prints:
  // which period's Net R is not stated, with the long form in the appendix of the attached PDF.
  const rShort = periodRCoverageShort(periods).join(" ");
  const rNotes = rShort ? [`${rShort} The reason in full, and the subtotal this build can state, are in the appendix of the attached PDF.`] : [];
  return [
    periodsHeading(periods),
    ...periods.map(period => `  ${pad(period.label, labelWidth)}${emailPeriodText(period)}`),
    ...(outs ? [`  ${outs}`] : []),
    ...rNotes.map(text => `  ${text}`)
  ];
}

// One account block: three short lines and a heading, the same six facts the card carries.
function emailAccountLines(account) {
  if (!account.available) {
    const why = account.notes && account.notes.length ? account.notes[0].text : "no data was published for it";
    return [`${account.name}${account.label ? ` · ${account.label}` : ""}`, `  NOT PUBLISHED - ${why}`];
  }
  const realised = account.realised === null ? "Unavailable" : `${money(account.realised)}${account.currency ? ` ${account.currency}` : ""}`;
  const r = accountRText(account);
  const results = [
    `${account.win_rate.wins}W`,
    `${account.win_rate.losses}L`,
    ...(account.win_rate.breakevens ? [`${account.win_rate.breakevens}BE`] : []),
    account.win_rate.stated ? winRatePercent(account.win_rate.wins, account.win_rate.closed) : "—"
  ].join(" ");
  return [
    `${account.name} · ${account.label}${account.detail ? ` · ${account.detail}` : ""}`,
    `  Net realised P/L ${realised} · Net R ${r}`,
    `  ${account.counts.entered} entered · ${account.counts.closed} closed · ${account.counts.open} open · ${results}${account.counts.open ? ` · open P/L ${account.floating === null ? "Unavailable" : money(account.floating)}` : ""}`,
    `  ${account.instruments.length ? account.instruments.join(", ") : "—"}`,
    // Its own periods, in the same words and the same order the cover's table uses: the account's week is the figure
    // a reader on a phone is most likely to be looking for, and it must be the one the PDF states for the same account.
    ...(account.periods || []).map(period => `  ${period.label} ${emailPeriodText(period)}`)
  ];
}

function emailText(lanes, { window: win, pdfName, revised = false, revisionNote = null, summary: given = null }) {
  const summary = given || summaryOf(lanes, { window: win, revised, periods: win && win.day ? periodsForDay(win.day) : null });
  const provisional = summary.provisional && summary.provisional.active ? summary.provisional : null;
  // A failure inside the period leads the text part too: the plain-text reader is the one who cannot see a boxed red
  // block, so the words that head it are the first lines here and the subject already carries the tag.
  const connectionLines = connectionAlertLines(summary.connections || null);
  // The compact period table and the per-pair win rate, immediately under the four figures: the reader's own figures
  // first, then the four longer windows in one block, then the pairs those windows were made on, then the account
  // cards. The same order the HTML part sets, so the two parts of one message cannot be read two ways.
  const compactLines = emailPeriodLines(summary, { keys: MAIL_PAIR_KEYS });
  const pairLines = emailPairLines(summary);
  const lines = [
    connectionLines.length ? `CONNECTION ALERT - ${connectionLines.length} connection failure${connectionLines.length === 1 ? "" : "s"} in this reporting period` : null,
    ...connectionLines.map(line => `- ${line}`),
    connectionLines.length ? connectionAlertNote(summary.connections) : null,
    connectionLines.length ? "" : null,
    provisional
      ? `PROVISIONAL PREVIEW - not the completed ${win.day} review. Built ${provisional.minutes_before_cutoff === null ? "before" : `${Math.abs(Number(provisional.minutes_before_cutoff))} minutes before`} the 21:00 London cutoff, from records whose latest instant is ${provisional.data_through_utc || "not stated"}. Trades after that instant are not in these figures and nothing missing is counted as zero; the completed report is pending.`
      : null,
    revised ? `Revised presentation of the ${win.day} review. ${revisionSentence(win.day, revisionNote)}` : null,
    `Daily Trade Review · ${summary.day_label}`,
    summary.period_line,
    "",
    ...emailFigureLines(summary),
    "",
    ...(compactLines.length ? [...compactLines, ""] : []),
    ...(pairLines.length ? [...pairLines, "", MAIL_PAIR_NOTE, ""] : []),
    "",
    ...summary.accounts.flatMap(account => emailAccountLines(account)),
    "",
    summary.warning ? `Evidence. ${summary.warning}` : null,
    `Full trade charts and explanations are in the attached PDF.`,
    `Attachment: ${pdfName}`
  ].filter(line => line !== null && line !== undefined);
  return lines.join("\n").replace(/\n{3,}/g, "\n\n");
}

// The body as the document a browser - or the preview file beside the PDF - opens: the same wrapper an email client
// supplies, so the file and the part are the same bytes.
function emailDocument(body, title = "Daily Trade Review") {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<meta name="color-scheme" content="light"/>
<title>${esc(title)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f1ea;">
${body}
</body>
</html>`;
}

// The same summary as the mail's HTML part: one 640px table that collapses to the width of a phone, inline styles only
// (several clients drop a <style> block), no image, no web font, and every fact in text so nothing depends on colour.
// The four figures sit two by two and the account blocks are one row each, which is what makes the same body readable on
// a desktop and on a narrow screen without a second layout.
function emailHtml(summary, { pdfName, revised = false, revisionNote = null } = {}) {
  const serif = "Georgia,'Times New Roman',serif";
  const sans = "Helvetica,Arial,sans-serif";
  const ink = "#171612";
  const mid = "#3b372f";
  const muted = "#6d675d";
  const faint = "#9a9388";
  const border = "#ded7ca";
  const red = "#a53030";
  const green = "#246b48";
  const gold = "#b8841a";
  // The stop's own red, the one the cover's connection banner is boxed in, so the mail's block is the same block.
  const stop = "#8c1c1c";
  const colourOf = figure => (figure.tone === "negative" ? red : figure.tone === "positive" ? green : ink);
  // A section heading: larger than the little uppercase label that names a figure, bold and underlined, so a reader
  // scrolling a phone knows which block they are in without reading the block. `text-decoration:underline` is the
  // underline every client keeps; `text-underline-offset` is ignored where it is not supported, and the underline is
  // then simply under the text. The padding is the space above it, so a heading always opens its own block.
  const sectionHeading = text => `<div style="font:700 13px/1.45 ${sans};color:${ink};text-decoration:underline;text-underline-offset:4px;padding:18px 0 4px;">${esc(text)}</div>`;
  const figureCell = figure => `<td width="50%" style="width:50%;padding:0 8px 14px 0;vertical-align:top;">
            <div style="font:400 10px/1.4 ${sans};letter-spacing:.12em;text-transform:uppercase;color:${mid};">${esc(figure.label)}</div>
            <div style="font:700 23px/1.2 ${serif};color:${colourOf(figure)};padding-top:3px;">${esc(figure.value)}</div>
            <div style="font:400 12px/1.45 ${sans};color:${muted};padding-top:3px;">${esc(figure.note)}</div>
          </td>`;
  const figureRows = [];
  for (let index = 0; index < summary.figures.length; index += 2) {
    const pair = summary.figures.slice(index, index + 2);
    figureRows.push(`<tr>${pair.map(figureCell).join("")}${pair.length === 1 ? `<td width="50%" style="width:50%;"></td>` : ""}</tr>`);
  }
  // The periods the mail states, and what a period's own row cannot say: which accounts its total leaves out, and - in
  // one line - which period's Net R is not stated because a copy carries no evidenced original risk. The reason in full
  // is the appendix's, exactly as it is in the attached PDF, so the message points at it rather than printing a
  // paragraph about `mappings[].stop_price` between the figures and the account cards.
  const mailPeriods = summary.periods && Array.isArray(summary.periods.periods) ? summary.periods.periods : [];
  const mailOuts = periodOutsText(mailPeriods);
  // The cover's own R limit, in the table's words: a period whose cash is whole and whose multiple is a subtotal says so
  // here too, so a reader of the message cannot take the subtotal for the period's R.
  const mailRLimit = periodRCoverageShort(mailPeriods).join(" ");
  const mailRNotes = mailRLimit ? `${mailRLimit} The reason in full, and the subtotal this build can state, are in the appendix of the attached PDF.` : "";
  const mailPeriodNotes = [mailOuts, mailRNotes].filter(Boolean).join(" ");
  // The words a rate cell can hold where it has no rate: `Unavailable` is eleven characters where a percentage is five,
  // and at 375 px a period column holds 51 px of 12 px bold - less than the whole word. It is set with its own soft
  // hyphen, so it breaks as `Unavail-` over `able` instead of being clipped by the cell or running into the column
  // beside it, and `overflow-wrap` (on the cells) breaks it anywhere in a client that ignores the soft hyphen. Shared by
  // the per-pair tables and the compact period table above them, so a rate is set one way in both.
  const pairWord = rate => (rate === "Unavailable" ? "Unavail&shy;able" : esc(rate));
  const pairCellHtml = cell => {
    const value = cell && cell.text ? String(cell.text) : "\u2014";
    const match = /^([^\s(]+)\s+(\(.+\))$/.exec(value);
    const rate = match ? match[1] : value;
    const counts = match ? match[2] : "";
    const dash = rate === "\u2014";
    return `<span style="font:700 12px/1.35 ${sans};color:${dash ? faint : ink};">${pairWord(rate)}</span>${counts ? `<br/><span style="font:400 10px/1.3 ${sans};color:${muted};">${esc(counts)}</span>` : ""}`;
  };
  // The four longer periods as one compact table, directly under the four figures: the day is what those figures state,
  // and the week to date, the month to date, the rolling 30 days and the lifetime of the records are the four windows
  // behind them. It replaces the six bullets the mail used to carry, which said the day twice - once as a highlight and
  // once as a figure - and left the rolling 30 days and the lifetime to a later block. One row per period, one column
  // per figure, set to the same 31% + 4 x 17.25% geometry as the per-pair table directly below it, so the two read as
  // one block. A period the review cannot state keeps its row and says so in words, as the cover's row does.
  const mailCompactPeriods = (summary.periods && Array.isArray(summary.periods.periods) ? summary.periods.periods : [])
    .filter(period => period && MAIL_PAIR_KEYS.includes(period.key));
  const compactSub = (text, tone = muted) => `<br/><span style="font:400 10px/1.3 ${sans};color:${tone};">${text}</span>`;
  const compactRow = period => {
    const tally = period.tally || {};
    const stated = !period.coverage || period.coverage.stated !== false;
    const window = `${String(period.from_day || "").slice(5)} → ${String(period.to_day || "").slice(5)} · ${period.hours} h`;
    const name = `<td style="padding:6px 6px 6px 0;border-top:1px solid #efeae0;font:700 12px/1.35 ${sans};color:${ink};vertical-align:top;">${esc(period.label)}${compactSub(esc(window), faint)}</td>`;
    if (!stated) {
      const reason = periodLimitText(period, { overall: true }) || (period.coverage && period.coverage.reason) || "not stated";
      return `<tr>${name}<td colspan="4" style="padding:6px 0;border-top:1px solid #efeae0;font:400 11px/1.4 ${sans};color:${gold};vertical-align:top;">${esc(`Not stated — ${reason}`)}</td></tr>`;
    }
    const toneOf = value => (value === null || value === undefined ? faint : value < 0 ? red : value > 0 ? green : ink);
    const cell = (value, align = "right") => `<td align="${align}" style="padding:6px 0 6px 4px;border-top:1px solid #efeae0;vertical-align:top;overflow-wrap:break-word;word-wrap:break-word;">${value}</td>`;
    const figure = (text, sub, tone = ink) => `<span style="font:700 12px/1.35 ${sans};color:${tone};">${text}</span>${sub ? compactSub(sub) : ""}`;
    return `<tr>${name}${cell(figure(esc(String(tally.closed === undefined ? "—" : tally.closed)), esc(periodWlb(tally))))}${cell(figure(esc(periodNetText(tally)), "", toneOf(tally.net)))}${cell(figure(pairWord(periodRText(tally)), "", toneOf(tally.r)))}${cell(pairCellHtml({ text: winRateText(tally.wins, tally.closed) }))}</tr>`;
  };
  const compactPeriodsHtml = mailCompactPeriods.length
    ? `<tr><td style="padding:0 20px;">
          ${sectionHeading(periodsHeading(mailCompactPeriods))}
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;table-layout:fixed;">
            <tr>
              <td style="width:31%;padding:0 6px 4px 0;font:700 9px/1.35 ${sans};letter-spacing:.08em;text-transform:uppercase;color:${faint};">Period</td>
              <td align="right" style="width:15%;padding:0 0 4px 4px;font:700 9px/1.35 ${sans};letter-spacing:.08em;text-transform:uppercase;color:${faint};">Closed</td>
              <td align="right" style="width:18%;padding:0 0 4px 4px;font:700 9px/1.35 ${sans};letter-spacing:.08em;text-transform:uppercase;color:${faint};">Net P/L</td>
              <td align="right" style="width:18%;padding:0 0 4px 4px;font:700 9px/1.35 ${sans};letter-spacing:.08em;text-transform:uppercase;color:${faint};">Net R</td>
              <td align="right" style="width:18%;padding:0 0 4px 4px;font:700 9px/1.35 ${sans};letter-spacing:.08em;text-transform:uppercase;color:${faint};">Win rate</td>
            </tr>
            ${mailCompactPeriods.map(compactRow).join("")}
          </table>
          ${mailPeriodNotes ? `<div style="font:400 11px/1.5 ${sans};color:${muted};padding:6px 0 0;">${esc(mailPeriodNotes)}</div>` : ""}
        </td></tr>`
    : "";
  // The per-pair win rate, in the mail's own shape: one table per scope - the accounts together first, then each account
  // in the order the cover states them - one row per pair and one column per period (the week to date, the month to date,
  // the rolling 30 days, the lifetime). These are the cells the PDF's per-pair page prints, in the same words; the rate is
  // bold and the wins and closes it was counted over sit under it, so one win from one close cannot be read as the rate
  // forty from forty made. The foot of each table is the period's own rate - the figure the cover prints - in the same
  // vocabulary as the cells over it, so a period that closed nothing is a dash there as it is in its column; a column
  // can be added up rather than taken on trust. A period a scope cannot state is a sentence under its table rather than a
  // column of dashes, so a limit never reads as a quiet month.
  const pairScopes = emailPairScopes(summary);
  const pairScopeHtml = scope => `
          <div style="font:700 10px/1.4 ${sans};letter-spacing:.12em;text-transform:uppercase;color:${mid};padding:14px 0 5px;">${esc(scope.name)}</div>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;table-layout:fixed;">
            <tr>
              <td style="width:31%;padding:0 6px 4px 0;font:700 9px/1.35 ${sans};letter-spacing:.08em;text-transform:uppercase;color:${faint};">Pair</td>
              ${scope.columns.map(column => `<td align="right" style="width:17.25%;padding:0 0 4px 4px;font:700 9px/1.35 ${sans};letter-spacing:.08em;text-transform:uppercase;color:${faint};">${esc(column.label)}</td>`).join("")}
            </tr>
            ${scope.rows.map(row => `<tr>
              <td style="padding:6px 6px 6px 0;border-top:1px solid #efeae0;font:400 12px/1.35 ${sans};color:${ink};vertical-align:top;">${esc(row.label)}</td>
              ${row.cells.map(cell => `<td align="right" style="padding:6px 0 6px 4px;border-top:1px solid #efeae0;vertical-align:top;overflow-wrap:break-word;word-wrap:break-word;">${pairCellHtml(cell)}</td>`).join("")}
            </tr>`).join("")}
            <tr>
              <td style="padding:7px 6px 3px 0;border-top:1px solid ${ink};font:700 12px/1.35 ${sans};color:${ink};vertical-align:top;">All closed trades</td>
              ${scope.total.map(text => `<td align="right" style="padding:7px 0 3px 4px;border-top:1px solid ${ink};vertical-align:top;overflow-wrap:break-word;word-wrap:break-word;">${pairCellHtml({ text })}</td>`).join("")}
            </tr>
          </table>
          ${scope.outs.map(note => `<div style="font:400 11px/1.5 ${sans};color:${muted};padding-top:4px;">${esc(note)}</div>`).join("")}`;
  const mailPairHtml = pairScopes.length
    ? `<tr><td style="padding:0 20px;">
          ${sectionHeading("Win rate by pair")}
          ${pairScopes.map(pairScopeHtml).join("")}
          <div style="font:400 11px/1.5 ${sans};color:${muted};padding:8px 0 4px;">${esc(MAIL_PAIR_NOTE)}</div>
        </td></tr>`
    : "";
  const accountBlock = account => {
    if (!account.available) {
      const why = account.notes && account.notes.length ? account.notes[0].text : "no data was published for it";
      return `<tr><td style="padding:0 0 10px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid ${border};border-left:3px solid ${gold};">
            <tr><td style="padding:12px 14px;">
              <div style="font:700 15px/1.3 ${sans};color:${ink};">${esc(account.name)}</div>
              <div style="font:400 12px/1.45 ${sans};color:${muted};padding-top:2px;">${esc(account.label || "")}</div>
              <div style="font:400 13px/1.5 ${sans};color:${gold};padding-top:6px;">Not published. ${esc(why)}</div>
            </td></tr>
          </table>
        </td></tr>`;
    }
    const realised = account.realised === null ? "Unavailable" : `${money(account.realised)}${account.currency ? ` ${account.currency}` : ""}`;
    const realisedColour = account.realised === null ? ink : account.realised < 0 ? red : account.realised > 0 ? green : ink;
    const rValue = accountRText(account);
    const rColour = account.r.after === null ? ink : account.r.after < 0 ? red : account.r.after > 0 ? green : ink;
    const rate = account.win_rate;
    const results = [`${rate.wins}W`, `${rate.losses}L`, ...(rate.breakevens ? [`${rate.breakevens}BE`] : []), rate.stated ? winRatePercent(rate.wins, rate.closed) : "—"].join(" · ");
    const line = (label, value) => `<tr>
                <td style="font:400 10px/1.6 ${sans};letter-spacing:.1em;text-transform:uppercase;color:${faint};padding:0 10px 0 0;white-space:nowrap;vertical-align:top;">${esc(label)}</td>
                <td style="font:400 13px/1.6 ${sans};color:${mid};vertical-align:top;">${esc(value)}</td>
              </tr>`;
    return `<tr><td style="padding:0 0 10px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid ${border};border-left:3px solid ${ink};">
            <tr><td style="padding:12px 14px;">
              <div style="font:700 15px/1.3 ${sans};color:${ink};">${esc(account.name)}</div>
              <div style="font:400 12px/1.45 ${sans};color:${muted};padding-top:2px;">${esc([account.label, account.detail].filter(Boolean).join(" · "))}</div>
              <div style="font:700 24px/1.2 ${serif};color:${realisedColour};padding:7px 0 1px;">${esc(realised)}</div>
              <div style="font:400 13px/1.5 ${sans};color:${mid};padding-bottom:8px;">Net R <span style="font-weight:700;color:${rColour};">${esc(rValue)}</span>${account.r.before !== null ? ` <span style="color:${faint};">· before costs ${esc(rText(account.r.before))}</span>` : ""}</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border-top:1px solid #efeae0;">
                <tr><td colspan="2" style="padding:0;height:7px;line-height:7px;">&nbsp;</td></tr>
                ${line("Trades", `${account.counts.entered} entered · ${account.counts.closed} closed · ${account.counts.open} open`)}
                ${line("Results", results)}
                ${line("Instruments", account.instruments.length ? account.instruments.join(" · ") : "—")}
                ${account.counts.open ? line("Open P/L", account.floating === null ? "Unavailable" : money(account.floating)) : ""}
                ${(account.periods || []).map(period => line(period.label, emailPeriodText(period))).join("")}
              </table>
            </td></tr>
          </table>
        </td></tr>`;
  };
  const body = `<div style="margin:0;padding:0;background:#f4f1ea;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;background:#f4f1ea;">
    <tr><td align="center" style="padding:14px 8px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;max-width:640px;border-collapse:collapse;background:#ffffff;">
        ${connectionAlertEmailHtml(summary.connections || null, { ink, mid, stop, sans })}
        <tr><td style="padding:22px 20px 0;">
          <div style="font:400 10px/1.4 ${sans};letter-spacing:.14em;text-transform:uppercase;color:${mid};">Daily Trade Review</div>
          <div style="font:700 25px/1.25 ${serif};color:${ink};padding-top:5px;">${esc(summary.day_label)}</div>
          <div style="font:400 13px/1.5 ${sans};color:${muted};padding-top:3px;">${esc(summary.period_line)}</div>
          ${revised ? `<div style="font:400 12px/1.5 ${sans};color:${gold};padding-top:6px;"><b>Revised presentation.</b> ${esc(revisionSentence(summary.window.day, revisionNote))}</div>` : ""}
          ${summary.provisional && summary.provisional.active ? `<div style="font:400 12px/1.5 ${sans};color:${gold};padding-top:6px;"><b>Provisional preview - not the completed daily report.</b> Built ${esc(summary.provisional.minutes_before_cutoff === null ? "before" : `${Math.abs(Number(summary.provisional.minutes_before_cutoff))} minutes before`)} the 21:00 London cutoff, from records whose latest instant is ${esc(summary.provisional.data_through_utc || "not stated")}. Trades after that instant are not in these figures and nothing missing is counted as zero; the completed report is pending.</div>` : ""}
        </td></tr>
        <tr><td style="padding:16px 20px 0;"><div style="border-top:2px solid ${ink};height:1px;line-height:1px;">&nbsp;</div></td></tr>
        <tr><td style="padding:10px 20px 0;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">${figureRows.join("")}</table>
        </td></tr>
        ${compactPeriodsHtml}
        ${mailPairHtml}
        <tr><td style="padding:0 20px;">${sectionHeading("By account")}</td></tr>
        <tr><td style="padding:4px 20px 0;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">${summary.accounts.map(accountBlock).join("")}</table>
        </td></tr>
        ${summary.warning ? `<tr><td style="padding:4px 20px 0;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr>
            <td style="border-left:3px solid ${gold};padding:2px 0 2px 10px;font:400 12px/1.5 ${sans};color:${mid};"><b style="color:${ink};">Evidence.</b> ${esc(summary.warning)}</td>
          </tr></table>
        </td></tr>` : ""}
        <tr><td style="padding:16px 20px 6px;">
          <div style="font:400 14px/1.5 ${sans};color:${mid};">Full trade charts and explanations are in the attached PDF.</div>
        </td></tr>
        <tr><td style="padding:0 20px 20px;">
          <div style="border-top:1px solid ${border};padding-top:8px;font:400 11px/1.5 ${sans};color:${faint};">${esc(pdfName)} · read-only: a reading of the accounts' own record, not proof of a live trade or an edge.</div>
        </td></tr>
      </table>
    </td></tr>
  </table>
</div>`;
  return emailDocument(body, `Daily Trade Review · ${summary.day_label}`);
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
// The build's own identity, written into the case JSON, the annotation audit and the delivery line: the builder's path,
// the sha256 of the bytes that actually ran, the commit the checkout is at, whether those bytes are that commit's own, and
// the template's version. The 8 December review was drawn by a builder two commits behind the branch and nothing in its own
// files said so; the fix is to state the two versions separately rather than one word "commit" that means both. The
// builder's sha256 is authoritative - it is a hash of the bytes that drew the page - and the repository head is what the
// checkout beside those bytes was at when it ran, which is a different claim and is labelled as one.
function gitOutput(args) {
  try {
    return execFileSync("git", ["-C", REPO_ROOT, ...args], {
      encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "ignore"]
    }).trim() || null;
  } catch {
    return null;
  }
}

// The checkout's own files, read when git cannot be run: HEAD either holds the hash itself (a detached head, which is how
// the trading host is deployed) or names a ref, whose value is a loose file or one line of packed-refs. Never fatal - an
// unreadable .git returns null and the file's own hash still identifies the bytes.
function readGitHead(root) {
  try {
    const head = fs.readFileSync(path.join(root, ".git", "HEAD"), "utf8").trim();
    let hash = null;
    if (/^[0-9a-f]{40}$/i.test(head)) {
      hash = head;
    } else if (head.startsWith("ref:")) {
      const ref = head.slice(4).trim();
      try {
        hash = fs.readFileSync(path.join(root, ".git", ref), "utf8").trim();
      } catch {
        const packed = fs.readFileSync(path.join(root, ".git", "packed-refs"), "utf8");
        const line = packed.split(/\r?\n/).find(entry => entry.trim().endsWith(` ${ref}`));
        if (line) hash = line.trim().split(/\s+/)[0];
      }
    }
    return hash && /^[0-9a-f]{7,40}$/i.test(hash) ? hash.slice(0, 12) : null;
  } catch {
    return null;
  }
}

function builderIdentity() {
  const file = path.join(__dirname, "build-trade-review-pdf.js");
  let sha256 = null;
  try {
    sha256 = crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
  } catch {
    sha256 = null;
  }
  const relativeFile = path.relative(REPO_ROOT, file).split(path.sep).join("/");
  let head = null;
  let headSource = null;
  if (process.env.TRADE_REVIEW_BUILD_COMMIT) {
    head = process.env.TRADE_REVIEW_BUILD_COMMIT;
    headSource = "env";
  }
  if (!head) {
    // Best effort, and never fatal: a checkout without git still builds, and the hash above identifies the bytes anyway.
    head = gitOutput(["rev-parse", "--short=12", "HEAD"]);
    if (head) headSource = "git";
  }
  // git is not always on the task's PATH - measured on the host on 2026-12-08, where the SYSTEM run named no commit at
  // all - so the checkout's own files are read as the fallback rather than leaving the audit without one: an audit that
  // cannot say which commit it came from cannot show that a reverted checkout is what drew the page.
  if (!head) {
    head = readGitHead(REPO_ROOT);
    if (head) headSource = "checkout-files";
  }
  // Are the bytes that ran the bytes that commit holds? git names a file's content by its own object id, so the question is
  // answered by two ids rather than by a diff: the working file's, and the blob at HEAD. Null where git cannot answer - an
  // unstated comparison is not a match.
  const workingBlob = gitOutput(["hash-object", "--", file]);
  const headBlob = gitOutput(["rev-parse", `HEAD:${relativeFile}`]);
  return {
    file: relativeFile,
    sha256,
    // Kept for the delivery line and the case JSON, both of which already carry `commit`; identical to `repository_head`.
    commit: head,
    repository_head: head,
    repository_head_source: headSource,
    repository_blob: headBlob,
    working_blob: workingBlob,
    // true only where both ids are known and equal: the builder that drew this artifact is exactly the committed one.
    matches_repository_head: headBlob && workingBlob ? headBlob === workingBlob : null,
    built_at_utc: new Date().toISOString(),
    template_version: BUILD_TEMPLATE_VERSION,
    node: process.version
  };
}

// The same two facts in one sentence, for the page: which bytes drew it, and which commit the checkout was at - with the
// comparison stated only where git could answer it, so a build from an uncommitted tree says that rather than implying the
// commit's own bytes were used.
function builderSentence(builder) {
  if (!builder) return null;
  const bytes = builder.sha256 ? `sha256 ${builder.sha256.slice(0, 16)}\u2026` : "an unreadable sha256";
  const head = builder.repository_head
    ? `a checkout at commit ${builder.repository_head}${builder.repository_head_source === "env" ? " (named by the run's environment)" : builder.repository_head_source === "checkout-files" ? " (read from the checkout's own .git files: git was not on the task's PATH)" : ""}`
    : "a checkout whose commit this build cannot name";
  const match = builder.matches_repository_head === true
    ? "those bytes are exactly that commit's, so the code that drew this is the code in the repository"
    : builder.matches_repository_head === false
      ? "those bytes are NOT that commit's: the builder was edited or deployed from another revision after the checkout reached that commit, and the sha256 above - not the commit - is what identifies what drew this"
      : "whether those bytes are that commit's is not stated here, because git could not answer the question on the machine that ran the build";
  return `Drawn by ${builder.file} at ${bytes}, from ${head}; ${match}. The builder's sha256 is the authoritative version of this artifact: the commit names the checkout, the hash names the bytes.`;
}

function appendDeliveryRecord(pdfPath, { day, sendKey, result, builder = null, annotations = null }) {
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
    recipients: result.recipients || [],
    // Which code drew the attachment, and what its annotation audit answered before the send: the two facts a later
    // reader needs to tell a corrected review from the one it replaces.
    builder: builder || builderIdentity(),
    annotations: annotations ? { charts: annotations.charts, ok: annotations.ok } : null
  };
  fs.appendFileSync(target, `${JSON.stringify(record)}\n`, "utf8");
  return target;
}

async function deliver({ options, lanes, pdfPath, day, window: win, log, summary = null, builder = null, annotations = null, connections = null }) {
  const pdfName = path.basename(pdfPath);
  const cases = lanes.flatMap(lane => lane.cases);
  const early = cases.filter(entry => entry.sequence.verdict === "placed_early").length;
  const invalid = cases.filter(entry => entry.sequence.verdict === "invalid").length;
  // The mail is set from the same summary as the cover: `main` hands its own in, and a caller that does not gets one
  // computed from the lanes it passed, so the two documents can never disagree about the night.
  const shared = summary || summaryOf(lanes, { window: win, revised: options.revised === true, periods: win && win.day ? periodsForDay(win.day) : null, connections });
  // The tag is the one thing a subject line can carry before the mail is opened: a night with a connection failure says
  // so in its subject, and a night without one has no tag at all - the subject a healthy night always had.
  const connectionCount = shared.connections && Number.isFinite(Number(shared.connections.count)) ? Number(shared.connections.count) : 0;
  const connectionTag = connectionCount ? "[CONNECTION ALERT] " : "";
  // The subject counts what the body counts: the four accounts' closed and open trades, so a reader who sees "73 closed"
  // in the mail does not meet "58 closed" in the subject on the way back.
  const subject = options.subject || `${connectionTag}${shared.provisional && shared.provisional.active ? "PROVISIONAL PREVIEW - " : ""}Trade review ${day}: ${shared.overall.counts.closed} closed, ${shared.overall.counts.open} open at cutoff, ${early} placed early${invalid ? `, ${invalid} incomplete` : ""}`;
  const text = emailText(lanes, { window: win, pdfName, revised: options.revised === true, revisionNote: options.revisionNote || null, summary: shared });
  // The HTML body, built here from the same summary so the message's alternative part is the file beside the PDF. It is
  // written whether the message is posted, relayed or merely assembled, so the exact bytes can be opened before sending.
  const html = emailHtml(shared, { pdfName, revised: options.revised === true, revisionNote: options.revisionNote || null });
  const htmlPath = pdfPath.replace(/\.pdf$/i, "-email.html");
  try {
    fs.writeFileSync(htmlPath, html, "utf8");
    log(`the HTML body is ${relative(htmlPath)}, ${Buffer.byteLength(html, "utf8")} bytes: the exact part the message carries`);
  } catch (error) {
    log(`the HTML body could not be written beside the PDF: ${error.message}`);
  }
  // The n8n route first: it is the only mailbox the repository is already authorised to send from, and it is the route
  // the host is configured with. The SMTP relay stays as the fallback a differently-configured host can still use.
  const n8nConfig = n8nMail.readConfig(process.env);
  const n8nReport = n8nMail.describeConfig(n8nConfig);
  if (n8nReport.ok) {
    const sendKey = options.mailKey || day;
    const payload = n8nMail.buildPayload({ day, sendKey, subject: options.subject ? subject : `[trade-review-${sendKey}] ${subject}`, text, html, pdfPath, to: n8nConfig.to });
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
      const audit = appendDeliveryRecord(pdfPath, { day, sendKey, result, builder, annotations });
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
      html,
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

// The ledger as a file a spreadsheet opens: one row per position, every column named, the evidence beside the arithmetic.
// It is the same entries the appendix prints and the case JSON carries, in the form a reader can sort and check.
function ledgerCsv(ledger) {
  const columns = [
    "account", "account_name", "currency", "position_id", "ticket", "symbol", "side", "status", "opened_utc", "closed_utc",
    "fill", "original_stop", "stop_kind", "stop_source", "stop_snapshot", "stop_moved_to", "size", "monetary_value",
    "risk_price", "risk_money", "gross_profit", "costs", "net_profit", "gross_r", "net_r", "costs_r",
    "gross_r_exact", "net_r_exact", "costs_r_exact", "r_identity",
    "report_gross_r", "report_net_r", "agrees", "daily", "wtd", "mtd", "roll30", "deals", "partial_close", "unavailable"
  ];
  const cell = value => {
    const text = value === null || value === undefined ? "" : String(value);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const rows = (ledger && Array.isArray(ledger.entries) ? ledger.entries : []).map(entry => [
    entry.account, entry.account_name, entry.currency, entry.position_id, entry.ticket, entry.symbol, entry.side, entry.status,
    entry.opened_utc, entry.closed_utc,
    entry.evidence.fill, entry.evidence.stop, entry.evidence.stop_kind, entry.evidence.stop_source,
    entry.evidence.stop_snapshot, entry.evidence.stop_moved_to, entry.evidence.size, entry.evidence.monetary_value,
    entry.risk_price, entry.risk_money, entry.gross_profit, entry.costs, entry.net_profit, entry.gross_r, entry.net_r,
    entry.costs_r, entry.gross_r_exact, entry.net_r_exact, entry.costs_r_exact, entry.r_identity,
    entry.report_gross_r, entry.report_net_r, entry.agrees === true ? "yes" : "no",
    entry.periods.daily ? "yes" : "no", entry.periods.wtd ? "yes" : "no", entry.periods.mtd ? "yes" : "no", entry.periods.roll30 ? "yes" : "no",
    entry.partial.deals, entry.partial.note, entry.unavailable
  ].map(cell).join(","));
  return `${columns.join(",")}\n${rows.join("\n")}\n`;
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
function buildLane({ def, laneRoot, levelsDoc, levelsPath, win, statePath, stateNote, relay = null, historyDoc = null }) {
  const lane = {
    id: def.id,
    label: def.label || null,
    enabled: def.enabled !== false,
    magic: Number(def.magic),
    account: [def.account_login_masked, def.account_server].filter(Boolean).join(" / ") || null,
    currency: null,
    available: false,
    notes: [],
    cases: [],
    counts: { closed: 0, open: 0 },
    realised: 0,
    floating: 0,
    snapshot_utc: null,
    // The oldest close this account's record holds for this lane, and how many closes it holds: what the week and the
    // month to date are measured against.
    history_from_ms: null,
    history_oldest_close_ms: null,
    history_truncated: false,
    history_window_days: null,
    history_recovered: null,
    history_trades: 0,
    state_file: statePath || null,
    // What the connection monitor reads: the snapshot's own statement of its terminal (a snapshot that could not be read
    // states nothing and is not a disconnection), every fill and close instant the record holds, and the trader state's
    // placement rows in the shape the lib counts missed trades from. Set at the end of this function, once the record is
    // in hand; a lane whose snapshot is missing keeps these empty values.
    connected: null,
    trade_instants: [],
    connection_state: { supplied: false, store_from_ms: null, missed: [] }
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
  // How far back this account's own record reaches for this lane: the oldest close its snapshot holds over the same magic
  // and comment prefix the window is read with. A week or a month to date is only stated where this reaches past the day
  // the period opened - a record that begins on 1 December cannot say what December opened with, and a table that printed
  // three days of a month as the month would be the fault this field exists to prevent.
  // The closes this account's record holds for this lane, over the same magic and comment prefix the window is read with.
  // A ticket is counted once: the copier writes one mapping per attempt and a snapshot can list a position twice, so the
  // first row for a ticket is the one kept, exactly as the day's own count keeps it.
  const recordRows = [];
  const recordSeen = new Set();
  for (const row of Array.isArray(feed.closed_trades) ? feed.closed_trades : []) {
    if (!row || Number(row.magic) !== Number(lane.magic) || !String(row.comment || "").startsWith("l2l-rule")) continue;
    // The account's own identity of the position, which is what the recovered record is keyed by too: a ticket number is
    // not on every row a snapshot publishes, and a set keyed by an absent field would let one close in twice.
    const identity = row.position_id ?? row.ticket;
    const key = identity === undefined || identity === null ? null : String(identity);
    if (key !== null && recordSeen.has(key)) continue;
    if (key !== null) recordSeen.add(key);
    recordRows.push(row);
  }
  // Closes this snapshot no longer holds, recovered from an earlier published snapshot of the same account (see
  // `scripts/recover-trade-history.js`). The bridge reads a bounded window of the account's history - fourteen days - so
  // the oldest close in a snapshot is that window's edge and not the account's first trade. A recovered row is the
  // record's own row, read at the last commit of a snapshot that still held it, with its own fill, stop, money and
  // instants; it extends the reach of the week, the month and the rolling 30 days and adds no page to the night, because a
  // close from 12 November is not a trade this window holds.
  const recovered = historyDoc && Array.isArray(historyDoc.trades) ? historyDoc : null;
  const recoveredRows = [];
  if (recovered) {
    for (const row of recovered.trades) {
      if (!row || Number(row.magic) !== Number(lane.magic) || !String(row.comment || "").startsWith("l2l-rule")) continue;
      const key = row.position_id === undefined || row.position_id === null ? null : String(row.position_id);
      if (key === null || recordSeen.has(key)) continue;
      recordSeen.add(key);
      recoveredRows.push({ ...row, recovered_from: row.recovered_from || null });
    }
    recordRows.push(...recoveredRows);
  }
  const historyMs = recordRows.map(row => Date.parse(row?.closed?.time_utc || "")).filter(Number.isFinite);
  // How far back this account's record speaks for, which is not the same as its oldest close: a bounded export begins at
  // the window's edge, and a recovered row can push that edge back past the snapshot's own. The reach is the earliest of
  // the snapshot's stated window start, the recovered record's own start and the oldest close held; the oldest close is
  // kept beside it, because the page's sentence about a short period is about the window, not about the trader.
  const snapshotWindowFrom = feed && feed.history && Number.isFinite(Number(feed.history.window_days)) ? Date.parse(feed.history.from_utc || "") : Number.NaN;
  const recoveredFrom = recovered && Number.isFinite(Number(recovered.covered_from_ms)) ? Number(recovered.covered_from_ms) : Number.NaN;
  const oldestCloseMs = historyMs.length ? Math.min(...historyMs) : null;
  const reachMs = [snapshotWindowFrom, recoveredFrom, oldestCloseMs].filter(Number.isFinite);
  lane.history_from_ms = reachMs.length ? Math.min(...reachMs) : null;
  lane.history_oldest_close_ms = oldestCloseMs;
  lane.history_window_days = feed && feed.history && Number.isFinite(Number(feed.history.window_days)) ? Number(feed.history.window_days) : null;
  lane.history_truncated = Number.isFinite(snapshotWindowFrom) || Number.isFinite(recoveredFrom);
  // Whether that reach is proven continuous, not merely early: the recovery merges the windows its reads state into the
  // spans they cover and reports the holes left between them, so "the reach precedes the period" can be read beside "no
  // stretch of the period is behind no read at all". A record whose rows stop short of its own stated window still covers
  // the period by this test, and a record that steps over a stretch does not.
  const recoveredCoverage = recovered && recovered.coverage && typeof recovered.coverage === "object" ? recovered.coverage : null;
  // Two states, kept apart because they are different claims: the history (the sampled reads reach the period and leave no
  // hole between them, through their newest read) and the report's own window (the same, and a read whose stated window
  // includes the cutoff). The first is what lets a week, a month or a rolling 30 days be stated at all; the second is what
  // the day's and the longer periods' *coverage* rests on. A record can be whole as history and stop short of 21:00 - every
  // review built from a snapshot written before its cutoff is - and a note that stated only the first is how a window ending
  // ten minutes early read as a complete night.
  const recoveredReport = recovered && recovered.report_coverage && typeof recovered.report_coverage === "object" ? recovered.report_coverage : null;
  lane.history_recovered = recovered
    ? {
        from_utc: Number.isFinite(recoveredFrom) ? new Date(recoveredFrom).toISOString() : null,
        to_utc: Number.isFinite(Number(recovered.covered_to_ms)) ? new Date(Number(recovered.covered_to_ms)).toISOString() : null,
        trades: recoveredRows.length,
        snapshots: Array.isArray(recovered.snapshots) ? recovered.snapshots.length : null,
        reads: recoveredCoverage && Number.isFinite(Number(recoveredCoverage.reads)) ? Number(recoveredCoverage.reads) : (Array.isArray(recovered.samples) ? recovered.samples.length : null),
        complete: recovered.complete === true,
        coverage_reason: recovered.coverage_reason || null,
        spans: recoveredCoverage && Array.isArray(recoveredCoverage.spans) ? recoveredCoverage.spans.length : null,
        holes: recoveredCoverage && Array.isArray(recoveredCoverage.holes) ? recoveredCoverage.holes : [],
        window_holes: recoveredCoverage && Array.isArray(recoveredCoverage.window_holes) ? recoveredCoverage.window_holes : [],
        source: recovered.source ? recovered.source.file || null : null,
        publisher: recovered.source ? recovered.source.publisher || null : null,
        conflicts: Array.isArray(recovered.conflicts) ? recovered.conflicts.length : 0,
        // The two coverage states, and the reconstruction of the book the cutoff caught, all from the recovery's own file so
        // the page states what that file proves rather than what this build hopes.
        coverage: {
          history_complete: recovered.complete === true,
          history_through_utc: Number.isFinite(Number(recovered.covered_to_ms)) ? new Date(Number(recovered.covered_to_ms)).toISOString() : null,
          report_complete: recoveredReport ? recoveredReport.complete === true : null,
          report_through_utc: recoveredReport ? recoveredReport.cutoff_utc || null : null,
          reads_covering_cutoff: recoveredReport && Number.isFinite(Number(recoveredReport.reads)) ? Number(recoveredReport.reads) : null,
          reason: recoveredReport ? recoveredReport.reason || null : recovered.coverage_reason || null
        },
        open_at_cutoff: recovered.open_at_cutoff && Array.isArray(recovered.open_at_cutoff.positions)
          ? {
              count: Number(recovered.open_at_cutoff.count) || recovered.open_at_cutoff.positions.length,
              reads: Number.isFinite(Number(recovered.open_at_cutoff.reads)) ? Number(recovered.open_at_cutoff.reads) : null,
              positions: recovered.open_at_cutoff.positions.map(row => ({
                position_id: row.position_id === undefined ? null : row.position_id,
                symbol: row.symbol || null,
                opened_utc: row.opened_utc || null,
                closed_after_cutoff: row.closed_after_cutoff === true,
                closed_utc: row.closed_utc || null
              }))
            }
          : null
      }
    : null;
  lane.history_trades = historyMs.length;
  // The money this account is kept in, as its own snapshot states it: an R and a P/L from two accounts can only be added
  // together when both name the same currency, and a lane that states none is never quietly taken to be dollars.
  lane.currency = feed.account && feed.account.currency ? String(feed.account.currency).toUpperCase() : null;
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
      feed,
      // The grid this lane trades, from its own strategy block: the marked ladder, or that ladder with its midpoints.
      grid: def.strategy && def.strategy.grid ? def.strategy.grid : "full"
    });
  });
  if (missing.size) lane.notes.push(`no M5 candles were published for ${[...missing].join(", ")}, so those tickets are on the review with no chart`);
  // The order the pages are printed in: instrument, then entry instant, then ticket - never the order the account
  // happened to close them in, which would scatter one instrument across the whole review.
  lane.cases = casesByModel(lane.cases);
  const closedCases = lane.cases.filter(entry => entry.status === "closed");
  const openCases = lane.cases.filter(entry => entry.status === "open");
  lane.counts = { closed: closedCases.length, open: openCases.length };
  // What each closed position's denominator rests on, kept per ticket: the stop the order was accepted with, where that
  // level was read from, and any level the trader moved it to. The week, the month and the rolling 30 days are counted
  // from these rows, the relay's copies are matched to them by source ticket, and the appendix's ledger prints them - so
  // one record evidences the day's page, the week's row and the ledger line rather than three readings that could
  // disagree.
  lane.history = new Map();
  for (const row of recordRows) {
    const ticket = row.position_id ?? row.ticket;
    if (ticket === undefined || ticket === null) continue;
    lane.history.set(String(ticket), {
      row,
      // The monetary value of one unit of price on one lot, as the account published it: what turns a price distance into
      // money for this ticket, and what the ledger recomputes the risk with.
      contract_size: Number(instrumentFor(feed, row.symbol)?.contract_size),
      stopEvidence: originalStopEvidence({ trade: row, state }),
      move_tos: stopMovesFor(state, row)
        .filter(move => move.accepted === true && Number.isFinite(move.to))
        .map(move => move.to)
    });
  }
  // What the period tables count: every close this account's record holds, plus the positions the cutoff caught open. The
  // record's closes are the week's and the month's own rows, not the night's - a period read off the night's pages would
  // repeat the night three times - and the open rows are the cutoff's, which is why only the day counts them.
  lane.period_rows = recordRows.map(row => closedPeriodRow(lane, feed, row, state)).concat(openCases.map(entry => periodRowOf(lane.id, entry)));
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
  // An open position the snapshots did not value at the cutoff adds no note here. The cover states the whole of it once,
  // in the one sentence beneath its table, naming this lane and the one reading the build holds; a lane note saying the
  // same thing again put two accounts of one absence on one page, in two wordings. What the lane knows is kept in
  // `floating: null` and `later_observation`, which is what that sentence is set from.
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
  const laneCoverage = lane.history_recovered ? lane.history_recovered.coverage : null;
  if (Number.isFinite(snapshotMs)) {
    const minutes = Math.round((win.to_ms - snapshotMs) / 60000);
    if (minutes >= 0 && laneCoverage && laneCoverage.report_complete === true) {
      // The interval the snapshot stopped short of is evidenced, so the sentence is the coverage rather than a warning: the
      // reads written after the snapshot state windows that include those minutes and list no close inside them, and the
      // book they carry is the book the cutoff caught.
      const through = laneCoverage.history_through_utc;
      const reads = Number(laneCoverage.reads_covering_cutoff);
      lane.notes.push(`the snapshot was written ${minutes} minutes before the cutoff, and the same account's record was read again after it (${Number.isFinite(reads) ? `${reads} read${reads === 1 ? " states" : "s state"}` : "its reads state"} a window that includes 21:00, the last to ${stamp(through)}): those reads list no close between the snapshot and the cutoff, so the window is covered to it`);
    } else if (minutes >= 0) {
      // Unproven coverage is said plainly, and the figures it affects are named: a day, a week, a month and a rolling window
      // stated through the last read rather than to 21:00 are partial, and a reader is told which.
      const through = laneCoverage && laneCoverage.history_through_utc ? stamp(laneCoverage.history_through_utc) : "the newest read";
      const reason = laneCoverage && laneCoverage.reason ? ` (${laneCoverage.reason})` : "";
      lane.notes.push(laneCoverage
        ? `the snapshot was written ${minutes} minutes before the cutoff and this account's record is not proven to cover the minutes to 21:00${reason}: its day, week, month and rolling 30 days are stated through ${through} and are partial`
        : `the snapshot was written ${minutes} minutes before the cutoff, so a trade opened or closed in those minutes is not in this review`);
    } else {
      lane.notes.push(`the snapshot was written ${Math.abs(minutes)} minutes after the cutoff, so trades after 21:00 are excluded rather than counted as late`);
    }
  }
  // What evidences each position's original stop, and how far the lane's trader state reaches - the two things the
  // appendix's evidence page states per account. `state_latest_utc` is the newest instant any row in the state file is
  // stamped with: the file is at least that new, which is what a reader needs to know before trusting a placement row
  // for a ticket that opened late in the window.
  lane.stop_evidence = evidenceCounts({
    rows: closedCases.map(entry => ({ trade: entry.trade, status: "closed", evidence: entry.r && entry.r.stop_evidence ? entry.r.stop_evidence : null }))
      .concat(openCases.map(entry => ({ trade: entry.trade, status: "open", evidence: entry.r && entry.r.stop_evidence ? entry.r.stop_evidence : null }))),
    state
  });
  // What the account's own record says about later entries, with the trader's placement rows missing. It is counted from
  // the same rows the periods are read from plus the positions still open at the read, because a later entry the cutoff
  // caught is a fill the record holds and no close of it exists yet. Nothing here marks a chart: see `reentryEvidence`.
  lane.reentry_evidence = reentryEvidence({
    cases: lane.cases,
    rows: recordRows.concat((Array.isArray(feed.positions) ? feed.positions : [])
      .filter(row => row && Number(row.magic) === Number(lane.magic) && String(row.comment || "").startsWith("l2l-rule"))),
    win,
    stateSupplied: Boolean(state),
    snapshotUtc: lane.snapshot_utc
  });
  if (state) {
    const stamps = ["placements", "cancellations", "closes", "moves"].flatMap(key => {
      const field = { placements: "placed_at_utc", cancellations: "cancelled_at_utc", closes: "closed_at_utc", moves: "moved_at_utc" }[key];
      return (Array.isArray(state[key]) ? state[key] : []).map(row => Date.parse(row?.[field] || ""));
    }).filter(Number.isFinite);
    lane.state_latest_utc = stamps.length ? new Date(Math.max(...stamps)).toISOString() : null;
    lane.state_rows = ["placements", "cancellations", "closes", "moves"].reduce((total, key) => total + (Array.isArray(state[key]) ? state[key].length : 0), 0);
  }
  // --- what the connection monitor reads off this lane ---------------------------------------------------------------
  //
  // The snapshot's own statement of its terminal, and every instant the account's own record proves the terminal did
  // something: a fill or a close. A stretch with no published read that holds one of those instants is the publisher
  // falling behind; a stretch that holds none of them is one the record itself cannot speak for, and the difference is
  // the whole of the verdict. The record is the whole one this build holds - the snapshot's own closes, the recovered
  // ones and the book still open - so an instant just before the window is not lost to the window's own edge.
  lane.connected = feed.terminal && typeof feed.terminal.connected === "boolean" ? feed.terminal.connected : null;
  const instants = [];
  for (const row of recordRows) {
    instants.push(Date.parse(row?.opened?.time_utc || ""), Date.parse(row?.closed?.time_utc || ""));
  }
  for (const row of Array.isArray(feed.positions) ? feed.positions : []) {
    if (!row || Number(row.magic) !== Number(lane.magic) || !String(row.comment || "").startsWith("l2l-rule")) continue;
    instants.push(Date.parse(row?.opened?.time_utc || ""));
  }
  lane.trade_instants = [...new Set(instants.filter(Number.isFinite))].sort((a, b) => a - b);
  lane.connection_state = connectionStateOf(state);
  return lane;
}

// What the stop paths and the re-entry marks were drawn from, as counts a reader can check against the document itself: how
// many pages carry amendments, how many amendment segments were drawn, how many of those took effect inside the day, and how
// many re-entry marks rest on a placement row's own flag rather than on the identities around it. It is written into every
// build, revised or not, so the day's own review states it too.
function stopAndReentryEvidence({ cases, lanes, window }) {
  const list = Array.isArray(cases) ? cases : [];
  const stopPages = list.filter(entry => entry.stops && entry.stops.drawn > 0);
  const incomplete = list.filter(entry => entry.stops && entry.stops.complete === false);
  const from = Number(window && window.from_ms);
  const to = Number(window && window.to_ms);
  return {
    stop_history: {
      pages_with_amendments: stopPages.length,
      accepted_amendments: stopPages.reduce((total, entry) => total + (Number(entry.stops.drawn) || 0), 0),
      // A segment after the first is an amendment, and its `from_utc` is the instant it took effect. The 9 December build
      // draws 21 amendment segments over 8 FTMO 3 pages, of which 20 took effect inside the day: one was made at 16:01Z on
      // 8 December, before the window opened.
      amendments_in_window: stopPages.reduce((total, entry) => {
        const segments = Array.isArray(entry.stops.segments) ? entry.stops.segments.slice(1) : [];
        return total + segments.filter(segment => {
          const at = Date.parse(segment.from_utc || "");
          return Number.isFinite(at) && Number.isFinite(from) && Number.isFinite(to) && at >= from && at < to;
        }).length;
      }, 0),
      pages_by_lane: Object.fromEntries((Array.isArray(lanes) ? lanes : [])
        .map(lane => [lane.id, (lane.cases || []).filter(entry => entry.stops && entry.stops.drawn > 0).length])
        .filter(entry => entry[1] > 0)),
      refused_or_planned_not_drawn: list.reduce((total, entry) => total + (entry.stops?.rejected || 0) + (entry.stops?.planned || 0), 0),
      states_used: [...new Set((Array.isArray(lanes) ? lanes : []).filter(lane => lane.state_file).map(lane => path.basename(lane.state_file)))],
      // A page whose lane had no trader state cannot draw a path, and says so; the count is stated here so the build's own
      // limits travel with it rather than being discovered page by page.
      pages_stated_incomplete: incomplete.length,
      lanes_stated_incomplete: [...new Set((Array.isArray(lanes) ? lanes : []).filter(lane => (lane.cases || []).some(entry => entry.stops && entry.stops.complete === false)).map(lane => lane.id))],
      source: "the lane's trader state file: its `moves` rows, accepted only where the row says the stop was moved, drawn as the thin dashed stepped line at the instant each took effect"
    },
    reentries: {
      markers: list.reduce((total, entry) => total + (Array.isArray(entry.reentries) ? entry.reentries.length : 0), 0),
      pages: list.filter(entry => Array.isArray(entry.reentries) && entry.reentries.length).length,
      marked_by_placement_row: list.reduce((total, entry) => total + (Array.isArray(entry.reentries) ? entry.reentries.filter(mark => mark.derived !== true).length : 0), 0),
      derived_from_identities: list.reduce((total, entry) => total + (Array.isArray(entry.reentries) ? entry.reentries.filter(mark => mark.derived === true).length : 0), 0),
      unmarked_fills: list.reduce((total, entry) => total + (Array.isArray(entry.reentries_unmarked) ? entry.reentries_unmarked.length : 0), 0),
      source: "the trader's placement rows marked reentry, paired by order ticket to a filled entry in the same lane's snapshot, inside the chart's own post-exit candles and before the cutoff; where the lane's trader writes no reentry flag at all, the same pairing plus the account's own record of the pair being flat between the exit and the fill"
    }
  };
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
  // The periods are placed from the same cutoff as the night. The night's own period is checked against the window
  // rather than assumed to agree with it: two statements of where the review begins would be two answers to one question,
  // and the cover would show both. The fifth - the lifetime of the records - is added further down, once the lanes have
  // been read and the earliest instant any of their records reaches is known; `periods` is re-placed there and the same
  // four calendar periods come out of the same arithmetic again, unchanged.
  let periods = periodsForDay(day);
  const dailyPeriod = periods.find(period => period.key === "daily");
  if (!dailyPeriod || Number(dailyPeriod.from_ms) !== Number(win.from_ms) || Number(dailyPeriod.to_ms) !== Number(win.to_ms)) {
    console.error("nothing was built: the day's period and the review window disagree about where the night begins or ends.");
    return 1;
  }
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
  // The relay's document as it was read at the cutoff, when it was supplied: read here and handed to the relay builder as a
  // document, so a file that will not parse stops the build rather than quietly demoting a covered window to a gap.
  let copierLaterDoc = null;
  if (options.copierLater) copierLaterDoc = readJson(options.copierLater, "the relay document read at the cutoff");
  const relay = relayDocument({ copierPath, win, nowMs, laterDoc: copierLaterDoc });
  if (!copierPath && defaultCopier) {
    relay.notes.push({ text: `no copier document was named and none sits at ${relative(defaultCopier)}, so this review states no copy`, quiet: false });
  }
  const states = stateArgs(options.state);
  // The recovered record, per lane: closes an earlier published snapshot still held and this night's no longer does. It
  // is read here rather than inside `buildLane` so a file that will not parse stops the build instead of quietly shrinking
  // the week back to the snapshot's own fourteen days.
  const historyByLane = new Map();
  const historyFiles = new Map();
  for (const entry of options.history) {
    const split = entry.indexOf("=");
    historyFiles.set(entry.slice(0, split), path.resolve(REPO_ROOT, entry.slice(split + 1)));
  }
  if (options.historyDir) {
    for (const def of defs) {
      const candidate = path.join(options.historyDir, `${def.id}.json`);
      if (fs.existsSync(candidate)) historyFiles.set(def.id, candidate);
    }
  }
  for (const [id, file] of historyFiles) {
    let doc;
    try {
      doc = readJson(file, `the recovered history for ${id}`);
    } catch (error) {
      console.error(`nothing was built: ${error.message}`);
      return 1;
    }
    // A recovered record is this run's record only if it says so. Each file names the lane it was read for and the
    // cutoff of the window it was read to, so a file left behind by an earlier run of the same day - a rerun in which
    // one lane's recovery failed and its old output was still sitting there - is refused here rather than merged as if
    // it had just been written. The lane is then built from its snapshot alone and the shorter reach is stated on the
    // page, which is the same claim the wrapper's own log makes when it reports the failure.
    const expectedCutoff = win && Number.isFinite(Number(win.to_ms)) ? new Date(Number(win.to_ms)).toISOString() : null;
    const statedCutoffMs = Date.parse(doc?.cutoff_utc || "");
    const statedCutoff = Number.isFinite(statedCutoffMs) ? new Date(statedCutoffMs).toISOString() : null;
    const laneSaid = doc && doc.lane !== undefined && doc.lane !== null ? String(doc.lane) : null;
    if ((laneSaid && laneSaid !== String(id)) || (expectedCutoff && statedCutoff && statedCutoff !== expectedCutoff)) {
      log(`recovered history for ${id} refused: ${file} names ${laneSaid || "no lane"} read to ${statedCutoff || "an unstated cutoff"}, where this build needs ${id} read to ${expectedCutoff}`);
      continue;
    }
    historyByLane.set(id, doc);
    // The reads, the reach and whether the reach is continuous, so a run's log states the same claim the file proves.
    const coverageSaid = doc && doc.coverage && doc.coverage.reads
      ? `${doc.coverage.reads} reads covering ${doc.covered_from_utc || "an unstated start"} to ${doc.covered_to_utc || "an unstated end"}, ${doc.complete === true ? "with no hole between them" : `in ${Array.isArray(doc.coverage.holes) ? doc.coverage.holes.length : 0} span${Array.isArray(doc.coverage.holes) && doc.coverage.holes.length === 1 ? "" : "s"} that leave ${Array.isArray(doc.coverage.window_holes) ? doc.coverage.window_holes.length : 0} stretch${Array.isArray(doc.coverage.window_holes) && doc.coverage.window_holes.length === 1 ? "" : "es"} of the period behind no read`}`
      : `an unproven reach from ${doc.covered_from_utc || "an unstated start"}`;
    log(`recovered history for ${id}: ${Array.isArray(doc.trades) ? doc.trades.length : 0} closes from ${doc.covered_from_utc || "an unstated start"}, read from ${Array.isArray(doc.snapshots) ? doc.snapshots.length : 0} published snapshot${Array.isArray(doc.snapshots) && doc.snapshots.length === 1 ? "" : "s"} - ${coverageSaid}${doc.reaches_target === false ? "; which does NOT reach the period's first instant" : ""}`);
  }
  const built = defs.map(def => {
    const explicit = states.byLane.get(def.id);
    // A bare path belongs to the lane that runs in this checkout ('.'); another lane's trader state is a different file
    // and reading this one against its tickets would attribute a limit that account never placed.
    const local = states.local && (def.root === "." || !def.root) ? states.local : null;
    const statePath = explicit || local || null;
    const stateNote = statePath
      ? null
      : `no trader state for ${def.id} was among the files this review was built from, so whether its orders rested before the sequence completed is not stated`;
    return buildLane({ def, laneRoot, levelsDoc, levelsPath: options.levels, win, statePath, stateNote, relay, historyDoc: historyByLane.get(def.id) || null });
  });
  // The lanes in the order the report reads: model first, then each lane's own instrument and entry order, which
  // `buildLane` has already applied to its cases.
  let lanes = lanesByModel(built);
  // The lifetime of the records this build holds, dated at last. Every lane has stated the earliest instant its own record
  // reaches - the snapshot's window start, the recovered record's own start or its oldest close, whichever is earliest -
  // and the lifetime opens at the earliest of them, so no lane's record is short of a window placed there. It is placed
  // here rather than beside the four calendar periods because it cannot be stated before the records are read: a window
  // whose start is unknown is not a period, and the cover would have a row with no date on it. The relay is not asked
  // for a start: its store states a horizon of its own, which `summaryOf` sets beside its row as a limit in its own
  // words, because a store that reads thirty days is a limit on the record and not a different window.
  const laneReach = lanes
    .map(lane => Number(lane.history_from_ms))
    .filter(Number.isFinite);
  const recordFromMs = laneReach.length ? Math.min(...laneReach) : null;
  periods = periodsForDay(day, recordFromMs);
  // The relay's longer periods, from the copier's own thirty-day store and the lane record each copy came from. The
  // earliest period's first instant is the furthest back any table needs; the rows before this window's own start are the
  // ones the day's pages do not already hold. `complete` stays the document's own claim about its store: whether every
  // earlier copy could be tied to the stop its source ticket was accepted with. How far back the store reaches is a
  // different limit and is not a fault in the document - a store that begins after a period opened states the periods it
  // reaches and puts the relay outside the ones it does not, period by period, in `summaryOf`.
  const earliestFrom = periods.reduce((min, period) => Math.min(min, Number(period.from_ms)), Number.POSITIVE_INFINITY);
  relay.history = relayHistoryRows({ relay, lanes, fromMs: earliestFrom, toMs: win.from_ms });
  // A preview keeps the tickets it was asked for and recomputes every lane's own counts and money from what is left, so
  // the pages it does show say the same thing they will say in the full build.
  let preview = null;
  if (options.only.length) {
    const filtered = onlyTickets(lanes, options.only);
    if (!filtered.kept) {
      console.error(`nothing was built: none of ${options.only.join(", ")} is a ticket in this window.`);
      return 1;
    }
    if (filtered.missing.length) log(`not in this window, so not in the preview: ${filtered.missing.join(", ")}`);
    preview = { requested: options.only.length, kept: filtered.kept, total: filtered.total };
    lanes = filtered.lanes;
  }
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
  // One implementation of the later read, shared with the summary the cover and the mail are set from.
  totals.later_observation = laterObservationOf(lanes);
  totals.unvalued_lanes = unvalued.map(lane => lane.id);
  totals.closed_after_cutoff = lanes.reduce((sum, lane) => sum + (lane.available ? lane.cases.filter(entry => entry.trade.later_close).length : 0), 0);
  // --- how far the records actually reach, and which files they are --------------------------------------------------
  //
  // A build taken before its own cutoff must not present the hours it cannot see as quiet ones. The latest instant any
  // input states is the build's data-through; it is compared with the cutoff, and where it falls short the report is
  // marked provisional and says so on its cover, in its appendix, in its mail and in its case JSON.
  const dataThroughMs = built
    .map(lane => Date.parse(lane.snapshot_utc || ""))
    .concat([relay && relay.available ? Date.parse(relay.generated_utc || "") : Number.NaN])
    .filter(Number.isFinite);
  const dataThrough = dataThroughMs.length ? new Date(Math.max(...dataThroughMs)).toISOString() : null;
  const provisional = {
    active: nowMs < Number(win.to_ms),
    cutoff_utc: win.to_utc,
    build_utc: generatedAt,
    data_through_utc: dataThrough,
    minutes_before_cutoff: dataThrough ? Math.round((Number(win.to_ms) - Date.parse(dataThrough)) / 60000) : null,
    // Positive when the build was taken after the cutoff it reports on, which is every complete daily review.
    minutes_after_cutoff_at_build: Math.round((nowMs - Number(win.to_ms)) / 60000),
    note: "Provisional preview: built before the window's own 21:00 cutoff, so hours between the records' latest instant and the cutoff are not in it and are not counted as zero. The completed report is pending."
  };
  // The files this build read, for the evidence page: what a reader needs to check that a page's fill, stop and size came
  // from the bytes named, rather than from a copy that happened to be on disk an hour later.
  const sources = [];
  const addSource = (kind, target, extra = {}) => {
    if (!target) return;
    const facts = fileFacts(target);
    sources.push({ kind, path: target, bytes: facts.bytes, sha256: facts.sha256, ...extra });
  };
  addSource("lanes", options.lanes);
  addSource("levels", options.levels, { publish_utc: levelsDoc && (levelsDoc.generated_at_utc || levelsDoc.generated_at) ? levelsDoc.generated_at_utc || levelsDoc.generated_at : null });
  if (copierPath) addSource("relay", copierPath, { publish_utc: relay && relay.generated_utc ? relay.generated_utc : null });
  // The later read of the same document, named beside it: it states nothing a figure is set from, and it is the evidence the
  // relay's window is covered to the cutoff, so the paper trail has to carry it with its own bytes and hash.
  if (options.copierLater) addSource("relay at the cutoff", options.copierLater, { publish_utc: relay && relay.coverage ? relay.coverage.read_utc : null });
  for (const lane of built) {
    addSource("feed", lane.feed_file, { lane: lane.id, publish_utc: lane.snapshot_utc || null });
    if (lane.state_file) addSource("state", lane.state_file, { lane: lane.id, latest_action_utc: lane.state_latest_utc || null });
  }
  // The recovered history, when there is one: a close this night's snapshot no longer holds still comes from a file, and
  // the evidence page names it with its bytes and its hash like every other input rather than leaving a stated period
  // resting on a record the paper trail does not carry.
  for (const [id, file] of historyFiles) {
    const doc = historyByLane.get(id);
    if (!doc) continue;
    addSource("history", file, { lane: id, publish_utc: doc.covered_to_utc || null });
  }
  // --- the connection monitor ------------------------------------------------------------------------------------------
  //
  // Whether any account's terminal was disconnected inside this window, or published nothing at all through part of it.
  // The archive `scripts/recover-connection-history.js` wrote is the evidence; a build given none still reads the
  // snapshots it holds for a terminal that says it is disconnected now, and says in its own words that no stretch was
  // read. One refusal is refused loudly rather than silently: an archive walked for another period would date this
  // night's stretches from another night's commits. It has to state this window's own first instant and a walk that
  // reaches this window's cutoff - the walk may begin earlier (it is led back on purpose, so a stretch that straddles
  // the start keeps the start it had) but a walk that stops short cannot see the hours it never covered.
  const SLACK_MS = 60 * 1000;
  const isoOf = ms => new Date(Number(ms)).toISOString();
  let connectionsDoc = null;
  if (options.connections) {
    try {
      const doc = readJson(options.connections, "the connection history");
      const stated = Date.parse(doc?.period?.report_from_utc || "");
      const walkFrom = Date.parse(doc?.period?.from_utc || "");
      const walkUntil = Date.parse(doc?.period?.to_utc || "");
      const trouble = !Number.isFinite(stated) || Math.abs(stated - Number(win.from_ms)) > SLACK_MS
        ? `it states the period's first instant as ${Number.isFinite(stated) ? isoOf(stated) : "nothing"}, not this window's ${win.from_utc}`
        : !Number.isFinite(walkFrom) || walkFrom > Number(win.from_ms) + SLACK_MS
          ? `its walk begins at ${Number.isFinite(walkFrom) ? isoOf(walkFrom) : "nothing"}, after this window's start ${win.from_utc}`
          : !Number.isFinite(walkUntil) || walkUntil < Number(win.to_ms) - SLACK_MS
            ? `its walk is bounded at ${Number.isFinite(walkUntil) ? isoOf(walkUntil) : "nothing"}, before this window's cutoff ${win.to_utc}`
            : null;
      if (trouble) {
        log(`the connection history ${relative(options.connections)} was refused: ${trouble}. Only the snapshots in hand state a connection, so no stretch is dated and none is counted into missed trades`);
      } else {
        connectionsDoc = doc;
      }
    } catch (error) {
      log(`the connection history could not be read: ${error.message}. Only the snapshots in hand state a connection`);
    }
  }
  if (connectionsDoc && options.connections) {
    // The archive the verdict was read from, named like every other input with its bytes and its hash: a cover that
    // states an outage on the strength of an unlisted file is a claim the paper trail cannot check.
    addSource("connections", options.connections, { publish_utc: connectionsDoc.read_at_utc || null });
  }
  const connections = connectionReportOf({ lanes, relay, history: connectionsDoc, win, nowMs, log });
  // The one summary both readers are set from: computed here, carried into the document and into the mail.
  const summary = summaryOf(lanes, {
    window: win,
    periods,
    generatedAt,
    relay,
    revised: options.revised === true,
    preview,
    missedDays: options.missedDays,
    provisional,
    sources,
    totals,
    connections
  });
  // The audit ledger: every position this build holds, with its inputs recomputed from the account's own row and compared
  // with the figure the pages state. Built from the same lanes the document is built from, so a preview's ledger is a
  // preview's ledger and a full build's is the night's.
  const ledgerRowsResult = ledgerRows({ lanes, relay, periods });
  const ledger = {
    schema_version: "trade-review-ledger-v1",
    generated_at_utc: generatedAt,
    day,
    currency: summary.overall.currency || summary.period_currency || null,
    note: "One row per position. Its risk is the price distance from the fill to the accepted stop, times the monetary value and the size; its R is the result over that risk. Recomputed here from the account's own fields and compared with the figure the review states (`agrees`).",
    entries: ledgerRowsResult.entries,
    // Copies the periods did not count, with the reason: a ledger that printed them as rows of a period the relay stands
    // outside would be the partial total this build refuses to state.
    excluded: ledgerRowsResult.excluded
  };
  const accountNames = new Map(summary.accounts.map(account => [account.id, account.name]));
  for (const entry of ledger.entries) entry.account_name = accountNames.get(entry.account) || entry.account_name;
  // Which bytes are drawing this, read before the page is rendered so the page can state it and the case JSON, the
  // annotation audit and the delivery line all carry the same object rather than three separate readings of one checkout.
  const builder = builderIdentity();
  const html = documentHtml(lanes, {
    window: win,
    day,
    generatedAt,
    builder,
    levelsPath: options.levels,
    lanesPath: options.lanes,
    missedDays: options.missedDays,
    totals,
    relay,
    revised: options.revised === true,
    revisionNote: options.revisionNote || null,
    preview,
    provisional,
    sources,
    summary,
    connections,
    ledger
  });
  fs.mkdirSync(options.out, { recursive: true });
  const base = path.join(options.out, options.name || `trade-review-${day}`);
  // The page the run will print, audited and then printed: identical unless the self-test fault is asked for.
  const page = process.env.TRADE_REVIEW_SELFTEST_SIDE_STACK === "1" ? injectSideStackFault(html) : html;
  fs.writeFileSync(`${base}.html`, page, "utf8");
  // The gate the review is delivered through: the drawing is audited before the document is printed or sent, and a figure
  // that breaks the approved annotation rule stops the run here. Nothing is printed, nothing is emailed, no delivery line
  // is written, and the wrapper does not write its `.delivered-` marker - so the slot stays free for a corrected build
  // rather than being spent on a malformed one or filled with an older PDF. The findings are written beside the HTML, so
  // the failure is legible in the morning instead of being a silent evening.
  // ...audited against the same identity the page states.
  const annotations = auditAnnotations(page);
  const annotationsPath = `${base}-annotations.json`;
  try {
    fs.writeFileSync(annotationsPath, `${JSON.stringify({
      day,
      checked_at_utc: new Date().toISOString(),
      template_version: BUILD_TEMPLATE_VERSION,
      rule: "an event label stands above or below its own point, reached by a thin vertical leader at the event's own x; no label stacks at the side, no elbow or diagonal leader, and no label quietly not printed",
      builder,
      ...annotations
    }, null, 2)}\n`, "utf8");
  } catch (error) {
    log(`the annotation audit could not be written beside the HTML: ${error.message}`);
  }
  log(`  builder: ${builder.file} · sha256 ${builder.sha256 ? `${builder.sha256.slice(0, 12)}…` : "(unreadable)"} · repository head ${builder.repository_head || "(not stated)"} · bytes ${builder.matches_repository_head === true ? "match that commit" : builder.matches_repository_head === false ? "DIFFER from that commit" : "not compared with that commit"} · template ${builder.template_version} · node ${builder.node}`);
  if (!annotations.ok) {
    for (const finding of annotations.problems) console.error(`chart ${finding.chart}: ${finding.problem}`);
    console.error(`the chart annotations break the approved rule in ${annotations.problems.length} place${annotations.problems.length === 1 ? "" : "s"} across ${annotations.charts} chart${annotations.charts === 1 ? "" : "s"}: ${relative(annotationsPath)}`);
    console.error(`nothing was printed and nothing was sent; slot ${options.mailKey || day} stays free for a corrected build`);
    return 1;
  }
  log(`  annotations: ${annotations.charts} chart${annotations.charts === 1 ? "" : "s"}, 0 problems · every event label above or below its point on a vertical leader`);
  const casesDoc = {
    schema_version: "trade-review-cases-v2",
    generated_at_utc: generatedAt,
    day,
    window: win,
    lanes_path: relative(options.lanes),
    levels_path: relative(options.levels),
    // Which code drew this file and what the annotation gate answered: the same two facts the delivery line carries, so a
    // case JSON found on its own can still be traced to the builder that produced it.
    builder,
    annotations: { charts: annotations.charts, ok: annotations.ok },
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
      // How far back this account's record speaks for, and what recovered it: the reach (the window's own start where the
      // export is bounded, or the earlier of that and a recovered record), the oldest close actually held, and the
      // provenance of any recovered closes - so a reader can tell a truncated export from an account with no earlier trade.
      history_from_ms: lane.history_from_ms,
      history_from_utc: Number.isFinite(Number(lane.history_from_ms)) ? new Date(Number(lane.history_from_ms)).toISOString() : null,
      history_oldest_close_ms: lane.history_oldest_close_ms,
      history_truncated: lane.history_truncated === true,
      history_window_days: lane.history_window_days,
      history_trades: lane.history_trades,
      history_recovered: lane.history_recovered || null,
      reentry_evidence: lane.reentry_evidence || null,
      cases: lane.cases
    })),
    totals: { ...totals, scope: "the three FTMO lanes, excluding the relay" },
    // The summary the cover, the appendix and the mail are all set from: the four accounts, the headline, the four
    // figures and the definitions, so a reader of this file can check every number on the page without re-deriving it.
    // `overall` is the night across all four accounts; `totals` above is the three lanes alone, and says so.
    summary: {
      overall: summary.overall,
      accounts: summary.accounts,
      figures: summary.figures,
      warning: summary.warning,
      definitions: summary.definitions_list,
      gaps: summary.gaps,
      win_rate: summary.win_rate,
      r: summary.r,
      // The day, the week to date, the month to date and the rolling 30 days, exactly as the cover, the model summary pages
      // and the mail state them: each period's windows, its tally, its per-instrument table and what the accounts could
      // state of it.
      periods: summary.periods,
      // The per-pair win rates the last page prints, exactly as it prints them: the pair as the row, the five periods as
      // the columns, one table for the accounts together and one for each account alone, every cell carrying the wins and
      // the closes it was counted over. The appendix is set from this object and from nothing else, so the page's own
      // arithmetic can be read back out of this file rather than re-derived.
      pair_tables: summary.pair_tables || null,
      // The rolling thirty days against the thirty before them, per account, combined and per pair: the same object the
      // dashboard's last panel and the mail's own block are set from, so the comparison can be read back out of this
      // file rather than re-derived. Null where the review holds no rolling window to compare, and on a preview.
      trend: summary.trend || null,
      period_currency: summary.period_currency,
      period_currencies: summary.period_currencies,
      // Whether this build is a preview of a day still in progress, how far its records reach, and the files (with hashes)
      // every denominator in it was read from. The evidence page prints them; this keeps the machine-readable copy.
      provisional: summary.provisional || null,
      coverage: summary.coverage || null,
      evidence: summary.evidence || null
    },
    // Whether any account's connection failed inside the window, and every stretch the record shows: the alerts that
    // raised the banner beside the non-alerts (`data_outdated`, `paused`) that are stated as what they are and raise
    // nothing. Each account carries its own derivation - reads, cadence, tolerance, episodes - so the verdict can be
    // checked from this file alone; `source: "history"` says the archive was walked, `"current"` that only snapshots in
    // hand were read, and `"none"` that nothing was read at all.
    connections: summary.connections || null,
    // The calculation ledger: one entry per position over every period the review states, with the fill, the accepted stop, the record
    // that stop was read from, the size, the monetary value, the currency, the risk, the money, the R and the period
    // attribution. The appendix prints the day's rows; this is every row, so a historical figure can be checked against
    // the fields it was calculated from rather than against another table.
    ledger,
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
      // Whether a later read of the same document proves the relay's record covers the minutes between the read this
      // review names and the cutoff: the same two-state answer the lanes get, with every field the verdict was set from.
      coverage: relay.coverage || null,
      gaps: relay.gaps,
      notes: relay.notes.map(note => note.text),
      copies: relay.copies
    }
  };
  // A revised presentation says, in the machine-readable file beside it, that it is one: which build it revises, what the
  // mail states, and exactly which stop and re-entry evidence the new drawing used and which pages state a limit on it.
  // This is the "document newly sourced evidence separately" the revision exists for - the prices and the tickets above
  // it are unchanged, and a reader can diff the two case documents and see only this block and the chart's coverage.
  const cases = lanes.flatMap(lane => lane.cases);
  if (options.revised) {
    casesDoc.revision = {
      revised: true,
      of: `trade-review-${day}.pdf`,
      subject: options.subject || null,
      send_key: options.mailKey || null,
      note: revisionSentence(day, options.revisionNote),
      evidence: stopAndReentryEvidence({ cases, lanes, window: casesDoc.window })
    };
  }
  // The same counts on every build, revised or not, so the day's own document states how many stop amendments it drew and
  // how many re-entry marks it read from identities rather than from a placement row's flag.
  casesDoc.evidence = stopAndReentryEvidence({ cases, lanes, window: casesDoc.window });
  fs.writeFileSync(`${base}.json`, `${JSON.stringify(casesDoc, null, 2)}\n`, "utf8");
  // The ledger as its own file beside the JSON: the same entries, in the form a spreadsheet opens, so a reader can check
  // any figure in the PDF against the fields it was calculated from without parsing a 4 MB document.
  const csvPath = `${base}-ledger.csv`;
  try {
    fs.writeFileSync(csvPath, ledgerCsv(ledger), "utf8");
  } catch (error) {
    log(`the ledger's CSV could not be written beside the JSON: ${error.message}`);
  }
  let pdfPath;
  try {
    pdfPath = await render(page, `${base}.pdf`, { htmlPath: `${base}.html`, log });
  } catch (error) {
    console.error(`the review was written as HTML and JSON but the PDF could not be printed: ${error.message}`);
    return 1;
  }
  log(`${relative(pdfPath)} · ${win.from_london} → ${win.to_london} Europe/London · ${totals.closed} closed, ${totals.open} open at the cutoff, realised ${money(totals.realised)}, open ${totals.floating === null ? "P/L unavailable" : money(totals.floating)}${totals.later_observation ? ` (later read ${stamp(totals.later_observation.read_utc)}: ${money(totals.later_observation.value)})` : ""}`);
  // The headline, as the cover and the mail state it: every account on the review, the relay included.
  log(`  overall: ${summary.overall.counts.accounts} of ${summary.overall.counts.declared} accounts · ${summary.overall.counts.closed} closed, ${summary.overall.counts.open} open at the cutoff · realised ${summary.overall.realised === null ? "Unavailable" : `${money(summary.overall.realised)}${summary.overall.currency ? ` ${summary.overall.currency}` : ""}`} · ${summary.overall.r.after === null ? `Net R Unavailable${summary.overall.r.ftmo_only === null ? "" : ` (a subtotal over the accounts that state one: ${rText(summary.overall.r.ftmo_only)})`}` : `Net R ${rText(summary.overall.r.after)}`} · win rate ${summary.overall.win_rate.stated ? summary.overall.win_rate.text : "Unavailable"}`);
  if (options.revised) {
    log(`  revised presentation of the ${day} window${options.revisionNote ? `, in its own words: ${options.revisionNote}` : ""} · subject "${options.subject || "(the day's own summary)"}" · slot ${options.mailKey || day}`);
  }
  // The period rows, as the cover's table states them: each one's window and the figure, or the reason it is not
  // stated. Printed here so a run's own log can be read against the page without opening the PDF, and so a period that has
  // gone unstated for want of history is visible in the run that produced it.
  for (const period of summary.periods && Array.isArray(summary.periods.periods) ? summary.periods.periods : []) {
    const figure = period.coverage && period.coverage.stated === false
      ? `not stated - ${periodLimitText(period) || period.coverage.reason || "no account is in this period"}`
      : `${period.tally.closed} closed · ${period.tally.net === null ? "net Unavailable" : `${money(period.tally.net)}${summary.period_currency ? ` ${summary.period_currency}` : ""}`} · ${period.tally.r === null ? "Net R Unavailable" : `Net R ${rText(period.tally.r)}`}`
        + `${period.tally.open === null ? "" : ` · ${period.tally.open} open`}`;
    log(`  ${period.label} ${period.from_day} → ${period.to_day} (${period.hours} h): ${figure}`);
  }
  lanes.forEach(lane => {
    if (!lane.available) {
      log(`  ${lane.id}: NOT PUBLISHED - ${lane.notes[0] || "no data"}`);
      return;
    }
    log(`  ${lane.id}: ${lane.counts.closed} closed, ${lane.counts.open} open, realised ${money(lane.realised)}, open ${lane.floating === null ? "P/L unavailable" : money(lane.floating)}, snapshot ${stamp(lane.snapshot_utc)}`);
    lane.cases.forEach(entry => {
      // The same vocabulary the page uses: an open position's figure is stated only where the build holds a valuation at
      // the cutoff, and a close after it is named as such rather than printed as the night's open money.
      const value = entry.status !== "open"
        ? `${money(entry.trade.net_profit)} net`
        : entry.trade.later_close
          ? `closed ${stamp(entry.trade.later_close.time_utc)} for ${money(entry.trade.later_close.net_profit)}, after the cutoff`
          : entry.valuation?.available_at_cutoff === true
            ? `${money(entry.trade.floating)} open at the cutoff`
            : `open at the cutoff, P/L unavailable${entry.valuation?.read_utc ? ` (later read ${stamp(entry.valuation.read_utc)}: ${money(entry.trade.floating)})` : ""}`;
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
  // The connection verdict, once more at the foot of the run's own log beside the figures it qualifies: the same count
  // the banner states, the same sentences, and the stretches that were read and raise nothing - a run whose log says
  // only "no failure" cannot be told from one whose archive was never read.
  if (connections.count) {
    log(`  connection: ${connections.count} failure${connections.count === 1 ? "" : "s"} in this period - the cover leads with the red banner and the subject carries [CONNECTION ALERT]`);
    connections.alerts.forEach(alert => log(`    ! ${connectionAlertSentence(alert)}`));
  } else {
    log(`  connection: no failure in this period (${connections.accounts.length} account${connections.accounts.length === 1 ? "" : "s"}, source ${connections.source})`);
  }
  connections.accounts.forEach(row => {
    const quiet = row.episodes.filter(episode => !isAlertKind(episode.kind));
    if (!quiet.length) return;
    log(`    ${row.name}: ${quiet.map(episode => `${episode.kind_label} ${episode.from_utc || "?"} → ${episode.to_utc || "the cutoff"}`).join("; ")} - stated, not an alert`);
  });
  if (!options.send) return 0;
  let delivered;
  try {
    delivered = await deliver({ options, lanes, pdfPath, day, window: win, log, summary, builder, annotations, connections });
  } catch (error) {
    console.error(`the review was built but not sent: ${error.message}`);
    return 1;
  }
  return delivered.sent || delivered.dry_run ? 0 : 0;
}

module.exports = {
  USAGE,
  UsageError,
  INK,
  parseArgs,
  reviewDay,
  reviewWindow,
  periodsForDay,
  londonInstant,
  addDays,
  selectWindowTrades,
  nearestMarkedLine,
  ladderRows,
  nearbyLines,
  contextWindow,
  tailWindow,
  instrumentKey,
  instrumentOrder,
  instrumentLabel,
  casesByModel,
  lanesByModel,
  MODEL_ORDER,
  INSTRUMENT_ORDER,
  detailExitWords,
  exitEnding,
  sequenceSentence,
  checksSentence,
  checksShort,
  checksBlock,
  chartKey,
  orderBlock,
  stopsBlock,
  exitBlock,
  resultBlock,
  stopMovesFor,
  placementFor,
  stopHistory,
  stopAt,
  reentriesFor,
  reentryEvidence,
  chartPanels,
  MAX_BARS_PER_PANEL,
  CHART_WIDTH,
  CHART_HEIGHT,
  DETAIL_WIDTH,
  DETAIL_HEIGHT,
  CONTEXT_BARS,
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
  detailChartSvg,
  detailCaption,
  chartAudit,
  auditAnnotations,
  builderIdentity,
  readGitHead,
  revisionSentence,
  BUILD_TEMPLATE_VERSION,
  chartLegend,
  chartKey,
  chartCoverage,
  chartUnmarked,
  stateCoverageOf,
  exitReading,
  pageHtml,
  coverHtml,
  appendixHtml,
  summaryOf,
  periodRCoverageNotes,
  periodProseName,
  laterObservationOf,
  onlyTickets,
  rMultiple,
  copyRisk,
  rTotals,
  winRateOf,
  rText,
  profitCurrency,
  instrumentShort,
  originalStopEvidence,
  relayHistoryRows,
  relayGapsInPeriod,
  rSplitTableHtml,
  // The two corrections this build carries, exposed so a test can state them without a document: the charges as a
  // multiple of each position's own risk, and the counts of which record each original stop came from.
  costsInR,
  // The connection banner's own words, exposed with the verdict over them so a test can state one outage in the page's
  // words and the mail's without building a document, and the lib itself so both sides of the boundary can be checked.
  connectionsLib,
  connectionReportOf,
  connectionDuration,
  connectionMissedText,
  connectionAlertSentence,
  connectionAlertLines,
  connectionAlertHeadline,
  connectionAlertNote,
  connectionAlertHtml,
  connectionAlertEmailHtml,
  costsOf,
  evidenceCounts,
  evidenceHtml,
  ledgerEntryFor,
  ledgerRows,
  ledgerTotals,
  ledgerHtml,
  ledgerCsv,
  documentHtml,
  emailText,
  builderSentence,
  emailHtml,
  emailDocument,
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

