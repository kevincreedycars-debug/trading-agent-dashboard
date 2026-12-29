/* The live-rules update to the Backtest Results page: the forward record's sections 6 and 7, page sections 15 to 17.
 *
 * Additions only. The page prints two records it has not printed before, each read from its own committed artefact
 * under data/usd-layer1-inputs/ and no other file:
 *   usd-l1-astra-headline-reconciliation-v1.json   Astra execution 8310's four published conditions, the first
 *                                                  reading (v1) and the live-rule revision (v2) in one table, pooled
 *                                                  and per instrument, with the change between them;
 *   usd-l1-direction-tables-live-v1.json           Phase 3 of the five-phase Layer 1 USD comparison: the 05:00
 *                                                  Europe/London session rebuilt from the calendar rule, the 24-hour
 *                                                  against Friday-to-Monday horizon split, the 270-of-270 inverse
 *                                                  EUR/USD against DXY check, and the direction tables with only the
 *                                                  confidence band each source already carries.
 *
 * The first reading is kept as history. Every v1 figure prints beside its v2 revision, labelled as the first reading,
 * and is never replaced by it and never withdrawn; the revision is the same 88 Astra mornings read under the live
 * rules, and it is not an improvement claim, a live result or an edge. The vocabulary is the readers': orders,
 * filled trades, positive and negative R outcomes, win rate, realised reward-to-risk, net R and drawdown, each
 * defined on the page from the artefact's own metric definitions.
 *
 * Nothing here computes a new statistic. Every count is re-derived from the artefacts' own cells and tallies before
 * it is drawn, and a package failing any check prints its problems in full and draws no figure. With an artefact
 * absent the sections read Awaiting in words and print no figure, no zero and no placeholder row. No price path, no
 * candle and no tape is read or drawn here: both artefacts are counts and averages, and the page prints them only as
 * the counts and averages they are.
 */
(function (root) {
  "use strict";

  var PATHS = {
    astra: "data/usd-layer1-inputs/usd-l1-astra-headline-reconciliation-v1.json",
    directions: "data/usd-layer1-inputs/usd-l1-direction-tables-live-v1.json"
  };

  var SCHEMA = {
    astra: "astra-headline-reconciliation-v1",
    directions: "direction-tables-live-v1"
  };

  var HOST_IDS = ["brLiveRulesV2Body", "brLiveRulesDirectionBody", "brLiveRulesStatusBody"];

  // The four published conditions, in the artefact's own order and under its own keys.
  var CELL_KEYS = ["full_5r_approved", "half_3r_approved", "full_5r_direction", "half_3r_direction"];

  // The two readings of the same 88 Astra mornings: the first reading kept as history, and the live-rule revision.
  var READINGS = [
    { id: "v1", label: "First reading (v1, kept as history)" },
    { id: "v2", label: "Live-rule revision (v2)" }
  ];

  // The reconciled headline on each condition, the figures both the first reading and the revision are held to.
  var HEADLINE = {
    full_5r_approved: { v1: 49.4789, v2: 25.9474 },
    half_3r_approved: { v1: 0.0811, v2: 17.3245 },
    full_5r_direction: { v1: -84.731, v2: -65.4326 },
    half_3r_direction: { v1: -101.9885, v2: -44.9683 }
  };

  var MARKETS = [
    { id: "DXY", label: "DXY" },
    { id: "EURUSD", label: "EUR/USD" },
    { id: "XAUUSD", label: "Gold (XAU/USD)" },
    { id: "NAS100", label: "Nasdaq (NAS100)" },
    { id: "BTCUSD", label: "BTC/USD" }
  ];
  // The four USD-quoted markets; DXY is scored directionally and is never a ladder lane.
  var LANES = MARKETS.filter(function (market) { return market.id !== "DXY"; });

  // The four USD models under the names the page already prints in section 11, in the fixed A to D order.
  var MODELS = [
    { letter: "A", label: "Live USD Layer 1 24H" },
    { letter: "B", label: "Equal-Weighted Programmatic Baseline" },
    { letter: "C", label: "Research-led candidate v0.2.1" },
    { letter: "D", label: "Astra run 8310" }
  ];
  var MODEL_LETTERS = MODELS.map(function (spec) { return spec.letter; });

  // The five live Layer 1 directional baselines, in the artefact's own order and under its own keys.
  var BASELINES = ["USD", "EUR", "GOLD", "NQ", "BTC"];

  var FRAMES = [
    { id: "window_521", label: "Full period \u00b7 521 sessions" },
    { id: "astra_union_88", label: "88-morning Astra frame" }
  ];

  var CLASSES = [
    { id: "midweek_24h", label: "Monday to Thursday, 24 hours" },
    { id: "midweek_holiday_extended", label: "Monday to Thursday, holiday-stretched" },
    { id: "weekend_hold", label: "Friday, held over the weekend" },
    { id: "unmeasured", label: "No measured outcome" }
  ];

  // --- Helpers, the same ones the page and the four-artefact review use ---------------------------------------------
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
  function modelLabel(letter) {
    var hit = MODELS.filter(function (spec) { return spec.letter === letter; })[0];
    return hit ? hit.letter + " \u00b7 " + hit.label : letter;
  }
  /** A count of calls on an own-basis row: the USD models publish `calls`, the asset engines `directional_calls`. */
  function callsOf(row) {
    var r = obj(row);
    return isNumber(r.calls) ? r.calls : r.directional_calls;
  }
  /** A count of hits on an own-basis row: the USD models publish `hit`, the asset engines `hits`. */
  function hitsOf(row) {
    var r = obj(row);
    return isNumber(r.hit) ? r.hit : r.hits;
  }
  /** One accuracy cell of a common-basis or horizon-split table, as `hit/scored accuracy % (wilson lower)`. */
  function cellWords(cell) {
    var c = obj(cell);
    if (!c.scored) return "\u2014";
    return text(c.hit) + "/" + text(c.scored) + " " + (isNumber(c.accuracy_pct) ? c.accuracy_pct.toFixed(2) : "\u2014") +
      " % (" + (isNumber(c.wilson_lower_95_pct) ? c.wilson_lower_95_pct.toFixed(2) : "\u2014") + ")";
  }
  /** One cell of a common-basis or horizon-split table: the standalone engine, or model A to D. */
  function sourceCell(table, market, key) {
    var row = obj(obj(table)[market]);
    return key === "standalone" ? obj(row.standalone) : obj(obj(row.models)[key]);
  }
  /** One own-basis cell of the USD models: `usd_own_basis_<frame>[letter][market]`. */
  function ownCell(table, letter, market) {
    return obj(obj(obj(table)[letter])[market]);
  }
  /** Every row of the reconciliation apart from the pooled block: four markets on both readings for every condition. */
  function astraRows(astra) {
    var rows = [];
    arr(astra.cells).forEach(function (cell) {
      var c = obj(cell);
      READINGS.forEach(function (reading) { rows.push({ where: text(c.key) + "." + reading.id, block: obj(c[reading.id]) }); });
      LANES.forEach(function (lane) {
        READINGS.forEach(function (reading) {
          var block = obj(obj(obj(obj(astra.per_instrument)[text(c.key)])[reading.id])[lane.id]);
          rows.push({ where: text(c.key) + "." + reading.id + "." + lane.id, block: block });
        });
      });
    });
    return rows;
  }

  // --- The package: read, reconcile, and refuse to draw on any failure ---------------------------------------------
  function check(list, id, pass, detail) {
    list.push({ id: id, pass: pass === true, detail: text(detail) });
    return pass === true;
  }

  function build(input) {
    var pkg = obj(input);
    var astra = obj(pkg.astra);
    var directions = obj(pkg.directions);

    var missing = [];
    ["astra", "directions"].forEach(function (key) {
      if (!Object.keys(obj(pkg[key])).length) missing.push(PATHS[key]);
    });

    var model = { published: missing.length === 0, missing: missing, checks: [], problems: [], ok: false };
    if (!model.published) return model;

    var checks = model.checks;
    var problems = model.problems;
    var cells = arr(astra.cells);
    var rows = astraRows(astra);

    // --- Section 15: Astra execution 8310, the first reading beside the live-rule revision ------------------------
    check(checks, "astra_schema_version", text(astra.schema_version) === SCHEMA.astra, text(astra.schema_version));
    check(checks, "astra_is_research_only", astra.research_only === true, "research_only: " + text(astra.research_only));
    var frame = obj(astra.frame);
    check(checks, "astra_frame_is_the_88_mornings",
      frame.sessions === 88 && frame.first === "2024-12-19" && frame.last === "2026-11-19" &&
      arr(astra.cells).length === 4 &&
      cells.map(function (cell) { return text(obj(cell).key); }).join(",") === CELL_KEYS.join(","),
      text(frame.sessions) + " mornings, " + text(frame.first) + " to " + text(frame.last) + ", cells " +
      cells.map(function (cell) { return text(obj(cell).key); }).join(", "));

    var orderProblems = [];
    var signProblems = [];
    var exitProblems = [];
    var winProblems = [];
    var hitProblems = [];
    var moneyProblems = [];
    rows.forEach(function (row) {
      var b = row.block;
      if (!Object.keys(b).length) {
        orderProblems.push(row.where + ": no cell"); signProblems.push(row.where + ": no cell");
        exitProblems.push(row.where + ": no cell"); winProblems.push(row.where + ": no cell");
        hitProblems.push(row.where + ": no cell"); moneyProblems.push(row.where + ": no cell");
        return;
      }
      if (b.filled + b.unfilled !== b.orders) orderProblems.push(row.where + ": filled + unfilled is not orders");
      if (b.unfilled_cancelled_target_first + b.unfilled_withdrawn !== b.unfilled) {
        orderProblems.push(row.where + ": the unfilled orders do not split into cancelled and withdrawn");
      }
      if (b.positive + b.negative + b.breakeven + b.open !== b.filled) {
        signProblems.push(row.where + ": positive + negative + exactly zero + open is not filled");
      }
      var stops = b.initial_stops + b.breakeven_stops + b.trail_stops;
      if (b.targets + stops !== b.resolved) exitProblems.push(row.where + ": the exit kinds do not add to resolved");
      if (b.resolved + b.call_turned_exits !== b.filled) {
        exitProblems.push(row.where + ": resolved + call turned is not filled");
      }
      if (!closeTo(b.managed_trade_win_rate_pct, b.filled > 0 ? round((b.positive / b.filled) * 100, 2) : null, 0.011)) {
        winProblems.push(row.where + ": the win rate is not positive fills over fills");
      }
      var decided = b.targets + stops;
      if (!closeTo(b.target_hit_rate_pct, decided > 0 ? round((b.targets / decided) * 100, 2) : null, 0.011)) {
        hitProblems.push(row.where + ": the target-hit rate is not targets over targets and stops");
      }
      if (b.positive > 0 && !closeTo(b.avg_win_r, round(b.sum_positive_r / b.positive, 4), 0.00011)) {
        moneyProblems.push(row.where + ": the average win does not divide from the positive R sum");
      }
      if (b.negative > 0 && !closeTo(b.avg_loss_r, round(b.sum_negative_r / b.negative, 4), 0.00011)) {
        moneyProblems.push(row.where + ": the average loss does not divide from the negative R sum");
      }
      if (b.positive > 0 && b.negative > 0) {
        var ratio = round(Math.abs((b.sum_positive_r / b.positive) / (b.sum_negative_r / b.negative)), 4);
        if (!closeTo(b.realised_reward_to_risk, ratio, 0.00011)) {
          moneyProblems.push(row.where + ": the realised reward-to-risk is not the average win over the average loss");
        }
      }
      if (!closeTo(b.net_realised_r, round(b.sum_positive_r + b.sum_negative_r, 4), 0.00011)) {
        moneyProblems.push(row.where + ": the net R is not the positive and negative R sums added");
      }
    });
    check(checks, "astra_orders_split_into_filled_and_unfilled", orderProblems.length === 0,
      orderProblems.length ? orderProblems.slice(0, 4).join("; ") : rows.length + " order and fill rows re-added");
    check(checks, "astra_filled_split_by_r_sign", signProblems.length === 0,
      signProblems.length ? signProblems.slice(0, 4).join("; ") : rows.length + " fill rows split into four outcomes");
    check(checks, "astra_exits_reconcile", exitProblems.length === 0,
      exitProblems.length ? exitProblems.slice(0, 4).join("; ") : rows.length + " exit rows re-added to the fills");
    check(checks, "astra_win_rate_re_derives", winProblems.length === 0,
      winProblems.length ? winProblems.slice(0, 4).join("; ") : rows.length + " win rates re-divided from the counts");
    check(checks, "astra_target_hit_rate_re_derives", hitProblems.length === 0,
      hitProblems.length ? hitProblems.slice(0, 4).join("; ") : rows.length + " target-hit rates re-divided from the counts");
    check(checks, "astra_reward_to_risk_and_net_r_re_derive", moneyProblems.length === 0,
      moneyProblems.length ? moneyProblems.slice(0, 4).join("; ")
        : rows.length + " averages, reward-to-risk ratios and net R totals re-added");

    var sumProblems = [];
    cells.forEach(function (cell) {
      var c = obj(cell);
      READINGS.forEach(function (reading) {
        var pooled = obj(c[reading.id]);
        var totals = { orders: 0, filled: 0, positive: 0, negative: 0, targets: 0, resolved: 0, net: 0 };
        LANES.forEach(function (lane) {
          var block = obj(obj(obj(obj(astra.per_instrument)[text(c.key)])[reading.id])[lane.id]);
          totals.orders += isNumber(block.orders) ? block.orders : 0;
          totals.filled += isNumber(block.filled) ? block.filled : 0;
          totals.positive += isNumber(block.positive) ? block.positive : 0;
          totals.negative += isNumber(block.negative) ? block.negative : 0;
          totals.targets += isNumber(block.targets) ? block.targets : 0;
          totals.resolved += isNumber(block.resolved) ? block.resolved : 0;
          totals.net += isNumber(block.net_realised_r) ? block.net_realised_r : 0;
        });
        var where = text(c.key) + "." + reading.id;
        if (totals.orders !== pooled.orders || totals.filled !== pooled.filled ||
          totals.positive !== pooled.positive || totals.negative !== pooled.negative) {
          sumProblems.push(where + ": the four markets do not add to the pooled counts");
        }
        if (totals.targets !== pooled.targets || totals.resolved !== pooled.resolved) {
          sumProblems.push(where + ": the four markets do not add to the pooled exits");
        }
        if (!closeTo(totals.net, pooled.net_realised_r, 0.002)) {
          sumProblems.push(where + ": the four markets do not add to the pooled net R");
        }
      });
    });
    check(checks, "astra_per_instrument_sums_to_pooled", sumProblems.length === 0,
      sumProblems.length ? sumProblems.slice(0, 4).join("; ")
        : "eight pooled blocks re-added from the thirty-two market cells");

    var deltaProblems = [];
    cells.forEach(function (cell) {
      var c = obj(cell);
      var before = obj(c.v1);
      var after = obj(c.v2);
      var d = obj(c.delta_v2_minus_v1);
      var where = text(c.key);
      if (d.orders !== after.orders - before.orders) deltaProblems.push(where + ": the order change is not v2 less v1");
      if (d.filled !== after.filled - before.filled) deltaProblems.push(where + ": the fill change is not v2 less v1");
      if (d.positive !== after.positive - before.positive) {
        deltaProblems.push(where + ": the positive change is not v2 less v1");
      }
      if (d.negative !== after.negative - before.negative) {
        deltaProblems.push(where + ": the negative change is not v2 less v1");
      }
      if (!closeTo(d.net_realised_r, round(after.net_realised_r - before.net_realised_r, 4), 0.00011)) {
        deltaProblems.push(where + ": the net R change is not v2 less v1");
      }
      if (!closeTo(d.max_drawdown_r, round(after.max_drawdown_r - before.max_drawdown_r, 4), 0.00011)) {
        deltaProblems.push(where + ": the drawdown change is not v2 less v1");
      }
      if (!closeTo(d.realised_reward_to_risk,
        round(after.realised_reward_to_risk - before.realised_reward_to_risk, 4), 0.00011)) {
        deltaProblems.push(where + ": the reward-to-risk change is not v2 less v1");
      }
    });
    check(checks, "astra_revision_delta_is_v2_minus_v1", deltaProblems.length === 0,
      deltaProblems.length ? deltaProblems.slice(0, 4).join("; ") : "four conditions, every change re-subtracted");

    var headlineProblems = [];
    CELL_KEYS.forEach(function (key) {
      var cell = obj(cells.filter(function (entry) { return text(obj(entry).key) === key; })[0]);
      if (!Object.keys(cell).length) { headlineProblems.push(key + ": no cell"); return; }
      READINGS.forEach(function (reading) {
        var net = obj(cell[reading.id]).net_realised_r;
        if (!closeTo(net, HEADLINE[key][reading.id], 0.00011)) {
          headlineProblems.push(key + " " + reading.id + ": net R " + text(net) + " is not the reconciled " +
            text(HEADLINE[key][reading.id]));
        }
      });
    });
    var approved = obj(cells.filter(function (entry) { return text(obj(entry).key) === "full_5r_approved"; })[0]);
    if (obj(approved.v1).orders !== 262 || obj(approved.v1).filled !== 220 ||
      obj(approved.v2).orders !== 182 || obj(approved.v2).filled !== 129) {
      headlineProblems.push("the Full 5R model-approved counts are not 262 orders / 220 filled and 182 / 129");
    }
    check(checks, "astra_headline_reads_the_published_revision", headlineProblems.length === 0,
      headlineProblems.length ? headlineProblems.slice(0, 4).join("; ")
        : "Full 5R model-approved " + text(HEADLINE.full_5r_approved.v1) + " R (v1) becomes " +
          text(HEADLINE.full_5r_approved.v2) + " R (v2) on 182 orders and 129 filled trades");

    var definitionKeys = ["orders", "filled", "positive", "negative", "managed_trade_win_rate_pct",
      "realised_reward_to_risk", "net_realised_r", "max_drawdown_r"];
    check(checks, "astra_checks_and_limits_stated",
      arr(astra.checks).length > 0 && arr(astra.checks).every(function (entry) { return obj(entry).pass === true; }) &&
      arr(astra.limits).length > 0 && arr(astra.not_claimed).length > 0 &&
      definitionKeys.every(function (key) { return text(obj(astra.metric_definitions)[key]).length > 0; }),
      arr(astra.checks).length + " checks in the record, " + arr(astra.limits).length + " limits, " +
      arr(astra.not_claimed).length + " not claimed, " + definitionKeys.length + " metric definitions");





    // --- Section 16: the direction tables on the live rules -------------------------------------------------------
    var boundary = obj(directions.session_boundary);
    var horizon = obj(directions.horizon_split);
    var inverse = obj(directions.eurusd_dxy_inverse);
    var tables = obj(directions.direction_tables);
    var splits = obj(directions.horizon_split_tables);
    var bandTables = obj(directions.native_confidence_bands);
    var baselines = obj(directions.standalone_baselines_five);
    var coverage = obj(directions.call_coverage);
    var cohorts = obj(directions.balanced_cohorts_32_32);

    check(checks, "directions_schema_version", text(directions.schema_version) === SCHEMA.directions,
      text(directions.schema_version));
    check(checks, "directions_is_research_only", directions.research_only === true,
      "research_only: " + text(directions.research_only));

    var rebuild = obj(boundary.cutoff_rebuild);
    var endpoints = obj(boundary.endpoint_agreement);
    var offsets = obj(boundary.offset_minutes_at_cutoff);
    var abbrev = obj(boundary.stored_offset_abbrev);
    var nominalHours = obj(boundary.nominal_window_hours);
    check(checks, "directions_session_cutoffs_match_their_sources",
      boundary.sessions === 521 && rebuild.matched_all_three_sources === 521 && rebuild.mismatched === 0 &&
      rebuild.round_trip_local_05_00 === 521 && endpoints.window_p22_ledger === 521 && endpoints.mismatched === 0 &&
      abbrev.GMT + abbrev.BST === 521 && offsets["0_gmt"] + offsets["60_bst"] === 521 &&
      Object.keys(obj(offsets.other)).length === 0,
      text(rebuild.matched_all_three_sources) + " of " + text(boundary.sessions) +
      " rebuilt cutoffs match all three sources and round-trip to 05:00 local; " + text(offsets["0_gmt"]) +
      " sessions at 0 minutes (GMT) and " + text(offsets["60_bst"]) + " at +60 minutes (BST)");

    var clockChanges = arr(boundary.clock_changes);
    check(checks, "directions_no_session_crosses_a_clock_change",
      clockChanges.length === 4 && boundary.sessions_crossing_a_clock_change === 0 && nominalHours["24"] === 521 &&
      clockChanges.every(function (change) {
        var c = obj(change);
        return text(obj(c.last_session_before).date) !== "" && text(obj(c.first_session_after).date) !== "" &&
          obj(c.last_session_before).offset_at_cutoff_minutes !== obj(c.first_session_after).offset_at_cutoff_minutes;
      }),
      clockChanges.length + " clock changes inside the window, " + text(boundary.sessions_crossing_a_clock_change) +
      " sessions crossing one, a nominal 24-hour window on " + text(nominalHours["24"]));

    var measured = obj(horizon.measured_horizon_hours);
    var measuredSum = sum(Object.keys(measured).map(function (key) { return measured[key]; }));
    var byWeekday = obj(horizon.measured_horizon_hours_by_weekday);
    var weekdaySum = sum(Object.keys(byWeekday).map(function (day) {
      var hours = obj(byWeekday[day]);
      return sum(Object.keys(hours).map(function (key) { return hours[key]; }));
    }));
    var horizonClasses = obj(horizon.horizon_class);
    var weekdayClass = obj(horizon.weekday_class);
    check(checks, "directions_horizon_counts_re_derive",
      weekdaySum === measuredSum && weekdayClass.midweek + weekdayClass.friday === 521 &&
      horizonClasses.midweek_24h + horizonClasses.midweek_holiday_extended + horizonClasses.weekend_hold +
        horizonClasses.unmeasured === 521 &&
      horizonClasses.midweek_24h + horizonClasses.midweek_holiday_extended ===
        weekdayClass.midweek - horizonClasses.unmeasured &&
      horizonClasses.weekend_hold === weekdayClass.friday &&
      horizon.sessions_without_ice_record === horizonClasses.unmeasured &&
      arr(horizon.extended_midweek_sessions).length === horizonClasses.midweek_holiday_extended,
      measuredSum + " measured sessions by weekday, " + text(horizon.sessions_without_ice_record) +
      " midweek sessions with no record, " + text(weekdayClass.midweek) + " midweek against " +
      text(weekdayClass.friday) + " Friday");

    var availability = obj(horizon.outcome_availability);
    var availabilityProblems = [];
    MARKETS.forEach(function (market) {
      var a = obj(availability[market.id]);
      if (!Object.keys(a).length) { availabilityProblems.push(market.id + ": no row"); return; }
      var byClass = obj(a.by_class);
      var keys = Object.keys(byClass);
      if (a.present + a.missing !== 521) availabilityProblems.push(market.id + ": present + missing is not 521");
      if (a.flat + a.scored !== a.present) availabilityProblems.push(market.id + ": flat + scored is not present");
      if (sum(keys.map(function (key) { return obj(byClass[key]).sessions; })) !== 521) {
        availabilityProblems.push(market.id + ": the classes do not partition the window");
      }
      if (sum(keys.map(function (key) { return obj(byClass[key]).present; })) !== a.present) {
        availabilityProblems.push(market.id + ": the class present counts do not add to the total");
      }
      if (sum(keys.map(function (key) { return obj(byClass[key]).missing; })) !== a.missing) {
        availabilityProblems.push(market.id + ": the class missing counts do not add to the total");
      }
    });
    check(checks, "directions_outcome_availability_sums", availabilityProblems.length === 0,
      availabilityProblems.length ? availabilityProblems.slice(0, 4).join("; ")
        : "five markets, four session classes each, every column re-added to 521");

    var pairCounts = obj(inverse.counts);
    var years = Object.keys(obj(inverse.by_calendar_year));
    check(checks, "directions_inverse_pair_confirmed",
      inverse.confirmed === true && pairCounts.both_present === 377 && pairCounts.both_non_flat === 270 &&
      pairCounts.inverse === 270 && pairCounts.same_direction === 0 &&
      pairCounts.either_flat === pairCounts.both_present - pairCounts.both_non_flat &&
      pairCounts.one_present_only + pairCounts.both_present + pairCounts.both_missing === 521 &&
      sum(years.map(function (year) { return obj(obj(inverse.by_calendar_year)[year]).scored_pairs; })) ===
        pairCounts.both_non_flat &&
      sum(years.map(function (year) { return obj(obj(inverse.by_calendar_year)[year]).inverse; })) === pairCounts.inverse &&
      isNumber(inverse.pearson_r_both_present),
      text(pairCounts.inverse) + " of " + text(pairCounts.both_non_flat) + " scored pairs inverse, " +
      text(pairCounts.same_direction) + " same direction; Pearson r " + text(inverse.pearson_r_both_present));

    var ownProblems = [];
    var standaloneOwn = obj(tables.standalone_own_basis);
    LANES.forEach(function (lane) {
      var row = obj(standaloneOwn[lane.id]);
      if (!Object.keys(row).length) { ownProblems.push(lane.id + ": no standalone row"); return; }
      var calls = callsOf(row);
      if (!closeTo(row.hit_rate_pct, calls > 0 ? round((hitsOf(row) / calls) * 100, 0) : null, 0.5)) {
        ownProblems.push(lane.id + ": the standalone hit rate is not hits over calls");
      }
    });
    FRAMES.forEach(function (frame) {
      var key = frame.id === "window_521" ? "usd_own_basis_window_521" : "usd_own_basis_astra_union_88";
      MODEL_LETTERS.forEach(function (letter) {
        MARKETS.forEach(function (market) {
          var cell = ownCell(tables[key], letter, market.id);
          var where = frame.id + " " + letter + " " + market.id;
          if (!Object.keys(cell).length) { ownProblems.push(where + ": no cell"); return; }
          if (cell.hit + cell.miss + cell.flat + cell.no_outcome !== cell.calls) {
            ownProblems.push(where + ": the four outcomes do not add to the calls");
          }
          if (cell.hit + cell.miss !== cell.scored) ownProblems.push(where + ": scored is not hit + miss");
          if (!closeTo(cell.accuracy_pct, cell.scored > 0 ? round((cell.hit / cell.scored) * 100, 2) : null, 0.011)) {
            ownProblems.push(where + ": the accuracy is not hits over scored");
          }
          if (!closeTo(cell.wilson_lower_95_pct, wilsonLower(cell.hit, cell.scored), 0.021)) {
            ownProblems.push(where + ": the Wilson lower bound does not re-derive");
          }
        });
      });
    });
    check(checks, "directions_own_basis_accuracy_re_derives", ownProblems.length === 0,
      ownProblems.length ? ownProblems.slice(0, 4).join("; ")
        : "four standalone engines and 40 model, frame and market cells re-divided");

    var commonProblems = [];
    FRAMES.forEach(function (frame) {
      var key = frame.id === "window_521" ? "common_basis_window_521" : "common_basis_astra_union_88";
      var table = obj(tables[key]);
      LANES.forEach(function (lane) {
        ["standalone"].concat(MODEL_LETTERS).forEach(function (source) {
          var cell = sourceCell(table, lane.id, source);
          var where = frame.id + " " + lane.id + " " + source;
          if (!Object.keys(cell).length) { commonProblems.push(where + ": no cell"); return; }
          if (cell.hit + cell.miss !== cell.scored) commonProblems.push(where + ": scored is not hit + miss");
          if (!closeTo(cell.accuracy_pct, cell.scored > 0 ? round((cell.hit / cell.scored) * 100, 2) : null, 0.011)) {
            commonProblems.push(where + ": the accuracy is not hits over scored");
          }
          if (!closeTo(cell.wilson_lower_95_pct, wilsonLower(cell.hit, cell.scored), 0.021)) {
            commonProblems.push(where + ": the Wilson lower bound does not re-derive");
          }
        });
      });
    });
    check(checks, "directions_common_basis_re_derives", commonProblems.length === 0,
      commonProblems.length ? commonProblems.slice(0, 4).join("; ")
        : "two frames, four markets, five sources each, every accuracy and interval re-derived");

    var splitProblems = [];
    FRAMES.forEach(function (frame) {
      var base = obj(tables[frame.id === "window_521" ? "common_basis_window_521" : "common_basis_astra_union_88"]);
      var table = obj(splits[frame.id]);
      LANES.forEach(function (lane) {
        var midweek = obj(obj(table[lane.id]).midweek);
        var friday = obj(obj(table[lane.id]).friday);
        ["standalone"].concat(MODEL_LETTERS).forEach(function (source) {
          var whole = sourceCell(base, lane.id, source);
          var a = source === "standalone" ? obj(midweek.standalone) : obj(obj(midweek.models)[source]);
          var b = source === "standalone" ? obj(friday.standalone) : obj(obj(friday.models)[source]);
          if (a.hit + b.hit !== whole.hit || a.scored + b.scored !== whole.scored) {
            splitProblems.push(frame.id + " " + lane.id + " " + source +
              ": midweek and Friday do not add to the common basis");
          }
        });
      });
    });
    check(checks, "directions_horizon_split_adds_up", splitProblems.length === 0,
      splitProblems.length ? splitProblems.slice(0, 4).join("; ")
        : "both frames, four markets, five sources: Monday to Thursday plus Friday equals the common basis");

    var bandProblems = [];
    FRAMES.forEach(function (frame) {
      var bandTable = obj(bandTables[frame.id]);
      var ownKey = frame.id === "window_521" ? "usd_own_basis_window_521" : "usd_own_basis_astra_union_88";
      var baseTable = obj(tables[frame.id === "window_521" ? "common_basis_window_521" : "common_basis_astra_union_88"]);
      MODEL_LETTERS.filter(function (letter) { return letter !== "C"; }).forEach(function (letter) {
        var byMarket = obj(obj(bandTable[letter]).markets);
        Object.keys(byMarket).forEach(function (marketId) {
          var cellsByBand = obj(byMarket[marketId]);
          var own = ownCell(tables[ownKey], letter, marketId);
          var keys = Object.keys(cellsByBand);
          var where = frame.id + " " + letter + " " + marketId;
          if (sum(keys.map(function (key) { return obj(cellsByBand[key]).calls; })) !== own.calls) {
            bandProblems.push(where + ": the band calls do not add to the calls");
          }
          if (sum(keys.map(function (key) { return obj(cellsByBand[key]).scored; })) !== own.scored) {
            bandProblems.push(where + ": the band scored counts do not add to the scored");
          }
          keys.forEach(function (key) {
            var band = obj(cellsByBand[key]);
            if (band.scored > 0 && !closeTo(band.accuracy_pct, round((band.hit / band.scored) * 100, 2), 0.011)) {
              bandProblems.push(where + " band " + key + ": the accuracy is not hits over scored");
            }
          });
        });
      });
      var standaloneBands = obj(obj(bandTable.standalone).markets);
      Object.keys(standaloneBands).forEach(function (marketId) {
        var cellsByBand = obj(standaloneBands[marketId]);
        var base = sourceCell(baseTable, marketId, "standalone");
        var keys = Object.keys(cellsByBand);
        if (sum(keys.map(function (key) { return obj(cellsByBand[key]).calls; })) !== base.scored) {
          bandProblems.push(frame.id + " standalone " + marketId + ": the band calls do not add to the scored");
        }
        if (sum(keys.map(function (key) { return obj(cellsByBand[key]).hit; })) !== base.hit) {
          bandProblems.push(frame.id + " standalone " + marketId + ": the band hits do not add to the hits");
        }
      });
      if (Object.keys(obj(bandTable.C)).length) bandProblems.push(frame.id + ": model C carries a band table it must not");
    });
    if (obj(bandTables.model_C).available !== false) bandProblems.push("model C must be recorded as carrying no band");
    check(checks, "directions_native_bands_sum_to_the_calls", bandProblems.length === 0,
      bandProblems.length ? bandProblems.slice(0, 4).join("; ")
        : "both frames: each model's own bands re-added to its calls, and no band invented for model C");

    var baselineProblems = [];
    var ownBasis = obj(baselines.own_basis_window_521);
    var usdOwn = obj(ownBasis.USD);
    var dxyCell = ownCell(tables.usd_own_basis_window_521, "A", "DXY");
    if (usdOwn.calls !== dxyCell.calls || usdOwn.hit !== dxyCell.hit || usdOwn.scored !== dxyCell.scored) {
      baselineProblems.push("USD: the own-basis row is not engine A on DXY");
    }
    BASELINES.filter(function (key) { return key !== "USD"; }).forEach(function (key) {
      var row = obj(ownBasis[key]);
      var laneId = text(obj(obj(baselines.common_basis_window_521)[key]).speaks_about);
      var standalone = obj(standaloneOwn[laneId]);
      var where = key + " " + laneId;
      if (!Object.keys(standalone).length) { baselineProblems.push(where + ": no standalone row"); return; }
      if (row.directional_calls !== standalone.directional_calls || row.hits !== standalone.hits ||
        row.sessions_evaluated !== standalone.sessions_evaluated) {
        baselineProblems.push(where + ": the own-basis row is not the engine's own published count");
      }
      var cellsByMarket = obj(obj(obj(baselines.common_basis_window_521)[key]).cells);
      Object.keys(cellsByMarket).forEach(function (marketId) {
        var cell = obj(cellsByMarket[marketId]);
        var ref = sourceCell(tables.common_basis_window_521, marketId, "standalone");
        if (cell.hit !== ref.hit || cell.scored !== ref.scored) {
          baselineProblems.push(where + ": the common-basis cell is not the common-basis table's");
        }
      });
    });
    ["common_basis_window_521", "common_basis_astra_union_88"].forEach(function (key) {
      var cellsByMarket = obj(obj(obj(baselines[key]).USD).cells);
      var refTable = obj(tables[key]);
      Object.keys(cellsByMarket).forEach(function (marketId) {
        var cell = obj(cellsByMarket[marketId]);
        var ref = sourceCell(refTable, marketId, "A");
        if (cell.hit !== ref.hit || cell.scored !== ref.scored) {
          baselineProblems.push(key + " USD " + marketId +
            ": the common-basis cell is not engine A's cell on that market");
        }
      });
    });
    check(checks, "directions_five_baselines_re_derive", baselineProblems.length === 0,
      baselineProblems.length ? baselineProblems.slice(0, 4).join("; ")
        : "five baselines: each own-basis row and every common-basis cell re-read from the tables they come from");

    var coverageProblems = [];
    FRAMES.forEach(function (frame) {
      var block = obj(coverage[frame.id]);
      MODEL_LETTERS.forEach(function (letter) {
        var c = obj(obj(block.usd_models)[letter]);
        var where = frame.id + " " + letter;
        if (c.evaluated - c.blocked - c.abstentions !== c.calls) {
          coverageProblems.push(where + ": calls is not evaluated less blocked less abstentions");
        }
        Object.keys(obj(c.by_market)).forEach(function (marketId) {
          var b = obj(obj(c.by_market)[marketId]);
          if (b.correct + b.incorrect !== b.scored) {
            coverageProblems.push(where + " " + marketId + ": scored is not correct + incorrect");
          }
          if (b.correct + b.incorrect + b.flat + b.missing_outcome !== b.calls) {
            coverageProblems.push(where + " " + marketId + ": the outcomes do not add to the calls");
          }
        });
      });
      Object.keys(obj(block.standalone_asset_engines)).forEach(function (marketId) {
        var c = obj(obj(block.standalone_asset_engines)[marketId]);
        if (c.correct + c.incorrect !== c.scored) {
          coverageProblems.push(frame.id + " standalone " + marketId + ": scored is not correct + incorrect");
        }
        if (c.correct + c.incorrect + c.flat + c.missing_outcome !== c.calls) {
          coverageProblems.push(frame.id + " standalone " + marketId + ": the outcomes do not add to the calls");
        }
      });
    });
    check(checks, "directions_call_coverage_re_derives", coverageProblems.length === 0,
      coverageProblems.length ? coverageProblems.slice(0, 4).join("; ")
        : "both frames: every engine's calls and every market's correct and incorrect counts re-added");

    var cohortProblems = [];
    MARKETS.forEach(function (market) {
      var co = obj(obj(cohorts.cohorts)[market.id]);
      if (!Object.keys(co).length) { cohortProblems.push(market.id + ": no cohort"); return; }
      if (co.sessions !== 64) cohortProblems.push(market.id + ": the cohort is not 64 sessions");
      var engines = obj(co.engines);
      if (obj(engines.B).correct !== 32 || obj(engines.B).incorrect !== 32) {
        cohortProblems.push(market.id + ": engine B is not 32 correct and 32 incorrect");
      }
      MODEL_LETTERS.forEach(function (letter) {
        var e = obj(engines[letter]);
        if (e.correct + e.incorrect !== e.scored) {
          cohortProblems.push(market.id + " " + letter + ": scored is not correct + incorrect");
        }
      });
    });
    check(checks, "directions_balanced_cohorts_re_derive", cohortProblems.length === 0,
      cohortProblems.length ? cohortProblems.slice(0, 4).join("; ")
        : "five balanced cohorts of 64 sessions, engine B 32 and 32 on each, every engine re-added");

    check(checks, "directions_checks_and_limits_stated",
      arr(directions.checks).length > 0 &&
      arr(directions.checks).every(function (entry) { return obj(entry).pass === true; }) &&
      arr(directions.limits).length > 0 && arr(directions.not_claimed).length > 0 &&
      Object.keys(obj(directions.definitions)).length > 0,
      arr(directions.checks).length + " checks in the record, " + arr(directions.limits).length + " limits, " +
      arr(directions.not_claimed).length + " not claimed");

    // --- The readings the three sections draw on, derived once here -------------------------------------------------
    checks.forEach(function (entry) {
      if (!entry.pass) problems.push(entry.id + (entry.detail ? " \u2014 " + entry.detail : ""));
    });
    model.astra = astra;
    model.directions = directions;
    model.astraView = {
      frame: frame, cells: cells, definitions: obj(astra.metric_definitions), headline: HEADLINE,
      builtOn: text(astra.built_on), authority: text(astra.authority)
    };
    model.directionsView = {
      boundary: boundary, rebuild: rebuild, endpoints: endpoints, offsets: offsets, abbrev: abbrev,
      nominalHours: nominalHours, horizon: horizon, measured: measured, byWeekday: byWeekday,
      horizonClasses: horizonClasses, weekdayClass: weekdayClass, availability: availability,
      asymmetry: text(horizon.the_asymmetry), inverse: inverse, pairCounts: pairCounts, tables: tables,
      splits: splits, bandTables: bandTables, baselines: baselines, coverage: coverage, cohorts: cohorts,
      modelC: obj(bandTables.model_C), definitions: obj(directions.definitions),
      builtOn: text(directions.built_on), authority: text(directions.authority)
    };
    model.limits = {
      astra: arr(astra.limits), astraNotClaimed: arr(astra.not_claimed),
      directions: arr(directions.limits), directionsNotClaimed: arr(directions.not_claimed)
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

  // --- Drawing, the same primitives the page and the four-artefact review use ----------------------------------------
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
  function signedWords(value) { return isNumber(value) ? (value > 0 ? "+" : "") + String(value) : "\u2014"; }
  function ppWords(value) { return isNumber(value) ? (value > 0 ? "+" : "") + value.toFixed(2) + " pp" : "\u2014"; }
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

  // --- Section 15: Astra execution 8310, the first reading beside the live-rule revision ---------------------------
  var lastHosts = null;
  var lastModel = null;
  function refresh() { if (lastHosts && lastModel) paint(lastHosts, lastModel); }

  function readingRow(cell, readingId) {
    var b = obj(obj(cell)[readingId]);
    return [text(obj(cell).label), labelOf(READINGS, readingId), countWords(b.orders), countWords(b.filled),
      countWords(b.positive), countWords(b.negative), countWords(b.breakeven), countWords(b.open),
      pctWords(b.managed_trade_win_rate_pct), dash(b.realised_reward_to_risk, 4), rWords(b.net_realised_r),
      dash(b.max_drawdown_r, 4)];
  }
  function changeRow(cell) {
    var d = obj(obj(cell).delta_v2_minus_v1);
    return [text(obj(cell).label), "Change, revised minus first", signedWords(d.orders), signedWords(d.filled),
      signedWords(d.positive), signedWords(d.negative), signedWords(d.breakeven), signedWords(d.open),
      ppWords(d.managed_trade_win_rate_pct), dash(d.realised_reward_to_risk, 4), rWords(d.net_realised_r),
      dash(d.max_drawdown_r, 4)];
  }

  var V2_HEAD = ["Condition", "Reading", "Orders", "Filled trades", "Positive R outcomes", "Negative R outcomes",
    "Exactly zero R", "Still open at the end", "Win rate", "Realised reward-to-risk", "Net R", "Drawdown (R)"];
  var V2_LANE_HEAD = ["Condition", "Market", "Reading", "Orders", "Filled trades", "Positive R outcomes",
    "Negative R outcomes", "Win rate", "Realised reward-to-risk", "Net R", "Drawdown (R)"];

  function paintV2(host, model) {
    var v = model.astraView;
    var cells = v.cells;
    cards(host, cells.map(function (cell) {
      var c = obj(cell);
      var after = obj(c.v2);
      var before = obj(c.v1);
      return {
        label: text(c.label),
        value: rWords(after.net_realised_r) + " R",
        tone: after.net_realised_r < 0 ? "negative" : "positive",
        note: "The live-rule revision, " + countWords(after.orders) + " orders and " + countWords(after.filled) +
          " filled trades. The first reading was " + rWords(before.net_realised_r) + " R on " + countWords(before.orders) +
          " orders and " + countWords(before.filled) + " filled trades."
      };
    }));

    heading(host, "The four conditions, the first reading beside the live-rule revision");
    note(host, "Astra execution 8310 on its " + countWords(v.frame.sessions) + " mornings, " + text(v.frame.first) +
      " to " + text(v.frame.last) + ", on the four USD-quoted markets. " + sentence(v.frame.note) + " The first reading " +
      "(v1) stands as published and is kept here as history: it is not revised, not withdrawn and not replaced. The " +
      "revision (v2) is the same mornings read under the live rules; it is not an improvement claim, a live result or " +
      "an edge. Every figure is re-added from the record's own counts before it is drawn.");
    table(host, V2_HEAD, cells.reduce(function (rows, cell) {
      rows.push(readingRow(cell, "v1"));
      rows.push(readingRow(cell, "v2"));
      rows.push(changeRow(cell));
      return rows;
    }, []));

    var defs = v.definitions;
    note(host, "In the record's own words: orders are \u201c" + sentence(defs.orders) + "\u201d; filled trades are \u201c" +
      sentence(defs.filled) + "\u201d; a positive R outcome is \u201c" + sentence(defs.positive) + "\u201d and a negative one " +
      "\u201c" + sentence(defs.negative) + "\u201d; exactly zero R is \u201c" + sentence(defs.breakeven) +
      "\u201d and still open at the end \u201c" + sentence(defs.open) + "\u201d. The win rate is \u201c" +
      sentence(defs.managed_trade_win_rate_pct) + "\u201d, the realised reward-to-risk is \u201c" +
      sentence(defs.realised_reward_to_risk) + "\u201d, the net R is \u201c" + sentence(defs.net_realised_r) +
      "\u201d and the drawdown is \u201c" + sentence(defs.max_drawdown_r) + "\u201d.");

    heading(host, "By market \u00b7 the same four conditions on both readings");
    note(host, "Each market is that lane's own orders, fills and R, from the record's per-instrument block; the pooled " +
      "rows above are the four markets added. A market's drawdown is the fall of its own cumulative R curve and the four " +
      "are never added together: the pooled drawdown is the pooled curve's own peak-to-trough fall.");
    var laneRows = [];
    cells.forEach(function (cell) {
      var c = obj(cell);
      LANES.forEach(function (lane) {
        READINGS.forEach(function (reading) {
          var b = obj(obj(obj(obj(model.astra.per_instrument)[text(c.key)])[reading.id])[lane.id]);
          laneRows.push([text(c.label), lane.label, reading.label, countWords(b.orders), countWords(b.filled),
            countWords(b.positive), countWords(b.negative), pctWords(b.managed_trade_win_rate_pct),
            dash(b.realised_reward_to_risk, 4), rWords(b.net_realised_r), dash(b.max_drawdown_r, 4)]);
        });
      });
    });
    table(host, V2_LANE_HEAD, laneRows);

    heading(host, "Where each order ended");
    var exitRows = [];
    cells.forEach(function (cell) {
      var c = obj(cell);
      READINGS.forEach(function (reading) {
        var b = obj(c[reading.id]);
        exitRows.push([text(c.label), reading.label, countWords(b.targets), countWords(b.initial_stops),
          countWords(b.breakeven_stops), countWords(b.trail_stops), countWords(b.call_turned_exits),
          countWords(b.unfilled), countWords(b.resolved)]);
      });
    });
    table(host, ["Condition", "Reading", "Targets reached", "First stop", "Breakeven-floor stop", "Trailed stop",
      "Closed when the call turned", "Unfilled orders", "Resolved trades"], exitRows);
    var headline = obj(cells.filter(function (cell) { return text(obj(cell).key) === "full_5r_approved"; })[0]);
    var headlineFirst = obj(headline.v1);
    note(host, "On every row the resolved trades and the call-turned exits add to the filled trades, and the target and " +
      "the three stop kinds add to the resolved trades. An unfilled order never became a trade: on the Full 5R " +
      "model-approved condition " + countWords(headlineFirst.unfilled) + " orders went unfilled on the first reading (" +
      countWords(headlineFirst.unfilled_cancelled_target_first) + " cancelled because the target was touched before the " +
      "fill and " + countWords(headlineFirst.unfilled_withdrawn) + " withdrawn before the session ended).");

    heading(host, "The first reading, preserved as history");
    var preserved = CELL_KEYS.map(function (key) {
      var cell = obj(cells.filter(function (entry) { return text(obj(entry).key) === key; })[0]);
      return text(cell.label) + " " + rWords(obj(cell.v1).net_realised_r) + " R";
    }).join("; ");
    note(host, "The first reading stands as published and is quoted here from the record, beside its revision and not " +
      "instead of it: " + preserved + ". Every one of those figures is a historical result on the same " +
      countWords(v.frame.sessions) + " mornings; none of it is withdrawn, and none of the revised figures replaces it " +
      "silently.");
    arr(obj(model.limits).astra).filter(function (line) {
      return /turned/i.test(text(line));
    }).forEach(function (line) {
      note(host, "One exit is examined apart, in the record's own words: \u201c" + sentence(line) + "\u201d");
    });
    note(host, "The record's standing, quoted: \u201c" + sentence(v.authority) + "\u201d Built " + sentence(v.builtOn));
  }

  // --- Section 16: the direction tables on the live rules ----------------------------------------------------------
  function paintSession(host, d) {
    heading(host, "The 05:00 London session, rebuilt from the calendar rule");
    note(host, "Every session of the sealed window runs 05:00 Europe/London to 05:00 Europe/London on the next local " +
      "date, the live trader's own session. For every session the cutoff is rebuilt from the calendar rule with no " +
      "stored offset read, compared with the three records that store it, and round-tripped back to 05:00 local.");
    table(host, ["Check", "Sessions matched", "Of"], [
      ["The rebuilt cutoff equals the window record, the phase 22 sessions and the session ledger",
        countWords(d.rebuild.matched_all_three_sources), countWords(d.boundary.sessions)],
      ["Round trip back to 05:00 local", countWords(d.rebuild.round_trip_local_05_00), countWords(d.boundary.sessions)],
      ["The three records agree on the session endpoint", countWords(d.endpoints.window_p22_ledger),
        countWords(d.boundary.sessions)],
      ["The stored abbreviation agrees with the recomputed offset (GMT " + countWords(d.abbrev.GMT) + ", BST " +
        countWords(d.abbrev.BST) + ")", countWords(d.abbrev.GMT + d.abbrev.BST), countWords(d.boundary.sessions)],
      ["Cutoff at 0 minutes, GMT, 05:00Z", countWords(d.offsets["0_gmt"]), countWords(d.boundary.sessions)],
      ["Cutoff at +60 minutes, BST, 04:00Z", countWords(d.offsets["60_bst"]), countWords(d.boundary.sessions)]
    ]);
    heading(host, "The four UK clock changes inside the window");
    table(host, ["Change", "At (UTC)", "Last session before", "Its cutoff", "First session after", "Its cutoff"],
      arr(d.boundary.clock_changes).map(function (change) {
        var c = obj(change);
        var before = obj(c.last_session_before);
        var after = obj(c.first_session_after);
        return [text(c.kind).replace("->", "\u2192"), text(c.at_utc), text(before.date), text(before.cutoff_at_utc),
          text(after.date), text(after.cutoff_at_utc)];
      }));
    note(host, "No session crosses a clock change: all four fall at 01:00 UTC on a Sunday, outside every weekday " +
      "session, so no session's measured window is 23 or 25 hours long. The stored nominal window is 24 hours on " +
      countWords(d.nominalHours["24"]) + " sessions, and that nominal window is not the outcome horizon, which is " +
      "measured from the record below.");
  }

  function paintHorizon(host, d) {
    heading(host, "How long each outcome actually runs");
    table(host, ["Measured hours", "Sessions"], Object.keys(d.measured).map(function (key) {
      return [key, d.measured[key]];
    }).concat([["No record, midweek sessions", d.horizon.sessions_without_ice_record]]));
    note(host, "The horizon is the benchmark record's own interval: the move from the session's 05:00 London cutoff " +
      "close to the next eligible 05:00 London boundary close. Monday to Thursday carry the 24-hour session and " +
      "Friday carries the weekend. The classes below put every session in exactly one, so the horizon split further " +
      "down is a partition of the same sessions and not a second denominator.");
    table(host, ["Session class", "Sessions"], CLASSES.map(function (item) {
      return [item.label, countWords(d.horizonClasses[item.id])];
    }));
    var stretched = arr(d.horizon.extended_midweek_sessions).map(function (entry) {
      var e = obj(entry);
      return text(e.date) + " (" + text(e.horizon_hours) + " h)";
    });
    var fridayHours = obj(d.byWeekday["5"]);
    var fridayMeasured = sum(Object.keys(fridayHours).map(function (key) { return fridayHours[key]; }));
    note(host, "By weekday the pattern is exact: " + countWords(d.weekdayClass.midweek) + " Monday to Thursday sessions " +
      "and " + countWords(d.weekdayClass.friday) + " Fridays. The " +
      countWords(d.horizonClasses.midweek_holiday_extended) + " holiday-stretched midweek sessions are " +
      stretched.join(", ") + "; every Friday record is 71 to 73 hours long. The Friday class holds " +
      countWords(d.weekdayClass.friday) + " sessions and " + countWords(fridayMeasured) + " of them are measured, so " +
      countWords(d.weekdayClass.friday - fridayMeasured) + " Friday sessions have no record; " +
      countWords(d.horizonClasses.unmeasured) + " midweek sessions have none either, which is what the last row of the " +
      "table above counts.");
    heading(host, "What each market could be scored on, by session class");
    table(host, ["Market", "Class", "Sessions", "Outcome present", "Outcome missing"],
      MARKETS.reduce(function (rows, market) {
        var byClass = obj(obj(d.availability[market.id]).by_class);
        CLASSES.forEach(function (item) {
          var c = obj(byClass[item.id]);
          rows.push([market.label, item.label, countWords(c.sessions), countWords(c.present), countWords(c.missing)]);
        });
        return rows;
      }, []));
    note(host, "The record's own words on the asymmetry, quoted: \u201c" + sentence(d.asymmetry) + "\u201d");
  }

  function paintInverse(host, d) {
    heading(host, "EUR/USD against DXY \u00b7 270 of 270 pairs move against each other");
    table(host, ["Quantity", "Sessions"], [
      ["Sessions in the window", 521],
      ["Both DXY and EUR/USD outcomes present", d.pairCounts.both_present],
      ["\u00b7 both outside their flat bands: the scored pairs", d.pairCounts.both_non_flat],
      ["\u00b7\u00b7 inverse, opposite signs", d.pairCounts.inverse],
      ["\u00b7\u00b7 same direction", d.pairCounts.same_direction],
      ["Both present, at least one side inside its flat band", d.pairCounts.either_flat],
      ["One side present only", d.pairCounts.one_present_only],
      ["\u00b7 DXY present, EUR/USD missing: the Fridays", d.pairCounts.dxy_present_eurusd_missing],
      ["\u00b7 EUR/USD present, DXY missing", d.pairCounts.eurusd_present_dxy_missing],
      ["Neither present", d.pairCounts.both_missing]
    ]);
    table(host, ["Calendar year", "Scored pairs", "Inverse", "Same direction", "Median EUR/USD to DXY move ratio"],
      Object.keys(obj(d.inverse.by_calendar_year)).map(function (year) {
        var y = obj(obj(d.inverse.by_calendar_year)[year]);
        return [year, y.scored_pairs, y.inverse, y.same_direction, dash(y.eurusd_to_dxy_ratio_median, 4)];
      }));
    note(host, "The Pearson correlation over the " + countWords(d.pairCounts.both_present) + " both-present pairs is " +
      text(d.inverse.pearson_r_both_present) + ". The record's own reading, quoted: \u201c" +
      sentence(d.inverse.reading) + "\u201d");
  }

  function paintOwnBasis(host, d) {
    heading(host, "The four standalone Layer 1 engines, each on its own published basis");
    table(host, ["Market", "Engine", "Sessions", "Calls", "Hits", "Hit rate", "Native 95 % interval",
      "Mean signed return (bp)", "t", "Hard calls", "Lean calls"],
      LANES.map(function (lane) {
        var row = obj(obj(d.tables.standalone_own_basis)[lane.id]);
        var hard = obj(row.hard_calls_only);
        var lean = obj(row.lean_calls_only);
        var interval = arr(row.native_hit_rate_ci95_pct);
        return [lane.label, text(row.label).replace(/^asset engine /, ""), countWords(row.sessions_evaluated),
          countWords(row.directional_calls), countWords(row.hits), pctWords(row.hit_rate_pct),
          interval.length === 2 ? interval[0] + " to " + interval[1] + " %" : "\u2014",
          dash(row.mean_signed_return_bp, 2), dash(row.t_stat_signed, 2),
          countWords(hard.calls) + " @ " + countWords(hard.hit_rate_pct) + " %",
          countWords(lean.calls) + " @ " + countWords(lean.hit_rate_pct) + " %"];
      }));
    note(host, "Each engine is read on its own sealed tape and its own horizon convention, and the interval is the one " +
      "the source already publishes: no interval is recomputed here and no engine is ranked against another.");

    FRAMES.forEach(function (frame) {
      var key = frame.id === "window_521" ? "usd_own_basis_window_521" : "usd_own_basis_astra_union_88";
      heading(host, "The four USD models on their own basis \u00b7 " + frame.label);
      table(host, ["Model"].concat(MARKETS.map(function (market) { return market.label; })),
        MODEL_LETTERS.map(function (letter) {
          return [modelLabel(letter)].concat(MARKETS.map(function (market) {
            return cellWords(ownCell(d.tables[key], letter, market.id));
          }));
        }));
      var callsList = MODEL_LETTERS.map(function (letter) {
        return letter + " " + countWords(ownCell(d.tables[key], letter, "DXY").calls);
      }).join(", ");
      note(host, "Each cell is hit/scored accuracy with the Wilson 95 % lower bound in brackets. On this frame each " +
        "model's own call count is " + callsList + ", the same count on every market it speaks about: the models do not " +
        "share a denominator here, which is what the common basis below is for. No lower bound clears 50 % on any cell.");
    });
  }

  function paintCommonBasis(host, d) {
    heading(host, "One denominator per market \u00b7 the common basis");
    note(host, "The common basis is the only like-for-like denominator in the record: for each market every source is " +
      "scored on the same sessions, the ones the benchmark prices and where the move clears its flat band. A cell is " +
      "hit/scored accuracy with the Wilson 95 % lower bound in brackets; a dash is a cell with no scored session. The " +
      "two frames are carried apart and never pooled: model D has a record on the 88 Astra mornings only.");
    table(host, ["Frame", "Market", "Scored sessions", "Standalone"].concat(MODEL_LETTERS.map(function (letter) {
      return modelLabel(letter);
    })), FRAMES.reduce(function (rows, frame) {
      var key = frame.id === "window_521" ? "common_basis_window_521" : "common_basis_astra_union_88";
      LANES.forEach(function (lane) {
        var row = obj(obj(d.tables[key])[lane.id]);
        var cells = [frame.label, lane.label, countWords(row.sessions_scored), cellWords(row.standalone)];
        MODEL_LETTERS.forEach(function (letter) { cells.push(cellWords(sourceCell(d.tables[key], lane.id, letter))); });
        rows.push(cells);
      });
      return rows;
    }, []));

    heading(host, "Monday to Thursday against the weekend hold");
    note(host, "The same common basis split by the weekday class the outcome belongs to: Monday to Thursday on one " +
      "side and Friday on the other. A Friday outcome holds the weekend, so it is a 71 to 73 hour move and not a 24 " +
      "hour one, and the two sides are not the same measurement.");
    table(host, ["Frame", "Market", "Class", "Scored sessions", "Standalone"].concat(MODEL_LETTERS.map(function (letter) {
      return modelLabel(letter);
    })), FRAMES.reduce(function (rows, frame) {
      LANES.forEach(function (lane) {
        ["midweek", "friday"].forEach(function (side) {
          var block = obj(obj(obj(d.splits[frame.id])[lane.id])[side]);
          var cells = [frame.label, lane.label, side === "midweek" ? "Monday to Thursday" : "Friday",
            countWords(block.sessions_scored), cellWords(block.standalone)];
          MODEL_LETTERS.forEach(function (letter) { cells.push(cellWords(obj(obj(block.models)[letter]))); });
          rows.push(cells);
        });
      });
      return rows;
    }, []));
    note(host, "An empty Friday column is the record's own finding and not a zero: EUR/USD carries no Friday outcome, " +
      "so its Friday cells print a dash and every EUR/USD direction figure rests on Monday to Thursday sessions only. " +
      "Monday to Thursday plus Friday adds back to the common basis on every market and every source.");

    heading(host, "Accuracy by each model's own confidence band");
    note(host, "No band is harmonised across models and none is invented: " + sentence(d.bandTables.rule) + " On the " +
      "DXY own basis the bands read as below, and the standalone engine's own conviction buckets on its own market " +
      "follow them; the other markets and the 88-morning frame carry the same tables in the artefact.");
    var bandRows = [];
    ["A", "B", "D"].forEach(function (letter) {
      var bands = obj(obj(obj(obj(d.bandTables.window_521)[letter]).markets).DXY);
      Object.keys(bands).forEach(function (band) {
        var b = obj(bands[band]);
        bandRows.push([modelLabel(letter), band, countWords(b.calls), countWords(b.scored), pctWords(b.accuracy_pct)]);
      });
    });
    var standaloneBands = obj(obj(obj(d.bandTables.window_521).standalone).markets);
    Object.keys(obj(standaloneBands.EURUSD)).forEach(function (band) {
      var b = obj(obj(standaloneBands.EURUSD)[band]);
      bandRows.push(["Standalone on EUR/USD", band, countWords(b.calls), countWords(b.scored), pctWords(b.accuracy_pct)]);
    });
    table(host, ["Model", "Band", "Calls", "Scored", "Accuracy"], bandRows);
    var scales = ["A", "B", "D"].map(function (letter) {
      return modelLabel(letter) + " reads \u201c" + sentence(obj(obj(d.bandTables.window_521)[letter]).band_scale) + "\u201d";
    }).join("; ");
    note(host, "The scales, in the record's own words: " + scales + "; the standalone engine reads \u201c" +
      sentence(obj(obj(d.bandTables.window_521).standalone).band_scale) + "\u201d. Model C's band is recorded as \u201c" +
      sentence(d.modelC.note) + "\u201d No band cell is claimed to be predictive at this size.");
  }

  function baselineOwnWords(key, own) {
    if (key === "USD") return cellWords(own);
    return countWords(own.hits) + "/" + countWords(own.directional_calls) + " " + pctWords(own.hit_rate_pct) +
      " (native 95 % interval " + arr(own.native_hit_rate_ci95_pct).join(" to ") + " %)";
  }
  function baselineCells(d, table, key) {
    var cells = obj(obj(obj(d.baselines[table])[key]).cells);
    var keys = Object.keys(cells);
    return keys.map(function (marketId) {
      return (keys.length > 1 ? marketLabel(marketId) + " " : "") + cellWords(cells[marketId]);
    }).join("; ");
  }
  function paintBaselines(host, d) {
    heading(host, "The five live Layer 1 directional baselines in one table");
    note(host, "The five live Layer 1 agents are the USD model A and the four asset engines, each read on the market it " +
      "speaks about: its own published basis in one column, and the common basis of that market in the next two, on " +
      "the 521-session window and on the 88-morning Astra frame. No baseline clears 50 % on its interval on either " +
      "frame.");
    table(host, ["Baseline", "Speaks about", "Own basis, 521 sessions", "Common basis, 521 sessions",
      "Common basis, 88-morning frame"], BASELINES.map(function (key) {
      var block = obj(obj(d.baselines.common_basis_window_521)[key]);
      var speaks = text(block.speaks_about);
      return [text(block.label), speaks === "USD" ? "the dollar, DXY" : marketLabel(speaks),
        baselineOwnWords(key, obj(obj(d.baselines.own_basis_window_521)[key])),
        baselineCells(d, "common_basis_window_521", key),
        baselineCells(d, "common_basis_astra_union_88", key)];
    }));
    note(host, "The record's own note on this table, quoted: \u201c" + sentence(d.baselines.note) + "\u201d");
  }

  function paintCoverage(host, d) {
    heading(host, "Who called, and how often");
    table(host, ["Engine", "Sessions evaluated", "Blocked", "Abstained", "Calls", "Coverage"],
      MODEL_LETTERS.map(function (letter) {
        var c = obj(obj(d.coverage.window_521.usd_models)[letter]);
        return [modelLabel(letter), countWords(c.evaluated), countWords(c.blocked), countWords(c.abstentions),
          countWords(c.calls), pctWords(c.coverage_pct)];
      }).concat(Object.keys(obj(d.coverage.window_521.standalone_asset_engines)).map(function (marketId) {
        var c = obj(obj(d.coverage.window_521.standalone_asset_engines)[marketId]);
        return ["Standalone " + marketLabel(marketId) + ", engine " + text(c.engine), countWords(c.sessions),
          "\u2014", "\u2014", countWords(c.calls) + " (" + countWords(c.hard_calls) + " hard)",
          pctWords(c.coverage_pct)];
      })));
    var dRow = obj(obj(d.coverage.window_521.usd_models).D);
    note(host, "Coverage is the calls over the sessions evaluated, and it is not accuracy. Model D has a record on its " +
      countWords(dRow.evaluated) + " mornings only, so it called on " + countWords(dRow.calls) + " of those " +
      countWords(dRow.evaluated) + " and its coverage of the 521-session window is " + pctWords(dRow.coverage_pct) + ".");
    heading(host, "Exact correct and incorrect counts");
    var correctRows = MODEL_LETTERS.map(function (letter) {
      var byMarket = obj(obj(obj(d.coverage.window_521.usd_models)[letter]).by_market);
      return [modelLabel(letter)].concat(MARKETS.map(function (market) {
        var b = obj(byMarket[market.id]);
        return countWords(b.correct) + "/" + countWords(b.incorrect) + " (" + countWords(b.scored) + ")";
      }));
    }).concat(LANES.map(function (lane) {
      var c = obj(obj(d.coverage.window_521.standalone_asset_engines)[lane.id]);
      return ["Standalone " + lane.label].concat(MARKETS.map(function (market) {
        if (market.id !== lane.id) return "\u2014";
        return countWords(c.correct) + "/" + countWords(c.incorrect) + " (" + countWords(c.scored) + ")";
      }));
    }));
    table(host, ["Engine"].concat(MARKETS.map(function (market) { return market.label; })), correctRows);
    note(host, "Each cell is correct/incorrect with the scored count in brackets; a flat move or a missing outcome is " +
      "counted and never scored. Every engine's calls equal the sessions evaluated less those blocked and those it " +
      "abstained on, and every market tally adds up to its calls.");
  }

  function paintCohorts(host, d) {
    heading(host, "The five balanced cohorts \u00b7 32 correct and 32 incorrect sessions each");
    note(host, "Each cohort is the 32 sessions engine B read correctly plus the 32 it read incorrectly on that market, " +
      "so engine B is 32 of 64 by construction and its 50 % is a construction, not a result. The cohorts are " +
      "matched-session comparisons and not an accuracy estimate for engine B.");
    table(host, ["Market", "Sessions", "A", "B", "C", "D", "Standalone"], MARKETS.map(function (market) {
      var co = obj(obj(d.cohorts.cohorts)[market.id]);
      var engines = obj(co.engines);
      var row = [market.label, countWords(co.sessions)];
      MODEL_LETTERS.forEach(function (letter) {
        var e = obj(engines[letter]);
        row.push(countWords(e.correct) + "/" + countWords(e.scored) + " " + pctWords(e.accuracy_pct));
      });
      var sa = obj(co.standalone_asset_engine);
      row.push(Object.keys(sa).length
        ? countWords(sa.correct) + "/" + countWords(sa.scored) + " " + pctWords(sa.accuracy_pct) : "\u2014");
      return row;
    }));
    note(host, "The record's own note on the cohorts, quoted: \u201c" + sentence(d.cohorts.note) + "\u201d");
  }

  function paintDirection(host, model) {
    var d = model.directionsView;
    note(host, "Phase 3 of the five-phase Layer 1 USD comparison: the standalone Layer 1 engines and the four USD models " +
      "A to D on their directional calls alone, under the live session rule. No execution, re-entry, stop or lane " +
      "enters this record, and nothing here is an edge: the window is published and exposed, and no lower bound " +
      "clears 50 % on the common basis in either frame. The record's own authority, quoted: \u201c" +
      sentence(d.authority) + "\u201d Built " + sentence(d.builtOn));
    paintSession(host, d);
    paintHorizon(host, d);
    paintInverse(host, d);
    paintOwnBasis(host, d);
    paintCommonBasis(host, d);
    paintBaselines(host, d);
    paintCoverage(host, d);
    paintCohorts(host, d);
  }

  // --- Section 17: what the two further artefacts are, what was re-derived, and what they refuse to claim ----------
  var READING = [
    { key: "astra", supplies: "Astra execution 8310's four conditions, the first reading and the live-rule revision, " +
      "pooled and per market, with the exits and the change between them" },
    { key: "directions", supplies: "the 05:00 London session and its clock changes, the horizon split, the EUR/USD to " +
      "DXY pair, the own-basis and common-basis direction tables, the native bands, the five baselines, call coverage " +
      "and the balanced cohorts" }
  ];

  function paintStatus(host, model) {
    var limits = obj(model.limits);
    heading(host, "The two further artefacts this update read");
    table(host, ["Artefact", "What it supplies", "Schema", "Built on", "Path"],
      READING.map(function (item) {
        var doc = obj(model[item.key]);
        return [item.key, item.supplies, text(doc.schema_version), text(doc.built_on), PATHS[item.key]];
      }));
    note(host, "Two committed files under data/usd-layer1-inputs/. Nothing else is read by these three sections: no live " +
      "feed, no broker, no database and no computed placeholder. If either fails to load, no figure is drawn here. No " +
      "price path, no candle and no historical tape is read, drawn or embedded: both files are counts and averages.");

    var details = el("details", null, host, "br-disclosure");
    el("summary", model.checks.length + " reconciliations re-derived in the browser from these two files", details);
    el("p", "Every count printed above is re-added from the artefacts' own cells on load, and these sections refuse to " +
      "draw a figure if any of them fails. All " +
      model.checks.filter(function (entry) { return obj(entry).pass === true; }).length + " pass.", details, "br-note");
    table(details, ["Check", "What it re-derived"], model.checks.map(function (entry) {
      var e = obj(entry);
      return [text(e.id), text(e.detail)];
    }));

    heading(host, "What the records themselves refuse to claim");
    var split = el("div", null, host, "br-split");
    [
      ["The reconciliation \u00b7 limits", limits.astra],
      ["The reconciliation \u00b7 not claimed", limits.astraNotClaimed],
      ["The direction tables \u00b7 limits", limits.directions],
      ["The direction tables \u00b7 not claimed", limits.directionsNotClaimed]
    ].forEach(function (pair) {
      var box = panel(split, pair[0]);
      quoteList(box, arr(pair[1]));
    });

    heading(host, "How to read the two readings");
    note(host, "The first reading is history and the revision is the same trades under the live rules. Neither is a live " +
      "result, an out-of-sample result, a selected model or an approved rule: the 88 Astra mornings are exposed and " +
      "published, both columns come from the sealed simulator under its own conventions, and the change between them is " +
      "not an improvement claim. Where the two readings print side by side, both are shown; neither replaces the other.");
    note(host, "Read this page as arithmetic on published records, not as a result. Nothing here approves a rule, signs " +
      "a PA-1, places a trade or claims an edge.");
  }

  // --- Render, mount, export ---------------------------------------------------------------------------------------
  function hostKey(id) {
    return text(id).replace(/^brLiveRules/, "").replace(/Body$/, "").toLowerCase();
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
    var missing = arr(model.missing).length ? arr(model.missing) : [PATHS.astra, PATHS.directions];
    el("span", " The live-rules package this update reads is not published in this repository: " + missing.join(", ") +
      " " + (missing.length === 1 ? "is" : "are") + " absent, so no figure is drawn in this section. Nothing is " +
      "substituted for it: no zero, no blank row and no placeholder table.", line);
  }

  function paintRejected(host, model) {
    var box = el("div", null, host, "br-panel");
    var line = el("p", null, box, "br-compare-status");
    el("span", "Rejected", line, "br-pill none");
    el("span", " The two artefacts are present but fail this page's own reconciliation, so none of their figures " +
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
      if (typeof host.setAttribute === "function") host.setAttribute("data-br-live-rules-host", key);
      if (!m.published) { paintWaiting(host, m); return; }
      if (!m.ok) { paintRejected(host, m); return; }
      if (key === "v2") paintV2(host, m);
      else if (key === "direction") paintDirection(host, m);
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
    Promise.all([fetchJson(PATHS.astra), fetchJson(PATHS.directions)]).then(function (loaded) {
      var built = build({ astra: obj(loaded[0]), directions: obj(loaded[1]) });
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
      state: "published", checks: arr(m.checks).length, hosts: HOST_IDS.slice(),
      checksRun: arr(m.checks).map(function (entry) { return text(obj(entry).id); })
    };
  }

  var api = {
    PATHS: PATHS, SCHEMA: SCHEMA, HOST_IDS: HOST_IDS, CELL_KEYS: CELL_KEYS, READINGS: READINGS,
    HEADLINE: HEADLINE, MARKETS: MARKETS, LANES: LANES, MODELS: MODELS, MODEL_LETTERS: MODEL_LETTERS,
    BASELINES: BASELINES, FRAMES: FRAMES, CLASSES: CLASSES,
    build: build, validate: validate, render: render, mount: mount, summaryOf: summaryOf, hostKey: hostKey
  };
  root.BacktestResultsLiveRules = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  autoMount();
})(typeof window !== "undefined" ? window : this);
