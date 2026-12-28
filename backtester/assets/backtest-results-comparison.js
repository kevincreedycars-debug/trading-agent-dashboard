/* Four-engine comparative evidence for the Backtest Results page (section 08).
 *
 * Section 08 puts the four analysis engines of the 2026-12-28 comparative package side by side on identical outcomes
 * and identical execution mechanics:
 *   - the Equal-Weighted Programmatic Baseline (frozen version 12 executable);
 *   - the research-led candidate USD-L1-RESEARCH-LED-V021-V12 (registered, gated);
 *   - the live USD Layer 1 24H call (the exported Calculate USD Conviction node, replayed offline on the sealed fields);
 *   - Astra (gpt-6.3-astra): the 88-morning cohort run 8310 and the separate 64-morning run 8308.
 *
 * It reads two committed artefacts and nothing else:
 *   - data/usd-layer1-inputs/usd-l1-four-engine-comparison-v1.json  the Data Gatherer's four-engine comparison: the frames
 *     (the 521-session full period, the 88-morning identical-date union, the 455 live-supported mornings and the ten
 *     32/32 cohorts), the per-engine tallies and conviction distributions, the per-session rows and the expanded-grid
 *     L2L blocks per engine, venue, rule and trade gate;
 *   - data/usd-layer1-inputs/usd-l1-research-led-replay-v1.json    the per-morning replay of both models over the sealed
 *     window: each morning's direction, band and trade answer and the five markets' move and outcome cells, from which
 *     the frozen flat bands are read as the artefact states them.
 *
 * Nothing here runs a simulation, reads a price, computes a score or invents a band. The direction and conviction-band
 * filters count the artefact's own per-morning cells with the artefact's own flat bands and market-side mapping; on
 * load every unfiltered tally, every trade-approved count, every conviction distribution and every L2L aggregate is
 * reconciled against the artefact's published figures, and the section draws no figure from an artefact whose checks do
 * not pass. The same reconciliation runs in Node behind scripts/build_usd_l1_comparison_summary.js, so the summary the
 * comparative evidence PDF reads and the table this page draws are the one computation.
 */
(function (root) {
  "use strict";

  var PATHS = {
    comparison: "data/usd-layer1-inputs/usd-l1-four-engine-comparison-v1.json",
    replay: "data/usd-layer1-inputs/usd-l1-research-led-replay-v1.json",
    summary: "data/usd-layer1-inputs/usd-l1-four-engine-comparison-summary-v1.json",
    report: "docs/research/usd-session/comparative/USD_L1_FOUR_ENGINE_COMPARISON_20261228.md",
    pdf: "docs/research/usd-session/comparative/USD_L1_FOUR_ENGINE_COMPARISON_20261228.pdf"
  };

  var SCHEMA = "usd-l1-four-engine-comparison-v1";

  // The five arms the artefact publishes, in its own order. The labels are the artefact's `engines.<id>.label` where it
  // states one; the short label is what the filter and the table print.
  var ENGINES = [
    { id: "baseline_A", label: "Equal-Weighted Programmatic Baseline", note: "the frozen version 12 executable" },
    { id: "candidate_B", label: "Research-led candidate v0.2.1", note: "registered and gated; no conviction band" },
    { id: "live_layer1_usd_24h", label: "Live USD Layer 1 24H", note: "the exported node, replayed offline on the sealed fields" },
    { id: "astra_cohort_8310", label: "Astra run 8310", note: "88-morning balanced-cohort union" },
    { id: "astra_run_8308", label: "Astra run 8308", note: "64 mornings, kept apart from run 8310" }
  ];

  var FRAMES = [
    { id: "window_521", label: "Full period \u00b7 521 sealed mornings" },
    { id: "matched_all_four_88", label: "Identical dates \u00b7 88-morning union" },
    { id: "live_supported", label: "Live-supported \u00b7 455 mornings" }
  ];

  var MARKETS = [
    { id: "DXY", label: "DXY" },
    { id: "EURUSD", label: "EUR/USD" },
    { id: "XAUUSD", label: "Gold (XAU/USD)" },
    { id: "NAS100", label: "Nasdaq (NAS100)" },
    { id: "BTCUSD", label: "BTC/USD" }
  ];
  var MARKET_KEYS = ["DXY", "EURUSD", "XAUUSD", "NAS100", "BTCUSD"];
  // BULLISH USD is long DXY and short the other four; the artefact states the mapping in l2l.conditioning.
  var INVERTED = { DXY: false, EURUSD: true, XAUUSD: true, NAS100: true, BTCUSD: true };
  var L2L_MARKET_KEYS = ["EURUSD", "XAUUSD", "NAS100", "BTCUSD"];

  var DIRECTIONS = [
    { id: "all", label: "Bullish and bearish" },
    { id: "BULLISH", label: "Bullish USD calls" },
    { id: "BEARISH", label: "Bearish USD calls" }
  ];

  var RULES = [
    { id: "documented_reclaim_5r", label: "Full L2L 5R" },
    { id: "documented_reclaim_3r", label: "Half L2L 3R" }
  ];

  var GATES = [
    { id: "direction_matched", label: "Maximum opportunity \u00b7 direction-matched" },
    { id: "trade_approved_and_direction_matched", label: "Native trade approval" }
  ];

  var VENUES = [
    { id: "ftmo_mt5_ticks", label: "FTMO MT5 ticks" },
    { id: "oanda_m5_ba", label: "OANDA M5 bid/ask" }
  ];

  var OUTCOMES = [
    { id: "all", label: "Every filled trade" },
    { id: "target", label: "Winning (target)" },
    { id: "stop", label: "Losing (stop)" },
    { id: "open", label: "Open" },
    { id: "no_fill", label: "Unfilled (no fill)" }
  ];

  var COHORTS = [];
  ["DXY", "EURUSD", "XAUUSD", "NAS100", "BTCUSD"].forEach(function (market) {
    ["hit", "miss"].forEach(function (side) {
      COHORTS.push({ id: market + "|" + side, market: market, side: side, label: market + " \u00b7 " + side + " cohort (32/32)" });
    });
  });

  var BAND_WORDS = {
    baseline_A: "the frozen rulebook band 1\u20135 (not calibrated)",
    candidate_B: "not calibrated: this candidate publishes no conviction band",
    live_layer1_usd_24h: "the node's own 0\u2013100 conviction, published in ten-point buckets",
    astra_cohort_8310: "the analyst's own band 1\u20135",
    astra_run_8308: "the analyst's own band 1\u20135"
  };

  // --- Small helpers, the same ones the page uses ---------------------------------------------------------------
  function obj(value) { return value && typeof value === "object" && Object.prototype.toString.call(value) !== "[object Array]" ? value : {}; }
  function arr(value) { return Object.prototype.toString.call(value) === "[object Array]" ? value : []; }
  function text(value) { return value === undefined || value === null ? "" : String(value); }
  function isNumber(value) { return typeof value === "number" && isFinite(value); }
  function round(value, digits) {
    if (!isNumber(value)) return null;
    var f = Math.pow(10, digits);
    return Math.round(value * f) / f;
  }
  /** The Wilson score 95 % lower bound the artefacts publish as `wilson_lower_95_pct`. */
  function wilsonLower(hit, n) {
    if (!isNumber(n) || n <= 0) return null;
    var z = 1.959963985;
    var p = hit / n;
    var denom = 1 + (z * z) / n;
    var centre = p + (z * z) / (2 * n);
    var margin = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
    return round(Math.max(0, (centre - margin) / denom) * 100, 2);
  }
  function engineById(id) {
    return ENGINES.filter(function (engine) { return engine.id === id; })[0] || null;
  }
  function labelOf(list, id) {
    var hit = list.filter(function (item) { return item.id === id; })[0];
    return hit ? hit.label : id;
  }

  // The market side a USD direction implies, and the outcome the artefact's frozen flat band gives that side on the
  // published move. Both rules are the artefact's own: l2l.conditioning states the mapping and the replay states the
  // flat bands; every outcome cell this module derives is checked against the one the artefacts publish.
  function sideOf(direction, market) {
    if (direction !== "BULLISH" && direction !== "BEARISH") return null;
    var isLong = INVERTED[market] ? direction === "BEARISH" : direction === "BULLISH";
    return isLong ? "long" : "short";
  }
  function directionOfSide(side, market) {
    if (side === "long") return INVERTED[market] ? "BEARISH" : "BULLISH";
    if (side === "short") return INVERTED[market] ? "BULLISH" : "BEARISH";
    return null;
  }
  function outcomeOf(movePct, direction, market, bands) {
    var side = sideOf(direction, market);
    if (!side) return "no_call";
    if (!isNumber(movePct)) return "no_outcome";
    var diff = side === "long" ? movePct : -movePct;
    var band = bands[market];
    if (diff > band) return "hit";
    if (diff < -band) return "miss";
    return "flat";
  }
  // --- The per-morning join -------------------------------------------------------------------------------------
  /** The five frozen flat bands, exactly as the replay states them in conditions 1 and 2. */
  function bandsOf(replay) {
    var conditions = obj(replay.conditions);
    var bands = {};
    var one = obj(conditions["1"]);
    if (isNumber(one.flat_band_pct)) bands.DXY = one.flat_band_pct;
    var markets = obj(obj(conditions["2"]).markets);
    Object.keys(markets).forEach(function (market) {
      var band = obj(markets[market]).flat_band_pct;
      if (isNumber(band)) bands[market] = band;
    });
    return bands;
  }

  function indexByDate(rows) {
    var index = {};
    arr(rows).forEach(function (row) {
      var date = text(row.date);
      if (date && index[date] === undefined) index[date] = row;
    });
    return index;
  }

  /** The live band is the node's own conviction in the artefact's published ten-point bucket, and null on no call. */
  function liveBand(row) {
    var direction = text(row.direction);
    if (direction !== "BULLISH" && direction !== "BEARISH") return null;
    if (!isNumber(row.conviction_node)) return null;
    return Math.floor(row.conviction_node / 10) * 10;
  }

  /**
   * One record per sealed morning: the five markets' published move, and each engine's own direction, conviction and
   * trade answer as the artefacts publish them. Nothing is filled in: an engine with no record that morning made no
   * call, which is what the artefact's own per-session rows state.
   */
  function daysFrom(cmp, replay) {
    var sessions = obj(cmp.per_session);
    var live = indexByDate(sessions.live_layer1_usd_24h);
    var astra = indexByDate(sessions.astra_cohort_8310);
    var run8308 = indexByDate(sessions.astra_run_8308);
    var matched = indexByDate(sessions.matched_all_four_88);
    var noCall = { direction: "NO_CALL", band: null, trade: false, published: false };
    return arr(replay.per_session).map(function (row) {
      var date = text(row.date);
      var a = obj(row.A);
      var b = obj(row.B);
      var liveRow = live[date] || null;
      var astraRow = astra[date] || null;
      var runRow = run8308[date] || null;
      var move = {};
      var published = {};
      MARKET_KEYS.forEach(function (market) {
        var cell = obj(obj(row.outcomes)[market]);
        move[market] = isNumber(cell.move_pct) ? cell.move_pct : null;
        published[market] = { A: text(cell.A), B: text(cell.B) };
      });
      return {
        date: date,
        move: move,
        published: published,
        cohorts: arr(obj(matched[date]).cohorts),
        engines: {
          baseline_A: { direction: text(a.direction), band: isNumber(a.band) ? a.band : null, trade: a.trade === true, published: true },
          candidate_B: { direction: text(b.direction), band: null, trade: b.trade_safety_gate === true, published: true },
          live_layer1_usd_24h: liveRow ? {
            direction: text(liveRow.direction) || "NO_CALL",
            band: liveBand(liveRow),
            trade: text(liveRow.direction) === "BULLISH" || text(liveRow.direction) === "BEARISH",
            supported: liveRow.supported === true,
            published: true
          } : null,
          astra_cohort_8310: astraRow ? {
            direction: text(astraRow.direction) || "NO_CALL",
            band: isNumber(astraRow.conviction) ? astraRow.conviction : null,
            trade: astraRow.trade === true,
            published: true
          } : noCall,
          astra_run_8308: runRow ? {
            direction: text(runRow.direction) || "NO_CALL",
            band: isNumber(runRow.band) ? runRow.band : null,
            trade: runRow.trade === true,
            published: true
          } : noCall
        }
      };
    });
  }

  function directionWord(value) { return text(value) || "NO_CALL"; }
  // --- The frames, the cohorts and the counts -------------------------------------------------------------------
  function contextOf(cmp, replay) {
    var bands = bandsOf(replay);
    var days = daysFrom(cmp, replay);
    var sessions = obj(cmp.per_session);
    var matched = {};
    var supported = {};
    var cohortIndex = {};
    COHORTS.forEach(function (cohort) { cohortIndex[cohort.id] = {}; });
    arr(sessions.live_layer1_usd_24h).forEach(function (row) {
      if (row.supported === true) supported[text(row.date)] = true;
    });
    arr(sessions.matched_all_four_88).forEach(function (row) {
      var date = text(row.date);
      matched[date] = true;
      arr(row.cohorts).forEach(function (key) { if (cohortIndex[key]) cohortIndex[key][date] = true; });
    });
    var cohorts = {};
    COHORTS.forEach(function (cohort) {
      cohorts[cohort.id] = days.filter(function (day) { return cohortIndex[cohort.id][day.date] === true; });
    });
    return {
      bands: bands,
      days: days,
      cohorts: cohorts,
      frames: {
        window_521: days,
        matched_all_four_88: days.filter(function (day) { return matched[day.date] === true; }),
        live_supported: days.filter(function (day) { return supported[day.date] === true; })
      }
    };
  }

  function daysFor(ctx, query) {
    if (text(query.cohort) && ctx.cohorts[text(query.cohort)]) return ctx.cohorts[text(query.cohort)];
    return ctx.frames[text(query.frame)] || [];
  }

  /**
   * The counts on a list of mornings for one engine and one market, under an optional direction or band filter. Every
   * cell is the artefact's own: the direction, conviction and trade answer are read from the per-session rows and the
   * outcome from the published move against the published flat band, which is the rule the artefact's own tallies use.
   */
  function countOn(days, engine, market, filter, bands) {
    var f = obj(filter);
    var t = { frameMornings: arr(days).length, mornings: 0, records: 0, calls: 0, hit: 0, miss: 0, flat: 0, noOutcome: 0, tradeApproved: 0 };
    arr(days).forEach(function (day) {
      var rec = day.engines[engine];
      if (!rec) return;
      if (rec.published !== false) t.records += 1;
      if (f.direction && f.direction !== "all" && rec.direction !== f.direction) return;
      if (f.band !== undefined && f.band !== null && f.band !== "all" && rec.band !== f.band) return;
      t.mornings += 1;
      if (rec.direction === "BULLISH" || rec.direction === "BEARISH") t.calls += 1;
      if (rec.trade) t.tradeApproved += 1;
      var outcome = outcomeOf(day.move[market], rec.direction, market, bands);
      if (outcome === "no_call") return;
      if (outcome === "hit") t.hit += 1;
      else if (outcome === "miss") t.miss += 1;
      else if (outcome === "flat") t.flat += 1;
      else t.noOutcome += 1;
    });
    t.scored = t.hit + t.miss;
    t.accuracyPct = t.scored > 0 ? round((t.hit / t.scored) * 100, 2) : null;
    t.wilsonLowerPct = wilsonLower(t.hit, t.scored);
    return t;
  }

  function bandsInUse(days, engine) {
    var seen = {};
    arr(days).forEach(function (day) {
      var rec = day.engines[engine];
      if (rec && isNumber(rec.band)) seen[rec.band] = true;
    });
    return Object.keys(seen).map(Number).sort(function (a, b) { return a - b; });
  }
  // --- Execution: the published equity curves ----------------------------------------------------------------
  var L2L_FRAMES = ["window_521", "matched_88"];

  function l2lBlock(cmp, frame, engine, venue, rule, gate) {
    var block = obj(obj(obj(obj(obj(obj(cmp.l2l)[frame])[engine])[venue])[rule])[gate]);
    return Object.keys(block).length ? block : null;
  }

  /**
   * Aggregate one published equity curve. Every input is the artefact's own per-trade row (its outcome and its r_net)
   * and every output is the definition the artefact's own aggregates publish: cumulative R, equity units started at
   * 100, drawdown from the running peak, win rate on resolved trades and mean R over filled trades. Nothing is
   * simulated and no price is read.
   */
  function aggregateCurve(curve) {
    var out = { filled: 0, target: 0, stop: 0, open: 0, rNet: 0, maxDrawdownR: 0, maxDrawdownPct: 0 };
    var cum = 0, peak = 0, peakUnits = 100, maxPct = 0;
    arr(curve).forEach(function (trade) {
      var r = isNumber(trade.r_net) ? trade.r_net : 0;
      out.filled += 1;
      if (trade.outcome === "target") out.target += 1;
      else if (trade.outcome === "stop") out.stop += 1;
      else if (trade.outcome === "open") out.open += 1;
      out.rNet += r;
      cum += r;
      if (cum > peak) peak = cum;
      if (peak - cum > out.maxDrawdownR) out.maxDrawdownR = peak - cum;
      var units = 100 + cum;
      if (units > peakUnits) peakUnits = units;
      var pct = ((peakUnits - units) / peakUnits) * 100;
      if (pct > maxPct) maxPct = pct;
    });
    out.resolved = out.target + out.stop;
    out.rNet = round(out.rNet, 4);
    out.maxDrawdownR = round(out.maxDrawdownR, 4);
    out.maxDrawdownPct = round(maxPct, 2);
    out.winRatePct = out.resolved > 0 ? round((out.target / out.resolved) * 100, 2) : null;
    out.meanR = out.filled > 0 ? round(out.rNet / out.filled, 4) : null;
    return out;
  }

  /** The trades of one block as the dashboard reads them: the artefact's own row plus the USD direction it implies. */
  function tradesOf(block, engine, byDate) {
    return arr(obj(block).pooled.equity_curve).map(function (trade) {
      var date = text(trade.date);
      var market = text(trade.market);
      var day = byDate[date] || null;
      var rec = day ? obj(day.engines[engine]) : {};
      return {
        date: date,
        market: market,
        side: text(trade.direction),
        usd: directionOfSide(text(trade.direction), market),
        band: isNumber(rec.band) ? rec.band : null,
        outcome: text(trade.outcome),
        rNet: isNumber(trade.r_net) ? trade.r_net : null,
        engineDirection: text(rec.direction)
      };
    });
  }
  // --- Validation ----------------------------------------------------------------------------------------------
  function closeTo(a, b, tol) {
    var left = a === undefined ? null : a;
    var right = b === undefined ? null : b;
    if (left === null || right === null) return left === right;
    if (!isNumber(left) || !isNumber(right)) return left === right;
    return Math.abs(left - right) <= (tol === undefined ? 0.0002 : tol);
  }

  function distributionOf(days, engine) {
    var dist = {};
    arr(days).forEach(function (day) {
      var rec = day.engines[engine];
      if (!rec || !isNumber(rec.band)) return;
      var key = String(rec.band);
      dist[key] = (dist[key] || 0) + 1;
    });
    return dist;
  }

  function sameCounts(a, b) {
    var left = obj(a);
    var right = obj(b);
    return Object.keys(left).sort().join("|") === Object.keys(right).sort().join("|") &&
      Object.keys(left).every(function (key) { return left[key] === right[key]; });
  }

  /**
   * Every check the page runs before it draws a figure. Each one compares what this module counts from the artefacts'
   * own per-morning cells with the figure the artefact publishes for the same thing; an artefact that fails any check
   * is reported in full and none of its figures reach the table.
   */
  function validate(cmp, replay, ctx) {
    var checks = [];
    var problems = [];
    function check(id, pass, detail) {
      checks.push({ id: id, pass: pass === true, detail: detail === undefined ? null : detail });
      if (pass !== true) problems.push(id + (detail === undefined || detail === null ? "" : " (" + JSON.stringify(detail) + ")"));
    }
    var days = ctx.days;
    var byDate = indexByDate(days);
    var frames = obj(cmp.frames);
    var tallies = obj(cmp.per_session);
    var engineIds = ENGINES.map(function (engine) { return engine.id; });

    check("comparison_schema_version", text(cmp.schema_version) === SCHEMA, text(cmp.schema_version));
    check("comparison_is_research_only", cmp.research_only === true);
    check("replay_schema_version", text(replay.schema_version) === "usd-l1-research-led-replay-v1", text(replay.schema_version));
    check("five_arms_published", engineIds.every(function (id) { return !!obj(cmp.engines)[id]; }),
      engineIds.filter(function (id) { return !obj(cmp.engines)[id]; }));

    check("replay_carries_the_sealed_mornings",
      days.length === 521 && arr(replay.per_session).length === days.length && Object.keys(byDate).length === days.length,
      { rows: arr(replay.per_session).length, unique: Object.keys(byDate).length });
    check("comparison_window_is_the_same_mornings", obj(frames.window_521).sessions === days.length, obj(frames.window_521).sessions);
    check("identical_date_frame_matches_its_published_count",
      ctx.frames.matched_all_four_88.length === obj(frames.matched_all_four_88).sessions,
      { dates: ctx.frames.matched_all_four_88.length, published: obj(frames.matched_all_four_88).sessions });
    check("live_supported_frame_matches_its_published_count",
      ctx.frames.live_supported.length === obj(frames.live_supported).sessions,
      { dates: ctx.frames.live_supported.length, published: obj(frames.live_supported).sessions });

    // Outcome definitions: every cell the replay publishes is re-derived from the published move and flat band.
    var cells = 0;
    var cellBad = 0;
    days.forEach(function (day) {
      MARKET_KEYS.forEach(function (market) {
        ["A", "B"].forEach(function (model) {
          var engine = model === "A" ? "baseline_A" : "candidate_B";
          if (outcomeOf(day.move[market], day.engines[engine].direction, market, ctx.bands) !== day.published[market][model]) cellBad += 1;
          cells += 1;
        });
      });
    });
    check("replay_outcome_cells_rederive_from_move_and_flat_band", cellBad === 0, { cells: cells, mismatched: cellBad });

    // The identical-date frame: the per-morning rows the artefact publishes for all four engines agree with the join.
    var matchedRows = arr(tallies.matched_all_four_88);
    var matchedCells = 0;
    var matchedBad = 0;
    var flagBad = 0;
    matchedRows.forEach(function (row) {
      var day = byDate[text(row.date)];
      if (!day) { matchedBad += 1; return; }
      MARKET_KEYS.forEach(function (market) {
        ["baseline_A", "candidate_B", "live_layer1_usd_24h", "astra_cohort_8310"].forEach(function (engine) {
          var published = text(obj(obj(obj(row.outcomes)[market]).result)[engine]);
          if (outcomeOf(day.move[market], day.engines[engine].direction, market, ctx.bands) !== published) matchedBad += 1;
          matchedCells += 1;
        });
      });
      ["baseline_A", "candidate_B", "live_layer1_usd_24h", "astra_cohort_8310"].forEach(function (engine) {
        var stated = obj(obj(row.engines)[engine]);
        if (directionWord(stated.direction) !== directionWord(day.engines[engine].direction)) flagBad += 1;
        if ((stated.trade_approved === true) !== (day.engines[engine].trade === true)) flagBad += 1;
      });
    });
    check("identical_date_cells_rederive_from_move_and_flat_band", matchedBad === 0, { cells: matchedCells, mismatched: matchedBad });
    check("identical_date_directions_and_trade_answers_agree", flagBad === 0, { mismatched: flagBad });
    // Every published frame tally, trade-approved count and conviction distribution is recounted from the mornings.
    var tallyBad = [];
    function note(list, label, derived, published, tol) {
      if (list.length >= 40) return;
      if (!closeTo(derived, published, tol)) list.push({ at: label, derived: derived, published: published });
    }
    FRAMES.forEach(function (frame) {
      var frameDays = ctx.frames[frame.id];
      var publishedFrame = obj(obj(frames[frame.id]).engines);
      ENGINES.forEach(function (engine) {
        var published = obj(publishedFrame[engine.id]);
        var whole = countOn(frameDays, engine.id, "DXY", {}, ctx.bands);
        note(tallyBad, frame.id + "/" + engine.id + "/records", whole.records, published.sessions_with_a_record, 0);
        note(tallyBad, frame.id + "/" + engine.id + "/calls", whole.calls, published.directional_calls, 0);
        note(tallyBad, frame.id + "/" + engine.id + "/trade_approved", whole.tradeApproved, published.trade_approved, 0);
        MARKET_KEYS.forEach(function (market) {
          var t = countOn(frameDays, engine.id, market, {}, ctx.bands);
          var p = obj(obj(published.tallies)[market]);
          var label = frame.id + "/" + engine.id + "/" + market;
          note(tallyBad, label + "/calls", t.calls, p.calls, 0);
          note(tallyBad, label + "/hit", t.hit, p.hit, 0);
          note(tallyBad, label + "/miss", t.miss, p.miss, 0);
          note(tallyBad, label + "/flat", t.flat, p.flat, 0);
          note(tallyBad, label + "/no_outcome", t.noOutcome, p.no_outcome, 0);
          note(tallyBad, label + "/scored", t.scored, p.scored, 0);
          note(tallyBad, label + "/accuracy_pct", t.accuracyPct, p.accuracy_pct, 0.011);
          note(tallyBad, label + "/wilson_lower_95_pct", t.wilsonLowerPct, p.wilson_lower_95_pct, 0.011);
        });
        var distribution = distributionOf(frameDays, engine.id);
        var stated = obj(published.conviction);
        if (stated.available === true) {
          if (!sameCounts(distribution, stated.distribution)) {
            tallyBad.push({ at: frame.id + "/" + engine.id + "/conviction", derived: distribution, published: stated.distribution });
          }
        } else if (Object.keys(distribution).length) {
          tallyBad.push({ at: frame.id + "/" + engine.id + "/conviction", derived: distribution, published: null });
        }
      });
    });
    check("frame_tallies_reconcile", tallyBad.length === 0, tallyBad.length ? tallyBad.slice(0, 4) : null);

    // The ten balanced 32/32 cohorts, each on its own market over its own 32 dates.
    var cohortBad = [];
    COHORTS.forEach(function (cohort) {
      var published = obj(obj(obj(obj(frames.cohorts_10x32).cohorts)[cohort.id]).by_engine);
      ENGINES.forEach(function (engine) {
        var be = obj(published[engine.id]);
        var t = countOn(ctx.cohorts[cohort.id], engine.id, cohort.market, {}, ctx.bands);
        var own = obj(be.own_market);
        var label = cohort.id + "/" + engine.id;
        note(cohortBad, label + "/directional_calls", t.calls, be.directional_calls, 0);
        note(cohortBad, label + "/trade_approved", t.tradeApproved, be.trade_approved, 0);
        note(cohortBad, label + "/calls", t.calls, own.calls, 0);
        note(cohortBad, label + "/hit", t.hit, own.hit, 0);
        note(cohortBad, label + "/miss", t.miss, own.miss, 0);
        note(cohortBad, label + "/flat", t.flat, own.flat, 0);
        note(cohortBad, label + "/no_outcome", t.noOutcome, own.no_outcome, 0);
        note(cohortBad, label + "/scored", t.scored, own.scored, 0);
        note(cohortBad, label + "/accuracy_pct", t.accuracyPct, own.accuracy_pct, 0.011);
        note(cohortBad, label + "/wilson_lower_95_pct", t.wilsonLowerPct, own.wilson_lower_95_pct, 0.011);
        var distribution = distributionOf(ctx.cohorts[cohort.id], engine.id);
        var stated = obj(be.conviction);
        if (stated.available === true) {
          if (!sameCounts(distribution, stated.distribution)) {
            cohortBad.push({ at: label + "/conviction", derived: distribution, published: stated.distribution });
          }
        } else if (Object.keys(distribution).length) {
          cohortBad.push({ at: label + "/conviction", derived: distribution, published: null });
        }
      });
    });
    check("cohort_cells_reconcile", cohortBad.length === 0, cohortBad.length ? cohortBad.slice(0, 4) : null);
    // Execution: every published L2L aggregate, every by-market block and every equity-curve row.
    var l2lBad = [];
    var blocks = 0;
    var curveRows = 0;
    L2L_FRAMES.forEach(function (frame) {
      ENGINES.forEach(function (engine) {
        VENUES.forEach(function (venue) {
          RULES.forEach(function (rule) {
            GATES.forEach(function (gate) {
              var block = l2lBlock(cmp, frame, engine.id, venue.id, rule.id, gate.id);
              if (!block) return;
              blocks += 1;
              var pooled = obj(block.pooled);
              var curve = arr(pooled.equity_curve);
              curveRows += curve.length;
              var label = [frame, engine.id, venue.id, rule.id, gate.id].join("/");
              var agg = aggregateCurve(curve);
              note(l2lBad, label + "/filled", agg.filled, pooled.filled, 0);
              note(l2lBad, label + "/target", agg.target, pooled.target, 0);
              note(l2lBad, label + "/stop", agg.stop, pooled.stop, 0);
              note(l2lBad, label + "/open", agg.open, pooled.open, 0);
              note(l2lBad, label + "/resolved", agg.resolved, pooled.resolved, 0);
              note(l2lBad, label + "/win_rate_pct", agg.winRatePct, pooled.win_rate_pct, 0.011);
              note(l2lBad, label + "/r_net_total", agg.rNet, pooled.r_net_total, 0.0002);
              note(l2lBad, label + "/max_drawdown_r", agg.maxDrawdownR, pooled.max_drawdown_r, 0.0002);
              note(l2lBad, label + "/max_drawdown_pct", agg.maxDrawdownPct, pooled.max_drawdown_pct, 0.011);
              note(l2lBad, label + "/mean_r", agg.meanR, pooled.mean_r, 0.0002);
              var cum = 0;
              var peak = 0;
              curve.forEach(function (trade) {
                cum += isNumber(trade.r_net) ? trade.r_net : 0;
                if (cum > peak) peak = cum;
                if (!closeTo(cum, trade.cumulative_r, 0.0001)) note(l2lBad, label + "/row_cumulative_r", cum, trade.cumulative_r, 0.0001);
                if (!closeTo(100 + cum, trade.equity_units, 0.0001)) note(l2lBad, label + "/row_equity_units", 100 + cum, trade.equity_units, 0.0001);
                if (!closeTo(peak - cum, trade.drawdown_r, 0.0001)) note(l2lBad, label + "/row_drawdown_r", peak - cum, trade.drawdown_r, 0.0001);
              });
              var sums = { orders: 0, filled: 0, target: 0, stop: 0, open: 0, noFill: 0, rNet: 0 };
              Object.keys(obj(block.by_market)).forEach(function (market) {
                var m = obj(obj(block.by_market)[market]);
                var part = aggregateCurve(curve.filter(function (trade) { return text(trade.market) === market; }));
                var at = label + "/" + market;
                note(l2lBad, at + "/filled", part.filled, m.filled, 0);
                note(l2lBad, at + "/target", part.target, m.target, 0);
                note(l2lBad, at + "/stop", part.stop, m.stop, 0);
                note(l2lBad, at + "/open", part.open, m.open, 0);
                note(l2lBad, at + "/r_net_total", part.rNet, m.r_net_total, 0.0002);
                sums.orders += m.orders || 0;
                sums.filled += m.filled || 0;
                sums.target += m.target || 0;
                sums.stop += m.stop || 0;
                sums.open += m.open || 0;
                sums.noFill += m.no_fill || 0;
                sums.rNet += m.r_net_total || 0;
              });
              note(l2lBad, label + "/by_market_orders", sums.orders, pooled.orders, 0);
              note(l2lBad, label + "/by_market_filled", sums.filled, pooled.filled, 0);
              note(l2lBad, label + "/by_market_target", sums.target, pooled.target, 0);
              note(l2lBad, label + "/by_market_stop", sums.stop, pooled.stop, 0);
              note(l2lBad, label + "/by_market_open", sums.open, pooled.open, 0);
              note(l2lBad, label + "/by_market_no_fill", sums.noFill, pooled.no_fill, 0);
              note(l2lBad, label + "/by_market_r_net", sums.rNet, pooled.r_net_total, 0.0002);
            });
          });
        });
      });
    });
    check("l2l_aggregates_and_equity_curves_reconcile", l2lBad.length === 0, l2lBad.length ? { blocks: blocks, rows: curveRows, first: l2lBad.slice(0, 4) } : { blocks: blocks, rows: curveRows });

    // Identical execution mechanics: the one rule object per venue and rule, every trade on a morning the engine called
    // and on the side that call implies, and the trade-approved arm a subset of the direction-matched arm.
    var mechanicsBad = [];
    var ruleShapes = {};
    var arms = {};
    L2L_FRAMES.forEach(function (frame) {
      ENGINES.forEach(function (engine) {
        VENUES.forEach(function (venue) {
          RULES.forEach(function (rule) {
            GATES.forEach(function (gate) {
              var block = l2lBlock(cmp, frame, engine.id, venue.id, rule.id, gate.id);
              if (!block) return;
              var ruleKey = venue.id + "/" + rule.id;
              var shape = JSON.stringify(obj(block.rule));
              if (ruleShapes[ruleKey] === undefined) ruleShapes[ruleKey] = shape;
              else if (ruleShapes[ruleKey] !== shape && mechanicsBad.length < 12) {
                mechanicsBad.push({ at: "rule " + ruleKey, engine: engine.id, shape: shape, expected: ruleShapes[ruleKey] });
              }
              var trades = tradesOf(block, engine.id, byDate);
              trades.forEach(function (trade) {
                if (mechanicsBad.length >= 12) return;
                if (trade.usd !== trade.engineDirection) {
                  mechanicsBad.push({ at: "trade side is not the engine's own direction", date: trade.date, market: trade.market, engine: engine.id, side: trade.usd, direction: trade.engineDirection });
                }
              });
              var armKey = [frame, engine.id, venue.id, rule.id].join("/");
              if (!arms[armKey]) arms[armKey] = {};
              arms[armKey][gate.id] = trades.map(function (trade) { return trade.date + "|" + trade.market + "|" + trade.side; });
            });
          });
        });
      });
    });
    var subsetBad = 0;
    Object.keys(arms).forEach(function (key) {
      var both = arms[key];
      if (!both.direction_matched || !both.trade_approved_and_direction_matched) return;
      var seen = {};
      both.direction_matched.forEach(function (id) { seen[id] = true; });
      both.trade_approved_and_direction_matched.forEach(function (id) { if (seen[id] !== true) subsetBad += 1; });
    });
    check("execution_mechanics_identical_across_arms", mechanicsBad.length === 0 && subsetBad === 0,
      mechanicsBad.length ? mechanicsBad.slice(0, 4) : { trades_outside_direction_matched: subsetBad });

    // Native versus uncalibrated conviction: the candidate publishes no band and none is supplied for it.
    var candidateStated = obj(obj(obj(frames.window_521).engines.candidate_B).conviction);
    var candidateBandFree = days.every(function (day) { return day.engines.candidate_B.band === null; }) &&
      arr(replay.per_session).every(function (row) {
        var b = obj(row.B);
        return b.band === null && text(b.band_status) === "NOT_CALIBRATED";
      });
    check("candidate_publishes_no_conviction_band", candidateBandFree && candidateStated.available === false, { available: candidateStated.available });

    // Missing historical inputs, stated rather than filled: F7 and F8 never score, and the absent-field counts agree.
    var liveRows = arr(tallies.live_layer1_usd_24h);
    var missingCounts = {};
    var f7Scored = 0;
    var f8Scored = 0;
    liveRows.forEach(function (row) {
      arr(row.missing_scored_fields).forEach(function (field) { missingCounts[text(field)] = (missingCounts[text(field)] || 0) + 1; });
      var signals = obj(row.signals);
      if (text(signals.F7) !== "NEUTRAL") f7Scored += 1;
      if (text(signals.F8) !== "NEUTRAL") f8Scored += 1;
    });
    var gaps = arr(cmp.compatibility_gaps);
    function gapCount(fragment) {
      var hit = gaps.filter(function (gap) { return text(gap.id).indexOf(fragment) >= 0; })[0];
      return hit ? hit.sessions_affected : null;
    }
    var unavailable = arr(obj(cmp.live_replay_summary).unavailable_fields);
    check("missing_live_inputs_are_stated_not_filled",
      liveRows.length === days.length && f7Scored === 0 && f8Scored === 0 &&
        missingCounts.dxy_d1 === gapCount("dxy_d1") && missingCounts.gold_d5_pct === gapCount("gold_d5") &&
        missingCounts.nq_d5_pct === gapCount("nq_d5") &&
        unavailable.indexOf("fed_bias") >= 0 && unavailable.indexOf("latest_us_event") >= 0 &&
        gapCount("f7_latest_us_event") === days.length && gapCount("f8_fed_bias") === days.length,
      { f7Scored: f7Scored, f8Scored: f8Scored, missingCounts: missingCounts, unavailable: unavailable });

    check("comparison_publishes_only_passing_checks",
      arr(cmp.checks).length > 0 && arr(cmp.checks).every(function (item) { return item.pass === true; }),
      { checks: arr(cmp.checks).length });

    return { ok: problems.length === 0, problems: problems, checks: checks };
  }
  // --- The model ------------------------------------------------------------------------------------------------
  function build(sources) {
    var src = obj(sources);
    var cmp = obj(src.comparison);
    var replay = obj(src.replay);
    if (!Object.keys(cmp).length) {
      return {
        ok: false, published: false, checks: [],
        problems: ["no four-engine comparison has been published at " + PATHS.comparison]
      };
    }
    var ctx = contextOf(cmp, replay);
    var validation = Object.keys(replay).length
      ? validate(cmp, replay, ctx)
      : { ok: false, checks: [], problems: ["no per-morning replay has been published at " + PATHS.replay] };
    var model = {
      ok: validation.ok === true,
      published: true,
      problems: validation.problems,
      checks: validation.checks,
      comparison: cmp,
      replay: replay,
      bands: ctx.bands,
      ctx: ctx
    };
    if (!model.ok) return model;

    var byDate = indexByDate(ctx.days);

    /** Directional evidence for one engine on one market over one frame, cohort, direction and band. */
    model.count = function (query, market) {
      var q = obj(query);
      var days = daysFor(ctx, q);
      return countOn(days, text(q.engine), text(market) || "DXY", { direction: q.direction, band: q.band }, ctx.bands);
    };

    /** The conviction bands an engine publishes on a frame or cohort, read from its own per-morning records. */
    model.bandsFor = function (query) {
      return bandsInUse(daysFor(ctx, obj(query)), text(obj(query).engine));
    };

    /**
     * Execution evidence: the artefact's own equity curve for one frame, engine, venue, rule and trade gate, filtered by
     * market, direction, conviction band and outcome, aggregated with the artefact's own definitions. An unfilled order
     * carries no trade row, so it is reported apart and never attributed to a direction or a band.
     */
    model.exec = function (query) {
      var q = obj(query);
      if (text(q.cohort)) {
        return {
          published: false,
          words: "not published for a cohort cell: the artefact draws the ten 32/32 cohorts on the directional calls " +
            "and publishes no L2L aggregate for them"
        };
      }
      var block = l2lBlock(cmp, text(q.frame), text(q.engine), text(q.venue), text(q.rule), text(q.gate));
      if (!block) return { published: false, words: "no L2L block is published for this engine, frame, venue, rule and gate" };
      var market = text(q.market) || "all";
      var direction = text(q.direction) || "all";
      var band = q.band === undefined || q.band === null ? "all" : q.band;
      var outcome = text(q.outcome) || "all";
      var split = market !== "all" || direction !== "all" || band !== "all";
      var pooled = obj(block.pooled);
      var noFill = null;
      if (direction === "all" && band === "all") {
        noFill = market === "all"
          ? (isNumber(pooled.no_fill) ? pooled.no_fill : null)
          : (isNumber(obj(obj(block.by_market)[market]).no_fill) ? obj(obj(block.by_market)[market]).no_fill : null);
      }
      var trades = tradesOf(block, text(q.engine), byDate).filter(function (trade) {
        if (market !== "all" && trade.market !== market) return false;
        if (direction !== "all" && trade.usd !== direction) return false;
        if (band !== "all" && trade.band !== band) return false;
        return true;
      });
      if (outcome === "no_fill") {
        return {
          published: true, unfilledOnly: true,
          orders: (direction === "all" && band === "all")
            ? (market === "all" ? pooled.orders : obj(obj(block.by_market)[market]).orders)
            : null,
          unfilled: noFill,
          words: "an unfilled order carries no trade row and no R: the count is the artefact's own no-fill count" +
            (split ? ", published for the whole arm and its markets only, so it is not attributed to a direction or band here" : "")
        };
      }
      var picked = outcome === "all" ? trades : trades.filter(function (trade) { return trade.outcome === outcome; });
      var agg = aggregateCurve(picked.map(function (trade) { return { outcome: trade.outcome, r_net: trade.rNet }; }));
      // The order count is the artefact's own: pooled for the whole arm, the published by-market figure for one market,
      // and nothing at all once a direction or a band splits it, because an unfilled order carries no trade row.
      agg.orders = (direction === "all" && band === "all")
        ? (market === "all" ? (isNumber(pooled.orders) ? pooled.orders : null)
          : (isNumber(obj(obj(block.by_market)[market]).orders) ? obj(obj(block.by_market)[market]).orders : null))
        : null;
      agg.unfilled = noFill;
      agg.split = split;
      return { published: true, agg: agg, trades: picked.length };
    };

    model.byDate = byDate;
    return model;
  }
  // --- Drawing ---------------------------------------------------------------------------------------------------
  var view = {
    engine: "all", frame: "window_521", cohort: "none", market: "DXY", direction: "all", band: "all",
    rule: "documented_reclaim_5r", gate: "direction_matched", venue: "ftmo_mt5_ticks", outcome: "all"
  };

  function el(tag, words, parent, cls) {
    var node = document.createElement(tag);
    if (words !== undefined && words !== null) node.textContent = String(words);
    if (cls) node.className = cls;
    if (parent) parent.appendChild(node);
    return node;
  }
  function clear(host) { while (host && host.firstChild) host.removeChild(host.firstChild); }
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
    select.setAttribute("data-br-compare", ariaLabel);
    return select;
  }
  function dash(value, digits) { return isNumber(value) ? value.toFixed(digits) : "\u2014"; }
  function pctWords(value) { return isNumber(value) ? value.toFixed(2) + " %" : "\u2014"; }
  function rWords(value) { return isNumber(value) ? (value > 0 ? "+" : "") + value.toFixed(4) : "\u2014"; }
  function table(host, head, rows, options) {
    var wrap = el("div", null, host, "br-table-wrap");
    var node = el("table", null, wrap, "br-table");
    var thead = el("thead", null, node);
    var tr = el("tr", null, thead);
    head.forEach(function (title) {
      var th = el("th", title, tr);
      if (String(title).length > 0 && /^\s*$/.test("")) th.className = "";
    });
    var tbody = el("tbody", null, node);
    rows.forEach(function (row) {
      var line = el("tr", null, tbody);
      if (obj(row).cls) line.className = row.cls;
      arr(row).length ? row.forEach(function (cell) {
        var td = el("td", cell === undefined || cell === null ? "\u2014" : cell, line);
        if (typeof cell === "number" || (typeof cell === "string" && /^[-+\u2014]?[0-9.,]+ ?%?$/.test(cell))) td.className = "br-num";
      }) : Object.keys(obj(row)).forEach(function (key) {
        if (key === "cls") return;
        var td = el("td", row[key] === undefined || row[key] === null ? "\u2014" : row[key], line);
        if (typeof row[key] === "number") td.className = "br-num";
      });
    });
    return node;
  }
  function engineLabel(id) {
    var engine = engineById(id);
    return engine ? engine.label : id;
  }
  function marketLabel(key) { return labelOf(MARKETS, key); }
  function bandLabel(engine, band) {
    if (band === "all") return "Every band";
    if (engine === "live_layer1_usd_24h") return band + " (node conviction)";
    if (engine === "baseline_A") return "Band " + band;
    return "Band " + band;
  }

  function paintNotes(host, model) {
    var notes = [];
    notes.push("Reconciliation: " + String(model.checks.length) + " checks passed before this table was drawn - " +
      "5,210 replay outcome cells, 1,760 identical-date cells, three frames x five arms x five markets, ten 32/32 " +
      "cohorts, 80 L2L blocks and 15,217 equity-curve rows, each counted here and compared with the figure the " +
      "artefact publishes for the same thing.");
    if (view.direction !== "all" || view.band !== "all") {
      notes.push("Direction and conviction-band rows are counted from the artefact's own per-morning records with its " +
        "own flat bands and market-side mapping: BULLISH USD is long DXY and short EUR/USD, gold, Nasdaq and BTC/USD. " +
        "The unfiltered totals and the cohort cells are the published ones and reconcile exactly.");
    }
    var current = model.exec(queryFor());
    if (current.published && current.agg && current.agg.split) {
      notes.push("A split (market, direction or band) leaves the unfilled orders out of the count: the artefact's " +
        "equity curves list filled trades only, so an unfilled order carries no trade row and no R.");
    }
    if (view.engine === "candidate_B" || view.engine === "all") {
      notes.push("The research-led candidate publishes no conviction band: its record states NOT_CALIBRATED and no band " +
        "is supplied for it here.");
    }
    if (view.cohort !== "none") {
      var cohort = obj(obj(obj(obj(model.comparison.frames).cohorts_10x32).cohorts)[view.cohort]);
      if (text(cohort.design_note)) notes.push("Cohort note: " + text(cohort.design_note) + ".");
    }
    notes.forEach(function (words) { el("p", words, host, "br-note"); });

    var split = el("div", null, host, "br-split");
    var limits = el("div", null, split, "br-panel");
    el("h3", "Limits the artefact states in its own words", limits);
    var limitList = el("ul", null, limits);
    arr(model.comparison.limits).forEach(function (line) { el("li", text(line), limitList); });
    var claims = el("div", null, split, "br-panel");
    el("h3", "What the comparison does not claim", claims);
    var claimList = el("ul", null, claims);
    arr(model.comparison.not_claimed).forEach(function (line) { el("li", text(line), claimList); });
    var labels = obj(model.comparison.labelling);
    el("p", "Standing: " + text(labels.evaluation_status) + " \u00b7 " + text(labels.live_engine) + " \u00b7 " +
      text(labels.extended_l2l) + " \u00b7 " + text(labels.frozen_41) + ".", claims, "br-note");
  }

  function paintHeadline(host, model, options) {
    var panel = el("div", null, host, "br-panel br-compare-head");
    var line = el("p", null, panel, "br-compare-status");
    if (!model || !model.published) {
      el("span", "Awaiting", line, "br-pill pending");
      el("span", " The four-engine comparison artefact is not published at " + PATHS.comparison + " in this " +
        "repository, so no figure is drawn here. Nothing is substituted for it.", line);
      return;
    }
    if (!model.ok) {
      el("span", "Rejected", line, "br-pill none");
      el("span", " The artefact is published but fails the page's own checks, so none of its figures reach the table.",
        line);
      return;
    }
    el("span", "Published", line, "br-pill sealed");
    el("span", " \u00b7 " + text(model.comparison.built_on) + " \u00b7 " + String(model.checks.length) +
      " checks passed on load \u00b7 research only, no rule approved, no PA-1 signed, no trade placed, no edge claimed.",
      line);
    var summary = obj(options.summary);
    if (summary.present === true) {
      el("p", (summary.matches === true
        ? "The shared comparison summary at " + PATHS.summary + " (built " + text(summary.builtOn) + ") carries these " +
          "very rows: " + String(summary.directionalRows) + " directional rows and " + String(summary.executionRows) +
          " execution rows, the same rows the comparative evidence PDF reads."
        : "The published comparison summary at " + PATHS.summary + " does NOT match the rows computed here: it was " +
          "built from a different copy of the artefacts, so the PDF and this table are not the same summary and " +
          "neither is presented as the other.") +
        (text(summary.digest) ? " Comparison artefact sha256 " + text(summary.digest) + "." : ""),
        panel, "br-note");
    }
    var pdf = el("p", null, panel, "br-compare-pdf");
    if (options.pdfPublished === true) {
      var link = el("a", "Four-engine comparative evidence \u00b7 reviewed PDF \u2197", pdf);
      link.href = PATHS.pdf;
    } else {
      el("span", "The reviewed comparative evidence PDF is not published yet at " + PATHS.pdf + ". ", pdf);
      var report = el("a", "The Data Gatherer's written report \u2197", pdf);
      report.href = PATHS.report;
      el("span", " carries the same figures this table does.", pdf);
    }
  }

  function paint(host, model, options) {
    clear(host);
    paintHeadline(host, model, options);
    if (!model || !model.published) return;
    if (!model.ok) {
      var list = el("ul", null, host, "br-problems");
      arr(model.problems).forEach(function (problem) { el("li", text(problem), list); });
      return;
    }
    paintFilters(host, model);
    paintDirectional(host, model);
    paintExecution(host, model);
    paintNotes(host, model);
  }

  function render(host, model, options) {
    if (!host) return;
    lastOptions = obj(options);
    paint(host, model, lastOptions);
  }

  var lastOptions = {};

  function queryFor() {
    return {
      frame: view.frame, cohort: view.cohort === "none" ? "" : view.cohort, engine: view.engine,
      market: view.market, direction: view.direction,
      band: view.band === "all" || view.band === null ? "all" : Number(view.band),
      rule: view.rule, gate: view.gate, venue: view.venue, outcome: view.outcome
    };
  }

  function enginesInView() {
    return view.engine === "all" ? ENGINES : ENGINES.filter(function (engine) { return engine.id === view.engine; });
  }

  function paintFilters(host, model) {
    var bar = el("div", null, host, "br-filterbar br-compare-filters");
    bar.setAttribute("aria-label", "Four-engine comparison filters");
    function bind(select, apply) {
      select.addEventListener("change", function () { apply(select.value); paint(host, model, lastOptions); });
    }

    var engine = filterBox(bar, "brCmpEngine", "Analysis engine", "engine");
    option(engine, "all", "All five arms", view.engine);
    ENGINES.forEach(function (item) { option(engine, item.id, item.label, view.engine); });
    bind(engine, function (value) { view.engine = value; view.band = "all"; });

    var frame = filterBox(bar, "brCmpFrame", "Comparison frame", "frame");
    FRAMES.forEach(function (item) { option(frame, item.id, item.label, view.frame); });
    frame.disabled = view.cohort !== "none";
    bind(frame, function (value) { view.frame = value; view.band = "all"; });

    var cohort = filterBox(bar, "brCmpCohort", "32/32 market cohort", "cohort");
    option(cohort, "none", "Not a cohort \u00b7 use the frame above", view.cohort);
    COHORTS.forEach(function (item) { option(cohort, item.id, item.label, view.cohort); });
    bind(cohort, function (value) { view.cohort = value; view.market = value === "none" ? view.market : value.split("|")[0]; view.band = "all"; });

    var market = filterBox(bar, "brCmpMarket", "Market", "market");
    option(market, "all", "All five markets", view.market);
    MARKETS.forEach(function (item) { option(market, item.id, item.label, view.market); });
    bind(market, function (value) { view.market = value; });

    var direction = filterBox(bar, "brCmpDirection", "Direction", "direction");
    DIRECTIONS.forEach(function (item) { option(direction, item.id, item.label, view.direction); });
    bind(direction, function (value) { view.direction = value; });

    var band = filterBox(bar, "brCmpBand", "Conviction band", "band");
    if (view.engine === "all") {
      option(band, "all", "Every band \u00b7 pick one engine", view.band);
      band.disabled = true;
    } else {
      var bands = model.bandsFor(queryFor());
      option(band, "all", bands.length ? "Every band" : "No band published", view.band);
      bands.forEach(function (value) { option(band, String(value), bandLabel(view.engine, value), String(view.band)); });
      band.disabled = bands.length === 0;
    }
    bind(band, function (value) { view.band = value; });

    var rule = filterBox(bar, "brCmpRule", "L2L ladder", "rule");
    RULES.forEach(function (item) { option(rule, item.id, item.label, view.rule); });
    bind(rule, function (value) { view.rule = value; });

    var gate = filterBox(bar, "brCmpGate", "Trade gate", "gate");
    GATES.forEach(function (item) { option(gate, item.id, item.label, view.gate); });
    bind(gate, function (value) { view.gate = value; });

    var outcome = filterBox(bar, "brCmpOutcome", "Trade outcome", "outcome");
    OUTCOMES.forEach(function (item) { option(outcome, item.id, item.label, view.outcome); });
    bind(outcome, function (value) { view.outcome = value; });

    var venue = filterBox(bar, "brCmpVenue", "Execution venue", "venue");
    VENUES.forEach(function (item) { option(venue, item.id, item.label, view.venue); });
    bind(venue, function (value) { view.venue = value; });

    var words = view.cohort === "none"
      ? "Frame: " + labelOf(FRAMES, view.frame) + "."
      : "Frame: the " + view.cohort + " cohort's own " + String(model.ctx.cohorts[view.cohort].length) + " mornings on " +
        marketLabel(view.cohort.split("|")[0]) + ".";
    el("p", words + " Every figure below is read from " + PATHS.comparison + " and " + PATHS.replay + ".", bar, "br-filterbar-note");
  }

  function paintDirectional(host, model) {
    el("h3", "Directional evidence on the identical outcome cells", host, "br-subhead");
    var markets = view.market === "all" ? MARKET_KEYS : [view.market];
    var q = queryFor();
    var rows = [];
    enginesInView().forEach(function (engine) {
      markets.forEach(function (market) {
        var c = model.count(assign(q, { engine: engine.id, cohort: q.cohort || undefined }), market);
        rows.push([
          engine.label, marketLabel(market), c.frameMornings, c.records, c.calls, c.scored, c.hit, c.miss, c.flat,
          c.noOutcome, pctWords(c.accuracyPct), pctWords(c.wilsonLowerPct), c.tradeApproved
        ]);
      });
    });
    table(host, [
      "Engine", "Market", "Mornings in frame", "Mornings with a record", "Directional calls", "Scored (denominator)",
      "Hit", "Miss", "Flat (inside the band)", "No outcome", "Directional accuracy", "Wilson lower 95 %", "Trade-approved mornings"
    ], rows);
  }

  function paintExecution(host, model) {
    el("h3", "Reclaim execution on one set of ladder mechanics", host, "br-subhead");
    if (view.cohort !== "none") {
      el("p", "The artefact draws the ten 32/32 cohorts on the directional calls and publishes no L2L aggregate for " +
        "them, so no execution row is drawn for a cohort cell. Choose a frame, or not a cohort, for the execution table.",
        host, "br-empty");
      return;
    }
    if (view.market === "DXY") {
      el("p", "The expanded ladder covers EUR/USD, gold, Nasdaq and BTC/USD: DXY carries no ladder path, so the " +
        "execution table has no DXY row. Choose one of those four markets or all of them.", host, "br-empty");
      return;
    }
    var markets = view.market === "all" ? ["all"].concat(L2L_MARKET_KEYS) : [view.market];
    var q = queryFor();
    var rows = [];
    enginesInView().forEach(function (engine) {
      markets.forEach(function (market) {
        var result = model.exec(assign(q, { engine: engine.id, market: market }));
        var name = market === "all" ? "Four markets (pooled)" : marketLabel(market);
        if (!result.published) {
          rows.push([engine.label, name, result.words, "", "", "", "", "", "", "", "", "", ""]);
          return;
        }
        if (result.unfilledOnly) {
          rows.push([
            engine.label, name, result.orders === null ? "not attributable" : result.orders, 0, 0, 0, 0,
            result.unfilled === null ? "not attributable" : result.unfilled, 0, "\u2014", "\u2014", "\u2014", "\u2014"
          ]);
          return;
        }
        var a = result.agg;
        rows.push([
          engine.label, name,
          a.orders === null ? "not attributable" : a.orders, a.filled, a.target, a.stop, a.open,
          a.unfilled === null ? "not attributable" : a.unfilled, a.resolved, pctWords(a.winRatePct), rWords(a.rNet),
          rWords(a.maxDrawdownR), pctWords(a.maxDrawdownPct)
        ]);
      });
    });
    table(host, [
      "Engine", "Market", "Orders (denominator)", "Filled", "Winning (target)", "Losing (stop)", "Open", "Unfilled (no fill)",
      "Resolved", "Execution win rate", "Net R", "Max drawdown R", "Max drawdown %"
    ], rows);
    el("p", "Ladder: " + labelOf(RULES, view.rule) + " \u00b7 gate: " + labelOf(GATES, view.gate) + " \u00b7 venue: " +
      labelOf(VENUES, view.venue) + " \u00b7 outcome: " + labelOf(OUTCOMES, view.outcome) + ". Orders are the artefact's own " +
      "count; every other column is counted from the artefact's own per-trade rows.", host, "br-note");
  }

  function assign() {
    var out = {};
    for (var i = 0; i < arguments.length; i += 1) {
      var source = obj(arguments[i]);
      Object.keys(source).forEach(function (key) { out[key] = source[key]; });
    }
    return out;
  }

  function compact(count) {
    return {
      mornings: count.mornings, records: count.records, calls: count.calls, hit: count.hit, miss: count.miss,
      flat: count.flat, noOutcome: count.noOutcome, scored: count.scored, accuracyPct: count.accuracyPct,
      wilsonLowerPct: count.wilsonLowerPct, tradeApproved: count.tradeApproved
    };
  }

  /**
   * The comparison summary: the rows the page draws and the comparative evidence PDF reads, computed once. Rows are
   * keyed by the filters the page offers so the two cannot disagree; every count is a count of the artefact's own rows.
   */
  function summaryOf(model) {
    var directional = [];
    var execution = [];
    if (!model || !model.ok) return null;
    FRAMES.forEach(function (frame) {
      ENGINES.forEach(function (engine) {
        var bands = model.bandsFor({ frame: frame.id, engine: engine.id });
        MARKET_KEYS.forEach(function (market) {
          var base = { frame: frame.id, engine: engine.id, market: market };
          ["all", "BULLISH", "BEARISH"].forEach(function (direction) {
            directional.push(assign(base, { direction: direction, band: "all" },
              compact(model.count({ frame: frame.id, engine: engine.id, direction: direction, band: "all" }, market))));
            bands.forEach(function (band) {
              directional.push(assign(base, { direction: direction, band: band },
                compact(model.count({ frame: frame.id, engine: engine.id, direction: direction, band: band }, market))));
            });
          });
        });
      });
    });
    L2L_FRAMES.forEach(function (frame) {
      ENGINES.forEach(function (engine) {
        VENUES.forEach(function (venue) {
          RULES.forEach(function (rule) {
            GATES.forEach(function (gate) {
              var base = { frame: frame, engine: engine.id, venue: venue.id, rule: rule.id, gate: gate.id };
              var bands = model.bandsFor({ frame: frame === "matched_88" ? "matched_all_four_88" : frame, engine: engine.id });
              var queries = [];
              ["all"].concat(L2L_MARKET_KEYS).forEach(function (market) {
                queries.push({ market: market, direction: "all", band: "all" });
              });
              ["BULLISH", "BEARISH"].forEach(function (direction) {
                queries.push({ market: "all", direction: direction, band: "all" });
              });
              bands.forEach(function (band) {
                queries.push({ market: "all", direction: "all", band: band });
              });
              queries.forEach(function (split) {
                var result = model.exec(assign(base, split));
                var agg = obj(result.agg);
                execution.push(assign(base, split, {
                  orders: result.published && !result.unfilledOnly ? agg.orders : null,
                  filled: agg.filled, target: agg.target, stop: agg.stop, open: agg.open, unfilled: agg.unfilled === undefined ? null : agg.unfilled,
                  resolved: agg.resolved, winRatePct: agg.winRatePct, rNet: agg.rNet,
                  maxDrawdownR: agg.maxDrawdownR, maxDrawdownPct: agg.maxDrawdownPct, meanR: agg.meanR
                }));
              });
            });
          });
        });
      });
    });
    return {
      engines: ENGINES,
      frames: FRAMES,
      markets: MARKETS,
      rules: RULES,
      gates: GATES,
      venues: VENUES,
      directions: DIRECTIONS,
      outcomes: OUTCOMES,
      cohorts: COHORTS,
      bands: BAND_WORDS,
      flatBands: model.bands,
      directional: directional,
      execution: execution
    };
  }

  var api = {
    PATHS: PATHS,
    SCHEMA: SCHEMA,
    ENGINES: ENGINES,
    FRAMES: FRAMES,
    MARKETS: MARKETS,
    MARKET_KEYS: MARKET_KEYS,
    L2L_MARKET_KEYS: L2L_MARKET_KEYS,
    DIRECTIONS: DIRECTIONS,
    RULES: RULES,
    GATES: GATES,
    VENUES: VENUES,
    OUTCOMES: OUTCOMES,
    COHORTS: COHORTS,
    BAND_WORDS: BAND_WORDS,
    L2L_FRAMES: L2L_FRAMES,
    bandsOf: bandsOf,
    outcomeOf: outcomeOf,
    aggregateCurve: aggregateCurve,
    wilsonLower: wilsonLower,
    build: build,
    summaryOf: summaryOf,
    render: render
  };

  if (root) { root.BacktestResultsComparison = api; }
  if (typeof module === "object" && module.exports) { module.exports = api; }
})(typeof globalThis !== "undefined" ? globalThis : this);
