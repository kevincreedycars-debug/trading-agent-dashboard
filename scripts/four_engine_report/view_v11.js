"use strict";
// The read-only view of the sealed evidence package that the v1.1 pages draw on.
//
// Nothing here computes a new result: every accessor returns a value the sealed JSON already carries, and
// the small `derive` block re-runs the consistency checks the report prints (band sums against pooled cells,
// D's two frames, the Wilson separation test) so the pages can quote what the build found, not what v1.0 said.

const ENGINES = ["A", "B", "C", "D"];
const APPENDIX = "D_alt";
const ALL = [...ENGINES, APPENDIX];
const MARKETS = ["DXY", "EURUSD", "XAUUSD", "NAS100", "BTCUSD"];
const TRADED = ["EURUSD", "XAUUSD", "NAS100", "BTCUSD"];
const FRAME = { window: "window_521", union: "astra_union_88" };
const VENUE = { ftmo: "ftmo_mt5_ticks", oanda: "oanda_m5_ba" };
const RULE = { full: "documented_reclaim_5r", half: "documented_reclaim_3r" };
const COND = { max: "max_opportunity", native: "native_approval" };
const RULE_LABEL = { documented_reclaim_5r: "Full L2L 5R", documented_reclaim_3r: "Half L2L 3R" };

function buildView(sealed) {
  const S = sealed.summary;
  const X = sealed.execution;

  // Whitelisted accessors: the execution object carries frames, cohorts, definitions and diagnostics beside the
  // engine keys, so every read goes through these functions and never iterates the object.
  const dirSummary = (frame, engine) => S.directional[frame][engine];
  const dir = (frame, engine, market) => S.directional[frame][engine].by_market[market];
  const exec = (frame, engine, venue, rule, condition) => S.execution[frame][engine][venue][rule][condition];
  const pooled = (frame, engine, venue, rule, condition) => exec(frame, engine, venue, rule, condition).pooled;
  const cohort = (market, engine) => S.directional.cohorts_balanced_64[market].engines[engine];
  // The cumulative-R curve lives on the execution ledger (13 MB) at its own engine/source/rule/condition path.
  const curve = (frame, engine, venue, rule, condition) =>
    X.frames[frame].engines[engine].sources[venue].rules[rule].conditions[condition].pooled.equity_curve
      .map((p) => ({ date: p.date, value: p.cumulative_r }));

  // Every execution cell with bands: the band cells must add up to the pooled cell. The sealed file rounds each
  // band's net R, so a few cells differ in the fourth decimal; the pages print the count and the largest gap.
  const bandSum = (() => {
    const rows = [];
    for (const f of [FRAME.window, FRAME.union]) {
      for (const e of ALL) {
        for (const v of [VENUE.ftmo, VENUE.oanda]) {
          for (const r of [RULE.full, RULE.half]) {
            for (const c of [COND.max, COND.native]) {
              const node = S.execution[f][e][v][r][c];
              const keys = Object.keys(node.by_band || {});
              if (!keys.length) continue;
              const sum = keys.reduce((a, k) => a + (node.by_band[k].net_r || 0), 0);
              rows.push({ frame: f, engine: e, venue: v, rule: r, condition: c, drift: +(sum - node.pooled.net_r).toFixed(4) });
            }
          }
        }
      }
    }
    const moved = rows.filter((x) => x.drift !== 0);
    return { cells: rows.length, moved: moved.length, max_abs: Math.max(0, ...rows.map((x) => Math.abs(x.drift))), where: moved };
  })();

  // D and D_alt answer 88 and 64 mornings; those sessions sit inside the 521 window, so their two execution
  // cells must be the same object. A difference would mean a pooling mistake on D, which this report forbids.
  const frameAgreement = ALL.filter((e) => e === "D" || e === APPENDIX).map((e) => {
    const same = [];
    for (const v of [VENUE.ftmo, VENUE.oanda]) {
      for (const r of [RULE.full, RULE.half]) {
        for (const c of [COND.max, COND.native]) {
          const a = JSON.stringify(pooled(FRAME.window, e, v, r, c));
          const b = JSON.stringify(pooled(FRAME.union, e, v, r, c));
          same.push(a === b);
        }
      }
    }
    return { engine: e, compared: same.length, identical: same.every(Boolean) };
  });

  // Can one engine be told apart from the rest on DXY? The test printed is the conservative one: the highest
  // Wilson 95 % lower bound among the engines against the lowest point accuracy among them.
  const separation = (frame) => {
    const cells = ENGINES.map((e) => ({ e, ...dir(frame, e, "DXY").overall }));
    const maxWilson = Math.max(...cells.map((o) => o.wilson_lower_95_pct));
    const minAccuracy = Math.min(...cells.map((o) => o.accuracy_pct));
    const leader = cells.reduce((a, b) => (b.accuracy_pct > a.accuracy_pct ? b : a));
    const bestOther = Math.max(...cells.filter((o) => o !== leader).map((o) => o.accuracy_pct));
    return {
      frame, maxWilson, minAccuracy, maxAccuracy: leader.accuracy_pct, leader: leader.e,
      leaderWilson: leader.wilson_lower_95_pct, bestOther,
      // Separable only if the leader's Wilson 95 % lower bound clears the best point accuracy of another engine.
      separated: leader.wilson_lower_95_pct > bestOther
    };
  };

  const ledgerRows = (S.checks.summary_detail.find((c) => c.id === "trade_ledger_rows_equal_execution_orders").detail || {}).rows;
  const approvedDetail = S.checks.summary_detail.find((c) => c.id === "session_ledger_trade_approved_counts").detail || {};
  const approved = Object.fromEntries(Object.entries(approvedDetail));

  const derive = {
    bandSum,
    frameAgreement,
    separation521: separation(FRAME.window),
    separation88: separation(FRAME.union),
    // The same screen on every market of the 88 union: does any engine's Wilson lower bound clear the
    // best point accuracy of the other three? (It does not, on any market.)
    marketSeparation: MARKETS.map((m) => {
      const cells = ENGINES.map((e) => ({ e, ...dir(FRAME.union, e, m).overall }));
      const worst = cells.map((c) => ({ e: c.e, clears: c.wilson_lower_95_pct > Math.max(...cells.filter((o) => o !== c).map((o) => o.accuracy_pct)) }));
      return { market: m, leader: cells.reduce((a, b) => (b.accuracy_pct > a.accuracy_pct ? b : a)).e, any_clears: worst.some((w) => w.clears) };
    }),
    ledgerRows,
    approved,
    armedOrdersCompared: X.armed_counts_validation.orders_compared_with_sealed_paths,
    armedMismatches: X.armed_counts_validation.mismatches,
    checks: { directional: S.checks.directional, execution: S.checks.execution, summary: S.checks.summary },
    xchecks: X.checks.length,
    xchecksPassed: X.checks.filter((c) => c.pass).length,
    armingMode: X.execution_conventions.arming.mode,
    flatBands: X.integrity.flat_bands_pct,
    gaps: S.compatibility_gaps,
    scenarios: S.reconciliation.missing_inputs_F7_F8.scenarios
  };

  return {
    sealed, root: sealed.root, sources: sealed.sources,
    S, X, counterfactual: sealed.counterfactual,
    dirSummary, dir, exec, pooled, cohort, curve, derive
  };
}

module.exports = { buildView, ENGINES, APPENDIX, ALL, MARKETS, TRADED, FRAME, VENUE, RULE, COND, RULE_LABEL };
