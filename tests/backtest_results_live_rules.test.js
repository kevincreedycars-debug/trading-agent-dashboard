"use strict";

/**
 * The live-rules update to the Backtest Results page, page sections 15 to 17: Astra execution 8310's first reading
 * beside its live-rule revision, the Phase 3 direction tables on the live rules, and the two artefacts read.
 *
 * The module reads exactly two committed artefacts under data/usd-layer1-inputs/ and no other file, recounts every
 * count from the artefacts' own cells, and draws nothing unless all twenty-eight checks pass. These tests hold it to
 * its paths, its schemas and its exports; to the awaiting branch, where it names the two files and prints no figure
 * and no zero; to the rejected branch, where it lists the failed checks alone; to the real two-file package, where all
 * three hosts paint and every reconciled figure holds; and to one perturbation per check, so that a single wrong cell
 * is proven to break the check that owns it. The page wiring is held here too: the three hosts the module mounts into,
 * the script tag that loads it, the contents entries and every class it emits.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const api = require("../backtester/assets/backtest-results-live-rules");

const ROOT = path.join(__dirname, "..");
const MODULE = path.join(ROOT, "backtester/assets/backtest-results-live-rules.js");
const PAGE = path.join(ROOT, "backtest-results.html");

const CHECK_IDS = [
  "astra_schema_version", "astra_is_research_only", "astra_frame_is_the_88_mornings",
  "astra_orders_split_into_filled_and_unfilled", "astra_filled_split_by_r_sign", "astra_exits_reconcile",
  "astra_win_rate_re_derives", "astra_target_hit_rate_re_derives", "astra_reward_to_risk_and_net_r_re_derive",
  "astra_per_instrument_sums_to_pooled", "astra_revision_delta_is_v2_minus_v1",
  "astra_headline_reads_the_published_revision", "astra_checks_and_limits_stated",
  "directions_schema_version", "directions_is_research_only", "directions_session_cutoffs_match_their_sources",
  "directions_no_session_crosses_a_clock_change", "directions_horizon_counts_re_derive",
  "directions_outcome_availability_sums", "directions_inverse_pair_confirmed",
  "directions_own_basis_accuracy_re_derives", "directions_common_basis_re_derives",
  "directions_horizon_split_adds_up", "directions_native_bands_sum_to_the_calls",
  "directions_five_baselines_re_derive", "directions_call_coverage_re_derives",
  "directions_balanced_cohorts_re_derive", "directions_checks_and_limits_stated"
];
const HOST_KEYS = ["v2", "direction", "status"];

const read = (target) => JSON.parse(fs.readFileSync(path.join(ROOT, target), "utf8"));
const clone = (value) => JSON.parse(JSON.stringify(value));
const packageOf = () => ({ astra: read(api.PATHS.astra), directions: read(api.PATHS.directions) });
const failing = (mutate) => {
  const pkg = packageOf();
  mutate(pkg);
  return api.build(pkg).checks.filter((entry) => !entry.pass).map((entry) => entry.id);
};

// --- Paths, schemas and exports -------------------------------------------------------------------------------
test("the module reads only its own two artefacts and exports one surface", () => {
  assert.deepEqual(Object.keys(api.PATHS), ["astra", "directions"]);
  assert.deepEqual(Object.keys(api.SCHEMA), ["astra", "directions"]);
  assert.deepEqual(Object.values(api.SCHEMA), ["astra-headline-reconciliation-v1", "direction-tables-live-v1"]);
  Object.keys(api.PATHS).forEach((key) => {
    assert.match(api.PATHS[key], /^data\/usd-layer1-inputs\//, key + " sits in the sealed USD input directory");
    assert.ok(fs.existsSync(path.join(ROOT, api.PATHS[key])), key + " is committed");
  });

  // Every data path hard-coded anywhere in the module, comments aside, is one of those two: no hidden third read.
  const source = fs.readFileSync(MODULE, "utf8");
  const literals = source.match(/"(?:\.\.\/)?data\/[^"]*"/g) || [];
  const unique = Array.from(new Set(literals.map((literal) => literal.slice(1, -1)))).sort();
  assert.deepEqual(unique, Object.values(api.PATHS).slice().sort(),
    "the module names no data path other than its own two artefacts");
  assert.equal((source.match(/root\.fetch\(/g) || []).length, 1, "one fetch, inside fetchJson, on the passed path");
  const calls = source.match(/fetchJson\([^)]*\)/g) || [];
  assert.deepEqual(Array.from(new Set(calls)).sort(),
    ["fetchJson(PATHS.astra)", "fetchJson(PATHS.directions)", "fetchJson(path)"].sort(),
    "the only fetchJson calls are the two artefacts");

  assert.deepEqual(api.CELL_KEYS, ["full_5r_approved", "half_3r_approved", "full_5r_direction", "half_3r_direction"]);
  assert.deepEqual(api.READINGS.map((entry) => entry.id), ["v1", "v2"]);
  assert.match(api.READINGS[0].label, /kept as history/, "the first reading is labelled as history");
  assert.deepEqual(api.HEADLINE.full_5r_approved, { v1: 49.4789, v2: 25.9474 });
  assert.deepEqual(api.HEADLINE.half_3r_approved, { v1: 0.0811, v2: 17.3245 });
  assert.deepEqual(api.HEADLINE.full_5r_direction, { v1: -84.731, v2: -65.4326 });
  assert.deepEqual(api.HEADLINE.half_3r_direction, { v1: -101.9885, v2: -44.9683 });
  assert.deepEqual(api.MARKETS.map((market) => market.id), ["DXY", "EURUSD", "XAUUSD", "NAS100", "BTCUSD"]);
  assert.deepEqual(api.LANES.map((lane) => lane.id), ["EURUSD", "XAUUSD", "NAS100", "BTCUSD"]);
  assert.deepEqual(api.MODEL_LETTERS, ["A", "B", "C", "D"]);
  assert.deepEqual(api.MODELS.map((spec) => spec.label),
    ["Live USD Layer 1 24H", "Equal-Weighted Programmatic Baseline", "Research-led candidate v0.2.1", "Astra run 8310"]);
  assert.deepEqual(api.BASELINES, ["USD", "EUR", "GOLD", "NQ", "BTC"]);
  assert.deepEqual(api.FRAMES.map((frame) => frame.id), ["window_521", "astra_union_88"]);
  assert.deepEqual(api.CLASSES.map((entry) => entry.id),
    ["midweek_24h", "midweek_holiday_extended", "weekend_hold", "unmeasured"]);

  assert.deepEqual(api.HOST_IDS, ["brLiveRulesV2Body", "brLiveRulesDirectionBody", "brLiveRulesStatusBody"]);
  assert.deepEqual(api.HOST_IDS.map((id) => api.hostKey(id)), HOST_KEYS,
    "each host id maps to its own key, without the brLiveRules prefix or the Body suffix");
  ["build", "validate", "render", "mount", "summaryOf", "hostKey"].forEach((name) => {
    assert.equal(typeof api[name], "function", name + " is exported");
  });
});

// --- Awaiting and rejected ------------------------------------------------------------------------------------
test("no package means Awaiting: the two paths are named and no figure is produced", () => {
  const model = api.build({});
  assert.equal(model.published, false);
  assert.equal(model.ok, false);
  assert.deepEqual(model.missing, [api.PATHS.astra, api.PATHS.directions]);
  assert.deepEqual(model.checks, [], "no check runs before a package exists");
  assert.equal(model.astra, undefined, "no artefact is stored while awaiting");
  assert.equal(model.astraView, undefined, "no reading is derived while awaiting");
  assert.equal(model.directionsView, undefined);
  assert.equal(model.limits, undefined);
  assert.deepEqual(api.summaryOf(model), { state: "awaiting", missing: model.missing, checks: 0 });

  const partial = api.build({ astra: packageOf().astra });
  assert.equal(partial.published, false);
  assert.deepEqual(partial.missing, [api.PATHS.directions], "one artefact alone still awaits, naming what is left");
  assert.equal(api.summaryOf(partial).state, "awaiting");
  assert.equal(api.summaryOf(partial).checks, 0);
});

test("a published package with a wrong schema is rejected in full", () => {
  const pkg = packageOf();
  pkg.directions.schema_version = "direction-tables-live-v2";
  const model = api.build(pkg);
  assert.equal(model.published, true, "the package exists, so the state is judged rather than awaited");
  assert.equal(model.ok, false, "one wrong schema version is enough to refuse the whole package");
  const failed = model.checks.filter((entry) => !entry.pass).map((entry) => entry.id);
  assert.deepEqual(failed, ["directions_schema_version"]);
  assert.equal(model.checks.length, 28, "every check runs even when one fails");
  assert.deepEqual(model.problems, ["directions_schema_version \u2014 direction-tables-live-v2"]);
  assert.deepEqual(api.summaryOf(model), { state: "rejected", checks: 28,
    problems: ["directions_schema_version \u2014 direction-tables-live-v2"] });
  assert.deepEqual(api.validate(model).failed, ["directions_schema_version"]);
  assert.equal(api.validate(model).ok, false);
});

// --- The committed two-file package, all twenty-eight checks ---------------------------------------------------
test("the committed artefacts close every one of the twenty-eight checks", () => {
  const model = api.build(packageOf());
  assert.equal(model.ok, true, model.problems.join("; "));
  assert.equal(model.published, true);
  assert.deepEqual(model.checks.map((entry) => entry.id), CHECK_IDS);
  assert.equal(model.checks.length, 28);
  assert.ok(model.checks.every((entry) => entry.pass === true));
  assert.deepEqual(model.problems, []);
  assert.deepEqual(api.validate(model).failed, []);
  assert.equal(api.validate(model).ok, true);

  const summary = api.summaryOf(model);
  assert.equal(summary.state, "published");
  assert.equal(summary.checks, 28);
  assert.deepEqual(summary.hosts, api.HOST_IDS);
  assert.deepEqual(summary.checksRun, CHECK_IDS);

  // The figures section 15 draws, re-added here by hand from the record's own counts.
  const v = model.astraView;
  assert.equal(v.frame.sessions, 88);
  assert.equal(v.frame.first, "2024-12-19");
  assert.equal(v.frame.last, "2026-11-19");
  assert.deepEqual(v.cells.map((cell) => cell.key),
    ["full_5r_approved", "half_3r_approved", "full_5r_direction", "half_3r_direction"]);
  const approved = v.cells[0];
  assert.equal(approved.v1.orders, 262);
  assert.equal(approved.v1.filled, 220);
  assert.equal(approved.v1.net_realised_r, 49.4789, "the first reading stands as published");
  assert.equal(approved.v2.orders, 182);
  assert.equal(approved.v2.filled, 129);
  assert.equal(approved.v2.net_realised_r, 25.9474, "the live-rule revision");
  assert.equal(approved.delta_v2_minus_v1.net_realised_r, -23.5315, "the change is v2 less v1");
  assert.equal(approved.v2.positive, 44);
  assert.equal(approved.v2.negative, 85);
  assert.equal(v.cells[1].v2.net_realised_r, 17.3245);
  assert.equal(v.cells[2].v2.net_realised_r, -65.4326);
  assert.equal(v.cells[3].v2.net_realised_r, -44.9683);
  assert.equal(v.cells[2].v1.net_realised_r, -84.731);
  assert.equal(v.cells[3].v1.net_realised_r, -101.9885);
  assert.ok(model.limits.astra.length > 0 && model.limits.astraNotClaimed.length > 0,
    "the reconciliation states what it refuses to claim");

  // The figures section 16 draws, re-read here by hand from the direction tables.
  const d = model.directionsView;
  assert.equal(d.boundary.sessions, 521);
  assert.equal(d.rebuild.matched_all_three_sources, 521);
  assert.equal(d.offsets["0_gmt"], 221);
  assert.equal(d.offsets["60_bst"], 300);
  assert.equal(d.boundary.clock_changes.length, 4);
  assert.equal(d.weekdayClass.midweek, 417);
  assert.equal(d.weekdayClass.friday, 104);
  assert.equal(d.horizonClasses.midweek_24h, 377);
  assert.equal(d.pairCounts.both_present, 377);
  assert.equal(d.pairCounts.both_non_flat, 270);
  assert.equal(d.pairCounts.inverse, 270);
  assert.equal(d.pairCounts.same_direction, 0);
  assert.equal(d.inverse.pearson_r_both_present, -0.9768);
  assert.equal(d.tables.common_basis_window_521.EURUSD.standalone.hit, 166);
  assert.equal(d.tables.common_basis_window_521.EURUSD.standalone.scored, 312);
  assert.equal(d.tables.common_basis_window_521.EURUSD.models.A.wilson_lower_95_pct, 46.87);
  assert.equal(d.tables.common_basis_astra_union_88.XAUUSD.models.D.hit, 33);
  assert.equal(d.cohorts.cohorts.DXY.sessions, 64);
  assert.equal(d.cohorts.cohorts.DXY.engines.B.correct, 32);
  assert.equal(d.modelC.available, false, "model C carries no band and none is invented for it");
  assert.ok(model.limits.directions.length > 0 && model.limits.directionsNotClaimed.length > 0,
    "the direction tables state what they refuse to claim");
});

// --- One perturbation per check -------------------------------------------------------------------------------
test("one wrong cell breaks the check that owns it and the rejected package draws nothing", () => {
  const cases = [
    ["astra_schema_version", (pkg) => { pkg.astra.schema_version = "x"; }],
    ["astra_is_research_only", (pkg) => { pkg.astra.research_only = false; }],
    ["astra_frame_is_the_88_mornings", (pkg) => { pkg.astra.frame.sessions = 87; }],
    ["astra_orders_split_into_filled_and_unfilled", (pkg) => { pkg.astra.cells[0].v1.unfilled += 1; }],
    ["astra_filled_split_by_r_sign", (pkg) => { pkg.astra.cells[0].v2.open += 1; }],
    ["astra_exits_reconcile", (pkg) => { pkg.astra.cells[1].v1.targets += 1; }],
    ["astra_win_rate_re_derives", (pkg) => { pkg.astra.cells[0].v1.managed_trade_win_rate_pct = 40; }],
    ["astra_target_hit_rate_re_derives", (pkg) => { pkg.astra.cells[0].v1.target_hit_rate_pct = 20; }],
    ["astra_reward_to_risk_and_net_r_re_derive", (pkg) => { pkg.astra.cells[0].v1.net_realised_r = 1; }],
    ["astra_per_instrument_sums_to_pooled",
      (pkg) => { pkg.astra.per_instrument.full_5r_approved.v2.EURUSD.orders += 1; }],
    ["astra_revision_delta_is_v2_minus_v1", (pkg) => { pkg.astra.cells[2].delta_v2_minus_v1.net_realised_r = 1; }],
    ["astra_headline_reads_the_published_revision", (pkg) => { pkg.astra.cells[0].v2.net_realised_r = 30; }],
    ["astra_checks_and_limits_stated", (pkg) => { pkg.astra.not_claimed = []; }],
    ["directions_schema_version", (pkg) => { pkg.directions.schema_version = "x"; }],
    ["directions_is_research_only", (pkg) => { pkg.directions.research_only = null; }],
    ["directions_session_cutoffs_match_their_sources",
      (pkg) => { pkg.directions.session_boundary.cutoff_rebuild.mismatched = 1; }],
    ["directions_no_session_crosses_a_clock_change",
      (pkg) => { pkg.directions.session_boundary.clock_changes.pop(); }],
    ["directions_horizon_counts_re_derive",
      (pkg) => { pkg.directions.horizon_split.horizon_class.unmeasured += 1; }],
    ["directions_outcome_availability_sums",
      (pkg) => { pkg.directions.horizon_split.outcome_availability.EURUSD.missing += 1; }],
    ["directions_inverse_pair_confirmed",
      (pkg) => { pkg.directions.eurusd_dxy_inverse.counts.same_direction = 1; }],
    ["directions_own_basis_accuracy_re_derives",
      (pkg) => { pkg.directions.direction_tables.usd_own_basis_window_521.A.DXY.hit += 1; }],
    ["directions_common_basis_re_derives",
      (pkg) => { pkg.directions.direction_tables.common_basis_window_521.EURUSD.models.B.hit += 1; }],
    ["directions_horizon_split_adds_up",
      (pkg) => { pkg.directions.horizon_split_tables.window_521.XAUUSD.friday.models.A.scored += 1; }],
    ["directions_native_bands_sum_to_the_calls",
      (pkg) => { pkg.directions.native_confidence_bands.window_521.A.markets.DXY.VERY_STRONG.calls += 1; }],
    ["directions_five_baselines_re_derive",
      (pkg) => { pkg.directions.standalone_baselines_five.own_basis_window_521.EUR.hits += 1; }],
    ["directions_call_coverage_re_derives",
      (pkg) => { pkg.directions.call_coverage.window_521.usd_models.A.abstentions += 1; }],
    ["directions_balanced_cohorts_re_derive",
      (pkg) => { pkg.directions.balanced_cohorts_32_32.cohorts.NAS100.engines.B.correct = 33; }],
    ["directions_checks_and_limits_stated", (pkg) => { pkg.directions.not_claimed = []; }]
  ];
  assert.equal(cases.length, CHECK_IDS.length, "one perturbation for every check, and no check left out");
  cases.forEach((entry, index) => {
    const failed = failing(entry[1]);
    assert.ok(failed.indexOf(entry[0]) >= 0,
      "case " + index + " must break " + entry[0] + " but broke " + JSON.stringify(failed));
  });

  const rejected = clone(packageOf());
  rejected.directions.session_boundary.clock_changes.pop();
  const model = api.build(rejected);
  assert.equal(model.ok, false, "one wrong cell refuses the whole package");
  assert.equal(api.summaryOf(model).state, "rejected");
  assert.equal(model.problems.length, 1, "the one broken check names itself and no other check is dragged down");
  assert.ok(model.problems[0].indexOf("directions_no_session_crosses_a_clock_change \u2014 ") === 0, model.problems[0]);
});

// --- Painting ------------------------------------------------------------------------------------------------
// The page draws the three hosts in a browser; the same `render` runs here over a stub of the handful of node methods
// it uses, so the awaiting branch, the rejected branch and the published branch are all exercised over the committed
// artefacts.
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

const nodesOf = (node) => [node].concat(...(node.childNodes || []).map(nodesOf));
const tagged = (host, tag) => nodesOf(host).filter((node) => node.tagName === tag);
const wordsOf = (host) => nodesOf(host).map((node) => node.textContent).join(" ");
const classesOf = (host, name) => nodesOf(host).filter((node) => new RegExp("(^| )" + name + "( |$)")
  .test(node.className));
const hostsFor = () => {
  const map = {};
  api.HOST_IDS.forEach((id) => {
    const node = globalThis.document.createElement("div");
    node.id = id;
    map[api.hostKey(id)] = node;
  });
  return map;
};
const FIGURE = /\d+(\.\d+)? ?%|\b(521|270|88)\b/;

test("an absent package paints Awaiting in all three hosts and a rejected one lists its failed checks", () => {
  const previous = globalThis.document;
  globalThis.document = stubDocument();
  try {
    const waiting = hostsFor();
    assert.equal(api.render(waiting, api.build({})), 0,
      "no host counts as painted while awaiting, yet every one of the three is handed the awaiting panel");
    HOST_KEYS.forEach((key) => {
      const host = waiting[key];
      assert.equal(host.getAttribute("data-br-live-rules-host"), key, "the host is tagged with its own key");
      assert.deepEqual(classesOf(host, "br-pill").map((node) => node.textContent), ["Awaiting"]);
      Object.values(api.PATHS).forEach((item) => {
        assert.ok(wordsOf(host).indexOf(item) >= 0, key + " names the missing file " + item);
      });
      assert.match(wordsOf(host), /no figure is drawn in this section/);
      assert.match(wordsOf(host), /no zero, no blank row and no placeholder table/);
      assert.deepEqual(tagged(host, "TABLE"), [], key + " draws no table while awaiting");
      assert.deepEqual(tagged(host, "SELECT"), [], key + " draws no control while awaiting");
      assert.deepEqual(tagged(host, "SVG"), []);
      assert.equal(FIGURE.test(wordsOf(host)), false, key + " prints no figure while awaiting");
    });

    const broken = clone(packageOf());
    broken.directions.schema_version = "direction-tables-live-v2";
    const rejected = hostsFor();
    assert.equal(api.render(rejected, api.build(broken)), 0,
      "a rejected package paints its refusal in all three hosts and counts none of them as drawn");
    HOST_KEYS.forEach((key) => {
      const host = rejected[key];
      assert.deepEqual(classesOf(host, "br-pill").map((node) => node.textContent), ["Rejected"]);
      assert.match(wordsOf(host), /1 of 28 checks failed, listed here in full/);
      assert.equal(classesOf(host, "br-problems").length, 1, "the failed checks are listed once");
      assert.match(wordsOf(host), /directions_schema_version/);
      assert.deepEqual(tagged(host, "TABLE"), [], key + " draws no table on a rejected package");
    });
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});

test("the two committed artefacts paint all three hosts, the first reading beside its revision", () => {
  const previous = globalThis.document;
  globalThis.document = stubDocument();
  try {
    const hosts = hostsFor();
    const model = api.build(packageOf());
    assert.equal(api.render(hosts, model), 3, "all three hosts paint");
    HOST_KEYS.forEach((key) => {
      const words = wordsOf(hosts[key]);
      assert.equal(/NaN|\[object |\[object Object\]/.test(words), false, key + " leaks no failed conversion");
      assert.equal(/undefined/.test(words), false, key + " prints no undefined");
    });

    // Section 15: the four conditions, the first reading kept as history beside the live-rule revision.
    const v2 = hosts.v2;
    assert.deepEqual(tagged(v2, "SELECT"), [], "the reconciliation carries no control of its own");
    assert.equal(tagged(v2, "TABLE").length, 3, "the pooled table, the per-market table and the exits");
    assert.deepEqual(classesOf(v2, "br-figure").map((node) => node.textContent),
      ["+25.9474 R", "+17.3245 R", "-65.4326 R", "-44.9683 R"], "the four revised headline figures, in their order");
    const v2Words = wordsOf(v2);
    ["Orders", "Filled trades", "Positive R outcomes", "Negative R outcomes", "Win rate", "Realised reward-to-risk",
      "Net R", "Drawdown (R)"].forEach((heading) => {
      assert.ok(v2Words.indexOf(heading) >= 0, "the table names " + heading + " in plain English");
    });
    assert.match(v2Words, /First reading \(v1, kept as history\)/);
    assert.match(v2Words, /Live-rule revision \(v2\)/);
    assert.match(v2Words, /Change, revised minus first/);
    assert.match(v2Words, /\+49\.4789/, "the first reading's net R is still printed, beside its revision");
    assert.match(v2Words, /\+0\.0811/);
    assert.match(v2Words, /-84\.7310/);
    assert.match(v2Words, /-101\.9885/);
    assert.match(v2Words, /-23\.5315/, "the change on the headline condition is printed");
    assert.match(v2Words, /The first reading stands as published/);
    assert.match(v2Words, /not an improvement claim, a live result or an edge/);
    assert.match(v2Words, /262/, "the first reading's order count is printed");
    assert.match(v2Words, /182/, "the revision's order count is printed");
    assert.equal(/\bnull\b/.test(wordsOf(v2)), false, "the reconciliation prints no null");

    // Section 16: the session, the horizon, the pair and the direction tables.
    const direction = hosts.direction;
    assert.deepEqual(tagged(direction, "SELECT"), []);
    assert.equal(tagged(direction, "TABLE").length, 17, "the session, horizon, tables, bands and cohorts");
    const directionWords = wordsOf(direction);
    assert.match(directionWords, /270 of 270 pairs move against each other/);
    assert.match(directionWords, /-0\.9768/, "the Pearson correlation over the both-present pairs is printed");
    assert.match(directionWords, /166\/312 53\.21 % \(47\.66\)/, "the EUR/USD common-basis standalone cell");
    assert.match(directionWords, /No band is harmonised across models/);
    assert.match(directionWords, /no band is invented|none is invented/, "model C is given no band");
    assert.match(directionWords, /Monday to Thursday against the weekend hold/);
    assert.match(directionWords, /The five live Layer 1 directional baselines/);
    assert.match(directionWords, /The five balanced cohorts/);
    assert.equal(/NaN|\[object /.test(directionWords), false);

    // Section 17: what was read, what was re-derived, and what the records refuse to claim.
    const status = hosts.status;
    assert.deepEqual(tagged(status, "SELECT"), []);
    assert.equal(tagged(status, "TABLE").length, 2, "the reading table and the checks");
    const statusWords = wordsOf(status);
    assert.match(statusWords, /28 reconciliations re-derived in the browser from these two files/);
    assert.match(statusWords, /All 28 pass\./);
    Object.values(api.SCHEMA).forEach((schema) => {
      assert.ok(statusWords.indexOf(schema) >= 0, "the reading table names " + schema);
    });
    Object.values(api.PATHS).forEach((item) => {
      assert.ok(statusWords.indexOf(item) >= 0, "the reading table names " + item);
    });
    assert.match(statusWords, /no model is selected/, "the reconciliation's own not-claimed lines are quoted");
    assert.match(statusWords, /no polarity change/, "the direction tables' own not-claimed lines are quoted");
    assert.match(statusWords, /No price path, no candle and no historical tape/);
    assert.equal(/\bnull\b/.test(statusWords), false);
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});

// --- The page wiring -----------------------------------------------------------------------------------------
const SECTIONS = [
  { shell: "section-live-rules-v2", key: "live-rules-astra-v2", title: "brLiveRulesV2Title", number: 15 },
  { shell: "section-live-rules-direction", key: "live-rules-direction-tables", title: "brLiveRulesDirectionTitle",
    number: 16 },
  { shell: "section-live-rules-status", key: "live-rules-status", title: "brLiveRulesStatusTitle", number: 17 }
];
const STYLED = ["br-grid", "br-card", "br-figure", "br-panel", "br-pill", "br-table-wrap", "br-caveat", "br-foot",
  "br-problems", "br-compare-status", "br-disclosure", "br-subhead", "br-note", "br-section-note", "br-split"];

test("the page loads the module, hosts its three sections and styles every class it emits", () => {
  const html = fs.readFileSync(PAGE, "utf8");
  const style = html.slice(html.indexOf("<style"), html.indexOf("</style>"));

  api.HOST_IDS.forEach((id, index) => {
    const spec = SECTIONS[index];
    assert.equal(html.split('id="' + id + '"').length - 1, 1, id + " is one empty div waiting for its host");
    const hostAt = html.indexOf('id="' + id + '"');
    const shellAt = html.lastIndexOf('id="' + spec.shell + '"', hostAt);
    assert.ok(shellAt > 0, id + " sits inside its own section shell");
    const shell = html.slice(shellAt, hostAt);
    assert.ok(shell.indexOf('data-br-section="' + spec.key + '"') >= 0,
      spec.shell + " is marked as its own section");
    assert.ok(shell.indexOf('aria-labelledby="' + spec.title + '"') >= 0);
    assert.ok(shell.indexOf('id="' + spec.title + '"><span class="br-num">' + spec.number + "</span>") >= 0,
      "section " + spec.number + " carries its own number");
  });

  // The three shells sit together, after the four-artefact review and before the sources list.
  const hostsAt = api.HOST_IDS.map((id) => html.indexOf('id="' + id + '"'));
  hostsAt.forEach((at, index) => {
    if (index > 0) assert.ok(at > hostsAt[index - 1], "the hosts appear in the module's own order");
  });
  assert.ok(hostsAt[0] > html.indexOf('id="brReviewStatusBody"'),
    "the live-rules update follows the four-artefact review");
  assert.ok(hostsAt[hostsAt.length - 1] < html.indexOf('id="brSources"'),
    "the update closes before the sources list");

  // The module itself, loaded once, after the last host it paints.
  const script = html.indexOf('<script src="backtester/assets/backtest-results-live-rules.js?v=');
  assert.ok(script > hostsAt[hostsAt.length - 1], "the script loads after the hosts it mounts into");
  assert.equal(html.split("backtester/assets/backtest-results-live-rules.js").length - 1, 1,
    "the module is loaded once");

  // The contents entries jump to shells that exist.
  ["section-live-rules-v2", "section-live-rules-status"].forEach((shell) => {
    assert.ok(html.indexOf('<a href="#' + shell + '">') > 0, "the contents name " + shell);
    assert.ok(html.indexOf('id="' + shell + '"') > 0);
  });

  // Every class the module emits carries a rule in the page's own stylesheet.
  STYLED.forEach((name) => {
    assert.ok(style.indexOf("." + name) >= 0, "." + name + " is styled by the page");
  });
  [".br-pill.pending", ".br-pill.none", ".br-figure.is-negative", ".br-figure.is-positive"].forEach((selector) => {
    assert.ok(style.indexOf(selector) >= 0, selector + " is styled by the page");
  });
});
