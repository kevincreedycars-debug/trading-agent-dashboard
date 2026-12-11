/**
 * Import Astra's returned research package as inert data.
 *
 * Usage:
 *   node scripts/import_astra_response.js
 *   node scripts/import_astra_response.js --check
 *   node scripts/import_astra_response.js --print-summary
 *
 * The return is stored byte for byte at `astra_response.RESPONSE_PATH`; this script reads it, checks it against the
 * export and the register committed here, and writes one import record beside the export. It never writes a
 * bundle, never fetches a URL the return names and never moves a requirement or a readiness flag.
 *
 * `--check` writes nothing and exits non-zero if the committed import record is not what a fresh build produces,
 * or if the return no longer answers the committed export.
 *
 * Research only. Writes only data/usd-layer1-inputs/astra-response-import-v1.json.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const { IMPORT_PATH, RESPONSE_PATH, buildImport } = require("../lib/layer1_backtesting/astra_response");

const ROOT = path.resolve(__dirname, "..");

function main(argv) {
  const check = argv.includes("--check");
  const printSummary = argv.includes("--print-summary");
  const target = path.join(ROOT, IMPORT_PATH);

  let imported;
  try {
    imported = buildImport({ root: ROOT });
  } catch (error) {
    console.error(error.message);
    if (error.assessment && error.assessment.checks) {
      for (const item of error.assessment.checks.filter((entry) => entry.result !== "pass")) {
        console.error(`  ${item.check}: ${item.detail}`);
      }
    }
    console.error("Nothing was written.");
    return 1;
  }

  const text = `${JSON.stringify(imported, null, 2)}\n`;
  if (check) {
    if (!fs.existsSync(target)) {
      console.error(`${IMPORT_PATH} is missing; run without --check to write it`);
      return 1;
    }
    if (fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n") !== text.replace(/\r\n/g, "\n")) {
      console.error(`${IMPORT_PATH} is stale against the return, the export or the register; rebuild it`);
      return 1;
    }
    console.log(`${IMPORT_PATH} is current (${imported.status}, ${imported.answers.length} answer(s))`);
    return 0;
  }

  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, text, "utf8");
  const { summary } = imported;
  console.log(`wrote ${IMPORT_PATH}`);
  console.log(
    `${imported.status} | return ${imported.identity.response_sha256.slice(0, 8)}… against export ` +
      `${imported.identity.export_sha256_actual.slice(0, 8)}… | ${summary.answers} answer(s), ${summary.sources} source(s), ` +
      `${summary.factors_indexed} factor(s) indexed`
  );
  console.log(
    `moved: requirements ${summary.requirements_moved}, register statuses ${summary.register_status_changed}, ` +
      `factors ready ${summary.factors_marked_ready}, schema fields ${summary.schema_fields_added}, ` +
      `network calls ${summary.network_calls}`
  );
  console.log(
    `adapter fields: ${imported.mapping.recorded} recorded, ${imported.mapping.partial} partial, ` +
      `${imported.mapping.not_recorded} not recorded (${imported.mapping.schema_changes_made.length} schema change(s))`
  );
  if (printSummary) {
    for (const answer of imported.answers) {
      console.log(`  ${answer.ask_id} -> ${answer.answered_for.map((row) => row.factor).join(", ")}: ${answer.finding}`);
    }
    for (const source of imported.sources) console.log(`  ${source.plan_entry_id}: ${source.status}`);
    console.log(`  the return was stored beside the assignment at ${RESPONSE_PATH}`);
  }
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { main };
