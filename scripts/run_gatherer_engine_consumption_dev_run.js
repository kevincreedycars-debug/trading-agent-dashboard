#!/usr/bin/env node
/**
 * A development run that shows the actual engine consuming the adapter's dataset.
 *
 * The adapter (lib/layer1_backtesting/gatherer_adapter.js) turns the stored component packages into a session frame;
 * lib/layer1_backtesting/gatherer_engine_consumption.js hands the eligible sessions to the published engine
 * (backtester/lib/usd_layer1_backtester/engine_v1.js). This script is the I/O around both: it reads the same stored
 * manifest, contract, candidate specification and engine artefact the adapter run reads, then writes one record per
 * session decided and the checks that hold the claim together.
 *
 * Nothing is scored and nothing is imported: the model definition is provisional, one input of the declared set is
 * stored, and no morning has a label. The record says all three.
 *
 * Usage:
 *   node scripts/run_gatherer_engine_consumption_dev_run.js            write the record
 *   node scripts/run_gatherer_engine_consumption_dev_run.js --print    print the summary only, write nothing
 */

const fs = require("node:fs");
const path = require("node:path");

const { adaptGatherer } = require("../lib/layer1_backtesting/gatherer_adapter");
const { consumeEligibleDevelopmentDataset } = require("../lib/layer1_backtesting/gatherer_engine_consumption");

const ROOT = path.resolve(__dirname, "..");
const OUT_PATH = path.join(ROOT, "data/usd-layer1-inputs/gatherer-engine-consumption-dev-run-v1.json");
const MANIFEST_PATH = "data/usd-layer1-inputs/gatherer-manifest-v1.json";

const readJson = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));
const has = (relative) => fs.existsSync(path.join(ROOT, relative));

function main() {
  const printOnly = process.argv.includes("--print");
  if (!has(MANIFEST_PATH)) {
    console.error("the gatherer manifest is missing. Run: node scripts/request_gatherer_manifest.js");
    process.exit(1);
  }

  const manifest = readJson(MANIFEST_PATH);
  const contract = readJson("data/usd-layer1-inputs/contract-v1.json");
  const candidateSpec = readJson("data/usd-layer1-inputs/model-candidate-spec-v1.json");
  const window = readJson("data/usd-layer1-inputs/window-v1.json");
  const engine = readJson("data/usd-layer1-backtester/engine-v1.json");
  const run = readJson("data/usd-layer1-backtester/run-v1.json");

  const adaptation = adaptGatherer({ manifest, contract, candidateSpec, engine, run, window });
  const consumption = consumeEligibleDevelopmentDataset({ adaptation, contract, engine });

  const record = {
    id: "usd-l1-gatherer-engine-consumption-dev-run-v1",
    version: "1.0.0",
    as_of: manifest.observed_at,
    development: true,
    read_only: true,
    source_manifest: { path: MANIFEST_PATH, id: manifest.id, observed_at: manifest.observed_at },
    adapter: {
      id: adaptation.adapter.id,
      version: adaptation.adapter.version,
      label: adaptation.adapter.label,
      importable: adaptation.importable,
      gates_closed: adaptation.gates_closed,
      gates_held: adaptation.gates_held,
      verdict: adaptation.verdict,
    },
    ...consumption,
  };
  record.checks = {
    ...consumption.checks,
    adapter_checks: {
      importable: adaptation.importable,
      gates_closed: adaptation.gates_closed,
      gates_held: adaptation.gates_held,
    },
  };

  if (!consumption.checks.ok) {
    console.error(`engine-consumption checks failed: ${consumption.checks.failed.join(", ")}`);
    for (const entry of consumption.checks.results) {
      console.error(`  ${entry.holds ? "holds" : "FAILS"} - ${entry.check}: ${entry.detail}`);
    }
    process.exit(1);
  }

  const summary = [
    `${record.dataset.version} - ${record.dataset.label}`,
    `engine ${record.engine.version} (book ${record.engine.book_version}, decisions ${record.engine.decision_version})`,
    `sessions: ${record.run.first_session} to ${record.run.last_session}, ${record.run.sessions_consumed} of ${record.run.sessions_seen} consumed`,
    `outcomes: ${JSON.stringify(record.run.outcomes)}; factor states: ${JSON.stringify(record.run.factor_states)}`,
    record.model_coverage.label,
    `checks ${record.checks.status}`,
  ];

  if (printOnly) {
    summary.forEach((line) => console.log(line));
    return;
  }

  fs.writeFileSync(OUT_PATH, `${JSON.stringify(record, null, 2)}\n`);
  console.log(`wrote ${path.relative(ROOT, OUT_PATH).split(path.sep).join("/")}`);
  summary.forEach((line) => console.log(line));
}

if (require.main === module) main();

module.exports = { OUT_PATH };
