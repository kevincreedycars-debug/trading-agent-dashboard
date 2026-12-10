"use strict";

/**
 * The Layer 1 engine's asset registry (research only).
 *
 * The demonstration and the second-currency demonstration proved the engine reaches another currency - but each one
 * proved it by adding a script that hard-coded an adapter, a dataset and a test selection. A third currency would have
 * been a third copy of that script, and nothing would have refused a run that named a model, a dataset or a test the
 * asset never declared. This file is that missing seam: a currency, its fixture model, the datasets it may read and the
 * test selections it may ask for are *declarations* here, and everything downstream - the run, the identity digest, the
 * save, the reopen and the analysis - reads the declaration instead of a constant inside a script.
 *
 * Four things are enforced here rather than left to a caller:
 *
 *   - A registration is checkable. A declaration missing its asset, its backtest, its adapter, its datasets or its test
 *     selection is refused when it is registered, naming the field, rather than producing a run that half works.
 *   - A registration cannot relabel a dataset. The dataset owns `asset` and `backtest.id`; a registration that names a
 *     different asset or a different backtest is refused at resolution, naming both sides, because a run's identity is
 *     read from the dataset and the adapter - never from the key this file was asked for.
 *   - Only registered datasets are readable. `--dataset` names a dataset the asset registers; a path that is not
 *     registered is refused instead of being opened, so "which mornings did this run read" is answerable from the
 *     declaration and not just from a command line someone remembers.
 *   - Only a declared test selection runs. The committed modules are the catalogue, but an asset declares the ones it may
 *     ask for: the CHF fixture declares `four_markets` because the other three name USD markets in their titles. Asking
 *     for an undeclared module is refused, and an unknown module id is refused before that.
 *
 * What this file is not: it is not a published selection list. `model_registry.js` remains the only registry a published
 * selection, the Cloud bundle, the run ledger or a comparison artefact iterates, and no fixture is added to it here. Every
 * entry below is a fixture with its own backtest, exactly as the demonstrations already declared.
 *
 * Nothing here reads the network, collects a value, writes a feed or publishes a result.
 */

const fs = require("node:fs");
const path = require("node:path");

const testModules = require("../../../lib/layer1_backtesting/test_modules");
const reclaim = require("../../../lib/layer1_backtesting/l2l_reclaim");
const modelRegistry = require("../usd_layer1_backtester/model_registry");
const runStore = require("../usd_layer1_backtester/run_store");

const REGISTRY_VERSION = "layer1-engine-asset-registry-v1";
const ROOT = path.resolve(__dirname, "..", "..", "..");
const KINDS = Object.freeze(["research", "fixture"]);
const KEY_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const REQUIRED_FIELDS = Object.freeze([
  "key",
  "asset",
  "backtest",
  "kind",
  "label",
  "adapter",
  "adapter_source",
  "datasets",
  "default_dataset",
  "tests"
]);

/** A refused registration, resolution or pairing: a list of facts, not one sentence about something going wrong. */
class RegistryRefused extends Error {
  constructor(problems, { code = "registry_refused", stage = "registration", detail = null } = {}) {
    const list = (Array.isArray(problems) ? problems : [problems]).filter(Boolean);
    super(`asset registry refused: ${list[0] || "no reason given"}`);
    this.name = "RegistryRefused";
    this.code = code;
    this.stage = stage;
    this.problems = list;
    this.detail = detail;
  }
}

const ENTRIES = new Map();

function displayPath(filePath) {
  const relative = path.relative(ROOT, filePath);
  return relative.startsWith("..") || path.isAbsolute(relative) ? filePath : relative.split(path.sep).join("/");
}

/** Every dataset path is stored root-relative and forward-slashed, so a registration and an identity agree byte for byte. */
function normalisePath(filePath) {
  const resolved = path.isAbsolute(filePath) ? filePath : path.resolve(ROOT, filePath);
  return displayPath(resolved);
}

function uniqueIds(requested) {
  const ids = [];
  for (const raw of Array.isArray(requested) ? requested : [requested]) {
    const id = String(raw === undefined || raw === null ? "" : raw).trim();
    if (!id) continue;
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

/**
 * Everything that is wrong with a declaration, before it joins the registry.
 *
 * The list is returned rather than thrown one item at a time, so an integrator sees all of it once.
 */
function registrationProblems(declaration) {
  if (!declaration || typeof declaration !== "object") return ["a registration must be an object"];
  const problems = [];
  for (const field of REQUIRED_FIELDS) {
    if (declaration[field] === undefined || declaration[field] === null || declaration[field] === "") {
      problems.push(`the registration carries no ${field}`);
    }
  }
  if (problems.length > 0) return problems;

  const key = String(declaration.key);
  if (!KEY_PATTERN.test(key)) {
    problems.push(`the key ${JSON.stringify(key)} is not a lowercase registry key (letters, digits and dashes)`);
  }
  if (ENTRIES.has(key)) {
    problems.push(`the key ${JSON.stringify(key)} is already registered by ${ENTRIES.get(key).asset}; a key names one asset`);
  }
  if (String(declaration.asset).trim() !== String(declaration.asset).toUpperCase()) {
    problems.push(
      `the asset ${JSON.stringify(declaration.asset)} must be declared in upper case, because it is an identity and not a label`
    );
  }
  if (!KINDS.includes(declaration.kind)) {
    problems.push(`the kind ${JSON.stringify(declaration.kind)} is not one of ${KINDS.join(", ")}`);
  }
  if (typeof declaration.adapter !== "function") {
    problems.push("the adapter must be a loader function returning an adapter, so a listing never executes a model");
  }

  const datasets = Array.isArray(declaration.datasets) ? declaration.datasets : null;
  if (!datasets) {
    problems.push("the registration carries no datasets array");
  } else if (datasets.length === 0) {
    problems.push("the registration registers no dataset, so a run could not name the mornings it reads");
  } else {
    const seen = [];
    for (const dataset of datasets) {
      if (!dataset || typeof dataset !== "object" || !dataset.key || !dataset.path) {
        problems.push(`a dataset registration needs a key and a path; ${JSON.stringify(dataset)} has neither in full`);
        continue;
      }
      if (seen.includes(String(dataset.key))) {
        problems.push(`the dataset key ${JSON.stringify(dataset.key)} is registered twice under ${key}`);
      }
      seen.push(String(dataset.key));
    }
    if (declaration.default_dataset && !seen.includes(String(declaration.default_dataset))) {
      problems.push(
        `the default dataset ${JSON.stringify(declaration.default_dataset)} is not one of the registered datasets ` +
          `[${seen.join(", ")}]`
      );
    }
  }

  const declared = uniqueIds(declaration.tests);
  if (!Array.isArray(declaration.tests) || declared.length === 0) {
    problems.push("the registration declares no test selection, so no run could report a test it executed");
  }
  for (const id of declared) {
    if (!testModules.byId(id)) {
      problems.push(
        `the test module ${JSON.stringify(id)} is not in the committed catalogue [${testModules.MODULE_IDS.join(", ")}]`
      );
    }
  }
  const defaults =
    declaration.default_tests === undefined || declaration.default_tests === null
      ? declared.slice()
      : uniqueIds(declaration.default_tests);
  if (defaults.length === 0) {
    problems.push("the default test selection is empty");
  }
  for (const id of defaults) {
    if (!declared.includes(id)) {
      problems.push(
        `the default test module ${JSON.stringify(id)} is not one of the declared selections [${declared.join(", ")}]`
      );
    }
  }
  return problems;
}

/**
 * Register one asset: its fixture model, its datasets and the test selections it may run.
 *
 * A registration is frozen and stored by key. `research` and `fixture` are derived from the declared kind here, so a
 * caller cannot ask a fixture asset for a research claim and cannot ask a research asset to be read as a fixture.
 */
function registerAsset(declaration) {
  const problems = registrationProblems(declaration);
  if (problems.length > 0) {
    throw new RegistryRefused(problems, { code: "registration_refused", stage: "registration" });
  }
  const kind = String(declaration.kind);
  const datasets = Object.freeze(
    declaration.datasets.map((dataset) =>
      Object.freeze({
        key: String(dataset.key),
        path: normalisePath(String(dataset.path)),
        label: dataset.label ? String(dataset.label) : null
      })
    )
  );
  const tests = Object.freeze(uniqueIds(declaration.tests));
  const defaultTests = Object.freeze(
    declaration.default_tests === undefined || declaration.default_tests === null
      ? tests.slice()
      : uniqueIds(declaration.default_tests)
  );
  const entry = Object.freeze({
    key: String(declaration.key),
    asset: String(declaration.asset),
    backtest: String(declaration.backtest),
    kind,
    research: kind === "research",
    fixture: kind === "fixture",
    label: String(declaration.label),
    adapter: declaration.adapter,
    adapter_source: String(declaration.adapter_source),
    datasets,
    default_dataset: String(declaration.default_dataset),
    tests,
    default_tests: defaultTests,
    labels: Object.freeze(Object.assign({}, declaration.labels || {})),
    note: declaration.note ? String(declaration.note) : null
  });
  ENTRIES.set(entry.key, entry);
  return entry;
}

function getAsset(key) {
  if (key === undefined || key === null) return null;
  return ENTRIES.get(String(key).trim()) || null;
}

function requireAsset(key) {
  const found = getAsset(key);
  if (!found) {
    throw new RegistryRefused(
      [
        `no asset is registered under ${JSON.stringify(key === undefined || key === null ? "" : String(key))}; the ` +
          `registered assets are [${Array.from(ENTRIES.keys()).join(", ")}]`
      ],
      { code: "asset_unknown", stage: "resolution" }
    );
  }
  return found;
}

/** The dataset a reference names, or a refusal listing the ones the asset does register. */
function datasetRegistration(entry, reference) {
  if (reference === undefined || reference === null || reference === "") {
    return entry.datasets.find((dataset) => dataset.key === entry.default_dataset);
  }
  const wanted = String(reference).trim();
  const named = entry.datasets.find((dataset) => dataset.key === wanted);
  if (named) return named;
  const byPath = entry.datasets.find((dataset) => dataset.path === normalisePath(wanted));
  if (byPath) return byPath;
  throw new RegistryRefused(
    [
      `${entry.key} does not register a dataset ${JSON.stringify(wanted)}; it registers ` +
        `[${entry.datasets.map((dataset) => dataset.key).join(", ")}]. A run may only read a dataset that is ` +
        "registered for its asset, so the mornings it read can be named from the declaration rather than from a " +
        "remembered command line"
    ],
    {
      code: "dataset_unregistered",
      stage: "resolution",
      detail: { registered: entry.datasets.map((dataset) => dataset.key) }
    }
  );
}

/**
 * The test selection a run may execute for this asset.
 *
 * An empty request means the asset's declared default; a named one must be a committed module *and* one this asset
 * declared. The two refusals are separate because they mean different things: an unknown id is a typo or a module that
 * was never committed, an undeclared id is a module that exists but was never registered for this asset.
 */
function resolveTests(entry, requested) {
  const asked =
    requested === undefined || requested === null || requested === ""
      ? []
      : uniqueIds(typeof requested === "string" ? requested.split(",") : requested);
  if (asked.length === 0) return entry.default_tests.slice();

  const unknown = asked.filter((id) => !testModules.byId(id));
  if (unknown.length > 0) {
    throw new RegistryRefused(
      [
        `the test module ${JSON.stringify(unknown[0])} is not in the committed catalogue ` +
          `[${testModules.MODULE_IDS.join(", ")}]`
      ],
      { code: "test_module_unknown", stage: "resolution", detail: { unknown } }
    );
  }
  const undeclared = asked.filter((id) => !entry.tests.includes(id));
  if (undeclared.length > 0) {
    throw new RegistryRefused(
      [
        `${entry.key} does not declare the test module ${JSON.stringify(undeclared[0])}; it declares ` +
          `[${entry.tests.join(", ")}]. A module that names another currency's markets cannot be attached to this ` +
          "asset by a command line"
      ],
      { code: "test_module_undeclared", stage: "resolution", detail: { undeclared, declared: entry.tests.slice() } }
    );
  }
  return asked;
}

function readDataset(entry, registration) {
  const target = path.resolve(ROOT, registration.path);
  if (!fs.existsSync(target)) {
    throw new RegistryRefused(
      [`${entry.key} registers the dataset ${JSON.stringify(registration.key)} at ${registration.path}, which is missing`],
      { code: "dataset_missing", stage: "resolution", detail: { path: registration.path } }
    );
  }
  try {
    return JSON.parse(fs.readFileSync(target, "utf8").replace(/^\uFEFF/, ""));
  } catch (error) {
    throw new RegistryRefused(
      [`${registration.path} is not readable JSON: ${error.message}`],
      { code: "dataset_unreadable", stage: "resolution", detail: { path: registration.path } }
    );
  }
}

/**
 * Resolve a request into everything a run needs, or refuse and say why.
 *
 * The order matters: registration checks first (does this asset exist, does it register this dataset, does it declare
 * this test), then the dataset's own declarations against the registration, then the store's own pairing gate. The store
 * stays the single owner of what a runnable pairing is; this function never restates it.
 *
 * The run's identity is *not* built here. It is built by `run_store` from the dataset and the adapter, which is why a
 * registration cannot relabel a result: the key appears in this object and nowhere in the record.
 */
function resolveRun({ asset, dataset = null, tests = null } = {}) {
  const entry = requireAsset(asset);
  const registration = datasetRegistration(entry, dataset);
  const loaded = readDataset(entry, registration);
  const modules = resolveTests(entry, tests);
  const problems = [];

  if (!loaded.asset) {
    problems.push(`the dataset ${registration.path} declares no asset, so the registration cannot be checked against it`);
  } else if (String(loaded.asset) !== entry.asset) {
    problems.push(
      `the registration ${entry.key} declares the asset ${entry.asset} but the dataset ${registration.path} declares ` +
        `${loaded.asset}; a registration may not relabel a dataset`
    );
  }
  const declaredBacktest = loaded.backtest && loaded.backtest.id ? String(loaded.backtest.id) : null;
  if (!declaredBacktest) {
    problems.push(`the dataset ${registration.path} declares no backtest, so the run could not name whose result it is`);
  } else if (declaredBacktest !== entry.backtest) {
    problems.push(
      `the registration ${entry.key} declares the backtest ${entry.backtest} but the dataset ${registration.path} ` +
        `declares ${declaredBacktest}; a registration may not relabel a result`
    );
  }

  let adapter = null;
  try {
    adapter = entry.adapter();
  } catch (error) {
    problems.push(`the adapter at ${entry.adapter_source} could not be loaded: ${error.message}`);
  }
  if (adapter) {
    if (!adapter.id) problems.push(`the adapter at ${entry.adapter_source} declares no id`);
    if (typeof adapter.evaluate !== "function") {
      problems.push(`the adapter ${adapter.id || "(no id)"} carries no evaluate function`);
    }
    if (adapter.asset && String(adapter.asset) !== entry.asset) {
      problems.push(
        `the adapter ${adapter.id} declares the asset ${adapter.asset} but the registration ${entry.key} declares ` +
          `${entry.asset}`
      );
    }
  }
  if (problems.length === 0) {
    for (const problem of runStore.refusalProblems({ dataset: loaded, adapter, backtest: entry.backtest })) {
      problems.push(problem);
    }
  }
  if (problems.length > 0) {
    throw new RegistryRefused(problems, {
      code: "pairing_refused",
      stage: "resolution",
      detail: { asset: entry.asset, backtest: entry.backtest, dataset: registration.path }
    });
  }

  // A run that names no selection takes the catalogue default and records `test_configuration.defaulted: true`. Both
  // spellings execute the same modules but they are not the same record, so the distinction is preserved rather than
  // flattened: the committed USD demonstration was saved under the defaulted spelling and has to reproduce byte for
  // byte. `run_tests` is therefore null when - and only when - nothing was asked for and the asset's default is the
  // catalogue's own.
  const catalogued = Array.isArray(testModules.DEFAULT_SELECTION)
    ? testModules.DEFAULT_SELECTION
    : testModules.MODULE_IDS;
  const defaulted =
    (tests === null || tests === undefined || tests === "") &&
    modules.length === catalogued.length &&
    catalogued.every((id) => modules.includes(id));

  return Object.freeze({
    asset_key: entry.key,
    asset: entry.asset,
    backtest: entry.backtest,
    kind: entry.kind,
    research: entry.research,
    fixture: entry.fixture,
    label: entry.label,
    labels: entry.labels,
    adapter,
    adapter_source: entry.adapter_source,
    dataset: loaded,
    dataset_key: registration.key,
    dataset_path: registration.path,
    tests: Object.freeze(modules.slice()),
    run_tests: defaulted ? null : Object.freeze(modules.slice()),
    test_selection_defaulted: defaulted,
    requested_tests: tests === null || tests === undefined || tests === "" ? null : String(tests)
  });
}

function listAssets() {
  return Array.from(ENTRIES.values());
}

/**
 * One asset as a reader may see it.
 *
 * `resolveAdapter` is opt-in because a listing that executes every registered model is a listing that can fail for a
 * reason unrelated to what was asked. The CLI asks for it; a test of the declarations does not have to.
 */
function describeAsset(entry, { resolveAdapter = false } = {}) {
  const described = {
    key: entry.key,
    asset: entry.asset,
    backtest: entry.backtest,
    kind: entry.kind,
    research: entry.research,
    fixture: entry.fixture,
    label: entry.label,
    adapter: { source: entry.adapter_source },
    datasets: entry.datasets.map((dataset) => ({ key: dataset.key, path: dataset.path, label: dataset.label })),
    default_dataset: entry.default_dataset,
    tests: entry.tests.slice(),
    default_tests: entry.default_tests.slice(),
    labels: Object.assign({}, entry.labels),
    note: entry.note
  };
  if (resolveAdapter) {
    try {
      const adapter = entry.adapter();
      described.adapter = {
        source: entry.adapter_source,
        id: adapter.id || null,
        version: adapter.version || null,
        kind: adapter.kind || null,
        role: adapter.role || null,
        asset: adapter.asset || entry.asset,
        fixtures: adapter.fixtures === true
      };
    } catch (error) {
      described.adapter = { source: entry.adapter_source, error: error.message };
    }
  }
  return described;
}

/**
 * Which arming scopes a run-level choice can reach on one asset.
 *
 * The scope is a property of the documented reclaim rule, not of an asset, so it is derived from the declared test
 * modules rather than typed next to the asset: `tests` names the selections the choice can change, and `scopes` is
 * empty when none of them runs the documented rule - which is the honest way to say "this choice does not apply
 * here". A handoff that offered the choice for any other asset would be offering a setting that changes nothing.
 *
 * @param {object} entry a registered asset
 * @returns {{scopes: string[], tests: string[], default_source: string}}
 */
function armingScope(entry) {
  const tests = ((entry && entry.tests) || []).filter((id) => {
    const module = testModules.byId(id);
    return module && /^documented_reclaim_/.test(String(module.simulation || ""));
  });
  return {
    scopes: tests.length > 0 ? reclaim.ARMING_MODES.slice() : [],
    tests,
    // A run that names no scope runs the dataset's declaration; the engine reports that as the scope's source, so
    // the handoff states it instead of inventing a default of its own.
    default_source: "dataset"
  };
}

/** The registry as a document: what may be run, under which backtest, over which dataset, with which tests. */
function publicRegistry({ resolveAdapters = false } = {}) {
  return {
    schema_version: REGISTRY_VERSION,
    source: "backtester/lib/layer1_engine/registry.js",
    published_selection: false,
    published_selection_note:
      "This registry is not a selection. model_registry.js remains the only list a published selection, the Cloud " +
      "bundle, the run ledger or a comparison artefact iterates, and no fixture is added to it by this file.",
    research_registry: {
      id: modelRegistry.REGISTRY_VERSION,
      models: modelRegistry.MODEL_IDS.slice()
    },
    test_catalogue: testModules.MODULE_IDS.slice(),
    assets: listAssets().map((entry) => describeAsset(entry, { resolveAdapter: resolveAdapters }))
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The committed registrations.
//
// All three are fixtures with their own backtests, exactly as the demonstrations declared. Nothing published names
// them, and no research model is registered here: a research asset would need an executable rule set and an approved
// claim, and neither exists yet.
//
// The third is not a third currency. It is the first registered dataset that carries a tape and pre-setup levels, so
// it is where the two frozen path rules execute instead of reporting `blocked_on_history` - and it is what makes the
// extension seam checkable, because one of the modules it declares is not in the agreed catalogue.
// ---------------------------------------------------------------------------------------------------------------

registerAsset({
  key: "usd-engine-demo",
  asset: "USD",
  backtest: "usd-l1-engine-demo-synthetic",
  kind: "fixture",
  label: "Synthetic USD engine demonstration",
  adapter: () => require("../usd_layer1_backtester/demo_model").adapter,
  adapter_source: "backtester/lib/usd_layer1_backtester/demo_model.js",
  datasets: [
    {
      key: "standard",
      path: "backtester/fixtures/engine-demo/synthetic-dataset-v1.json",
      label: "Eight synthetic USD sessions, 05:00 London cutoff"
    }
  ],
  default_dataset: "standard",
  tests: testModules.MODULE_IDS.slice(),
  default_tests: testModules.MODULE_IDS.slice(),
  labels: { synthetic: true, published: false },
  note:
    "The fixture model is registered beside its runner and never in model_registry.js, so no published selection can " +
    "name it. All four committed test modules are declared because the USD fixture is the one that exercises all four " +
    "states, including the two that are blocked on a price tape this dataset does not carry."
});

registerAsset({
  key: "chf-engine-demo",
  asset: "CHF",
  backtest: "chf-l1-engine-demo-synthetic",
  kind: "fixture",
  label: "Synthetic CHF engine demonstration (second currency)",
  adapter: () => require("../layer1_chf/chf_demo_model").adapter,
  adapter_source: "backtester/lib/layer1_chf/chf_demo_model.js",
  datasets: [
    {
      key: "standard",
      path: "backtester/fixtures/engine-demo/second-currency-dataset-v1.json",
      label: "Eight synthetic CHF sessions, 08:00 Europe/Zurich cutoff"
    },
    {
      key: "dst",
      path: "backtester/fixtures/engine-demo/second-currency-dst-dataset-v1.json",
      label: "The same eight synthetic CHF sessions straddling both 2026 EU daylight-saving changes"
    }
  ],
  default_dataset: "standard",
  tests: ["four_markets"],
  default_tests: ["four_markets"],
  labels: { synthetic: true, published: false, second_currency: true },
  note:
    "One test selection, because the other three name USD markets in their titles: asking this asset for one of them " +
    "is refused rather than silently scored against markets the dataset never declared."
});

registerAsset({
  key: "usd-tape-demo",
  asset: "USD",
  backtest: "usd-l1-tape-demo-synthetic",
  kind: "fixture",
  label: "Synthetic USD tape demonstration (both frozen path rules executed)",
  adapter: () => require("./tape_demo_model").adapter,
  adapter_source: "backtester/lib/layer1_engine/tape_demo_model.js",
  datasets: [
    {
      key: "standard",
      path: "backtester/fixtures/engine-demo/trade-path-dataset-v1.json",
      label: "Two synthetic USD sessions carrying a pre-setup level ladder and a declared tape"
    }
  ],
  default_dataset: "standard",
  tests: ["l2l_full_5r", "l2l_half_3r", "extension_probe_half_3r"],
  default_tests: ["l2l_full_5r", "l2l_half_3r"],
  labels: { synthetic: true, published: false, tape_declared: true, extension_seam: true },
  note:
    "The only registered asset whose dataset carries `trade_paths`, so it is the only one on which the two frozen " +
    "path rules can execute rather than report `blocked_on_history`. Its default selection is the two agreed path " +
    "modules; `extension_probe_half_3r` is declared but not defaulted, because a module that asks a duplicate " +
    "question must be named before it runs and must never be part of what an unnamed run reports."
});

registerAsset({
  key: "usd-documented-l2l",
  asset: "USD",
  backtest: "usd-l1-documented-l2l-synthetic",
  kind: "fixture",
  label: "Documented L2L reclaim acceptance fixture (held, left, reclaimed)",
  adapter: () => require("./documented_l2l_model").adapter,
  adapter_source: "backtester/lib/layer1_engine/documented_l2l_model.js",
  datasets: [
    {
      key: "standard",
      path: "backtester/fixtures/engine-demo/documented-l2l-dataset-v1.json",
      label: "Two synthetic mornings with a declared ladder, grid point and closed-M5 reclaim sequence"
    }
  ],
  default_dataset: "standard",
  tests: ["l2l_documented_reclaim", "l2l_documented_half"],
  default_tests: ["l2l_documented_reclaim", "l2l_documented_half"],
  labels: { synthetic: true, published: false, documented_rule: true, acceptance_fixture: true },
  note:
    "The acceptance asset for the rule the owner stated: a closed M5 candle held, left and reclaimed a marked line; " +
    "a limit at that line; the next marked line as target; the stop at reward/5 (or reward/3 on the half grid). Its " +
    "two modules are declared extensions and are never part of the four-module default selection. The fixture declares " +
    "`arming: per_line`; the choice between one setup per pair and independent setups per line is not settled and is " +
    "reported with every documented result rather than assumed away."
});

module.exports = {
  REGISTRY_VERSION,
  RegistryRefused,
  registerAsset,
  registrationProblems,
  getAsset,
  requireAsset,
  datasetRegistration,
  resolveTests,
  resolveRun,
  armingScope,
  describeAsset,
  listAssets,
  publicRegistry
};
