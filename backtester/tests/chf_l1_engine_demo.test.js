"use strict";

/**
 * The second-currency engine demonstration, as tests.
 *
 * The claim under test is narrow and checkable: a currency that is not USD reaches the existing controller by
 * registration and adapters, and the engine refuses a dataset it could only have run by quietly falling back to the USD
 * markets. Nothing here is a second engine - every decision comes from
 * `backtester/lib/usd_layer1_backtester/backtest_controller.js` - and nothing here may be read as evidence about any CHF
 * model: the dataset says it is synthetic, the model is registered as a fixture and the saved record repeats both next
 * to the numbers.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const controller = require("../lib/usd_layer1_backtester/backtest_controller");
const store = require("../lib/usd_layer1_backtester/run_store");
const registry = require("../lib/usd_layer1_backtester/model_registry");
const contracts = require("../lib/usd_layer1_backtester/contracts");
const chf = require("../lib/layer1_chf/chf_demo_model");
const chfCli = require("../scripts/run_chf_l1_engine_demo");
const usdCli = require("../scripts/run_usd_l1_engine_demo");

const ROOT = path.join(__dirname, "..", "..");
const DATASET_REL = "backtester/fixtures/engine-demo/second-currency-dataset-v1.json";
const RECORD_REL = "backtester/fixtures/engine-demo/run-record-chf-v1.json";
const USD_DATASET_REL = "backtester/fixtures/engine-demo/synthetic-dataset-v1.json";
const CLI = path.join(ROOT, "backtester", "scripts", "run_chf_l1_engine_demo.js");
const CROSSES = ["EURCHF", "USDCHF", "GBPCHF", "XAUCHF"];

const dataset = JSON.parse(fs.readFileSync(path.join(ROOT, DATASET_REL), "utf8"));
const asSaved = (value) => JSON.parse(JSON.stringify(value));

/** The run the demonstration saves: the CHF fixture, the CHF adapter, and the one selection that is not USD-named. */
function runChf(overrides = {}) {
  return store.executeRun(Object.assign({
    dataset,
    datasetPath: DATASET_REL,
    adapter: chf.adapter,
    testModules: chfCli.DEFAULT_TESTS
  }, overrides));
}

function runCli(args) {
  const result = spawnSync(process.execPath, [CLI, ...args], { cwd: ROOT, encoding: "utf8" });
  return { status: result.status, doc: result.stdout ? JSON.parse(result.stdout) : null, stderr: result.stderr };
}


test("the CHF dataset and the CHF model are labelled synthetic and stay out of the USD registry", () => {
  assert.equal(dataset.asset, "CHF");
  assert.equal(dataset.synthetic, true);
  assert.equal(dataset.research_only, true);
  assert.equal(dataset.backtest.id, "chf-l1-engine-demo-synthetic");
  assert.equal(dataset.backtest.production, false);
  assert.equal(dataset.backtest.asset, "CHF");
  assert.match(dataset.labels.synthetic, /SYNTHETIC/);
  assert.match(dataset.labels.not_evidence, /production readiness/);
  assert.match(dataset.labels.second_currency, /the second currency, not the first/);

  // The dataset declares its own markets and its own signs; nothing about the USD matrix is inherited.
  const matrix = dataset.market_matrix;
  assert.equal(matrix.id, "chf-l1-synthetic-demo-matrix-v1");
  assert.equal(matrix.call_asset, "CHF");
  assert.equal(matrix.primary_market, "CHFIDX");
  assert.deepEqual(matrix.additional_markets, CROSSES);
  assert.equal(matrix.markets.length, 5);
  assert.deepEqual(matrix.markets.filter((market) => market.role === "primary").map((market) => market.key), ["CHFIDX"]);
  assert.deepEqual(
    matrix.markets.filter((market) => market.role !== "primary").map((market) => [market.key, market.usd_bullish_predicts]),
    CROSSES.map((key) => [key, "DOWN"])
  );
  assert.match(matrix.call_semantics.why_the_name_is_usd, /separate versioned change/);

  assert.equal(chf.adapter.fixtures, true);
  assert.equal(chf.adapter.kind, "fixture");
  assert.equal(chf.adapter.role, "fixture");
  assert.equal(chf.adapter.asset, "CHF");
  assert.equal(chf.adapter.dataset_contract.asset, "CHF");
  assert.equal(chf.adapter.dataset_contract.backtest, "chf-l1-engine-demo-synthetic");
  assert.match(chf.adapter.label, /not a research model/i);
  assert.match(chf.FIXTURE_NOTE, /^SYNTHETIC FIXTURE ONLY/);

  // The published registry owns every model a published selection may name; this fixture is not one of them.
  assert.equal(registry.MODEL_IDS.includes(chf.ID), false);
  assert.equal(registry.DEFAULT_SELECTION.includes(chf.ID), false);
  assert.equal(registry.CLOUD_SELECTION.includes(chf.ID), false);
  assert.equal(registry.getModel(chf.ID), null);
});


test("a CHF run binds its own asset, backtest, model, requirement set, dataset identity and period", () => {
  const record = runChf();
  const identity = record.identity;
  assert.equal(identity.asset, "CHF");
  assert.equal(identity.backtest.id, "chf-l1-engine-demo-synthetic");
  assert.equal(identity.backtest.synthetic, true);
  assert.equal(identity.backtest.production, false);
  assert.equal(identity.model.id, chf.ID);
  assert.equal(identity.model.version, chf.VERSION);
  assert.equal(identity.model.role, "fixture");
  assert.equal(identity.model.kind, "fixture");
  assert.equal(identity.model.fixture, true);
  assert.equal(identity.model.source, chf.SOURCE);
  assert.equal(identity.requirements.id, "chf-l1-engine-demo-inputs");
  assert.equal(identity.requirements.version, "v1");
  assert.equal(identity.requirements.contract_version, chf.INPUT_CONTRACT_VERSION);
  assert.deepEqual(identity.requirements.input_keys, [chf.SIGNAL_KEY, chf.GATE_KEY]);
  assert.equal(identity.dataset.path, DATASET_REL);
  assert.equal(identity.dataset.synthetic, true);
  assert.equal(identity.dataset.schema_version, dataset.schema_version);
  assert.match(identity.dataset.digest, /^[0-9a-f]{64}$/);
  assert.equal(identity.period.from, "2026-01-05");
  assert.equal(identity.period.to, "2026-01-14");
  assert.equal(identity.period.trading_days, 8);
  assert.equal(identity.period.dates.length, 8);
  assert.equal(identity.configuration.validation_mode, "structural");
  assert.deepEqual(identity.configuration.test_modules, ["four_markets"]);
  assert.deepEqual(identity.configuration.scoring, { claim: "proxy", published: false });
  assert.equal(identity.code.controller_version, controller.CONTROLLER_VERSION);
  assert.equal(identity.code.registry_version, registry.REGISTRY_VERSION);
  assert.equal(record.labels.synthetic, true);
  assert.deepEqual(record.labels.excluded_from, ["production_readiness", "collection_coverage", "historical_performance"]);
  // The id is the identity, not a timestamp: the same declaration cannot produce a second id.
  assert.equal(record.run_id, store.runIdFor(identity));
});

test("the existing controller executes the CHF adapter and scores the CHF matrix, not the USD markets", () => {
  const record = runChf();
  assert.equal(record.state, "completed");
  assert.equal(record.decisions.length, 8);
  assert.deepEqual(record.result.summary.statuses, { blocked: 0, allowed: 5, abstained: 3 });
  assert.equal(record.result.layer1.id, chf.ID);
  assert.equal(record.result.layer1.fixture, true);
  assert.deepEqual(record.result.summary.validation, {
    structural_accepted: 8,
    structural_blocked: 0,
    receipted_complete: 1,
    receipted_incomplete: 7
  });

  // What the call was scored against is the dataset's own matrix, named on the result.
  const matrix = record.result.test_configuration.market_matrix;
  assert.equal(matrix.id, "chf-l1-synthetic-demo-matrix-v1");
  assert.equal(matrix.primary_market, "CHFIDX");
  assert.deepEqual(matrix.additional_markets, CROSSES);
  assert.deepEqual(record.result.test_configuration.modules, ["four_markets"]);
  assert.deepEqual(record.result.test_configuration.scored_markets, CROSSES);
  assert.deepEqual(Object.keys(record.result.summary.markets), CROSSES);

  // No committed USD market key appears anywhere in the result, which is the failure this dataset could have had.
  const usdKeys = contracts.MARKETS.map((market) => market.key);
  const rendered = JSON.stringify(record.result.summary);
  for (const key of usdKeys) assert.equal(rendered.includes(`"${key}"`), false, `${key} is a USD market and must not be scored`);
  assert.deepEqual(usdKeys.slice().sort(), ["EURUSD", "XAUUSD", "NAS100", "BTCUSD"].sort());

  assert.deepEqual(record.result.summary.markets.EURCHF, {
    hit: 3, miss: 2, flat: 0, no_outcome: 0, no_call: 3, scored: 5, accuracy: 0.6, wilson_lower_95: 0.2307
  });
  assert.deepEqual(record.result.summary.markets.USDCHF, {
    hit: 3, miss: 1, flat: 1, no_outcome: 0, no_call: 3, scored: 4, accuracy: 0.75, wilson_lower_95: 0.3006
  });
  assert.deepEqual(record.result.summary.markets.GBPCHF, {
    hit: 1, miss: 4, flat: 0, no_outcome: 0, no_call: 3, scored: 5, accuracy: 0.2, wilson_lower_95: 0.0362
  });
  assert.deepEqual(record.result.summary.markets.XAUCHF, {
    hit: 3, miss: 1, flat: 0, no_outcome: 1, no_call: 3, scored: 4, accuracy: 0.75, wilson_lower_95: 0.3006
  });
  assert.deepEqual(record.result.summary.pooled, {
    hit: 10,
    miss: 8,
    flat: 1,
    no_outcome: 1,
    no_call: 12,
    scored: 18,
    accuracy: 0.5556,
    wilson_lower_95: 0.3372
  });
  assert.equal(record.result.summary.participation, 0.625);

  // A second currency does not borrow the USD candidate's claim: the proxy refusal says so in as many words.
  assert.equal(record.result.scoring.claim, "proxy");
  assert.equal(record.result.scoring.published, false);
  assert.match(record.result.scoring.reason, /can neither support nor borrow its claim/);
  assert.match(record.result.scoring.reason, /USD book and this run's asset is CHF/);

  // The seam is only honest if its assembled report is the controller's report field for field.
  const direct = controller.runBacktest({
    dataset,
    datasetPath: DATASET_REL,
    adapter: chf.adapter,
    testModules: chfCli.DEFAULT_TESTS,
    includeDecisions: true
  });
  assert.deepEqual(asSaved(Object.assign({}, record.result, { decisions: record.decisions })), asSaved(direct));
});

test("the CHF model abstains instead of borrowing a call, and an abstention is never scored as a miss", () => {
  const record = runChf();
  const byDate = new Map(record.decisions.map((decision) => [decision.date, decision]));

  const deadBand = byDate.get("2026-01-07");
  assert.equal(deadBand.status, "abstained");
  assert.equal(deadBand.call.direction, "NO_CALL");
  assert.equal(deadBand.call.conviction, null);
  assert.deepEqual(deadBand.call.missing_inputs, []);
  assert.match(deadBand.call.reason, /inside the declared \+\/-0\.15% dead band/);

  const missingSignal = byDate.get("2026-01-08");
  assert.equal(missingSignal.status, "abstained");
  assert.deepEqual(missingSignal.call.missing_inputs, [chf.SIGNAL_KEY]);
  assert.match(missingSignal.call.reason, /carries no saved chf_broad_d7_pct/);

  const closedGate = byDate.get("2026-01-09");
  assert.equal(closedGate.status, "abstained");
  assert.deepEqual(closedGate.call.missing_inputs, []);
  assert.match(closedGate.call.reason, /risk gate is closed/);
  // The signal that day was 0.71%, well outside the dead band: the closed gate alone is what stopped the call, so a
  // permitted-but-unwanted call is not silently turned into a directional one.
  assert.equal(closedGate.call.raw_score, null);

  for (const day of [deadBand, missingSignal, closedGate]) {
    assert.deepEqual(day.results, { EURCHF: "no_call", USDCHF: "no_call", GBPCHF: "no_call", XAUCHF: "no_call" });
  }

  // The five mornings that were called are the five the run reports as allowed, and their signs are the signal's.
  const called = record.decisions.filter((decision) => decision.status === "allowed");
  assert.deepEqual(called.map((decision) => [decision.date, decision.call.direction, decision.call.conviction]), [
    ["2026-01-05", "BULLISH", 1],
    ["2026-01-06", "BEARISH", 2],
    ["2026-01-12", "BULLISH", 3],
    ["2026-01-13", "BEARISH", 1],
    ["2026-01-14", "BULLISH", 2]
  ]);

  // The receipted gate refuses every morning whose stamps are date-only - all but 2026-01-12, whose two inputs carry
  // full instants before the cutoff. The gate is selective rather than blanket: it admits the one morning whose
  // provenance the dataset can support and discards the rest instead of publishing them under a label they cannot
  // carry.
  const strict = runChf({ validationMode: "receipted" });
  assert.deepEqual(strict.result.summary.statuses, { blocked: 7, allowed: 1, abstained: 0 });
  assert.equal(strict.result.summary.blocked_reasons.receipted_incomplete, 7);
  assert.deepEqual(
    strict.decisions.filter((decision) => decision.status === "blocked").map((decision) => decision.date),
    ["2026-01-05", "2026-01-06", "2026-01-07", "2026-01-08", "2026-01-09", "2026-01-13", "2026-01-14"]
  );
  const survivor = strict.decisions.find((decision) => decision.status === "allowed");
  assert.equal(survivor.date, "2026-01-12");
  assert.equal(survivor.validation.receipted.complete, true);
  assert.equal(survivor.call.direction, "BULLISH");
  assert.deepEqual(strict.result.summary.pooled, {
    hit: 2,
    miss: 1,
    flat: 1,
    no_outcome: 0,
    no_call: 0,
    scored: 3,
    accuracy: 0.6667,
    wilson_lower_95: 0.2077
  });
  assert.equal(
    strict.decisions.filter((decision) => decision.status === "blocked").every((decision) => decision.results === null),
    true
  );
});

test("the CHF model is a pure function whose gate permits a call and never sets its direction", () => {
  // A negative signal with a positive gate is BEARISH: the gate opened the door, the signal chose the side.
  const negative = chf.evaluate({ values: { [chf.SIGNAL_KEY]: -0.4, [chf.GATE_KEY]: 1.2 } });
  assert.equal(negative.direction, "BEARISH");
  assert.equal(negative.conviction, 2);
  assert.equal(negative.contract_state, "called");

  // The mirror image is BULLISH with a negative gate, so the gate's sign is not a second vote.
  const positive = chf.evaluate({ values: { [chf.SIGNAL_KEY]: 0.4, [chf.GATE_KEY]: -1.2 } });
  assert.equal(positive.direction, "BULLISH");
  assert.equal(positive.conviction, 2);

  // Missing values abstain in a declared order and name the input that is absent.
  assert.deepEqual(
    [chf.evaluate({}).contract_state, chf.evaluate({}).missing_inputs],
    ["missing_input", [chf.SIGNAL_KEY]]
  );
  assert.deepEqual(
    [chf.evaluate({ values: { [chf.SIGNAL_KEY]: 0.5 } }).contract_state, chf.evaluate({ values: { [chf.SIGNAL_KEY]: 0.5 } }).missing_inputs],
    ["missing_gate", [chf.GATE_KEY]]
  );
  assert.equal(chf.evaluate({ values: { [chf.SIGNAL_KEY]: 0.14, [chf.GATE_KEY]: 2 } }).contract_state, "dead_band");
  assert.equal(chf.evaluate({ values: { [chf.SIGNAL_KEY]: 0.8, [chf.GATE_KEY]: 0.24 } }).contract_state, "gate_neutral");

  // The same values always produce the same call: no clock, no file, no directory, no network.
  const values = { [chf.SIGNAL_KEY]: 0.62, [chf.GATE_KEY]: -0.3 };
  assert.deepEqual(chf.evaluate({ values }), chf.evaluate({ values: Object.assign({}, values) }));
  assert.equal(chf.evaluate({ values }).conviction, 3);
});

test("a CHF dataset that could only be scored against the USD markets is refused, not defaulted", () => {
  // The good fixture and the committed USD fixture both pass the shape test, so the refusal below is about the flaw.
  assert.deepEqual(controller.datasetMarketProblems(dataset), []);
  assert.deepEqual(
    controller.datasetMarketProblems(JSON.parse(fs.readFileSync(path.join(ROOT, USD_DATASET_REL), "utf8"))),
    []
  );

  const variants = [
    {
      label: "a CHF dataset with no market_matrix",
      mutate: (copy) => { delete copy.market_matrix; },
      expect: /declares asset CHF but carries no market_matrix/
    },
    {
      label: "a matrix that declares no markets",
      mutate: (copy) => { copy.market_matrix.markets = []; },
      expect: /declares no markets/
    },
    {
      label: "a matrix that declares only its primary market",
      mutate: (copy) => { copy.market_matrix.markets = copy.market_matrix.markets.filter((market) => market.role === "primary"); },
      expect: /declares only its primary market \(CHFIDX\)/
    },
    {
      label: "a scored market with no declared sign",
      mutate: (copy) => { delete copy.market_matrix.markets[1].usd_bullish_predicts; },
      expect: /market EURCHF declares usd_bullish_predicts undefined/
    },
    {
      label: "a scored market with a sign that is not a direction",
      mutate: (copy) => { copy.market_matrix.markets[1].usd_bullish_predicts = "FLAT"; },
      expect: /must declare UP or DOWN/
    },
    {
      label: "a scored market with no key",
      mutate: (copy) => { delete copy.market_matrix.markets[1].key; },
      expect: /carries no key/
    }
  ];

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "chf-demo-refuse-"));
  for (const variant of variants) {
    const copy = asSaved(dataset);
    variant.mutate(copy);

    const problems = controller.datasetMarketProblems(copy);
    assert.equal(problems.length > 0, true, `${variant.label} produced a problem`);
    assert.match(problems.join(" | "), variant.expect, variant.label);

    // Refused at pairing time: no progress event is produced, so no morning was read.
    let progress = 0;
    let refused = null;
    try {
      store.executeRun({
        dataset: copy,
        datasetPath: DATASET_REL,
        adapter: chf.adapter,
        testModules: chfCli.DEFAULT_TESTS,
        onProgress: () => { progress += 1; }
      });
    } catch (error) {
      refused = error;
    }
    assert.equal(refused && refused.name, "RunRefused", variant.label);
    assert.equal(refused.stage, "pre_execution", variant.label);
    assert.match(refused.problems.join(" | "), variant.expect, variant.label);
    assert.equal(progress, 0, `${variant.label} produced no progress event`);

    // Refused again at the execution entry, so a caller that skips the store cannot reach scoring either.
    assert.throws(
      () => controller.runBacktest({
        dataset: copy,
        datasetPath: DATASET_REL,
        adapter: chf.adapter,
        testModules: chfCli.DEFAULT_TESTS
      }),
      (error) => {
        assert.match(error.message, /the dataset cannot be scored:/);
        assert.match(error.message, variant.expect);
        return true;
      },
      variant.label
    );

    // And refused at the command line, with the offending fact in the printed document rather than a stack trace.
    const file = path.join(dir, "variant.json");
    fs.writeFileSync(file, JSON.stringify(copy, null, 2), "utf8");
    const cli = runCli(["--dataset", file]);
    assert.equal(cli.status, 1, variant.label);
    assert.equal(cli.doc.refused, true, variant.label);
    assert.match(cli.doc.problems.join(" | "), variant.expect, variant.label);
  }
  fs.rmSync(dir, { recursive: true, force: true });
});

test("the committed CHF record reopens, explains its mornings and still reproduces", () => {
  const committed = JSON.parse(fs.readFileSync(path.join(ROOT, RECORD_REL), "utf8"));
  assert.equal(RECORD_REL.startsWith("backtester/fixtures/engine-demo/"), true);
  assert.equal(committed.schema_version, store.RUN_RECORD_VERSION);
  assert.equal(committed.labels.synthetic, true);
  assert.deepEqual(committed.labels.excluded_from, ["production_readiness", "collection_coverage", "historical_performance"]);
  assert.equal(committed.identity.asset, "CHF");
  assert.equal(committed.identity.backtest.id, "chf-l1-engine-demo-synthetic");
  assert.equal(committed.identity.backtest.production, false);
  assert.equal(committed.identity.model.id, chf.ID);
  assert.equal(committed.identity.model.fixture, true);

  // Neither the USD research books nor the committed USD markets may appear on a second currency's record.
  const researchIds = new Set(["current", "challenger", "challenger_v1", "fixture_constant"]);
  assert.equal(committed.decisions.some((decision) => researchIds.has(decision.model)), false);
  assert.equal(JSON.stringify(committed).includes("usd-25-factor-research"), false);
  assert.equal(JSON.stringify(committed).includes("EURUSD"), false);
  assert.equal(JSON.stringify(committed).includes("XAUUSD"), false);

  const opened = store.openRunRecord({ file: path.join(ROOT, RECORD_REL), dataset });
  assert.equal(opened.reopen.identity_reproduces, true);
  assert.equal(opened.reopen.dataset_digest_matches, true);
  assert.equal(opened.reopen.model, chf.ID);
  assert.equal(opened.summary.pooled.accuracy, 0.5556);
  assert.equal(opened.result.scoring.published, false);

  const abstained = opened.explanationFor("2026-01-08");
  assert.equal(abstained.labelled, "synthetic");
  assert.equal(abstained.status, "abstained");
  assert.deepEqual(abstained.missing_inputs, [chf.SIGNAL_KEY]);
  assert.deepEqual(abstained.market_results, { EURCHF: "no_call", USDCHF: "no_call", GBPCHF: "no_call", XAUCHF: "no_call" });
  const called = opened.explanationFor("2026-01-05");
  assert.equal(called.direction, "BULLISH");
  assert.deepEqual(called.market_results, { EURCHF: "hit", USDCHF: "hit", GBPCHF: "hit", XAUCHF: "hit" });
  assert.equal(opened.explanationFor("2026-01-10"), null);

  // The committed record is the engine's current output: a change to the controller, the model or the dataset
  // regenerates it instead of leaving a story that no longer reproduces.
  const fresh = runChf();
  assert.equal(fresh.run_id, committed.run_id);
  assert.deepEqual(asSaved(fresh.decisions), asSaved(committed.decisions));
  assert.deepEqual(asSaved(fresh.result), asSaved(committed.result));
});

test("the CHF command line runs, repeats and reopens, and defaults to the CHF fixture", () => {
  // The defaults are the whole onboarding story: a second currency supplies an adapter and a dataset, nothing else.
  assert.equal(chfCli.DEFAULT_DATASET, DATASET_REL);
  assert.equal(chfCli.DEFAULT_TESTS, "four_markets");
  assert.notEqual(chfCli.DEFAULT_DATASET, usdCli.DEFAULT_DATASET);
  assert.equal(fs.existsSync(path.join(ROOT, chfCli.DEFAULT_DATASET)), true);

  const repeat = runCli(["--repeat"]);
  assert.equal(repeat.status, 0);
  assert.equal(repeat.doc.repeatable, true);
  assert.equal(repeat.doc.same_run_id, true);

  const run = runCli([]);
  assert.equal(run.status, 0);
  assert.equal(run.doc.state, "completed");
  assert.equal(run.doc.asset, "CHF");
  assert.equal(run.doc.model.id, chf.ID);
  assert.equal(run.doc.backtest.id, "chf-l1-engine-demo-synthetic");
  assert.equal(run.doc.dataset.path, DATASET_REL);
  assert.deepEqual(run.doc.configuration.test_modules, ["four_markets"]);
  assert.equal(run.doc.run_id, repeat.doc.first_run_id);
  assert.equal(run.doc.progress.completed, 8);
  assert.equal(run.doc.summary.pooled.accuracy, 0.5556);
  assert.deepEqual(Object.keys(run.doc.summary.markets), CROSSES);

  const reopen = runCli(["--reopen", path.join(ROOT, RECORD_REL)]);
  assert.equal(reopen.status, 0);
  assert.equal(reopen.doc.reopen.complete, true);
  assert.equal(reopen.doc.trading_days.length, 8);

  // `--save` is the documented way to regenerate the committed record, so it has to produce it, not merely run.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "chf-demo-save-"));
  const saved = path.join(dir, "run-record-chf-v1.json");
  const save = runCli(["--save", saved]);
  assert.equal(save.status, 0);
  const written = JSON.parse(fs.readFileSync(saved, "utf8"));
  const committed = JSON.parse(fs.readFileSync(path.join(ROOT, RECORD_REL), "utf8"));
  assert.equal(written.run_id, committed.run_id);
  assert.deepEqual(asSaved(written.decisions), asSaved(committed.decisions));
  assert.deepEqual(asSaved(written.result), asSaved(committed.result));
  fs.rmSync(dir, { recursive: true, force: true });

  const help = runCli(["--help"]);
  assert.equal(help.status, 0);
  assert.match(help.doc.usage, /--tests/);
  assert.match(help.doc.usage, /second-currency-dataset-v1\.json/);
});
