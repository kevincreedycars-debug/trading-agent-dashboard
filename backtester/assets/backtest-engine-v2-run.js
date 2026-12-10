// The engine, driven from the control room (research only).
//
// This file is the page's half of `scripts/serve_engine_control_room.js`. Every control below calls one endpoint,
// and every endpoint calls the same function the command line calls, so what the page shows is what the engine
// returned: the run id it computed, the mornings it completed, the record it saved, the identity the reopen
// recomputed and the reconciliation the analysis performed.
//
// Two states are kept apart on purpose:
//   - `detached` - this page is being read as a static copy (GitHub Pages, a downloaded file). There is no engine
//     behind it, so the controls are disabled and the panel says so. It never pretends to have run anything.
//   - everything else - the panel is attached to a live preview server and reports the engine's own answers,
//     including its refusals, verbatim.
(function attachEngineRunner() {
  const API = "/api/engine";
  // The published route is not an API: it is three committed JSON documents per run plus the index under
  // `data/usd-layer1-backtester/engine-runs/`, written by scripts/publish_engine_run.js inside a dispatch of
  // .github/workflows/engine-run.yml. A static page can read them, so this half works whether or not the engine
  // server is attached - and it states nothing the files do not say.
  const PUBLISHED_INDEX = "data/usd-layer1-backtester/engine-runs/index.json";
  const PUBLISHED_ROOT = "data/usd-layer1-backtester/engine-runs/";

  const nodes = {};
  const ids = [
    "crRunPanel",
    "crRunStatus",
    "crRunAsset",
    "crRunDataset",
    "crRunTests",
    "crRunValidation",
    "crRunArming",
    "crRunArmingNote",
    "crRunCancelAfter",
    "crRunStart",
    "crRunCancel",
    "crRunSave",
    "crRunOpen",
    "crRunAnalyse",
    "crRunProgress",
    "crRunRunId",
    "crRunLog",
    "crRunResult",
    "crPublishedStatus",
    "crPublishedList"
  ];
  for (const id of ids) nodes[id] = document.getElementById(id);
  if (!nodes.crRunPanel) return;

  const state = {
    registry: null,
    assetKey: null,
    session: null,
    view: null,
    timer: null,
    attached: false
  };

  function setPanelState(name) {
    nodes.crRunPanel.setAttribute("data-run-state", name);
  }

  function status(text, tone) {
    if (!nodes.crRunStatus) return;
    nodes.crRunStatus.textContent = text;
    nodes.crRunStatus.setAttribute("data-tone", tone || "info");
  }

  function field(name, value) {
    const dd = document.createElement("dd");
    dd.setAttribute("data-field", name);
    dd.textContent = value === null || value === undefined ? "\u2014" : String(value);
    return dd;
  }

  function row(label, name, value) {
    const dt = document.createElement("dt");
    dt.textContent = label;
    return [dt, field(name, value)];
  }

  function clearResult() {
    if (nodes.crRunResult) nodes.crRunResult.textContent = "";
  }

  function renderResult(entries) {
    if (!nodes.crRunResult) return;
    nodes.crRunResult.textContent = "";
    const list = document.createElement("dl");
    list.className = "cr-run-facts";
    for (const entry of entries) list.append(...row(entry[0], entry[1], entry[2]));
    nodes.crRunResult.append(list);
  }

  function renderRefusal(body) {
    const problems = Array.isArray(body.problems) && body.problems.length ? body.problems : [body.error || "refused"];
    clearResult();
    const list = document.createElement("dl");
    list.className = "cr-run-facts";
    list.append(...row("Refusal", "refusal_code", body.code || "error"));
    list.append(...row("Stage", "refusal_stage", body.stage || null));
    list.append(...row("Reason", "refusal_reason", problems[0]));
    nodes.crRunResult.append(list);
    status(`${body.code || "refused"}: ${problems[0]}`, "warn");
  }

  function disable(action, disabled) {
    const node = nodes[action];
    if (node) node.disabled = disabled;
  }

  function busy(running) {
    disable("crRunStart", running);
    disable("crRunCancel", !running);
    for (const action of ["crRunSave", "crRunOpen", "crRunAnalyse"]) disable(action, running || !state.session);
  }

  function asset() {
    if (!state.registry) return null;
    return state.registry.registry.assets.find((entry) => entry.key === state.assetKey) || null;
  }

  function fillAssets() {
    const select = nodes.crRunAsset;
    if (!select) return;
    select.textContent = "";
    for (const entry of state.registry.registry.assets) {
      const option = document.createElement("option");
      option.value = entry.key;
      option.textContent = `${entry.asset} \u00b7 ${entry.label}`;
      select.append(option);
    }
    const preferred = state.registry.registry.assets.find((entry) => entry.datasets.length > 1);
    state.assetKey = (preferred || state.registry.registry.assets[0]).key;
    select.value = state.assetKey;
    fillDatasets();
  }

  function fillDatasets() {
    const entry = asset();
    if (!entry || !nodes.crRunDataset) return;
    nodes.crRunDataset.textContent = "";
    for (const dataset of entry.datasets) {
      const option = document.createElement("option");
      option.value = dataset.key;
      option.textContent = dataset.label ? `${dataset.key} \u2014 ${dataset.label}` : dataset.key;
      nodes.crRunDataset.append(option);
    }
    nodes.crRunDataset.value = entry.default_dataset;
    fillTests();
    fillArming();
  }

  /** The arming scopes the attached registry says a run on this asset can name, and the modules a scope reaches. */
  function armingScope() {
    const entry = asset();
    const arming = (entry && entry.arming) || { scopes: [], tests: [] };
    return { scopes: (arming.scopes || []).slice(), tests: (arming.tests || []).slice() };
  }

  /**
   * The scope select. It is built from the registry's own answer, not from a list typed into this file, and it is
   * disabled for an asset that declares no documented L2L module - where a scope would change nothing.
   */
  function fillArming() {
    const select = nodes.crRunArming;
    const entry = asset();
    if (!select || !entry) return;
    const scope = armingScope();
    select.textContent = "";
    const declared = document.createElement("option");
    declared.value = "";
    declared.textContent = "dataset declaration";
    select.append(declared);
    for (const name of scope.scopes) {
      const option = document.createElement("option");
      option.value = name;
      option.textContent = name;
      select.append(option);
    }
    select.value = "";
    select.disabled = scope.scopes.length === 0;
    if (nodes.crRunArmingNote) {
      nodes.crRunArmingNote.textContent = scope.scopes.length === 0
        ? `${entry.key} declares no documented L2L module, so this run sends no arming argument: there is no setup ` +
          "arming for it to scope."
        : `${scope.tests.join(", ")} arm setups under the documented rule. "dataset declaration" runs the fixture's ` +
          "own scope; naming one binds it into the run's identity and leaves the fixture untouched. The engine refuses " +
          "a named scope on a selection that runs no documented rule.";
    }
  }

  /** The scope this request names, or null when it runs the dataset's declaration. */
  function requestedArming() {
    const select = nodes.crRunArming;
    if (!select || select.disabled || !select.value) return null;
    const scope = armingScope();
    return scope.scopes.includes(select.value) ? select.value : null;
  }

  function fillTests() {
    const entry = asset();
    if (!entry || !nodes.crRunTests) return;
    nodes.crRunTests.textContent = "";
    for (const id of entry.tests) {
      const label = document.createElement("label");
      label.className = "cr-run-test";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.value = id;
      input.name = "crRunTest";
      input.checked = entry.default_tests.includes(id);
      label.append(input, document.createTextNode(` ${id}`));
      nodes.crRunTests.append(label);
    }
    const note = document.createElement("p");
    note.className = "cr-run-note";
    note.textContent = entry.default_tests.length === entry.tests.length
      ? "The asset's default selection is all of its declared modules."
      : `Declared but not defaulted: ${entry.tests.filter((id) => !entry.default_tests.includes(id)).join(", ") || "none"}.`;
    nodes.crRunTests.append(note);
  }

  function selectedTests() {
    if (!nodes.crRunTests) return [];
    return Array.from(nodes.crRunTests.querySelectorAll("input[name=crRunTest]"))
      .filter((input) => input.checked)
      .map((input) => input.value);
  }

  async function request(method, path, body) {
    const response = await fetch(API + path, {
      method,
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch (error) {
      payload = { ok: false, code: "unreadable_response", error: error.message };
    }
    return { status: response.status, body: payload };
  }

  function renderProgress(view) {
    const progress = view.progress || {};
    if (nodes.crRunProgress) {
      const expected = progress.expected === null || progress.expected === undefined ? "?" : progress.expected;
      nodes.crRunProgress.textContent = `${progress.completed || 0} of ${expected} mornings`;
    }
    if (nodes.crRunRunId) nodes.crRunRunId.textContent = view.run_id || "\u2014";
    if (!nodes.crRunLog) return;
    nodes.crRunLog.textContent = "";
    for (const event of progress.events || []) {
      const item = document.createElement("li");
      item.setAttribute("data-date", event.date || "");
      item.setAttribute("data-status", event.status || "");
      item.textContent = `${event.date} \u00b7 ${event.status} \u00b7 ${event.direction || "no call"} \u00b7 ${event.completed}/${event.expected}`;
      nodes.crRunLog.append(item);
    }
  }

  function stopPolling() {
    if (state.timer) {
      clearTimeout(state.timer);
      state.timer = null;
    }
  }

  async function poll() {
    if (!state.session) return;
    const answer = await request("GET", `/runs/${state.session}`);
    if (answer.status !== 200) {
      status(`the progress read failed: ${answer.body.code || answer.status}`, "warn");
      stopPolling();
      return;
    }
    state.view = answer.body;
    renderProgress(state.view);
    if (state.view.state === "running") {
      state.timer = setTimeout(poll, 120);
      return;
    }
    busy(false);
    setPanelState(state.view.state);
    const label = state.view.state === "cancelled"
      ? `cancelled after ${state.view.progress.completed} of ${state.view.progress.expected} mornings`
      : state.view.state;
    status(`${label} \u00b7 run ${state.view.run_id}`, state.view.state === "refused" ? "warn" : "ok");
    const facts = [
      ["Run", "run_id", state.view.run_id],
      ["State", "state", state.view.state],
      ["Mornings", "mornings", `${state.view.progress.completed} of ${state.view.progress.expected}`],
      ["Test selection", "tests", state.view.declaration.tests.join(", ")],
      ["Validation", "validation", state.view.declaration.validation],
      // Which scope armed the setups, and where the answer came from: a run that named one and a run that kept the
      // fixture's declaration are different runs, so the page states which it just executed.
      [
        "Arming scope",
        "arming",
        armingScope().scopes.length === 0
          ? "not applicable"
          : state.view.record_arming
            ? `${state.view.record_arming} (named by the run)`
            : "dataset declaration"
      ]
    ];
    for (const module of (state.view.accounting && state.view.accounting.modules) || []) {
      facts.push([
        `Closing balance \u00b7 ${module.module}`,
        `closing_equity:${module.module}`,
        module.closing_equity === null ? "refused" : `${module.closing_equity} ${state.view.accounting.currency}`
      ]);
    }
    renderResult(facts);
    if (state.view.error) renderRefusal(state.view.error);
  }

  async function start() {
    const tests = selectedTests();
    if (tests.length === 0) {
      status("select at least one declared test module; a run never falls back to an unnamed selection", "warn");
      return;
    }
    clearResult();
    stopPolling();
    state.session = null;
    setPanelState("running");
    status("starting\u2026", "info");
    busy(true);
    const cancelAfter = nodes.crRunCancelAfter ? Number.parseInt(nodes.crRunCancelAfter.value, 10) : Number.NaN;
    const answer = await request("POST", "/runs", {
      asset: state.assetKey,
      dataset: nodes.crRunDataset ? nodes.crRunDataset.value : null,
      tests,
      validation: nodes.crRunValidation ? nodes.crRunValidation.value : "structural",
      // Omitted entirely when the run keeps the dataset's declaration, so the request says what it means.
      arming: requestedArming(),
      cancel_after: Number.isInteger(cancelAfter) && cancelAfter > 0 ? cancelAfter : null
    });
    if (answer.status !== 202 && answer.status !== 200) {
      setPanelState("refused");
      busy(false);
      renderRefusal(answer.body);
      return;
    }
    state.session = answer.body.session;
    state.view = answer.body;
    renderProgress(state.view);
    status(`running \u00b7 ${answer.body.declaration.tests.join(", ")}`, "info");
    state.timer = setTimeout(poll, 80);
  }

  async function cancel() {
    if (!state.session) return;
    const answer = await request("POST", `/runs/${state.session}/cancel`);
    if (answer.status !== 200) {
      renderRefusal(answer.body);
      return;
    }
    status("cancel requested; the mornings that ran are kept", "info");
  }

  async function save() {
    if (!state.session) return;
    const answer = await request("POST", `/runs/${state.session}/save`);
    if (answer.status !== 200) {
      renderRefusal(answer.body);
      return;
    }
    state.view = answer.body;
    status(`saved ${answer.body.saved}`, "ok");
    renderResult([
      ["Run", "run_id", state.view.run_id],
      ["State", "state", state.view.state],
      ["Saved to", "save_file", answer.body.saved]
    ]);
  }

  async function open() {
    if (!state.session) return;
    const answer = await request("GET", `/runs/${state.session}/open`);
    if (answer.status !== 200) {
      renderRefusal(answer.body);
      return;
    }
    const facts = [
      ["Run", "run_id", answer.body.run_id],
      ["Record", "open_file", answer.body.file],
      ["Identity reproduces", "reopen_identity", answer.body.reopen.identity_reproduces],
      ["Record complete", "reopen_complete", answer.body.reopen.complete],
      ["Mornings reopened", "reopen_days", answer.body.trading_days.length]
    ];
    for (const module of (answer.body.accounting && answer.body.accounting.modules) || []) {
      facts.push([
        `Closing balance \u00b7 ${module.module}`,
        `reopen_closing:${module.module}`,
        module.closing_equity === null ? "refused" : `${module.closing_equity} ${answer.body.accounting.currency}`
      ]);
    }
    renderResult(facts);
    status(`reopened ${answer.body.file}`, answer.body.ok ? "ok" : "warn");
  }

  async function analyse() {
    if (!state.session) return;
    const answer = await request("GET", `/runs/${state.session}/analyse`);
    if (answer.status !== 200) {
      renderRefusal(answer.body);
      return;
    }
    const document = answer.body;
    renderResult([
      ["Run", "analyse_run_id", document.run_id],
      ["Reconciliation", "analysis_reconciliation", document.reconciliation.matches],
      ["Reconciliation checked", "analysis_checked", document.reconciliation.checked],
      ["Mornings analysed", "analysis_mornings", document.sessions ? document.sessions.recorded : null],
      ["Test modules", "analysis_modules", (document.tests.modules || []).map((module) => module.id).join(", ")],
      [
        "Reopened",
        "analysis_reopened",
        document.provenance && document.provenance.reopened ? document.provenance.reopened.complete === true : false
      ]
    ]);
    status(
      document.reconciliation.matches
        ? "analysis: every count reconciles with the record's own summary"
        : "analysis: the counts do not reconcile; the disagreement is reported, not repaired",
      document.reconciliation.matches ? "ok" : "warn"
    );
  }

  function detached(message) {
    state.attached = false;
    setPanelState("detached");
    status(message, "warn");
    for (const action of ["crRunStart", "crRunCancel", "crRunSave", "crRunOpen", "crRunAnalyse"]) disable(action, true);
    for (const control of ["crRunAsset", "crRunDataset", "crRunValidation", "crRunArming", "crRunCancelAfter"]) {
      if (nodes[control]) nodes[control].disabled = true;
    }
  }

  /** One published run: the engine's record, its reopen and its analysis, read and linked, never recomputed. */
  function publishedRow(run) {
    const row = document.createElement("article");
    row.className = "cr-published-row";
    row.setAttribute("data-run-id", run.run_id || "");

    const heading = document.createElement("h3");
    heading.textContent = `${run.run_id} \u00b7 ${run.asset_key || run.asset || "asset not recorded"}`;
    row.append(heading);

    const facts = document.createElement("dl");
    const fact = (label, value, name) => {
      const dt = document.createElement("dt");
      dt.textContent = label;
      const dd = document.createElement("dd");
      // Prefixed so a published field can never be mistaken for, or collide with, a field the live panel wrote.
      dd.setAttribute("data-field", `published:${name}`);
      dd.textContent = value === null || value === undefined ? "\u2014" : String(value);
      facts.append(dt, dd);
    };
    fact("Dataset", run.dataset ? run.dataset.key : null, "dataset");
    fact("Tests", Array.isArray(run.tests) ? run.tests.join(", ") : null, "tests");
    // A run may name an arming scope of its own, which the engine binds into its identity; a run that names none
    // ran the dataset's own declaration. The page states which, because the two are different runs, not a setting.
    fact("Arming", run.arming ? `${run.arming} (named by the run)` : "dataset declaration", "arming");
    fact("Period", run.period ? `${run.period.from} to ${run.period.to} (${run.period.trading_days} mornings)` : null, "period");
    fact("State", run.state, "state");
    fact("Validation", run.validation, "validation");
    fact("Claim", run.scoring ? run.scoring.claim : null, "claim");
    for (const module of (run.accounting && run.accounting.modules) || []) {
      fact(
        `Closing \u00b7 ${module.module}`,
        module.closing_equity === null || module.closing_equity === undefined
          ? "refused"
          : `${module.closing_equity} ${run.accounting.currency || ""}`.trim(),
        `closing_equity:${module.module}`
      );
    }
    fact("Reopen", run.reopen ? `identity reproduces: ${run.reopen.identity_reproduces === true}` : null, "reopen");
    fact(
      "Analysis",
      run.analysis ? `reconciled: ${run.analysis.reconciliation_matches === true}` : null,
      "analysis"
    );
    fact("Published", run.published_at_utc, "published_at_utc");
    row.append(facts);

    const links = document.createElement("p");
    links.className = "cr-published-links";
    for (const [label, file, field] of [
      ["record", run.artifacts && run.artifacts.record, "record"],
      ["reopen", run.artifacts && run.artifacts.reopen, "reopen_file"],
      ["analysis", run.artifacts && run.artifacts.analysis, "analysis_file"]
    ]) {
      if (!file) continue;
      const anchor = document.createElement("a");
      anchor.href = PUBLISHED_ROOT + file;
      anchor.textContent = label;
      anchor.setAttribute("data-artifact", field);
      links.append(anchor);
    }
    if (run.source && run.source.kind === "dispatch" && run.source.url) {
      const execution = document.createElement("a");
      execution.href = run.source.url;
      execution.textContent = `execution ${run.source.run_id || ""}`.trim();
      execution.setAttribute("data-artifact", "execution");
      links.append(execution);
    } else if (run.source) {
      const note = document.createElement("span");
      note.textContent = "local publication (no hosted execution claimed)";
      links.append(note);
    }
    row.append(links);
    return row;
  }

  /** The register, read from the committed index. A missing index is a sentence, not an error. */
  async function loadPublished() {
    let response = null;
    try {
      response = await fetch(PUBLISHED_INDEX, { cache: "no-store" });
    } catch (error) {
      response = null;
    }
    if (!response || !response.ok) {
      if (nodes.crPublishedStatus) {
        nodes.crPublishedStatus.textContent =
          "No published run register is readable from here yet. Runs are published by the engine-run dispatch, which writes " +
          "data/usd-layer1-backtester/engine-runs/index.json.";
        nodes.crPublishedStatus.setAttribute("data-tone", "warn");
      }
      return;
    }
    let index = null;
    try {
      index = await response.json();
    } catch (error) {
      index = null;
    }
    if (!index || !Array.isArray(index.runs)) {
      if (nodes.crPublishedStatus) {
        nodes.crPublishedStatus.textContent = "The published run register could not be read as an index of runs.";
        nodes.crPublishedStatus.setAttribute("data-tone", "warn");
      }
      return;
    }
    if (nodes.crPublishedList) {
      nodes.crPublishedList.textContent = "";
      for (const run of index.runs) nodes.crPublishedList.append(publishedRow(run));
    }
    if (nodes.crPublishedStatus) {
      const count = index.runs.length;
      nodes.crPublishedStatus.textContent = count === 0
        ? "The register is published and empty: no dispatch has published a run yet."
        : `${count} published run${count === 1 ? "" : "s"}, read from ${PUBLISHED_INDEX}. Each one was executed by the ` +
          "engine-run dispatch, which saved, reopened and analysed it before committing it.";
      nodes.crPublishedStatus.setAttribute("data-tone", count === 0 ? "warn" : "ok");
    }
  }

  /** A declaration handed over from the published page's journey block, or from any link, preselects the form. */
  function applyQuery() {
    if (!state.registry) return;
    let params = null;
    try {
      params = new URLSearchParams(window.location.search);
    } catch (error) {
      return;
    }
    const requested = params.get("asset");
    if (!requested) return;
    const entry = state.registry.registry.assets.find((candidate) => candidate.key === requested);
    if (!entry) return;
    state.assetKey = entry.key;
    if (nodes.crRunAsset) nodes.crRunAsset.value = entry.key;
    fillDatasets();
    const dataset = params.get("dataset");
    if (dataset && entry.datasets.some((candidate) => candidate.key === dataset) && nodes.crRunDataset) {
      nodes.crRunDataset.value = dataset;
    }
    fillTests();
    const tests = params.get("tests");
    if (tests && nodes.crRunTests) {
      const wanted = tests.split(",").map((id) => id.trim()).filter(Boolean);
      for (const input of nodes.crRunTests.querySelectorAll("input[name=crRunTest]")) {
        input.checked = wanted.includes(input.value);
      }
    }
    const validation = params.get("validation");
    if (validation && nodes.crRunValidation && ["structural", "receipted"].includes(validation)) {
      nodes.crRunValidation.value = validation;
    }
    // A scope only travels from the link when this asset's documented rule knows it: the select was rebuilt for the
    // asset above, so a link cannot set a value the control does not offer.
    const arming = params.get("arming");
    if (arming && nodes.crRunArming && !nodes.crRunArming.disabled && armingScope().scopes.includes(arming)) {
      nodes.crRunArming.value = arming;
    }
    const named = requestedArming();
    status(
      `declaration preselected from the link: ${entry.key}${tests ? ` \u00b7 ${tests}` : ""}` +
        (named ? ` \u00b7 arming ${named}` : ""),
      "info"
    );
  }

  async function init() {
    // The published register is read first and unconditionally: it is what a reader of the static page has, and
    // it must not depend on whether an engine server happens to be attached.
    loadPublished();
    let answer = null;
    try {
      answer = await request("GET", "/registry");
    } catch (error) {
      answer = null;
    }
    if (!answer || answer.status !== 200 || !answer.body || answer.body.attached !== true) {
      detached(
        "This copy of the page is static, so these controls cannot run the engine: there is no `/api/engine` behind a " +
          "GitHub Pages deployment. Serve the page with `npm run preview:engine` (scripts/serve_engine_control_room.js) " +
          "to drive the real engine, or use `node backtester/scripts/run_l1_engine.js` for the same journey from a " +
          "terminal. The published runs listed below are readable from here: each was executed by the engine-run " +
          "dispatch and committed, so their records, reopens and analyses are the files this page is reading."
      );
      return;
    }
    state.attached = true;
    state.registry = answer.body;
    setPanelState("idle");
    busy(false);
    disable("crRunCancel", true);
    for (const action of ["crRunSave", "crRunOpen", "crRunAnalyse"]) disable(action, true);
    fillAssets();
    applyQuery();
    status(
      `${state.registry.registry.assets.length} registered fixtures, attached to ${state.registry.attachment.source}. ` +
        "Nothing here is a published selection.",
      "ok"
    );
  }

  if (nodes.crRunAsset) {
    nodes.crRunAsset.addEventListener("change", () => {
      state.assetKey = nodes.crRunAsset.value;
      fillDatasets();
    });
  }
  if (nodes.crRunStart) nodes.crRunStart.addEventListener("click", () => { start(); });
  if (nodes.crRunCancel) nodes.crRunCancel.addEventListener("click", () => { cancel(); });
  if (nodes.crRunSave) nodes.crRunSave.addEventListener("click", () => { save(); });
  if (nodes.crRunOpen) nodes.crRunOpen.addEventListener("click", () => { open(); });
  if (nodes.crRunAnalyse) nodes.crRunAnalyse.addEventListener("click", () => { analyse(); });
  // The published page's journey block asks for a re-read after a dispatch; this is the only reader of the index.
  window.addEventListener("engine:refresh-published", () => {
    loadPublished();
  });
  window.EnginePublishedRuns = { refresh: loadPublished };

  init();
})();
