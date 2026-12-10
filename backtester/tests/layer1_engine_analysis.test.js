"use strict";

/**
 * Reading a saved run, as tests.
 *
 * The claim under test is that a saved record can be described without being re-run and without being trusted: every
 * count in an analysis is a count of what the file already says, the summary the run published is carried verbatim and
 * cross-checked rather than repaired, and a comparison between two runs is refused unless the two runs answer the same
 * question.
 *
 * The records used here are the two committed demonstrations, so a change to the controller, the model or a dataset shows
 * up as an analysis that no longer reconciles.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const analysis = require("../lib/layer1_engine/analysis");
const registry = require("../lib/layer1_engine/registry");
const store = require("../lib/usd_layer1_backtester/run_store");
const cli = require("../scripts/run_l1_engine");

const ROOT = path.join(__dirname, "..", "..");
const CLI = path.join(ROOT, "backtester", "scripts", "run_l1_engine.js");
const USD_RECORD = "backtester/fixtures/engine-demo/run-record-v1.json";
const CHF_RECORD = "backtester/fixtures/engine-demo/run-record-chf-v1.json";
const asSaved = (value) => JSON.parse(JSON.stringify(value));
const readRecord = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));

function runCli(args) {
  const result = spawnSync(process.execPath, [CLI, ...args], { cwd: ROOT, encoding: "utf8" });
  return { status: result.status, doc: result.stdout ? JSON.parse(result.stdout) : null, stderr: result.stderr };
}

test("a saved run decomposes into counts a reader can check by hand", () => {
  const document = analysis.analyseRunRecord(readRecord(USD_RECORD));
  assert.equal(document.schema_version, analysis.ANALYSIS_VERSION);
  assert.equal(document.state, "completed");
  assert.equal(document.decisions_complete, true);

  assert.deepEqual(
    [document.sessions.planned, document.sessions.recorded, document.sessions.stored],
    [8, 8, 8]
  );
  assert.deepEqual(document.sessions.dates, [
    "2025-12-01",
    "2025-12-02",
    "2025-12-03",
    "2025-12-04",
    "2025-12-05",
    "2025-12-08",
    "2025-12-09",
    "2025-12-10"
  ]);

  // Statuses are counted twice on purpose: once from the decisions, once from the summary the run published.
  assert.deepEqual(document.statuses.derived, { allowed: 5, abstained: 3, blocked: 0, other: 0 });
  assert.deepEqual(document.statuses.stored, { blocked: 0, allowed: 5, abstained: 3 });

  // Every market is a bucket of counters, and no bucket is a score: the analysis will not hand a reader a number the
  // run did not publish.
  assert.deepEqual(document.markets.map((market) => market.market), ["BTCUSD", "EURUSD", "NAS100", "XAUUSD"]);
  for (const bucket of document.markets) {
    assert.deepEqual(Object.keys(bucket), ["market", "hit", "miss", "flat", "no_outcome", "no_call", "unrecognised"]);
    assert.equal(bucket.hit + bucket.miss + bucket.flat + bucket.no_outcome + bucket.no_call, 8);
    assert.equal("accuracy" in bucket, false);
  }
  assert.deepEqual(document.pooled, { hit: 16, miss: 2, flat: 1, no_outcome: 1, no_call: 12 });
  assert.equal(document.participation.stored, 0.625);
  assert.match(document.participation.note, /not recomputed here/);
  assert.deepEqual(document.validation, {
    structural_accepted: 8,
    structural_blocked: 0,
    receipted_complete: 0,
    receipted_incomplete: 8
  });

  // Abstentions and blocks are grouped by the reason the record gives, so the groups add up to the abstentions.
  assert.equal(document.abstentions.total, 3);
  assert.deepEqual(document.abstentions.missing_inputs, [
    { key: "broad_dollar_d20_pct", count: 1 },
    { key: "broad_dollar_d5_pct", count: 1 }
  ]);
  assert.equal(document.abstentions.by_reason.reduce((total, entry) => total + entry.count, 0), 3);
  assert.deepEqual(document.blocks, { total: 0, by_code: [] });

  // Each morning carries the instant its cutoff resolved to, what it scored, and what the modules did.
  assert.equal(document.days.length, 8);
  const first = document.days[0];
  assert.deepEqual(Object.keys(first), [
    "date",
    "status",
    "direction",
    "conviction",
    "raw_score",
    "markets_scored",
    "markets",
    "cutoff_at_utc",
    "contract_cutoff_at_utc",
    "receipted_complete",
    "warning_codes",
    "reason",
    "missing_inputs",
    "blocked_codes",
    "module_states"
  ]);
  assert.deepEqual([first.date, first.status, first.direction, first.markets_scored], ["2025-12-01", "abstained", "NO_CALL", 4]);
  assert.equal(first.conviction, null);
  assert.equal(first.raw_score, null);
  assert.equal(first.cutoff_at_utc, "2025-12-01T05:00:00.000Z");
  assert.equal(first.cutoff_at_utc, first.contract_cutoff_at_utc);
  assert.equal(first.receipted_complete, false);
  assert.deepEqual(first.markets, { EURUSD: "no_call", XAUUSD: "no_call", NAS100: "no_call", BTCUSD: "no_call" });
  assert.deepEqual(first.module_states, {
    dxy_direction_broker_cfd: "not_run",
    four_markets: "no_outcome",
    l2l_full_5r: "blocked_on_history",
    l2l_half_3r: "blocked_on_history"
  });

  // The modules are listed in the order the catalogue declares them, not in the order they were counted.
  assert.deepEqual(document.tests.modules.map((module) => [module.id, module.ordinal]), [
    ["dxy_direction_broker_cfd", 1],
    ["four_markets", 2],
    ["l2l_full_5r", 3],
    ["l2l_half_3r", 4]
  ]);
  assert.deepEqual(document.tests.declared, ["dxy_direction_broker_cfd", "four_markets", "l2l_full_5r", "l2l_half_3r"]);
  assert.equal(document.tests.defaulted, true);
  assert.deepEqual(document.tests.scored_markets, ["EURUSD", "XAUUSD", "NAS100", "BTCUSD"]);

  // Nothing was left over, and nothing needed inventing.
  assert.deepEqual(document.unrecognised_results, []);
  assert.equal(document.reconciliation.checked, true);
  assert.equal(document.reconciliation.matches, true);
  assert.equal(document.reconciliation.compared.length, 34);
  assert.deepEqual(document.reconciliation.mismatches, []);
  assert.match(document.reconciliation.scored_basis, /scored is compared as hit \+ miss/);
});

test("a summary is carried verbatim and cross-checked, so an edited decision is reported and never repaired", () => {
  const record = readRecord(USD_RECORD);
  // The summary the run published is carried as it was saved: the analysis does not recompute accuracy or a bound.
  assert.deepEqual(analysis.analyseRunRecord(record).stored_summary, record.result.summary);

  const edited = asSaved(record);
  const allowed = edited.decisions.find((decision) => decision.status === "allowed");
  assert.equal(allowed.results.EURUSD, "hit");
  allowed.results.EURUSD = "miss";

  const document = analysis.analyseRunRecord(edited);
  assert.equal(document.reconciliation.checked, true);
  assert.equal(document.reconciliation.matches, false);
  assert.deepEqual(document.reconciliation.mismatches, [
    { scope: "market:EURUSD", field: "hit", derived: 4, stored: 5 },
    { scope: "market:EURUSD", field: "miss", derived: 1, stored: 0 },
    { scope: "pooled", field: "hit", derived: 15, stored: 16 },
    { scope: "pooled", field: "miss", derived: 3, stored: 2 }
  ]);
  // The stored figure is untouched and the note says why: a disagreement is a finding about the record, not a number to
  // be quietly corrected.
  assert.equal(document.stored_summary.pooled.accuracy, 0.8889);
  assert.match(document.notes.join(" "), /decomposed counts do not agree with the published summary/);
  assert.equal(document.markets.find((bucket) => bucket.market === "EURUSD").hit, 4);
});

test("an unrecognised outcome or status is counted apart instead of landing in a bucket that flatters the run", () => {
  const record = readRecord(USD_RECORD);

  const outcome = asSaved(record);
  outcome.decisions[1].results.EURUSD = "spicy";
  const withOutcome = analysis.analyseRunRecord(outcome);
  assert.deepEqual(withOutcome.unrecognised_results, [{ date: "2025-12-02", market: "EURUSD", result: "spicy" }]);
  const eur = withOutcome.markets.find((bucket) => bucket.market === "EURUSD");
  // The unknown value is shown as it was stored, counted in its own counter, and kept out of hit, miss and no_call.
  assert.deepEqual(eur, { market: "EURUSD", hit: 4, miss: 0, flat: 0, no_outcome: 0, no_call: 3, unrecognised: 1 });
  assert.equal(withOutcome.days[1].markets.EURUSD, "spicy");
  assert.deepEqual(withOutcome.pooled, { hit: 15, miss: 2, flat: 1, no_outcome: 1, no_call: 12 });
  assert.equal(withOutcome.reconciliation.matches, false);

  const status = asSaved(record);
  status.decisions[1].status = "weird";
  const withStatus = analysis.analyseRunRecord(status);
  // An unknown status is its own counter and its morning carries no outcome: nothing is guessed into allowed or blocked.
  assert.deepEqual(withStatus.statuses.derived, { allowed: 4, abstained: 3, blocked: 0, other: 1 });
  assert.equal(withStatus.days[1].status, "weird");
  assert.deepEqual(withStatus.days[1].markets, { EURUSD: "no_call", XAUUSD: "no_call", NAS100: "no_call", BTCUSD: "no_call" });
  assert.deepEqual(withStatus.pooled, { hit: 12, miss: 2, flat: 1, no_outcome: 1, no_call: 16 });
  assert.equal(withStatus.stored_summary.pooled.hit, 16);
});

test("an object that is not a saved run is refused, and two runs are compared only when they answer the same question", () => {
  // Reading is a check, not a coercion: an object without a run_id, an identity or decisions is refused by name.
  assert.throws(
    () => analysis.analyseRunRecord({}),
    (error) => {
      assert.equal(error.name, "AnalysisRefused");
      assert.equal(error.code, "record_foreign");
      return true;
    }
  );
  assert.throws(
    () => analysis.analyseRunRecord(null),
    (error) => error.name === "AnalysisRefused" && error.code === "record_invalid"
  );

  const usd = readRecord(USD_RECORD);
  const chf = readRecord(CHF_RECORD);

  // The same saved run, analysed twice, compares to zero - and the comparison says in its own body that it is not a
  // benchmark, so it cannot be quoted as one.
  const self = analysis.compareRuns(usd, asSaved(usd));
  assert.equal(self.schema_version, analysis.COMPARISON_VERSION);
  assert.equal(self.comparable, true);
  assert.equal(self.not_a_benchmark, true);
  assert.equal(self.identical, true);
  assert.deepEqual(self.basis.dates, analysis.analyseRunRecord(usd).sessions.dates);
  assert.deepEqual(self.runs.first.run_id, self.runs.second.run_id);
  for (const entry of self.per_market) {
    for (const counter of analysis.COUNTERS) assert.equal(entry.delta[counter], 0, `${entry.market}.${counter}`);
    assert.deepEqual(entry.first, entry.second);
  }
  assert.deepEqual(self.pooled.delta, { hit: 0, miss: 0, flat: 0, no_outcome: 0, no_call: 0 });
  assert.equal(self.per_day.length, 8);
  assert.equal(self.per_day.every((day) => day.changed.length === 0), true);
  assert.match(self.notes[2], /determinism check/);

  // A difference is refused, and the refusal names every way the two runs differ rather than the first.
  assert.throws(
    () => analysis.compareRuns(usd, chf),
    (error) => {
      assert.equal(error.name, "AnalysisRefused");
      assert.equal(error.code, "runs_not_comparable");
      assert.equal(error.stage, "comparison");
      assert.equal(error.problems.length, 5);
      assert.match(error.problems[0], /different assets: USD and CHF/);
      assert.match(error.problems[1], /different backtests/);
      assert.match(error.problems[2], /read different datasets/);
      assert.match(error.problems[3], /asked different test selections/);
      assert.match(error.problems[4], /recorded different mornings/);
      assert.deepEqual(error.detail, { first: "usd-l1-engine-demo-synthetic", second: "chf-l1-engine-demo-synthetic" });
      return true;
    }
  );

  // A run under a different validation mode is a different question even when everything else is equal.
  const receipted = asSaved(usd);
  receipted.identity.configuration.validation_mode = "receipted";
  assert.throws(
    () => analysis.compareRuns(usd, receipted),
    (error) => {
      assert.equal(error.code, "runs_not_comparable");
      assert.deepEqual(error.problems, ["the runs used different validation modes: structural and receipted"]);
      return true;
    }
  );

  // A partial run is never compared as if it were whole.
  const partial = asSaved(usd);
  partial.state = "running";
  partial.result = null;
  assert.throws(
    () => analysis.compareRuns(usd, partial),
    (error) => {
      assert.equal(error.code, "runs_not_comparable");
      assert.match(error.problems.join(" | "), /published no summary/);
      return true;
    }
  );
});

test("the daylight-saving dataset moves each morning's cutoff instant and keeps the declared wall-clock time", () => {
  // The one place a fixed hour count would be wrong: the same 08:00 Zurich cutoff is 07:00Z in CET and 06:00Z in CEST.
  // The analysis reports the instant every morning actually used, so the boundary is visible in the record rather than
  // in a comment.
  const declaration = cli.resolve({ asset: "chf-engine-demo", dataset: "dst" });
  assert.equal(declaration.dataset_path, "backtester/fixtures/engine-demo/second-currency-dst-dataset-v1.json");
  const document = analysis.analyseRunRecord(cli.execute(declaration, {}));

  assert.deepEqual(document.sessions.dates, [
    "2026-03-26",
    "2026-03-27",
    "2026-03-30",
    "2026-03-31",
    "2026-10-22",
    "2026-10-23",
    "2026-10-26",
    "2026-10-27"
  ]);
  assert.deepEqual(
    document.days.map((day) => [day.date, day.cutoff_at_utc]),
    [
      ["2026-03-26", "2026-03-26T07:00:00.000Z"],
      ["2026-03-27", "2026-03-27T07:00:00.000Z"],
      ["2026-03-30", "2026-03-30T06:00:00.000Z"],
      ["2026-03-31", "2026-03-31T06:00:00.000Z"],
      ["2026-10-22", "2026-10-22T06:00:00.000Z"],
      ["2026-10-23", "2026-10-23T06:00:00.000Z"],
      ["2026-10-26", "2026-10-26T07:00:00.000Z"],
      ["2026-10-27", "2026-10-27T07:00:00.000Z"]
    ]
  );
  // The cutoff the validator used and the cutoff the contract declares are the same instant on every morning.
  for (const day of document.days) assert.equal(day.cutoff_at_utc, day.contract_cutoff_at_utc, day.date);

  assert.deepEqual(document.provenance.session_contract, {
    cutoff_local: "08:00",
    cutoff_zone: "Europe/Zurich",
    endpoint_local: "08:00",
    endpoint_zone: "Europe/Zurich",
    endpoint_day_offset: 1,
    nominal_hours: 24,
    session_start_weekdays: [1, 2, 3, 4, 5],
    declared: true,
    source: "dataset.session_contract"
  });
  assert.equal(document.provenance.dataset.path, "backtester/fixtures/engine-demo/second-currency-dst-dataset-v1.json");
  assert.equal(document.reconciliation.matches, true);
  // The mornings still carry no full timestamp on their inputs, and the analysis says so instead of assuming one.
  assert.deepEqual(document.days[0].warning_codes, ["unclocked_inputs"]);
});

test("the command line analyses and compares saved runs, and never exits zero on a refusal", () => {
  // Analysis of a saved record: the record is reopened by the store, and the reopen verdict travels with the reading.
  const usd = runCli(["--analyse", USD_RECORD]);
  assert.equal(usd.status, 0);
  assert.equal(usd.doc.run_id, "e6fb57611ce722c0");
  assert.equal(usd.doc.reconciliation.matches, true);
  assert.deepEqual(usd.doc.provenance.reopened, {
    file: USD_RECORD,
    identity_reproduces: true,
    dataset_digest_matches: null,
    // The record carries no execution digest (it executes over no tape), so there is nothing to compare and the
    // reopen says "not checked" rather than reporting a match it did not make.
    execution_digest_matches: null,
    complete: true
  });
  const chf = runCli(["--analyse", CHF_RECORD]);
  assert.equal(chf.status, 0);
  assert.equal(chf.doc.run_id, "eee618cd679843d9");
  assert.equal(chf.doc.provenance.reopened.identity_reproduces, true);

  // The same run against itself is a determinism check, not a benchmark.
  const self = runCli(["--compare", USD_RECORD, "--against", USD_RECORD]);
  assert.equal(self.status, 0);
  assert.equal(self.doc.identical, true);
  assert.equal(self.doc.not_a_benchmark, true);

  // Two questions are refused with exit 1 and every reason listed.
  const cross = runCli(["--compare", USD_RECORD, "--against", CHF_RECORD]);
  assert.equal(cross.status, 1);
  assert.equal(cross.doc.refused, true);
  assert.equal(cross.doc.kind, "AnalysisRefused");
  assert.equal(cross.doc.code, "runs_not_comparable");
  assert.equal(cross.doc.problems.length, 5);

  // A bad argument is exit 2 and is not dressed up as a refusal of the data.
  const noAgainst = runCli(["--compare", USD_RECORD]);
  assert.equal(noAgainst.status, 2);
  assert.equal(noAgainst.doc.refused, false);
  assert.match(noAgainst.doc.error, /names no second run; pass --against/);

  const unknown = runCli(["--bogus"]);
  assert.equal(unknown.status, 2);
  assert.equal(unknown.doc.code, "error");
  assert.match(unknown.doc.error, /unexpected option: --bogus/);

  const missing = runCli(["--analyse", "backtester/fixtures/engine-demo/nope.json"]);
  assert.equal(missing.status, 1);
  assert.equal(missing.doc.kind, "RunRefused");
  assert.equal(missing.doc.code, "record_missing");
  assert.equal(missing.doc.stage, "open");

  // A run saved into a directory is reopened and analysed from that directory by its run id alone.
  const runDir = fs.mkdtempSync(path.join(os.tmpdir(), "l1-engine-analysis-"));
  try {
    const saved = runCli(["--asset", "chf-engine-demo", "--dataset", "dst", "--save", "--run-dir", runDir]);
    assert.equal(saved.status, 0);
    assert.equal(saved.doc.state, "completed");
    assert.equal(saved.doc.saved, path.join(runDir, `${saved.doc.run_id}.json`));
    assert.equal(fs.existsSync(path.join(runDir, `${saved.doc.run_id}.json`)), true);

    const opened = runCli(["--open", saved.doc.run_id, "--run-dir", runDir]);
    assert.equal(opened.status, 0);
    assert.equal(opened.doc.ok, true);
    assert.equal(opened.doc.run_id, saved.doc.run_id);
    assert.equal(opened.doc.reopen.identity_reproduces, true);
    assert.equal(opened.doc.trading_days.length, 8);

    const reread = runCli(["--analyse", saved.doc.run_id, "--run-dir", runDir]);
    assert.equal(reread.status, 0);
    assert.equal(reread.doc.run_id, saved.doc.run_id);
    assert.equal(reread.doc.provenance.reopened.file, path.join(runDir, `${saved.doc.run_id}.json`));
    assert.equal(reread.doc.reconciliation.matches, true);
  } finally {
    fs.rmSync(runDir, { recursive: true, force: true });
  }
});

