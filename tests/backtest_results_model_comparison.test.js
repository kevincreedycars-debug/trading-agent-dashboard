"use strict";

/**
 * The final four-model comparison on the Backtest Results page, page section 18: the Data Gatherer's
 * model-comparison-v1.json - all four USD models on the identical 88 Astra assessment mornings, the identical 26
 * Astra-selected mornings and each model's own trade-recommended mornings, with Full 5R and Half 3R on separate tables.
 *
 * The module reads exactly one committed artefact under data/usd-layer1-inputs/ and no other file, recounts every count
 * from the record's own cells, and draws nothing unless all twenty-three checks pass. These tests hold it to its path,
 * its schema, its seal and its exports; to the awaiting branch, where it names the file and prints no figure and no
 * zero; to the rejected branch, where it lists the failed checks alone; to the real package, where both hosts paint and
 * the decisive finding - A, C and D identical on the 26 Astra mornings - holds; and to one perturbation per check, so
 * that a single wrong cell is proven to break the check that owns it. The page wiring is held here too: the two hosts
 * the module mounts into, the script tag that loads it, the contents entry and every class it emits.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const api = require("../backtester/assets/backtest-results-model-comparison");

const ROOT = path.join(__dirname, "..");
const MODULE = path.join(ROOT, "backtester/assets/backtest-results-model-comparison.js");
const PAGE = path.join(ROOT, "backtest-results.html");
const ARTEFACT = path.join(ROOT, api.PATHS.comparison);

const CHECK_IDS = [
  "comparison_schema_version", "comparison_is_research_only", "comparison_models_are_the_four_in_order",
  "comparison_frames_are_the_88_and_the_26", "comparison_mask_matches_its_frame", "comparison_cells_split_orders",
  "comparison_cells_split_fills_by_sign", "comparison_cells_order_events_sum", "comparison_cells_win_rate_re_derives",
  "comparison_cells_date_lists_agree_with_day_counts", "comparison_cells_exit_kinds_reconcile",
  "comparison_cells_average_r_re_derives", "comparison_cells_net_r_re_derives", "comparison_accuracy_cells_re_derive",
  "comparison_accuracy_pool_is_the_four_traded_markets", "comparison_astra_26_books_are_identical_for_a_c_and_d",
  "comparison_astra_26_arm_is_the_astra_mask", "comparison_own_mask_arm_equals_frame_one_native",
  "comparison_astra_day_counts_re_derive", "comparison_window_521_cells_reconcile", "comparison_anchors_all_identical",
  "comparison_record_checks_all_passed", "comparison_inputs_are_sealed"
];
const HOST_KEYS = ["main", "status"];

const read = (target) => JSON.parse(fs.readFileSync(path.join(ROOT, target), "utf8"));
const clone = (value) => JSON.parse(JSON.stringify(value));
const packageOf = () => ({ comparison: read(api.PATHS.comparison) });
const failing = (mutate) => {
  const pkg = packageOf();
  mutate(pkg);
  return api.build(pkg).checks.filter((entry) => !entry.pass).map((entry) => entry.id);
};
const cellOf = (pkg, frame, letter, arm, rule) =>
  pkg.comparison.comparisons[frame].cells[letter][arm][rule];

// --- The path, the schema, the seal and the exports -----------------------------------------------------------
test("the module reads only its own artefact, seals it, and exports one surface", () => {
  assert.deepEqual(Object.keys(api.PATHS), ["comparison"]);
  assert.deepEqual(Object.keys(api.SCHEMA), ["comparison"]);
  assert.equal(api.SCHEMA.comparison, "model-comparison-v1");
  assert.match(api.PATHS.comparison, /^data\/usd-layer1-inputs\//, "it sits in the sealed USD input directory");
  assert.ok(fs.existsSync(ARTEFACT), "the artefact is committed");

  // The seal the page prints is the file's own sha256, and the Data Gatherer's manifest names the same digest.
  const digest = crypto.createHash("sha256").update(fs.readFileSync(ARTEFACT)).digest("hex");
  assert.equal(api.SEAL, digest, "the printed seal is the committed file's own sha256");
  assert.equal(digest, "603ae681d51082057ca078af8edcbc6c1320dc6652c5a1eeecf2f663a2d816b0",
    "the digest the package manifest names for model-comparison-v1.json");
  assert.equal(fs.statSync(ARTEFACT).size, 613117, "the byte count the manifest names");

  // Every data path hard-coded anywhere in the module, comments aside, is that one file: no hidden second read.
  const source = fs.readFileSync(MODULE, "utf8");
  const literals = source.match(/"(?:\.\.\/)?data\/[^"]*"/g) || [];
  const unique = Array.from(new Set(literals.map((literal) => literal.slice(1, -1)))).sort();
  assert.deepEqual(unique, [api.PATHS.comparison], "the module names no data path other than its own artefact");
  assert.equal((source.match(/root\.fetch\(/g) || []).length, 1, "one fetch, inside fetchJson, on the passed path");
  const calls = source.match(/fetchJson\([^)]*\)/g) || [];
  assert.deepEqual(Array.from(new Set(calls)).sort(), ["fetchJson(PATHS.comparison)", "fetchJson(path)"].sort(),
    "the only fetchJson call is the one artefact");

  assert.deepEqual(api.MODEL_LETTERS, ["A", "B", "C", "D"]);
  assert.deepEqual(api.MODELS.map((spec) => spec.short),
    ["A live USD Layer 1", "B equal-weighted", "C research-led", "D Astra 8310"]);
  assert.deepEqual(api.COMPARISONS.map((spec) => spec.id),
    ["astra_88", "astra_recommended_26", "model_own_approved_within_88"]);
  assert.deepEqual(api.COMPARISONS.map((spec) => spec.arm), ["direction", "direction", "native"]);
  assert.deepEqual(api.RULES.map((spec) => spec.id), ["lane1_full_5r", "lane2_half_3r"]);
  assert.deepEqual(api.RULES.map((spec) => spec.label), ["Full 5R", "Half 3R"]);
  assert.deepEqual(api.RULES.map((spec) => spec.provisional), [false, true],
    "every Half 3R cell is provisional and every Full 5R cell is not");
  assert.deepEqual(api.ARMS.map((spec) => spec.id), ["direction", "native"]);
  assert.deepEqual(api.HEADLINE.lane1_full_5r,
    { orders: 182, filled: 129, positive: 44, negative: 85, win: 34.11, rr: 2.5161, net_r: 25.9474, drawdown: 17.2529 });
  assert.deepEqual(api.HEADLINE.lane2_half_3r,
    { orders: 459, filled: 321, positive: 164, negative: 157, win: 51.09, rr: 1.0637, net_r: 17.3245, drawdown: 23.8844 });
  assert.deepEqual(api.TRADED, ["EURUSD", "XAUUSD", "NAS100", "BTCUSD"]);
  assert.deepEqual(api.FIELDS, ["Model", "Arm", "Mornings in frame", "Approved mornings", "Mornings armed",
    "Mornings filled", "Exit dates", "Orders", "Fills", "Positive / negative / zero / open", "Win rate",
    "Realised reward-to-risk", "Net R", "Drawdown (R)"]);

  assert.deepEqual(api.HOST_IDS, ["brModelComparisonBody", "brModelComparisonStatusBody"]);
  assert.deepEqual(api.HOST_IDS.map((id) => api.hostKey(id)), HOST_KEYS,
    "brModelComparisonBody keeps its own key rather than an empty one, and the status host its own");
  ["build", "validate", "render", "mount", "summaryOf", "hostKey", "paint"].forEach((name) => {
    assert.equal(typeof api[name], "function", name + " is exported");
  });
});

// --- Awaiting and rejected ------------------------------------------------------------------------------------
test("no artefact means Awaiting: the path is named and no figure is produced", () => {
  const model = api.build({});
  assert.equal(model.published, false);
  assert.equal(model.ok, false);
  assert.deepEqual(model.missing, [api.PATHS.comparison]);
  assert.deepEqual(model.checks, [], "no check runs before the artefact exists");
  assert.equal(model.comparison, undefined, "no record is stored while awaiting");
  assert.equal(model.view, undefined, "no reading is derived while awaiting");
  assert.equal(model.limits, undefined);
  assert.deepEqual(api.summaryOf(model), { state: "awaiting", missing: model.missing, checks: 0 });
});

test("a published record with a wrong schema is rejected in full", () => {
  const pkg = packageOf();
  pkg.comparison.schema_version = "model-comparison-v2";
  const model = api.build(pkg);
  assert.equal(model.published, true, "the record exists, so the state is judged rather than awaited");
  assert.equal(model.ok, false, "one wrong schema version is enough to refuse the whole record");
  const failed = model.checks.filter((entry) => !entry.pass).map((entry) => entry.id);
  assert.deepEqual(failed, ["comparison_schema_version"]);
  assert.equal(model.checks.length, 23, "every check runs even when one fails");
  assert.deepEqual(model.problems, ["comparison_schema_version \u2014 model-comparison-v2, built 2026-12-29"]);
  assert.deepEqual(api.summaryOf(model), { state: "rejected", checks: 23,
    problems: ["comparison_schema_version \u2014 model-comparison-v2, built 2026-12-29"] });
  assert.deepEqual(api.validate(model).failed, ["comparison_schema_version"]);
  assert.equal(api.validate(model).ok, false);
});


// --- The committed record, all twenty-three checks -------------------------------------------------------------
test("the committed artefact closes every one of the twenty-three checks", () => {
  const model = api.build(packageOf());
  assert.equal(model.ok, true, model.problems.join("; "));
  assert.equal(model.published, true);
  assert.deepEqual(model.checks.map((entry) => entry.id), CHECK_IDS);
  assert.equal(model.checks.length, 23);
  assert.ok(model.checks.every((entry) => entry.pass === true));
  assert.deepEqual(model.problems, []);
  assert.deepEqual(api.validate(model).failed, []);
  assert.equal(api.validate(model).ok, true);

  const summary = api.summaryOf(model);
  assert.equal(summary.state, "published");
  assert.equal(summary.checks, 23);
  assert.deepEqual(summary.hosts, api.HOST_IDS);
  assert.deepEqual(summary.checksRun, CHECK_IDS);

  // The three frames, re-read here by hand from the record's own frame blocks.
  const v = model.view;
  assert.equal(v.frames.astra_88.sessions, 88);
  assert.equal(v.frames.astra_recommended_26.sessions, 26);
  assert.equal(v.frames.astra_88.first_date, "2024-12-19");
  assert.equal(v.frames.astra_88.last_date, "2026-11-19");
  assert.equal(v.frames.astra_88.dates.length, 88);
  assert.equal(v.frames.astra_recommended_26.dates.length, 26);
  assert.ok(v.frames.astra_recommended_26.dates.every((day) => v.frames.astra_88.dates.indexOf(day) >= 0),
    "the 26 Astra-selected mornings are inside the 88");
  assert.deepEqual(Object.keys(v.frames.model_own_approved_within_88.dates), ["A", "B", "C", "D"]);
  assert.deepEqual(Object.keys(v.frames.model_own_approved_within_88.dates).map(
    (letter) => v.frames.model_own_approved_within_88.dates[letter].length), [85, 14, 77, 26],
    "the own-approval masks: A 85 of 88, B 14, C 77, D 26");

  // Comparison 1, the identical 88 mornings: the four books, per rule, in the record's own cells.
  const f1 = v.comparisonCells.astra_88;
  assert.equal(f1.A.direction.lane1_full_5r.orders, 694);
  assert.equal(f1.A.direction.lane1_full_5r.filled, 497);
  assert.equal(f1.A.direction.lane1_full_5r.net_r, -32.1986);
  assert.equal(f1.A.direction.lane1_full_5r.max_drawdown_r, 58.497);
  assert.equal(f1.B.direction.lane1_full_5r.net_r, -16.4994);
  assert.equal(f1.C.direction.lane1_full_5r.net_r, -2.569);
  assert.equal(f1.C.direction.lane2_half_3r.net_r, 15.4779);
  assert.equal(f1.D.direction.lane1_full_5r.net_r, -65.4326);
  assert.equal(f1.D.direction.lane2_half_3r.net_r, -44.9683);
  assert.equal(f1.D.native.lane1_full_5r.orders, 182);
  assert.equal(f1.D.native.lane1_full_5r.filled, 129);
  assert.equal(f1.D.native.lane1_full_5r.net_r, 25.9474);
  assert.equal(f1.D.native.lane2_half_3r.net_r, 17.3245);
  assert.equal(f1.B.native.lane1_full_5r.gate_approved_dates, 14, "B approves on 14 of the 88");
});

// Comparison 2, the identical 26 Astra-selected mornings: A, C and D the same book, B one day apart.
test("on the 26 Astra mornings A, C and D print one book and B is one day apart", () => {
  const model = api.build(packageOf());
  const f2 = model.view.comparisonCells.astra_recommended_26;
  const astra = (letter, arm, rule) => f2[letter][arm][rule];
  [["A", "direction"], ["A", "native"], ["C", "direction"], ["D", "direction"], ["D", "native"]].forEach((pair) => {
    const where = pair.join(" ");
    const full = astra(pair[0], pair[1], "lane1_full_5r");
    assert.equal(full.orders, 182, where + " Full 5R orders");
    assert.equal(full.filled, 129, where + " Full 5R fills");
    assert.equal(full.positive, 44);
    assert.equal(full.negative, 85);
    assert.equal(full.positive_win_rate_pct, 34.11);
    assert.equal(full.realised_reward_to_risk, 2.5161);
    assert.equal(full.net_r, 25.9474, where + " Full 5R net R");
    assert.equal(full.max_drawdown_r, 17.2529);
    assert.equal(full.fill_dates, 23, "the 129 Full 5R fills came from 23 unique mornings");
    assert.equal(full.order_armed_dates, 23);
    assert.equal(full.exit_dates, 39);
    const half = astra(pair[0], pair[1], "lane2_half_3r");
    assert.equal(half.orders, 459, where + " Half 3R orders");
    assert.equal(half.filled, 321);
    assert.equal(half.positive, 164);
    assert.equal(half.negative, 157);
    assert.equal(half.positive_win_rate_pct, 51.09);
    assert.equal(half.realised_reward_to_risk, 1.0637);
    assert.equal(half.net_r, 17.3245, where + " Half 3R net R");
    assert.equal(half.max_drawdown_r, 23.8844);
    assert.equal(half.fill_dates, 26, "the 321 Half 3R fills came from 26 unique mornings");
    assert.equal(half.exit_dates, 40);
  });
  assert.equal(f2.B.direction.lane1_full_5r.orders, 180, "B, one different day: 180 orders and 127 fills");
  assert.equal(f2.B.direction.lane1_full_5r.filled, 127);
  assert.equal(f2.B.direction.lane1_full_5r.net_r, 25.3102);
  assert.equal(f2.B.direction.lane2_half_3r.net_r, 20.0597);
  assert.equal(f2.B.native.lane1_full_5r.gate_approved_dates, 7, "B approves on 7 of the 26");
  assert.equal(f2.B.native.lane1_full_5r.net_r, -2.4021);
  assert.equal(f2.C.native.lane1_full_5r.gate_approved_dates, 25, "C approves on 25 of the 26");
  assert.equal(f2.C.native.lane1_full_5r.orders, 171);
  assert.equal(f2.C.native.lane1_full_5r.filled, 122);
  assert.equal(f2.C.native.lane1_full_5r.net_r, 30.6927);
  // Every cell of the frame sits on Astra's 26-morning mask, whatever the model's own approvals.
  api.MODEL_LETTERS.forEach((letter) => {
    api.RULES.forEach((rule) => {
      assert.equal(f2[letter].direction[rule.id].date_mask_size, 26);
      assert.equal(f2[letter].direction[rule.id].gate_approved_dates, 26);
    });
  });
});

// Comparison 3, each model on its own trade-recommended mornings.
test("comparison 3 prints each model on its own trade-recommended mornings", () => {
  const model = api.build(packageOf());
  const f3 = model.view.comparisonCells.model_own_approved_within_88;
  const masks = { A: 85, B: 14, C: 77, D: 26 };
  Object.keys(masks).forEach((letter) => {
    api.RULES.forEach((rule) => {
      assert.equal(f3[letter].native[rule.id].date_mask_size, masks[letter], letter + " " + rule.label + " mask");
      assert.equal(f3[letter].native[rule.id].gate_approved_dates, masks[letter]);
    });
  });
  assert.equal(f3.A.native.lane1_full_5r.orders, 694);
  assert.equal(f3.A.native.lane1_full_5r.net_r, -32.1986);
  assert.equal(f3.A.native.lane2_half_3r.net_r, -61.1707);
  assert.equal(f3.B.native.lane1_full_5r.orders, 120);
  assert.equal(f3.B.native.lane1_full_5r.filled, 89);
  assert.equal(f3.B.native.lane1_full_5r.net_r, 9.3522);
  assert.equal(f3.B.native.lane2_half_3r.net_r, 6.7892);
  assert.equal(f3.C.native.lane1_full_5r.orders, 611);
  assert.equal(f3.C.native.lane1_full_5r.net_r, 17.788);
  assert.equal(f3.C.native.lane2_half_3r.net_r, 16.9322);
  assert.equal(f3.D.native.lane1_full_5r.date_mask_size, 26);
  assert.equal(f3.D.native.lane1_full_5r.net_r, 25.9474);
  assert.equal(f3.D.native.lane2_half_3r.net_r, 17.3245);
});

// --- The agreement, the trading days, the accuracy and the limits -----------------------------------------------
test("the agreement, the trading days, the accuracy and the limits hold", () => {
  const model = api.build(packageOf());
  const v = model.view;
  assert.equal(v.agreement.dates, 26);
  assert.deepEqual(v.agreement.pairwise_dates_with_a_different_direction,
    { AvsB: 1, AvsC: 0, AvsD: 0, BvsC: 1, BvsD: 1, CvsD: 0 });
  assert.equal(v.dayCounts.full_5r.unique_dates_generating_filled_entries, 23);
  assert.equal(v.dayCounts.full_5r.unique_exit_dates, 39);
  assert.equal(v.dayCounts.full_5r.exits_on_a_later_date, 25);
  assert.equal(v.dayCounts.half_3r.unique_dates_generating_filled_entries, 26);
  assert.equal(v.dayCounts.half_3r.unique_exit_dates, 40);
  assert.equal(v.dayCounts.half_3r.fill_dates_outside_the_88, 0);

  // The accuracy blocks, re-read here by hand.
  const accuracy88 = model.comparison.comparisons.astra_88.accuracy;
  assert.equal(accuracy88.A.sessions_with_call, 85);
  assert.equal(accuracy88.A.coverage_pct, 96.59);
  assert.equal(accuracy88.A.traded_markets_pooled.correct, 136);
  assert.equal(accuracy88.A.traded_markets_pooled.scored_denominator, 266);
  assert.equal(accuracy88.A.traded_markets_pooled.directional_accuracy_pct, 51.13);
  assert.equal(accuracy88.A.traded_markets_pooled.wilson_lower_95_pct, 45.15);
  assert.equal(accuracy88.B.traded_markets_pooled.scored_denominator, 275);
  assert.equal(accuracy88.C.dates, 88);
  assert.equal(accuracy88.D.coverage_pct, 78.41);
  const accuracy26 = model.comparison.comparisons.astra_recommended_26.accuracy;
  assert.equal(accuracy26.A.traded_markets_pooled.correct, 44);
  assert.equal(accuracy26.A.traded_markets_pooled.wilson_lower_95_pct, 42.38);
  assert.equal(accuracy26.B.traded_markets_pooled.directional_accuracy_pct, 54.22);
  const accuracyOwn = model.comparison.comparisons.model_own_approved_within_88.accuracy;
  assert.equal(accuracyOwn.B.traded_markets_pooled.scored_denominator, 46);
  assert.equal(accuracyOwn.B.traded_markets_pooled.directional_accuracy_pct, 56.52);
  assert.equal(accuracyOwn.C.traded_markets_pooled.correct, 127);

  // The limits and the not-claimed list are quoted, and the record's own checks are all passed.
  assert.equal(model.limits.limits.length, 6);
  assert.equal(model.limits.notClaimed.length, 3);
  assert.ok(model.limits.limits.some((line) => /Half 3R cell is provisional/.test(line)),
    "the record's own provisional label for every Half 3R cell");
  assert.ok(model.limits.notClaimed.some((line) => /not a verdict on which model is best/.test(line)));
  assert.equal(v.checks.length, 13);
  assert.equal(v.anchors.astra_union_88.identical, 16);
  assert.equal(v.anchors.window_521.identical, 16);
  assert.equal(v.anchors.directional_88.identical, 20);
  assert.equal(v.inputs.journal.present, false, "the live trader journal is recorded as absent");
});

// --- One perturbation per check ---------------------------------------------------------------------------------
test("one wrong cell breaks the check that owns it and the rejected record draws nothing", () => {
  const cases = [
    ["comparison_schema_version", (pkg) => { pkg.comparison.schema_version = "x"; }],
    ["comparison_is_research_only", (pkg) => { pkg.comparison.research_only = false; }],
    ["comparison_models_are_the_four_in_order", (pkg) => { pkg.comparison.models[1].short = "B other"; }],
    ["comparison_frames_are_the_88_and_the_26", (pkg) => { pkg.comparison.frames.astra_88.sessions = 87; }],
    ["comparison_mask_matches_its_frame",
      (pkg) => { cellOf(pkg, "astra_88", "A", "direction", "lane1_full_5r").date_mask_size = 87; }],
    ["comparison_cells_split_orders",
      (pkg) => { cellOf(pkg, "astra_88", "B", "direction", "lane1_full_5r").unfilled += 1; }],
    ["comparison_cells_split_fills_by_sign",
      (pkg) => { cellOf(pkg, "astra_88", "B", "direction", "lane1_full_5r").open += 1; }],
    ["comparison_cells_order_events_sum",
      (pkg) => { cellOf(pkg, "astra_88", "B", "direction", "lane1_full_5r").order_events.fresh_entry += 1; }],
    ["comparison_cells_win_rate_re_derives",
      (pkg) => { cellOf(pkg, "astra_88", "B", "direction", "lane1_full_5r").positive_win_rate_pct = 40; }],
    ["comparison_cells_date_lists_agree_with_day_counts",
      (pkg) => { cellOf(pkg, "astra_88", "B", "direction", "lane1_full_5r").date_lists.armed.pop(); }],
    ["comparison_cells_exit_kinds_reconcile",
      (pkg) => { cellOf(pkg, "astra_88", "B", "direction", "lane1_full_5r").targets += 1; }],
    ["comparison_cells_average_r_re_derives",
      (pkg) => { cellOf(pkg, "astra_88", "B", "direction", "lane1_full_5r").avg_win_r = 9; }],
    ["comparison_cells_net_r_re_derives",
      (pkg) => { cellOf(pkg, "astra_88", "B", "direction", "lane1_full_5r").net_r = 1; }],
    ["comparison_accuracy_cells_re_derive",
      (pkg) => { pkg.comparison.comparisons.astra_88.accuracy.A.traded_markets_pooled.correct += 1; }],
    ["comparison_accuracy_pool_is_the_four_traded_markets",
      (pkg) => { pkg.comparison.comparisons.astra_88.accuracy.A.traded_markets_pooled.flat += 1; }],
    ["comparison_astra_26_books_are_identical_for_a_c_and_d",
      (pkg) => { cellOf(pkg, "astra_recommended_26", "C", "direction", "lane1_full_5r").max_drawdown_r = 9; }],
    ["comparison_astra_26_arm_is_the_astra_mask",
      (pkg) => { cellOf(pkg, "astra_recommended_26", "B", "direction", "lane1_full_5r").gate_approved_dates = 25; }],
    ["comparison_own_mask_arm_equals_frame_one_native",
      (pkg) => { cellOf(pkg, "model_own_approved_within_88", "B", "native", "lane1_full_5r").max_drawdown_r = 9; }],
    ["comparison_astra_day_counts_re_derive",
      (pkg) => { pkg.comparison.astra_trading_day_counts.full_5r.exits_on_a_later_date += 1; }],
    ["comparison_window_521_cells_reconcile",
      (pkg) => { pkg.comparison.window_521_scope.cells.A.direction.lane1_full_5r.date_mask_size = 500; }],
    ["comparison_anchors_all_identical", (pkg) => { pkg.comparison.anchors.directional_88.identical = 19; }],
    ["comparison_record_checks_all_passed", (pkg) => { pkg.comparison.checks.pop(); }],
    ["comparison_inputs_are_sealed", (pkg) => { pkg.comparison.inputs.lanes.sha256 = "abc"; }]
  ];
  assert.equal(cases.length, CHECK_IDS.length, "one perturbation for every check, and no check left out");
  cases.forEach((entry, index) => {
    const failed = failing(entry[1]);
    assert.ok(failed.indexOf(entry[0]) >= 0,
      "case " + index + " must break " + entry[0] + " but broke " + JSON.stringify(failed));
  });

  // A single wrong figure in the decisive arm refuses the whole record and names itself alone.
  const rejected = clone(packageOf());
  cellOf(rejected, "astra_recommended_26", "C", "direction", "lane1_full_5r").max_drawdown_r = 9;
  const model = api.build(rejected);
  assert.equal(model.ok, false, "one wrong cell refuses the whole record");
  assert.equal(api.summaryOf(model).state, "rejected");
  assert.equal(model.problems.length, 1, "the one broken check names itself and no other check is dragged down");
  assert.ok(model.problems[0].indexOf("comparison_astra_26_books_are_identical_for_a_c_and_d \u2014 ") === 0,
    model.problems[0]);
});

// --- Painting --------------------------------------------------------------------------------------------------
// The page draws the two hosts in a browser; the same `render` runs here over a stub of the handful of node methods it
// uses, so the awaiting branch, the rejected branch and the published branch are all exercised over the real artefact.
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
const rowsOf = (host, tableAt) => tagged(tagged(tagged(host, "TABLE")[tableAt], "TBODY")[0], "TR")
  .map((row) => row.childNodes.map((cell) => cell.textContent));
const headOf = (host, tableAt) => tagged(tagged(tagged(host, "TABLE")[tableAt], "THEAD")[0], "TH")
  .map((cell) => cell.textContent);
const hostsFor = () => {
  const map = {};
  api.HOST_IDS.forEach((id) => {
    const node = globalThis.document.createElement("div");
    node.id = id;
    map[api.hostKey(id)] = node;
  });
  return map;
};
const FIGURE = /\d+(\.\d+)? ?%|\b(88|26|129|321|182|459)\b/;

test("an absent record paints Awaiting in both hosts and a rejected one lists its failed checks", () => {
  const previous = globalThis.document;
  globalThis.document = stubDocument();
  try {
    const waiting = hostsFor();
    assert.equal(api.render(waiting, api.build({})), 0,
      "no host counts as painted while awaiting, yet both are handed the awaiting panel");
    HOST_KEYS.forEach((key) => {
      const host = waiting[key];
      assert.equal(host.getAttribute("data-br-model-comparison-host"), key, "the host is tagged with its own key");
      assert.deepEqual(classesOf(host, "br-pill").map((node) => node.textContent), ["Awaiting"]);
      assert.ok(wordsOf(host).indexOf(api.PATHS.comparison) >= 0, key + " names the missing file");
      assert.match(wordsOf(host), /no figure is drawn in this section/);
      assert.match(wordsOf(host), /no zero, no blank row and no placeholder table/);
      assert.deepEqual(tagged(host, "TABLE"), [], key + " draws no table while awaiting");
      assert.deepEqual(tagged(host, "SVG"), []);
      assert.equal(FIGURE.test(wordsOf(host)), false, key + " prints no figure while awaiting");
    });

    const broken = clone(packageOf());
    broken.comparison.schema_version = "model-comparison-v2";
    const rejected = hostsFor();
    assert.equal(api.render(rejected, api.build(broken)), 0,
      "a rejected record paints its refusal in both hosts and counts neither as drawn");
    HOST_KEYS.forEach((key) => {
      const host = rejected[key];
      assert.deepEqual(classesOf(host, "br-pill").map((node) => node.textContent), ["Rejected"]);
      assert.match(wordsOf(host), /1 of 23 checks failed, listed here in full/);
      assert.equal(classesOf(host, "br-problems").length, 1, "the failed checks are listed once");
      assert.match(wordsOf(host), /comparison_schema_version/);
      assert.deepEqual(tagged(host, "TABLE"), [], key + " draws no table on a rejected record");
    });
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});

test("the committed record paints both hosts, the finding first and Full 5R apart from Half 3R", () => {
  const previous = globalThis.document;
  globalThis.document = stubDocument();
  try {
    const hosts = hostsFor();
    const model = api.build(packageOf());
    assert.equal(api.render(hosts, model), 2, "both hosts paint");

    // The finding: three cards, in the order the page reads them, and the sentence that carries the finding.
    const main = hosts.main;
    assert.deepEqual(classesOf(main, "br-figure").map((node) => node.textContent),
      ["+25.9474 R", "+17.3245 R", "26 of 26 agree"], "the two Astra books and the agreement on the 26");
    const mainWords = wordsOf(main);
    assert.match(mainWords, /identical directions and generated identical revised v2 trade outcomes/);
    assert.match(mainWords, /associated with Astra's selection of trading days, not with superior directional/);
    assert.match(mainWords, /182 orders, 129 fills and \+25\.9474 R on Full 5R/);
    assert.match(mainWords, /459 orders, 321 fills and \+17\.3245 R on Half 3R/);
    assert.match(mainWords, /A, C and D call the same side on every one of the 26 dates; B differs on 1 of them/);
    assert.equal(/NaN|\[object |undefined|\bnull\b/.test(mainWords), false, "the body leaks no failed conversion");

    // Nine tables: six comparison tables (three frames x two rules), the agreement, the accuracy and the day counts.
    assert.deepEqual(tagged(main, "SELECT"), [], "the section carries no control of its own");
    assert.equal(tagged(main, "TABLE").length, 9, "the comparison tables, the agreement, the accuracy and the days");

    // Comparison 1, Full 5R: eight rows - four models on both arms - in the fixed A to D order.
    const full88 = rowsOf(main, 0);
    assert.deepEqual(headOf(main, 0), api.FIELDS, "the column order is the accepted one, in every row");
    assert.equal(full88.length, 8, "four models on both arms");
    assert.deepEqual(full88[0].slice(0, 2), ["A live USD Layer 1", "Predicted direction"]);
    assert.deepEqual(full88[0].slice(2), ["88", "85", "81", "82", "127", "694", "497", "148 / 349 / 0 / 0", "29.78 %",
      "2.1415", "-32.1986", "58.4970"]);
    assert.deepEqual(full88[7].slice(0, 2), ["D Astra 8310", "Own trade approval"]);
    assert.deepEqual(full88[7].slice(6), ["39", "182", "129", "44 / 85 / 0 / 0", "34.11 %", "2.5161", "+25.9474",
      "17.2529"]);
    // Comparison 1, Half 3R, kept on its own table and labelled provisional.
    const half88 = rowsOf(main, 1);
    assert.deepEqual(headOf(main, 1), api.FIELDS);
    assert.deepEqual(half88[0].slice(6), ["116", "1481", "1034", "481 / 553 / 0 / 0", "46.52 %", "1.0204", "-61.1707",
      "97.5182"]);

    // Comparison 2, the 26 Astra mornings: the four identical rows and B one day apart.
    const full26 = rowsOf(main, 2);
    assert.deepEqual(full26.map((row) => row.slice(0, 2).join(" ")),
      ["A live USD Layer 1 Predicted direction", "A live USD Layer 1 Own trade approval",
        "B equal-weighted Predicted direction", "B equal-weighted Own trade approval",
        "C research-led Predicted direction", "C research-led Own trade approval",
        "D Astra 8310 Predicted direction", "D Astra 8310 Own trade approval"]);
    [0, 1, 4, 6, 7].forEach((at) => {
      assert.equal(full26[at].slice(2).join("|"), ["26", "26", "23", "23", "39", "182", "129", "44 / 85 / 0 / 0",
        "34.11 %", "2.5161", "+25.9474", "17.2529"].join("|"), "row " + at + " prints the one Astra book");
    });
    assert.deepEqual(full26[2].slice(6), ["38", "180", "127", "43 / 84 / 0 / 0", "33.86 %", "2.5257", "+25.3102",
      "17.8901"], "B is one day apart");
    const half26 = rowsOf(main, 3);
    [0, 1, 4, 6, 7].forEach((at) => {
      assert.equal(half26[at].slice(7).join("|"),
        ["459", "321", "164 / 157 / 0 / 0", "51.09 %", "1.0637", "+17.3245", "23.8844"].join("|"));
    });

    // The agreement table: 26 mornings, three pairs identical and three pairs one day apart.
    assert.deepEqual(headOf(main, 4), ["Pair of models", "Dates in the 26 with a different direction"]);
    assert.deepEqual(rowsOf(main, 4), [["A against B", "1"], ["A against C", "0"], ["A against D", "0"],
      ["B against C", "1"], ["B against D", "1"], ["C against D", "0"]]);

    // Comparison 3: four rows - one per model on its own trade-recommended mornings.
    const own = rowsOf(main, 5);
    assert.deepEqual(own.map((row) => row.slice(0, 2).join(" ")),
      ["A live USD Layer 1 Own trade approval", "B equal-weighted Own trade approval",
        "C research-led Own trade approval", "D Astra 8310 Own trade approval"]);
    assert.deepEqual(own.map((row) => row.slice(2, 4).join("/")), ["85/85", "14/14", "77/77", "26/26"]);

    // Every Half 3R surface carries the provisional pill; no Full 5R one does.
    const pills = classesOf(main, "br-pill").map((node) => node.textContent);
    assert.ok(pills.length >= 4 && pills.every((word) => word === "Provisional"),
      "the provisional label, and nothing else, is pilled: " + JSON.stringify(pills));
    assert.match(mainWords, /every Half 3R cell is provisional/);
    assert.match(mainWords, /never added to Full 5R/);
    assert.match(mainWords, /no per-market drawdown is added to it/);

    // The accuracy table and the trading days.
    const accuracy = rowsOf(main, 7);
    assert.equal(accuracy.length, 12, "twelve model-frame rows");
    assert.deepEqual(accuracy[0], ["1 \u00b7 88 Astra mornings", "A live USD Layer 1", "88", "85", "96.59 %",
      "136 / 266", "51.13 %", "45.15"]);
    const days = rowsOf(main, 8);
    assert.deepEqual(headOf(main, 8), ["Rule", "Orders", "Fills", "Mornings armed", "Mornings filled", "Exit dates",
      "Carried exit dates", "Closed on their own fill morning", "Closed on a later morning", "Fill dates outside the 88"]);
    assert.deepEqual(days[0], ["Full 5R", "182", "129", "23", "23", "39", "18", "104", "25", "0"]);
    assert.deepEqual(days[1], ["Half 3R", "459", "321", "25", "26", "40", "17", "302", "19", "0"]);
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});

test("the status host prints the seal, the sealed inputs, the checks and the record's own limits", () => {
  const previous = globalThis.document;
  globalThis.document = stubDocument();
  try {
    const hosts = hostsFor();
    api.render(hosts, api.build(packageOf()));
    const status = hosts.status;
    const statusWords = wordsOf(status);
    assert.deepEqual(tagged(status, "SELECT"), []);
    assert.equal(tagged(status, "TABLE").length, 3, "the artefact, the sealed inputs and the checks");
    assert.match(statusWords, /23 reconciliations re-derived in the browser from this one file/);
    assert.match(statusWords, /All 23 pass\./);
    assert.ok(statusWords.indexOf(api.SEAL) >= 0, "the seal is printed as the manifest names it");
    assert.ok(statusWords.indexOf("model-comparison-v1") >= 0);
    assert.ok(statusWords.indexOf(api.PATHS.comparison) >= 0);
    assert.match(statusWords, /tmp\/live-trading-orders\.log/, "the absent journal is named");
    assert.match(statusWords, /4,114/, "the disputed figure is named as the record names it");
    assert.match(statusWords, /not a verdict on which model is best/, "the record's own not-claimed line is quoted");
    assert.match(statusWords, /Half 3R cell is provisional/, "the record's own provisional limit is quoted");
    assert.match(statusWords, /No price path, no candle and no historical tape/);
    assert.match(statusWords, /no model is selected/);
    assert.equal(/NaN|\[object |undefined|\bnull\b/.test(statusWords), false, "the status host leaks no null");

    // The sealed-inputs table names all thirteen rows, with the journal the only one recorded as absent.
    const inputs = rowsOf(status, 1);
    assert.equal(inputs.length, 13, "thirteen inputs");
    assert.deepEqual(headOf(status, 1), ["Input", "Path in the Data Gatherer's lane", "Bytes", "SHA-256", "Present"]);
    assert.deepEqual(inputs[0].slice(0, 3), ["astra_lib", ".local/astra-4948-reconciliation-20261229/astra_lib.js",
      "6320"]);
    assert.equal(inputs[0][4], "Yes");
    assert.deepEqual(inputs[12].slice(0, 3), ["journal", "tmp/live-trading-orders.log", "\u2014"]);
    assert.deepEqual(inputs[12].slice(3), ["\u2014", "No"], "the absent journal carries no digest and no byte count");

    // The check list names every reconciliation and its re-derived figure.
    const checks = rowsOf(status, 2);
    assert.equal(checks.length, 23, "twenty-three checks");
    assert.deepEqual(checks[15][0], "comparison_astra_26_books_are_identical_for_a_c_and_d");
    assert.match(checks[15][1], /26 of 26 dates with the same call for A, C and D/);
    assert.match(checks[22][1], /12 frozen inputs sealed by sha256/);
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});

// --- The page wiring -----------------------------------------------------------------------------------------------
const SECTION = { shell: "section-model-comparison", key: "final-model-comparison", title: "brModelComparisonTitle",
  number: 18 };
const STYLED = ["br-grid", "br-card", "br-figure", "br-panel", "br-pill", "br-table-wrap", "br-foot", "br-problems",
  "br-compare-status", "br-disclosure", "br-subhead", "br-note", "br-section-note", "br-split"];

test("the page loads the module, hosts its section and styles every class it emits", () => {
  const html = fs.readFileSync(PAGE, "utf8");
  const style = html.slice(html.indexOf("<style"), html.indexOf("</style>"));

  api.HOST_IDS.forEach((id) => {
    assert.equal(html.split('id="' + id + '"').length - 1, 1, id + " is one empty div waiting for its host");
    const hostAt = html.indexOf('id="' + id + '"');
    const shellAt = html.lastIndexOf('id="' + SECTION.shell + '"', hostAt);
    assert.ok(shellAt > 0, id + " sits inside its own section shell");
    const shell = html.slice(shellAt, hostAt);
    assert.ok(shell.indexOf('data-br-section="' + SECTION.key + '"') >= 0, SECTION.shell + " is its own section");
    assert.ok(shell.indexOf('aria-labelledby="' + SECTION.title + '"') >= 0);
    assert.ok(shell.indexOf('id="' + SECTION.title + '"><span class="br-num">' + SECTION.number + "</span>") >= 0,
      "section " + SECTION.number + " carries its own number");
  });

  // Both hosts sit in the one section, after the live-rules update and before the sources list.
  const mainAt = html.indexOf('id="brModelComparisonBody"');
  const statusAt = html.indexOf('id="brModelComparisonStatusBody"');
  assert.ok(statusAt > mainAt, "the hosts appear in the module's own order");
  assert.ok(mainAt > html.indexOf('id="brLiveRulesStatusBody"'), "the comparison follows the live-rules update");
  assert.ok(statusAt < html.indexOf('id="brSources"'), "the comparison closes before the sources list");

  // Sections 1 to 18 are all present, in the agreed order, with none of the first seventeen moved.
  const numbers = (html.match(/<span class="br-num">\d\d<\/span>/g) || [])
    .map((mark) => mark.replace(/[^0-9]/g, ""));
  assert.deepEqual(numbers, ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12", "13", "14", "15",
    "16", "17", "18"], "the eighteen sections, in the agreed order");

  // The module itself, loaded once, after the last host it paints and after the module it follows.
  const script = html.indexOf('<script src="backtester/assets/backtest-results-model-comparison.js?v=');
  assert.ok(script > statusAt, "the script loads after the hosts it mounts into");
  assert.equal(html.split("backtester/assets/backtest-results-model-comparison.js").length - 1, 1,
    "the module is loaded once");
  assert.ok(script > html.indexOf('<script src="backtester/assets/backtest-results-live-rules.js?v='),
    "it loads after the live-rules module it follows");

  // The contents entry jumps to a shell that exists.
  assert.ok(html.indexOf('<a href="#section-model-comparison">') > 0, "the contents name the section");
  assert.ok(html.indexOf('id="section-model-comparison"') > 0);

  // Every class the module emits carries a rule in the page's own stylesheet.
  STYLED.forEach((name) => {
    assert.ok(style.indexOf("." + name) >= 0, "." + name + " is styled by the page");
  });
  [".br-pill.pending", ".br-pill.none", ".br-figure.is-negative", ".br-figure.is-positive"].forEach((selector) => {
    assert.ok(style.indexOf(selector) >= 0, selector + " is styled by the page");
  });
});
