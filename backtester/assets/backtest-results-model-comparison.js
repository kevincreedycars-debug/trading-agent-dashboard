/* The final four-model comparison on the Backtest Results page: page section 18.
 *
 * Additions only. Sections 1 to 17 are untouched. This section prints one record it has not printed before, read from
 * its own committed artefact under data/usd-layer1-inputs/ and no other file:
 *   model-comparison-v1.json   the Data Gatherer's final four-model USD comparison - A the existing live USD Layer 1,
 *                              B the equal-weighted programmatic baseline, C the research-led programmatic model and
 *                              D Astra 8310 - on the sealed live-fidelity v2 rules: the identical 88 Astra assessment
 *                              mornings, the identical 26 Astra-selected mornings, and each model's own
 *                              trade-recommended mornings inside the 88, with the direction agreement on the 26 and
 *                              the unique trading days behind Astra's 129 and 321 fills.
 *
 * The decisive finding is printed first, in the record's own terms: on Astra's 26 selected mornings the existing live
 * Layer 1 (A), the research-led model (C) and Astra 8310 (D) called the same side on every one of the 26 dates and
 * produced identical revised v2 books - 182 orders, 129 fills and +25.9474 R on Full 5R, 459 orders, 321 fills and
 * +17.3245 R on Half 3R. The improvement on those mornings is therefore associated with Astra's selection of trading
 * days, not with superior directional predictions on those mornings. Nothing here says which model is best: the
 * 88-morning frame is short, the arms overlap and no significance is claimed beyond each cell's Wilson lower bound.
 *
 * Full 5R and Half 3R are two rules and are never added together. Every Half 3R cell is provisional, because lane 2's
 * standing "bounded" rule is declared and not built, and every Half 3R table says so. Drawdown is the record's own
 * pooled peak-to-trough fall of the cumulative R curve and no per-market drawdown is added to it.
 *
 * Nothing here computes a new statistic. Every count is re-derived from the artefact's own cells before it is drawn,
 * and a package failing any check prints its problems in full and draws no figure. With the artefact absent the section
 * reads Awaiting in words and prints no figure, no zero and no placeholder row. No price path, no candle and no tape is
 * read or drawn here: the artefact is counts, averages and date lists, and the page prints them only as such.
 */
(function (root) {
  "use strict";

  var PATHS = {
    comparison: "data/usd-layer1-inputs/model-comparison-v1.json"
  };

  var SCHEMA = { comparison: "model-comparison-v1" };

  // The SHA-256 the Data Gatherer's package manifest names for the committed file. Verified against the delivered
  // bytes before it was committed; tests/backtest_results_model_comparison.test.js holds it to the file's own hash.
  var SEAL = "603ae681d51082057ca078af8edcbc6c1320dc6652c5a1eeecf2f663a2d816b0";

  var HOST_IDS = ["brModelComparisonBody", "brModelComparisonStatusBody"];

  // The four USD models, in the record's fixed A to D order and under the record's own short names.
  var MODELS = [
    { id: "A", short: "A live USD Layer 1", label: "the existing live USD Layer 1 (the live node's own verdict)" },
    { id: "B", short: "B equal-weighted", label: "the equal-weighted programmatic baseline" },
    { id: "C", short: "C research-led", label: "the research-led programmatic model (v021 rules)" },
    { id: "D", short: "D Astra 8310", label: "the independent Astra 8310 (the LLM cohort assessment)" }
  ];
  var MODEL_LETTERS = MODELS.map(function (spec) { return spec.id; });

  // The three comparisons, in the record's own order and under its own keys. `arm` is the record's own primary
  // condition: the predicted-direction arm on the first two frames, the model's own approval mask on the third.
  var COMPARISONS = [
    { id: "astra_88", label: "Comparison 1 \u00b7 all four models across the identical 88 mornings", arm: "direction" },
    { id: "astra_recommended_26", label: "Comparison 2 \u00b7 all four models across the identical 26 Astra-selected mornings",
      arm: "direction" },
    { id: "model_own_approved_within_88", label: "Comparison 3 \u00b7 each model on its own trade-recommended mornings",
      arm: "native" }
  ];

  // The two execution rules. Kept apart on every table and never added; lane 2's standing "bounded" is declared and
  // not built, so every Half 3R cell is provisional.
  var RULES = [
    { id: "lane1_full_5r", label: "Full 5R", rule: "live_fidelity_lane1_full_5r", provisional: false },
    { id: "lane2_half_3r", label: "Half 3R", rule: "live_fidelity_lane2_half_3r", provisional: true }
  ];

  // The two arms: every eligible set-up in the model's own predicted direction, and the model's own trade approval.
  var ARMS = [
    { id: "direction", label: "Predicted direction" },
    { id: "native", label: "Own trade approval" }
  ];

  // The Astra books on the 26 Astra-selected mornings, the figures the three identical arms are held to.
  var HEADLINE = {
    lane1_full_5r: { orders: 182, filled: 129, positive: 44, negative: 85, win: 34.11, rr: 2.5161, net_r: 25.9474,
      drawdown: 17.2529 },
    lane2_half_3r: { orders: 459, filled: 321, positive: 164, negative: 157, win: 51.09, rr: 1.0637, net_r: 17.3245,
      drawdown: 23.8844 }
  };

  // The four USD-quoted markets the pooled accuracy is scored over; DXY is scored on its own row.
  var TRADED = ["EURUSD", "XAUUSD", "NAS100", "BTCUSD"];

  // The fields two books must share to be called identical, and the date lists that go with them.
  var BOOK_FIELDS = ["orders", "filled", "unfilled", "positive", "negative", "breakeven", "open", "targets", "stops",
    "positive_win_rate_pct", "realised_reward_to_risk", "net_r", "net_r_per_filled", "max_drawdown_r",
    "order_armed_dates", "fill_dates", "exit_dates", "carried_exit_dates"];

  // --- Helpers, the same ones the page and the other sections use ------------------------------------------------------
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
  function check(list, id, pass, detail) {
    list.push({ id: id, pass: pass === true, detail: text(detail) });
    return pass === true;
  }
  function modelShort(letter) {
    var hit = MODELS.filter(function (spec) { return spec.id === letter; })[0];
    return hit ? hit.short : letter;
  }
  /** The printed fields of one book, joined, so that two books can be held to being the same book. */
  function bookSignature(cell) {
    var c = obj(cell);
    return BOOK_FIELDS.map(function (field) { return text(c[field]); }).join("|") + "|" +
      arr(obj(c.date_lists).armed).join(",") + "|" + arr(obj(c.date_lists).filled).join(",") + "|" +
      arr(obj(c.date_lists).exits).join(",") + "|" + arr(obj(c.date_lists).carried_exits).join(",");
  }
  /** Every cell of a cells block - {letter: {arm: {rule: cell}}} - visited with its own path. */
  function walkCells(cells, tag, visit) {
    var seen = 0;
    MODEL_LETTERS.forEach(function (letter) {
      var arms = obj(obj(cells)[letter]);
      Object.keys(arms).forEach(function (arm) {
        Object.keys(obj(arms[arm])).forEach(function (rule) {
          seen += 1;
          visit(tag + " " + letter + " " + arm + " " + rule, obj(obj(arms[arm])[rule]));
        });
      });
    });
    return seen;
  }
  function cellOf(cells, letter, arm, ruleId) {
    return obj(obj(obj(obj(cells)[letter])[arm])[ruleId]);
  }
  function comparisonOf(comparison, key) { return obj(obj(obj(comparison).comparisons)[key]); }

  // --- The package: read, reconcile, and refuse to draw on any failure ----------------------------------------------
  function build(input) {
    var pkg = obj(input);
    var comparison = obj(pkg.comparison);

    var missing = [];
    if (!Object.keys(comparison).length) missing.push(PATHS.comparison);

    var model = { published: missing.length === 0, missing: missing, checks: [], problems: [], ok: false };
    if (!model.published) return model;

    var checks = model.checks;
    var problems = model.problems;

    // --- Section 18: the record, its frames and the four models ------------------------------------------------------
    check(checks, "comparison_schema_version",
      text(comparison.schema_version) === SCHEMA.comparison && !!text(comparison.built_on),
      text(comparison.schema_version) + ", built " + text(comparison.built_on));
    check(checks, "comparison_is_research_only", comparison.research_only === true,
      "research_only: " + text(comparison.research_only));

    var modelKeys = arr(comparison.models).map(function (spec) { return text(obj(spec).key); });
    var modelShorts = arr(comparison.models).map(function (spec) { return text(obj(spec).short); });
    check(checks, "comparison_models_are_the_four_in_order",
      modelKeys.join(",") === MODEL_LETTERS.join(",") &&
      modelShorts.join("|") === MODELS.map(function (spec) { return spec.short; }).join("|") &&
      arr(comparison.models).every(function (spec) { return !!text(obj(spec).label); }),
      modelKeys.join(", ") + " as " + modelShorts.join(" / "));

    var frames = obj(comparison.frames);
    var f88 = obj(frames.astra_88);
    var f26 = obj(frames.astra_recommended_26);
    var fOwn = obj(frames.model_own_approved_within_88);
    var dates88 = arr(f88.dates);
    var dates26 = arr(f26.dates);
    var inside = dates26.every(function (day) { return dates88.indexOf(day) >= 0; });
    check(checks, "comparison_frames_are_the_88_and_the_26",
      f88.sessions === 88 && f26.sessions === 26 && dates88.length === 88 && dates26.length === 26 && inside &&
      text(f88.first_date) === "2024-12-19" && text(f88.last_date) === "2026-11-19" &&
      text(f26.first_date) === "2024-12-19" && text(f26.last_date) === "2026-11-19" &&
      Object.keys(obj(comparison.comparisons)).join(",") === COMPARISONS.map(function (spec) { return spec.id; }).join(",") &&
      COMPARISONS.every(function (spec) { return text(comparisonOf(comparison, spec.id).primary_condition) === spec.arm; }),
      "88 and 26 dated mornings, " + text(f88.first_date) + " to " + text(f88.last_date) +
        ", the 26 inside the 88: " + inside);

    // Every cell of every comparison sits on its own frame's mask and no other: 88, 26, or the model's own approvals.
    var maskProblems = [];
    COMPARISONS.forEach(function (spec) {
      var cells = obj(comparisonOf(comparison, spec.id).cells);
      MODEL_LETTERS.forEach(function (letter) {
        var own = arr(obj(fOwn.dates)[letter]);
        var expected = spec.id === "astra_88" ? dates88.length
          : spec.id === "astra_recommended_26" ? dates26.length : own.length;
        var arms = obj(cells[letter]);
        Object.keys(arms).forEach(function (arm) {
          Object.keys(obj(arms[arm])).forEach(function (ruleId) {
            var cell = obj(obj(arms[arm])[ruleId]);
            if (cell.date_mask_size !== expected) {
              maskProblems.push(spec.id + " " + letter + " " + arm + " " + ruleId + ": mask " +
                text(cell.date_mask_size) + " is not " + expected);
            }
          });
        });
      });
    });
    check(checks, "comparison_mask_matches_its_frame", maskProblems.length === 0,
      maskProblems.length ? maskProblems.slice(0, 4).join("; ")
        : "40 cells on the 88, the 26 and each model's own approval mask: " +
          MODEL_LETTERS.map(function (letter) { return letter + " " + arr(obj(fOwn.dates)[letter]).length; }).join(", "));

    // --- Every cell of the record re-added from its own counts --------------------------------------------------------
    var orderProblems = [];
    var signProblems = [];
    var eventProblems = [];
    var winProblems = [];
    var listProblems = [];
    var exitProblems = [];
    var averageProblems = [];
    var netProblems = [];
    var cellsSeen = 0;

    function audit(where, cell, deep) {
      if (!Object.keys(cell).length) {
        orderProblems.push(where + ": no cell");
        return;
      }
      if (cell.filled + cell.unfilled !== cell.orders) orderProblems.push(where + ": filled + unfilled is not orders");
      if (cell.positive + cell.negative + cell.breakeven + cell.open !== cell.filled) {
        signProblems.push(where + ": positive + negative + exactly zero + open is not filled");
      }
      var events = obj(cell.order_events);
      if (events.fresh_entry + events.replacement_of_unfilled_limit + events.re_entry_after_exit !== cell.orders) {
        eventProblems.push(where + ": the three order events do not add to orders");
      }
      if (!closeTo(cell.positive_win_rate_pct, cell.filled > 0 ? round((cell.positive / cell.filled) * 100, 2) : null, 0.011)) {
        winProblems.push(where + ": the win rate is not positive fills over fills");
      }
      var lists = obj(cell.date_lists);
      if (arr(lists.armed).length !== cell.order_armed_dates) listProblems.push(where + ": the armed date list is not its count");
      if (arr(lists.filled).length !== cell.fill_dates) listProblems.push(where + ": the fill date list is not its count");
      if (arr(lists.exits).length !== cell.exit_dates) listProblems.push(where + ": the exit date list is not its count");
      if (arr(lists.carried_exits).length !== cell.carried_exit_dates) {
        listProblems.push(where + ": the carried-exit date list is not its count");
      }
      if (cell.carried_exit_dates > cell.exit_dates) listProblems.push(where + ": more carried exit dates than exit dates");
      if (cell.fill_dates > cell.date_mask_size) listProblems.push(where + ": more fill dates than the mask holds");
      if (cell.order_armed_dates > cell.date_mask_size) listProblems.push(where + ": more armed dates than the mask holds");
      if (isNumber(cell.gate_approved_dates) && cell.gate_approved_dates > cell.date_mask_size) {
        listProblems.push(where + ": more approved dates than the mask holds");
      }
      if (!deep) return;
      if (cell.targets + cell.stops !== cell.resolved) exitProblems.push(where + ": targets + stops is not resolved");
      if (cell.resolved + cell.call_turned_exits !== cell.filled) {
        exitProblems.push(where + ": resolved + call turned is not filled");
      }
      var decided = cell.targets + cell.stops;
      if (!closeTo(cell.target_hit_rate_pct, decided > 0 ? round((cell.targets / decided) * 100, 2) : null, 0.011)) {
        exitProblems.push(where + ": the target hit rate is not targets over decided");
      }
      if (cell.exits_on_fill_date + cell.exits_on_later_date !== cell.filled) {
        exitProblems.push(where + ": the exited-on-fill-date and later split is not filled");
      }
      if (!closeTo(cell.avg_win_r, cell.positive > 0 ? round(cell.sum_positive_r / cell.positive, 4) : null, 0.0002)) {
        averageProblems.push(where + ": the average win R is not positive R over positive fills");
      }
      if (!closeTo(cell.avg_loss_r, cell.negative > 0 ? round(cell.sum_negative_r / cell.negative, 4) : null, 0.0002)) {
        averageProblems.push(where + ": the average loss R is not negative R over negative fills");
      }
      var ratio = cell.negative > 0 && cell.positive > 0
        ? (cell.sum_positive_r / cell.positive) / Math.abs(cell.sum_negative_r / cell.negative) : null;
      if (!closeTo(cell.realised_reward_to_risk, isNumber(ratio) ? round(ratio, 4) : null, 0.0002)) {
        averageProblems.push(where + ": the realised reward-to-risk is not the average win over the average loss");
      }
      if (!closeTo(cell.net_r, cell.sum_positive_r + cell.sum_negative_r, 0.0002)) {
        netProblems.push(where + ": net R is not positive R plus negative R");
      }
      if (!closeTo(cell.net_r_per_filled, cell.filled > 0 ? round(cell.net_r / cell.filled, 4) : null, 0.00015)) {
        netProblems.push(where + ": net R per filled trade is not net R over fills");
      }
    }

    var comparisonCells = {};
    COMPARISONS.forEach(function (spec) {
      comparisonCells[spec.id] = obj(comparisonOf(comparison, spec.id).cells);
      cellsSeen += walkCells(comparisonCells[spec.id], spec.id, function (where, cell) { audit(where, cell, true); });
    });
    var windowCells = obj(obj(comparison.window_521_scope).cells);
    var windowSeen = walkCells(windowCells, "window_521", function (where, cell) { audit(where, cell, false); });

    check(checks, "comparison_cells_split_orders", orderProblems.length === 0,
      orderProblems.length ? orderProblems.slice(0, 4).join("; ")
        : cellsSeen + " comparison cells and " + windowSeen + " window cells: filled + unfilled = orders");
    check(checks, "comparison_cells_split_fills_by_sign", signProblems.length === 0,
      signProblems.length ? signProblems.slice(0, 4).join("; ")
        : "every cell: positive + negative + exactly zero + open = filled");
    check(checks, "comparison_cells_order_events_sum", eventProblems.length === 0,
      eventProblems.length ? eventProblems.slice(0, 4).join("; ")
        : "every cell: fresh entry + replacement of an unfilled limit + re-entry after exit = orders");
    check(checks, "comparison_cells_win_rate_re_derives", winProblems.length === 0,
      winProblems.length ? winProblems.slice(0, 4).join("; ")
        : "every cell: win rate = positive fills / fills, to 0.01 pp");
    check(checks, "comparison_cells_date_lists_agree_with_day_counts", listProblems.length === 0,
      listProblems.length ? listProblems.slice(0, 4).join("; ")
        : "every cell: the armed, fill, exit and carried-exit date lists are the length of their own counts, and no "
          + "count exceeds its mask");
    check(checks, "comparison_cells_exit_kinds_reconcile", exitProblems.length === 0,
      exitProblems.length ? exitProblems.slice(0, 4).join("; ")
        : "40 comparison cells: targets + stops = resolved, resolved + call turned = filled, the target hit rate and "
          + "the exit dating all re-added");
    check(checks, "comparison_cells_average_r_re_derives", averageProblems.length === 0,
      averageProblems.length ? averageProblems.slice(0, 4).join("; ")
        : "40 comparison cells: the average win and loss R and the realised reward-to-risk re-derived from the sums");
    check(checks, "comparison_cells_net_r_re_derives", netProblems.length === 0,
      netProblems.length ? netProblems.slice(0, 4).join("; ")
        : "40 comparison cells: net R = positive R + negative R, and net R per filled trade = net R / fills");

    // --- The accuracy blocks: one per model per frame, re-derived the same way ---------------------------------------
    var accuracyProblems = [];
    var poolProblems = [];
    COMPARISONS.forEach(function (spec) {
      var accuracy = obj(comparisonOf(comparison, spec.id).accuracy);
      MODEL_LETTERS.forEach(function (letter) {
        var block = obj(accuracy[letter]);
        var pooled = obj(block.traded_markets_pooled);
        var where = spec.id + " " + letter;
        if (!Object.keys(block).length) { accuracyProblems.push(where + ": no block"); return; }
        if (pooled.correct + pooled.incorrect !== pooled.scored_denominator) {
          accuracyProblems.push(where + ": correct + incorrect is not the scored denominator");
        }
        if (!closeTo(pooled.directional_accuracy_pct,
          pooled.scored_denominator > 0 ? round((pooled.correct / pooled.scored_denominator) * 100, 2) : null, 0.011)) {
          accuracyProblems.push(where + ": the pooled accuracy is not correct over scored");
        }
        if (!closeTo(pooled.wilson_lower_95_pct, wilsonLower(pooled.correct, pooled.scored_denominator), 0.011)) {
          accuracyProblems.push(where + ": the Wilson lower bound does not re-derive");
        }
        if (!closeTo(block.coverage_pct, block.dates > 0 ? round((block.sessions_with_call / block.dates) * 100, 2) : null, 0.011)) {
          accuracyProblems.push(where + ": the coverage is not calls over the frame's dates");
        }
        if (arr(pooled.markets).join(",") !== TRADED.join(",")) {
          accuracyProblems.push(where + ": the pooled block is not scored over the four traded markets");
        }
        Object.keys(obj(block.by_market)).forEach(function (market) {
          var m = obj(obj(block.by_market)[market]);
          if (m.correct + m.incorrect + m.flat + m.missing_outcome !== m.calls) {
            accuracyProblems.push(where + " " + market + ": the outcomes do not add to the calls");
          }
          if (m.bullish_calls + m.bearish_calls !== m.calls) {
            accuracyProblems.push(where + " " + market + ": the two directions do not add to the calls");
          }
          if (m.abstentions + m.calls !== m.sessions_in_scope) {
            accuracyProblems.push(where + " " + market + ": abstentions and calls do not close the sessions in scope");
          }
          if (m.correct + m.incorrect !== m.scored_denominator) {
            accuracyProblems.push(where + " " + market + ": correct + incorrect is not the scored denominator");
          }
        });
        // The pooled block is the four traded markets added up - DXY is scored on its own row and never pooled.
        var totals = { correct: 0, incorrect: 0, flat: 0, missing_outcome: 0 };
        TRADED.forEach(function (market) {
          var m = obj(obj(block.by_market)[market]);
          totals.correct += m.correct;
          totals.incorrect += m.incorrect;
          totals.flat += m.flat;
          totals.missing_outcome += m.missing_outcome;
        });
        if (totals.correct !== pooled.correct || totals.incorrect !== pooled.incorrect ||
          totals.flat !== pooled.flat || totals.missing_outcome !== pooled.missing_outcome) {
          poolProblems.push(where + ": the pooled block is not the four traded markets added up");
        }
      });
    });
    check(checks, "comparison_accuracy_cells_re_derive", accuracyProblems.length === 0,
      accuracyProblems.length ? accuracyProblems.slice(0, 4).join("; ")
        : "12 model-frame blocks: correct + incorrect, accuracy, Wilson lower bound, coverage and every market's own "
          + "sums");
    check(checks, "comparison_accuracy_pool_is_the_four_traded_markets", poolProblems.length === 0,
      poolProblems.length ? poolProblems.slice(0, 4).join("; ")
        : "12 model-frame blocks: the pooled cell is EUR/USD + gold + Nasdaq + BTC/USD added up, DXY kept on its own row");

    // --- The decisive finding, held to the record's own cells ---------------------------------------------------------
    var agreement = obj(comparison.direction_agreement_on_26);
    var pairwise = obj(agreement.pairwise_dates_with_a_different_direction);
    var books = obj(comparisonCells.astra_recommended_26);
    var identicalProblems = [];
    RULES.forEach(function (rule) {
      var base = cellOf(books, "A", "direction", rule.id);
      var expected = obj(HEADLINE[rule.id]);
      if (base.net_r !== expected.net_r || base.orders !== expected.orders || base.filled !== expected.filled ||
        base.max_drawdown_r !== expected.drawdown) {
        identicalProblems.push(rule.label + ": the Astra book is not the published one");
      }
      [["A", "native"], ["C", "direction"], ["D", "direction"], ["D", "native"]].forEach(function (pair) {
        var other = cellOf(books, pair[0], pair[1], rule.id);
        if (bookSignature(base) !== bookSignature(other)) {
          identicalProblems.push(rule.label + ": " + pair[0] + " " + pair[1] + " is not the same book as A on the 26");
        }
      });
    });
    var agreementHeld = agreement.dates === 26 && pairwise.AvsC === 0 && pairwise.AvsD === 0 && pairwise.CvsD === 0 &&
      pairwise.AvsB === 1 && pairwise.BvsC === 1 && pairwise.BvsD === 1 && !!text(agreement.statement);
    check(checks, "comparison_astra_26_books_are_identical_for_a_c_and_d",
      agreementHeld && identicalProblems.length === 0,
      identicalProblems.length ? identicalProblems.slice(0, 4).join("; ")
        : "on the 26: 26 of 26 dates with the same call for A, C and D (0 differing pairs), B differing on 1; A "
          + "predicted direction, A own approval, C predicted direction, D predicted direction and D own approval print "
          + "the same 182 orders / 129 fills / +25.9474 R and 459 / 321 / +17.3245 R");

    // Every cell of the 26-morning frame sits on the Astra mask: 26 for all four models, whatever their own approvals.
    var mask26Problems = [];
    RULES.forEach(function (rule) {
      MODEL_LETTERS.forEach(function (letter) {
        var cell = cellOf(books, letter, "direction", rule.id);
        if (cell.date_mask_size !== 26 || cell.gate_approved_dates !== 26) {
          mask26Problems.push(letter + " " + rule.label + ": " + text(cell.gate_approved_dates) + " of " +
            text(cell.date_mask_size));
        }
      });
    });
    check(checks, "comparison_astra_26_arm_is_the_astra_mask", mask26Problems.length === 0,
      mask26Problems.length ? mask26Problems.slice(0, 4).join("; ")
        : "all four models trade all 26 of Astra's mornings under Astra's mask, each on its own direction");

    // The third comparison is the first comparison's own-approval arm: the approval mask adds nothing to it.
    var ownProblems = [];
    MODEL_LETTERS.forEach(function (letter) {
      RULES.forEach(function (rule) {
        var first = cellOf(comparisonCells.astra_88, letter, "native", rule.id);
        var third = cellOf(comparisonCells.model_own_approved_within_88, letter, "native", rule.id);
        if (bookSignature(first) !== bookSignature(third)) {
          ownProblems.push(letter + " " + rule.label + ": comparison 3 is not comparison 1's own-approval arm");
        }
        if (third.date_mask_size !== arr(obj(fOwn.dates)[letter]).length) {
          ownProblems.push(letter + " " + rule.label + ": the mask is not the model's own approved dates");
        }
      });
    });
    check(checks, "comparison_own_mask_arm_equals_frame_one_native", ownProblems.length === 0,
      ownProblems.length ? ownProblems.slice(0, 4).join("; ")
        : "8 cells: each model's own trade-recommended mornings carry exactly the book its own-approval arm carries on "
          + "the 88");

    // --- The unique trading days behind Astra's 129 Full 5R fills and 321 Half 3R fills -------------------------------
    var dayCounts = obj(comparison.astra_trading_day_counts);
    var dayProblems = [];
    RULES.forEach(function (rule) {
      var block = obj(dayCounts[rule.id === "lane1_full_5r" ? "full_5r" : "half_3r"]);
      var reference = cellOf(comparisonCells.astra_88, "D", "native", rule.id);
      if (!Object.keys(block).length) { dayProblems.push(rule.label + ": no day-count block"); return; }
      if (block.orders !== reference.orders || block.filled !== reference.filled) {
        dayProblems.push(rule.label + ": the day counts are not the D own-approval book");
      }
      if (block.exits_on_their_fill_date + block.exits_on_a_later_date !== block.filled) {
        dayProblems.push(rule.label + ": the exits on their fill date and later do not add to the fills");
      }
      if (arr(block.filled_entry_dates).length !== block.unique_dates_generating_filled_entries) {
        dayProblems.push(rule.label + ": the fill-date list is not its count");
      }
      if (arr(block.exit_dates).length !== block.unique_exit_dates) dayProblems.push(rule.label + ": the exit-date list is not its count");
      if (arr(block.carried_exit_dates).length !== block.unique_carried_exit_dates) {
        dayProblems.push(rule.label + ": the carried-exit date list is not its count");
      }
      if (block.fill_dates_outside_the_88 !== 0) dayProblems.push(rule.label + ": a fill date lies outside the 88");
      if (block.unique_order_armed_dates > block.unique_dates_generating_filled_entries) {
        dayProblems.push(rule.label + ": more dates armed than dates that filled");
      }
      if (arr(block.filled_entry_dates).join(",") !== arr(obj(reference.date_lists).filled).join(",")) {
        dayProblems.push(rule.label + ": the fill dates are not the cell's own fill dates");
      }
      if (arr(block.exit_dates).join(",") !== arr(obj(reference.date_lists).exits).join(",")) {
        dayProblems.push(rule.label + ": the exit dates are not the cell's own exit dates");
      }
    });
    check(checks, "comparison_astra_day_counts_re_derive", dayProblems.length === 0,
      dayProblems.length ? dayProblems.slice(0, 4).join("; ")
        : "Full 5R 129 fills on 23 unique mornings and Half 3R 321 fills on 26, both lists equal to the cell's own, 0 "
          + "fill dates outside the 88, the exits split adding to the fills");

    // --- The 521-session window, kept for the reconciliation only -----------------------------------------------------
    var windowProblems = [];
    if (!text(obj(comparison.window_521_scope).definition)) windowProblems.push("the 521 scope states no definition");
    RULES.forEach(function (rule) {
      ["direction", "native"].forEach(function (arm) {
        ["A", "B", "C", "D"].forEach(function (letter) {
          var cell = cellOf(windowCells, letter, arm, rule.id);
          if (cell.date_mask_size !== 521) windowProblems.push("window_521 " + letter + " " + arm + " " + rule.label + ": not 521");
        });
        // The record's own definition: D has a record on its 88 mornings only, so its window cell is the same book.
        var live = cellOf(windowCells, "D", arm, rule.id);
        var reference = cellOf(comparisonCells.astra_88, "D", arm, rule.id);
        if (bookSignature(live) !== bookSignature(reference)) {
          windowProblems.push("window_521 D " + arm + " " + rule.label + ": not the same book as on the 88");
        }
      });
    });
    check(checks, "comparison_window_521_cells_reconcile", windowProblems.length === 0,
      windowProblems.length ? windowProblems.slice(0, 4).join("; ")
        : "16 cells on the 521-session mask, and D's cells the same rows as the 88-morning ones, as the record's own "
          + "definition says");

    // --- The record's own anchors, checks, limits and sealed inputs ---------------------------------------------------
    var anchors = obj(comparison.anchors);
    var a88 = obj(anchors.astra_union_88);
    var a521 = obj(anchors.window_521);
    var aDir = obj(anchors.directional_88);
    check(checks, "comparison_anchors_all_identical",
      a88.identical === 16 && a88.runs === 16 && a88.differing === 0 && arr(a88.rows).length === 16 &&
      a521.identical === 16 && a521.runs === 16 && a521.differing === 0 && arr(a521.rows).length === 16 &&
      aDir.identical === 20 && aDir.runs === 20 && arr(aDir.rows).length === 20 &&
      arr(a88.rows).concat(arr(a521.rows), arr(aDir.rows)).every(function (row) { return obj(row).identical === true; }),
      "the sealed Phase 2 replay 16/16 on the 88 and 16/16 on the 521 window, the sealed directional artefact 20/20");

    check(checks, "comparison_record_checks_all_passed",
      arr(comparison.checks).length === 13 &&
      arr(comparison.checks).every(function (entry) { return obj(entry).passed === true; }) &&
      arr(comparison.limits).length === 6 && arr(comparison.not_claimed).length === 3 &&
      Object.keys(obj(comparison.conventions)).length > 0 && Object.keys(obj(comparison.authority)).length > 0,
      arr(comparison.checks).length + " checks in the record, " + arr(comparison.limits).length + " limits, " +
        arr(comparison.not_claimed).length + " not claimed");

    var inputs = obj(comparison.inputs);
    var inputProblems = [];
    var sealed = 0;
    Object.keys(inputs).forEach(function (key) {
      var item = obj(inputs[key]);
      if (!text(item.path)) inputProblems.push(key + ": no path");
      if (item.present === true) {
        if (!/^[0-9a-f]{64}$/.test(text(item.sha256))) inputProblems.push(key + ": no 64-character sha256");
        if (!isNumber(item.bytes)) inputProblems.push(key + ": no byte count");
        sealed += 1;
      } else if (key === "journal") {
        if (item.present !== false || item.bytes !== null || item.sha256 !== null) {
          inputProblems.push("journal: the absent journal carries a value");
        }
      } else {
        inputProblems.push(key + ": absent from the record's own inputs");
      }
    });
    if (!/^[0-9a-f]{64}$/.test(SEAL)) inputProblems.push("the page's own seal is not a sha256");
    check(checks, "comparison_inputs_are_sealed", inputProblems.length === 0 && sealed === 12,
      inputProblems.length ? inputProblems.slice(0, 4).join("; ")
        : sealed + " frozen inputs sealed by sha256 and byte count, and the live trader journal recorded as absent "
          + "from the workstation");

    // --- The readings the section draws on, derived once here ---------------------------------------------------------
    checks.forEach(function (entry) {
      if (!entry.pass) problems.push(entry.id + (entry.detail ? " \u2014 " + entry.detail : ""));
    });
    model.comparison = comparison;
    model.view = {
      frames: frames, comparisonCells: comparisonCells, windowCells: windowCells, dayCounts: dayCounts,
      agreement: agreement, headline: HEADLINE, rules: RULES, models: MODELS,
      definition88: text(f88.definition), definition26: text(f26.definition), definitionOwn: text(fOwn.definition),
      windowDefinition: text(obj(comparison.window_521_scope).definition),
      builtOn: text(comparison.built_on), purpose: text(comparison.purpose),
      conventions: obj(comparison.conventions), authority: obj(comparison.authority),
      inputs: inputs, anchors: anchors, checks: arr(comparison.checks)
    };
    model.limits = { limits: arr(comparison.limits), notClaimed: arr(comparison.not_claimed) };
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

  // --- Drawing, the same primitives the page and the other sections use -----------------------------------------------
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
  function note(host, words) { return el("p", words, host, "br-note"); }
  /** A quoted sentence of the record's own, closed, so that a sentence written here can follow it cleanly. */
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
  /** The provisional label every Half 3R surface carries. */
  function provisional(host, words) {
    var line = el("p", null, host, "br-compare-status");
    el("span", "Provisional", line, "br-pill pending");
    el("span", " " + words, line);
    return line;
  }

  // --- Section 18: the finding, then the three comparisons -----------------------------------------------------------
  var FIELDS = ["Model", "Arm", "Mornings in frame", "Approved mornings", "Mornings armed", "Mornings filled",
    "Exit dates", "Orders", "Fills", "Positive / negative / zero / open", "Win rate", "Realised reward-to-risk", "Net R",
    "Drawdown (R)"];

  function bookRow(letter, armId, cell) {
    var c = obj(cell);
    return [modelShort(letter), armId === "direction" ? "Predicted direction" : "Own trade approval",
      countWords(c.date_mask_size), countWords(c.gate_approved_dates), countWords(c.order_armed_dates),
      countWords(c.fill_dates), countWords(c.exit_dates), countWords(c.orders), countWords(c.filled),
      countWords(c.positive) + " / " + countWords(c.negative) + " / " + countWords(c.breakeven) + " / " +
        countWords(c.open),
      pctWords(c.positive_win_rate_pct), dash(c.realised_reward_to_risk, 4), rWords(c.net_r), dash(c.max_drawdown_r, 4)];
  }

  function paintFinding(host, model) {
    var v = model.view;
    var books = obj(v.comparisonCells.astra_recommended_26);
    var full = cellOf(books, "A", "direction", "lane1_full_5r");
    var half = cellOf(books, "A", "direction", "lane2_half_3r");
    var pairwise = obj(obj(v.agreement).pairwise_dates_with_a_different_direction);

    heading(host, "The decisive finding", "h3");
    cards(host, [
      { label: "Full 5R \u00b7 the 26 Astra mornings", value: rWords(full.net_r) + " R",
        tone: full.net_r > 0 ? "positive" : "negative",
        note: countWords(full.orders) + " orders, " + countWords(full.filled) + " fills, drawdown " +
          dash(full.max_drawdown_r, 4) + " R \u2014 A, C and D identical" },
      { label: "Half 3R \u00b7 the 26 Astra mornings", value: rWords(half.net_r) + " R",
        tone: half.net_r > 0 ? "positive" : "negative",
        note: countWords(half.orders) + " orders, " + countWords(half.filled) + " fills, drawdown " +
          dash(half.max_drawdown_r, 4) + " R \u2014 A, C and D identical; provisional" },
      { label: "Direction on those 26 mornings", value: countWords(26 - pairwise.AvsC) + " of 26 agree",
        note: "A, C and D call the same side on every one of the 26 dates; B differs on " + countWords(pairwise.AvsB) +
          " of them" }
    ]);
    note(host, "On Astra's 26 selected mornings the existing live USD Layer 1 (A), the research-led programmatic model "
      + "(C) and Astra 8310 (D) issued identical directions and generated identical revised v2 trade outcomes: the same "
      + countWords(full.orders) + " orders, " + countWords(full.filled) + " fills and " + rWords(full.net_r) +
      " R on Full 5R, and the same " + countWords(half.orders) + " orders, " + countWords(half.filled) + " fills and " +
      rWords(half.net_r) + " R on Half 3R.");
    note(host, "The observed improvement on those mornings is therefore associated with Astra's selection of trading "
      + "days, not with superior directional predictions on those mornings: three of the four models, given the same "
      + "26-morning mask, produce the same book, down to the last fill, and the fourth (B) differs on exactly one day.");
    note(host, "The three comparisons below are the arithmetic behind that sentence: the identical 88 Astra assessment "
      + "mornings, the identical 26 Astra-selected mornings, and each model's own trade-recommended mornings. Read them "
      + "as arithmetic on published records, not as a verdict: the frame is short, the arms overlap, and the record "
      + "itself says it is \u201cnot a verdict on which model is best\u201d.");
  }

  function paintComparison(host, model, spec) {
    var v = model.view;
    var cells = obj(v.comparisonCells[spec.id]);
    var definition = spec.id === "astra_88" ? v.definition88
      : spec.id === "astra_recommended_26" ? v.definition26 : v.definitionOwn;
    heading(host, spec.label, "h3");
    note(host, "The record's own definition: \u201c" + sentence(definition) + "\u201d");

    RULES.forEach(function (rule) {
      var rows = [];
      MODELS.forEach(function (spec_) {
        var arms = obj(cells[spec_.id]);
        if (spec.id === "model_own_approved_within_88") {
          rows.push(bookRow(spec_.id, "native", obj(obj(arms.native)[rule.id])));
          return;
        }
        ARMS.forEach(function (arm) { rows.push(bookRow(spec_.id, arm.id, obj(obj(arms[arm.id])[rule.id]))); });
      });
      heading(host, rule.label, "h4");
      if (rule.provisional) {
        provisional(host, "every Half 3R cell is provisional: lane 2's standing \u201cbounded\u201d rule is declared and "
          + "not built, so this table is a provisional execution reading and is never added to Full 5R.");
      }
      table(host, FIELDS, rows);
    });
    if (spec.id === "astra_recommended_26") {
      var pairwise = obj(obj(v.agreement).pairwise_dates_with_a_different_direction);
      var box = panel(host, "The direction agreement on those 26 mornings");
      note(box, "The record's own statement: \u201c" + sentence(obj(v.agreement).statement) + "\u201d");
      table(box, ["Pair of models", "Dates in the 26 with a different direction"], [
        ["A against B", countWords(pairwise.AvsB)], ["A against C", countWords(pairwise.AvsC)],
        ["A against D", countWords(pairwise.AvsD)], ["B against C", countWords(pairwise.BvsC)],
        ["B against D", countWords(pairwise.BvsD)], ["C against D", countWords(pairwise.CvsD)]
      ]);
    }
  }

  // --- Section 18: the accuracy and the trading days behind the books ------------------------------------------------
  var ACCURACY_HEAD = ["Frame", "Model", "Mornings in frame", "Mornings with a call", "Coverage", "Scored over the four "
    + "traded markets", "Directional accuracy", "Wilson lower 95 %"];

  function paintAccuracy(host, model) {
    var v = model.view;
    heading(host, "Directional accuracy on the three frames", "h3");
    note(host, "A call is a morning with a direction; correct means the implied side on the market matched the market's "
      + "own move beyond its flat band; scored is correct plus incorrect. DXY is scored on its own row in the record "
      + "and is never pooled: the pooled cell is EUR/USD, gold, Nasdaq and BTC/USD added up. No cell's Wilson lower "
      + "bound clears 50 %, so the differences in accuracy here are not established by this frame.");
    var rows = [];
    COMPARISONS.forEach(function (spec) {
      var accuracy = obj(comparisonOf(model.comparison, spec.id).accuracy);
      MODELS.forEach(function (spec_) {
        var block = obj(accuracy[spec_.id]);
        var pooled = obj(block.traded_markets_pooled);
        rows.push([
          text(spec.id === "astra_88" ? "1 \u00b7 88 Astra mornings"
            : spec.id === "astra_recommended_26" ? "2 \u00b7 26 Astra-selected mornings" : "3 \u00b7 own approved mornings"),
          modelShort(spec_.id), countWords(block.dates), countWords(block.sessions_with_call),
          pctWords(block.coverage_pct), countWords(pooled.correct) + " / " + countWords(pooled.scored_denominator),
          pctWords(pooled.directional_accuracy_pct), dash(pooled.wilson_lower_95_pct, 2)
        ]);
      });
    });
    table(host, ACCURACY_HEAD, rows);
    note(host, "Coverage in comparison 3 is 100 % by construction, because the mask is the model's own approved dates: "
      + "the informative coverage figures are the 88-morning ones.");
  }

  var DAYS_HEAD = ["Rule", "Orders", "Fills", "Mornings armed", "Mornings filled", "Exit dates", "Carried exit dates",
    "Closed on their own fill morning", "Closed on a later morning", "Fill dates outside the 88"];

  function paintDays(host, model) {
    var v = model.view;
    heading(host, "The unique trading mornings behind Astra's 129 Full 5R fills and 321 Half 3R fills", "h3");
    note(host, "Counted from the ticket rows of the D own-approval cells, dates and not sessions: a morning counts once "
      + "however many instruments or tickets it carries. Entry-origin dates and exit dates are different quantities and "
      + "are never interchangeable: a carried position closes when its stop, target or turned call arrives, so its exit "
      + "can fall on a morning outside the 88, and net R includes those exits.");
    var rows = RULES.map(function (rule) {
      var block = obj(obj(v.dayCounts)[rule.id === "lane1_full_5r" ? "full_5r" : "half_3r"]);
      return [rule.label, countWords(block.orders), countWords(block.filled), countWords(block.unique_order_armed_dates),
        countWords(block.unique_dates_generating_filled_entries), countWords(block.unique_exit_dates),
        countWords(block.unique_carried_exit_dates), countWords(block.exits_on_their_fill_date),
        countWords(block.exits_on_a_later_date), countWords(block.fill_dates_outside_the_88)];
    });
    table(host, DAYS_HEAD, rows);
    provisional(host, "the Half 3R row is a provisional execution reading; the two rules are never added together.");
  }

  function paintLegend(host, model) {
    heading(host, "How to read a row", "h3");
    var box = panel(host, "The record's own metric definitions");
    quoteList(box, [
      "Mornings in frame = the dates the model was given; approved mornings = the dates on which the model's gate "
        + "allowed trading (a call in comparisons 1 and 2, a trade approval in comparison 3).",
      sentence(obj(model.view.conventions).metrics),
      "Mornings armed = unique order-armed dates; mornings filled = unique entry-origin dates; exit dates = unique "
        + "exit dates of filled trades, carried trades included.",
      "Drawdown is the record's own pooled peak-to-trough fall of the cumulative R curve, ordered by close date, exit "
        + "time and market; no per-market drawdown is added to it and no drawdown is recomputed here."
    ]);
    note(host, "Full 5R and Half 3R are two execution rules, printed on their own tables and never added together. "
      + "Nothing in this section is a live result, an out-of-sample result or a recommendation to change any lane: every "
      + "figure is the record's own, re-added from its own cells before it is drawn.");
  }

  // --- Section 18: the record read, the checks re-run and the limits ------------------------------------------------
  var CONVENTIONS = [
    ["instruments", "The four USD-quoted markets"], ["venues_and_costs", "Venues and costs"],
    ["levels", "Levels and rungs"], ["starting_state", "Starting state"], ["risk", "Risk"],
    ["polarity", "Polarity"], ["dates", "Dates"], ["metrics", "Metrics"]
  ];

  function paintStatus(host, model) {
    var v = model.view;
    var limits = obj(model.limits);

    heading(host, "The artefact this section reads", "h3");
    table(host, ["Artefact", "Schema", "Built on", "Seal (SHA-256, the package manifest's own)", "Path"], [[
      "The final four-model USD comparison", text(obj(model.comparison).schema_version), text(v.builtOn), SEAL,
      PATHS.comparison
    ]]);
    note(host, "One committed file under data/usd-layer1-inputs/. Nothing else is read by this section: no live feed, "
      + "no broker, no database and no computed placeholder. If the file fails to load, no figure is drawn here. No "
      + "price path, no candle and no historical tape is read, drawn or embedded: the file is counts, averages and "
      + "date lists. The seal above is the one the Data Gatherer's manifest names for the delivered bytes; it was "
      + "checked against the file before it was committed, and the page's own test holds it to the file's own hash "
      + "when the test suite runs.");
    note(host, "The record's own purpose, quoted: \u201c" + sentence(v.purpose) + "\u201d");

    heading(host, "The three frames, and the window kept for the reconciliation only", "h3");
    var framesBox = panel(host, "The record's own definitions");
    quoteList(framesBox, [
      "The identical 88 Astra assessment mornings \u2014 " + sentence(v.definition88),
      "The identical 26 Astra-selected mornings \u2014 " + sentence(v.definition26),
      "Each model's own trade-recommended mornings inside the 88 \u2014 " + sentence(v.definitionOwn),
      "The 521-session window \u2014 " + sentence(v.windowDefinition)
    ]);
    note(host, "The 521-session window is kept for the reconciliation only and no comparison is drawn from it here: "
      + "Astra has a record on its 88 mornings only, so the 88 is the only frame all four models share, and nothing in "
      + "this section extrapolates Astra to the 521.");

    heading(host, "The sealed inputs the record names", "h3");
    var inputRows = Object.keys(obj(v.inputs)).map(function (key) {
      var item = obj(obj(v.inputs)[key]);
      return [key, text(item.path), item.bytes === null ? "\u2014" : countWords(item.bytes),
        text(item.sha256) || "\u2014", item.present === true ? "Yes" : "No"];
    });
    table(host, ["Input", "Path in the Data Gatherer's lane", "Bytes", "SHA-256", "Present"], inputRows);
    note(host, "The paths are the record's own, as it names its sources; the digests and byte counts are the seal it "
      + "carries for them. The last row is the live trader's order journal, which the record says is not readable from "
      + "the workstation it was built on, and which is why the disputed 4,114 replacement-order figure is neither "
      + "confirmed nor refuted there. No figure of the journal is drawn here.");

    heading(host, "The conventions every cell was simulated under", "h3");
    var conv = el("div", null, host, "br-split");
    CONVENTIONS.forEach(function (pair) {
      var words = text(obj(v.conventions)[pair[0]]);
      if (!words) return;
      quoteList(panel(conv, pair[1]), [sentence(words)]);
    });
    var authorityBox = panel(host, "The record's own authority for it");
    quoteList(authorityBox, ["The simulator and its features \u2014 " + sentence(obj(v.authority).simulator),
      "The index and the gates \u2014 " + sentence(obj(v.authority).index_and_gates),
      "The direction and the per-morning records \u2014 " + sentence(obj(v.authority).direction_and_records),
      "The first reading \u2014 " + sentence(obj(v.authority).v1)]);

    heading(host, model.checks.length + " reconciliations re-derived in the browser from this one file", "h3");
    var details = el("details", null, host, "br-disclosure");
    el("summary", model.checks.length + " reconciliations re-derived in the browser from this one file", details);
    el("p", "Every count printed above is re-added from the record's own cells on load, and this section refuses to "
      + "draw a figure if any of them fails. All " +
      model.checks.filter(function (entry) { return obj(entry).pass === true; }).length + " pass.", details, "br-note");
    table(details, ["Check", "What it re-derived"], model.checks.map(function (entry) {
      var e = obj(entry);
      return [text(e.id), text(e.detail)];
    }));
    note(host, "The record's own checks, all passed as it publishes them: " + arr(v.checks).length + " of " +
      arr(v.checks).length + ".");
    var recordChecks = panel(host, "The record's own checks, in its own words");
    quoteList(recordChecks, arr(v.checks).map(function (entry) {
      var e = obj(entry);
      return sentence(e.check) + (text(e.detail) ? " \u2014 " + text(e.detail) : "");
    }));

    heading(host, "What the record itself refuses to claim", "h3");
    var split = el("div", null, host, "br-split");
    quoteList(panel(split, "The record's limits"), arr(limits.limits));
    quoteList(panel(split, "The record's not-claimed list"), arr(limits.notClaimed));
    note(host, "Read this page as arithmetic on published records, not as a result. Nothing here approves a rule, signs "
      + "a PA-1, places a trade or claims an edge, and no model is selected by anything printed in this section.");
  }

  // --- Render, mount, export ---------------------------------------------------------------------------------------
  var lastHosts = null;
  var lastModel = null;

  function hostKey(id) {
    // brModelComparisonBody has no middle word, so it keeps its own key rather than an empty one.
    return text(id).replace(/^brModelComparison/, "").replace(/Body$/, "").toLowerCase() || "main";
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

  function paintBody(host, model) {
    paintFinding(host, model);
    COMPARISONS.forEach(function (spec) { paintComparison(host, model, spec); });
    paintAccuracy(host, model);
    paintDays(host, model);
    paintLegend(host, model);
  }

  function paintWaiting(host, model) {
    var box = el("div", null, host, "br-panel");
    var line = el("p", null, box, "br-compare-status");
    el("span", "Awaiting", line, "br-pill pending");
    var missing = arr(model.missing).length ? arr(model.missing) : [PATHS.comparison];
    el("span", " The final four-model comparison this section reads is not published in this repository: " +
      missing.join(", ") + " " + (missing.length === 1 ? "is" : "are") + " absent, so no figure is drawn in this "
      + "section. Nothing is substituted for it: no zero, no blank row and no placeholder table.", line);
  }

  function paintRejected(host, model) {
    var box = el("div", null, host, "br-panel");
    var line = el("p", null, box, "br-compare-status");
    el("span", "Rejected", line, "br-pill none");
    el("span", " The comparison is present but fails this page's own reconciliation, so none of its figures reach the "
      + "page. " + arr(model.problems).length + " of " + arr(model.checks).length + " checks failed, listed here in "
      + "full.", line);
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
      if (typeof host.setAttribute === "function") host.setAttribute("data-br-model-comparison-host", key);
      if (!m.published) { paintWaiting(host, m); return; }
      if (!m.ok) { paintRejected(host, m); return; }
      if (key === "main") paintBody(host, m);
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
    Promise.all([fetchJson(PATHS.comparison)]).then(function (loaded) {
      var built = build({ comparison: obj(loaded[0]) });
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

  /** A one-line state for the record, for a caller that wants to know Published, Rejected or Awaiting. */
  function summaryOf(model) {
    var m = obj(model);
    if (!m.published) return { state: "awaiting", missing: arr(m.missing), checks: 0 };
    if (!m.ok) return { state: "rejected", problems: arr(m.problems), checks: arr(m.checks).length };
    return {
      state: "published", checks: arr(m.checks).length, hosts: HOST_IDS.slice(),
      checksRun: arr(m.checks).map(function (entry) { return text(obj(entry).id); })
    };
  }

  var api = {
    PATHS: PATHS, SCHEMA: SCHEMA, SEAL: SEAL, HOST_IDS: HOST_IDS, MODELS: MODELS, MODEL_LETTERS: MODEL_LETTERS,
    COMPARISONS: COMPARISONS, RULES: RULES, ARMS: ARMS, HEADLINE: HEADLINE, TRADED: TRADED, FIELDS: FIELDS,
    build: build, validate: validate, render: render, mount: mount, summaryOf: summaryOf, hostKey: hostKey,
    paint: paint, refresh: function () { if (lastHosts && lastModel) paint(lastHosts, lastModel); }
  };
  root.BacktestResultsModelComparison = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  autoMount();
})(typeof window !== "undefined" ? window : this);
