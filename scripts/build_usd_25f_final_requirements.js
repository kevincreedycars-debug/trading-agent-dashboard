#!/usr/bin/env node
"use strict";

/**
 * Build the final 25-factor USD data requirements record and the collection authorisation that separates source
 * verification and collection from model approval.
 *
 *   node scripts/build_usd_25f_final_requirements.js           write both records
 *   node scripts/build_usd_25f_final_requirements.js --check    fail if either file differs from a fresh build
 *
 * Approves no rule, signs no PA-1, promotes no draft, dispatches nothing and leaves the request untouched.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const {
  DOC,
  buildFinalRequirements,
  buildCollectionAuthorisation,
} = require("../lib/layer1_backtesting/usd_25f_final_requirements");

const ROOT = path.join(__dirname, "..");
const OUT_PATH = "data/usd-layer1-inputs/usd-25f-final-requirements-v1.json";
const AUTH_PATH = "data/usd-layer1-inputs/usd-25f-collection-authorisation-v1.json";

const readText = (relative) => fs.readFileSync(path.join(ROOT, relative), "utf8");
const readJson = (relative) => JSON.parse(readText(relative).replace(/^\uFEFF/, ""));
const readPromptLines = (relative) => {
  const target = path.join(ROOT, relative);
  return fs.existsSync(target) ? readText(relative).split(/\r?\n/) : null;
};

function buildDocument() {
  const sourceTexts = {
    [DOC.integration]: readText(DOC.integration),
    [DOC.request]: readText(DOC.request),
    [DOC.rulebookV1]: readText(DOC.rulebookV1),
    [DOC.contract]: readText(DOC.contract),
    [DOC.catalog]: readText(DOC.catalog),
    [DOC.resolution]: readText(DOC.resolution),
  };
  return buildFinalRequirements({
    integration: JSON.parse(sourceTexts[DOC.integration].replace(/^\uFEFF/, "")),
    request: JSON.parse(sourceTexts[DOC.request].replace(/^\uFEFF/, "")),
    rulebook: JSON.parse(sourceTexts[DOC.rulebookV1].replace(/^\uFEFF/, "")),
    contract: JSON.parse(sourceTexts[DOC.contract].replace(/^\uFEFF/, "")),
    catalog: JSON.parse(sourceTexts[DOC.catalog].replace(/^\uFEFF/, "")),
    resolutionText: sourceTexts[DOC.resolution],
    sourceTexts,
    readPromptLines,
  });
}

function buildAuthorisation() {
  const document = buildDocument();
  const text = JSON.stringify(document, null, 2) + "\n";
  return buildCollectionAuthorisation({
    requirementsText: text,
    request: readJson(DOC.request),
    counts: document.counts,
  });
}

function writeOrCheck(relative, text, check) {
  const target = path.join(ROOT, relative);
  if (check) {
    const current = fs.existsSync(target) ? fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n") : "";
    if (current !== text) {
      process.stderr.write(`drift ${relative}; rerun node scripts/build_usd_25f_final_requirements.js\n`);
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
  const document = buildDocument();
  const requirementsText = JSON.stringify(document, null, 2) + "\n";
  const authorisation = buildAuthorisation();
  const authorisationText = JSON.stringify(authorisation, null, 2) + "\n";

  const okRequirements = writeOrCheck(OUT_PATH, requirementsText, check);
  const okAuthorisation = writeOrCheck(AUTH_PATH, authorisationText, check);
  if (!okRequirements || !okAuthorisation) return 1;

  if (check) {
    process.stdout.write(`unchanged ${OUT_PATH}\nunchanged ${AUTH_PATH}\n`);
    return 0;
  }
  const sha = crypto.createHash("sha256").update(requirementsText).digest("hex");
  const counts = document.counts;
  process.stdout.write(
    `wrote ${OUT_PATH} (${counts.factors} factors, ${counts.role_resolved_from_research} roles resolved from research, ` +
      `${counts.collection_permitted_factors} collection-permitted, ${counts.observations} observations, ` +
      `${counts.approved_model_mappings} approved mappings) sha256 ${sha}\nwrote ${AUTH_PATH} sha256 ` +
      `${crypto.createHash("sha256").update(authorisationText).digest("hex")}\n`
  );
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { buildDocument, buildAuthorisation, OUT_PATH, AUTH_PATH };
