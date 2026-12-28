"use strict";

/**
 * Astra V2's published results, transcribed from the challenger lane's own Coordinator report.
 *
 * This artefact is the intake the owner's instruction of 2026-12-27 asks for: the report and the run record already
 * exist, the dashboard reads a different filename, and nothing is re-run or re-scored. These tests hold the
 * transcription to the report's own digests and figures and check the reconciliation of the two names.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const RESULTS_PATH = path.join(ROOT, "data/usd-layer1-inputs/usd-llm-challenger-v2-results-v1.json");
const REPORT_PATH = path.join(ROOT, "data/usd-layer1-inputs/usd-llm-challenger-v2-report.json");
const RUN_RECORD_PATH = path.join(ROOT, "data/usd-layer1-inputs/usd-llm-challenger-v2-run-8308-record.json");
const EXPORT_PATH = path.join(ROOT, "data/usd-layer1-inputs/usd-llm-challenger-v2-assessment-export.json");
const BUILDER = path.join(ROOT, "scripts/build_usd_llm_challenger_v2_results.js");

const results = JSON.parse(fs.readFileSync(RESULTS_PATH, "utf8"));
const report = JSON.parse(fs.readFileSync(REPORT_PATH, "utf8"));
const runRecord = JSON.parse(fs.readFileSync(RUN_RECORD_PATH, "utf8"));
const exportDoc = JSON.parse(fs.readFileSync(EXPORT_PATH, "utf8"));
const sha256 = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");

test("the artefact is published in the shape the page reads, with Astra V2 as its own engine", () => {
  assert.equal(results.schema_version, "usd-llm-challenger-v2-results-v1");
  assert.equal(results.status, "published");
  assert.equal(results.research_only, true);
  assert.equal(results.built_on, "2026-12-27");
  assert.match(results.purpose, /Astra V2 \(gpt-6\.3-astra\)/);
  assert.equal(results.engines.length, 1);
  const engine = results.engines[0];
  assert.equal(engine.id, "astra_v2");
  assert.equal(engine.label, "Astra V2 (gpt-6.3-astra)");
  assert.equal(engine.model, "gpt-6.3-astra");
  assert.equal(engine.dxy.benchmark, "DXY.cash");
  assert.equal(engine.dxy.scored, 47);
  assert.equal(engine.dxy.hit, 16);
  assert.equal(engine.dxy.miss, 31);
  assert.equal(engine.dxy.no_call, 17);
  assert.equal(engine.dxy.accuracy_pct, 34.04);
  assert.equal(engine.dxy.wilson_lower_95_pct, 22.17);
  assert.deepEqual(engine.answers, { BULLISH: 21, BEARISH: 26, NO_CALL: 17, trade_yes: 13, assessments: 64 });
  assert.equal(engine.cost.total_usd, 1.059764);
  assert.equal(engine.cost.requests, 1);
  assert.equal(engine.execution.execution_id, 8308);
  assert.equal(engine.execution.n8n_workflow_id, "V43a5gWNOy585o74");
  assert.equal(engine.execution.status, "success");
  assert.equal(engine.execution.duration_seconds, 103.3);
  assert.equal(results.l2l, null, "Astra V2 carries no entry, stop, target or R of its own");
  assert.match(results.l2l_note, /matched_sessions/);
  assert.equal(results.sample.mornings, 64);
  assert.equal(results.sample.balanced_primary, 54);
  assert.equal(results.sample.cohorts.engine_hit, 27);
  assert.equal(results.sample.cohorts.engine_miss, 37);
  const others = Object.fromEntries(engine.other_benchmarks.map((row) => [row.market, row]));
  assert.equal(others.EURUSD.scored, 37);
  assert.equal(others.NAS100.accuracy_pct, 41.03);
  assert.equal(others.BTCUSD.accuracy_pct, 36.11);
  assert.ok(results.limits.length >= 4);
  assert.ok(results.not_claimed.some((line) => /edge/.test(line)));
});

test("it is a transcription: every digest the report pins recomputes and the report's own figures are copied", () => {
  assert.equal(results.intake.transcribed_from.report.sha256, sha256(REPORT_PATH));
  assert.equal(results.intake.transcribed_from.run_record.sha256, sha256(RUN_RECORD_PATH));
  assert.equal(results.intake.transcribed_from.assessment_export.sha256, sha256(EXPORT_PATH));
  assert.equal(sha256(RUN_RECORD_PATH), report.provenance.run_record.sha256);
  assert.equal(sha256(EXPORT_PATH), report.provenance.assessment_export.sha256);
  for (const row of results.intake.provenance) {
    if (!row.present) {
      assert.equal(row.matches, null, `${row.key}: absent records are named, not failed`);
      continue;
    }
    assert.equal(row.sha256, sha256(path.join(ROOT, row.path)), `${row.key}: the digest recomputes`);
    assert.equal(row.matches, true, `${row.key}: matches the report's pin`);
  }
  const pinned = Object.fromEntries(results.intake.provenance.map((row) => [row.key, row.matches]));
  assert.equal(pinned.run_record, true);
  assert.equal(pinned.assessment_export, true);
  assert.equal(pinned.compare, true);
  assert.equal(pinned.l2l_results, true);
  // The report's own directional figures are copied, not recomputed: an edited report fails the builder.
  const llm = report.directional.samples.extended.llm.DXY;
  assert.equal(results.engines[0].dxy.scored, llm.scored);
  assert.equal(results.engines[0].dxy.accuracy_pct, llm.accuracy_pct);
  assert.equal(results.engines[0].dxy.wilson_lower_95_pct, llm.wilson_lower_95_pct);
  assert.equal(results.engines[0].cost.total_usd, report.run.cost.total_usd);
  assert.equal(results.engines[0].execution.execution_id, Number(report.run.execution.execution_id));
  // The 64 rows of the export are the source of the answer counts.
  assert.equal(exportDoc.per_session.length, 64);
  assert.equal(exportDoc.per_session.filter((row) => row.challenger.trade === true).length, 13);
  assert.equal(exportDoc.per_session.filter((row) => row.challenger.direction === "NO_CALL").length, 17);
  assert.equal(String(runRecord.execution_id), "8308");
});

test("the two filenames are reconciled: the dashboard's name is a transcription of the lane's report", () => {
  const naming = results.intake.naming;
  assert.equal(naming.expected_by_the_dashboard, "data/usd-layer1-inputs/usd-llm-challenger-v2-results-v1.json");
  assert.equal(naming.recorded_by_the_lane, "data/usd-layer1-inputs/usd-llm-challenger-v2-report.json");
  assert.match(naming.reconciliation, /transcription/);
  assert.match(naming.reconciliation, /not renamed or edited/);
  assert.match(naming.run_record_note, /execution 8308/);
  assert.match(naming.run_record_note, /V43a5gWNOy585o74/);
  // The lane's report keeps its own schema and is not the dashboard's file.
  assert.equal(report.schema_version, "usd-l1-llm-challenger-v2-report");
  assert.notEqual(report.schema_version, results.schema_version);
  assert.equal(exportDoc.schema_version, "usd-l1-llm-challenger-v2-assessment-export-v1");
  // The second blinded request is prepared and not executed: no figure from it is published.
  assert.equal(results.ladder_comparison.status, "PREPARED_NOT_EXECUTED");
  assert.equal(results.ladder_comparison.next_step, "prepared_not_executed");
  assert.match(results.ladder_comparison.note, /NOT executed/);
  assert.equal(results.l2l, null);
});

test("the builder re-verifies the report byte for byte and refuses to edit it", () => {
  const check = spawnSync(process.execPath, [BUILDER, "--check"], { encoding: "utf8" });
  assert.equal(check.status, 0, check.stderr);
  assert.match(check.stdout, /unchanged data\/usd-layer1-inputs\/usd-llm-challenger-v2-results-v1\.json/);
  // The transcribed report and run record are byte-identical to the digests the report pins.
  const pinned = report.provenance.run_record;
  const record = fs.readFileSync(RUN_RECORD_PATH);
  assert.equal(record.length, pinned.bytes);
  assert.equal(sha256(RUN_RECORD_PATH), pinned.sha256);
  assert.equal(fs.statSync(EXPORT_PATH).size, report.provenance.assessment_export.bytes);
});

