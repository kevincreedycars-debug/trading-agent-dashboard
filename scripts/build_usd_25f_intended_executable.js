#!/usr/bin/env node
"use strict";

/**
 * Build the intended 25-factor executable record: the model definition the frozen decision rules and rulebook
 * give, the twelve votes the accepted decisions MD-1..MD-8 fix, the safeguards bound to code, and the offline
 * execution over the sealed dataset version (11 unless --version names another).
 *
 *   node scripts/build_usd_25f_intended_executable.js           write the record
 *   node scripts/build_usd_25f_intended_executable.js --check    fail if the record differs from a fresh build
 *   node scripts/build_usd_25f_intended_executable.js --version 10   read another sealed version
 *   node scripts/build_usd_25f_intended_executable.js --version 12 --out data/usd-layer1-inputs/<file>.json
 *        write a later version's own record beside version 11's instead of over it
 *
 * Approves no rule, signs no PA-1, scores no outcome, places no trade and runs no nine-input backtest.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const { buildRecord } = require("../lib/layer1_backtesting/usd_25f_intended_execution");

const ROOT = path.join(__dirname, "..");
const OUT_PATH = "data/usd-layer1-inputs/usd-25f-intended-executable-v1.json";

function main(argv) {
  const check = argv.includes("--check");
  const versionFlag = argv.indexOf("--version");
  const version = versionFlag >= 0 && argv[versionFlag + 1] ? Number(argv[versionFlag + 1]) : 11;
  const outFlag = argv.indexOf("--out");
  const outPath = outFlag >= 0 && argv[outFlag + 1] ? argv[outFlag + 1].replace(/\\/g, "/") : OUT_PATH;
  if (version !== 11 && outPath === OUT_PATH) {
    process.stderr.write(
      `dataset version ${version} writes its own record, not version 11's: name one with --out\n`
    );
    return 1;
  }
  const record = buildRecord({ version, root: ROOT });
  const text = JSON.stringify(record, null, 2) + "\n";
  const target = path.join(ROOT, outPath);
  if (check) {
    const current = fs.existsSync(target) ? fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n") : "";
    if (current !== text) {
      process.stderr.write(`drift ${outPath}; rerun node scripts/build_usd_25f_intended_executable.js\n`);
      return 1;
    }
    process.stdout.write(`unchanged ${outPath}\n`);
    return 0;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, text, "utf8");
  const sha = crypto.createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex");
  const run = record.run || {};
  process.stdout.write(
    `wrote ${outPath} (${(record.checks || []).length} checks ok=${record.ok}, sessions ${run.sessions || 0}, ` +
      `allowed ${(run.outcomes || {}).allowed || 0}, blocked ${(run.outcomes || {}).blocked || 0}, ` +
      `fields supplied ${(record.adapter.fields || {}).supplied_by_the_sealed_dataset || 0} of ${(record.adapter.fields || {}).vocabulary || 0}) ` +
      `sha256 ${sha}\n`
  );
  return record.ok ? 0 : 1;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { main, OUT_PATH };
