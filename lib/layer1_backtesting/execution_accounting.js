"use strict";

/**
 * Configurable costs, sizing, equity and drawdown for the execution simulations (research only).
 *
 * The North Star already fixes the account rule: both trade simulations start at GBP 100,000 and risk 1% of
 * the running balance at the moment the order fills. This module implements that rule from
 * `contracts.ACCOUNT` rather than restating it, and it keeps the three things a trade simulation must expose
 * separate:
 *   - sizing: lots from the risk budget and the stop distance, with the clamp reported, never hidden;
 *   - costs: a declared, named schedule (spread, slippage and round-turn commission per lot) that is either
 *     the explicit zero schedule or a labelled fixture, because no broker schedule is committed here;
 *   - the account: equity after each trade, peak, max drawdown, expectancy in R and cost drag.
 *
 * A trade that cannot be sized (no stop, zero equity) is skipped with its reason. A trade that takes the
 * account below zero stops the simulation and is reported as blown: the remaining trades are not silently
 * compounded from a negative balance.
 *
 * Two things this module refuses to blur, because both were blurred before this pass and both flattered a result:
 *
 *   - **the period.** The contract's rule is 1% of the *running* balance, so the account is one account from the
 *     first fill of the run to the last. `accountFor` therefore accepts the state a previous morning ended in
 *     (`opening`) and returns the state this one ends in (`closing`), so a caller that runs one morning at a time
 *     carries the balance forward instead of restarting at GBP 100,000 every morning. A caller that passes no
 *     opening state starts at the contract's balance, which is what a single-morning check wants.
 *   - **the currency.** A trade's PnL is struck in the currency its market quotes in (USD for every committed
 *     market) and the account holds one currency (GBP). Between the two sits a declared conversion: a pair, both
 *     sides, a rate and the instant it was read, with its source named. A missing or undated conversion *refuses*
 *     the monetary result - no equity, no drawdown, no final balance - and the R result stands beside it, because
 *     R is a ratio of the trade's own geometry and needs no currency at all. Nothing here ever uses 1:1 as a
 *     stand-in for an undeclared rate.
 *
 * Nothing here reads a broker, a live account or a production path.
 */

const contracts = require("../../backtester/lib/usd_layer1_backtester/contracts");

const ACCOUNTING_VERSION = "usd-l1-execution-accounting-v1";

const SIZING = Object.freeze({
  starting_balance: contracts.ACCOUNT.starting_balance,
  currency: contracts.ACCOUNT.currency,
  risk_per_trade_pct: contracts.ACCOUNT.risk_per_trade_pct,
  rule: contracts.ACCOUNT.sizing_rule,
  chronological: contracts.ACCOUNT.chronological,
  position_limits: contracts.ACCOUNT.position_limits,
  lot_step: 0.01,
  minimum_lot: 0.01,
  maximum_lot: 100
});

/**
 * The declared cost schedules.
 *
 * `zero` is a gross replay and says so. `fixture_costs` is a labelled demonstration schedule: it makes the
 * arithmetic visible without pretending to be a broker's schedule, which is not part of this checkout.
 */
const COST_MODELS = Object.freeze({
  zero: Object.freeze({
    id: "zero",
    label: "Gross, no cost applied",
    label_statement: "a gross figure; it is not a net result and is never published as one",
    per_market: Object.freeze({
      EURUSD: Object.freeze({ spread_price: 0, slippage_price: 0, commission_per_lot: 0 }),
      XAUUSD: Object.freeze({ spread_price: 0, slippage_price: 0, commission_per_lot: 0 }),
      BTCUSD: Object.freeze({ spread_price: 0, slippage_price: 0, commission_per_lot: 0 }),
      NAS100: Object.freeze({ spread_price: 0, slippage_price: 0, commission_per_lot: 0 })
    })
  }),
  fixture_costs: Object.freeze({
    id: "fixture_costs",
    label: "Labelled fixture cost schedule",
    label_statement:
      "a fixture used to demonstrate cost, sizing and drawdown; it is not a broker schedule and no performance figure may quote it as one",
    per_market: Object.freeze({
      EURUSD: Object.freeze({ spread_price: 0.00012, slippage_price: 0.00002, commission_per_lot: 4 }),
      XAUUSD: Object.freeze({ spread_price: 0.3, slippage_price: 0.05, commission_per_lot: 7 }),
      BTCUSD: Object.freeze({ spread_price: 8, slippage_price: 2, commission_per_lot: 0 }),
      NAS100: Object.freeze({ spread_price: 1, slippage_price: 0.2, commission_per_lot: 2 })
    })
  })
});

/**
 * The declared accounting policy, stated once so a reader can check a row against it.
 *
 * `pnl_currency` is a *market* fact (what the instrument is priced in) and `account_currency` is an *account*
 * fact (what the balance is held in). The conversion between them is a declared input, never a derived or
 * assumed number.
 */
const ACCOUNTING_POLICY = Object.freeze({
  version: ACCOUNTING_VERSION,
  account_currency_source: "contracts.ACCOUNT.currency (backtester/lib/usd_layer1_backtester/contracts.js)",
  pnl_currency_source:
    "the market's own declaration: market_matrix.markets[].pnl_currency, or contracts.MARKETS[].pnl_currency for the committed four",
  sizing_rule:
    "1% of the running balance converted into the market's PnL currency at the fill, never of the starting balance",
  conversion_rule:
    "one declared quote `{ pair, base, quote, rate }` means 1 base = rate quote, so an amount in `quote` becomes `amount / rate` base and an amount in `base` becomes `amount * rate` quote",
  same_currency_rule:
    "when a market's PnL currency is the account currency nothing is converted and the row says `same_currency`; it never quotes a 1:1 rate",
  refusal_rule:
    "a required conversion that is absent, malformed or undated refuses the monetary result for the whole account; every row keeps its R and its PnL-currency arithmetic, and no 1:1 rate is ever substituted"
});

/** Currencies are three-letter codes; anything else is a declaration error rather than a currency. */
const CURRENCY_PATTERN = /^[A-Z]{3}$/;

function currencyCode(value) {
  if (typeof value !== "string") return null;
  const code = value.trim().toUpperCase();
  return CURRENCY_PATTERN.test(code) ? code : null;
}

/**
 * Normalise a conversion declaration into the form the conversion below reads.
 *
 * Every conversion is validated once, here, so `convertAmount` never has to decide whether a rate it found is a
 * number or a string that looks like one. A malformed entry is kept in `problems` rather than dropped: a
 * declaration that cannot be used must refuse a monetary result, not disappear and let a later 1:1 stand in.
 */
function normaliseFx(fx) {
  const declared = fx && typeof fx === "object" ? fx : null;
  const conversions = [];
  const problems = [];
  if (!declared) return { declared: false, account_currency: null, conversions, problems };
  const list = Array.isArray(declared.conversions) ? declared.conversions : [];
  for (const [index, entry] of list.entries()) {
    if (!entry || typeof entry !== "object") {
      problems.push(`conversion ${index} is not an object`);
      continue;
    }
    const pair = entry.pair === undefined || entry.pair === null ? null : String(entry.pair).trim().toUpperCase();
    const base = currencyCode(entry.base);
    const quote = currencyCode(entry.quote);
    const rate = Number(entry.rate);
    const asOf = typeof entry.as_of === "string" && Number.isFinite(Date.parse(entry.as_of)) ? entry.as_of : null;
    const source = typeof entry.source === "string" && entry.source.trim() ? entry.source.trim() : null;
    const label = pair || `${entry.base || "?"}${entry.quote || "?"}`;
    if (!base || !quote) {
      problems.push(`conversion ${label} does not name both sides as three-letter currencies`);
      continue;
    }
    if (!Number.isFinite(rate) || rate <= 0) {
      problems.push(`conversion ${label} carries no positive numeric rate`);
      continue;
    }
    if (!asOf) problems.push(`conversion ${label} carries no parseable as_of instant, so it cannot be bound to a run`);
    if (!source) problems.push(`conversion ${label} carries no source, so a reader cannot tell what the rate is`);
    conversions.push({ pair: pair || `${base}${quote}`, base, quote, rate, as_of: asOf, source, index });
  }
  return {
    declared: true,
    account_currency: currencyCode(declared.account_currency),
    conversions,
    problems
  };
}

function round(value, decimals = 2) {
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Convert one amount between two currencies under the declared policy.
 *
 * The answer always says which of the four cases it is: the same currency (factor exactly 1, nothing applied), a
 * found and usable conversion, a required conversion that was not declared (`missing`), or one that was declared
 * but cannot be used (`unbound`). The last two are refusals, and the caller must not fall back on 1:1.
 */
function convertAmount({ from, to, fx, at = null } = {}) {
  const source = currencyCode(from);
  const target = currencyCode(to);
  if (!source) {
    return {
      status: "unbound",
      from: from === undefined ? null : from,
      to: target,
      problems: ["the amount's own PnL currency is undeclared, so no conversion can be chosen"]
    };
  }
  if (!target) {
    return {
      status: "unbound",
      from: source,
      to: to === undefined ? null : to,
      problems: ["the account currency is undeclared, so no conversion can be chosen"]
    };
  }
  if (source === target) {
    return { status: "same_currency", from: source, to: target, factor: 1, basis: "same_currency", pair: null, rate: null, as_of: null, source: null };
  }
  const declared = fx && typeof fx === "object" && fx.declared !== undefined ? fx : normaliseFx(fx);
  const conversions = Array.isArray(declared.conversions) ? declared.conversions : [];
  const candidates = conversions.filter(
    (entry) => (entry.base === source && entry.quote === target) || (entry.base === target && entry.quote === source)
  );
  if (candidates.length === 0) {
    const malformed = Array.isArray(declared.problems) ? declared.problems : [];
    return {
      status: "missing",
      from: source,
      to: target,
      at: at || null,
      problems: [
        `no declared conversion from ${source} to ${target}, and a monetary result is never stated at 1:1`
      ].concat(malformed)
    };
  }
  const usable = candidates.filter((entry) => entry.as_of && entry.source);
  if (usable.length === 0) {
    return {
      status: "unbound",
      from: source,
      to: target,
      pair: candidates[0].pair,
      at: at || null,
      problems: [
        `the declared ${candidates[0].pair} conversion cannot be bound to a run: ` +
          `${candidates[0].as_of ? "it carries no source" : "it carries no as_of instant"}`
      ]
    };
  }
  // A rate is only usable for a trade struck at or after the instant it was read. With several declarations the
  // latest one at or before the trade's own instant wins, which is what makes a morning's money carry the rate
  // that morning had rather than whichever row happened to be listed first.
  let chosen = null;
  if (at) {
    const stamp = Date.parse(at);
    if (!Number.isFinite(stamp)) {
      return {
        status: "unbound",
        from: source,
        to: target,
        at,
        problems: [`the instant ${JSON.stringify(at)} the conversion is applied at is not parseable`]
      };
    }
    const atOrBefore = usable
      .filter((entry) => Date.parse(entry.as_of) <= stamp)
      .sort((left, right) => Date.parse(left.as_of) - Date.parse(right.as_of));
    chosen = atOrBefore.length ? atOrBefore[atOrBefore.length - 1] : null;
    if (!chosen) {
      return {
        status: "missing",
        from: source,
        to: target,
        at,
        problems: [
          `no declared ${candidates[0].pair} conversion as of ${at} or earlier, so this trade's money cannot be ` +
            "stated in the account's currency and is not converted at 1:1"
        ]
      };
    }
  } else {
    if (usable.length > 1) {
      return {
        status: "unbound",
        from: source,
        to: target,
        at: null,
        problems: [
          `${usable.length} ${candidates[0].pair} conversions are declared and no instant was given to choose one; ` +
            "a rate is bound to the trade it priced, not to whichever row was listed first"
        ]
      };
    }
    chosen = usable[0];
  }
  const sourceIsBase = chosen.base === source;
  return {
    status: "converted",
    from: source,
    to: target,
    factor: sourceIsBase ? chosen.rate : 1 / chosen.rate,
    basis: sourceIsBase
      ? `${chosen.pair} is quoted as ${chosen.rate} ${chosen.quote} per 1 ${chosen.base}, so a ${source} amount is multiplied by the rate`
      : `${chosen.pair} is quoted as ${chosen.rate} ${chosen.quote} per 1 ${chosen.base}, so a ${source} amount is divided by the rate`,
    pair: chosen.pair,
    rate: chosen.rate,
    as_of: chosen.as_of,
    source: chosen.source,
    at: at || null
  };
}

/** The conversion as a row states it: never a bare number, always the pair, the instant and where it came from. */
function conversionRecord(conversion) {
  if (!conversion) return null;
  if (conversion.status === "same_currency") {
    return { basis: "same_currency", from: conversion.from, to: conversion.to, factor: 1, applied: false };
  }
  return {
    basis: "declared_conversion",
    from: conversion.from,
    to: conversion.to,
    pair: conversion.pair,
    rate: conversion.rate,
    factor: Math.round(conversion.factor * 1e10) / 1e10,
    as_of: conversion.as_of,
    converted_at: conversion.at || null,
    source: conversion.source,
    applied: true
  };
}

function costSchedule(name) {
  const model = COST_MODELS[name];
  if (!model) throw new Error(`unknown cost model ${JSON.stringify(name)}; declared models are ${Object.keys(COST_MODELS).join(", ")}`);
  return model;
}

function costsFor(model, market) {
  const schedule = model && model.per_market ? model.per_market[market] : null;
  return schedule || { spread_price: 0, slippage_price: 0, commission_per_lot: 0 };
}

/**
 * Size one trade from the running balance, the stop distance and the contract size.
 *
 * The risk budget is 1% of the running balance, and the balance is held in the account's currency while the stop
 * distance prices the risk per lot in the market's own PnL currency. `factor` is the account-per-PnL-unit rate, so
 * the budget is converted into the PnL currency before it meets a price and the risk the trade actually carries is
 * reported back in both currencies. With no conversion to make, `factor` is 1 and nothing is converted.
 */
function sizeTrade({ equity, entry, stop, contract_size, sizing = SIZING, factor = 1 } = {}) {
  if (!Number.isFinite(equity) || equity <= 0) return { lots: 0, reason: "the running balance is not positive", risk_amount: 0 };
  if (!Number.isFinite(entry) || !Number.isFinite(stop) || entry === stop) {
    return { lots: 0, reason: "the trade has no stop distance to size against", risk_amount: 0 };
  }
  if (!Number.isFinite(contract_size) || contract_size <= 0) {
    return { lots: 0, reason: "the market has no declared contract size", risk_amount: 0 };
  }
  if (!Number.isFinite(factor) || factor <= 0) {
    return { lots: 0, reason: "the account has no usable conversion into the market's PnL currency", risk_amount: 0 };
  }
  const riskAmountAccount = equity * (sizing.risk_per_trade_pct / 100);
  const stopDistance = Math.abs(entry - stop);
  const riskPerLot = stopDistance * contract_size;
  const riskAmountPnl = riskAmountAccount / factor;
  const rawLots = riskAmountPnl / riskPerLot;
  const stepped = Math.floor((rawLots + 1e-12) / sizing.lot_step) * sizing.lot_step;
  const lots = Math.min(sizing.maximum_lot, Math.max(0, round(stepped, 2)));
  const clamp = lots < sizing.minimum_lot
    ? "below_minimum_lot"
    : (rawLots > sizing.maximum_lot ? "above_maximum_lot" : (rawLots - lots >= sizing.lot_step ? "stepped_down" : null));
  const sized = lots >= sizing.minimum_lot;
  return {
    lots: sized ? lots : 0,
    raw_lots: round(rawLots, 4),
    risk_per_lot: round(riskPerLot, 2),
    risk_amount: sized ? round((lots * riskPerLot) * factor, 2) : 0,
    risk_amount_pnl: sized ? round(lots * riskPerLot, 2) : 0,
    risk_budget_pnl: round(riskAmountPnl, 2),
    clamp,
    reason: sized ? null : "the 1% risk budget is smaller than the minimum lot at this stop distance"
  };
}

/**
 * Run one set of trades through the account.
 *
 * Each trade is `{ id, market, direction, entry, stop, exit, contract_size, pnl_currency }`, in fill order.
 * `opening` is the state a previous morning ended in (a `closing` object from an earlier call), so a caller that
 * runs one morning at a time keeps one account across the period; `fx` is the declared conversion policy. The
 * module returns the per-trade arithmetic, the account path and the state this call ends in, so a reader can
 * recompute any row and a caller can carry the balance into the next morning.
 */
function accountFor({ trades = [], sizing = SIZING, costs = COST_MODELS.zero, opening = null, fx = null, at = null } = {}) {
  const schedule = typeof costs === "string" ? costSchedule(costs) : costs;
  const accountCurrency = currencyCode(sizing.currency);
  const policy = fx && typeof fx === "object" && fx.declared !== undefined ? fx : normaliseFx(fx);
  const start = openingState(opening, sizing);
  let equity = start.equity;
  let peak = start.peak;
  let maxDrawdown = start.max_drawdown;
  let maxDrawdownPct = start.max_drawdown_pct;
  let blown = false;
  let grossTotal = start.gross_total;
  let costTotal = start.cost_total;
  let commissionTotal = start.commission_total;
  let riskedTotal = start.risked_total;
  let wins = start.wins;
  let losses = start.losses;
  const pnlTotals = JSON.parse(JSON.stringify(start.pnl_totals || {}));
  const refusals = [];
  const rows = [];
  const curve = start.equity_curve.slice();
  for (const [offset, trade] of trades.entries()) {
    const index = start.rows_offset + offset;
    if (blown) {
      rows.push({ index, id: trade.id || null, market: trade.market || null, skipped: true, reason: "the account is already below zero; no further trade is compounded" });
      continue;
    }
    const direction = trade.direction === "short" || trade.direction === -1 ? -1 : 1;
    const contractSize = Number.isFinite(trade.contract_size) ? trade.contract_size : 1;
    const pnlCurrency = currencyCode(trade.pnl_currency);
    const conversion = convertAmount({ from: pnlCurrency, to: accountCurrency, fx: policy, at });
    if (start.monetary_refused_ever) {
      // A period account cannot be stated if any morning in it could not be. Carrying the number forward would
      // present a balance the run never measured, so every later trade is refused for that reason.
      refusals.push({
        index,
        id: trade.id || null,
        market: trade.market || null,
        status: "refused",
        from: pnlCurrency,
        to: accountCurrency,
        problems: [
          "an earlier morning in this run could not be priced in the account's currency, so this balance is not a " +
            "measured one and no trade is sized against it"
        ]
      });
      rows.push(refusedRow({ index, trade, direction, contractSize, pnlCurrency, accountCurrency, conversion, marketCosts: costsFor(schedule, trade.market) }));
      continue;
    }
    if (conversion.status === "missing" || conversion.status === "unbound") {
      // The trade's money cannot be stated in the account's currency. R is still exact - it is a ratio of the
      // trade's own prices - so the row keeps its geometry and the account refuses only the monetary half.
      refusals.push({
        index,
        id: trade.id || null,
        market: trade.market || null,
        status: conversion.status,
        from: conversion.from,
        to: conversion.to,
        problems: conversion.problems
      });
      rows.push(refusedRow({ index, trade, direction, contractSize, pnlCurrency, accountCurrency, conversion, marketCosts: costsFor(schedule, trade.market) }));
      continue;
    }
    const factor = conversion.factor;
    const sizingResult = sizeTrade({
      equity,
      entry: trade.entry,
      stop: trade.stop,
      contract_size: contractSize,
      sizing,
      factor
    });
    if (!sizingResult.lots) {
      rows.push({ index, id: trade.id || null, market: trade.market || null, skipped: true, reason: sizingResult.reason, sizing: sizingResult });
      continue;
    }
    const marketCosts = costsFor(schedule, trade.market);
    const stopDistance = Math.abs(trade.entry - trade.stop);
    const gross = (trade.exit - trade.entry) * direction * contractSize * sizingResult.lots;
    const spreadCost = (marketCosts.spread_price + marketCosts.slippage_price) * contractSize * sizingResult.lots;
    const commission = marketCosts.commission_per_lot * sizingResult.lots;
    const cost = spreadCost + commission;
    const net = gross - cost;
    // Converted once, per trade, at the rate declared with its own instant - never summed across currencies and
    // converted afterwards, which would apply one morning's rate to another morning's money.
    const grossAccount = gross * factor;
    const costAccount = cost * factor;
    const netAccount = net * factor;
    riskedTotal += sizingResult.risk_amount;
    grossTotal += grossAccount;
    costTotal += costAccount;
    commissionTotal += commission * factor;
    const bucket = pnlCurrency;
    pnlTotals[bucket] = pnlTotals[bucket] || { gross: 0, cost: 0, commission: 0, net: 0 };
    pnlTotals[bucket].gross += gross;
    pnlTotals[bucket].cost += cost;
    pnlTotals[bucket].commission += commission;
    pnlTotals[bucket].net += net;
    equity += netAccount;
    peak = Math.max(peak, equity);
    const drawdown = peak - equity;
    const drawdownPct = peak > 0 ? (drawdown / peak) * 100 : 100;
    if (drawdown > maxDrawdown) maxDrawdown = drawdown;
    if (drawdownPct > maxDrawdownPct) maxDrawdownPct = drawdownPct;
    if (net > 0) wins += 1;
    if (net < 0) losses += 1;
    const row = {
      index,
      id: trade.id || null,
      market: trade.market || null,
      direction: direction === 1 ? "long" : "short",
      pnl_currency: pnlCurrency,
      account_currency: accountCurrency,
      lots: sizingResult.lots,
      raw_lots: sizingResult.raw_lots,
      clamp: sizingResult.clamp,
      stop_distance: round(stopDistance, 6),
      risk_per_lot: sizingResult.risk_per_lot,
      risk_amount: sizingResult.risk_amount,
      risk_amount_pnl: sizingResult.risk_amount_pnl,
      entry: trade.entry,
      stop: trade.stop,
      exit: trade.exit,
      gross: round(gross),
      spread_cost: round(spreadCost),
      commission: round(commission),
      cost: round(cost),
      net: round(net),
      fx: conversionRecord(conversion),
      gross_account: round(grossAccount),
      cost_account: round(costAccount),
      net_account: round(netAccount),
      // R is measured on the trade's own prices and risk, so it is the same number in either currency and is the
      // one result that survives a refused conversion.
      r_gross: round(direction === 1 ? (trade.exit - trade.entry) / stopDistance : (trade.entry - trade.exit) / stopDistance, 4),
      r_net: sizingResult.risk_amount_pnl > 0 ? round(net / sizingResult.risk_amount_pnl, 4) : null,
      equity_after: round(equity),
      drawdown: round(drawdown),
      drawdown_pct: round(drawdownPct, 3),
      monetary: "stated"
    };
    rows.push(row);
    curve.push({ index: index + 1, id: row.id, equity: row.equity_after, drawdown_pct: row.drawdown_pct });
    if (equity <= 0) blown = true;
  }
  const taken = rows.filter((row) => !row.skipped);
  const monetaryRefused = refusals.length > 0;
  const stated = taken.filter((row) => row.monetary === "stated");
  const statedWins = stated.filter((row) => row.net > 0);
  const statedLosses = stated.filter((row) => row.net < 0);
  const grossWins = stated.reduce((total, row) => (row.net_account > 0 ? total + row.net_account : total), 0);
  const grossLosses = Math.abs(stated.reduce((total, row) => (row.net_account < 0 ? total + row.net_account : total), 0));
  const startingBalance = start.starting_balance;
  const rTotal = taken.reduce((total, row) => total + (row.r_net === null || row.r_net === undefined ? 0 : row.r_net), 0);
  const missing = [];
  for (const refusal of refusals) {
    const key = `${refusal.from || "undeclared"}>${refusal.to || "undeclared"}`;
    if (!missing.some((entry) => entry.key === key)) {
      missing.push({ key, from: refusal.from, to: refusal.to, status: refusal.status, problems: refusal.problems });
    }
  }
  const money = (value) => (monetaryRefused ? null : round(value));
  return {
    version: ACCOUNTING_VERSION,
    policy: ACCOUNTING_POLICY,
    currency: accountCurrency,
    sizing: {
      starting_balance: startingBalance,
      risk_per_trade_pct: sizing.risk_per_trade_pct,
      lot_step: sizing.lot_step,
      minimum_lot: sizing.minimum_lot,
      maximum_lot: sizing.maximum_lot,
      rule: sizing.rule
    },
    cost_model: {
      id: schedule.id,
      label: schedule.label,
      label_statement: schedule.label_statement || null
    },
    opening: openingRecord(start),
    // The monetary half is one of two states. `refused` is not zero, and no field below is filled in with one:
    // a reader who sees `refused` knows the R column beside it is all this account can state.
    monetary: {
      status: monetaryRefused ? "refused" : "stated",
      currency: accountCurrency,
      reasons: refusals.map((refusal) => refusal.problems && refusal.problems[0]).filter(Boolean),
      missing,
      conversions: declaredConversions(taken),
      statement: monetaryRefused
        ? "the account cannot be stated in its own currency: at least one trade's PnL currency has no usable declared conversion, and a result is never reported at 1:1. The R column is unaffected."
        : "every filled trade was converted into the account's currency at a declared rate, with the instant that rate was read."
    },
    starting_balance: startingBalance,
    final_equity: money(equity),
    return_pct: monetaryRefused ? null : round(((equity - startingBalance) / startingBalance) * 100, 2),
    peak_equity: money(peak),
    max_drawdown: money(maxDrawdown),
    max_drawdown_pct: monetaryRefused ? null : round(maxDrawdownPct, 2),
    blown,
    trades: rows.length,
    taken: taken.length,
    skipped: rows.length - taken.length,
    wins: statedWins.length,
    losses: statedLosses.length,
    win_rate: stated.length ? round((statedWins.length / stated.length) * 100, 1) : null,
    gross_total: money(grossTotal),
    cost_total: money(costTotal),
    commission_total: money(commissionTotal),
    net_total: money(grossTotal - costTotal),
    cost_drag_pct: monetaryRefused || grossTotal === 0 ? null : round((costTotal / Math.abs(grossTotal)) * 100, 2),
    risked_total: money(riskedTotal),
    // R is currency-free: it is the ratio of the trade's own result to the risk the trade itself carried.
    expectancy_r: taken.length ? round(rTotal / taken.length, 4) : null,
    profit_factor: grossLosses > 0 ? round(grossWins / grossLosses, 2) : null,
    pnl_currency_totals: Object.fromEntries(
      Object.entries(pnlTotals).map(([currency, totals]) => [
        currency,
        {
          gross: round(totals.gross),
          cost: round(totals.cost),
          commission: round(totals.commission),
          net: round(totals.net)
        }
      ])
    ),
    rows,
    equity_curve: curve,
    closed: {
      starting_balance: startingBalance,
      equity: round(equity),
      peak: round(peak),
      max_drawdown: round(maxDrawdown),
      max_drawdown_pct: round(maxDrawdownPct, 3),
      gross_total: grossTotal,
      cost_total: costTotal,
      commission_total: commissionTotal,
      risked_total: riskedTotal,
      wins,
      losses,
      taken: start.taken + stated.length,
      trades: start.trades + rows.length,
      rows_offset: start.rows_offset + rows.length,
      mornings: start.mornings + 1,
      monetary_refused_ever: start.monetary_refused_ever || monetaryRefused,
      pnl_totals: pnlTotals,
      equity_curve: curve
    },
    statement:
      "Equity moves after each filled trade in fill order; drawdown is measured from the running peak, and a trade the risk budget cannot size is skipped with its reason rather than forced to a minimum lot. A trade whose PnL currency has no declared conversion refuses the monetary result instead of being added to the balance at 1:1."
  };
}

/** The state a previous morning ended in, as this call reads it. A corrupt carry is a caller bug, not a result. */
function openingState(opening, sizing) {
  const balance = sizing.starting_balance;
  if (opening === null || opening === undefined) {
    return {
      starting_balance: balance,
      equity: balance,
      peak: balance,
      max_drawdown: 0,
      max_drawdown_pct: 0,
      gross_total: 0,
      cost_total: 0,
      commission_total: 0,
      risked_total: 0,
      wins: 0,
      losses: 0,
      taken: 0,
      trades: 0,
      rows_offset: 0,
      mornings: 0,
      monetary_refused_ever: false,
      pnl_totals: {},
      equity_curve: [{ index: 0, equity: round(balance), drawdown_pct: 0 }]
    };
  }
  if (typeof opening !== "object") throw new Error("an opening account state must be an object");
  const equity = Number(opening.equity);
  if (!Number.isFinite(equity)) {
    throw new Error("an opening account state needs a finite equity; a carried balance is never guessed");
  }
  const number = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
  return {
    starting_balance: number(opening.starting_balance, balance),
    equity,
    peak: number(opening.peak, equity),
    max_drawdown: number(opening.max_drawdown, 0),
    max_drawdown_pct: number(opening.max_drawdown_pct, 0),
    gross_total: number(opening.gross_total, 0),
    cost_total: number(opening.cost_total, 0),
    commission_total: number(opening.commission_total, 0),
    risked_total: number(opening.risked_total, 0),
    wins: number(opening.wins, 0),
    losses: number(opening.losses, 0),
    taken: number(opening.taken, 0),
    trades: number(opening.trades, 0),
    rows_offset: number(opening.rows_offset, 0),
    mornings: number(opening.mornings, 0),
    monetary_refused_ever: opening.monetary_refused_ever === true,
    pnl_totals: opening.pnl_totals && typeof opening.pnl_totals === "object" ? opening.pnl_totals : {},
    equity_curve: Array.isArray(opening.equity_curve) && opening.equity_curve.length
      ? opening.equity_curve.slice()
      : [{ index: 0, equity: round(equity), drawdown_pct: 0 }]
  };
}

/** How the carry-in is reported on a segment, so a reader can see the balance the morning opened at. */
function openingRecord(state) {
  return {
    equity: round(state.equity),
    peak: round(state.peak),
    max_drawdown: round(state.max_drawdown),
    mornings_already_run: state.mornings,
    trades_already_taken: state.taken,
    carried: state.mornings > 0
  };
}

/** The conversions this segment actually used, deduplicated, with their instants. */
function declaredConversions(rows) {
  const used = [];
  for (const row of rows) {
    if (!row.fx || !row.fx.applied) continue;
    const key = `${row.fx.pair}@${row.fx.as_of}`;
    if (used.some((entry) => entry.key === key)) continue;
    used.push({
      key,
      pair: row.fx.pair,
      rate: row.fx.rate,
      factor: row.fx.factor,
      as_of: row.fx.as_of,
      source: row.fx.source,
      from: row.fx.from,
      to: row.fx.to
    });
  }
  return used;
}

/**
 * A trade whose money cannot be stated in the account's currency.
 *
 * The row keeps everything that is currency-free - the prices, the stop distance, the PnL-currency cost of the
 * declared schedule and the two R figures - and states `monetary: "refused"` with the reason, so no reader can
 * mistake a missing rate for a flat trade.
 */
function refusedRow({ index, trade, direction, contractSize, pnlCurrency, accountCurrency, conversion, marketCosts }) {
  const stopDistance = Math.abs(trade.entry - trade.stop);
  const grossPerLot = (trade.exit - trade.entry) * direction * contractSize;
  const costPerLot = (marketCosts.spread_price + marketCosts.slippage_price) * contractSize + marketCosts.commission_per_lot;
  const netPerLot = grossPerLot - costPerLot;
  return {
    index,
    id: trade.id || null,
    market: trade.market || null,
    direction: direction === 1 ? "long" : "short",
    pnl_currency: pnlCurrency,
    account_currency: accountCurrency,
    lots: null,
    entry: trade.entry,
    stop: trade.stop,
    exit: trade.exit,
    stop_distance: round(stopDistance, 6),
    per_lot_gross: round(grossPerLot),
    per_lot_cost: round(costPerLot),
    per_lot_net: round(netPerLot),
    gross_account: null,
    cost_account: null,
    net_account: null,
    r_gross: round(stopDistance > 0 ? (direction === 1 ? (trade.exit - trade.entry) / stopDistance : (trade.entry - trade.exit) / stopDistance) : null, 4),
    r_net: round(stopDistance > 0 ? netPerLot / (stopDistance * contractSize) : null, 4),
    fx: null,
    equity_after: null,
    drawdown: null,
    drawdown_pct: null,
    monetary: "refused",
    reason: (conversion.problems && conversion.problems[0]) || "the trade's money cannot be stated in the account's currency",
    skipped: false
  };
}

/**
 * Adapt frozen path simulations (tests 3 and 4) into the trade rows the account consumes.
 *
 * `pnlCurrency` is the market's own declaration and is copied onto every row rather than defaulted here: the
 * account refuses a monetary result for a row whose PnL currency nobody declared, which is the behaviour that
 * keeps an unlabelled number out of a GBP balance.
 */
function tradesFromPaths(paths, { market, pnlCurrency = null } = {}) {
  const contractSizeFor = (key) => {
    if (key === "XAUUSD") return 100;
    if (key === "BTCUSD") return 1;
    if (key === "NAS100") return 1;
    return 100000;
  };
  return (paths || [])
    .filter((path) => path && path.filled === true && Number.isFinite(path.entry) && Number.isFinite(path.exit))
    .map((path, index) => ({
      id: `${market || path.rule || "path"}-${index + 1}`,
      market,
      direction: path.direction === "short" ? "short" : "long",
      entry: path.entry,
      stop: path.stop,
      exit: path.exit,
      contract_size: contractSizeFor(market),
      pnl_currency: currencyCode(pnlCurrency)
    }));
}

module.exports = {
  ACCOUNTING_VERSION,
  ACCOUNTING_POLICY,
  SIZING,
  COST_MODELS,
  CURRENCY_PATTERN,
  currencyCode,
  normaliseFx,
  convertAmount,
  conversionRecord,
  openingState,
  costSchedule,
  costsFor,
  sizeTrade,
  accountFor,
  tradesFromPaths
};
