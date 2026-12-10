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

  /**
   * What the arming scope means for one test selection.
   *
   * The scope reaches only the documented reclaim rule, so it is offered when the *selection* runs one - not merely
   * when the asset declares one. An asset that declares no documented module returns `scopes: []`, and the handoff
   * omits the argument rather than offering a choice that would change nothing.
   */
  function armingOptions(asset, tests) {
    const declared = (asset && asset.arming) || { scopes: [], tests: [] };
    const chosen = String(tests || "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean);
    const relevant = chosen.some((id) => (declared.tests || []).includes(id));
    return {
      required: relevant,
      scopes: relevant ? (declared.scopes || []).slice() : [],
      // The selections a scope would reach, so the panel can say why the choice appeared.
      tests: (declared.tests || []).slice()
    };
  }

  function selectionFor(document, state) {
    const asset = assetOf(document, state.asset);
    if (!asset) return null;
    const dataset = (asset.datasets || []).some((entry) => entry.key === state.dataset)
      ? state.dataset
      : asset.default_dataset;
    const tests = testsFor(asset, state.tests);
    const arming = armingOptions(asset, tests);
    return {
      asset: asset.key,
      asset_label: asset.label,
      dataset,
      tests,
      validation: state.validation === "receipted" ? "receipted" : "structural",
      // A scope the rule does not know, or one chosen for an asset that has no documented rule, is not carried: the
      // page hands off what the registry and the rule accept, and says nothing else.
      arming: arming.required && arming.scopes.includes(state.arming) ? state.arming : null,
      arming_scopes: arming.scopes,
      arming_required: arming.required
    };
  }

  /**
   * The exact dispatch command, or nothing at all.
   *
   * A selection that runs the documented rule must name its scope: the command is withheld until it does, because
   * `dataset default` is a real scope and silently handing one over would make the choice look settled.
   */
  function dispatchCommand(document, selection) {
    if (!selection) return "";
    if (selection.arming_required && !selection.arming) return "";
    const fragment = selection.arming ? ` -f arming="${selection.arming}"` : "";
    return String(document.routes.dispatch.command_template)
      .replace("{asset}", selection.asset)
      .replace("{dataset}", selection.dataset)
      .replace("{tests}", selection.tests)
      .replace("{validation}", selection.validation)
      .replace("{arming}", fragment);
  }

  function localUrl(document, selection) {
    if (!selection) return document.routes.local.url;
    const url = new URL(document.routes.local.url);
    url.searchParams.set("asset", selection.asset);
    url.searchParams.set("dataset", selection.dataset);
    url.searchParams.set("tests", selection.tests);
    url.searchParams.set("validation", selection.validation);
    // Only a scope the run actually names travels in the link: a link that carried an unusable value would look like
    // a choice the local control room had made.
    if (selection.arming) url.searchParams.set("arming", selection.arming);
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
    return { SOURCE, selectionFor, dispatchCommand, localUrl, testChoices, testsFor, armingOptions };
  }

  const nodes = {};
  for (const id of [
    "journeyPanel",
    "journeyStatus",
    "journeyAsset",
    "journeyDataset",
    "journeyTests",
    "journeyValidation",
    "journeyArming",
    "journeyArmingNote",
    "journeyCommand",
    "journeyLocal",
    "journeyCopy",
    "journeyRefresh"
  ]) {
    nodes[id] = document.getElementById(id);
  }
  if (!nodes.journeyPanel) {
    return { SOURCE, selectionFor, dispatchCommand, localUrl, testChoices, testsFor, armingOptions };
  }

  const state = { document: null, asset: null, tests: "asset default", arming: null, armingSignature: null };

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
      validation: nodes.journeyValidation ? nodes.journeyValidation.value : "structural",
      arming: state.arming
    });
  }

  /**
   * The arming select, rebuilt only when the choice it offers actually changes.
   *
   * A scope chosen for one selection must not silently carry to another, so the select is rebuilt - and the choice
   * cleared - whenever the asset or the selected modules change. When the selection runs no documented rule the
   * control is disabled and says so, because an argument that changes nothing is noise, not a setting.
   */
  function syncArming() {
    const select = nodes.journeyArming;
    if (!select) return;
    const asset = assetOf(state.document, state.asset);
    if (!asset) return;
    const options = armingOptions(asset, testsFor(asset, state.tests));
    const signature = `${state.asset}|${options.required ? options.scopes.join(",") : ""}`;
    if (signature === state.armingSignature) return;
    state.armingSignature = signature;
    state.arming = null;
    select.textContent = "";
    if (!options.required) {
      select.disabled = true;
      const option = document.createElement("option");
      option.value = "";
      option.textContent = "not applicable \u00b7 no documented L2L rule in this selection";
      select.append(option);
      if (nodes.journeyArmingNote) {
        nodes.journeyArmingNote.textContent =
          "This selection runs no documented L2L reclaim rule, so the command carries no arming argument: there is " +
          "no setup arming for it to scope.";
      }
      return;
    }
    select.disabled = false;
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Choose an arming scope";
    select.append(placeholder);
    for (const scope of options.scopes) {
      const option = document.createElement("option");
      option.value = scope;
      option.textContent = scope;
      select.append(option);
    }
    select.value = "";
    if (nodes.journeyArmingNote) {
      nodes.journeyArmingNote.textContent =
        `${options.tests.join(", ")} runs the documented reclaim rule, whose arming scope is not settled ` +
        `(${options.scopes.join(" | ")}). Choose the scope this run names; it is bound into the run's identity, and ` +
        "the dataset's own declaration is left untouched.";
    }
  }

  function render() {
    syncArming();
    const selection = currentSelection();
    if (!selection) return;
    const withheld = selection.arming_required && !selection.arming;
    if (nodes.journeyCommand) {
      nodes.journeyCommand.textContent = withheld ? "" : dispatchCommand(state.document, selection);
      nodes.journeyCommand.setAttribute("data-withheld", withheld ? "arming" : "");
    }
    if (nodes.journeyLocal) {
      if (withheld) {
        nodes.journeyLocal.removeAttribute("href");
        nodes.journeyLocal.setAttribute("aria-disabled", "true");
      } else {
        nodes.journeyLocal.href = localUrl(state.document, selection);
        nodes.journeyLocal.removeAttribute("aria-disabled");
      }
    }
    if (nodes.journeyCopy) nodes.journeyCopy.disabled = withheld;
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
  if (nodes.journeyArming) {
    nodes.journeyArming.addEventListener("change", () => {
      state.arming = nodes.journeyArming.value || null;
      render();
    });
  }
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
