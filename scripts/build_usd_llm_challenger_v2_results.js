#!/usr/bin/env node
"use strict";

/**
 * Astra V2's published results in the shape the Backtest Results page reads (research only).
 *
 * The challenger lane's own Coordinator report (`data/usd-layer1-inputs/usd-llm-challenger-v2-report.json`, execution
 * 8308, workflow V43a5gWNOy585o74) is the record of what was run and what it returned. This script does not re-run,
 * re-score or re-derive anything: it transcribes that report's own figures into
 * `data/usd-layer1-inputs/usd-llm-challenger-v2-results-v1.json`, the filename the dashboard was built to read
 * (`docs/dashboard-design/BACKTEST_RESULTS_ARTEFACT_CONTRACTS_20261227.md` §2), and it re-verifies every digest the
 * report pins before a figure is copied.
 *
 * The two names, reconciled in `intake.naming`: the report keeps the lane's own name
 * (`usd-llm-challenger-v2-report.json`, schema `usd-l1-llm-challenger-v2-report`) and is not renamed or edited; the
 * dashboard's expected name is carried by this artefact, which cites the report's digest and says plainly that it is
 * a transcription of it rather than a second measurement. `usd-llm-challenger-v2-run-8308-record.json` is the run
 * record; `usd-llm-challenger-v2-run-8308-compare.json` and `usd-llm-challenger-v2-assessment-export.json` are the
 * row-level records the counts are read from.
 *
 *   node scripts/build_usd_llm_challenger_v2_results.js            write the artefact
 *   node scripts/build_usd_llm_challenger_v2_results.js --check     re-verify byte for byte
 *
 * Research only. Nothing here approves a rule, claims an edge, sizes a position or places a trade.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const ROOT = path.join(__dirname, "..");
const OUT_PATH = "data/usd-layer1-inputs/usd-llm-challenger-v2-results-v1.json";
const REPORT_PATH = "data/usd-layer1-inputs/usd-llm-challenger-v2-report.json";
const RUN_RECORD_PATH = "data/usd-layer1-inputs/usd-llm-challenger-v2-run-8308-record.json";
const COMPARE_PATH = "data/usd-layer1-inputs/usd-llm-challenger-v2-run-8308-compare.json";
const EXPORT_PATH = "data/usd-layer1-inputs/usd-llm-challenger-v2-assessment-export.json";
const L2L_PATH = "data/usd-layer1-inputs/usd-llm-challenger-v2-l2l-results.json";
const BUILT_ON = "2026-12-27";
const BENCHMARKS = Object.freeze(["DXY", "EURUSD", "XAUUSD", "NAS100", "BTCUSD"]);

function readText(file) {
  return fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
}
function readJson(file) {
  return JSON.parse(readText(file));
}
function repo(relative) {
  return path.join(ROOT, relative);
}
function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}
function sha256File(file) {
  return sha256(fs.readFileSync(file));
}
function sha256Text(text) {
  return sha256(Buffer.from(text, "utf8"));
}
function round(value, decimals) {
  if (!Number.isFinite(value)) return null;
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/** Every digest the report pins, recomputed from the file on disk; a mismatch refuses the transcription. */
function verifyProvenance(report) {
  const rows = [];
  for (const [key, entry] of Object.entries(report.provenance || {})) {
    const file = repo(entry.path);
    const present = fs.existsSync(file);
    const fact = { key, path: entry.path, pinned_sha256: entry.sha256, pinned_bytes: entry.bytes, present };
    if (present) {
      fact.bytes = fs.statSync(file).size;
      fact.sha256 = sha256File(file);
      fact.matches = fact.sha256 === entry.sha256 && fact.bytes === entry.bytes;
    } else {
      fact.matches = null;
    }
    rows.push(fact);
  }
  return rows;
}

/** The counts the artefact publishes as `answers`, read row by row from the assessment export. */
function answersOf(exportDoc) {
  const counts = { BULLISH: 0, BEARISH: 0, NO_CALL: 0, trade_yes: 0, assessments: 0 };
  for (const row of exportDoc.per_session || []) {
    const challenger = row.challenger || {};
    const direction = challenger.direction === "BULLISH" || challenger.direction === "BEARISH" ? challenger.direction : "NO_CALL";
    counts[direction] += 1;
    if (challenger.trade === true) counts.trade_yes += 1;
    counts.assessments += 1;
  }
  return counts;
}

function benchmarkOf(row) {
  return {
    sessions: row.sessions,
    directional: row.directional,
    no_call: row.no_call,
    hit: row.hit,
    miss: row.miss,
    flat: row.flat,
    no_outcome: row.no_outcome,
    scored: row.scored,
    accuracy_pct: row.accuracy_pct,
    wilson_lower_95_pct: row.wilson_lower_95_pct
  };
}

function buildResults() {
  const report = readJson(repo(REPORT_PATH));
  const runRecord = readJson(repo(RUN_RECORD_PATH));
  const exportDoc = readJson(repo(EXPORT_PATH));
  const l2lDoc = readJson(repo(L2L_PATH));
  const provenance = verifyProvenance(report);
  const mismatched = provenance.filter((row) => row.matches === false);
  if (mismatched.length) {
    throw new Error(`the report's own provenance does not recompute: ${mismatched.map((row) => row.path).join(", ")}`);
  }
  if (String(runRecord.execution_id) !== "8308" || runRecord.status !== "success") {
    throw new Error(`the run record is not execution 8308 with status success (${runRecord.execution_id}/${runRecord.status})`);
  }
  const extended = report.directional.samples.extended;
  const balanced = report.directional.samples.balanced;
  const llm = extended.llm;
  const engine = extended.engine;
  const answers = answersOf(exportDoc);
  const dxy = llm.DXY;
  const execution = report.run.execution;
  const cost = report.run.cost;
  const experiment = exportDoc.experiment || {};
  if (dxy.scored !== dxy.sessions - dxy.no_call) {
    throw new Error(`the DXY block does not add up: ${dxy.scored} scored, ${dxy.no_call} NO_CALL of ${dxy.sessions}`);
  }
  if (answers.assessments !== report.sample.extended) {
    throw new Error(`the export carries ${answers.assessments} rows against the report's ${report.sample.extended}`);
  }
  for (const key of BENCHMARKS) {
    if (!llm[key] || !engine[key]) throw new Error(`the report carries no ${key} benchmark for the extended sample`);
  }
  return {
    schema_version: "usd-llm-challenger-v2-results-v1",
    built_on: BUILT_ON,
    research_only: true,
    status: "published",
    builder: "scripts/build_usd_llm_challenger_v2_results.js [--check]",
    purpose:
      "Astra V2 (gpt-6.3-astra) answered 64 sealed weekday mornings blind under the research adjudication and was scored against the same frozen DXY polarity and flat band as the engine; one paid request, execution 8308",
    authority: {
      kind: "research diagnostic",
      is_a_result: false,
      approves_a_rule: false,
      changes_a_model: false,
      claims_an_edge: false,
      publishes_a_call: false,
      words:
        "DIAGNOSTIC_ONLY. Nothing here changes the engine, its seal, any workflow, any live trading system or any figure published before it, and no verdict is published."
    },
    intake: {
      transcribed_from: {
        report: { path: REPORT_PATH, sha256: sha256File(repo(REPORT_PATH)), schema_version: report.schema_version },
        run_record: { path: RUN_RECORD_PATH, sha256: sha256File(repo(RUN_RECORD_PATH)), schema_version: runRecord.schema_version },
        compare: { path: COMPARE_PATH, sha256: sha256File(repo(COMPARE_PATH)) },
        assessment_export: { path: EXPORT_PATH, sha256: sha256File(repo(EXPORT_PATH)) },
        l2l_results: { path: L2L_PATH, sha256: sha256File(repo(L2L_PATH)) }
      },
      naming: {
        expected_by_the_dashboard: OUT_PATH,
        recorded_by_the_lane: REPORT_PATH,
        reconciliation:
          "the challenger lane's Coordinator report keeps its own filename and schema; the dashboard was built to read this filename, so this artefact is a transcription of the report's published figures under the name the page expects, with the report's digest pinned above. No figure is recomputed here and the report is not renamed or edited.",
        run_record_note:
          "the run record names execution 8308 of workflow V43a5gWNOy585o74: success, six nodes, " +
          `${execution.duration_seconds} seconds, capture sha256 ${execution.capture_sha256}`
      },
      provenance,
      provenance_note:
        "every digest the report pins is recomputed from the file on disk before a figure is copied; the ladder pack and the ladder selection belong to the second blinded request that is prepared and NOT executed, so they are not part of this intake and no figure is read from them"
    },
    sample: {
      mornings: report.sample.extended,
      frame_mornings: 521,
      seed: experiment.seed || null,
      selection: report.sample.selection,
      balanced_primary: report.sample.balanced_primary,
      cohorts: report.sample.cohorts,
      balanced_cohorts: report.sample.balanced_cohorts,
      dataset: report.sample.dataset
    },
    engines: [
      {
        id: "astra_v2",
        label: "Astra V2 (gpt-6.3-astra)",
        model: report.run.model.model_id,
        reasoning_effort: report.run.model.reasoning_effort,
        tools: report.run.model.built_in_tools,
        dxy: {
          benchmark: "DXY.cash",
          calls: dxy.directional,
          scored: dxy.scored,
          hit: dxy.hit,
          miss: dxy.miss,
          no_call: dxy.no_call,
          flat: dxy.flat,
          no_outcome: dxy.no_outcome,
          accuracy_pct: dxy.accuracy_pct,
          wilson_lower_95_pct: dxy.wilson_lower_95_pct
        },
        other_benchmarks: BENCHMARKS.filter((key) => key !== "DXY").map((key) => ({
          market: key,
          scored: llm[key].scored,
          directional: llm[key].directional,
          hit: llm[key].hit,
          miss: llm[key].miss,
          flat: llm[key].flat,
          no_outcome: llm[key].no_outcome,
          accuracy_pct: llm[key].accuracy_pct,
          wilson_lower_95_pct: llm[key].wilson_lower_95_pct
        })),
        engines_side: {
          benchmark: "DXY.cash",
          scored: engine.DXY.scored,
          accuracy_pct: engine.DXY.accuracy_pct,
          wilson_lower_95_pct: engine.DXY.wilson_lower_95_pct
        },
        balanced_primary: {
          sessions: balanced.sessions,
          dxy: benchmarkOf(balanced.llm.DXY),
          engine_dxy: benchmarkOf(balanced.engine.DXY)
        },
        answers,
        agreement: report.agreement,
        errors: report.directional.errors ? report.directional.errors.counts : null,
        conviction: report.conviction ? report.conviction.counts : null,
        cost: {
          total_usd: cost.total_usd,
          requests: cost.requests,
          total_usd_text: cost.total_usd_text,
          lines: cost.lines
        },
        execution: {
          execution_id: Number(execution.execution_id),
          n8n_workflow_id: execution.workflow_id,
          status: execution.status,
          started_at: execution.started_at,
          stopped_at: execution.stopped_at,
          duration_seconds: execution.duration_seconds,
          capture_sha256: execution.capture_sha256,
          nodes: execution.nodes
        }
      }
    ],
    l2l: null,
    l2l_note:
      "Astra V2 carries a direction and a trade answer per morning and no entry, stop, target or R of its own; the matched-session mechanics comparison lives in data/usd-layer1-inputs/usd-25f-v12-direction-filtered-l2l-v1.json#matched_sessions, where the same expanded grid and the same rule module are applied to both arms",
    ladder_comparison: {
      status: report.ladder && report.ladder.experiment ? report.ladder.experiment.status : null,
      overlap_simulation_status: l2lDoc.experiment ? l2lDoc.experiment.status : null,
      next_step: report.next_step ? report.next_step.state : null,
      note: "the second blinded request over the 41 ladder-eligible mornings is prepared and NOT executed: no figure from it is published and the challenger arm is NOT_RUN"
    },
    limits: [
      "64 extended mornings and 54 balanced-primary mornings cannot establish an edge, and the engine's 84-morning reference line (44.05 %, Wilson lower 33.92 %) is unchanged",
      "the challenger's own conviction scale is 1-5 and the engine's band is 1-4: the two are never summed or averaged across engines",
      "a NO_CALL is an abstention: it is neither a hit nor a miss and never enters a denominator",
      "the matched-session L2L comparison covers 64 mornings of one grid under one arming mode and is a mechanics comparison, not a verdict"
    ],
    not_claimed: report.not_claimed
  };
}

function main(argv = []) {
  const check = argv.includes("--check");
  const results = buildResults();
  const text = `${JSON.stringify(results, null, 2)}\n`;
  const target = repo(OUT_PATH);
  if (check) {
    const current = fs.existsSync(target) ? fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n") : "";
    if (current !== text) {
      process.stderr.write(`drift ${OUT_PATH}; rerun node scripts/build_usd_llm_challenger_v2_results.js\n`);
      return 1;
    }
    process.stdout.write(`unchanged ${OUT_PATH}\n`);
    return 0;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, text, "utf8");
  const engine = results.engines[0];
  process.stdout.write(
    `wrote ${OUT_PATH} (sha256 ${sha256Text(text)})\n` +
      `  Astra V2 (${engine.model}) on ${results.sample.mornings} mornings, execution ${engine.execution.execution_id} of ${engine.execution.n8n_workflow_id}: ` +
      `DXY ${engine.dxy.scored} scored, ${engine.dxy.hit} hit, ${engine.dxy.miss} miss, ${engine.dxy.no_call} NO_CALL, accuracy ${engine.dxy.accuracy_pct} % (Wilson lower ${engine.dxy.wilson_lower_95_pct} %), cost ${engine.cost.total_usd_text}\n`
  );
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = {
  OUT_PATH,
  BUILT_ON,
  REPORT_PATH,
  RUN_RECORD_PATH,
  verifyProvenance,
  answersOf,
  buildResults,
  main
};
