#!/usr/bin/env node
"use strict";

/**
 * Build the published page's journey document (research only).
 *
 *   node scripts/build_engine_journey.js
 *   node scripts/build_engine_journey.js --check
 *
 * The published page cannot execute anything: GitHub Pages is static, and the repository has one authenticated
 * execution authority (the `engine-run` dispatch) plus one interactive local server. What the page *can* do is hand a
 * declaration to one of them without guessing. This script writes the small committed document that makes that
 * handoff exact: the registered assets and their declared datasets and tests, the dispatch command template, and the
 * local preview route. It reads the registry and writes one JSON file; it runs no engine and starts nothing.
 */

const fs = require("node:fs");
const path = require("node:path");

const registry = require("../backtester/lib/layer1_engine/registry");

const ROOT = path.resolve(__dirname, "..");
const OUT = "data/usd-layer1-backtester/engine-runs/journey.json";
const SCHEMA_VERSION = "layer1-engine-page-journey-v1";
const DISPATCH_URL =
  "https://github.com/kevincreedycars-debug/trading-agent-dashboard/actions/workflows/engine-run.yml";
const LOCAL_URL = "http://127.0.0.1:4174/backtest-engine-v2.html";

function document() {
  return {
    schema_version: SCHEMA_VERSION,
    source: "scripts/build_engine_journey.js",
    generated_from: {
      registry: registry.REGISTRY_VERSION,
      dispatch_workflow: ".github/workflows/engine-run.yml",
      local_server: "scripts/serve_engine_control_room.js"
    },
    routes: {
      dispatch: {
        workflow: "engine-run.yml",
        url: DISPATCH_URL,
        command_template:
          'gh workflow run engine-run.yml -f asset="{asset}" -f dataset="{dataset}" -f tests="{tests}" -f ' +
          'validation="{validation}"{arming} -f publish=true',
        command_template_note:
          "`{arming}` is the whole flag fragment, not a value: it expands to ` -f arming=\"<scope>\"` when the " +
          "selection runs the documented L2L rule and the reader has named a scope, and to nothing when it does not. " +
          "The workflow's own `arming` default is `dataset default`, which omits the flag and runs the dataset's " +
          "declaration, so leaving it out is the same as asking for the declaration.",
        requires: "write access to this repository; no secret is stored in the page",
        note:
          "An authenticated human decision, auditable in the Actions run list. The dispatch runs the engine's own " +
          "command line over committed synthetic fixtures and commits the record, the reopen and the analysis."
      },
      local: {
        url: LOCAL_URL,
        command: "npm run preview:engine",
        requires: "a checkout on the reader's machine; the server binds 127.0.0.1",
        note:
          "The interactive journey - start, progress, cancel, save, reopen, analyse - through the same functions the " +
          "command line calls. No execution endpoint is exposed on the public host."
      }
    },
    assets: registry.listAssets().map((entry) => ({
      key: entry.key,
      asset: entry.asset,
      label: entry.label,
      fixture: entry.fixture === true,
      datasets: entry.datasets.map((dataset) => ({ key: dataset.key, label: dataset.label })),
      default_dataset: entry.default_dataset,
      tests: entry.tests.slice(),
      default_tests: entry.default_tests.slice(),
      // Which selections a run-level arming scope can change on this asset, and the scopes the documented rule
      // knows. Empty for an asset that declares no documented L2L module, because the choice would change nothing
      // there and the handoff must not offer it.
      arming: registry.armingScope(entry),
      labels: Object.assign({}, entry.labels)
    })),
    note:
      "This document names what may be handed off; it is not a published selection and no asset here is a research " +
      "model. The page still computes nothing and claims no execution it did not receive."
  };
}

function stable(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(",")}}`;
}

function main(argv = process.argv) {
  const check = argv.includes("--check");
  const file = path.join(ROOT, OUT);
  const built = document();
  const text = `${JSON.stringify(built, null, 2)}\n`;
  if (check) {
    if (!fs.existsSync(file)) {
      console.log(JSON.stringify({ ok: false, check: "missing", file: OUT }, null, 2));
      return 1;
    }
    const current = fs.readFileSync(file, "utf8");
    let parsed = null;
    try {
      parsed = JSON.parse(current);
    } catch (error) {
      console.log(JSON.stringify({ ok: false, check: "unreadable", file: OUT, error: error.message }, null, 2));
      return 1;
    }
    const matches = stable(parsed) === stable(built);
    console.log(JSON.stringify({ ok: matches, check: matches ? "reproduces" : "differs", file: OUT }, null, 2));
    return matches ? 0 : 1;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, "utf8");
  console.log(
    JSON.stringify(
      { ok: true, file: OUT, assets: built.assets.length, note: "written from the registry; no engine was run" },
      null,
      2
    )
  );
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv);

module.exports = { ROOT, OUT, SCHEMA_VERSION, DISPATCH_URL, LOCAL_URL, document, main };
