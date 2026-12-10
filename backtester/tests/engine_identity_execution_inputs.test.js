"use strict";

/**
 * What a run *is*, when the inputs it executes over change.
 *
 * A run id is an identity, not a state, so it has to cover everything the run read and walked: the model's inputs, the
 * conversion policy, the tape each path rule steps through, the ladder it arms at and the setup declaration it trades.
 * This test takes the committed documented-L2L fixture and changes one execution-relevant value at a time, and holds
 * three things:
 *
 *   - the value that used to be the whole story (`datasetDigest`, over cutoffs, saved inputs and outcomes) does not
 *     move for a tape, ladder or setup change - which is why a matching dataset digest alone proves nothing about them;
 *   - the run id does move, because the identity binds a digest of the execution inputs as well;
 *   - reopening a saved record against a changed tape reports the execution digest as a mismatch while the dataset
 *     digest still matches, so the two checks are not one check wearing two names.
 *
 * Research only: it reads the registry and the committed fixtures and writes one record into a temporary directory.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const registry = require("../lib/layer1_engine/registry");
const store = require("../lib/usd_layer1_backtester/run_store");

const ASSET = "usd-documented-l2l";
const DATES = ["2026-03-30", "2026-03-31"];

const declaration = registry.resolveRun({ asset: ASSET });

/** A fresh copy of the committed fixture, so one mutation cannot reach another test's dataset. */
function fixture() {
  return JSON.parse(JSON.stringify(declaration.dataset));
}

function run(dataset, { arming = null } = {}) {
  return store.executeRun({
    dataset,
    datasetPath: declaration.dataset_path,
    adapter: declaration.adapter,
    testModules: declaration.run_tests.slice(),
    arming
  });
}

/** The measures a reader uses to tell "the same run" from "a different run over different inputs". */
function measures(dataset) {
  const record = run(dataset);
  return {
    run_id: record.run_id,
    dataset_digest: store.datasetDigest(dataset, DATES),
    execution_digest: store.executionDigest(dataset, DATES),
    identity_execution_digest: record.identity.dataset.execution_digest || null
  };
}

test("the identity binds the tape, the ladder and the setup declaration, not only the model's inputs", () => {
  const base = measures(fixture());
  assert.ok(base.execution_digest, "the documented fixture carries execution inputs, so the digest must exist");
  assert.equal(base.identity_execution_digest, base.execution_digest);

  const edits = [
    [
      "a tape candle",
      (dataset) => {
        dataset.sessions[0].trade_paths.EURUSD.candles[0].close += 0.0001;
      }
    ],
    [
      "a ladder level",
      (dataset) => {
        dataset.sessions[0].trade_paths.EURUSD.levels[0] += 0.0001;
      }
    ],
    [
      "the grid point",
      (dataset) => {
        dataset.sessions[0].trade_paths.EURUSD.point = 0.00002;
      }
    ],
    [
      "the fixture's arming declaration",
      (dataset) => {
        dataset.sessions[0].trade_paths.EURUSD.arming = "first_per_pair";
      }
    ]
  ];
  for (const [what, edit] of edits) {
    const changed = fixture();
    edit(changed);
    const after = measures(changed);
    // The outcome/input digest is deliberately blind to these: that blindness is the defect this test prevents.
    assert.equal(
      after.dataset_digest,
      base.dataset_digest,
      `${what} moved the dataset digest, so this test no longer proves the execution digest covers it`
    );
    assert.notEqual(after.execution_digest, base.execution_digest, `${what} did not move the execution digest`);
    assert.notEqual(after.run_id, base.run_id, `${what} changed and the run id did not`);
  }

  // The model's own feed is still bound by the dataset digest, which is why the two digests exist side by side.
  const inputs = fixture();
  inputs.sessions[0].outcomes.EURUSD.move_pct = -0.41;
  const afterInputs = measures(inputs);
  assert.notEqual(afterInputs.dataset_digest, base.dataset_digest, "a model input did not move the dataset digest");
  assert.equal(afterInputs.execution_digest, base.execution_digest, "a model input is not an execution input");
  assert.notEqual(afterInputs.run_id, base.run_id);

  // The conversion policy prices the run's money, so a different rate is a different run.
  const conversions = fixture();
  conversions.accounting.conversions[0].rate = 1.26;
  const afterConversions = measures(conversions);
  assert.notEqual(afterConversions.dataset_digest, base.dataset_digest);
  assert.notEqual(afterConversions.run_id, base.run_id);
});

test("reopening against a changed tape reports the execution mismatch while the model's inputs still match", () => {
  const dataset = fixture();
  const record = run(dataset);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "engine-execution-digest-"));
  try {
    const file = path.join(dir, `${record.run_id}.json`);
    fs.writeFileSync(file, JSON.stringify(record, null, 2) + "\n", "utf8");

    const same = store.openRunRecord({ file, dataset });
    assert.equal(same.reopen.identity_reproduces, true);
    assert.equal(same.reopen.dataset_digest_matches, true);
    assert.equal(same.reopen.execution_digest_matches, true);

    const retaped = fixture();
    retaped.sessions[0].trade_paths.EURUSD.candles[4].high += 0.0002;
    const moved = store.openRunRecord({ file, dataset: retaped });
    // The record still reproduces and the model's inputs are unchanged: the old check would have called this a match.
    assert.equal(moved.reopen.identity_reproduces, true);
    assert.equal(moved.reopen.dataset_digest_matches, true);
    assert.equal(
      moved.reopen.execution_digest_matches,
      false,
      "a changed tape reopened as though it were the tape the record walked"
    );
    // And the record names the tape it actually read.
    assert.equal(record.identity.dataset.execution_digest, store.executionDigest(dataset, DATES));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a dataset that executes over no tape adds no identity field and keeps its published run id", () => {
  // `usd-engine-demo` carries outcomes and no trade paths, so the wider digest leaves it byte-identical: its published
  // run and the fixture record committed beside it would otherwise both stop reproducing.
  const plain = registry.resolveRun({ asset: "usd-engine-demo" });
  const dataset = JSON.parse(JSON.stringify(plain.dataset));
  const record = store.executeRun({
    dataset,
    datasetPath: plain.dataset_path,
    adapter: plain.adapter,
    testModules: plain.run_tests
  });
  assert.equal(store.executionDigest(dataset, record.identity.period.dates), null);
  assert.equal("execution_digest" in record.identity.dataset, false);
  // A record that carries no execution digest reports "not checked", never a match it did not make.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "engine-execution-digest-plain-"));
  try {
    const file = path.join(dir, `${record.run_id}.json`);
    fs.writeFileSync(file, JSON.stringify(record, null, 2) + "\n", "utf8");
    const opened = store.openRunRecord({ file, dataset });
    assert.equal(opened.reopen.dataset_digest_matches, true);
    assert.equal(opened.reopen.execution_digest_matches, null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
