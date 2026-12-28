#!/usr/bin/env node
"use strict";

/**
 * Astra's 88-morning cohort run (execution 8310) in the shape section 2 of the artefact contract states.
 *
 * The transfer manifest the Data Gatherer handed over
 * (`data/usd-layer1-inputs/usd-l1-research-led-coordinator-transfer-v1.json`, built 2026-12-28) carries the adapted
 * 88-morning results block and leaves its file name to the Coordinator, because
 * `usd-llm-challenger-v2-results-v1.json` is already published for the 64-morning run 8308 and one path cannot carry
 * two arms. This script files that block, unchanged, as
 * `data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-results-v1.json` and pins the digests it came from. Nothing is
 * re-run, re-scored or recomputed.
 *
 *   node scripts/build_usd_llm_challenger_v2_cohort_results.js            write the artefact
 *   node scripts/build_usd_llm_challenger_v2_cohort_results.js --check    re-verify byte for byte
 *
 * Research only. Nothing here approves a rule, claims an edge, sizes a position or places a trade.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const ROOT = path.join(__dirname, "..");
const OUT_PATH = "data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-results-v1.json";
const TRANSFER_PATH = "data/usd-layer1-inputs/usd-l1-research-led-coordinator-transfer-v1.json";
const TRANSFER_SHA256 = "a1452524381273c6b7abcde5af530bc0b6a3ca71fc79ce58c543e59e69069cff";
const ANSWERS_PATH = "data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-run-8310-answers.json";
const ANSWERS_SHA256 = "32955829057fd1ffe32ad68c52813fbd9c3cd25e06b81d1c789cbca13e914f11";
const RECORD_PATH = "data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-run-8310-record.json";
const RECORD_SHA256 = "7759bc04833693301c4c9feff74206a002641efe3ff60072514526756649f465";
const COMPARISON_PATH = "data/usd-layer1-inputs/usd-l1-four-engine-comparison-v1.json";
const BUILT_ON = "2026-12-28";

function repo(relative) { return path.join(ROOT, relative); }
function sha256File(relative) { return crypto.createHash("sha256").update(fs.readFileSync(repo(relative))).digest("hex"); }
function readJson(relative) { return JSON.parse(fs.readFileSync(repo(relative), "utf8").replace(/^\uFEFF/, "")); }
function pin(relative, expected) {
  const actual = sha256File(relative);
  if (actual !== expected) throw new Error(relative + " hashes to " + actual + ", not the pinned " + expected);
  return { path: relative, sha256: actual, bytes: fs.statSync(repo(relative)).size };
}

function build() {
  const transfer = pin(TRANSFER_PATH, TRANSFER_SHA256);
  const answers = pin(ANSWERS_PATH, ANSWERS_SHA256);
  const record = pin(RECORD_PATH, RECORD_SHA256);
  const manifest = readJson(TRANSFER_PATH);
  const block = manifest.adapted_blocks && manifest.adapted_blocks.astra_8310_results_contract;
  if (!block) throw new Error("the transfer manifest carries no adapted 8310 results block");
  const comparison = readJson(COMPARISON_PATH);
  const frame = comparison.frames.matched_all_four_88.engines.astra_cohort_8310;
  const dxy = block.engines[0].dxy;
  const agrees = frame.tallies.DXY.calls === dxy.calls && frame.tallies.DXY.scored === dxy.scored &&
    frame.tallies.DXY.hit === dxy.hit && frame.tallies.DXY.miss === dxy.miss &&
    frame.tallies.DXY.accuracy_pct === dxy.accuracy_pct;
  if (!agrees) throw new Error("the adapted 8310 block does not agree with the comparison artefact's identical-date frame");

  const out = Object.assign({}, block, {
    builder: "scripts/build_usd_llm_challenger_v2_cohort_results.js [--check]",
    intake: {
      transcribed_from: {
        transfer_manifest: transfer,
        answers,
        run_record: record
      },
      naming: {
        this_file: OUT_PATH,
        the_published_64_morning_arm: "data/usd-layer1-inputs/usd-llm-challenger-v2-results-v1.json",
        reconciliation: "one path cannot carry two arms: the 64-morning run 8308 keeps the published results file " +
          "and the 88-morning cohort union is carried here, verbatim from the transfer manifest's adapted block. The " +
          "two are different payloads and are never merged; the comparison artefact keeps them apart as " +
          "astra_run_8308 and astra_cohort_8310."
      },
      agreement: {
        against: COMPARISON_PATH,
        frame: "matched_all_four_88",
        calls: dxy.calls, scored: dxy.scored, hit: dxy.hit, miss: dxy.miss, accuracy_pct: dxy.accuracy_pct,
        matches: agrees
      }
    }
  });
  return JSON.stringify(out, null, 2) + "\n";
}

const text = build();
const target = repo(OUT_PATH);
if (process.argv.includes("--check")) {
  const onDisk = fs.existsSync(target) ? fs.readFileSync(target, "utf8") : "";
  if (onDisk !== text) {
    console.error("FAIL " + OUT_PATH + " does not match the block filed from the transfer manifest");
    process.exit(1);
  }
  console.log("PASS " + OUT_PATH + " matches the transfer manifest's adapted 8310 block");
} else {
  fs.writeFileSync(target, text);
  console.log("wrote " + OUT_PATH + " (" + Buffer.byteLength(text) + " bytes)");
}
