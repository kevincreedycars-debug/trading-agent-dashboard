"use strict";

/**
 * Section 09 of Backtest Results: the standalone Layer 1 baseline module.
 *
 * The module reads three artefacts of its own under data/standalone-layer1-inputs/ and no other file, recounts every
 * published count from the artefacts' own per-morning rows and every ladder aggregate from their own per-trade rows,
 * and draws only when all twenty-one checks pass. These tests hold it to its paths, its schemas and its exports; to the
 * awaiting branch with no package, where it prints no figure and no zero; to the rejected branch on a wrong schema; and
 * to a synthetic package that satisfies all twenty-one checks, with one perturbation per count relation to prove each
 * check fails when a single cell is wrong. The synthetic package is invented for these guards alone and carries no
 * figure from any other lane.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const api = require("../backtester/assets/backtest-results-standalone-layer1");

const ROOT = path.join(__dirname, "..");
const MODULE = path.join(ROOT, "backtester/assets/backtest-results-standalone-layer1.js");
const PAGE = path.join(ROOT, "backtest-results.html");

const MODELS = ["eur", "gold", "nq", "btc"];
const MARKET = { eur: "EURUSD", gold: "XAUUSD", nq: "NAS100", btc: "BTCUSD" };
const LABEL = { eur: "EUR Layer 1", gold: "Gold Layer 1", nq: "Nasdaq Layer 1", btc: "Bitcoin Layer 1" };
const FLAT_BAND = { EURUSD: 0.05, XAUUSD: 0.1, NAS100: 0.1, BTCUSD: 0.2 };
const SIDE = { BULLISH: "long", BEARISH: "short" };
const DATES = ["2026-01-05", "2026-01-06", "2026-01-07", "2026-01-08", "2026-01-09"];
const MATCHED = ["2026-01-05", "2026-01-07", "2026-01-08", "2026-01-09"];
const VENUE = "vendor_tape";
const RULES = ["documented_reclaim_5r", "documented_reclaim_3r"];
const GATES = ["direction_matched", "trade_approved_and_direction_matched"];
const BANDS = [{ id: "low", label: "40-59" }, { id: "high", label: "60-100" }];
const CHECK_IDS = [
  "results_schema_version", "l2l_schema_version", "same_date_schema_version",
  "results_is_research_only", "l2l_is_research_only", "same_date_is_research_only",
  "four_models_published", "flat_bands_published_for_every_model_market",
  "per_session_outcome_cells_rederive_from_move_and_flat_band",
  "per_session_rows_match_published_directional_totals", "directional_arithmetic_holds",
  "matched_frame_arithmetic_holds", "conviction_distribution_recounts", "conviction_scale_declared",
  "l2l_aggregates_rederive_from_trade_rows", "l2l_by_market_sums_to_pooled", "l2l_blocks_complete_for_every_rule",
  "same_date_dates_are_the_full_frame_subset", "same_date_arm_counts_rederive", "same_date_gate_subset_relation",
  "limits_stated"
];

const round = (value, digits) => Math.round(value * Math.pow(10, digits)) / Math.pow(10, digits);
const pctOf = (hit, scored) => (scored > 0 ? round((hit / scored) * 100, 2) : null);
/** The Wilson score 95 % lower bound, written out here so the test does not lean on the module's own copy. */
function wilson(hit, scored) {
  if (!(scored > 0)) return null;
  const z = 1.959963985;
  const p = hit / scored;
  const denom = 1 + (z * z) / scored;
  const centre = p + (z * z) / (2 * scored);
  const margin = z * Math.sqrt((p * (1 - p)) / scored + (z * z) / (4 * scored * scored));
  return round(Math.max(0, (centre - margin) / denom) * 100, 2);
}
function keyed(entries) {
  const out = {};
  entries.forEach((entry) => { out[entry[0]] = entry[1]; });
  return out;
}

/** Five mornings per model: hit, miss, abstention, flat (inside the band) and a call with no published move. */
function sessionRows(model) {
  const band = FLAT_BAND[MARKET[model]];
  const market = MARKET[model];
  return [
    { date: DATES[0], model, market, direction: "BULLISH", conviction: 70, band: "high", trade_approved: true,
      move_pct: round(2 * band, 4), outcome: "hit" },
    { date: DATES[1], model, market, direction: "BEARISH", conviction: 50, band: "low", trade_approved: false,
      move_pct: round(2 * band, 4), outcome: "miss" },
    { date: DATES[2], model, market, direction: "NO_CALL", conviction: null, band: null, trade_approved: false,
      move_pct: round(0.5 * band, 4), outcome: "no_call" },
    { date: DATES[3], model, market, direction: "BULLISH", conviction: 55, band: "low", trade_approved: true,
      move_pct: round(0.5 * band, 4), outcome: "flat" },
    { date: DATES[4], model, market, direction: "BULLISH", conviction: 75, band: "high", trade_approved: false,
      move_pct: null, outcome: "no_outcome" }
  ];
}

function countsFromRows(rows) {
  const tally = { mornings_in_frame: rows.length, records: rows.length, calls: 0, bullish: 0, bearish: 0, hit: 0,
    miss: 0, flat: 0, no_outcome: 0, no_call: 0, scored: 0, trade_approved: 0 };
  rows.forEach((row) => {
    if (row.direction === "BULLISH" || row.direction === "BEARISH") {
      tally.calls += 1;
      if (row.direction === "BULLISH") tally.bullish += 1; else tally.bearish += 1;
      if (row.outcome === "hit") tally.hit += 1;
      else if (row.outcome === "miss") tally.miss += 1;
      else if (row.outcome === "flat") tally.flat += 1;
      else tally.no_outcome += 1;
    } else {
      tally.no_call += 1;
    }
    if (row.trade_approved === true) tally.trade_approved += 1;
  });
  tally.scored = tally.hit + tally.miss;
  tally.accuracy_pct = pctOf(tally.hit, tally.scored);
  tally.wilson_lower_95_pct = wilson(tally.hit, tally.scored);
  return tally;
}

function bandCounts(rows) {
  return BANDS.map((band) => {
    const calls = rows.filter((row) => row.band === band.id &&
      (row.direction === "BULLISH" || row.direction === "BEARISH"));
    const hit = calls.filter((row) => row.outcome === "hit").length;
    const miss = calls.filter((row) => row.outcome === "miss").length;
    const flat = calls.filter((row) => row.outcome === "flat").length;
    const noOutcome = calls.filter((row) => row.outcome === "no_outcome").length;
    const scored = hit + miss;
    return { band: band.id, label: band.label, calls: calls.length, scored, hit, miss, flat, no_outcome: noOutcome,
      accuracy_pct: pctOf(hit, scored), wilson_lower_95_pct: wilson(hit, scored) };
  });
}

/** One arm or model count object on the four identical dates, on one gate. */
function armCounts(rows, onlyApproved) {
  const tally = { mornings_in_frame: rows.length, records: rows.length, calls: 0, hit: 0, miss: 0, flat: 0,
    no_outcome: 0, no_call: 0, scored: 0, trade_approved: 0 };
  rows.forEach((row) => {
    const called = row.direction === "BULLISH" || row.direction === "BEARISH";
    const kept = !onlyApproved || row.trade_approved === true;
    if (called && kept) {
      tally.calls += 1;
      if (row.outcome === "hit") tally.hit += 1;
      else if (row.outcome === "miss") tally.miss += 1;
      else if (row.outcome === "flat") tally.flat += 1;
      else tally.no_outcome += 1;
    } else {
      tally.no_call += 1;
    }
    if (row.trade_approved === true) tally.trade_approved += 1;
  });
  tally.scored = tally.hit + tally.miss;
  tally.accuracy_pct = pctOf(tally.hit, tally.scored);
  tally.wilson_lower_95_pct = wilson(tally.hit, tally.scored);
  return tally;
}

/** The USD-only arm's own counts on each of the four markets, as the comparison artefact publishes them. */
function usdMarkets(onlyApproved) {
  const wide = { mornings_in_frame: 4, records: 4, calls: 4, hit: 2, miss: 1, flat: 1, no_outcome: 0, no_call: 0,
    scored: 3, accuracy_pct: pctOf(2, 3), wilson_lower_95_pct: wilson(2, 3), trade_approved: 2 };
  const narrow = { mornings_in_frame: 4, records: 4, calls: 2, hit: 1, miss: 1, flat: 0, no_outcome: 0, no_call: 2,
    scored: 2, accuracy_pct: pctOf(1, 2), wilson_lower_95_pct: wilson(1, 2), trade_approved: 1 };
  return keyed(["EURUSD", "XAUUSD", "NAS100", "BTCUSD"].map((market) => [
    market, Object.assign({}, onlyApproved ? narrow : wide)
  ]));
}

/** The artefact's own per-trade rows: two targets and a stop on the maximum-opportunity gate, both targets only on the
 * fewer orders the native trade approval holds. */
function tradeRows(rule, model, gate) {
  const win = rule === "documented_reclaim_5r" ? 5 : 3;
  const market = MARKET[model];
  const rows = [
    { date: DATES[0], market, direction: "long", outcome: "target", r_net: win, entry: 1.1, stop: 1.05, target: 1.6,
      exit_price: 1.6 },
    { date: DATES[2], market, direction: "short", outcome: "stop", r_net: -1, entry: 1.2, stop: 1.25, target: 0.95,
      exit_price: 1.25 },
    { date: DATES[3], market, direction: "long", outcome: "target", r_net: win, entry: 1.15, stop: 1.1, target: 1.65,
      exit_price: 1.65 }
  ];
  return gate === "direction_matched" ? rows : rows.slice(0, 2);
}

function pooledOf(rows, orders) {
  let rNet = 0, peak = 0, maxDrawdownR = 0, maxDrawdownPct = 0;
  rows.forEach((row) => {
    rNet += row.r_net;
    if (rNet > peak) peak = rNet;
    const drawdownR = peak - rNet;
    if (drawdownR > maxDrawdownR) maxDrawdownR = drawdownR;
    const equity = 100 + rNet;
    const peakEquity = 100 + peak;
    const drawdownPct = ((peakEquity - equity) / peakEquity) * 100;
    if (drawdownPct > maxDrawdownPct) maxDrawdownPct = drawdownPct;
  });
  const target = rows.filter((row) => row.outcome === "target").length;
  const stop = rows.filter((row) => row.outcome === "stop").length;
  const open = rows.length - target - stop;
  return { orders, filled: rows.length, target, stop, open, no_fill: orders - rows.length, resolved: target + stop,
    win_rate_pct: pctOf(target, target + stop), net_r: round(rNet, 4), max_drawdown_r: round(maxDrawdownR, 4),
    max_drawdown_pct: round(maxDrawdownPct, 2), equity_curve: rows };
}

function resultsOf(perSession) {
  const onMatched = (model) => perSession.filter((row) => row.model === model && MATCHED.indexOf(row.date) >= 0);
  return {
    schema_version: "standalone-l1-results-v1",
    research_only: true,
    built_on: "2026-12-28",
    models: MODELS.map((id) => ({
      id, asset: id.toUpperCase(), market: MARKET[id], label: LABEL[id], side_of: SIDE,
      conviction: { scale: "the model's own 0-100 conviction", calibrated: false, bands: BANDS },
      sources: [{ role: "model", path: "exports/" + id + "_layer1_agent.json", sha256: "a".repeat(64) }]
    })),
    frames: {
      full: { label: "Every sealed morning", sessions: DATES.length, first: DATES[0], last: DATES[DATES.length - 1],
        dates: DATES.slice() },
      matched_four: { label: "Identical dates, four models", sessions: MATCHED.length, first: MATCHED[0],
        last: MATCHED[MATCHED.length - 1], dates: MATCHED.slice() }
    },
    outcome_rules: {
      flat_bands_pct: Object.assign({}, FLAT_BAND),
      rule: "hit when the move in the called direction exceeds the market's flat band; miss when it exceeds it against " +
        "the call; flat otherwise"
    },
    directional: {
      full: { sessions: DATES.length, by_model: keyed(MODELS.map((id) => [id,
        countsFromRows(perSession.filter((row) => row.model === id))])) },
      matched_four: { sessions: MATCHED.length, by_model: keyed(MODELS.map((id) => [id, countsFromRows(onMatched(id))])) }
    },
    conviction: keyed(MODELS.map((id) => [id, { scale: "the model's own 0-100 conviction", calibrated: false,
      bands: bandCounts(perSession.filter((row) => row.model === id)) }])),
    per_session: perSession,
    provenance: {
      package: { path: "data/standalone-layer1-inputs/standalone-l1-results-v1.json", sha256: "b".repeat(64) },
      sealed_dataset: { version: "sealed-v1", sha256: "c".repeat(64) }
    },
    limits: ["Five synthetic mornings, invented for the guards of section 09 alone."],
    not_claimed: ["No edge, no approval and no trade is claimed anywhere in this package."]
  };
}

function l2lOf() {
  const l2l = {
    schema_version: "standalone-l1-l2l-v1",
    research_only: true,
    built_on: "2026-12-28",
    venues: [{ id: VENUE, label: "the vendor's own tape" }],
    rules: [{ id: RULES[0], label: "Full L2L 5R" }, { id: RULES[1], label: "Half L2L 3R" }],
    execution: { ladder: "5R stop 1R", costs: "the vendor's own spread", description: "One order per approved morning." },
    blocks: {}
  };
  RULES.forEach((rule) => {
    l2l.blocks[rule] = {};
    l2l.blocks[rule][VENUE] = {};
    MODELS.forEach((id) => {
      l2l.blocks[rule][VENUE][id] = {};
      GATES.forEach((gate) => {
        const rows = tradeRows(rule, id, gate);
        const orders = gate === "direction_matched" ? 4 : 3;
        const pooled = pooledOf(rows, orders);
        l2l.blocks[rule][VENUE][id][gate] = {
          pooled,
          by_market: keyed([[MARKET[id], { orders, filled: pooled.filled, target: pooled.target, stop: pooled.stop,
            open: pooled.open, no_fill: pooled.no_fill }]])
        };
      });
    });
  });
  return l2l;
}

function sameDateOf(perSession) {
  const onMatched = (model) => perSession.filter((row) => row.model === model && MATCHED.indexOf(row.date) >= 0);
  const arms = (onlyApproved) => keyed(MODELS.map((id) => [id, {
    label: LABEL[id], kind: "standalone", markets: keyed([[MARKET[id], armCounts(onMatched(id), onlyApproved)]])
  }]).concat([["usd", { label: "Live USD Layer 1 24H", kind: "usd_only", markets: usdMarkets(onlyApproved) }]]));
  return {
    schema_version: "standalone-l1-vs-usd-l1-v1",
    research_only: true,
    built_on: "2026-12-28",
    usd_arm: { id: "live_layer1_usd_24h", label: "Live USD Layer 1 24H",
      source: { path: "data/usd-layer1-inputs/usd-l1-four-engine-comparison-v1.json", sha256: "d".repeat(64) } },
    frame: { id: "same_date", label: "The mornings both models carry", sessions: MATCHED.length, dates: MATCHED.slice() },
    by_gate: {
      direction_matched: { sessions: MATCHED.length, arms: arms(false) },
      trade_approved_and_direction_matched: { sessions: MATCHED.length, arms: arms(true) }
    },
    notes: "The two gates are separate tables on separate denominators and are never added together."
  };
}

function packageOf() {
  const perSession = [];
  MODELS.forEach((model) => { sessionRows(model).forEach((row) => perSession.push(row)); });
  return { results: resultsOf(perSession), l2l: l2lOf(), sameDate: sameDateOf(perSession) };
}

const clone = (value) => JSON.parse(JSON.stringify(value));

/** Run a perturbation through the module and return the failing check ids. */
function failing(change) {
  const pkg = clone(packageOf());
  change(pkg);
  const model = api.build(pkg);
  return model.checks.filter((item) => !item.pass).map((item) => item.id);
}

// --- Paths, schemas and exports -------------------------------------------------------------------------------
test("the module reads only its own three artefacts and exports one surface", () => {
  assert.deepEqual(Object.keys(api.PATHS), ["results", "l2l", "sameDate"]);
  assert.deepEqual(Object.keys(api.SCHEMA), ["results", "l2l", "sameDate"]);
  assert.deepEqual(Object.values(api.SCHEMA), ["standalone-l1-results-v1", "standalone-l1-l2l-v1",
    "standalone-l1-vs-usd-l1-v1"]);
  Object.keys(api.PATHS).forEach((key) => {
    assert.match(api.PATHS[key], /^data\/standalone-layer1-inputs\//, key + " is section 09's own directory");
    assert.ok(api.PATHS[key].indexOf("usd-layer1-inputs") < 0, key + " is never a USD artefact");
  });
  assert.equal(api.PATHS.sameDate, "data/standalone-layer1-inputs/standalone-l1-vs-usd-l1-v1.json");

  // Every data path hard-coded anywhere in the module, comments aside, is one of those three: no hidden fourth read.
  const source = fs.readFileSync(MODULE, "utf8");
  const literals = source.match(/"(?:\.\.\/)?data\/[^"]*"/g) || [];
  const unique = Array.from(new Set(literals.map((literal) => literal.slice(1, -1)))).sort();
  assert.deepEqual(unique, Object.values(api.PATHS).slice().sort(),
    "the module names no data path other than its own three artefacts");
  assert.equal((source.match(/root\.fetch\(/g) || []).length, 1, "one fetch, inside fetchJson, on the passed path");
  const calls = source.match(/fetchJson\([^)]*\)/g) || [];
  assert.deepEqual(Array.from(new Set(calls)),
    ["fetchJson(path)", "fetchJson(PATHS.results)", "fetchJson(PATHS.l2l)", "fetchJson(PATHS.sameDate)"],
    "the only fetchJson calls are the three artefacts");

  assert.deepEqual(api.MODELS.map((model) => model.id), ["eur", "gold", "nq", "btc"]);
  assert.deepEqual(api.FRAMES.map((frame) => frame.id), ["full", "matched_four"]);
  assert.deepEqual(api.RULES.map((rule) => rule.id), ["documented_reclaim_5r", "documented_reclaim_3r"]);
  assert.deepEqual(api.GATES.map((gate) => gate.id), ["direction_matched", "trade_approved_and_direction_matched"]);
  assert.deepEqual(api.MARKETS.map((market) => market.id), ["EURUSD", "XAUUSD", "NAS100", "BTCUSD"]);
  ["build", "validate", "render", "summaryOf", "mount"].forEach((name) => {
    assert.equal(typeof api[name], "function", name + " is exported");
  });
  assert.equal(api.PRIVATE_PREVIEW_PAGE, "backtester/private/replay-preview.html");
  assert.ok(typeof api.PAGE_ROWS === "number" && api.PAGE_ROWS > 0, "the examples pager states its own page size");
});

test("no package means Awaiting: the three paths are named and no figure is produced", () => {
  const model = api.build({});
  assert.equal(model.published, false);
  assert.equal(model.complete, false);
  assert.equal(model.ok, false);
  assert.deepEqual(model.missing, [api.PATHS.results, api.PATHS.l2l, api.PATHS.sameDate]);
  assert.deepEqual(model.checks, [], "no check runs before a package exists");
  assert.equal(model.specs, undefined, "no model spec is built while awaiting");
  assert.equal(model.rowsOf, undefined, "no row reader is built while awaiting");
  assert.ok(model.problems.every((line) => /^no standalone Layer 1 artefact has been published at /.test(line)));
  assert.ok(model.problems[0].indexOf(api.PATHS.results) > 0);
  assert.deepEqual(api.summaryOf(model), { state: "awaiting", missing: model.missing, checks: 0 });

  // One artefact alone still awaits, naming only what is left.
  const partial = api.build({ results: clone(packageOf()).results });
  assert.equal(partial.published, false);
  assert.deepEqual(partial.missing, [api.PATHS.l2l, api.PATHS.sameDate]);
  assert.equal(api.summaryOf(partial).state, "awaiting");
  assert.equal(api.summaryOf(partial).checks, 0);
});

test("a published package with a wrong schema is rejected in full", () => {
  const pkg = clone(packageOf());
  pkg.results.schema_version = "standalone-l1-results-v2";
  const model = api.build(pkg);
  assert.equal(model.published, true, "the package exists, so the state is judged rather than awaited");
  assert.equal(model.ok, false);
  assert.equal(model.specs, undefined, "a rejected package draws no spec and no figure");
  assert.equal(model.rowsOf, undefined);
  const failed = model.checks.filter((item) => !item.pass).map((item) => item.id);
  assert.deepEqual(failed, ["results_schema_version"]);
  assert.ok(model.problems[0].indexOf("results_schema_version") === 0);
  assert.deepEqual(api.summaryOf(model).state, "rejected");
  assert.equal(api.summaryOf(model).checks, 21, "every check runs even when the first one fails");
});

// --- The synthetic package, all twenty-one checks -------------------------------------------------------------
test("a synthetic package that closes arithmetically passes all twenty-one checks and reads Published", () => {
  const pkg = packageOf();
  const model = api.build(pkg);
  assert.equal(model.ok, true, model.problems.join("; "));
  assert.equal(model.published, true);
  assert.equal(model.complete, true);
  assert.deepEqual(model.problems, []);
  assert.deepEqual(model.checks.map((item) => item.id), CHECK_IDS);
  assert.equal(model.checks.length, 21);
  assert.ok(model.checks.every((item) => item.pass === true));
  assert.equal(model.specs.length, 4);
  assert.equal(model.specOf("btc").market, "BTCUSD");
  assert.equal(model.rowsOf("eur").length, 5);
  assert.equal(model.rowsOf("eur", MATCHED).length, 4);
  assert.equal(model.rowsOf("eur", ["2025-12-31"]).length, 0, "a date outside the package yields no row");
  const summary = api.summaryOf(model);
  assert.equal(summary.state, "published");
  assert.equal(summary.checks, 21);
  assert.equal(summary.built_on, "2026-12-28");
  assert.deepEqual(summary.models, ["eur", "gold", "nq", "btc"]);

  // The figures the page will draw are the artefact's own, recounted here by hand.
  assert.deepEqual(pkg.results.directional.full.by_model.eur, {
    mornings_in_frame: 5, records: 5, calls: 4, bullish: 3, bearish: 1, hit: 1, miss: 1, flat: 1, no_outcome: 1,
    no_call: 1, scored: 2, trade_approved: 2, accuracy_pct: 50, wilson_lower_95_pct: wilson(1, 2)
  });
  assert.equal(pkg.results.directional.matched_four.by_model.eur.calls, 3);
  const five = pkg.l2l.blocks[RULES[0]][VENUE].eur.direction_matched.pooled;
  assert.equal(five.filled, 3);
  assert.equal(five.net_r, 9);
  assert.equal(five.max_drawdown_r, 1);
  assert.equal(five.win_rate_pct, 66.67);
  assert.equal(pkg.l2l.blocks[RULES[1]][VENUE].eur.direction_matched.pooled.net_r, 5, "the 3R ladder is 3 + 3 - 1");
  assert.equal(pkg.l2l.blocks[RULES[0]][VENUE].eur.trade_approved_and_direction_matched.pooled.filled, 2,
    "the native gate holds fewer orders than the maximum-opportunity gate");
});

test("one wrong cell breaks the check that owns it and the section draws nothing", () => {
  const cases = [
    ["results_is_research_only", (pkg) => { pkg.results.research_only = false; }],
    ["l2l_is_research_only", (pkg) => { pkg.l2l.research_only = "yes"; }],
    ["same_date_is_research_only", (pkg) => { pkg.sameDate.research_only = false; }],
    ["four_models_published", (pkg) => { delete pkg.results.models[1].side_of; }],
    ["four_models_published", (pkg) => { delete pkg.results.models[2].conviction; }],
    ["four_models_published", (pkg) => { pkg.results.models[3].market = ""; }],
    ["flat_bands_published_for_every_model_market",
      (pkg) => { delete pkg.results.outcome_rules.flat_bands_pct.BTCUSD; }],
    ["per_session_outcome_cells_rederive_from_move_and_flat_band",
      (pkg) => { pkg.results.per_session[0].outcome = "miss"; }],
    ["per_session_outcome_cells_rederive_from_move_and_flat_band",
      (pkg) => { pkg.results.per_session[0].move_pct = 0.01; }],
    ["per_session_rows_match_published_directional_totals",
      (pkg) => { pkg.results.directional.full.by_model.eur.hit = 2; }],
    ["per_session_rows_match_published_directional_totals",
      (pkg) => { pkg.results.directional.full.by_model.btc.calls = 5; }],
    ["directional_arithmetic_holds",
      (pkg) => { pkg.results.directional.full.by_model.gold.accuracy_pct = 75; }],
    ["directional_arithmetic_holds",
      (pkg) => { pkg.results.directional.full.by_model.nq.wilson_lower_95_pct = 0; }],
    ["directional_arithmetic_holds",
      (pkg) => { pkg.results.directional.full.by_model.eur.no_call = 2; }],
    ["matched_frame_arithmetic_holds",
      (pkg) => { pkg.results.directional.matched_four.by_model.eur.flat = 0; }],
    ["matched_frame_arithmetic_holds",
      (pkg) => { pkg.results.directional.matched_four.by_model.btc.calls = 4; }],
    ["matched_frame_arithmetic_holds",
      (pkg) => { pkg.results.frames.matched_four.sessions = 5; }],
    ["conviction_distribution_recounts",
      (pkg) => { pkg.results.conviction.eur.bands[1].calls = 3; }],
    ["conviction_distribution_recounts",
      (pkg) => { pkg.results.conviction.eur.bands[0].accuracy_pct = 50; }],
    ["conviction_scale_declared",
      (pkg) => { pkg.results.conviction.btc.scale = ""; }],
    ["conviction_scale_declared",
      (pkg) => { pkg.results.models[0].conviction.calibrated = "no"; }],
    ["l2l_aggregates_rederive_from_trade_rows",
      (pkg) => { pkg.l2l.blocks[RULES[0]][VENUE].eur.direction_matched.pooled.net_r = 9.5; }],
    ["l2l_aggregates_rederive_from_trade_rows",
      (pkg) => { pkg.l2l.blocks[RULES[0]][VENUE].eur.direction_matched.pooled.max_drawdown_r = 0; }],
    ["l2l_aggregates_rederive_from_trade_rows",
      (pkg) => { pkg.l2l.blocks[RULES[1]][VENUE].gold.direction_matched.pooled.win_rate_pct = 100; }],
    ["l2l_aggregates_rederive_from_trade_rows",
      (pkg) => { pkg.l2l.blocks[RULES[0]][VENUE].nq.direction_matched.pooled.equity_curve[1].r_net = -3; }],
    ["l2l_by_market_sums_to_pooled",
      (pkg) => { pkg.l2l.blocks[RULES[0]][VENUE].eur.direction_matched.by_market.EURUSD.filled = 2; }],
    ["l2l_blocks_complete_for_every_rule",
      (pkg) => { delete pkg.l2l.blocks[RULES[1]][VENUE].btc.trade_approved_and_direction_matched; }],
    ["same_date_dates_are_the_full_frame_subset",
      (pkg) => {
        pkg.sameDate.frame.dates.push("2026-01-12");
        pkg.sameDate.frame.sessions = 5;
        GATES.forEach((gate) => { pkg.sameDate.by_gate[gate].sessions = 5; });
      }],
    ["same_date_arm_counts_rederive",
      (pkg) => { pkg.sameDate.by_gate.direction_matched.arms.eur.markets.EURUSD.hit = 0; }],
    ["same_date_arm_counts_rederive",
      (pkg) => { pkg.sameDate.by_gate.direction_matched.arms.usd.markets.XAUUSD.calls = 5; }],
    ["same_date_gate_subset_relation",
      (pkg) => {
        const narrow = pkg.sameDate.by_gate.trade_approved_and_direction_matched.arms.eur.markets.EURUSD;
        Object.assign(narrow, { calls: 4, no_call: 0, hit: 2, miss: 0, flat: 1, no_outcome: 1, scored: 2,
          accuracy_pct: 100, wilson_lower_95_pct: wilson(2, 2) });
      }],
    ["limits_stated", (pkg) => { pkg.results.limits = []; }],
    ["limits_stated", (pkg) => { pkg.results.not_claimed = []; }]
  ];
  cases.forEach((entry, index) => {
    const failed = failing(entry[1]);
    assert.ok(failed.indexOf(entry[0]) >= 0,
      "case " + index + " must break " + entry[0] + " but broke " + JSON.stringify(failed));
  });

  // A single wrong cell rejects the whole package: no spec, no row reader, no figure.
  const rejected = api.build((() => {
    const pkg = clone(packageOf());
    pkg.results.per_session[0].outcome = "miss";
    return pkg;
  })());
  assert.equal(rejected.ok, false);
  assert.equal(rejected.specs, undefined);
  assert.equal(api.summaryOf(rejected).state, "rejected");
  assert.ok(rejected.problems.length > 0);
});

// --- Painting ----------------------------------------------------------------------------------------------------
// The page draws section 09 in a browser; the same `render` runs here over a stub of the handful of node methods it
// uses, so the published path is exercised before a package is delivered: every block draws its own table, an absent
// package paints Awaiting and no table, and a rejected package lists its failed checks and draws nothing else.
function stubDocument() {
  const create = (tag) => {
    const node = {
      tagName: String(tag).toUpperCase(), childNodes: [], attributes: {}, className: "", textContent: "",
      value: "", selected: false, type: "", listeners: {},
      appendChild(child) { this.childNodes.push(child); return child; },
      removeChild(child) {
        const at = this.childNodes.indexOf(child);
        if (at >= 0) this.childNodes.splice(at, 1);
        return child;
      },
      setAttribute(name, value) { this.attributes[name] = String(value); },
      getAttribute(name) {
        return Object.prototype.hasOwnProperty.call(this.attributes, name) ? this.attributes[name] : null;
      },
      addEventListener(type, handler) { (this.listeners[type] = this.listeners[type] || []).push(handler); }
    };
    Object.defineProperty(node, "firstChild", { get() { return this.childNodes[0] || null; } });
    return node;
  };
  return {
    createElement: create, createElementNS: (namespace, tag) => create(tag), readyState: "complete",
    getElementById: () => null, addEventListener() {}
  };
}

/** Every node of the stub tree, the root included, in document order. */
const nodesOf = (node) => [node].concat(...(node.childNodes || []).map(nodesOf));
const tagged = (host, tag) => nodesOf(host).filter((node) => node.tagName === tag);
const wordsOf = (host) => nodesOf(host).map((node) => node.textContent).join(" ");
const classesOf = (host, name) => nodesOf(host).filter((node) => new RegExp("(^| )" + name + "( |$)").test(node.className));

test("a published package paints every block, an absent one paints Awaiting and a rejected one lists its failures", () => {
  const previous = globalThis.document;
  globalThis.document = stubDocument();
  try {
    // Awaiting: the pill, the three paths named, and not one table, chart or control.
    const awaiting = globalThis.document.createElement("div");
    api.render(awaiting, api.build({}));
    assert.deepEqual(classesOf(awaiting, "br-pill").map((node) => node.textContent), ["Awaiting"]);
    Object.values(api.PATHS).forEach((item) => {
      assert.ok(wordsOf(awaiting).indexOf(item) >= 0, "the awaiting state names " + item);
    });
    assert.deepEqual(tagged(awaiting, "TABLE"), [], "no table is drawn while awaiting");
    assert.deepEqual(tagged(awaiting, "SVG"), []);
    assert.deepEqual(tagged(awaiting, "SELECT"), []);
    assert.equal(/\d+(\.\d+)? ?%/.test(wordsOf(awaiting)), false, "no figure is printed while awaiting");

    // Rejected: the pill, and the failed checks listed, with nothing drawn from the package.
    const bad = clone(packageOf());
    bad.results.limits = [];
    const rejected = globalThis.document.createElement("div");
    api.render(rejected, api.build(bad));
    assert.deepEqual(classesOf(rejected, "br-pill").map((node) => node.textContent), ["Rejected"]);
    assert.deepEqual(tagged(rejected, "TABLE"), [], "a rejected package draws no table");
    assert.deepEqual(tagged(rejected, "SELECT"), []);
    assert.match(wordsOf(rejected), /Checks section 09 failed on this package/);
    assert.match(wordsOf(rejected), /limits_stated/);

    // Published: every block draws, on the section's own controls and its own state.
    const host = globalThis.document.createElement("div");
    api.render(host, api.build(packageOf()));
    assert.deepEqual(classesOf(host, "br-pill").map((node) => node.textContent), ["Published"]);
    assert.equal(tagged(host, "SELECT").length, 5, "its own five controls, and none of the page's four filters");
    assert.deepEqual(tagged(host, "SELECT").map((node) => node.id),
      ["brStandaloneModel", "brStandaloneVenue", "brStandaloneGate", "brStandaloneRule", "brStandaloneOutcome"]);
    assert.ok(tagged(host, "TABLE").length >= 6,
      "directional, conviction, both ladders, the same-date comparison and the coverage block");
    assert.ok(tagged(host, "TH").length > 100, "the blocks carry their own column headings and rows");
    assert.equal(tagged(host, "SVG").length, 2, "one pooled cumulative-R chart per ladder");
    assert.equal(tagged(host, "PATH").length, 8, "one path per model in view on each of the two charts");
    assert.equal(tagged(host, "A").filter((node) => /replay-preview\.html$/.test(node.getAttribute("href") || "")).length,
      1, "the private preview is linked once, and the trade in it is not implied");
    const painted = wordsOf(host);
    assert.match(painted, /Every figure below is read from data\/standalone-layer1-inputs\/standalone-l1-results-v1\.json/);
    assert.match(painted, /the private five-minute replay preview/i);
    assert.match(painted, /no rule approved, no PA-1 signed, no trade placed, no edge claimed/);
    assert.equal(/USD-only|usd_arm|usd_only/.test(wordsOf(tagged(host, "TABLE")[0])), false,
      "the directional block is counted from the results package alone: no USD arm and no USD-only column");
    assert.equal(tagged(host, "TABLE").filter((node) => /usd_only/.test(wordsOf(node))).length, 2,
      "the USD-only arm is printed by the two same-date gate tables alone, as the third artefact's own count");
    assert.match(painted, /USD-only arm: Live USD Layer 1 24H \(live_layer1_usd_24h\), read by /,
      "the arm is named with its own id and source, quoted from the comparison artefact");
    assert.equal(/Review status: /.test(painted), false,
      "a ladder artefact with no review statement prints no review line; the coverage table says it is not stated");
    assert.match(painted, /Review status not stated/, "the coverage table names the missing statement rather than hiding it");

    // A ladder artefact that carries a pending-review statement has it quoted where a reader meets it, and the section
    // still draws its tables: the statement is the package's, never a verdict invented here.
    const underReview = clone(packageOf());
    underReview.l2l.review_status = {
      status: "pending-audits", validated: false, final: false,
      statement: "A synthetic ladder package under audit; invented for this guard alone.",
      pending: [{ id: "gold-5r-execution-audit", what: "A synthetic audit pending." }],
      figures: "invented for the guard alone"
    };
    const reviewedHost = globalThis.document.createElement("div");
    const reviewedModel = api.build(underReview);
    assert.equal(reviewedModel.ok, true, "the review statement is quoted, not a check of its own");
    assert.equal(reviewedModel.checks.length, 21, "no check is added for the review statement");
    api.render(reviewedHost, reviewedModel);
    const reviewedWords = wordsOf(reviewedHost);
    assert.match(reviewedWords, /Review status: pending-audits \u00b7 validated: no \u00b7 final: no\. A synthetic ladder package under audit/);
    assert.match(reviewedWords, /gold-5r-execution-audit \u00b7 A synthetic audit pending\./);
    assert.match(reviewedWords, /Figures: invented for the guard alone\./);
    assert.deepEqual(classesOf(reviewedHost, "br-pill").map((node) => node.textContent), ["Published"]);
    assert.ok(tagged(reviewedHost, "TABLE").length >= 6, "the statement sits above the tables and removes none of them");
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});

