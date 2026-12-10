"use strict";

/**
 * Both frozen path rules, executed.
 *
 * The claim under test is that tests 3 and 4 are *runnable*, not merely described: a morning that declares a
 * pre-setup ladder and a tape is walked by both rules through the controller, and the entry, the exit, the R and the
 * account that come back are the ones the declared geometry implies. Every expectation below is arithmetic done by
 * hand from the fixture, in the comment next to it, rather than copied from a previous run.
 *
 * The fixture is loaded, not retyped: `backtester/fixtures/engine-demo/trade-path-dataset-v1.json` is the only source
 * of the levels, the setups and the candles. A synthetic tape is a worked example and says so - it is not a measured
 * result, and the labels travel with the record.
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const tradePaths = require("../lib/layer1_engine/trade_path_run");
const testModules = require("../../lib/layer1_backtesting/test_modules");
const cli = require("../scripts/run_l1_engine");

const ROOT = path.join(__dirname, "..", "..");
const FIXTURE = JSON.parse(
  fs.readFileSync(path.join(ROOT, "backtester", "fixtures", "engine-demo", "trade-path-dataset-v1.json"), "utf8")
);
// The market's own declaration, exactly as the dataset's matrix states it. `pnl_currency` is not optional: the
// account refuses to price a market that cannot say what currency its money is in.
const EURUSD = { key: "EURUSD", usd_bullish_predicts: "DOWN", pnl_currency: "USD" };
const CUTOFF = "2026-03-30T04:00:00.000Z";
const ENDPOINT = "2026-03-31T04:00:00.000Z";

/** One session of the fixture, with the resolved window the controller would pass. */
function sessionAt(date) {
  return FIXTURE.sessions.find((session) => session.date === date);
}

function byId(record, id) {
  return record.decisions.flatMap((decision) => decision.tests.trade_paths.modules).find((module) => module.id === id);
}

/**
 * Walk one module over one fixture morning, with the dataset's own accounting declaration and the morning's own
 * cutoff, which is what the controller does. A path-level check that passed no declaration would be checking the
 * refusal path by accident.
 */
function walk(modules, session, options = {}) {
  return tradePaths.runSessionTradePaths({
    modules: modules.map((id) => testModules.byId(id)),
    session,
    marketDefinitions: [EURUSD],
    callDirection: session.saved_inputs && session.saved_inputs.broad_dollar_d5_pct > 0 ? "BULLISH" : "BEARISH",
    window: {
      cutoff_at_utc: session.cutoff_at_utc,
      endpoint_at_utc: session.date === "2026-03-30" ? ENDPOINT : "2026-04-01T04:00:00.000Z"
    },
    accounting: FIXTURE.accounting,
    ...options
  });
}

function modulePaths(date, id) {
  return walk([id], sessionAt(date));
}

const candle = (time, open, high, low, close) => ({ time_utc: time, open, high, low, close });

/** Run the CLI in-process without its JSON document on this suite's output. */
function quietly(action) {
  const original = console.log;
  console.log = () => {};
  try {
    return action();
  } finally {
    console.log = original;
  }
}

test("both frozen rules walk the declared ladder and reach the R their own geometry declares", () => {
  // 30 March: BULLISH call, so EURUSD (usd_bullish_predicts DOWN) is traded short. Entry 1.1020, stop 1.1030, one R is
  // 0.0010. The 5R target is 1.0970 and the 3R target is 1.0990, and both are printed inside the session.
  const full = modulePaths("2026-03-30", "l2l_full_5r").modules[0];
  assert.equal(full.simulation, "full_5r");
  assert.deepEqual(full.rule, { target_r: 5, stop_r: 1, ladder: "original_levels" });
  assert.equal(full.setups_declared, 1);
  assert.equal(full.paths.length, 1);
  const fullPath = full.paths[0];
  assert.deepEqual([fullPath.market, fullPath.direction, fullPath.direction_source], ["EURUSD", "short", "call_and_market_sign"]);
  assert.equal(fullPath.outcome, "target");
  assert.equal(fullPath.entry, 1.102);
  assert.ok(Math.abs(fullPath.exit - 1.097) < 1e-9, `5R target, received ${fullPath.exit}`);
  assert.equal(fullPath.r_gross, 5);
  assert.equal(fullPath.candles_held, 3);
  assert.equal(fullPath.session.window_hours, 24);
  assert.deepEqual(full.summary, {
    paths: 1,
    target: 1,
    stop: 0,
    open: 0,
    no_fill: 0,
    resolved: 1,
    hit_rate: 1,
    note:
      "Only filled paths that reached a target or a stop enter the hit rate; no_fill and open are reported beside " +
      "it, never inside it."
  });

  // The half-grid inserts the midpoint between 1.1020 and 1.1040, and its 3R target is 1.0990 - reached one bar
  // earlier than the 5R target, so the two geometries give different exits on the same tape. The midpoint is
  // computed, not typed in, so it arrives as 1.1030000000000002 in IEEE arithmetic; the ladder comparison is done at
  // six decimals for exactly that reason, and a setup armed on the declared 1.1030 is still on the ladder.
  const half = modulePaths("2026-03-30", "l2l_half_3r").modules[0];
  assert.deepEqual(half.rule, { target_r: 3, stop_r: 1, ladder: "levels_plus_midpoints" });
  assert.deepEqual(half.ladders.map((row) => row.market), ["EURUSD"]);
  assert.deepEqual(half.ladders[0].ladder.map((level) => Math.round(level * 1e6) / 1e6), [1.1, 1.101, 1.102, 1.103, 1.104]);
  assert.equal(tradePaths.onLadder(half.ladders[0].ladder, 1.103), true);
  assert.ok(Math.abs(half.paths[0].exit - 1.099) < 1e-9, `3R target, received ${half.paths[0].exit}`);
  assert.equal(half.paths[0].r_gross, 3);
  assert.equal(half.paths[0].candles_held, 2);

  // 31 March: BEARISH call, so the same ladder is traded long. The 3R target prints, the 5R target never does and the
  // stop does, which is the whole point of keeping the two rules apart.
  const nextFull = modulePaths("2026-03-31", "l2l_full_5r").modules[0];
  const nextPath = nextFull.paths[0];
  assert.deepEqual([nextPath.direction, nextPath.outcome], ["long", "stop"]);
  assert.equal(nextPath.exit, 1.101);
  assert.equal(nextPath.r_gross, -1);
  assert.equal(nextPath.conservative, false);
  assert.equal(nextFull.summary.hit_rate, 0);
  const nextHalf = modulePaths("2026-03-31", "l2l_half_3r").modules[0];
  assert.equal(nextHalf.paths[0].outcome, "target");
  assert.ok(Math.abs(nextHalf.paths[0].exit - 1.105) < 1e-9);
  assert.equal(nextHalf.paths[0].r_gross, 3);
});

test("the account sizes at 1% of the running balance, converts at the declared rate and charges the schedule once", () => {
  // Hand arithmetic for 30 March, 5R, in the account's own currency. The account is GBP and the trade's money is
  // USD, and the dataset declares GBPUSD at 1.25 for this morning.
  //   balance GBP 100,000 -> USD 125,000 at the fill; 1% of that is USD 1,250 of risk.
  //   the stop is 0.0010 on 100,000 units = USD 100 per lot, so 12.50 lots - and GBP 1,000 actually risked,
  //   which is 1% of the GBP balance, as contracts.ACCOUNT.sizing_rule requires.
  //   gross 5R = USD 6,250. Costs from the EURUSD fixture schedule: spread 0.00012 + slippage 0.00002 charged
  //   once over 100,000 x 12.50 = USD 175, and round-turn commission 4 per lot x 12.50 = USD 50; so USD 225.
  //   net USD 6,025, divided by 1.25 = GBP 4,820, and R is 6,025 / 1,250 = 4.82 - the same R as a gross figure
  //   because R never sees the rate.
  const full = modulePaths("2026-03-30", "l2l_full_5r").modules[0];
  const account = full.account;
  assert.equal(account.cost_model.id, "fixture_costs");
  assert.equal(account.currency, "GBP");
  assert.equal(account.monetary.status, "stated");
  assert.equal(account.starting_balance, 100000);
  assert.equal(account.opening.equity, 100000);
  assert.equal(account.opening.carried, false);
  assert.equal(account.trades, 1);
  const row = account.rows[0];
  assert.equal(row.lots, 12.5);
  assert.equal(row.pnl_currency, "USD");
  assert.equal(row.account_currency, "GBP");
  assert.equal(row.risk_amount, 1000);
  assert.equal(row.risk_amount_pnl, 1250);
  assert.equal(row.gross, 6250);
  assert.equal(row.spread_cost, 175);
  assert.equal(row.commission, 50);
  assert.equal(row.cost, 225);
  assert.equal(row.net, 6025);
  assert.equal(row.net_account, 4820);
  assert.equal(row.r_net, 4.82);
  assert.equal(row.fx.pair, "GBPUSD");
  assert.equal(row.fx.rate, 1.25);
  assert.equal(row.fx.as_of, "2026-03-30T04:00:00Z");
  assert.equal(row.fx.converted_at, CUTOFF);
  assert.equal(account.final_equity, 104820);
  // The path itself is gross: charging the spread in the rule and again in the account would halve the result.
  assert.equal(full.paths[0].r_gross, 5);
  assert.equal(full.paths[0].r_net, 5);

  // 30 March, 3R: same sizing, same USD 225 of cost, so 3,750 gross becomes USD 3,525 = GBP 2,820.
  const half = modulePaths("2026-03-30", "l2l_half_3r").modules[0];
  assert.deepEqual(
    [half.account.rows[0].lots, half.account.rows[0].net, half.account.rows[0].net_account, half.account.final_equity],
    [12.5, 3525, 2820, 102820]
  );

  // 31 March, the stop, on the second morning's declared rate of 1.30:
  //   balance opens at GBP 104,820 -> USD 136,266; 1% is USD 1,362.66; the stop distance is 1.1020 - 1.1010,
  //   which floats a hair under 0.0010, so the budget steps *down* to 13.62 lots rather than up to 13.63.
  //   gross -1R = USD -1,362; costs 0.00014 x 100,000 x 13.62 = USD 190.68 plus 4 x 13.62 = USD 54.48, so
  //   USD 245.16; net USD -1,607.16 divided by 1.30 = GBP -1,236.28, and the account closes at GBP 103,583.72.
  const first = modulePaths("2026-03-30", "l2l_full_5r");
  const carried = walk(["l2l_full_5r"], sessionAt("2026-03-31"), { openingAccounts: first.accounts });
  const stopped = carried.modules[0];
  const second = stopped.account;
  assert.equal(second.opening.equity, 104820);
  assert.equal(second.opening.carried, true);
  assert.equal(second.rows[0].fx.rate, 1.3);
  const stoppedRow = second.rows[0];
  assert.equal(stoppedRow.lots, 13.62);
  assert.equal(stoppedRow.gross, -1362);
  assert.equal(stoppedRow.cost, 245.16);
  assert.equal(stoppedRow.net, -1607.16);
  assert.equal(stoppedRow.net_account, -1236.28);
  assert.equal(second.final_equity, 103583.72);
  assert.equal(second.max_drawdown, 1236.28);
  assert.equal(stoppedRow.r_net, -1.18);
  // Every row is recomputable: net is gross less the declared cost, net_account is net at the row's own rate,
  // and r_net is net over the risk the trade carried.
  for (const entry of [account, half.account, second].flatMap((each) => each.rows)) {
    assert.ok(Math.abs(entry.net - (entry.gross - entry.cost)) < 0.005);
    assert.ok(Math.abs(entry.net_account - entry.net * entry.fx.factor) < 0.005);
    assert.ok(Math.abs(entry.r_net - Math.round((entry.net / entry.risk_amount_pnl) * 10000) / 10000) < 1e-9);
  }
});

test("a market that cannot say what currency its money is in refuses the money and keeps the R", () => {
  // The same morning and the same tape, walked with a market definition that declares no PnL currency and a
  // dataset that declares no conversion. The geometry is untouched - the entry, the exit and the R are the same
  // numbers - and no balance is invented for them.
  const record = tradePaths.runSessionTradePaths({
    modules: [testModules.byId("l2l_full_5r")],
    session: sessionAt("2026-03-30"),
    marketDefinitions: [{ key: "EURUSD", usd_bullish_predicts: "DOWN" }],
    callDirection: "BULLISH",
    window: { cutoff_at_utc: CUTOFF, endpoint_at_utc: ENDPOINT }
  });
  const module = record.modules[0];
  assert.equal(module.paths.length, 1);
  assert.equal(module.paths[0].outcome, "target");
  assert.deepEqual(module.undeclared_pnl_currency, ["EURUSD"]);
  const account = module.account;
  assert.equal(account.monetary.status, "refused");
  assert.match(account.monetary.reasons[0], /PnL currency is undeclared/);
  assert.equal(account.final_equity, null);
  assert.equal(account.rows[0].lots, null);
  assert.equal(account.rows[0].r_gross, 5);
  assert.equal(account.rows[0].r_net, 4.82);
  // The carry the morning hands back is still a state - a refused one - so the next morning cannot quietly
  // restart from a balance nobody measured.
  assert.equal(record.accounts.l2l_full_5r.monetary_refused_ever, true);
  assert.equal(record.account_policy.conversions_declared, 0);
});

test("a gap through the stop exits at the open, and a stop touched with the target in one candle is the stop", () => {
  const gapped = tradePaths.runSessionTradePaths({
    modules: [testModules.byId("l2l_full_5r")],
    session: {
      date: "2026-03-30",
      cutoff_at_utc: CUTOFF,
      trade_paths: {
        markets: ["EURUSD"],
        EURUSD: {
          levels: [1.1, 1.102, 1.104],
          setups: [{ entry: 1.102, stop: 1.103 }],
          // The fill bar, then a bar that opens beyond the short's stop: the exit is the open, which is worse than
          // the stop price, and the account must show that rather than the stop.
          candles: [candle("2026-03-30T04:00:00Z", 1.1015, 1.1025, 1.1014, 1.1021), candle("2026-03-30T04:05:00Z", 1.1036, 1.1038, 1.1032, 1.1034)]
        }
      }
    },
    marketDefinitions: [EURUSD],
    callDirection: "BULLISH",
    accounting: FIXTURE.accounting,
    window: { cutoff_at_utc: CUTOFF, endpoint_at_utc: ENDPOINT }
  });
  const path = gapped.modules[0].paths[0];
  assert.equal(path.outcome, "stop");
  assert.equal(path.exit, 1.1036);
  assert.ok(path.r_gross < -1, `a gap is worse than one R, received ${path.r_gross}`);
  assert.ok(gapped.modules[0].account.rows[0].net < -1000);

  const bothTouched = tradePaths.runSessionTradePaths({
    modules: [testModules.byId("l2l_full_5r")],
    session: {
      date: "2026-03-30",
      cutoff_at_utc: CUTOFF,
      trade_paths: {
        markets: ["EURUSD"],
        EURUSD: {
          levels: [1.1, 1.102, 1.104],
          setups: [{ entry: 1.102, stop: 1.103 }],
          candles: [candle("2026-03-30T04:00:00Z", 1.1015, 1.1035, 1.0965, 1.1034)]
        }
      }
    },
    marketDefinitions: [EURUSD],
    callDirection: "BULLISH",
    window: { cutoff_at_utc: CUTOFF, endpoint_at_utc: ENDPOINT }
  });
  const contested = bothTouched.modules[0].paths[0];
  assert.equal(contested.outcome, "stop");
  assert.equal(contested.first_event, "stop_and_target_same_candle");
  assert.equal(contested.conservative, true);
  assert.equal(contested.r_gross, -1);
});

test("a setup off the ladder, or one that contradicts the call, is refused with both sides named", () => {
  const base = {
    date: "2026-03-30",
    cutoff_at_utc: CUTOFF,
    trade_paths: {
      markets: ["EURUSD"],
      EURUSD: {
        levels: [1.1, 1.102, 1.104],
        setups: [
          { entry: 1.1025, stop: 1.103 }, // not one of the original lines: the 5R ladder is not widened to meet it
          { entry: 1.102, stop: 1.103, direction: "long" }, // the BULLISH call predicts a short here
          { entry: 1.102, stop: 1.103, direction: "sideways" },
          { entry: 1.102, stop: 1.101 }, // correct side for a short? no: a short stop must sit above its entry
          { entry: 1.102, stop: 1.103 } // the one setup that is walkable
        ],
        candles: [candle("2026-03-30T04:00:00Z", 1.1015, 1.1025, 1.1014, 1.1018)]
      }
    }
  };
  const record = tradePaths.runSessionTradePaths({
    modules: [testModules.byId("l2l_full_5r")],
    session: base,
    marketDefinitions: [EURUSD],
    callDirection: "BULLISH",
    window: { cutoff_at_utc: CUTOFF, endpoint_at_utc: ENDPOINT }
  });
  const module = record.modules[0];
  assert.equal(module.setups_declared, 5);
  assert.deepEqual(module.refusals.map((entry) => entry.code), [
    "entry_not_on_ladder",
    "direction_mismatch",
    "direction_invalid",
    "path_refused"
  ]);
  assert.match(module.refusals[0].problem, /1\.1025 is not one of the original_levels lines/);
  assert.match(module.refusals[1].problem, /declared long but the BULLISH call on this asset predicts short/);
  assert.match(module.refusals[3].problem, /a long stop must sit below its entry and a short stop above it/);
  // One refusal never hides the other setups: the fifth is walked, and the summary counts one path, not five.
  assert.equal(module.paths.length, 1);
  assert.equal(module.summary.paths, 1);
  assert.equal(module.summary.open, 1);

  // With no call and no declared direction there is nothing to derive the direction from, so nothing is walked.
  const noCall = tradePaths.runSessionTradePaths({
    modules: [testModules.byId("l2l_full_5r")],
    session: base,
    marketDefinitions: [EURUSD],
    callDirection: "NO_CALL",
    window: { cutoff_at_utc: CUTOFF, endpoint_at_utc: ENDPOINT }
  });
  assert.deepEqual(noCall.modules[0].refusals.map((entry) => entry.code), [
    "no_direction",
    "path_refused",
    "direction_invalid",
    "no_direction",
    "no_direction"
  ]);
  assert.equal(noCall.modules[0].paths.length, 0);
  assert.equal(noCall.modules[0].account, null);
  assert.match(noCall.modules[0].note, /no setup on this morning's declared ladder could be walked/);
});

test("a tape with no setups walks nothing, instead of choosing a level for you", () => {
  const record = tradePaths.runSessionTradePaths({
    modules: [testModules.byId("l2l_full_5r"), testModules.byId("l2l_half_3r")],
    session: {
      date: "2026-03-30",
      cutoff_at_utc: CUTOFF,
      // Exactly the shape `tests/test_modules.test.js` uses to prove a module's *state* becomes `scored`: a tape and
      // no ladder. The state is a statement about data; the execution is empty, and both are reported.
      trade_paths: { markets: ["EURUSD"], EURUSD: { candles: [candle("2026-03-30T04:00:00Z", 1.1, 1.11, 1.09, 1.105)] } }
    },
    marketDefinitions: [EURUSD],
    callDirection: "BULLISH",
    window: { cutoff_at_utc: CUTOFF, endpoint_at_utc: ENDPOINT }
  });
  assert.equal(record.paths, 0);
  for (const module of record.modules) {
    assert.equal(module.setups_declared, 0);
    assert.deepEqual(module.markets, []);
    assert.equal(module.account, null);
    assert.equal(module.summary.paths, 0);
    assert.equal(module.summary.hit_rate, null);
  }
  // No tape at all, or no selected path module, adds no block: the decision is exactly what it was before.
  assert.equal(tradePaths.runSessionTradePaths({ modules: [testModules.byId("l2l_full_5r")], session: { date: "2026-03-30" } }), null);
  assert.equal(
    tradePaths.runSessionTradePaths({
      modules: [testModules.byId("four_markets")],
      session: { date: "2026-03-30", cutoff_at_utc: CUTOFF, trade_paths: { markets: [] } }
    }),
    null
  );
});

test("the session bound drops a bar at the following 05:00, so a target printed after it is not a target", () => {
  const bounded = tradePaths.runSessionTradePaths({
    modules: [testModules.byId("l2l_full_5r")],
    session: {
      date: "2026-03-30",
      cutoff_at_utc: CUTOFF,
      trade_paths: {
        markets: ["EURUSD"],

        EURUSD: {
          levels: [1.1, 1.102, 1.104],
          setups: [{ entry: 1.102, stop: 1.103 }],
          candles: [
            candle("2026-03-30T04:00:00Z", 1.1015, 1.1025, 1.1014, 1.1021),
            // The following session's first bar: it reaches the 5R target and must not be simulated.
            candle("2026-03-31T04:00:00Z", 1.1012, 1.09, 1.0899, 1.09)
          ]
        }
      }
    },
    marketDefinitions: [EURUSD],
    callDirection: "BULLISH",
    window: { cutoff_at_utc: CUTOFF, endpoint_at_utc: ENDPOINT }
  });
  const path = bounded.modules[0].paths[0];
  assert.equal(path.outcome, "open");
  assert.equal(path.closed_at_session_end, true);
  assert.equal(path.session_bound.dropped_at_or_after_endpoint, 1);
  assert.equal(path.session_bound.candles_in_session, 1);
  assert.equal(bounded.modules[0].summary.target, 0);
  assert.equal(bounded.modules[0].summary.open, 1);
  assert.equal(bounded.session.window_hours, 24);
  assert.equal(bounded.session.cutoff_at_utc, CUTOFF);
  assert.equal(bounded.session.endpoint_at_utc, ENDPOINT);
});

test("a new test module is registered, selected, executed, saved, reopened and analysed through the same interface", () => {
  // Extensibility is not a claim about the four agreed modules; it is a claim that a *fifth* module can join without
  // editing the controller. The probe is declared in `test_modules.EXTENSIONS`, so the catalogue the controller reads
  // is unchanged, and it is declared by the tape asset without being defaulted.
  assert.deepEqual(testModules.MODULE_IDS, ["dxy_direction_broker_cfd", "four_markets", "l2l_full_5r", "l2l_half_3r"]);
  assert.deepEqual(testModules.DEFAULT_SELECTION, testModules.MODULE_IDS);
  assert.deepEqual(testModules.EXTENSION_IDS, [
    "extension_probe_half_3r",
    "l2l_documented_reclaim",
    "l2l_documented_half"
  ]);
  for (const id of testModules.EXTENSION_IDS) {
    assert.equal(testModules.DEFAULT_SELECTION.includes(id), false, `${id} must never be defaulted`);
  }
  assert.equal(testModules.byId("extension_probe_half_3r").simulation, "half_3r");

  // Registration: the asset resolves, declares the probe, and does not default it.
  const unasked = cli.resolve({ asset: "usd-tape-demo" });
  assert.deepEqual(unasked.tests, ["l2l_full_5r", "l2l_half_3r"]);
  assert.equal(unasked.tests.includes("extension_probe_half_3r"), false);
  const named = cli.resolve({ asset: "usd-tape-demo", tests: "extension_probe_half_3r" });
  assert.deepEqual(named.tests, ["extension_probe_half_3r"]);
  assert.equal(named.test_selection_defaulted, false);

  // Execution: one morning of the probe against the same tape as test 4.
  const record = cli.execute(named, {});
  assert.equal(record.state, "completed");
  assert.deepEqual(record.identity.configuration.test_modules, ["extension_probe_half_3r"]);
  const probe = byId(record, "extension_probe_half_3r");
  assert.equal(probe.simulation, "half_3r");
  assert.equal(probe.paths.length, 1);
  assert.deepEqual(record.decisions[0].tests.states.map((state) => `${state.id}:${state.state}`), [
    "extension_probe_half_3r:scored"
  ]);

  // The probe is not an invented rule: on the same morning it returns exactly the paths test 4 returns.
  const official = modulePaths("2026-03-30", "l2l_half_3r").modules[0];
  assert.equal(JSON.stringify(probe.paths), JSON.stringify(official.paths));

  // Saving, reopening and analysing: the full store and analysis path, unchanged for an extension module.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "l1-extension-"));
  try {
    const saved = quietly(() =>
      cli.main(["node", "run_l1_engine.js", "--asset", "usd-tape-demo", "--tests", "extension_probe_half_3r", "--run-dir", dir, "--save"])
    );
    assert.equal(saved, 0);
    const file = path.join(dir, `${record.run_id}.json`);
    assert.equal(fs.existsSync(file), true);
    const reopened = cli.openTarget(record.run_id, { "run-dir": dir });
    assert.equal(reopened.run_id, record.run_id);
    assert.equal(reopened.reopen.complete, true);
    assert.equal(reopened.explanationFor("2026-03-30").test_modules.states[0].id, "extension_probe_half_3r");
    const document = cli.analyseReport(record.run_id, { "run-dir": dir });
    assert.equal(document.reconciliation.checked, true);
    assert.equal(document.reconciliation.matches, true);
    assert.deepEqual(document.tests.declared, ["extension_probe_half_3r"]);
    assert.deepEqual(document.tests.unrecorded, []);
    assert.equal(document.tests.modules[0].simulation, "half_3r");
    assert.deepEqual(document.tests.modules[0].states, { scored: 2 });
    assert.equal(document.provenance.reopened.complete, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});


test("one run, two mornings, two modules: the balance carries and every module keeps its own account", () => {
  // The unit above walks one morning at a time by hand. This walks the same two mornings through the store, which
  // is the path the command line and the page take, and reads the period account back off the record.
  const declaration = cli.resolve({ asset: "usd-tape-demo" });
  const record = cli.execute(declaration, {});
  assert.equal(record.state, "completed");
  assert.deepEqual(record.identity.period.dates, ["2026-03-30", "2026-03-31"]);

  const period = record.result.accounting;
  assert.equal(period.currency, "GBP");
  const full = period.modules.find((module) => module.module === "l2l_full_5r");
  const half = period.modules.find((module) => module.module === "l2l_half_3r");
  // 5R then a stop: GBP 100,000 -> 104,820 -> 103,583.72. 3R then 3R: GBP 100,000 -> 102,820 -> 105,718.09.
  // The two modules never share a balance: the stop on the first does not touch the second's equity, and the
  // second period's lots are sized off its own balance rather than the other rule's.
  assert.deepEqual(full.segments.map((segment) => [segment.date, segment.opening_equity, segment.closing_equity]), [
    ["2026-03-30", 100000, 104820],
    ["2026-03-31", 104820, 103583.72]
  ]);
  assert.deepEqual(half.segments.map((segment) => [segment.date, segment.opening_equity, segment.closing_equity]), [
    ["2026-03-30", 100000, 102820],
    ["2026-03-31", 102820, 105718.09]
  ]);
  assert.deepEqual(full.segments.map((segment) => segment.lots), [[12.5], [13.62]]);
  assert.deepEqual(half.segments.map((segment) => segment.lots), [[12.5], [13.36]]);
  assert.equal(full.opening_balance, 100000);
  assert.equal(full.closing_equity, 103583.72);
  assert.equal(half.closing_equity, 105718.09);
  // The period drawdown is the whole period's: the peak is 104,820 and the low after the stop is 103,583.72.
  assert.equal(full.closing.max_drawdown, 1236.28);
  assert.equal(full.closing.mornings, 2);
  assert.equal(full.closing.taken, 2);
  assert.equal(half.closing.max_drawdown, 0);
  // The rates each morning used are stated with the instant they were read.
  assert.deepEqual(half.monetary.conversions.map((entry) => `${entry.pair}@${entry.as_of}`), [
    "GBPUSD@2026-03-30T04:00:00Z",
    "GBPUSD@2026-03-31T04:00:00Z"
  ]);

  // The per-morning carry is on the decision too, and it is the same state the next morning opened with.
  const second = record.decisions[1].tests.trade_paths.modules.find((module) => module.id === "l2l_full_5r").account;
  assert.equal(second.opening.equity, 104820);
  assert.equal(record.decisions[1].tests.trade_paths.account_policy.opening.l2l_full_5r.opening_equity, 104820);

  // Save, reopen and read the account back: the state survives the file exactly, so a reader who reopens the run
  // sees the balance the run ended with rather than a recomputation from a starting balance.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "l1-account-"));
  try {
    assert.equal(quietly(() => cli.main(["node", "run_l1_engine.js", "--asset", "usd-tape-demo", "--run-dir", dir, "--save"])), 0);
    const reopened = cli.openTarget(record.run_id, { "run-dir": dir });
    assert.equal(reopened.run_id, record.run_id);
    assert.equal(reopened.reopen.complete, true);
    const saved = reopened.result.accounting;
    assert.deepEqual(
      saved.modules.map((module) => [module.module, module.closing_equity]),
      period.modules.map((module) => [module.module, module.closing_equity])
    );
    assert.equal(saved.modules[0].closing.equity, 103583.72);
    const document = cli.analyseReport(record.run_id, { "run-dir": dir });
    assert.equal(document.reconciliation.matches, true);
    assert.deepEqual(document.tests.modules.map((module) => module.id), ["l2l_full_5r", "l2l_half_3r"]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the declared conversion is part of the run: without it the money is refused and the identity differs", () => {
  const tapeModel = require("../lib/layer1_engine/tape_demo_model").adapter;
  const store = require("../lib/usd_layer1_backtester/run_store");
  const undeclared = JSON.parse(JSON.stringify(FIXTURE));
  delete undeclared.accounting;
  const record = store.executeRun({
    dataset: undeclared,
    datasetPath: "backtester/fixtures/engine-demo/trade-path-dataset-v1.json (accounting declaration removed)",
    backtest: FIXTURE.backtest.id,
    adapter: tapeModel,
    dates: ["2026-03-30", "2026-03-31"]
  });
  assert.equal(record.state, "completed");
  const withDeclaration = cli.execute(cli.resolve({ asset: "usd-tape-demo" }), {});
  assert.notEqual(record.run_id, withDeclaration.run_id);
  const [dayOne, dayTwo] = record.decisions;
  const first = dayOne.tests.trade_paths.modules.find((module) => module.id === "l2l_full_5r");
  const second = dayTwo.tests.trade_paths.modules.find((module) => module.id === "l2l_full_5r");
  assert.equal(first.account.monetary.status, "refused");
  assert.match(first.account.monetary.reasons[0], /no declared conversion from USD to GBP/);
  assert.equal(first.account.final_equity, null);
  // The second morning inherits the refusal rather than sizing off a balance the first morning could not state.
  assert.equal(second.account.monetary.status, "refused");
  assert.match(second.account.monetary.reasons[0], /an earlier morning in this run could not be priced/);
  assert.equal(second.account.rows[0].lots, null);
  // The rule's own geometry is untouched by the missing rate.
  assert.equal(first.paths[0].r_gross, 5);
  assert.equal(first.paths[0].r_net, 5);
  for (const decision of record.decisions) {
    for (const module of decision.tests.trade_paths.modules) {
      assert.equal(module.account.final_equity, null);
      assert.equal(module.paths.length, 1);
    }
  }
  const period = record.result.accounting;
  assert.equal(period.modules.every((module) => module.closing_equity === null), true);
  assert.equal(period.modules.every((module) => module.closing.monetary_refused_ever === true), true);
  // A run whose money is refused still has a usable R result, and it says so rather than reporting a zero.
  assert.equal(first.summary.target, 1);
  assert.equal(first.account.expectancy_r, 4.82);
});
