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
 *
 * Section A rows may be keyed by the declared input, so the pins carry the nine declared input keys the frozen
 * contract names (`data/usd-layer1-inputs/contract-v1.json#h1_inputs`), and a section C response may name its
 * per-session list by file (`sessions_file` + `sessions_sha256`): the list is read here, its digest must equal
 * the declared one, and only then is it judged by CAL-RULE-2 like an inline list.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const { DOC } = require("../lib/layer1_backtesting/usd_25f_collection_dispatch");
const { validateSubmission, withReferencedSessions } = require("../lib/layer1_backtesting/usd_25f_collection_submission_check");

const ROOT = path.join(__dirname, "..");
const DISPATCH_PATH = "data/usd-layer1-inputs/usd-25f-collection-dispatch-v1.json";
const CONTRACT_PATH = "data/usd-layer1-inputs/contract-v1.json";

const readText = (relative) => fs.readFileSync(path.join(ROOT, relative), "utf8");
const readJson = (relative) => JSON.parse(readText(relative).replace(/^\uFEFF/, ""));
const sha256File = (relative) => crypto.createHash("sha256").update(readText(relative)).digest("hex");

/** The digests of the committed records a filed response is judged against. */
function pins() {
  const contract = readJson(CONTRACT_PATH);
  return {
    requirements_sha256: sha256File(DOC.requirements),
    authorisation_sha256: sha256File(DOC.authorisation),
    dispatch_sha256: sha256File(DISPATCH_PATH),
    declared_inputs: (contract.h1_inputs || []).map((input) => input.key),
  };
}

const finding = (code, detail) => ({ code, detail });

function validateFile(file) {
  const raw = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  const extra = [];
  let submission = raw;
  if (!Array.isArray(raw.sessions) && typeof raw.sessions_file === "string" && raw.sessions_file.trim()) {
    const target = path.isAbsolute(raw.sessions_file) ? raw.sessions_file : path.resolve(path.dirname(file), raw.sessions_file);
    if (!fs.existsSync(target)) {
      extra.push(finding("C_SESSIONS_FILE_MISSING", `sessions_file names no readable file: ${raw.sessions_file}`));
    } else {
      const resolved = withReferencedSessions(raw, fs.readFileSync(target));
      submission = resolved.submission;
      extra.push(...resolved.errors);
    }
  }
  const verdict = validateSubmission(submission, { record: readJson(DISPATCH_PATH), pins: pins() });
  if (extra.length > 0) {
    verdict.errors = [...extra, ...verdict.errors];
    verdict.accepted = false;
    verdict.verdict = "rejected";
  }
  return verdict;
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
