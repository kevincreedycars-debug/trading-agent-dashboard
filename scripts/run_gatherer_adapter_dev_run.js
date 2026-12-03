#!/usr/bin/env node
/**
 * A development run of the gatherer-to-engine adapter.
 *
 * The adapter itself is pure (lib/layer1_backtesting/gatherer_adapter.js); this script is the I/O around it. It reads
 * the gatherer manifest that scripts/request_gatherer_manifest.js wrote live, the contract and the candidate
 * specification, and writes the frame the engine would receive — labelled as a development run, because the model
 * definition is provisional and no morning has a label yet.
 *
 * Usage:
 *   node scripts/run_gatherer_adapter_dev_run.js            write the record
 *   node scripts/run_gatherer_adapter_dev_run.js --print    print the summary only, write nothing
 */

const fs = require("node:fs");
const path = require("node:path");

const { adaptGatherer } = require("../lib/layer1_backtesting/gatherer_adapter");

const ROOT = path.resolve(__dirname, "..");
const OUT_PATH = path.join(ROOT, "data/usd-layer1-inputs/gatherer-adapter-dev-run-v1.json");

const readJson = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));
const has = (relative) => fs.existsSync(path.join(ROOT, relative));
const HEX64 = /^[0-9a-f]{64}$/;

function checksFor(result, contract) {
  const seriesIds = new Set(contract.series.map((series) => series.id));
  const results = [
    {
      check: "every produced row names a series the contract declares",
      holds: result.frame.every((row) => seriesIds.has(row.series)),
      detail: `${result.frame.length} row(s) against ${seriesIds.size} contract series`,
    },
    {
      check: "no row carries a value when its component is incomplete",
      holds: result.frame.every((row) => row.usable === true || row.value === null),
      detail: `${result.frame.filter((row) => !row.usable).length} unusable row(s), each with a null value`,
    },
    {
      check: "every row carries the stored package digest",
      holds: result.frame.every((row) => HEX64.test(String(row.content_sha256 || ""))),
      detail: "the digest is the content_sha256 written by the gatherer",
    },
    {
      check: "a component the adapter does not know is refused by name",
      holds: result.refused.every((entry) => Boolean(entry.component_id) && Boolean(entry.why)),
      detail: `${result.refused.length} refusal(s)`,
    },
    {
      check: "every gate states what would open it",
      holds: result.gates.every((entry) => Boolean(entry.next_action)) && result.gates.length === 5,
      detail: `${result.gates.length} gate(s), ${result.gates.filter((entry) => entry.state === "closed").length} closed`,
    },
    {
      check: "every gate names an owner and the evidence it was judged on",
      holds: result.gates.every((entry) => Boolean(entry.owner) && Boolean(entry.evidence)),
      detail: `${result.gates.filter((entry) => !entry.owner).length} gate(s) without an owner; ${
        result.gates.filter((entry) => !entry.evidence).length
      } without evidence`,
    },
    {
      check: "the run is labelled a development run",
      holds: result.adapter.development === true && result.adapter.label === "development run",
      detail: result.adapter.label,
    },
  ];
  return {
    status: results.every((entry) => entry.holds) ? "PASS" : "FAIL",
    ok: results.every((entry) => entry.holds),
    results,
    failed: results.filter((entry) => !entry.holds).map((entry) => entry.check),
  };
}

/**
 * One line per gate. The three states are not two: a gate that is held is satisfied on recorded evidence, and printing
 * it as "closed" would read as blocked.
 */
function gateLine(entry) {
  const owner = entry.owner ? ` — owner ${entry.owner}` : "";
  return `  ${String(entry.state).padEnd(7)} ${entry.id}: ${entry.what}${owner}`;
}

function main() {
  const printOnly = process.argv.includes("--print");
  if (!has("data/usd-layer1-inputs/gatherer-manifest-v1.json")) {
    console.error(
      "the gatherer manifest is missing. Run: node scripts/request_gatherer_manifest.js"
    );
    process.exit(1);
  }

  const manifest = readJson("data/usd-layer1-inputs/gatherer-manifest-v1.json");
  const contract = readJson("data/usd-layer1-inputs/contract-v1.json");
  const candidateSpec = readJson("data/usd-layer1-inputs/model-candidate-spec-v1.json");
  const window = readJson("data/usd-layer1-inputs/window-v1.json");
  const engine = readJson("data/usd-layer1-backtester/engine-v1.json");
  const run = readJson("data/usd-layer1-backtester/run-v1.json");

  const result = adaptGatherer({ manifest, contract, candidateSpec, engine, run, window });
  const checks = checksFor(result, contract);
  const record = {
    id: "usd-l1-gatherer-adapter-dev-run-v1",
    version: "1.0.0",
    as_of: manifest.observed_at,
    read_only: true,
    ...result,
    source_manifest: {
      path: "data/usd-layer1-inputs/gatherer-manifest-v1.json",
      id: manifest.id,
      observed_at: manifest.observed_at,
    },
    checks,
  };

  if (!checks.ok) {
    console.error(`adapter checks failed: ${checks.failed.join(", ")}`);
    process.exit(1);
  }

  if (printOnly) {
    console.log(`${record.adapter.id} @ ${record.adapter.version} (${record.adapter.label})`);
    console.log(record.verdict);
    record.gates.forEach((entry) => console.log(gateLine(entry)));
    return;
  }

  fs.writeFileSync(OUT_PATH, `${JSON.stringify(record, null, 2)}\n`);
  console.log(`wrote ${path.relative(ROOT, OUT_PATH).split(path.sep).join("/")}`);
  console.log(record.verdict);
  record.gates.forEach((entry) => console.log(gateLine(entry)));
  console.log(
    `frame: ${record.frame.length} row(s) across ${record.sessions.length} session(s); ` +
      `${record.refused.length} refusal(s); checks ${checks.status}`
  );
}

if (require.main === module) main();

module.exports = { OUT_PATH, checksFor };
