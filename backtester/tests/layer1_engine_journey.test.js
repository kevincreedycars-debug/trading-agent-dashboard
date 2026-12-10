"use strict";

/**
 * One journey, end to end, through the interface a caller actually uses.
 *
 * The engine's parts are tested separately elsewhere: the registry declares, the store executes and saves, the
 * analysis decomposes, the path rules walk a tape. What none of those tests show is the *journey* a person or a
 * dashboard takes - choose an asset, choose a compatible dataset, choose tests, choose a validation mode, start,
 * watch progress, cancel or complete, save, reopen, analyse, compare - and whether each stage refuses the wrong
 * input instead of accepting it and failing later.
 *
 * Every stage below is driven through `backtester/scripts/run_l1_engine.js` (the same `main` the command line
 * runs), against an isolated synthetic fixture and a temporary run directory. Nothing writes into the committed
 * fixtures, and no production path, feed or broker is touched.
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const cli = require("../scripts/run_l1_engine");
const store = require("../lib/usd_layer1_backtester/run_store");

/** Run the command line in-process and keep its one JSON document. */
function capture(argv) {
  const original = console.log;
  let text = "";
  console.log = (...parts) => {
    text += `${parts.join(" ")}\n`;
  };
  try {
    let code;
    try {
      code = cli.main(["node", "run_l1_engine.js", ...argv]);
    } catch (error) {
      code = cli.reportFailure(error);
    }
    return { code, doc: text ? JSON.parse(text) : null, text };
  } finally {
    console.log = original;
  }
}

function tempRunDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "l1-journey-"));
}

test("the journey: select, resolve, choose tests, validate, run, cancel, save, reopen, analyse, compare", () => {
  const dir = tempRunDir();
  const fullDirs = [];
  try {
    // 1. Selection. The listing is the only place a caller learns what exists, and it says it is not a selection.
    const listed = capture(["--list", "--adapters"]);
    assert.equal(listed.code, 0);
    assert.equal(listed.doc.ok, true);
    assert.equal(listed.doc.registry.published_selection, false);
    const asset = listed.doc.registry.assets.find((entry) => entry.key === "usd-tape-demo");
    assert.deepEqual(asset.datasets.map((dataset) => dataset.key), ["standard"]);
    assert.deepEqual(asset.tests, ["l2l_full_5r", "l2l_half_3r", "extension_probe_half_3r"]);
    assert.deepEqual(asset.default_tests, ["l2l_full_5r", "l2l_half_3r"]);
    assert.equal(asset.adapter.id, "usd-l1-tape-demo-model");

    // 2. A compatible dataset resolves; another asset's dataset is refused rather than opened.
    const resolved = capture(["--asset", "usd-tape-demo", "--dataset", "standard"]);
    assert.equal(resolved.code, 0);
    assert.equal(resolved.doc.dataset.path, "backtester/fixtures/engine-demo/trade-path-dataset-v1.json");
    const wrongDataset = capture([
      "--asset",
      "usd-tape-demo",
      "--dataset",
      "backtester/fixtures/engine-demo/synthetic-dataset-v1.json"
    ]);
    assert.equal(wrongDataset.code, 1);
    assert.equal(wrongDataset.doc.refused, true);
    assert.equal(wrongDataset.doc.code, "dataset_unregistered");

    // 3. Test selection. A declared module runs; one the asset does not declare is refused before execution.
    const wrongTests = capture(["--asset", "usd-tape-demo", "--tests", "dxy_direction_broker_cfd"]);
    assert.equal(wrongTests.code, 1);
    assert.equal(wrongTests.doc.code, "test_module_undeclared");
    assert.match(wrongTests.doc.problems[0], /does not declare the test module "dxy_direction_broker_cfd"/);

    // 4. Validation. `receipted` is a real gate that this fixture passes, because both mornings carry stamped inputs
    //    before their cutoff; an unknown mode is refused, and so is a bare `--validation`, which parses as "true".
    const receipted = capture(["--asset", "usd-tape-demo", "--validation", "receipted"]);
    assert.equal(receipted.code, 0);
    assert.equal(receipted.doc.configuration.validation_mode, "receipted");
    assert.equal(receipted.doc.state, "completed");
    for (const day of receipted.doc.trading_days) assert.equal(day.status, "allowed");
    for (const refusal of [["--validation", "nonsense"], ["--validation"]]) {
      const refused = capture(["--asset", "usd-tape-demo", ...refusal]);
      assert.equal(refused.code, 1, refusal.join(" "));
      assert.equal(refused.doc.refused, true);
      assert.match(refused.doc.problems[0], /unknown validation mode/);
    }

    // 5. Start, progress, cancellation. `executeRun` reports one event per morning through `onProgress`, and the
    //    abort signal stops between mornings rather than mid-decision.
    const seen = [];
    const controller = new AbortController();
    const declaration = cli.resolve({ asset: "usd-tape-demo" });
    const cancelled = store.executeRun({
      dataset: declaration.dataset,
      datasetPath: declaration.dataset_path,
      backtest: declaration.backtest,
      adapter: declaration.adapter,
      testModules: declaration.run_tests,
      onProgress: (event) => {
        seen.push(event);
        if (event.completed >= 1) controller.abort();
      },
      signal: controller.signal
    });
    assert.deepEqual(
      seen.map((event) => [event.index, event.completed, event.expected, event.date]),
      [[0, 1, 2, "2026-03-30"]]
    );
    assert.equal(cancelled.state, "cancelled");
    assert.equal(cancelled.decisions.length, 1);
    assert.deepEqual(cancelled.progress.cancelled, {
      at_index: 1,
      date: "2026-03-31",
      completed: 1,
      expected: 2
    });
    assert.equal(cancelled.result, null, "no summary is published from a partial run");
    assert.equal(cancelled.decisions_complete, false);

    // 6. A cancelled run saves and reopens: it is not complete, and it still explains the morning it reached.
    const cancelledSave = capture(["--asset", "usd-tape-demo", "--abort-after", "1", "--run-dir", dir, "--save"]);
    assert.equal(cancelledSave.code, 0);
    assert.equal(cancelledSave.doc.state, "cancelled");
    assert.equal(cancelledSave.doc.summary, null);
    assert.equal(cancelledSave.doc.progress.completed, 1);
    assert.equal(cancelledSave.doc.progress.cancelled.date, "2026-03-31");
    assert.match(cancelledSave.doc.saved, /\.json$/);
    const partialId = cancelledSave.doc.run_id;
    assert.equal(fs.existsSync(path.join(dir, `${partialId}.json`)), true);

    const partialOpen = capture(["--open", partialId, "--run-dir", dir]);
    assert.equal(partialOpen.code, 1, "a partial run is not reported as a completed reopen");
    assert.equal(partialOpen.doc.ok, false);
    assert.equal(partialOpen.doc.reopen.complete, false);
    assert.equal(partialOpen.doc.trading_days.length, 1);
    assert.equal(partialOpen.doc.trading_days[0].date, "2026-03-30");
    assert.ok(partialOpen.doc.trading_days[0].reason, "the reached morning keeps its own explanation");

    const partialAnalysis = capture(["--analyse", partialId, "--run-dir", dir]);
    assert.equal(partialAnalysis.code, 0);
    assert.equal(partialAnalysis.doc.reconciliation.checked, false);
    assert.equal(partialAnalysis.doc.reconciliation.matches, null);
    assert.deepEqual(
      [partialAnalysis.doc.sessions.planned, partialAnalysis.doc.sessions.recorded, partialAnalysis.doc.sessions.stored],
      [2, 1, null]
    );
    assert.match(
      partialAnalysis.doc.notes.join(" "),
      /an analysis of a partial run is an analysis of the mornings it reached/
    );

    // 7. Completion, save, reopen. The same declaration without the abort runs both mornings - and it has the same
    //    identity, so it would land on the partial record's file. The save refuses that instead of overwriting it.
    const overwrite = capture(["--asset", "usd-tape-demo", "--run-dir", dir, "--save"]);
    assert.equal(overwrite.code, 1);
    assert.equal(overwrite.doc.code, "record_would_be_overwritten");
    assert.equal(overwrite.doc.stage, "save");
    assert.equal(overwrite.doc.detail.stored, "cancelled");
    assert.equal(overwrite.doc.detail.incoming, "completed");
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, `${partialId}.json`), "utf8")).state, "cancelled");

    const fullDir = tempRunDir();
    fullDirs.push(fullDir);
    const completedSave = capture(["--asset", "usd-tape-demo", "--run-dir", fullDir, "--save"]);
    assert.equal(completedSave.code, 0);
    assert.equal(completedSave.doc.state, "completed");
    assert.equal(completedSave.doc.progress.completed, 2);
    assert.equal(completedSave.doc.progress.cancelled, null);
    assert.equal(completedSave.doc.summary.sessions, 2);
    const fullId = completedSave.doc.run_id;
    assert.equal(fullId, partialId, "a run's id is its identity, not the state it ended in");
    assert.equal(fs.existsSync(path.join(fullDir, `${fullId}.json`)), true);

    const fullOpen = capture(["--open", fullId, "--run-dir", fullDir]);
    assert.equal(fullOpen.code, 0);
    assert.equal(fullOpen.doc.ok, true);
    assert.equal(fullOpen.doc.reopen.complete, true);
    assert.equal(fullOpen.doc.reopen.identity_reproduces, true);
    assert.deepEqual(fullOpen.doc.progress, { expected: 2, completed: 2, cancelled: null });
    for (const day of fullOpen.doc.trading_days) {
      assert.equal(day.gate.includes("receipted_incomplete"), false);
      assert.deepEqual(day.markets, {}, "a path-only selection scores no market outcome");
    }

    // 8. Analysis of the completed record: the counts, the denominators and the exclusions the run itself declares.
    const analysis = capture(["--analyse", fullId, "--run-dir", fullDir]);
    assert.equal(analysis.code, 0);
    const document = analysis.doc;
    assert.equal(document.schema_version, "layer1-engine-run-analysis-v1");
    assert.deepEqual(document.statuses.derived, { allowed: 2, abstained: 0, blocked: 0, other: 0 });
    assert.deepEqual(document.markets, [], "no market outcome was scored by a path-only selection");
    assert.deepEqual(document.pooled, { hit: 0, miss: 0, flat: 0, no_outcome: 0, no_call: 0 });
    assert.equal(document.reconciliation.checked, true);
    assert.equal(document.reconciliation.matches, true);
    assert.equal(document.reconciliation.mismatches.length, 0);
    assert.deepEqual(document.tests.declared, ["l2l_full_5r", "l2l_half_3r"]);
    assert.deepEqual(document.tests.simulations, ["full_5r", "half_3r"]);
    assert.deepEqual(document.tests.scored_markets, []);
    assert.deepEqual(document.tests.unrecorded, []);
    assert.deepEqual(
      document.tests.modules.map((module) => [module.id, module.ordinal, module.simulation, module.states]),
      [
        ["l2l_full_5r", 3, "full_5r", { scored: 2 }],
        ["l2l_half_3r", 4, "half_3r", { scored: 2 }]
      ]
    );
    assert.equal(document.sessions.recorded, 2);
    assert.equal(document.sessions.stored, 2);
    assert.equal(document.provenance.reopened.complete, true);
    assert.equal(document.provenance.reopened.identity_reproduces, true);
    assert.equal(document.provenance.scoring.published, false);
    assert.match(document.notes.join(" "), /synthetic demonstration/);
    assert.match(document.notes.join(" "), /not a benchmark, a score, a verdict or a comparison against a baseline/);

    // The analysis is a reader: it does not rewrite the record it read.
    const before = fs.readFileSync(path.join(fullDir, `${fullId}.json`), "utf8");
    capture(["--analyse", fullId, "--run-dir", fullDir]);
    assert.equal(fs.readFileSync(path.join(fullDir, `${fullId}.json`), "utf8"), before);

    // 9. Comparison. Two runs of one declaration are comparable and identical; two different assets are not
    //    comparable at all, and the refusal names why rather than producing a difference.
    const repeat = capture(["--compare", fullId, "--against", fullId, "--run-dir", fullDir]);
    assert.equal(repeat.code, 0);
    assert.equal(repeat.doc.comparable, true);
    assert.equal(repeat.doc.not_a_benchmark, true);
    assert.equal(repeat.doc.identical, true);
    for (const value of Object.values(repeat.doc.pooled.delta)) assert.equal(value, 0);

    const usdId = capture(["--asset", "usd-engine-demo", "--run-dir", fullDir, "--save"]).doc.run_id;
    const crossAsset = capture(["--compare", fullId, "--against", usdId, "--run-dir", fullDir]);
    assert.equal(crossAsset.code, 1);
    assert.equal(crossAsset.doc.refused, true);
    assert.equal(crossAsset.doc.code, "runs_not_comparable");
    assert.match(crossAsset.doc.problems.join(" | "), /different assets|different datasets/);
  } finally {
    for (const each of [dir, ...fullDirs]) fs.rmSync(each, { recursive: true, force: true });
  }
});
