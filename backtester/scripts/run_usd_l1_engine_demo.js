"use strict";

/**
 * The end-to-end engine demonstration (research only).
 *
 *   node backtester/scripts/run_usd_l1_engine_demo.js
 *   node backtester/scripts/run_usd_l1_engine_demo.js --save backtester/fixtures/engine-demo/run-record-v1.json
 *   node backtester/scripts/run_usd_l1_engine_demo.js --reopen <run_id | record path>
 *   node backtester/scripts/run_usd_l1_engine_demo.js --backtest usd-25-factor-research --reopen <run_id>
 *   node backtester/scripts/run_usd_l1_engine_demo.js --repeat
 *   node backtester/scripts/run_usd_l1_engine_demo.js --abort-after 3
 *
 * One JSON document on stdout and nothing else, so a caller can read the demonstration instead of parsing prose.
 * A refusal exits 1 and a bad argument exits 2. Nothing here reads the network, collects a value, writes a feed,
 * touches live trading or publishes a result: the dataset is the labelled synthetic fixture, the model is the
 * test fixture registered beside it, and every record says both.
 *
 * The argument handling, the dataset read, the record save and the reopen below belong to the engine, not to USD:
 * `backtester/scripts/run_chf_l1_engine_demo.js` requires this file and supplies its own adapter and default dataset.
 * `--tests` exists for that reason - a second currency's fixture may want a different test selection - and it defaults
 * to the controller's own default, so this command behaves exactly as before.
 */

const fs = require("node:fs");
const path = require("node:path");

const controller = require("../lib/usd_layer1_backtester/backtest_controller");
const demo = require("../lib/usd_layer1_backtester/demo_model");
const store = require("../lib/usd_layer1_backtester/run_store");

const ROOT = path.resolve(__dirname, "..", "..");
const DEFAULT_DATASET = "backtester/fixtures/engine-demo/synthetic-dataset-v1.json";

const VALUE_FLAGS = ["dataset", "backtest", "from", "to", "dates", "validation", "reopen", "abort-after", "run-dir", "save", "tests"];

function parseArgs(argv) {
  const args = {};
  for (let index = 2; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith("--")) throw new Error(`unexpected argument: ${token}`);
    const key = token.slice(2);
    const next = argv[index + 1];
    if (VALUE_FLAGS.includes(key) && next && !next.startsWith("--")) {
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

function displayPath(filePath) {
  const relative = path.relative(ROOT, filePath);
  return relative.startsWith("..") ? filePath : relative.split(path.sep).join("/");
}

function readDataset(relativeOrAbsolute) {
  const filePath = resolvePath(relativeOrAbsolute);
  if (!fs.existsSync(filePath)) throw new Error(`dataset not found: ${displayPath(filePath)}`);
  return { filePath, dataset: JSON.parse(fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "")) };
}

function usage(script = "backtester/scripts/run_usd_l1_engine_demo.js") {
  return [
    "Usage: node " + script + " [options]",
    "",
    "  --dataset <path>       synthetic dataset (default " + DEFAULT_DATASET + ")",
    "  --from / --to          inclusive trading-day range over the dataset's sessions",
    "  --dates <a,b>          explicit trading days",
    "  --validation <mode>    structural (default) | receipted",
    "  --tests <ids>          comma-separated test modules (default all four)",
    "  --backtest <id>        name the backtest a run or a reopen must belong to",
    "  --abort-after <n>      cancel the run after n trading days and report the cancelled state",
    "  --repeat               run twice and report whether the substantive results are identical",
    "  --save [path]          write the run record (default " + store.DEFAULT_RUN_DIR + "/<run_id>.json)",
    "  --run-dir <path>       directory a saved record is read from and written to",
    "  --reopen <id|path>     reopen a saved record, including each trading day's explanation",
    "  --help                 print this text"
  ].join("\n");
}

function summaryOfRun(record) {
  const summary = record.result ? record.result.summary : null;
  return {
    ok: record.state === "completed",
    label: record.labels.statement,
    run_id: record.run_id,
    state: record.state,
    asset: record.identity.asset,
    backtest: record.identity.backtest,
    model: record.identity.model,
    requirements: record.identity.requirements,
    dataset: {
      path: record.identity.dataset.path,
      digest: record.identity.dataset.digest,
      synthetic: record.identity.dataset.synthetic,
      run_version: record.identity.dataset.run_version
    },
    period: record.identity.period,
    configuration: record.identity.configuration,
    excluded_from: record.labels.excluded_from,
    progress: {
      expected: record.progress.expected,
      completed: record.progress.completed,
      cancelled: record.progress.cancelled
    },
    summary,
    trading_days: record.decisions.map((decision) => ({
      date: decision.date,
      status: decision.status,
      direction: decision.call ? decision.call.direction : null,
      conviction: decision.call ? decision.call.conviction : null,
      reason: decision.call ? decision.call.reason : null,
      markets: decision.results || null
    })),
    note: record.note
  };
}


function reopen(args, { dataset, datasetPath }) {
  const reference = String(args.reopen);
  const candidate = resolvePath(reference);
  const isRecordFile = fs.existsSync(candidate) && path.extname(candidate) === ".json";
  const opened = store.openRunRecord({
    file: isRecordFile ? candidate : null,
    runId: isRecordFile ? null : reference,
    root: ROOT,
    runDir: args["run-dir"] || store.DEFAULT_RUN_DIR,
    backtest: args.backtest || null,
    dataset
  });
  return {
    ok: opened.reopen.complete,
    label: opened.labels.statement,
    file: opened.file,
    run_id: opened.run_id,
    state: opened.state,
    reopen: opened.reopen,
    backtest: opened.identity.backtest,
    model: opened.identity.model,
    requirements: opened.identity.requirements,
    dataset: { path: opened.identity.dataset.path, digest: opened.identity.dataset.digest, reopened_against: datasetPath },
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

function runOnce(args, { dataset, datasetPath, adapter = demo.adapter }) {
  const abort = args["abort-after"] ? new AbortController() : null;
  const limit = args["abort-after"] ? Number.parseInt(args["abort-after"], 10) : null;
  if (args["abort-after"] && (!Number.isInteger(limit) || limit < 0)) {
    throw new Error(`--abort-after needs a whole number of trading days, received ${args["abort-after"]}`);
  }
  const record = store.executeRun({
    dataset,
    datasetPath,
    backtest: args.backtest || null,
    adapter,
    dates: args.dates ? String(args.dates).split(",").map((entry) => entry.trim()).filter(Boolean) : null,
    from: args.from || null,
    to: args.to || null,
    validationMode: args.validation || "structural",
    testModules: args.tests ? String(args.tests) : null,
    onProgress: (event) => {
      if (abort && event.completed >= limit) abort.abort();
    },
    signal: abort ? abort.signal : null
  });
  return record;
}

/**
 * Everything a command line does once its arguments and dataset are in hand.
 *
 * The adapter and the test selection are arguments rather than constants, so a second currency's script supplies its
 * own and reuses the save, reopen, repeat and refusal behaviour unchanged.
 */
function runCli(args, { dataset, datasetPath, adapter = demo.adapter, tests = null }) {
  const runArgs = tests && !args.tests ? Object.assign({}, args, { tests }) : args;

  if (args.reopen) {
    console.log(JSON.stringify(reopen(args, { dataset, datasetPath }), null, 2));
    return 0;
  }

  if (args.repeat) {
    const first = runOnce(runArgs, { dataset, datasetPath, adapter });
    const second = runOnce(runArgs, { dataset, datasetPath, adapter });
    const comparable = (record) => JSON.stringify({ decisions: record.decisions, result: record.result });
    const repeatable = comparable(first) === comparable(second);
    console.log(JSON.stringify({
      ok: repeatable,
      repeatable,
      same_run_id: first.run_id === second.run_id,
      first_run_id: first.run_id,
      second_run_id: second.run_id,
      summary: first.result ? first.result.summary : null
    }, null, 2));
    return repeatable ? 0 : 1;
  }

  const record = runOnce(runArgs, { dataset, datasetPath, adapter });
  const report = summaryOfRun(record);
  if (args.save) {
    report.saved = store.saveRunRecord(record, {
      root: ROOT,
      runDir: args["run-dir"] || store.DEFAULT_RUN_DIR,
      file: typeof args.save === "string" ? args.save : null
    });
  }
  console.log(JSON.stringify(report, null, 2));
  return 0;
}

function main(argv = process.argv) {
  const args = parseArgs(argv);
  if (args.help) {
    console.log(JSON.stringify({ usage: usage() }, null, 2));
    return 0;
  }
  const { filePath, dataset } = readDataset(args.dataset || DEFAULT_DATASET);
  return runCli(args, { dataset, datasetPath: displayPath(filePath) });
}

/**
 * One refusal or crash as the single JSON document the command line prints.
 *
 * Shared so a second currency's script reports a refusal exactly as this one does, instead of growing its own copy of
 * the exit codes.
 */
function reportFailure(error) {
  const refused = error instanceof store.RunRefused;
  console.log(JSON.stringify({
    ok: false,
    refused,
    code: refused ? error.code : "error",
    stage: refused ? error.stage : null,
    problems: refused ? error.problems : [],
    error: error.message
  }, null, 2));
  return refused ? 1 : 2;
}

if (require.main === module) {
  try {
    process.exitCode = main(process.argv);
  } catch (error) {
    process.exitCode = reportFailure(error);
  }
}

module.exports = {
  ROOT,
  DEFAULT_DATASET,
  parseArgs,
  displayPath,
  readDataset,
  runOnce,
  runCli,
  summaryOfRun,
  reopen,
  reportFailure,
  usage,
  main
};
