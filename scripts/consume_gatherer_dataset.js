"use strict";

/**
 * Write the challenger's consumption record: what the engine read from the gatherer's prepared session packages.
 *
 * This is a reader with one output. It calls `challenger_input_consumer.build()`, which loads the stored packages
 * through `gatherer_dataset.resolve` - the loader the input path already uses - and writes the record beside the
 * handoff artefacts it read. Nothing is collected, transformed, filled or scored, and opening a dashboard panel
 * never runs this.
 *
 * `--check` rebuilds in memory and compares bytes, so a stale record is a failing check rather than a silent
 * difference.
 */

const fs = require("node:fs");
const path = require("node:path");

const consumer = require("../lib/layer1_backtesting/challenger_input_consumer");

const ROOT = path.resolve(__dirname, "..");

function main(argv = []) {
  const check = argv.includes("--check");
  const record = consumer.build({ root: ROOT });
  const text = `${JSON.stringify(record, null, 2)}\n`;
  const target = path.join(ROOT, consumer.OUTPUT_PATH);
  if (check) {
    const existing = fs.existsSync(target) ? fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n") : null;
    if (existing !== text) {
      process.stderr.write(`drift: ${consumer.OUTPUT_PATH} does not match a rebuild\n`);
      return 1;
    }
  } else {
    consumer.write({ record, root: ROOT });
  }
  const readiness = record.readiness || {};
  process.stdout.write(
    [
      `wrote ${consumer.OUTPUT_PATH}`,
      `identity: ${record.identity.candidate.id} ${record.identity.candidate.specification_version} via ${record.identity.executable_model.id}`,
      `dataset: ${record.identity.dataset.id} v${record.identity.dataset.version}, ${record.rows.length} package(s), ${record.join.matched} joined to the controller record`,
      `collection: ${readiness.collection ? readiness.collection.wording : "not reported"}`,
      `model: ${readiness.model ? readiness.model.state : "not reported"}; scoring allowed: ${record.scoring.allowed}`
    ].join("\n") + "\n"
  );
  return record.ok ? 0 : 1;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { main };
