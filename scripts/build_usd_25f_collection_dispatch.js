#!/usr/bin/env node
"use strict";

/**
 * Build the consolidated 25-factor collection dispatch record: the Data Gatherer's 2026-12-21 findings, the
 * calendar requirement resolved from historical evidence, the seven work lanes as tasks with named owners and the
 * assignment published in the coordination register.
 *
 *   node scripts/build_usd_25f_collection_dispatch.js           write the dispatch JSON
 *   node scripts/build_usd_25f_collection_dispatch.js --check    fail if the file differs from a fresh build
 *
 * Approves no rule, signs no PA-1, runs no backtest and starts no worker.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const { DOC, buildCollectionDispatch } = require("../lib/layer1_backtesting/usd_25f_collection_dispatch");

const ROOT = path.join(__dirname, "..");
const OUT_PATH = "data/usd-layer1-inputs/usd-25f-collection-dispatch-v1.json";

const readText = (relative) => fs.readFileSync(path.join(ROOT, relative), "utf8");
const readJson = (relative) => JSON.parse(readText(relative).replace(/^\uFEFF/, ""));

function buildDocument() {
  const requirementsText = readText(DOC.requirements);
  return buildCollectionDispatch({
    requirements: JSON.parse(requirementsText.replace(/^\uFEFF/, "")),
    requirementsText,
    integration: readJson(DOC.integration),
    request: readJson(DOC.request),
    register: readJson(DOC.register),
  });
}

function main(argv) {
  const check = argv.includes("--check");
  const document = buildDocument();
  const text = JSON.stringify(document, null, 2) + "\n";
  const target = path.join(ROOT, OUT_PATH);
  if (check) {
    const current = fs.existsSync(target) ? fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n") : "";
    if (current !== text) {
      process.stderr.write(`drift ${OUT_PATH}; rerun node scripts/build_usd_25f_collection_dispatch.js\n`);
      return 1;
    }
    process.stdout.write(`unchanged ${OUT_PATH}\n`);
    return 0;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, text, "utf8");
  const sha = crypto.createHash("sha256").update(text).digest("hex");
  const counts = document.counts;
  process.stdout.write(
    `wrote ${OUT_PATH} (${counts.tasks} tasks, ${counts.tasks_issued_to_data_gatherer} issued to the Data Gatherer, ` +
      `${counts.tasks_owner_decision} owner decisions, dispatch issued=${document.dispatch.issued}, ` +
      `calendar ${counts.calendar_sessions_verified_under_cal_rule_2} verified / ${counts.calendar_sessions_unknown_under_cal_rule_2} unknown) sha256 ${sha}\n`
  );
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { buildDocument, OUT_PATH };
