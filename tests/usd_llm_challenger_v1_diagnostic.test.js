"use strict";

/**
 * The USD LLM analysis challenger V1 diagnostic, execution 8307.
 *
 * The diagnostic was run on the challenger lane's own branch and written up in its build record; the record is not
 * merged into this branch, so the artefact is a transcription of it. These tests hold the artefact to its own
 * arithmetic (every count adds up, each accuracy and Wilson lower bound re-derives from its own hit and scored
 * counts) and to the record's stated figures, hold the builder's --check to the committed bytes, and hold the
 * caveats that keep a twenty-session stratified diagnostic from being read as full-period performance.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const controller = require("../backtester/lib/usd_layer1_backtester/backtest_controller");
const builder = require("../scripts/build_usd_llm_challenger_v1_diagnostic");

const ROOT = path.join(__dirname, "..");
const ARTEFACT = path.join(ROOT, "data/usd-layer1-inputs/usd-llm-challenger-v1-diagnostic-v1.json");
const SCRIPT = path.join(ROOT, "scripts/build_usd_llm_challenger_v1_diagnostic.js");
const report = JSON.parse(fs.readFileSync(ARTEFACT, "utf8"));
const round = (value, decimals) => Math.round(value * 10 ** decimals) / 10 ** decimals;

test("the artefact states what it is, where it came from, and that it is a diagnostic and not a result", () => {
  assert.equal(report.schema_version, "usd-l1-usd-llm-challenger-v1-diagnostic-v1");
  assert.equal(report.built_on, "2026-12-27");
  assert.equal(report.research_only, true);
  assert.equal(report.builder, "scripts/build_usd_llm_challenger_v1_diagnostic.js");
  assert.equal(report.authority.kind, "research diagnostic");
  assert.equal(report.authority.is_a_result, false);
  assert.equal(report.authority.claims_an_edge, false);
  assert.equal(report.authority.changes_a_model, false);
  assert.equal(report.authority.approves_a_rule, false);
  assert.match(report.authority.words, /^DIAGNOSTIC_ONLY\./);
  // The record lives on the challenger lane's branch; this branch does not carry it, and the artefact says so.
  assert.equal(report.provenance.record, "docs/research/usd-session/llm-challenger-v1/LLM_CHALLENGER_V1_BUILD_20261227.md");
  assert.equal(report.provenance.record_branch, "research/usd-llm-challenger-v1-20261227");
  assert.equal(report.provenance.record_commit, "39ee6dbb41af615f1a8dad1d2e1790d47c580f55");
  assert.equal(report.provenance.record_in_this_repository, false);
  assert.match(report.provenance.record_sha256, /^[0-9a-f]{64}$/);
  assert.match(report.provenance.record_git_blob, /^[0-9a-f]{40}$/);
  assert.equal(fs.existsSync(path.join(ROOT, report.provenance.record)), false, "the record is not in this tree");
  assert.match(report.provenance.record_note, /not merged into this branch/);
});

test("the one paid request is pinned: execution 8307, one request, gpt-6.3-astra, no tools", () => {
  const execution = report.provenance.execution;
  const model = report.provenance.model_call;
  assert.equal(execution.execution_id, 8307);
  assert.equal(execution.n8n_workflow_id, "eq30UyF6VaISpVur");
  assert.equal(execution.requests, 1);
  assert.equal(execution.execution_mode, "manual");
  assert.equal(execution.execution_status, "success");
  assert.equal(model.model, "gpt-6.3-astra");
  assert.equal(model.reasoning_effort, "high");
  assert.deepEqual(model.tools, []);
  assert.equal(model.store, true);
  assert.equal(model.retry_on_fail, false);
  assert.doesNotMatch(JSON.stringify(report), /sk-[A-Za-z0-9]{10,}|Bearer\s+[A-Za-z0-9._-]{10,}/, "no credential value may travel in the artefact");
});

test("the sample is twenty mornings: ten engine misses and ten engine hits, drawn by digest", () => {
  const sample = report.sample;
  assert.equal(sample.mornings, 20);
  assert.deepEqual(sample.cohorts, { engine_miss: 10, engine_hit: 10 });
  assert.equal(sample.frame_mornings, 84);
  assert.equal(sample.frame_engine_misses + sample.frame_engine_hits, sample.frame_mornings);
  assert.equal(sample.dataset_version, 12);
  assert.equal(sample.seal_id, "h1-v12");
  assert.equal(sample.seed, "USD-LLM-ANALYSIS-CHALLENGER-V1|h1-v12|2026-12-27");
  assert.equal(sample.prompt.sessions, 20);
  assert.equal(sample.prompt.supplied_fields, 24);
  assert.equal(sample.prompt.supplied_cells, 428);
  assert.equal(sample.prompt.absent_cells, 52);
  assert.deepEqual(report.diagnostic.caveats, builder.CAVEATS);
  assert.match(report.diagnostic.caveats[0], /twenty-session stratified diagnostic, not full-period performance/);
});

test("the DXY diagnostic is the record's: 10 of 20 against 8 of 18, and every count re-derives", () => {
  const dxy = report.diagnostic.dxy;
  assert.equal(report.diagnostic.kind, "twenty-session stratified diagnostic");
  assert.equal(report.diagnostic.not_full_period_performance, true);
  assert.match(report.diagnostic.headline, /twenty-session stratified diagnostic, not full-period performance/);

  assert.deepEqual(
    [dxy.engine.hit, dxy.engine.miss, dxy.engine.no_call, dxy.engine.scored, dxy.engine.accuracy_pct, dxy.engine.wilson_lower_95_pct],
    [10, 10, 0, 20, 50.0, 29.93]
  );
  assert.deepEqual(
    [dxy.astra_v1.hit, dxy.astra_v1.miss, dxy.astra_v1.no_call, dxy.astra_v1.scored, dxy.astra_v1.accuracy_pct, dxy.astra_v1.wilson_lower_95_pct],
    [8, 10, 2, 18, 44.44, 24.56]
  );
  for (const [label, side] of [["engine", dxy.engine], ["astra", dxy.astra_v1]]) {
    assert.equal(side.hit + side.miss, side.scored, `${label}: hit + miss must equal scored`);
    assert.equal(side.hit + side.miss + side.no_call, 20, `${label}: the twenty mornings must be fully accounted for`);
    assert.equal(round((side.hit / side.scored) * 100, 2), side.accuracy_pct, `${label}: accuracy`);
    assert.equal(round(controller.wilsonLowerBound(side.hit, side.scored) * 100, 2), side.wilson_lower_95_pct, `${label}: Wilson lower`);
  }
  assert.equal(dxy.recovered.count, 0);
  assert.equal(dxy.recovered.of, 10);
  assert.equal(dxy.retained.count, 8);
  assert.equal(dxy.retained.of, 10);
  assert.deepEqual(dxy.direction_agreement, { agree: 17, of: 20 });
  assert.deepEqual(dxy.band_agreement, { identical: 7, of: 18, mean_absolute_difference: 0.72 });
  const trade = dxy.trade_answer_agreement;
  assert.equal(trade.agree, 16);
  assert.equal(trade.of, 20);
  assert.equal(trade.both + trade.astra_only + trade.engine_only + trade.neither, trade.of);
  assert.equal(trade.both + trade.engine_only, report.diagnostic.engine_answers.trade_yes);
  assert.equal(trade.both + trade.astra_only, report.diagnostic.astra_answers.trade_yes);
  assert.deepEqual(report.diagnostic.astra_answers.no_call_sessions, ["S08", "S16"]);
  assert.equal(report.diagnostic.astra_answers.no_call_sessions.length, report.diagnostic.astra_answers.direction.NO_CALL);
});

test("the conviction bands, the other benchmarks and the cost each add back up", () => {
  const bandsDxy = report.diagnostic.bands_dxy;
  for (const [label, rows, side] of [
    ["engine", bandsDxy.engine, report.diagnostic.dxy.engine],
    ["astra", bandsDxy.astra_v1, report.diagnostic.dxy.astra_v1]
  ]) {
    const hits = rows.reduce((sum, row) => sum + (row.hit || 0), 0);
    const scored = rows.reduce((sum, row) => sum + (row.scored || 0), 0);
    assert.equal(hits, side.hit, `${label}: band hits must equal the side's hits`);
    assert.equal(scored, side.scored, `${label}: band scored must equal the side's scored`);
    rows.filter((row) => row.scored).forEach((row) => {
      assert.equal(round((row.hit / row.scored) * 100, 2), row.accuracy_pct, `${label} band ${row.band}`);
    });
  }
  assert.equal(bandsDxy.engine[3].note, "not used");

  const others = report.diagnostic.other_benchmarks.map((row) => [
    row.market, row.engine.scored, row.engine.accuracy_pct, row.astra_v1.scored, row.astra_v1.accuracy_pct
  ]);
  assert.deepEqual(others, [
    ["EURUSD", 12, 41.67, 12, 33.33],
    ["XAUUSD", 16, 56.25, 14, 64.29],
    ["NAS100", 18, 61.11, 17, 70.59]
  ]);

  const cost = report.diagnostic.cost;
  cost.lines.forEach((line) => {
    assert.equal(round((line.tokens / 1e6) * line.rate_per_million, 6), line.cost_usd, line.item);
  });
  assert.equal(round(cost.lines.reduce((sum, line) => sum + line.cost_usd, 0), 6), cost.total_usd);
  assert.equal(cost.total_usd, 0.249004);
  assert.equal(cost.usage.input_cache_write_30_minute + cost.usage.input_cached_read + cost.usage.input_plain, cost.usage.input);
  assert.equal(cost.usage.input + cost.usage.output, cost.usage.total);
  assert.equal(cost.requests, 1);
  assert.deepEqual(cost.rates_per_million, { input: 8, cached_input: 0.4, cache_write_30_minute: 10, output: 40 });
});

test("neither challenger claims an L2L trade, an equity curve or an R multiple", () => {
  assert.equal(report.l2l.astra_v1, null);
  assert.equal(report.l2l.astra_v2, null);
  assert.match(report.l2l.words, /no L2L trade is simulated for Astra V1/);
  const v2 = report.engines.find((row) => row.id === "astra_v2");
  assert.equal(v2.status, "proposed_not_run");
  assert.equal(v2.results, null);
  assert.match(v2.status_words, /not approved, not built/);
  assert.deepEqual(report.engines.map((row) => row.id), ["programmatic_25f", "astra_v1", "astra_v2"]);
});

test("the builder reproduces the committed artefact and refuses a figure that does not add up", () => {
  const check = spawnSync(process.execPath, [SCRIPT, "--check"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(check.status, 0, check.stderr);
  assert.match(check.stdout, /unchanged data\/usd-layer1-inputs\/usd-llm-challenger-v1-diagnostic-v1\.json/);
  assert.throws(
    () => builder.accuracyOf({ hit: 8, miss: 9, scored: 18, wilson_lower_95_pct: 24.56 }, 44.44, "broken"),
    /does not equal scored 18/
  );
  assert.throws(
    () => builder.accuracyOf({ hit: 8, miss: 10, scored: 18, wilson_lower_95_pct: 99.99 }, 44.44, "broken"),
    /Wilson lower 24\.56 % does not equal the record's 99\.99 %/
  );
});
