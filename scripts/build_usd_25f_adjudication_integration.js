#!/usr/bin/env node
"use strict";

/**
 * Build the Phase 4 adjudication integration record: the 2026-11-04 final asset-level adjudication joined to the
 * 25-factor USD collection request, requirement by requirement.
 *
 *   node scripts/build_usd_25f_adjudication_integration.js           write the integration JSON
 *   node scripts/build_usd_25f_adjudication_integration.js --check    fail if the file differs from a fresh build
 *
 * The record quotes only passages it finds in committed files, approves no rule, signs no PA-1, promotes no draft,
 * dispatches nothing and leaves the request and the register untouched.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const { DOC, buildAdjudicationIntegration } = require("../lib/layer1_backtesting/usd_25f_adjudication_integration");
const { REVIEW } = require("../backtester/lib/usd_layer1_backtester/adjudication_review");

const ROOT = path.join(__dirname, "..");
const OUT_PATH = "data/usd-layer1-inputs/usd-25f-adjudication-integration-v1.json";
const EVIDENCE_PATH = "data/usd-layer1-inputs/usd-25f-v8-evidence-summary-v1.json";

const readText = (relative) => fs.readFileSync(path.join(ROOT, relative), "utf8");
const readJson = (relative) => JSON.parse(readText(relative).replace(/^\uFEFF/, ""));
const exists = (relative) => fs.existsSync(path.join(ROOT, relative));

function buildDocument() {
  const sourceTexts = {
    [DOC.request]: readText(DOC.request),
    [DOC.trace]: readText(DOC.trace),
    [DOC.rulebookV1]: readText(DOC.rulebookV1),
    [DOC.adjudication]: readText(DOC.adjudication),
    [DOC.manifest]: readText(DOC.manifest),
    [DOC.register]: readText(DOC.register),
    [DOC.resolution]: readText(DOC.resolution),
  };
  const manifest = JSON.parse(sourceTexts[DOC.manifest].replace(/^\uFEFF/, ""));
  const outputPath = (manifest.output || {}).repo_path || "";

  return buildAdjudicationIntegration({
    request: JSON.parse(sourceTexts[DOC.request].replace(/^\uFEFF/, "")),
    trace: JSON.parse(sourceTexts[DOC.trace].replace(/^\uFEFF/, "")),
    register: JSON.parse(sourceTexts[DOC.register].replace(/^\uFEFF/, "")),
    manifest,
    reviewRows: REVIEW,
    evidenceSummary: readJson(EVIDENCE_PATH),
    sourceTexts,
    outputDocumentPresent: Boolean(outputPath) && exists(outputPath),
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
      process.stderr.write(`drift ${OUT_PATH}; rerun node scripts/build_usd_25f_adjudication_integration.js\n`);
      return 1;
    }
    process.stdout.write(`unchanged ${OUT_PATH}\n`);
    return 0;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, text, "utf8");
  const sha = crypto.createHash("sha256").update(fs.readFileSync(target)).digest("hex");
  const counts = document.counts;
  process.stdout.write(
    `wrote ${OUT_PATH} (${counts.factors} factors joined, ${counts.registered_adjudication_documents} registered adjudication documents, ` +
      `${counts.approved_model_mappings} approved model mappings, ${document.handoff.lanes.length} open lanes) sha256 ${sha}\n`
  );
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { buildDocument, OUT_PATH };
