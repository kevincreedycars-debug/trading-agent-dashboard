/**
 * Write the PROXY_BROKER_DXY version binding.
 *
 * Usage:
 *   node scripts/build_dxy_proxy_version.js
 *   node scripts/build_dxy_proxy_version.js --check
 *
 * One artefact, one version. The build derives its counts from the tape and the committed run-v1 panel, refuses
 * to run when the tape no longer hashes to the digest H1-A01 pins, and writes a *new* file: it never rewrites a
 * sealed dataset or the run-v1 panel the official requirement's history lives in.
 *
 * Research only. Writes only data/usd-layer1-backtester/proxy-dxy-v1/proxy-dxy-binding-v1.json.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const { buildProxyVersion, VERSION } = require("../lib/layer1_backtesting/dxy_proxy_version");

const ROOT = path.resolve(__dirname, "..");
const OUT_DIR = "data/usd-layer1-backtester/proxy-dxy-v1";
const OUT = `${OUT_DIR}/proxy-dxy-binding-v1.json`;

function main() {
  const check = process.argv.includes("--check");
  const artefact = buildProxyVersion({ root: ROOT });
  const text = `${JSON.stringify(artefact, null, 2)}\n`;
  const target = path.join(ROOT, OUT);

  if (check) {
    if (!fs.existsSync(target)) {
      console.error(`${OUT} is missing; run without --check to write it`);
      process.exit(1);
    }
    const current = fs.readFileSync(target, "utf8");
    if (current !== text) {
      console.error(`${OUT} is stale against the tape and the committed panels; rebuild it`);
      process.exit(1);
    }
    console.log(`${OUT} is current (${VERSION})`);
    return;
  }

  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, text);
  const coverage = artefact.coverage;
  console.log(`wrote ${OUT}`);
  console.log(`version ${artefact.version} | label ${artefact.label} | tape ${artefact.instrument.available ? "present" : "absent"}`);
  if (coverage.available) {
    console.log(
      `coverage: ${coverage.priced} priced of ${coverage.sessions_inside_the_tape_window} in-window sessions ` +
        `(${coverage.sessions} declared, ${coverage.sessions_before_the_tape} before the tape)`
    );
    console.log(`unpriced by cause: ${JSON.stringify(coverage.unpriced_by_cause)}`);
    console.log(`genuine gap runs: ${coverage.genuine_gap_runs.map((run) => `${run.from}..${run.to}`).join(", ") || "none"}`);
    console.log(`boundaries moved by the correction: ${coverage.boundaries_moved_by_the_correction}`);
  }
}

main();
