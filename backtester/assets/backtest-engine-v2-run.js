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

  const nodes = {};
  const ids = [
    "crRunPanel",
    "crRunStatus",
    "crRunAsset",
    "crRunDataset",
    "crRunTests",
    "crRunValidation",
    "crRunCancelAfter",
    "crRunStart",
    "crRunCancel",
    "crRunSave",
    "crRunOpen",
    "crRunAnalyse",
    "crRunProgress",
    "crRunRunId",
    "crRunLog",
    "crRunResult"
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
      ["Validation", "validation", state.view.declaration.validation]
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
    for (const control of ["crRunAsset", "crRunDataset", "crRunValidation", "crRunCancelAfter"]) {
      if (nodes[control]) nodes[control].disabled = true;
    }
  }

  async function init() {
    let answer = null;
    try {
      answer = await request("GET", "/registry");
    } catch (error) {
      answer = null;
    }
    if (!answer || answer.status !== 200 || !answer.body || answer.body.attached !== true) {
      detached(
        "This copy of the page is static, so its controls cannot run the engine. Serve it with " +
          "`npm run preview:engine` (scripts/serve_engine_control_room.js) to drive the real engine, or use " +
          "`node backtester/scripts/run_l1_engine.js` for the same journey from a terminal."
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

  init();
})();
