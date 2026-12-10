"use strict";

// Guards the published execution route: one dispatch of .github/workflows/engine-run.yml runs the engine's own
// command line, saves the record, reopens it and analyses it, and commits the three documents plus one index
// entry. The suite checks that what is committed is what this checkout reproduces, that a published file carries
// no path from the machine that produced it, that the index is a list rather than a last-writer-wins file, and
// that a stale entry fails the check instead of being read as today's answer. It also checks the shape of the
// route itself: a dispatch with a fixed input list, write access to the repository, no secret, and no endpoint.
// Finally it holds the publication gate: a research record - a tape path, a dataset outside the fixtures, a run the
// engine does not label synthetic, a record that claims publication - is refused before a document is written, by
// the command line as well as by the function, and the workflow re-checks the written record before it commits.
// Research only: it reads files and writes into a temporary directory. It calls no network and no workflow.

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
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
  // No separator from the operating system that published a run survives either: the documents are committed and
  // re-derived by `--check` in whatever checkout runs it, so `<published>\<run>.json` written on Windows read as a
  // stale document against the same run recomputed on Linux, and the reverse.
  for (const run of index.runs) {
    for (const file of Object.values(run.artifacts)) {
      const text = fs.readFileSync(path.join(PUBLISHED_DIR, file), "utf8");
      assert.ok(!text.includes("<published>\\"), `${file} carries the separator of the system that published it`);
    }
  }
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

/** The committed tape demonstration's record, read the way a reader of the page would find it. */
function committedTapeRecord() {
  const index = readJson(path.join(PUBLISHED_DIR, publisher.INDEX_FILE));
  const entry = index.runs.find((run) => run.asset_key === "usd-tape-demo");
  assert.ok(entry, "the published index does not list the tape demonstration");
  return { entry, record: readJson(path.join(PUBLISHED_DIR, entry.artifacts.record)) };
}

test("a research record is refused before a single document is written", () => {
  const out = temporary("ineligible");
  const { record } = committedTapeRecord();
  const research = {
    ...record,
    labels: { ...record.labels, synthetic: false },
    identity: {
      ...record.identity,
      backtest: { ...record.identity.backtest, synthetic: false, production: true },
      dataset: { ...record.identity.dataset, path: "backtester/tmp/usd-m5-tape-v1.json", synthetic: false }
    }
  };
  const file = path.join(out, "research-record.json");
  fs.writeFileSync(file, JSON.stringify(research, null, 2) + "\n", "utf8");
  assert.throws(
    () => publisher.publish({ record: file, out: path.join(out, "runs") }),
    (error) => {
      assert.ok(error instanceof publisher.PublicationRefused, `expected a publication refusal, got ${error.message}`);
      assert.deepEqual(error.problems.map((problem) => problem.code).sort(), [
        "backtest_not_synthetic",
        "dataset_not_a_committed_fixture",
        "dataset_not_synthetic",
        "not_synthetic"
      ]);
      return true;
    }
  );
  assert.deepEqual(
    fs.readdirSync(out).filter((name) => name !== "research-record.json"),
    [],
    "a refused publication left a document or an output directory behind"
  );
});

test("each eligibility rule refuses on its own, and the committed record passes all of them", () => {
  const { record } = committedTapeRecord();
  assert.deepEqual(publisher.publicationProblems(record, { out: PUBLISHED_DIR }), [], "the committed record is not publishable");

  const cases = {
    not_synthetic: { labels: { ...record.labels, synthetic: false } },
    backtest_not_synthetic: { identity: { ...record.identity, backtest: { ...record.identity.backtest, production: true } } },
    dataset_not_synthetic: { identity: { ...record.identity, dataset: { ...record.identity.dataset, synthetic: false } } },
    dataset_not_a_committed_fixture: {
      identity: { ...record.identity, dataset: { ...record.identity.dataset, path: "backtester/tmp/tape.json" } }
    },
    publication_not_withheld: {
      identity: {
        ...record.identity,
        configuration: {
          ...record.identity.configuration,
          scoring: { ...record.identity.configuration.scoring, published: true }
        }
      }
    },
    record_carries_candles: {
      decisions: [{ tape: [{ time: "2026-01-02T00:00:00Z", open: 1, high: 2, low: 0.5, close: 1.5 }] }]
    }
  };
  for (const [code, patch] of Object.entries(cases)) {
    const problems = publisher.publicationProblems({ ...record, ...patch }, { out: PUBLISHED_DIR });
    assert.deepEqual(problems.map((problem) => problem.code), [code], `${code} did not refuse on its own`);
  }
  const escaping = publisher.publicationProblems(record, { out: path.join(ROOT, "docs"), publishedDir: PUBLISHED_DIR });
  assert.deepEqual(escaping.map((problem) => problem.code), ["out_of_tree"], "a write outside the tree was allowed");
  // A checkout that itself lives under the operating system's temporary directory must not turn "under temp" into a
  // licence to write inside its own tree: a CI container builds under it, and so does a verification worktree, and
  // either one would otherwise exempt docs/ and every fixture tree from the rule this gate exists to enforce.
  const simulatedRoot = path.join(os.tmpdir(), "engine-checkout-under-temp");
  const inTemporaryCheckout = publisher.publicationProblems(record, {
    out: path.join(simulatedRoot, "docs"),
    publishedDir: PUBLISHED_DIR,
    root: simulatedRoot
  });
  assert.deepEqual(
    inTemporaryCheckout.map((problem) => problem.code),
    ["out_of_tree"],
    "a checkout under the temporary directory exempted its own tree"
  );
  // And the exemption still holds where it is meant to: a temporary directory outside the checkout is allowed, so a
  // run can be published somewhere it is thrown away.
  const temporaryOutside = publisher.publicationProblems(record, {
    out: path.join(os.tmpdir(), "engine-temporary-run"),
    publishedDir: PUBLISHED_DIR,
    root: simulatedRoot
  });
  assert.deepEqual(temporaryOutside, [], "a temporary directory outside the checkout was refused");
});

test("a saved record published through the gate is the committed run, and the gate guards the directory", () => {
  const { entry } = committedTapeRecord();
  const out = temporary("record");
  const recordFile = path.join(PUBLISHED_DIR, entry.artifacts.record);
  const republished = publisher.publish({ record: recordFile, out });
  assert.equal(republished.run_id, entry.run_id, "republishing the committed record produced a different run");
  assert.equal(republished.eligibility.eligible, true);
  assert.match(republished.eligibility.basis, /synthetic run of a committed fixture/);
  // The check over the same directory agrees, so `--record` writes exactly what the CLI route writes.
  const checked = publisher.publish({ record: recordFile, out, check: true });
  assert.deepEqual(checked.problems, []);
  // The documents must not depend on the operating system that wrote them, whichever one runs this suite.
  for (const file of Object.values(republished.files)) {
    assert.ok(
      !fs.readFileSync(file, "utf8").includes("<published>\\"),
      `${path.basename(file)} carries the publisher's own path separator`
    );
  }
  // And the gate refuses a directory this route has no business writing into.
  assert.throws(
    () => publisher.publish({ record: recordFile, out: path.join(ROOT, "docs") }),
    (error) => error instanceof publisher.PublicationRefused && error.problems.some((problem) => problem.code === "out_of_tree")
  );
});

test("the command line refuses an ineligible record with its own exit code", () => {
  const out = temporary("cli");
  const { record } = committedTapeRecord();
  const research = {
    ...record,
    identity: { ...record.identity, dataset: { ...record.identity.dataset, path: "backtester/tmp/tape.json" } }
  };
  const file = path.join(out, "research.json");
  fs.writeFileSync(file, JSON.stringify(research, null, 2) + "\n", "utf8");
  const runs = path.join(out, "runs");
  const result = spawnSync(
    process.execPath,
    [path.join(ROOT, "scripts", "publish_engine_run.js"), "--record", file, "--out", runs],
    { cwd: ROOT, encoding: "utf8" }
  );
  assert.equal(result.status, 2, `expected exit 2, got ${result.status}: ${result.stdout}${result.stderr}`);
  const printed = JSON.parse(result.stderr);
  assert.equal(printed.code, "publication_refused");
  assert.deepEqual(printed.problems.map((problem) => problem.code), ["dataset_not_a_committed_fixture"]);
  assert.ok(!fs.existsSync(runs), "a refused publication created the output directory");
});

test("the workflow refuses to publish anything the publisher would refuse", () => {
  const workflow = readText(publisher.WORKFLOW_FILE);
  // The branch GitHub Pages serves is the only one a dispatch may publish from.
  assert.match(workflow, /\$\{\{ github\.event\.repository\.default_branch \}\}/, "the workflow does not know which branch the page reads");
  assert.match(workflow, /Refuse to publish off the branch the page reads/);
  // And the written record is put back through the publisher's own gate before `git add`.
  assert.match(workflow, /publisher\.publicationProblems\(record/, "the commit is not re-checked against the publication gate");
  assert.match(workflow, /Re-check the written record against the publication gate/);
  // The architecture the route touches is stated where an operator reads it: an adapter, not the n8n pair.
  assert.match(workflow, /registered adapter/);
  assert.match(workflow, /does \*\*not\*\* call the deployed Layer 1 pair over n8n/);
  // Cancellation is two different things, and the file says which one keeps a record.
  assert.match(workflow, /GitHub-level cancellation/);
  assert.match(workflow, /cooperative stop/);
});
