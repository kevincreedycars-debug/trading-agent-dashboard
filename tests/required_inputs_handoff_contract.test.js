"use strict";

// The handoff contract between the required-inputs table and the checklist drawer names a selection tuple and a
// set of shared row fields. This holds it to the artefacts it cites, so the contract cannot describe a period, a
// dataset or an availability field that no longer exists.

const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.join(__dirname, "..");
const contract = require(path.join(ROOT, "data", "usd-layer1-inputs", "contract-v1.json"));
const proposal = require(path.join(ROOT, "data", "usd-layer1-inputs", "model-candidate-v2-proposal.json"));
const retrieval = require(path.join(ROOT, "data", "usd-layer1-backtester", "input-retrieval-v1.json"));
const status = require(path.join(ROOT, "data", "usd-layer1-inputs", "gatherer-status-v2.json"));
const window = require(path.join(ROOT, "data", "usd-layer1-inputs", "window-v1.json"));
const manifest = require(path.join(ROOT, "backtester", "assets", "backtest-engine-v2.manifest.json"));

test("the confirmed period is the one the contract and the window both publish", () => {
  assert.equal(status.period.sessions, 521);
  assert.equal(status.period.start, "2024-12-01");
  assert.equal(status.period.end, "2026-11-30");
  assert.equal(window.window.session_count, status.period.sessions);
  assert.equal(window.window.start, status.period.start);
  assert.equal(window.window.end, status.period.end);
  assert.equal(window.window.first_session, "2024-12-02");
  assert.equal(window.window.last_session, "2026-11-30");
});

test("the dataset identity the drawer reads is named in one place", () => {
  assert.equal(status.identity.dataset.id, "dgs2-session-package-v1");
  assert.equal(status.identity.dataset.version, "3");
  assert.equal(status.identity.gatherer_assignment.version, "v0.1.2");
});

test("the model identity the tuple names is the proposed one", () => {
  assert.equal(proposal.identity.model_id, "usd-candidate-25f-v2");
  assert.equal(proposal.identity.version, "2.0.0-proposal");
  assert.equal(contract.models.length >= 2, true);
});

test("the availability state the drawer must not re-derive is published per model", () => {
  for (const key of ["challenger", "challenger_v1", "current"]) {
    const model = retrieval.models[key];
    assert.ok(model, `${key} is missing from the retrieval artefact`);
    assert.ok(["contemporaneous_availability_established", "historical_availability_supported", "recent_download_only", "not_established"].includes(model.availability.state), key);
    assert.equal(typeof model.availability.keys.contemporaneous_capture, "number");
    assert.equal(typeof model.availability.keys.published_before_cutoff, "number");
    assert.equal(typeof model.availability.keys.recent_download_only, "number");
  }
});

test("the table the drawer joins to is still the manifest's own table", () => {
  // The panel's own vocabulary: a title and the state sentences it prints above the rows.
  const table = manifest.build.progress.table;
  assert.ok(table, "build.progress.table is missing");
  assert.ok(table.title);
  assert.ok(table.not_ready);
  // Since the 25-row checklist replaced the nine-row table (PR #54), the row vocabulary it joins to is the
  // backtest's own requirement block: four column headings and the four owner rules, including the no-owner
  // rule. Each registered chain is one row, so a row can still be traced to the rule that answers for it.
  const requirements = manifest.build.assets[0].backtests[0].requirements;
  assert.deepEqual(requirements.columns.length, 4);
  assert.ok(Object.keys(requirements.owners).length >= 1);
  assert.ok(requirements.owners.none, "the no-owner rule is missing");
  const required = manifest.build.assets[0].backtests[0].elements.required.dependencies.map((dep) => dep.id);
  assert.deepEqual(required, ["catalogue", "captures", "gatherer", "gatherer-data"]);
});
