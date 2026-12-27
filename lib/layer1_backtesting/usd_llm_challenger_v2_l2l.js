'use strict';

/**
 * The two L2L mechanics tests for USD LLM Analysis Challenger V2 (research only).
 *
 * The owner's instruction is that the L2L comparison keeps the execution mechanics identical between
 * models and uses the Phase 22 bid/ask tapes, the documented three-leg reclaim and the authentic
 * pre-session ladder. So this module changes nothing about the rule or the execution:
 *
 *   - the rule is `l2l_reclaim.js` (`documented_reclaim_5r` and `documented_reclaim_3r`);
 *   - the fills and exits are `l2l_reclaim_bid_ask.js` on the Phase 22 five-minute bid/ask bars;
 *   - the ladder is the one archived snapshot, read through `level_snapshots` and `level_provenance`,
 *     and only the sessions that snapshot can price are simulated;
 *   - arming is `first_per_pair`, as the Phase 22 run used.
 *
 * The one thing a model's assessment does is name the side, and it does so identically for both models:
 * a USD-bullish call expects the four USD-quoted lanes to fall (short) and a USD-bearish call expects
 * them to rise (long); a NO_CALL leaves the session unarmed. No level is invented, snapped or
 * extrapolated, no stop is widened (a stop under one grid point is refused by the rule), and a session
 * without a tape is a recorded refusal rather than a skipped row.
 *
 * Two readings of the assessment are produced and reported apart, never blended:
 *   - `directional` (primary): every morning the model gave a direction arms the rule on that side;
 *   - `trade` (secondary): only mornings where the model also answered trade = true arm the rule.
 */

const bidAsk = require('./l2l_reclaim_bid_ask');
const reclaim = require('./l2l_reclaim');
const inputs = require('../../backtester/lib/usd_layer1_backtester/inputs');

const VERSION = 'usd-llm-challenger-v2-l2l-mechanics-v1';
const ARMING = 'first_per_pair';
const STARTING_UNITS = 100;
const RULES = Object.freeze(['documented_reclaim_5r', 'documented_reclaim_3r']);
const GATES = Object.freeze(['directional', 'trade']);
const LANES = Object.freeze([
  Object.freeze({ key: 'EURUSD', label: 'EUR/USD', ladder_symbol: 'EURUSD' }),
  Object.freeze({ key: 'XAUUSD', label: 'XAU/USD', ladder_symbol: 'XAUUSD' }),
  Object.freeze({ key: 'NAS100', label: 'NAS100', ladder_symbol: 'US100.cash' }),
  Object.freeze({ key: 'BTCUSD', label: 'BTC/USD', ladder_symbol: 'BTCUSD' })
]);

// A USD-bullish call expects every USD-quoted lane to fall; a USD-bearish call expects it to rise.
const SIDE_OF_DIRECTION = Object.freeze({ BULLISH: 'short', BEARISH: 'long', NO_CALL: null });
const SIDE_RULE =
  'a BULLISH dollar call (USD up) arms the short side of every USD-quoted lane; a BEARISH dollar call arms the ' +
  'long side; a NO_CALL arms nothing. Applied identically to the engine\u2019s direction and the challenger\u2019s.';

function round(value, decimals) {
  if (!Number.isFinite(value)) return null;
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function sideOfDirection(direction) {
  if (direction === null || direction === undefined) throw new Error('a direction is required to pick a side');
  const key = String(direction).trim().toUpperCase();
  if (!(key in SIDE_OF_DIRECTION)) throw new Error(`unknown direction ${JSON.stringify(direction)}`);
  return SIDE_OF_DIRECTION[key];
}

/** The model's assessment per date, read from the engine-compatible export for one model. */
function assessmentMapOf({ exportDoc, model }) {
  if (!exportDoc || !Array.isArray(exportDoc.per_session)) throw new Error('the export carries no per_session rows');
  if (model !== 'engine' && model !== 'challenger') throw new Error(`model must be engine or challenger, got ${model}`);
  const map = new Map();
  for (const row of exportDoc.per_session) {
    if (!row || typeof row.date !== 'string') throw new Error('an export row carries no date');
    const side = model === 'engine' ? row : row.challenger;
    if (!side || typeof side.direction !== 'string') throw new Error(`the export row for ${row.date} carries no ${model} direction`);
    map.set(row.date, {
      direction: side.direction,
      trade: side.trade === true,
      band: side.band === undefined ? null : side.band,
      session_id: row.session_id || null
    });
  }
  return map;
}

/** The sessions both sides can see: the ladder-eligible sessions inside the assessment's dates. */
function overlapOf(eligibleDates, dates) {
  const datesSet = new Set(dates || []);
  return Array.from(new Set(eligibleDates || [])).filter(date => datesSet.has(date)).sort();
}

/** The R returns, the equity curve and the drawdown of one list of filled paths, in the order given. */
function equityOf(paths) {
  let cumulative = 0;
  let peak = STARTING_UNITS;
  let maxDrawdownR = 0;
  let maxDrawdownPct = 0;
  const curve = [];
  for (const path of paths) {
    const r = round(path.r_gross, 4);
    cumulative += r;
    const equity = round(STARTING_UNITS + cumulative, 4);
    peak = Math.max(peak, equity);
    const drawdownR = peak - equity;
    const drawdownPct = peak > 0 ? (drawdownR / peak) * 100 : 0;
    if (drawdownR > maxDrawdownR) maxDrawdownR = drawdownR;
    if (drawdownPct > maxDrawdownPct) maxDrawdownPct = drawdownPct;
    curve.push({
      trade: curve.length + 1,
      date: path.date,
      market: path.market,
      direction: path.direction,
      line: path.line,
      outcome: path.outcome,
      r_net: r,
      cumulative_r: round(cumulative, 4),
      equity_units: equity,
      drawdown_r: round(drawdownR, 4),
      drawdown_pct: round(drawdownPct, 3)
    });
  }
  return {
    filled: paths.length,
    r_net_total: round(cumulative, 4),
    max_drawdown_r: round(maxDrawdownR, 4),
    max_drawdown_pct: round(maxDrawdownPct, 2),
    equity_curve: curve
  };
}

function pathRow({ date, market, rule, path }) {
  return {
    date,
    market,
    rule,
    direction: path.direction,
    line: path.line,
    entry: path.entry,
    stop: path.stop,
    target: path.target,
    risk: path.risk,
    reward: path.reward,
    ladder: path.ladder,
    target_level: path.target_level,
    outcome: path.outcome,
    filled: path.filled,
    first_event: path.first_event,
    armed_at_utc: path.armed_at_utc,
    reclaim: path.reclaim,
    fill_at_utc: path.fill_at_utc,
    exit_at_utc: path.exit_at_utc,
    exit: path.exit,
    candles_held: path.candles_held,
    r_gross: path.r_gross,
    r_net: path.r_net,
    cancelled: path.cancelled || null,
    closed_at_session_end: Boolean(path.closed_at_session_end)
  };
}

function summariseLane({ market, label, paths, refusals, sessionsTested, sessionsWithSetup, setupsArmed, setupsTaken }) {
  const counts = { target: 0, stop: 0, open: 0, no_fill: 0 };
  for (const path of paths) counts[path.outcome] = (counts[path.outcome] || 0) + 1;
  const filled = paths.filter(path => path.filled);
  const resolved = counts.target + counts.stop;
  const equity = equityOf(filled);
  return {
    market,
    label,
    sessions_tested: sessionsTested,
    sessions_with_a_setup: sessionsWithSetup,
    setups_armed: setupsArmed,
    setups_taken: setupsTaken,
    orders: paths.length,
    filled: filled.length,
    target: counts.target,
    stop: counts.stop,
    open: counts.open,
    no_fill: counts.no_fill,
    resolved,
    win_rate: resolved === 0 ? null : round(counts.target / resolved, 4),
    win_rate_pct: resolved === 0 ? null : round((counts.target / resolved) * 100, 2),
    r_net_total: equity.r_net_total,
    max_drawdown_r: equity.max_drawdown_r,
    max_drawdown_pct: equity.max_drawdown_pct,
    equity_curve: equity.equity_curve,
    refusals: {
      count: refusals.length,
      by_code: refusals.reduce((totals, refusal) => {
        totals[refusal.code] = (totals[refusal.code] || 0) + 1;
        return totals;
      }, {})
    }
  };
}

/**
 * Runs one model's assessments through the Phase 22 mechanics, under one gate reading.
 *
 * @param {object} input
 * @param {string} input.model `engine` or `challenger`, recorded on the result only
 * @param {Map<string, object>} input.assessments date -> {direction, trade}
 * @param {string[]} input.eligibleDates the sessions the archived ladder can price AND the model answered
 * @param {object} input.levelsByLane `{[laneKey]: number[]}` the archived ladder of each lane
 * @param {object} input.points `{[laneKey]: number}` the instrument's declared grid point
 * @param {function} input.barsFor `(lane, date) => bars` the Phase 22 two-sided tape of that lane-session
 * @param {string} [input.gate] `directional` (primary) or `trade` (secondary)
 * @returns {object} per-rule, per-lane and pooled summaries with every refusal recorded
 */
function simulateModel({ model, assessments, eligibleDates, levelsByLane, points, barsFor, gate = 'directional' }) {
  if (!GATES.includes(gate)) throw new Error(`gate must be one of ${GATES.join(', ')}, got ${gate}`);
  const byRule = {};
  for (const ruleId of RULES) {
    const markets = {};
    const pooled = [];
    const refusalsAll = [];
    const skipped = { no_direction: 0, trade_gated: 0, no_bars: 0 };
    let sessionsWithASetup = 0;
    for (const lane of LANES) {
      const paths = [];
      const refusals = [];
      let sessionsWithSetup = 0;
      let setupsArmed = 0;
      let setupsTaken = 0;
      for (const date of eligibleDates) {
        const assessment = assessments.get(date);
        const side = assessment ? sideOfDirection(assessment.direction) : null;
        if (side === null) { skipped.no_direction += 1; continue; }
        if (gate === 'trade' && assessment.trade !== true) { skipped.trade_gated += 1; continue; }
        const bars = barsFor(lane, date);
        if (!Array.isArray(bars) || bars.length === 0) {
          skipped.no_bars += 1;
          refusals.push({ date, market: lane.key, code: 'no_bars_in_session', problem: 'the source carries no bar inside the session window' });
          continue;
        }
        const endpoints = inputs.sessionEndpoints(date);
        const session = {
          date,
          cutoff_at_utc: endpoints.cutoff_at_utc,
          endpoint_at_utc: endpoints.endpoint_at_utc
        };
        const result = bidAsk.simulateReclaimsBidAsk({
          session,
          tape: bars,
          levels: levelsByLane[lane.key],
          point: points[lane.key],
          rule: ruleId,
          arming: ARMING,
          direction: side
        });
        setupsArmed += result.events.length;
        setupsTaken += result.taken;
        if (result.taken > 0) sessionsWithSetup += 1;
        for (const refusal of result.refusals) refusals.push(Object.assign({ date, market: lane.key }, refusal));
        for (const path of result.paths) paths.push(pathRow({ date, market: lane.key, rule: ruleId, path }));
      }
      sessionsWithASetup += sessionsWithSetup;
      markets[lane.key] = Object.assign(
        summariseLane({
          market: lane.key,
          label: lane.label,
          paths,
          refusals,
          sessionsTested: eligibleDates.length,
          sessionsWithSetup,
          setupsArmed,
          setupsTaken
        }),
        { paths }
      );
      for (const path of paths) pooled.push(path);
      for (const refusal of refusals) refusalsAll.push(refusal);
    }
    const laneOrder = Object.fromEntries(LANES.map((lane, index) => [lane.key, index]));
    const filledPooled = pooled
      .filter(path => path.filled)
      .map((path, index) => Object.assign({ order: index }, path))
      .sort((left, right) => left.date.localeCompare(right.date) || laneOrder[left.market] - laneOrder[right.market] || left.armed_at_utc.localeCompare(right.armed_at_utc));
    const pooledEquity = equityOf(filledPooled);
    const counts = { target: 0, stop: 0, open: 0, no_fill: 0 };
    for (const path of pooled) counts[path.outcome] = (counts[path.outcome] || 0) + 1;
    const resolved = counts.target + counts.stop;
    byRule[ruleId] = {
      rule: {
        id: ruleId,
        version: reclaim.RULE_VERSION,
        module: 'lib/layer1_backtesting/l2l_reclaim.js',
        execution_module: 'lib/layer1_backtesting/l2l_reclaim_bid_ask.js',
        label: reclaim.RULES[ruleId].label,
        ladder: reclaim.RULES[ruleId].ladder,
        r_multiple: reclaim.RULES[ruleId].r_multiple
      },
      markets,
      pooled: {
        sessions_tested: eligibleDates.length,
        market_sessions_tested: eligibleDates.length * LANES.length,
        market_sessions_with_a_setup: sessionsWithASetup,
        orders: pooled.length,
        filled: filledPooled.length,
        target: counts.target,
        stop: counts.stop,
        open: counts.open,
        no_fill: counts.no_fill,
        resolved,
        win_rate: resolved === 0 ? null : round(counts.target / resolved, 4),
        win_rate_pct: resolved === 0 ? null : round((counts.target / resolved) * 100, 2),
        r_net_total: pooledEquity.r_net_total,
        max_drawdown_r: pooledEquity.max_drawdown_r,
        max_drawdown_pct: pooledEquity.max_drawdown_pct,
        equity_curve: pooledEquity.equity_curve
      },
      skipped: { no_direction: skipped.no_direction, trade_gated: skipped.trade_gated, no_bars: skipped.no_bars },
      refusals: {
        count: refusalsAll.length,
        by_code: refusalsAll.reduce((totals, refusal) => {
          totals[refusal.code] = (totals[refusal.code] || 0) + 1;
          return totals;
        }, {})
      }
    };
  }
  return { model, gate, arming: ARMING, direction_rule: SIDE_RULE, rules: byRule };
}

module.exports = {
  VERSION,
  ARMING,
  STARTING_UNITS,
  RULES,
  GATES,
  LANES,
  SIDE_OF_DIRECTION,
  SIDE_RULE,
  round,
  sideOfDirection,
  assessmentMapOf,
  overlapOf,
  equityOf,
  summariseLane,
  simulateModel
};
