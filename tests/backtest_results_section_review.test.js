"use strict";

/**
 * The consolidated Backtest Results review, sections 1 to 5 (page sections 10 to 14).
 *
 * The module reads exactly four committed artefacts under data/usd-layer1-inputs/ and no other file, recounts every
 * count from the artefacts' own rows and blocks, and draws nothing unless all twenty-nine checks pass. These tests hold
 * it to its paths, its schemas and its exports; to the awaiting branch, where it names the four files and prints no
 * figure and no zero; to the rejected branch, where it lists the failed checks alone; to the real four-file package,
 * where all five hosts paint and every reconciled figure holds; and to one perturbation per check, so that a single
 * wrong cell is proven to break the check that owns it. The page wiring is held here too: the five hosts the module
 * mounts into, the script tag that loads it, every anchor it links and every class it emits.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const api = require("../backtester/assets/backtest-results-section-review");

const ROOT = path.join(__dirname, "..");
const MODULE = path.join(ROOT, "backtester/assets/backtest-results-section-review.js");
const PAGE = path.join(ROOT, "backtest-results.html");

const CHECK_IDS = [
  "arrival_schema_version", "models_schema_version", "execution_schema_version", "ladders_schema_version",
  "arrival_is_research_only", "models_is_research_only", "execution_is_research_only", "ladders_is_research_only",
  "arrival_funnel_sums_to_the_window", "arrival_calls_split_by_direction", "arrival_abstentions_split",
  "arrival_bands_sum_to_calls", "arrival_gate_union_holds", "arrival_gate_states_close_the_window",
  "arrival_failed_check_matrix_sums_to_the_window", "arrival_completeness_splits_the_calls",
  "arrival_conditions_are_published", "arrival_benchmark_accuracy_re_derives",
  "models_publish_the_four_named_models", "models_keep_astra_run_8308_apart", "models_directional_rows_reconcile",
  "execution_carries_both_ladder_sources", "execution_lane_arithmetic_holds", "execution_publishes_the_replay_apart",
  "execution_keeps_the_frozen_41_separate", "execution_direction_filter_is_named", "matched_sessions_reconcile",
  "ladders_rung_counts_re_derive", "limits_stated"
];
const HOST_KEYS = ["arrival", "models", "execution", "gallery", "status"];

const read = (target) => JSON.parse(fs.readFileSync(path.join(ROOT, target), "utf8"));
const clone = (value) => JSON.parse(JSON.stringify(value));
const packageOf = () => ({
  arrival: read(api.PATHS.arrival), models: read(api.PATHS.models), execution: read(api.PATHS.execution),
  ladders: read(api.PATHS.ladders)
});
const failing = (mutate) => {
  const pkg = packageOf();
  mutate(pkg);
  return api.build(pkg).checks.filter((entry) => !entry.pass).map((entry) => entry.id);
};

// --- Paths, schemas and exports -------------------------------------------------------------------------------
test("the module reads only its own four artefacts and exports one surface", () => {
  assert.deepEqual(Object.keys(api.PATHS), ["arrival", "models", "execution", "ladders"]);
  assert.deepEqual(Object.keys(api.SCHEMA), ["arrival", "models", "execution", "ladders"]);
  assert.deepEqual(Object.values(api.SCHEMA), ["usd-l1-usd-25f-four-condition-report-v1",
    "usd-l1-four-engine-comparison-summary-v1", "usd-25f-v12-direction-filtered-l2l-v1",
    "usd-l1-usd-25f-l2l-expanded-grid-v1"]);
  Object.keys(api.PATHS).forEach((key) => {
    assert.match(api.PATHS[key], /^data\/usd-layer1-inputs\//, key + " sits in the sealed USD input directory");
    assert.ok(fs.existsSync(path.join(ROOT, api.PATHS[key])), key + " is committed");
  });

  // Every data path hard-coded anywhere in the module, comments aside, is one of those four: no hidden fifth read.
  const source = fs.readFileSync(MODULE, "utf8");
  const literals = source.match(/"(?:\.\.\/)?data\/[^"]*"/g) || [];
  const unique = Array.from(new Set(literals.map((literal) => literal.slice(1, -1)))).sort();
  assert.deepEqual(unique, Object.values(api.PATHS).slice().sort(),
    "the module names no data path other than its own four artefacts");
  assert.equal((source.match(/root\.fetch\(/g) || []).length, 1, "one fetch, inside fetchJson, on the passed path");
  const calls = source.match(/fetchJson\([^)]*\)/g) || [];
  assert.deepEqual(Array.from(new Set(calls)).sort(),
    ["fetchJson(PATHS.arrival)", "fetchJson(PATHS.execution)", "fetchJson(PATHS.ladders)", "fetchJson(PATHS.models)",
      "fetchJson(path)"].sort(), "the only fetchJson calls are the four artefacts");

  assert.deepEqual(api.USD_MODELS.map((spec) => spec.letter), ["A", "B", "C", "D"]);
  assert.deepEqual(api.USD_MODELS.map((spec) => spec.id),
    ["live_layer1_usd_24h", "baseline_A", "candidate_B", "astra_cohort_8310"]);
  assert.deepEqual(api.FRAMES.map((frame) => frame.id), ["matched_all_four_88", "window_521", "live_supported"]);
  assert.deepEqual(api.MARKETS.map((market) => market.id), ["DXY", "EURUSD", "XAUUSD", "NAS100", "BTCUSD"]);
  assert.deepEqual(api.LANES.map((lane) => lane.id), ["EURUSD", "XAUUSD", "NAS100", "BTCUSD"],
    "DXY is scored directionally and is never a ladder lane");
  assert.deepEqual(api.LADDERS.map((ladder) => ladder.label), ["Full 5R", "Half 3R"]);
  assert.deepEqual(api.GATES.map((gate) => gate.label),
    ["All eligible setups in the predicted direction", "Only when the model recommends trading"]);
  assert.deepEqual(api.SOURCES.map((entry) => entry.id), ["engine_direction", "standalone_expanded"]);
  assert.deepEqual(api.OUTCOMES.map((entry) => entry.id), ["all", "target", "stop", "open", "no_fill"]);
  assert.equal(api.ARCHIVED_FROM, "2026-10-05", "the archived ladder's first session");
  assert.ok(typeof api.PAGE_ROWS === "number" && api.PAGE_ROWS > 0, "the gallery pager states its own page size");

  assert.deepEqual(api.HOST_IDS, ["brReviewArrivalBody", "brReviewModelsBody", "brReviewExecutionBody",
    "brReviewGalleryBody", "brReviewStatusBody"]);
  assert.deepEqual(api.HOST_IDS.map((id) => api.hostKey(id)), HOST_KEYS,
    "each host id maps to its own key, without the brReview prefix or the Body suffix");
  ["build", "validate", "render", "mount", "summaryOf", "hostKey"].forEach((name) => {
    assert.equal(typeof api[name], "function", name + " is exported");
  });
});

// --- Awaiting and rejected ------------------------------------------------------------------------------------
test("no package means Awaiting: the four paths are named and no figure is produced", () => {
  const model = api.build({});
  assert.equal(model.published, false);
  assert.equal(model.ok, false);
  assert.deepEqual(model.missing, [api.PATHS.arrival, api.PATHS.models, api.PATHS.execution, api.PATHS.ladders]);
  assert.deepEqual(model.checks, [], "no check runs before a package exists");
  assert.equal(model.arrival, undefined, "no artefact is stored while awaiting");
  assert.equal(model.arrivalView, undefined, "no reading is derived while awaiting");
  assert.equal(model.limits, undefined);
  assert.deepEqual(api.summaryOf(model), { state: "awaiting", missing: model.missing, checks: 0 });

  // One artefact alone still awaits, naming only what is left.
  const partial = api.build({ arrival: packageOf().arrival });
  assert.equal(partial.published, false);
  assert.deepEqual(partial.missing, [api.PATHS.models, api.PATHS.execution, api.PATHS.ladders]);
  assert.equal(api.summaryOf(partial).state, "awaiting");
  assert.equal(api.summaryOf(partial).checks, 0);
});

test("a published package with a wrong schema is rejected in full", () => {
  const pkg = packageOf();
  pkg.arrival.schema_version = "usd-l1-usd-25f-four-condition-report-v2";
  const model = api.build(pkg);
  assert.equal(model.published, true, "the package exists, so the state is judged rather than awaited");
  assert.equal(model.ok, false, "one wrong schema version is enough to refuse the whole package");
  const failed = model.checks.filter((entry) => !entry.pass).map((entry) => entry.id);
  assert.deepEqual(failed, ["arrival_schema_version"]);
  assert.equal(model.checks.length, 29, "every check runs even when the first one fails");
  assert.deepEqual(model.problems,
    ["arrival_schema_version \u2014 usd-l1-usd-25f-four-condition-report-v2"]);
  assert.deepEqual(api.summaryOf(model), { state: "rejected", checks: 29,
    problems: ["arrival_schema_version \u2014 usd-l1-usd-25f-four-condition-report-v2"] });
  assert.deepEqual(api.validate(model).failed, ["arrival_schema_version"]);
  assert.equal(api.validate(model).ok, false);
});

// --- The committed four-file package, all twenty-nine checks -------------------------------------------------
test("the committed four artefacts close every one of the twenty-nine checks", () => {
  const model = api.build(packageOf());
  assert.equal(model.ok, true, model.problems.join("; "));
  assert.equal(model.published, true);
  assert.deepEqual(model.checks.map((entry) => entry.id), CHECK_IDS);
  assert.equal(model.checks.length, 29);
  assert.ok(model.checks.every((entry) => entry.pass === true));
  assert.deepEqual(model.problems, []);
  assert.deepEqual(api.validate(model).failed, []);
  assert.equal(api.validate(model).ok, true);

  const summary = api.summaryOf(model);
  assert.equal(summary.state, "published");
  assert.equal(summary.checks, 29);
  assert.deepEqual(summary.models, api.USD_MODELS.map((spec) => spec.id));
  assert.deepEqual(summary.hosts, api.HOST_IDS);
  assert.deepEqual(summary.checksRun, CHECK_IDS);

  // The figures the five hosts draw, re-added here by hand from the artefacts' own counts.
  const funnel = model.arrivalView.funnel;
  const outcomes = model.arrivalView.outcomes;
  assert.equal(funnel.run, 521);
  assert.equal(funnel.calls, 109);
  assert.equal(funnel.bullish + funnel.bearish, 109, "54 bullish and 55 bearish");
  assert.deepEqual([outcomes.allowed, outcomes.blocked, outcomes.abstained], [17, 318, 186]);
  assert.equal(outcomes.allowed + outcomes.blocked + outcomes.abstained, 521);
  assert.equal(model.arrivalView.gate.gate_states.open, 205);
  assert.deepEqual(model.arrivalView.gate.gate_states, { open: 205, closed: 312, undefined: 4 });
  assert.equal(model.arrivalView.gate.by_outcome_and_failed_check["allowed|"], 17);
  assert.equal(funnel.sessions_with_all_twelve_signals, 278, "278 mornings carried all twelve signals");
  assert.equal(funnel.calls_on_all_twelve_signals, 54, "54 of the calls were on those mornings");
  assert.equal(model.arrivalView.conditions.length, 4, "four published conditions, two of them blocked");
  assert.equal(model.simulationView.matched.sessions, 64, "the 64-morning matched frame");
  assert.equal(model.replayView.reconstruction.sessions_from_the_snapshot_on, 41, "the 41-morning replay");
  assert.equal(model.replayView.reconstruction.sessions_before_the_anchors, 480);
  assert.equal(model.replayView.reconstruction.first_session_after_the_anchors, api.ARCHIVED_FROM);
  assert.deepEqual(model.gridView.totals, { full_rungs: 245, half_rungs: 486 });
  ["EURUSD", "XAUUSD", "NAS100", "BTCUSD"].forEach((lane) => {
    assert.ok(Object.keys(model.gridView.instruments[lane]).length > 0, lane + " has its own rung counts");
  });
  assert.equal(model.simulationView.primary.sessions.window_sessions, 521);
  assert.equal(model.simulationView.primary.sessions.tested, 109);
  assert.equal(model.simulationView.primary.sessions.sessions_without_a_direction, 412);
  assert.equal(model.simulationView.primary.sessions.blocked_with_a_direction, 1);
  assert.equal(model.simulationView.primary.sessions.tested +
    model.simulationView.primary.sessions.sessions_without_a_direction, 521);
  assert.ok(model.limits.arrival.length > 0 && model.limits.models.length > 0 && model.limits.ledger.length > 0,
    "every artefact states what it refuses to claim");
});


// --- One perturbation per check -------------------------------------------------------------------------------
test("one wrong cell breaks the check that owns it and the rejected package draws nothing", () => {
  const source = (pkg, key) => pkg.execution.sources.filter((entry) => entry.key === key)[0];
  const cases = [
    ["arrival_schema_version", (pkg) => { pkg.arrival.schema_version = "x"; }],
    ["models_schema_version", (pkg) => { pkg.models.schema_version = "x"; }],
    ["execution_schema_version", (pkg) => { pkg.execution.schema_version = "x"; }],
    ["ladders_schema_version", (pkg) => { pkg.ladders.schema_version = "x"; }],
    ["arrival_is_research_only", (pkg) => { pkg.arrival.research_only = false; }],
    ["models_is_research_only", (pkg) => { pkg.models.research_only = "yes"; }],
    ["execution_is_research_only", (pkg) => { pkg.execution.research_only = null; }],
    ["ladders_is_research_only", (pkg) => { delete pkg.ladders.research_only; }],
    ["arrival_funnel_sums_to_the_window", (pkg) => { pkg.arrival.sessions.outcomes.blocked += 1; }],
    ["arrival_calls_split_by_direction", (pkg) => { pkg.arrival.sessions.bearish += 1; }],
    ["arrival_abstentions_split", (pkg) => { pkg.arrival.sessions.abstentions.deadband_no_call += 1; }],
    ["arrival_bands_sum_to_calls", (pkg) => { pkg.arrival.sessions.bands["1"] += 1; }],
    ["arrival_gate_union_holds", (pkg) => { pkg.arrival.gate_reconciliation.E3.E3_only += 1; }],
    ["arrival_gate_states_close_the_window",
      (pkg) => { pkg.arrival.gate_reconciliation.gate_states.open += 1; }],
    ["arrival_failed_check_matrix_sums_to_the_window",
      (pkg) => { pkg.arrival.gate_reconciliation.by_outcome_and_failed_check["allowed|"] = 18; }],
    ["arrival_completeness_splits_the_calls",
      (pkg) => { pkg.arrival.conditions[0].benchmark.by_data_completeness.short_of_twelve.calls += 1; }],
    ["arrival_conditions_are_published", (pkg) => { pkg.arrival.conditions.pop(); }],
    ["arrival_benchmark_accuracy_re_derives",
      (pkg) => { pkg.arrival.conditions[0].benchmark.accuracy_pct = 50; }],
    ["models_publish_the_four_named_models",
      (pkg) => { pkg.models.engines = pkg.models.engines.filter((entry) => entry.id !== "candidate_B"); }],
    ["models_keep_astra_run_8308_apart",
      (pkg) => { pkg.models.engines = pkg.models.engines.filter((entry) => entry.id !== "astra_run_8308"); }],
    ["models_directional_rows_reconcile", (pkg) => {
      const row = pkg.models.directional.filter((entry) => entry.frame === "window_521" &&
        entry.engine === "baseline_A" && entry.market === "DXY" && entry.direction === "all" &&
        entry.band === "all")[0];
      row.hit += 1;
    }],
    ["execution_carries_both_ladder_sources", (pkg) => { pkg.execution.sources.pop(); }],
    ["execution_lane_arithmetic_holds",
      (pkg) => { source(pkg, "engine_direction").rules.documented_reclaim_5r.markets.EURUSD.target += 1; }],
    ["execution_publishes_the_replay_apart",
      (pkg) => { pkg.execution.reconstruction.sessions_before_the_anchors = 479; }],
    ["execution_keeps_the_frozen_41_separate",
      (pkg) => { pkg.execution.reconstruction.preserved_historical_results.eligible_sessions = 40; }],
    ["execution_direction_filter_is_named", (pkg) => { pkg.execution.direction_filter.rule = "other_rule_v1"; }],
    ["matched_sessions_reconcile",
      (pkg) => { pkg.execution.matched_sessions.headline.astra_trade.five_r.win_rate_pct = 50; }],
    ["ladders_rung_counts_re_derive", (pkg) => { pkg.ladders.totals.full_rungs += 1; }],
    ["limits_stated", (pkg) => { pkg.execution.not_claimed = []; }],
    ["limits_stated", (pkg) => { pkg.models.limits = []; }]
  ];
  cases.forEach((entry, index) => {
    const failed = failing(entry[1]);
    assert.ok(failed.indexOf(entry[0]) >= 0,
      "case " + index + " must break " + entry[0] + " but broke " + JSON.stringify(failed));
  });

  const rejected = clone(packageOf());
  rejected.execution.direction_filter.rule = "other_rule_v1";
  const model = api.build(rejected);
  assert.equal(model.ok, false, "one wrong cell refuses the whole package");
  assert.equal(api.summaryOf(model).state, "rejected");
  assert.equal(model.problems.length, 1, "the one broken check names itself and no other check is dragged down");
  assert.ok(model.problems[0].indexOf("execution_direction_filter_is_named \u2014 ") === 0, model.problems[0]);
});


// --- Painting ------------------------------------------------------------------------------------------------
// The page draws the five hosts in a browser; the same `render` runs here over a stub of the handful of node methods
// it uses, so the awaiting branch, the rejected branch and the published branch are all exercised over the committed
// artefacts: an absent package names its four files and prints no figure, a rejected one lists its failed checks and
// draws no table, and the four present files paint all five hosts.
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
const classesOf = (host, name) => nodesOf(host).filter((node) => new RegExp("(^| )" + name + "( |$)")
  .test(node.className));
/** The five hosts the page carries, keyed the way the module keys them. */
const hostsFor = () => {
  const map = {};
  api.HOST_IDS.forEach((id) => {
    const node = globalThis.document.createElement("div");
    node.id = id;
    map[api.hostKey(id)] = node;
  });
  return map;
};
const FIGURE = /\d+(\.\d+)? ?%|\b(521|318|375|205|88|455)\b/;


test("an absent package paints Awaiting in all five hosts and a rejected one lists its failed checks", () => {
  const previous = globalThis.document;
  globalThis.document = stubDocument();
  try {
    const waiting = hostsFor();
    assert.equal(api.render(waiting, api.build({})), 0,
      "no host counts as painted while awaiting, yet every one of the five is handed the awaiting panel");
    HOST_KEYS.forEach((key) => {
      const host = waiting[key];
      assert.equal(host.getAttribute("data-br-review-host"), key, "the host is tagged with its own key");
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
    broken.arrival.schema_version = "usd-l1-usd-25f-four-condition-report-v2";
    const rejected = hostsFor();
    assert.equal(api.render(rejected, api.build(broken)), 0,
      "a rejected package paints its refusal in all five hosts and counts none of them as drawn");
    HOST_KEYS.forEach((key) => {
      const host = rejected[key];
      assert.deepEqual(classesOf(host, "br-pill").map((node) => node.textContent), ["Rejected"]);
      assert.match(wordsOf(host), /1 of 29 checks failed, listed here in full/);
      assert.equal(classesOf(host, "br-problems").length, 1, "the failed checks are listed once");
      assert.match(wordsOf(host), /arrival_schema_version/);
      assert.deepEqual(tagged(host, "TABLE"), [], key + " draws no table on a rejected package");
      assert.deepEqual(tagged(host, "SELECT"), []);
    });
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});


test("the four committed artefacts paint all five hosts, each on its own controls and its own figures", () => {
  const previous = globalThis.document;
  globalThis.document = stubDocument();
  try {
    const hosts = hostsFor();
    const model = api.build(packageOf());
    assert.equal(api.render(hosts, model), 5, "all five hosts paint");
    HOST_KEYS.forEach((key) => {
      const words = wordsOf(hosts[key]);
      assert.equal(/NaN|\[object |\[object Object\]/.test(words), false, key + " leaks no failed conversion");
      assert.equal(/undefined/.test(words), key === "arrival",
        key === "arrival" ? "only the E2 rule's own quoted \"closed or undefined\" may print"
          : key + " prints no undefined");
      assert.equal(/\bnull\b/.test(words), false, key + " prints no null");
    });

    // Section 1: the morning funnel, re-added from the four-condition report's own counts.
    const arrival = hosts.arrival;
    assert.deepEqual(tagged(arrival, "SELECT"), [], "the arrival section carries no control of its own");
    assert.equal(tagged(arrival, "TABLE").length, 9, "funnel, gates, tallies, conditions and completeness");
    assert.deepEqual(classesOf(arrival, "br-figure").map((node) => node.textContent),
      ["521", "109", "17", "318", "186"]);
    assert.match(wordsOf(arrival), /Allowed 17 \+ blocked 318 \+ abstained 186 = 521 of 521 mornings\./);
    assert.match(wordsOf(arrival), /Gate states across the window: open 205, closed 312, undefined 4, total 521\./);
    assert.match(wordsOf(arrival), /316 \+ 6 \u2013 4 = 318|316 \+ 6 \u2212 4 = 318/,
      "E2 + E3 less the mornings failing both closes the blocked count");
    assert.match(wordsOf(arrival), /278 of 521 mornings carried all twelve signals/);
    assert.match(wordsOf(arrival), /54 bullish/, "the direction split is printed");

    // Section 2: the four models, fixed A to D, each on its own denominator.
    const models = hosts.models;
    assert.deepEqual(tagged(models, "SELECT").map((node) => node.id),
      ["brReviewFrame", "brReviewModelMarket"], "its own two controls, not the page's four filters");
    assert.equal(tagged(models, "TABLE").length, 3);
    assert.match(wordsOf(models), /A \u00b7 Live USD Layer 1 24H/);
    assert.match(wordsOf(models), /B \u00b7 Equal-Weighted Programmatic Baseline/);
    assert.match(wordsOf(models), /C \u00b7 Research-led candidate v0\.2\.1/);
    assert.match(wordsOf(models), /D \u00b7 Astra run 8310/);
    assert.match(wordsOf(models), /54\.84 %/, "model A's accuracy on the 88-morning union");
    assert.match(wordsOf(models), /45\.83 %/, "model D's accuracy on the same frame");
    assert.match(wordsOf(models), /astra_run_8308|run 8308/, "run 8308 is kept apart from model D");

    // Section 3: the ladder ledger, its two sources, the 41-morning replay and the 64 matched mornings.
    const execution = hosts.execution;
    assert.deepEqual(tagged(execution, "SELECT"), []);
    assert.equal(tagged(execution, "TABLE").length, 5);
    assert.match(wordsOf(execution), /priced on the expanded fixed grid of 245 full rungs and 486 half rungs/);
    assert.match(wordsOf(execution), /480 of those mornings precede the anchors/);
    assert.match(wordsOf(execution), /the archived pre-session ladder covers only the 41 mornings from 2026-10-05/);
    assert.match(wordsOf(execution), /109 of the 521 mornings were calls and armed one side each/);
    assert.match(wordsOf(execution), /64/, "the 64-morning matched frame is printed");

    // Section 4: the gallery, one card per ledger row, 24 at a time.
    const gallery = hosts.gallery;
    assert.deepEqual(tagged(gallery, "SELECT").map((node) => node.id),
      ["brReviewSource", "brReviewLadder", "brReviewGalleryMarket"]);
    assert.equal(tagged(gallery, "TABLE").length, 1, "the 64 matched mornings, one row each");
    assert.equal(classesOf(gallery, "br-trade").length, api.PAGE_ROWS, "24 cards by default");
    const chips = classesOf(gallery, "br-chip").map((node) => node.textContent);
    assert.deepEqual(chips.slice(0, api.OUTCOMES.length), api.OUTCOMES.map((entry) => entry.label),
      "one outcome chip per outcome, in the artefacts' own order");
    assert.equal(chips.length, api.OUTCOMES.length + 1, "the five outcome chips and the pager's own button");
    assert.match(chips[chips.length - 1], /^Show \d+ more of \d+$/,
      "the last chip is the pager, stated as what is left and not as a placeholder");
    assert.match(wordsOf(gallery), /375 order rows match these controls out of 375 on /);
    assert.match(wordsOf(gallery), /345 of those 375 orders filled, 46 reached the target, 248 the stop/);
    assert.match(wordsOf(gallery), /Show 24 more of 375/, "the pager states what is left, not a placeholder");
    assert.match(wordsOf(gallery), /Every card is one order row printed by the ledger itself/);
    assert.equal(/\[object Object\]/.test(wordsOf(gallery)), false,
      "a cancelled row prints its own reason, never a stringified object");

    // Section 5: what was read, what was re-derived, and what the artefacts refuse to claim.
    const status = hosts.status;
    assert.deepEqual(tagged(status, "SELECT"), []);
    assert.equal(tagged(status, "TABLE").length, 2);
    assert.match(wordsOf(status), /29 reconciliations re-derived in the browser from these four files/);
    assert.match(wordsOf(status), /All 29 pass\./);
    Object.values(api.SCHEMA).forEach((schema) => {
      assert.ok(wordsOf(status).indexOf(schema) >= 0, "the reading table names " + schema);
    });
    assert.match(wordsOf(status), /49\.48/,
      "the unverifiable Astra figure is named as unverifiable, not printed as a result");
    assert.match(wordsOf(status), /nothing here is an approval, a validated edge, a PA-1 or a trade/);
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});


// --- The page wiring -----------------------------------------------------------------------------------------
const SECTIONS = ["arrival", "models", "ledger", "gallery", "limits"];
const STYLED = ["br-grid", "br-card", "br-figure", "br-panel", "br-pill", "br-gallery", "br-gallery-bar", "br-trade",
  "br-trade-meta", "br-chip", "br-table-wrap", "br-caveat", "br-foot", "br-problems", "br-compare-status",
  "br-compare-filters", "br-disclosure", "br-subhead", "br-filterbar-note", "br-section-note", "br-empty"];

test("the page loads the module, hosts its five sections and styles every class it emits", () => {
  const html = fs.readFileSync(PAGE, "utf8");
  const style = html.slice(html.indexOf("<style"), html.indexOf("</style>"));
  const titles = ["brReviewArrival", "brReviewModels", "brReviewLedger", "brReviewGallery", "brReviewLimits"];

  assert.deepEqual(api.HOST_IDS.map((id) => id.replace(/Body$/, "")),
    ["brReviewArrival", "brReviewModels", "brReviewExecution", "brReviewGallery", "brReviewStatus"],
    "the hosts are named for what they hold, the ledger host included");
  api.HOST_IDS.forEach((id, index) => {
    assert.equal(html.split('id="' + id + '"').length - 1, 1, id + " is one empty div waiting for its host");
    const hostAt = html.indexOf('id="' + id + '"');
    const shellAt = html.lastIndexOf('id="section-review-', hostAt);
    assert.ok(shellAt > 0, id + " sits inside its own section-10-to-14 shell");
    const shell = html.slice(shellAt, hostAt);
    assert.equal(html.slice(shellAt + 4, html.indexOf('"', shellAt + 4)), "section-review-" + SECTIONS[index]);
    assert.ok(shell.indexOf('data-br-section="usd-layer1-review-' + SECTIONS[index] + '"') >= 0,
      "the shell is numbered and marked as a review section");
    assert.ok(shell.indexOf('aria-labelledby="' + titles[index] + 'Title"') >= 0);
    assert.ok(shell.indexOf('id="' + titles[index] + 'Title"><span class="br-num">' + (10 + index) +
      "</span>") >= 0, "section " + (10 + index) + " carries its own number");
  });

  // The five shells sit together, after the ladder section of the forward record and before the sources list.
  const hostsAt = api.HOST_IDS.map((id) => html.indexOf('id="' + id + '"'));
  hostsAt.forEach((at, index) => {
    if (index > 0) assert.ok(at > hostsAt[index - 1], "the hosts appear in the module's own order");
  });
  assert.ok(hostsAt[0] > html.indexOf('id="section-standalone-layer1"'),
    "the review follows the sections already on the page");
  assert.ok(hostsAt[hostsAt.length - 1] < html.indexOf('id="brSources"'),
    "the review closes before the sources list");

  // The module itself, loaded once, after the last host it paints.
  const script = html.indexOf('<script src="backtester/assets/backtest-results-section-review.js?v=');
  assert.ok(script > hostsAt[hostsAt.length - 1], "the script loads after the hosts it mounts into");
  assert.equal(html.split("backtester/assets/backtest-results-section-review.js").length - 1, 1,
    "the module is loaded once");

  // The three table-of-contents entries jump to shells that exist.
  ["arrival", "ledger", "limits"].forEach((name) => {
    const anchor = html.indexOf('<a href="#section-review-' + name + '">');
    assert.ok(anchor > 0, "the contents name the " + name + " section");
    assert.ok(html.indexOf('id="section-review-' + name + '"') > 0);
  });

  // Every class the module emits carries a rule in the page's own stylesheet.
  STYLED.forEach((name) => {
    assert.ok(style.indexOf("." + name) >= 0, "." + name + " is styled by the page");
  });
  [".br-pill.pending", ".br-pill.none", ".br-figure.is-negative", ".br-figure.is-positive", ".is-target",
    ".is-stop", ".is-open"].forEach((selector) => {
    assert.ok(style.indexOf(selector) >= 0, selector + " is styled by the page");
  });
});

