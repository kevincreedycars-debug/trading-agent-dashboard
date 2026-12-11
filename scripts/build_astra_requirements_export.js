/**
 * Write the Astra requirements export.
 *
 * Usage:
 *   node scripts/build_astra_requirements_export.js
 *   node scripts/build_astra_requirements_export.js --check
 *
 * One file, addressed once. The build reads the register, the collection feed, the proxy binding and the run's
 * coverage block, refuses when they disagree, and writes a *new* file beside the feed: it never rewrites the
 * register, the feed or the run, because those are the artefacts the export is a view of.
 *
 * There is no Astra transport here. The file is written for the owner to relay by hand, and its header says so.
 *
 * Research only. Writes only data/usd-layer1-inputs/astra-requirements-export-v1.json.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const { buildExport, EXPORT_ID } = require("../lib/layer1_backtesting/astra_requirements");

const ROOT = path.resolve(__dirname, "..");
const OUT = "data/usd-layer1-inputs/astra-requirements-export-v1.json";

function main() {
  const check = process.argv.includes("--check");
  const exported = buildExport({ root: ROOT });
  const text = `${JSON.stringify(exported, null, 2)}\n`;
  const target = path.join(ROOT, OUT);

  if (check) {
    if (!fs.existsSync(target)) {
      console.error(`${OUT} is missing; run without --check to write it`);
      process.exit(1);
    }
    if (fs.readFileSync(target, "utf8") !== text) {
      console.error(`${OUT} is stale against the register, the feed and the run; rebuild it`);
      process.exit(1);
    }
    console.log(`${OUT} is current (${EXPORT_ID} v${exported.header.export_version})`);
    return;
  }

  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, text);
  const days = exported.incomplete_days;
  console.log(`wrote ${OUT}`);
  console.log(
    `${exported.header.export_id} v${exported.header.export_version} | variant ${exported.header.scope.variant} | ` +
      `${exported.header.scope.sessions} sessions | relayed by ${exported.header.relay}`
  );
  console.log(
    `factors ${exported.factors.length} in ${exported.routes.length} routes | requirements ` +
      `${exported.requirements.count} (${JSON.stringify(exported.requirements.by_status)}) | ` +
      `open questions ${exported.requirements.open_questions.length}`
  );
  console.log(
    `addressed to: ${Object.entries(exported.grouped.by_addressee)
      .map(([who, asks]) => `${who} ${asks.length}`)
      .join(", ")}`
  );
  console.log(
    `incomplete days: ${days.inputs_with_missing_sessions} of ${days.inputs} inputs short ` +
      `(${days.total_sessions_without_a_value} session-slots over ${days.sessions} sessions), kept under ${days.policy}`
  );
  console.log(`  reasons: ${days.reason_coverage}`);
  for (const check of exported.validation.checks) {
    console.log(`  ${check.result === "pass" ? "ok" : check.result} ${check.check}: ${check.detail}`);
  }
  const open = exported.validation.checks.filter((check) => check.result !== "pass");
  console.log(
    open.length === 0
      ? "every check passes; the file states its own limits in its open items"
      : `${open.length} check(s) open: ${open.map((check) => check.check).join(", ")} - recorded in the export, not hidden`
  );
}

main();
