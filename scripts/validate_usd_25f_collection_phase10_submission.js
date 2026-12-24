#!/usr/bin/env node
"use strict";

/**
 * Judge a filed phase 10 collection response (task DQ-09 to DQ-14 of assignment usd-25f-collection-002) on its
 * own bytes.
 *
 *   node scripts/validate_usd_25f_collection_phase10_submission.js <response.json> [--verdict <out.json>]
 *
 * Prints the verdict as JSON and exits 0 when the response is admitted to coordinator review, 1 when it is
 * rejected and 2 when the file cannot be read. The digests a response must match are computed here from the
 * committed requirement, authorisation, collection table, dispatch and assignment records, so a stale response
 * names a stale record.
 *
 * Rows filed by reference (`rows.rows_file` + `rows.rows_sha256`, with the counts inline) are read here: the file
 * is hashed first, its digest must equal the declared one, and only then is it judged row by row. `--verdict`
 * writes the verdict to a file; without it nothing is written, no rule is approved and the register is untouched.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const { DOC } = require("../lib/layer1_backtesting/usd_25f_collection_dispatch");
const { ASSIGNMENT_ID, validatePhase10Submission, withReferencedRows } = require("../lib/layer1_backtesting/usd_25f_collection_phase10_check");

const ROOT = path.join(__dirname, "..");
const DISPATCH_PATH = "data/usd-layer1-inputs/usd-25f-collection-dispatch-v1.json";
const TABLE_PATH = "data/usd-layer1-inputs/usd-25f-factor-collection-table-v1.json";
const ASSIGNMENT_RECORD_PATH = "docs/orchestration/assignments/usd-25f-collection-002.json";

const readBytes = (relative) => fs.readFileSync(path.join(ROOT, relative));
const readJson = (relative) => JSON.parse(readBytes(relative).toString("utf8").replace(/^\uFEFF/, ""));
const sha256Of = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");
const sha256File = (relative) => sha256Of(readBytes(relative));

/** The digests of the committed records a filed phase 10 response is judged against. */
function pins() {
  const assignment = readJson(ASSIGNMENT_RECORD_PATH);
  return {
    worker_id: assignment.worker.id,
    assignment_id: assignment.worker.assignment_id,
    requirements_sha256: sha256File(DOC.requirements),
    authorisation_sha256: sha256File(DOC.authorisation),
    table_sha256: sha256File(TABLE_PATH),
    dispatch_sha256: sha256File(DISPATCH_PATH),
    // The assignment note itself is filed in the worker root (docs/data-gatherer/...); the assignment record in
    // this root is what names it, so the note's digest is not computed here.
    assignment_note: { path: assignment.worker.assignment },
  };
}

const finding = (code, detail) => ({ code, detail });

function validateFile(file) {
  const raw = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  const extra = [];
  let submission = raw;
  const block = raw.rows;
  if (block && typeof block === "object" && block.inline !== true && !Array.isArray(block.rows) && typeof block.rows_file === "string" && block.rows_file.trim()) {
    // `rows_file` is written relative to the window that filed the response (the dashboard root or the worker
    // root), so the dashboard root and each directory above the response are tried in turn.
    const roots = [ROOT];
    for (let dir = path.dirname(path.resolve(file)), depth = 0; depth < 5; dir = path.dirname(dir), depth += 1) roots.push(dir);
    const target = path.isAbsolute(block.rows_file)
      ? block.rows_file
      : roots.map((root) => path.resolve(root, block.rows_file)).find((candidate) => fs.existsSync(candidate));
    if (!target || !fs.existsSync(target)) {
      extra.push(finding("ROWS_FILE_MISSING", `rows_file names no readable file: ${block.rows_file}`));
    } else {
      const resolved = withReferencedRows(raw, fs.readFileSync(target));
      submission = resolved.submission;
      extra.push(...resolved.errors);
    }
  }
  const verdict = validatePhase10Submission(submission, { pins: pins() });
  if (extra.length > 0) {
    verdict.errors = [...extra, ...verdict.errors];
    verdict.accepted = false;
    verdict.verdict = "rejected";
  }
  return verdict;
}

function main(argv) {
  const args = argv || [];
  const verdictFlag = args.indexOf("--verdict");
  const outFile = verdictFlag >= 0 ? args[verdictFlag + 1] : null;
  const file = args.find((arg, index) => !arg.startsWith("--") && (verdictFlag < 0 || index !== verdictFlag + 1));
  if (!file) {
    process.stderr.write("usage: node scripts/validate_usd_25f_collection_phase10_submission.js <response.json> [--verdict <out.json>]\n");
    return 2;
  }
  const target = path.resolve(process.cwd(), file);
  if (!fs.existsSync(target)) {
    process.stderr.write(`no such response file: ${file}\n`);
    return 2;
  }
  let verdict;
  try {
    verdict = validateFile(target);
  } catch (error) {
    process.stderr.write(`unreadable response ${file}: ${error.message}\n`);
    return 2;
  }
  if (outFile) {
    const destination = path.resolve(process.cwd(), outFile);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    const bytes = fs.readFileSync(target);
    const filed = { response_file: path.relative(ROOT, target).replace(/\\/g, "/"), response_sha256: sha256Of(bytes), response_bytes: bytes.length };
    fs.writeFileSync(destination, JSON.stringify({ ...verdict, ...filed }, null, 2) + "\n", "utf8");
  }
  process.stdout.write(JSON.stringify(verdict, null, 2) + "\n");
  return verdict.accepted ? 0 : 1;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { main, pins, validateFile, DISPATCH_PATH, TABLE_PATH, ASSIGNMENT_RECORD_PATH, ASSIGNMENT_ID };
