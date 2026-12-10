"use strict";

/**
 * Walking the two frozen path rules over a morning's declared levels and tape (research only).
 *
 * `l2l_simulation.js` is the rule engine and `execution_accounting.js` turns filled paths into sized trades,
 * costs and an equity path. What was missing between them and a run is this file: a session can carry
 * `trade_paths`, and until now the only thing that happened to it was a *state* - `scored` because a candle
 * array existed, `blocked_on_history` because it did not. No path was ever walked, so tests 3 and 4 had a
 * simulator, an account and no execution.
 *
 * What a session must declare for a path to be walked, and what is never invented here:
 *
 *   - `trade_paths.markets` and, per market, a `candles` array: the tape. Bars are cut to `[cutoff, endpoint)`
 *     by `simulateSessionPath`, so a bar stamped at the following 05:00 London belongs to the next morning and
 *     is counted and dropped rather than simulated.
 *   - `trade_paths[market].levels`: the level ladder, archived before the setup. The grid is *data*, because
 *     which levels a market carries is not derivable from anything in this checkout.
 *   - `trade_paths[market].setups[]`: one `{ entry, stop }` per ladder line that was live before the session.
 *     Which level to arm, and against which line, is an unresolved research decision; a dataset that carries
 *     no setups therefore records `setups_declared: 0` and walks nothing instead of choosing a level for you.
 *   - the trade *direction* is the one thing derived, from the documented test-2 mapping: a bullish call on the
 *     run's own asset moves a quote-convention market DOWN and an index of that asset UP, so the traded
 *     direction is read from the market's declared `usd_bullish_predicts` sign. A setup that declares its own
 *     direction is accepted only if it agrees with that reading; a disagreement is refused with both sides
 *     reported, because silently preferring one would hide a wrong declaration.
 *
 * Two accounting rules are stated here rather than left to a caller:
 *
 *   - costs are applied once, in the account. The path rule is walked with no spread so `r_gross` is the rule's
 *     own geometry; the declared schedule (spread, slippage, round-turn commission) is charged per filled trade
 *     in `accountFor`, and `r_net` is reported there. Charging the spread in both places would halve a result
 *     that nobody could then recompute by hand.
 *   - a path that never filled is not a trade. `no_fill` and `open` are reported beside the account, never
 *     compounded into the balance as a zero.
 *
 * Two more are stated about *which* balance and *which* currency:
 *
 *   - the account is carried, not restarted. `openingAccounts` is the map a previous morning returned in
 *     `accounts`, so a run that walks four mornings sizes the fourth against the balance the third ended with,
 *     exactly as `contracts.ACCOUNT.sizing_rule` requires. Each module carries its own balance, so two rules
 *     never share one.
 *   - a market's PnL is struck in the currency the market declares (`pnl_currency`) and the account holds the
 *     contract's currency. `accounting` is the dataset's declared conversion policy, passed straight to
 *     `accountFor`; when a required conversion is missing the account refuses the money and keeps the R.
 *
 * Nothing here reads the network, a broker, a live account or a production path, and nothing here decides which
 * level to trade: every level, tape and setup below comes from a dataset that declares itself synthetic.
 */

const l2lSimulation = require("../../../lib/layer1_backtesting/l2l_simulation");
const accounting = require("../../../lib/layer1_backtesting/execution_accounting");
const documentedRunner = require("./documented_l2l_run");

const TRADE_PATH_VERSION = "layer1-engine-trade-paths-v1";
const OUTCOMES = Object.freeze(["target", "stop", "open", "no_fill"]);
const PRICE_TOLERANCE = 1e-9;
const CALL_DIRECTIONS = Object.freeze(["BULLISH", "BEARISH"]);

function finite(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function round(value, decimals = 6) {
  if (!finite(value)) return value === null || value === undefined ? null : value;
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * The direction a market is traded in, from the call and the market's declared sign.
 *
 * @param {object} input
 * @param {string} input.callDirection `BULLISH` or `BEARISH` as the call states it
 * @param {object|null} input.market the market definition (`usd_bullish_predicts`)
 * @returns {"long"|"short"|null} null when the direction is not derivable, never a guess
 */
function directionFor({ callDirection, market } = {}) {
  const call = callDirection === undefined || callDirection === null ? null : String(callDirection).toUpperCase();
  if (!CALL_DIRECTIONS.includes(call)) return null;
  const predicts = market && typeof market === "object" ? market.usd_bullish_predicts : null;
  if (predicts !== "UP" && predicts !== "DOWN") return null;
  const bullishCallMovesUp = predicts === "UP";
  const priceUp = call === "BULLISH" ? bullishCallMovesUp : !bullishCallMovesUp;
  return priceUp ? "long" : "short";
}

/** The ladder a rule walks: the original levels, or the originals plus every adjacent midpoint. */
function ladderFor(rule, levels) {
  return l2lSimulation.ladderFor(rule, levels);
}

function onLadder(ladder, price) {
  return ladder.some((level) => Math.abs(level - price) <= PRICE_TOLERANCE);
}

/**
 * One market's paths for one rule.
 *
 * A refused setup is reported with its code and both sides of the disagreement; it is never walked with a
 * substituted direction, a snapped level or a guessed ladder.
 */
function marketPaths({ market, declared, rule, session, marketDefinition, callDirection }) {
  const refused = [];
  const paths = [];
  const setups = Array.isArray(declared.setups) ? declared.setups : [];
  const levels = Array.isArray(declared.levels) ? declared.levels : [];
  let ladder = null;
  try {
    ladder = ladderFor(rule, levels);
  } catch (error) {
    refused.push({ market, setup_index: null, code: "ladder_unusable", problem: error.message });
    return { market, paths, refused, setups_declared: setups.length, ladder: null };
  }
  const derived = directionFor({ callDirection, market: marketDefinition });
  for (const [index, setup] of setups.entries()) {
    if (!setup || typeof setup !== "object") {
      refused.push({ market, setup_index: index, code: "setup_invalid", problem: "a setup must be an object" });
      continue;
    }
    const declaredDirection = setup.direction === undefined || setup.direction === null ? null : String(setup.direction);
    if (declaredDirection !== null && declaredDirection !== "long" && declaredDirection !== "short") {
      refused.push({
        market,
        setup_index: index,
        code: "direction_invalid",
        problem: `the setup declares direction ${JSON.stringify(setup.direction)}; expected long or short`
      });
      continue;
    }
    if (declaredDirection && derived && declaredDirection !== derived) {
      refused.push({
        market,
        setup_index: index,
        code: "direction_mismatch",
        problem:
          `the setup is declared ${declaredDirection} but the ${callDirection} call on this asset predicts ` +
          `${derived} for ${market}; one of the two is wrong and this run does not choose between them`
      });
      continue;
    }
    const direction = declaredDirection || derived;
    if (!direction) {
      refused.push({
        market,
        setup_index: index,
        code: "no_direction",
        problem:
          "the trade direction could be neither derived from the call and the market's declared sign nor read " +
          "from the setup, so this setup is not walked"
      });
      continue;
    }
    if (!finite(setup.entry) || !finite(setup.stop)) {
      refused.push({ market, setup_index: index, code: "setup_prices", problem: "a setup needs a finite entry and a finite stop" });
      continue;
    }
    if (!onLadder(ladder, setup.entry)) {
      refused.push({
        market,
        setup_index: index,
        code: "entry_not_on_ladder",
        problem:
          `entry ${setup.entry} is not one of the ${rule.ladder} lines [${ladder.join(", ")}]; the frozen geometry ` +
          "is not adjusted to meet a setup"
      });
      continue;
    }
    try {
      const path = l2lSimulation.simulateSessionPath({
        session,
        candles: declared.candles,
        direction,
        entry: setup.entry,
        stop: setup.stop,
        rule: rule.id
      });
      paths.push(
        Object.assign({}, path, {
          market,
          direction,
          setup_index: index,
          direction_source: declaredDirection ? "setup" : "call_and_market_sign",
          ladder: rule.ladder,
          ladder_prices: ladder.slice(),
          stop_distance: round(Math.abs(setup.entry - setup.stop))
        })
      );
    } catch (error) {
      refused.push({ market, setup_index: index, code: "path_refused", problem: error.message });
    }
  }
  return { market, paths, refused, setups_declared: setups.length, ladder };
}

/**
 * Walk every selected path module over one morning's declared tape.
 *
 * @param {object} input
 * @param {Array<object>} input.modules the selected test modules (`test_modules.resolveModules`)
 * @param {object} input.session one dataset session, carrying `trade_paths`
 * @param {Array<object>} [input.marketDefinitions] the dataset's own market definitions
 * @param {string|null} [input.callDirection] the call the session's levels were handed
 * @param {{cutoff_at_utc: string, endpoint_at_utc: string}|null} [input.window] the resolved session window
 * @param {string|object} [input.costModel] a declared cost schedule id or object
 * @param {string|null} [input.arming] the run's requested arming scope for the documented rule, if it names one
 * @returns {object|null} null when no selected module asks for a tape, so a session without one adds nothing
 */
function runSessionTradePaths({
  modules = [],
  session = null,
  marketDefinitions = [],
  callDirection = null,
  window = null,
  costModel = "fixture_costs",
  openingAccounts = null,
  accounting: accountingDeclaration = null,
  arming = null
} = {}) {
  const tradePaths = session && session.trade_paths && typeof session.trade_paths === "object" ? session.trade_paths : null;
  if (!tradePaths) return null;
  const selected = (Array.isArray(modules) ? modules : []).filter((module) => module && module.simulation);
  if (selected.length === 0) return null;

  const cutoff = (window && window.cutoff_at_utc) || session.cutoff_at_utc || null;
  const endpoint = (window && window.endpoint_at_utc) || session.endpoint_at_utc || null;
  if (!cutoff || !endpoint) {
    return {
      schema_version: TRADE_PATH_VERSION,
      date: session.date || null,
      session: { cutoff_at_utc: cutoff, endpoint_at_utc: endpoint, window_hours: null },
      call_direction: callDirection,
      cost_model: null,
      modules: [],
      paths: 0,
      note:
        "the session's own window could not be resolved, so no tape was cut and no path was walked; the model call " +
        "stands and the path modules carry no execution for this morning"
    };
  }

  const schedule = typeof costModel === "string" ? accounting.costSchedule(costModel) : costModel;
  const definitions = new Map(
    (Array.isArray(marketDefinitions) ? marketDefinitions : []).map((market) => [String(market.key), market])
  );
  const markets = Array.isArray(tradePaths.markets)
    ? tradePaths.markets.map(String)
    : Object.keys(tradePaths).filter((key) => key !== "markets");

  const moduleRows = selected.map((module) => {
    const documented = /^documented_reclaim_/.test(String(module.simulation));
    const rule = documented ? documentedRunner.ruleFor(module.simulation) : l2lSimulation.RULES[module.simulation];
    const rows = markets.map((market) =>
      documented
        ? documentedRunner.runDocumentedMarket({
            market,
            declared: tradePaths[market] || {},
            rule,
            session: { date: session.date || null, cutoff_at_utc: cutoff, endpoint_at_utc: endpoint },
            direction: directionFor({ callDirection, market: definitions.get(market) || null }),
            arming
          })
        : marketPaths({
            market,
            declared: tradePaths[market] || {},
            rule,
            session: { date: session.date || null, cutoff_at_utc: cutoff, endpoint_at_utc: endpoint },
            marketDefinition: definitions.get(market) || null,
            callDirection
          })
    );
    const paths = [];
    const trades = [];
    const refused = [];
    const ladders = [];
    const documentedEvidence = [];
    const undeclaredPnl = [];
    for (const row of rows) {
      for (const path of row.paths) paths.push(path);
      for (const refusal of row.refused) refused.push(refusal);
      if (row.ladder) ladders.push({ market: row.market, ladder: row.ladder });
      if (row.documented) documentedEvidence.push(Object.assign({ market: row.market }, row.documented));
      // The account sizes a trade against its own market's contract size and strikes its money in the market's
      // own PnL currency, so each market's paths are adapted together and the account is run once over the
      // resulting fill order. A market that declares no PnL currency is named rather than assumed.
      const definition = definitions.get(row.market) || null;
      const pnlCurrency = definition && definition.pnl_currency ? String(definition.pnl_currency) : null;
      if (row.paths.length > 0 && !pnlCurrency) undeclaredPnl.push(row.market);
      for (const trade of accounting.tradesFromPaths(row.paths, { market: row.market, pnlCurrency })) trades.push(trade);
    }
    const summary = l2lSimulation.summarisePaths(paths);
    const opening = openingAccounts && typeof openingAccounts === "object" ? openingAccounts[module.id] || null : null;
    const row = {
      id: module.id,
      ordinal: module.ordinal === undefined ? null : module.ordinal,
      simulation: module.simulation,
      rule: documented
        ? {
            target_r: rule.r_multiple,
            stop_r: 1,
            ladder: rule.ladder,
            rule_version: rule.version,
            sequence: "documented_reclaim"
          }
        : { target_r: rule.target_r, stop_r: rule.stop_r, ladder: rule.ladder },
      setups_declared: rows.reduce((total, entry) => total + entry.setups_declared, 0),
      markets: rows.filter((entry) => entry.paths.length > 0).map((entry) => entry.market),
      ladders,
      summary,
      paths,
      refusals: refused,
      undeclared_pnl_currency: undeclaredPnl,
      account: trades.length > 0
        ? accounting.accountFor({ trades, costs: schedule, opening, fx: accountingDeclaration, at: cutoff })
        : null,
      note:
        trades.length > 0
          ? null
          : documented
            ? "the documented reclaim armed no sendable setup on this morning's declared ladder, so there is no trade to size and no account"
            : "no setup on this morning's declared ladder could be walked, so there is no trade to size and no account"
    };
    // A documented module adds its evidence; a frozen mechanics module adds no field, so every committed record's
    // bytes (and therefore the publication check that compares them) are unchanged.
    if (documentedEvidence.length > 0) row.documented = documentedEvidence;
    return row;
  });

  const accounts = {};
  for (const row of moduleRows) {
    if (row.account && row.account.closed) accounts[row.id] = row.account.closed;
  }
  return {
    schema_version: TRADE_PATH_VERSION,
    date: session.date || null,
    session: {
      cutoff_at_utc: cutoff,
      endpoint_at_utc: endpoint,
      window_hours: (Date.parse(endpoint) - Date.parse(cutoff)) / (60 * 60 * 1000)
    },
    call_direction: callDirection === undefined || callDirection === null ? null : String(callDirection),
    cost_model: { id: schedule.id, label: schedule.label, label_statement: schedule.label_statement || null },
    modules: moduleRows,
    paths: moduleRows.reduce((total, row) => total + row.paths.length, 0),
    // The state each module's balance ended this morning in, keyed by module id, for the next morning to open
    // with. `carried` says whether this morning opened on a balance an earlier morning left behind.
    accounts,
    account_policy: {
      account_currency: accounting.SIZING.currency,
      opening: Object.fromEntries(
        moduleRows.map((row) => [
          row.id,
          { opening_equity: row.account ? row.account.opening.equity : null, carried: row.account ? row.account.opening.carried : false }
        ])
      ),
      conversions_declared: accountingDeclaration && accountingDeclaration.conversions ? accountingDeclaration.conversions.length : 0
    },
    note:
      "two frozen geometries over the declared levels and the declared tape. Levels, setups and candles are data: " +
      "no level is chosen, no ladder is adjusted and no direction is guessed here. Costs are charged once, in the " +
      "account, so r_gross is the rule's own geometry and r_net is what the account reports. The balance is carried " +
      "in `accounts` for the next morning, and a market whose PnL currency has no declared conversion refuses the " +
      "money rather than converting at 1:1."
  };
}

module.exports = {
  TRADE_PATH_VERSION,
  OUTCOMES,
  CALL_DIRECTIONS,
  directionFor,
  ladderFor,
  onLadder,
  marketPaths,
  runSessionTradePaths
};
