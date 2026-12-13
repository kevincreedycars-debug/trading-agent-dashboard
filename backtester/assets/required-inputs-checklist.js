/*
  Required inputs - the area above the drawing that the Required inputs card opens.

  It takes the requirement set the chosen backtest declares (a block in
  backtester/assets/backtest-engine-v2.manifest.json), reads only the artefacts that block names, evaluates
  them with required-inputs-model.js, and draws four columns:

    Factor name | Source | Engine input | Responsible agent

  The Source word is one of three - Identified, In progress or Not identified - and the Engine input word is
  Ready or Not ready. A factor no artefact reports reads "Not yet reported" rather than as a negative
  measurement, and no source word claims a value was collected, permitted, verified or loaded. Under the four
  column names one legend defines every word a reader is about to meet - the three source words and both engine
  words - and it defines them with the requirement set's own declared sentences, so a definition can never
  drift from the row it explains. A word that is not the word the row prints says so.
  One press on a row opens what is missing and the next action, then the two bottlenecks apart: the
  gatherer's own record of the source, its own record of the engine input, whose move it is and whether that
  move is the reader's own. The series, the register requirement behind it and the artefacts it was read from
  are kept behind a closed "Technical details" disclosure. Everything technical about
  the panel as a whole - the counts, the storage, export and engine stages, the source routes, the register's
  cross-cutting requirements and the rules - sits behind one more closed disclosure at the foot.

  Nothing here reads a clock, starts a collection or writes a file. A selection with no registered
  requirement set draws no rows and says so rather than borrowing another model's list, and an artefact
  that will not load leaves the tick unwritten rather than guessed.
*/
(function (root) {
  "use strict";

  var MODEL = root.RIModel || null;
  // Loaded by the page after required-inputs-model.js; a node test loads it the same way through require().
  if (!MODEL && typeof require === "function") {
    try { MODEL = require("./required-inputs-model.js"); } catch (error) { MODEL = null; }
  }
  var token = 0;

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) { node.className = className; }
    if (text !== undefined && text !== null) { node.textContent = String(text); }
    return node;
  }

  function int(value) {
    return typeof value === "number" && isFinite(value) ? value.toLocaleString("en-GB") : "\u2014";
  }

  function ver(value) {
    return value === null || value === undefined || value === "" ? "?" : String(value);
  }

  // --- Reading ----------------------------------------------------------
  // Each artefact is fetched fresh; a file that will not load is named and its rows are never drawn from a
  // remembered copy.
  async function readArtefacts(spec) {
    var entries = Object.keys(spec.artefacts || {});
    var out = { artefacts: {}, failed: [] };
    await Promise.all(entries.map(async function (key) {
      var entry = spec.artefacts[key] || {};
      var path = typeof entry === "string" ? entry : entry.path;
      try {
        var response = await fetch(path, { cache: "no-store", credentials: "same-origin" });
        if (!response.ok) { throw new Error(path + ": HTTP " + response.status); }
        out.artefacts[key] = await response.json();
      } catch (error) {
        out.artefacts[key] = null;
        out.failed.push({ key: key, path: path, message: String(error && error.message ? error.message : error) });
      }
    }));
    return out;
  }

  // --- Identity --------------------------------------------------------
  // The binding the manifest declares is the expected identity; the period it already declares is the same
  // period, so the two are read as one expectation rather than as a second source of truth.
  function expectation(spec, backtest) {
    var binding = (spec && spec.binding) || {};
    var period = (spec && spec.expected) || {};
    var merged = {};
    Object.keys(period).forEach(function (key) { merged[key] = period[key]; });
    merged.asset = binding.asset;
    merged.backtest = binding.backtest || (backtest && backtest.id);
    merged.candidate = binding.candidate;
    merged.candidate_version = binding.candidate_version;
    merged.model = binding.model || null;
    merged.assignment = binding.assignment || null;
    merged.requirements = binding.requirements || null;
    merged.dataset = binding.dataset || null;
    merged.period = { start: period.start, end: period.end, sessions: period.sessions };
    return merged;
  }

  // Identity is the first question and the last word: when the artefacts name another backtest, this panel says
  // so with both sides of the comparison and no row, no count and no tick is drawn beneath it.
  function identityPanel(identity) {
    var wrap = el("section", "ri-block ri-identity");
    wrap.setAttribute("data-identity", identity.state);
    wrap.append(el("h3", "ri-block-title", "Backtest identity mismatch"));
    wrap.append(el("p", "ri-identity-statement", identity.statement));
    var list = el("ul", "ri-identity-pairs");
    (identity.items || []).forEach(function (item) {
      var line = el("li", "ri-identity-pair");
      line.setAttribute("data-state", item.state);
      line.append(el("span", "ri-identity-field", item.field));
      line.append(el("span", "ri-identity-expected", "expected " + (item.expected || "not declared")));
      line.append(el("span", "ri-identity-received", "received " + (item.received || "not stated")));
      list.append(line);
    });
    wrap.append(list);
    wrap.append(el("p", "ri-quiet", "No row and no tick is drawn, and no other model's requirements, results or " +
      "progress stand in: the selection stays on screen and refuses rather than defaulting to a model."));
    return wrap;
  }

  // --- Evaluation (no DOM, so the node test can call it) -----------------
  // The register document is the requirement set; the contract is the join from a chain id to the series the
  // status measures; the status is the coverage; the assignment map and the input path are the identity and
  // loader evidence. A missing artefact is passed as null, and the model reports it rather than assuming zero.
  function build(loaded, spec, backtest) {
    var view = { owners: spec.owners || {}, identity: spec.identity || {} };
    var expected = expectation(spec, backtest);
    // The identity is checked before a row is built: a register that belongs to another backtest is not a
    // requirement set with a warning attached, it is no requirement set for this selection.
    var identity = MODEL.identityCheck(expected, loaded);
    var ctx = MODEL.context({
      view: view,
      backtest: { id: backtest && backtest.id, requires: spec, verdicts: "identity", notes: null },
      contract: loaded.contract,
      status: loaded.status,
      register: loaded.requirements,
      assignment: loaded.assignment,
      inputPath: loaded.inputPath,
      collection: loaded.collection
    }, expected);
    var rows = identity.state === "match" ? MODEL.buildRows(loaded.requirements, ctx) : [];
    // A refused identity has no count: a summary over the rows that were not drawn would read as an empty
    // requirement set rather than as a refusal.
    var sum = identity.state === "match" ? MODEL.summarise(rows, ctx) : null;
    return { identity: identity, rows: rows, sum: sum, ctx: ctx };
  }

  // --- Drawing helpers -------------------------------------------------
  function kv(list) {
    var dl = el("dl", "ri-kv");
    list.forEach(function (pair) {
      if (pair[1] === undefined || pair[1] === null || pair[1] === "") { return; }
      var row = el("div", "ri-kv-row");
      row.append(el("dt", null, pair[0]));
      var dd = el("dd", null, pair[1]);
      if (pair[2]) { dd.setAttribute("data-tone", pair[2]); }
      row.append(dd);
      dl.append(row);
    });
    return dl;
  }

  function block(title) {
    var wrap = el("section", "ri-block");
    wrap.append(el("h3", "ri-block-title", title));
    return wrap;
  }

  function chip(text, tone) {
    var node = el("li", "ri-chip", text);
    if (tone) { node.setAttribute("data-tone", tone); }
    return node;
  }


  // --- The sentence, then the four columns ------------------------------
  function summaryBlock(result, spec) {
    var wrap = el("div", "ri-block");
    wrap.append(el("p", "ri-summary-line", MODEL.headline(result.sum) + "."));
    wrap.append(el("p", "ri-quiet", spec.summary_note ||
      "Every count here is read from the artefacts this backtest declares. A row is ready only when every declared input is packaged on every requested session and a run of this model selected that dataset version."));
    return wrap;
  }

  // The register's cross-cutting data requirements carry no chain id, so they are one line above the columns
  // and one disclosure beneath it. An open one keeps the rows it reaches - and the card - out of green.
  function sharedBlock(result) {
    var report = result.ctx && result.ctx.shared;
    var counted = result.sum && result.sum.shared;
    if (!report || !counted || !report.input.total) { return null; }
    var wrap = el("div", "ri-block");
    wrap.setAttribute("data-shared", "true");
    var line = el("p", "ri-shared-line", counted.line);
    line.setAttribute("data-open", counted.open ? "true" : "false");
    wrap.append(line);
    wrap.append(el("p", "ri-quiet", report.rule));

    var open = report.input.items.filter(function (item) { return item.open; });
    var list = el("ul", "ri-evidence-list");
    open.forEach(function (item) {
      var entry = el("li", "ri-evidence-item");
      entry.append(el("span", "ri-evidence-path", item.id + " \u00b7 " + item.category + " \u00b7 " + item.status));
      var text = (item.statement || "") + (item.question ? " Question " + item.question + "." : "");
      if (text) { entry.append(el("p", "ri-quote", text)); }
      entry.append(el("p", "ri-evidence-pointer", item.appliesTo.length === report.rows
        ? "Reaches every row of this checklist."
        : "Reaches " + item.appliesTo.length + " rows: " + item.appliesTo.join(", ") + "."));
      list.append(entry);
    });
    if (!open.length) {
      list.append(el("li", "ri-evidence-item", "No data requirement is open, so none of them is holding a row back."));
    }
    wrap.append(list);
    if (report.input.fixed) {
      wrap.append(el("p", "ri-quiet", int(report.input.fixed) + " of the " + int(report.input.total) +
        " data requirements in the register are answered and hold nothing back here."));
    }
    return wrap;
  }

  // --- The collection feed: access, storage, export and engine, kept apart -----
  // The feed is the gatherer's own record of what it secured for this selection. It is drawn only when it
  // names the same asset and backtest: a feed for another backtest is quoted as a mismatch and no stage,
  // route or factor from it is drawn, so a selection can never inherit another model's progress.
  function collectionMismatch(feed, backtest) {
    var own = (backtest && backtest.id) || null;
    var named = (feed && feed.backtest && feed.backtest.id) || null;
    if (own && named && own !== named) {
      return "The collection feed names backtest " + named + ", and this selection is " + own + ".";
    }
    return null;
  }

  function stageLine(stage) {
    if (!stage) { return null; }
    var line = el("li", "ri-stage");
    line.setAttribute("data-rag", stage.rag || "grey");
    line.setAttribute("data-stage", stage.state || "");
    var head = el("div", "ri-stage-head");
    head.append(el("span", "ri-stage-word", stage.word || stage.state || ""));
    head.append(el("span", "ri-stage-name", stage.label || ""));
    line.append(head);
    if (stage.words) { line.append(el("p", "ri-stage-words", stage.words)); }
    return line;
  }

  function collectionBlock(result, spec) {
    var feed = result.ctx && result.ctx.collection;
    var blockSpec = (spec && spec.collection) || {};
    if (!feed) { return null; }
    var wrap = el("section", "ri-block ri-feed");
    wrap.append(el("h3", "ri-block-title", blockSpec.title || "What is stored, exported and loaded"));
    var problem = collectionMismatch(feed, result.ctx.backtest);
    if (problem) {
      wrap.setAttribute("data-identity", "mismatch");
      wrap.append(el("p", "ri-identity-statement", problem));
      wrap.append(el("p", "ri-quiet", "No access state, storage count, export or engine claim is drawn from a feed that names another backtest."));
      return wrap;
    }
    var summary = feed.summary || {};
    var routes = summary.routes || {};
    var factors = summary.factors || {};
    var requirements = summary.requirements || {};
    // What answered, what was accepted, and what a sealed dataset stores are three counts, each named.
    var line = el("p", "ri-feed-line");
    line.textContent =
      int(routes.access_tested) + " of " + int(routes.total) + " source routes answered an access test with the " +
      "requested sample; " + int(routes.source_accepted) + " of " + int(routes.total) +
      " are source-accepted (suitability and permissions both established); " +
      int(routes.carries_a_sealed_dataset) + " carries a sealed dataset; " +
      int(routes.answered_not_the_requested_sample) + " answered without the requested sample; " +
      int(routes.no_access_test_recorded) + " have no access test recorded.";
    wrap.append(line);
    var counts = el("p", "ri-feed-line");
    counts.textContent =
      int(factors.total) + " factors, " + int(requirements.total) + " requirements: " +
      int(factors.collected) + " factors collected, " + int(factors.ready) + " factors engine-ready.";
    wrap.append(counts);
    var vocab = feed.vocabulary || {};
    var defined = ["access_tested", "source_accepted", "collected", "engine_ready"].map(function (key) {
      var entry = vocab[key];
      var word = key.replace(/_/g, " ");
      return entry && entry.means ? word.charAt(0).toUpperCase() + word.slice(1) + ": " + entry.means + "." : null;
    }).filter(Boolean);
    if (defined.length) { wrap.append(el("p", "ri-quiet", defined.join(" "))); }
    wrap.append(el("p", "ri-quiet", summary.denominators ||
      "Routes, factors, requirements and sessions are different denominators, and none of them is added to another."));

    var list = el("ul", "ri-stages");
    ["storage", "export", "engine"].forEach(function (key) {
      var stage = (feed.stages || {})[key];
      if (!stage) { return; }
      stage.label = (blockSpec.stages && blockSpec.stages[key]) || key;
      var node = stageLine(stage);
      if (node) { list.append(node); }
    });
    wrap.append(list);

    // The earlier storage position is named with its version and its own count, so no reader can mistake it
    // for the current one. It is history, not a second answer.
    ((feed.dataset && feed.dataset.history) || []).forEach(function (entry) {
      if (!entry || entry.version === undefined) { return; }
      wrap.append(el("p", "ri-quiet ri-feed-history",
        "Dataset version " + ver(entry.version) + " held " + int(entry.packages) + " of " + int(entry.requested) +
        " requested session-inputs (read " + (entry.sealed_on || "date not stated") + "). It is preserved as " +
        "historical evidence" + (entry.superseded_by !== undefined ? " and superseded by version " + ver(entry.superseded_by) : "") +
        "; the panel's own status still publishes that read and no current line quotes it."));
    });

    var panelPath = feed.stages && feed.stages.engine && feed.stages.engine.panel_path;
    if (panelPath) {
      wrap.append(el("p", "ri-quiet", "Earlier read, not the storage position: the panel's own input path selected " +
        "dataset version " + ver(panelPath.dataset_version) + " with " + int(panelPath.sessions_packaged) +
        " packaged session(s). " + panelPath.note + "."));
    }
    wrap.append(collectionFactors(feed, blockSpec));
    wrap.append(collectionRoutes(feed));
    var limits = collectionLimits(feed);
    if (limits) { wrap.append(limits); }
    return wrap;
  }

  function collectionFactors(feed, blockSpec) {
    var rows = feed.factors || [];
    if (!rows.length) { return null; }
    var details = el("details", "ri-evidence");
    details.append(el("summary", null, int(rows.length) + " factors, each with its own access, collection and engine state"));
    var table = el("table", "ri-feed-table");
    var thead = el("thead");
    var head = el("tr");
    (blockSpec.columns || ["Factor", "Access", "Collection", "Engine input", "Owner", "Next action"]).forEach(function (label) {
      var cell = el("th", null, label);
      cell.scope = "col";
      head.append(cell);
    });
    thead.append(head);
    table.append(thead);
    var tbody = el("tbody");
    rows.forEach(function (row) {
      var tr = el("tr", "ri-feed-row");
      tr.setAttribute("data-rag", (row.access && row.access.rag) || "grey");
      tr.setAttribute("data-factor", row.code);
      var name = el("th", "ri-feed-factor");
      name.scope = "row";
      name.append(el("span", "ri-feed-code", row.code));
      name.append(el("span", "ri-feed-name", row.name));
      name.append(el("span", "ri-feed-input", (row.required_input || []).join(", ")));
      tr.append(name);
      var access = el("td");
      access.setAttribute("data-rag", (row.access && row.access.rag) || "grey");
      access.append(el("span", "ri-rag", (row.access && row.access.word) || "Not started"));
      tr.append(access);
      var collection = el("td");
      collection.textContent = (row.collection && row.collection.words) || "";
      tr.append(collection);
      var engine = el("td");
      engine.setAttribute("data-rag", (row.engine_input && row.engine_input.rag) || "grey");
      engine.append(el("span", "ri-rag", (row.engine_input && row.engine_input.word) || "Not loaded by the engine"));
      tr.append(engine);
      var owner = el("td");
      owner.textContent = (row.owner || []).join(", ");
      tr.append(owner);
      var next = el("td");
      next.textContent = row.next_action || "";
      tr.append(next);
      tbody.append(tr);
    });
    table.append(tbody);
    details.append(table);
    return details;
  }

  function collectionRoutes(feed) {
    var rows = feed.routes || [];
    if (!rows.length) { return null; }
    var details = el("details", "ri-evidence");
    details.append(el("summary", null, int(rows.length) + " source routes and the access verdict each one carries"));
    var list = el("ul", "ri-evidence-list");
    rows.forEach(function (route) {
      var item = el("li", "ri-evidence-item");
      var stage = (route.access && route.access.stage) || {};
      item.setAttribute("data-rag", stage.rag || "grey");
      var head = el("div", "ri-leg-head");
      head.append(el("code", "ri-leg-id", route.id));
      head.append(el("span", "ri-rag", stage.word || "Not started"));
      if (route.provider) { head.append(el("span", "ri-leg-short", route.provider)); }
      item.append(head);
      item.append(el("p", "ri-evidence-path", route.title || ""));
      if (stage.words) { item.append(el("p", "ri-quote", stage.words)); }
      item.append(el("p", "ri-quiet", "Verdict: " + ((route.access && route.access.verdict) || "not checked") +
        (route.access && route.access.evidence ? " (" + route.access.evidence + ")" : "") +
        ". Factors: " + ((route.factors || []).join(", ") || "none") + "."));
      if (route.access) {
        var tested = route.access.tested
          ? "yes - " + (route.access.test_evidence || "the endpoint returned the requested sample")
          : route.access.answered
            ? "no - the endpoint answered without the requested sample (" + (route.access.test_evidence || "recorded in the audit") + ")"
            : "no test recorded";
        item.append(el("p", "ri-quiet", "Access tested: " + tested + ". " + (route.access.source_words || "")));
      }
      item.append(el("p", "ri-quiet", "Collection: " + ((route.collection && route.collection.words) || "not recorded") +
        " Engine input: " + ((route.engine_input && route.engine_input.words) || "not recorded")));
      if (route.next_action) { item.append(el("p", "ri-evidence-pointer", "Next: " + route.next_action)); }
      list.append(item);
    });
    details.append(list);
    return details;
  }

  function collectionLimits(feed) {
    if (!(feed.not_claimed || []).length) { return null; }
    var wrap = block("What this feed does not claim");
    var list = el("ul", "ri-list is-limit");
    feed.not_claimed.forEach(function (sentence) { list.append(el("li", null, sentence)); });
    wrap.append(list);
    return wrap;
  }

  function columnsHead(columns) {
    var head = el("div", "ri-colhead");
    head.setAttribute("aria-hidden", "true");
    // The four columns are the card's whole visible state, so they are named once, in the same words the rows use.
    columns.forEach(function (label) { head.append(el("span", "ri-col", label)); });
    return head;
  }

  // --- Every word a row prints, defined once where the rows are read ----
  // A legend may not say more than the row it explains, so the meanings are the requirement set's own declared
  // sentences (source_words.means and engine_words.means) rather than prose written here. The words are the
  // manifest's labels too, so a renamed word renames in both places or fails in neither. No term is invented: the
  // three source words, and both engine words. The positive engine word closes a row; the negative one is what
  // every row of this requirement set prints today, so it needs its definition as much as the positive one does,
  // and the row prints the feed's own sentence for why under it. A requirement set that declares only one of the
  // two engine meanings draws only the one it declares.
  function legendTerms(spec) {
    var source = (spec && spec.source_words) || {};
    var engine = (spec && spec.engine_words) || {};
    var words = wordsFor(spec);
    var means = source.means || {};
    var engineMeans = engine.means || {};
    var columns = (spec && spec.columns) || [];
    var engineColumn = columns[2] || "Engine input";
    return [
      { key: "identified", term: words.identified, printed: words.identified, tone: "done", meaning: means.identified },
      { key: "in_progress", term: words.in_progress, printed: words.in_progress, tone: "part", meaning: means.in_progress },
      { key: "not_identified", term: words.not_identified, printed: words.not_identified, tone: "none", meaning: means.not_identified },
      { key: "engine_ready", term: engineColumn + " ready", printed: words.ready, tone: "done", meaning: engineMeans.ready },
      { key: "engine_not_ready", term: engineColumn + " not ready", printed: words.not_ready, tone: "none", meaning: engineMeans.not_ready }
    ].filter(function (entry) { return Boolean(entry.meaning); });
  }

  // How many words the legend defines, spelled out, so its title cannot disagree with its list.
  var NUMERALS = { 1: "one", 2: "two", 3: "three", 4: "four", 5: "five", 6: "six", 7: "seven" };

  // One line per word, directly under the four column names: the chip carries the same word and the same tone the
  // row carries, and every term says which column prints its word whenever the row prints a shorter one, so a
  // reader matches legend to row by word, by tone and by column instead of guessing. A requirement set that
  // declares no meanings draws no legend at all.
  function legendBlock(spec) {
    var terms = legendTerms(spec);
    if (!terms.length) { return null; }
    var columns = (spec && spec.columns) || [];
    var title = "What the " + (NUMERALS[terms.length] || String(terms.length)) + " words mean";
    var wrap = el("section", "ri-legend");
    wrap.setAttribute("aria-label", title);
    wrap.append(el("h3", "ri-block-title", title));
    var list = el("dl", "ri-legend-list");
    terms.forEach(function (entry) {
      var item = el("div", "ri-legend-item");
      item.setAttribute("data-term", entry.key);
      var head = el("dt", null);
      var word = el("span", "ri-word", entry.term);
      word.setAttribute("data-tone", entry.tone);
      word.setAttribute("data-legend-word", entry.key);
      head.append(word);
      // The engine column prints "Ready" and "Not ready", not the longer term, so the legend says so rather than
      // leaving a reader to notice that the word in the row is shorter than the word in the definition.
      if (entry.printed && entry.printed !== entry.term) {
        head.append(el("span", "ri-legend-print",
          "printed as \u201c" + entry.printed + "\u201d in the " + (columns[2] || "Engine input") + " column"));
      }
      item.append(head);
      item.append(el("dd", "ri-legend-meaning", entry.meaning));
      list.append(item);
    });
    wrap.append(list);
    return wrap;
  }

  // --- The three source words and the two engine words -------------------
  // The labels are declared in the manifest and nowhere else: "Identified" is the row's own identity evidence,
  // "In progress" is the gatherer's own record that work is under way on a source route, and "Not identified" is
  // a negative finding. A factor no artefact reports at all reads "Not yet reported" rather than as a negative
  // measurement, and no source word ever claims a value was collected, permitted or loaded.
  function wordsFor(spec) {
    var source = (spec && spec.source_words) || {};
    var engine = (spec && spec.engine_words) || {};
    return {
      identified: source.identified || "Identified",
      in_progress: source.in_progress || "In progress",
      not_identified: source.not_identified || "Not identified",
      unreported: source.unreported || "Not yet reported",
      inProgressStates: source.in_progress_states || [],
      ready: engine.ready || "Ready",
      not_ready: engine.not_ready || "Not ready",
      engineUnreported: engine.unreported || "Not yet reported"
    };
  }

  // The feed is the gatherer's own progress record; it is matched to a register row by the factor code both
  // carry (F1, F2 ...). A code neither side states matches nothing, so no row inherits another factor's state.
  function feedFactor(feed, row) {
    var code = String(row.numberLabel || "").toUpperCase();
    if (!code || !feed || !feed.factors) { return null; }
    return feed.factors.filter(function (factor) {
      return String(factor.code || "").toUpperCase() === code;
    })[0] || null;
  }

  // A candidate identity in hand is not an identification. The feed says which factors have one and what
  // touches it, and such a row says "In progress" with the blocker - never "Identified", which stays reserved
  // for evidence that names the exact source for every declared series. A factor that also declares an input no
  // artefact resolves is not a candidate story at all: sourceState() answers the gap before it reaches here.
  function investigated(factor) {
    var found = factor && factor.investigation;
    if (!found || !found.state || found.state === "none") { return null; }
    return found;
  }

  // States in which the feed records that there is no external source to collect at all (F17 reads the
  // gatherer's own identity, clock, completeness and age states). A row in one of them is grey because the factor
  // is a rule, not because a route is open, so no action sentence is printed under its word.
  var NO_SOURCE_STATES = ["internal_rule_no_external_source"];

  function sourceState(row, spec, feed) {
    var words = wordsFor(spec);
    if (!row.included) { return { label: null, tone: "muted", key: "not_applicable" }; }
    if (row.identified) { return { label: words.identified, tone: "done", key: "identified" }; }
    var factor = feedFactor(feed, row);
    var state = factor && factor.access ? String(factor.access.state || "") : "";
    // An identity gap is answered before a candidate, because the two are different questions and only the gap is
    // about identity. A factor that declares an input no artefact resolves is not identified even when a candidate
    // is in hand for it (F18 has DGS3MO and DTB3 on record and still leaves CH-F18 UNRESOLVED), so "In progress"
    // would claim more than the artefacts support. The candidate is not lost: the gap block prints the identities
    // on record and the register's own words, and this sentence names the declared input and who moves next.
    if (row.identityGap) {
      return {
        label: words.not_identified,
        tone: "none",
        key: "not_identified",
        identityGap: true,
        investigation: null,
        candidate: row.identityGap.declared_input,
        blocker: row.identityGap.next_action
      };
    }
    var candidate = investigated(factor);
    if (candidate) {
      return {
        label: words.in_progress,
        tone: "part",
        key: "in_progress",
        investigation: candidate.state,
        candidate: candidate.candidate || null,
        blocker: candidate.blocker || row.nextAction || null
      };
    }
    if (state && words.inProgressStates.indexOf(state) !== -1) {
      return {
        label: words.in_progress,
        tone: "part",
        key: "in_progress",
        investigation: null,
        candidate: null,
        blocker: (factor && factor.next_action) || row.nextAction || null
      };
    }
    if (!factor && !row.legs.length && !row.note) {
      return { label: words.unreported, tone: "none", key: "unreported" };
    }
    // A grey row still states its own bottleneck: where the feed records an action for this factor, that sentence
    // is printed under the word and marked as the record rather than as a stage note, so a reader never has to
    // open the row to learn that the open question is an owner decision or a permission. It is withheld only where
    // the feed records that there is no external source to collect.
    var recordedAction = factor && factor.next_action ? factor.next_action : null;
    var collectable = NO_SOURCE_STATES.indexOf(state) === -1;
    return {
      label: words.not_identified,
      tone: "none",
      key: "not_identified",
      blocker: collectable ? recordedAction : undefined,
      record: Boolean(collectable && recordedAction)
    };
  }

  function cellInput(row) {
    var cell = el("span", "ri-cell ri-cell-input");
    cell.append(el("span", "ri-row-label", row.numberLabel || "\u2014"));
    cell.append(el("span", "ri-row-name", row.name));
    return cell;
  }

  function cellSource(row, spec, feed) {
    var cell = el("span", "ri-cell ri-cell-source");
    var state = sourceState(row, spec, feed);
    if (!state.label) {
      cell.append(el("span", "ri-word", "Not asked"));
      return cell;
    }
    var word = el("span", "ri-word", state.label);
    word.setAttribute("data-tone", state.tone);
    word.setAttribute("data-source-state", state.key);
    if (state.investigation) { word.setAttribute("data-investigation", state.investigation); }
    cell.append(word);
    // An amber word has to say what is blocking it, or a reader has to guess. The sentence is the row's own
    // next action, printed under the word and clamped to two lines with the whole of it on the title.
    if (state.blocker) {
      var blocker = el("span", "ri-word-blocker", state.blocker);
      // The attribution names where the sentence came from: the gap record, a candidate's investigation, the
      // feed's own action for an uncollected factor, or the row's route stage. A gap sentence is not a stage note,
      // so it is marked apart rather than reported as one.
      blocker.setAttribute("data-source-blocker", state.identityGap
        ? "gap"
        : (state.investigation || (state.record ? "record" : "stage")));
      blocker.title = (state.candidate ? state.candidate + " \u2014 " : "") + state.blocker;
      cell.append(blocker);
    }
    return cell;
  }

  // The engine column answers a different question from the source column, in its own words, and the two are
  // never collapsed: a factor can be identified and packaged while no run of this model has loaded the package.
  // The word is the manifest's; the sentence under it is the feed's own record of this factor's engine input, so
  // the reader sees whether the block is that nothing is packaged or that nothing has read what is packaged.
  function engineState(row, spec) {
    var words = wordsFor(spec);
    var recorded = (row.recorded && row.recorded.engine_input) || null;
    if (row.engineReady) {
      return { label: words.ready, key: "ready", tone: "done", blocker: null, record: null, word: null };
    }
    return {
      label: words.not_ready,
      key: "not_ready",
      tone: "none",
      blocker: recorded && recorded.words ? recorded.words : null,
      record: recorded ? "feed" : null,
      word: recorded && recorded.word ? recorded.word : null,
      state: recorded && recorded.state ? recorded.state : null
    };
  }

  function cellEngine(row, spec) {
    var state = engineState(row, spec);
    var cell = el("span", "ri-cell ri-cell-engine");
    var word = el("span", "ri-word", state.label);
    word.setAttribute("data-tone", state.tone);
    word.setAttribute("data-engine-state", state.key);
    cell.append(word);
    if (state.blocker) {
      var blocker = el("span", "ri-word-blocker", state.blocker);
      blocker.setAttribute("data-engine-blocker", state.record);
      blocker.title = (state.word ? state.word + " \u2014 " : "") + state.blocker;
      cell.append(blocker);
    }
    return cell;
  }

  function cellOwner(row) {
    var cell = el("span", "ri-cell ri-cell-owner");
    cell.append(el("span", "ri-owner-name", row.owner.label));
    return cell;
  }

  function rowItem(row, spec, feed) {
    var item = el("li", "ri-row");
    item.setAttribute("data-status", row.status);
    item.setAttribute("data-requirement", row.factorId);

    var head = el("button", "ri-row-head");
    head.type = "button";
    head.setAttribute("aria-expanded", "false");
    head.append(cellInput(row));
    head.append(cellSource(row, spec, feed));
    head.append(cellEngine(row, spec));
    head.append(cellOwner(row));
    head.append(el("span", "ri-chevron", "\u25B8"));
    item.append(head);

    var body = el("div", "ri-row-body");
    body.hidden = true;
    body.id = "riRow-" + String(row.factorId).replace(/[^a-z0-9]+/gi, "-");
    head.setAttribute("aria-controls", body.id);
    item.append(body);

    head.addEventListener("click", function () {
      var open = head.getAttribute("aria-expanded") === "true";
      head.setAttribute("aria-expanded", open ? "false" : "true");
      body.hidden = open;
      if (!open && !body.firstChild) { rowBody(row, body, spec); }
    });
    return item;
  }


  // --- One row's evidence, opened on demand -----------------------------
  function legItem(leg, row) {
    var item = el("li", "ri-leg");
    var head = el("div", "ri-leg-head");
    head.append(el("code", "ri-leg-id", leg.id));
    var verdict = el("span", "ri-verdict", leg.verdictWord);
    verdict.setAttribute("data-verdict", leg.verdict);
    head.append(verdict);
    if (leg.provider || leg.instrument) {
      head.append(el("span", "ri-leg-short", [leg.provider, leg.instrument].filter(Boolean).join(" \u00b7 ")));
    }
    item.append(head);
    item.append(el("p", "ri-leg-line", leg.published
      ? "Published identity: " + leg.published
      : "Published identity: none on record in this checkout."));
    if (leg.support && leg.support.state !== "supported" && leg.claimIdentified) {
      var claim = el("p", "ri-leg-line", "Identity claim: unsupported. " + leg.support.why);
      claim.setAttribute("data-tone", "unresolved");
      item.append(claim);
    }
    item.append(kv([
      ["Sessions", leg.sessions === null
        ? "not measured against the requested period"
        : int(leg.sessions) + " of " + int(row.sessions) + " carry a value",
        leg.sessions === row.sessions ? null : "blocked"],
      ["Packaged", leg.packagedSessions === null ? null
        : int(leg.packagedSessions) + " of " + int(row.sessions) + " inside dataset v" + ver(leg.packagedVersion) +
          (leg.packagedEarlier
            ? " (the panel's own status records its earlier dataset v" + ver(leg.packagedEarlier.version) +
              " read of " + int(leg.packagedEarlier.sessions) + ", kept as historical evidence)"
            : ""),
        leg.packagedSessions === null || leg.packagedSessions === 0 ? "blocked" : null],
      ["Access", leg.access],
      ["Collection", leg.collection]
    ]));
    if (leg.basis) { item.append(el("p", "ri-leg-line", leg.basis)); }
    if (leg.blocker) { item.append(el("p", "ri-quote", "Status blocker: " + leg.blocker)); }
    return item;
  }

  function requirementBlock(row) {
    var wrap = block("The requirement behind this row");
    row.requirements.forEach(function (requirement) {
      var entry = el("div", "ri-leg");
      var head = el("div", "ri-leg-head");
      head.append(el("code", "ri-leg-id", requirement.id));
      head.append(el("span", "ri-verdict", requirement.status || "no status read"));
      if (requirement.category) { head.append(el("span", "ri-leg-short", requirement.category)); }
      entry.append(head);
      if (requirement.statement) { entry.append(el("p", "ri-quote", requirement.statement)); }
      if (requirement.question) { entry.append(el("p", "ri-quiet", "Question " + requirement.question + ".")); }
      wrap.append(entry);
    });
    return wrap;
  }

  // The one declared input a factor names and no artefact resolves. It is drawn apart from the legs because the
  // legs are what the contract carries and this is what it does not: a reader who sees only the legs would ask why
  // the row is not green, and this block is the answer, quoted from the register and the inventory behind it.
  function identityGapBlock(gap) {
    var wrap = block("Declared input with no identity on record");
    var entry = el("div", "ri-leg");
    entry.setAttribute("data-identity-gap", gap.declared_input);
    var head = el("div", "ri-leg-head");
    head.append(el("code", "ri-leg-id", gap.declared_input));
    var state = el("span", "ri-verdict", gap.state === "two_identities_on_record"
      ? "two identities on record"
      : "no identity on record");
    state.setAttribute("data-gap-state", gap.state);
    head.append(state);
    head.append(el("span", "ri-leg-short", gap.requirement + " \u00b7 " + gap.requirement_status));
    entry.append(head);
    entry.append(el("p", "ri-quote", gap.words));
    if ((gap.identities_on_record || []).length) {
      entry.append(kv(gap.identities_on_record.map(function (identity, index) {
        return ["On record " + (index + 1), identity];
      })));
    }
    if (gap.recorded_blocking_action) {
      entry.append(el("p", "ri-quiet", "The inventory's blocking action: " + gap.recorded_blocking_action));
    }
    entry.append(el("p", "ri-quiet", "Read from " + gap.evidence + "."));
    wrap.append(entry);
    return wrap;
  }

  // A row's readiness is also gated by the register's cross-cutting data requirements, and this is where a
  // reader sees which of them reach this row. They are not this row's declared series, so they are named
  // apart and never counted into its own dependencies.
  function sharedDepsBlock(row) {
    var open = row.sharedDeps.filter(function (item) { return item.open; });
    var wrap = block("Shared requirements this row depends on (" + open.length + " of " +
      row.sharedDeps.length + " open)");
    var chips = el("ul", "ri-chips");
    (open.length ? open : row.sharedDeps).forEach(function (item) {
      chips.append(chip(item.id, item.open ? "open" : null));
      chips.append(chip(item.category));
      chips.append(chip(item.status, item.open ? "open" : null));
    });
    wrap.append(chips);
    wrap.append(el("p", "ri-quiet", open.length
      ? open.length + " of the " + row.sharedDeps.length + " data requirements the register makes of this " +
        "model are open, so this row cannot be ready whatever its declared series say."
      : "None of the " + row.sharedDeps.length + " data requirements the register makes of this model is " +
        "open, so none of them is holding this row back."));
    return wrap;
  }


  function rowEvidence(row, spec) {
    var details = el("details", "ri-evidence");
    details.append(el("summary", null, "View evidence"));
    var list = el("ul", "ri-evidence-list");
    var item = el("li", "ri-evidence-item");
    item.append(el("span", "ri-evidence-path", "Row " + (row.numberLabel || "\u2014") + " \u00b7 " + row.factorId));
    item.append(el("p", "ri-evidence-pointer", "Read from the artefacts this backtest declares: " +
      Object.keys(spec.artefacts || {}).map(function (key) {
        var entry = spec.artefacts[key] || {};
        return typeof entry === "string" ? entry : entry.path;
      }).join(", ") + "."));
    list.append(item);
    row.legs.forEach(function (leg) {
      if (!leg.contractEvidence && !(leg.support && leg.support.ties.length)) { return; }
      var entry = el("li", "ri-evidence-item");
      entry.append(el("span", "ri-evidence-path", leg.id));
      if (leg.support && leg.support.ties.length) {
        entry.append(el("p", "ri-quote", "Tied by " + leg.support.ties.join(" and ") + "."));
      }
      if (leg.contractEvidence) { entry.append(el("p", "ri-quiet", leg.contractEvidence)); }
      list.append(entry);
    });
    details.append(list);
    return details;
  }

  // --- The two bottlenecks, in the feed's own words ---------------------
  // The feed is the only artefact that states, for one factor, what the source side is waiting on and what the
  // engine side is waiting on. The row prints both side by side so the two are never read as one problem, names
  // the owners the feed records, and says plainly when part of the next move is the reader's own: an owner
  // decision is not something the gatherer or the model can take, and a reader who does not know that reads the
  // row as somebody else's unfinished work.
  var FEED_OWNER_KEYS = { "data-gatherer": "gatherer", "model": "model", "astra": "model", "coordinator": "controller" };

  function feedOwnerLabel(key, spec) {
    var owners = (spec && spec.owners) || {};
    var known = FEED_OWNER_KEYS[key];
    if (known && owners[known] && owners[known].label) { return owners[known].label; }
    // The feed names the owner of the book as "owner", which this requirement set has no agent for: that move is
    // the reader's, not an agent's, and it is labelled as such rather than dropped.
    if (key === "owner") { return "Owner (you)"; }
    return key;
  }

  function feedOwnerNames(list, spec) {
    var seen = [];
    (list || []).forEach(function (key) {
      var label = feedOwnerLabel(key, spec);
      if (seen.indexOf(label) === -1) { seen.push(label); }
    });
    return seen;
  }

  function bottleneckBlock(row, spec) {
    var recorded = row.recorded;
    if (!recorded) { return null; }
    var access = recorded.access || null;
    var engine = recorded.engine_input || null;
    var wrap = block("The two bottlenecks, in the feed's words");
    wrap.append(kv([
      ["Source", access && access.word ? access.word : null],
      ["Engine input", engine && engine.word ? engine.word : null],
      ["Recorded by", feedOwnerNames(recorded.owner, spec).join(", ") || null]
    ]));
    if ((recorded.owner || []).indexOf("owner") !== -1) {
      var yours = el("p", "ri-user-only", "You are one of the recorded owners of this factor: part of its next " +
        "action is an owner decision that the gatherer and the model cannot take for you.");
      yours.setAttribute("data-user-action", "owner");
      wrap.append(yours);
    }
    return wrap;
  }

  // The same record, unabridged, inside the row's one disclosure: the access sentence, the engine input sentence
  // and the action the feed records, each quoted rather than summarised. The open body keeps the short words.
  function feedRecordBlock(row, spec) {
    var recorded = row.recorded;
    var wrap = block("The feed's own sentences for this factor");
    var list = el("ul", "ri-evidence-list");
    function entry(label, text) {
      if (!text) { return; }
      var item = el("li", "ri-evidence-item");
      item.append(el("span", "ri-evidence-path", label));
      item.append(el("p", "ri-quote", text));
      list.append(item);
    }
    entry("Source \u00b7 " + ((recorded.access && recorded.access.word) || "not recorded"),
      recorded.access && recorded.access.words);
    entry("Engine input \u00b7 " + ((recorded.engine_input && recorded.engine_input.word) || "not recorded"),
      recorded.engine_input && recorded.engine_input.words);
    if (recorded.decision && recorded.decision.status) {
      entry("Decision on the source", "The feed records the source decision as " + recorded.decision.status +
        " for this factor.");
    }
    entry("Records " + (feedOwnerNames(recorded.owner, spec).join(" and ") || "no owner"), recorded.next_action);
    wrap.append(list);
    return wrap;
  }

  function rowBody(row, body, spec) {
    body.append(el("p", "ri-block-title", "Missing"));
    var why = el("p", "ri-why", row.reason);
    why.setAttribute("data-tone", row.status);
    body.append(why);

    body.append(el("p", "ri-block-title", "Next action"));
    var next = el("p", "ri-next", row.nextAction || "");
    next.setAttribute("data-tone", row.ownerKey);
    body.append(next);

    var bottleneck = bottleneckBlock(row, spec);
    if (bottleneck) { body.append(bottleneck); }

    // Everything technical about the row sits behind one closed disclosure: the series it declares and the
    // verdict each one carries, the register requirement behind it, the shared requirements it stands on, and the
    // artefacts it was read from. The open state stays the three answers a reader came for.
    var details = el("details", "ri-evidence");
    details.append(el("summary", null, "Technical details"));
    if (row.legs.length) {
      var legs = block("Declared dependencies");
      var list = el("ul", "ri-legs");
      row.legs.forEach(function (leg) { list.append(legItem(leg, row)); });
      legs.append(list);
      details.append(legs);
    } else {
      details.append(el("p", "ri-quiet", row.excluded
        ? "No dependencies: the model excludes this requirement and it declares no inputs."
        : "No series is declared for this requirement, so there is no dependency to resolve."));
    }
    // A declared input this factor's own requirement names and no artefact identifies sits beside the legs, because
    // it is the reason the row is not green even when every leg the contract carries resolves cleanly. It is drawn
    // from the feed's record of the gap, not re-derived here.
    if (row.identityGap) { details.append(identityGapBlock(row.identityGap)); }
    if (row.recorded) { details.append(feedRecordBlock(row, spec)); }
    if (row.requirements.length) { details.append(requirementBlock(row)); }
    if (row.sharedDeps && row.sharedDeps.length) { details.append(sharedDepsBlock(row)); }
    details.append(rowEvidence(row, spec));
    body.append(details);
  }


  // --- The foot: every technical sentence, behind one disclosure --------
  function layersBlock(result) {
    var layers = result.sum && result.sum.layers;
    if (!layers) { return null; }
    var wrap = block("Coverage, counted in layers");
    [["values", layers.values], ["packaged", layers.packaged], ["ready", layers.ready]].forEach(function (pair) {
      var row = el("p", "ri-layer");
      row.setAttribute("data-layer", pair[0]);
      row.append(el("span", "ri-layer-name", pair[1].label));
      row.append(el("span", "ri-layer-word", pair[1].word));
      wrap.append(row);
    });
    return wrap;
  }

  function loaderBlock(result) {
    var loader = result.ctx && result.ctx.loader;
    if (!loader) { return null; }
    var wrap = block("The engine's own input path");
    wrap.append(el("p", "ri-leg-line", loader.sentence));
    wrap.append(kv([
      ["Loader", loader.loader],
      ["State", loader.state],
      ["Verified on", loader.verifiedOn],
      ["Dataset", loader.datasetVersion === null || loader.datasetVersion === undefined ? null
        : "v" + loader.datasetVersion],
      ["Packages", loader.packages === null ? null
        : int(loader.hashes) + " of " + int(loader.packages) + " digests reproduced"]
    ]));
    if (loader.finding) {
      var finding = el("div", "ri-why");
      finding.setAttribute("data-tone", "unresolved");
      finding.append(el("p", "ri-block-title", loader.finding.label));
      finding.append(el("p", null, loader.finding.reading));
      wrap.append(finding);
    }
    // A run that names another model is quoted with its own words and refused, so the reader can see that the
    // page read the evidence and did not count it.
    var engine = result.ctx && result.ctx.engine;
    if (engine && engine.refused) {
      var refused = el("div", "ri-why");
      refused.setAttribute("data-tone", "unresolved");
      refused.append(el("p", "ri-block-title", "The recorded run is not this model's run"));
      refused.append(el("p", null, engine.refused.why.charAt(0).toUpperCase() +
        engine.refused.why.slice(1) + ". It is not counted as this backtest's engine connection, so no row is " +
        "ready from it."));
      wrap.append(refused);
    }
    return wrap;
  }

  function otherCardsBlock(result) {
    var shared = result.ctx && result.ctx.shared;
    if (!shared || (!shared.modelCardLine && !shared.scoringCardLine)) { return null; }
    var wrap = block("Requirements reported on the cards that own them");
    [shared.modelCardLine, shared.scoringCardLine].forEach(function (line) {
      if (line) { wrap.append(el("p", "ri-quiet", line)); }
    });
    wrap.append(el("p", "ri-quiet", "A model-definition requirement is read on the card that chooses the model and a label or evaluation requirement on the step that scores it. Neither is a row here and neither is counted into the readiness line above: inputs ready is not the same claim as model ready."));
    return wrap;
  }

  function provenanceBlock(spec) {
    var wrap = block("Read from");
    var list = el("p", "ri-provenance");
    Object.keys(spec.artefacts || {}).forEach(function (key) {
      var entry = spec.artefacts[key] || {};
      var path = typeof entry === "string" ? entry : entry.path;
      var label = typeof entry === "string" ? key : entry.label || key;
      list.append(el("span", null, label + ": " + path));
    });
    wrap.append(list);
    return wrap;
  }

  function rulesBlock(spec) {
    if (!spec.rules || !spec.rules.length) { return null; }
    var wrap = block("The rules these ticks obey");
    var list = el("ul", "ri-rules");
    spec.rules.forEach(function (rule) { list.append(el("li", null, rule)); });
    wrap.append(list);
    return wrap;
  }

  function footBlocks(result, spec) {
    return [layersBlock(result), loaderBlock(result), otherCardsBlock(result),
      provenanceBlock(spec), rulesBlock(spec)].filter(Boolean);
  }


  // --- The states a reader can arrive in --------------------------------
  function notRegistered(host, spec, words) {
    var wrap = el("div", "ri-not-registered");
    wrap.append(el("p", "ri-block-title", spec.label || "Requirements not yet registered"));
    wrap.append(el("p", "ri-why", spec.why ||
      (words && words.absent_requirements) ||
      "No requirement set is registered for the selected backtest, so no row is drawn."));
    wrap.append(kv([
      ["Responsible", spec.owner],
      ["Rows drawn", "none. This page does not import another model's requirement list to fill the space."],
      ["Named by", spec.namedBy]
    ]));
    host.append(wrap);
  }

  function failure(host, failed, spec) {
    var box = el("div", "ri-error");
    box.append(el("strong", null, "The requirement set could not be read, so no tick is drawn. "));
    box.append(document.createTextNode("An artefact that will not load is reported here rather than read as a zero."));
    var list = el("ul");
    list.style.margin = "6px 0 0";
    list.style.paddingLeft = "16px";
    failed.forEach(function (item) {
      var entry = el("li");
      entry.append(el("code", null, item.path + " \u00b7 " + item.message));
      list.append(entry);
    });
    box.append(list);
    host.append(box);
    if (spec && spec.artefacts) { host.append(provenanceBlock(spec)); }
  }

  function staleNote(host, ctx) {
    var box = el("div", "ri-error");
    box.append(el("strong", null, "The status artefact is not used. "));
    box.append(document.createTextNode("It does not describe this period, so no session count is drawn from it and nothing can be ready."));
    var list = el("ul");
    list.style.margin = "6px 0 0";
    list.style.paddingLeft = "16px";
    (ctx.staleness.reasons || []).forEach(function (reason) { list.append(el("li", null, reason)); });
    box.append(list);
    host.append(box);
  }


  // --- Mount ------------------------------------------------------------
  // The panel is redrawn on every read and every selection, so each mount takes a token: a slower read that
  // finishes after a newer one is dropped rather than drawing the previous selection's evidence.
  async function mount(host, options) {
    var mine = ++token;
    var spec = options && options.requirements;
    var words = (options && options.words) || {};
    host.textContent = "";
    if (!spec || !spec.artefacts) {
      notRegistered(host, spec || {}, words);
      if (options && options.onSummary) { options.onSummary(null); }
      return null;
    }
    var loading = el("p", "ri-loading", words.loading ||
      "Reading the requirement set and the evidence this backtest declares\u2026");
    host.append(loading);

    var loaded = await readArtefacts(spec);
    if (mine !== token) { return null; }
    host.textContent = "";
    if (loaded.failed.length) {
      failure(host, loaded.failed, spec);
      if (options.onSummary) { options.onSummary(null); }
      return null;
    }

    var result;
    try {
      result = build(loaded.artefacts, spec, (options && options.backtest) || {});
    } catch (error) {
      failure(host, [{ path: "required-inputs-model.js", message: String(error && error.message ? error.message : error) }], spec);
      if (options.onSummary) { options.onSummary(null); }
      return null;
    }
    if (mine !== token) { return null; }

    // Identity first: a mismatch draws the comparison and nothing else, before any summary, row or tick.
    host.setAttribute("data-identity", result.identity.state);
    if (result.identity.state !== "match") {
      host.append(identityPanel(result.identity));
      if (options && options.onSummary) { options.onSummary(null, result); }
      return result;
    }

    if (result.ctx.staleness && result.ctx.staleness.stale) { staleNote(host, result.ctx); }

    // The 25 factor rows are this card's requirements view, and they come first: the four column names and the one
    // legend that defines those columns' words are the only things drawn above them, and nothing that counts,
    // stages or advises is. A selection with no rows says so rather than leaving an empty list that might read as
    // ready.
    if (!result.rows.length) {
      notRegistered(host, spec, words);
    } else {
      host.append(columnsHead(spec.columns || []));
      var legend = legendBlock(spec);
      if (legend) { host.append(legend); }
      var list = el("ul", "ri-list");
      list.id = "riChecklist";
      var feed = result.ctx && result.ctx.collection;
      result.rows.forEach(function (row) { list.append(rowItem(row, spec, feed)); });
      host.append(list);
    }

    // One disclosure at the foot carries every count, stage, route, requirement and rule behind those rows. It is
    // closed until asked for, so the open panel is the factor list and not a wall of state.
    var foot = el("details", "ri-evidence ri-technical");
    foot.append(el("summary", null, "Technical details"));
    var more = el("div", "ri-evidence-list");
    more.append(summaryBlock(result, spec));
    var feedBlock = collectionBlock(result, spec);
    if (feedBlock) { more.append(feedBlock); }
    var shared = sharedBlock(result);
    if (shared) { more.append(shared); }
    footBlocks(result, spec).forEach(function (node) { more.append(node); });
    foot.append(more);
    host.append(foot);

    if (options && options.onSummary) { options.onSummary(result.sum, result); }
    return result;
  }

  var api = {
    mount: mount,
    build: build,
    expectation: expectation,
    readArtefacts: readArtefacts,
    // The two words about the source column, exported so a node test can hold the amber distinction without a
    // document: "In progress" is work under way with a candidate in hand, and it is never "Identified".
    sourceState: sourceState,
    // The engine column's answer, exported for the same reason: it is a different question from the source
    // column's, it carries the feed's own sentence for why, and it is never inferred from the source word.
    engineState: engineState,
    feedFactor: feedFactor,
    // The legend terms, pure and therefore testable in node: the words and the meanings are the requirement
    // set's own, so the test can hold them to the manifest without a document.
    legendTerms: legendTerms
  };

  if (root) { root.RequiredInputs = api; }
  // The node test needs the evaluation only; the drawing above needs a document, so nothing else is exported.
  if (typeof module === "object" && module.exports) { module.exports = api; }
})(typeof globalThis !== "undefined" ? globalThis : this);
