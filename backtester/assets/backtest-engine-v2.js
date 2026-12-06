/*
  Backtest Engine v2 - the control room's reader.

  Nothing on this page is a typed-in figure. The page loads one hand-written view manifest
  (backtester/assets/backtest-engine-v2.manifest.json), which names the published artefacts and says how
  each step is judged, then loads those artefacts and renders what they say. A step the artefacts do not
  describe is drawn as unknown, never as complete, and an artefact that will not load leaves its step
  unknown rather than blank.

  Rules are read in the order the manifest writes them and the first one that matches wins, so the
  precedence between "blocked", "complete" and the fallback is the manifest's, not this file's.
*/
(() => {
  "use strict";

  const MANIFEST_URL = "backtester/assets/backtest-engine-v2.manifest.json";
  const STATE_RANK = ["blocked", "stale", "pending", "unknown", "complete"];
  // The manifest declares the readiness dimensions and may give a step a default for one it does not write.
  // The fallback keeps a manifest written before that block readable rather than blank.
  const FALLBACK_DIMENSIONS = [
    ["software", "Software", "Sof"],
    ["data", "Data", "Dat"],
    ["research", "Research", "Res"]
  ];
  const FLOW = {
    zoom: 1, selection: null, manifest: null, sources: {}, loaded: 0, failed: [],
    // The build tree's own state: which asset and backtest are chosen, and what the gatherer published.
    asset: null, backtest: null, gatherer: null, gathererError: null, readAt: null, tipFor: null, tipAnchor: null,
    // A link that arrived naming a selection, and the problem it states when that selection is not the one this
    // backtest registers. Neither is ever turned into a different model's selection.
    arrival: false, arrivalProblem: "",
    // The required-inputs table is closed until the Required inputs card asks for it, so the diagram leads the
    // page and the table is a deliberate question rather than a wall of state.
    requirements: false,
    // Each panel render takes a number: a checklist that finishes after a newer render cannot write its state
    // over the newer selection's panel.
    progressRender: 0
  };

  function dimensions() {
    const declared = (FLOW.manifest && FLOW.manifest.dimensions) || [];
    if (!declared.length) return FALLBACK_DIMENSIONS;
    return declared.map(entry => [entry.key, entry.label, entry.short || entry.label.slice(0, 3)]);
  }

  function dimensionOf(node, key) {
    const own = node.readiness && node.readiness[key];
    if (own) return own;
    const defaults = (FLOW.manifest && FLOW.manifest.defaults && FLOW.manifest.defaults.readiness) || {};
    return defaults[key] || null;
  }

  // --- Fetching ---------------------------------------------------------
  async function fetchJson(url) {
    const response = await fetch(url, { cache: "no-store", credentials: "same-origin" });
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    return response.json();
  }

  // --- Reading a path ---------------------------------------------------
  // "evidence.claims.consistency.status", "retrieval.capture_corpus.entries",
  // "evidence.workflows.children[0].url", "freshcall.live_call.child_executions[model=challenger].id"
  // and "evidence.workflows.children.length" all read the same way: a bracketed number indexes an array,
  // and a bracketed "field=value" picks the first record whose field carries that value.
  function segments(path) {
    return String(path)
      .replace(/\[(\d+)\]/g, ".$1.")
      .replace(/\[([^\[\]]+)\]/g, ".$1.")
      .split(".")
      .filter(Boolean);
  }

  function walk(value, path) {
    if (!path) return undefined;
    let cursor = value;
    for (const part of segments(path)) {
      if (cursor === null || cursor === undefined) return undefined;
      if (Array.isArray(cursor) && /^\d+$/.test(part)) {
        cursor = cursor[Number(part)];
        continue;
      }
      if (Array.isArray(cursor) && part.includes("=")) {
        const [field, ...rest] = part.split("=");
        const wanted = rest.join("=");
        cursor = cursor.find(item => item && String(item[field]) === wanted);
        continue;
      }
      cursor = cursor[part];
    }
    return cursor;
  }

  function readPath(path, sources) {
    const parts = segments(path);
    const root = parts.shift();
    if (!(root in sources)) return undefined;
    return walk(sources[root], parts.join("."));
  }

  // A source's own verification stamp is read inside that artefact, not through the source map, so a
  // missing field is simply a missing timestamp rather than a failed lookup.
  function readWithin(value, path) {
    return walk(value, path);
  }

  // --- Formatting -------------------------------------------------------
  const COUNT = new Intl.NumberFormat("en-GB");
  const STAMP = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short"
  });

  function formatValue(value, format) {
    if (value === undefined || value === null || value === "") return null;
    if (format === "count") {
      const number = Number(value);
      return Number.isFinite(number) ? COUNT.format(number) : String(value);
    }
    if (format === "datetime") {
      const at = new Date(value);
      return Number.isNaN(at.getTime()) ? String(value) : STAMP.format(at);
    }
    if (format === "boolean") return value ? "Yes" : "No";
    if (format === "bytes") {
      const bytes = Number(value);
      if (!Number.isFinite(bytes)) return String(value);
      if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
      if (bytes >= 1024) return `${Math.round(bytes / 1024)} kB`;
      return `${COUNT.format(bytes)} B`;
    }
    if (typeof value === "boolean") return value ? "Yes" : "No";
    if (Array.isArray(value)) return value.map(item => String(item)).join(", ");
    if (typeof value === "number") return COUNT.format(value);
    if (typeof value === "object") return null;
    return String(value);
  }

  const TEMPLATE = /\{\{\s*([^}|]+?)\s*(?:\|([a-z]+))?\s*\}\}/g;

  // A note is only printed when every value it quotes exists: a sentence with a hole in it would read as
  // a claim nobody made.
  function interpolate(text, sources) {
    if (typeof text !== "string") return null;
    let complete = true;
    const out = text.replace(TEMPLATE, (_, path, format) => {
      const rendered = formatValue(readPath(path.trim(), sources), format);
      if (rendered === null) complete = false;
      return rendered === null ? "" : rendered;
    });
    return complete ? out : null;
  }

  function metricValue(metric, sources) {
    if (typeof metric.value === "string" && metric.value.includes("{{")) {
      return interpolate(metric.value, sources);
    }
    if (metric.path) return formatValue(readPath(metric.path, sources), metric.format);
    return interpolationOfLiteral(metric.value, sources);
  }

  function interpolationOfLiteral(value, sources) {
    return typeof value === "string" ? interpolate(value, sources) : null;
  }

  // --- The required inputs, one table ----------------------------------
  // The diagram answers "how does the backtester work"; this table answers the reader's actual question - what
  // each declared input is, what the gatherer's own record says it has collected, what that leaves missing and
  // who resolves it. It is one answer rather than five cards, it stays closed until the Required inputs card
  // asks for it, and nothing is computed here: a figure the status file does not publish prints "Not yet
  // reported" rather than a zero, and the responsible agent is read from the manifest's rule, not typed here.
  //
  // Integration seam, kept deliberately unowned. These rows are the data inputs the selected model declares -
  // nine of them - and nothing else. Two neighbouring pieces of work are not done here and must not be
  // overwritten here: the factor-level checklist publishes its own rows under `progress.missing.series` and its
  // own wording (including any extra column) through `build.progress.table` in the manifest, so it extends this
  // table without touching this file; and the Historical data page owns the long-form input record for its own
  // test, which this panel links to (`build.progress.link`) rather than re-implementing. That page answers for a
  // different model, so it withholds its rows for this backtest's selection rather than lending them; the link
  // names the selection for exactly that comparison. The column set, the row labels, the state words and the owner
  // rules all come from the manifest, so neither workstream needs a change here.
  function progressSpec() {
    return (buildSpec() && buildSpec().progress) || null;
  }

  function fill(template, values) {
    if (typeof template !== "string") return "";
    return template.replace(/\{(\w+)\}/g, (whole, name) =>
      values && values[name] !== undefined && values[name] !== null ? String(values[name]) : whole);
  }

  function reportNumber(value) {
    if (value === null || value === undefined) return "not reported";
    const number = Number(value);
    return Number.isFinite(number) ? COUNT.format(number) : String(value);
  }

  function renderProgress() {
    const host = document.getElementById("crProgress");
    const spec = progressSpec();
    const table = requirementTable();
    if (!host || !spec || !table) return;
    host.textContent = "";
    // The table belongs to the evidence of the asset chosen in the header, so an asset with no registered
    // backtest publishes no table at all rather than another asset's numbers.
    const backtest = currentBacktest();
    if (!backtest) return;
    const progress = progressOf();
    // The progress block names the model it counts. This assignment's status carries the H1 package there
    // (`usd_l1_25f_h1`), and H1 is not this backtest's model: its series list, session counts, engine consumption
    // and scored figures are another model's, so none of them is printed as this backtest's readiness. Nothing is
    // substituted either - the panel says which model the figures belong to and where they were left.
    const identityModel = (((FLOW.manifest || {}).build || {}).gatherer || {}).identity || {};
    const vehicle = identityModel.executable_model || {};
    const wanted = [vehicle.id, vehicle.version].filter(Boolean);
    const named = progress
      ? String((progress.model && (progress.model.key || progress.model.id)) || (progress.results && progress.results.model) || "")
      : "";
    const foreign = Boolean(progress) && Boolean(named) && wanted.length > 0 && wanted.indexOf(named) === -1;
    const head = el("div", "cr-progress-head");
    head.append(el("h2", "cr-progress-title", table.title || spec.title));
    const state = el("span", "cr-progress-state");
    if (!progress) {
      state.dataset.state = "unknown";
      state.textContent = spec.absent;
    } else if (foreign) {
      state.dataset.state = "unknown";
      state.textContent = fill(spec.foreign || "These progress figures name {model}, not this backtest's model, so no readiness count is printed.", {
        model: named,
        expected: wanted[0] || "this backtest's model"
      });
    } else if (progress.ready) {
      state.dataset.state = "ready";
      state.textContent = spec.ready;
    } else {
      state.dataset.state = "not-ready";
      const blockers = (progress.ready_blockers || []).length;
      state.textContent = fill(table.not_ready || spec.not_ready, { blockers: COUNT.format(blockers) });
    }
    head.append(state);
    // The panel is opened from the diagram, so it also carries its own way out: the button is the second
    // way back, and Escape is the third.
    const close = el("button", "cr-btn cr-progress-close", "\u00d7");
    close.type = "button";
    close.dataset.requirementsClose = "";
    close.setAttribute("aria-label", table.close || "Close required inputs");
    head.append(close);
    host.append(head);
    // The four columns, the shared-requirement line and every technical sentence are drawn by
    // required-inputs-checklist.js from the requirement set this backtest declares. It reads its own
    // artefacts, so the panel prints no count it has not read, and a status that is absent leaves the rows
    // unwritten rather than empty.
    const checklist = el("div", "cr-checklist");
    checklist.id = "crChecklist";
    host.append(checklist);

    // The win rates and the legacy book's own figures answer a second question, so they sit behind one
    // disclosure instead of leading the panel. A rate over no scored session prints as "no scored session"
    // rather than 0%, and the no-call and unavailable outcomes are counted apart.
    const results = (progress && progress.results) || {};
    const outcomes = results.outcomes || {};
    const rates = results.win_rate_pct || {};
    const scored = results.scored || {};
    const rate = (value) => (value === null || value === undefined ? "no scored session" : `${value}%`);
    const more = el("details", "cr-progress-more");
    more.append(el("summary", null, spec.detail || "Detail"));
    if (foreign) {
      // The disclosure still opens, so a reader who wants the scored figures can be told exactly why they are not
      // here, rather than being shown another model's numbers under this backtest's name.
      more.append(el("p", "cr-readiness-note", fill(spec.foreign_note ||
        "The progress block in the gatherer status belongs to {model}. Its series list, session counts, engine consumption and scored figures are another model's, so none of them is repeated under this backtest.",
        { model: named, expected: wanted[0] || "this backtest's model" })));
      host.append(more);
    } else {
    if (spec.results) {
      more.append(el("p", "cr-progress-results", fill(spec.results, {
        verified: rate(rates.verified),
        unverified: rate(rates.unverified),
        combined: rate(rates.combined),
        no_call: reportNumber(outcomes.no_call),
        unavailable: reportNumber(outcomes.unavailable),
        scored: reportNumber(scored.combined)
      })));
    }
    const legacy = (progress && progress.legacy) || {};
    if (spec.legacy) {
      more.append(el("p", null, fill(spec.legacy, {
        consumed: reportNumber(legacy.consumed),
        denominator: reportNumber(legacy.denominator),
        run: legacy.run_version || "run not reported"
      })));
    }
    if (legacy.note) more.append(el("p", "cr-readiness-note", legacy.note));
    if (results.note) more.append(el("p", "cr-readiness-note", results.note));
    host.append(more);
    }

    // The panel names the one page that answers the same question in full. The next action is printed on the row it
    // belongs to, so this panel does not repeat one agent's sentence out of context.
    const foot = el("div", "cr-progress-foot");
    if (spec.link) {
      const anchor = el("a", "cr-link cr-link-primary", spec.link.label);
      // The panel is one click from this diagram, so it is opened with the values both pages compare - the asset,
      // this page's backtest, the model that backtest runs, the dataset and the period. The model travels on purpose:
      // the panel's checklist belongs to a different model, so naming this one is what makes it state the identity
      // gap and withhold its rows, instead of printing them under this backtest's name (`HANDOFF_KEYS`).
      anchor.href = contextHref(spec.link.href);
      anchor.dataset.kind = "page";
      anchor.dataset.target = "historical-data-panel";
      foot.append(anchor);
    }
    host.append(foot);
    syncRequirements();
    // The Required inputs card opens this table rather than a step's detail, so the requirements panel is mounted
    // under the table itself. It draws the card's own dependency reports, which are the same ones the checklist
    // above reads, so the two never publish different numbers.
    const requiredView = VIEW.find(v => v.id === "required");
    mountRequirements(host, "crRequiredRequirements", requiredView, elementReport("required"));

    // The checklist reads the artefacts its own block names, so the panel is complete before it is opened and
    // a slower read is dropped by the checklist itself when the reader has already chosen something else.
    FLOW.checklist = null;
    const api = window.RequiredInputs;
    if (!api) {
      checklist.append(el("p", "ri-error",
        "The checklist script did not load, so no requirement state is drawn rather than a guessed one."));
      return;
    }
    const render = ++FLOW.progressRender;
    const mounted = api.mount(checklist, {
      requirements: backtest.requirements || null,
      backtest: backtest,
      words: table,
      onSummary: sum => { if (render === FLOW.progressRender) FLOW.checklist = sum; }
    });
    // The panel refuses on its own; the head, the card and the announcement follow it, so a card is never left
    // looking satisfied while the artefacts name another backtest.
    Promise.resolve(mounted).then(result => {
      if (render !== FLOW.progressRender) return;
      if (!result || !result.identity) return;
      // The panel's state is readable from the panel itself, whether it matched or refused.
      host.setAttribute("data-identity", result.identity.state);
      if (result.identity.state === "match") return;
      const card = requirementsCard();
      if (card) card.setAttribute("data-identity", result.identity.state);
      const head = host.querySelector(".cr-progress-state");
      if (head) {
        head.dataset.state = "unknown";
        head.textContent = "Backtest identity mismatch";
      }
      const announce = document.getElementById("crAnnounce");
      if (announce) announce.textContent = result.identity.statement;
    }).catch(() => {});
  }
  // The requirement rows, their four columns and the shared-requirement line are drawn by
  // required-inputs-checklist.js from the requirement set the selected backtest declares. This file keeps the
  // panel's head, its results disclosure and its way back to the page, and reads no row of its own: a state
  // the status does not measure stays unwritten there rather than being read as a zero here.
  function progressOf() {
    return FLOW.gatherer && FLOW.gatherer.progress ? FLOW.gatherer.progress : null;
  }

  function requirementTable() {
    return (progressSpec() || {}).table || null;
  }

  function requirementsCard() {
    return document.querySelector('.cr-node[data-node="required"]');
  }

  // The panel and the card that opens it are kept in step from one place: the panel's own hidden state, the
  // card's expanded state and the cue the reader presses.
  function syncRequirements() {
    const host = document.getElementById("crProgress");
    const open = Boolean(FLOW.requirements) && Boolean(currentBacktest());
    if (host) host.hidden = !open;
    const card = requirementsCard();
    if (!card) return;
    const table = requirementTable() || {};
    card.setAttribute("aria-expanded", String(open));
    const cue = card.querySelector(".cr-node-toggle");
    if (cue) cue.textContent = (open ? table.toggle_close : table.toggle_open) || (open ? "Hide table" : "Show table");
  }

  function toggleRequirements() {
    setRequirements(!FLOW.requirements, true);
  }

  // Opening is a deliberate act, so it announces what it opened and puts the reader at the table; closing
  // returns the reader to the card rather than leaving focus on a panel that is no longer there.
  function setRequirements(open, focusBack) {
    const wanted = Boolean(open) && Boolean(currentBacktest()) && Boolean(requirementTable());
    if (wanted === Boolean(FLOW.requirements)) return;
    FLOW.requirements = wanted;
    syncRequirements();
    const table = requirementTable() || {};
    const announce = document.getElementById("crAnnounce");
    if (!wanted) {
      if (announce && table.announce_close) announce.textContent = table.announce_close;
      if (focusBack) {
        const card = requirementsCard();
        if (card) card.focus({ preventScroll: true });
      }
      return;
    }
    const host = document.getElementById("crProgress");
    // A panel that refused its artefacts says so when it opens: the reader is not told the checklist was read
    // when the selection's own identity stopped it.
    const identity = host && host.getAttribute("data-identity");
    if (announce && table.announce_open) {
      announce.textContent = identity && identity !== "match"
        ? `${table.announce_open} Backtest identity mismatch: no row is drawn.`
        : table.announce_open;
    }
    const close = host && host.querySelector("[data-requirements-close]");
    if (close) close.focus({ preventScroll: true });
    if (host) {
      const page = document.querySelector(".cr-page");
      const smooth = !(page && page.classList.contains("cr-motion-off"));
      host.scrollIntoView({ block: "start", behavior: smooth ? "smooth" : "auto" });
    }
  }

  // --- Rule precedence --------------------------------------------------
  function test(rule, sources) {
    const { path, op, value } = rule.if || {};
    const actual = readPath(path, sources);
    if (op === "exists") return actual !== undefined && actual !== null;
    if (op === "eq") {
      if (typeof value === "boolean") return actual === value;
      if (typeof value === "number") return Number(actual) === value;
      return actual === value;
    }
    if (op === "gt") {
      const number = Number(actual);
      return Number.isFinite(number) && number > Number(value);
    }
    if (op === "eqPath") {
      const other = readPath(value, sources);
      if (actual === undefined || other === undefined) return false;
      return String(actual) === String(other);
    }
    if (op === "olderThanPath") {
      const at = Date.parse(actual);
      const other = Date.parse(readPath(value, sources));
      return Number.isFinite(at) && Number.isFinite(other) && at < other;
    }
    return false;
  }

  function readiness(dimension, sources) {
    const rules = (dimension && dimension.rules) || [];
    // An artefact that would not load cannot be judged: the step reads unknown rather than falling through
    // to whatever the last rule happens to say.
    const unreadable = rules.some(rule => {
      if (!rule.if) return false;
      if (FLOW.failed.includes(String(rule.if.path || "").split(/[.[]/)[0])) return true;
      return rule.if.op === "eqPath" && FLOW.failed.includes(String(rule.if.value || "").split(/[.[]/)[0]);
    });
    if (unreadable) return "unknown";
    for (const rule of rules) {
      if (!rule.if) return rule.state;
      if (test(rule, sources)) return rule.state;
    }
    return "unknown";
  }

  // One step's state is the first state it can claim, worst first: blocked, stale, pending, unknown,
  // complete. A step whose dimensions are all deliberately not counted reads inactive. The dimensions
  // themselves are always shown unsummarised in the panel, so the badge never hides a stronger
  // statement than the one it makes.
  function stepState(node) {
    const states = dimensions().map(([key]) => readiness(dimensionOf(node, key), FLOW.sources));
    if (states.every(state => state === "inactive")) return { state: "inactive", dimensions: states };
    return { state: STATE_RANK.find(candidate => states.includes(candidate)) || "unknown", dimensions: states };
  }

  // --- Build tree -------------------------------------------------------
  // The asset and the backtest chosen above decide which element specs exist at all. An asset with no
  // registered backtest has no elements, so no element can fall back to another asset's evidence: the
  // selection is the only way a node is reached, and there is no element list outside it.
  const BUILD_RANK = ["missing", "in_progress", "available"];

  function buildSpec() { return (FLOW.manifest && FLOW.manifest.build) || null; }
  function buildStates() { const spec = buildSpec(); return (spec && spec.states) || []; }
  function buildLabel(key) {
    const entry = buildStates().find(item => item.key === key);
    return entry ? entry.label : key;
  }
  // A reading this page does not understand maps to missing: an unrecognised state can never become a
  // green element.
  function buildMap(state) {
    const map = (buildSpec() || {}).map || {};
    return map[state] || "missing";
  }
  function assets() { const spec = buildSpec(); return (spec && spec.assets) || []; }
  // A named selection is resolved strictly. Only the first manifest entry is a default, and only while nothing
  // has been chosen; an id the manifest no longer offers resolves to nothing rather than to some other model.
  function currentAsset() {
    const list = assets();
    if (!FLOW.asset) return list[0] || null;
    return list.find(item => item.id === FLOW.asset) || null;
  }
  function backtestsOf(asset) { return (asset && asset.backtests) || []; }
  function currentBacktest() {
    const list = backtestsOf(currentAsset());
    if (!FLOW.backtest) return list[0] || null;
    return list.find(item => item.id === FLOW.backtest) || null;
  }

  // The selection is remembered for the tab, so a reload or a trip to another page and back does not quietly
  // put the reader in front of a backtest they did not choose. Only an id the manifest still offers is accepted back,
  // and a remembered backtest that has gone is kept as a named-but-absent selection rather than defaulted.
  var SELECTION_KEY = "crBuildSelection";
  function rememberSelection() {
    try {
      window.sessionStorage.setItem(SELECTION_KEY, JSON.stringify({ asset: FLOW.asset, backtest: FLOW.backtest }));
    } catch (error) { /* a browser that refuses storage still draws the page */ }
  }
  function savedSelection() {
    try { return JSON.parse(window.sessionStorage.getItem(SELECTION_KEY) || "null"); } catch (error) { return null; }
  }
  function restoreSelection() {
    try {
      const saved = savedSelection();
      if (!saved || !assets().some(item => item.id === saved.asset)) return false;
      FLOW.asset = saved.asset;
      FLOW.backtest = saved.backtest || null;
      return true;
    } catch (error) { return false; }
  }

  // --- The selection as one link -----------------------------------------
  // The diagram and the Historical data panel sit one click apart, and they answer for different models: this page
  // registers the backtest and the executable model it runs (`usd-layer1-challenger-v1`), while the panel publishes
  // the H1 screening test's payload and its 25 factors. So the link carries this backtest's own model id. Naming it is
  // what lets the panel see that the arriving selection is not the test it publishes and withhold its rows; leaving it
  // out would let the panel answer with its own model's checklist, which is another model's requirements printed under
  // this backtest's name. The panel compares five query keys - asset, backtest, model, dataset and period - and withholds
  // its checklist, its counts and its inventory for any of them it cannot answer (backtesting.html, `readArrival`).
  // A link arriving here is compared against this backtest's registered identity and never adopted (`arrivalProblem`),
  // so neither page prints the other's evidence under its own heading.
  var CONTEXT_KEYS = ["asset", "backtest", "model", "dataset", "period"];
  // The keys an arriving link is judged on that need a sentence. `asset` and `backtest` are judged by registration
  // instead: an id the manifest does not offer is a named absence, not a fallback to the first entry.
  var LINK_KEYS = ["asset", "model", "dataset", "period"];
  // What this page hands the panel: every value the panel compares, and the same five it answers. The model travels in
  // both directions because the two pages do not answer for the same one; a handoff that dropped it would be asking the
  // panel to fill the gap with whatever its own payload names.
  var HANDOFF_KEYS = CONTEXT_KEYS;
  function arrivalParams() {
    try { return new URLSearchParams(window.location.search || ""); } catch (error) { return null; }
  }
  // The identity this page has registered and read: the manifest's own binding, and the gatherer's published
  // identity where that names the executable model, the dataset and the confirmed period.
  function registeredContext() {
    const backtest = currentBacktest();
    const binding = (backtest && backtest.requirements && backtest.requirements.binding) || {};
    const gatherer = FLOW.gatherer || {};
    const identity = gatherer.identity || {};
    const period = gatherer.period || {};
    const asset = currentAsset();
    return {
      asset: (asset && asset.id) || "",
      backtest: (backtest && backtest.id) || "",
      model: (identity.executable_model && identity.executable_model.id) || (binding.model && binding.model.id) || "",
      dataset: (identity.dataset && identity.dataset.id) || (binding.dataset && binding.dataset.id) || "",
      period: period.start && period.end ? `${period.start}..${period.end}` : ""
    };
  }
  // The same comparison the panel makes: case and separators are not identity. A model may be named by its id or
  // by a longer id that begins with it; a period is its two bounds and nothing else.
  function contextAgrees(key, own, arrived) {
    const flatten = value => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const mine = flatten(own);
    const theirs = flatten(arrived);
    if (!mine || !theirs) return false;
    return key === "period" ? mine === theirs : theirs === mine || theirs.indexOf(mine) === 0;
  }
  function contextQuery(context, keys) {
    const params = new URLSearchParams();
    (keys || CONTEXT_KEYS).forEach(key => { if (context[key]) params.set(key, context[key]); });
    return params.toString();
  }
  // A page link gains the selection the panel can answer, so the same backtest, dataset and period are on both
  // sides of the handoff. An artefact link is left alone: it is a file, not a view with a selection. The hash is
  // the panel's own anchor and stays last.
  function contextHref(href) {
    const url = String(href || "");
    const hashAt = url.indexOf("#");
    const base = hashAt === -1 ? url : url.slice(0, hashAt);
    const hash = hashAt === -1 ? "" : url.slice(hashAt);
    if (!/\.html(\?|$)/.test(base)) return url;
    const query = contextQuery(registeredContext(), HANDOFF_KEYS);
    if (!query) return url;
    return `${base}${base.indexOf("?") === -1 ? "?" : "&"}${query}${hash}`;
  }
  // The reader's selection is written into this page's own address, so a reload, a bookmark or a copied link
  // opens the same backtest rather than the first one the manifest lists.
  function writeSelectionUrl() {
    if (!window.history || !window.history.replaceState) return;
    const context = registeredContext();
    const query = contextQuery({ asset: context.asset, backtest: context.backtest });
    const address = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash || ""}`;
    try { window.history.replaceState(null, "", address); } catch (error) { /* a page opened from disk still draws */ }
  }
  // A link that names a selection is read before a remembered one and before a default: the reader followed it.
  // An asset or backtest this page does not register is kept as a named but absent selection, so the tree stays
  // empty and the note says what arrived rather than drawing another asset's or another model's evidence.
  function applyArrival() {
    const params = arrivalParams();
    if (!params) return null;
    const named = CONTEXT_KEYS.filter(key => String(params.get(key) || "").trim());
    if (!named.length) return null;
    FLOW.arrival = true;
    const asset = String(params.get("asset") || "").trim();
    if (asset) FLOW.asset = asset;
    const backtest = String(params.get("backtest") || "").trim();
    if (backtest) FLOW.backtest = backtest;
    return params;
  }
  // The arrival is judged once, after this page has read the evidence, so the note can print what the link said
  // beside what the backtest registers. Nothing is rewritten to make the two agree, and no arriving value is
  // taken up as the selection.
  function arrivalProblem() {
    if (!FLOW.arrival) return "";
    const params = arrivalParams();
    if (!params) return "";
    const asset = String(params.get("asset") || "").trim();
    if (asset && !assets().some(item => item.id === asset)) {
      return phrase("link_asset_problem", { value: asset }) || `The link names asset ${asset}, which is not registered.`;
    }
    const own = registeredContext();
    const lines = [];
    LINK_KEYS.forEach(key => {
      if (key === "asset") return;
      const arrived = String(params.get(key) || "").trim();
      if (!arrived || !own[key] || contextAgrees(key, own[key], arrived)) return;
      lines.push(phrase("link_problem", { field: key, value: arrived, expected: own[key] }) ||
        `The link names ${key} ${arrived}; this backtest registers ${own[key]}.`);
    });
    return lines.join(" ");
  }
  function elementSpec(viewId) {
    const backtest = currentBacktest();
    return (backtest && backtest.elements && backtest.elements[viewId]) || null;
  }
  // Build-tree sentences use single braces so they can never be confused with the double-braced artefact
  // templates the rest of the manifest writes. A sentence may live under `phrases` or, for the two
  // dropdowns' own wording, under `selection`.
  function phrase(key, values) {
    const spec = buildSpec() || {};
    const text = (spec.phrases || {})[key] || (spec.selection || {})[key];
    if (typeof text !== "string") return "";
    return text.replace(/\{(\w+)\}/g, (whole, name) =>
      values && values[name] !== undefined ? String(values[name]) : whole);
  }

  function sentenceFor(dep, status) {
    const key = status === "available" ? "available" : status === "in_progress" ? "building" : "missing";
    const text = dep[key];
    const rendered = typeof text === "string" ? interpolate(text, FLOW.sources) : null;
    // A sentence with a hole in it is not a claim, so a template that cannot be filled reads as the
    // manifest's own fallback rather than as a guess.
    return rendered || (buildSpec() || {}).fallback || "";
  }

  function dependencyReport(dep) {
    if (dep.gatherer) return gathererReport(dep);
    const state = readiness({ rules: dep.rules || [] }, FLOW.sources);
    const status = buildMap(state);
    const source = (FLOW.manifest.sources || {})[dep.source];
    return {
      id: dep.id,
      label: dep.label,
      short: dep.short || dep.label,
      status,
      state,
      sentence: sentenceFor(dep, status),
      evidence: {
        label: source ? source.label : dep.source,
        path: dep.path || "",
        value: dep.path ? readPath(`${dep.source}.${dep.path}`, FLOW.sources) : undefined,
        stamp: dep.stamp && FLOW.sources[dep.source] ? readWithin(FLOW.sources[dep.source], dep.stamp) : undefined,
        unreadable: FLOW.failed.includes(dep.source)
      }
    };
  }

  function gathererPhrase(key, values) {
    const text = ((buildSpec() || {}).gatherer || {})[key];
    if (typeof text !== "string") return "";
    return text.replace(/\{(\w+)\}/g, (whole, name) =>
      values && values[name] !== undefined ? String(values[name]) : whole);
  }

  function isRecord(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function nonEmptyString(value) {
    return typeof value === "string" && value.trim() ? value.trim() : null;
  }

  // Identity strings are compared exactly as published. Trimming would turn `v0.1.1 ` into `v0.1.1`,
  // which is precisely the sort of near-match identity comparison must not wave through.
  function identityString(value) {
    return typeof value === "string" && value.trim() ? value : null;
  }

  function isIsoDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [year, month, day] = value.split("-").map(Number);
    const at = new Date(Date.UTC(year, month - 1, day));
    return at.getUTCFullYear() === year && at.getUTCMonth() === month - 1 && at.getUTCDate() === day;
  }

  function isSha256(value) {
    return typeof value === "string" && /^[a-f0-9]{64}$/i.test(value.trim());
  }

  // Four identities are compared field by field. A matching name is not compatibility: the research
  // specification, the gatherer assignment, the executable model and the dataset each carry their own
  // identity and version, and a difference in any field refuses the whole status.
  const IDENTITY_FIELDS = [
    ["research_specification", "Research specification", ["id", "version", "source_sha256"]],
    ["gatherer_assignment", "Gatherer assignment", ["id", "version"]],
    ["executable_model", "Executable model", ["id", "version", "frozen_on"]]
  ];

  function gathererIdentityProblem(doc, spec) {
    const expected = isRecord(spec.identity) ? spec.identity : {};
    const actual = isRecord(doc.identity) ? doc.identity : {};
    const missing = [];
    const different = [];
    IDENTITY_FIELDS.forEach(([group, label, fields]) => {
      const wanted = isRecord(expected[group]) ? expected[group] : null;
      if (!wanted) return;
      const published = isRecord(actual[group]) ? actual[group] : null;
      fields.forEach(field => {
        const expectedValue = identityString(wanted[field]);
        if (!expectedValue) return;
        const actualValue = published ? identityString(published[field]) : null;
        if (!actualValue) {
          missing.push(`${label} ${field}: not published (expected ${expectedValue})`);
          return;
        }
        const same = field.endsWith("sha256")
          ? actualValue.trim().toLowerCase() === expectedValue.trim().toLowerCase()
          : actualValue === expectedValue;
        if (!same) different.push(`${label} ${field}: expected ${expectedValue}, received ${actualValue}`);
      });
    });
    if (missing.length) return { state: "identity_invalid", details: missing.join("; ") };
    if (different.length) return { state: "mismatched_identity", details: different.join("; ") };
    return null;
  }


  // The gatherer's own session contract keeps four fields independent. The page preserves every value and
  // never derives one from another: an incomplete input set can still carry a call and a scorable label.
  function sessionStatusProblem(doc, spec) {
    const contract = isRecord(spec.session_status) ? spec.session_status : {};
    const expectedSchema = nonEmptyString(contract.schema_version) || "data-gatherer-session-status-v1";
    const fields = isRecord(contract.fields) ? contract.fields : {};
    const names = Object.keys(fields);
    if (!names.length) return "the view manifest declares no session status fields";
    const status = doc.session_status;
    if (!isRecord(status)) return "session_status is absent";
    if (status.schema_version !== expectedSchema) {
      return `schema_version is ${JSON.stringify(status.schema_version)}, expected ${expectedSchema}`;
    }
    const recorded = status.recorded_sessions;
    if (!Number.isInteger(recorded) || recorded < 0) {
      return "recorded_sessions is not a non-negative integer";
    }
    if (status.latest === null) {
      if (recorded !== 0) return "latest is null while recorded_sessions is greater than zero";
    } else {
      if (!isRecord(status.latest)) return "latest is neither an object nor null";
      if (recorded < 1) return "latest is present while recorded_sessions is zero";
      if (!isIsoDate(status.latest.session_date)) return "latest.session_date is not an ISO date";
      for (const name of names) {
        const allowed = Array.isArray(fields[name]) ? fields[name] : [];
        if (!allowed.length) return `the view manifest declares no values for ${name}`;
        if (!allowed.includes(status.latest[name])) {
          return `latest.${name} is ${JSON.stringify(status.latest[name])}, expected one of ${allowed.join(", ")}`;
        }
      }
    }
    const counts = status.counts;
    if (!isRecord(counts)) return "counts is absent";
    for (const name of names) {
      const allowed = Array.isArray(fields[name]) ? fields[name] : [];
      const row = counts[name];
      if (!isRecord(row)) return `counts.${name} is absent`;
      let total = 0;
      for (const [value, count] of Object.entries(row)) {
        if (!allowed.includes(value)) return `counts.${name} has an unknown value ${value}`;
        if (!Number.isInteger(count) || count < 0) {
          return `counts.${name}.${value} is not a non-negative integer`;
        }
        total += count;
      }
      if (total !== recorded) return `counts.${name} sums to ${total}, not recorded_sessions ${recorded}`;
    }
    return null;
  }


  function datasetIdentityProblem(doc) {
    const identity = isRecord(doc.identity) ? doc.identity : {};
    const dataset = isRecord(identity.dataset) ? identity.dataset : {};
    const problems = [];
    if (!nonEmptyString(dataset.id)) problems.push("dataset id is not published");
    if (!nonEmptyString(dataset.version)) problems.push("dataset version is not published");
    if (!isSha256(dataset.manifest_sha256)) {
      problems.push("dataset manifest_sha256 is not a 64-character hex digest");
    }
    return problems.length ? problems.join("; ") : null;
  }

  function datasetPeriodProblem(doc, spec) {
    const period = isRecord(doc.period) ? doc.period : {};
    const contract = isRecord(spec.period) ? spec.period : {};
    const pendingMode = nonEmptyString(contract.pending_mode);
    const expectedMode = nonEmptyString(contract.expected_mode);
    const expectedStart = nonEmptyString(contract.start);
    const expectedEnd = nonEmptyString(contract.end);
    const expectedSessions = contract.sessions;
    const mode = nonEmptyString(period.mode);
    const problems = [];
    if (!mode) problems.push("period.mode is not published");
    else if (pendingMode && mode === pendingMode) problems.push(`period.mode is still ${pendingMode}`);
    else if (expectedMode && mode !== expectedMode) {
      problems.push(`period.mode is ${mode}, expected ${expectedMode}`);
    }
    if (period.requested_period_confirmed !== true) {
      problems.push("period.requested_period_confirmed is not true");
    }
    if (!isIsoDate(period.start)) problems.push("period.start is not an ISO date");
    if (!isIsoDate(period.end)) problems.push("period.end is not an ISO date");
    if (isIsoDate(period.start) && isIsoDate(period.end) && period.start > period.end) {
      problems.push("period.start is after period.end");
    }
    if (expectedStart && period.start !== expectedStart) {
      problems.push(`period.start is ${JSON.stringify(period.start)}, expected ${expectedStart}`);
    }
    if (expectedEnd && period.end !== expectedEnd) {
      problems.push(`period.end is ${JSON.stringify(period.end)}, expected ${expectedEnd}`);
    }
    if (!Number.isInteger(period.sessions) || period.sessions <= 0) {
      problems.push("period.sessions is not a positive integer");
    } else if (Number.isInteger(expectedSessions) && period.sessions !== expectedSessions) {
      problems.push(`period.sessions is ${period.sessions}, expected ${expectedSessions}`);
    }
    if (!isIsoDate(period.confirmed_at)) problems.push("period.confirmed_at is not an ISO date");
    return problems.length ? problems.join("; ") : null;
  }

  // Completeness is identity and coverage, not a count. The executable model names the exact source
  // identities it consumes; every one of them must be READY over the confirmed period plus its declared
  // warm-up. Extra series are ignored and can never make an unrelated or missing required series green.
  function coverageAssessment(doc, spec) {
    const contract = isRecord(spec.coverage_contract) ? spec.coverage_contract : {};
    const plan = Array.isArray(contract.source_series) ? contract.source_series : [];
    const planStart = nonEmptyString(contract.start);
    const planEnd = nonEmptyString(contract.end);
    const planSessions = contract.sessions;
    const planProblems = [];
    if (!plan.length) planProblems.push("the view manifest declares no required source series");
    if (!isIsoDate(planStart)) planProblems.push("the view manifest declares no coverage start date");
    if (!isIsoDate(planEnd)) planProblems.push("the view manifest declares no coverage end date");
    if (!Number.isInteger(planSessions) || planSessions <= 0) {
      planProblems.push("the view manifest declares no coverage session count");
    }
    if (isIsoDate(planStart) && isIsoDate(planEnd) && planStart > planEnd) {
      planProblems.push("the view manifest coverage start is after its end");
    }
    const requirements = [];
    const seenRequirements = new Set();
    for (const entry of plan) {
      const provider = isRecord(entry) ? identityString(entry.provider) : null;
      const series = isRecord(entry) ? identityString(entry.series) : null;
      const label = provider && series ? `${provider}:${series}` : null;
      if (!label) {
        planProblems.push("the view manifest has a required source series without a provider and series");
        continue;
      }
      if (seenRequirements.has(label)) {
        planProblems.push(`the view manifest repeats required source series ${label}`);
        continue;
      }
      seenRequirements.add(label);
      requirements.push({ provider, series, label });
    }

    const coverage = isRecord(doc.coverage) ? doc.coverage : {};
    const series = Array.isArray(coverage.series) ? coverage.series : null;
    const required = coverage.required_series;
    const ready = coverage.ready_series;
    const evidenceProblems = [];
    if (required !== requirements.length) {
      evidenceProblems.push(`coverage.required_series is ${JSON.stringify(required)}, expected ${requirements.length} model-required source series`);
    }
    if (!Number.isInteger(ready) || ready < 0) {
      evidenceProblems.push("coverage.ready_series is not a non-negative integer");
    }
    if (!series) evidenceProblems.push("coverage.series is not an array");
    const byIdentity = new Map();
    if (series) {
      for (const entry of series) {
        if (!isRecord(entry)) {
          evidenceProblems.push("coverage.series contains a non-object entry");
          continue;
        }
        const provider = identityString(entry.provider);
        const name = identityString(entry.series);
        const status = identityString(entry.status);
        const label = provider && name ? `${provider}:${name}` : null;
        if (!label) {
          evidenceProblems.push("coverage.series has an entry without a provider and series");
          continue;
        }
        if (!status || !["READY", "PARTIAL", "MISSING"].includes(status)) {
          evidenceProblems.push(`coverage.series ${label} has status ${JSON.stringify(entry.status)}, expected READY, PARTIAL or MISSING`);
          continue;
        }
        if (byIdentity.has(label)) {
          evidenceProblems.push(`coverage.series repeats ${label}`);
          continue;
        }
        byIdentity.set(label, entry);
      }
    }

    const missing = [];
    const notReady = [];
    const short = [];
    let readyRequired = 0;
    for (const requirement of requirements) {
      const entry = byIdentity.get(requirement.label);
      if (!entry) {
        missing.push(requirement.label);
        continue;
      }
      const status = identityString(entry.status);
      if (status !== "READY") {
        notReady.push(`${requirement.label} ${status}`);
        continue;
      }
      readyRequired += 1;
      const starts = isIsoDate(entry.start) ? entry.start : null;
      const ends = isIsoDate(entry.end) ? entry.end : null;
      if (!starts) short.push(`${requirement.label} has no valid coverage start`);
      else if (planStart && starts > planStart) short.push(`${requirement.label} starts ${starts}, after ${planStart}`);
      if (!ends) short.push(`${requirement.label} has no valid coverage end`);
      else if (planEnd && ends < planEnd) short.push(`${requirement.label} ends ${ends}, before ${planEnd}`);
      if (!Number.isInteger(entry.sessions)) short.push(`${requirement.label} has no integer session count`);
      else if (Number.isInteger(planSessions) && entry.sessions !== planSessions) {
        short.push(`${requirement.label} covers ${entry.sessions} sessions, expected ${planSessions}`);
      }
    }
    if (Number.isInteger(ready) && ready !== readyRequired) {
      evidenceProblems.push(`coverage.ready_series is ${ready}, but ${readyRequired} model-required source series are READY`);
    }
    const known = !planProblems.length && !evidenceProblems.length;
    const gaps = missing.concat(notReady, short);
    let text = null;
    if (requirements.length) {
      text = `${COUNT.format(readyRequired)} of ${COUNT.format(requirements.length)} model-required source series ready`;
      if (gaps.length) text += ` (not ready: ${gaps.slice(0, 3).join("; ")}${gaps.length > 3 ? `; and ${gaps.length - 3} more` : ""})`;
    }
    return {
      known,
      complete: known && readyRequired === requirements.length && !gaps.length,
      required: requirements.length,
      ready: readyRequired,
      missing,
      notReady,
      short,
      text,
      planProblem: planProblems.join("; ") || null,
      evidenceProblem: evidenceProblems.join("; ") || null
    };
  }

  function sessionEvidence(doc) {
    const status = doc.session_status;
    if (!isRecord(status) || status.recorded_sessions === 0) return "no session recorded";
    const latest = status.latest;
    return `${latest.session_date}: input ${latest.input_completeness} \u00b7 verification ${latest.input_verification} \u00b7 decision ${latest.decision_status} \u00b7 label ${latest.label_availability}`;
  }

  function sessionSentence(doc) {
    const status = doc.session_status;
    if (!isRecord(status) || status.recorded_sessions === 0) return "No session is recorded yet.";
    const latest = status.latest;
    return `Latest recorded session ${latest.session_date}: input completeness ${latest.input_completeness}, input verification ${latest.input_verification}, decision status ${latest.decision_status}, label availability ${latest.label_availability}. These are four independent fields; none is inferred from another.`;
  }

  function periodEvidence(doc, spec) {
    const period = isRecord(doc.period) ? doc.period : {};
    const mode = nonEmptyString(period.mode);
    const pendingMode = isRecord(spec.period) ? nonEmptyString(spec.period.pending_mode) : null;
    if (mode && pendingMode && mode === pendingMode) return "requested period pending confirmation";
    if (isIsoDate(period.start) && isIsoDate(period.end) && Number.isInteger(period.sessions)) {
      return `${period.start} to ${period.end}, ${COUNT.format(period.sessions)} sessions`;
    }
    return mode ? `period ${mode}` : null;
  }


  function datasetEvidence(doc) {
    const identity = isRecord(doc.identity) && isRecord(doc.identity.dataset) ? doc.identity.dataset : {};
    return [nonEmptyString(identity.id), nonEmptyString(identity.version)].filter(Boolean).join(" ");
  }

  function identityEvidence(doc, spec) {
    if (gathererIdentityProblem(doc, spec)) return null;
    const expected = isRecord(spec.identity) ? spec.identity : {};
    const research = isRecord(expected.research_specification) ? expected.research_specification : {};
    const assignment = isRecord(expected.gatherer_assignment) ? expected.gatherer_assignment : {};
    const model = isRecord(expected.executable_model) ? expected.executable_model : {};
    return `identity fields match: specification ${research.version || "?"} / assignment ${assignment.version || "?"} / model ${model.id || "?"} ${model.version || "?"} (frozen ${model.frozen_on || "?"})`;
  }


  // The gatherer is a separate lane's artefact, not one of this repository's own. Two questions are kept
  // apart on purpose: is the deployment available, and is the dataset complete? A status can establish one
  // without the other, so each is its own dependency. Absence and invalid evidence are both missing - never
  // in progress, and never green - and only an explicit `building` state reads in progress.
  function gathererReport(dep) {
    const spec = (buildSpec() || {}).gatherer || {};
    const kind = dep.gatherer === "dataset" ? "dataset" : "deployment";
    const base = {
      id: dep.id || "gatherer",
      label: dep.label || spec.label || "Historical data gatherer",
      short: dep.short || spec.short || "Gatherer",
      gatherer: true,
      kind
    };
    const evidenceBase = {
      label: kind === "dataset" ? "Historical data gatherer dataset" : "Historical data gatherer deployment",
      path: spec.url || "",
      value: null,
      stamp: null,
      unreadable: Boolean(FLOW.gathererError)
    };
    if (!FLOW.gatherer) {
      const state = FLOW.gathererError || "not_connected";
      return Object.assign({}, base, {
        status: "missing",
        state,
        sentence: spec[state] || spec.not_connected,
        evidence: evidenceBase
      });
    }
    const doc = FLOW.gatherer;
    const state = nonEmptyString(doc.state);
    const identityProblem = gathererIdentityProblem(doc, spec);
    const sessionProblem = sessionStatusProblem(doc, spec);
    const coverage = coverageAssessment(doc, spec);
    const coverageText = coverage.text;
    const dataParts = [];
    if (coverageText) dataParts.push(coverageText);
    const periodText = periodEvidence(doc, spec);
    if (periodText) dataParts.push(periodText);
    const datasetText = datasetEvidence(doc);
    if (datasetText) dataParts.push(datasetText);
    if (!sessionProblem) dataParts.push(sessionEvidence(doc));
    const deploymentParts = [state || "no state"];
    if (!identityProblem) deploymentParts.push("identity fields match");
    const verified = isRecord(doc.deployment) && doc.deployment.verified === true &&
      Array.isArray(doc.deployment.evidence) && doc.deployment.evidence.length > 0;
    if (verified) {
      deploymentParts.push(`${doc.deployment.evidence.length} verification ${doc.deployment.evidence.length === 1 ? "entry" : "entries"}`);
    }
    const evidence = Object.assign({}, evidenceBase, {
      value: kind === "dataset" ? (dataParts.join(" \u00b7 ") || state || null) : deploymentParts.join(" \u00b7 "),
      stamp: doc.published_at || null,
      unreadable: false
    });

    // Identity is checked before state: a file that describes a different specification, assignment or
    // model cannot establish either dependency, however complete its own coverage looks.
    if (identityProblem) {
      return Object.assign({}, base, {
        status: "missing",
        state: identityProblem.state,
        sentence: gathererPhrase(identityProblem.state, { details: identityProblem.details }),
        evidence
      });
    }
    if (!["building", "blocked", "available"].includes(state)) {
      return Object.assign({}, base, {
        status: "missing",
        state: "invalid",
        sentence: spec.unrecognised,
        evidence
      });
    }
    if (state === "blocked") {
      return Object.assign({}, base, {
        status: "missing",
        state: "blocked",
        sentence: kind === "dataset" ? spec.dataset_blocked : spec.blocked,
        evidence
      });
    }
    if (kind === "dataset") {
      // The session contract is part of the dataset evidence. A malformed session block is invalid, not a
      // reason to read missing inputs as a no-call or a no-call as an unscorable label.
      if (sessionProblem) {
        return Object.assign({}, base, {
          status: "missing",
          state: "session_invalid",
          sentence: gathererPhrase("session_invalid", { details: sessionProblem }),
          evidence
        });
      }
      if (!coverage.known) {
        return Object.assign({}, base, {
          status: "missing",
          state: "invalid",
          sentence: gathererPhrase("dataset_coverage_invalid", {
            details: [coverage.planProblem, coverage.evidenceProblem].filter(Boolean).join("; ")
          }),
          evidence
        });
      }
      if (state === "building") {
        return Object.assign({}, base, {
          status: "in_progress",
          state: "building",
          sentence: [spec.dataset_building, coverageText, sessionSentence(doc)].filter(Boolean).join(" "),
          evidence
        });
      }
      // A claim of `available` is complete only with its own dataset identity, a confirmed period, every
      // required series and a valid session record. Any one missing is invalid evidence, not a green
      // dataset.
      const identityProblemForDataset = datasetIdentityProblem(doc);
      if (identityProblemForDataset) {
        return Object.assign({}, base, {
          status: "missing",
          state: "dataset_identity_invalid",
          sentence: gathererPhrase("dataset_identity_invalid", { details: identityProblemForDataset }),
          evidence
        });
      }
      const periodProblem = datasetPeriodProblem(doc, spec);
      if (periodProblem) {
        return Object.assign({}, base, {
          status: "missing",
          state: "dataset_period_invalid",
          sentence: gathererPhrase("dataset_period_invalid", { details: periodProblem }),
          evidence
        });
      }
      if (!coverage.complete) {
        return Object.assign({}, base, {
          status: "missing",
          state: "invalid",
          sentence: gathererPhrase("dataset_invalid", {
            details: [coverage.missing.length ? `missing required source series ${coverage.missing.join(", ")}` : null]
              .concat(coverage.notReady, coverage.short)
              .filter(Boolean)
              .join("; ")
          }),
          evidence
        });
      }
      return Object.assign({}, base, {
        status: "available",
        state: "available",
        sentence: [spec.dataset_available, sessionSentence(doc)].filter(Boolean).join(" "),
        evidence
      });
    }
    // Deployment availability: verified evidence is the only thing that turns this green. Dataset
    // completeness is the other dependency and never borrows this state.
    if (verified) {
      const match = identityEvidence(doc, spec);
      return Object.assign({}, base, {
        status: "available",
        state: "verified",
        sentence: match ? `${spec.verified} ${match}.` : spec.verified,
        evidence
      });
    }
    if (state === "building") {
      return Object.assign({}, base, {
        status: "in_progress",
        state: "building",
        sentence: spec.deployment_building,
        evidence
      });
    }
    return Object.assign({}, base, {
      status: "missing",
      state: "reported",
      sentence: spec.reported,
      evidence
    });
  }

  // An element is the worst of its dependencies and never better: a green element needs every dependency
  // green, and an element with no dependencies at all is not shown as available.
  function elementReport(viewId) {
    const backtest = currentBacktest();
    if (!backtest) return { status: "missing", deps: [], unregistered: true, backtest: null };
    const spec = elementSpec(viewId);
    if (!spec) return { status: "missing", deps: [], undeclared: true, backtest };
    const deps = (spec.dependencies || []).map(dependencyReport);
    if (!deps.length) return { status: "missing", deps, backtest };
    const status = deps.reduce(
      (worst, dep) => (BUILD_RANK.indexOf(dep.status) < BUILD_RANK.indexOf(worst) ? dep.status : worst),
      "available"
    );
    return { status, deps, backtest };
  }

  function worstDependency(report) {
    return (report.deps || []).find(dep => dep.status === report.status) || null;
  }

  function elementSentence(report) {
    if (report.unregistered) return phrase("unregistered_body");
    if (!report.deps.length) return phrase("no_dependencies");
    if (report.status === "available") return phrase("available", { count: report.deps.length });
    const worst = worstDependency(report);
    if (!worst) return "";
    return phrase("unavailable", {
      status: buildLabel(report.status),
      dependency: worst.label,
      sentence: worst.sentence
    });
  }

  // The three rows above the tree keep engine software, dataset and completed backtest apart, so a green
  // element is never read as a finished build.
  function summaryRows() {
    const spec = buildSpec();
    if (!spec || !currentBacktest()) return [];
    return (spec.summary || []).map(row => {
      const state = readiness({ rules: row.rules || [] }, FLOW.sources);
      const status = buildMap(state);
      const key = status === "available" ? "available" : status === "in_progress" ? "building" : "missing";
      const rendered = typeof row[key] === "string" ? interpolate(row[key], FLOW.sources) : null;
      return { id: row.id, label: row.label, status, state, sentence: rendered || spec.fallback || "" };
    });
  }

  // --- Small DOM helpers ------------------------------------------------
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function legendLabel(state) {
    const entry = (FLOW.manifest.legend || []).find(item => item.state === state);
    return entry ? entry.label : state;
  }

  function chip(state, extraClass) {
    const node = el("span", extraClass ? `cr-chip ${extraClass}` : "cr-chip", legendLabel(state));
    node.dataset.state = state;
    return node;
  }

  // A build state is a word first and a shape second: the red triangle with a mark inside is the only
  // shape, so a reader who cannot separate the hues still sees which element is missing rather than
  // building.
  function statusMarker(status, extraClass) {
    const node = el("span", extraClass ? `cr-status ${extraClass}` : "cr-status");
    node.dataset.status = status;
    // The mark itself is drawn by the stylesheet: a triangle with an exclamation for a missing element, a
    // dot for the two live states. The word beside it is the accessible name, so the shape never has to be
    // read on its own.
    const mark = el("span", "cr-status-mark");
    mark.setAttribute("aria-hidden", "true");
    node.append(mark, el("span", "cr-status-word", buildLabel(status)));
    return node;
  }

  function depsList(report) {
    if (!report.deps || !report.deps.length) return null;
    const list = el("span", "cr-deps");
    list.setAttribute("aria-hidden", "true");
    report.deps.forEach(dep => {
      const row = el("span", "cr-dep");
      row.dataset.status = dep.status;
      row.dataset.dependency = dep.id;
      row.append(el("i", "cr-dep-mark"), el("span", "cr-dep-name", dep.short || dep.label));
      list.append(row);
    });
    return list;
  }

  // The hover and focus card carries the same sentence the inspector shows, so hovering never reveals a
  // claim the panel does not make.
  function ensureTip() {
    let tip = document.getElementById("crTip");
    if (tip) return tip;
    const host = document.querySelector(".cr-page") || document.body;
    tip = el("div", "cr-tip");
    tip.id = "crTip";
    tip.hidden = true;
    tip.setAttribute("aria-hidden", "true");
    host.append(tip);
    return tip;
  }

  function showTip(anchor, view, report) {
    const tip = ensureTip();
    tip.textContent = "";
    const head = el("p", "cr-tip-head");
    head.append(el("strong", null, view.title), statusMarker(report.status, "is-tip"));
    tip.append(head);
    tip.append(el("p", "cr-tip-line", elementSentence(report)));
    if (report.deps && report.deps.length) {
      const list = el("ul", "cr-tip-deps");
      report.deps.forEach(dep => {
        const item = el("li", "cr-tip-dep");
        item.dataset.status = dep.status;
        item.append(el("span", "cr-tip-dep-name", dep.short || dep.label),
          el("span", "cr-tip-dep-state", buildLabel(dep.status)));
        list.append(item);
      });
      tip.append(list);
    }
    tip.append(el("p", "cr-tip-foot", phrase("green")));
    tip.hidden = false;
    FLOW.tipFor = view.id;
    FLOW.tipAnchor = anchor;
    positionTip(anchor);
  }

  // The card follows the card it describes. A scroll that brought the element into view therefore shows the
  // card rather than dismissing it, and the card goes away only when its element does.
  function positionTip(anchor) {
    const tip = document.getElementById("crTip");
    if (!tip || tip.hidden || !anchor) return;
    const box = anchor.getBoundingClientRect();
    if (box.bottom < 8 || box.top > window.innerHeight - 8) {
      tip.hidden = true;
      return;
    }
    const width = tip.offsetWidth;
    const height = tip.offsetHeight;
    const left = Math.min(Math.max(8, box.left), Math.max(8, window.innerWidth - width - 8));
    let top = box.bottom + 8;
    if (top + height > window.innerHeight - 8) top = Math.max(8, box.top - height - 8);
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  }

  function hideTip() {
    const tip = document.getElementById("crTip");
    if (tip) {
      tip.hidden = true;
      tip.textContent = "";
    }
    FLOW.tipFor = null;
    FLOW.tipAnchor = null;
  }

  // A card is dismissed only by its own element losing focus or pointer: a late mouseleave or blur from a
  // card the reader has already left must not close the card they are now on.
  function hideTipFor(id) {
    if (FLOW.tipFor !== id) return;
    hideTip();
  }

  // --- Asset and backtest selection -------------------------------------
  // The two dropdowns are drawn from the manifest, so an asset without a registered backtest simply has
  // no second option to choose and the tree below is empty rather than borrowed.
  function renderSelectors() {
    const assetSelect = document.getElementById("crAsset");
    const backtestSelect = document.getElementById("crBacktest");
    const note = document.getElementById("crSelectNote");
    const asset = currentAsset();
    const offered = backtestsOf(asset);
    const backtest = currentBacktest();
    const selectionSpec = (buildSpec() || {}).selection || {};
    if (assetSelect) {
      assetSelect.textContent = "";
      assets().forEach(item => {
        const option = el("option", null, item.label);
        option.value = item.id;
        assetSelect.append(option);
      });
      if (asset) assetSelect.value = asset.id;
      // An asset that came from a link or a remembered selection and is no longer registered is shown as a named
      // absence, so the reader sees which asset is missing rather than being dropped onto another one.
      else if (FLOW.asset) {
        const absent = el("option", null, selectionSpec.asset_unregistered || "The selected asset is not registered");
        absent.value = FLOW.asset;
        assetSelect.append(absent);
        assetSelect.value = FLOW.asset;
      }
    }
    if (backtestSelect) {
      backtestSelect.textContent = "";
      if (!offered.length) {
        const option = el("option", null, selectionSpec.none_registered || "No backtest registered");
        option.value = "";
        backtestSelect.append(option);
        backtestSelect.disabled = true;
        backtestSelect.value = "";
      } else {
        // A remembered backtest the manifest no longer offers is shown as a named absence rather than silently
        // replaced by the first entry: the reader sees that the selection is gone, not another model's tree.
        if (!backtest) {
          const absent = el("option", null, "The selected backtest is not registered");
          absent.value = "";
          absent.disabled = true;
          backtestSelect.append(absent);
        }
        offered.forEach(item => {
          const option = el("option", null, item.label);
          option.value = item.id;
          backtestSelect.append(option);
        });
        backtestSelect.disabled = false;
        if (backtest) backtestSelect.value = backtest.id;
        else backtestSelect.value = "";
      }
    }
    if (note) {
      const stated = !asset
        ? ""
        : offered.length
          ? phrase("one_backtest", { asset: asset.label, count: offered.length, label: offered[0].label })
          : phrase("no_backtest", { asset: asset.label });
      // A problem with the link the reader arrived on is stated beside the selection it did not change, so the
      // page never looks as though it quietly accepted another model's identity.
      note.textContent = FLOW.arrivalProblem ? `${stated ? `${stated} ` : ""}${FLOW.arrivalProblem}` : stated;
      note.dataset.state = FLOW.arrivalProblem ? "problem" : offered.length ? "registered" : "unregistered";
    }
  }

  function renderSummary() {
    const host = document.getElementById("crBuildSummary");
    if (!host) return;
    host.textContent = "";
    const rows = summaryRows();
    host.hidden = !rows.length;
    if (!rows.length) return;
    const backtest = currentBacktest();
    if (backtest) host.append(el("h2", "cr-summary-title", backtest.label));
    const list = el("div", "cr-summary-rows");
    rows.forEach(row => {
      const item = el("div", "cr-summary-row");
      item.dataset.summary = row.id;
      item.dataset.status = row.status;
      item.append(el("span", "cr-summary-label", row.label), statusMarker(row.status, "is-row"));
      item.append(el("p", "cr-summary-sentence", row.sentence));
      list.append(item);
    });
    host.append(list);
    const note = (buildSpec() || {}).summary_note;
    if (note) host.append(el("p", "cr-summary-note", note));
  }

  function renderUnregistered(host) {
    const asset = currentAsset();
    const section = el("section", "cr-band");
    section.dataset.band = "inputs";
    section.dataset.state = "unregistered";
    section.append(el("h2", "cr-band-label", phrase("unregistered_title")));
    const box = el("div", "cr-unregistered");
    box.append(el("p", "cr-empty", phrase("unregistered_body")));
    if (asset) {
      box.append(el("p", "cr-readiness-note",
        phrase("unregistered_asset", { asset: asset.label, count: backtestsOf(asset).length })));
    }
    section.append(box);
    host.append(section);
  }

  function resolution(path) {
    if (!path) return [];
    if (typeof path !== "string") return Array.isArray(path) ? path : [];
    const value = readPath(path, FLOW.sources);
    if (Array.isArray(value)) return value;
    if (typeof value === "string") return [value];
    return [];
  }

  // A list item may be a plain sentence or a small record; both are printed as the sentence they carry.
  function sentence(item) {
    if (typeof item === "string") return item;
    if (item && typeof item === "object") {
      return item.text || item.statement || item.label || item.action || item.note || null;
    }
    return null;
  }

  function nodeOrder(node) {
    return FLOW.manifest.nodes.findIndex(candidate => candidate.id === node.id) + 1;
  }

  function bandOf(node) {
    return (FLOW.manifest.bands || []).find(band => band.id === node.band) || { label: node.band };
  }

  // Presentation groups are deliberately separate from the evidence manifest.
  // No workflow, readiness rule or research result is changed by this view.
  const VIEW = [
    {id:"strategy", title:"Layer 1 strategy", band:"inputs", icon:"layers", plug:true, members:["registry","rulebook","challenger-v0","challenger-v1","fixture"], summary:"Choose the versioned strategy to test. Its rules and required inputs travel with it."},
    {id:"required", title:"Required inputs", band:"inputs", icon:"database", plug:true, members:["sources","rulebook"], summary:"The selected strategy declares the data inputs it needs. Input preparation must check each declared input for every morning in the selected period."},
    {id:"history", title:"Historical data", band:"inputs", icon:"database", members:["panel","sources"], summary:"Prepare the historical inputs for each morning, keeping source availability and missing data visible."},
    {id:"validate", title:"Validate inputs", band:"core", icon:"shield", members:["sources"], summary:"Check completeness, source identity and availability at the decision cutoff. An incomplete morning must be blocked rather than filled with guessed values."},
    {id:"blocked", title:"Blocked", band:"core", icon:"blocked", members:["sources"], summary:"Inspect what prevents a morning from passing. This branch shows validation refusals, not a running workflow."},
    {id:"call", title:"Generate call", band:"core", icon:"code", members:["controller","freshcall","challenger-v0","challenger-v1"], summary:"Run the selected Layer 1 logic to produce a directional call. Inspect the recorded executions and the fresh-call proof below."},
    {id:"matrix", title:"Market × test matrix", band:"compare", icon:"grid", members:["outcomes"], summary:"Apply all three tests to each selected market: directional accuracy, original L2L 5R and 0.5 L2L 3R. Missing history remains a blocker, never a zero result."},
    {id:"prices", title:"Outcomes data", band:"compare", icon:"chart", members:["outcomes"], summary:"Prices, historical levels and execution tape feed outcome evaluation. These future outcomes must not feed the earlier directional decision."},
    {id:"baseline", title:"Compare with baseline", band:"compare", icon:"scale", members:["reproduction","evidence"], summary:"Compare the candidate and baseline on comparable dates and tests. Replay agreement alone does not demonstrate improved predictive accuracy."},
    {id:"results", title:"Results dashboard", band:"compare", icon:"screen", members:["evidence","outcomes"], summary:"Review results, coverage and limitations together. Software verification does not mean the historical data is complete or that a predictive edge exists."}
  ];
  const CONNECTIONS = [
    ["strategy","history"],["required","history"],["history","validate"],
    ["validate","blocked","side"],["validate","call"],["call","matrix"],
    ["prices","matrix","left"],["matrix","baseline"],["baseline","results"]
  ];
  const ICONS = {
    layers:'<path d="m3 8 9-5 9 5-9 5-9-5Zm0 5 9 5 9-5M3 18l9 5 9-5"/>',
    database:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0"/>',
    shield:'<path d="m12 2 9 4v6c0 6-9 10-9 10S3 18 3 12V6l9-4Z"/><path d="m8 12 3 3 5-6"/>',
    blocked:'<circle cx="12" cy="12" r="9"/><path d="m6 18 12-12"/>',
    code:'<path d="m7 5-6 7 6 7m10-14 6 7-6 7M14 3l-4 18"/>',
    grid:'<rect x="3" y="3" width="6" height="6" rx="1"/><rect x="15" y="3" width="6" height="6" rx="1"/><rect x="3" y="15" width="6" height="6" rx="1"/><rect x="15" y="15" width="6" height="6" rx="1"/>',
    chart:'<path d="M4 20V12m6 8V4m6 16V9m6 11V1"/>',
    scale:'<path d="M12 2v19M6 22h12M3 6h18M5 6l-4 9h8L5 6Zm14 0-4 9h8l-4-9Z"/>',
    screen:'<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M12 17v5m-6 0h12"/>'
  };
  function icon(name) {
    const wrap=el("span","cr-icon");
    wrap.innerHTML=`<svg viewBox="0 0 24 26" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ICONS.grid}</svg>`;
    return wrap;
  }
  function members(view) { return view.members.map(id => FLOW.manifest.nodes.find(n=>n.id===id)).filter(Boolean); }
  function viewState(view) {
    const states=members(view).map(n=>stepState(n).state);
    return STATE_RANK.find(s=>states.includes(s)) || "unknown";
  }
  function renderNodes() {
    const host=document.getElementById("crBands");
    if(!host) return;
    host.textContent="";
    // An asset with no registered backtest draws no elements at all, so no node can carry another asset's
    // evidence.
    if(!currentBacktest()) { renderUnregistered(host); syncRequirements(); return; }
    [["inputs","Configurable inputs"],["core","Fixed core"],["compare","Test & compare"]].forEach(([id,label])=>{
      const section=el("section","cr-band"); section.dataset.band=id;
      section.append(el("h2","cr-band-label",label));
      const grid=el("div","cr-grid");
      VIEW.filter(v=>v.band===id).forEach(v=>{
        const report=elementReport(v.id);
        const button=el("button","cr-node"); button.type="button";
        button.dataset.node=v.id; button.dataset.status=report.status;
        button.dataset.kind=v.plug?"replaceable":"core";
        // The Required inputs card is a disclosure rather than a selection: it answers whether the table it
        // opens is showing, so it can be pressed again to put the table away.
        if(v.id==="required") button.setAttribute("aria-expanded","false");
        else button.setAttribute("aria-pressed","false");
        button.setAttribute("aria-describedby",`crNodeNote-${v.id}`);
        button.append(icon(v.icon));
        const text=el("span","cr-node-copy"); text.append(el("span","cr-node-title",v.title));
        if(v.id==="matrix") text.append(el("span","cr-node-subtitle","Each selected market · 3 tests"));
        text.append(statusMarker(report.status));
        const deps=depsList(report); if(deps) text.append(deps);
        // The cue names what pressing the card does, so the card is never a mystery target.
        if(v.id==="required") { const cue=el("span","cr-node-toggle"); cue.setAttribute("aria-hidden","true"); text.append(cue); }
        button.append(text);
        if(v.plug) button.append(el("span","cr-badge","Plug-in"));
        if(v.id==="matrix") {
          const tests=el("span","cr-test-chips");
          ["Direction","L2L 5R","0.5 L2L 3R"].forEach(t=>tests.append(el("span",null,t)));
          button.append(tests);
        }
        // The sentence the tooltip shows is also the node's accessible description, so hover, focus and a
        // screen reader all hear the same status and the same reason.
        const note=el("span","cr-visually-hidden",`${buildLabel(report.status)}. ${elementSentence(report)}`);
        note.id=`crNodeNote-${v.id}`;
        button.append(note);
        const show=()=>showTip(button,v,report);
        button.addEventListener("click",()=>{
          hideTip();
          // The Required inputs card opens and closes the table beneath the drawing; every other card is a
          // step, and pressing it fills the inspector.
          if(v.id==="required") toggleRequirements(); else select(v.id);
        });
        button.addEventListener("mouseenter",show);
        button.addEventListener("focus",show);
        button.addEventListener("mouseleave",()=>hideTipFor(v.id));
        button.addEventListener("blur",()=>hideTipFor(v.id));
        grid.append(button);
      });
      section.append(grid); host.append(section);
    });
    // The cue on the Required inputs card is written once the cards exist, so the panel and the card always
    // agree about whether the table is open.
    syncRequirements();
  }
  function markSelection() {
    document.querySelectorAll(".cr-node").forEach(n=>{
      // The Required inputs card holds no step, so it reports its disclosure state rather than a selection.
      if(n.dataset.node==="required") return;
      const selected=n.dataset.node===FLOW.selection;
      n.classList.toggle("is-selected",selected); n.setAttribute("aria-pressed",String(selected));
    });
  }
  // --- The inspector ----------------------------------------------------
  function block(title) {
    const box = el("section", "cr-block");
    box.append(el("h3", "cr-block-title", title));
    return box;
  }

  function readability(node) {
    const box = block("Readiness");
    const list = el("div", "cr-readiness");
    dimensions().forEach(([key, name]) => {
      const dimension = dimensionOf(node, key);
      if (!dimension) return;
      const row = el("div", "cr-readiness-row");
      row.dataset.dimension = key;
      const head = el("div", "cr-readiness-head");
      head.append(el("span", "cr-readiness-name", name), chip(readiness(dimension, FLOW.sources)));
      row.append(head);
      const note = interpolate(dimension.note, FLOW.sources);
      if (note) row.append(el("p", "cr-readiness-note", note));
      const quote = dimension.quote && interpolate(dimension.quote.path.includes("{{")
        ? dimension.quote.path
        : `{{${dimension.quote.path}}}`, FLOW.sources);
      if (quote) {
        const cited = el("blockquote", "cr-quote", `\u201c${quote}\u201d`);
        const source = (FLOW.manifest.sources || {})[dimension.quote.from];
        cited.append(el("cite", null, source ? source.label : dimension.quote.from));
        row.append(cited);
      }
      list.append(row);
    });
    box.append(list);
    return box;
  }

  function readableMetrics(node) {
    const rows = (node.metrics || [])
      .map(metric => ({ label: metric.label, value: metricValue(metric, FLOW.sources) }))
      .filter(metric => metric.value !== null && metric.value !== undefined);
    if (!rows.length) return null;
    const box = block("Figures the artefact states");
    const list = el("dl", "cr-metrics");
    rows.forEach(metric => {
      const line = el("div", "cr-metric");
      line.append(el("dt", null, metric.label), el("dd", null, metric.value));
      list.append(line);
    });
    box.append(list);
    return box;
  }

  function readableIo(node) {
    const io = node.io || {};
    if (!io.in && !io.out) return null;
    const box = block("Takes in, hands on");
    const wrap = el("div", "cr-io");
    [["in", "Reads"], ["out", "Leaves"]].forEach(([key, name]) => {
      if (!io[key] || !io[key].length) return;
      const group = el("div", "cr-io-group");
      group.append(el("span", "cr-io-name", name));
      const list = el("ul");
      io[key].forEach(item => list.append(el("li", null, interpolate(item, FLOW.sources) || item)));
      group.append(list);
      wrap.append(group);
    });
    box.append(wrap);
    return box;
  }

  function readableTests(node) {
    if (!node.tests || !node.tests.length) return null;
    const box = block("The tests behind the numbers");
    const list = el("div", "cr-tests");
    node.tests.forEach(entry => {
      const status = String(interpolate(entry.status, FLOW.sources) || "").trim();
      const row = el("div", "cr-test");
      if (status) row.dataset.status = status.toLowerCase().replace(/\s+/g, "_");
      row.append(el("span", "cr-test-dot"));
      const text = el("div", "cr-test-text");
      text.append(el("p", "cr-test-title", interpolate(entry.title, FLOW.sources) || entry.title));
      const note = interpolate(entry.note, FLOW.sources);
      if (note) text.append(el("p", "cr-test-note", note));
      row.append(text);
      list.append(row);
    });
    box.append(list);
    return box;
  }

  function readableClaims(node) {
    if (!node.claims || !node.claims.length) return null;
    const box = block(node.claims_title || "What the evidence claims, and does not");
    const list = el("div", "cr-claims");
    node.claims.forEach(entry => {
      const status = String(interpolate(entry.status, FLOW.sources) || "").trim();
      const row = el("div", "cr-claim");
      const head = el("div", "cr-claim-head");
      head.append(el("span", "cr-claim-name", interpolate(entry.label, FLOW.sources) || entry.label));
      const badge = el("span", "cr-claim-status", status.replace(/_/g, " "));
      if (status) badge.dataset.state = status.toLowerCase().replace(/\s+/g, "_");
      head.append(badge);
      row.append(head);
      const note = interpolate(entry.note, FLOW.sources);
      if (note) row.append(el("p", "cr-claim-note", note));
      list.append(row);
    });
    box.append(list);
    return box;
  }

  function readableList(node, path, title, extraClass) {
    const items = resolution(path).map(sentence).filter(Boolean);
    if (!items.length) return null;
    const box = block(title);
    const list = el("ul", extraClass ? `cr-list ${extraClass}` : "cr-list");
    items.forEach(item => list.append(el("li", null, interpolate(item, FLOW.sources) || item)));
    box.append(list);
    return box;
  }

  // A link may name a source instead of spelling a path, so the artefact's address is declared once in
  // `sources` and every link that cites it follows the same declaration.
  function linkTarget(link) {
    if (link.source) {
      const source = (FLOW.manifest.sources || {})[link.source];
      if (!source) return null;
      return {
        label: link.label || source.label,
        href: interpolate(source.url, FLOW.sources),
        kind: link.kind || "artefact"
      };
    }
    return { label: link.label, href: interpolate(link.href, FLOW.sources), kind: link.kind || "page" };
  }

  function readableLinks(node) {
    const links = (node.links || [])
      .map(linkTarget)
      .filter(link => link && link.href);
    if (!links.length) return null;
    const box = block("Where it is written down");
    const list = el("div", "cr-links");
    links.forEach(link => {
      const anchor = el("a", "cr-link", link.label);
      anchor.href = link.href;
      anchor.dataset.kind = link.kind;
      if (link.kind !== "page") {
        anchor.target = "_blank";
        anchor.rel = "noreferrer noopener";
      }
      list.append(anchor);
    });
    box.append(list);
    return box;
  }

  function renderInspector(node) {
    const kicker = document.getElementById("crInspectorKicker");
    const title = document.getElementById("crInspectorTitle");
    const role = document.getElementById("crInspectorRole");
    const body = document.getElementById("crInspectorBody");
    if (!kicker || !title || !role || !body) return;
    body.textContent = "";
    if (!node) {
      kicker.textContent = "Step detail";
      title.textContent = "Choose a step";
      role.textContent = "Every state on this page is read from a published artefact when the page opens.";
      body.append(el("p", "cr-empty", "Select a step in the flow to see what it reads, how it is judged, and what the artefacts state about it."));
      return;
    }
    const state = stepState(node);
    kicker.textContent = `Step ${String(nodeOrder(node)).padStart(2, "0")} \u00b7 ${bandOf(node).label} \u00b7 ${legendLabel(state.state)}`;
    title.textContent = node.title;
    role.textContent = node.role || "";
    const summary = interpolate(node.summary, FLOW.sources);
    if (summary) body.append(el("p", "cr-insp-summary", summary));
    [
      readability(node),
      readableMetrics(node),
      readableIo(node),
      readableTests(node),
      readableClaims(node),
      readableList(node, node.limitations, "What this does not establish", "is-limit"),
      readableList(node, node.open, "What would change it", "is-open"),
      readableLinks(node)
    ].forEach(section => { if (section) body.append(section); });
  }

  function openSheet() {
    const inspector = document.getElementById("crInspector");
    const backdrop = document.getElementById("crBackdrop");
    if (inspector) inspector.classList.add("is-open");
    if (backdrop) backdrop.classList.add("is-open");
  }

  function closeSheet(returnFocus) {
    const inspector = document.getElementById("crInspector");
    const backdrop = document.getElementById("crBackdrop");
    if (inspector) inspector.classList.remove("is-open");
    if (backdrop) backdrop.classList.remove("is-open");
    if (returnFocus && FLOW.selection) {
      const node = document.querySelector(`.cr-node[data-node="${FLOW.selection}"]`);
      if (node) node.focus();
    }
  }

  // The dependency rows are the answer to "precisely what is missing": each one names the artefact, the
  // field that was read, the value it held and the stamp that artefact carries.
  function buildDependencies(report) {
    const box = block("Dependencies, and where each is read from");
    if (!report.deps || !report.deps.length) {
      box.append(el("p", "cr-empty", phrase("no_dependencies")));
      return box;
    }
    const list = el("div", "cr-dep-rows");
    report.deps.forEach(dep => {
      const row = el("div", "cr-dep-row");
      row.dataset.status = dep.status;
      row.dataset.dependency = dep.id;
      const head = el("div", "cr-dep-head");
      head.append(el("span", "cr-dep-label", dep.label), statusMarker(dep.status, "is-row"));
      row.append(head);
      row.append(el("p", "cr-dep-sentence", dep.sentence));
      const parts = [];
      if (dep.evidence.label) parts.push(dep.evidence.label);
      if (dep.evidence.path) parts.push(dep.evidence.path);
      const value = formatValue(dep.evidence.value);
      if (value !== null) parts.push(`= ${value}`);
      const stamp = formatValue(dep.evidence.stamp, "datetime");
      if (stamp) parts.push(`stamped ${stamp}`);
      if (dep.evidence.unreadable) parts.push("unavailable - the page could not read it");
      row.append(el("p", "cr-dep-evidence", parts.join(" \u00b7 ")));
      list.append(row);
    });
    box.append(list);
    return box;
  }

  // The component requirements panel is one shared component drawn in two places: at the foot of the inspector for
  // the step that was opened, and under the required-inputs table for the Required inputs card, which opens that
  // table rather than a step's detail. It reads the same dependency reports the card above it reads, so a row here
  // and a row there cannot disagree; opening it, expanding it or copying its brief starts no collection, queues no
  // run and computes no score.
  function mountRequirements(host, id, view, report) {
    if (!host || !view) return null;
    const panel = el("div", "cr-requirements");
    panel.id = id;
    host.append(panel);
    const api = window.ComponentRequirements;
    if (!api) {
      panel.append(el("p", "cr-empty", "The component requirements script did not load, so no requirement row is drawn rather than a guessed one."));
      return null;
    }
    const asset = currentAsset();
    const backtest = currentBacktest();
    // A card with no registered backtest still opens the panel: it asks for a selection rather than standing
    // empty, and it draws no row for a model nobody selected. The panel decides which of the two refusals it is.
    return api.mount(panel, {
      element: {
        id: view.id,
        title: view.title,
        kind: view.plug ? "Replaceable module" : "Engine step",
        statusLabel: buildLabel(report.status)
      },
      asset: asset ? asset.id : null,
      backtest: backtest || null,
      deps: report.deps || [],
      // The register names the page that owns the full requirement list; this page hands that page the same
      // selection the panel is answering for, so the link is not the one place identity is lost.
      link: { href: contextHref(((progressSpec() || {}).link || {}).href) }
    });
  }

  function select(id) {
    hideTip();
    // Choosing a step asks the inspector a different question, so the required-inputs table is put away rather
    // than left standing beneath an inspector that now answers something else.
    if (FLOW.requirements) setRequirements(false);
    const view=VIEW.find(v=>v.id===id);
    FLOW.selection=view?view.id:null; markSelection();
    if(!view) { renderInspector(null); return; }
    const title=document.getElementById("crInspectorTitle");
    const role=document.getElementById("crInspectorRole");
    const body=document.getElementById("crInspectorBody");
    if(!currentBacktest()) {
      document.getElementById("crInspectorKicker").textContent="No backtest registered";
      title.textContent=phrase("unregistered_title"); role.textContent=""; body.textContent="";
      body.append(el("p","cr-empty",phrase("unregistered_body")));
      // The same panel is mounted here as on any other card, so the reader is told "Select a backtest." and who
      // answers for it rather than being left with an empty box where requirements would be.
      mountRequirements(body, "crStepRequirements", view, elementReport(view.id));
      document.getElementById("crAnnounce").textContent=phrase("unregistered_title");
      openSheet(); drawWires(); return;
    }
    const report=elementReport(view.id);
    document.getElementById("crInspectorKicker").textContent=
      (view.plug?"Replaceable module":"Engine step") + " \u00b7 " + buildLabel(report.status);
    title.textContent=view.title; role.textContent=view.summary; body.textContent="";
    const summary=block("Current status");
    summary.append(statusMarker(report.status));
    summary.append(el("p", "cr-status-line", elementSentence(report)));
    summary.append(el("p", "cr-readiness-note", phrase("green")));
    body.append(summary);
    // The Historical data inspector is where a reader asks "what do we actually need, and where is it". The panel
    // that answers it for its own test lives on backtesting.html, so the link is made here rather than left to the
    // rail, and it carries this backtest's selection for the same comparison the card's foot asks for.
    if (view.id === "history") {
      const spec = progressSpec() || {};
      const link = spec.link || { label: "Open the Historical data panel", href: "backtesting.html#datasources" };
      const panelBlock = block(spec.link_block || "Required data and progress");
      const anchor = el("a", "cr-link cr-link-primary", link.label);
      anchor.href = contextHref(link.href);
      anchor.dataset.kind = "page";
      anchor.dataset.target = "historical-data-panel";
      panelBlock.append(anchor);
      const note = fill(spec.link_note, { model: registeredContext().model });
      if (note) panelBlock.append(el("p", "cr-readiness-note", note));
      body.append(panelBlock);
    }
    body.append(buildDependencies(report));
    const links=block("Connected workflows"); const seen=new Set();
    members(view).forEach(n=>(n.links||[]).map(linkTarget).filter(Boolean).forEach(l=>{
      if(!l.href || !l.href.includes("app.n8n.cloud/workflow/") || seen.has(l.href)) return;
      seen.add(l.href); const a=el("a","cr-link",n.title + " in n8n"); a.href=l.href; a.target="_blank"; a.rel="noopener noreferrer"; links.append(a);
    }));
    if(seen.size) body.append(links);
    else { links.append(el("p","cr-readiness-note","This stage has no separate n8n workflow linked in the current evidence.")); body.append(links); }
    const progress=block("Build progress & next actions");
    members(view).forEach(n=>{
      const detail=el("details","cr-component"); detail.append(el("summary",null,n.title));
      const summary=interpolate(n.summary,FLOW.sources); if(summary) detail.append(el("p","cr-insp-summary",summary));
      [readability(n),readableList(n,n.open,"Needed next","is-open"),readableList(n,n.limitations,"Limitations","is-limit"),readableMetrics(n),readableIo(n),readableTests(n),readableClaims(n),readableLinks(n)].forEach(part=>{if(part) detail.append(part);});
      progress.append(detail);
    }); body.append(progress);
    const sources=el("details","cr-component"); sources.append(el("summary",null,"Evidence sources and timestamps"));
    const sourceHost=document.getElementById("crSources"); if(sourceHost) { const copy=sourceHost.cloneNode(true); copy.removeAttribute("id"); copy.hidden=false; sources.append(copy); } body.append(sources);
    // The same panel that answers "what does this component require" for the Required inputs card answers it here
    // too, so a reader who opened this step does not have to go back to the table to ask.
    mountRequirements(body, "crStepRequirements", view, report);
    document.getElementById("crAnnounce").textContent=view.title+", "+buildLabel(report.status);
    openSheet(); drawWires();
  }
  function drawWires() {
    const svg=document.getElementById("crWires"), scaler=document.getElementById("crScaler");
    if(!svg || !scaler || !FLOW.manifest) return;
    // An asset with no registered backtest draws no nodes, so the wires are cleared rather than measured
    // against cards that are not there.
    if(!scaler.querySelector(".cr-node")){ svg.innerHTML=""; return; }
    const box=scaler.getBoundingClientRect(), z=FLOW.zoom||1;
    const w=scaler.offsetWidth,h=scaler.offsetHeight;
    svg.setAttribute("viewBox",`0 0 ${w} ${h}`); svg.setAttribute("width",w); svg.setAttribute("height",h);
    svg.innerHTML='<defs><marker id="crArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M2 1L8 5L2 9" fill="none" stroke="#50eff4" stroke-width="1.5"/></marker></defs>';
    function point(id,side) {
      const node=scaler.querySelector(`[data-node="${id}"]`);
      if(!node) return null;
      const r=node.getBoundingClientRect();
      return {x:((side==="left"?r.left:side==="right"?r.right:r.left+r.width/2)-box.left)/z,y:((side==="top"?r.top:side==="bottom"?r.bottom:r.top+r.height/2)-box.top)/z};
    }
    CONNECTIONS.forEach(([from,to,type])=>{
      const a=point(from,type==="side"?"right":type==="left"?"left":"bottom");
      const b=point(to,type==="side"?"left":type==="left"?"right":"top");
      if(!a||!b) return;
      const middle=(a.y+b.y)/2;
      const d=type?`M${a.x},${a.y} L${b.x},${b.y}`:`M${a.x},${a.y} C${a.x},${middle} ${b.x},${middle} ${b.x},${b.y}`;
      ["cr-wire","cr-wire-flow"].forEach(cls=>{const path=document.createElementNS("http://www.w3.org/2000/svg","path");path.setAttribute("d",d);path.setAttribute("class",cls);if(cls==="cr-wire")path.setAttribute("marker-end","url(#crArrow)");svg.append(path);});
    });
  }

  // --- Zoom -------------------------------------------------------------
  function applyZoom() {
    const stage = document.getElementById("crStage");
    const fit = document.getElementById("crFit");
    const scaler = document.getElementById("crScaler");
    if (!stage || !fit || !scaler) return;
    const base = Math.max(240, stage.clientWidth - 8);
    scaler.style.width = `${base}px`;
    const height = scaler.offsetHeight;
    fit.style.width = `${Math.round(base * FLOW.zoom)}px`;
    fit.style.height = `${Math.round(height * FLOW.zoom)}px`;
    scaler.style.transform = `scale(${FLOW.zoom})`;
    const readout = document.getElementById("crZoomValue");
    if (readout) readout.textContent = `${Math.round(FLOW.zoom * 100)}%`;
    drawWires();
  }

  function setZoom(value) {
    FLOW.zoom = Math.min(1.4, Math.max(0.6, Math.round(value * 100) / 100));
    applyZoom();
  }

  // --- Legend and status ------------------------------------------------
  function renderLegend() {
    const host = document.getElementById("crLegend");
    if (!host) return;
    host.textContent = "";
    host.append(el("h2", "cr-legend-title", "Six states, each read from the artefacts"));
    (FLOW.manifest.legend || []).forEach(entry => {
      const item = el("div", "cr-legend-item");
      item.append(chip(entry.state), el("span", "cr-legend-meaning", entry.meaning));
      host.append(item);
    });
  }

  // The dimension key names each axis a badge is read on, so a pip's three letters are never the only word
  // for one. The manifest owns the names; this only lays them out.
  function renderDimensionKey() {
    const host = document.getElementById("crDimensions");
    if (!host) return;
    host.textContent = "";
    host.append(el("h2", "cr-dimensions-title", "Readiness dimensions, each read separately"));
    const list = el("div", "cr-dimensions-list");
    dimensions().forEach(([key, name, short]) => {
      const declared = (FLOW.manifest.dimensions || []).find(item => item.key === key);
      const item = el("div", "cr-dimension");
      item.dataset.dimension = key;
      item.append(el("span", "cr-dimension-short", short), el("span", "cr-dimension-name", name));
      if (declared && declared.summary) item.append(el("span", "cr-dimension-summary", declared.summary));
      list.append(item);
    });
    host.append(list);
  }

  function updateStatus() {
    const hint = document.getElementById("crHint");
    const total = Object.keys((FLOW.manifest && FLOW.manifest.sources) || {}).length;
    // The read time is when this page last fetched the published evidence, not when the evidence was
    // built: the two are printed separately so neither can stand for the other.
    const readAt = FLOW.readAt ? new Date(FLOW.readAt) : null;
    const time = readAt && !Number.isNaN(readAt.getTime()) ? readAt.toISOString().slice(11, 19) : null;
    if (hint) {
      hint.textContent = `${FLOW.loaded} of ${total} evidence sources read` +
        (FLOW.failed.length ? ` \u00b7 ${FLOW.failed.length} unavailable` : "") +
        ` \u00b7 ${time ? phrase("read", { time }) : phrase("not_read")}`;
    }
    const foot = document.getElementById("crInspectorFoot");
    if (foot) {
      const built = formatValue(readPath("evidence.generated_at", FLOW.sources), "datetime");
      const backtest = currentBacktest();
      const scope = backtest ? ` \u00b7 ${backtest.label}` : "";
      foot.textContent = built
        ? `Evidence built ${built} \u00b7 ${FLOW.loaded} of ${total} artefacts read${scope}`
        : `${FLOW.loaded} of ${total} artefacts read${scope}`;
    }
  }

  // --- Sources and their own stamps -------------------------------------
  // The page never types a verification date: each source declares which field of its own artefact
  // carries the time it was built, and this panel prints that field or says there is none. A source
  // that failed to load is named as unavailable rather than quietly left off the page.
  function renderSources() {
    const host = document.getElementById("crSources");
    if (!host) return;
    host.textContent = "";
    host.append(el("h2", "cr-sources-title", "Sources, each stamped by its own artefact"));
    const list = el("ul", "cr-sources-list");
    for (const [key, source] of Object.entries(FLOW.manifest.sources || {})) {
      const item = el("li", "cr-source");
      item.dataset.source = key;
      const anchor = el("a", "cr-source-link", source.label);
      anchor.href = source.url;
      anchor.dataset.kind = "artefact";
      anchor.target = "_blank";
      anchor.rel = "noreferrer noopener";
      item.append(anchor);
      if (FLOW.failed.includes(key)) {
        item.dataset.state = "unavailable";
        item.append(el("span", "cr-source-stamp", "unavailable - the page could not read it"));
      } else {
        const stamp = source.verified_at
          ? formatValue(readWithin(FLOW.sources[key], source.verified_at), "datetime")
          : null;
        item.dataset.state = stamp ? "read" : "unstamped";
        item.append(el("span", "cr-source-stamp", stamp ? `Source timestamp: ${stamp}` : "read - no timestamp published"));
      }
      list.append(item);
    }
    host.append(list);
  }

  // --- Wiring the controls ----------------------------------------------
  function wireControls() {
    const zoomIn = document.getElementById("crZoomIn");
    const zoomOut = document.getElementById("crZoomOut");
    const zoomFit = document.getElementById("crZoomFit");
    const motion = document.getElementById("crMotion");
    const close = document.getElementById("crInspectorClose");
    const backdrop = document.getElementById("crBackdrop");
    const stage = document.getElementById("crStage");
    const assetSelect = document.getElementById("crAsset");
    const backtestSelect = document.getElementById("crBacktest");
    const refresh = document.getElementById("crRefresh");

    // The two dropdowns are the only way the tree is reached, so changing either redraws every element,
    // the summary and the inspector together.
    if (assetSelect) assetSelect.addEventListener("change", () => setAsset(assetSelect.value));
    if (backtestSelect) backtestSelect.addEventListener("change", () => setBacktest(backtestSelect.value));
    if (refresh) refresh.addEventListener("click", () => refreshEvidence());
    // A hover card follows the element it describes when the page moves, and closes when that element
    // leaves the viewport.
    window.addEventListener("scroll", () => positionTip(FLOW.tipAnchor), true);
    window.addEventListener("resize", () => positionTip(FLOW.tipAnchor));

    if (zoomIn) zoomIn.addEventListener("click", () => setZoom(FLOW.zoom + 0.1));
    if (zoomOut) zoomOut.addEventListener("click", () => setZoom(FLOW.zoom - 0.1));
    if (zoomFit) {
      zoomFit.addEventListener("click", () => {
        setZoom(1);
        if (stage) stage.scrollTo({ top: 0, left: 0, behavior: "auto" });
      });
    }
    if (motion) {
      const page = document.querySelector(".cr-page");
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
      const sync = () => motion.setAttribute("aria-pressed", page && page.classList.contains("cr-motion-off") ? "false" : "true");
      if (reduce.matches && page) page.classList.add("cr-motion-off");
      sync();
      motion.addEventListener("click", () => {
        if (!page) return;
        page.classList.toggle("cr-motion-off");
        sync();
      });
    }
    if (close) close.addEventListener("click", () => closeSheet(true));
    if (backdrop) backdrop.addEventListener("click", () => closeSheet(true));

    // The table's own header button closes it. The listener sits on the page because the panel is redrawn with
    // every read, so a listener bound to that button would be lost on the next render.
    const flowPage = document.querySelector(".cr-page") || document;
    flowPage.addEventListener("click", event => {
      const button = event.target && event.target.closest ? event.target.closest("[data-requirements-close]") : null;
      if (!button) return;
      event.preventDefault();
      setRequirements(false, true);
    });

    document.addEventListener("keydown", event => {
      if (event.key !== "Escape") return;
      hideTip();
      const inspector = document.getElementById("crInspector");
      // Whether the panel is a sheet over the flow is the stylesheet's decision, not a second breakpoint here:
      // the sheet is the fixed one, and Escape puts it away first, leaving the step chosen behind it.
      const isSheet = inspector && getComputedStyle(inspector).position === "fixed";
      if (isSheet && inspector.classList.contains("is-open")) {
        closeSheet(true);
        event.preventDefault();
        return;
      }
      // The required-inputs table is a panel in the page rather than a sheet, so it goes away first and the
      // reader is returned to the card that opened it.
      if (FLOW.requirements) {
        setRequirements(false, true);
        event.preventDefault();
        return;
      }
      // At the wider layout the panel stands in the page rather than over it, so Escape is the reader's way
      // back to the empty panel: the step goes unchosen and the lines it dimmed come back.
      if (!FLOW.selection) return;
      const chosen = document.querySelector(`.cr-node[data-node="${FLOW.selection}"]`);
      select(null);
      if (chosen) chosen.focus();
      event.preventDefault();
    });

    const bands = document.getElementById("crBands");
    if (bands) {
      bands.addEventListener("keydown", event => {
        if (!["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft", "Home", "End"].includes(event.key)) return;
        const nodes = Array.from(bands.querySelectorAll(".cr-node"));
        if (!nodes.length) return;
        const current = nodes.indexOf(document.activeElement);
        let next = current;
        if (event.key === "Home") next = 0;
        else if (event.key === "End") next = nodes.length - 1;
        else if (event.key === "ArrowDown" || event.key === "ArrowRight") next = Math.min(nodes.length - 1, current + 1);
        else next = Math.max(0, current - 1);
        if (next !== current) {
          nodes[next].focus();
          event.preventDefault();
        }
      });
    }

    if (stage && "ResizeObserver" in window) {
      let frame = 0;
      new ResizeObserver(() => {
        if (frame) cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => { frame = 0; applyZoom(); });
      }).observe(stage);
    } else {
      window.addEventListener("resize", () => applyZoom());
    }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => applyZoom());
  }

  // --- Selection, refresh and loading -----------------------------------
  // One redraw path, so the tree, the summary, the inspector and the status line can never disagree about
  // which asset and backtest are chosen.
  function renderTree() {
    // A different asset, a different backtest id or a fresh read retires the table: it belongs to the evidence
    // that has just been replaced, so it closes rather than showing the numbers of the previous choice.
    FLOW.requirements = false;
    renderSelectors();
    renderSummary();
    renderProgress();
    renderNodes();
    renderInspector(null);
    applyZoom();
    drawWires();
    updateStatus();
    markSelection();
  }

  function setAsset(id) {
    FLOW.asset = id;
    FLOW.backtest = null;
    FLOW.selection = null;
    // Choosing is the reader's answer to whatever link they arrived on, so the problem it stated goes with the
    // selection it described rather than standing over the new one.
    FLOW.arrival = false;
    FLOW.arrivalProblem = "";
    // The tree's own default for the chosen asset is what the reader is now looking at, so it is remembered by
    // name rather than as "whatever happens to be first" on the next load.
    const chosen = backtestsOf(currentAsset())[0] || null;
    FLOW.backtest = chosen ? chosen.id : null;
    rememberSelection();
    writeSelectionUrl();
    renderTree();
    const announce = document.getElementById("crAnnounce");
    const asset = currentAsset();
    if (announce && asset) {
      announce.textContent = backtestsOf(asset).length
        ? `${asset.label} selected. ${phrase("one_backtest", { asset: asset.label, count: backtestsOf(asset).length, label: backtestsOf(asset)[0].label })}`
        : `${asset.label} selected. ${phrase("no_backtest", { asset: asset.label })}`;
    }
  }

  function setBacktest(id) {
    FLOW.backtest = id;
    FLOW.selection = null;
    // A backtest chosen here replaces the one a link named; the arrival's problem goes with it.
    FLOW.arrival = false;
    FLOW.arrivalProblem = "";
    rememberSelection();
    writeSelectionUrl();
    renderTree();
    const backtest = currentBacktest();
    const announce = document.getElementById("crAnnounce");
    if (announce && backtest) announce.textContent = `${backtest.label} selected.`;
  }

  async function loadSources() {
    const entries = Object.entries((FLOW.manifest && FLOW.manifest.sources) || {});
    FLOW.sources = {};
    FLOW.failed = [];
    FLOW.loaded = 0;
    await Promise.all(entries.map(async ([key, source]) => {
      try {
        FLOW.sources[key] = await fetchJson(source.url);
        FLOW.loaded += 1;
      } catch (error) {
        FLOW.sources[key] = null;
        FLOW.failed.push(key);
      }
    }));
    FLOW.readAt = Date.now();
  }

  // The gatherer's status is the one artefact this lane does not publish. Its absence is the documented
  // default and reads missing; a file that exists but will not parse is reported as unreadable, never as
  // absence and never as progress.
  async function loadGatherer() {
    const spec = (buildSpec() || {}).gatherer;
    FLOW.gatherer = null;
    FLOW.gathererError = null;
    delete FLOW.sources.gatherer;
    if (!spec || !spec.url) return;
    let doc;
    try {
      doc = await fetchJson(spec.url);
    } catch (error) {
      const message = String(error && error.message ? error.message : error);
      // A 4xx is the documented "not published yet" answer; anything else means a file is there and this
      // page could not read it.
      if (!/HTTP 4\d\d/.test(message)) FLOW.gathererError = "unreadable";
      return;
    }
    // A status written to a different contract is not read at all: the page never guesses what a foreign
    // schema means, and both dependencies stay missing.
    if (spec.schema_version && doc && doc.schema_version !== spec.schema_version) {
      FLOW.gathererError = "unsupported";
      return;
    }
    FLOW.gatherer = doc;
    FLOW.sources.gatherer = doc;
  }

  async function refreshEvidence() {
    const button = document.getElementById("crRefresh");
    if (button) button.disabled = true;
    await loadSources();
    await loadGatherer();
    renderTree();
    if (button) button.disabled = false;
    const announce = document.getElementById("crAnnounce");
    if (announce) {
      announce.textContent = `${FLOW.loaded} evidence sources re-read` +
        (FLOW.failed.length ? `, ${FLOW.failed.length} unavailable` : "") + ".";
    }
  }

  function showFailure(message) {
    const bands = document.getElementById("crBands");
    const body = document.getElementById("crInspectorBody");
    const hint = document.getElementById("crHint");
    if (bands) {
      bands.textContent = "";
      const band = el("section", "cr-band");
      band.append(el("p", "cr-empty", message));
      bands.append(band);
    }
    if (body) {
      body.textContent = "";
      body.append(el("p", "cr-empty", message));
    }
    if (hint) hint.textContent = "No state is shown";
    const summary = document.getElementById("crBuildSummary");
    if (summary) {
      summary.textContent = "";
      summary.hidden = true;
    }
    const note = document.getElementById("crSelectNote");
    if (note) note.textContent = "";
  }

  function renderHead() {
    const page = FLOW.manifest.page || {};
    const set = (selector, text) => {
      const node = document.querySelector(selector);
      if (node && text) node.textContent = text;
    };
    set(".cr-eyebrow", page.eyebrow);
    set(".cr-title", page.title);
    set(".cr-intro", page.intro);
    set(".cr-note-text", page.note);
    if (page.title) document.title = `${page.title} \u2014 Backtest Engine v2`;
  }

  // --- Boot -------------------------------------------------------------
  async function boot() {
    try {
      FLOW.manifest = await fetchJson(MANIFEST_URL);
    } catch (error) {
      showFailure(
        "This page could not read its own view manifest, so it shows no state rather than a guessed one. " +
        "Reload once the file backtester/assets/backtest-engine-v2.manifest.json is served."
      );
      return;
    }
    // Page heading follows the approved visual reference, not the technical manifest intro.

    // The first asset is the default only because the manifest lists it first; nothing here chooses an
    // asset on the reader's behalf afterwards.
    // A link that names a selection is read first, then a remembered one, and only then a default: a reload
    // keeps the backtest the reader chose, a followed link wins over it, and an id the manifest no longer
    // offers resolves to nothing rather than to another model.
    const arrival = applyArrival();
    if (arrival) {
      // Only the values the link does not name fall back to the remembered selection, so a link that carries
      // half a selection still lands on the backtest this tab was reading.
      if (!FLOW.asset || !FLOW.backtest) {
        const saved = savedSelection();
        if (!FLOW.asset && saved && assets().some(item => item.id === saved.asset)) FLOW.asset = saved.asset;
        if (!FLOW.backtest && saved) FLOW.backtest = saved.backtest || null;
      }
      if (!FLOW.asset) FLOW.asset = (assets()[0] || {}).id || null;
      if (!FLOW.backtest) {
        const chosen = backtestsOf(currentAsset())[0] || null;
        FLOW.backtest = chosen ? chosen.id : null;
      }
      rememberSelection();
    } else if (!restoreSelection()) {
      const first = assets()[0];
      FLOW.asset = FLOW.asset || (first ? first.id : null);
      const chosen = backtestsOf(currentAsset())[0] || null;
      FLOW.backtest = FLOW.backtest || (chosen ? chosen.id : null);
      rememberSelection();
    }
    await loadSources();
    await loadGatherer();
    // The arrival is judged against the identity this page has now read. A selection that arrived and agrees is
    // written into the address, so a reload or a copied link reopens it; one that did not agree is left exactly
    // as it arrived, so the address and the note on the page never disagree.
    FLOW.arrivalProblem = arrivalProblem();
    if (!FLOW.arrivalProblem) writeSelectionUrl();
    renderSelectors();
    renderSummary();
    renderProgress();
    renderNodes();
    renderSources();
    renderInspector(null);
    wireControls();
    applyZoom();
    drawWires();
    updateStatus();
    if (window.innerWidth > 1000 && currentBacktest()) select("history");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
