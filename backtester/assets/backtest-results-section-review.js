/* Consolidated Backtest Results review, sections 1 to 5.
 *
 * Additions only. The page prints the five sections the consolidated Backtest Results review agreed, reading exactly
 * four committed artefacts under data/usd-layer1-inputs/ and no other file:
 *   usd-25f-v12-four-condition-report-v1.json       the arrival record: the morning funnel, the gate reconciliation,
 *                                                   the conviction bands and the completeness split;
 *   usd-l1-four-engine-comparison-summary-v1.json   the four USD models on their own frames and denominators;
 *   usd-25f-v12-direction-filtered-l2l-v1.json      the ladder ledger: the two gates, the Full 5R and Half 3R ladders,
 *                                                   the 41-session live-fidelity replay, the 521-session historical
 *                                                   simulation and the artefact's own per-trade rows;
 *   usd-25f-v12-l2l-expanded-grid-v1.json           the rung counts the historical simulation was priced on.
 *
 * Nothing here computes a new statistic. Every count is re-derived from the artefact's own rows before it is drawn, and
 * a package failing any check prints its problems in full and draws no figure. With an artefact absent the section reads
 * Awaiting in words and prints no figure, no zero and no placeholder row.
 *
 * Two vocabularies are the readers', fixed by the review note, and replace the artefacts' own shorthand wherever the
 * page speaks in its own voice: the gates print as "All eligible setups in the predicted direction" and "Only when the
 * model recommends trading"; the ladders print as Full 5R and Half 3R. An artefact's own string is quoted only inside
 * the technical detail, attributed, so nothing is silently renamed in the record.
 *
 * The four USD models print under the fixed names A to D, each on its own window and its own denominator, none blended
 * and none ranked. The 521-session ledger prints as a historical simulation and is labelled a retrospective fixed-grid
 * reconstruction for the 480 sessions whose anchors postdate them; the 41-session archived-ladder record prints apart as
 * the live-fidelity replay and is never pooled with it. Nothing here is validated and nothing is out-of-sample; a claim
 * under review prints as under review, with the artefact's own figure beside it.
 */
(function (root) {
  "use strict";

  var PATHS = {
    arrival: "data/usd-layer1-inputs/usd-25f-v12-four-condition-report-v1.json",
    models: "data/usd-layer1-inputs/usd-l1-four-engine-comparison-summary-v1.json",
    execution: "data/usd-layer1-inputs/usd-25f-v12-direction-filtered-l2l-v1.json",
    ladders: "data/usd-layer1-inputs/usd-25f-v12-l2l-expanded-grid-v1.json"
  };

  var SCHEMA = {
    arrival: "usd-l1-usd-25f-four-condition-report-v1",
    models: "usd-l1-four-engine-comparison-summary-v1",
    execution: "usd-25f-v12-direction-filtered-l2l-v1",
    ladders: "usd-l1-usd-25f-l2l-expanded-grid-v1"
  };

  // The four USD models in the fixed A to D order. `id` is the comparison summary's own identifier for the same arm;
  // the letter is the page's and the label is the record's own, read from the artefact rather than retyped.
  var USD_MODELS = [
    { letter: "A", id: "live_layer1_usd_24h" },
    { letter: "B", id: "baseline_A" },
    { letter: "C", id: "candidate_B" },
    { letter: "D", id: "astra_cohort_8310" }
  ];
  var MODEL_IDS = USD_MODELS.map(function (spec) { return spec.id; });

  // Not one of the four: the artefact keeps run 8308 apart from run 8310 and so does this page.
  var ASTRA_SEPARATE = "astra_run_8308";

  var FRAMES = [
    { id: "matched_all_four_88", label: "Identical dates \u00b7 88-morning union" },
    { id: "window_521", label: "Full period \u00b7 521 sealed mornings" },
    { id: "live_supported", label: "Live-supported \u00b7 455 mornings" }
  ];

  var MARKETS = [
    { id: "DXY", label: "DXY" },
    { id: "EURUSD", label: "EUR/USD" },
    { id: "XAUUSD", label: "Gold (XAU/USD)" },
    { id: "NAS100", label: "Nasdaq (NAS100)" },
    { id: "BTCUSD", label: "BTC/USD" }
  ];
  // The four lanes the ladder ledger prices. DXY is scored directionally and is never a ladder lane.
  var LANES = MARKETS.filter(function (market) { return market.id !== "DXY"; });

  var LADDERS = [
    { id: "documented_reclaim_5r", label: "Full 5R" },
    { id: "documented_reclaim_3r", label: "Half 3R" }
  ];

  // The two gates in the readers' words. `artefactLabel` is the record's own string, quoted only in technical detail.
  var GATES = [
    { id: "direction_matched", label: "All eligible setups in the predicted direction",
      artefactLabel: "Maximum opportunity \u00b7 direction-matched" },
    { id: "trade_approved_and_direction_matched", label: "Only when the model recommends trading",
      artefactLabel: "Native trade approval" }
  ];

  // The two ladder sources inside the 521-session artefact, in the readers' words.
  var SOURCES = [
    { id: "engine_direction", label: "All eligible setups in the predicted direction", short: "predicted direction" },
    { id: "standalone_expanded", label: "Both sides armed, no direction filter", short: "both sides" }
  ];

  var OUTCOMES = [
    { id: "all", label: "Every order" },
    { id: "target", label: "Winning (target)" },
    { id: "stop", label: "Losing (stop)" },
    { id: "open", label: "Open at the endpoint" },
    { id: "no_fill", label: "Unfilled (no fill)" }
  ];

  // The archived pre-session ladder exists from this session on; a session before it is priced as a reconstruction.
  var ARCHIVED_FROM = "2026-10-05";

  var PAGE_ROWS = 24;
  var HOST_IDS = [
    "brReviewArrivalBody", "brReviewModelsBody", "brReviewExecutionBody", "brReviewGalleryBody", "brReviewStatusBody"
  ];

  // --- Helpers, the same ones the page and section 09 use ----------------------------------------------------------
  function obj(value) {
    return value && typeof value === "object" && Object.prototype.toString.call(value) !== "[object Array]" ? value : {};
  }
  function arr(value) { return Object.prototype.toString.call(value) === "[object Array]" ? value : []; }
  function text(value) { return value === undefined || value === null ? "" : String(value); }
  function isNumber(value) { return typeof value === "number" && isFinite(value); }
  function round(value, digits) {
    if (!isNumber(value)) return null;
    var f = Math.pow(10, digits);
    return Math.round(value * f) / f;
  }
  function sum(list) {
    return arr(list).reduce(function (total, value) { return total + (isNumber(value) ? value : 0); }, 0);
  }
  /** The Wilson score 95 % lower bound, the same interval the artefacts publish as `wilson_lower_95_pct`. */
  function wilsonLower(hit, n) {
    if (!isNumber(n) || n <= 0) return null;
    var z = 1.959963985;
    var p = hit / n;
    var denom = 1 + (z * z) / n;
    var centre = p + (z * z) / (2 * n);
    var margin = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
    return round(Math.max(0, (centre - margin) / denom) * 100, 2);
  }
  function closeTo(left, right, tol) {
    var a = left === undefined ? null : left;
    var b = right === undefined ? null : right;
    if (a === null || b === null) return a === b;
    if (!isNumber(a) || !isNumber(b)) return a === b;
    return Math.abs(a - b) <= (tol === undefined ? 0.02 : tol);
  }
  function labelOf(list, id) {
    var hit = arr(list).filter(function (item) { return item.id === id; })[0];
    return hit ? hit.label : id;
  }
  function marketLabel(key) { return labelOf(MARKETS, key); }
  function ladderLabel(key) { return labelOf(LADDERS, key); }
  function gateLabel(key) { return labelOf(GATES, key); }
  function sourceLabel(key) { return labelOf(SOURCES, key); }
  function modelSpec(id) {
    return USD_MODELS.filter(function (spec) { return spec.id === id; })[0] || null;
  }
  /** One row of the comparison summary's directional table, keyed the way the builder keyed it. */
  function directionalRow(summary, frame, engine, market, band) {
    var want = band === undefined ? "all" : band;
    return arr(summary.directional).filter(function (row) {
      var r = obj(row);
      return text(r.frame) === frame && text(r.engine) === engine && text(r.market) === market &&
        text(r.direction) === "all" && text(r.band) === text(want);
    })[0] || null;
  }
  /** One source block of the 521-session ladder artefact, by its own key. */
  function sourceBlock(execution, key) {
    return arr(execution.sources).filter(function (source) { return text(obj(source).key) === key; })[0] || null;
  }
  /** One rule block inside a source: `documented_reclaim_5r` or `documented_reclaim_3r`. */
  function ruleBlock(source, rule) { return obj(obj(obj(source).rules)[rule]); }
  /** One market block inside a rule block, or the pooled block when the key is `pooled`. */
  function blockOf(rule, market) {
    return market === "pooled" ? obj(rule.pooled) : obj(obj(rule.markets)[market]);
  }
  function outcomeWords(value) {
    var key = text(value);
    if (key === "target") return "Winning (target)";
    if (key === "stop") return "Losing (stop)";
    if (key === "open") return "Open at the endpoint";
    if (key === "no_fill") return "Unfilled (no fill)";
    return key || "\u2014";
  }

  // --- The package: read, reconcile, and refuse to draw on any failure ---------------------------------------------
  function check(list, id, pass, detail) {
    list.push({ id: id, pass: pass === true, detail: text(detail) });
    return pass === true;
  }

  function build(input) {
    var pkg = obj(input);
    var arrival = obj(pkg.arrival);
    var models = obj(pkg.models);
    var execution = obj(pkg.execution);
    var ladders = obj(pkg.ladders);

    var missing = [];
    ["arrival", "models", "execution", "ladders"].forEach(function (key) {
      if (!Object.keys(obj(pkg[key])).length) missing.push(PATHS[key]);
    });

    var model = { published: missing.length === 0, missing: missing, checks: [], problems: [], ok: false };
    if (!model.published) return model;

    var checks = model.checks;
    var problems = model.problems;

    check(checks, "arrival_schema_version", text(arrival.schema_version) === SCHEMA.arrival, text(arrival.schema_version));
    check(checks, "models_schema_version", text(models.schema_version) === SCHEMA.models, text(models.schema_version));
    check(checks, "execution_schema_version", text(execution.schema_version) === SCHEMA.execution,
      text(execution.schema_version));
    check(checks, "ladders_schema_version", text(ladders.schema_version) === SCHEMA.ladders,
      text(ladders.schema_version));
    check(checks, "arrival_is_research_only", arrival.research_only === true, "research_only: " + text(arrival.research_only));
    check(checks, "models_is_research_only", models.research_only === true, "research_only: " + text(models.research_only));
    check(checks, "execution_is_research_only", execution.research_only === true,
      "research_only: " + text(execution.research_only));
    check(checks, "ladders_is_research_only", ladders.research_only === true,
      "research_only: " + text(ladders.research_only));

    // --- Section 1: the morning funnel, re-added from the artefact's own counts -----------------------------------
    var funnel = obj(arrival.sessions);
    var gate = obj(arrival.gate_reconciliation);
    var outcomes = obj(funnel.outcomes);
    var abstentions = obj(funnel.abstentions);
    var bands = obj(funnel.bands);
    var conditions = arr(arrival.conditions);
    var conditionOne = obj(conditions.filter(function (condition) { return obj(condition).id === 1; })[0]);
    var dxy = obj(conditionOne.benchmark);

    check(checks, "arrival_funnel_sums_to_the_window",
      outcomes.allowed + outcomes.blocked + outcomes.abstained === funnel.run,
      text(outcomes.allowed) + " + " + text(outcomes.blocked) + " + " + text(outcomes.abstained) + " = " +
      text(outcomes.allowed + outcomes.blocked + outcomes.abstained) + " of " + text(funnel.run));
    check(checks, "arrival_calls_split_by_direction",
      funnel.bullish + funnel.bearish === funnel.calls && funnel.calls <= funnel.run,
      text(funnel.bullish) + " + " + text(funnel.bearish) + " = " + text(funnel.bullish + funnel.bearish) + " of " +
      text(funnel.calls));
    check(checks, "arrival_abstentions_split",
      abstentions.deadband_no_call + abstentions.called_but_abstained === abstentions.total &&
      abstentions.total === outcomes.abstained && funnel.trades === outcomes.allowed,
      text(abstentions.deadband_no_call) + " + " + text(abstentions.called_but_abstained) + " = " +
      text(abstentions.total) + " abstentions; " + text(funnel.trades) + " trade-approved of " + text(outcomes.allowed));
    var bandKeys = Object.keys(bands);
    check(checks, "arrival_bands_sum_to_calls", sum(bandKeys.map(function (key) { return bands[key]; })) === funnel.calls,
      bandKeys.map(function (key) { return key + ":" + bands[key]; }).join(" ") + " = " + funnel.calls);
    var e2 = obj(gate.E2);
    var e3 = obj(gate.E3);
    var union = obj(gate.blocked_union);
    var states = obj(gate.gate_states);
    var bothBlocked = isNumber(e3.also_blocked_at_E2) ? e3.also_blocked_at_E2 : 0;
    var unionArithmetic = e2.sessions_blocked + e3.sessions_blocked - bothBlocked;
    check(checks, "arrival_gate_union_holds",
      unionArithmetic === outcomes.blocked && union.holds === true &&
      bothBlocked + e3.E3_only === e3.sessions_blocked,
      e2.sessions_blocked + " + " + e3.sessions_blocked + " - " + bothBlocked + " = " + unionArithmetic + " blocked");
    check(checks, "arrival_gate_states_close_the_window",
      states.open + states.closed + states.undefined === gate.sessions &&
      states.open === outcomes.allowed + outcomes.abstained + e3.E3_only,
      "open " + states.open + " = allowed " + outcomes.allowed + " + abstained " + outcomes.abstained + " + " +
      e3.E3_only + " blocked at E3 alone");

    var matrix = obj(gate.by_outcome_and_failed_check);
    var matrixKeys = Object.keys(matrix);
    var matrixSum = sum(matrixKeys.map(function (key) { return matrix[key]; }));
    check(checks, "arrival_failed_check_matrix_sums_to_the_window", matrixSum === gate.sessions,
      matrixSum + " of " + gate.sessions + " across " + matrixKeys.length + " cells");
    var completenessAll = obj(obj(dxy.by_data_completeness).all_twelve_signals);
    var completenessShort = obj(obj(dxy.by_data_completeness).short_of_twelve);
    check(checks, "arrival_completeness_splits_the_calls",
      funnel.sessions_with_all_twelve_signals <= funnel.run &&
      completenessAll.calls === funnel.calls_on_all_twelve_signals &&
      completenessShort.calls === funnel.calls - funnel.calls_on_all_twelve_signals,
      "all twelve signals " + funnel.calls_on_all_twelve_signals + " calls of " + funnel.calls + ", on " +
      funnel.sessions_with_all_twelve_signals + " mornings");
    check(checks, "arrival_conditions_are_published", conditions.length === 4, conditions.length + " conditions");
    check(checks, "arrival_benchmark_accuracy_re_derives",
      closeTo(dxy.accuracy_pct, dxy.scored > 0 ? round((dxy.hit / dxy.scored) * 100, 2) : null, 0.011) &&
      closeTo(dxy.wilson_lower_95_pct, wilsonLower(dxy.hit, dxy.scored), 0.02) &&
      dxy.hit + dxy.miss === dxy.scored && dxy.hit + dxy.miss + dxy.flat + dxy.no_outcome === dxy.calls,
      text(dxy.hit) + " of " + text(dxy.scored) + " = " + text(dxy.accuracy_pct) + " %");

    // --- Section 2: the four USD models, each on its own denominator ----------------------------------------------
    var engines = arr(models.engines);
    var engineIds = engines.map(function (engine) { return text(obj(engine).id); });
    check(checks, "models_publish_the_four_named_models",
      MODEL_IDS.every(function (id) { return engineIds.indexOf(id) >= 0; }), engineIds.join(", "));
    check(checks, "models_keep_astra_run_8308_apart",
      engineIds.indexOf(ASTRA_SEPARATE) >= 0 && MODEL_IDS.indexOf(ASTRA_SEPARATE) < 0, ASTRA_SEPARATE);

    var directionalProblems = [];
    USD_MODELS.forEach(function (spec) {
      FRAMES.forEach(function (frame) {
        MARKETS.forEach(function (market) {
          var row = obj(directionalRow(models, frame.id, spec.id, market.id));
          var where = spec.id + " " + frame.id + " " + market.id;
          if (!Object.keys(row).length) { directionalProblems.push(where + ": no row"); return; }
          if (row.hit + row.miss + row.flat + row.noOutcome !== row.calls) {
            directionalProblems.push(where + ": the four outcomes do not sum to the calls");
          }
          if (row.hit + row.miss !== row.scored) directionalProblems.push(where + ": scored is not hit + miss");
          if (!closeTo(row.accuracyPct, row.scored > 0 ? round((row.hit / row.scored) * 100, 2) : null, 0.011)) {
            directionalProblems.push(where + ": accuracy does not re-derive");
          }
          if (!closeTo(row.wilsonLowerPct, wilsonLower(row.hit, row.scored), 0.02)) {
            directionalProblems.push(where + ": the Wilson lower bound does not re-derive");
          }
        });
      });
    });
    check(checks, "models_directional_rows_reconcile", directionalProblems.length === 0,
      directionalProblems.length ? directionalProblems.slice(0, 4).join("; ")
        : USD_MODELS.length * FRAMES.length * MARKETS.length + " model, frame and market rows");
    // --- Sections 3 and 4: the ladder ledger, re-added from its own per-market and per-trade rows ---------------
    var primarySource = sourceBlock(execution, "engine_direction");
    var controlSource = sourceBlock(execution, "standalone_expanded");
    check(checks, "execution_carries_both_ladder_sources",
      !!primarySource && !!controlSource && arr(execution.sources).length === 2,
      arr(execution.sources).map(function (source) { return text(obj(source).key); }).join(", "));

    var laneProblems = [];
    [["engine_direction", primarySource], ["standalone_expanded", controlSource]].forEach(function (pair) {
      LADDERS.forEach(function (ladder) {
        var rule = ruleBlock(pair[1], ladder.id);
        var pooled = obj(rule.pooled);
        var totals = { orders: 0, filled: 0, no_fill: 0, target: 0, stop: 0, open: 0, r_net_total: 0 };
        LANES.forEach(function (lane) {
          var block = blockOf(rule, lane.id);
          var where = pair[0] + " " + ladder.id + " " + lane.id;
          if (!Object.keys(block).length) { laneProblems.push(where + ": no market block"); return; }
          if (block.orders !== block.setups_taken) laneProblems.push(where + ": orders is not the taken setups");
          if (block.filled + block.no_fill !== block.orders) laneProblems.push(where + ": filled + no fill is not orders");
          if (block.target + block.stop + block.open !== block.filled) {
            laneProblems.push(where + ": target + stop + open is not filled");
          }
          if (block.resolved !== block.target + block.stop) laneProblems.push(where + ": resolved is not target + stop");
          if (!closeTo(block.win_rate_pct,
            block.resolved > 0 ? round((block.target / block.resolved) * 100, 2) : null, 0.011)) {
            laneProblems.push(where + ": the win rate does not re-derive");
          }
          if (arr(block.paths).length !== block.orders) laneProblems.push(where + ": the per-trade rows are not the orders");
          var curve = arr(block.equity_curve);
          if (curve.length !== block.filled) laneProblems.push(where + ": the equity curve is not the filled paths");
          if (curve.length && !closeTo(obj(curve[curve.length - 1]).cumulative_r, block.r_net_total, 0.001)) {
            laneProblems.push(where + ": the equity curve does not close on the net R total");
          }
          if (!closeTo(block.r_gross_total, block.r_net_total, 0.0001)) {
            laneProblems.push(where + ": gross and net R differ on a record that adds no cost after the spread");
          }
          totals.orders += block.orders;
          totals.filled += block.filled;
          totals.no_fill += block.no_fill;
          totals.target += block.target;
          totals.stop += block.stop;
          totals.open += block.open;
          totals.r_net_total += block.r_net_total;
        });
        if (totals.orders !== pooled.orders || totals.filled !== pooled.filled ||
          totals.no_fill !== pooled.no_fill || totals.target !== pooled.target || totals.stop !== pooled.stop ||
          totals.open !== pooled.open || !closeTo(totals.r_net_total, pooled.r_net_total, 0.002)) {
          laneProblems.push(pair[0] + " " + ladder.id + ": the four lanes do not sum to the pooled block");
        }
        if (!closeTo(pooled.win_rate_pct,
          pooled.resolved > 0 ? round((pooled.target / pooled.resolved) * 100, 2) : null, 0.011)) {
          laneProblems.push(pair[0] + " " + ladder.id + ": the pooled win rate does not re-derive");
        }
      });
    });
    check(checks, "execution_lane_arithmetic_holds", laneProblems.length === 0,
      laneProblems.length ? laneProblems.slice(0, 4).join("; ") : "eight lane blocks re-added to their pooled totals");

    // --- The live-fidelity replay, kept apart from the historical simulation --------------------------------------
    var reconstruction = obj(execution.reconstruction);
    var preserved = obj(reconstruction.preserved_historical_results);
    var directionFilter = obj(execution.direction_filter);
    check(checks, "execution_publishes_the_replay_apart",
      reconstruction.sessions_from_the_snapshot_on === 41 && reconstruction.sessions_before_the_anchors === 480 &&
      obj(primarySource).role === "primary" && obj(obj(primarySource).sessions).window_sessions === 521 &&
      reconstruction.first_session_after_the_anchors === ARCHIVED_FROM &&
      obj(reconstruction.anchors).snapshot_file === "l2l-levels-2026-10-04T16-14-19Z.json",
      text(reconstruction.sessions_from_the_snapshot_on) + " sessions priced by the archived ladder, " +
      text(reconstruction.sessions_before_the_anchors) + " reconstructed");
    check(checks, "execution_keeps_the_frozen_41_separate",
      text(preserved.path).indexOf("phase22-execution-results") >= 0 && preserved.eligible_sessions === 41 &&
      arr(execution.limits).length > 0,
      text(preserved.path) + " (" + text(preserved.eligible_sessions) + " sessions)");
    var primarySessions = obj(obj(primarySource).sessions);
    check(checks, "execution_direction_filter_is_named",
      text(directionFilter.rule) === "engine_direction_side_rule_v1" &&
      primarySessions.tested === 109 && primarySessions.sessions_without_a_direction === 412 &&
      primarySessions.blocked_with_a_direction === 1 &&
      primarySessions.window_sessions === 521 &&
      primarySessions.tested + primarySessions.sessions_without_a_direction === primarySessions.window_sessions &&
      primarySessions.sessions_without_a_direction >= primarySessions.blocked_with_a_direction,
      text(primarySessions.tested) + " called mornings + " +
      text(primarySessions.sessions_without_a_direction) + " not calls = " +
      text(primarySessions.tested + primarySessions.sessions_without_a_direction) + " of " +
      text(primarySessions.window_sessions) + "; " + text(primarySessions.blocked_with_a_direction) +
      " of the not-call mornings carried a direction its own gate closed");
    // --- The 64-morning matched frame: the engine and Astra on the same sessions, never pooled with run 8310 ------
    var matched = obj(execution.matched_sessions);
    var matchedArms = obj(matched.headline);
    var matchedProblems = [];
    ["engine_directional", "engine_trade", "astra_directional", "astra_trade"].forEach(function (arm) {
      var block = obj(matchedArms[arm]);
      ["five_r", "three_r"].forEach(function (side) {
        var head = obj(block[side]);
        var where = arm + " " + side;
        if (!Object.keys(head).length) { matchedProblems.push(where + ": no headline block"); return; }
        if (head.filled + head.no_fill !== head.orders) matchedProblems.push(where + ": filled + no fill is not orders");
        if (head.target + head.stop + head.open !== head.filled) matchedProblems.push(where + ": outcomes not filled");
        if (head.resolved !== head.target + head.stop) matchedProblems.push(where + ": resolved is not target + stop");
        if (!closeTo(head.win_rate_pct, head.resolved > 0 ? round((head.target / head.resolved) * 100, 2) : null, 0.011)) {
          matchedProblems.push(where + ": the win rate does not re-derive");
        }
        if (head.sessions_tested !== matched.sessions) {
          matchedProblems.push(where + ": the arm is not on all the sessions");
        }
        if (head.orders > head.market_sessions_with_a_setup) matchedProblems.push(where + ": more orders than setups");
      });
    });
    check(checks, "matched_sessions_reconcile",
      matchedProblems.length === 0 && arr(matched.session_rows).length === matched.sessions,
      matchedProblems.length ? matchedProblems.slice(0, 4).join("; ")
        : arr(matched.session_rows).length + " session rows, four arms, two ladders");

    // --- The expanded grid the historical simulation was priced on ------------------------------------------------
    var gridInstruments = obj(ladders.instruments);
    var gridTotals = obj(ladders.totals);
    var gridProblems = [];
    var fullRungs = 0;
    var halfRungs = 0;
    LANES.forEach(function (lane) {
      var instrument = obj(gridInstruments[lane.id]);
      var counts = obj(instrument.counts);
      if (!Object.keys(instrument).length) { gridProblems.push(lane.id + ": no instrument block"); return; }
      fullRungs += counts.full_rungs;
      halfRungs += counts.half_rungs;
      if (counts.full_rungs !== arr(instrument.levels).length) {
        gridProblems.push(lane.id + ": the full rung count is not the level list");
      }
      if (counts.half_rungs !== arr(instrument.half_levels).length) {
        gridProblems.push(lane.id + ": the half rung count is not the half level list");
      }
      if (!(obj(instrument.archived).rungs > 0)) gridProblems.push(lane.id + ": no archived rung count");
      if (!(obj(instrument.recorded_grid).rungs >= obj(instrument.archived).rungs)) {
        gridProblems.push(lane.id + ": the recorded grid is narrower than the archived ladder");
      }
    });
    if (fullRungs !== gridTotals.full_rungs || halfRungs !== gridTotals.half_rungs) {
      gridProblems.push("the lane rung counts do not sum to the published totals");
    }
    if (obj(obj(execution.expanded_grid).totals).full_rungs !== gridTotals.full_rungs ||
      obj(obj(execution.expanded_grid).totals).half_rungs !== gridTotals.half_rungs) {
      gridProblems.push("the ledger and the grid file disagree on the rung totals");
    }
    check(checks, "ladders_rung_counts_re_derive", gridProblems.length === 0,
      gridProblems.length ? gridProblems.slice(0, 4).join("; ")
        : fullRungs + " full rungs and " + halfRungs + " half rungs across four lanes");

    // --- What the artefacts themselves refuse to claim ------------------------------------------------------------
    check(checks, "limits_stated",
      arr(arrival.not_claimed).length > 0 && arr(models.limits).length > 0 && arr(models.not_claimed).length > 0 &&
      arr(execution.limits).length > 0 && arr(execution.not_claimed).length > 0,
      arr(execution.limits).length + " ledger limits, " + arr(execution.not_claimed).length + " not claimed");

    checks.forEach(function (entry) {
      if (!entry.pass) problems.push(entry.id + (entry.detail ? " \u2014 " + entry.detail : ""));
    });
    model.arrival = arrival;
    model.models = models;
    model.execution = execution;
    model.ladders = ladders;
    model.engines = engines;

    // The readings the five sections draw on, derived once here so that no section re-derives a number of its own.
    model.arrivalView = {
      funnel: funnel, outcomes: outcomes, abstentions: abstentions, bands: bands, gate: gate, matrix: matrix,
      conditions: conditions, dxy: dxy, completeness: obj(dxy.by_data_completeness), splits: obj(dxy.by_split),
      missing: arr(arrival.missing_data), l2l: obj(arrival.l2l_availability), builtOn: text(arrival.built_on)
    };
    model.replayView = {
      reconstruction: reconstruction, preserved: preserved, filter: directionFilter, source: primarySource,
      coverage: obj(execution.coverage), rule: obj(obj(execution.source).rule),
      basis: obj(obj(execution.source).execution_basis), window: obj(obj(execution.source).window)
    };
    model.simulationView = { primary: primarySource, control: controlSource, matched: matched };
    model.gridView = { instruments: gridInstruments, totals: gridTotals };
    model.limits = {
      arrival: arr(arrival.not_claimed), models: arr(models.limits), notClaimed: arr(models.not_claimed),
      ledger: arr(execution.limits), ledgerNotClaimed: arr(execution.not_claimed),
      labelling: obj(models.labelling), authority: text(arrival.authority)
    };
    model.ok = problems.length === 0;
    return model;
  }

  function validate(model) {
    var m = obj(model);
    var checks = arr(m.checks);
    var failed = checks.filter(function (entry) { return obj(entry).pass !== true; });
    return {
      ok: m.published === true && failed.length === 0,
      published: m.published === true,
      checks: checks.length,
      failed: failed.map(function (entry) { return text(obj(entry).id); }),
      problems: arr(m.problems).slice()
    };
  }

  // --- Drawing, the same primitives the page and section 09 use ---------------------------------------------------
  function el(tag, words, parent, cls) {
    var node = document.createElement(tag);
    if (words !== undefined && words !== null) node.textContent = String(words);
    if (cls) node.className = cls;
    if (parent) parent.appendChild(node);
    return node;
  }
  function clear(host) { while (host && host.firstChild) host.removeChild(host.firstChild); }
  function dash(value, digits) { return isNumber(value) ? value.toFixed(digits) : "\u2014"; }
  function pctWords(value) { return isNumber(value) ? value.toFixed(2) + " %" : "\u2014"; }
  function rWords(value) { return isNumber(value) ? (value > 0 ? "+" : "") + value.toFixed(4) : "\u2014"; }
  function countWords(value) { return isNumber(value) ? String(value) : "\u2014"; }
  function table(host, head, rows) {
    var wrap = el("div", null, host, "br-table-wrap");
    var node = el("table", null, wrap, "br-table");
    var thead = el("thead", null, node);
    var tr = el("tr", null, thead);
    arr(head).forEach(function (title) { el("th", title, tr); });
    var tbody = el("tbody", null, node);
    arr(rows).forEach(function (row) {
      var line = el("tr", null, tbody);
      arr(row).forEach(function (cell) {
        var td = el("td", cell === undefined || cell === null ? "\u2014" : cell, line);
        if (typeof cell === "number" || (typeof cell === "string" && /^[-+\u2014]?[0-9.,]+ ?%?$/.test(cell))) {
          td.className = "br-num";
        }
      });
    });
    return node;
  }
  function pill(host, words, tone) { return el("span", words, host, "br-pill " + (tone || "")); }
  function note(host, words) { return el("p", words, host, "br-note"); }
  /** A quoted sentence of an artefact's own, closed, so that a sentence written here can follow it cleanly. */
  function sentence(words) {
    var s = text(words);
    return s && !/[.!?\u201d]$/.test(s) ? s + "." : s;
  }
  function heading(host, words, level) { return el(level || "h4", words, host, "br-subhead"); }
  function cards(host, items) {
    var row = el("div", null, host, "br-grid");
    arr(items).forEach(function (item) {
      var card = el("div", null, row, "br-card");
      el("h3", item.label, card);
      var figure = el("p", item.value, card, "br-figure");
      if (item.tone === "negative") figure.className = "br-figure is-negative";
      if (item.tone === "positive") figure.className = "br-figure is-positive";
      if (item.note) el("p", item.note, card);
    });
    return row;
  }
  function panel(host, title) {
    var node = el("div", null, host, "br-panel");
    if (title) el("h3", title, node);
    return node;
  }
  function quoteList(host, items) {
    var list = el("ul", null, host);
    arr(items).forEach(function (item) { el("li", item, list); });
    return list;
  }
  function filterBox(host, id, label, ariaLabel) {
    var box = el("div", null, host, "br-filter");
    var lab = el("label", label, box);
    lab.setAttribute("for", id);
    var select = el("select", null, box);
    select.id = id;
    select.setAttribute("data-br-review", ariaLabel);
    return select;
  }
  function option(select, value, label, current) {
    var node = document.createElement("option");
    node.value = value;
    node.textContent = label;
    if (value === current) node.selected = true;
    select.appendChild(node);
    return node;
  }
  // --- Section 1: arrival statistics ------------------------------------------------------------------------------
  // The reader's own controls for the sections that carry a filter. Section 1 and section 5 carry none.
  var view = { frame: "matched_all_four_88", market: "EURUSD" };
  var gallery = {
    source: "engine_direction", ladder: "documented_reclaim_5r", market: "all", outcome: "all", shown: PAGE_ROWS
  };
  var lastHosts = null;
  var lastModel = null;

  function refresh() { if (lastHosts && lastModel) paint(lastHosts, lastModel); }

  function paintArrival(host, model) {
    var v = model.arrivalView;
    var f = v.funnel;
    var o = v.outcomes;
    var a = v.abstentions;
    var g = v.gate;
    var matrix = v.matrix;
    var dxy = v.dxy;

    cards(host, [
      { label: "Mornings in the sealed window", value: countWords(f.run), note: "every session of the version 12 window" },
      { label: "Directional calls", value: countWords(f.calls), note: text(f.bullish) + " bullish, " + text(f.bearish) + " bearish" },
      { label: "Allowed to trade", value: countWords(o.allowed), note: "the mornings the engine itself answered trade = true" },
      { label: "Blocked", value: countWords(o.blocked), note: "never counted in any denominator on this page" },
      { label: "Abstained", value: countWords(o.abstained),
        note: text(a.deadband_no_call) + " inside the deadband, " + text(a.called_but_abstained) + " called but stood down" }
    ]);

    heading(host, "The morning, counted once each way");
    table(host, ["Row", "Mornings", "What it means"], [
      ["Mornings in the window", f.run, "one row per session of the sealed window"],
      ["Directional call made", f.calls, "a direction was given and no gate blocked the morning"],
      ["\u00b7 bullish on the dollar", f.bullish, "the call the engine made"],
      ["\u00b7 bearish on the dollar", f.bearish, "the call the engine made"],
      ["Allowed to trade", o.allowed, "gate open and the engine answered trade = true"],
      ["Blocked", o.blocked, "a gate closed the morning; it never enters a denominator"],
      ["Abstained", o.abstained, "the engine stood down: " + text(a.deadband_no_call) + " in the deadband, " +
        text(a.called_but_abstained) + " called but abstained"]
    ]);
    note(host, "Allowed " + o.allowed + " + blocked " + o.blocked + " + abstained " + o.abstained + " = " +
      (o.allowed + o.blocked + o.abstained) + " of " + f.run + " mornings. " +
      "Every percentage on this page names the denominator it divides by, and a blocked morning is never one of them.");

    heading(host, "The gates that closed a morning");
    var e2 = obj(g.E2);
    var e3 = obj(g.E3);
    var states = obj(g.gate_states);
    var extra = obj(g.E5_and_E6);
    var tallies = obj(g.failed_checks);
    table(host, ["Check", "Closes the morning when", "Blocked mornings"], [
      ["E2", text(e2.rule) + " (gate closed on " + text(e2.gate_closed) + ", undefined on " + text(e2.gate_undefined) + ")",
        e2.sessions_blocked],
      ["E3", text(e3.rule) + " (" + text(e3.also_blocked_at_E2) + " of these were already blocked at E2)", e3.sessions_blocked],
      ["Blocked, the union", text(e2.sessions_blocked) + " + " + text(e3.sessions_blocked) + " \u2212 " +
        text(e3.also_blocked_at_E2) + " = " + text(obj(g.blocked_union).blocked_outcome), o.blocked]
    ]);
    table(host, ["Check recorded on a blocked morning", "What it is", "Mornings carrying the check"], [
      ["E5", text(extra.note), tallies.E5],
      ["E6", "a tally of mornings failing E6; it is a failed check, not a blocked morning", tallies.E6]
    ]);
    note(host, "Gate states across the window: open " + text(states.open) + ", closed " + text(states.closed) +
      ", undefined " + text(states.undefined) + ", total " + text(g.sessions) + ". E5 and E6 are tallies of failed checks " +
      "and a morning can fail more than one, so they are never added to the blocked count.");

    heading(host, "Outcome by failed check, the whole window");
    table(host, ["Outcome", "Failed checks", "Mornings"], Object.keys(matrix).map(function (key) {
      var parts = key.split("|");
      return [text(parts[0]), text(parts[1]) || "\u2014", matrix[key]];
    }));
    note(host, "These cells are the artefact's own reconciliation of the funnel: they add to " + text(g.sessions) +
      " and no morning appears in two of them.");

    heading(host, "Conviction on the " + text(dxy.calls) + " calls");
    var bandDetail = obj(dxy.by_band);
    var bandRows = Object.keys(bandDetail).map(function (band) {
      var cell = obj(bandDetail[band]);
      return [band, cell.calls, cell.scored, pctWords(isNumber(cell.accuracy) ? cell.accuracy * 100 : null),
        pctWords(isNumber(cell.wilson_lower_95) ? cell.wilson_lower_95 * 100 : null)];
    });
    table(host, ["Band", "Calls", "Scored", "Directional accuracy", "Wilson 95 % lower"], bandRows);
    note(host, "Band counts over all calls: " + Object.keys(v.bands).map(function (key) {
      return "band " + key + " " + v.bands[key];
    }).join(", ") + ". " + text(f.blocked_with_a_band) + " blocked morning carried a band. Accuracy is read against the " +
      "DXY.cash benchmark on the artefact's own flat band of " + text(dxy.flat_band_pct) + " %; a flat or missing " +
      "outcome is not scored either way.");
    heading(host, "Did the signals arrive intact?");
    var allTwelve = obj(v.completeness.all_twelve_signals);
    var shortOfTwelve = obj(v.completeness.short_of_twelve);
    table(host, ["Signals usable that morning", "Calls", "Scored", "Directional accuracy", "Wilson 95 % lower"], [
      ["All twelve", allTwelve.calls, allTwelve.scored, pctWords(allTwelve.accuracy_pct), pctWords(allTwelve.wilson_lower_95_pct)],
      ["Short of twelve", shortOfTwelve.calls, shortOfTwelve.scored, pctWords(shortOfTwelve.accuracy_pct),
        pctWords(shortOfTwelve.wilson_lower_95_pct)]
    ]);
    note(host, "\u201c" + sentence(v.completeness.definition) + "\u201d On this window " +
      text(f.sessions_with_all_twelve_signals) + " of " + text(f.run) + " mornings carried all twelve signals, and " +
      text(f.calls_on_all_twelve_signals) + " of the " + text(f.calls) + " calls were made on one of them.");

    heading(host, "The frozen split, and what each part scored");
    var splitNames = Object.keys(v.splits);
    table(host, ["Split", "Calls", "Scored", "Directional accuracy", "Wilson 95 % lower"],
      splitNames.map(function (name) {
        var cell = obj(v.splits[name]);
        return [name, cell.calls, cell.scored, pctWords(isNumber(cell.accuracy) ? cell.accuracy * 100 : null),
          pctWords(isNumber(cell.wilson_lower_95) ? cell.wilson_lower_95 * 100 : null)];
      }));
    note(host, "These are the artefact's own frozen splits of the window, printed as it splits them. They are not a fresh " +
      "holdout: the whole window is exposed and published, so every figure here is retrospective.");

    heading(host, "What arrived, condition by condition");
    table(host, ["#", "Key", "Condition", "Status"], v.conditions.map(function (condition) {
      var c = obj(condition);
      return [c.id, text(c.key), text(c.title), text(c.status)];
    }));
    note(host, "The two ladder conditions print blocked in this report: it was built before a five-minute tape and a " +
      "declared ladder were available, and it says so in `l2l_availability` (" + text(v.l2l.verdict) + "). The ledger " +
      "that prices them is a later package and is reviewed where the ladder ledger prints below; it is not this " +
      "report's figure.");
    note(host, "The report's own standing, quoted: \u201c" + text(model.arrival.authority) + "\u201d. Built " +
      text(v.builtOn) + ".");

    heading(host, "What was missing when this report was built");
    table(host, ["Condition", "Instrument", "Timeframe", "Sessions covered", "Sessions required"],
      v.missing.map(function (item) {
        var m = obj(item);
        return [m.condition, text(m.instrument), text(m.timeframe), text(m.sessions_covered), text(m.sessions_required)];
      }));
    note(host, "The report lists " + v.missing.length + " gaps of this kind and blocks the condition that needs each one " +
      "rather than scoring it on a proxy.");
  }
  // --- Section 2: the four USD models, each on its own window and its own denominator -----------------------------
  function engineOf(model, id) {
    return obj(arr(model.engines).filter(function (engine) { return text(obj(engine).id) === id; })[0]);
  }

  function paintModels(host, model) {
    var bar = el("div", null, host, "br-filterbar br-compare-filters");
    var frameSelect = filterBox(bar, "brReviewFrame", "Window", "the frame the four models are read on");
    FRAMES.forEach(function (frame) { option(frameSelect, frame.id, frame.label, view.frame); });
    frameSelect.addEventListener("change", function () { view.frame = frameSelect.value; refresh(); });

    var marketSelect = filterBox(bar, "brReviewModelMarket", "Market for the summary", "the market the models are read on");
    MARKETS.forEach(function (market) { option(marketSelect, market.id, market.label, view.market); });
    marketSelect.addEventListener("change", function () { view.market = marketSelect.value; refresh(); });
    el("p", "Each model keeps its own window and its own denominator. Nothing here is averaged across models, and the " +
      "four are printed in a fixed A to D order rather than ranked.", bar, "br-filterbar-note");

    var summary = model.models;
    var frameLabel = labelOf(FRAMES, view.frame);
    heading(host, "Direction on " + marketLabel(view.market) + ", " + frameLabel);
    table(host, ["Model", "Mornings", "Records", "Calls", "Hit", "Miss", "Flat", "No outcome", "Scored",
      "Directional accuracy", "Wilson 95 % lower", "Trade-approved mornings"],
      USD_MODELS.map(function (spec) {
        var engine = engineOf(model, spec.id);
        var row = obj(directionalRow(summary, view.frame, spec.id, view.market));
        return [spec.letter + " \u00b7 " + text(engine.label), row.mornings, row.records, row.calls, row.hit, row.miss,
          row.flat, row.noOutcome, row.scored, pctWords(row.accuracyPct), pctWords(row.wilsonLowerPct), row.tradeApproved];
      }));
    note(host, "Calls are mornings the model gave a direction on; scored are the calls with a hit or a miss; a flat move " +
      "or a missing outcome is set aside rather than counted as an error. The accuracy column divides hit by scored and " +
      "the Wilson column is the 95 % lower bound of that same division, re-derived from the artefact's own counts.");

    heading(host, "Directional accuracy by market, " + frameLabel);
    var matrixHead = ["Model"].concat(MARKETS.map(function (market) { return market.label; }));
    table(host, matrixHead, USD_MODELS.map(function (spec) {
      var engine = engineOf(model, spec.id);
      var row = [spec.letter + " \u00b7 " + text(engine.label)];
      MARKETS.forEach(function (market) {
        var cell = obj(directionalRow(summary, view.frame, spec.id, market.id));
        row.push(isNumber(cell.accuracyPct) ? pctWords(cell.accuracyPct) + " (" + cell.scored + " scored)" : "\u2014");
      });
      return row;
    }));
    note(host, "Each cell is that model's own accuracy on that market, with the number of scored calls beside it. A model " +
      "with a small scored count is not more precise for being printed next to a larger one, and the intervals of the " +
      "four overlap on these frames.");

    heading(host, "What each of the four is");
    table(host, ["", "Model", "The record's own description", "What it is running on"], USD_MODELS.map(function (spec) {
      var engine = engineOf(model, spec.id);
      return [spec.letter, text(engine.label), text(engine.note), text(spec.id)];
    }));
    var separate = engineOf(model, ASTRA_SEPARATE);
    note(host, "Not one of the four: \u201c" + text(separate.label) + "\u201d (" + text(separate.note) + "). The " +
      "comparison summary keeps it apart from model D and so does this page; its 64 sessions are reviewed with the " +
      "ladder ledger below.");

    var labelling = obj(model.limits.labelling);
    note(host, "The summary's own standing: " + text(labelling.evaluation_status) + ". The live model is " +
      text(labelling.live_engine) + "; the Astra arm is " + text(labelling.astra) + ". " +
      "Read as: arithmetic on a window that is already published and exposed, with no fresh holdout and no fitted " +
      "coefficient, threshold or calibration.");
  }
  // --- Section 3: the 521-session historical simulation, the 41-session live-fidelity replay, the matched frame -----
  function laneColumns(block) {
    return [countWords(block.orders), countWords(block.filled), countWords(block.target), countWords(block.stop),
      countWords(block.open), countWords(block.no_fill), pctWords(block.win_rate_pct), rWords(block.r_net_total),
      dash(block.mean_r, 4), dash(block.max_drawdown_r, 2)];
  }
  var LANE_HEAD = ["Ladder", "Lane", "Orders", "Filled", "Target", "Stop", "Open", "No fill", "Win rate", "Net R",
    "Mean R", "Max drawdown R"];

  function simulationTable(host, source, label, windowWords) {
    var rows = [];
    LADDERS.forEach(function (ladder) {
      var rule = ruleBlock(source, ladder.id);
      rows.push([ladder.label, "The four lanes together"].concat(laneColumns(obj(rule.pooled))));
      LANES.forEach(function (lane) {
        rows.push([ladder.label, lane.label].concat(laneColumns(blockOf(rule, lane.id))));
      });
    });
    heading(host, label);
    note(host, windowWords);
    table(host, LANE_HEAD, rows);
  }

  function paintExecution(host, model) {
    var sim = model.simulationView;
    var replay = model.replayView;
    var grid = model.gridView;
    var primary = obj(sim.primary);
    var control = obj(sim.control);
    var recon = replay.reconstruction;
    var window = replay.window;
    var primarySessions = obj(primary.sessions);

    heading(host, "Historical simulation \u00b7 the 521 sealed mornings on the expanded fixed grid");
    note(host, "This block is a historical simulation, not a replay of what was live. " + text(window.sessions) +
      " mornings, " + text(window.first_session) + " to " + text(window.last_session) + ", priced on the expanded " +
      "fixed grid of " + text(obj(grid.totals).full_rungs) + " full rungs and " + text(obj(grid.totals).half_rungs) +
      " half rungs. " + text(recon.sessions_before_the_anchors) + " of those mornings precede the anchors and are " +
      "therefore a " + text(recon.label) + "; the archived pre-session ladder covers only the " +
      text(recon.sessions_from_the_snapshot_on) + " mornings from " + text(recon.first_session_after_the_anchors) + ".");
    note(host, "Rules as the ledger states them: " + text(obj(replay.rule).module) + " (" + text(obj(replay.rule).version) +
      "), arming " + text(obj(replay.rule).arming) + ". Costs: " + sentence(replay.basis.costs) + " Fill: " +
      sentence(replay.basis.fill_price) + " Same candle: " + sentence(replay.basis.same_candle));

    simulationTable(host, primary, "All eligible setups in the predicted direction",
      text(primarySessions.tested) + " of the " + text(primarySessions.window_sessions) + " mornings were calls and " +
      "armed one side each: the other " + text(primarySessions.sessions_without_a_direction) + " were not calls (" +
      text(primarySessions.sessions_without_a_direction - primarySessions.blocked_with_a_direction) + " with no " +
      "direction at all, " + text(primarySessions.blocked_with_a_direction) + " with a direction its own gate " +
      "closed), so they arm nothing. One side per market-morning, on the side the call implies (" +
      text(replay.filter.rule) + ").");
    simulationTable(host, control, "Both sides armed, no direction filter",
      "The control arm: all " + text(obj(control.sessions).tested) + " of the " + text(obj(control.sessions).window_sessions) +
      " mornings, both sides of every rung armed. It is the unfiltered comparison the direction filter is read against, " +
      "and the two are never added together.");
    heading(host, "Which mornings the simulation could price");
    var coverage = replay.coverage;
    var tape = obj(coverage.sessions_with_a_tape);
    var closed = obj(coverage.sessions_closed);
    table(host, ["Lane", "Mornings with a tape", "Mornings the market was closed", "Archived ladder rungs",
      "Reconstructed full rungs", "Reconstructed half rungs", "Spacing"],
      LANES.map(function (lane) {
        var instrument = obj(obj(grid.instruments)[lane.id]);
        return [lane.label, tape[lane.id], arr(closed[lane.id]).length, obj(instrument.archived).rungs,
          obj(instrument.counts).full_rungs, obj(instrument.counts).half_rungs, text(instrument.spacing_price)];
      }));
    note(host, "The ledger's own note on the tape, quoted: \u201c" + sentence(coverage.note) + "\u201d The grid is " +
      "extended mechanically outward from two hand-marked anchors a lane until it covers the window's printed extremes, " +
      "so a rung exists because price reached it \u2014 which is why the ledger files the " +
      text(recon.sessions_before_the_anchors) + " reconstructed mornings as a diagnostic and not a test.");

    heading(host, "Live-fidelity replay \u00b7 the 41 mornings the archived ladder could price");
    note(host, "A second, separate record: the " + text(recon.sessions_from_the_snapshot_on) + " mornings from " +
      text(recon.first_session_after_the_anchors) + " priced on the single archived pre-session snapshot " +
      text(obj(recon.anchors).snapshot_file) + " (" + text(obj(recon.anchors).snapshot_generated_at_utc) + ", " +
      "22 rungs a lane), where the ladder existed before the session opened. It is kept apart from the simulation above: " +
      "the grid is wider there, so a different line can arm first, and the ledger files the two apart and never adds " +
      "them together.");
    var arms = obj(replay.preserved.arms);
    table(host, ["Ladder", "Eligible mornings", "Orders", "Trades", "Target", "Stop", "Open", "No fill", "Win rate",
      "Net R", "Max drawdown R", "Max drawdown %"],
      LADDERS.map(function (ladder) {
        var arm = obj(arms[ladder.id]);
        return [ladder.label, arm.eligible_sessions, arm.orders, arm.trades, arm.target, arm.stop, arm.open, arm.no_fill,
          pctWords(arm.win_rate_pct), rWords(arm.r_net_total), dash(arm.max_drawdown_r, 2),
          pctWords(arm.max_drawdown_pct)];
      }));
    note(host, "The ledger's own record of that result, quoted: \u201c" + text(replay.preserved.what) + "\u201d. It is " +
      "filed at " + text(replay.preserved.path) + ", sha256 " + text(replay.preserved.sha256) + ". Its own note on " +
      "the pair, quoted: \u201c" + text(replay.preserved.note) + "\u201d. What is printed here is the ledger's " +
      "preserved summary of those two arms; the per-trade rows of the 41-session record are not among the four " +
      "artefacts this page reads.");
    heading(host, "The matched mornings \u00b7 the engine and Astra on the same 64 sessions");
    var matched = obj(sim.matched);
    var armsBlock = obj(matched.arms);
    var head = obj(matched.headline);
    note(host, text(matched.subject) + ". " + text(matched.sessions) + " mornings, " + text(matched.first_session) +
      " to " + text(matched.last_session) + ", of which " + text(matched.balanced_primary) + " are balanced. " +
      "Astra's earlier run of 64 mornings (run 8308) is a different set of dates and is never pooled with this one. " +
      "Arming: " + text(matched.arming) + ".");
    table(host, ["Arm", "Ladder", "Mornings", "Market-mornings with a setup", "Orders", "Filled", "Target", "Stop",
      "Open", "No fill", "Win rate", "Net R", "Mean R", "Max drawdown R"],
      ["engine_directional", "engine_trade", "astra_directional", "astra_trade"].map(function (armId) {
        var armLabel = text(obj(armsBlock[armId]).label);
        return ["five_r", "three_r"].map(function (side) {
          var cell = obj(obj(head[armId])[side]);
          return [armId.replace(/_/g, " ") + " \u00b7 " + armLabel, side === "five_r" ? "Full 5R" : "Half 3R",
            cell.sessions_tested, cell.market_sessions_with_a_setup, cell.orders, cell.filled, cell.target, cell.stop,
            cell.open, cell.no_fill, pctWords(cell.win_rate_pct), rWords(cell.r_net_total), dash(cell.mean_r, 4),
            dash(cell.max_drawdown_r, 2)];
        });
      }).reduce(function (rows, pair) { return rows.concat(pair); }, []));
    note(host, "Two engine arms and two Astra arms, on the same mornings and the same ladders: \u201cdirectional\u201d " +
      "arms trade every morning the direction implies (" + text(obj(matched.gates).directional) + "), \u201ctrade\u201d " +
      "arms trade only the mornings the engine itself answered trade = true (" + text(obj(matched.gates).trade) +
      "). The side of each direction is " + text(obj(matched.side_of_direction).BULLISH) + " for a bullish call and " +
      text(obj(matched.side_of_direction).BEARISH) + " for a bearish one. The per-morning rows behind these twelve " +
      "figures are printed in the order-row gallery below.");
  }

  // --- Section 4: the evidence gallery, one card per order row the ledger itself prints -----------------------------
  function chip(host, words, pressed, onClick) {
    var node = el("button", words, host, "br-chip");
    node.type = "button";
    node.setAttribute("aria-pressed", pressed === true ? "true" : "false");
    node.addEventListener("click", onClick);
    return node;
  }

  function galleryRows(execution) {
    var source = sourceBlock(execution, gallery.source);
    var rule = ruleBlock(source, gallery.ladder);
    var rows = [];
    LANES.forEach(function (lane) {
      if (gallery.market !== "all" && gallery.market !== lane.id) return;
      arr(blockOf(rule, lane.id).paths).forEach(function (path) {
        var p = obj(path);
        var outcome = text(p.outcome);
        if (gallery.outcome === "all") { rows.push(p); return; }
        if (gallery.outcome === "no_fill") { if (p.filled === false || outcome === "no_fill") rows.push(p); return; }
        if (outcome === gallery.outcome) rows.push(p);
      });
    });
    rows.sort(function (left, right) {
      var a = text(left.date);
      var b = text(right.date);
      if (a === b) return 0;
      return a < b ? 1 : -1;
    });
    return rows;
  }

  function tradeCard(host, path) {
    var p = obj(path);
    var outcome = p.filled === false ? "no_fill" : text(p.outcome);
    var tone = outcome === "target" ? " is-target" : outcome === "stop" ? " is-stop" : outcome === "open" ? " is-open" : "";
    var card = el("article", null, host, "br-trade" + tone);
    el("h3", text(p.date) + " \u00b7 " + marketLabel(text(p.market)), card);
    el("p", text(p.direction).toUpperCase() + " \u00b7 " + outcomeWords(outcome) + " \u00b7 line " + text(p.line) +
      ", step " + text(p.line_step), card, "br-trade-meta");
    var list = el("dl", null, card);
    var cancel = obj(p.cancelled);
    var closed = text(p.exit_at_utc);
    if (!closed && text(cancel.reason)) {
      closed = "cancelled: " + text(cancel.reason) + (text(cancel.at_utc) ? " at " + text(cancel.at_utc) : "");
    }
    if (!closed && p.closed_at_session_end === true) closed = "at session end";
    var pairs = [
      ["Entry", text(p.entry)], ["Stop", text(p.stop)], ["Target", text(p.target)],
      ["Exit", p.filled === false ? "\u2014" : text(p.exit)],
      ["Candles held", p.filled === false ? "\u2014" : text(p.candles_held)],
      ["R gross", p.filled === false ? "\u2014" : rWords(p.r_gross)],
      ["R net", p.filled === false ? "\u2014" : rWords(p.r_net)],
      ["Armed", text(p.armed_at_utc)], ["Filled", text(p.fill_at_utc) || "\u2014"],
      ["Closed", closed || "\u2014"]
    ];
    pairs.forEach(function (pair) {
      el("dt", pair[0], list);
      el("dd", pair[1], list);
    });
    return card;
  }

  function paintGallery(host, model) {
    var bar = el("div", null, host, "br-filterbar br-compare-filters");
    var sourceSelect = filterBox(bar, "brReviewSource", "Ladder source", "which ladder source the cards come from");
    SOURCES.forEach(function (source) { option(sourceSelect, source.id, source.label, gallery.source); });
    sourceSelect.addEventListener("change", function () {
      gallery.source = sourceSelect.value; gallery.shown = PAGE_ROWS; refresh();
    });
    var ladderSelect = filterBox(bar, "brReviewLadder", "Ladder", "which ladder the cards come from");
    LADDERS.forEach(function (ladder) { option(ladderSelect, ladder.id, ladder.label, gallery.ladder); });
    ladderSelect.addEventListener("change", function () {
      gallery.ladder = ladderSelect.value; gallery.shown = PAGE_ROWS; refresh();
    });
    var marketSelect = filterBox(bar, "brReviewGalleryMarket", "Market", "which lane the cards come from");
    option(marketSelect, "all", "All four lanes", gallery.market);
    LANES.forEach(function (lane) { option(marketSelect, lane.id, lane.label, gallery.market); });
    marketSelect.addEventListener("change", function () {
      gallery.market = marketSelect.value; gallery.shown = PAGE_ROWS; refresh();
    });
    el("p", "Every card is one order row printed by the ledger itself: its line, entry, stop, target, fill time and " +
      "close. Nothing is drawn from a screenshot, and a card is only ever a row the artefact contains.", bar,
      "br-filterbar-note");

    var chipBar = el("div", null, host, "br-gallery-bar");
    OUTCOMES.forEach(function (item) {
      chip(chipBar, item.label, gallery.outcome === item.id, function () {
        gallery.outcome = item.id; gallery.shown = PAGE_ROWS; refresh();
      });
    });

    var rows = galleryRows(model.execution);
    var block = blockOf(ruleBlock(sourceBlock(model.execution, gallery.source), gallery.ladder), gallery.market);
    var pool = gallery.market === "all"
      ? obj(ruleBlock(sourceBlock(model.execution, gallery.source), gallery.ladder).pooled) : block;
    el("p", rows.length + " order rows match these controls out of " + text(pool.orders) + " on " +
      sourceLabel(gallery.source) + ", " + ladderLabel(gallery.ladder) + ", " +
      (gallery.market === "all" ? "all four lanes" : marketLabel(gallery.market)) + ", " +
      text(labelOf(OUTCOMES, gallery.outcome)) + ". " + text(pool.filled) + " of those " +
      text(pool.orders) + " orders filled, " + text(pool.target) + " reached the target, " + text(pool.stop) +
      " the stop and " + text(pool.open) + " were open at the endpoint.", host, "br-note");

    if (!rows.length) {
      el("p", "No order row in the artefact matches these controls. No card is drawn for a row that is not there.",
        host, "br-empty");
    } else {
      var grid = el("div", null, host, "br-gallery");
      rows.slice(0, gallery.shown).forEach(function (path) { tradeCard(grid, path); });
      if (rows.length > gallery.shown) {
        var more = el("div", null, host, "br-gallery-bar");
        chip(more, "Show " + Math.min(PAGE_ROWS, rows.length - gallery.shown) + " more of " + rows.length,
          false, function () { gallery.shown += PAGE_ROWS; refresh(); });
        el("p", "Showing " + gallery.shown + " of " + rows.length + " order rows, newest first.", more,
          "br-filterbar-note");
      }
    }
    matchedTable(host, model);
  }

  function matchedTable(host, model) {
    var matched = obj(obj(model.simulationView).matched);
    var rows = arr(matched.session_rows);
    if (!rows.length) return;
    heading(host, "The 64 matched mornings, one row each");
    note(host, "Every morning of the matched frame with the arm it was given by each of the two engines, exactly as the " +
      "ledger prints them. " + text(matched.first_session) + " to " + text(matched.last_session) + ".");
    table(host, ["Session", "Date", "Balanced", "Engine arm", "Astra arm", "Engine direction", "Astra direction"],
      rows.map(function (row) {
        var r = obj(row);
        return [text(r.session_id), text(r.date), r.balanced === true ? "yes" : r.balanced === false ? "no" : text(r.balanced),
          text(r.engine_trade) ? text(r.engine_trade).replace(/_/g, " ") : "\u2014",
          text(r.astra_trade) ? text(r.astra_trade).replace(/_/g, " ") : "\u2014",
          text(r.engine_direction) || "\u2014", text(r.astra_direction) || "\u2014"];
      }));
  }

  // --- Section 5: what was read, what was re-derived, and what the records refuse to claim -------------------------
  var READING = [
    { key: "arrival", supplies: "the morning funnel, the gates, the DXY benchmark and the four conditions" },
    { key: "models", supplies: "the four USD models on three frames and five markets" },
    { key: "execution", supplies: "both ladder sources, the 41-session replay, the matched mornings and every order row" },
    { key: "ladders", supplies: "the expanded grid's rung counts, its anchors and its spacing" }
  ];

  function paintStatus(host, model) {
    var limits = obj(model.limits);

    heading(host, "The four artefacts this page read");
    table(host, ["Artefact", "What it supplies", "Schema", "Built on", "Path"],
      READING.map(function (item) {
        var doc = obj(model[item.key]);
        return [item.key, item.supplies, text(doc.schema_version), text(doc.built_on), PATHS[item.key]];
      }));
    note(host, "Four committed files under data/usd-layer1-inputs/. Nothing else is read: no live feed, no broker, no " +
      "database, no computed placeholder. If any one of the four fails to load, no figure is drawn on this page.");

    var details = el("details", null, host, "br-disclosure");
    el("summary", model.checks.length + " reconciliations re-derived in the browser from these four files", details);
    el("p", "Every count printed above is re-added from the artefacts' own rows on load, and the page refuses to draw a " +
      "single figure if any of them fails. All " + model.checks.filter(function (entry) { return obj(entry).pass === true; }).length +
      " pass.", details, "br-note");
    table(details, ["Check", "What it re-derived"], model.checks.map(function (entry) {
      var e = obj(entry);
      return [text(e.id), text(e.detail)];
    }));

    heading(host, "What the records themselves refuse to claim");
    var split = el("div", null, host, "br-split");
    var panels = [
      ["The four-condition report", limits.arrival],
      ["The comparison summary \u00b7 limits", limits.models],
      ["The comparison summary \u00b7 not claimed", limits.notClaimed],
      ["The ladder ledger \u00b7 limits", limits.ledger],
      ["The ladder ledger \u00b7 not claimed", limits.ledgerNotClaimed],
      ["The expanded grid \u00b7 not claimed", arr(obj(model.ladders).not_claimed)]
    ];
    panels.forEach(function (pair) {
      var box = panel(split, pair[0]);
      quoteList(box, arr(pair[1]));
    });

    heading(host, "The claim under review");
    var matched = obj(obj(model.simulationView).matched);
    var head = obj(matched.headline);
    var astraFive = obj(obj(head.astra_directional).five_r);
    var astraThree = obj(obj(head.astra_directional).three_r);
    var engineFive = obj(obj(head.engine_directional).five_r);
    var engineThree = obj(obj(head.engine_directional).three_r);
    note(host, "A figure of \u201cAstra +49.48 R\u201d cannot be verified against these four artefacts and none of these " +
      "five sections prints it from them. No net R total of 49.48 appears in any of them: the only 49.48 in the four " +
      "files is an equity_units value (49.4853) inside the unfiltered control arm's drawdown curve, which is neither an " +
      "R total nor an Astra figure. The same figure is reconciled from its own sealed package in section 15, where the " +
      "first reading and the live-rule revision print side by side. What the ledger does print for Astra on the matched " +
      text(matched.sessions) + " mornings is " +
      rWords(astraFive.r_net_total) + " R on the Full 5R ladder and " + rWords(astraThree.r_net_total) +
      " R on the Half 3R, against the engine's " + rWords(engineFive.r_net_total) + " R and " +
      rWords(engineThree.r_net_total) + " R on the same mornings and the same ladders.");
    note(host, "Set against that: the ladder ledger itself labels the 521-session block " +
      text(obj(limits.labelling).extended_l2l) + " and the 41-session block " +
      text(obj(limits.labelling).frozen_41) + ". The comparison summary labels its own status " +
      text(obj(limits.labelling).evaluation_status) + ".");
    note(host, "Read this page as arithmetic on published records, not as a result. The window is exposed, the grid " +
      "was extended after the fact, the 41-session replay is the only as-of-ladder record, and nothing here is an " +
      "approval, a validated edge, a PA-1 or a trade.");
  }

  // --- Render, mount, export ---------------------------------------------------------------------------------------
  function hostKey(id) {
    return text(id).replace(/^brReview/, "").replace(/Body$/, "").toLowerCase();
  }
  function hostsFrom(doc) {
    var d = doc || (typeof document !== "undefined" ? document : null);
    var map = {};
    if (!d || typeof d.getElementById !== "function") return map;
    HOST_IDS.forEach(function (id) {
      var node = d.getElementById(id);
      if (node) map[hostKey(id)] = node;
    });
    return map;
  }

  function paintWaiting(host, model) {
    var box = el("div", null, host, "br-panel");
    var line = el("p", null, box, "br-compare-status");
    el("span", "Awaiting", line, "br-pill pending");
    var missing = arr(model.missing).length ? arr(model.missing) : [PATHS.arrival, PATHS.models, PATHS.execution,
      PATHS.ladders];
    el("span", " The four-artefact package this review reads is not published in this repository: " + missing.join(", ") +
      " " + (missing.length === 1 ? "is" : "are") + " absent, so no figure is drawn in this section. Nothing is " +
      "substituted for it: no zero, no blank row and no placeholder table.", line);
  }

  function paintRejected(host, model) {
    var box = el("div", null, host, "br-panel");
    var line = el("p", null, box, "br-compare-status");
    el("span", "Rejected", line, "br-pill none");
    el("span", " The four artefacts are present but fail this page's own reconciliation, so none of their figures " +
      "reach the page. " + arr(model.problems).length + " of " + arr(model.checks).length + " checks failed, listed " +
      "here in full.", line);
    var list = el("ul", null, box, "br-problems");
    arr(model.problems).forEach(function (problem) { el("li", text(problem), list); });
  }

  function render(hosts, model) {
    var map = obj(hosts);
    var m = obj(model);
    var painted = 0;
    HOST_IDS.forEach(function (id) {
      var key = hostKey(id);
      var host = map[key];
      if (!host) return;
      clear(host);
      if (typeof host.setAttribute === "function") host.setAttribute("data-br-review-host", key);
      if (!m.published) { paintWaiting(host, m); return; }
      if (!m.ok) { paintRejected(host, m); return; }
      if (key === "arrival") paintArrival(host, m);
      else if (key === "models") paintModels(host, m);
      else if (key === "execution") paintExecution(host, m);
      else if (key === "gallery") paintGallery(host, m);
      else if (key === "status") paintStatus(host, m);
      painted += 1;
    });
    lastHosts = map;
    lastModel = m;
    return painted;
  }

  /** The name the controls call when a filter changes: the same full repaint, from the state already in hand. */
  function paint(hosts, model) { return render(hosts, model); }

  function fetchJson(path) {
    if (!root || typeof root.fetch !== "function") return Promise.resolve(null);
    return root.fetch(path, { cache: "no-store" }).then(function (response) {
      if (!response || !response.ok) return null;
      return response.json().catch(function () { return null; });
    }).catch(function () { return null; });
  }

  function mount(hosts) {
    var map = {};
    if (hosts && typeof hosts === "object" && typeof hosts.getElementById === "function") map = hostsFrom(hosts);
    else if (hosts && typeof hosts === "object" && !hosts.nodeType) map = hosts;
    else map = hostsFrom(null);
    if (!Object.keys(map).length) return null;
    render(map, build({}));
    Promise.all([fetchJson(PATHS.arrival), fetchJson(PATHS.models), fetchJson(PATHS.execution),
      fetchJson(PATHS.ladders)]).then(function (loaded) {
      var built = build({ arrival: obj(loaded[0]), models: obj(loaded[1]), execution: obj(loaded[2]),
        ladders: obj(loaded[3]) });
      render(map, built);
      return built;
    });
    return map;
  }

  function autoMount() {
    if (typeof document === "undefined") return;
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", function () { mount(null); });
    } else {
      mount(null);
    }
  }

  /** A one-line state for the package, for a caller that wants to know Published, Rejected or Awaiting. */
  function summaryOf(model) {
    var m = obj(model);
    if (!m.published) return { state: "awaiting", missing: arr(m.missing), checks: 0 };
    if (!m.ok) return { state: "rejected", problems: arr(m.problems), checks: arr(m.checks).length };
    return {
      state: "published", checks: arr(m.checks).length, models: MODEL_IDS.slice(),
      hosts: HOST_IDS.slice(), checksRun: arr(m.checks).map(function (entry) { return text(obj(entry).id); })
    };
  }

  var api = {
    PATHS: PATHS, SCHEMA: SCHEMA, USD_MODELS: USD_MODELS, FRAMES: FRAMES, MARKETS: MARKETS, LANES: LANES,
    LADDERS: LADDERS, GATES: GATES, SOURCES: SOURCES, OUTCOMES: OUTCOMES, ARCHIVED_FROM: ARCHIVED_FROM,
    PAGE_ROWS: PAGE_ROWS, HOST_IDS: HOST_IDS,
    build: build, validate: validate, render: render, mount: mount, summaryOf: summaryOf, hostKey: hostKey
  };
  root.BacktestResultsSectionReview = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  autoMount();
})(typeof window !== "undefined" ? window : this);
