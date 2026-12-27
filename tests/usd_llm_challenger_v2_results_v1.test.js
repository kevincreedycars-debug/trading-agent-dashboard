'use strict';

// The Astra V2 results the Coordinator's Backtest Results page reads are trustworthy only if the file sits at
// the contracted path with the contracted schema, if every figure is the committed report's own and is never
// blended across samples or engines, if the answers are the compare record's rows and not a hand edit, if the
// provenance re-hashes, and if the builder refuses a drifted input and rebuilds byte for byte. Nothing here
// calls a model, reads a private tape or writes anything.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const resultsScript = require('../scripts/build_usd_llm_challenger_v2_results_v1');
const reportScript = require('../scripts/build_usd_llm_challenger_v2_report');

const root = path.resolve(__dirname, '..');
const inputs = path.join(root, 'data', 'usd-layer1-inputs');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');

const report = readJson(reportScript.REPORT_FILE);
const compare = readJson(path.join(inputs, 'usd-llm-challenger-v2-run-8308-compare.json'));
const selection = readJson(path.join(inputs, 'usd-llm-challenger-v2-selection.json'));
const runRecord = readJson(reportScript.RUN_RECORD_FILE);
const results = readJson(resultsScript.OUT_FILE);

test('the file sits at the contracted path with the contracted schema and publication gate', () => {
  assert.equal(path.basename(resultsScript.OUT_FILE), 'usd-llm-challenger-v2-results-v1.json');
  assert.equal(resultsScript.SCHEMA, 'usd-llm-challenger-v2-results-v1');
  assert.equal(results.schema_version, 'usd-llm-challenger-v2-results-v1');
  assert.equal(results.built_on, report.built_on);
  assert.equal(results.research_only, true);
  assert.equal(results.status, 'published');
  assert.equal(typeof results.purpose, 'string');
  assert.ok(results.purpose.length > 20);
  for (const key of ['schema_version', 'built_on', 'research_only', 'status', 'purpose', 'sample', 'engines', 'l2l', 'limits', 'not_claimed']) {
    assert.ok(Object.prototype.hasOwnProperty.call(results, key), `the contract names ${key}`);
  }
  // The report keeps its own status; published is only the page's gate, and the file says so.
  assert.equal(results.report.schema_version, 'usd-l1-llm-challenger-v2-report');
  assert.equal(results.report.status, 'DIAGNOSTIC_ONLY');
  assert.ok(results.limits.some(line => /DIAGNOSTIC_ONLY/.test(line)));
  assert.deepEqual(results.not_claimed, report.not_claimed);
});

test('the sample block is the balanced primary 54 inside the 64-morning pool, with the seed', () => {
  assert.equal(results.sample.mornings, 54);
  assert.equal(results.sample.frame_mornings, 64);
  assert.equal(results.sample.extended_mornings, 64);
  assert.deepEqual(results.sample.cohorts, { engine_miss: 27, engine_hit: 27 });
  assert.deepEqual(results.sample.extended_cohorts, { engine_miss: 37, engine_hit: 27 });
  assert.equal(results.sample.seed, selection.selection_rule.seed);
  assert.equal(results.sample.seed, 'USD-LLM-ANALYSIS-CHALLENGER-V2|h1-v12|2026-12-27');
  assert.equal(results.sample.series, 'usd-l1-london-pit-conditional');
  assert.equal(results.sample.dataset_version, 12);
  assert.equal(results.sample.seal_id, 'h1-v12');
  assert.equal(results.sample.set_sha256, report.sample.dataset.set_sha256);
  assert.equal(results.sample.window.sessions, 521);
});

test('one astra_v2 engine carries the contract fields, the measured DXY figures first', () => {
  assert.equal(results.engines.length, 1);
  const engine = results.engines[0];
  assert.equal(engine.id, 'astra_v2');
  assert.equal(engine.label, 'Astra V2 (gpt-6.3-astra)');
  assert.equal(engine.model, 'gpt-6.3-astra');
  assert.equal(engine.sample, 'balanced_primary');
  for (const key of ['id', 'label', 'model', 'dxy', 'other_benchmarks', 'answers', 'cost', 'execution']) {
    assert.ok(Object.prototype.hasOwnProperty.call(engine, key), `the contract names ${key}`);
  }
  assert.equal(engine.dxy.benchmark, 'DXY.cash');
  assert.deepEqual(
    [engine.dxy.calls, engine.dxy.scored, engine.dxy.hit, engine.dxy.miss, engine.dxy.no_call, engine.dxy.accuracy_pct, engine.dxy.wilson_lower_95_pct],
    [54, 39, 14, 25, 15, 35.9, 22.74]
  );
  assert.deepEqual(engine.answers, { BULLISH: 17, BEARISH: 22, NO_CALL: 15, trade_yes: 11 });
  assert.equal(engine.cost.total_usd, 1.059764);
  assert.equal(engine.cost.requests, 1);
  assert.equal(engine.execution.execution_id, 8308);
  assert.equal(engine.execution.n8n_workflow_id, 'V43a5gWNOy585o74');
  assert.equal(engine.execution.capture_sha256, runRecord.capture_sha256);
  assert.deepEqual(engine.other_benchmarks.map(row => row.market), ['EURUSD', 'XAUUSD', 'NAS100', 'BTCUSD']);
  assert.deepEqual(
    engine.other_benchmarks.map(row => [row.scored, row.accuracy_pct]),
    [[31, 35.48], [31, 54.84], [32, 43.75], [30, 40]]
  );
  assert.equal(results.l2l, null);
});

test('the extended 64-morning block sits beside the primary one and is never merged with it', () => {
  const extended = results.engines[0].extended;
  assert.equal(extended.sample, 'extended');
  assert.equal(extended.sessions, 64);
  assert.deepEqual(
    [extended.dxy.calls, extended.dxy.scored, extended.dxy.hit, extended.dxy.miss, extended.dxy.no_call, extended.dxy.accuracy_pct, extended.dxy.wilson_lower_95_pct],
    [64, 47, 16, 31, 17, 34.04, 22.17]
  );
  assert.deepEqual(extended.other_benchmarks.map(row => row.market), ['EURUSD', 'XAUUSD', 'NAS100', 'BTCUSD']);
  assert.deepEqual(
    extended.other_benchmarks.map(row => [row.scored, row.accuracy_pct]),
    [[37, 35.14], [37, 48.65], [39, 41.03], [36, 36.11]]
  );
  assert.deepEqual(extended.answers, { BULLISH: 21, BEARISH: 26, NO_CALL: 17, trade_yes: 13 });
  // The challenger's figures are the report's, sample for sample; nothing here is the engine's sealed window figure.
  assert.equal(results.engines[0].dxy.scored, report.directional.samples.balanced.llm.DXY.scored);
  assert.equal(extended.dxy.scored, report.directional.samples.extended.llm.DXY.scored);
});

test('every block adds up: calls are the mornings, scored plus flat plus no outcome are the directions', () => {
  const engine = results.engines[0];
  const blocks = [
    { label: 'balanced primary', sessions: 54, markets: [engine.dxy, ...engine.other_benchmarks] },
    { label: 'extended', sessions: 64, markets: [engine.extended.dxy, ...engine.extended.other_benchmarks] }
  ];
  for (const block of blocks) {
    for (const row of block.markets) {
      const market = row.market || 'DXY';
      assert.equal(row.calls, row.directional + row.no_call, `${block.label} ${market} calls`);
      assert.equal(row.calls, row.sessions, `${block.label} ${market} mornings`);
      assert.equal(row.scored, row.hit + row.miss, `${block.label} ${market} scored`);
      assert.equal(row.scored + row.flat + row.no_outcome, row.directional, `${block.label} ${market} outcomes`);
      assert.equal(row.calls, block.sessions, `${block.label} ${market} sample size`);
    }
  }
});

test('the answers are the compare rows, not a hand edit, and agree with the report', () => {
  const rows = compare.diagnostic.rows;
  const balanced = rows.filter(row => row.balanced === true);
  assert.deepEqual(results.engines[0].answers, resultsScript.answersOf(balanced, 'balanced sample'));
  assert.deepEqual(results.engines[0].extended.answers, resultsScript.answersOf(rows, 'extended sample'));
  assert.equal(results.engines[0].answers.BULLISH + results.engines[0].answers.BEARISH + results.engines[0].answers.NO_CALL, 54);
  assert.equal(results.engines[0].extended.answers.BULLISH + results.engines[0].extended.answers.BEARISH + results.engines[0].extended.answers.NO_CALL, 64);
  assert.equal(results.engines[0].extended.answers.NO_CALL, report.coverage.no_call);
  assert.equal(results.engines[0].extended.answers.trade_yes, report.trades.challenger.trades);
  assert.equal(results.engines[0].answers.trade_yes, report.trades.challenger.sessions.filter(row => row.balanced === true).length);
});

test('the provenance pins each source file as it sits on disk and the report is one of them', () => {
  assert.deepEqual(
    Object.keys(results.provenance).sort(),
    ['assessment_export', 'compare', 'l2l_results', 'ladder_pack', 'ladder_selection', 'report', 'run_record']
  );
  for (const [name, entry] of Object.entries(results.provenance)) {
    const bytes = fs.readFileSync(path.join(root, entry.path));
    assert.equal(entry.bytes, bytes.length, `${name} size drifted`);
    assert.equal(entry.sha256, sha256(bytes), `${name} digest drifted`);
  }
  assert.equal(results.provenance.report.path, 'data/usd-layer1-inputs/usd-llm-challenger-v2-report.json');
  assert.equal(results.provenance.run_record.sha256, sha256(fs.readFileSync(reportScript.RUN_RECORD_FILE)));
});

test('the paused further request is stated where the page can read it, and nothing is claimed for it', () => {
  assert.equal(report.next_step.state, 'paused_by_owner');
  assert.equal(report.next_step.paused_on, '2026-12-27');
  assert.equal(report.next_step.paused_by, 'owner');
  assert.match(report.next_step.paused_because, /full-range retrospective L2L grid reconstruction/);
  assert.equal(report.ladder.challenger_arm.status, 'NOT_RUN');
  assert.ok(results.limits.some(line => /the 41-session ladder comparison is NOT_RUN/.test(line)));
  assert.ok(results.limits.some(line => /paused .* 2026-12-27/.test(line)));
  assert.ok(results.not_claimed.some(line => /the 41-session comparison has been run/.test(line)));
});

test('the builder refuses a drifted input rather than projecting it', () => {
  const inputs = { report, selection, compare, runRecord, provenance: results.provenance };
  assert.throws(() => resultsScript.documentOf({ ...inputs, report: { ...report, sample: { ...report.sample, balanced_primary: 53 } } }), /54 balanced primary and 64 extended/);
  assert.throws(() => resultsScript.documentOf({ ...inputs, runRecord: null }), /run 8308 record is needed/);
  assert.throws(() => resultsScript.engineOf(report, selection, { diagnostic: { rows: compare.diagnostic.rows.slice(0, 63) } }, runRecord), /must hold the 64 mornings/);
  assert.throws(() => resultsScript.metricsOf({ engine: { DXY: { directional: 39, no_call: 0, sessions: 54 } } }, 'DXY', 'engine'), /calls are not the 54 mornings/);
  assert.throws(() => resultsScript.answersOf([{ llm: { direction: 'MAYBE', trade: false } }], 'a bad row'), /unexpected challenger direction/);
});

test('the file rebuilds byte for byte and --check refuses a stale file', () => {
  const output = execFileSync(process.execPath, [path.join(root, 'scripts/build_usd_llm_challenger_v2_results_v1.js'), '--check'], { cwd: root, encoding: 'utf8' });
  const checked = JSON.parse(output);
  assert.equal(checked.ok, true);
  assert.equal(checked.files.length, 1);
  const onDisk = fs.readFileSync(resultsScript.OUT_FILE);
  assert.equal(checked.files[0].bytes, onDisk.length);
  assert.equal(checked.files[0].sha256, sha256(onDisk));
  // The committed text is exactly what the builder produces from the committed inputs.
  const rebuilt = `${JSON.stringify(resultsScript.documentOf({
    report,
    selection,
    compare,
    runRecord,
    provenance: results.provenance
  }), null, 2)}\n`;
  assert.equal(onDisk.toString('utf8').replace(/\r\n/g, '\n'), rebuilt);
});
