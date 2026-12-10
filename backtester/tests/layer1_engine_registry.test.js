"use strict";

/**
 * The declaration seam, as tests.
 *
 * The claim under test is narrow: a currency reaches the engine by being *registered*, and the registration cannot
 * relabel what the dataset already declares. These tests read the registry, resolve the two committed demonstrations
 * through it, and check that the record each declaration produces is the record that is committed - byte for byte, since
 * the whole point of a registration-driven run is that the declaration, not a remembered command line, produced it.
 *
 * Two tests deliberately register an asset that lies about its dataset. They are the last tests in this file because the
 * registry is process-local and there is no unregister: `node --test` gives each file its own process, so a probe left
 * behind cannot reach another file's assertions.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const registry = require("../lib/layer1_engine/registry");
const store = require("../lib/usd_layer1_backtester/run_store");
const chf = require("../lib/layer1_chf/chf_demo_model");
const cli = require("../scripts/run_l1_engine");

const ROOT = path.join(__dirname, "..", "..");
const CLI = path.join(ROOT, "backtester", "scripts", "run_l1_engine.js");
const USD_RECORD = "backtester/fixtures/engine-demo/run-record-v1.json";
const CHF_RECORD = "backtester/fixtures/engine-demo/run-record-chf-v1.json";
const CHF_DATASET = "backtester/fixtures/engine-demo/second-currency-dataset-v1.json";
const asSaved = (value) => JSON.parse(JSON.stringify(value));

function runCli(args) {
  const result = spawnSync(process.execPath, [CLI, ...args], { cwd: ROOT, encoding: "utf8" });
  return { status: result.status, doc: result.stdout ? JSON.parse(result.stdout) : null, stderr: result.stderr };
}

test("the registry lists every registered asset, their datasets and their test selections", () => {
  const listed = registry.publicRegistry();
  assert.equal(listed.schema_version, registry.REGISTRY_VERSION);
  assert.equal(listed.source, "backtester/lib/layer1_engine/registry.js");
  // The listing says it is not a selection, in its own body, so it cannot be mistaken for one.
  assert.equal(listed.published_selection, false);
  assert.match(listed.published_selection_note, /model_registry\.js remains the only list/);
  assert.deepEqual(listed.test_catalogue, [
    "dxy_direction_broker_cfd",
    "four_markets",
    "l2l_full_5r",
    "l2l_half_3r"
  ]);
  assert.deepEqual(listed.assets.map((entry) => entry.key), [
    "usd-engine-demo",
    "chf-engine-demo",
    "usd-tape-demo",
    "usd-documented-l2l"
  ]);

  const [usd, chfEntry, tape] = listed.assets;
  assert.deepEqual(
    [usd.asset, usd.backtest, usd.kind, usd.research, usd.fixture, usd.default_dataset],
    ["USD", "usd-l1-engine-demo-synthetic", "fixture", false, true, "standard"]
  );
  assert.deepEqual(usd.datasets.map((dataset) => dataset.key), ["standard"]);
  assert.deepEqual(usd.tests, ["dxy_direction_broker_cfd", "four_markets", "l2l_full_5r", "l2l_half_3r"]);
  assert.deepEqual(
    [chfEntry.asset, chfEntry.backtest, chfEntry.default_dataset],
    ["CHF", "chf-l1-engine-demo-synthetic", "standard"]
  );
  assert.deepEqual(chfEntry.datasets.map((dataset) => dataset.key), ["standard", "dst"]);
  assert.deepEqual(chfEntry.tests, ["four_markets"]);

  // The third registration is the only one that declares a tape, and the extension module it names is declared
  // without being defaulted: an unnamed run of it must still be the two agreed path modules.
  assert.deepEqual(
    [tape.asset, tape.backtest, tape.default_dataset, tape.kind],
    ["USD", "usd-l1-tape-demo-synthetic", "standard", "fixture"]
  );
  assert.deepEqual(tape.datasets.map((dataset) => dataset.key), ["standard"]);
  assert.deepEqual(tape.tests, ["l2l_full_5r", "l2l_half_3r", "extension_probe_half_3r"]);
  assert.deepEqual(tape.default_tests, ["l2l_full_5r", "l2l_half_3r"]);
  assert.equal(tape.labels.extension_seam, true);
  assert.equal(tape.labels.tape_declared, true);

  // Every declared dataset is a file that exists, so a listing cannot name mornings it cannot read.
  for (const entry of listed.assets) {
    for (const dataset of entry.datasets) assert.equal(fs.existsSync(path.join(ROOT, dataset.path)), true, dataset.path);
    assert.equal(entry.labels.synthetic, true);
    assert.equal(entry.labels.published, false);
  }

  // A listing names where the model would be loaded from without executing it, and names the model itself when asked.
  assert.deepEqual(usd.adapter, { source: "backtester/lib/usd_layer1_backtester/demo_model.js" });
  const resolved = registry.publicRegistry({ resolveAdapters: true });
  assert.deepEqual(
    resolved.assets.map((entry) => [entry.key, entry.adapter.id, entry.adapter.version]),
    [
      ["usd-engine-demo", "usd-l1-synthetic-demo-model", "usd-l1-synthetic-demo-model-v1"],
      ["chf-engine-demo", "chf-l1-synthetic-demo-model", "chf-l1-synthetic-demo-model-v1"],
      ["usd-tape-demo", "usd-l1-tape-demo-model", "usd-l1-tape-demo-model-v1"],
      ["usd-documented-l2l", "usd-l1-documented-l2l-model", "usd-l1-documented-l2l-model-v1"]
    ]
  );
});

test("a declaration resolves into a runnable pairing, and no command line supplies a default asset", () => {
  const usd = registry.resolveRun({ asset: "usd-engine-demo" });
  assert.deepEqual([usd.asset, usd.backtest, usd.dataset_key, usd.fixture, usd.research], [
    "USD",
    "usd-l1-engine-demo-synthetic",
    "standard",
    true,
    false
  ]);
  assert.equal(usd.dataset_path, "backtester/fixtures/engine-demo/synthetic-dataset-v1.json");
  // Nothing was asked for and the asset's default is the catalogue's own, so the record keeps the defaulted spelling.
  assert.equal(usd.test_selection_defaulted, true);
  assert.equal(usd.run_tests, null);
  assert.equal(usd.requested_tests, null);

  // Naming the same selection explicitly is not the same record, and the resolution keeps the two apart.
  const explicit = registry.resolveRun({ asset: "usd-engine-demo", tests: "four_markets" });
  assert.deepEqual(explicit.tests, ["four_markets"]);
  assert.deepEqual(explicit.run_tests, ["four_markets"]);
  assert.equal(explicit.test_selection_defaulted, false);

  // A second currency registers a second dataset, so asking for it by key changes only the mornings.
  const standard = registry.resolveRun({ asset: "chf-engine-demo" });
  const dst = registry.resolveRun({ asset: "chf-engine-demo", dataset: "dst" });
  assert.equal(standard.dataset_path, CHF_DATASET);
  assert.equal(dst.dataset_path, "backtester/fixtures/engine-demo/second-currency-dst-dataset-v1.json");
  assert.equal(dst.dataset.asset, "CHF");
  assert.match(dst.dataset.session_contract.dst_rule, /never resolved from a fixed hour count/);
  assert.equal(dst.dataset.sessions.length, 8);
  assert.deepEqual([standard.backtest, dst.backtest], ["chf-l1-engine-demo-synthetic", "chf-l1-engine-demo-synthetic"]);

  // There is no default asset anywhere in the seam: the CLI refuses rather than picking one.
  const refused = runCli([]);
  assert.equal(refused.status, 1);
  assert.equal(refused.doc.code, "asset_not_named");
  assert.match(refused.doc.problems[0], /A default would answer/);
  assert.throws(() => cli.resolve({}), (error) => error.code === "asset_not_named" && error.stage === "arguments");
});

test("the two committed records reproduce from their declarations, field for field", () => {
  // If a declaration-driven run could not rebuild a committed record, the record would be evidence for a command line
  // nobody wrote down rather than for the engine. This is the check that keeps that from drifting.
  const cases = [
    { asset: "usd-engine-demo", record: USD_RECORD, run_id: "e6fb57611ce722c0" },
    { asset: "chf-engine-demo", record: CHF_RECORD, run_id: "eee618cd679843d9" }
  ];
  for (const entry of cases) {
    const declaration = cli.resolve({ asset: entry.asset });
    const fresh = cli.execute(declaration, {});
    const committed = JSON.parse(fs.readFileSync(path.join(ROOT, entry.record), "utf8"));
    assert.equal(fresh.run_id, committed.run_id, entry.asset);
    assert.equal(fresh.run_id, entry.run_id, entry.asset);
    assert.deepEqual(asSaved(fresh.identity), asSaved(committed.identity), entry.asset);
    assert.deepEqual(asSaved(fresh.result), asSaved(committed.result), entry.asset);
    assert.deepEqual(asSaved(fresh.decisions), asSaved(committed.decisions), entry.asset);
    assert.equal(JSON.stringify(asSaved(fresh)), JSON.stringify(asSaved(committed)), `${entry.asset} is byte for byte`);
  }

  // The CHF record is the one a second currency produced, so it cannot carry a USD market, a research book or a
  // published claim - the three ways a registration could have quietly borrowed the first currency's result.
  const committed = JSON.parse(fs.readFileSync(path.join(ROOT, CHF_RECORD), "utf8"));
  for (const key of ["EURUSD", "XAUUSD", "NAS100", "BTCUSD"]) {
    assert.equal(JSON.stringify(committed.decisions).includes(`"${key}"`), false, key);
  }
  assert.equal(committed.identity.model.fixture, true);
  assert.equal(committed.result.scoring.published, false);
});

test("the command line refuses what the registry does not declare, and never invents a pairing", () => {
  const refusals = [
    {
      args: ["--asset", "nope"],
      code: "asset_unknown",
      expect: /no asset is registered under "nope"/
    },
    {
      args: ["--asset", "chf-engine-demo", "--dataset", "backtester/fixtures/engine-demo/synthetic-dataset-v1.json"],
      code: "dataset_unregistered",
      expect: /does not register a dataset/
    },
    {
      args: ["--asset", "chf-engine-demo", "--tests", "l2l_full_5r"],
      code: "test_module_undeclared",
      expect: /does not declare the test module "l2l_full_5r"/
    },
    {
      args: ["--open", "does-not-exist"],
      code: "record_missing",
      expect: /no saved run record at/
    }
  ];
  for (const refusal of refusals) {
    const result = runCli(refusal.args);
    assert.equal(result.status, 1, refusal.args.join(" "));
    assert.equal(result.doc.ok, false);
    assert.equal(result.doc.refused, true);
    assert.equal(result.doc.code, refusal.code);
    assert.match(result.doc.problems.join(" | "), refusal.expect);
  }

  // An unknown option is an argument error - exit 2 - and not a refusal, because nothing was asked for that could be
  // refused: the command did not understand the question.
  const unknown = runCli(["--bogus"]);
  assert.equal(unknown.status, 2);
  assert.equal(unknown.doc.refused, false);
  assert.match(unknown.doc.error, /unexpected option: --bogus/);

  // The listing and the help are the two things that need no asset, and both exit 0.
  const listed = runCli(["--list", "--adapters"]);
  assert.equal(listed.status, 0);
  assert.deepEqual(listed.doc.registry.assets.map((entry) => entry.adapter.id), [
    "usd-l1-synthetic-demo-model",
    "chf-l1-synthetic-demo-model",
    "usd-l1-tape-demo-model",
    "usd-l1-documented-l2l-model"
  ]);
  const help = runCli(["--help"]);
  assert.equal(help.status, 0);
  assert.match(help.doc.usage, /--asset <key>/);
  assert.match(help.doc.usage, /--analyse <id\|path>/);
  assert.match(help.doc.usage, /--compare <a>/);
});

test("a registration cannot relabel a dataset or a result, and a broken declaration is refused before it joins", () => {
  // Shape first, as a pure function: an integrator sees everything wrong with a declaration at once.
  const empty = registry.registrationProblems({});
  assert.equal(empty.length, 10);
  assert.match(empty.join(" | "), /carries no key/);
  assert.match(empty.join(" | "), /carries no tests/);

  const flawed = registry.registrationProblems({
    key: "Probe",
    asset: "usd",
    backtest: "probe-backtest",
    kind: "demo",
    label: "a probe",
    adapter: () => chf.adapter,
    adapter_source: "backtester/lib/layer1_chf/chf_demo_model.js",
    datasets: [],
    default_dataset: "standard",
    tests: ["not_a_module"]
  });
  assert.match(flawed.join(" | "), /is not a lowercase registry key/);
  assert.match(flawed.join(" | "), /must be declared in upper case/);
  assert.match(flawed.join(" | "), /is not one of research, fixture/);
  assert.match(flawed.join(" | "), /registers no dataset/);
  assert.match(flawed.join(" | "), /not_a_module" is not in the committed catalogue/);
  assert.equal(registry.getAsset("Probe"), null);

  // A key names one asset, so a second registration under an existing key is refused rather than shadowing it.
  assert.throws(
    () =>
      registry.registerAsset({
        key: "usd-engine-demo",
        asset: "USD",
        backtest: "usd-l1-engine-demo-synthetic",
        kind: "fixture",
        label: "a second USD",
        adapter: () => chf.adapter,
        adapter_source: "backtester/lib/layer1_chf/chf_demo_model.js",
        datasets: [{ key: "standard", path: CHF_DATASET }],
        default_dataset: "standard",
        tests: ["four_markets"]
      }),
    (error) => {
      assert.equal(error.name, "RegistryRefused");
      assert.equal(error.code, "registration_refused");
      assert.equal(error.stage, "registration");
      assert.match(error.problems.join(" | "), /is already registered by USD; a key names one asset/);
      return true;
    }
  );

  // The seam that matters: a registration may point at any dataset it likes, and the dataset still wins. Here an asset
  // claims the CHF mornings are USD; resolution refuses instead of running it under the wrong asset.
  const probe = (key, asset, backtest) =>
    registry.registerAsset({
      key,
      asset,
      backtest,
      kind: "fixture",
      label: "SYNTHETIC FIXTURE ONLY: a registration probe, never a run",
      adapter: () => chf.adapter,
      adapter_source: "backtester/lib/layer1_chf/chf_demo_model.js",
      datasets: [{ key: "standard", path: CHF_DATASET }],
      default_dataset: "standard",
      tests: ["four_markets"],
      labels: { synthetic: true, published: false }
    });
  probe("relabel-asset-probe", "USD", "chf-l1-engine-demo-synthetic");
  probe("relabel-backtest-probe", "CHF", "usd-l1-engine-demo-synthetic");

  assert.throws(
    () => registry.resolveRun({ asset: "relabel-asset-probe" }),
    (error) => {
      assert.equal(error.code, "pairing_refused");
      assert.equal(error.stage, "resolution");
      assert.match(error.problems.join(" | "), /declares the asset USD but the dataset .* declares CHF/);
      assert.match(error.problems.join(" | "), /a registration may not relabel a dataset/);
      return true;
    }
  );
  assert.throws(
    () => registry.resolveRun({ asset: "relabel-backtest-probe" }),
    (error) => {
      assert.equal(error.code, "pairing_refused");
      assert.match(error.problems.join(" | "), /a registration may not relabel a result/);
      return true;
    }
  );

  // The probes are registered - there is no unregister - so this file states that they are, and that a run of either is
  // refused rather than silently producing a record.
  assert.deepEqual(registry.listAssets().map((entry) => entry.key).slice(-2), ["relabel-asset-probe", "relabel-backtest-probe"]);
});

