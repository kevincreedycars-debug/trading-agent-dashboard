"use strict";

/**
 * The documented L2L reclaim rule, as a backtest rule (research only).
 *
 * This is *not* the frozen 5R/3R mechanics test in `l2l_simulation.js`. That module answers "given a declared entry,
 * stop and target multiple, did the path reach one first?" and its own header says its fill is a trade through the
 * level - a labelled simplification. The rule below is the one the owner actually stated, with its sequence:
 *
 *   1. a line is **held**: a closed M5 candle closes at least one point on the trade's own side of it;
 *   2. the line is **left**: a later closed candle closes at least one point beyond it on the far side (several such
 *      closes are one excursion);
 *   3. the line is **reclaimed**: a later closed candle closes back on the trade's own side, at least one point past.
 *      That close is the arming instant; the entry is a limit placed *after* it, never the breakout candle itself.
 *
 * The ticket is then the published geometry, not a risk multiple: the target is the next ladder line in the trade's
 * direction, the stop is the entry-to-target distance divided by the rule's multiple (five for the full grid, three
 * for the half grid), and a stop smaller than one grid point is refused rather than widened.
 *
 * What is established (and therefore implemented, not asked):
 *   - the three legs, by the owner's sentence (STRATEGY_LIVE.md §41; LIVE_L2L_BLIND_RULESET.md §4; the deviation
 *     audit §1-§2);
 *   - the limit at the line, the next line as target, and the stop at a fifth (or a third) of that distance
 *     (STRATEGY_LIVE.md §40, §43; LIVE_L2L_BLIND_RULESET.md §5);
 *   - the session boundary the legs must share: 05:00 to 05:00 London (TRADE_MODEL_SOP.md §4.8, recorded in the
 *     blind ruleset's §4 note);
 *   - a target touched before the limit fills cancels the entry (LIVE_L2L_BLIND_RULESET.md §7; STRATEGY_LIVE.md §49);
 *   - a wick, a close on the line, a first approach and a replayed bar establish nothing (the audit's table, §2).
 *
 * What is *not* established, and is therefore a parameter with the choice stated rather than assumed:
 *   - whether the backtest scores every line independently (a distribution over lines) or the single setup the live
 *     pair would have taken (one active setup per instrument). `ARMING_MODES` carries both; a fixture must declare
 *     one, and the acceptance test exercises both.
 *
 * Nothing here reads the network, a broker or a production path, and nothing here places an order.
 */

const PRICE_TOLERANCE = 1e-9;
const RULE_VERSION = "l2l-reclaim-backtest-v1";
const SOURCE_DOCUMENTS = Object.freeze([
  "docs/live-trading/STRATEGY_LIVE.md#10",
  "docs/live-trading/STRATEGY_LIVE.md#40",
  "docs/live-trading/STRATEGY_LIVE.md#41",
  "docs/live-trading/STRATEGY_LIVE.md#42",
  "docs/live-trading/STRATEGY_LIVE.md#43",
  "docs/live-trading/STRATEGY_LIVE.md#46",
  "docs/live-trading/STRATEGY_LIVE.md#49",
  "docs/live-trading/LIVE_L2L_BLIND_RULESET.md#4",
  "docs/live-trading/LIVE_L2L_BLIND_RULESET.md#5",
  "docs/live-trading/LIVE_L2L_BLIND_RULESET.md#7",
  "docs/live-trading/L2L_DEVIATION_AUDIT_20261113.md#1",
  "docs/live-trading/L2L_DEVIATION_AUDIT_20261113.md#2",
  "docs/live-trading/TRADE_MODEL_SOP.md#4.8"
]);

const ARMING_MODES = Object.freeze(["per_line", "first_per_pair"]);
const ESTABLISHED = Object.freeze({
  confirmation_timeframe: "M5",
  confirmation_basis: "closed candles only; a wick, an open, or a bar whose five minutes have not elapsed establishes nothing",
  legs: Object.freeze([
    "held: close at least one grid point on the trade's own side of the line",
    "left: close at least one grid point beyond the line on the far side; several such closes are one excursion",
    "reclaimed: a later close back on the trade's own side, at least one grid point past the line; this is the arming close"
  ]),
  entry: "a limit at the reclaimed line, placed after the arming close; the arming candle can never fill it",
  target: "the next ladder line in the trade's direction",
  stop: "entry minus/plus (target distance / multiple); five for the full grid, three for the half grid",
  cancel: "a target touched before the limit fills cancels the entry",
  session: "the three legs must share one 05:00-to-05:00 London session",
  levels: "marked lines are data; the backtest never invents, snaps or interpolates one"
});
const UNRESOLVED = Object.freeze({
  one_active_setup_per_pair:
    "whether the backtest scores every line independently (a distribution over lines) or only the single setup the " +
    "live pair would have taken (one active setup per instrument). Both are implemented as ARMING_MODES; the fixture " +
    "declares one, and no result may be published as the strategy's distribution until the owner chooses."
});

const RULES = Object.freeze({
  documented_reclaim_5r: Object.freeze({
    id: "documented_reclaim_5r",
    version: RULE_VERSION,
    label: "Documented L2L reclaim, full grid, target the next marked line, stop at reward/5",
    ladder: "original_levels",
    r_multiple: 5,
    frozen: "the sequence and the geometry are the owner's; the multiple is five for the full grid"
  }),
  documented_reclaim_3r: Object.freeze({
    id: "documented_reclaim_3r",
    version: RULE_VERSION,
    label: "Documented L2L reclaim, half grid, target the next half line, stop at reward/3",
    ladder: "levels_plus_midpoints",
    r_multiple: 3,
    frozen: "the same sequence and geometry with lane 2's half grid and third"
  })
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

function assertFinite(value, name) {
  if (!finite(value)) throw new Error(`${name} must be a finite number`);
  return value;
}

function ladderFor(rule, levels) {
  const selected = typeof rule === "string" ? RULES[rule] : rule;
  if (!selected || !RULES[selected.id]) throw new Error(`unknown documented rule ${JSON.stringify(rule && rule.id)}`);
  if (!Array.isArray(levels) || levels.length === 0) throw new Error("a ladder needs at least one level");
  const unique = Array.from(new Set(levels.map((level, index) => assertFinite(level, `level ${index}`)))).sort(
    (left, right) => left - right
  );
  if (selected.ladder !== "levels_plus_midpoints") return unique;
  const withMidpoints = unique.slice();
  for (let index = 0; index < unique.length - 1; index += 1) {
    withMidpoints.push((unique[index] + unique[index + 1]) / 2);
  }
  return Array.from(new Set(withMidpoints)).sort((left, right) => left - right);
}

/** The next line in the trade's direction, or null when the ladder ends there. */
function targetFor(ladder, entry, side) {
  if (side === "long") {
    const over = ladder.filter((level) => level > entry + PRICE_TOLERANCE);
    return over.length ? over[0] : null;
  }
  const under = ladder.filter((level) => level < entry - PRICE_TOLERANCE);
  return under.length ? under[under.length - 1] : null;
}

/**
 * The published geometry for one entry.
 *
 * @returns {{ok: true, target, reward, risk, stop}|{ok: false, code, problem}}
 */
function geometryFor({ entry, side, ladder, rMultiple, point }) {
  const target = targetFor(ladder, entry, side);
  if (target === null) {
    return {
      ok: false,
      code: "no_target",
      problem: `there is no ladder line past ${entry} in the ${side} direction, so the ticket has no target and no stop`
    };
  }
  const reward = side === "long" ? target - entry : entry - target;
  if (!(reward > 0)) {
    return { ok: false, code: "no_target", problem: `the target ${target} is not beyond the entry ${entry}` };
  }
  const risk = reward / rMultiple;
  if (!(risk >= point - PRICE_TOLERANCE)) {
    return {
      ok: false,
      code: "stop_under_point",
      problem:
        `the target ${roundPrice(target)} is ${roundPrice(reward)} away, so a one-${rMultiple === 5 ? "fifth" : "third"} ` +
        `stop is ${roundPrice(risk)}, under the instrument's ${point}-point grid; a stop the terminal cannot express is not a stop`
    };
  }
  const stop = side === "long" ? entry - risk : entry + risk;
  return { ok: true, target, reward, risk, stop: roundPrice(stop) };
}

function candleStamp(candle) {
  return candle && (candle.time_utc || candle.time || candle.t) ? String(candle.time_utc || candle.time || candle.t) : null;
}

function assertCandles(candles) {
  if (!Array.isArray(candles) || candles.length === 0) throw new Error("a tape needs at least one candle");
  for (const [index, candle] of candles.entries()) {
    if (!candle || typeof candle !== "object") throw new Error(`candle ${index} must be an object`);
    for (const field of ["open", "high", "low", "close"]) assertFinite(candle[field], `candle ${index} ${field}`);
    if (candle.high < candle.low) throw new Error(`candle ${index} high is below its low`);
    if (!candleStamp(candle)) throw new Error(`candle ${index} carries no time_utc, so its arming and fill instants are unknown`);
  }
  return candles;
}

/**
 * Every reclaim a line states on one tape, on each side.
 *
 * The three legs are read from closes only, in order, and the scan restarts after an arming close so a second
 * reclaim later in the session is a second event rather than an extension of the first.
 *
 * @returns {Array<{side, line, held_at_utc, left_at_utc, armed_at_utc, held_index, left_index, armed_index}>}
 */
function reclaimsAtLine({ candles, line, point, sides = ["long", "short"] }) {
  const events = [];
  for (const side of sides) {
    const heldSide = side === "long" ? 1 : -1;
    // close * heldSide > line means "at least one point on the trade's own side"
    let held = null;
    let left = null;
    for (let index = 0; index < candles.length; index += 1) {
      const close = candles[index].close;
      const signed = (close - line) * heldSide;
      const onOwnSide = signed >= point - PRICE_TOLERANCE;
      const onFarSide = signed <= -point + PRICE_TOLERANCE;
      const neutral = !onOwnSide && !onFarSide;
      if (held === null) {
        if (onOwnSide) held = index;
        continue;
      }
      if (left === null) {
        if (onFarSide) {
          left = index;
          continue;
        }
        if (neutral) continue;
        // Back on the trade's side without ever leaving: this close is the newest held leg, nothing else.
        held = index;
        continue;
      }
      if (onFarSide) {
        // Still the same excursion; several closes beyond the line are one departure.
        left = index;
        continue;
      }
      if (neutral) continue;
      events.push({
        side,
        line,
        held_index: held,
        left_index: left,
        armed_index: index,
        held_at_utc: candleStamp(candles[held]),
        left_at_utc: candleStamp(candles[left]),
        armed_at_utc: candleStamp(candles[index])
      });
      // A later reclaim at the same line and side starts from this close as the new held leg.
      held = index;
      left = null;
    }
  }
  return events.sort((a, b) => a.armed_index - b.armed_index || a.line - b.line || (a.side < b.side ? -1 : 1));
}

/**
 * Walk one armed event's limit and exit.
 *
 * The order is the rule's, stated rather than implied:
 *   - the limit exists only after the arming close, so the scan starts at `armed_index + 1`;
 *   - a target touched before the fill cancels the entry (the move the entry existed for has happened without it);
 *   - the stop is taken first on a candle that touches both (the conservative resolution the frozen rules already use);
 *   - a gap through the stop exits at the open, which is worse than the stop price.
 */
function walkEvent({ candles, event, geometry, rMultiple }) {
  const entry = event.line;
  const side = event.side;
  const target = geometry.target;
  const stop = geometry.stop;
  const risk = Math.abs(entry - stop);
  let fillIndex = null;
  let cancelled = null;
  for (let index = event.armed_index + 1; index < candles.length; index += 1) {
    const candle = candles[index];
    const filled = side === "long" ? candle.low <= entry + PRICE_TOLERANCE : candle.high >= entry - PRICE_TOLERANCE;
    if (filled) {
      fillIndex = index;
      break;
    }
    const targetTouched = side === "long" ? candle.high >= target - PRICE_TOLERANCE : candle.low <= target + PRICE_TOLERANCE;
    if (targetTouched) {
      cancelled = { reason: "target_touched_before_fill", at_utc: candleStamp(candle), index };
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
    }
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
  const fillAt = candleStamp(candles[fillIndex]);
  for (let index = fillIndex; index < candles.length; index += 1) {
    const candle = candles[index];
    const stopHit = side === "long" ? candle.low <= stop + PRICE_TOLERANCE : candle.high >= stop - PRICE_TOLERANCE;
    const targetHit = side === "long" ? candle.high >= target - PRICE_TOLERANCE : candle.low <= target + PRICE_TOLERANCE;
    if (stopHit) {
      const gapped = side === "long" ? candle.open < stop : candle.open > stop;
      const exit = gapped ? candle.open : stop;
      const rGross = side === "long" ? (exit - entry) / risk : (entry - exit) / risk;
      return Object.assign(base, {
        outcome: "stop",
        filled: true,
        exit: roundPrice(exit),
        exit_index: index,
        exit_at_utc: candleStamp(candle),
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
        exit_at_utc: candleStamp(candle),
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
  const last = candles[candles.length - 1];
  const rGross = side === "long" ? (last.close - entry) / risk : (entry - last.close) / risk;
  return Object.assign(base, {
    outcome: "open",
    filled: true,
    exit: roundPrice(last.close),
    exit_index: candles.length - 1,
    exit_at_utc: candleStamp(last),
    fill_index: fillIndex,
    fill_at_utc: fillAt,
    candles_held: candles.length - fillIndex,
    r_gross: Number(rGross.toFixed(10)),
    r_net: Number(rGross.toFixed(10)),
    first_event: "still_open",
    closed_at_session_end: true,
    cancelled: null
  });
}

/** Cut the tape to one 05:00-to-05:00 session, keeping the drop counts so the bound is provable. */
function sessionTape({ candles, session }) {
  const start = Date.parse(session && session.cutoff_at_utc);
  const end = Date.parse(session && session.endpoint_at_utc);
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    throw new Error("a session needs a parseable cutoff_at_utc and endpoint_at_utc");
  }
  if (!(end > start)) throw new Error("the session endpoint must be after its cutoff");
  const kept = [];
  let before = 0;
  let after = 0;
  for (const candle of assertCandles(candles)) {
    const stamp = Date.parse(candleStamp(candle));
    if (stamp < start) before += 1;
    else if (stamp >= end) after += 1;
    else kept.push(candle);
  }
  kept.sort((left, right) => Date.parse(candleStamp(left)) - Date.parse(candleStamp(right)));
  return {
    candles: kept,
    dropped_before_cutoff: before,
    dropped_at_or_after_endpoint: after,
    window_hours: (end - start) / 3600000
  };
}

/**
 * Every documented setup a morning states, and the path each one took.
 *
 * @param {object} input
 * @param {object} input.session `{date, cutoff_at_utc, endpoint_at_utc}`
 * @param {Array<object>} input.candles the broader tape; bars outside the session are dropped and counted
 * @param {Array<number>} input.levels the marked ladder (originals; midpoints are derived by the 3R rule)
 * @param {number} input.point the instrument's grid point
 * @param {string|object} input.rule a documented rule id or entry
 * @param {string} [input.arming] `per_line` (default) or `first_per_pair`
 * @param {Array<number>} [input.lines] the watched lines; default every line in the rule's ladder
 */
function simulateReclaims({
  session,
  candles,
  levels,
  point,
  rule = "documented_reclaim_5r",
  arming = "per_line",
  lines = null,
  direction = "both"
} = {}) {
  const selected = typeof rule === "string" ? RULES[rule] : rule;
  if (!selected || !RULES[selected.id]) throw new Error(`unknown documented rule ${JSON.stringify(rule && rule.id)}`);
  if (!ARMING_MODES.includes(arming)) {
    throw new Error(`unknown arming mode ${JSON.stringify(arming)}; expected ${ARMING_MODES.join(" or ")}`);
  }
  if (!["both", "long", "short"].includes(direction)) {
    throw new Error(`direction must be both, long or short; received ${JSON.stringify(direction)}`);
  }
  const sides = direction === "both" ? ["long", "short"] : [direction];
  if (!finite(point) || point <= 0) throw new Error("a documented reclaim needs a positive grid point");
  const ladder = ladderFor(selected, levels);
  const bounded = sessionTape({ candles, session });
  if (bounded.candles.length === 0) throw new Error("the session tape carries no closed candles inside the session");
  const watched = (Array.isArray(lines) && lines.length ? lines : ladder).map((line, index) =>
    assertFinite(line, `watched line ${index}`)
  );
  const refusals = [];
  for (const line of watched) {
    if (!ladder.some((level) => Math.abs(level - line) <= PRICE_TOLERANCE)) {
      refusals.push({
        code: "line_not_on_ladder",
        line,
        problem: `${line} is not one of this rule's ${selected.ladder} lines; the backtest never snaps a level onto the grid`
      });
    }
  }
  const onLadder = watched.filter((line) => ladder.some((level) => Math.abs(level - line) <= PRICE_TOLERANCE));
  const events = onLadder
    .flatMap((line) => reclaimsAtLine({ candles: bounded.candles, line, point, sides }))
    .sort((a, b) => a.armed_index - b.armed_index || a.line - b.line || (a.side < b.side ? -1 : 1));
  const taken = arming === "first_per_pair" ? events.slice(0, 1) : events;
  const paths = [];
  for (const event of taken) {
    const geometry = geometryFor({ entry: event.line, side: event.side, ladder, rMultiple: selected.r_multiple, point });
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
    const path = walkEvent({ candles: bounded.candles, event, geometry, rMultiple: selected.r_multiple });
    paths.push(
      Object.assign(path, {
        rule: selected.id,
        rule_version: selected.version,
        line: event.line,
        ladder: selected.ladder,
        ladder_prices: ladder.slice(),
        target_level: geometry.target
      })
    );
  }
  return {
    rule: {
      id: selected.id,
      version: selected.version,
      label: selected.label,
      ladder: selected.ladder,
      r_multiple: selected.r_multiple
    },
    arming,
    arming_modes: ARMING_MODES.slice(),
    direction,
    sides,
    unresolved: UNRESOLVED.one_active_setup_per_pair,
    point,
    ladder,
    watched,
    session: {
      date: session.date || null,
      cutoff_at_utc: new Date(Date.parse(session.cutoff_at_utc)).toISOString(),
      endpoint_at_utc: new Date(Date.parse(session.endpoint_at_utc)).toISOString(),
      window_hours: bounded.window_hours
    },
    session_bound: {
      candles_in_session: bounded.candles.length,
      dropped_before_cutoff: bounded.dropped_before_cutoff,
      dropped_at_or_after_endpoint: bounded.dropped_at_or_after_endpoint,
      rule: "a bar at or after the following 05:00 London belongs to the next session and is never read"
    },
    events,
    taken: taken.length,
    paths,
    refusals,
    summary: summarise(paths)
  };
}

function summarise(paths) {
  const counts = { target: 0, stop: 0, open: 0, no_fill: 0 };
  for (const path of paths) counts[path.outcome] = (counts[path.outcome] || 0) + 1;
  const resolved = counts.target + counts.stop;
  return {
    paths: paths.length,
    ...counts,
    resolved,
    hit_rate: resolved === 0 ? null : counts.target / resolved,
    note:
      "only filled paths that reached a target or a stop enter the hit rate; no_fill (including a target touched " +
      "before the limit filled) and open are reported beside it, never inside it"
  };
}

function describeRule() {
  return {
    version: RULE_VERSION,
    sources: SOURCE_DOCUMENTS.slice(),
    established: ESTABLISHED,
    unresolved: UNRESOLVED,
    arming_modes: ARMING_MODES.slice(),
    rules: Object.values(RULES).map((rule) => ({
      id: rule.id,
      label: rule.label,
      ladder: rule.ladder,
      r_multiple: rule.r_multiple
    }))
  };
}

module.exports = {
  RULE_VERSION,
  SOURCE_DOCUMENTS,
  ARMING_MODES,
  ESTABLISHED,
  UNRESOLVED,
  RULES,
  PRICE_TOLERANCE,
  ladderFor,
  targetFor,
  geometryFor,
  reclaimsAtLine,
  walkEvent,
  sessionTape,
  simulateReclaims,
  summarise,
  describeRule
};
