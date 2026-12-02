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
// Usage:
//   node scripts/build-trade-review-pdf.js                      the 24 hours to 21:00 London today, every lane
//   node scripts/build-trade-review-pdf.js --date 2026-12-02    the window ending 21:00 London that day
//   node scripts/build-trade-review-pdf.js --send               build it and email it
//   node scripts/build-trade-review-pdf.js --send --dry-run     build it, and open the mail route as far as it goes
//                                                              without delivering a message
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
  "  --levels <path>       the marked L2L ladder (default data/l2l-levels.json)",
  "  --state <path>        a trader state file, for placement instants and stop moves. Repeat it as <lane>=<path> to",
  "                        name one per lane; a bare path belongs to the lane whose root is this checkout ('.')",
  "  --feed <path>         one lane's published snapshot, for a single-lane run outside the lanes file",
  "  --magic <n>           that lane's magic (default 20261004)",
  "  --lane <id>           that lane's id, for the page's label (default ftmo-1)",
  "  --out <dir>           where the PDF, HTML and case JSON are written (default .local/tmp/trade-review/daily)",
  "  --send                email the PDF: through the n8n workflow when TRADE_REVIEW_N8N_WEBHOOK is set, otherwise",
  "                        through the relay described by the TRADE_REVIEW_SMTP_* variables",
  "  --dry-run             with --send, assemble and name everything and deliver nothing",
  "  --mail-key <key>      the duplicate-protection slot to send under (default: the review day). A hand-run test",
  "                        passes its own key so it does not consume the day's slot; the scheduled wrapper never does",
  "  --missed-days <list>  comma-separated days whose review was never delivered, stated on the cover",
  "  --help                this text",
  "",
  "The window is the 24 hours from 21:00 London the day before to 21:00 London on the review day. A trade is on the",
  "review when it was opened or closed inside that window, or was still open at the cutoff. The review is built from",
  "what is published: each lane's closed trades and open positions, the snapshot's M5 candles and the marked ladder.",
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
    state: [],
    magic: DEFAULT_MAGIC,
    lane: "ftmo-1",
    out: DEFAULT_OUT,
    send: false,
    dryRun: false,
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

// The bars a page draws: the fill's session from a lead-in before it to a few candles after the exit.
function windowBars(bars, { fillMs, exitMs }) {
  const rows = (Array.isArray(bars) ? bars : []).filter(row => Number.isFinite(Date.parse(row?.time_utc || "")));
  const sorted = rows.slice().sort((a, b) => Date.parse(a.time_utc) - Date.parse(b.time_utc));
  const fillIndex = sorted.findIndex(row => Date.parse(row.time_utc) <= fillMs && Date.parse(row.time_utc) + BAR_MS > fillMs);
  const exitIndex = sorted.findIndex(row => Date.parse(row.time_utc) <= exitMs && Date.parse(row.time_utc) + BAR_MS > exitMs);
  const start = Math.max(0, (fillIndex === -1 ? sorted.length - 1 : fillIndex) - 24);
  const end = Math.min(sorted.length, (exitIndex === -1 ? sorted.length - 1 : exitIndex) + 7);
  return { rows: sorted.slice(start, end), bars: sorted, fillIndex, exitIndex };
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
// the positions its own snapshot still carried as open. Matched on the magic and on the comment prefix the loop writes,
// so an order a person placed by hand in the same account is not swept into the review.
//
// The cutoff, not the snapshot, decides the window. A catch-up run can read a snapshot written after 21:00, and a
// trade that was open at the cutoff but has closed since is then in `closed_trades` with a close after the cutoff: it
// is on the review as a position that was open at the cutoff, its money is realised, and the page says both.
function selectWindowTrades(feed, { window, magic, commentPrefix = "l2l-rule" }) {
  const from = Number(window?.from_ms);
  const to = Number(window?.to_ms);
  const mine = row => row && Number(row.magic) === Number(magic) && String(row.comment || "").startsWith(commentPrefix);
  const closed = (Array.isArray(feed?.closed_trades) ? feed.closed_trades : [])
    .filter(mine)
    .map(row => {
      const openMs = Date.parse(row?.opened?.time_utc || "");
      const closeMs = Date.parse(row?.closed?.time_utc || "");
      if (!Number.isFinite(closeMs) || !Number.isFinite(openMs)) return null;
      const closedInWindow = closeMs >= from && closeMs < to;
      const openAtCutoff = openMs < to && closeMs >= to;
      if (!closedInWindow && !openAtCutoff) return null;
      return { row, status: "closed", opened_before_window: openMs < from, closed_after_cutoff: !closedInWindow };
    })
    .filter(Boolean)
    .sort((a, b) => Date.parse(a.row.closed.time_utc) - Date.parse(b.row.closed.time_utc));
  const open = (Array.isArray(feed?.positions) ? feed.positions : [])
    .filter(mine)
    .map(row => {
      const openMs = Date.parse(row?.opened?.time_utc || "");
      if (!Number.isFinite(openMs) || openMs >= to) return null;
      return { row, status: "open", opened_before_window: openMs < from, closed_after_cutoff: false };
    })
    .filter(Boolean)
    .sort((a, b) => Date.parse(a.row.opened.time_utc) - Date.parse(b.row.opened.time_utc));
  return { closed, open };
}

// The stop moves this lane wrote down for a ticket: the state file's `moves`, which is the only artifact that says a
// stop was moved rather than placed. The row carries the stop it held and the stop it was taken to (`held_stop` /
// `new_stop`); a page that printed a dash in both columns would say nothing about a trail that happened.
function stopMovesFor(state, trade) {
  const moves = Array.isArray(state?.moves) ? state.moves : [];
  const ticket = Number(trade?.position_id ?? trade?.ticket);
  return moves
    .filter(row => row && Number.isFinite(ticket) && Number(row.ticket) === ticket)
    .map(row => {
      const from = Number(row.held_stop ?? row.from);
      const to = Number(row.new_stop ?? row.to);
      const atR = Number(row.at_r ?? row.r);
      return {
        at_utc: row.at_utc || row.moved_at_utc || row.decided_at_utc || null,
        from: Number.isFinite(from) ? from : null,
        to: Number.isFinite(to) ? to : null,
        at_r: Number.isFinite(atR) ? atR : null,
        reason: row.reason || null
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


// One trade as the page states it - a closed ticket or a position still open at the cutoff. Everything here is read or
// measured; nothing is inferred silently, and every field the artifacts cannot answer is null with the reason stated
// beside it in the page.
function buildCase({ trade, status = "closed", instrument, levelsDoc, lanesDoc, laneId, state, stateNote = null, feedPath, levelsPath, reviewWindow: win = null, snapshotUtc = null }) {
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
  // A position that had not closed has no exit bar: the chart is drawn to the cutoff instead, so the reader sees the
  // candles the account was still living in rather than a window that stops at the fill.
  const chartEndMs = open ? (win ? win.to_ms : Date.parse(trade?.updated?.time_utc || "") || fillMs) : exitMs;
  const window = windowBars(bars, { fillMs, exitMs: chartEndMs });
  const floating = open ? (Number(trade.profit) || 0) + (Number(trade.swap) || 0) : null;
  // A position's own `updated` stamp is the instant it was last modified, not the instant it was last seen: measured
  // on the host on 2026-12-02, an open ticket's updated stamp equalled its fill. The snapshot's own written time is the
  // only honest "as at" for a position that has not changed since it opened, so that is what the page states.
  const lastSeenUtc = open ? (snapshotUtc || trade?.updated?.time_utc || null) : (trade?.updated?.time_utc || null);
  const exit = open
    ? {
        ending: "open",
        basis: `the lane's snapshot, written ${stamp(lastSeenUtc)}, still carried this position: price ${fmt(trade.price_current, digits)}, floating ${money(floating)}. No exit has happened, so no exit reason is stated.`,
        label: "still open at the cutoff"
      }
    : exitEnding(trade, point, digits);
  const moves = stopMovesFor(state, trade);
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
      exit_price: open ? Number(trade.price_current) : Number(trade.price_close),
      current_price: open ? Number(trade.price_current) : null,
      opened_utc: trade?.opened?.time_utc || null,
      closed_utc: trade?.closed?.time_utc || null,
      last_seen_utc: lastSeenUtc,
      duration_seconds: Number(trade.duration_seconds),
      profit: Number(trade.profit),
      commission: Number(trade.commission),
      swap: Number(trade.swap),
      net_profit: !open && Number.isFinite(net) ? net : null,
      floating: floating === null ? null : round(floating, 2),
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
              : "no ending readable"
    },
    window: {
      from: window.rows.length ? window.rows[0].time_utc : null,
      to: window.rows.length ? window.rows[window.rows.length - 1].time_utc : null,
      bars: window.rows.length,
      fill_index: window.fillIndex,
      exit_index: window.exitIndex
    },
    // Where the trade sits in the reporting window, stated on its page so a reader is never guessing which 24 hours
    // the candles belong to.
    coverage: {
      window_from_utc: win ? win.from_utc : null,
      window_to_utc: win ? win.to_utc : null,
      opened_before_window: Boolean(fillMs < Number(win?.from_ms)),
      closed_after_cutoff: Boolean(Number.isFinite(exitMs) && win && exitMs >= Number(win.to_ms))
    },
    bars: window.rows,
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
  navy: "#0f1b35"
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


// The chart: the window's candles, the line the trade was triggered on, the stop it was placed with, the target it
// aimed at, and the three legs marked where they closed. Nothing is smoothed or sampled: every bar the window
// carries is drawn, because a reader checking a reclaim against the bar before it needs both bars.
function chartSvg(caseDoc) {
  const { bars, window: win, trade, level, sequence } = caseDoc;
  const pane = { left: 56, right: 700, top: 96, bottom: 596 };
  const digits = Number.isFinite(Number(trade.digits)) ? Number(trade.digits) : 2;
  if (!bars.length) {
    return `<svg viewBox="0 0 1120 640" width="1120" height="640"><rect width="1120" height="640" fill="#ffffff"/><text x="56" y="120" font-family="Georgia, serif" font-size="18" fill="${INK.muted}">No M5 candle was published for this window, so there is nothing to draw.</text></svg>`;
  }
  const prices = bars.flatMap(bar => [Number(bar.high), Number(bar.low)]).filter(Number.isFinite);
  const winHigh = Math.max(...prices);
  const winLow = Math.min(...prices);
  const span = winHigh - winLow || 1;
  const marks = [trade.entry_price, trade.initial_stop, trade.exit_price, level.price]
    .map(Number)
    .filter(Number.isFinite);
  // The target is often a whole ladder step away: it is drawn only when it sits within six tenths of the window's
  // height of the candles, because a chart scaled to a target 80 points away leaves the candles a flat line.
  if (Number.isFinite(Number(trade.target)) && Number(trade.target) <= winHigh + span * 0.6 && Number(trade.target) >= winLow - span * 0.6) {
    marks.push(Number(trade.target));
  }
  const rawMin = Math.min(winLow, ...marks);
  const rawMax = Math.max(winHigh, ...marks);
  const pad = (rawMax - rawMin) * 0.08 || 1;
  const yMin = rawMin - pad;
  const yMax = rawMax + pad;
  const innerWidth = pane.right - pane.left;
  const barWidth = innerWidth / bars.length;
  const scaleY = price => pane.bottom - ((Number(price) - yMin) / (yMax - yMin)) * (pane.bottom - pane.top);
  const scaleX = index => pane.left + (index + 0.5) * barWidth;
  const parts = [`<rect x="0" y="0" width="1120" height="640" fill="#ffffff"/>`];
  const stepCandidates = [0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000];
  const step = stepCandidates.find(value => (yMax - yMin) / value <= 8) || 2000;
  for (let price = Math.ceil(yMin / step) * step; price <= yMax; price += step) {
    const y = scaleY(price);
    parts.push(`<line x1="${pane.left}" y1="${y.toFixed(1)}" x2="${pane.right}" y2="${y.toFixed(1)}" stroke="${INK.border}" stroke-width="1" stroke-dasharray="2 4"/>`);
    parts.push(`<text x="${pane.left - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-family="ui-monospace, Menlo, monospace" font-size="12" fill="${INK.faint}">${price.toFixed(digits)}</text>`);
  }
  bars.forEach((bar, index) => {
    const open = Number(bar.open);
    const close = Number(bar.close);
    const up = close >= open;
    const colour = up ? INK.green : INK.red;
    const x = scaleX(index);
    const width = Math.max(2, barWidth * 0.6);
    parts.push(`<line x1="${x.toFixed(1)}" y1="${scaleY(bar.high).toFixed(1)}" x2="${x.toFixed(1)}" y2="${scaleY(bar.low).toFixed(1)}" stroke="${colour}" stroke-width="1.2"/>`);
    const top = scaleY(Math.max(open, close));
    const bottom = scaleY(Math.min(open, close));
    parts.push(`<rect x="${(x - width / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${width.toFixed(1)}" height="${Math.max(1, bottom - top).toFixed(1)}" fill="${up ? "#ffffff" : colour}" stroke="${colour}" stroke-width="1.2"/>`);
  });

  const fillMs = Date.parse(trade.opened_utc);
  const exitMs = Date.parse(trade.closed_utc);
  const isOpen = caseDoc.status === "open";
  const indexOfInstant = ms => bars.findIndex(bar => Date.parse(bar.time_utc) <= ms && Date.parse(bar.time_utc) + BAR_MS > ms);
  const fillIndex = indexOfInstant(fillMs);
  const exitIndex = indexOfInstant(exitMs);
  const shadeTo = exitIndex !== -1 ? exitIndex : isOpen ? bars.length - 1 : -1;
  if (fillIndex !== -1 && shadeTo >= fillIndex) {
    const x1 = scaleX(fillIndex) - barWidth / 2;
    const x2 = scaleX(shadeTo) + barWidth / 2;
    parts.push(`<rect x="${x1.toFixed(1)}" y="${pane.top}" width="${(x2 - x1).toFixed(1)}" height="${pane.bottom - pane.top}" fill="${INK.gold}" opacity="0.08"/>`);
  }
  const lineAt = (price, colour, label, dash) => {
    const y = scaleY(price);
    parts.push(`<line x1="${pane.left}" y1="${y.toFixed(1)}" x2="${pane.right}" y2="${y.toFixed(1)}" stroke="${colour}" stroke-width="1.6" stroke-dasharray="${dash}"/>`);
    // The label sits inside the pane at its left edge, on a white backing so it stays legible over the candles: a
    // label to the right of the pane would land in the column the facts are set in.
    const width = 8 + String(label).length * 7;
    parts.push(`<rect x="${pane.left + 2}" y="${(y - 8).toFixed(1)}" width="${width.toFixed(1)}" height="14" fill="#ffffff" opacity="0.88"/>`);
    parts.push(`<text x="${pane.left + 6}" y="${(y + 3.5).toFixed(1)}" font-family="ui-monospace, Menlo, monospace" font-size="11" fill="${colour}">${esc(label)}</text>`);
  };
  if (Number.isFinite(Number(level.price))) lineAt(Number(level.price), INK.gold, `level ${Number(level.price).toFixed(digits)}`, "7 5");
  if (Number.isFinite(Number(trade.initial_stop))) lineAt(Number(trade.initial_stop), INK.red, `stop ${Number(trade.initial_stop).toFixed(digits)}`, "2 4");
  if (Number.isFinite(Number(trade.target)) && Number(trade.target) <= yMax && Number(trade.target) >= yMin) {
    lineAt(Number(trade.target), INK.green, `target ${Number(trade.target).toFixed(digits)}`, "2 4");
  }
  const legMark = (bar, label, colour, passed = true) => {
    if (!bar) return;
    const at = bars.findIndex(row => row.time_utc === bar.time_utc);
    if (at === -1) return;
    const x = scaleX(at);
    const y = scaleY(Number(bar.close));
    const stroke = passed ? colour : INK.faint;
    parts.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="9" fill="#ffffff" stroke="${stroke}" stroke-width="1.6" stroke-dasharray="${passed ? "" : "2 2"}"/>`);
    parts.push(`<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="11" fill="${stroke}">${passed ? label : "\u00d7"}</text>`);
    parts.push(`<text x="${x.toFixed(1)}" y="${(y - 15).toFixed(1)}" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="10" fill="${stroke}">${Number(bar.close).toFixed(digits)}</text>`);
  };
  legMark(sequence.held, "1", INK.navy);
  legMark(sequence.excursion, "2", INK.red);
  // The newest close before the fill is marked as the reclaim only when it is one: a close that did not finish back
  // across the level is drawn hollow and struck, so a reader of an incomplete sequence cannot mistake it for the leg.
  legMark(sequence.reclaim, "3", INK.green, sequence.complete === true);
  if (fillIndex !== -1) {
    const x = scaleX(fillIndex);
    const y = scaleY(trade.entry_price);
    const labelX = Math.min(pane.right - 52, Math.max(pane.left + 40, x));
    parts.push(`<path d="M ${x.toFixed(1)} ${(y - 13).toFixed(1)} l 6 10 l -12 0 z" fill="${INK.navy}"/>`);
    parts.push(`<text x="${labelX.toFixed(1)}" y="${(y - 18).toFixed(1)}" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="11" fill="${INK.navy}">${esc(`fill ${hhmm(trade.opened_utc)}`)}</text>`);
  }
  if (exitIndex !== -1 && !isOpen) {
    const x = scaleX(exitIndex);
    const y = scaleY(trade.exit_price);
    const labelX = Math.min(pane.right - 52, Math.max(pane.left + 40, x));
    parts.push(`<path d="M ${x.toFixed(1)} ${(y + 13).toFixed(1)} l 6 -10 l -12 0 z" fill="${INK.mid}"/>`);
    parts.push(`<text x="${labelX.toFixed(1)}" y="${(y + 26).toFixed(1)}" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="11" fill="${INK.mid}">${esc(`exit ${hhmm(trade.closed_utc)}`)}</text>`);
  }
  // A position that had not closed has no exit bar: the last candle the snapshot published is marked, with the price
  // the account was carrying, so the chart ends where the review ends rather than where a trade did.
  if (isOpen && bars.length) {
    const lastIndex = bars.length - 1;
    const x = scaleX(lastIndex);
    const y = scaleY(Number(trade.current_price));
    parts.push(`<line x1="${(x - 300).toFixed(1)}" y1="${y.toFixed(1)}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${INK.navy}" stroke-width="1.2" stroke-dasharray="3 3"/>`);
    parts.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6" fill="#ffffff" stroke="${INK.navy}" stroke-width="1.6"/>`);
    parts.push(`<text x="${(pane.right).toFixed(1)}" y="${(y - 12).toFixed(1)}" text-anchor="end" font-family="ui-monospace, Menlo, monospace" font-size="11" fill="${INK.navy}">${esc(`open ${Number(trade.current_price).toFixed(digits)} at ${hhmm(trade.last_seen_utc)}`)}</text>`);
  }
  const every = Math.max(1, Math.round(bars.length / 8));
  bars.forEach((bar, index) => {
    if (index % every !== 0) return;
    parts.push(`<text x="${scaleX(index).toFixed(1)}" y="${pane.bottom + 20}" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="11" fill="${INK.faint}">${hhmm(bar.time_utc)}</text>`);
  });
  parts.push(`<text x="${pane.left}" y="${pane.bottom + 42}" font-family="ui-monospace, Menlo, monospace" font-size="11" fill="${INK.faint}">${esc(`${win.bars} completed M5 candles drawn, ${hhmm(win.from)} – ${hhmm(win.to)} UTC, ${dayMonth(win.from)}`)}</text>`);
  return `<svg viewBox="0 0 1120 640" width="1120" height="640" role="img" aria-label="candles, level, stop, fill, exit and the three legs">${parts.join("")}</svg>`;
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

function legRow(number, name, bar, extra, ok, digits = 2) {
  const colour = ok ? INK.green : INK.red;
  const mark = ok ? "\u2713" : "\u2715";
  return `<tr>
    <td class="leg-n">${number}</td>
    <td class="leg-name">${esc(name)}</td>
    <td class="leg-when">${bar ? esc(`${hhmm(bar.time_utc)}`) : "—"}</td>
    <td class="leg-close">${bar ? fmt(bar.close, digits) : "—"}</td>
    <td class="leg-extra">${esc(extra || "")}</td>
    <td class="leg-mark" style="color:${colour}">${mark}</td>
  </tr>`;
}

// The page's own sentence about the sequence, composed from the measured legs so a reader is not handed raw ISO
// instants inside a paragraph. The module's own words for the same reading stay in the case JSON (`sequence.reason`).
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

// The sentence beside the two checks: composed from the measured instants so the difference between the readings is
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

// The two checks side by side, which is the whole point of the page: "the sequence was complete before the account
// filled" and "the sequence was complete before the limit was placed" are different statements, and a trade can pass
// the first and fail the second - the 2026-11-30 review turned on exactly that.
function checksBlock(caseDoc) {
  const { sequence, trade } = caseDoc;
  const digits = trade.digits ?? 2;
  const reading = record => {
    if (!record.assessed) return record.reason || "";
    if (record.complete) return record.reclaim ? `reclaim ${hhmm(record.reclaim.time_utc)} at ${fmt(record.reclaim.close, digits)}` : "complete";
    if (record.missing) return `missing leg: ${record.missing}`;
    return record.reclaim ? `newest close ${hhmm(record.reclaim.time_utc)} at ${fmt(record.reclaim.close, digits)}` : "";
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
    <p class="rule">${esc(checksSentence(caseDoc))}</p>
  </section>`;
}

// What the page says about the entry: the line, the three legs the owner's rule reads, and - the fact the 2026-11-30
// review turned on - whether the limit that filled was resting before the sequence it was supposed to wait for.
function entryBlock(caseDoc) {
  const { level, sequence, trade } = caseDoc;
  const digits = trade.digits ?? 2;
  const held = sequence.held;
  const excursion = sequence.excursion;
  const reclaim = sequence.reclaim;
  const rows = [
    legRow("1", "held the level", held, held ? `${Number(held.close) > Number(level.price) ? "+" : "\u2212"}${fmt(Math.abs(Number(held.close) - Number(level.price)), digits)}` : "no close", Boolean(held), digits),
    legRow("2", "left the level", excursion, excursion ? `${sequence.excursion_points === null ? "beyond" : pointsText(sequence.excursion_points)}` : "no close", Boolean(excursion), digits),
    legRow("3", "reclaimed the level", reclaim, reclaim ? `${sequence.reclaim_beyond_points === null ? "across" : pointsText(sequence.reclaim_beyond_points)}` : "no close", Boolean(reclaim) && sequence.complete, digits)
  ].join("");
  return `<section class="block">
    <h2>Entry reason</h2>
    <p class="line">Level <b>${level.price === null ? "not stated" : fmt(level.price, digits)}</b>${
      level.price === null ? ` — ${esc(level.reason || "")}` : ` · the nearest marked L2L to the fill, ${fmt(level.distance, digits)} away${level.provisional ? `, with another mark only ${fmt(level.next_gap, digits)} away, so the fill cannot be tied to one line and this reading is provisional` : `, the next mark ${fmt(level.next_gap, digits)} away`}`
    }</p>
    <table class="legs"><thead><tr><th></th><th>leg</th><th>close</th><th>price</th><th>beyond</th><th></th></tr></thead><tbody>${rows}</tbody></table>
    <p class="rule">${esc(sequenceSentence(caseDoc))}</p>
  </section>`;
}

function stopsBlock(caseDoc) {
  const { moves, trade } = caseDoc;
  const digits = trade.digits ?? 2;
  if (!moves.length) {
    // A lane whose trader state was not among the files is a different absence from a lane whose state carries no row
    // for this ticket, and the page says which it is rather than blaming the ticket for its lane's missing file.
    const why = caseDoc.sources.state_supplied
      ? `No stop-move row was delivered for this ticket, so the stop the entry was placed with, <b>${fmt(trade.initial_stop, digits)}</b>, is the only stop this review can state. The exit price does not prove a trail: a moved stop is a row in the lane's own log, and no row for this ticket is in the log this page was built from.`
      : `No trader state for this lane was among the files this review was built from, so no stop move can be stated for this ticket: the stop it was placed with, <b>${fmt(trade.initial_stop, digits)}</b>, is all the record carries here. The exit price does not prove a trail.`;
    return `<section class="block">
      <h2>Stop movements</h2>
      <p class="muted">${why}</p>
    </section>`;
  }
  // A stop-move rule is a paragraph in the lane's own log, and the column it has to live in is about 200 px: printing
  // it whole turned one row into a one-word-per-line ribbon 600 px tall, which pushed the page's Result block off the
  // page (2026-12-01, page 4). The row states the move in its from/to/at cells; the rule is cut at a sentence or clause
  // boundary and the case JSON beside the PDF keeps every word of it.
  const shortRule = (text, limit = 110) => {
    const value = String(text || "").replace(/\s+/g, " ").trim();
    if (value.length <= limit) return value;
    const cut = value.slice(0, limit);
    const stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("; "), cut.lastIndexOf(", "));
    return `${(stop > 40 ? cut.slice(0, stop) : cut).trim()}…`;
  };
  const rows = moves.map(move => `<tr><td>${esc(hhmm(move.at_utc))}Z</td><td>${move.from === null ? "—" : fmt(move.from, digits)}</td><td>${move.to === null ? "—" : fmt(move.to, digits)}</td><td>${move.at_r === null ? "" : `${move.at_r.toFixed(1)} R`}</td><td>${esc(shortRule(move.reason))}</td></tr>`).join("");
  return `<section class="block">
    <h2>Stop movements</h2>
    <table class="moves"><thead><tr><th>when</th><th>from</th><th>to</th><th>at</th><th>rule</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="muted">Each rule above is cut where it stops fitting the column; the case JSON beside this PDF carries it whole.</p>
  </section>`;
}

function exitBlock(caseDoc) {
  const { exit, trade, status } = caseDoc;
  const digits = trade.digits ?? 2;
  if (status === "open") {
    return `<section class="block">
      <h2>Exit reason</h2>
      <p class="line"><b>${esc(exit.label)}</b> at <b>${fmt(trade.current_price, digits)}</b> — ${esc(exit.basis)}</p>
      <p class="muted">Opened ${esc(stamp(trade.opened_utc))}, last seen ${esc(stamp(trade.last_seen_utc))}, ${esc(durationText(Math.round((Date.parse(trade.last_seen_utc || "") - Date.parse(trade.opened_utc || "")) / 1000)))}. The stop on the record is ${fmt(trade.initial_stop, digits)}, the take-profit ${fmt(trade.target, digits)}.</p>
    </section>`;
  }
  return `<section class="block">
    <h2>Exit reason</h2>
    <p class="line"><b>${esc(exit.label)}</b> at <b>${fmt(trade.exit_price, digits)}</b> — ${esc(exit.basis)}.</p>
    <p class="muted">Open ${esc(stamp(trade.opened_utc))} to ${esc(stamp(trade.closed_utc))}, ${esc(durationText(trade.duration_seconds))}. The stop on the account's record is ${fmt(trade.initial_stop, digits)}, the take-profit ${fmt(trade.target, digits)}.</p>
  </section>`;
}

function resultBlock(caseDoc) {
  const { trade, status } = caseDoc;
  const digits = trade.digits ?? 2;
  if (status === "open") {
    const value = Number(trade.floating);
    const colour = value < 0 ? INK.red : value > 0 ? INK.green : INK.muted;
    return `<section class="block">
      <h2>Result</h2>
      <p class="result" style="color:${colour}">${esc(money(trade.floating))} open</p>
      <p class="muted">Not realised: this position was still open at the cutoff, so the figure is the snapshot's floating profit (${esc(money(trade.profit))} price move and ${esc(money(trade.swap))} swap) and it is kept out of the night's realised total. ${esc(String(trade.volume))} lot${Number(trade.volume) === 1 ? "" : "s"} · risk on the record ${trade.risk_points === null ? "—" : `${trade.risk_points} points (${fmt(trade.risk, digits)})`}.</p>
    </section>`;
  }
  const net = Number(trade.net_profit);
  const colour = net < 0 ? INK.red : net > 0 ? INK.green : INK.muted;
  return `<section class="block">
    <h2>Result</h2>
    <p class="result" style="color:${colour}">${esc(money(trade.net_profit))} net</p>
    <p class="muted">Profit ${esc(money(trade.profit))}, commission ${esc(money(trade.commission))}, swap ${esc(money(trade.swap))} · ${esc(String(trade.volume))} lot${Number(trade.volume) === 1 ? "" : "s"} · risk on the record ${trade.risk_points === null ? "—" : `${trade.risk_points} points (${fmt(trade.risk, digits)})`}. The record carries no money risk, so no R multiple is stated.</p>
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
  .facts { flex: 1 1 auto; width: 396px; max-width: 396px; overflow: hidden; }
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
  .cover-note { font-size: 12px; line-height: 1.5; max-width: 760px; }
  .cover-note p { font-size: 12px; }
  .cover-facts { font-family: ui-monospace, Menlo, monospace; font-size: 11px; line-height: 1.7; }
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
  .coverage { font-size: 9.5px; }
  .coverage th:nth-child(1) { width: 74px; }
  .coverage th:nth-child(2) { width: 150px; }
  .coverage th:nth-child(3) { width: 96px; }
  .coverage th:nth-child(4), .coverage th:nth-child(5) { width: 56px; }
  .coverage th:nth-child(6) { width: 62px; }
  .coverage td.num { text-align: right; }
`;

function pageHtml(caseDoc, { index, total, generatedAt, window: win = null }) {
  const { trade, lane } = caseDoc;
  const badges = verdictBadges(caseDoc);
  const statusWord = caseDoc.status === "open" ? "still open at the cutoff" : caseDoc.exit.label;
  const carried = caseDoc.coverage.opened_before_window ? ` · opened ${stamp(trade.opened_utc)}, before this window` : "";
  const later = caseDoc.coverage.closed_after_cutoff ? " · closed after the cutoff" : "";
  return `<section class="page">
    <header class="top">
      <div>
        <div class="kicker">${esc(`${lane.id} · ${statusWord}${carried}${later}`)}</div>
        <h1>${esc(`${trade.symbol} ${trade.side} · ticket ${trade.ticket}`)}</h1>
        <div class="sub">${esc([lane.label, lane.grid, lane.account, `${trade.volume} lot`, `filled ${stamp(trade.opened_utc)}`, `magic ${lane.magic}`, win ? `window ${dayMonth(win.from_utc)} ${hhmm(win.from_utc)}Z – ${dayMonth(win.to_utc)} ${hhmm(win.to_utc)}Z` : "window not stated"].filter(Boolean).join(" · "))}</div>
      </div>
      <div class="badges">${badges.map(badge => `<div class="badge ${badge.tone}">${esc(badge.label)}</div>`).join("")}</div>
    </header>
    <div class="body">
      <div class="chart">${chartSvg(caseDoc)}</div>
      <div class="facts">
        ${entryBlock(caseDoc)}
        ${checksBlock(caseDoc)}
        ${stopsBlock(caseDoc)}
        ${exitBlock(caseDoc)}
        ${resultBlock(caseDoc)}
      </div>
    </div>
    <footer>
      <span>${esc(`${caseDoc.sources.feed} · ${caseDoc.sources.levels} · ${caseDoc.sources.state || "no trader state"} · generated ${stamp(generatedAt)}`)}</span>
      <span>${esc(`page ${index} of ${total} · read-only: nothing was sent to the terminal`)}</span>
    </footer>
  </section>`;
}


// The cover: exactly which window was covered and what each lane published or failed to publish. A lane with no
// snapshot is a row on this table with the reason beside it, never a silence, and realised money is never mixed with
// the floating profit of positions that had not closed.
function coverHtml(lanes, { window: win, generatedAt, levelsPath, lanesPath, missedDays = [], totals }) {
  const laneRows = lanes.map(lane => `<tr>
    <td>${esc(lane.id)}${lane.enabled === false ? " · disabled" : ""}</td>
    <td>${esc(lane.account || "—")}</td>
    <td>${lane.available ? esc(`${dayMonth(lane.snapshot_utc)} ${hhmm(lane.snapshot_utc)}Z`) : "not published"}</td>
    <td class="num">${lane.available ? lane.counts.closed : "—"}</td>
    <td class="num">${lane.available ? lane.counts.open : "—"}</td>
    <td class="num">${lane.available ? esc(money(lane.realised)) : "—"}</td>
    <td class="num">${lane.available ? esc(money(lane.floating)) : "—"}</td>
  </tr>`).join("");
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
  const badge = totals.unavailable
    ? { label: `${totals.unavailable} LANE${totals.unavailable === 1 ? "" : "S"} UNPUBLISHED`, tone: "gold" }
    : { label: `${lanes.length} LANES IN`, tone: "green" };
  const missed = missedDays.length
    ? `<p><b>Not delivered.</b> No review left the host for ${esc(missedDays.join(", "))}: the run at 21:00 London did not happen and the same evening's catch-up did not reach the mailbox either. ${missedDays.length === 1 ? "That day has" : "Those days have"} no emailed review, and this line is the record of it rather than a claim that nothing happened on ${missedDays.length === 1 ? "it" : "them"}.</p>`
    : "";
  return `<section class="page">
    <header class="top">
      <div>
        <div class="kicker">${esc(`Daily trade review · ${lanes.map(lane => lane.id).join(" ")} · window ending ${win.to_london} Europe/London`)}</div>
        <h1>${esc(`The ${win.hours} hours to 21:00 London, ${win.day}`)}</h1>
        <div class="sub">${esc(`${totals.closed} closed · ${totals.open} open at the cutoff · realised ${money(totals.realised)} · open ${money(totals.floating)}`)}</div>
      </div>
      <div class="badge ${badge.tone}">${esc(badge.label)}</div>
    </header>
    <div class="body" style="display:block">
      <div class="cover-note">
        <p><b>Window.</b> ${esc(`${win.from_london} → ${win.to_london} Europe/London`)}; as instants,
        ${esc(`${stamp(win.from_utc)} → ${stamp(win.to_utc)}`)}, ${win.hours} hours. The cutoff is fixed at 21:00 London,
        not a calendar day: a trade is on this review when it was <b>opened or closed inside the window</b>, or was
        <b>still open at the cutoff</b>. Each trade appears once, inside its own lane.</p>
        <p><b>Money.</b> Realised ${esc(money(totals.realised))} on ${totals.closed} closed ticket${totals.closed === 1 ? "" : "s"}.
        Open ${esc(money(totals.floating))} on ${totals.open} position${totals.open === 1 ? "" : "s"} carried at the cutoff.
        The two are never added together here: one is money an account has taken, the other is a snapshot's floating
        value that can still go either way.</p>
      </div>
      <table class="coverage">
        <thead><tr><th>lane</th><th>account</th><th>snapshot</th><th>closed</th><th>open</th><th>realised</th><th>open P/L</th></tr></thead>
        <tbody>${laneRows}</tbody>
      </table>
      ${notes}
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
          <div>Lanes: ${esc(path.basename(lanesPath))} · ladder: ${esc(path.basename(levelsPath))}</div>
          <div>Document generated: ${esc(stamp(generatedAt))}</div>
        </div>
      </div>
    </div>
    <footer>
      <span>${esc("scripts/build-trade-review-pdf.js · read-only")}</span>
      <span>${esc("page 1")}</span>
    </footer>
  </section>`;
}

// The second page: every trade once, lane by lane, with the two checks spelled out in the row. The per-trade pages
// follow in this order, so this page is also the document's route through itself.
function indexHtml(lanes, { window: win, generatedAt }) {
  const blocks = lanes.map(lane => {
    const heading = `<div class="lane-head"><span>${esc(`${lane.id} · ${lane.label || ""}`)}</span><span>${esc(lane.available ? `${lane.counts.closed} closed · ${lane.counts.open} open` : "not published")}</span></div>`;
    if (!lane.available) return `${heading}<p class="lane-note">${esc(lane.notes[0] || "no data was published for this lane")}</p>`;
    if (!lane.cases.length) return `${heading}<p class="muted">No trade of this lane was opened or closed in the window, and none was open at the cutoff.</p>`;
    const rows = lane.cases.map(entry => {
      const value = entry.status === "open" ? Number(entry.trade.floating) : Number(entry.trade.net_profit);
      const colour = value < 0 ? INK.red : value > 0 ? INK.green : INK.muted;
      const fill = entry.sequence.at_fill.verdict === "complete" ? "complete" : entry.sequence.at_fill.verdict;
      const placed = entry.sequence.at_placement.assessed ? (entry.sequence.at_placement.complete ? "complete" : "not complete") : "not stated";
      return `<div class="summary-row">
        <span>${esc(`${entry.trade.symbol} ${entry.trade.side}`)} · ticket ${entry.trade.ticket} · ${esc(`${hhmm(entry.trade.opened_utc)} → ${entry.trade.closed_utc ? `${hhmm(entry.trade.closed_utc)}Z` : "open at the cutoff"}`)} · ${esc(entry.exit.label)}</span>
        <span><b style="color:${colour}">${esc(money(value))}${entry.status === "open" ? " open" : ""}</b> · fill ${esc(fill)} · placing ${esc(placed)}${entry.level.provisional ? " · line inferred" : ""}</span>
      </div>`;
    }).join("");
    return `${heading}${rows}`;
  }).join("");
  const totals = lanes.reduce((sum, lane) => ({
    closed: sum.closed + (lane.available ? lane.counts.closed : 0),
    open: sum.open + (lane.available ? lane.counts.open : 0)
  }), { closed: 0, open: 0 });
  return `<section class="page">
    <header class="top">
      <div>
        <div class="kicker">${esc(`Index · ${win.from_london} → ${win.to_london} Europe/London`)}</div>
        <h1>Every trade in the window, lane by lane</h1>
        <div class="sub">${esc(`${totals.closed} closed · ${totals.open} open at the cutoff · one page each, in this order`)}</div>
      </div>
    </header>
    <div class="body" style="display:block">${blocks}</div>
    <footer>
      <span>${esc(`generated ${stamp(generatedAt)}`)}</span>
      <span>${esc("page 2")}</span>
    </footer>
  </section>`;
}

function documentHtml(lanes, meta) {
  const cases = lanes.flatMap(lane => lane.cases);
  const indexPages = cases.length ? 1 : 0;
  const total = 1 + indexPages + cases.length;
  const pages = [coverHtml(lanes, meta)];
  if (indexPages) pages.push(indexHtml(lanes, { ...meta, generatedAt: meta.generatedAt }));
  cases.forEach((entry, offset) => pages.push(pageHtml(entry, {
    index: 2 + indexPages + offset,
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
// scales layout with it), down to 0.74 and no further: below that the type stops being readable, and an honest
// overflow is reported instead.
async function fitFactsColumns(page) {
  return page.evaluate(() => {
    const problems = [];
    for (const [index, facts] of [...document.querySelectorAll(".facts")].entries()) {
      const sheet = facts.closest(".page");
      if (!sheet) continue;
      const limit = sheet.getBoundingClientRect().bottom - 34; // clear of the footer rule
      let scale = 1;
      while (facts.getBoundingClientRect().bottom > limit && scale > 0.74) {
        scale = Math.max(0.74, Number((scale - 0.03).toFixed(2)));
        facts.style.zoom = String(scale);
      }
      if (facts.getBoundingClientRect().bottom > limit) {
        const over = Math.round(facts.getBoundingClientRect().bottom - limit);
        problems.push({ page: index + 1, scale, over });
        facts.insertAdjacentHTML("beforeend", `<p class="muted">This column is ${over} px taller than the page even at ${Math.round(scale * 100)}%: the lines above are all of it, and the block below them is cut.</p>`);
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

function emailText(lanes, { window: win, pdfName }) {
  const cases = lanes.flatMap(lane => lane.cases);
  const closed = cases.filter(entry => entry.status === "closed");
  const open = cases.filter(entry => entry.status === "open");
  const realised = closed.reduce((total, entry) => total + (Number(entry.trade.net_profit) || 0), 0);
  const floating = open.reduce((total, entry) => total + (Number(entry.trade.floating) || 0), 0);
  const early = cases.filter(entry => entry.sequence.verdict === "placed_early");
  const invalid = cases.filter(entry => entry.sequence.verdict === "invalid");
  const laneLines = lanes.map(lane => lane.available
    ? `  ${lane.id}${lane.account ? ` (${lane.account})` : ""}: ${lane.counts.closed} closed, ${lane.counts.open} open at the cutoff, realised ${money(lane.realised)}, open ${money(lane.floating)}; snapshot ${stamp(lane.snapshot_utc)}`
    : `  ${lane.id}: NOT PUBLISHED - ${lane.notes[0] || "no data"}`);
  const tradeLines = cases.map(entry => {
    const value = entry.status === "open" ? `${money(entry.trade.floating)} open` : `${money(entry.trade.net_profit)} net`;
    const fill = entry.sequence.at_fill.verdict === "complete" ? "complete" : entry.sequence.at_fill.verdict;
    const placed = entry.sequence.at_placement.assessed ? (entry.sequence.at_placement.complete ? "complete" : "not complete") : "not stated";
    return `  - ${entry.lane.id} ${entry.trade.symbol} ${entry.trade.side} ticket ${entry.trade.ticket}: ${value}, ${entry.exit.label}; before the fill ${fill}, before the order was placed ${placed}.`;
  });
  const lines = [
    `Daily trade review for ${win.from_london} → ${win.to_london} Europe/London (${win.from_utc} → ${win.to_utc}, ${win.hours} hours).`,
    "",
    `${cases.length} trade${cases.length === 1 ? "" : "s"} on the review: ${closed.length} closed, ${open.length} open at the cutoff.`,
    `Realised ${money(realised)}; open ${money(floating)}. The two are not added together: only the first is money the accounts have taken.`,
    "",
    "Lanes:",
    ...laneLines,
    "",
    ...(tradeLines.length ? ["Trades:", ...tradeLines] : ["No lane opened or closed a trade in this window, and none was open at the cutoff."]),
    "",
    early.length
      ? `Sequence complete at the fill but not when the order was placed: ${early.map(entry => `${entry.lane.id} ticket ${entry.trade.ticket}`).join(", ")}. Those are two different checks and each page states both.`
      : "No trade was placed before the sequence completed (the placement instant is stated wherever a trader state was available).",
    invalid.length ? `Sequence incomplete at the fill: ${invalid.map(entry => `${entry.lane.id} ticket ${entry.trade.ticket}`).join(", ")}. The page states which leg is missing.` : "",
    "",
    `The attached PDF is built from what each lane published: the account's own closed trades, the positions still open at the cutoff, the M5 candles beside them and the marked ladder. It is a reading of the record, not proof of a live trade, a causal fill or an edge.`,
    "",
    `Attachment: ${pdfName}`
  ].filter(line => line !== "");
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
  const subject = `Trade review ${day}: ${cases.length - open} closed, ${open} open at cutoff, ${early} placed early${invalid ? `, ${invalid} incomplete` : ""}`;
  const text = emailText(lanes, { window: win, pdfName });
  // The n8n route first: it is the only mailbox the repository is already authorised to send from, and it is the route
  // the host is configured with. The SMTP relay stays as the fallback a differently-configured host can still use.
  const n8nConfig = n8nMail.readConfig(process.env);
  const n8nReport = n8nMail.describeConfig(n8nConfig);
  if (n8nReport.ok) {
    const sendKey = options.mailKey || day;
    const payload = n8nMail.buildPayload({ day, sendKey, subject: `[trade-review-${sendKey}] ${subject}`, text, pdfPath, to: n8nConfig.to });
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
function buildLane({ def, laneRoot, levelsDoc, levelsPath, win, statePath, stateNote }) {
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
      snapshotUtc: lane.snapshot_utc
    });
  });
  if (missing.size) lane.notes.push(`no M5 candles were published for ${[...missing].join(", ")}, so those tickets are on the review with no chart`);
  lane.counts = { closed: selected.closed.length, open: selected.open.length };
  lane.realised = round(lane.cases.filter(entry => entry.status === "closed").reduce((total, entry) => total + (Number(entry.trade.net_profit) || 0), 0), 2);
  lane.floating = round(lane.cases.filter(entry => entry.status === "open").reduce((total, entry) => total + (Number(entry.trade.floating) || 0), 0), 2);
  const early = lane.cases.filter(entry => entry.sequence.verdict === "placed_early").length;
  if (early) lane.notes.push(`${early} trade${early === 1 ? " was" : "s were"} placed before the sequence completed: complete at the fill, not before the order rested`);
  const late = lane.cases.filter(entry => entry.coverage.closed_after_cutoff).length;
  if (late) lane.notes.push(`${late} trade${late === 1 ? " was" : "s were"} open at the cutoff and closed after it, so ${late === 1 ? "its" : "their"} money is realised but ${late === 1 ? "it is" : "they are"} on the review as a position the cutoff caught`);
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
    return buildLane({ def, laneRoot, levelsDoc, levelsPath: options.levels, win, statePath, stateNote });
  });
  const totals = lanes.reduce((sum, lane) => ({
    closed: sum.closed + (lane.available ? lane.counts.closed : 0),
    open: sum.open + (lane.available ? lane.counts.open : 0),
    realised: round(sum.realised + (lane.available ? lane.realised : 0), 2),
    floating: round(sum.floating + (lane.available ? lane.floating : 0), 2),
    unavailable: sum.unavailable + (lane.available ? 0 : 1)
  }), { closed: 0, open: 0, realised: 0, floating: 0, unavailable: 0 });
  const html = documentHtml(lanes, {
    window: win,
    day,
    generatedAt,
    levelsPath: options.levels,
    lanesPath: options.lanes,
    missedDays: options.missedDays,
    totals
  });
  fs.mkdirSync(options.out, { recursive: true });
  const base = path.join(options.out, `trade-review-${day}`);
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
    totals
  };
  fs.writeFileSync(`${base}.json`, `${JSON.stringify(casesDoc, null, 2)}\n`, "utf8");
  let pdfPath;
  try {
    pdfPath = await render(html, `${base}.pdf`, { htmlPath: `${base}.html`, log });
  } catch (error) {
    console.error(`the review was written as HTML and JSON but the PDF could not be printed: ${error.message}`);
    return 1;
  }
  log(`${relative(pdfPath)} · ${win.from_london} → ${win.to_london} Europe/London · ${totals.closed} closed, ${totals.open} open at the cutoff, realised ${money(totals.realised)}, open ${money(totals.floating)}`);
  lanes.forEach(lane => {
    if (!lane.available) {
      log(`  ${lane.id}: NOT PUBLISHED - ${lane.notes[0] || "no data"}`);
      return;
    }
    log(`  ${lane.id}: ${lane.counts.closed} closed, ${lane.counts.open} open, realised ${money(lane.realised)}, open ${money(lane.floating)}, snapshot ${stamp(lane.snapshot_utc)}`);
    lane.cases.forEach(entry => log(`    ${entry.trade.symbol} ${entry.trade.side} ${entry.trade.ticket}: ${entry.status === "open" ? `${money(entry.trade.floating)} open` : `${money(entry.trade.net_profit)} net`}, ${entry.exit.label}, before fill ${entry.sequence.at_fill.verdict}, before placing ${entry.sequence.at_placement.assessed ? entry.sequence.at_placement.verdict : "not stated"}`));
    lane.notes.forEach(note => log(`    note: ${note}`));
  });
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
  checksBlock,
  stopMovesFor,
  placementFor,
  windowBars,
  buildCase,
  buildLane,
  stateArgs,
  chartSvg,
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

