/* Backtest Results: the page that prints the committed backtest artefacts and draws their visuals.
 *
 * Three artefacts are read at every open and two more are read when they exist:
 *   - data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json  (the engine's own Phase 22 results:
 *     BTC/USD directional accuracy, the four-market comparison and the two L2L reclaim simulations on the 41
 *     ladder-eligible sessions, with each market's, each rule's and the pooled equity curve and every path);
 *   - data/usd-layer1-inputs/usd-25f-v12-four-condition-report-v1.json    (the four testing conditions: condition 1's
 *     DXY benchmark over the sealed window, condition 2's four markets and the readiness of the two L2L tests);
 *   - data/usd-layer1-inputs/usd-llm-challenger-v1-diagnostic-v1.json     (the Astra V1 twenty-session diagnostic,
 *     transcribed from the challenger lane's build record, and the Astra V2 proposal's state);
 *   - data/usd-layer1-inputs/usd-25f-v12-direction-filtered-l2l-v1.json   (optional: the direction-filtered Full L2L
 *     5R and Half L2L 3R pass and the expanded fixed grid. Published 2026-12-27 on this branch, so the rows, cards,
 *     curves and gallery draw from it; where an optional artefact is absent the same rows read not run with the
 *     reason and the page's structure does not change);
 *   - data/usd-layer1-inputs/usd-llm-challenger-v2-results-v1.json        (optional: Astra V2's results. Published
 *     2026-12-27 on this branch, so the V2 column prints its figures; absent one, V2 is shown as a proposal only. The
 *     shape the page reads is in docs/dashboard-design/BACKTEST_RESULTS_ARTEFACT_CONTRACTS_20261227.md).
 *
 * Section 07, the session-level evidence, reads five more artefacts when they exist and says so in words where one is
 * absent (see renderSessionEvidence and backtester/assets/backtest-results-session-evidence.js):
 *   - data/usd-layer1-inputs/usd-25f-intended-executable-v12.json        the Equal-Weighted Programmatic Baseline's
 *     sealed per-morning record: the direction, the net score, the band, the gate, the checks and the trade answer for
 *     every morning of the sealed window;
 *   - data/usd-layer1-inputs/usd-25f-implementation-requirements-v1.json  the 25-factor register: code, name, role,
 *     family and the source each factor is read from;
 *   - data/usd-layer1-inputs/usd-llm-challenger-v2-assessment-export.json Astra V2's own per-morning answers on its
 *     committed sample, each with the band its own answer states and no calibrated probability;
 *   - data/usd-layer1-inputs/usd-l1-research-led-replay-v1.json           (optional) the per-morning replay of both
 *     models over the sealed window, validated against the sealed record before a single cell is drawn;
 *   - data/usd-layer1-inputs/usd-l1-research-led-factor-audit-v1.json     (optional) the factor-level audit: per
 *     morning the four input counts and one row per factor with its source, timestamp, freshness and contribution.
 * Both were published on 2026-12-28 and validate against the sealed record, so section 07 draws them; where either is
 * absent it still prints its awaiting wording and borrows no figure from another artefact.
 *
 * Section 08, the four-engine comparison, reads the Data Gatherer's comparative package (2026-12-28) through
 * backtester/assets/backtest-results-comparison.js:
 *   - data/usd-layer1-inputs/usd-l1-four-engine-comparison-v1.json   the comparison: the 521-morning full period, the
 *     88-morning identical-date union, the 455 live-supported mornings and the ten 32/32 cohorts; five arms' tallies,
 *     conviction distributions and expanded-grid L2L blocks per venue, rule and trade gate;
 *   - data/usd-layer1-inputs/usd-l1-four-engine-comparison-summary-v1.json  the shared summary the page and the
 *     comparative evidence PDF both read, tabulated by the one module; the page compares it row for row on every open;
 *   - data/usd-layer1-inputs/usd-l1-research-led-coordinator-transfer-v1.json, the two 8310 run files and
 *     usd-llm-challenger-v2-cohort-results-v1.json  the hand-over manifest and Astra's 88-morning arm;
 *   - docs/research/usd-session/comparative/USD_L1_FOUR_ENGINE_COMPARISON_20261228.pdf  the reviewed PDF, linked
 *     prominently from section 08 the moment it exists (the written report beside it is read as a link only).
 *
 * Every experiment keeps its own denominator and its own period. A directional accuracy and an L2L simulation are
 * never added together, the twenty-session diagnostic is never printed as full-period performance, and where no
 * result has been published for a selection the page says so instead of showing a number.
 *
 * The page labels three different things and keeps them apart by name (see NAMING and renderNaming):
 *   - the Equal-Weighted Programmatic Baseline: the frozen intended 25-factor engine as the two frozen books state
 *     it, twelve voting signals in six voting families, one unit of say per family, the deadband, the band lookup and
 *     the trade formula. Equal weighting is the book's own construction, not a choice made here: IR-8 of
 *     config/usd_l1_factor_rulebook_v1.json reads "Six families, one unit each." and every family of
 *     config/usd_l1_decision_rules_v1.json carries "weight": 1. Every figure whose card, column or row does not name
 *     Astra is this baseline's;
 *   - the independent Astra analysis: gpt-6.3-astra's own answers on the same mornings, V1 over the twenty-morning
 *     stratified diagnostic and V2 over its own committed sample, each on its own denominator and never merged with
 *     the baseline or with each other;
 *   - the research-led programmatic candidate: named so that it cannot be taken for either of the two above. It is
 *     not built: the one candidate artefact that exists is a proposal, status PROPOSED_NOT_RATIFIED, no weight,
 *     aggregation, threshold or factor exclusion has been ratified for it, no run exists, and no figure on this page
 *     belongs to it.
 *
 * The names are labels only. No weight, aggregation, threshold or factor treatment is changed by them and every
 * number printed here is the number the committed artefact publishes.
 */
(function () {
  "use strict";

  var PHASE22_URL = "data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json";
  var FOUR_URL = "data/usd-layer1-inputs/usd-25f-v12-four-condition-report-v1.json";
  var DIAGNOSTIC_URL = "data/usd-layer1-inputs/usd-llm-challenger-v1-diagnostic-v1.json";
  var DIRECTION_FILTERED_URL = "data/usd-layer1-inputs/usd-25f-v12-direction-filtered-l2l-v1.json";
  var ASTRA_V2_URL = "data/usd-layer1-inputs/usd-llm-challenger-v2-results-v1.json";
  // Section 07's five sources. The last two are the paths the session-evidence module states as its contract; the page
  // names them here too, so the request and the module read the one file, and a test holds the two to each other.
  var EXECUTABLE_URL = "data/usd-layer1-inputs/usd-25f-intended-executable-v12.json";
  var REQUIREMENTS_URL = "data/usd-layer1-inputs/usd-25f-implementation-requirements-v1.json";
  var ASTRA_V2_EXPORT_URL = "data/usd-layer1-inputs/usd-llm-challenger-v2-assessment-export.json";
  var REPLAY_URL = "data/usd-layer1-inputs/usd-l1-research-led-replay-v1.json";
  var FACTOR_AUDIT_URL = "data/usd-layer1-inputs/usd-l1-research-led-factor-audit-v1.json";
  // Section 08's sources: the four-engine comparison, the summary the comparative evidence PDF reads, the written
  // report and the reviewed PDF (the last two links only: neither is fetched as data).
  var COMPARISON_URL = "data/usd-layer1-inputs/usd-l1-four-engine-comparison-v1.json";
  var COMPARISON_SUMMARY_URL = "data/usd-layer1-inputs/usd-l1-four-engine-comparison-summary-v1.json";
  var COMPARISON_PDF_URL = "docs/research/usd-session/comparative/USD_L1_FOUR_ENGINE_COMPARISON_20261228.pdf";
  var TRANSFER_URL = "data/usd-layer1-inputs/usd-l1-research-led-coordinator-transfer-v1.json";
  var ASTRA_COHORT_ANSWERS_URL = "data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-run-8310-answers.json";
  var ASTRA_COHORT_RECORD_URL = "data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-run-8310-record.json";
  var ASTRA_COHORT_RESULTS_URL = "data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-results-v1.json";
  var PRIVATE_PREVIEW_PAGE = "backtester/private/replay-preview.html";

  var MARKETS = [
    { key: "DXY", label: "DXY" },
    { key: "EURUSD", label: "EUR/USD" },
    { key: "XAUUSD", label: "Gold (XAU/USD)" },
    { key: "NAS100", label: "Nasdaq (NAS100)" },
    { key: "BTCUSD", label: "BTC/USD" }
  ];
  var L2L_MARKETS = ["EURUSD", "XAUUSD", "NAS100", "BTCUSD"];
  var MARKET_LABEL = { DXY: "DXY", EURUSD: "EUR/USD", XAUUSD: "Gold (XAU/USD)", NAS100: "Nasdaq (NAS100)", BTCUSD: "BTC/USD" };

  var STRATEGIES = [
    { id: "standalone_full_5r", label: "Standalone Full L2L 5R", rule: "documented_reclaim_5r", mode: "standalone" },
    { id: "standalone_half_3r", label: "Standalone Half L2L 3R", rule: "documented_reclaim_3r", mode: "standalone" },
    { id: "direction_filtered_full_5r", label: "Direction-filtered Full L2L 5R", rule: "documented_reclaim_5r", mode: "direction_filtered" },
    { id: "direction_filtered_half_3r", label: "Direction-filtered Half L2L 3R", rule: "documented_reclaim_3r", mode: "direction_filtered" },
    { id: "standalone_full_5r_expanded", label: "Standalone Full L2L 5R \u00b7 expanded fixed grid", rule: "documented_reclaim_5r", mode: "standalone_expanded" },
    { id: "standalone_half_3r_expanded", label: "Standalone Half L2L 3R \u00b7 expanded fixed grid", rule: "documented_reclaim_3r", mode: "standalone_expanded" }
  ];
  var DIRECTION_FILTERED_REASON =
    "no direction-filtered L2L pass has been published: the Phase 22 simulation armed direction \"both\" on the one " +
    "archived ladder, and the private five-minute tapes a direction-filtered pass needs are not in this repository. " +
    "Nothing is inferred here.";
  var EXPANDED_REASON =
    "no expanded-grid L2L pass has been published: the expanded standalone rows need the expanded grid and the " +
    "private five-minute tapes for the whole window, which are not in this repository. Nothing is inferred here.";

  // The engine filter offers the three things the page keeps apart, under the names the owner gave them on
  // 2026-12-27. The ids stay as they are: they key the artefacts, not the labels.
  var ENGINES = [
    { id: "programmatic_25f", label: "Equal-Weighted Programmatic Baseline (programmatic_25f)" },
    { id: "astra_v1", label: "Independent Astra analysis \u00b7 V1 (gpt-6.3-astra, twenty-morning diagnostic)" },
    { id: "astra_v2", label: "Independent Astra analysis \u00b7 V2 (gpt-6.3-astra, its own sample)" }
  ];

  // The three things this page names, and nothing else. `is` says what the thing is, `where` says where it is on the
  // page; the candidate has no figures at all and says so in its own row rather than printing a dash that could be
  // read as a zero.
  var NAMING = [
    {
      id: "equal_weighted_programmatic_baseline",
      label: "Equal-Weighted Programmatic Baseline",
      is: "The frozen intended 25-factor engine exactly as the two frozen books state it: twelve voting signals in " +
        "six voting families, one unit of say per family, then the deadband, the band lookup and the trade formula. " +
        "The equal weighting is the book's own construction, not a choice made on this page: IR-8 of " +
        "config/usd_l1_factor_rulebook_v1.json reads \u201cSix families, one unit each.\u201d, and each of the six " +
        "voting families of config/usd_l1_decision_rules_v1.json carries \u201cweight\u201d: 1 with the family vote " +
        "fixed as the mean of that family's usable signal votes.",
      where: "Every figure on this page whose card, column or row does not name Astra: the sealed version 12 record, " +
        "the Phase 22 L2L simulations, the expanded-grid runs and the matched-session comparison. This is the " +
        "programmatic arm the Astra columns are measured against."
    },
    {
      id: "astra_independent_analysis",
      label: "Independent Astra analysis",
      is: "gpt-6.3-astra's own answers on the same mornings, produced independently of the frozen rules: V1 over the " +
        "twenty-morning stratified diagnostic, run once by hand; V2 over a freshly drawn sample of its own, run " +
        "once. Neither is a change to the baseline's arithmetic and neither is a rule.",
      where: "Astra V1 (twenty-morning diagnostic) and Astra V2 (its own sample) cards, columns and rows only. Each " +
        "keeps its own denominator; the baseline, V1 and V2 are never added together into one number, and the " +
        "ladder comparison prepared for V2 is prepared and not executed, so it carries no figure anywhere here."
    },
    {
      id: "research_led_programmatic_candidate",
      label: "Research-led programmatic candidate",
      is: "A programmatic rule set to be built from the research programme's own factor adjudications \u2014 a " +
        "different construction from the frozen equal-weight baseline, not a re-weighting of it. The one candidate " +
        "artefact that exists is a proposal and its own status is PROPOSED_NOT_RATIFIED.",
      where: "Nowhere on this page, because it is not built: no weight, aggregation, threshold or factor exclusion " +
        "has been ratified for it, no run exists, and this page reads no candidate artefact. No figure here belongs to it " +
        "and nothing here may be read as its result."
    }
  ];

  var state = { dataset: "12", engine: "all", market: "all", strategy: "all", outcome: "all", shown: 18 };
  var data = null;

  // --- Small helpers -------------------------------------------------------------------------------------------
  function el(tag, textContent, parent, cls) {
    var node = document.createElement(tag);
    if (textContent !== undefined && textContent !== null) node.append(document.createTextNode(String(textContent)));
    if (cls) node.className = cls;
    if (parent) parent.append(node);
    return node;
  }
  function svgEl(tag, attrs, parent) {
    var node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.keys(attrs || {}).forEach(function (key) { node.setAttribute(key, String(attrs[key])); });
    if (parent) parent.append(node);
    return node;
  }
  function clear(host) { while (host && host.firstChild) host.removeChild(host.firstChild); }
  function obj(value) { return value && typeof value === "object" && Object.prototype.toString.call(value) !== "[object Array]" ? value : {}; }
  function arr(value) { return Object.prototype.toString.call(value) === "[object Array]" ? value : []; }
  function text(value) { return value === undefined || value === null ? "" : String(value); }
  function isNumber(value) { return typeof value === "number" && isFinite(value); }
  function fixed(value, digits) { return isNumber(value) ? value.toFixed(digits) : "\u2014"; }
  function pct(value) { return isNumber(value) ? value.toFixed(2) + " %" : "\u2014"; }
  function signedR(value) {
    if (!isNumber(value)) return "\u2014";
    return (value > 0 ? "+" : value < 0 ? "\u2212" : "") + Math.abs(value).toFixed(4);
  }
  function usd(value) { return isNumber(value) ? "$" + value.toFixed(6) : "\u2014"; }
  function stamp(iso) { return text(iso).replace("T", " ").replace("Z", "Z"); }
  function pill(host, word, tone) { return el("span", word, host, "br-pill " + (tone || "")); }

  function table(host, head, rows, options) {
    var opts = obj(options);
    var wrap = el("div", null, host);
    var node = el("table", null, wrap, "br-table");
    var thead = el("thead", null, node);
    var headRow = el("tr", null, thead);
    head.forEach(function (cell, index) {
      var th = el("th", cell, headRow);
      if (opts.numeric && opts.numeric.indexOf(index) >= 0) th.className = "br-num";
    });
    var tbody = el("tbody", null, node);
    rows.forEach(function (row) {
      // A row is either a plain array of cells or { cells, className }: the closed tables on this page pass arrays,
      // the ones that carry a state pill pass the object so a muted row can be marked.
      var isArrayRow = Object.prototype.toString.call(row) === "[object Array]";
      var cells = isArrayRow ? row : arr(row.cells);
      var tr = el("tr", null, tbody, isArrayRow ? "" : text(row.className));
      cells.forEach(function (cell, index) {
        var holder = index === 0 ? el("th", null, tr) : el("td", null, tr);
        if (opts.numeric && opts.numeric.indexOf(index) >= 0) holder.className = "br-num";
        if (cell && typeof cell === "object" && cell.node) holder.append(cell.node);
        else holder.append(document.createTextNode(text(cell)));
      });
    });
    return node;
  }

  // --- The artefacts, read once -------------------------------------------------------------------------------
  function phase22() { return obj(data.phase22); }
  function four() { return obj(data.four); }
  function diagnostic() { return obj(data.diagnostic); }
  // The two optional artefacts. An absent one reads as null, which is what every caller tests for: nothing is
  // defaulted and no figure is borrowed from another experiment to fill the gap.
  function directionFiltered() { return obj(data.directionFiltered); }
  function astraV2() { return obj(data.astraV2); }
  /** One source of the expanded pass by role: `primary` (the direction-filtered run) or `standalone`. */
  function directionFilteredSourceByRole(role) {
    var rows = arr(directionFiltered().sources);
    var match = rows.filter(function (row) { return text(row.role) === role; })[0] || null;
    if (match) return match;
    return role === "primary" ? rows[0] || null : null;
  }
  function directionFilteredSource() { return directionFilteredSourceByRole("primary"); }
  function directionFilteredReady() { return !!directionFilteredSource(); }
  function expandedStandaloneSource() { return directionFilteredSourceByRole("standalone"); }
  /** The retrospective reconstruction label the expanded artefact states in its own words. */
  function reconstruction() { return obj(directionFiltered().reconstruction); }
  function expandedGrid() { return obj(directionFiltered().expanded_grid); }
  function matchedSessions() { return obj(directionFiltered().matched_sessions); }
  function astraV2Engine() {
    return arr(astraV2().engines).filter(function (row) { return text(row.id) === "astra_v2"; })[0] || null;
  }
  function astraV2Ready() { return text(astraV2().status) === "published" && !!astraV2Engine(); }
  /** How many mornings Astra V2's own sample holds: its report is 64, its balanced primary 54. */
  function astraV2Mornings() {
    var mornings = obj(astraV2().sample).mornings;
    return isNumber(mornings) ? mornings : null;
  }
  function astraV2SampleWords() {
    var mornings = astraV2Mornings();
    if (mornings === null) return "not stated";
    var balanced = obj(astraV2().sample).balanced_primary;
    return mornings + " mornings" + (isNumber(balanced) ? " (" + balanced + " balanced primary)" : "");
  }
  function sourceOf(role) {
    return arr(obj(phase22().l2l_simulation).sources).filter(function (row) { return text(row.role) === role; })[0] || null;
  }
  /** The source a strategy's rows, cards, curves and paths are read from, or null where no pass exists. */
  function sourceForStrategy(strategy) {
    if (strategy.mode === "direction_filtered") {
      return directionFilteredReady() ? directionFilteredSource() : null;
    }
    if (strategy.mode === "standalone_expanded") return expandedStandaloneSource();
    return sourceOf("primary");
  }
  function reasonFor(strategy) {
    return strategy.mode === "standalone_expanded" ? EXPANDED_REASON : DIRECTION_FILTERED_REASON;
  }
  /** The sentence an empty section prints, naming the pass that is missing rather than a figure. */
  function absentPassWords(kind) {
    var missing = selectedStrategies().filter(function (row) { return !sourceForStrategy(row); })[0];
    if (missing && missing.mode === "standalone_expanded") return "Expanded-grid " + kind + EXPANDED_REASON;
    return "Direction-filtered " + kind + DIRECTION_FILTERED_REASON;
  }
  function ruleOf(source, ruleId) { return obj(obj(obj(source).rules)[ruleId]); }
  function pooledOf(source, ruleId) { return obj(ruleOf(source, ruleId).pooled); }
  function marketOf(source, ruleId, marketKey) { return obj(obj(ruleOf(source, ruleId).markets)[marketKey]); }
  function strategyById(id) {
    return STRATEGIES.filter(function (row) { return row.id === id; })[0] || null;
  }
  function selectedStrategies() {
    return state.strategy === "all" ? STRATEGIES : STRATEGIES.filter(function (row) { return row.id === state.strategy; });
  }
  function selectedMarkets() {
    return state.market === "all" ? MARKETS : MARKETS.filter(function (row) { return row.key === state.market; });
  }
  function selectedL2lMarkets() {
    return state.market === "all" ? L2L_MARKETS : L2L_MARKETS.indexOf(state.market) >= 0 ? [state.market] : [];
  }
  function engineSelected(id) { return state.engine === "all" || state.engine === id; }

  /** The sealed window, as the Phase 22 artefact names it. */
  function windowWords() {
    var win = obj(obj(phase22().source).window);
    return text(win.first_session) + " to " + text(win.last_session) + " (" + text(win.sessions) + " sessions)";
  }
  function eligibleWords() {
    var eligible = obj(obj(phase22().l2l_simulation).eligible_sessions);
    return text(eligible.count) + " of " + text(eligible.sessions_in_window) + " sessions (" + text(eligible.first) + " to " + text(eligible.last) + ")";
  }

  /** The engine's directional accuracy on one market, over the sealed window. */
  function engineDirection(marketKey) {
    if (marketKey === "DXY") {
      var condition = arr(obj(four()).conditions).filter(function (row) { return row.id === 1; })[0];
      var benchmark = obj(obj(condition).benchmark);
      return {
        key: "DXY", label: text(benchmark.label) || "DXY.cash", instrument: text(benchmark.instrument),
        flatBand: benchmark.flat_band_pct, calls: benchmark.calls, hit: benchmark.hit, miss: benchmark.miss,
        flat: benchmark.flat, noOutcome: benchmark.no_outcome, scored: benchmark.scored,
        accuracy: benchmark.accuracy_pct, wilson: benchmark.wilson_lower_95_pct,
        period: "sealed window " + windowWords(), source: FOUR_URL
      };
    }
    var row = arr(obj(phase22().four_market_direction).markets).filter(function (m) { return text(m.key) === marketKey; })[0] || {};
    return {
      key: marketKey, label: text(row.label) || MARKET_LABEL[marketKey], instrument: text(row.instrument),
      flatBand: row.flat_band_pct, calls: row.calls, hit: row.hit, miss: row.miss, flat: row.flat,
      noOutcome: row.no_outcome, scored: row.scored, accuracy: row.accuracy_pct, wilson: row.wilson_lower_95_pct,
      period: "sealed window " + windowWords(), source: PHASE22_URL
    };
  }

  /** Astra V1's side on one market, on the twenty-morning diagnostic only. */
  function astraDirection(marketKey) {
    var dxy = obj(obj(diagnostic().diagnostic).dxy);
    if (marketKey === "DXY") {
      var side = obj(dxy.astra_v1);
      return {
        key: "DXY", label: "DXY.cash", hit: side.hit, miss: side.miss, noCall: side.no_call, scored: side.scored,
        accuracy: side.accuracy_pct, wilson: side.wilson_lower_95_pct, flat: null, noOutcome: null,
        period: "twenty-morning diagnostic", measured: isNumber(side.scored)
      };
    }
    var row = arr(obj(diagnostic().diagnostic).other_benchmarks).filter(function (m) { return text(m.market) === marketKey; })[0];
    if (!row) return { key: marketKey, label: MARKET_LABEL[marketKey], measured: false, period: "twenty-morning diagnostic" };
    var astra = obj(row.astra_v1);
    return {
      key: marketKey, label: MARKET_LABEL[marketKey], scored: astra.scored, accuracy: astra.accuracy_pct,
      flat: astra.flat, noOutcome: astra.no_outcome, noCall: astra.no_call, hit: null, miss: null, wilson: null,
      period: "twenty-morning diagnostic", measured: isNumber(astra.scored)
    };
  }

  /** Astra V2's published side, when its results artefact exists; otherwise the proposal's state and no figure. */
  function astraV2Summary() {
    var engine = astraV2Engine();
    var ready = astraV2Ready();
    var dxy = obj(obj(engine).dxy);
    return {
      ready: ready,
      label: text(obj(engine).label) || "Astra V2",
      model: text(obj(engine).model),
      dxy: dxy,
      scored: dxy.scored,
      accuracy: dxy.accuracy_pct,
      wilson: dxy.wilson_lower_95_pct,
      noCall: dxy.no_call,
      answers: obj(obj(engine).answers),
      cost: obj(obj(engine).cost),
      execution: obj(obj(engine).execution),
      other: arr(obj(engine).other_benchmarks),
      sample: obj(astraV2().sample),
      builtOn: text(astraV2().built_on)
    };
  }

  // --- The filters ---------------------------------------------------------------------------------------------
  function option(select, value, label) {
    var node = document.createElement("option");
    node.value = value;
    node.textContent = label;
    select.append(node);
    return node;
  }
  function fillFilters() {
    var dataset = document.getElementById("brDataset");
    clear(dataset);
    option(dataset, "12", "12 \u00b7 seal " + text(obj(phase22().source).seal_id) + " (the only version published)");
    dataset.value = "12";

    var engine = document.getElementById("brEngine");
    clear(engine);
    option(engine, "all", "All three, each on its own denominator");
    ENGINES.forEach(function (row) { option(engine, row.id, row.label); });
    engine.value = state.engine;

    var market = document.getElementById("brMarket");
    clear(market);
    option(market, "all", "All five markets");
    MARKETS.forEach(function (row) { option(market, row.key, row.label); });
    market.value = state.market;

    var strategy = document.getElementById("brStrategy");
    clear(strategy);
    option(strategy, "all", "All six strategies");
    STRATEGIES.forEach(function (row) {
      option(strategy, row.id, row.label + (sourceForStrategy(row) ? "" : " (not run)"));
    });
    strategy.value = state.strategy;
  }

  function renderFilterNote() {
    var host = document.getElementById("brFilterNote");
    clear(host);
    host.append(document.createTextNode(
      "Only dataset version " + state.dataset + " has published results on this page, so that filter has one option and " +
      "nothing is shown under another version's name. The engine, market and strategy filters narrow every section below " +
      "and never blend two experiments: the engine's directional accuracy comes from the sealed window " + windowWords() +
      ", its L2L figures from the " + eligibleWords() + " the archived ladder can price, and the Astra V1 figures from " +
      "the twenty-morning diagnostic alone."
    ));
  }

  // --- Read this first -----------------------------------------------------------------------------------------
  function renderCaveats() {
    var host = document.getElementById("brCaveats");
    clear(host);
    var diagnosticBlock = obj(diagnostic().diagnostic);
    var box = el("div", null, host, "br-caveat");
    el("b", "Read this first. ", box);
    box.append(document.createTextNode(
      text(arr(diagnosticBlock.caveats)[0] || "") + " The engine's own accuracy figures elsewhere on this page are its " +
      "sealed full-window figures, on their own denominators; the Astra figures are the diagnostic's and the two are " +
      "never combined into one number."
    ));
    if (directionFilteredReady() && text(reconstruction().label)) {
      var recon = reconstruction();
      el("div",
        "The expanded-grid rows price a grid that existed as a marking only from " +
          text(recon.first_session_after_the_anchors) + ": for the " + text(recon.sessions_before_the_anchors) +
          " earlier sessions they are a " + (text(recon.label) || "retrospective fixed-grid reconstruction") +
          ", not a historical as-of-ladder result. The 41-session results on the archived 22-rung snapshot stay the " +
          "historical record and are not replaced by them.",
        host, "br-caveat");
    }
    if (state.engine === "astra_v2") {
      if (astraV2Ready()) {
        var v2Ready = astraV2Summary();
        el("div",
          "Astra V2's results are read from " + ASTRA_V2_URL + " (built " + v2Ready.builtOn + "): " + v2Ready.label +
            " on " + astraV2SampleWords() + ", execution " + text(obj(v2Ready.execution).execution_id) +
            ". Its figures are its own and are never merged with the engine's or Astra V1's.",
          host, "br-caveat");
      } else {
        var v2 = arr(diagnostic().engines).filter(function (row) { return row.id === "astra_v2"; })[0];
        el("div",
          "Astra V2 is shown as a proposal only: " + text(obj(v2).status_words) + ". No figure exists for it and none is shown.",
          host, "br-caveat");
      }
    }
  }

  function metricCard(host, title, figure, note, tone) {
    var card = el("div", null, host, "br-card");
    el("h3", title, card);
    el("div", figure, card, "br-figure" + (tone ? " is-" + tone : ""));
    el("p", note, card);
    return card;
  }

  /** The traded lanes the L2L rows are read from, or an empty list when the market has no L2L row. */
  function l2lSelection() {
    var markets = selectedL2lMarkets();
    return { markets: markets, none: markets.length === 0 };
  }

  /** Section 01, the engine's and Astra's directional accuracy cards: two experiments, never one figure. */
  function overviewAccuracyCards(grid) {
    if (engineSelected("programmatic_25f")) {
      if (state.market === "all") {
        var fourRows = arr(obj(phase22().four_market_direction).markets);
        var ordered = fourRows.slice().sort(function (a, b) { return (b.accuracy_pct || 0) - (a.accuracy_pct || 0); });
        var dxy = engineDirection("DXY");
        metricCard(grid, "Directional accuracy \u00b7 engine \u00b7 four markets",
          pct(ordered[ordered.length - 1].accuracy_pct) + " \u2013 " + pct(ordered[0].accuracy_pct),
          ordered.map(function (row) { return MARKET_LABEL[text(row.key)] + " " + pct(row.accuracy_pct); }).join(", ") +
            ", each on its own denominator over the sealed window " + windowWords() + "; no blended figure. DXY, the primary " +
            "benchmark, reads " + pct(dxy.accuracy) + " (" + text(dxy.scored) + " scored of " + text(dxy.calls) +
            " calls) on its own tape \u2014 pick DXY in the market filter for it.");
      } else {
        var one = engineDirection(state.market);
        metricCard(grid, "Directional accuracy \u00b7 engine \u00b7 " + MARKET_LABEL[state.market], pct(one.accuracy),
          text(one.hit) + " hit, " + text(one.miss) + " miss, " + text(one.flat) + " flat, " + text(one.noOutcome) +
            " with no outcome; " + text(one.scored) + " scored of " + text(one.calls) + " calls, Wilson 95 % lower bound " +
            pct(one.wilson) + "; " + one.period + ".");
      }
    }
    if (engineSelected("astra_v1")) {
      if (state.market === "all" || state.market === "DXY") {
        var astra = astraDirection("DXY");
        metricCard(grid, "Directional accuracy \u00b7 Astra V1 \u00b7 DXY (diagnostic)", pct(astra.accuracy),
          text(astra.hit) + " hit, " + text(astra.miss) + " miss, " + text(astra.noCall) + " NO_CALL; " + text(astra.scored) +
            " scored of 20 mornings, Wilson 95 % lower bound " + pct(astra.wilson) +
            ". Twenty-session stratified diagnostic, not full-period performance.");
      } else {
        var other = astraDirection(state.market);
        if (other.measured) {
          metricCard(grid, "Directional accuracy \u00b7 Astra V1 \u00b7 " + other.label + " (diagnostic)", pct(other.accuracy),
            text(other.scored) + " scored of 20 mornings" +
              (isNumber(other.noCall) ? ", " + text(other.noCall) + " NO_CALL" : "") +
              ". Twenty-session stratified diagnostic, not full-period performance.");
        } else {
          metricCard(grid, "Directional accuracy \u00b7 Astra V1 \u00b7 " + other.label, "not measured",
            "The diagnostic scored DXY and three other benchmarks on its twenty mornings; " + other.label +
              " is not one of them, so no figure is shown for it.");
        }
      }
    }
    if (engineSelected("astra_v2")) {
      var v2 = astraV2Summary();
      if (v2.ready) {
        metricCard(grid, "Directional accuracy \u00b7 Astra V2 \u00b7 DXY", pct(v2.accuracy),
          text(v2.scored) + " scored of " + text(obj(v2.dxy).calls) + " calls, " + text(v2.noCall) +
            " NO_CALL, Wilson 95 % lower bound " + pct(v2.wilson) + "; read from " + ASTRA_V2_URL + ".");
      } else {
        metricCard(grid, "Astra V2 \u00b7 all figures", "not run",
          "Proposed, not approved, not built, not registered and no call made. No accuracy, trade, R or curve exists for it " +
            "and none is shown.");
      }
    }
  }

  /** Section 01, the L2L cards for one source: trades, win rate, net R and drawdown, never summed with another. */
  function l2lCardsFor(grid, strategies, source, lead, titlePrefix, scopeWords) {
    var prefix = text(titlePrefix);
    var selection = l2lSelection();
    if (selection.none) {
      metricCard(grid, "L2L trades, win rate, net R and drawdown", "no L2L row",
        "DXY is the directional benchmark and not one of the four traded lanes, so it carries no L2L figure. Choose " +
          "EUR/USD, gold, Nasdaq, BTC/USD or all five.");
      return;
    }
    var everyPooled = selection.markets.length === L2L_MARKETS.length;
    var rows = strategies.map(function (row) { return { strategy: row, pooled: pooledOf(source, row.rule), rule: row.rule }; });
    var figureOf = function (fn) {
      return rows.map(function (entry) {
        var scoped = everyPooled ? obj(entry.pooled) : marketOf(source, entry.rule, selection.markets[0]);
        return fn(scoped);
      }).join(" / ");
    };
    var sides = source === sourceOf("primary") ? "the FTMO tick-rebuilt bid/ask sides"
      : "the source the pass names: " + (text(source.label) || "not stated");
    var scope = text(scopeWords) || eligibleWords() + " the archived ladder can price";
    var basis = (text(lead) || "") + (everyPooled
      ? "pooled over the four markets on " + scope + ", on " + sides
      : MARKET_LABEL[selection.markets[0]] + " on " + scope + ", on " + sides);
    var legend = strategies.length === 2 ? " (Full 5R / Half 3R)" : " \u00b7 " + strategies[0].label;
    var totalNetR = rows.reduce(function (total, entry) { return total + (obj(entry.pooled).r_net_total || 0); }, 0);

    metricCard(grid, prefix + "Trades \u00b7 L2L filled" + legend, figureOf(function (p) { return text(p.filled || 0); }),
      "Filled orders, with target, stop and open together; " + basis + ". Orders that never filled are counted in section 04.");
    metricCard(grid, prefix + "Win rate \u00b7 L2L resolved" + legend, figureOf(function (p) { return pct(p.win_rate_pct); }),
      "Target / (target + stop) over resolved paths only; a position still open at 05:00 London is never a win or a loss. " + basis + ".");
    metricCard(grid, prefix + "Net R \u00b7 L2L" + legend, figureOf(function (p) { return signedR(p.r_net_total); }),
      "Gross equals net: the spread already sits inside the two sides of every tape, and no commission or slippage is " +
        "assumed. One R is one full-risk unit and never a currency. " + basis + ".",
      totalNetR < 0 ? "negative" : "");
    metricCard(grid, prefix + "Max drawdown \u00b7 L2L" + legend,
      figureOf(function (p) { return fixed(p.max_drawdown_r, 4) + " R (" + pct(p.max_drawdown_pct) + ")"; }),
      "Largest peak-to-trough fall of the cumulative-R curve started at 100 units, in R and as a share of its peak. " + basis + ".");
  }

  /** Section 01, the L2L cards: trades, win rate, net R and drawdown, from the Phase 22 artefact alone. */
  function overviewL2lCards(grid) {
    var primary = sourceOf("primary");
    var strategies = selectedStrategies();
    var standalone = strategies.filter(function (row) { return row.mode === "standalone"; });
    var filtered = strategies.filter(function (row) { return row.mode === "direction_filtered"; });
    var expanded = strategies.filter(function (row) { return row.mode === "standalone_expanded"; });
    if (!engineSelected("programmatic_25f")) {
      metricCard(grid, "L2L trades, win rate, net R and drawdown", "no L2L for this engine",
        "Neither Astra analysis carries an entry, stop, target or R: Astra V1 answered a direction, a band and a trade " +
          "yes or no on its twenty mornings, and Astra V2 answered its own sample with its own 1-to-5 conviction and its " +
          "own trade yes or no. Neither analysis carries an entry, stop, target or R, and these figures belong to the " +
          "Equal-Weighted Programmatic Baseline alone.");
      return;
    }
    if (standalone.length) l2lCardsFor(grid, standalone, primary, "", "");
    if (expanded.length) {
      var expandedSource = expandedStandaloneSource();
      if (!expandedSource) {
        metricCard(grid, "Expanded grid · Standalone Full 5R and Half 3R", "not run", EXPANDED_REASON);
      } else {
        var recon = reconstruction();
        l2lCardsFor(grid, expanded, expandedSource, "", "Expanded grid · ",
          text(obj(expandedSource.sessions).tested) + " sessions on the expanded fixed grid (" +
            (text(recon.label) || "retrospective fixed-grid reconstruction") + " before " +
            text(recon.first_session_after_the_anchors) + ")");
      }
    }
    if (!filtered.length) return;
    if (!directionFilteredReady()) {
      metricCard(grid, "Direction-filtered L2L · Full 5R and Half 3R", "not run", DIRECTION_FILTERED_REASON);
      return;
    }
    var filter = obj(directionFiltered().direction_filter);
    l2lCardsFor(grid, filtered, directionFilteredSource(),
      "direction-filtered pass (armed direction " + (text(filter.armed_direction) || "not stated") + " by " +
        (text(filter.rule) || "the artefact's own rule") + "); ", "Direction-filtered · ",
      text(obj(directionFilteredSource().sessions).tested) + " called sessions on the expanded fixed grid");
  }

  function renderOverview() {
    var host = document.getElementById("brOverviewBody");
    clear(host);
    var grid = el("div", null, host, "br-grid");
    overviewAccuracyCards(grid);
    overviewL2lCards(grid);
    el("p",
      "Three experiments sit on this page and none is added to another: the engine's directional accuracy over the sealed " +
        "window " + windowWords() + "; the two L2L simulations on the " + eligibleWords() + " the one archived ladder can " +
        "price; and the twenty-session Astra V1 diagnostic. Each card names the experiment its figure comes from.",
      host, "br-note");
  }

  // --- The four testing conditions, counted apart ---------------------------------------------------------------
  // The four-condition report is the scoring contract: two directional accuracy conditions and two L2L execution
  // mechanics tests. Each keeps its own denominator, its own status and its own boundary, and a blocked condition is
  // never printed as a zero: it is printed as blocked, with the coverage the report says it lacks.
  function renderConditions() {
    var host = document.getElementById("brConditionsBody");
    if (!host) return;
    clear(host);
    var report = four();
    var conditions = arr(report.conditions);
    if (!conditions.length) {
      el("p", "The four-condition report carries no conditions, so none is printed.", host, "br-empty");
      return;
    }
    var byId = function (id) { return obj(conditions.filter(function (row) { return row.id === id; })[0]); };
    var marketWords = function (market) {
      return text(market.label) + " " + pct(market.accuracy_pct) + " (" + text(market.scored) + " scored of " +
        text(market.calls) + " calls, band " + text(market.flat_band_pct) + " %)";
    };
    var rows = [];
    var one = byId(1);
    var oneBenchmark = obj(one.benchmark);
    rows.push([
      "1 \u00b7 " + text(one.title),
      "directional accuracy \u00b7 a genuine call scored against " + text(oneBenchmark.label),
      pillCell(text(one.status), "run"),
      pct(oneBenchmark.accuracy_pct) + " \u00b7 " + text(oneBenchmark.hit) + " hit, " + text(oneBenchmark.miss) +
        " miss, " + text(oneBenchmark.flat) + " flat, " + text(oneBenchmark.no_outcome) + " with no outcome \u00b7 " +
        text(oneBenchmark.scored) + " scored of " + text(oneBenchmark.calls) + " calls \u00b7 Wilson lower " +
        pct(oneBenchmark.wilson_lower_95_pct),
      "the benchmark is " + text(oneBenchmark.instrument) + ", a broker CFD quote and not the ICE cash DXY"
    ]);
    var two = byId(2);
    var scored = arr(two.markets).map(marketWords).join("; ");
    var missing = arr(two.unavailable).map(function (entry) {
      return text(entry.label) + " not scored: " + text(entry.missing_coverage);
    }).join("; ");
    rows.push([
      "2 \u00b7 " + text(two.title),
      "directional accuracy \u00b7 each market on its own call, its own denominator and its own frozen band",
      pillCell(text(two.status).replace(/_/g, " "), "run"),
      scored + (missing ? ". " + missing : ""),
      "no accuracy is blended across the four markets: the spread between the highest and the lowest is " +
        text(obj(obj(phase22().headline).four_market_direction).spread_pp) + " pp"
    ]);
    [3, 4].forEach(function (id) {
      var condition = byId(id);
      rows.push([
        id + " \u00b7 " + text(condition.title),
        "execution mechanics \u00b7 the documented reclaim rule on five-minute candles",
        pillCell(text(condition.status), "pending"),
        "0 trades, no win rate, no R and no drawdown for this condition: it is " + text(condition.status) + " on " +
          text(condition.blocked_on),
        "blocked is not zero: the contract's own coverage is missing, and no tape, ladder or setup is invented for it"
      ]);
    });
    table(host,
      ["Condition", "What it tests", "Status", "The report's own figure or blocker", "Boundary"],
      rows);

    var sessions = obj(report.sessions);
    el("p",
      "The conditions are never folded into one score and the two kinds of condition are never read as one another: " +
        "1 and 2 score a genuine directional call against a declared benchmark and are scored on the sealed window " +
        windowWords() + ", while 3 and 4 test execution mechanics and stay blocked on the coverage the report names. " +
        "A Phase 22 mechanics simulation exists on the " + eligibleWords() + " the one archived pre-session ladder can " +
        "price; it is printed in section 04 as that measurement and is not a scoring of conditions 3 and 4, whose own " +
        "contract asks for sealed five-minute tapes, a pre-session ladder and declared setups. Over the window the " +
        "run recorded " + text(sessions.calls) + " research calls (" + text(sessions.bullish) + " bullish, " +
        text(sessions.bearish) + " bearish), " + text(sessions.trades) + " trades and " +
        text(obj(sessions.abstentions).total) + " abstentions (" +
        text(obj(sessions.abstentions).deadband_no_call) + " with no call inside the deadband, " +
        text(obj(sessions.abstentions).called_but_abstained) + " called but abstained), with " +
        text(obj(sessions.outcomes).blocked) + " mornings blocked and " + text(obj(sessions.outcomes).allowed) +
        " allowed. A call is not a trade and an abstention is neither a win nor a loss.",
      host, "br-note");
  }

  // --- The three things this page keeps apart ------------------------------------------------------------------
  // A label block and nothing else: it names the three things the owner named on 2026-12-27 so that no reader has to
  // guess which is which, and it changes no weight, aggregation, threshold, factor treatment or published figure.
  function renderNaming() {
    var host = document.getElementById("brNamingBody");
    if (!host) return;
    clear(host);
    var baseline = obj(arr(diagnostic().engines)[0]);
    var rows = NAMING.map(function (row) { return [row.label, row.is, row.where]; });
    table(host, ["Name", "What it is", "Where it is on this page"], rows);
    el("p",
      "The diagnostic artefact states the baseline in its own words: \u201c" + text(baseline.what) + "\u201d. The three " +
        "names above are labels, not findings and not a rule change: the frozen books, the sealed version 12 record, " +
        "the historical 41-session results and the Astra figures are printed exactly as the committed artefacts " +
        "publish them. Nothing on this page re-weights the baseline, and nothing on this page stands in for the " +
        "research-led candidate.",
      host, "br-note");
  }

  // --- The words this page uses --------------------------------------------------------------------------------
  // One table so a reader never has to infer which of two counts a figure is. Each row states the count, what it is
  // counted over, and the artefact it comes from.
  function renderMeasures() {
    var host = document.getElementById("brMeasuresBody");
    if (!host) return;
    clear(host);
    var sessions = obj(four().sessions);
    var primary = sourceOf("primary");
    var full = pooledOf(primary, "documented_reclaim_5r");
    var half = pooledOf(primary, "documented_reclaim_3r");
    var diagnostics = obj(diagnostic().diagnostic);
    var engineAnswers = obj(diagnostics.engine_answers);
    var astraAnswers = obj(diagnostics.astra_answers);
    table(host, ["Word", "What it counts, and what it is not", "Figure on this page"], [
      ["Directional call",
        "A direction and a conviction band produced by the frozen rules on a morning. It is a research call: not " +
          "sized, not an order and not a trade. A morning with no call inside the deadband abstains from the call " +
          "rather than failing it.",
        text(sessions.calls) + " calls (" + text(sessions.bullish) + " bullish, " + text(sessions.bearish) +
          " bearish) over " + text(sessions.run) + " mornings; Astra V1 answered " +
          text(obj(astraAnswers.direction).BULLISH) + " BULLISH, " + text(obj(astraAnswers.direction).BEARISH) +
          " BEARISH and " + text(obj(astraAnswers.direction).NO_CALL) + " NO_CALL on its 20 mornings"],
      ["Abstention",
        "A morning on which the rules gave no direction (inside the deadband) or gave one and still declined the " +
          "trade. An abstention is never a win, a loss or a blocked morning.",
        text(obj(sessions.abstentions).total) + " abstentions: " + text(obj(sessions.abstentions).deadband_no_call) +
          " with no call, " + text(obj(sessions.abstentions).called_but_abstained) + " called but abstained. On the " +
          "diagnostic's 20 mornings the engine abstained from the trade on " + text(engineAnswers.trade_abstained) +
          " and Astra V1 would have traded " + text(astraAnswers.trade_yes) + " and abstained from the trade on " +
          (isNumber(astraAnswers.trade_yes) && isNumber(astraAnswers.assessments)
            ? text(astraAnswers.assessments - astraAnswers.trade_yes) : "not stated")],
      ["Blocked morning",
        "A morning a gate refused before any call was read. It never enters an accuracy denominator and is never a " +
          "loss.",
        text(obj(sessions.outcomes).blocked) + " blocked, " + text(obj(sessions.outcomes).allowed) + " allowed and " +
          text(obj(sessions.outcomes).abstained) + " abstained of " + text(sessions.run) + " mornings"],
      ["Execution trade",
        "An order the rule placed that filled on the tape. An order that never filled is an order, not a trade.",
        text(sessions.trades) + " trades in the v12 offline run; the Phase 22 L2L simulation filled " +
          text(full.filled) + " of " + text(full.orders) + " orders on the full grid and " + text(half.filled) +
          " of " + text(half.orders) + " on the half grid"],
      ["Win, loss, open",
        "A win is a path whose target was reached first; a loss is a path whose stop was reached first; a trade " +
          "still open at the 05:00 London session end is neither, and no open trade enters a win rate.",
        "Full grid: " + text(full.target) + " targets, " + text(full.stop) + " stops, " + text(full.open) +
          " open, " + text(full.no_fill) + " never filled. Half grid: " + text(half.target) + " targets, " +
          text(half.stop) + " stops, " + text(half.open) + " open, " + text(half.no_fill) + " never filled"],
      ["Win rate",
        "Target / (target + stop) over the resolved paths of that selection. It is neither a hit rate on calls nor a " +
          "share of orders placed.",
        pct(full.win_rate_pct) + " on the full grid (" + text(full.target) + " of " + text(full.resolved) +
          " resolved), " + pct(half.win_rate_pct) + " on the half grid (" + text(half.target) + " of " +
          text(half.resolved) + " resolved)"],
      ["Cumulative R",
        "The running sum, in date order, of each filled path's net R. One R is one full-risk unit and never a " +
          "currency; the spread is already inside the two sides of every tape, so net equals gross.",
        signedR(full.r_net_total) + " R on the full grid over " + text(full.filled) + " trades, " +
          signedR(half.r_net_total) + " R on the half grid over " + text(half.filled) + " trades"],
      ["Drawdown",
        "The largest peak-to-trough fall of the cumulative-R curve started at 100 units, stated in R and as a share " +
          "of the peak it fell from. It is not a money drawdown and no lot size is simulated.",
        fixed(full.max_drawdown_r, 4) + " R (" + pct(full.max_drawdown_pct) + ") on the full grid, " +
          fixed(half.max_drawdown_r, 4) + " R (" + pct(half.max_drawdown_pct) + ") on the half grid"],
      ["Two bases on one page",
        "The engine's accuracy is over the sealed window, the Astra V1 figures are the twenty-morning diagnostic's, " +
          "and the L2L figures cover the " + eligibleWords() + " the archived ladder can price. Nothing is added " +
          "across the three and the diagnostic is not full-period performance.",
        text(obj(obj(phase22().l2l_simulation).eligible_sessions).sessions_in_window) + " sessions in the window, " +
          text(obj(obj(phase22().l2l_simulation).eligible_sessions).count) + " ladder-eligible, 20 diagnostic mornings"]
    ]);
  }

  // --- 02 Analysis engine comparison ---------------------------------------------------------------------------
  function comparisonRows() {
    var block = obj(diagnostic().diagnostic);
    var dxy = obj(block.dxy);
    var engineSide = obj(dxy.engine);
    var astraSide = obj(dxy.astra_v1);
    var cost = obj(block.cost);
    var engines = arr(diagnostic().engines);
    var byId = function (id) { return obj(engines.filter(function (row) { return text(row.id) === id; })[0]); };
    var rows = [];
    var pillCell = function (word, tone) {
      var span = el("span");
      pill(span, word, tone);
      return { node: span };
    };

    if (engineSelected("programmatic_25f")) {
      var engine = byId("programmatic_25f");
      rows.push({
        cells: [
          text(engine.label), text(engine.what), pillCell("sealed", "sealed"),
          text(engineSide.scored) + " of 20", pct(engineSide.accuracy_pct), pct(engineSide.wilson_lower_95_pct),
          text(engineSide.no_call), "no API cost \u00b7 the sealed run"
        ]
      });
    }
    if (engineSelected("astra_v1")) {
      var astra = byId("astra_v1");
      rows.push({
        cells: [
          text(astra.label), text(astra.what), pillCell("run once", "run"),
          text(astraSide.scored) + " of 20", pct(astraSide.accuracy_pct), pct(astraSide.wilson_lower_95_pct),
          text(astraSide.no_call) + " (" + arr(obj(block.astra_answers).no_call_sessions).join(", ") + ")",
          usd(obj(cost).total_usd) + " for one request"
        ]
      });
    }
    if (engineSelected("astra_v2")) {
      var v2 = byId("astra_v2");
      var v2Summary = astraV2Summary();
      if (v2Summary.ready) {
        rows.push({
          cells: [
            v2Summary.label, "Published: " + text(astraV2().purpose), pillCell("run", "run"),
            text(v2Summary.scored) + " of " + text(astraV2Mornings()), pct(v2Summary.accuracy), pct(v2Summary.wilson),
            text(v2Summary.noCall), usd(obj(v2Summary.cost).total_usd) + " for " + text(obj(v2Summary.cost).requests) +
              " request" + (obj(v2Summary.cost).requests === 1 ? "" : "s")
          ]
        });
      } else {
        rows.push({
          className: "is-muted",
          cells: [
            text(v2.label), "Proposal only: " + text(v2.what_changes) + ".", pillCell("proposed", "pending"),
            "\u2014", "\u2014", "\u2014", "\u2014", "nothing paid, nothing built"
          ]
        });
      }
    }
    return rows;
  }

  // The same three engines as columns rather than rows, so the comparison is literally side by side: one measure
  // per row and each engine's own figure in its own column. A cell the engine has not published reads "not run" or
  // "awaiting" and never borrows another column's number.
  function renderComparisonSideBySide(host) {
    var block = obj(diagnostic().diagnostic);
    var dxy = obj(block.dxy);
    var engineSide = obj(dxy.engine);
    var astraSide = obj(dxy.astra_v1);
    var cost = obj(block.cost);
    var v2 = astraV2Summary();
    var engines = arr(diagnostic().engines);
    var byId = function (id) { return obj(engines.filter(function (row) { return text(row.id) === id; })[0]); };
    var engineRow = byId("programmatic_25f");
    var astraRow = byId("astra_v1");
    var v2Row = byId("astra_v2");
    var engineCard = pooledOf(sourceOf("primary"), "documented_reclaim_5r");
    var astraAnswers = obj(block.astra_answers);
    var engineAnswers = obj(block.engine_answers);

    var rows = [
      ["What it is", text(engineRow.what), text(astraRow.what),
        v2.ready ? text(astraV2().purpose) : "Proposal only: " + text(v2Row.what_changes)],
      ["State", "sealed", "run once", v2.ready ? "published" : "proposed, not built"],
      ["Sample", "the twenty diagnostic mornings", "the twenty diagnostic mornings",
        v2.ready ? astraV2SampleWords() : "not run"],
      ["DXY scored", text(engineSide.scored) + " of 20", text(astraSide.scored) + " of 20",
        v2.ready ? text(v2.scored) + " of " + text(astraV2Mornings()) : "not run"],
      ["DXY accuracy", pct(engineSide.accuracy_pct), pct(astraSide.accuracy_pct), v2.ready ? pct(v2.accuracy) : "not run"],
      ["Wilson 95 % lower", pct(engineSide.wilson_lower_95_pct), pct(astraSide.wilson_lower_95_pct),
        v2.ready ? pct(v2.wilson) : "not run"],
      ["NO_CALL", text(engineSide.no_call), text(astraSide.no_call), v2.ready ? text(v2.noCall) : "not run"],
      ["Direction answered", "a direction on all " + text(engineAnswers.direction_held) + " mornings",
        text(obj(astraAnswers.direction).BULLISH) + " BULLISH, " + text(obj(astraAnswers.direction).BEARISH) +
          " BEARISH, " + text(obj(astraAnswers.direction).NO_CALL) + " NO_CALL",
        v2.ready ? text(obj(v2.answers).BULLISH) + " BULLISH, " + text(obj(v2.answers).BEARISH) + " BEARISH, " +
          text(obj(v2.answers).NO_CALL) + " NO_CALL" : "not run"],
      ["Trade answer", "would trade " + text(engineAnswers.trade_yes) + " of 20",
        "would trade " + text(astraAnswers.trade_yes) + " of 20",
        v2.ready ? "would trade " + text(obj(v2.answers).trade_yes) + " of " + text(astraV2Mornings()) : "not run"],
      ["Execution trades, win rate, net R, drawdown",
        "not a twenty-morning figure: the engine's L2L simulation is printed in sections 03 to 05",
        "none: Astra V1 carries no entry, stop, target or R",
        "none of its own: its assessments supply a direction and a trade answer, and section 04 runs both arms on the " +
          "same 64 sessions, grid and mechanics"],
      ["Cost of the run", "no API cost \u00b7 the sealed run", usd(obj(cost).total_usd) + " for one request",
        v2.ready ? usd(obj(v2.cost).total_usd) + " for " + text(obj(v2.cost).requests) + " request(s)" : "nothing paid, nothing built"]
    ];
    table(host, ["Measure", "25-factor engine (programmatic)", "Astra V1 (gpt-6.3-astra)", "Astra V2" +
      (v2.ready ? " (" + v2.model + ")" : " (awaiting)")], rows);
    el("p",
      "One column per engine and one measure per row. The engine's L2L execution figures \u2014 " + text(engineCard.filled) +
        " filled orders, " + pct(engineCard.win_rate_pct) + " win rate, " + signedR(engineCard.r_net_total) +
        " R and " + fixed(engineCard.max_drawdown_r, 4) + " R drawdown on the full grid \u2014 are printed in sections 03 " +
        "to 05 and are not repeated here as a twenty-morning figure. " +
        (v2.ready
          ? "Astra V2's figures are read from " + ASTRA_V2_URL + " (built " + v2.builtOn + "); its l2l block is " +
            (astraV2().l2l === null || astraV2().l2l === undefined ? "null, so it carries no trade" : "published apart") + "."
          : "Astra V2's column is awaiting " + ASTRA_V2_URL + ": its model has not been run, so every cell reads not " +
            "run or proposed and none borrows a figure from the other two columns."),
      host, "br-note");
  }

  function renderComparisonHead(host) {
    var dxy = obj(obj(diagnostic().diagnostic).dxy);
    var sample = obj(diagnostic().sample);
    if (state.market !== "all" && state.market !== "DXY") {
      el("p",
        "The engine comparison was scored on DXY only: " + MARKET_LABEL[state.market] +
          " is shown in section 03. Nothing is extrapolated from the DXY result to it.",
        host, "br-note");
    }
    table(host,
      ["Engine", "What it is", "State", "DXY scored", "DXY accuracy", "Wilson 95 % lower", "NO_CALL", "Cost of the run"],
      comparisonRows(), { numeric: [3, 4, 5, 6] });
    el("p",
      "The benchmark is " + text(dxy.benchmark) + ", one polarity (" + text(dxy.polarity) + ") and one frozen flat band of " +
        text(dxy.flat_band_pct) + " % on both sides. The twenty mornings were " + text(obj(sample.cohorts).engine_miss) +
        " engine misses and " + text(obj(sample.cohorts).engine_hit) + " engine hits, drawn by digest from the " +
        text(sample.frame_mornings) + "-morning frame (" + text(sample.frame_engine_misses) + " misses and " +
        text(sample.frame_engine_hits) + " hits), so the engine's 10 of 20 is the design of the sample and not a " +
        "measurement of the engine. Seed: " + text(sample.seed) + ".",
      host, "br-note");
  }

  function renderComparisonAgreement(host) {
    var block = obj(diagnostic().diagnostic);
    var dxy = obj(block.dxy);
    var split = el("div", null, host, "br-split");
    var agreement = el("div", null, split, "br-panel");
    el("h3", "What Astra V1 did with the engine's own calls", agreement);
    var recovered = obj(dxy.recovered);
    var retained = obj(dxy.retained);
    var direction = obj(dxy.direction_agreement);
    var band = obj(dxy.band_agreement);
    var trade = obj(dxy.trade_answer_agreement);
    var grid = el("div", null, agreement, "br-grid");
    metricCard(grid, "Engine misses recovered", text(recovered.count) + " of " + text(recovered.of), text(recovered.detail) + ".");
    metricCard(grid, "Engine hits retained", text(retained.count) + " of " + text(retained.of), text(retained.detail) + ".");
    metricCard(grid, "Direction agreement", text(direction.agree) + " of " + text(direction.of),
      "Mornings on which Astra V1 gave the same direction as the engine; its NO_CALL mornings count as disagreements.");
    metricCard(grid, "Conviction band", text(band.identical) + " of " + text(band.of) + " identical",
      "Where both sides gave a band; the mean absolute difference of the two bands is " + text(band.mean_absolute_difference) + ".");
    metricCard(grid, "Trade answer", text(trade.agree) + " of " + text(trade.of) + " agree",
      "Both would trade on " + text(trade.both) + ", Astra only on " + text(trade.astra_only) + ", engine only on " +
        text(trade.engine_only) + ", neither on " + text(trade.neither) + ".");
    var astraAnswers = obj(block.astra_answers);
    var engineAnswers = obj(block.engine_answers);
    el("p",
      "Astra V1 answered " + text(obj(astraAnswers.direction).BULLISH) + " BULLISH, " + text(obj(astraAnswers.direction).BEARISH) +
        " BEARISH and " + text(obj(astraAnswers.direction).NO_CALL) + " NO_CALL; the engine held a direction on all " +
        text(engineAnswers.direction_held) + " mornings and abstained from the trade on " + text(engineAnswers.trade_abstained) +
        ". Astra V1 would have traded " + text(astraAnswers.trade_yes) + " mornings, the engine " + text(engineAnswers.trade_yes) +
        ". All " + text(astraAnswers.assessments) + " assessments were validated on the first reply and nothing was repaired.",
      agreement, "br-note");
  }

  /** One band row: "2 of 3 \u00b7 66.67 %", or the note where the band was not used. */
  function bandWords(row) {
    if (!isNumber(row.scored)) return text(row.note) || "\u2014";
    return text(row.hit) + " of " + text(row.scored) + " \u00b7 " + pct(row.accuracy_pct);
  }

  function renderComparisonBands(host) {
    var block = obj(diagnostic().diagnostic);
    var split = el("div", null, host, "br-split");
    var dxyPanel = el("div", null, split, "br-panel");
    el("h3", "Conviction bands on DXY, hit of scored", dxyPanel);
    var bandsDxy = obj(block.bands_dxy);
    var engineBands = arr(bandsDxy.engine);
    var astraBands = arr(bandsDxy.astra_v1);
    table(dxyPanel, ["Band", "25-factor engine", "Astra V1"], engineBands.map(function (row) {
      var match = astraBands.filter(function (other) { return other.band === row.band; })[0] || {};
      return ["Band " + text(row.band), bandWords(obj(row)), bandWords(obj(match))];
    }));
    el("p", text(bandsDxy.notes) + ".", dxyPanel, "br-note");

    var pooledPanel = el("div", null, split, "br-panel");
    el("h3", "Pooled over the four benchmarks by band, hit of scored", pooledPanel);
    var pooled = obj(block.bands_pooled_four_benchmarks);
    var pooledAstra = arr(pooled.astra_v1);
    table(pooledPanel, ["Band", "25-factor engine", "Astra V1"], arr(pooled.engine).map(function (row) {
      var match = pooledAstra.filter(function (other) { return other.band === row.band; })[0] || {};
      return ["Band " + text(row.band), bandWords(obj(row)), bandWords(obj(match))];
    }));
    el("p",
      text(pooled.notes) + ". Band 4 was not used by the engine; Astra band 4 reads " +
        bandWords(obj(pooledAstra.filter(function (row) { return row.band === 4; })[0])) + ", on six mornings.",
      pooledPanel, "br-note");

    var otherPanel = el("div", null, split, "br-panel");
    el("h3", "The three other benchmarks on the same twenty mornings", otherPanel);
    table(otherPanel, ["Market", "25-factor engine", "Astra V1"], arr(block.other_benchmarks).map(function (row) {
      var astra = obj(row.astra_v1);
      var extras = [];
      if (isNumber(astra.flat)) extras.push(text(astra.flat) + " flat");
      if (isNumber(astra.noOutcome)) extras.push(text(astra.noOutcome) + " with no outcome");
      if (isNumber(astra.noCall)) extras.push(text(astra.noCall) + " NO_CALL");
      // The market name is one word: "XAU/USD" must not break at its slash in a narrow panel column.
      var nameCell = el("span");
      nameCell.style.whiteSpace = "nowrap";
      nameCell.textContent = text(row.label);
      return [
        { node: nameCell },
        text(obj(row.engine).scored) + " scored \u00b7 " + pct(obj(row.engine).accuracy_pct),
        text(astra.scored) + " scored \u00b7 " + pct(astra.accuracy_pct) + (extras.length ? " (" + extras.join(", ") + ")" : "")
      ];
    }));
    el("p",
      "Same polarity and flat band per benchmark on both sides. The comparator did not print Astra flat, no-outcome or " +
        "NO_CALL splits for gold or Nasdaq, so none is shown for them and none is inferred.",
      otherPanel, "br-note");
  }

  function renderComparisonCost(host) {
    var cost = obj(obj(diagnostic().diagnostic).cost);
    var usage = obj(cost.usage);
    var panel = el("div", null, host, "br-panel");
    el("h3", "What the one request cost", panel);
    table(panel, ["Item", "Tokens", "Rate per 1M", "Cost"],
      arr(cost.lines).map(function (line) {
        return [text(line.item), text(line.tokens), "$" + fixed(line.rate_per_million, 2), "$" + fixed(line.cost_usd, 6)];
      }).concat([["Total", text(usage.total) + " tokens on the run", "", "$" + fixed(cost.total_usd, 6) + " (" + text(cost.total_words) + ")"]]),
      { numeric: [1, 2, 3] });
    var rates = obj(cost.rates_per_million);
    el("p",
      "Tokens: " + text(usage.input) + " input (" + text(usage.input_cache_write_30_minute) + " of them 30-minute cache writes, " +
        text(usage.input_cached_read) + " cached reads) and " + text(usage.output) + " output (" + text(usage.output_reasoning) +
        " reasoning), " + text(cost.requests) + " request. Rates read on " + text(cost.rates_read_on) + " from " +
        text(cost.rates_source) + ": input $" + fixed(rates.input, 2) + ", cached input $" + fixed(rates.cached_input, 2) +
        ", 30-minute cache write $" + fixed(rates.cache_write_30_minute, 2) + ", output $" + fixed(rates.output, 2) +
        " per 1M. Note: " + text(cost.note) + ". Billed at the plain input rate instead, the same tokens would read $" +
        fixed(cost.if_billed_at_plain_input_rate_usd, 4) + ".",
      panel, "br-note");
    var execution = obj(obj(diagnostic().provenance).execution);
    var model = obj(obj(diagnostic().provenance).model_call);
    el("p",
      "Run: n8n execution " + text(execution.execution_id) + " (" + text(execution.execution_mode) + ", " +
        text(execution.execution_status) + "), workflow " + text(execution.n8n_workflow_id) + " version " +
        text(execution.n8n_workflow_version_id) + ", " + text(execution.started_at_utc) + " to " + text(execution.stopped_at_utc) +
        " (" + text(execution.duration_seconds) + " s, model node " + text(execution.model_node_ms) + " ms), " +
        text(execution.requests) + " request. Model: " + text(model.model) + " over " + text(model.api) + ", reasoning effort " +
        text(model.reasoning_effort) + ", tools " + JSON.stringify(arr(model.tools)) + ", store " + String(model.store) +
        ", retry on fail " + String(model.retry_on_fail) + ", response " + text(execution.response_id) + ".",
      panel, "br-note");
  }

  function renderComparison() {
    var host = document.getElementById("brComparisonBody");
    clear(host);
    renderComparisonHead(host);
    renderComparisonSideBySide(host);
    renderComparisonAgreement(host);
    renderComparisonBands(host);
    renderComparisonCost(host);
  }

  // --- 03 Market performance -----------------------------------------------------------------------------------
  function l2lCellWords(marketKey, ruleId) {
    if (L2L_MARKETS.indexOf(marketKey) < 0) return "no L2L row \u00b7 DXY is the benchmark";
    var row = marketOf(sourceOf("primary"), ruleId, marketKey);
    if (!isNumber(row.filled)) return "not published";
    return text(row.filled) + " trades \u00b7 " + pct(row.win_rate_pct) + " win \u00b7 " + signedR(row.r_net_total) + " R";
  }

  function renderMarkets() {
    var host = document.getElementById("brMarketsBody");
    clear(host);
    var head = ["Market"];
    if (engineSelected("programmatic_25f")) head.push("25-factor engine, sealed window");
    if (engineSelected("astra_v1")) head.push("Astra V1, twenty-morning diagnostic");
    if (engineSelected("astra_v2")) head.push("Astra V2");
    if (engineSelected("programmatic_25f")) head.push("Full L2L 5R", "Half L2L 3R");

    var rows = selectedMarkets().map(function (market) {
      var cells = [market.label];
      if (engineSelected("programmatic_25f")) {
        var engine = engineDirection(market.key);
        cells.push(
          pct(engine.accuracy) + " \u00b7 " + text(engine.scored) + " of " + text(engine.calls) + " calls scored \u00b7 Wilson lower " +
            pct(engine.wilson) + " \u00b7 band " + text(engine.flatBand) + " %"
        );
      }
      if (engineSelected("astra_v1")) {
        var astra = astraDirection(market.key);
        cells.push(astra.measured
          ? (isNumber(astra.hit)
            ? text(astra.hit) + " of " + text(astra.scored) + " scored (" + text(astra.noCall) + " NO_CALL) \u00b7 " + pct(astra.accuracy) + " \u00b7 Wilson lower " + pct(astra.wilson)
            : text(astra.scored) + " scored \u00b7 " + pct(astra.accuracy))
          : "not scored in the diagnostic");
      }
      if (engineSelected("astra_v2")) {
        var v2For = astraV2Summary();
        var v2Market = market.key === "DXY"
          ? (isNumber(v2For.scored) ? { scored: v2For.scored, accuracy_pct: v2For.accuracy } : null)
          : arr(v2For.other).filter(function (entry) { return text(entry.market) === market.key; })[0];
        cells.push(v2For.ready
          ? (v2Market ? text(v2Market.scored) + " scored \u00b7 " + pct(v2Market.accuracy_pct) + " (published)"
            : "not scored in the published results")
          : "not run \u00b7 proposal only");
      }
      if (engineSelected("programmatic_25f")) {
        cells.push(l2lCellWords(market.key, "documented_reclaim_5r"), l2lCellWords(market.key, "documented_reclaim_3r"));
      }
      return cells;
    });
    table(host, head, rows);

    el("p",
      "Every accuracy here is on its own market's tape, its own denominator and its own frozen flat band, over the sealed " +
        "window " + windowWords() + "; the four condition-2 markets are never blended into a mean and the spread between " +
        "the highest and the lowest is reported instead (" + text(obj(obj(phase22().headline).four_market_direction).spread_pp) +
        " pp). DXY is scored against the FTMO DXY.cash one-hour tape under condition 1 and is not one of the traded lanes. " +
        "The Astra V1 column is the twenty-morning diagnostic and is not comparable with the engine's window figure; it is " +
        "printed beside it, never merged into it.",
      host, "br-note");
  }

  // --- 04 Strategy performance ---------------------------------------------------------------------------------
  function pillCell(word, tone) {
    var span = el("span");
    pill(span, word, tone);
    return { node: span };
  }

  function strategyResultCells(row) {
    return [
      text(row.sessions_tested) + " sessions",
      text(row.orders),
      text(row.filled) + " (" + text(row.target) + " target, " + text(row.stop) + " stop, " + text(row.open) + " open, " +
        text(row.no_fill) + " never filled)",
      pct(row.win_rate_pct),
      signedR(row.r_net_total),
      fixed(row.max_drawdown_r, 4) + " R (" + pct(row.max_drawdown_pct) + ")"
    ];
  }

  /** The execution-basis cell a strategy row carries: the source it was run on, named as the artefact names it. */
  function executionBasisFor(strategy) {
    if (strategy.mode === "direction_filtered") {
      var label = text(directionFilteredSource().label);
      return "direction-filtered pass" + (label ? ": " + label : "");
    }
    if (strategy.mode === "standalone_expanded") {
      var source = expandedStandaloneSource();
      var label2 = text(obj(source).label);
      return "expanded fixed grid" + (label2 ? ": " + label2 : "") +
        " \u00b7 " + (text(reconstruction().label) || "retrospective fixed-grid reconstruction") +
        " before " + text(reconstruction().first_session_after_the_anchors);
    }
    return "FTMO MT5 tick-rebuilt bid/ask";
  }

  function strategyRows(primary) {
    var rows = [];
    selectedStrategies().forEach(function (strategy) {
      var source = sourceForStrategy(strategy);
      if (!source) {
        rows.push({
          className: "is-muted",
          cells: [strategy.label, pillCell("not run", "pending"), "\u2014", "\u2014", "\u2014", "\u2014", "\u2014", "\u2014",
            reasonFor(strategy)]
        });
        return;
      }
      var markets = selectedL2lMarkets();
      if (!markets.length) {
        rows.push({
          className: "is-muted",
          cells: [strategy.label, pillCell("no row", "none"), "\u2014", "\u2014", "\u2014", "\u2014", "\u2014", "\u2014",
            "DXY is the directional benchmark and not one of the four traded lanes, so it carries no L2L row."]
        });
        return;
      }
      var basisWord = executionBasisFor(strategy);
      if (markets.length > 1) {
        rows.push({
          cells: [strategy.label + " \u00b7 pooled, four markets", pillCell("run", "run")].concat(
            strategyResultCells(pooledOf(source, strategy.rule)), [basisWord])
        });
      }
      markets.forEach(function (key) {
        rows.push({
          cells: [strategy.label + " \u00b7 " + MARKET_LABEL[key], pillCell("run", "run")].concat(
            strategyResultCells(marketOf(source, strategy.rule, key)), [basisWord])
        });
      });
    });
    return rows;
  }

  // Astra V2's 64 committed assessments and the engine's own call on the same 64 mornings, run through the identical
  // expanded grid and the identical mechanics. Each arm keeps its own gate reading and nothing is averaged.
  var MATCHED_LABELS = {
    engine_directional: "25-factor engine · directional gate",
    engine_trade: "25-factor engine · trade gate",
    astra_directional: "Astra V2 · directional gate",
    astra_trade: "Astra V2 · trade gate"
  };
  var MATCHED_ORDER = ["engine_directional", "engine_trade", "astra_directional", "astra_trade"];

  function renderMatchedSessions(host) {
    var block = matchedSessions();
    var sessions = block.sessions;
    if (!isNumber(sessions) || !sessions) return;
    var panel = el("div", null, host, "br-panel");
    el("h3", "Matched sessions: Astra V2's assessments against the engine, same grid and same mechanics", panel);
    el("p",
      text(block.subject) + ". " + text(sessions) + " sessions (" + text(block.balanced_primary) +
        " in the balanced primary sample), " + text(block.first_session) + " to " + text(block.last_session) +
        "; arming " + text(block.arming) + ", the expanded fixed grid, the same rule module and the same bid/ask " +
        "execution. A BULLISH dollar call arms the short side of every USD-quoted lane and a BEARISH call the long " +
        "side; a NO_CALL arms nothing and is never a miss.",
      panel, "br-note");
    var arms = obj(block.arms);
    var rows = [];
    MATCHED_ORDER.forEach(function (id) {
      var arm = obj(arms[id]);
      if (!arm.rules) return;
      ["documented_reclaim_5r", "documented_reclaim_3r"].forEach(function (ruleId) {
        var pooled = obj(obj(obj(arm.rules)[ruleId]).pooled);
        rows.push([
          MATCHED_LABELS[id] || text(arm.label) || id,
          CURVE_LABELS[ruleId] || ruleId,
          text(pooled.sessions_tested) + " sessions",
          text(pooled.orders),
          text(pooled.filled) + " (" + text(pooled.target) + " target, " + text(pooled.stop) + " stop, " + text(pooled.open) +
            " open, " + text(pooled.no_fill) + " never filled)",
          pct(pooled.win_rate_pct),
          signedR(pooled.r_net_total),
          fixed(pooled.max_drawdown_r, 4) + " R (" + pct(pooled.max_drawdown_pct) + ")"
        ]);
      });
    });
    if (rows.length) {
      table(panel, ["Arm", "Rule", "Sessions", "Orders", "Trades", "Win rate", "Net R", "Max drawdown"], rows,
        { numeric: [2, 3, 4, 5, 6, 7] });
    }
    var exchange = arr(block.session_rows);
    if (exchange.length) {
      el("p", "The exchange row: what each arm said on each of the " + exchange.length + " sessions.", panel, "br-note");
      table(panel, ["Session", "Date", "Balanced", "Engine direction", "Engine trade", "Astra direction", "Astra trade"],
        exchange.map(function (row) {
          return [text(row.session_id), text(row.date), row.balanced ? "yes" : "no", text(row.engine_direction),
            row.engine_trade ? "yes" : "no", text(row.astra_direction), row.astra_trade ? "yes" : "no"];
        }));
    }
    el("p",
      "Mechanics on the same sessions, not a verdict on either model: the directional accuracy of each arm is printed in " +
        "section 02 on its own sample and its own denominator, and neither arm's R is added to the other's.",
      panel, "br-note");
  }

  function renderStrategies() {
    var host = document.getElementById("brStrategiesBody");
    clear(host);
    var primary = sourceOf("primary");
    var alternative = sourceOf("alternative");
    var l2l = obj(phase22().l2l_simulation);

    if (!engineSelected("programmatic_25f")) {
      el("p",
        "Neither Astra analysis has an L2L result: the two simulations belong to the 25-factor engine's own Phase 22 package. " +
          "Switch the engine filter to the Equal-Weighted Programmatic Baseline, or to all three, to see them.",
        host, "br-empty");
      return;
    }

    el("p",
      "Both simulations run through the documented three-leg reclaim (`l2l_reclaim.js`, version " +
        text(obj(ruleOf(primary, "documented_reclaim_5r").rule).version) + "): a line held, left and reclaimed on closed " +
        "five-minute candles, a limit at the reclaimed line after the arming close, the next ladder line as the target and " +
        "the stop at that distance divided by the multiple. Arming is " + text(obj(l2l.arming).mode) +
        " (owner decision D1), direction " + text(l2l.direction) + ", the ladder is the one archived snapshot stamped " +
        text(obj(obj(l2l.eligible_sessions).snapshot).generated_at_utc) + ", and only the " + eligibleWords() +
        " are simulated (decision D2: no level is invented for the other " +
        text(obj(l2l.eligible_sessions).excluded_sessions) + ").",
      host, "br-note");

    table(host,
      ["Strategy", "State", "Sessions", "Orders", "Trades", "Win rate", "Net R", "Max drawdown", "Execution basis"],
      strategyRows(primary),
      { numeric: [2, 3, 4, 5, 6, 7] });

    if (directionFilteredReady()) {
      var filter = obj(directionFiltered().direction_filter);
      el("p",
        "Direction-filtered pass, read from " + DIRECTION_FILTERED_URL + " and filed apart from the standalone simulation: " +
          "the direction armed is " + (text(filter.armed_direction) || "not stated") + " by " +
          (text(filter.rule) || "the artefact's own rule") + (text(filter.note) ? " (" + text(filter.note) + ")" : "") +
          ". The filter this pass applies is the artefact's own and is not re-derived here: these rows are never " +
          "added to, and never replace, the standalone rows above.",
        host, "br-note");
    }

    // The expanded-grid pass: a second scope for the same two rules. The 41-session rows above stay the archived
    // snapshot's own result; these rows price the whole window on a grid extended mechanically from the same
    // anchors, and the artefact's own word for a session before those anchors is printed wherever they appear.
    if (directionFilteredReady() && (text(reconstruction().label) || text(expandedGrid().path))) {
      var recon = reconstruction();
      var grid = expandedGrid();
      var before = text(recon.sessions_before_the_anchors);
      var after = text(recon.sessions_from_the_snapshot_on);
      el("p",
        "Expanded fixed grid, read from " + text(grid.path) + " (" + text(obj(grid.totals).full_rungs) + " full rungs and " +
          text(obj(grid.totals).half_rungs) + " half rungs over the four lanes, the same anchors and the same spacing as the " +
          "archived marks): " + (text(recon.label) || "retrospective fixed-grid reconstruction") + ". " +
          (text(recon.statement) || "") + " " + before + " of the " + text(obj(obj(directionFiltered().source).window).sessions) +
          " sessions opened before " + text(recon.first_session_after_the_anchors) + " and " + after + " did not; the " +
          after + " keep their archived-snapshot result in the Phase 22 artefact, and the wider grid's own figure for them " +
          "is filed here, apart and never added to it.",
        host, "br-note");
    }

    var split = el("div", null, host, "br-split");

    renderMatchedSessions(host);

    var altPanel = el("div", null, split, "br-panel");
    el("h3", "Second source, filed apart and never blended", altPanel);
    table(altPanel, ["Strategy", "Orders", "Trades", "Win rate", "Net R", "Max drawdown"],
      ["documented_reclaim_5r", "documented_reclaim_3r"].map(function (ruleId) {
        var row = pooledOf(alternative, ruleId);
        return [
          text(obj(ruleOf(alternative, ruleId).rule).label) || ruleId,
          text(row.orders), text(row.filled), pct(row.win_rate_pct), signedR(row.r_net_total),
          fixed(row.max_drawdown_r, 4) + " R (" + pct(row.max_drawdown_pct) + ")"
        ];
      }),
      { numeric: [1, 2, 3, 4, 5] });
    el("p",
      "The same rule, the same ladder and the same 41 sessions on the " + text(obj(alternative).label) +
        ". The two venues disagree on the sign of the half-grid total, which is what eleven sessions of one ladder can " +
        "do: these are a mechanics measurement, not a strategy result, and the primary basis is the FTMO tick-rebuilt " +
        "tape above.",
      altPanel, "br-note");

    var defsPanel = el("div", null, split, "br-panel");
    el("h3", "How each figure is counted", defsPanel);
    var definitions = obj(l2l.definitions);
    var list = el("ul", null, defsPanel);
    ["trades", "win_rate", "r_gross_and_r_net", "drawdown_and_equity", "no_carry"].forEach(function (key) {
      if (text(definitions[key])) el("li", text(definitions[key]), list);
    });
    el("p",
      directionFilteredReady()
        ? "The direction-filtered variants are read from " + DIRECTION_FILTERED_URL + ", filed apart from the standalone " +
            "simulation and never added to it: the filter is declared in that artefact and its own controls are quoted " +
            "here, so the two passes keep their own denominators."
        : "The direction-filtered variants are named in the filter and shown as not run: no artefact on this page carries a " +
            "direction-filtered L2L pass, and the private five-minute tapes one would need are not in this repository.",
      defsPanel, "br-note");
  }

  // --- 05 Equity curves ----------------------------------------------------------------------------------------
  var CURVE_COLOURS = { documented_reclaim_5r: "#b8841a", documented_reclaim_3r: "#2a4e8a" };
  var STRATEGY_COLOURS = {
    standalone_full_5r: "#b8841a",
    standalone_half_3r: "#2a4e8a",
    direction_filtered_full_5r: "#c9552b",
    direction_filtered_half_3r: "#2f7d7a",
    standalone_full_5r_expanded: "#c9a227",
    standalone_half_3r_expanded: "#6a8caf"
  };
  var CURVE_LABELS = { documented_reclaim_5r: "Full L2L 5R", documented_reclaim_3r: "Half L2L 3R" };
  function colourOf(strategy) { return STRATEGY_COLOURS[strategy.id] || CURVE_COLOURS[strategy.rule]; }
  function seriesSuffix(strategy) {
    if (strategy.mode === "direction_filtered") return " (direction-filtered)";
    if (strategy.mode === "standalone_expanded") return " (expanded grid)";
    return "";
  }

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
    svgEl("line", { x1: left, x2: W - right, y1: y(100), y2: y(100), stroke: "#9a9388", "stroke-width": 1, "stroke-dasharray": "3 3" }, svg);
    svgEl("line", { x1: left, x2: left, y1: top, y2: top + plotH, stroke: "#ded7ca", "stroke-width": 1 }, svg);
    svgEl("line", { x1: left, x2: W - right, y1: top + plotH, y2: top + plotH, stroke: "#ded7ca", "stroke-width": 1 }, svg);
    var label = function (value, textValue) {
      var node = svgEl("text", { x: 4, y: y(value) + 3.5, "font-size": 9.5, fill: "#6d675d",
        "font-family": "IBM Plex Mono, Consolas, monospace" }, svg);
      node.textContent = textValue;
    };
    label(max, fixed(max, 1));
    label(min, fixed(min, 1));
    label(100, "100");
    var footLabel = function (index, word, anchor) {
      var node = svgEl("text", { x: x(index), y: H - 6, "font-size": 9.5, fill: "#6d675d", "text-anchor": anchor,
        "font-family": "IBM Plex Mono, Consolas, monospace" }, svg);
      node.textContent = word;
    };
    footLabel(0, "trade 1", "start");
    footLabel(maxTrades - 1, "trade " + maxTrades, "end");

    series.forEach(function (entry) {
      var path = arr(entry.points).map(function (point, index) {
        return (index === 0 ? "M" : "L") + x(index).toFixed(1) + " " + y(point.equity_units).toFixed(1);
      }).join(" ");
      if (!path) return;
      svgEl("path", { d: path, fill: "none", stroke: entry.colour, "stroke-width": 1.8, "stroke-linejoin": "round",
        "stroke-linecap": "round" }, svg);
    });
    return card;
  }

  function curveSeriesFor(primary, marketKey) {
    var out = [];
    selectedStrategies().forEach(function (strategy) {
      var source = sourceForStrategy(strategy);
      if (!source) return;
      var scoped = marketKey === "pooled" ? pooledOf(source, strategy.rule) : marketOf(source, strategy.rule, marketKey);
      out.push({
        colour: colourOf(strategy),
        points: arr(scoped.equity_curve),
        words: CURVE_LABELS[strategy.rule] + seriesSuffix(strategy) +
          ": " + text(scoped.filled) + " trades, net " + signedR(scoped.r_net_total) +
          " R, max drawdown " + fixed(scoped.max_drawdown_r, 4) + " R"
      });
    });
    return out;
  }

  function renderCurves() {
    var host = document.getElementById("brCurvesBody");
    clear(host);
    if (!engineSelected("programmatic_25f")) {
      el("p",
        "There is no equity curve for either Astra analysis. Astra V1 answered a direction, a band and a trade yes or no " +
          "on its twenty mornings and carries no entry, stop, target or R; Astra V2 answered its own sample with its own " +
          "1-to-5 conviction and its own trade yes or no and carries none either. Only the Equal-Weighted Programmatic " +
          "Baseline's L2L simulations have a cumulative-R curve, and they are shown under the engine filter.",
        host, "br-empty");
      return;
    }
    var available = selectedStrategies().filter(function (row) { return !!sourceForStrategy(row); });
    if (!available.length) {
      el("p", absentPassWords("equity curves: "), host, "br-empty");
      return;
    }
    var markets = selectedL2lMarkets();
    if (!markets.length) {
      el("p",
        "DXY has no L2L curve: it is the directional benchmark, not one of the four traded lanes. Choose another market " +
          "or all five.",
        host, "br-empty");
      return;
    }
    var primary = sourceOf("primary");
    var charts = el("div", null, host, "br-charts");
    var pooledSeries = curveSeriesFor(primary, "pooled");
    if (markets.length > 1) {
      curveChart(charts, "Pooled, four markets",
        pooledSeries.map(function (entry) { return entry.words; }).join(" \u00b7 "),
        pooledSeries.map(function (entry) { return { colour: entry.colour, points: entry.points }; }));
    }
    markets.forEach(function (key) {
      var series = curveSeriesFor(primary, key);
      curveChart(charts, MARKET_LABEL[key],
        series.map(function (entry) { return entry.words; }).join(" \u00b7 "),
        series.map(function (entry) { return { colour: entry.colour, points: entry.points }; }));
    });

    var legend = el("div", null, host, "br-legend");
    available.forEach(function (strategy) {
      var item = el("span", null, legend);
      var swatch = el("span", null, item, "br-swatch");
      swatch.style.background = colourOf(strategy);
      item.append(document.createTextNode(strategy.label));
    });
    el("p",
      "Each curve is the cumulative R of its own filled paths started at 100 units, in date order, drawn straight from " +
        "the Phase 22 artefact with nothing smoothed and nothing rescaled to money. The pooled curve runs the lanes in the " +
        "order EUR/USD, gold, Nasdaq, BTC/USD. The dashed line is the 100-unit start.",
      host, "br-note");
  }

  // --- 06 Trade replay gallery ---------------------------------------------------------------------------------
  function priceWords(value) {
    if (!isNumber(value)) return "\u2014";
    var size = Math.abs(value);
    if (size >= 1000) return value.toFixed(1);
    if (size >= 100) return value.toFixed(2);
    if (size >= 10) return value.toFixed(3);
    return value.toFixed(5);
  }

  function galleryTrades() {
    var out = [];
    selectedStrategies().forEach(function (strategy) {
      var source = sourceForStrategy(strategy);
      if (!source) return;
      selectedL2lMarkets().forEach(function (key) {
        arr(marketOf(source, strategy.rule, key).paths).forEach(function (path) {
          if (path.filled !== true) return;
          out.push({ strategy: strategy, market: key, path: path });
        });
      });
    });
    if (state.outcome !== "all") {
      out = out.filter(function (trade) { return text(trade.path.outcome) === state.outcome; });
    }
    out.sort(function (a, b) {
      var byDate = text(b.path.date).localeCompare(text(a.path.date));
      if (byDate !== 0) return byDate;
      var byMarket = text(a.market).localeCompare(text(b.market));
      if (byMarket !== 0) return byMarket;
      return text(a.path.rule).localeCompare(text(b.path.rule));
    });
    return out;
  }

  /** The schematic: the published prices to scale, the time axis schematic and said to be. */
  function tradeSchematic(card, path) {
    var outcome = text(path.outcome);
    var colour = outcome === "target" ? "#246b48" : outcome === "stop" ? "#a53030" : "#707781";
    var W = 268, H = 122, left = 52, right = 84, top = 10, bottom = 10;
    var plotW = W - left - right, plotH = H - top - bottom;
    var values = [path.entry, path.stop, path.target, path.exit].filter(isNumber);
    var min = Math.min.apply(null, values), max = Math.max.apply(null, values);
    if (max === min) max = min + (Math.abs(min) * 0.001 || 1);
    var pad = (max - min) * 0.06;
    min -= pad;
    max += pad;
    var y = function (value) { return top + plotH - ((value - min) / (max - min)) * plotH; };
    var armedX = left + plotW * 0.18;
    var fillX = left + plotW * 0.42;
    var exitX = left + plotW * 0.92;

    var svg = svgEl("svg", { viewBox: "0 0 " + W + " " + H, role: "img", focusable: "false",
      "aria-label": "Schematic of " + text(path.market) + " " + text(path.date) + " " + text(path.direction) + ": entry " +
        priceWords(path.entry) + ", stop " + priceWords(path.stop) + ", target " + priceWords(path.target) + ", outcome " +
        outcome }, card);
    var rule = function (value, colourCode, dash, word) {
      var yy = y(value);
      svgEl("line", { x1: left, x2: left + plotW, y1: yy, y2: yy, stroke: colourCode, "stroke-width": 1.2,
        "stroke-dasharray": dash || "none" }, svg);
      var node = svgEl("text", { x: left + plotW + 6, y: yy + 3, "font-size": 9.5, fill: "#3b372f",
        "font-family": "IBM Plex Mono, Consolas, monospace" }, svg);
      node.textContent = word + " " + priceWords(value);
    };
    rule(path.target, "#246b48", "4 3", "target");
    rule(path.entry, "#171612", "none", "entry");
    rule(path.stop, "#a53030", "4 3", "stop");
    svgEl("line", { x1: armedX, x2: armedX, y1: top, y2: top + plotH, stroke: "#ded7ca", "stroke-width": 1, "stroke-dasharray": "2 3" }, svg);
    svgEl("line", { x1: fillX, x2: fillX, y1: top, y2: top + plotH, stroke: "#ded7ca", "stroke-width": 1, "stroke-dasharray": "2 3" }, svg);
    var armedLabel = svgEl("text", { x: armedX, y: H - 1, "font-size": 9, fill: "#6d675d", "text-anchor": "middle",
      "font-family": "IBM Plex Mono, Consolas, monospace" }, svg);
    armedLabel.textContent = "armed";
    var fillLabel = svgEl("text", { x: fillX, y: H - 1, "font-size": 9, fill: "#6d675d", "text-anchor": "middle",
      "font-family": "IBM Plex Mono, Consolas, monospace" }, svg);
    fillLabel.textContent = "fill";
    if (isNumber(path.exit)) {
      svgEl("line", { x1: fillX, x2: exitX, y1: y(path.entry), y2: y(path.exit), stroke: colour, "stroke-width": 2,
        "stroke-linecap": "round" }, svg);
      svgEl("circle", { cx: exitX, cy: y(path.exit), r: 3.4, fill: colour }, svg);
      var exitLabel = svgEl("text", { x: left + plotW + 6, y: y(path.exit) + 3, "font-size": 9.5, fill: colour,
        "font-family": "IBM Plex Mono, Consolas, monospace" }, svg);
      exitLabel.textContent = "exit " + priceWords(path.exit);
    }
    var xLabel = svgEl("text", { x: exitX, y: H - 1, "font-size": 9, fill: "#6d675d", "text-anchor": "end",
      "font-family": "IBM Plex Mono, Consolas, monospace" }, svg);
    xLabel.textContent = text(path.exit_at_utc).slice(11, 16) + " UTC";
    return svg;
  }

  function tradeCard(host, trade) {
    var path = obj(trade.path);
    var outcome = text(path.outcome);
    var tone = outcome === "target" ? "is-target" : outcome === "stop" ? "is-stop" : "is-open";
    var card = el("article", null, host, "br-trade " + tone);
    card.setAttribute("data-br-trade", text(trade.market) + "|" + text(path.date) + "|" + text(path.rule) + "|" + outcome);
    el("h3", MARKET_LABEL[trade.market] + " \u00b7 " + text(path.date), card);
    el("p", trade.strategy.label + " \u00b7 " + text(path.direction) + " \u00b7 " + outcome, card, "br-trade-meta");
    tradeSchematic(card, path);
    var list = el("dl", null, card);
    var field = function (word, value) {
      el("dt", word, list);
      el("dd", value, list);
    };
    field("Reclaim line", priceWords(path.line));
    var reclaim = obj(path.reclaim);
    field("Reclaim formation",
      (text(reclaim.held_at_utc) ? "held " + stamp(reclaim.held_at_utc) + " \u00b7 " : "") +
        (text(reclaim.left_at_utc) ? "left " + stamp(reclaim.left_at_utc) + " \u00b7 " : "") +
        (text(reclaim.reclaimed_at_utc) ? "reclaimed " + stamp(reclaim.reclaimed_at_utc) : "not stated by the artefact"));
    field("Entry", priceWords(path.entry));
    field("Stop", priceWords(path.stop));
    field("Target", priceWords(path.target));
    field("Risk / reward", priceWords(path.risk) + " / " + priceWords(path.reward));
    field("Outcome", outcome + " \u00b7 " + signedR(path.r_net) + " R");
    field("Armed", stamp(path.armed_at_utc));
    field("Filled", stamp(path.fill_at_utc));
    field("Exit", stamp(path.exit_at_utc) + " \u00b7 " + text(path.candles_held) + " candles held");
    return card;
  }

  function renderGallery() {
    var host = document.getElementById("brGalleryBody");
    clear(host);
    if (!engineSelected("programmatic_25f")) {
      el("p",
        "No trades are replayed for either Astra analysis: neither has an entry, stop, target or R. The gallery holds the " +
          "25-factor engine's own Phase 22 paths.",
        host, "br-empty");
      return;
    }
    var available = selectedStrategies().filter(function (row) { return !!sourceForStrategy(row); });
    if (!available.length) {
      el("p", absentPassWords("trades: "), host, "br-empty");
      return;
    }
    var trades = galleryTrades();
    var bar = el("div", null, host, "br-gallery-bar");
    [["all", "All filled trades"], ["target", "Targets"], ["stop", "Stops"], ["open", "Open at the session end"]].forEach(function (pair) {
      var chip = el("button", pair[1], bar, "br-chip");
      chip.type = "button";
      chip.setAttribute("data-br-outcome", pair[0]);
      chip.setAttribute("aria-pressed", state.outcome === pair[0] ? "true" : "false");
      chip.addEventListener("click", function () {
        state.outcome = pair[0];
        state.shown = 18;
        renderGallery();
      });
    });
    el("span",
      trades.length + " trade" + (trades.length === 1 ? "" : "s") + " match the filters; the newest are shown first.",
      bar, "br-note");

    if (!trades.length) {
      el("p",
        selectedL2lMarkets().length ? "No filled trade matches these filters." :
          "DXY has no L2L trade to replay: it is the directional benchmark, not one of the four traded lanes.",
        host, "br-empty");
      return;
    }
    var grid = el("div", null, host, "br-gallery");
    trades.slice(0, state.shown).forEach(function (trade) { tradeCard(grid, trade); });
    if (trades.length > state.shown) {
      var more = el("button", "Show " + Math.min(18, trades.length - state.shown) + " more", host, "br-chip");
      more.type = "button";
      more.setAttribute("data-br-more", "true");
      more.style.marginTop = "12px";
      more.addEventListener("click", function () {
        state.shown += 18;
        renderGallery();
      });
    }
    el("p",
      "Every price here is one the Phase 22 artefact publishes for the trade: the reclaim line, the entry, the stop, the " +
        "target and the exit, and the reclaim formation - held, then left, then reclaimed - as the path records it. " +
        "The private five-minute tape is not in this repository, so the schematic draws the marks and the outcome, not " +
        "the intraday shape, and its time axis is schematic. An open trade is marked inside the session and is never a " +
        "win or a loss.",
      host, "br-note");
    renderPrivatePreviewPointer(host);
  }

  // --- The private candle preview -------------------------------------------------------------------------------
  // The actual five-minute candles are a private local research copy under the gatherer's .local store: they are not
  // committed, not redistributed and not published. The preview that draws them is a local page served on loopback
  // by scripts/serve_private_replay_preview.js, which reads a tape only for a request on this machine, only for a
  // date inside the 41 ladder-eligible sessions and only when the committed authorisation record permits it. The
  // published page links to it and holds no candle of its own.
  function renderPrivatePreviewPointer(host) {
    var panel = el("div", null, host, "br-panel");
    el("h3", "Private five-minute candle preview", panel);
    el("p",
      "The gallery above draws each trade's published marks from the artefact. The actual M5 candles, the ladder " +
        "levels marked before the session and the path through them are a private local research copy and are not " +
        "published here. They can be read in the authorised private preview: " + PRIVATE_PREVIEW_PAGE + ", served by " +
        "npm run preview:private-replay on 127.0.0.1 only, which draws a tape when the committed authorisation record " +
        "permits it and refuses every other request.",
      panel, "br-note");
    var link = el("a", "Open the private preview page \u2192", panel, "br-chip");
    link.href = PRIVATE_PREVIEW_PAGE;
    link.setAttribute("data-br-private-preview", PRIVATE_PREVIEW_PAGE);
    el("p",
      "Without that server the page loads nothing: it has no tape of its own, and no candle is ever committed here.",
      panel, "br-note");
  }

  // --- Reproducibly selected examples ---------------------------------------------------------------------------
  // Five wins and five losses per market, rule and pass, chosen by the digest rule in backtest-results-selection.js
  // and by nothing else: no example is picked by hand, and the same artefacts give the same ten on any machine.
  var PASS_LABEL = {
    standalone: "Standalone",
    direction_filtered: "Direction-filtered",
    standalone_expanded: "Standalone (expanded grid)"
  };

  function exampleWords(entry, selection) {
    var digest = selection.keyOf(entry).slice(0, 8);
    return text(entry.date) + " " + text(entry.direction) + " @ " + priceWords(entry.line) +
      (text(entry.outcome) ? " (" + text(entry.outcome) + ")" : "") + " sha256 " + digest;
  }

  function renderExamples() {
    var host = document.getElementById("brExamplesBody");
    if (!host) return;
    clear(host);
    var selection = window.BacktestResultsSelection;
    if (!selection) {
      el("p",
        "The selection module did not load, so no example is drawn rather than a hand-picked one.",
        host, "br-empty");
      return;
    }
    var entries = [];
    var order = [];
    selectedStrategies().forEach(function (strategy) {
      var source = sourceForStrategy(strategy);
      if (!source) return;
      selectedL2lMarkets().forEach(function (key) {
        order.push({ market: key, rule: strategy.rule, pass: strategy.mode });
        arr(marketOf(source, strategy.rule, key).paths).forEach(function (path) {
          if (path.filled !== true) return;
          entries.push({
            market: key, rule: strategy.rule, pass: strategy.mode, date: path.date, direction: path.direction,
            line: path.line, outcome: path.outcome
          });
        });
      });
    });
    if (!entries.length) {
      el("p",
        selectedL2lMarkets().length
          ? "No filled trade is published for this selection, so there is no example to select."
          : "DXY has no L2L trade: it is the directional benchmark, not one of the four traded lanes.",
        host, "br-empty");
      return;
    }
    var picked = selection.selectExamples(entries, { perGroup: 5, order: order });
    el("p",
      "Selection rule, stated so anyone can reproduce it: " + picked.rule + ", the line built from the four fields " +
        "the artefact publishes for the path. The digest is printed under each example (its first eight hex " +
        "characters) so the choice can be checked without rerunning the page. Where a group has fewer than five of an " +
        "outcome, every one it has is listed and the shortfall is stated rather than padded.",
      host, "br-note");
    table(host, ["Market", "Strategy", "Targets in the group", "Stops in the group", "Five wins", "Five losses"],
      picked.groups.map(function (group) {
        var label = (PASS_LABEL[group.pass] || group.pass || "") + " " + (CURVE_LABELS[group.rule] || group.rule);
        var winsWords = group.wins.length
          ? group.wins.map(function (entry) { return exampleWords(entry, selection); }).join("; ")
          : "none: the group has no target";
        var lossesWords = group.losses.length
          ? group.losses.map(function (entry) { return exampleWords(entry, selection); }).join("; ")
          : "none: the group has no stop";
        return [
          MARKET_LABEL[group.market] || group.market,
          label + (group.pass === "standalone" || group.pass === "standalone_expanded" ? "" : " (pass)"),
          text(group.targets) + (group.targets < picked.size ? " (fewer than " + picked.size + ")" : ""),
          text(group.stops) + (group.stops < picked.size ? " (fewer than " + picked.size + ")" : ""),
          winsWords,
          lossesWords
        ];
      }));
  }

  // --- 07 Session-level evidence --------------------------------------------------------------------------------
  // The per-morning rows, the 25-factor register, the sealed record's own counts and the two validated artefacts (the
  // per-morning replay and the factor-level audit) are drawn by backtester/assets/backtest-results-session-evidence.js.
  // The page hands it the artefacts it has already read, builds the four testing conditions once and keeps them, and
  // re-draws only when section 07's own filters move: a change in the bar above never rebuilds the 521 mornings.
  function evidenceModule() {
    return typeof window === "object" && window ? window.BacktestResultsSessionEvidence || null : null;
  }
  function artefactPresent(value) {
    return !!value && typeof value === "object" && Object.keys(value).length > 0;
  }
  function sourcePresent(name) { return !!data && artefactPresent(data[name]); }
  function sessionEvidence() {
    if (!data) return null;
    if (data.sessionEvidence) return data.sessionEvidence;
    var module = evidenceModule();
    if (!module) return null;
    data.sessionEvidence = module.build({
      executable: data.executable,
      diagnostic: diagnostic(),
      phase22: phase22(),
      four: four(),
      requirements: data.requirements,
      directionFiltered: data.directionFiltered,
      astraV2Export: data.astraV2Export,
      replay: data.replay,
      factorAudit: data.factorAudit
    });
    return data.sessionEvidence;
  }
  function renderSessionEvidence() {
    var host = document.getElementById("brSessionEvidenceBody");
    if (!host) return;
    clear(host);
    var module = evidenceModule();
    var evidence = sessionEvidence();
    if (!module || !evidence) {
      el("p", "The module that draws the session-level evidence did not load, so no row is drawn here. Nothing is " +
        "substituted for it.", host, "br-empty");
      return;
    }
    if (!sourcePresent("executable")) {
      el("p", "The Equal-Weighted Programmatic Baseline's sealed per-morning record is not published in this " +
        "repository at " + EXECUTABLE_URL + ", so no morning is drawn here. Nothing is filled in from another " +
        "artefact.", host, "br-empty");
      return;
    }
    module.render(host, evidence);
  }

  // --- 08 Four-engine comparison ---------------------------------------------------------------------------------
  // The Data Gatherer's comparative package (2026-12-28), drawn by backtester/assets/backtest-results-comparison.js.
  // The module reconciles every published total before a row is drawn; this page hands it the two artefacts it has
  // already read, the summary the comparative evidence PDF reads, and whether the reviewed PDF is published yet.
  function comparisonModule() {
    return typeof window === "object" && window ? window.BacktestResultsComparison || null : null;
  }
  function comparisonModel(module) {
    if (!data) return null;
    if (data.comparisonModel === undefined) {
      data.comparisonModel = module.build({ comparison: data.comparison, replay: data.replay });
    }
    return data.comparisonModel;
  }
  /** Does the published summary the PDF reads carry the very rows this page has just computed? */
  function comparisonSummaryCheck(module, model) {
    var published = data.comparisonSummary;
    if (!artefactPresent(published)) return null;
    var summary = model && model.ok ? module.summaryOf(model) : null;
    var directional = text(published && published.directional ? published.directional.length : "") === "" ? null : published.directional.length;
    var execution = text(published && published.execution ? published.execution.length : "") === "" ? null : published.execution.length;
    return {
      present: true,
      directionalRows: isNumber(directional) ? directional : null,
      executionRows: isNumber(execution) ? execution : null,
      matches: !!summary && JSON.stringify(published.directional) === JSON.stringify(summary.directional) &&
        JSON.stringify(published.execution) === JSON.stringify(summary.execution),
      builtOn: text(published.built_on),
      digest: text(obj(published.source).comparison && obj(obj(published.source).comparison).sha256)
    };
  }
  function renderFourEngineComparison() {
    var host = document.getElementById("brFourEngineBody");
    if (!host) return;
    clear(host);
    var module = comparisonModule();
    if (!module) {
      el("p", "The module that draws the four-engine comparison did not load, so no row is drawn here. Nothing is " +
        "substituted for it.", host, "br-empty");
      return;
    }
    var model = comparisonModel(module);
    module.render(host, model, {
      pdfPublished: data.comparisonPdf === true,
      summary: comparisonSummaryCheck(module, model)
    });
  }

  // --- Where every figure comes from ---------------------------------------------------------------------------
  function renderSources() {
    var host = document.getElementById("brSourcesBody");
    clear(host);
    var provenance = obj(diagnostic().provenance);
    var artefactRows = [
      [PHASE22_URL,
        "the engine's Phase 22 outcome and execution results over sealed dataset version " + text(obj(phase22().source).dataset_version) +
          " (seal " + text(obj(phase22().source).seal_id) + "): BTC/USD directional accuracy, the four-market comparison and " +
          "the two L2L reclaim simulations on the " + eligibleWords() + ", with every path and every equity curve",
        text(phase22().schema_version) + " \u00b7 " + text(phase22().built_on)],
      [FOUR_URL,
        "the four-condition report over the same sealed record: condition 1's DXY benchmark over " + windowWords() +
          ", condition 2's four markets and the status of the two L2L mechanics tests",
        text(four().schema_version) + " \u00b7 " + text(four().built_on)],
      [DIAGNOSTIC_URL,
        "the Astra V1 twenty-session diagnostic, transcribed from the challenger lane's build record (" + text(provenance.record) +
          " on " + text(provenance.record_branch) + ", commit " + text(provenance.record_commit) + ", sha256 " +
          text(provenance.record_sha256) + "); that record is not merged into this branch and is not in this tree, so the " +
          "figures are read from this artefact and nowhere else",
        text(diagnostic().schema_version) + " \u00b7 " + text(diagnostic().built_on)],
      [DIRECTION_FILTERED_URL,
        directionFilteredReady()
          ? "the four expanded-grid L2L runs over the " + text(obj(obj(directionFiltered().source).window).sessions) +
              "-session window: the programmatic 25-factor direction-filtered Full L2L 5R and Half L2L 3R (armed " +
              (text(obj(directionFiltered().direction_filter).armed_direction) || "direction not stated") + " by " +
              (text(obj(directionFiltered().direction_filter).rule) || "the artefact's own rule") +
              "), the standalone Full L2L 5R and Half L2L 3R with direction both, and the matched-session comparison of " +
              "Astra V2's " + text(matchedSessions().sessions) + " assessments against the engine, each filed apart"
          : "not published yet: the direction-filtered and expanded-grid Full L2L 5R and Half L2L 3R rows stay shown as not run, with the reason",
        text(directionFiltered().schema_version) + (directionFilteredReady() ? " \u00b7 " + text(directionFiltered().built_on) : "")],
      [text(expandedGrid().path),
        directionFilteredReady()
          ? "the mechanically extended ladders: the same two hand-marked anchors and the same spacing per lane, every rung " +
              "from step " + text(obj(obj(expandedGrid().instruments).EURUSD).first_step) + " to " +
              text(obj(obj(expandedGrid().instruments).EURUSD).last_step) + " on EUR/USD and the same for the other three, " +
              "with the half grid as the midpoint of every adjacent pair and each rung's origin recorded"
          : "not published yet: no expanded ladder exists on this page",
        directionFilteredReady() ? text(expandedGrid().schema_version) + " \u00b7 " + text(directionFiltered().built_on) : ""],
      [ASTRA_V2_URL,
        astraV2Ready()
          ? "Astra V2's published results: " + astraV2Summary().label + " over " + text(obj(astraV2Summary().sample).mornings) +
              " mornings, transcribed from the challenger lane's Coordinator report (execution " +
              text(obj(astraV2Summary().execution).execution_id) + " of " +
              text(obj(astraV2Summary().execution).n8n_workflow_id) + ") and its run record"
          : "not published yet: Astra V2 remains a proposal only and every V2 cell reads not run or proposed",
        text(astraV2().schema_version) + (astraV2Ready() ? " \u00b7 " + text(astraV2().built_on) : "")],
      [EXECUTABLE_URL,
        sourcePresent("executable")
          ? "the Equal-Weighted Programmatic Baseline's sealed per-morning record: every morning of the sealed window " +
              "with the direction, the net score the twelve voting signals summed to, the band the frozen lookup gave " +
              "it, the gate reading, the checks it passed or failed and whether a trade was approved. Section 07 draws " +
              "one row per morning from it and opens a morning onto the 25 factors"
          : "not published yet: section 07 has no per-morning row to draw and says so in words",
        text(obj(data.executable).schema_version) + (sourcePresent("executable") ? " \u00b7 " + text(obj(data.executable).built_on) : "")],
      [REQUIREMENTS_URL,
        sourcePresent("requirements")
          ? "the 25-factor register: each factor's code, name, role, family and the sources it is read from, as the " +
              "implementation requirements state them. Section 07 prints it beside the audit and names no factor the " +
              "register does not"
          : "not published yet: the register section 07 would print beside the audit is absent",
        text(obj(data.requirements).schema_version) + (sourcePresent("requirements") ? " \u00b7 " + text(obj(data.requirements).built_on) : "")],
      [ASTRA_V2_EXPORT_URL,
        sourcePresent("astraV2Export")
          ? "Astra V2's own per-morning answers on its committed sample: the direction, the band its own answer states, " +
              "the trade answer and the outcome that answer met. Section 07 reads it as the second model and borrows " +
              "nothing for it from the baseline"
          : "not published yet: no Astra V2 per-morning answer is drawn in section 07",
        text(obj(data.astraV2Export).schema_version) + (sourcePresent("astraV2Export") ? " \u00b7 " + text(obj(data.astraV2Export).built_on) : "")],
      [REPLAY_URL,
        sourcePresent("replay")
          ? "the per-morning replay of both models over the sealed window, validated against the sealed record's own " +
              "digest and morning list before a single cell is drawn from it"
          : "not published yet: the replay is awaiting publication, so the cells it would fill read as awaiting in words",
        text(obj(data.replay).schema_version) + (sourcePresent("replay") ? " \u00b7 " + text(obj(data.replay).built_on) : "")],
      [FACTOR_AUDIT_URL,
        sourcePresent("factorAudit")
          ? "the factor-level audit: for each morning the counts of available, missing, older-but-valid and " +
              "rejected-stale inputs and one row per factor with its source, its timestamp, its freshness class and its " +
              "own contribution, validated against the 25-factor register before it is drawn"
          : "not published yet: the audit is awaiting publication, so the factor rows keep their awaiting wording",
        text(obj(data.factorAudit).schema_version) + (sourcePresent("factorAudit") ? " \u00b7 " + text(obj(data.factorAudit).built_on) : "")],
      [COMPARISON_URL,
        artefactPresent(data.comparison)
          ? "the four-engine comparison: the Equal-Weighted Programmatic Baseline, the research-led candidate, the live " +
              "USD Layer 1 24H call and Astra's runs 8310 and 8308 on the same 521 sealed mornings, the 88-morning " +
              "identical-date union, the 455 live-supported mornings and the ten 32/32 cohorts, with the published " +
              "tallies, conviction distributions and the expanded-grid L2L blocks per engine, venue, rule and trade gate"
          : "not published yet: section 08 has no comparison row to draw and says so in words",
        text(obj(data.comparison).schema_version) + (artefactPresent(data.comparison) ? " \u00b7 " + text(obj(data.comparison).built_on) : "")],
      [COMPARISON_SUMMARY_URL,
        artefactPresent(data.comparisonSummary)
          ? "the shared comparison summary: the rows section 08 draws and the comparative evidence PDF reads, tabulated " +
              "by the one module both use; the page compares the two row for row on every open"
          : "not built yet: `node scripts/build_usd_l1_comparison_summary.js` writes the shared summary",
        text(obj(data.comparisonSummary).schema_version) + (artefactPresent(data.comparisonSummary) ? " \u00b7 " + text(obj(data.comparisonSummary).built_on) : "")],
      [TRANSFER_URL,
        artefactPresent(data.transfer)
          ? "the Data Gatherer's hand-over manifest: the crosswalk, the eight schema differences and their adapters, the " +
              "adapted 8310 results block and the digest of every frozen original, each re-hashed before it was relied on"
          : "not published yet: the transfer manifest is absent",
        text(obj(data.transfer).schema_version) + (artefactPresent(data.transfer) ? " \u00b7 " + text(obj(data.transfer).built_on) : "")],
      [ASTRA_COHORT_ANSWERS_URL,
        artefactPresent(data.astraCohortAnswers)
          ? "Astra's own answers on the 88-morning balanced-cohort union, execution 8310: the direction, the conviction " +
              "band and the trade answer for each morning, staged byte-identical from the challenger lane"
          : "not published yet: the 8310 answers are absent",
        text(obj(data.astraCohortAnswers).execution_id || obj(data.astraCohortAnswers).schema_version || "")],
      [ASTRA_COHORT_RECORD_URL,
        artefactPresent(data.astraCohortRecord)
          ? "the run record of execution 8310: what was sent, what returned and the capture digest"
          : "not published yet: the 8310 run record is absent",
        text(obj(data.astraCohortRecord).schema_version)],
      [ASTRA_COHORT_RESULTS_URL,
        artefactPresent(data.astraCohortResults)
          ? "Astra run 8310 filed in the section 2 results shape: the 69 calls and 64 scored DXY mornings, the five " +
              "markets and the cost of the one request, checked against the comparison artefact before it was filed"
          : "not published yet: the 88-morning arm has no results file",
        text(obj(data.astraCohortResults).schema_version) + (artefactPresent(data.astraCohortResults) ? " \u00b7 " + text(obj(data.astraCohortResults).built_on) : "")],
      [COMPARISON_PDF_URL,
        data.comparisonPdf === true
          ? "the reviewed four-engine comparative evidence PDF, linked from section 08"
          : "not published yet: the reviewed comparative PDF is awaited from the Designer; the written report is at " +
              "docs/research/usd-session/comparative/USD_L1_FOUR_ENGINE_COMPARISON_20261228.md",
        data.comparisonPdf === true ? "published" : ""]
    ];
    table(host, ["Artefact", "What it holds", "Built"], artefactRows);

    var split = el("div", null, host, "br-split");
    var limitsPanel = el("div", null, split, "br-panel");
    el("h3", "What this page does not claim", limitsPanel);
    var claimed = el("ul", null, limitsPanel);
    arr(phase22().not_claimed).concat(arr(diagnostic().not_claimed), arr(directionFiltered().not_claimed), arr(astraV2().not_claimed)).forEach(function (line) {
      el("li", text(line), claimed);
    });
    el("p", text(obj(diagnostic().authority).words), limitsPanel, "br-note");

    var limitsList = el("div", null, split, "br-panel");
    el("h3", "Limits each artefact states in its own words", limitsList);
    var list = el("ul", null, limitsList);
    arr(phase22().limits).concat(arr(diagnostic().limits), arr(directionFiltered().limits), arr(astraV2().limits)).forEach(function (line) {
      el("li", text(line), list);
    });
  }

  function renderFooter() {
    var host = document.getElementById("brFooter");
    clear(host);
    var provenance = obj(diagnostic().provenance);
    el("p",
      "Sources: " + PHASE22_URL + ", " + FOUR_URL + " and " + DIAGNOSTIC_URL + ", with " + DIRECTION_FILTERED_URL +
        ", the expanded grid at " + (text(expandedGrid().path)) +
        " and " + ASTRA_V2_URL + " (transcribed from the challenger lane's Coordinator report and run record 8308) read " +
        "when they exist. Section 07 adds " + EXECUTABLE_URL + ", " + REQUIREMENTS_URL + " and " + ASTRA_V2_EXPORT_URL +
        ", with " + REPLAY_URL + " and " + FACTOR_AUDIT_URL + " validated before any cell is drawn from them, and says " +
        "in words where one of the two is still awaiting publication. Section 08 adds the Data Gatherer's four-engine " +
        "comparison at " + COMPARISON_URL + ", the shared summary the comparative evidence PDF reads at " +
        COMPARISON_SUMMARY_URL + ", the hand-over manifest at " + TRANSFER_URL + ", Astra's 8310 answers, run record and " +
        "results at " + ASTRA_COHORT_ANSWERS_URL + ", " + ASTRA_COHORT_RECORD_URL + " and " + ASTRA_COHORT_RESULTS_URL +
        ", and links the reviewed comparative PDF at " + COMPARISON_PDF_URL + " the moment it is published; the written " +
        "report is docs/research/usd-session/comparative/USD_L1_FOUR_ENGINE_COMPARISON_20261228.md. The page reads them at open and prints what they " +
        "hold; no figure is typed here and nothing is fetched from a vendor, a broker or a model. The private " +
        "five-minute tapes behind the Phase 22 and expanded-grid simulations are not in this repository: they are read " +
        "only by the loopback preview at " + PRIVATE_PREVIEW_PAGE + ".",
      host);
    el("p",
      "The Astra V1 diagnostic is recorded at execution " + text(obj(provenance.execution).execution_id) +
        " of the disabled manual workflow " + text(obj(provenance.execution).n8n_workflow_id) + "; its record lives on " +
        text(provenance.record_branch) + " and is quoted here, not merged. Commit, merge and publication are separate " +
        "things: this page being published approves no rule, changes no model and publishes no call.",
      host);
  }

  // --- Wiring --------------------------------------------------------------------------------------------------
  function applyState() {
    state.shown = 18;
    renderFilterNote();
    renderCaveats();
    renderOverview();
    renderNaming();
    renderConditions();
    renderMeasures();
    renderComparison();
    renderMarkets();
    renderStrategies();
    renderCurves();
    renderGallery();
    renderExamples();
    renderSessionEvidence();
    renderFourEngineComparison();
    renderSources();
  }

  function wire() {
    [["brDataset", "dataset"], ["brEngine", "engine"], ["brMarket", "market"], ["brStrategy", "strategy"]].forEach(function (pair) {
      var node = document.getElementById(pair[0]);
      if (!node) return;
      node.addEventListener("change", function () {
        state[pair[1]] = node.value;
        if (pair[1] === "market" || pair[1] === "strategy") state.outcome = "all";
        applyState();
      });
    });
  }

  function fetchJson(url) {
    return fetch(url).then(function (response) {
      if (!response.ok) throw new Error(url + ": HTTP " + response.status);
      return response.json();
    });
  }

  // An optional artefact is read the same way and an absent one is null: a 404 is "not published", not a failure,
  // and every section keeps its own awaiting wording rather than borrowing a figure from another experiment.
  function fetchOptional(url) {
    return fetch(url).then(function (response) {
      if (!response.ok) return null;
      return response.json();
    }).catch(function () { return null; });
  }

  // The reviewed comparative evidence PDF is a link, not data: the page asks whether it is published and prints the
  // prominent link only when it is. A local checkout without the file answers false and the awaiting wording stays.
  function fileExists(url) {
    return fetch(url, { method: "HEAD" }).then(function (response) { return response.ok === true; })
      .catch(function () { return false; });
  }

  function fail(error) {
    var status = document.getElementById("brStatus");
    if (status) {
      status.setAttribute("data-tone", "error");
      status.textContent = "The published artefacts could not be loaded (" + error.message + "). Nothing is substituted for them.";
    }
    ["brOverviewBody", "brNamingBody", "brComparisonBody", "brMarketsBody", "brStrategiesBody", "brCurvesBody", "brGalleryBody", "brSessionEvidenceBody", "brFourEngineBody", "brSourcesBody"]
      .forEach(function (id) {
        var host = document.getElementById(id);
        if (!host) return;
        clear(host);
        el("p", "Not loaded: " + error.message + ".", host, "br-empty");
      });
  }

  Promise.all([
    fetchJson(PHASE22_URL), fetchJson(FOUR_URL), fetchJson(DIAGNOSTIC_URL),
    fetchOptional(DIRECTION_FILTERED_URL), fetchOptional(ASTRA_V2_URL),
    fetchOptional(EXECUTABLE_URL), fetchOptional(REQUIREMENTS_URL), fetchOptional(ASTRA_V2_EXPORT_URL),
    fetchOptional(REPLAY_URL), fetchOptional(FACTOR_AUDIT_URL),
    fetchOptional(COMPARISON_URL), fetchOptional(COMPARISON_SUMMARY_URL), fetchOptional(TRANSFER_URL),
    fetchOptional(ASTRA_COHORT_ANSWERS_URL), fetchOptional(ASTRA_COHORT_RECORD_URL), fetchOptional(ASTRA_COHORT_RESULTS_URL),
    fileExists(COMPARISON_PDF_URL)
  ]).then(function (loaded) {
      data = {
        phase22: loaded[0], four: loaded[1], diagnostic: loaded[2], directionFiltered: loaded[3], astraV2: loaded[4],
        executable: loaded[5], requirements: loaded[6], astraV2Export: loaded[7], replay: loaded[8], factorAudit: loaded[9],
        comparison: loaded[10], comparisonSummary: loaded[11], transfer: loaded[12], astraCohortAnswers: loaded[13],
        astraCohortRecord: loaded[14], astraCohortResults: loaded[15], comparisonPdf: loaded[16] === true,
        sessionEvidence: null, comparisonModel: undefined
      };
      fillFilters();
      wire();
      applyState();
      renderFooter();
      var status = document.getElementById("brStatus");
      if (status) {
        var provenance = obj(obj(data.diagnostic).provenance);
        status.textContent =
          "Read from the three committed artefacts: the sealed Phase 22 results over dataset version " +
          text(obj(obj(data.phase22).source).dataset_version) + " (seal " + text(obj(obj(data.phase22).source).seal_id) +
          "), the four-condition report, and the Astra V1 diagnostic recorded at execution " +
          text(obj(provenance.execution).execution_id) + ". Section 07 reads the sealed per-morning record, the 25-factor " +
          "register and Astra V2's assessment export as they stand: " +
          (sourcePresent("executable") ? "the sealed per-morning record is present" : "no sealed per-morning record yet") + ", " +
          (sourcePresent("requirements") ? "the 25-factor register is present" : "no 25-factor register yet") + ", " +
          (sourcePresent("astraV2Export") ? "Astra V2's assessment export is present" : "no Astra V2 assessment export yet") +
          "; of the two artefacts section 07 validates, " +
          (sourcePresent("replay") ? "the per-morning replay is present" : "no per-morning replay yet") + " and " +
          (sourcePresent("factorAudit") ? "the factor-level audit is present" : "no factor-level audit yet") +
          ". The direction-filtered L2L pass and the Astra V2 results " +
          "artefact are read when published: " +
          (directionFilteredReady() ? "the direction-filtered pass is present" : "no direction-filtered pass yet") + ", " +
          (astraV2Ready() ? "Astra V2's results are present" : "no Astra V2 results yet") + ". Section 08 reads the " +
          "four-engine comparison and the summary the comparative evidence PDF reads: " +
          (artefactPresent(data.comparison) ? "the comparison artefact is present" : "no comparison artefact yet") + ", " +
          (artefactPresent(data.comparisonSummary) ? "the shared summary is present" : "no shared summary yet") + ", the " +
          "reviewed PDF " + (data.comparisonPdf === true ? "is published" : "is awaited") + ".";
      }
    })
    .catch(fail);
})();
