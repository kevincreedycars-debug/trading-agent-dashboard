"use strict";

/**
 * The Layer 1 engine, driven from a declaration (research only).
 *
 *   node backtester/scripts/run_l1_engine.js --list
 *   node backtester/scripts/run_l1_engine.js --asset chf-engine-demo --run
 *   node backtester/scripts/run_l1_engine.js --asset chf-engine-demo --dataset dst --run
 *   node backtester/scripts/run_l1_engine.js --asset usd-engine-demo --tests four_markets --run
 *   node backtester/scripts/run_l1_engine.js --asset usd-engine-demo --run --save <path>
 *   node backtester/scripts/run_l1_engine.js --open <run_id | record path>
 *   node backtester/scripts/run_l1_engine.js --analyse <run_id | record path>
 *   node backtester/scripts/run_l1_engine.js --compare <a> --against <b>
 *
 * One command, four things: list what the registry declares, run a declared asset, reopen a saved run, and analyse or
 * compare saved runs. It exists so a currency reaches the engine by being *registered* rather than by another copy of
 * `run_usd_l1_engine_demo.js`: the adapter, the dataset and the test selection come from
 * `backtester/lib/layer1_engine/registry.js`, and the run, the identity, the save, the reopen and the analysis are the
 * shared code path in `run_store.js` and `analysis.js`.
 *
 * Nothing here defaults the asset. A run names the asset it runs, because "which declaration produced this record" is
 * the question the registry exists to answer, and a silent default would answer it with a guess.
 *
 * Every output is one JSON document on stdout and nothing else. A refusal exits 1, a bad argument exits 2. Nothing here
 * reads the network, collects a value, writes a feed, touches live trading or publishes a result: every registered asset
 * is a labelled synthetic fixture, and every record repeats that next to its numbers.
 */

const fs = require("node:fs");
const path = require("node:path");

const analysis = require("../lib/layer1_engine/analysis");
const reclaim = require("../../lib/layer1_backtesting/l2l_reclaim");
const registry = require("../lib/layer1_engine/registry");
const store = require("../lib/usd_layer1_backtester/run_store");
const runner = require("./run_usd_l1_engine_demo");

const SCRIPT = "backtester/scripts/run_l1_engine.js";
const ROOT = runner.ROOT;

/**
 * A request the command line itself will not accept - a scope the rule does not know, say - refused before anything is
 * resolved or executed.
 *
 * It carries the same `code` / `stage` / `problems` shape as the registry's and the store's refusals so the printed
 * document stays one envelope: a caller reads `arming_unknown` at stage `arguments` and knows no run was attempted,
 * rather than parsing an error sentence to work that out.
 */
class ArgumentRefused extends Error {
  constructor(problems, { code = "bad_argument", stage = "arguments" } = {}) {
    const list = (Array.isArray(problems) ? problems : [problems]).filter(Boolean);
    super(`bad argument: ${list[0] || "no reason given"}`);
    this.name = "ArgumentRefused";
    this.code = code;
    this.stage = stage;
    this.problems = list;
  }
}

/** `--list`: the registry as a document, with or without executing each adapter. */
function listReport(args) {
  const document = registry.publicRegistry({ resolveAdapters: args.adapters === true });
  return {
    ok: true,
    registry: document,
    note:
      "every asset here is a synthetic fixture with its own backtest. Nothing in this list is a published selection, and " +
      "no entry is registered in model_registry.js."
  };
}

/** `--open`: the record, its reopen verdict and each morning's explanation. */
function openReport(reference, args) {
  const opened = openTarget(reference, args);
  return {
    ok: opened.reopen.complete === true,
    label: opened.labels.statement,
    file: opened.file,
    run_id: opened.run_id,
    state: opened.state,
    reopen: opened.reopen,
    asset: opened.identity.asset,
    backtest: opened.identity.backtest,
    model: opened.identity.model,
    requirements: opened.identity.requirements,
    dataset: opened.identity.dataset,
    period: opened.identity.period,
    progress: {
      expected: opened.progress.expected,
      completed: opened.progress.completed,
      cancelled: opened.progress.cancelled
    },
    summary: opened.summary,
    trading_days: opened.decisions.map((decision) => {
      const explanation = opened.explanationFor(decision.date);
      return {
        date: explanation.date,
        labelled: explanation.labelled,
        status: explanation.status,
        direction: explanation.direction,
        conviction: explanation.conviction,
        reason: explanation.reason,
        missing_inputs: explanation.missing_inputs,
        gate: explanation.validation.reason_codes,
        markets: explanation.market_results
      };
    })
  };
}

/** `--analyse`: the analysis document is the product, so it is printed as itself rather than wrapped in a report. */
function analyseReport(reference, args) {
  const opened = openTarget(reference, args);
  const record = {
    schema_version: store.RUN_RECORD_VERSION,
    run_id: opened.run_id,
    identity: opened.identity,
    labels: opened.labels,
    state: opened.state,
    result: opened.result,
    decisions: opened.decisions
  };
  const document = analysis.analyseRunRecord(record);
  document.provenance.reopened = {
    file: opened.file,
    identity_reproduces: opened.reopen.identity_reproduces === true,
    dataset_digest_matches: opened.reopen.dataset_digest_matches,
    execution_digest_matches: opened.reopen.execution_digest_matches,
    complete: opened.reopen.complete === true
  };
  return document;
}

/** `--compare`: two saved runs, compared only when the comparison can mean something. */
function compareReport(first, second, args) {
  const left = analyseReport(first, args);
  const right = analyseReport(second, args);
  return analysis.compareAnalyses(left, right);
}

/** `--repeat`: the same declaration twice, through the comparison rather than through a string comparison. */
function repeatReport(declaration, args) {
  const first = execute(declaration, args);
  const second = execute(declaration, args);
  const comparison = analysis.compareRuns(first, second);
  return {
    ok: comparison.identical,
    repeatable: comparison.identical,
    same_run_id: first.run_id === second.run_id,
    first_run_id: first.run_id,
    second_run_id: second.run_id,
    asset: first.identity.asset,
    asset_key: declaration.asset_key,
    summary: first.result ? first.result.summary : null,
    comparison: {
      identical: comparison.identical,
      per_day_changed: comparison.per_day.filter((day) => day.changed.length > 0),
      pooled_delta: comparison.pooled.delta
    },
    note:
      "the declaration was executed twice; identical output is what a run whose id is its identity and whose inputs are " +
      "the dataset - not a clock - is supposed to produce"
  };
}

function usage() {
  return [
    "Usage: node " + SCRIPT + " [options]",
    "",
    "  --list                 print the registry: every declared asset, its datasets and its test selections",
    "  --adapters             with --list, load each adapter so its id, version and role are printed too",
    "  --asset <key>          the registered asset to run (no default; see --list)",
    "  --dataset <key|path>   a dataset the asset registers (default: the asset's declared default)",
    "  --tests <ids>          comma-separated test modules the asset declares (default: its declared default)",
    "  --from / --to          inclusive trading-day range over the dataset's sessions",
    "  --dates <a,b>          explicit trading days",
    "  --validation <mode>    structural (default) | receipted",
    "  --arming <scope>       per_line (the dataset's declaration) | first_per_pair; a run-level choice the documented L2L",
    "                         rule applies and the run identity binds, never an edit to the dataset",
    "  --backtest <id>        name the backtest a run or a reopen must belong to",
    "  --abort-after <n>      cancel the run after n trading days and report the cancelled state",
    "  --repeat               run the declaration twice and report whether the results are identical",
    "  --save [path]          write the run record (default " + store.DEFAULT_RUN_DIR + "/<run_id>.json)",
    "  --run-dir <path>       directory a saved record is read from and written to",
    "  --open <id|path>       reopen a saved record, including each trading day's explanation",
    "  --analyse <id|path>    analyse a saved record: counts decomposed from its decisions and cross-checked against its",
    "                         own summary, with no call, outcome or score recomputed",
    "  --compare <a>          compare two saved runs; the second is named with --against",
    "  --against <b>          the second run of a --compare",
    "  --help                 print this text",
    "",
    "A comparison is refused unless both runs are the same asset, the same dataset, the same backtest, the same period,",
    "the same test selection and the same validation mode - and unless both completed. A difference between two different",
    "questions is not a difference between two results."
  ].join("\n");
}

/**
 * The flags below take a value; every other flag is a boolean.
 *
 * This is the demonstration's own parser with three additions (`asset`, `open`/`analyse` and `compare`/`against`), kept
 * here rather than widened in place so the two existing command lines keep their exact argument behaviour.
 */
const VALUE_FLAGS = [
  "asset",
  "dataset",
  "tests",
  "from",
  "to",
  "dates",
  "validation",
  "backtest",
  "arming",
  "run-dir",
  "save",
  "open",
  "analyse",
  "compare",
  "against",
  "abort-after"
];

const KNOWN_FLAGS = new Set([...VALUE_FLAGS, "list", "adapters", "repeat", "help"]);

function parseArgs(argv) {
  const args = {};
  for (let index = 2; index < argv.length; index += 1) {
    const token = argv[index];
    if (!String(token).startsWith("--")) throw new Error(`unexpected argument: ${token}`);
    const key = String(token).slice(2);
    if (!KNOWN_FLAGS.has(key)) {
      throw new Error(`unexpected option: --${key}; run --help for the options this command accepts`);
    }
    const next = argv[index + 1];
    if (VALUE_FLAGS.includes(key) && next && !String(next).startsWith("--")) {
      args[key] = next;
      index += 1;
    } else {
      args[key] = true;
    }
  }
  return args;
}

function resolvePath(relativeOrAbsolute) {
  return path.isAbsolute(relativeOrAbsolute) ? relativeOrAbsolute : path.resolve(ROOT, relativeOrAbsolute);
}

/** The declaration a request resolves to, or the registry's own refusal naming what is wrong with it. */
function resolve(args) {
  if (!args.asset) {
    throw new registry.RegistryRefused(
      [
        "no asset was named; pass --asset <key> or run --list. The registered assets are " +
          `[${registry.listAssets().map((entry) => entry.key).join(", ")}]. A default would answer "which declaration ` +
          'produced this record" with a guess'
      ],
      { code: "asset_not_named", stage: "arguments" }
    );
  }
  // An unrecognised scope is a bad argument rather than a run: it is answered here, before the registry resolves
  // anything, and the run gate repeats the check for callers that reach the store directly. It is refused as an
  // argument (`arming_unknown` / `arguments`) rather than a run, so a caller can tell "that is not a scope" from
  // "that run is not allowed".
  if (args.arming !== undefined && args.arming !== null && !reclaim.ARMING_MODES.includes(String(args.arming))) {
    throw new ArgumentRefused(
      [
        `--arming ${JSON.stringify(String(args.arming))} is not a scope the documented rule knows; expected one of ` +
          `${reclaim.ARMING_MODES.join(", ")}`
      ],
      { code: "arming_unknown", stage: "arguments" }
    );
  }
  return registry.resolveRun({
    asset: String(args.asset),
    dataset: args.dataset === undefined ? null : String(args.dataset),
    tests: args.tests === undefined ? null : String(args.tests)
  });
}

/**
 * Read a saved record, optionally against a dataset the registry declares.
 *
 * The record is opened by the store rather than read off disk here, so an unreadable file, an unknown record version or
 * a record whose identity no longer reproduces is refused before anything is counted or explained.
 */
function openTarget(reference, args) {
  const candidate = resolvePath(String(reference));
  const isRecordFile = fs.existsSync(candidate) && path.extname(candidate) === ".json";
  const dataset = args.asset
    ? registry.resolveRun({
        asset: String(args.asset),
        dataset: args.dataset === undefined ? null : String(args.dataset),
        tests: null
      }).dataset
    : null;
  return store.openRunRecord({
    file: isRecordFile ? candidate : null,
    runId: isRecordFile ? null : String(reference),
    root: ROOT,
    runDir: args["run-dir"] || store.DEFAULT_RUN_DIR,
    backtest: args.backtest || null,
    dataset
  });
}

function saveOptions(args) {
  return {
    root: ROOT,
    runDir: args["run-dir"] || store.DEFAULT_RUN_DIR,
    file: typeof args.save === "string" ? args.save : null
  };
}

/** One run of a resolved declaration, with the abort hook the demonstration already uses. */
function execute(declaration, args) {
  const abort = args["abort-after"] ? new AbortController() : null;
  const limit = args["abort-after"] ? Number.parseInt(args["abort-after"], 10) : null;
  if (args["abort-after"] && (!Number.isInteger(limit) || limit < 0)) {
    throw new Error(`--abort-after needs a whole number of trading days, received ${args["abort-after"]}`);
  }
  return store.executeRun({
    dataset: declaration.dataset,
    datasetPath: declaration.dataset_path,
    backtest: args.backtest || declaration.backtest,
    adapter: declaration.adapter,
    dates: args.dates ? String(args.dates).split(",").map((entry) => entry.trim()).filter(Boolean) : null,
    from: args.from || null,
    to: args.to || null,
    validationMode: args.validation || "structural",
    testModules: declaration.run_tests,
    // The scope the run names, if any. The store binds it into the identity and refuses an unknown or irrelevant one;
    // a run that names none keeps the dataset's own declaration.
    arming: args.arming ? String(args.arming) : null,
    onProgress: (event) => {
      if (abort && event.completed >= limit) abort.abort();
    },
    signal: abort ? abort.signal : null
  });
}

/**
 * What a run is, before and after it happens.
 *
 * The declaration is printed next to the record so a reader can see the two halves the registry joins: what was
 * declared (`declaration`) and what the dataset and the adapter turned it into (`identity`).
 */
function runReport(declaration, record, args = {}) {
  return {
    ok: record.state === "completed",
    asset: record.identity.asset,
    asset_key: declaration.asset_key,
    declaration: {
      kind: declaration.kind,
      research: declaration.research,
      fixture: declaration.fixture,
      adapter: declaration.adapter_source,
      dataset_key: declaration.dataset_key,
      dataset_path: declaration.dataset_path,
      tests_requested: declaration.requested_tests,
      tests_resolved: declaration.tests.slice(),
      tests_defaulted: declaration.test_selection_defaulted,
      arming_requested: args.arming ? String(args.arming) : null,
      arming_resolved: record.identity.configuration.arming || null,
      arming_source: args.arming ? "run" : "dataset",
      labels: declaration.labels
    },
    backtest: record.identity.backtest,
    model: record.identity.model,
    requirements: record.identity.requirements,
    dataset: {
      path: record.identity.dataset.path,
      digest: record.identity.dataset.digest,
      // What the run executed over, when the fixture carries it: the tape, the ladder and the setup geometry.
      execution_digest: record.identity.dataset.execution_digest || null,
      synthetic: record.identity.dataset.synthetic,
      run_version: record.identity.dataset.run_version
    },
    period: record.identity.period,
    configuration: record.identity.configuration,
    labels: record.labels,
    run_id: record.run_id,
    state: record.state,
    progress: {
      expected: record.progress.expected,
      completed: record.progress.completed,
      cancelled: record.progress.cancelled
    },
    summary: record.result ? record.result.summary : null,
    trading_days: record.decisions.map((decision) => ({
      date: decision.date,
      status: decision.status,
      direction: decision.call ? decision.call.direction : null,
      conviction: decision.call ? decision.call.conviction : null,
      reason: decision.call ? decision.call.reason : null,
      markets: decision.results || null
    }))
  };
}
function main(argv = process.argv) {
  const args = parseArgs(argv);
  if (args.help) {
    console.log(JSON.stringify({ usage: usage() }, null, 2));
    return 0;
  }
  if (args.list) {
    console.log(JSON.stringify(listReport(args), null, 2));
    return 0;
  }
  if (args.open) {
    const report = openReport(String(args.open), args);
    console.log(JSON.stringify(report, null, 2));
    return report.ok ? 0 : 1;
  }
  if (args.analyse) {
    console.log(JSON.stringify(analyseReport(String(args.analyse), args), null, 2));
    return 0;
  }
  if (args.compare) {
    if (!args.against) {
      throw new Error(
        `--compare ${JSON.stringify(String(args.compare))} names no second run; pass --against <run_id | path>`
      );
    }
    console.log(JSON.stringify(compareReport(String(args.compare), String(args.against), args), null, 2));
    return 0;
  }

  const declaration = resolve(args);
  if (args.repeat) {
    const report = repeatReport(declaration, args);
    console.log(JSON.stringify(report, null, 2));
    return report.ok ? 0 : 1;
  }
  const record = execute(declaration, args);
  const report = runReport(declaration, record, args);
  if (args.save) report.saved = store.saveRunRecord(record, saveOptions(args));
  console.log(JSON.stringify(report, null, 2));
  return 0;
}

/**
 * One refusal or crash as the single JSON document the command line prints.
 *
 * Three kinds of refusal reach this function - a run, a registration or resolution, and an analysis or comparison - and
 * each keeps its own code, stage and problem list, so a caller can tell "the registry does not declare that" from "the
 * store refuses that pairing" from "those two runs are not comparable".
 */
function reportFailure(error) {
  const refused =
    error instanceof store.RunRefused ||
    error instanceof registry.RegistryRefused ||
    error instanceof analysis.AnalysisRefused ||
    error instanceof ArgumentRefused;
  console.log(JSON.stringify({
    ok: false,
    refused,
    kind: refused ? error.name : "Error",
    code: refused ? error.code : "error",
    stage: refused ? error.stage : null,
    problems: refused ? error.problems : [],
    // A refusal's structured detail (which two states collided, which run ids differed, which fields a comparison
    // found) is what makes it actionable; printing only its sentences would make a caller parse prose.
    detail: refused && error.detail !== undefined ? error.detail : null,
    error: error.message
  }, null, 2));
  // A bad argument keeps the caller's exit code 2 even though it is printed as a refusal: the command line was wrong,
  // and no run was attempted, which is a different outcome from a run that was attempted and refused.
  return error instanceof ArgumentRefused ? 2 : refused ? 1 : 2;
}

if (require.main === module) {
  try {
    process.exitCode = main(process.argv);
  } catch (error) {
    process.exitCode = reportFailure(error);
  }
}

module.exports = {
  SCRIPT,
  usage,
  parseArgs,
  resolvePath,
  resolve,
  openTarget,
  saveOptions,
  execute,
  runReport,
  listReport,
  openReport,
  analyseReport,
  compareReport,
  repeatReport,
  main,
  reportFailure
};

