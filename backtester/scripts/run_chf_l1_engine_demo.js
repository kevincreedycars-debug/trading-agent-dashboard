"use strict";

/**
 * The second-currency engine demonstration (research only).
 *
 *   node backtester/scripts/run_chf_l1_engine_demo.js
 *   node backtester/scripts/run_chf_l1_engine_demo.js --save backtester/fixtures/engine-demo/run-record-chf-v1.json
 *   node backtester/scripts/run_chf_l1_engine_demo.js --reopen <run_id | record path>
 *   node backtester/scripts/run_chf_l1_engine_demo.js --repeat
 *   node backtester/scripts/run_chf_l1_engine_demo.js --tests four_markets --validation receipted
 *
 * This file exists to prove one thing: a currency that is not USD reaches the same engine by registration and by
 * adapters, and nothing in `backtester/lib/usd_layer1_backtester/` had to be edited to carry it. Everything a run does
 * - argument handling, the identity digest, the structural and receipted gates, the market scoring, the Wilson
 * interval, the refusal, the save and the reopen - is the shared code path in `run_usd_l1_engine_demo.js` and
 * `run_store.js`. This script supplies three things and only three things:
 *
 *   the adapter     chf_demo_model.adapter, a pure `evaluate({ values })` that is registered with its own runner
 *   the dataset     a CHF fixture whose market_matrix declares the CHF crosses it is scored against
 *   the test picks  `four_markets`, the one selection whose name is not USD-specific
 *
 * Nothing here reads the network, collects a value, writes a feed, touches live trading or publishes a result. The
 * dataset is labelled synthetic, the model is labelled a fixture, and the saved record repeats both next to the
 * numbers, so a reader cannot mistake this demonstration of reach for a measurement of a CHF model.
 */

const model = require("../lib/layer1_chf/chf_demo_model");
const runner = require("./run_usd_l1_engine_demo");

const SCRIPT = "backtester/scripts/run_chf_l1_engine_demo.js";
const DEFAULT_DATASET = "backtester/fixtures/engine-demo/second-currency-dataset-v1.json";
/** The selection whose markets are read from the dataset's own matrix, so a CHF run scores CHF crosses. */
const DEFAULT_TESTS = "four_markets";

function usage() {
  return [
    runner.usage(SCRIPT),
    "",
    "This script is the USD engine's script with a CHF adapter, a CHF dataset and the four_markets selection:",
    "  --dataset defaults to " + DEFAULT_DATASET,
    "  --tests   defaults to " + DEFAULT_TESTS,
    "  every other flag behaves exactly as documented above"
  ].join("\n");
}

function main(argv = process.argv) {
  const args = runner.parseArgs(argv);
  if (args.help) {
    console.log(JSON.stringify({ usage: usage() }, null, 2));
    return 0;
  }
  const { filePath, dataset } = runner.readDataset(args.dataset || DEFAULT_DATASET);
  return runner.runCli(args, {
    dataset,
    datasetPath: runner.displayPath(filePath),
    adapter: model.adapter,
    tests: DEFAULT_TESTS
  });
}

if (require.main === module) {
  try {
    process.exitCode = main(process.argv);
  } catch (error) {
    process.exitCode = runner.reportFailure(error);
  }
}

module.exports = {
  SCRIPT,
  DEFAULT_DATASET,
  DEFAULT_TESTS,
  usage,
  main
};
