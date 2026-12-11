/**
 * Seal dataset version 7 to the H1 evidence bundles, and read it back.
 *
 * Usage:
 *   node scripts/seal_h1_dataset_version.js
 *   node scripts/seal_h1_dataset_version.js --check
 *
 * Writes:
 *   datasets/h1.v7.seal.json                                  the seal: one package identity per input
 *   data/usd-layer1-inputs/h1-dataset-v7-readback.json        every identity recomputed from the bytes
 *
 * `--check` writes nothing and exits non-zero if either file differs from a fresh build, if the seal no longer
 * reproduces from the bundles, or if the read-back does not reproduce the seal.
 *
 * This is not the DGS2 sealer. `scripts/build_gatherer_seal.js` seals six session packages read from supabase and
 * `datasets/front.v6.seal.json` names a `scripts/seal_dataset_version.js` this checkout does not carry; neither can
 * seal an input whose unit is one bundle of 521 records. The seal's own `storage` block says so.
 *
 * Research only. Nothing is recollected, no package is re-derived, no storage row is written.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const { READBACK_PATH, SEAL_PATH, assessSeal, buildReadback, buildSeal } = require("../lib/layer1_backtesting/h1_dataset_seal");

const ROOT = path.resolve(__dirname, "..");

function writeOrCompare(relative, payload, check, drift) {
  const absolute = path.join(ROOT, relative);
  const text = typeof payload === "string" ? payload : `${JSON.stringify(payload, null, 2)}\n`;
  if (check) {
    const current = fs.existsSync(absolute) ? fs.readFileSync(absolute, "utf8").replace(/\r\n/g, "\n") : "";
    if (current !== text) {
      drift.push(relative);
      process.stdout.write(`drift ${relative}\n`);
    } else {
      process.stdout.write(`unchanged ${relative}\n`);
    }
    return;
  }
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  fs.writeFileSync(absolute, text, "utf8");
  process.stdout.write(`wrote ${relative}\n`);
}

function main(argv) {
  const check = argv.includes("--check");
  const seal = buildSeal({ root: ROOT });
  const assessment = assessSeal(seal, { root: ROOT });
  if (!assessment.ok) {
    console.error(`the seal would not reproduce: ${assessment.problems.join("; ")}`);
    return 1;
  }
  const readback = buildReadback({ seal, root: ROOT });
  if (readback.result !== "REPRODUCES") {
    console.error(`the read-back does not reproduce the seal: ${readback.problems.join("; ")}`);
    return 1;
  }
  const drift = [];
  writeOrCompare(SEAL_PATH, seal, check, drift);
  writeOrCompare(READBACK_PATH, readback, check, drift);
  const short = seal.coverage.inputs_short.map((entry) => `${entry.input} -${entry.missing}`).join(", ") || "none";
  console.log(
    `dataset version ${seal.dataset_version} seals ${seal.coverage.inputs_present} of ${seal.coverage.inputs_declared} inputs ` +
      `over ${seal.coverage.sessions_requested} sessions (set ${seal.set_sha256.slice(0, 8)}…); short: ${short}`
  );
  console.log(`read-back: ${readback.result}, ${readback.totals.reproducing} of ${readback.totals.inputs} identities reproduce`);
  if (check && drift.length) {
    console.error(`drift: ${drift.join(", ")}`);
    return 1;
  }
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { main };
