"use strict";

/**
 * The documented L2L reclaim executed on a genuine two-sided tape (research only).
 *
 * `l2l_reclaim.js` is the rule: three legs read on closed M5 candles, a limit at the reclaimed line placed after
 * the arming close, the next ladder line as the target and the stop at the target distance divided by the rule's
 * multiple (five for the full grid, three for the half grid). That module walks one price series. The owner's
 * decision D3 of 2026-12-27 is that executions are read from genuine bid/ask data, so this module keeps the rule
 * exactly as `l2l_reclaim.js` states it and changes only the series the fill and the exit are read from:
 *
 *   - the three legs are read on the **bid** closes - the broker's own quote side, the series a broker chart shows
 *     and the one `l2l_reclaim.reclaimsAtLine` already reads;
 *   - a long limit buy at the line fills when the ask trades down to the line (`ask.low <= line`), and exits at the
 *     bid: the stop when `bid.low <= stop` (a gap through the stop exits at `bid.open`), the target when
 *     `bid.high >= target`;
 *   - a short limit sell at the line fills when the bid trades up to the line (`bid.high >= line`), and exits at
 *     the ask: the stop when `ask.high >= stop` (a gap exits at `ask.open`), the target when `ask.low <= target`;
 *   - the order `l2l_reclaim.walkEvent` fixes is unchanged: the limit exists only after the arming close, a target
 *     touched before the fill cancels the entry, the stop is taken first on a candle that touches both, a gap
 *     through the stop exits at the open, and a position still open at the endpoint is marked at the last
 *     exportable price inside the session (the bid close for a long, the ask close for a short);
 *   - the fill is taken at the line itself even when the tape gapped through it, which is worse than the price the
 *     open offered, so the convention is conservative rather than favourable;
 *   - the spread sits inside the two sides, so no second spread or commission is subtracted and `r_net` equals
 *     `r_gross`; a caller that wants a further cost applies it to these R values and says so.
 *
 * With bid equal to ask this module reproduces `l2l_reclaim.simulateReclaims` path for path; the acceptance test
 * asserts exactly that. Nothing here reads the network, a broker or a production path, and nothing places an order.
 */

const reclaim = require("./l2l_reclaim");

const VERSION = "l2l-reclaim-bid-ask-v1";
const PRICE_TOLERANCE = reclaim.PRICE_TOLERANCE;

const EXECUTION_BASIS = Object.freeze({
  legs: "closed M5 candles, bid closes: held, then left, then reclaimed, at least one grid point past the line",
  long: "limit buy at the line fills when ask.low <= line; exit at the bid (stop on bid.low <= stop, gap at bid.open; target on bid.high >= target)",
  short: "limit sell at the line fills when bid.high >= line; exit at the ask (stop on ask.high >= stop, gap at ask.open; target on ask.low <= target)",
  fill_price: "the line itself, even when the tape gapped through it: the open's better price is not taken",
  same_candle: "the stop is taken first when one candle touches both the stop and the target (the conservative resolution l2l_reclaim.walkEvent uses)",
  cancel: "a target touched before the limit fills cancels the entry",
  session_end: "a filled path still open at the endpoint is marked at the last price inside the session: bid close for a long, ask close for a short",
  costs: "the spread is inside the two sides; no further spread or commission is subtracted, so r_net equals r_gross",
  levels: "marked lines are data; the backtest never invents, snaps or interpolates one"
});

function finite(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function roundPrice(value, decimals = 6) {
  if (!finite(value)) return null;
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/** A tape bar's side as the candle shape `l2l_reclaim` reads: `{time_utc, open, high, low, close}`. */
function candleOf(timeUtc, side, index) {
  for (const field of ["open", "high", "low", "close"]) {
    if (!finite(side && side[field])) throw new Error(`bar ${index} (${timeUtc}) has no finite ${field} on its quote side`);
  }
  if (side.high < side.low) throw new Error(`bar ${index} (${timeUtc}) has a high below its low`);
  return { time_utc: timeUtc, open: side.open, high: side.high, low: side.low, close: side.close };
}

/**
 * Split a two-sided tape into its bid and ask candle series.
 *
 * @param {Array<object>} tape bars carrying `time_utc` and both a `bid` and an `ask` OHLC block.
 * @returns {{bid: Array<object>, ask: Array<object>}}
 */
function seriesFromTape(tape) {
  if (!Array.isArray(tape) || tape.length === 0) throw new Error("a two-sided tape needs at least one bar");
  const bid = [];
  const ask = [];
  for (const [index, bar] of tape.entries()) {
    if (!bar || typeof bar.time_utc !== "string" || !bar.time_utc) {
      throw new Error(`bar ${index} carries no time_utc, so its arming and fill instants are unknown`);
    }
    bid.push(candleOf(bar.time_utc, bar.bid, index));
    ask.push(candleOf(bar.time_utc, bar.ask, index));
  }
  return { bid, ask };
}

/**
 * Bound both series to one 05:00-to-05:00 session with `l2l_reclaim.sessionTape`, keeping the drop counts.
 *
 * The bid series is cut by the rule's own function so the window is the one every published reclaim already uses;
 * the ask series is then kept bar for bar on the same stamps, so a bar can never be read on one side and dropped
 * on the other.
 */
function boundSeries({ bid, ask, session }) {
  const bounded = reclaim.sessionTape({ candles: bid, session });
  const askByStamp = new Map();
  for (const candle of ask) askByStamp.set(candle.time_utc, candle);
  const askKept = bounded.candles.map((candle, index) => {
    const match = askByStamp.get(candle.time_utc);
    if (!match) throw new Error(`bar ${candle.time_utc} has a bid side but no ask side (kept bar ${index})`);
    return match;
  });
  return {
    bid: bounded.candles,
    ask: askKept,
    dropped_before_cutoff: bounded.dropped_before_cutoff,
    dropped_at_or_after_endpoint: bounded.dropped_at_or_after_endpoint,
    window_hours: bounded.window_hours
  };
}

/** The side a position enters on (ask for a long, bid for a short) and leaves on (the other). */
function entrySideOf(side, bidBar, askBar) {
  return side === "long" ? askBar : bidBar;
}

function exitSideOf(side, bidBar, askBar) {
  return side === "long" ? bidBar : askBar;
}


/**
 * Walk one armed event's limit and exit on the two sides of the book.
 *
 * @param {object} input
 * @param {Array<object>} input.bid the bid candles inside the session
 * @param {Array<object>} input.ask the ask candles inside the session, bar for bar
 * @param {object} input.event a `l2l_reclaim.reclaimsAtLine` event
 * @param {object} input.geometry the `l2l_reclaim.geometryFor` result: `{target, reward, risk, stop}`
 * @param {number} input.rMultiple the rule's multiple
 */
function walkBidAskEvent({ bid, ask, event, geometry, rMultiple }) {
  const entry = event.line;
  const side = event.side;
  const target = geometry.target;
  const stop = geometry.stop;
  const risk = Math.abs(entry - stop);
  let fillIndex = null;
  let cancelled = null;
  for (let index = event.armed_index + 1; index < bid.length; index += 1) {
    const entrySide = entrySideOf(side, bid[index], ask[index]);
    const exitSide = exitSideOf(side, bid[index], ask[index]);
    const filled = side === "long" ? entrySide.low <= entry + PRICE_TOLERANCE : entrySide.high >= entry - PRICE_TOLERANCE;
    if (filled) {
      fillIndex = index;
      break;
    }
    const targetTouched =
      side === "long" ? exitSide.high >= target - PRICE_TOLERANCE : exitSide.low <= target + PRICE_TOLERANCE;
    if (targetTouched) {
      cancelled = { reason: "target_touched_before_fill", at_utc: bid[index].time_utc, index };
      break;
    }
  }
  const base = {
    rule: null,
    direction: side,
    entry,
    stop,
    target,
    risk: roundPrice(risk),
    reward: roundPrice(Math.abs(target - entry)),
    r_multiple: rMultiple,
    armed_at_utc: event.armed_at_utc,
    armed_index: event.armed_index,
    reclaim: {
      line: event.line,
      held_at_utc: event.held_at_utc,
      left_at_utc: event.left_at_utc,
      reclaimed_at_utc: event.armed_at_utc
    },
    execution_basis: "bid/ask"
  };
  if (fillIndex === null) {
    return Object.assign(base, {
      outcome: "no_fill",
      filled: false,
      exit: null,
      exit_index: null,
      fill_index: null,
      fill_at_utc: null,
      candles_held: 0,
      r_gross: null,
      r_net: null,
      first_event: cancelled ? "cancelled_target_touched_before_fill" : "never_filled",
      cancelled
    });
  }
  const fillAt = bid[fillIndex].time_utc;
  for (let index = fillIndex; index < bid.length; index += 1) {
    const exitSide = exitSideOf(side, bid[index], ask[index]);
    const stopHit = side === "long" ? exitSide.low <= stop + PRICE_TOLERANCE : exitSide.high >= stop - PRICE_TOLERANCE;
    const targetHit = side === "long" ? exitSide.high >= target - PRICE_TOLERANCE : exitSide.low <= target + PRICE_TOLERANCE;
    if (stopHit) {
      const gapped = side === "long" ? exitSide.open < stop : exitSide.open > stop;
      const exit = gapped ? exitSide.open : stop;
      const rGross = side === "long" ? (exit - entry) / risk : (entry - exit) / risk;
      return Object.assign(base, {
        outcome: "stop",
        filled: true,
        exit: roundPrice(exit),
        exit_index: index,
        exit_at_utc: bid[index].time_utc,
        fill_index: fillIndex,
        fill_at_utc: fillAt,
        candles_held: index - fillIndex + 1,
        r_gross: Number(rGross.toFixed(10)),
        r_net: Number(rGross.toFixed(10)),
        first_event: targetHit ? "stop_and_target_same_candle" : "stop",
        conservative: targetHit,
        cancelled: null
      });
    }
    if (targetHit) {
      return Object.assign(base, {
        outcome: "target",
        filled: true,
        exit: roundPrice(target),
        exit_index: index,
        exit_at_utc: bid[index].time_utc,
        fill_index: fillIndex,
        fill_at_utc: fillAt,
        candles_held: index - fillIndex + 1,
        r_gross: Number(rMultiple.toFixed(10)),
        r_net: Number(rMultiple.toFixed(10)),
        first_event: "target",
        cancelled: null
      });
    }
  }
  const lastExit = exitSideOf(side, bid[bid.length - 1], ask[ask.length - 1]);
  const rGross = side === "long" ? (lastExit.close - entry) / risk : (entry - lastExit.close) / risk;
  return Object.assign(base, {
    outcome: "open",
    filled: true,
    exit: roundPrice(lastExit.close),
    exit_index: bid.length - 1,
    exit_at_utc: bid[bid.length - 1].time_utc,
    fill_index: fillIndex,
    fill_at_utc: fillAt,
    candles_held: bid.length - fillIndex,
    r_gross: Number(rGross.toFixed(10)),
    r_net: Number(rGross.toFixed(10)),
    first_event: "still_open",
    closed_at_session_end: true,
    cancelled: null
  });
}


/**
 * Every documented setup a morning states on a two-sided tape, and the path each one took.
 *
 * The arguments are `l2l_reclaim.simulateReclaims`' with the single `candles` series replaced by `tape`, the
 * two-sided bars the Phase 22 package delivers. The ladder, the three legs, the geometry, the arming modes, the
 * refusals and the summary are the rule module's own functions; only the fill and the exit read the two sides.
 *
 * @param {object} input
 * @param {object} input.session `{date, cutoff_at_utc, endpoint_at_utc}`
 * @param {Array<object>} input.tape bars carrying `time_utc`, `bid` and `ask` OHLC blocks
 * @param {Array<number>} input.levels the marked ladder (originals; midpoints are derived by the 3R rule)
 * @param {number} input.point the instrument's grid point
 * @param {string|object} [input.rule] a documented rule id or entry (`documented_reclaim_5r` by default)
 * @param {string} [input.arming] `per_line` (default) or `first_per_pair`
 * @param {Array<number>} [input.lines] the watched lines; default every line in the rule's ladder
 * @param {string} [input.direction] `both`, `long` or `short`
 */
function simulateReclaimsBidAsk({
  session,
  tape,
  levels,
  point,
  rule = "documented_reclaim_5r",
  arming = "per_line",
  lines = null,
  direction = "both"
} = {}) {
  const selected = typeof rule === "string" ? rule : rule && rule.id;
  const ruleEntry = reclaim.RULES[selected];
  if (!ruleEntry) throw new Error(`unknown documented rule ${JSON.stringify(selected)}`);
  if (!reclaim.ARMING_MODES.includes(arming)) {
    throw new Error(`unknown arming mode ${JSON.stringify(arming)}; expected ${reclaim.ARMING_MODES.join(" or ")}`);
  }
  if (!["both", "long", "short"].includes(direction)) {
    throw new Error(`direction must be both, long or short; received ${JSON.stringify(direction)}`);
  }
  if (!finite(point) || point <= 0) throw new Error("a documented reclaim needs a positive grid point");
  const sides = direction === "both" ? ["long", "short"] : [direction];
  const ladder = reclaim.ladderFor(ruleEntry, levels);
  const series = seriesFromTape(tape);
  const { bid, ask, ...bound } = boundSeries({ bid: series.bid, ask: series.ask, session });
  if (bid.length === 0) throw new Error("the session tape carries no closed candles inside the session");
  const watched = (Array.isArray(lines) && lines.length ? lines : ladder).map((line, index) => {
    if (!finite(line)) throw new Error(`watched line ${index} must be a finite number`);
    return line;
  });
  const refusals = [];
  for (const line of watched) {
    if (!ladder.some((level) => Math.abs(level - line) <= PRICE_TOLERANCE)) {
      refusals.push({
        code: "line_not_on_ladder",
        line,
        problem: `${line} is not one of this rule's ${ruleEntry.ladder} lines; the backtest never snaps a level onto the grid`
      });
    }
  }
  const onLadder = watched.filter((line) => ladder.some((level) => Math.abs(level - line) <= PRICE_TOLERANCE));
  const events = onLadder
    .flatMap((line) => reclaim.reclaimsAtLine({ candles: bid, line, point, sides }))
    .sort((a, b) => a.armed_index - b.armed_index || a.line - b.line || (a.side < b.side ? -1 : 1));
  const taken = arming === "first_per_pair" ? events.slice(0, 1) : events;
  const paths = [];
  for (const event of taken) {
    const geometry = reclaim.geometryFor({
      entry: event.line,
      side: event.side,
      ladder,
      rMultiple: ruleEntry.r_multiple,
      point
    });
    if (!geometry.ok) {
      refusals.push({
        code: geometry.code,
        line: event.line,
        side: event.side,
        armed_at_utc: event.armed_at_utc,
        problem: geometry.problem
      });
      continue;
    }
    const path = walkBidAskEvent({ bid, ask, event, geometry, rMultiple: ruleEntry.r_multiple });
    paths.push(
      Object.assign(path, {
        rule: ruleEntry.id,
        rule_version: ruleEntry.version,
        line: event.line,
        ladder: ruleEntry.ladder,
        ladder_prices: ladder.slice(),
        target_level: geometry.target
      })
    );
  }
  return {
    rule: {
      id: ruleEntry.id,
      version: ruleEntry.version,
      label: ruleEntry.label,
      ladder: ruleEntry.ladder,
      r_multiple: ruleEntry.r_multiple
    },
    execution_basis: EXECUTION_BASIS,
    arming,
    arming_modes: reclaim.ARMING_MODES.slice(),
    direction,
    sides,
    unresolved: reclaim.UNRESOLVED.one_active_setup_per_pair,
    point,
    ladder,
    watched,
    session: {
      date: session.date || null,
      cutoff_at_utc: new Date(Date.parse(session.cutoff_at_utc)).toISOString(),
      endpoint_at_utc: new Date(Date.parse(session.endpoint_at_utc)).toISOString(),
      window_hours: bound.window_hours
    },
    session_bound: {
      candles_in_session: bid.length,
      dropped_before_cutoff: bound.dropped_before_cutoff,
      dropped_at_or_after_endpoint: bound.dropped_at_or_after_endpoint,
      rule: "a bar at or after the following 05:00 London belongs to the next session and is never read"
    },
    events,
    taken: taken.length,
    paths,
    refusals,
    summary: reclaim.summarise(paths)
  };
}

function describeBasis() {
  return { version: VERSION, execution_basis: EXECUTION_BASIS };
}

module.exports = {
  VERSION,
  EXECUTION_BASIS,
  seriesFromTape,
  boundSeries,
  walkBidAskEvent,
  simulateReclaimsBidAsk,
  describeBasis
};
