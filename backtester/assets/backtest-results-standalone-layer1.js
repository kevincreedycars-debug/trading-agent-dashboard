/* Standalone Layer 1 baseline for the Backtest Results page (section 09).
 *
 * Section 09 prints four standalone Layer 1 models and nothing else: the EUR, Gold, Nasdaq and Bitcoin Layer 1 agents,
 * each on its own market, each with no USD input and no cross-market vote. It reads three committed artefacts under
 * data/standalone-layer1-inputs/ and no other file:
 *   - standalone-l1-results-v1.json     the models, the frames, the published directional counts, each model's native
 *                                       conviction bands and the per-morning rows they were counted from;
 *   - standalone-l1-l2l-v1.json         the Full L2L 5R and Half L2L 3R blocks per model, venue and trade gate, with the
 *                                       artefact's own per-trade rows;
 *   - standalone-l1-vs-usd-l1-v1.json   the same-date comparison against the USD-only directional model the package
 *                                       declares, with the maximum-opportunity and native trade-approval gates apart.
 *
 * Nothing here is a USD, Astra or four-engine figure: the module never reads data/usd-layer1-inputs/*, the page's own
 * script neither reads nor draws this section, and the USD-only arm appears only inside the comparison artefact, as
 * that artefact's own counts for an arm it names. Nothing here runs a simulation, reads a price, computes a score or
 * invents a band. Every published count is re-derived from the artefact's own rows before it is drawn, and a package
 * that fails any check is reported in full and draws nothing. With no package the section reads Awaiting, in words,
 * and prints no figure, no zero and no placeholder table.
 *
 * A package whose ladder artefact carries a `review_status` is drawn with that statement quoted above its first
 * table: Published here means the three artefacts are present and every reconciliation check passed on load, never
 * that a result is validated or final. A pending audit stays visibly pending on the page.
 */
(function (root) {
  "use strict";

  var PATHS = {
    results: "data/standalone-layer1-inputs/standalone-l1-results-v1.json",
    l2l: "data/standalone-layer1-inputs/standalone-l1-l2l-v1.json",
    sameDate: "data/standalone-layer1-inputs/standalone-l1-vs-usd-l1-v1.json"
  };

  var SCHEMA = {
    results: "standalone-l1-results-v1",
    l2l: "standalone-l1-l2l-v1",
    sameDate: "standalone-l1-vs-usd-l1-v1"
  };

  // The four models the assignment names, each its own market. The labels are the artefact's `models[].label` where it
  // states one; these are the fallbacks and the filter's own order.
  var MODELS = [
    { id: "eur", label: "EUR Layer 1", market: "EURUSD" },
    { id: "gold", label: "Gold Layer 1", market: "XAUUSD" },
    { id: "nq", label: "Nasdaq Layer 1", market: "NAS100" },
    { id: "btc", label: "Bitcoin Layer 1", market: "BTCUSD" }
  ];
  var MODEL_IDS = MODELS.map(function (model) { return model.id; });

  var FRAMES = [
    { id: "full", label: "Full window" },
    { id: "matched_four", label: "Identical dates, four models" }
  ];

  var RULES = [
    { id: "documented_reclaim_5r", label: "Full L2L 5R" },
    { id: "documented_reclaim_3r", label: "Half L2L 3R" }
  ];

  var GATES = [
    { id: "direction_matched", label: "Maximum opportunity \u00b7 direction-matched" },
    { id: "trade_approved_and_direction_matched", label: "Native trade approval" }
  ];

  var MARKETS = [
    { id: "EURUSD", label: "EUR/USD" },
    { id: "XAUUSD", label: "Gold (XAU/USD)" },
    { id: "NAS100", label: "Nasdaq (NAS100)" },
    { id: "BTCUSD", label: "BTC/USD" }
  ];

  var OUTCOMES = [
    { id: "all", label: "Every filled trade" },
    { id: "target", label: "Winning (target)" },
    { id: "stop", label: "Losing (stop)" },
    { id: "open", label: "Open" },
    { id: "no_fill", label: "Unfilled (no fill)" }
  ];

  var MODEL_COLOURS = { eur: "#1f6f8b", gold: "#a8791f", nq: "#6b4fa1", btc: "#c2410c" };
  var PRIVATE_PREVIEW_PAGE = "backtester/private/replay-preview.html";
  var PAGE_ROWS = 24;

  // --- Small helpers, the same ones the page and section 08 use ------------------------------------------------
  function obj(value) { return value && typeof value === "object" && Object.prototype.toString.call(value) !== "[object Array]" ? value : {}; }
  function arr(value) { return Object.prototype.toString.call(value) === "[object Array]" ? value : []; }
  function text(value) { return value === undefined || value === null ? "" : String(value); }
  function isNumber(value) { return typeof value === "number" && isFinite(value); }
  function round(value, digits) {
    if (!isNumber(value)) return null;
    var f = Math.pow(10, digits);
    return Math.round(value * f) / f;
  }
  /** The Wilson score 95 % lower bound the artefacts publish as `wilson_lower_95_pct`, as section 08 computes it. */
  function wilsonLower(hit, n) {
    if (!isNumber(n) || n <= 0) return null;
    var z = 1.959963985;
    var p = hit / n;
    var denom = 1 + (z * z) / n;
    var centre = p + (z * z) / (2 * n);
    var margin = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
    return round(Math.max(0, (centre - margin) / denom) * 100, 2);
  }
  function closeTo(a, b, tol) {
    var left = a === undefined ? null : a;
    var right = b === undefined ? null : b;
    if (left === null || right === null) return left === right;
    if (!isNumber(left) || !isNumber(right)) return left === right;
    return Math.abs(left - right) <= (tol === undefined ? 0.02 : tol);
  }
  function labelOf(list, id) {
    var hit = list.filter(function (item) { return item.id === id; })[0];
    return hit ? hit.label : id;
  }
  function marketLabel(key) { return labelOf(MARKETS, key); }

  /**
   * The side of the model's own market a call takes, as the model declares it. Never assumed: BULLISH is long EUR/USD
   * for the EUR Layer 1 agent, and the artefact states that in `models[].side_of`.
   */
  function sideOf(modelSpec, direction) {
    var side = text(obj(obj(modelSpec).side_of)[direction]);
    return side === "long" || side === "short" ? side : null;
  }

  /**
   * The outcome one per-session cell should carry, re-derived from the published move, the model's own side and the
   * market's frozen flat band. Returns null when the row cannot be re-derived at all, which is a failed check rather
   * than an outcome.
   */
  function outcomeOf(row, modelSpec, bands) {
    var direction = text(row.direction);
    if (direction !== "BULLISH" && direction !== "BEARISH") return "no_call";
    var side = sideOf(modelSpec, direction);
    if (!side) return null;
    if (!isNumber(row.move_pct)) return "no_outcome";
    var band = obj(bands)[text(row.market)];
    if (!isNumber(band)) return null;
    var diff = side === "long" ? row.move_pct : -row.move_pct;
    if (diff > band) return "hit";
    if (diff < -band) return "miss";
    return "flat";
  }

  // --- The count relations every published count object must satisfy ------------------------------------------
  var COUNT_IDS = ["mornings_in_frame", "records", "calls", "hit", "miss", "flat", "no_outcome", "no_call", "scored"];

  /**
   * The closure of one published count object: the denominators add up, the accuracy is hit over scored and the Wilson
   * bound is the score interval of the same two numbers. Pushes one line per broken relation into `bad`.
   */
  function closed(counts, where, bad) {
    var c = obj(counts);
    var missing = COUNT_IDS.filter(function (id) { return !isNumber(c[id]); });
    if (missing.length) { bad.push(where + ": missing " + missing.join(", ")); return; }
    if (c.calls + c.no_call !== c.records) bad.push(where + ": calls " + c.calls + " + no_call " + c.no_call + " != records " + c.records);
    if (c.calls !== c.hit + c.miss + c.flat + c.no_outcome) bad.push(where + ": calls " + c.calls + " != hit + miss + flat + no_outcome " + (c.hit + c.miss + c.flat + c.no_outcome));
    if (c.scored !== c.hit + c.miss) bad.push(where + ": scored " + c.scored + " != hit + miss " + (c.hit + c.miss));
    var accuracy = c.scored > 0 ? round((c.hit / c.scored) * 100, 2) : null;
    if (!closeTo(c.accuracy_pct, accuracy)) bad.push(where + ": accuracy_pct " + c.accuracy_pct + " != " + accuracy);
    var wilson = wilsonLower(c.hit, c.scored);
    if (!closeTo(c.wilson_lower_95_pct, wilson)) bad.push(where + ": wilson_lower_95_pct " + c.wilson_lower_95_pct + " != " + wilson);
  }

  function emptyTally(rows) {
    return { mornings_in_frame: rows.length, records: rows.length, calls: 0, bullish: 0, bearish: 0, hit: 0, miss: 0,
      flat: 0, no_outcome: 0, no_call: 0, scored: 0, trade_approved: 0 };
  }

  function finishTally(tally) {
    tally.scored = tally.hit + tally.miss;
    tally.accuracy_pct = tally.scored > 0 ? round((tally.hit / tally.scored) * 100, 2) : null;
    tally.wilson_lower_95_pct = wilsonLower(tally.hit, tally.scored);
    return tally;
  }

  function addOutcome(tally, outcome) {
    if (outcome === "hit") tally.hit += 1;
    else if (outcome === "miss") tally.miss += 1;
    else if (outcome === "flat") tally.flat += 1;
    else tally.no_outcome += 1;
  }

  /**
   * Recounts one model's per-morning rows into the published count shape: the calls, their outcomes as the row states
   * them, the mornings with no call, and the mornings with native trade approval. `mismatched` counts the rows whose
   * stated outcome is not the one the published move, side and flat band re-derive.
   */
  function tallyRows(rows, modelSpec, bands) {
    var tally = emptyTally(rows);
    var mismatched = 0;
    arr(rows).forEach(function (row) {
      var direction = text(obj(row).direction);
      var expected = outcomeOf(obj(row), modelSpec, bands);
      if (expected === null || expected === "no_call" || text(row.outcome) !== expected) {
        if (direction === "BULLISH" || direction === "BEARISH") mismatched += 1;
      }
      if (direction === "BULLISH" || direction === "BEARISH") {
        tally.calls += 1;
        if (direction === "BULLISH") tally.bullish += 1; else tally.bearish += 1;
        addOutcome(tally, text(row.outcome));
      } else {
        tally.no_call += 1;
      }
      if (row.trade_approved === true) tally.trade_approved += 1;
    });
    tally.mismatched = mismatched;
    return finishTally(tally);
  }

  /** Recounts the same rows into a model's native conviction bands, keyed by the band's own id. */
  function tallyBands(rows, modelSpec, bands, bandIds) {
    var byBand = {};
    bandIds.forEach(function (id) { byBand[id] = { calls: 0, hit: 0, miss: 0, flat: 0, no_outcome: 0, trade_approved: 0 }; });
    arr(rows).forEach(function (row) {
      var direction = text(obj(row).direction);
      if (direction !== "BULLISH" && direction !== "BEARISH") return;
      var key = text(row.band);
      if (!byBand[key]) return;
      byBand[key].calls += 1;
      addOutcome(byBand[key], text(row.outcome));
      if (row.trade_approved === true) byBand[key].trade_approved += 1;
    });
    bandIds.forEach(function (id) {
      var b = byBand[id];
      b.scored = b.hit + b.miss;
      b.accuracy_pct = b.scored > 0 ? round((b.hit / b.scored) * 100, 2) : null;
      b.wilson_lower_95_pct = wilsonLower(b.hit, b.scored);
    });
    return byBand;
  }

  /**
   * The aggregates section 08 re-derives from an artefact's own per-trade rows: the outcomes, the execution win rate,
   * the net R and the drawdown in R and in per cent of the equity units the rows start at 100.
   */
  function aggregateCurve(rows) {
    var curve = arr(rows);
    var filled = 0, target = 0, stop = 0, open = 0, rNet = 0, peak = 0, maxDrawdownR = 0, maxDrawdownPct = 0, win = 0;
    curve.forEach(function (row) {
      var trade = obj(row);
      var outcome = text(trade.outcome);
      filled += 1;
      if (outcome === "target") { target += 1; win += 1; }
      else if (outcome === "stop") stop += 1;
      else open += 1;
      rNet += isNumber(trade.r_net) ? trade.r_net : 0;
      if (rNet > peak) peak = rNet;
      var drawdownR = peak - rNet;
      if (drawdownR > maxDrawdownR) maxDrawdownR = drawdownR;
      var equity = 100 + rNet;
      var peakEquity = 100 + peak;
      if (peakEquity > 0) {
        var drawdownPct = ((peakEquity - equity) / peakEquity) * 100;
        if (drawdownPct > maxDrawdownPct) maxDrawdownPct = drawdownPct;
      }
    });
    var resolved = target + stop;
    return { filled: filled, target: target, stop: stop, open: open, resolved: resolved,
      win_rate_pct: resolved > 0 ? round((win / resolved) * 100, 2) : null,
      net_r: round(rNet, 4), max_drawdown_r: round(maxDrawdownR, 4), max_drawdown_pct: round(maxDrawdownPct, 2) };
  }

  /** One published count object: a model on a frame, or an arm on a market in the same-date comparison. */
  function countsOf(results, frameId, modelId) {
    return obj(obj(obj(obj(results).directional)[frameId]).by_model)[modelId];
  }

  /** One published L2L block: the ladder, venue, model and trade gate it belongs to. */
  function blockOf(l2l, rule, venue, modelId, gate) {
    var blocks = obj(obj(l2l).blocks);
    var byVenue = obj(blocks[rule]);
    var byModel = obj(byVenue[venue]);
    var byGate = obj(byModel[modelId]);
    return obj(byGate[gate]);
  }

  function note(list, at, derived, published, tol) {
    if (list.length >= 40) return;
    if (!closeTo(derived, published, tol)) {
      list.push({ at: at, derived: derived === undefined ? null : derived, published: published === undefined ? null : published });
    }
  }

  /** Compares a recount of a model's rows with the count object the artefact publishes for the same frame. */
  function compareTally(list, at, published, tally) {
    var p = obj(published);
    ["mornings_in_frame", "records", "calls", "bullish", "bearish", "hit", "miss", "flat", "no_outcome", "no_call",
      "scored", "trade_approved"].forEach(function (key) {
      note(list, at + "/" + key, tally[key], p[key], 0);
    });
    note(list, at + "/accuracy_pct", tally.accuracy_pct, p.accuracy_pct, 0.011);
    note(list, at + "/wilson_lower_95_pct", tally.wilson_lower_95_pct, p.wilson_lower_95_pct, 0.011);
  }

  // --- Validation ----------------------------------------------------------------------------------------------
  /**
   * Every check section 09 runs before it draws a figure. Each one compares what this module counts from the
   * artefacts' own per-morning rows and per-trade rows with the figure the artefacts publish for the same thing. A
   * package that fails any check is reported in full and none of its figures reach the page.
   */
  function validate(results, l2l, sameDate) {
    var checks = [];
    var problems = [];
    function check(id, pass, detail) {
      checks.push({ id: id, pass: pass === true, detail: detail === undefined ? null : detail });
      if (pass !== true) problems.push(id + (detail === undefined || detail === null ? "" : " (" + JSON.stringify(detail) + ")"));
    }

    check("results_schema_version", text(results.schema_version) === SCHEMA.results, text(results.schema_version));
    check("l2l_schema_version", text(l2l.schema_version) === SCHEMA.l2l, text(l2l.schema_version));
    check("same_date_schema_version", text(sameDate.schema_version) === SCHEMA.sameDate, text(sameDate.schema_version));
    check("results_is_research_only", results.research_only === true);
    check("l2l_is_research_only", l2l.research_only === true);
    check("same_date_is_research_only", sameDate.research_only === true);

    var specs = {};
    arr(results.models).forEach(function (spec) {
      var row = obj(spec);
      if (text(row.id)) specs[text(row.id)] = row;
    });
    var bands = obj(obj(results.outcome_rules).flat_bands_pct);
    var rows = arr(results.per_session);

    var badModels = MODEL_IDS.filter(function (id) {
      var spec = obj(specs[id]);
      return !text(spec.market) || !sideOf(spec, "BULLISH") || !sideOf(spec, "BEARISH") ||
        !Object.keys(obj(spec.conviction)).length;
    });
    check("four_models_published", badModels.length === 0 && arr(results.models).length >= MODEL_IDS.length, badModels);

    var badBands = MODEL_IDS.filter(function (id) { return !isNumber(bands[text(obj(specs[id]).market)]); });
    check("flat_bands_published_for_every_model_market", badBands.length === 0, badBands);

    var cells = 0;
    var cellBad = 0;
    rows.forEach(function (row) {
      cells += 1;
      if (outcomeOf(obj(row), obj(specs[text(obj(row).model)]), bands) !== text(obj(row).outcome)) cellBad += 1;
    });
    check("per_session_outcome_cells_rederive_from_move_and_flat_band", cells > 0 && cellBad === 0,
      { cells: cells, mismatched: cellBad });

    /** One model's own rows: every morning on the full frame, the frame's own dates on any other. */
    function rowsFor(modelId, dates) {
      var keep = null;
      if (dates) {
        keep = {};
        arr(dates).forEach(function (date) { keep[text(date)] = true; });
      }
      return rows.filter(function (row) {
        if (text(obj(row).model) !== modelId) return false;
        return !keep || keep[text(obj(row).date)] === true;
      });
    }

    var fullBad = [];
    MODEL_IDS.forEach(function (id) {
      compareTally(fullBad, "full/" + id, countsOf(results, "full", id), tallyRows(rowsFor(id, null), obj(specs[id]), bands));
    });
    check("per_session_rows_match_published_directional_totals", fullBad.length === 0, fullBad.slice(0, 6));

    var fullClosed = [];
    MODEL_IDS.forEach(function (id) { closed(countsOf(results, "full", id), "full/" + id, fullClosed); });
    check("directional_arithmetic_holds", fullClosed.length === 0, fullClosed.slice(0, 6));

    var matchedClosed = [];
    var matchedDates = arr(obj(obj(results.frames).matched_four).dates);
    MODEL_IDS.forEach(function (id) {
      closed(countsOf(results, "matched_four", id), "matched_four/" + id, matchedClosed);
      compareTally(matchedClosed, "matched_four/" + id, countsOf(results, "matched_four", id),
        tallyRows(rowsFor(id, matchedDates), obj(specs[id]), bands));
    });
    check("matched_frame_arithmetic_holds",
      matchedClosed.length === 0 && matchedDates.length > 0 &&
        matchedDates.length === obj(obj(results.frames).matched_four).sessions &&
        rowsFor("eur", matchedDates).length === matchedDates.length,
      matchedClosed.slice(0, 6));

    // Each model's native conviction bands: every band's calls are recounted from the same per-morning rows.
    var bandBad = [];
    MODEL_IDS.forEach(function (id) {
      var declared = arr(obj(obj(specs[id]).conviction).bands);
      var published = arr(obj(obj(results.conviction)[id]).bands);
      var keys = published.map(function (band) { return text(obj(band).band); });
      var recounted = tallyBands(rowsFor(id, null), obj(specs[id]), bands, keys);
      if (!declared.length) {
        if (published.length) bandBad.push({ at: id + "/bands", derived: 0, published: published.length });
        return;
      }
      published.forEach(function (band) {
        var p = obj(band);
        var r = obj(recounted[text(p.band)]);
        var label = id + "/band " + text(p.band);
        ["calls", "scored", "hit", "miss", "flat", "no_outcome"].forEach(function (key) {
          note(bandBad, label + "/" + key, r[key], p[key], 0);
        });
        note(bandBad, label + "/accuracy_pct", r.accuracy_pct, p.accuracy_pct, 0.011);
        note(bandBad, label + "/wilson_lower_95_pct", r.wilson_lower_95_pct, p.wilson_lower_95_pct, 0.011);
      });
      var sum = keys.reduce(function (acc, key) { return acc + obj(recounted[key]).calls; }, 0);
      note(bandBad, id + "/bands sum to the model's own calls", sum, obj(countsOf(results, "full", id)).calls, 0);
      if (declared.length !== published.length) {
        bandBad.push({ at: id + "/band count", derived: declared.length, published: published.length });
      }
    });
    check("conviction_distribution_recounts", bandBad.length === 0, bandBad.slice(0, 6));

    var bandDeclBad = MODEL_IDS.filter(function (id) {
      var declared = obj(obj(specs[id]).conviction);
      var published = obj(obj(results.conviction)[id]);
      return !text(declared.scale) || typeof declared.calibrated !== "boolean" ||
        !text(published.scale) || typeof published.calibrated !== "boolean";
    });
    check("conviction_scale_declared", bandDeclBad.length === 0, bandDeclBad);

    // The two ladders: every aggregate is re-derived from the artefact's own per-trade rows, and the by-market
    // blocks add up to the pooled block.
    var declaredVenues = arr(l2l.venues).map(function (venue) { return text(obj(venue).id); })
      .filter(function (id) { return !!id; });
    var declaredRules = arr(l2l.rules).map(function (rule) { return text(obj(rule).id); });
    var blockBad = [];
    var sumBad = [];
    var missingBlocks = [];
    RULES.forEach(function (rule) {
      declaredVenues.forEach(function (venue) {
        MODEL_IDS.forEach(function (id) {
          GATES.forEach(function (gate) {
            var path = rule.id + "/" + venue + "/" + id + "/" + gate.id;
            var block = blockOf(l2l, rule.id, venue, id, gate.id);
            var pooled = obj(block.pooled);
            if (!Object.keys(pooled).length) { missingBlocks.push(path); return; }
            var agg = aggregateCurve(pooled.equity_curve);
            ["filled", "target", "stop", "open", "resolved"].forEach(function (key) {
              note(blockBad, path + "/" + key, agg[key], pooled[key], 0);
            });
            note(blockBad, path + "/win_rate_pct", agg.win_rate_pct, pooled.win_rate_pct, 0.011);
            note(blockBad, path + "/net_r", agg.net_r, pooled.net_r, 0.0002);
            note(blockBad, path + "/max_drawdown_r", agg.max_drawdown_r, pooled.max_drawdown_r, 0.0002);
            note(blockBad, path + "/max_drawdown_pct", agg.max_drawdown_pct, pooled.max_drawdown_pct, 0.011);
            var byMarket = obj(block.by_market);
            if (!Object.keys(byMarket).length) { sumBad.push({ at: path + "/by_market", derived: 1, published: 0 }); return; }
            ["filled", "target", "stop", "open"].forEach(function (key) {
              var sum = Object.keys(byMarket).reduce(function (acc, market) {
                return acc + (isNumber(obj(byMarket[market])[key]) ? obj(byMarket[market])[key] : 0);
              }, 0);
              note(sumBad, path + "/by_market " + key, sum, pooled[key], 0);
            });
          });
        });
      });
    });
    check("l2l_aggregates_rederive_from_trade_rows", blockBad.length === 0 && missingBlocks.length === 0, blockBad.slice(0, 6));
    check("l2l_by_market_sums_to_pooled", sumBad.length === 0, sumBad.slice(0, 6));
    check("l2l_blocks_complete_for_every_rule",
      missingBlocks.length === 0 && declaredVenues.length > 0 &&
        RULES.every(function (rule) { return declaredRules.indexOf(rule.id) >= 0; }),
      { missing: missingBlocks.slice(0, 6), venues: declaredVenues, rules: declaredRules });

    // The same-date comparison: its mornings are the results package's own, its arm counts close, and the native
    // trade gate never holds more calls than the maximum eligible opportunity.
    var fullDates = {};
    arr(obj(obj(results.frames).full).dates).forEach(function (date) { fullDates[text(date)] = true; });
    var frameDates = arr(obj(sameDate.frame).dates);
    var outside = frameDates.filter(function (date) { return fullDates[text(date)] !== true; });
    var gateSessions = GATES.filter(function (gate) {
      return obj(obj(obj(sameDate.by_gate)[gate.id])).sessions !== frameDates.length;
    });
    check("same_date_dates_are_the_full_frame_subset",
      frameDates.length > 0 && outside.length === 0 && obj(sameDate.frame).sessions === frameDates.length &&
        gateSessions.length === 0,
      { dates: frameDates.length, outside: outside.slice(0, 6), gates: gateSessions.map(function (gate) { return gate.id; }) });

    var armBad = [];
    var usdArm = obj(sameDate.usd_arm);
    if (!text(usdArm.id) || !text(usdArm.label) || !text(obj(usdArm.source).path) || !text(obj(usdArm.source).sha256)) {
      armBad.push({ at: "usd_arm", derived: "named, with its source path and sha256", published: "incomplete" });
    }
    GATES.forEach(function (gate) {
      var arms = obj(obj(obj(sameDate.by_gate)[gate.id]).arms);
      if (!Object.keys(arms).length) { armBad.push({ at: gate.id + "/arms", derived: 1, published: 0 }); return; }
      Object.keys(arms).forEach(function (armId) {
        var markets = obj(obj(arms[armId]).markets);
        if (!Object.keys(markets).length) { armBad.push({ at: gate.id + "/" + armId + "/markets", derived: 1, published: 0 }); return; }
        Object.keys(markets).forEach(function (market) {
          closed(obj(markets[market]), gate.id + "/" + armId + "/" + market, armBad);
        });
      });
    });
    check("same_date_arm_counts_rederive", armBad.length === 0, armBad.slice(0, 6));

    var gateBad = [];
    var upperArms = obj(obj(obj(sameDate.by_gate).direction_matched).arms);
    var lowerArms = obj(obj(obj(sameDate.by_gate).trade_approved_and_direction_matched).arms);
    Object.keys(lowerArms).forEach(function (armId) {
      var upper = obj(obj(upperArms[armId]).markets);
      var lower = obj(obj(lowerArms[armId]).markets);
      Object.keys(lower).forEach(function (market) {
        var wide = obj(upper[market]);
        var narrow = obj(lower[market]);
        if (!isNumber(wide.calls) || !isNumber(narrow.calls)) {
          gateBad.push({ at: armId + "/" + market, derived: "both gates counted", published: "missing" });
          return;
        }
        if (narrow.calls > wide.calls) {
          gateBad.push({ at: armId + "/" + market, derived: narrow.calls, published: wide.calls });
        }
      });
    });
    check("same_date_gate_subset_relation", gateBad.length === 0 && Object.keys(lowerArms).length > 0, gateBad.slice(0, 6));

    check("limits_stated", arr(results.limits).length > 0 && arr(results.not_claimed).length > 0,
      { limits: arr(results.limits).length, not_claimed: arr(results.not_claimed).length });

    return { ok: problems.length === 0, problems: problems, checks: checks };
  }

  // --- The model ------------------------------------------------------------------------------------------------
  function modelById(id) { return MODELS.filter(function (model) { return model.id === id; })[0] || null; }

  /**
   * Builds the section's model from the three artefacts and nothing else. With any of the three absent the model
   * reads Awaiting: the missing paths are named and no figure is produced. With all three present it is Published
   * only when every check passes, and Rejected in full otherwise.
   */
  function build(sources) {
    var src = obj(sources);
    var results = obj(src.results);
    var l2l = obj(src.l2l);
    var sameDate = obj(src.sameDate);
    var missing = [];
    if (!Object.keys(results).length) missing.push(PATHS.results);
    if (!Object.keys(l2l).length) missing.push(PATHS.l2l);
    if (!Object.keys(sameDate).length) missing.push(PATHS.sameDate);
    if (missing.length) {
      return {
        ok: false, published: false, complete: false, missing: missing, checks: [],
        problems: missing.map(function (path) { return "no standalone Layer 1 artefact has been published at " + path; })
      };
    }
    var validation = validate(results, l2l, sameDate);
    var model = {
      ok: validation.ok === true, published: true, complete: true, missing: [],
      problems: validation.problems, checks: validation.checks,
      results: results, l2l: l2l, sameDate: sameDate,
      bands: obj(obj(results.outcome_rules).flat_bands_pct),
      venues: arr(l2l.venues), rules: arr(l2l.rules)
    };
    if (!model.ok) return model;

    model.specs = MODEL_IDS.map(function (id) {
      var fallback = modelById(id) || { label: id, market: "" };
      var declared = arr(results.models).filter(function (row) { return text(obj(row).id) === id; })[0];
      var spec = obj(declared);
      return {
        id: id, label: text(spec.label) || fallback.label, market: text(spec.market) || fallback.market,
        conviction: obj(spec.conviction), sources: arr(spec.sources)
      };
    });
    model.specOf = function (id) {
      return model.specs.filter(function (spec) { return spec.id === id; })[0] || null;
    };
    model.rowsOf = function (id, dates) {
      var keep = null;
      if (dates) {
        keep = {};
        arr(dates).forEach(function (date) { keep[text(date)] = true; });
      }
      return arr(results.per_session).filter(function (row) {
        if (text(obj(row).model) !== id) return false;
        return !keep || keep[text(obj(row).date)] === true;
      });
    };
    model.countsFor = function (id, frameId) { return countsOf(results, frameId, id); };
    model.bandsFor = function (id) { return arr(obj(obj(results.conviction)[id]).bands); };
    model.blockFor = function (rule, venue, id, gate) { return blockOf(l2l, rule, venue, id, gate); };
    model.datesOf = function (frameId) { return arr(obj(obj(results.frames)[frameId]).dates); };
    model.frameOf = function (frameId) { return obj(obj(results.frames)[frameId]); };
    return model;
  }

  // --- Drawing ---------------------------------------------------------------------------------------------------
  // The section's own controls and its own state: the page's four filters do not reach this section and these do
  // not reach the page.
  var view = { model: "all", venue: "", gate: "direction_matched", rule: "documented_reclaim_5r", outcome: "all",
    sessions: PAGE_ROWS };
  var lastOptions = {};

  function el(tag, words, parent, cls) {
    var node = document.createElement(tag);
    if (words !== undefined && words !== null) node.textContent = String(words);
    if (cls) node.className = cls;
    if (parent) parent.appendChild(node);
    return node;
  }
  function clear(host) { while (host && host.firstChild) host.removeChild(host.firstChild); }
  function svgEl(tag, attrs, parent) {
    var node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.keys(obj(attrs)).forEach(function (key) { node.setAttribute(key, attrs[key]); });
    if (parent) parent.appendChild(node);
    return node;
  }
  function option(select, value, label, current) {
    var node = document.createElement("option");
    node.value = value;
    node.textContent = label;
    if (value === current) node.selected = true;
    select.appendChild(node);
    return node;
  }
  function filterBox(host, id, label, ariaLabel) {
    var box = el("div", null, host, "br-filter");
    var lab = el("label", label, box);
    lab.setAttribute("for", id);
    var select = el("select", null, box);
    select.id = id;
    select.setAttribute("data-br-standalone", ariaLabel);
    return select;
  }
  function dash(value, digits) { return isNumber(value) ? value.toFixed(digits) : "\u2014"; }
  function pctWords(value) { return isNumber(value) ? value.toFixed(2) + " %" : "\u2014"; }
  function rWords(value) { return isNumber(value) ? (value > 0 ? "+" : "") + value.toFixed(4) : "\u2014"; }
  function table(host, head, rows) {
    var wrap = el("div", null, host, "br-table-wrap");
    var node = el("table", null, wrap, "br-table");
    var thead = el("thead", null, node);
    var tr = el("tr", null, thead);
    head.forEach(function (title) { el("th", title, tr); });
    var tbody = el("tbody", null, node);
    rows.forEach(function (row) {
      var line = el("tr", null, tbody);
      arr(row).forEach(function (cell) {
        var td = el("td", cell === undefined || cell === null ? "\u2014" : cell, line);
        if (typeof cell === "number" || (typeof cell === "string" && /^[-+\u2014]?[0-9.,]+ ?%?$/.test(cell))) td.className = "br-num";
      });
    });
    return node;
  }

  function modelsInView(model) {
    return view.model === "all" ? model.specs : model.specs.filter(function (spec) { return spec.id === view.model; });
  }

  function paintHeadline(host, model) {
    var panel = el("div", null, host, "br-panel br-compare-head");
    var line = el("p", null, panel, "br-compare-status");
    if (!model || !model.published) {
      el("span", "Awaiting", line, "br-pill pending");
      var missing = model && arr(model.missing).length
        ? arr(model.missing)
        : [PATHS.results, PATHS.l2l, PATHS.sameDate];
      el("span", " The standalone Layer 1 package is not published in this repository: " + missing.join(", ") +
        " " + (missing.length === 1 ? "is" : "are") + " absent, so no figure is drawn here. Nothing is substituted " +
        "for the package: the four standalone models take no USD input and none of the USD lane's rows is printed " +
        "for them.", line);
      return;
    }
    if (!model.ok) {
      el("span", "Rejected", line, "br-pill none");
      el("span", " The standalone Layer 1 package is published but fails the section's own reconciliation, so none " +
        "of its figures reach the page. Every failed check is listed below.", line);
      return;
    }
    el("span", "Published", line, "br-pill sealed");
    el("span", " \u00b7 " + text(model.results.built_on) + " \u00b7 " + String(model.checks.length) +
      " checks passed on load \u00b7 four standalone models, each on its own market \u00b7 research only, no rule " +
      "approved, no PA-1 signed, no trade placed, no edge claimed.", line);
    el("p", "Every figure below is read from " + PATHS.results + ", " + PATHS.l2l + " and " + PATHS.sameDate +
      " and from no other file. Each count is recounted from the artefact's own per-morning rows and each ladder " +
      "aggregate from the artefact's own per-trade rows before it is drawn.", panel, "br-note");
    paintReviewStatus(host, model);
  }

  /**
   * The review statement the ladder package carries, quoted where a reader meets it. A package still under audit is
   * drawn as given, with its own words: this never prints Published as final and never invents a verdict.
   */
  function paintReviewStatus(host, model) {
    var review = obj(obj(model.l2l).review_status);
    if (!text(review.status)) return;
    var panel = el("div", null, host, "br-panel br-compare-head");
    el("p", "Review status: " + text(review.status) + " \u00b7 validated: " + (review.validated === true ? "yes" : "no") +
      " \u00b7 final: " + (review.final === true ? "yes" : "no") + ". " + text(review.statement), panel, "br-note");
    var pending = arr(review.pending);
    if (pending.length) {
      var list = el("ul", null, panel);
      pending.forEach(function (item) {
        var row = obj(item);
        el("li", (text(row.id) ? text(row.id) + " \u00b7 " : "") + text(row.what), list);
      });
    }
    if (text(review.figures)) el("p", "Figures: " + text(review.figures) + ".", panel, "br-note");
  }

  function paint(host, model, options) {
    clear(host);
    paintHeadline(host, model, options);
    if (!model || !model.published) return;
    if (!model.ok) {
      var panel = el("div", null, host, "br-panel");
      el("h3", "Checks section 09 failed on this package", panel);
      var list = el("ul", null, panel);
      el("li", "Failed " + String(arr(model.problems).length) + " of the section's checks", list);
      arr(model.problems).forEach(function (problem) { el("li", text(problem), list); });
      return;
    }
    if (!view.venue) {
      view.venue = text(obj(arr(model.venues)[0]).id);
    }
    paintFilters(host, model);
    paintDirectional(host, model);
    paintConviction(host, model);
    paintLadder(host, model, RULES[0].id);
    paintLadder(host, model, RULES[1].id);
    paintSameDate(host, model);
    paintVisual(host, model);
    paintCoverage(host, model);
  }

  function render(host, model, options) {
    if (!host) return;
    lastOptions = obj(options);
    paint(host, model, lastOptions);
  }

  function venueLabel(model, id) {
    var venue = arr(model.venues).filter(function (row) { return text(obj(row).id) === id; })[0];
    return venue ? (text(obj(venue).label) || id) : id;
  }

  function paintFilters(host, model) {
    var bar = el("div", null, host, "br-filterbar br-compare-filters");
    bar.setAttribute("aria-label", "Standalone Layer 1 filters");
    function bind(select, apply) {
      select.addEventListener("change", function () { apply(select.value); paint(host, model, lastOptions); });
    }

    var modelSelect = filterBox(bar, "brStandaloneModel", "Model", "model");
    option(modelSelect, "all", "All four models", view.model);
    model.specs.forEach(function (spec) {
      option(modelSelect, spec.id, spec.label + " \u00b7 " + marketLabel(spec.market), view.model);
    });
    bind(modelSelect, function (value) { view.model = value; view.sessions = PAGE_ROWS; });

    var venueSelect = filterBox(bar, "brStandaloneVenue", "Execution venue", "venue");
    model.venues.forEach(function (venue) {
      option(venueSelect, text(obj(venue).id), text(obj(venue).label) || text(obj(venue).id), view.venue);
    });
    bind(venueSelect, function (value) { view.venue = value; });

    var gateSelect = filterBox(bar, "brStandaloneGate", "Trade gate", "gate");
    GATES.forEach(function (gate) { option(gateSelect, gate.id, gate.label, view.gate); });
    bind(gateSelect, function (value) { view.gate = value; });

    var ruleSelect = filterBox(bar, "brStandaloneRule", "Ladder for the replay examples", "rule");
    RULES.forEach(function (rule) { option(ruleSelect, rule.id, rule.label, view.rule); });
    bind(ruleSelect, function (value) { view.rule = value; });

    var outcomeSelect = filterBox(bar, "brStandaloneOutcome", "Trade outcome for the examples", "outcome");
    OUTCOMES.forEach(function (item) { option(outcomeSelect, item.id, item.label, view.outcome); });
    bind(outcomeSelect, function (value) { view.outcome = value; });

    el("p", "Venue: " + venueLabel(model, view.venue) + " \u00b7 gate: " + labelOf(GATES, view.gate) +
      ". These controls and the session pager belong to section 09 alone; the page's four filters above do not reach " +
      "it and it sets none of them. Both ladders are always drawn, and the ladder and outcome here choose only which " +
      "trades the replay examples show.", bar, "br-filterbar-note");
  }

  function paintDirectional(host, model) {
    el("h3", "Directional performance, one row per model and frame", host, "br-subhead");
    var rows = [];
    modelsInView(model).forEach(function (spec) {
      FRAMES.forEach(function (frame) {
        var counts = model.countsFor(spec.id, frame.id);
        rows.push([
          spec.label, marketLabel(spec.market), text(model.frameOf(frame.id).label) || frame.label, counts.mornings_in_frame,
          counts.records, counts.calls, counts.scored, counts.hit, counts.miss, counts.flat, counts.no_outcome,
          pctWords(counts.accuracy_pct), pctWords(counts.wilson_lower_95_pct), counts.trade_approved
        ]);
      });
    });
    table(host, [
      "Model", "Market", "Frame", "Mornings in frame", "Mornings with a record", "Directional calls",
      "Scored (denominator)", "Hit", "Miss", "Flat (inside the band)", "No outcome", "Directional accuracy",
      "Wilson lower 95 %", "Trade-approved mornings"
    ], rows);
    el("p", "Each row is the model's own published count on that frame, recounted here from the artefact's own " +
      "per-morning rows. `scored` is `hit + miss`: a call that ended inside the market's frozen flat band is a call " +
      "with no resolved outcome and is not in the denominator. The accuracy is not a forecast and the Wilson lower " +
      "bound is the score interval of the same two numbers.", host, "br-note");
  }

  function paintConviction(host, model) {
    el("h3", "Native conviction-band breakdown, in each model's own bands", host, "br-subhead");
    modelsInView(model).forEach(function (spec) {
      var conviction = obj(spec.conviction);
      var declared = arr(conviction.bands);
      var published = model.bandsFor(spec.id);
      el("h4", spec.label + " \u00b7 " + marketLabel(spec.market), host, "br-subhead");
      el("p", "Scale: " + (text(conviction.scale) || "not stated by the model") + " \u00b7 calibrated: " +
        (conviction.calibrated === true ? "true" : "false") +
        ". A band is the model's own bucket and is not read here as a probability.", host, "br-note");
      if (!declared.length || !published.length) {
        el("p", "No native band scale is published for this model, so no band table is drawn for it and no bucket is " +
          "invented here.", host, "br-note");
        return;
      }
      var rows = published.map(function (band) {
        var b = obj(band);
        return [text(b.band), text(b.label), b.calls, b.scored, b.hit, b.miss, b.flat, b.no_outcome,
          pctWords(b.accuracy_pct), pctWords(b.wilson_lower_95_pct)];
      });
      table(host, ["Band", "Range", "Calls", "Scored", "Hit", "Miss", "Flat", "No outcome", "Accuracy",
        "Wilson lower 95 %"], rows);
    });
    el("p", "Every band's calls are recounted from the same per-morning rows and add up to the model's own directional " +
      "calls above. The bands are the models' native scales, so a wider band on one model is not a wider band on " +
      "another and the two are not compared as if they were.", host, "br-note");
  }

  function ladderRows(model, rule) {
    var rows = [];
    modelsInView(model).forEach(function (spec) {
      var block = model.blockFor(rule, view.venue, spec.id, view.gate);
      var pooled = obj(block.pooled);
      if (!Object.keys(pooled).length) return;
      rows.push([
        spec.label, marketLabel(spec.market), "Pooled, every market", pooled.orders, pooled.filled, pooled.target,
        pooled.stop, pooled.open, pooled.no_fill, pooled.resolved, pctWords(pooled.win_rate_pct), rWords(pooled.net_r),
        dash(pooled.max_drawdown_r, 4), pctWords(pooled.max_drawdown_pct)
      ]);
      var own = obj(obj(block.by_market)[spec.market]);
      if (Object.keys(own).length) {
        rows.push([spec.label, marketLabel(spec.market), "Own market only", own.orders, own.filled, own.target, own.stop,
          own.open, own.no_fill, isNumber(own.target) && isNumber(own.stop) ? own.target + own.stop : null,
          "\u2014", "\u2014", "\u2014", "\u2014"]);
      }
    });
    return rows;
  }

  function paintLadder(host, model, ruleId) {
    var rule = RULES.filter(function (item) { return item.id === ruleId; })[0];
    el("h3", (rule ? rule.label : ruleId) + " \u00b7 pooled and own market, " + venueLabel(model, view.venue) + " \u00b7 " +
      labelOf(GATES, view.gate), host, "br-subhead");
    var rows = ladderRows(model, ruleId);
    if (!rows.length) {
      el("p", "No block is published for this ladder, venue and gate, so nothing is drawn here.", host, "br-note");
      return;
    }
    table(host, ["Model", "Market", "Scope", "Orders (denominator)", "Filled", "Winning (target)", "Losing (stop)",
      "Open", "Unfilled (no fill)", "Resolved", "Execution win rate", "Net R", "Max drawdown R",
      "Max drawdown %"], rows);
    el("p", "`orders` is the artefact's own count and is never derived from the rows. Every pooled aggregate is " +
      "re-derived here from the artefact's own per-trade rows before it is drawn, and the by-market blocks add up to " +
      "the pooled block. The own-market row carries only the counts the artefact publishes for it; its win rate, net R " +
      "and drawdown are not published per market and are not invented here.", host, "br-note");
    if (ruleId === RULES[0].id) {
      var execution = obj(model.l2l.execution);
      el("p", "Execution: " + (text(execution.ladder) || "not stated") + " \u00b7 costs: " +
        (text(execution.costs) || "not stated") + " \u00b7 " + (text(execution.description) || "no description " +
        "published with the package."), host, "br-note");
    }
  }

  function armOrder(arms) {
    var seen = {};
    var order = [];
    MODEL_IDS.forEach(function (id) {
      if (arms[id]) { order.push(id); seen[id] = true; }
    });
    Object.keys(arms).forEach(function (id) { if (!seen[id]) order.push(id); });
    return order;
  }

  function paintSameDate(host, model) {
    var sameDate = obj(model.sameDate);
    var frame = obj(sameDate.frame);
    var usdArm = obj(sameDate.usd_arm);
    el("h3", "Same-date comparison against the USD-only directional model the package declares", host, "br-subhead");
    el("p", "USD-only arm: " + (text(usdArm.label) || "not named") + " (" + (text(usdArm.id) || "no id") + "), read by " +
      "the package from " + (text(obj(usdArm.source).path) || "a path it does not state") + " at SHA-256 " +
      (text(obj(usdArm.source).sha256) || "not stated") + ". The comparison is on " + String(arr(frame.dates).length) +
      " mornings \u2014 " + (text(frame.label) || "the mornings both models carry") + " \u2014 and its two gates are " +
      "separate tables that are never added together.", host, "br-note");

    GATES.forEach(function (gate) {
      var at = obj(obj(sameDate.by_gate)[gate.id]);
      var arms = obj(at.arms);
      el("h4", gate.label + " \u00b7 " + String(at.sessions) + " mornings \u00b7 " +
        (gate.id === "direction_matched"
          ? "every morning the arm carried a direction"
          : "the model's own trade approval"), host, "br-subhead");
      if (!Object.keys(arms).length) {
        el("p", "No arm is published under this gate, so no row is drawn for it.", host, "br-note");
        return;
      }
      var rows = [];
      armOrder(arms).forEach(function (armId) {
        var arm = obj(arms[armId]);
        var markets = obj(arm.markets);
        Object.keys(markets).forEach(function (market) {
          var c = obj(markets[market]);
          rows.push([
            text(arm.label) || armId, armId, text(arm.kind) || "\u2014", marketLabel(market), c.mornings_in_frame,
            c.records, c.calls, c.hit, c.miss, c.flat, c.no_outcome, c.scored, pctWords(c.accuracy_pct),
            pctWords(c.wilson_lower_95_pct), c.trade_approved
          ]);
        });
      });
      table(host, ["Arm", "Arm id", "Kind", "Market", "Mornings in frame", "Records", "Calls", "Hit", "Miss", "Flat",
        "No outcome", "Scored", "Directional accuracy", "Wilson lower 95 %", "Trade-approved mornings"], rows);
    });

    var notes = text(sameDate.notes);
    if (notes) el("p", "The package's own note on this comparison: " + notes, host, "br-note");
    el("p", "This is the only place a USD figure is printed in section 09, and it is printed as the third artefact's " +
      "own count for an arm that artefact names. Section 09 reads no file under data/usd-layer1-inputs/ and no USD " +
      "lane result is mixed into any row above.", host, "br-note");
  }

  function curvePoints(rows) {
    var running = 0;
    var points = [{ index: 0, equity_units: 100 }];
    arr(rows).forEach(function (row, index) {
      running += isNumber(obj(row).r_net) ? obj(row).r_net : 0;
      points.push({ index: index + 1, equity_units: round(100 + running, 4) });
    });
    return points;
  }

  /** The chart section 05 draws, on section 09's own per-trade rows: 100 equity units, in date order. */
  function curveChart(host, title, subtitle, series) {
    var card = el("div", null, host, "br-chart");
    el("h3", title, card);
    el("p", subtitle, card);
    var points = [];
    series.forEach(function (entry) { points = points.concat(arr(entry.points)); });
    if (!points.length) {
      el("p", "No curve is published for this selection.", card, "br-note");
      return card;
    }
    var W = 320, H = 168, left = 42, right = 12, top = 12, bottom = 22;
    var plotW = W - left - right, plotH = H - top - bottom;
    var values = points.map(function (point) { return point.equity_units; }).concat([100]);
    var min = Math.min.apply(null, values), max = Math.max.apply(null, values);
    if (max === min) max = min + 1;
    var maxTrades = 1;
    series.forEach(function (entry) { maxTrades = Math.max(maxTrades, arr(entry.points).length); });
    var x = function (index) { return left + (maxTrades <= 1 ? 0 : (index / (maxTrades - 1)) * plotW); };
    var y = function (value) { return top + plotH - ((value - min) / (max - min)) * plotH; };

    var svg = svgEl("svg", { viewBox: "0 0 " + W + " " + H, role: "img", focusable: "false",
      "aria-label": title + ": cumulative R from 100 units, " + points.length + " points" }, card);
    svgEl("line", { x1: left, x2: W - right, y1: y(100), y2: y(100), stroke: "#9a9388", "stroke-width": 1,
      "stroke-dasharray": "3 3" }, svg);
    svgEl("line", { x1: left, x2: left, y1: top, y2: top + plotH, stroke: "#ded7ca", "stroke-width": 1 }, svg);
    svgEl("line", { x1: left, x2: W - right, y1: top + plotH, y2: top + plotH, stroke: "#ded7ca", "stroke-width": 1 }, svg);
    var label = function (value, words) {
      var node = svgEl("text", { x: 4, y: y(value) + 3.5, "font-size": 9.5, fill: "#6d675d",
        "font-family": "IBM Plex Mono, Consolas, monospace" }, svg);
      node.textContent = words;
    };
    label(max, max.toFixed(1));
    label(min, min.toFixed(1));
    label(100, "100");
    var footLabel = function (index, words, anchor) {
      var node = svgEl("text", { x: x(index), y: H - 6, "font-size": 9.5, fill: "#6d675d", "text-anchor": anchor,
        "font-family": "IBM Plex Mono, Consolas, monospace" }, svg);
      node.textContent = words;
    };
    footLabel(0, "trade 1", "start");
    footLabel(maxTrades - 1, "trade " + String(maxTrades), "end");

    series.forEach(function (entry) {
      if (arr(entry.points).length < 2) return;
      var path = arr(entry.points).map(function (point, index) {
        return (index === 0 ? "M" : "L") + x(index).toFixed(1) + " " + y(point.equity_units).toFixed(1);
      }).join(" ");
      svgEl("path", { d: path, fill: "none", stroke: entry.colour, "stroke-width": 1.8, "stroke-linejoin": "round",
        "stroke-linecap": "round" }, svg);
    });
    return card;
  }

  function pooledCurveFor(model, spec, ruleId) {
    var block = model.blockFor(ruleId, view.venue, spec.id, view.gate);
    return arr(obj(block.pooled).equity_curve);
  }

  function paintCurves(host, model) {
    el("h4", "Pooled cumulative R per ladder, equity units started at 100", host, "br-subhead");
    var charts = el("div", null, host, "br-charts");
    var drew = false;
    RULES.forEach(function (rule) {
      var series = modelsInView(model).map(function (spec) {
        var pooled = obj(obj(model.blockFor(rule.id, view.venue, spec.id, view.gate)).pooled);
        return {
          id: spec.id, colour: MODEL_COLOURS[spec.id] || "#40546a",
          points: curvePoints(pooledCurveFor(model, spec, rule.id)),
          words: spec.label + ": " + text(pooled.filled) + " filled trades, net " + rWords(pooled.net_r) +
            " R, max drawdown " + dash(pooled.max_drawdown_r, 4) + " R"
        };
      }).filter(function (row) { return row.points.length > 1; });
      if (!series.length) return;
      drew = true;
      curveChart(charts, rule.label + " \u00b7 pooled \u00b7 " + venueLabel(model, view.venue), series.map(function (row) {
        return row.words;
      }).join(" \u00b7 "), series);
    });
    if (!drew) {
      el("p", "No per-trade rows are published for this venue and gate, so no curve is drawn.", host, "br-note");
      return;
    }
    el("p", "Each curve is the artefact's own per-trade rows in date order, accumulated in R above an equity base of " +
      "100 exactly as section 05 draws it, and each subtitle is the block's own published count, net R and drawdown. " +
      "A curve is not a return, not a compounded account and not a claim of edge.", host, "br-note");
  }

  function modelLabel(model, id) {
    var spec = model.specOf(id);
    return spec ? spec.label : id;
  }

  function paintSessionRows(host, model) {
    el("h4", "The per-session rows behind the directional table, newest first", host, "br-subhead");
    var ids = modelsInView(model).map(function (spec) { return spec.id; });
    var rows = arr(model.results.per_session).filter(function (row) {
      return ids.indexOf(text(obj(row).model)) >= 0;
    });
    rows.sort(function (a, b) {
      var left = text(obj(a).date), right = text(obj(b).date);
      if (left !== right) return left < right ? 1 : -1;
      return ids.indexOf(text(obj(a).model)) - ids.indexOf(text(obj(b).model));
    });
    if (!rows.length) {
      el("p", "No per-session row is published for this selection.", host, "br-note");
      return;
    }
    var shown = rows.slice(0, view.sessions);
    table(host, ["Morning", "Model", "Market", "Direction", "Conviction", "Native band", "Native trade approval",
      "Move %", "Outcome"], shown.map(function (row) {
      var r = obj(row);
      return [text(r.date), modelLabel(model, text(r.model)), marketLabel(text(r.market)) || text(r.market),
        text(r.direction) || "\u2014", isNumber(r.conviction) ? String(r.conviction) : "\u2014",
        text(r.band) || "\u2014", r.trade_approved === true ? "approved" : "not approved",
        isNumber(r.move_pct) ? r.move_pct.toFixed(4) : "\u2014", text(r.outcome) || "\u2014"];
    }));
    el("p", "Showing " + String(shown.length) + " of " + String(rows.length) + " rows, newest first. Every cell is the " +
      "artefact's own for one model on one morning; nothing is recomputed into these cells.", host, "br-note");
    if (shown.length < rows.length) {
      var more = el("button", "Show " + String(Math.min(PAGE_ROWS, rows.length - shown.length)) + " more", host,
        "br-chip");
      more.type = "button";
      more.setAttribute("data-br-more", "true");
      more.addEventListener("click", function () {
        view.sessions += PAGE_ROWS;
        paint(host, model, lastOptions);
      });
    }
  }

  function marksWords(trade) {
    var marks = ["entry", "stop", "target", "exit_price"];
    if (!marks.some(function (key) { return isNumber(obj(trade)[key]); })) return "no marks published for this trade";
    return marks.map(function (key) {
      return key + " " + (isNumber(obj(trade)[key]) ? obj(trade)[key] : "\u2014");
    }).join(" \u00b7 ");
  }

  function paintExamples(host, model) {
    var rule = RULES.filter(function (item) { return item.id === view.rule; })[0];
    el("h4", "Trade replay examples \u00b7 " + (rule ? rule.label : view.rule) + " \u00b7 " +
      venueLabel(model, view.venue) + " \u00b7 " + labelOf(GATES, view.gate) + " \u00b7 " +
      labelOf(OUTCOMES, view.outcome), host, "br-subhead");
    var lines = [];
    modelsInView(model).forEach(function (spec) {
      var rows = pooledCurveFor(model, spec, view.rule).filter(function (row) {
        return view.outcome === "all" || text(obj(row).outcome) === view.outcome;
      });
      rows.slice(0, 3).forEach(function (row) {
        var trade = obj(row);
        lines.push(text(trade.date) + " \u00b7 " + spec.label + " \u00b7 " + (marketLabel(text(trade.market)) ||
          text(trade.market) || "no market") + " \u00b7 " + (text(trade.direction) || "no direction") + " \u00b7 " +
          (text(trade.outcome) || "no outcome") + " \u00b7 R " + rWords(trade.r_net) + " \u00b7 " + marksWords(trade));
      });
    });
    if (!lines.length) {
      el("p", "No filled trade in this ladder, venue and gate matches the outcome selected, so no example is drawn.",
        host, "br-note");
      return;
    }
    var list = el("ul", null, host);
    lines.forEach(function (line) { el("li", line, list); });
    el("p", "The first three filled trades of each model in view, in date order, exactly as the artefact's own per-trade " +
      "rows record them. A row without its marks is listed by its date, outcome and R only; no mark is interpolated and " +
      "no intraday shape is drawn, because the private five-minute tape is not in this repository.", host, "br-note");
  }

  function paintPointer(host) {
    var line = el("p", "The private five-minute replay preview, which is not part of this page and is not linked from " +
      "the published site, is the file ", host, "br-note");
    var link = el("a", PRIVATE_PREVIEW_PAGE, line);
    link.setAttribute("href", PRIVATE_PREVIEW_PAGE);
    el("span", " (private, read locally). It draws a tape only where the committed authorisation record permits it, " +
      "and that record names the USD lane's tapes and sessions: it does not cover a standalone Layer 1 trade, so no " +
      "candle is implied for one here.", line);
  }

  function paintVisual(host, model) {
    el("h3", "Visual evidence", host, "br-subhead");
    paintCurves(host, model);
    paintSessionRows(host, model);
    paintExamples(host, model);
    paintPointer(host);
  }

  function quoteList(host, title, items) {
    var panel = el("div", null, host, "br-panel");
    el("h3", title, panel);
    var list = el("ul", null, panel);
    arr(items).forEach(function (item) { el("li", text(item), list); });
    return panel;
  }

  function paintCoverage(host, model) {
    el("h3", "Data coverage and limiting statements", host, "br-subhead");
    table(host, ["Artefact", "Path", "Schema version", "Built on"], [
      ["Directional results", PATHS.results, text(model.results.schema_version), text(model.results.built_on)],
      ["L2L ladder blocks", PATHS.l2l, text(model.l2l.schema_version), text(model.l2l.built_on)],
      ["Same-date comparison", PATHS.sameDate, text(model.sameDate.schema_version), text(model.sameDate.built_on)]
    ]);
    FRAMES.forEach(function (frame) {
      var f = model.frameOf(frame.id);
      table(host, [frame.label + ": field", "Value"], [
        ["Label", text(f.label) || frame.label], ["Sessions", f.sessions], ["First", text(f.first)],
        ["Last", text(f.last)], ["Dates carried", arr(f.dates).length]
      ]);
    });
    table(host, ["Package field", "Value"], [
      ["Venues", arr(model.venues).map(function (venue) { return text(obj(venue).id) + " \u2014 " +
        (text(obj(venue).label) || "no label"); }).join("; ")],
      ["Rules", arr(model.rules).map(function (rule) { return text(obj(rule).id) + " \u2014 " +
        (text(obj(rule).label) || "no label"); }).join("; ")],
      ["Execution", text(obj(model.l2l.execution).description) || "not stated"],
      ["Review status", text(obj(model.l2l.review_status).status) || "not stated"],
      ["Flat bands (%)", Object.keys(obj(model.bands)).map(function (market) {
        return marketLabel(market) + " " + obj(model.bands)[market];
      }).join("; ")],
      ["Outcome rule", text(obj(model.results.outcome_rules).rule) || "not stated"],
      ["Provenance package", text(obj(obj(model.results.provenance).package).path) + " at SHA-256 " +
        (text(obj(obj(model.results.provenance).package).sha256) || "not stated")],
      ["Sealed dataset", text(obj(obj(model.results.provenance).sealed_dataset).version) + " at SHA-256 " +
        (text(obj(obj(model.results.provenance).sealed_dataset).sha256) || "not stated")]
    ]);
    model.specs.forEach(function (spec) {
      table(host, [spec.label + ": source", "Path", "SHA-256"], arr(spec.sources).map(function (source) {
        return [text(obj(source).role) || "source", text(obj(source).path) || "\u2014",
          text(obj(source).sha256) || "\u2014"];
      }));
    });
    var split = el("div", null, host, "br-split");
    quoteList(split, "Limits, quoted from the package", model.results.limits);
    quoteList(split, "Not claimed, quoted from the package", model.results.not_claimed);
    el("p", "Section 09 prints the four standalone Layer 1 models and nothing else. It is research evidence: no rule " +
      "is approved, no PA-1 is signed, no trade is placed, no order is sent and no edge is claimed. A row here is not " +
      "a USD result, not an Astra result, not a Layer 2 result and not a four-engine result.", host, "br-note");
  }

  // --- Fetch and mount ------------------------------------------------------------------------------------------
  function fetchJson(path) {
    if (!root || typeof root.fetch !== "function") return Promise.resolve(null);
    return root.fetch(path, { cache: "no-store" }).then(function (response) {
      if (!response || !response.ok) return null;
      return response.json().catch(function () { return null; });
    }).catch(function () { return null; });
  }

  function mount(host) {
    var target = host;
    if (!target && typeof document !== "undefined") target = document.getElementById("brStandaloneLayer1Body");
    if (!target) return null;
    target.setAttribute("data-br-standalone-host", "standalone-layer1-baseline");
    render(target, build({}));
    Promise.all([fetchJson(PATHS.results), fetchJson(PATHS.l2l), fetchJson(PATHS.sameDate)])
      .then(function (loaded) {
        var built = build({ results: obj(loaded[0]), l2l: obj(loaded[1]), sameDate: obj(loaded[2]) });
        render(target, built);
        return built;
      });
    return target;
  }

  function autoMount() {
    if (typeof document === "undefined") return;
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { mount(null); });
    else mount(null);
  }

  /** A one-line state for the package, for a caller that wants to know Published, Rejected or Awaiting. */
  function summaryOf(model) {
    var m = obj(model);
    if (!m.published) return { state: "awaiting", missing: arr(m.missing), checks: 0 };
    if (!m.ok) return { state: "rejected", problems: arr(m.problems), checks: arr(m.checks).length };
    return { state: "published", checks: arr(m.checks).length, built_on: text(obj(m.results).built_on),
      models: MODEL_IDS.slice() };
  }

  var api = {
    PATHS: PATHS, SCHEMA: SCHEMA, MODELS: MODELS, FRAMES: FRAMES, RULES: RULES, GATES: GATES, MARKETS: MARKETS,
    OUTCOMES: OUTCOMES, PRIVATE_PREVIEW_PAGE: PRIVATE_PREVIEW_PAGE, PAGE_ROWS: PAGE_ROWS,
    build: build, validate: validate, render: render, summaryOf: summaryOf, mount: mount
  };
  root.BacktestResultsStandaloneLayer1 = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  autoMount();
})(typeof globalThis !== "undefined" ? globalThis : this);








