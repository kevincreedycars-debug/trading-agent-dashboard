#!/usr/bin/env node
"use strict";

/**
 * Judge a filed 25-factor collection submission (section A/DQ-02, B/DQ-04 or C/DQ-07 of assignment
 * usd-25f-collection-001) against the published dispatch record.
 *
 *   node scripts/validate_usd_25f_collection_submission.js <submission.json>
 *
 * Prints the verdict as JSON and exits 0 when the response is admitted to coordinator review, 1 when it is
 * rejected and 2 when the file cannot be read. The digests a response must match are computed here from the
 * committed requirement, authorisation and dispatch records, so a stale response names a stale record.
 * Nothing is written, no rule is approved and the register is not touched.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const { DOC } = require("../lib/layer1_backtesting/usd_25f_collection_dispatch");
const { validateSubmission } = require("../lib/layer1_backtesting/usd_25f_collection_submission_check");

const ROOT = path.join(__dirname, "..");
const DISPATCH_PATH = "data/usd-layer1-inputs/usd-25f-collection-dispatch-v1.json";

const readText = (relative) => fs.readFileSync(path.join(ROOT, relative), "utf8");
const readJson = (relative) => JSON.parse(readText(relative).replace(/^\uFEFF/, ""));
const sha256File = (relative) => crypto.createHash("sha256").update(readText(relative)).digest("hex");

/** The digests of the committed records a filed response is judged against. */
function pins() {
  return {
    requirements_sha256: sha256File(DOC.requirements),
    authorisation_sha256: sha256File(DOC.authorisation),
    dispatch_sha256: sha256File(DISPATCH_PATH),
  };
}

function validateFile(file) {
  const submission = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  return validateSubmission(submission, { record: readJson(DISPATCH_PATH), pins: pins() });
}

function main(argv) {
  const file = argv.find((arg) => !arg.startsWith("--"));
  if (!file) {
    process.stderr.write("usage: node scripts/validate_usd_25f_collection_submission.js <submission.json>\n");
    return 2;
  }
  const target = path.resolve(process.cwd(), file);
  if (!fs.existsSync(target)) {
    process.stderr.write(`no such submission file: ${file}\n`);
    return 2;
  }
  let verdict;
  try {
    verdict = validateFile(target);
  } catch (error) {
    process.stderr.write(`unreadable submission ${file}: ${error.message}\n`);
    return 2;
  }
  process.stdout.write(JSON.stringify(verdict, null, 2) + "\n");
  return verdict.accepted ? 0 : 1;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { main, pins, validateFile, DISPATCH_PATH };
