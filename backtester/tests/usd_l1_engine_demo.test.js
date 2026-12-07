"use strict";

/**
 * The end-to-end engine demonstration, as tests.
 *
 * These tests are the demonstration's own record: a labelled synthetic dataset, a separately registered test
 * fixture and the existing controller, run from selection to a saved, reopened result. Nothing here is a second
 * engine - every decision comes from `backtester/lib/usd_layer1_backtester/backtest_controller.js` - and nothing
 * here may be read as evidence about the USD model: the dataset says it is synthetic, the record says it is
 * synthetic and the summary is a proxy measurement that is never published.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const controller = require("../lib/usd_layer1_backtester/backtest_controller");
const demo = require("../lib/usd_layer1_backtester/demo_model");
const store = require("../lib/usd_layer1_backtester/run_store");
const registry = require("../lib/usd_layer1_backtester/model_registry");

const ROOT = path.join(__dirname, "..", "..");
const DATASET_REL = "backtester/fixtures/engine-demo/synthetic-dataset-v1.json";
const RECORD_REL = "backtester/fixtures/engine-demo/run-record-v1.json";
const CLI = path.join(ROOT, "backtester", "scripts", "run_usd_l1_engine_demo.js");
const PRODUCTION_BACKTEST = "usd-25-factor-research";

const dataset = JSON.parse(fs.readFileSync(path.join(ROOT, DATASET_REL), "utf8"));
const asSaved = (value) => JSON.parse(JSON.stringify(value));

function runDemo(overrides = {}) {
  return store.executeRun(Object.assign({ dataset, datasetPath: DATASET_REL, adapter: demo.adapter }, overrides));
}

function runCli(args) {
  const result = spawnSync(process.execPath, [CLI, ...args], { cwd: ROOT, encoding: "utf8" });
  return { status: result.status, doc: result.stdout ? JSON.parse(result.stdout) : null, stderr: result.stderr };
}

function countingAdapter() {
  const counter = { calls: 0 };
  const adapter = Object.assign({}, demo.adapter, {
    evaluate: (payload) => {
      counter.calls += 1;
      return demo.evaluate(payload);
    }
  });
  return { adapter, counter };
}

test("the dataset and the model are labelled synthetic and stay out of the published registry", () => {
  assert.equal(dataset.synthetic, true);
  assert.equal(dataset.asset, "USD");
  assert.equal(dataset.backtest.production, false);
  assert.match(dataset.backtest.id, /engine-demo/);
  assert.match(dataset.labels.synthetic, /SYNTHETIC/);
  assert.match(dataset.labels.not_evidence, /production readiness/);

  assert.equal(demo.adapter.fixtures, true);
  assert.equal(demo.adapter.kind, "fixture");
  assert.equal(demo.adapter.role, "fixture");
  assert.equal(demo.adapter.dataset_contract.synthetic, true);
  assert.match(demo.adapter.label, /not a research model/i);

  // The published registry owns every model a published selection may name; this fixture is not one of them.
  assert.equal(registry.MODEL_IDS.includes(demo.ID), false);
  assert.equal(registry.DEFAULT_SELECTION.includes(demo.ID), false);
  assert.equal(registry.CLOUD_SELECTION.includes(demo.ID), false);
  assert.equal(registry.getModel(demo.ID), null);
});


test("a run binds its asset, backtest, model, requirement set, dataset identity and period", () => {
  const record = runDemo();
  const identity = record.identity;
  assert.equal(identity.asset, "USD");
  assert.equal(identity.backtest.id, "usd-l1-engine-demo-synthetic");
  assert.equal(identity.backtest.synthetic, true);
  assert.equal(identity.backtest.production, false);
  assert.equal(identity.model.id, demo.ID);
  assert.equal(identity.model.version, demo.VERSION);
  assert.equal(identity.model.role, "fixture");
  assert.equal(identity.model.kind, "fixture");
  assert.equal(identity.model.fixture, true);
  assert.equal(identity.requirements.id, "usd-l1-engine-demo-inputs");
  assert.equal(identity.requirements.version, "v1");
  assert.equal(identity.requirements.contract_version, demo.INPUT_CONTRACT_VERSION);
  assert.deepEqual(identity.requirements.input_keys, [demo.SIGNAL_KEY, demo.WARMUP_KEY]);
  assert.equal(identity.dataset.path, DATASET_REL);
  assert.equal(identity.dataset.synthetic, true);
  assert.match(identity.dataset.digest, /^[0-9a-f]{64}$/);
  assert.equal(identity.period.from, "2025-12-01");
  assert.equal(identity.period.to, "2025-12-10");
  assert.equal(identity.period.trading_days, 8);
  assert.equal(identity.period.dates.length, 8);
  assert.equal(identity.configuration.validation_mode, "structural");
  assert.deepEqual(identity.configuration.scoring, { claim: "proxy", published: false });
  assert.equal(identity.configuration.test_modules.length, 4);
  assert.equal(identity.code.controller_version, controller.CONTROLLER_VERSION);
  assert.equal(identity.code.registry_version, registry.REGISTRY_VERSION);
  assert.equal(record.labels.synthetic, true);
  assert.deepEqual(record.labels.excluded_from, ["production_readiness", "collection_coverage", "historical_performance"]);
  // The id is the identity, not a timestamp: the same declaration cannot produce a second id.
  assert.equal(record.run_id, store.runIdFor(identity));
});

test("the controller executes the registered test model, and the run's report is the controller's own", () => {
  const record = runDemo();
  assert.equal(record.state, "completed");
  assert.equal(record.decisions.length, 8);
  assert.deepEqual(record.result.summary.statuses, { blocked: 0, allowed: 5, abstained: 3 });
  assert.deepEqual(record.result.window, { from: "2025-12-01", to: "2025-12-10", requested_dates: 8 });
  assert.equal(record.result.layer1.id, demo.ID);
  assert.equal(record.result.layer1.fixture, true);
  assert.equal(record.result.summary.pooled.accuracy, 0.8889);

  // The seam is only honest if its assembled report is the controller's report field for field.
  const direct = controller.runBacktest({
    dataset,
    datasetPath: DATASET_REL,
    adapter: demo.adapter,
    includeDecisions: true
  });
  assert.deepEqual(asSaved(Object.assign({}, record.result, { decisions: record.decisions })), asSaved(direct));
});

test("progress is recorded per trading day and the final state is completed", () => {
  const seen = [];
  const record = runDemo({ onProgress: (event) => { event.status = "tampered"; seen.push(event); } });
  assert.equal(seen.length, 8);
  assert.deepEqual(record.progress.events.map((event) => event.index), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(
    record.progress.events.map((event) => event.date),
    record.decisions.map((decision) => decision.date)
  );
  assert.deepEqual(
    record.progress.events.map((event) => event.status),
    record.decisions.map((decision) => decision.status)
  );
  // A caller that edits its copy of the event cannot rewrite the record.
  assert.equal(record.progress.events.some((event) => event.status === "tampered"), false);
  assert.equal(record.progress.expected, 8);
  assert.equal(record.progress.completed, 8);
  assert.equal(record.progress.cancelled, null);
  assert.equal(record.decisions_complete, true);
  assert.match(record.note, /completed 8 of 8 trading days/);
});

test("cancellation leaves an honest cancelled state with no published summary", () => {
  const abort = new AbortController();
  const record = runDemo({
    onProgress: (event) => { if (event.completed >= 3) abort.abort(); },
    signal: abort.signal
  });
  assert.equal(record.state, "cancelled");
  assert.equal(record.decisions.length, 3);
  assert.deepEqual(record.progress.cancelled, { at_index: 3, date: "2025-12-04", completed: 3, expected: 8 });
  assert.equal(record.progress.completed, 3);
  assert.equal(record.progress.expected, 8);
  assert.equal(record.result, null);
  assert.equal(record.decisions_complete, false);
  assert.match(record.note, /cancelled after 3 of 8 trading days/);
  assert.match(record.note, /no summary is published from a partial run/);
  assert.deepEqual(record.decisions.map((decision) => decision.date), ["2025-12-01", "2025-12-02", "2025-12-03"]);

  // The cancelled state survives a save and a reopen rather than being remembered as a finished run.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "engine-demo-cancel-"));
  store.saveRunRecord(record, { root: dir, runDir: "." });
  const reopened = store.openRunRecord({ runId: record.run_id, root: dir, runDir: "." });
  assert.equal(reopened.state, "cancelled");
  assert.equal(reopened.summary, null);
  assert.equal(reopened.reopen.complete, false);
  assert.deepEqual(reopened.progress.cancelled, record.progress.cancelled);
});

test("trading-day boundaries, warm-up and missing inputs follow the model's declared contract", () => {
  // The boundary is the controller's: a Saturday morning is refused before any model is called.
  const weekend = controller.validateSnapshot(
    {
      date: "2025-12-06",
      cutoff_at_utc: "2025-12-06T05:00:00.000Z",
      values: dataset.sessions[4].saved_inputs,
      input_meta: dataset.sessions[4].input_meta,
      source_legend: dataset.input_source_legend
    },
    demo.adapter
  );
  assert.equal(weekend.accepted, false);
  assert.deepEqual(weekend.reasons.map((reason) => reason.code), ["weekend_session"]);

  // A requested Saturday is never invented into the run: it is reported as absent from the dataset.
  const counting = countingAdapter();
  const weekendRun = store.executeRun({ dataset, adapter: counting.adapter, dates: ["2025-12-06"] });
  assert.equal(counting.counter.calls, 0);
  assert.equal(weekendRun.decisions[0].status, "blocked");
  assert.deepEqual(weekendRun.decisions[0].validation.reasons.map((reason) => reason.code), ["not_in_dataset"]);

  const record = runDemo();
  const byDate = new Map(record.decisions.map((decision) => [decision.date, decision]));

  const warmup = byDate.get("2025-12-01");
  assert.equal(warmup.status, "abstained");
  assert.equal(warmup.call.direction, "NO_CALL");
  assert.deepEqual(warmup.call.missing_inputs, [demo.WARMUP_KEY]);
  assert.match(warmup.call.reason, /warm-?up|prior trading days/);

  const missing = byDate.get("2025-12-05");
  assert.equal(missing.status, "abstained");
  assert.deepEqual(missing.call.missing_inputs, [demo.SIGNAL_KEY]);
  assert.match(missing.call.reason, /carries no saved broad_dollar_d5_pct/);

  const deadBand = byDate.get("2025-12-04");
  assert.equal(deadBand.status, "abstained");
  assert.deepEqual(deadBand.call.missing_inputs, []);
  assert.match(deadBand.call.reason, /dead band/);

  // An abstention is scored as no_call for every market rather than as a miss.
  for (const day of [warmup, missing, deadBand]) {
    assert.deepEqual(Object.values(day.results), ["no_call", "no_call", "no_call", "no_call"]);
  }

  // The receipted gate refuses every morning of this dataset, because the fixture's stamps are date-only - the
  // same honest answer the committed panel gets. The call the model did make is discarded, not published.
  const strict = store.executeRun({ dataset, adapter: demo.adapter, validationMode: "receipted" });
  assert.deepEqual(strict.result.summary.statuses, { blocked: 8, allowed: 0, abstained: 0 });
  assert.equal(strict.result.summary.blocked_reasons.receipted_incomplete, 8);
  assert.equal(strict.result.summary.pooled.scored, 0);
  assert.equal(strict.decisions.every((decision) => decision.results === null), true);
  assert.equal(record.result.summary.validation.structural_accepted, 8);
});

test("saved results reopen with their identity and a per-day explanation", () => {
  const record = runDemo();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "engine-demo-open-"));
  const saved = store.saveRunRecord(record, { root: dir, runDir: "runs" });
  assert.match(saved, /runs[\\/][0-9a-f]{16}\.json$/);

  const opened = store.openRunRecord({ runId: record.run_id, root: dir, runDir: "runs", dataset });
  assert.equal(opened.state, "completed");
  assert.equal(opened.reopen.complete, true);
  assert.equal(opened.reopen.identity_reproduces, true);
  assert.equal(opened.reopen.dataset_digest_matches, true);
  assert.equal(opened.reopen.backtest, "usd-l1-engine-demo-synthetic");
  assert.equal(opened.reopen.model, demo.ID);
  assert.equal(opened.labels.synthetic, true);
  assert.deepEqual(opened.decisions, asSaved(record.decisions));
  assert.deepEqual(opened.summary, asSaved(record.result.summary));

  const called = opened.explanationFor("2025-12-02");
  assert.equal(called.labelled, "synthetic");
  assert.equal(called.status, "allowed");
  assert.equal(called.direction, "BULLISH");
  assert.equal(called.conviction, 2);
  assert.equal(called.raw_score, 0.42);
  assert.match(called.reason, /outside the declared/);
  assert.equal(called.validation.accepted, true);
  assert.deepEqual(called.validation.reason_codes, []);
  assert.deepEqual(called.market_results, { EURUSD: "hit", XAUUSD: "hit", NAS100: "hit", BTCUSD: "hit" });

  const abstained = opened.explanationFor("2025-12-01");
  assert.equal(abstained.status, "abstained");
  assert.deepEqual(abstained.missing_inputs, [demo.WARMUP_KEY]);
  assert.deepEqual(abstained.market_results, {
    EURUSD: "no_call",
    XAUUSD: "no_call",
    NAS100: "no_call",
    BTCUSD: "no_call"
  });

  assert.equal(opened.explanationFor("2025-12-06"), null);
});

test("repeating the same inputs and configuration produces the same substantive results", () => {
  const first = runDemo();
  const second = runDemo();
  assert.equal(first.run_id, second.run_id);
  assert.deepEqual(asSaved(first.decisions), asSaved(second.decisions));
  assert.deepEqual(asSaved(first.result), asSaved(second.result));

  // Changing one saved value is a different dataset, a different identity and a different call.
  const changed = asSaved(dataset);
  changed.sessions[1].saved_inputs[demo.SIGNAL_KEY] = -0.42;
  const third = store.executeRun({ dataset: changed, datasetPath: DATASET_REL, adapter: demo.adapter });
  assert.notEqual(third.identity.dataset.digest, first.identity.dataset.digest);
  assert.notEqual(third.run_id, first.run_id);
  assert.equal(third.decisions[1].call.direction, "BEARISH");
  assert.equal(first.decisions[1].call.direction, "BULLISH");
});

test("a selection that moves mid-run cannot retarget the run, and the result cannot be shown under another backtest", () => {
  const selection = { model: demo.ID, backtest: "usd-l1-engine-demo-synthetic" };
  const record = store.executeRun({
    dataset,
    datasetPath: DATASET_REL,
    adapter: demo.adapter,
    onProgress: () => {
      // A reader switching the dashboard's asset/backtest/model mid-run changes this object and nothing else.
      selection.model = "challenger";
      selection.backtest = PRODUCTION_BACKTEST;
    }
  });
  assert.equal(selection.model, "challenger");
  assert.equal(record.identity.model.id, demo.ID);
  assert.equal(record.identity.backtest.id, "usd-l1-engine-demo-synthetic");
  assert.equal(record.decisions.every((decision) => decision.model === demo.ID), true);
  assert.equal(record.decisions.some((decision) => decision.model === "challenger"), false);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "engine-demo-retarget-"));
  store.saveRunRecord(record, { root: dir, runDir: "runs" });
  assert.throws(
    () => store.openRunRecord({ runId: record.run_id, root: dir, runDir: "runs", backtest: PRODUCTION_BACKTEST }),
    (error) => {
      assert.equal(error.name, "RunRefused");
      assert.equal(error.code, "record_identity_mismatch");
      assert.match(error.problems[0], /never displayed under usd-25-factor-research/);
      return true;
    }
  );
  const opened = store.openRunRecord({
    runId: record.run_id,
    root: dir,
    runDir: "runs",
    backtest: "usd-l1-engine-demo-synthetic"
  });
  assert.equal(opened.reopen.complete, true);
});

test("a wrong model, a foreign dataset or an unsupported claim is refused before execution", () => {
  const research = JSON.parse(
    fs.readFileSync(path.join(ROOT, "data", "usd-layer1-backtester", "run-v1.json"), "utf8")
  );
  const cases = [
    {
      label: "the fixture on a dataset that is not labelled synthetic",
      options: { dataset: research, adapter: demo.adapter },
      expect: /synthetic/
    },
    {
      label: "a research model on the synthetic dataset",
      options: { dataset, adapter: controller.resolveLayer1("challenger") },
      expect: /synthetic fixture may only be scored/
    },
    {
      label: "the synthetic dataset under the production backtest",
      options: { dataset, adapter: demo.adapter, backtest: PRODUCTION_BACKTEST },
      expect: /never relabelled/
    },
    {
      label: "a candidate claim from a fixture",
      options: { dataset, adapter: demo.adapter, claim: "candidate" },
      expect: /proxy measurements only/
    },
    {
      label: "an unknown validation mode",
      options: { dataset, adapter: demo.adapter, validationMode: "guessed" },
      expect: /unknown validation mode/
    }
  ];
  for (const item of cases) {
    let progress = 0;
    let refused = null;
    try {
      store.executeRun(Object.assign({ onProgress: () => { progress += 1; } }, item.options));
    } catch (error) {
      refused = error;
    }
    assert.equal(refused && refused.name, "RunRefused", item.label);
    assert.equal(refused.stage, "pre_execution", item.label);
    assert.match(refused.problems.join(" | "), item.expect, item.label);
    assert.equal(progress, 0, `${item.label} produced no progress event`);
  }
});

test("the committed demonstration record reopens and still reproduces", () => {
  const committed = JSON.parse(fs.readFileSync(path.join(ROOT, RECORD_REL), "utf8"));
  assert.equal(RECORD_REL.startsWith("backtester/fixtures/engine-demo/"), true);
  assert.equal(committed.schema_version, store.RUN_RECORD_VERSION);
  assert.equal(committed.labels.synthetic, true);
  assert.deepEqual(committed.labels.excluded_from, ["production_readiness", "collection_coverage", "historical_performance"]);
  assert.equal(committed.identity.backtest.id, "usd-l1-engine-demo-synthetic");
  assert.equal(committed.identity.backtest.production, false);
  assert.equal(committed.identity.model.id, demo.ID);
  // The USD model is not on this record, so it cannot be read as "the USD model ran and scored 88.89%".
  const researchIds = new Set(["current", "challenger", "challenger_v1", "fixture_constant"]);
  assert.equal(committed.decisions.some((decision) => researchIds.has(decision.model)), false);
  assert.equal(JSON.stringify(committed).includes("usd-25-factor-research"), false);

  const opened = store.openRunRecord({ file: path.join(ROOT, RECORD_REL), dataset });
  assert.equal(opened.reopen.identity_reproduces, true);
  assert.equal(opened.reopen.dataset_digest_matches, true);
  assert.equal(opened.summary.pooled.accuracy, 0.8889);

  // The committed record is the engine's current output: a change to the controller, the model or the
  // dataset regenerates it instead of leaving a story that no longer reproduces.
  const fresh = runDemo();
  assert.equal(fresh.run_id, committed.run_id);
  assert.deepEqual(asSaved(fresh.decisions), asSaved(committed.decisions));
  assert.deepEqual(asSaved(fresh.result), asSaved(committed.result));
});

test("the command line runs, repeats, reopens and refuses the production backtest", () => {
  const repeat = runCli(["--repeat"]);
  assert.equal(repeat.status, 0);
  assert.equal(repeat.doc.repeatable, true);
  assert.equal(repeat.doc.same_run_id, true);

  const run = runCli([]);
  assert.equal(run.status, 0);
  assert.equal(run.doc.state, "completed");
  assert.equal(run.doc.run_id, repeat.doc.first_run_id);
  assert.equal(run.doc.progress.completed, 8);

  const reopen = runCli(["--reopen", path.join(ROOT, RECORD_REL)]);
  assert.equal(reopen.status, 0);
  assert.equal(reopen.doc.reopen.complete, true);
  assert.equal(reopen.doc.trading_days.length, 8);
  assert.deepEqual(reopen.doc.trading_days[0].missing_inputs, [demo.WARMUP_KEY]);

  const wrong = runCli(["--backtest", PRODUCTION_BACKTEST, "--reopen", path.join(ROOT, RECORD_REL)]);
  assert.equal(wrong.status, 1);
  assert.equal(wrong.doc.refused, true);
  assert.match(wrong.doc.problems.join(" | "), /never displayed under/);
});
