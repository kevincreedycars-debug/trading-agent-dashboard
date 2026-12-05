// The daily trade review: one annotated page per trade the lane closed on a day, assembled into a PDF, and - when
// the mail route is configured - emailed at 21:00 Europe/London.
//
// What it is: a reader for the account's own record, not a second opinion on it. Every trade the lane closed on the
// review day is taken from `closed_trades`, its M5 candles from the same published snapshot, the level it was
// triggered on from the marked ladder, and the three-leg sequence the owner ruled on (2026-12-01: "the full M5
// leave-and-reclaim sequence must be complete before entry, but its dip need not start after the previous exit") is
// read at the fill by the module's own `reclaimSequence` - the same function the lane's gate calls. So a page
// states the same verdict the loop would state, and a disagreement between the page and the log is a bug in one of
// them rather than a difference of opinion.
//
// What it is not: proof that a trade was live, causal, or an edge. The charts are the snapshot's bars, the fills are
// the account's record, and nothing here reads the terminal, places an order or asks the broker anything.
//
// Usage:
//   node scripts/build-trade-review-pdf.js                      yesterday in Europe/London, lane 1's magic
//   node scripts/build-trade-review-pdf.js --date 2026-11-30    a named day
//   node scripts/build-trade-review-pdf.js --send               build it and email it
//   node scripts/build-trade-review-pdf.js --send --dry-run     build it, and open the mail route as far as it goes
//                                                              without delivering a message
//
// Exit codes: 0 the review was built (and sent, if asked), 1 it could not be built or sent, 2 the command line was
// wrong. A day with no closed trades is a review of nothing rather than a failure: the PDF still states the day, the
// lane and that the account closed nothing on it.
const fs = require("node:fs");
const path = require("node:path");

const strategy = require("../lib/l2l_strategy.js");
const mail = require("../lib/smtp_client.js");
const n8nMail = require("../lib/n8n_mail_client.js");

const REPO_ROOT = path.resolve(__dirname, "..");
const REVIEW_TIMEZONE = "Europe/London";
// The lane the review is written for: magic 20261004 is lane 1's own, the same number the page and the loop use.
const DEFAULT_MAGIC = 20261004;
const DEFAULT_OUT = path.join(REPO_ROOT, ".local", "tmp", "trade-review", "daily");
const DEFAULT_FEED = path.join(REPO_ROOT, "data", "live-trading.json");
const DEFAULT_LEVELS = path.join(REPO_ROOT, "data", "l2l-levels.json");
const DEFAULT_LANES = path.join(REPO_ROOT, "config", "live-trading-lanes.json");
const BAR_MS = 5 * 60 * 1000;

const USAGE = [
  "node scripts/build-trade-review-pdf.js [options]",
  "",
  "  --date <YYYY-MM-DD>   the review day in Europe/London (default: yesterday there)",
  "  --feed <path>         the published lane snapshot (default data/live-trading.json)",
  "  --levels <path>       the marked L2L ladder (default data/l2l-levels.json)",
  "  --state <path>        the trader's own state file, for placements and stop moves (optional)",
  "  --magic <n>           the lane's magic (default 20261004)",
  "  --lane <id>           the lane id, for the page's label (default ftmo-1)",
  "  --out <dir>           where the PDF, HTML and case JSON are written (default .local/tmp/trade-review/daily)",
  "  --send                email the PDF: through the n8n workflow when TRADE_REVIEW_N8N_WEBHOOK is set, otherwise",
  "                        through the relay described by the TRADE_REVIEW_SMTP_* variables",
  "  --dry-run             with --send, assemble and name everything and deliver nothing",
  "  --mail-key <key>      the duplicate-protection slot to send under (default: the review day). A hand-run test",
  "                        passes its own key so it does not consume the day's slot; the scheduled wrapper never does",
  "  --missed-days <list>  comma-separated days whose review was never delivered, stated on the cover",
  "  --help                this text",
  "",
  "The review is built from what is published: the account's closed trades, the snapshot's M5 candles and the marked",
  "ladder. It sends nothing to the terminal and places no order."
].join("\n");

class UsageError extends Error {}

function parseArgs(argv = []) {
  const options = {
    date: null,
    feed: DEFAULT_FEED,
    levels: DEFAULT_LEVELS,
    lanes: DEFAULT_LANES,
    state: null,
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
        options.state = path.resolve(REPO_ROOT, take(token, next));
        break;
      case "--lanes":
        options.lanes = path.resolve(REPO_ROOT, take(token, next));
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

// Yesterday is the day before the day it is asked in London: the job runs at 21:00, so "today" would be a review of
// a day still trading.
function yesterdayInReviewZone(nowMs = Date.now()) {
  return reviewDay(nowMs - 24 * 60 * 60 * 1000);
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
function exitEnding(trade, point) {
  const exit = Number(trade?.price_close);
  const target = Number(trade?.take_profit);
  const stop = Number(trade?.stop_loss);
  const grid = Number.isFinite(Number(point)) && Number(point) > 0 ? Number(point) : null;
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
  const word = distance => (grid ? `${round(distance / grid)} points` : `${round(distance)}`);
  const near = Math.min(toTarget, toStop);
  if (near <= tolerance) {
    if (toTarget <= toStop) {
      return { ending: "target", basis: `the exit price ${round(exit)} is ${word(toTarget)} from the take-profit ${round(target)}, inside the tolerance this reading allows` };
    }
    return { ending: "stop", basis: `the exit price ${round(exit)} is ${word(toStop)} from the stop ${round(stop)}, inside the tolerance this reading allows` };
  }
  const both = Number.isFinite(target) && Number.isFinite(stop);
  return {
    ending: "other",
    basis: `the exit price ${round(exit)} is ${word(toStop)} from the stop ${round(stop)}${both ? ` and ${word(toTarget)} from the take-profit ${round(target)}` : ""}, so neither placed price is where this trade left: the record carries no moved stop for it, and this page does not guess at one`
  };
}


// Every ticket this lane closed on the review day, oldest first. Matched on the magic and on the comment prefix the
// loop writes, so an order a person placed by hand in the same account is not swept into the review.
function selectTrades(feed, { day, magic, commentPrefix = "l2l-rule" }) {
  const rows = Array.isArray(feed?.closed_trades) ? feed.closed_trades : [];
  return rows
    .filter(row => row && Number(row.magic) === Number(magic))
    .filter(row => String(row.comment || "").startsWith(commentPrefix))
    .filter(row => reviewDay(Date.parse(row?.closed?.time_utc || "")) === day)
    .sort((a, b) => Date.parse(a?.closed?.time_utc || 0) - Date.parse(b?.closed?.time_utc || 0));
}

// The stop moves this lane wrote down for a ticket: the state file's `moves`, which is the only artifact that says a
// stop was moved rather than placed. A ticket with no row is stated as having none - the page must not infer a trail
// from an exit price that happens to sit near the entry.
function stopMovesFor(state, trade) {
  const moves = Array.isArray(state?.moves) ? state.moves : [];
  return moves
    .filter(row => row && (Number(row.ticket) === Number(trade.position_id) || (row.symbol === trade.symbol && row.ticket === undefined)))
    .map(row => ({
      at_utc: row.at_utc || row.moved_at_utc || row.decided_at_utc || null,
      from: Number.isFinite(Number(row.from)) ? Number(row.from) : null,
      to: Number.isFinite(Number(row.to)) ? Number(row.to) : null,
      at_r: Number.isFinite(Number(row.at_r ?? row.r)) ? Number(row.at_r ?? row.r) : null,
      reason: row.reason || null
    }));
}

function placementFor(state, trade, level) {
  const rows = Array.isArray(state?.placements) ? state.placements : [];
  const openedMs = Date.parse(trade?.opened?.time_utc || "");
  const matching = rows
    .filter(row => row && row.placed === true && row.symbol === trade.symbol)
    .filter(row => level === null || Math.abs(Number(row.level ?? row.entry) - level) < 1e-6)
    .filter(row => Number.isFinite(Date.parse(row.placed_at_utc || "")) && Date.parse(row.placed_at_utc) <= openedMs)
    .sort((a, b) => Date.parse(b.placed_at_utc) - Date.parse(a.placed_at_utc));
  return matching.length ? matching[0] : null;
}


// One trade as the page states it. Everything here is read or measured; nothing is inferred silently, and every
// field the artifacts cannot answer is null with the reason stated beside it in the page.
function buildCase({ trade, instrument, levelsDoc, lanesDoc, laneId, state, feedPath, levelsPath }) {
  const point = Number(instrument?.point);
  const digits = Number.isFinite(Number(instrument?.digits)) ? Number(instrument.digits) : 2;
  const side = trade.side === "sell" || String(trade.side).toLowerCase() === "short" ? "short" : "long";
  const fillMs = Date.parse(trade?.opened?.time_utc || "");
  const exitMs = Date.parse(trade?.closed?.time_utc || "");
  const line = nearestMarkedLine(levelsDoc, trade.symbol, trade.price_open, point);
  const bars = Array.isArray(instrument?.m5?.bars) ? instrument.m5.bars : [];
  // Only closes that had finished before the fill, which is the reading the lane's gate makes at the moment the
  // account filled: a candle still forming at the fill is not evidence about the fill.
  const usable = bars.filter(row => {
    const at = Date.parse(row?.time_utc || "");
    return Number.isFinite(at) && at + BAR_MS <= fillMs;
  });
  const sequence = line.level === null
    ? { crossed: false, reason: line.reason, bar: null, close: null, deviation: null, session: null, beyond_points: null }
    : strategy.reclaimSequence({
        side,
        level: line.level,
        bars: usable,
        sinceMs: strategy.sessionStartMs(fillMs),
        point,
        minBreakPoints: 1,
        nowMs: fillMs,
        symbol: trade.symbol
      });
  const window = windowBars(bars, { fillMs, exitMs });
  const exit = exitEnding(trade, point);
  const moves = stopMovesFor(state, trade);
  const placement = placementFor(state, trade, line.level);
  const lane = laneRecord(lanesDoc, laneId);
  const risk = Number.isFinite(Number(trade.price_open)) && Number.isFinite(Number(trade.stop_loss))
    ? Math.abs(Number(trade.price_open) - Number(trade.stop_loss))
    : null;
  const net = Number(trade.net_profit);
  return {
    lane: {
      id: laneId,
      label: lane.label || null,
      grid: lane?.strategy?.grid ? `${lane.strategy.grid} grid` : null,
      account: [lane.account_login_masked, lane.account_server].filter(Boolean).join(" / ") || null,
      magic: Number(trade.magic)
    },
    trade: {
      ticket: Number(trade.position_id),
      symbol: trade.symbol,
      side,
      digits,
      point: Number.isFinite(point) ? point : null,
      volume: Number(trade.volume),
      comment: trade.comment || null,
      entry_price: Number(trade.price_open),
      initial_stop: Number(trade.stop_loss),
      target: Number(trade.take_profit),
      exit_price: Number(trade.price_close),
      opened_utc: trade?.opened?.time_utc || null,
      closed_utc: trade?.closed?.time_utc || null,
      duration_seconds: Number(trade.duration_seconds),
      profit: Number(trade.profit),
      commission: Number(trade.commission),
      swap: Number(trade.swap),
      net_profit: Number.isFinite(net) ? net : null,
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
      complete: sequence.crossed === true,
      verdict: sequence.crossed === true ? "valid" : line.level === null ? "unstated" : "invalid",
      reason: sequence.reason || null,
      session: sequence.session || null,
      held: sequence.deviation?.bar || null,
      excursion: sequence.deviation?.excursion || null,
      excursion_points: sequence.deviation?.excursion_points ?? null,
      reclaim: sequence.bar || null,
      reclaim_beyond_points: sequence.beyond_points ?? null,
      missing: sequence.deviation?.missing ?? null
    },
    placement: placement
      ? {
          placed_at_utc: placement.placed_at_utc,
          ticket: placement.order_ticket ?? null,
          // The fact the review turns on: the limit existed before the sequence it was supposed to wait for did.
          before_sequence: sequence.bar?.time_utc
            ? Date.parse(placement.placed_at_utc) < Date.parse(sequence.bar.time_utc) + BAR_MS
            : null
        }
      : null,
    moves,
    exit: {
      ending: exit.ending,
      basis: exit.basis,
      label: exit.ending === "stop" ? "stopped out" : exit.ending === "target" ? "target taken" : exit.ending === "other" ? "closed away from both" : "no ending readable"
    },
    window: {
      from: window.rows.length ? window.rows[0].time_utc : null,
      to: window.rows.length ? window.rows[window.rows.length - 1].time_utc : null,
      bars: window.rows.length,
      fill_index: window.fillIndex,
      exit_index: window.exitIndex
    },
    bars: window.rows,
    sources: { feed: path.basename(feedPath), levels: path.basename(levelsPath) }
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
  const indexOfInstant = ms => bars.findIndex(bar => Date.parse(bar.time_utc) <= ms && Date.parse(bar.time_utc) + BAR_MS > ms);
  const fillIndex = indexOfInstant(fillMs);
  const exitIndex = indexOfInstant(exitMs);
  if (fillIndex !== -1 && exitIndex !== -1 && exitIndex >= fillIndex) {
    const x1 = scaleX(fillIndex) - barWidth / 2;
    const x2 = scaleX(exitIndex) + barWidth / 2;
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
  if (exitIndex !== -1) {
    const x = scaleX(exitIndex);
    const y = scaleY(trade.exit_price);
    const labelX = Math.min(pane.right - 52, Math.max(pane.left + 40, x));
    parts.push(`<path d="M ${x.toFixed(1)} ${(y + 13).toFixed(1)} l 6 -10 l -12 0 z" fill="${INK.mid}"/>`);
    parts.push(`<text x="${labelX.toFixed(1)}" y="${(y + 26).toFixed(1)}" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="11" fill="${INK.mid}">${esc(`exit ${hhmm(trade.closed_utc)}`)}</text>`);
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

function verdictBadge(sequence, level) {
  const inferred = level && level.provisional ? " · LINE INFERRED" : "";
  if (sequence.verdict === "valid") return { label: `SEQUENCE COMPLETE${inferred}`, tone: "green" };
  if (sequence.verdict === "invalid") return { label: `SEQUENCE INCOMPLETE${inferred}`, tone: inferred ? "gold" : "red" };
  return { label: "NOT ASSESSED", tone: "gold" };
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
    return `Held at ${at(sequence.held)}, left at ${at(sequence.excursion)} by ${sequence.excursion_points ?? "—"} grid points, and reclaimed at ${at(sequence.reclaim)} by ${sequence.reclaim_beyond_points ?? "—"} points back across the line - all three inside the ${sequence.session || "session"} session, and all three finished before the fill.`;
  }
  if (sequence.missing === "excursion") {
    return `The level was never left: no close in this session finished a point beyond ${fmt(level.price, digits)} before the newest close came back to it, so the sequence has no second leg and the fill had nothing behind it.`;
  }
  if (sequence.missing === "held") {
    return `The level was never held first: price only ever approached ${fmt(level.price, digits)} from the far side, so the move that left it was the first crossing rather than a reclaim.`;
  }
  return `The sequence had not finished when the account filled: the newest completed close before the fill, at ${at(sequence.reclaim)}, had not closed back across ${fmt(level.price, digits)} by a point, so the reclaim leg is missing.`;
}

// What the page says about the entry: the line, the three legs the owner's rule reads, and - the fact the 2026-11-30
// review turned on - whether the limit that filled was resting before the sequence it was supposed to wait for.
function entryBlock(caseDoc) {
  const { level, sequence, trade, placement } = caseDoc;
  const digits = trade.digits ?? 2;
  const held = sequence.held;
  const excursion = sequence.excursion;
  const reclaim = sequence.reclaim;
  const rows = [
    legRow("1", "held the level", held, held ? `${Number(held.close) > Number(level.price) ? "+" : "\u2212"}${fmt(Math.abs(Number(held.close) - Number(level.price)), digits)}` : "no close", Boolean(held), digits),
    legRow("2", "left the level", excursion, excursion ? `${sequence.excursion_points === null ? "beyond" : `${sequence.excursion_points} pts`}` : "no close", Boolean(excursion), digits),
    legRow("3", "reclaimed the level", reclaim, reclaim ? `${sequence.reclaim_beyond_points === null ? "across" : `${sequence.reclaim_beyond_points} pts`}` : "no close", Boolean(reclaim) && sequence.complete, digits)
  ].join("");
  const placementLine = placement
    ? `The limit this trade filled was placed at ${stamp(placement.placed_at_utc)}${placement.before_sequence === null ? "" : placement.before_sequence ? ", before the reclaim close had completed" : ", after the reclaim close completed"}.`
    : "The trader's state file was not supplied, so the instant the limit was placed is not stated here.";
  return `<section class="block">
    <h2>Entry reason</h2>
    <p class="line">Level <b>${level.price === null ? "not stated" : fmt(level.price, digits)}</b>${
      level.price === null ? ` — ${esc(level.reason || "")}` : ` · the nearest marked L2L to the fill, ${fmt(level.distance, digits)} away${level.provisional ? `, with another mark only ${fmt(level.next_gap, digits)} away, so the fill cannot be tied to one line and this reading is provisional` : `, the next mark ${fmt(level.next_gap, digits)} away`}`
    }</p>
    <table class="legs"><thead><tr><th></th><th>leg</th><th>close</th><th>price</th><th>beyond</th><th></th></tr></thead><tbody>${rows}</tbody></table>
    <p class="rule">${esc(sequenceSentence(caseDoc))}</p>
    <p class="muted">${esc(placementLine)}</p>
  </section>`;
}

function stopsBlock(caseDoc) {
  const { moves, trade } = caseDoc;
  const digits = trade.digits ?? 2;
  if (!moves.length) {
    return `<section class="block">
      <h2>Stop movements</h2>
      <p class="muted">No stop-move row was delivered for this ticket, so the stop the entry was placed with, <b>${fmt(trade.initial_stop, digits)}</b>, is the only stop this review can state. The exit price does not prove a trail: a moved stop is a row in the lane's own log, and that log was not among the files this page was built from.</p>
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
  const { exit, trade } = caseDoc;
  const digits = trade.digits ?? 2;
  return `<section class="block">
    <h2>Exit reason</h2>
    <p class="line"><b>${esc(exit.label)}</b> at <b>${fmt(trade.exit_price, digits)}</b> — ${esc(exit.basis)}.</p>
    <p class="muted">Open ${esc(stamp(trade.opened_utc))} to ${esc(stamp(trade.closed_utc))}, ${esc(durationText(trade.duration_seconds))}. The stop on the account's record is ${fmt(trade.initial_stop, digits)}, the take-profit ${fmt(trade.target, digits)}.</p>
  </section>`;
}

function resultBlock(caseDoc) {
  const { trade } = caseDoc;
  const digits = trade.digits ?? 2;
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
  .body { display: flex; gap: 16px; margin-top: 10px; }
  .chart { width: 700px; flex: 0 0 700px; }
  .facts { flex: 1 1 auto; width: 344px; max-width: 344px; overflow: hidden; }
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
`;

function pageHtml(caseDoc, { index, total, day, generatedAt }) {
  const { trade, lane, sequence } = caseDoc;
  const badge = verdictBadge(sequence, caseDoc.level);
  const title = `${trade.symbol} ${trade.side}, ${day} · ${hhmm(trade.opened_utc)}Z`;
  return `<section class="page">
    <header class="top">
      <div>
        <div class="kicker">Trade review · ${esc(caseDoc.exit.label)} · ticket ${trade.ticket}</div>
        <h1>${esc(title)}</h1>
        <div class="sub">${esc([lane.label, lane.grid, lane.account, `ticket ${trade.ticket}`, `${trade.volume} lot`, `magic ${lane.magic}`].filter(Boolean).join(" · "))}</div>
      </div>
      <div class="badge ${badge.tone}">${esc(badge.label)}</div>
    </header>
    <div class="body">
      <div class="chart">${chartSvg(caseDoc)}</div>
      <div class="facts">
        ${entryBlock(caseDoc)}
        ${stopsBlock(caseDoc)}
        ${exitBlock(caseDoc)}
        ${resultBlock(caseDoc)}
      </div>
    </div>
    <footer>
      <span>${esc(`${caseDoc.sources.feed} · ${caseDoc.sources.levels} · generated ${stamp(generatedAt)}`)}</span>
      <span>${esc(`page ${index} of ${total} · read-only: nothing was sent to the terminal`)}</span>
    </footer>
  </section>`;
}


// The first page: the day, the lane, what the account closed, and the one rule every page is judged by. It is also
// where the sources are named, so a reader can rebuild the document from the artifacts it came from.
function coverHtml(cases, { day, laneId, generatedAt, feedPath, levelsPath, statePath, sources, missedDays = [] }) {
  const trades = cases.map(entry => entry.trade);
  const net = trades.reduce((total, trade) => total + (Number.isFinite(Number(trade.net_profit)) ? Number(trade.net_profit) : 0), 0);
  const valid = cases.filter(entry => entry.sequence.verdict === "valid").length;
  const invalid = cases.filter(entry => entry.sequence.verdict === "invalid").length;
  const unstated = cases.filter(entry => entry.sequence.verdict === "unstated").length;
  const rows = cases.length
    ? cases.map((entry, index) => `<div class="summary-row">
        <span>${index + 1}. ${esc(`${entry.trade.symbol} ${entry.trade.side}`)} · ticket ${entry.trade.ticket} · ${esc(`${hhmm(entry.trade.opened_utc)} → ${hhmm(entry.trade.closed_utc)}Z`)} · ${esc(entry.exit.label)}</span>
        <span><b style="color:${Number(entry.trade.net_profit) < 0 ? INK.red : INK.green}">${esc(money(entry.trade.net_profit))}</b> · ${esc(`${entry.sequence.verdict}${entry.level.provisional ? " (line inferred)" : ""}`)}</span>
      </div>`).join("")
    : `<p class="muted">The account's own record carries no closed trade of this lane's on this day.</p>`;
  return `<section class="page">
    <header class="top">
      <div>
        <div class="kicker">Daily trade review · ${esc(laneId)} · ${esc(day)}</div>
        <h1>${esc(`What the lane closed on ${day}`)}</h1>
        <div class="sub">${esc(`${trades.length} trade${trades.length === 1 ? "" : "s"} · net ${money(net)} · ${valid} sequence${valid === 1 ? "" : "s"} complete · ${invalid} incomplete${unstated ? ` · ${unstated} not assessed` : ""}`)}</div>
      </div>
      <div class="badge ${invalid ? "red" : valid ? "green" : "gold"}">${esc(invalid ? `${invalid} INVALID` : valid ? "ALL COMPLETE" : "NOTHING TO ASSESS")}</div>
    </header>
    <div class="body" style="display:block">
      <div class="cover-note">
        <p><b>The rule each page is judged by.</b> The full M5 leave-and-reclaim sequence must be complete before entry:
        the level held by a close on the trade's side, left by a close at least one grid point beyond it, and reclaimed
        by a later close back across it - all three inside one trading session. The dip does not have to begin after the
        previous exit. Every page reads that sequence at the instant the account filled, with the same function the
        lane's own gate calls.</p>
        <p><b>What this is not.</b> The pages are built from the published snapshot: the account's own closed trades, the
        M5 candles beside them and the marked ladder. Nothing here proves a trade was live, causal or an edge, and
        nothing here reads the terminal, places an order or asks the broker anything.</p>
        ${missedDays.length ? `<p><b>Not delivered.</b> No review left the host for ${esc(missedDays.join(", "))}: the run at 21:00 London did not happen and the same evening's catch-up did not reach the mailbox either. ${missedDays.length === 1 ? "That day has" : "Those days have"} no emailed review, and this line is the record of it rather than a claim that nothing happened on ${missedDays.length === 1 ? "it" : "them"}.</p>` : ""}
        <div class="cover-facts">
          <div>Feed: ${esc(path.basename(feedPath))}</div>
          <div>Ladder: ${esc(path.basename(levelsPath))}</div>
          <div>Trader state: ${esc(statePath ? path.basename(statePath) : "not supplied - placements and stop moves are not stated")}</div>
          <div>Snapshot written: ${esc(sources.generated_at_utc ? stamp(sources.generated_at_utc) : "not stated")}</div>
          <div>Document generated: ${esc(stamp(generatedAt))}</div>
        </div>
      </div>
      <div style="margin-top:14px">
        <h2>Trades closed on the day</h2>
        ${rows}
      </div>
    </div>
    <footer>
      <span>${esc("scripts/build-trade-review-pdf.js · read-only")}</span>
      <span>${esc(`page 1 of ${cases.length + 1}`)}</span>
    </footer>
  </section>`;
}

function documentHtml(cases, meta) {
  const pages = [coverHtml(cases, meta)].concat(cases.map((entry, index) => pageHtml(entry, { index: index + 2, total: cases.length + 1, day: meta.day, generatedAt: meta.generatedAt })));
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"/><title>${esc(`Trade review ${meta.day}`)}</title><style>${PAGE_CSS}</style></head><body>${pages.join("")}</body></html>`;
}

// A page's facts column is the only block whose height cannot be known before it is laid out: a trade with three stop
// moves and a long exit sentence is taller than the page, and `overflow: hidden` on the column would then print the
// bottom of it - the result line - nowhere at all. Measured on 2026-12-01: page 4 of that day's review put its Result
// block 117 px below the page edge. So the column is shrunk until it fits, by `zoom` (Chromium scales layout with it),
// down to 0.72 and no further: below that the type stops being readable, and an honest overflow is reported instead.
async function fitFactsColumns(page) {
  return page.evaluate(() => {
    const problems = [];
    for (const [index, facts] of [...document.querySelectorAll(".facts")].entries()) {
      const sheet = facts.closest(".page");
      if (!sheet) continue;
      const limit = sheet.getBoundingClientRect().bottom - 34; // clear of the footer rule
      let scale = 1;
      while (facts.getBoundingClientRect().bottom > limit && scale > 0.86) {
        scale = Math.max(0.86, Number((scale - 0.04).toFixed(2)));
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

function emailText(cases, { day, laneId, pdfName, snapshot }) {
  const invalid = cases.filter(entry => entry.sequence.verdict === "invalid");
  const lines = [
    `Daily trade review for ${day}, lane ${laneId}.`,
    "",
    cases.length
      ? `${cases.length} trade${cases.length === 1 ? "" : "s"} closed on the day.`
      : "The account closed nothing on this day.",
    ...cases.map(entry => `  - ${entry.trade.symbol} ${entry.trade.side} ticket ${entry.trade.ticket}: ${money(entry.trade.net_profit)} net, ${entry.exit.label}, sequence ${entry.sequence.verdict}.`),
    "",
    invalid.length
      ? `Sequence incomplete on ${invalid.length} trade${invalid.length === 1 ? "" : "s"}: ${invalid.map(entry => `ticket ${entry.trade.ticket}`).join(", ")}. The page states which leg is missing.`
      : "Every entry's three legs were complete before its fill.",
    "",
    `The attached PDF is built from the published snapshot${snapshot ? ` written ${stamp(snapshot)}` : ""}: the account's own closed trades, the M5 candles beside them and the marked ladder. It is a reading of the record, not proof of a live trade, a causal fill or an edge.`,
    "",
    `Attachment: ${pdfName}`
  ];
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

async function deliver({ options, cases, pdfPath, day, snapshot, log }) {
  const pdfName = path.basename(pdfPath);
  const subject = `Trade review ${day}: ${cases.length} closed, ${cases.filter(entry => entry.sequence.verdict === "invalid").length} invalid`;
  const text = emailText(cases, { day, laneId: options.lane, pdfName, snapshot });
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
  const day = options.date || yesterdayInReviewZone(nowMs);
  const generatedAt = new Date(nowMs).toISOString();
  let feed;
  let levelsDoc;
  let lanesDoc;
  let state = null;
  try {
    feed = readJson(options.feed, "the lane snapshot");
    levelsDoc = readJson(options.levels, "the marked ladder");
    lanesDoc = fs.existsSync(options.lanes) ? readJson(options.lanes, "the lanes file") : null;
    if (options.state) state = readJson(options.state, "the trader state");
  } catch (error) {
    console.error(`nothing was built: ${error.message}`);
    return 1;
  }
  const trades = selectTrades(feed, { day, magic: options.magic });
  const cases = trades.map(trade => {
    const instrument = instrumentFor(feed, trade.symbol);
    if (!instrument) return null;
    return buildCase({ trade, instrument, levelsDoc, lanesDoc, laneId: options.lane, state, feedPath: options.feed, levelsPath: options.levels });
  }).filter(Boolean);
  const skipped = trades.length - cases.length;
  const html = documentHtml(cases, {
    day,
    laneId: options.lane,
    generatedAt,
    feedPath: options.feed,
    levelsPath: options.levels,
    statePath: options.state,
    missedDays: options.missedDays,
    sources: { generated_at_utc: feed?.generated_at_utc || null }
  });
  fs.mkdirSync(options.out, { recursive: true });
  const base = path.join(options.out, `trade-review-${day}`);
  fs.writeFileSync(`${base}.html`, html, "utf8");
  fs.writeFileSync(`${base}.json`, `${JSON.stringify({ schema_version: "trade-review-cases-v1", generated_at_utc: generatedAt, day, lane: options.lane, magic: options.magic, sources: { feed: relative(options.feed), levels: relative(options.levels), state: options.state ? relative(options.state) : null }, cases }, null, 2)}\n`, "utf8");
  let pdfPath;
  try {
    pdfPath = await render(html, `${base}.pdf`, { htmlPath: `${base}.html`, log });
  } catch (error) {
    console.error(`the review was written as HTML and JSON but the PDF could not be printed: ${error.message}`);
    return 1;
  }
  log(`${relative(pdfPath)} · ${cases.length} trade${cases.length === 1 ? "" : "s"} on ${day}${skipped ? `, ${skipped} skipped for want of an instrument` : ""}`);
  cases.forEach(entry => log(`  ${entry.trade.symbol} ${entry.trade.side} ${entry.trade.ticket}: ${money(entry.trade.net_profit)} net, ${entry.exit.label}, sequence ${entry.sequence.verdict}`));
  if (!options.send) return 0;
  let delivered;
  try {
    delivered = await deliver({ options, cases, pdfPath, day, snapshot: feed?.generated_at_utc || null, log });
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
  yesterdayInReviewZone,
  selectTrades,
  nearestMarkedLine,
  exitEnding,
  sequenceSentence,
  stopMovesFor,
  placementFor,
  windowBars,
  buildCase,
  chartSvg,
  pageHtml,
  coverHtml,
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

