// The published page's journey bridge (research only).
//
// The published page runs nothing: GitHub Pages is static, and the repository deliberately has no public execution
// endpoint. This file is the handoff, not an engine: it turns a declaration the page can name into the two routes the
// repository already authorises -
//
//   - the `engine-run` dispatch, an authenticated human decision whose command the page can state exactly; and
//   - the local control room, `npm run preview:engine`, which binds 127.0.0.1 and drives the same functions the
//     command line calls.
//
// It never posts to an engine, never holds a token and never claims a run happened. The document it reads
// (`engine-runs/journey.json`) is written from the registry by `scripts/build_engine_journey.js`, so the page cannot
// offer an asset the registry does not declare.
(function initEngineJourney(root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
    return;
  }
  const globalRoot = root || (typeof globalThis !== "undefined" ? globalThis : this);
  globalRoot.EngineJourney = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function createEngineJourney() {
  const SOURCE = "data/usd-layer1-backtester/engine-runs/journey.json";

  function assetOf(document, key) {
    return (document.assets || []).find((entry) => entry.key === key) || null;
  }

  /** "asset default" is a dispatch choice, not a test id; the command carries the asset's own defaulted modules. */
  function testsFor(asset, choice) {
    if (!asset) return "";
    if (!choice || choice === "asset default") return (asset.default_tests || []).join(",");
    return String(choice);
  }

  function selectionFor(document, state) {
    const asset = assetOf(document, state.asset);
    if (!asset) return null;
    const dataset = (asset.datasets || []).some((entry) => entry.key === state.dataset)
      ? state.dataset
      : asset.default_dataset;
    return {
      asset: asset.key,
      asset_label: asset.label,
      dataset,
      tests: testsFor(asset, state.tests),
      validation: state.validation === "receipted" ? "receipted" : "structural"
    };
  }

  function dispatchCommand(document, selection) {
    if (!selection) return "";
    return String(document.routes.dispatch.command_template)
      .replace("{asset}", selection.asset)
      .replace("{dataset}", selection.dataset)
      .replace("{tests}", selection.tests)
      .replace("{validation}", selection.validation);
  }

  function localUrl(document, selection) {
    if (!selection) return document.routes.local.url;
    const url = new URL(document.routes.local.url);
    url.searchParams.set("asset", selection.asset);
    url.searchParams.set("dataset", selection.dataset);
    url.searchParams.set("tests", selection.tests);
    url.searchParams.set("validation", selection.validation);
    return url.toString();
  }

  /** The test choices the page offers: the asset's default, each declared module, and the defaulted combination. */
  function testChoices(asset) {
    if (!asset) return ["asset default"];
    const choices = ["asset default"];
    for (const id of asset.tests || []) choices.push(id);
    const defaults = (asset.default_tests || []).join(",");
    if (defaults && !choices.includes(defaults)) choices.push(defaults);
    return choices;
  }

  if (typeof document === "undefined") {
    return { SOURCE, selectionFor, dispatchCommand, localUrl, testChoices, testsFor };
  }

  const nodes = {};
  for (const id of [
    "journeyPanel",
    "journeyStatus",
    "journeyAsset",
    "journeyDataset",
    "journeyTests",
    "journeyValidation",
    "journeyCommand",
    "journeyLocal",
    "journeyCopy",
    "journeyRefresh"
  ]) {
    nodes[id] = document.getElementById(id);
  }
  if (!nodes.journeyPanel) return { SOURCE, selectionFor, dispatchCommand, localUrl, testChoices, testsFor };

  const state = { document: null, asset: null, tests: "asset default" };

  function status(text, tone) {
    if (!nodes.journeyStatus) return;
    nodes.journeyStatus.textContent = text;
    nodes.journeyStatus.setAttribute("data-tone", tone || "info");
  }

  function fillAssets() {
    nodes.journeyAsset.textContent = "";
    for (const entry of state.document.assets) {
      const option = document.createElement("option");
      option.value = entry.key;
      option.textContent = `${entry.asset} \u00b7 ${entry.label}`;
      nodes.journeyAsset.append(option);
    }
    state.asset = state.document.assets[0] ? state.document.assets[0].key : null;
    nodes.journeyAsset.value = state.asset;
  }

  function fillDatasets() {
    const asset = assetOf(state.document, state.asset);
    nodes.journeyDataset.textContent = "";
    for (const dataset of (asset && asset.datasets) || []) {
      const option = document.createElement("option");
      option.value = dataset.key;
      option.textContent = dataset.label ? `${dataset.key} \u2014 ${dataset.label}` : dataset.key;
      nodes.journeyDataset.append(option);
    }
    if (asset) nodes.journeyDataset.value = asset.default_dataset;
  }

  function fillTests() {
    const asset = assetOf(state.document, state.asset);
    nodes.journeyTests.textContent = "";
    for (const choice of testChoices(asset)) {
      const option = document.createElement("option");
      option.value = choice;
      option.textContent = choice;
      nodes.journeyTests.append(option);
    }
    state.tests = "asset default";
    nodes.journeyTests.value = state.tests;
  }

  function currentSelection() {
    return selectionFor(state.document, {
      asset: state.asset,
      dataset: nodes.journeyDataset ? nodes.journeyDataset.value : null,
      tests: state.tests,
      validation: nodes.journeyValidation ? nodes.journeyValidation.value : "structural"
    });
  }

  function render() {
    const selection = currentSelection();
    if (!selection) return;
    if (nodes.journeyCommand) nodes.journeyCommand.textContent = dispatchCommand(state.document, selection);
    if (nodes.journeyLocal) nodes.journeyLocal.href = localUrl(state.document, selection);
  }

  function applySelection() {
    fillDatasets();
    fillTests();
    render();
  }

  async function load() {
    nodes.journeyPanel.setAttribute("data-journey-state", "loading");
    let response = null;
    try {
      response = await fetch(SOURCE, { cache: "no-store" });
    } catch (error) {
      response = null;
    }
    if (!response || !response.ok) {
      nodes.journeyPanel.setAttribute("data-journey-state", "detached");
      status(
        "The journey document could not be read, so the page states no command: a declaration it cannot check against " +
          "the registry is not one it will hand to a dispatch.",
        "warn"
      );
      return;
    }
    let parsed = null;
    try {
      parsed = await response.json();
    } catch (error) {
      parsed = null;
    }
    if (!parsed || !Array.isArray(parsed.assets) || !parsed.routes) {
      nodes.journeyPanel.setAttribute("data-journey-state", "detached");
      status("The journey document is not a declaration list; no command is offered.", "warn");
      return;
    }
    state.document = parsed;
    fillAssets();
    applySelection();
    nodes.journeyPanel.setAttribute("data-journey-state", "ready");
    status(
      `${parsed.assets.length} registered fixtures can be handed to an authenticated dispatch or to the local control ` +
        "room. This page still runs nothing.",
      "ok"
    );
  }

  nodes.journeyAsset.addEventListener("change", () => {
    state.asset = nodes.journeyAsset.value;
    applySelection();
  });
  nodes.journeyDataset.addEventListener("change", render);
  nodes.journeyTests.addEventListener("change", () => {
    state.tests = nodes.journeyTests.value;
    render();
  });
  if (nodes.journeyValidation) nodes.journeyValidation.addEventListener("change", render);
  if (nodes.journeyCopy) {
    nodes.journeyCopy.addEventListener("click", async () => {
      const command = nodes.journeyCommand ? nodes.journeyCommand.textContent : "";
      if (!command) return;
      try {
        await navigator.clipboard.writeText(command);
        status("Dispatch command copied. It needs write access to this repository; the page stored nothing.", "ok");
      } catch (error) {
        // Clipboard permission is a browser policy, not a failure of the handoff: the command is already on screen.
        status("The command is shown above; this browser refused clipboard access, so copy it by hand.", "warn");
      }
    });
  }
  if (nodes.journeyRefresh) {
    nodes.journeyRefresh.addEventListener("click", () => {
      status("Re-reading the published run register\u2026", "info");
      window.dispatchEvent(new CustomEvent("engine:refresh-published"));
    });
  }

  load();
  return { SOURCE, selectionFor, dispatchCommand, localUrl, testChoices, testsFor };
});
