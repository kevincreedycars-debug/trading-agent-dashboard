#!/usr/bin/env node
"use strict";

/**
 * The four-engine comparison summary: one computation behind the dashboard table and the comparative evidence PDF.
 *
 * The Data Gatherer's comparison artefact (`data/usd-layer1-inputs/usd-l1-four-engine-comparison-v1.json`) and the
 * per-morning replay (`data/usd-layer1-inputs/usd-l1-research-led-replay-v1.json`) are read, reconciled and tabulated
 * by `backtester/assets/backtest-results-comparison.js` - the same module the Backtest Results page loads - and the
 * result is written here as `data/usd-layer1-inputs/usd-l1-four-engine-comparison-summary-v1.json`. Nothing is
 * re-simulated: every row is a count or a sum of the artefacts' own per-morning and per-trade cells, and the
 * reconciliation the module runs on load must pass before a row is written.
 *
 *   node scripts/build_usd_l1_comparison_summary.js            write the summary
 *   node scripts/build_usd_l1_comparison_summary.js --check    re-run and compare byte for byte
 *
 * Research only. Nothing here approves a rule, claims an edge, sizes a position or places a trade.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const ROOT = path.join(__dirname, "..");
const OUT_PATH = "data/usd-layer1-inputs/usd-l1-four-engine-comparison-summary-v1.json";
const COMPARISON_PATH = "data/usd-layer1-inputs/usd-l1-four-engine-comparison-v1.json";
const REPLAY_PATH = "data/usd-layer1-inputs/usd-l1-research-led-replay-v1.json";
const MODULE_PATH = "backtester/assets/backtest-results-comparison.js";
const BUILT_ON = "2026-12-28";

function repo(relative) { return path.join(ROOT, relative); }
function readJson(relative) { return JSON.parse(fs.readFileSync(repo(relative), "utf8").replace(/^\uFEFF/, "")); }
function sha256(buffer) { return crypto.createHash("sha256").update(buffer).digest("hex"); }
function record(relative) {
  const buffer = fs.readFileSync(repo(relative));
  return { path: relative, bytes: buffer.length, sha256: sha256(buffer) };
}

function buildSummary() {
  const api = require(repo(MODULE_PATH));
  const comparison = readJson(COMPARISON_PATH);
  const replay = readJson(REPLAY_PATH);
  const model = api.build({ comparison, replay });
  if (!model.published) throw new Error("the four-engine comparison artefact is not published at " + COMPARISON_PATH);
  if (!model.ok) throw new Error("the comparison artefact failed the page's own checks: " + model.problems.join("; "));
  const tabulated = api.summaryOf(model);
  return {
    schema_version: "usd-l1-four-engine-comparison-summary-v1",
    built_on: BUILT_ON,
    research_only: true,
    builder: "scripts/build_usd_l1_comparison_summary.js [--check]",
    purpose: "the four-engine comparison summary the Backtest Results page draws in section 08 and the comparative " +
      "evidence PDF reads: directional counts, denominators, directional accuracy and execution win rate, net R and " +
      "drawdown for every engine, frame, market, direction, conviction band, trade gate, ladder and trade outcome",
    authority: "research only; nothing here approves a rule, signs a PA-1, places an order or claims an edge",
    source: {
      comparison: record(COMPARISON_PATH),
      replay: record(REPLAY_PATH),
      module: record(MODULE_PATH)
    },
    reconciliation: {
      checks: model.checks.map((item) => ({ id: item.id, pass: item.pass === true })),
      passed: model.checks.filter((item) => item.pass === true).length,
      total: model.checks.length
    },
    engines: tabulated.engines,
    frames: tabulated.frames,
    markets: tabulated.markets,
    rules: tabulated.rules,
    gates: tabulated.gates,
    venues: tabulated.venues,
    directions: tabulated.directions,
    outcomes: tabulated.outcomes,
    cohorts: tabulated.cohorts,
    bands: tabulated.bands,
    flat_bands_pct: tabulated.flatBands,
    directional: tabulated.directional,
    execution: tabulated.execution,
    labelling: comparison.labelling,
    compatibility_gaps: comparison.compatibility_gaps,
    limits: comparison.limits,
    not_claimed: comparison.not_claimed
  };
}

const summary = buildSummary();
const text = JSON.stringify(summary, null, 2) + "\n";
const target = repo(OUT_PATH);
if (process.argv.includes("--check")) {
  const onDisk = fs.existsSync(target) ? fs.readFileSync(target, "utf8") : "";
  if (onDisk !== text) {
    console.error("FAIL " + OUT_PATH + " does not match the summary rebuilt from the artefacts");
    process.exit(1);
  }
  console.log("PASS " + OUT_PATH + " matches the rebuilt summary (" + Buffer.byteLength(text) + " bytes)");
} else {
  fs.writeFileSync(target, text);
  console.log("wrote " + OUT_PATH + " (" + Buffer.byteLength(text) + " bytes, " + summary.directional.length +
    " directional rows, " + summary.execution.length + " execution rows)");
}
