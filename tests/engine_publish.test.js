"use strict";

// Guards the published execution route: one dispatch of .github/workflows/engine-run.yml runs the engine's own
// command line, saves the record, reopens it and analyses it, and commits the three documents plus one index
// entry. The suite checks that what is committed is what this checkout reproduces, that a published file carries
// no path from the machine that produced it, that the index is a list rather than a last-writer-wins file, and
// that a stale entry fails the check instead of being read as today's answer. It also checks the shape of the
// route itself: a dispatch with a fixed input list, write access to the repository, no secret, and no endpoint.
// Research only: it reads files and writes into a temporary directory. It calls no network and no workflow.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const publisher = require("../scripts/publish_engine_run");

const ROOT = path.join(__dirname, "..");
const PUBLISHED_DIR = path.join(ROOT, publisher.DEFAULT_OUT);
const readJson = (file) => JSON.parse(fs.readFileSync(path.isAbsolute(file) ? file : path.join(ROOT, file), "utf8"));
const readText = (file) => fs.readFileSync(path.join(ROOT, file), "utf8").replace(/\r\n/g, "\n");
const temporary = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `engine-publish-${name}-`));

test("the published run is what this checkout reproduces", () => {
  const result = publisher.publish({ asset: "usd-tape-demo", out: PUBLISHED_DIR, check: true });
  assert.deepEqual(result.problems, [], `the published run is stale; re-publish it with scripts/publish_engine_run.js`);
  assert.equal(result.ok, true);
  assert.equal(result.checked, true);

  const index = readJson(path.join(PUBLISHED_DIR, publisher.INDEX_FILE));
  const entry = index.runs.find((run) => run.run_id === result.run_id);
  assert.ok(entry, "the published index does not list the run this checkout reproduces");
  assert.equal(index.schema_version, publisher.INDEX_VERSION);
  // The three artefacts the entry links exist, and they are the files the check just compared.
  for (const file of Object.values(entry.artifacts)) {
    assert.ok(fs.existsSync(path.join(PUBLISHED_DIR, file)), `${file} is linked from the index and missing on disk`);
  }
});

test("a published run carries the account and no path from the machine that produced it", () => {
  const index = readJson(path.join(PUBLISHED_DIR, publisher.INDEX_FILE));
  // The register holds runs of different assets, and a dispatch an earlier one did not make; the account this test
  // is about belongs to the tape demonstration, so it is found by its asset rather than by its position.
  const entry = index.runs.find((run) => run.asset_key === "usd-tape-demo");
  assert.ok(entry, "the published index does not list the tape demonstration");
  for (const file of Object.values(entry.artifacts)) {
    const text = fs.readFileSync(path.join(PUBLISHED_DIR, file), "utf8");
    for (const machinePath of [ROOT, os.tmpdir()]) {
      assert.ok(!text.includes(machinePath), `${file} carries the machine path ${machinePath}`);
      assert.ok(!text.includes(machinePath.split(path.sep).join("/")), `${file} carries ${machinePath} in URL form`);
    }
  }
  const record = readJson(path.join(PUBLISHED_DIR, entry.artifacts.record));
  // The money is the record's, not the index's: the index summarises, and the two agree.
  assert.equal(record.identity.configuration.scoring.published, false);
  assert.equal(record.labels.synthetic, true);
  assert.equal(record.accounting.currency, "GBP");
  const modules = record.accounting.modules.map((module) => module.module).sort();
  assert.deepEqual(entry.accounting.modules.map((module) => module.module).sort(), modules);
  for (const module of record.accounting.modules) {
    const summarised = entry.accounting.modules.find((listed) => listed.module === module.module);
    assert.equal(summarised.closing_equity, module.closing_equity);
  }
  const analysis = readJson(path.join(PUBLISHED_DIR, entry.artifacts.analysis));
  assert.equal(analysis.reconciliation.matches, true);
  assert.equal(entry.analysis.reconciliation_matches, true);
  const reopen = readJson(path.join(PUBLISHED_DIR, entry.artifacts.reopen));
  assert.equal(reopen.reopen.identity_reproduces, true);
});

test("publishing the same declaration twice keeps one entry and one run id", () => {
  const out = temporary("idempotent");
  const first = publisher.publish({ asset: "usd-engine-demo", tests: "four_markets", out, check: false });
  const second = publisher.publish({ asset: "usd-engine-demo", tests: "four_markets", out, check: false });
  assert.equal(first.run_id, second.run_id, "the same declaration produced two run ids");
  const index = publisher.readIndex(out);
  assert.equal(index.runs.length, 1, "a republication appended a second entry for the same run");
  assert.equal(index.runs[0].run_id, first.run_id);
  // The entry the second publication wrote is the one the index keeps, and the check agrees with it.
  const checked = publisher.publish({ asset: "usd-engine-demo", tests: "four_markets", out, check: true });
  assert.deepEqual(checked.problems, []);
});

test("a stale index entry fails the check instead of being read as today's answer", () => {
  const out = temporary("stale");
  publisher.publish({ asset: "usd-engine-demo", tests: "four_markets", out, check: false });
  const file = path.join(out, publisher.INDEX_FILE);
  const index = readJson(file);
  index.runs[0].accounting = { currency: "GBP", cost_model: "fixture_costs", modules: [{ module: "four_markets", closing_equity: 1, monetary_refused: false }] };
  fs.writeFileSync(file, JSON.stringify(index, null, 2) + "\n", "utf8");
  const checked = publisher.publish({ asset: "usd-engine-demo", tests: "four_markets", out, check: true });
  assert.equal(checked.ok, false);
  assert.ok(
    checked.problems.some((problem) => problem.includes(publisher.INDEX_FILE)),
    `a mutated index passed the check: ${JSON.stringify(checked.problems)}`
  );
});

test("the route is an authenticated dispatch, not an endpoint and not a secret", () => {
  const workflow = readText(publisher.WORKFLOW_FILE);
  assert.match(workflow, /\non:\n  workflow_dispatch:/, "the workflow is not dispatch-only");
  assert.ok(!/\n  (schedule|push|pull_request|pull_request_target|repository_dispatch):/.test(workflow),
    "the workflow has a trigger other than a dispatch");
  assert.match(workflow, /\npermissions:\n  contents: write\n/, "the job cannot commit the artefacts it publishes");
  assert.ok(!/secrets\./.test(workflow), "the route must need no secret");
  assert.ok(!/webhook|curl |Invoke-WebRequest/.test(workflow), "the workflow calls an endpoint");
  assert.ok(!/runs-on: self-hosted/.test(workflow), "a self-hosted runner is not part of this route");
  // The inputs are the panel's own declarations: asset, dataset, tests, validation, cancellation, publication.
  for (const input of ["asset", "dataset", "tests", "validation", "abort_after", "publish"]) {
    assert.ok(new RegExp(`\\n      ${input}:\\n`).test(workflow), `the dispatch does not offer ${input}`);
  }
  assert.match(workflow, /\n          - "asset default"\n/, "a dispatch cannot leave the test selection to the asset");
  // It runs the publisher, which runs the engine's own command line, and it commits with [skip ci].
  assert.match(workflow, /node scripts\/publish_engine_run\.js/);
  assert.match(workflow, /\[skip ci\]/);
  assert.match(workflow, /\nconcurrency:\n  group: engine-run\n  cancel-in-progress: false\n/);
});

test("the page reads the register and offers the dispatch route", () => {
  const page = readText("backtest-engine-v2.html");
  const script = readText("backtester/assets/backtest-engine-v2-run.js");
  assert.match(page, /id="crPublished"/, "the page has no published-runs block");
  assert.match(page, /actions\/workflows\/engine-run\.yml/, "the page does not point at the dispatch form");
  assert.match(script, /const PUBLISHED_INDEX = "data\/usd-layer1-backtester\/engine-runs\/index\.json";/);
  assert.match(script, /const PUBLISHED_ROOT = "data\/usd-layer1-backtester\/engine-runs\/";/);
  // The register is read whether or not an engine server is attached: it is the static page's own evidence.
  assert.match(script, /loadPublished\(\);\n    let answer = null;/);
  // And the block states no number of its own: every value it prints is read off an index entry.
  assert.ok(!/closing_equity:\s*\d/.test(script), "the page invents a balance");
});
