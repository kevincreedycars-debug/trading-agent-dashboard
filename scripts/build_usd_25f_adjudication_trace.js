#!/usr/bin/env node
"use strict";

/**
 * Build the G8/G9 adjudication trace for the ten unmapped factors from existing committed decisions.
 *
 *   node scripts/build_usd_25f_adjudication_trace.js           write the trace JSON
 *   node scripts/build_usd_25f_adjudication_trace.js --check    fail if the file differs from a fresh build
 *
 * The trace quotes only passages it finds in the source files and records an explicit none-approved mapping
 * for every unmapped factor. It changes no rule, signs no PA-1, promotes no draft and edits no model.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const { DOC, buildAdjudicationTrace } = require("../lib/layer1_backtesting/usd_25f_adjudication_trace");
const { REVIEW } = require("../backtester/lib/usd_layer1_backtester/adjudication_review");

const ROOT = path.join(__dirname, "..");
const OUT_PATH = "data/usd-layer1-inputs/usd-25f-adjudication-trace-v1.json";
const MANIFEST_PATH = "data/research/usd-session/final-adjudication-manifest.json";

const readText = (relative) => fs.readFileSync(path.join(ROOT, relative), "utf8");
const readJson = (relative) => JSON.parse(readText(relative).replace(/^\uFEFF/, ""));

function buildDocument() {
  const sourceTexts = {
    [DOC.resolution]: readText(DOC.resolution),
    [DOC.expansion]: readText(DOC.expansion),
    [DOC.ruleGaps]: readText(DOC.ruleGaps),
    [DOC.remaining]: readText(DOC.remaining),
    [DOC.collection]: readText(DOC.collection),
    [DOC.adjudication]: readText(DOC.adjudication),
    [DOC.rulebookV1]: readText(DOC.rulebookV1),
    [DOC.rulebookV2]: readText(DOC.rulebookV2),
    [DOC.manifest]: readText(DOC.manifest),
  };
  const manifest = JSON.parse(sourceTexts[DOC.manifest].replace(/^\uFEFF/, ""));
  const manifestRows = (manifest.registered_inputs || []).filter((entry) => entry.role === "factor_adjudication");
  const trace = buildAdjudicationTrace({
    sourceTexts,
    rulebookV1: readJson(DOC.rulebookV1),
    rulebookV2: readJson(DOC.rulebookV2),
    reviewRows: REVIEW,
    manifestRows,
  });
  trace.request = {
    path: "data/usd-layer1-inputs/usd-25f-collection-request-v1.json",
    request_id: "usd-25f-collection-request",
    version: 1,
    request_sha256: readJson("data/usd-layer1-inputs/usd-25f-collection-request-v1.json").request_sha256,
  };
  return trace;
}

function main(argv) {
  const check = argv.includes("--check");
  const document = buildDocument();
  const text = JSON.stringify(document, null, 2) + "\n";
  const target = path.join(ROOT, OUT_PATH);
  if (check) {
    const current = fs.existsSync(target) ? fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n") : "";
    if (current !== text) {
      process.stderr.write(`drift ${OUT_PATH}; rerun node scripts/build_usd_25f_adjudication_trace.js\n`);
      return 1;
    }
    process.stdout.write(`unchanged ${OUT_PATH}\n`);
    return 0;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, text, "utf8");
  const sha = crypto.createHash("sha256").update(fs.readFileSync(target)).digest("hex");
  process.stdout.write(
    `wrote ${OUT_PATH} (${document.unmapped_factors.length} unmapped factors, F21 role and vintage, ${document.approved_mappings_supported.length} supported mappings) sha256 ${sha}\n`
  );
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { buildDocument, OUT_PATH };
