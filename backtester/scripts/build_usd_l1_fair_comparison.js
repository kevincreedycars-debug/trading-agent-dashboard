/**
 * Build the BT001 vs USD 25-factor research replay fair-comparison artefact (BT002 pending).
 *
 * Usage:
 *   node backtester/scripts/build_usd_l1_fair_comparison.js --write
 *   node backtester/scripts/build_usd_l1_fair_comparison.js --check
 *
 * Reads the two committed USD runs and the H1 input audit, then writes one derived artefact. The
 * comparison rule lives in `lib/usd_layer1_backtester/fair_comparison.js`; this script only reads, writes
 * and checks bytes. `--check` fails when the committed artefact has drifted from that rule.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const comparison = require("../lib/usd_layer1_backtester/fair_comparison");

const ROOT = path.resolve(__dirname, "..", "..");
const FILES = Object.freeze({
  bt001: "data/usd-layer1-backtester/run-v1.json",
  bt002: "data/usd-layer1-backtester/usd-25f-h1-521-run-v1.json",
  h1: "data/usd-layer1-backtester/input-status-v1.json",
  output: "data/usd-layer1-backtester/fair-comparison-v1.json"
});

function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relativePath), "utf8").replace(/^\uFEFF/, ""));
}

function build() {
  return comparison.buildComparison({
    runV1: readJson(FILES.bt001),
    run25f: readJson(FILES.bt002),
    inputStatus: readJson(FILES.h1)
  });
}

function serialise(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function main() {
  const write = process.argv.includes("--write");
  const check = process.argv.includes("--check");
  if (!write && !check) {
    console.error("usage: node backtester/scripts/build_usd_l1_fair_comparison.js --write|--check");
    process.exitCode = 2;
    return;
  }

  const outputPath = path.join(ROOT, FILES.output);
  const next = serialise(build());
  if (write) {
    fs.writeFileSync(outputPath, next);
    console.log(`wrote ${FILES.output}`);
    return;
  }

  const current = fs.existsSync(outputPath) ? fs.readFileSync(outputPath, "utf8") : "";
  if (current !== next) {
    console.error(`${FILES.output} is stale; run node backtester/scripts/build_usd_l1_fair_comparison.js --write`);
    process.exitCode = 1;
    return;
  }
  console.log(`${FILES.output} is current`);
}

if (require.main === module) main();

module.exports = { FILES, build };
