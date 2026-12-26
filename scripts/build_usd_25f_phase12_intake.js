#!/usr/bin/env node
"use strict";

/**
 * Build the two Phase 12 intake records from the Data Gatherer's 2026-12-26 filings:
 *
 *   data/usd-layer1-inputs/usd-25f-phase12-gap-ledger-v1.json          the gap ledger at sealed dataset v10, accepted
 *   data/usd-layer1-inputs/usd-25f-implementation-requirements-v1.json the final implementation requirements, incorporated
 *
 *   node scripts/build_usd_25f_phase12_intake.js           write both records
 *   node scripts/build_usd_25f_phase12_intake.js --check    fail if either record differs from a fresh build
 *
 * Accepts the filings on their own bytes; approves no rule, signs no PA-1, collects no value and starts no worker.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const {
  DOC,
  sha256,
  buildGapLedgerRecord,
  buildRequirementsRecord
} = require("../lib/layer1_backtesting/usd_25f_phase12_intake");

const ROOT = path.join(__dirname, "..");
const GAP_OUT = "data/usd-layer1-inputs/usd-25f-phase12-gap-ledger-v1.json";
const REQ_OUT = "data/usd-layer1-inputs/usd-25f-implementation-requirements-v1.json";

const readBytes = (file) => fs.readFileSync(file);
const readJson = (file) => JSON.parse(readBytes(file).toString("utf8").replace(/^\uFEFF/, ""));
const readRepo = (relative) => readJson(path.join(ROOT, relative));

function buildDocuments() {
  const ledgerBytes = readBytes(DOC.gapLedger);
  const manifest = readJson(DOC.manifest);
  const parts = manifest.parts.map((row) => {
    const file = row.path || DOC.parts[row.part - 1];
    const bytes = readBytes(file);
    return {
      part: row.part,
      file: row.file,
      bytes: bytes.length,
      sha256: sha256(bytes),
      document: JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/, ""))
    };
  });
  const connection = readRepo(DOC.engineConnection);
  const sealRecord = readRepo(DOC.sealRecord);
  const decisionRules = readRepo(DOC.decisionRules);
  const rulebook = readRepo(DOC.rulebook);
  const gapLedger = buildGapLedgerRecord({
    ledger: JSON.parse(ledgerBytes.toString("utf8").replace(/^\uFEFF/, "")),
    source: { path: DOC.gapLedger, bytes: ledgerBytes.length, sha256: sha256(ledgerBytes) },
    connection
  });
  const receipt = fs.existsSync(DOC.filingReceipt) ? readJson(DOC.filingReceipt) : null;
  const requirements = buildRequirementsRecord({ manifest, parts, decisionRules, rulebook, sealRecord, receipt });
  return { gapLedger, requirements };
}

function writeOrCheck(relative, text, check) {
  const target = path.join(ROOT, relative);
  if (check) {
    const current = fs.existsSync(target) ? fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n") : "";
    if (current !== text) {
      process.stderr.write(`drift ${relative}; rerun node scripts/build_usd_25f_phase12_intake.js\n`);
      return false;
    }
    return true;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, text, "utf8");
  return true;
}

function main(argv) {
  const check = argv.includes("--check");
  const { gapLedger, requirements } = buildDocuments();
  const gapText = JSON.stringify(gapLedger, null, 2) + "\n";
  const reqText = JSON.stringify(requirements, null, 2) + "\n";
  const okGap = writeOrCheck(GAP_OUT, gapText, check);
  const okReq = writeOrCheck(REQ_OUT, reqText, check);
  if (!okGap || !okReq) return 1;
  if (check) {
    process.stdout.write(`unchanged ${GAP_OUT}\nunchanged ${REQ_OUT}\n`);
    return 0;
  }
  process.stdout.write(
    `wrote ${GAP_OUT} (${gapLedger.checks.length} checks ok=${gapLedger.ok}, ` +
      `${gapLedger.summary.records_present} of ${gapLedger.summary.records_requested} records present, ` +
      `${gapLedger.summary.factors.collection_open} factors collection-open) sha256 ` +
      `${crypto.createHash("sha256").update(Buffer.from(gapText, "utf8")).digest("hex")}\n` +
      `wrote ${REQ_OUT} (${requirements.checks.length} checks ok=${requirements.ok}, ` +
      `${requirements.decisions_accepted.length} MD answers accepted, ${requirements.field_vocabulary.total_after_md_2} fields, ` +
      `${requirements.factors.length} factor rows, ${requirements.reconciliations.length} reconciliations, ` +
      `${requirements.escalations.length} escalations) sha256 ` +
      `${crypto.createHash("sha256").update(Buffer.from(reqText, "utf8")).digest("hex")}\n`
  );
  return gapLedger.ok && requirements.ok ? 0 : 1;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { buildDocuments, main, GAP_OUT, REQ_OUT };
