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
 *
 * `--dataset-version N` asks whether a particular stored version could be consumed, and writes nothing. It is the
 * question to ask when the gatherer has just stored a new version: the answer is the consumer's own identity
 * refusal, in its own words, before any value is read. Only a version that consumes cleanly may replace the record.
 *
 * `--dataset-dir <path>` reads the dataset document from another directory, which is how a full-window export is
 * consumed without publishing it: exports carrying stored values stay in a private, git-ignored location such as
 * `.local/engine-input/gatherer/`, and only identities, digests and statuses are committed. The default is the
 * published directory, so an absent flag reads exactly what it read before.
 */

const fs = require("node:fs");
const path = require("node:path");

const consumer = require("../lib/layer1_backtesting/challenger_input_consumer");

const ROOT = path.resolve(__dirname, "..");

function datasetVersionFromArgv(argv = []) {
  const index = argv.indexOf("--dataset-version");
  const joined = (argv.find((argument) => argument.startsWith("--dataset-version=")) || "").split("=")[1];
  const raw = index >= 0 ? argv[index + 1] : joined;
  if (raw === undefined || raw === "") return null;
  if (!/^\d+$/.test(String(raw))) throw new Error(`--dataset-version ${JSON.stringify(raw)} is not a whole number`);
  return Number(raw);
}

/** `--dataset-dir <path>`: where the dataset document is read from, relative to the repository root. */
function datasetDirFromArgv(argv = []) {
  const index = argv.indexOf("--dataset-dir");
  const joined = (argv.find((argument) => argument.startsWith("--dataset-dir=")) || "").split("=")[1];
  const raw = index >= 0 ? argv[index + 1] : joined;
  if (raw === undefined || raw === "") return null;
  return String(raw).replace(/\\/g, "/").replace(/\/$/, "");
}

/** Report a selected version without writing: the interesting answer is the refusal, and it is not a record. */
function reportSelection(record, datasetVersion, write = (text) => process.stdout.write(text)) {
  const lines = [
    `dataset version ${datasetVersion} selected for consumption; nothing was written`,
    `ok: ${record.ok}; refused at: ${(record.refused && record.refused.stage) || "nothing was refused"}`,
    `rows drawn: ${record.rows.length}; scoring allowed: ${record.scoring.allowed}`
  ];
  for (const problem of (record.refused && record.refused.problems) || []) {
    const placement =
      problem.expected === problem.received
        ? JSON.stringify(problem.expected)
        : `expected ${JSON.stringify(problem.expected)}, received ${JSON.stringify(problem.received)}`;
    lines.push(`  ${problem.field}: ${placement} - ${problem.why}`);
  }
  write(lines.join("\n") + "\n");
  return record.ok ? 0 : 1;
}

function main(argv = []) {
  const check = argv.includes("--check");
  let datasetVersion;
  let datasetDir;
  try {
    datasetVersion = datasetVersionFromArgv(argv);
    datasetDir = datasetDirFromArgv(argv);
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    return 1;
  }
  const options = datasetDir === null ? { root: ROOT } : { root: ROOT, datasetDir };
  if (datasetVersion !== null) {
    const record = consumer.build({ ...options, datasetVersion });
    reportSelection(record, datasetVersion);
    if (datasetDir !== null) {
      process.stdout.write(`dataset directory read: ${datasetDir}/${consumer.COMPONENT.key}.v${datasetVersion}.json\n`);
    }
    return record.ok ? 0 : 1;
  }
  const record = consumer.build(options);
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

module.exports = { main, datasetVersionFromArgv, datasetDirFromArgv, reportSelection };
