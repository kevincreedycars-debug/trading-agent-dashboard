"use strict";

// Guards the execution account: the contract's 1% sizing rule, a labelled cost schedule, equity after each
// fill, drawdown from the running peak, a skipped trade that names what it was missing, and - since the
// accounting pass - the two things that were blurred before it: one balance carried across a whole period,
// and a declared conversion between a market's PnL currency and the account's own.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.join(__dirname, "..");
const accounting = require(path.join(ROOT, "lib", "layer1_backtesting", "execution_accounting"));
const accounts = require(path.join(ROOT, "backtester", "lib", "usd_layer1_backtester", "accounts"));
const contracts = require(path.join(ROOT, "backtester", "lib", "usd_layer1_backtester", "contracts"));
const fixture = require(path.join(ROOT, "data", "usd-layer1-backtester", "fixtures", "execution-accounting-v1.json"));
const panel = require(path.join(ROOT, "data", "usd-layer1-backtester", "run-v1.json"));

/** The fixture is the same-currency case: a USD account trading USD-quoted markets, so nothing is converted. */
const FIXTURE_SIZING = Object.assign({}, accounting.SIZING, { currency: fixture.account_currency });

function run(costs) {
  return accounting.accountFor({ trades: fixture.trades, costs, sizing: FIXTURE_SIZING });
}

/** The GBP account against a USD-quoted market, converted at a declared and dated rate. */
const GBP_POLICY = {
  account_currency: "GBP",
  conversions: [
    {
      pair: "GBPUSD",
      base: "GBP",
      quote: "USD",
      rate: 1.25,
      as_of: "2026-03-30T00:00:00Z",
      source: "declared fixture rate for this test"
    }
  ]
};

const USD_TRADE = {
  id: "eurusd-1",
  market: "EURUSD",
  direction: "long",
  entry: 1.1,
  stop: 1.095,
  exit: 1.125,
  contract_size: 100000,
  pnl_currency: "USD"
};

test("the sizing rule is the contract's own account rule", () => {
  assert.equal(accounting.SIZING.starting_balance, contracts.ACCOUNT.starting_balance);
  assert.equal(accounting.SIZING.starting_balance, 100000);
  assert.equal(accounting.SIZING.risk_per_trade_pct, contracts.ACCOUNT.risk_per_trade_pct);
  assert.equal(accounting.SIZING.risk_per_trade_pct, 1);
  assert.equal(accounting.SIZING.currency, "GBP");
});

test("one authority names the account: the contract, the panel, the demo accounts and the accounting agree", () => {
  // The North Star says GBP 100,000 and 1% of the running balance. The contract is the authority; every
  // other surface reads it. This check would fail if a module retyped a different currency or a
  // different starting balance, which is how two accounts quietly become two different experiments.
  assert.deepEqual(
    Object.keys(contracts.ACCOUNT).sort(),
    ["chronological", "currency", "position_limits", "risk_per_trade_pct", "sizing_rule", "starting_balance"]
  );
  assert.equal(contracts.ACCOUNT.starting_balance, 100000);
  assert.equal(contracts.ACCOUNT.currency, "GBP");
  assert.equal(contracts.ACCOUNT.risk_per_trade_pct, 1);

  assert.equal(accounting.SIZING.starting_balance, contracts.ACCOUNT.starting_balance);
  assert.equal(accounting.SIZING.currency, contracts.ACCOUNT.currency);
  assert.equal(accounting.SIZING.risk_per_trade_pct, contracts.ACCOUNT.risk_per_trade_pct);

  const emptyDemoAccount = accounts.runAccount({ account: accounts.FOUR_ACCOUNTS[0], trades: [] });
  assert.equal(emptyDemoAccount.starting_balance, contracts.ACCOUNT.starting_balance);
  assert.equal(emptyDemoAccount.currency, contracts.ACCOUNT.currency);
  assert.equal(emptyDemoAccount.risk_per_trade_pct, contracts.ACCOUNT.risk_per_trade_pct);

  assert.equal(panel.run.account.starting_balance, contracts.ACCOUNT.starting_balance);
  assert.equal(panel.run.account.currency, contracts.ACCOUNT.currency);
  assert.equal(panel.run.account.risk_per_trade_pct, contracts.ACCOUNT.risk_per_trade_pct);
  assert.equal(panel.run.account.sizing_rule, contracts.ACCOUNT.sizing_rule);
  const replayRow = panel.results.lead_numbers.find((row) => row.key === "trades_replayed");
  assert.ok(replayRow, "the panel must carry the replay lead number");
  const accountLabel = `${
    contracts.ACCOUNT.currency === "GBP" ? "£" : `${contracts.ACCOUNT.currency} `
  }${contracts.ACCOUNT.starting_balance.toLocaleString("en-GB")} account`;
  assert.ok(
    replayRow.note.includes(accountLabel),
    `the panel's account note must read the contract, expected ${accountLabel} in: ${replayRow.note}`
  );
});

test("the labelled fixture reproduces every hand-checked row and the summary", () => {
  const account = run("fixture_costs");
  const expected = fixture.expected;
  assert.equal(account.taken, expected.taken);
  assert.equal(account.skipped, expected.skipped);
  assert.equal(account.final_equity, expected.final_equity);
  assert.equal(account.return_pct, expected.return_pct);
  assert.equal(account.max_drawdown, expected.max_drawdown);
  assert.equal(account.max_drawdown_pct, expected.max_drawdown_pct);
  assert.equal(account.expectancy_r, expected.expectancy_r);
  assert.equal(account.profit_factor, expected.profit_factor);
  assert.equal(account.gross_total, expected.gross_total);
  assert.equal(account.cost_total, expected.cost_total);
  assert.equal(account.cost_drag_pct, expected.cost_drag_pct);
  for (const row of expected.rows) {
    const actual = account.rows.find((entry) => entry.id === row.id);
    assert.ok(actual, `${row.id} must be in the account`);
    for (const field of Object.keys(row)) {
      assert.equal(actual[field], row[field], `${row.id}.${field}`);
    }
  }
  assert.equal(account.cost_model.id, "fixture_costs");
  assert.match(account.cost_model.label_statement, /not a broker schedule/);
});

test("the trade with no stop distance is skipped with its reason, not sized to the minimum lot", () => {
  const account = run("fixture_costs");
  const skipped = account.rows.find((row) => row.id === "btc-no-stop");
  assert.equal(skipped.skipped, true);
  assert.match(skipped.reason, /no stop distance/);
});

test("a zero cost schedule is labelled gross and differs from the fixture schedule", () => {
  const gross = run("zero");
  assert.equal(gross.cost_model.id, "zero");
  assert.match(gross.cost_model.label_statement, /gross/);
  assert.equal(gross.cost_total, 0);
  assert.equal(gross.final_equity, 109150);
  assert.notEqual(gross.final_equity, run("fixture_costs").final_equity);
});

test("an account that goes below zero stops and is reported as blown", () => {
  const blown = accounting.accountFor({
    trades: [
      { id: "crash", market: "BTCUSD", direction: "short", entry: 50000, stop: 50500, exit: 120000, contract_size: 1, pnl_currency: "GBP" },
      { id: "after", market: "EURUSD", direction: "long", entry: 1.1, stop: 1.095, exit: 1.2, contract_size: 100000, pnl_currency: "GBP" }
    ],
    costs: "zero"
  });
  assert.equal(blown.blown, true);
  assert.equal(blown.rows[1].skipped, true);
  assert.match(blown.rows[1].reason, /already below zero/);
});

test("a risk budget too small for the minimum lot is skipped rather than forced", () => {
  const small = accounting.accountFor({
    sizing: Object.assign({}, accounting.SIZING, { starting_balance: 50 }),
    trades: [{ market: "EURUSD", direction: "long", entry: 1.1, stop: 1.095, exit: 1.2, contract_size: 100000, pnl_currency: "GBP" }],
    costs: "zero"
  });
  assert.equal(small.taken, 0);
  assert.equal(small.skipped, 1);
  assert.match(small.rows[0].reason, /minimum lot/);
});

test("the PnL currency is copied from the market declaration, never filled in here", () => {
  const trades = accounting.tradesFromPaths(
    [{ rule: "full_5r", filled: true, direction: "long", entry: 1.1, stop: 1.095, exit: 1.125 }],
    { market: "EURUSD", pnlCurrency: "USD" }
  );
  assert.equal(trades[0].pnl_currency, "USD");
  // A market that names none produces a row the account refuses to price, rather than a row silently priced in
  // the account's own currency.
  const undeclared = accounting.tradesFromPaths(
    [{ rule: "full_5r", filled: true, direction: "long", entry: 1.1, stop: 1.095, exit: 1.125 }],
    { market: "EURUSD" }
  );
  assert.equal(undeclared[0].pnl_currency, null);
  const refused = accounting.accountFor({ trades: undeclared, costs: "fixture_costs" });
  assert.equal(refused.monetary.status, "refused");
  assert.match(refused.monetary.reasons[0], /PnL currency is undeclared/);
});

test("the same-currency case converts nothing and says so instead of quoting a 1:1 rate", () => {
  // Every row of the fixture is priced in the account's own currency. The factor is exactly 1 because there is
  // nothing to convert - `basis: same_currency` - and the account states that rather than showing `rate: 1`,
  // which would be indistinguishable from an undeclared rate being applied.
  const account = run("fixture_costs");
  assert.equal(account.currency, "USD");
  assert.equal(account.monetary.status, "stated");
  for (const row of account.rows.filter((entry) => !entry.skipped)) {
    assert.deepEqual(row.fx, { basis: "same_currency", from: "USD", to: "USD", factor: 1, applied: false });
    assert.equal(row.net_account, row.net);
  }
  assert.deepEqual(account.monetary.conversions, []);
});


test("the cross-currency case converts a trade's dollars into the account's pounds at the declared rate", () => {
  // Hand arithmetic for the GBP account. GBPUSD is declared at 1.25, so GBP 100,000 is USD 125,000 at the fill.
  // 1% of that is USD 1,250 of risk; the stop is 0.0050 on 100,000 units = USD 500 per lot, so 2.50 lots.
  // A 0.0250 move is USD 0.0250 x 100,000 x 2.50 = USD 6,250 gross. Costs from the fixture schedule:
  // (0.00012 + 0.00002) x 100,000 x 2.50 = USD 35, plus 4 x 2.50 = USD 10 commission, so USD 45.
  // Net USD 6,205 at 1.25 is GBP 4,964, and R is 6,205 / 1,250 = 4.964 - the same R as the same-currency case,
  // because R is a ratio of the trade's own geometry and never depends on the rate.
  const account = accounting.accountFor({
    trades: [USD_TRADE],
    costs: "fixture_costs",
    fx: GBP_POLICY,
    at: "2026-03-30T05:00:00Z"
  });
  assert.equal(account.currency, "GBP");
  assert.equal(account.monetary.status, "stated");
  const row = account.rows[0];
  assert.equal(row.lots, 2.5);
  assert.equal(row.pnl_currency, "USD");
  assert.equal(row.account_currency, "GBP");
  assert.equal(row.risk_amount_pnl, 1250);
  assert.equal(row.risk_amount, 1000);
  assert.equal(row.gross, 6250);
  assert.equal(row.cost, 45);
  assert.equal(row.net, 6205);
  assert.deepEqual(row.fx, {
    basis: "declared_conversion",
    from: "USD",
    to: "GBP",
    pair: "GBPUSD",
    rate: 1.25,
    factor: 0.8,
    as_of: "2026-03-30T00:00:00Z",
    converted_at: "2026-03-30T05:00:00Z",
    source: "declared fixture rate for this test",
    applied: true
  });
  assert.equal(row.net_account, 4964);
  assert.equal(row.r_net, 4.964);
  assert.equal(account.final_equity, 104964);
  assert.equal(account.return_pct, 4.96);
  assert.equal(account.pnl_currency_totals.USD.gross, 6250);
  assert.deepEqual(account.monetary.conversions.map((entry) => `${entry.pair}@${entry.as_of}`), [
    "GBPUSD@2026-03-30T00:00:00Z"
  ]);
});

test("a missing conversion refuses the money and keeps the R, and never falls back to 1:1", () => {
  const account = accounting.accountFor({ trades: [USD_TRADE], costs: "fixture_costs", at: "2026-03-30T05:00:00Z" });
  assert.equal(account.monetary.status, "refused");
  assert.deepEqual(account.monetary.missing.map((entry) => `${entry.from}>${entry.to}`), ["USD>GBP"]);
  assert.match(account.monetary.reasons[0], /never stated at 1:1/);
  // Nothing monetary is stated - not zero, and not the unconverted number.
  for (const field of [
    "final_equity",
    "return_pct",
    "peak_equity",
    "max_drawdown",
    "max_drawdown_pct",
    "gross_total",
    "cost_total",
    "net_total",
    "cost_drag_pct",
    "risked_total"
  ]) {
    assert.equal(account[field], null, `${field} must be null when the money is refused`);
  }
  const row = account.rows[0];
  assert.equal(row.monetary, "refused");
  assert.equal(row.lots, null);
  assert.equal(row.net_account, null);
  assert.equal(row.equity_after, null);
  // The R column is the trade's own geometry and survives: gross 5R, and 18 USD of cost per lot against a
  // 500 USD stop on one lot is 0.036R.
  assert.equal(row.r_gross, 5);
  assert.equal(row.r_net, 4.964);
  assert.equal(row.per_lot_cost, 18);
  assert.equal(account.expectancy_r, 4.964);

  // A GBP-quoted market against a GBP account is not a refused conversion: it is the same currency.
  const sameCurrency = accounting.accountFor({
    trades: [Object.assign({}, USD_TRADE, { pnl_currency: "GBP" })],
    costs: "fixture_costs"
  });
  assert.equal(sameCurrency.monetary.status, "stated");
});

test("a rate is bound to the trade it priced: not before it was read, and the latest at or before wins", () => {
  const later = {
    account_currency: "GBP",
    conversions: [
      { pair: "GBPUSD", base: "GBP", quote: "USD", rate: 1.25, as_of: "2026-03-31T00:00:00Z", source: "read the day after" }
    ]
  };
  const tooEarly = accounting.accountFor({ trades: [USD_TRADE], costs: "fixture_costs", fx: later, at: "2026-03-30T05:00:00Z" });
  assert.equal(tooEarly.monetary.status, "refused");
  assert.match(tooEarly.monetary.reasons[0], /as of 2026-03-30T05:00:00Z or earlier/);

  const twoRates = {
    account_currency: "GBP",
    conversions: [
      { pair: "GBPUSD", base: "GBP", quote: "USD", rate: 1.25, as_of: "2026-03-30T00:00:00Z", source: "the first morning" },
      { pair: "GBPUSD", base: "GBP", quote: "USD", rate: 1.3, as_of: "2026-03-31T00:00:00Z", source: "the second morning" }
    ]
  };
  const first = accounting.accountFor({ trades: [USD_TRADE], costs: "fixture_costs", fx: twoRates, at: "2026-03-30T05:00:00Z" });
  const second = accounting.accountFor({ trades: [USD_TRADE], costs: "fixture_costs", fx: twoRates, at: "2026-03-31T05:00:00Z" });
  assert.equal(first.rows[0].fx.rate, 1.25);
  assert.equal(first.rows[0].net_account, 4964);
  assert.equal(second.rows[0].fx.rate, 1.3);
  // At 1.30 the same 1% of GBP 100,000 is USD 1,300 of risk, so 2.60 lots and a gross of USD 6,500; costs are
  // 0.00014 x 100,000 x 2.60 = USD 36.40 plus 4 x 2.60 = USD 10.40, so USD 46.80, and net USD 6,453.20 at 1.30
  // is GBP 4,964 - the rate scaled the risk and the reward alike, which is why R is unchanged at 4.964.
  assert.equal(second.rows[0].lots, 2.6);
  assert.equal(second.rows[0].gross, 6500);
  assert.equal(second.rows[0].cost, 46.8);
  assert.equal(second.rows[0].net_account, 4964);
  assert.equal(second.rows[0].r_net, 4.964);

  // Several rates with no instant to choose between them is a refusal, not a guess.
  const undated = accounting.accountFor({ trades: [USD_TRADE], costs: "fixture_costs", fx: twoRates });
  assert.equal(undated.monetary.status, "refused");
  assert.match(undated.monetary.reasons[0], /no instant was given to choose one/);

  // A declared rate with no instant of its own cannot be bound to a run at all.
  const unbound = accounting.accountFor({
    trades: [USD_TRADE],
    costs: "fixture_costs",
    fx: { account_currency: "GBP", conversions: [{ pair: "GBPUSD", base: "GBP", quote: "USD", rate: 1.25, source: "undated" }] },
    at: "2026-03-30T05:00:00Z"
  });
  assert.equal(unbound.monetary.status, "refused");
  assert.match(unbound.monetary.reasons[0], /no as_of instant/);
});

test("the balance is carried: the next morning sizes off what the last one left", () => {
  // Two mornings of the same trade. The first sizes 1% of GBP 100,000 = GBP 1,000 and ends at GBP 104,964.
  // The second opens at 104,964 and sizes 1% of *that*: GBP 1,049.64 -> USD 1,312.05 -> 2.62 lots at USD 500 per
  // lot (2.6241 raw, floored to the 0.01 step). Gross 0.0250 x 100,000 x 2.62 = USD 6,550; cost
  // 0.00014 x 100,000 x 2.62 = USD 36.68 plus 4 x 2.62 = USD 10.48, so USD 47.16; net USD 6,502.84 at 1.25 is
  // GBP 5,202.27, and the account closes at GBP 110,166.27. Sizing the second morning off the starting balance
  // instead would produce 2.50 lots and GBP 4,964 - the error this carry exists to remove.
  const first = accounting.accountFor({ trades: [USD_TRADE], costs: "fixture_costs", fx: GBP_POLICY, at: "2026-03-30T05:00:00Z" });
  const second = accounting.accountFor({
    trades: [USD_TRADE],
    costs: "fixture_costs",
    fx: GBP_POLICY,
    at: "2026-03-30T05:00:00Z",
    opening: first.closed
  });
  assert.equal(first.final_equity, 104964);
  assert.equal(second.opening.equity, 104964);
  assert.equal(second.opening.carried, true);
  assert.equal(second.opening.mornings_already_run, 1);
  assert.equal(second.rows[0].lots, 2.62);
  // The budget was GBP 1,049.64; the 0.01 lot step leaves GBP 1,048 actually risked (2.62 lots x USD 500 x 0.8).
  assert.equal(second.rows[0].risk_amount, 1048);
  assert.equal(second.rows[0].gross, 6550);
  assert.equal(second.rows[0].cost, 47.16);
  assert.equal(second.rows[0].net_account, 5202.27);
  assert.equal(second.final_equity, 110166.27);
  // The carry also carries the counts, the peak and the drawdown: one period, not two separate ones.
  assert.equal(second.closed.mornings, 2);
  assert.equal(second.closed.taken, 2);
  assert.equal(second.starting_balance, 100000);
  assert.equal(second.return_pct, 10.17);
  assert.equal(second.rows[0].index, 1);
  assert.equal(second.equity_curve.length, 3);
  // The carried state is exactly what a caller hands back in, so a corrupt carry is refused rather than guessed.
  assert.throws(() => accounting.accountFor({ trades: [], opening: { equity: "not a number" } }), /finite equity/);
});

test("path simulations can be handed to the account without retyping their prices", () => {
  const trades = accounting.tradesFromPaths([
    { rule: "full_5r", filled: true, direction: "long", entry: 1.1, stop: 1.095, exit: 1.125 },
    { rule: "full_5r", filled: false, outcome: "no_fill" }
  ], { market: "EURUSD", pnlCurrency: "USD" });
  assert.equal(trades.length, 1);
  assert.equal(trades[0].contract_size, 100000);
  assert.equal(trades[0].direction, "long");
  assert.equal(trades[0].pnl_currency, "USD");
});
