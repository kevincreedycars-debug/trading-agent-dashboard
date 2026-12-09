"use strict";

/**
 * Second-currency portability, proved through the backtest controller and the save/reopen path.
 *
 * The January demonstration proves that a currency which is not USD reaches the same engine. It does not, by itself,
 * prove that the engine can carry a *different decision time in a different zone*, that it survives a daylight-saving
 * boundary, that the units and quote directions its numbers are reported in are declared, or that a dataset whose
 * configuration is missing or incompatible is refused. Those are the four claims this file checks, in that order, and
 * every one of them goes through the same `runBacktest` and the same `saveRunRecord`/`openRunRecord` the USD
 * demonstration uses. Nothing here is evidence about any CHF model: both datasets are labelled synthetic and the model
 * is a registered fixture.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const controller = require("../lib/usd_layer1_backtester/backtest_controller");
const store = require("../lib/usd_layer1_backtester/run_store");
const session = require("../lib/usd_session_engine_interface");
const chf = require("../lib/layer1_chf/chf_demo_model");
const chfCli = require("../scripts/run_chf_l1_engine_demo");

const ROOT = path.join(__dirname, "..", "..");
const DATASET_REL = "backtester/fixtures/engine-demo/second-currency-dataset-v1.json";
const DST_DATASET_REL = "backtester/fixtures/engine-demo/second-currency-dst-dataset-v1.json";
const CLI = path.join(ROOT, "backtester", "scripts", "run_chf_l1_engine_demo.js");

const dataset = JSON.parse(fs.readFileSync(path.join(ROOT, DATASET_REL), "utf8"));
const dstDataset = JSON.parse(fs.readFileSync(path.join(ROOT, DST_DATASET_REL), "utf8"));
const asSaved = (value) => JSON.parse(JSON.stringify(value));

/** Run a dataset through the store, which is the path the CLI and a saved record both take. */
function run(ds, datasetPath) {
  return store.executeRun({
    dataset: ds,
    datasetPath,
    adapter: chf.adapter,
    testModules: chfCli.DEFAULT_TESTS
  });
}

/** The resolved instant of a declared local time on a date, under a named contract. */
function resolved(date, contract) {
  return session.resolveSessionInContract(Date.parse(`${date}T00:00:00Z`), contract);
}

function runCli(args) {
  const result = spawnSync(process.execPath, [CLI, ...args], { cwd: ROOT, encoding: "utf8" });
  return { status: result.status, doc: result.stdout ? JSON.parse(result.stdout) : null };
}

test("a second currency's decision time is its own: 08:00 Zurich is not 05:00 London, and the run says which", () => {
  // The declaration, read by the controller rather than typed into the test.
  const declaration = controller.sessionContractFor(dataset);
  assert.equal(declaration.declared, true);
  assert.equal(declaration.contract.cutoff_local, "08:00");
  assert.equal(declaration.contract.cutoff_zone, "Europe/Zurich");
  assert.equal(declaration.contract.endpoint_local, "08:00");
  assert.equal(declaration.contract.session_start_weekdays.join(","), "1,2,3,4,5");

  // Two hours and one zone away from the committed contract, on the same calendar day.
  const zurich = resolved("2026-01-05", declaration.contract);
  const london = resolved("2026-01-05", session.SESSION_CONTRACT);
  assert.equal(zurich.cutoff_at_utc, "2026-01-05T07:00:00.000Z");
  assert.equal(london.cutoff_at_utc, "2026-01-05T05:00:00.000Z");
  assert.equal(zurich.cutoff_offset_abbrev, "CET");
  assert.equal(london.cutoff_offset_abbrev, "GMT");
  assert.equal(zurich.window_hours, 24);
  assert.equal(london.window_hours, 24);

  // The run is cut off at the declared instant, and its identity names the contract it was cut off in.
  const record = run(dataset, DATASET_REL);
  assert.deepEqual(record.identity.configuration.session_contract, {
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
  for (const decision of record.decisions) {
    assert.equal(decision.validation.structural_accepted, true, `${decision.date} was refused`);
    assert.equal(decision.validation.cutoff_at_utc, decision.validation.contract_cutoff_at_utc);
    assert.equal(decision.validation.contract_cutoff_at_utc.endsWith("T07:00:00.000Z"), true);
  }
  assert.equal(record.result.summary.statuses.allowed, 5);

  // The same sessions under a different declared decision time are refused morning by morning against the contract
  // they now declare, and the refusal names that contract rather than the USD one.
  const later = asSaved(dataset);
  later.session_contract.cutoff_local = "09:00";
  const blocked = controller.runBacktest({
    dataset: later,
    datasetPath: DATASET_REL,
    adapter: chf.adapter,
    testModules: chfCli.DEFAULT_TESTS,
    includeDecisions: true
  });
  assert.equal(blocked.summary.statuses.blocked, 8);
  const mismatch = blocked.decisions[0].validation.reasons.find((reason) => reason.code === "cutoff_mismatch");
  assert.ok(mismatch, "no cutoff_mismatch was raised");
  assert.match(mismatch.message, /the 09:00 Europe\/Zurich contract cuts off at 2026-01-05T08:00:00.000Z/);
  assert.equal(JSON.stringify(blocked.summary).includes("London"), false);
});

test("a daylight-saving boundary moves the UTC instant while the declared wall-clock time stays put", () => {
  const declaration = controller.sessionContractFor(dstDataset);
  assert.equal(declaration.declared, true);

  // Both 2026 EU changes, from the declared transitions rather than from a fixed hour count.
  const expected = {
    // The Friday before the spring change is CET; the Monday after it is CEST.
    "2026-03-26": ["2026-03-26T07:00:00.000Z", "CET"],
    "2026-03-27": ["2026-03-27T07:00:00.000Z", "CET"],
    "2026-03-30": ["2026-03-30T06:00:00.000Z", "CEST"],
    "2026-03-31": ["2026-03-31T06:00:00.000Z", "CEST"],
    // The Friday before the autumn change is CEST; the Monday after it is CET.
    "2026-10-22": ["2026-10-22T06:00:00.000Z", "CEST"],
    "2026-10-23": ["2026-10-23T06:00:00.000Z", "CEST"],
    "2026-10-26": ["2026-10-26T07:00:00.000Z", "CET"],
    "2026-10-27": ["2026-10-27T07:00:00.000Z", "CET"]
  };
  for (const [date, [instant, abbrev]] of Object.entries(expected)) {
    const resolvedSession = resolved(date, declaration.contract);
    assert.equal(resolvedSession.cutoff_at_utc, instant, `${date} resolved to the wrong instant`);
    assert.equal(resolvedSession.cutoff_offset_abbrev, abbrev, `${date} resolved to the wrong offset`);
    assert.equal(resolvedSession.window_hours, 24, `${date} is not a 24-hour session`);
  }
  // The same wall-clock time, two instants: that is the boundary, and it is the offset that moved. Across each change
  // the UTC time of day moves by an hour while the declared 08:00 local cutoff does not.
  const spring = [resolved("2026-03-27", declaration.contract), resolved("2026-03-30", declaration.contract)];
  assert.deepEqual(
    spring.map((entry) => [entry.cutoff_at_utc.slice(11, 16), entry.cutoff_offset_abbrev]),
    [["07:00", "CET"], ["06:00", "CEST"]]
  );
  const autumn = [resolved("2026-10-23", declaration.contract), resolved("2026-10-26", declaration.contract)];
  assert.deepEqual(
    autumn.map((entry) => [entry.cutoff_at_utc.slice(11, 16), entry.cutoff_offset_abbrev]),
    [["06:00", "CEST"], ["07:00", "CET"]]
  );

  // The committed contract resolves the same mornings to a different instant, so the contract is per-dataset.
  assert.equal(resolved("2026-03-26", session.SESSION_CONTRACT).cutoff_at_utc, "2026-03-26T05:00:00.000Z");
  assert.equal(resolved("2026-03-30", session.SESSION_CONTRACT).cutoff_at_utc, "2026-03-30T04:00:00.000Z");
  assert.notEqual(
    resolved("2026-10-26", declaration.contract).cutoff_at_utc,
    resolved("2026-10-26", session.SESSION_CONTRACT).cutoff_at_utc
  );

  // And the engine agrees with the table, morning by morning, without blocking a single one.
  const record = run(dstDataset, DST_DATASET_REL);
  assert.equal(record.state, "completed");
  assert.equal(record.decisions.length, 8);
  assert.equal(record.identity.configuration.session_contract.cutoff_zone, "Europe/Zurich");
  for (const decision of record.decisions) {
    assert.equal(
      decision.validation.contract_cutoff_at_utc,
      expected[decision.date][0],
      `${decision.date} was cut off at the wrong instant`
    );
    assert.equal(decision.validation.structural_accepted, true, `${decision.date} was blocked`);
    assert.deepEqual(decision.validation.reasons, [], `${decision.date} carries a refusal`);
  }
  assert.deepEqual(record.result.summary.statuses, { blocked: 0, allowed: 5, abstained: 3 });
  // The four CHF crosses are scored and no USD market key appears anywhere in the summary.
  assert.deepEqual(Object.keys(record.result.summary.markets), ["EURCHF", "USDCHF", "GBPCHF", "XAUCHF"]);
  const rendered = JSON.stringify(record.result.summary);
  for (const key of ["EURUSD", "XAUUSD", "NAS100", "BTCUSD"]) assert.equal(rendered.includes(key), false);
});

test("declared units and quote direction are checked, and a matrix that contradicts itself is refused", () => {
  // Every scored market declares the units its outcome is measured in and the direction its price moves.
  const scored = dataset.market_matrix.markets.filter((market) => market.role !== "primary");
  assert.equal(scored.length, 4);
  for (const market of scored) {
    assert.equal(market.quote_direction, "call_asset_is_quote_currency", `${market.key} declares no quote direction`);
    assert.equal(market.usd_bullish_predicts, "DOWN", `${market.key} declares the wrong sign for a CHF-per-unit quote`);
    assert.match(market.outcome_units, /per cent change/);
  }
  assert.equal(dataset.market_matrix.markets[0].quote_direction, "call_asset_is_the_index");
  assert.equal(dataset.market_matrix.call_semantics.quote_direction.length > 0, true);
  assert.equal(dataset.market_matrix.call_semantics.units.length > 0, true);
  // The model declares the units of the values it reads, so an abstention and a score are never unit-free.
  assert.deepEqual(chf.INPUT_CONTRACT.units, {
    chf_broad_d7_pct: "per cent change in the seven-day broad CHF index",
    chf_risk_gate_z: "standard deviations of the risk-appetite series"
  });
  assert.equal(chf.adapter.dataset_contract.session_contract.length > 0, true);

  // The good fixture passes, so the refusals below are about the contradiction rather than the shape.
  assert.deepEqual(controller.datasetMarketProblems(dataset), []);

  const variants = [
    {
      label: "a sign that contradicts the declared quote direction",
      mutate: (copy) => { copy.market_matrix.markets[1].usd_bullish_predicts = "UP"; },
      expect: /market EURCHF declares quote_direction call_asset_is_quote_currency, so a bullish CHF predicts DOWN/
    },
    {
      label: "a scored market with no quote direction",
      mutate: (copy) => { delete copy.market_matrix.markets[1].quote_direction; },
      expect: /market EURCHF declares no quote_direction/
    },
    {
      label: "a scored market with no outcome units",
      mutate: (copy) => { delete copy.market_matrix.markets[2].outcome_units; },
      expect: /market USDCHF declares no outcome_units/
    },
    {
      label: "a quote direction that is not a declared direction",
      mutate: (copy) => { copy.market_matrix.markets[3].quote_direction = "up_is_bad"; },
      expect: /declares quote_direction "up_is_bad", which is not one of/
    }
  ];
  for (const variant of variants) {
    const copy = asSaved(dataset);
    variant.mutate(copy);
    const problems = controller.datasetMarketProblems(copy);
    assert.match(problems.join(" | "), variant.expect, variant.label);
    let progress = 0;
    assert.throws(
      () => store.executeRun({
        dataset: copy,
        datasetPath: DATASET_REL,
        adapter: chf.adapter,
        testModules: chfCli.DEFAULT_TESTS,
        onProgress: () => { progress += 1; }
      }),
      (error) => {
        assert.equal(error.name, "RunRefused", variant.label);
        assert.equal(error.stage, "pre_execution", variant.label);
        assert.match(error.problems.join(" | "), variant.expect, variant.label);
        return true;
      },
      variant.label
    );
    assert.equal(progress, 0, `${variant.label} produced a progress event`);
  }
});

test("missing or incompatible session configuration is refused, and the saved record reopens across the boundary", () => {
  const variants = [
    {
      label: "a CHF dataset with no session contract",
      mutate: (copy) => { delete copy.session_contract; },
      expect: /carries no session_contract, so its mornings would be resolved by the committed USD contract/
    },
    {
      label: "a cutoff that is not a time of day",
      mutate: (copy) => { copy.session_contract.cutoff_local = "8am"; },
      expect: /cutoff_local must be an HH:MM wall-clock time/
    },
    {
      label: "a zone with no declared transitions",
      mutate: (copy) => {
        copy.session_contract.cutoff_zone = "Europe/Atlantis";
        copy.session_contract.endpoint_zone = "Europe/Atlantis";
      },
      expect: /unknown zone Europe\/Atlantis/
    },
    {
      label: "an endpoint in another zone",
      mutate: (copy) => { copy.session_contract.endpoint_zone = "Europe/London"; },
      expect: /the endpoint zone Europe\/London is not the cutoff zone Europe\/Zurich/
    },
    {
      label: "a session longer than one local day",
      mutate: (copy) => { copy.session_contract.endpoint_day_offset = 2; },
      expect: /endpoint_day_offset 2; a session is one local day/
    },
    {
      label: "a nominal window that is not a day",
      mutate: (copy) => { copy.session_contract.nominal_hours = 23; },
      expect: /declares nominal_hours 23/
    }
  ];

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "chf-portability-refuse-"));
  for (const variant of variants) {
    const copy = asSaved(dataset);
    variant.mutate(copy);

    assert.match(controller.datasetSessionProblems(copy).join(" | "), variant.expect, variant.label);

    // Refused at pairing time, before a progress event exists.
    let progress = 0;
    assert.throws(
      () => store.executeRun({
        dataset: copy,
        datasetPath: DATASET_REL,
        adapter: chf.adapter,
        testModules: chfCli.DEFAULT_TESTS,
        onProgress: () => { progress += 1; }
      }),
      (error) => {
        assert.equal(error.name, "RunRefused", variant.label);
        assert.equal(error.stage, "pre_execution", variant.label);
        assert.match(error.problems.join(" | "), variant.expect, variant.label);
        return true;
      },
      variant.label
    );
    assert.equal(progress, 0, `${variant.label} produced a progress event`);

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

    // And refused at the command line, with the offending fact in the printed document.
    const file = path.join(dir, "variant.json");
    fs.writeFileSync(file, JSON.stringify(copy, null, 2), "utf8");
    const cli = runCli(["--dataset", file]);
    assert.equal(cli.status, 1, variant.label);
    assert.equal(cli.doc.refused, true, variant.label);
    assert.match(cli.doc.problems.join(" | "), variant.expect, variant.label);
  }
  fs.rmSync(dir, { recursive: true, force: true });
});

test("the saved run reopens across both daylight-saving boundaries and explains its mornings", () => {
  const record = run(dstDataset, DST_DATASET_REL);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "chf-portability-save-"));
  const saved = path.join(dir, "run-record-chf-dst-v1.json");
  store.saveRunRecord(record, { file: saved });

  const opened = store.openRunRecord({ file: saved, dataset: dstDataset });
  assert.equal(opened.reopen.identity_reproduces, true);
  assert.equal(opened.reopen.dataset_digest_matches, true);
  assert.equal(opened.reopen.complete, true);
  assert.equal(opened.identity.configuration.session_contract.cutoff_local, "08:00");
  assert.deepEqual(asSaved(opened.result), asSaved(record.result));
  assert.deepEqual(asSaved(opened.decisions), asSaved(record.decisions));
  // The scoring claim survives the round trip once, on the result, and was never published.
  assert.equal(opened.result.scoring.claim, "proxy");
  assert.equal(opened.result.scoring.published, false);

  // The explanations survive the boundary: an abstention on the Monday after the spring change, and a call on the
  // Monday after the autumn change, read from the stored decision rather than from a re-run.
  const springAbstention = opened.explanationFor("2026-03-30");
  assert.equal(springAbstention.status, "abstained");
  assert.equal(springAbstention.validation.accepted, true);
  assert.deepEqual(springAbstention.market_results, {
    EURCHF: "no_call", USDCHF: "no_call", GBPCHF: "no_call", XAUCHF: "no_call"
  });
  const autumnCall = opened.explanationFor("2026-10-26");
  assert.equal(autumnCall.status, "allowed");
  assert.equal(autumnCall.direction, "BULLISH");
  assert.deepEqual(autumnCall.market_results, { EURCHF: "hit", USDCHF: "hit", GBPCHF: "hit", XAUCHF: "hit" });
  assert.equal(opened.explanationFor("2026-03-28"), null, "a Saturday is not a session and must not be explained");

  // The digest is not vacuous: the January dataset does not reopen against this record.
  const foreign = store.openRunRecord({ file: saved, dataset });
  assert.equal(foreign.reopen.dataset_digest_matches, false);

  // The same round trip through the command line, which is what an onboarding reader runs.
  const cliFile = path.join(dir, "cli.json");
  const cliSave = runCli(["--dataset", DST_DATASET_REL, "--save", cliFile]);
  assert.equal(cliSave.status, 0);
  const cliReopen = runCli(["--dataset", DST_DATASET_REL, "--reopen", cliFile]);
  assert.equal(cliReopen.status, 0);
  assert.equal(cliReopen.doc.reopen.complete, true);
  assert.equal(cliReopen.doc.reopen.dataset_digest_matches, true);
  assert.equal(cliReopen.doc.backtest.id, "chf-l1-engine-demo-synthetic");
  assert.equal(cliReopen.doc.model.id, chf.ID);
  assert.equal(cliReopen.doc.trading_days.length, 8);
  assert.deepEqual(cliReopen.doc.summary.statuses, { blocked: 0, allowed: 5, abstained: 3 });
  fs.rmSync(dir, { recursive: true, force: true });
});




