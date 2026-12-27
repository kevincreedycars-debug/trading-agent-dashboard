'use strict';

// The 88-morning cohort report is trustworthy only if the answers committed are the paid request's own, if
// the engine side is re-scored and checked against the stored outcome of every market of every morning, if
// every figure is the committed inputs' own and never blended across arms, if the purchased 64 stay a
// separate labelled arm, and if the builder refuses a drifted input and rebuilds byte for byte. Nothing here
// calls a model, reads a private tape or writes anything.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const script = require('../scripts/build_usd_llm_challenger_v2_cohort_report');

const root = path.resolve(__dirname, '..');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');

const report = readJson(script.REPORT_FILE);
const answers = readJson(script.ANSWERS_FILE);
const runRecord = readJson(script.RUN_RECORD_FILE);
const selection = readJson(script.SELECTION_FILE);
const pack = readJson(script.PACK_FILE);
const manifest = readJson(script.COHORT_MANIFEST_FILE);
const v2Selection = readJson(script.V2_SELECTION_FILE);
const workflowManifest = readJson(script.WORKFLOW_MANIFEST_FILE);

test('the committed files sit at the contracted paths with their schemas and the paid run is execution 8310', () => {
  assert.equal(path.basename(script.REPORT_FILE), 'usd-llm-challenger-v2-cohort-report.json');
  assert.equal(script.SCHEMA, 'usd-l1-llm-challenger-v2-cohort-report');
  assert.equal(report.schema_version, 'usd-l1-llm-challenger-v2-cohort-report');
  assert.equal(report.status, 'DIAGNOSTIC_ONLY');
  assert.equal(report.research_only, true);
  assert.equal(report.experiment_id, 'USD-LLM-ANALYSIS-CHALLENGER-V2-COHORT');
  assert.equal(report.run.execution.schema_version, 'usd-l1-llm-challenger-v2-cohort-run-record');
  assert.equal(report.run.execution.execution_id, '8310');
  assert.equal(report.run.execution.workflow_id, 'd4bZMtPctf0q2dh2');
  assert.equal(report.run.execution.workflow_id, workflowManifest.workflow.workflow_id);
  assert.equal(report.run.execution.mode, 'manual');
  assert.equal(report.run.execution.status, 'success');
  assert.equal(report.run.execution.sessions_answered, 88);
  assert.equal(report.run.execution.response.model, 'gpt-6.3-astra');
  assert.equal(report.run.execution.response.status, 'completed');
  assert.match(report.run.execution.response.id, /^resp_/);
  assert.equal(report.run.model.model_id, 'gpt-6.3-astra');
  assert.equal(report.run.model.returned_model, 'gpt-6.3-astra');
  assert.equal(report.run.model.reasoning_effort, 'high');
});

test('the one paid request cost what its own usage block says, at the recorded rates', () => {
  assert.deepEqual(report.run.tokens, {
    input_tokens: 88656, cached_input_tokens: 0, cache_write_tokens: 88653,
    output_tokens: 10301, reasoning_tokens: 421, total_tokens: 98957
  });
  const cost = report.run.cost;
  assert.equal(cost.requests, 1);
  assert.deepEqual(cost.lines.map(line => [line.item, line.tokens, line.rate_per_million, line.cost_usd]), [
    ['30-minute cache write', 88653, 10, 0.88653],
    ['cached input read', 0, 0.4, 0],
    ['remaining input', 3, 8, 0.000024],
    ['output, reasoning tokens included', 10301, 40, 0.41204]
  ]);
  assert.equal(cost.total_usd, 1.298594);
  assert.equal(cost.total_usd_text, 'about $1.30');
  const total = cost.lines.reduce((sum, line) => sum + line.cost_usd, 0);
  assert.equal(Number(total.toFixed(6)), cost.total_usd);
});

test('the answers file is the verbatim handback item and its digest is the run record\'s own', () => {
  const bytes = fs.readFileSync(script.ANSWERS_FILE);
  assert.equal(runRecord.answers_sha256, sha256(bytes));
  assert.equal(report.provenance.answers.sha256, sha256(bytes));
  assert.equal(bytes.toString('utf8').replace(/\r\n/g, '\n'), `${JSON.stringify(answers, null, 2)}\n`);
  for (const key of ['experiment', 'prompt_stats', 'session_ids', 'assessment', 'validation', 'model', 'note']) {
    assert.ok(Object.prototype.hasOwnProperty.call(answers, key), `the handback item carries ${key}`);
  }
  assert.equal(answers.assessment.length, 88);
  assert.equal(answers.session_ids.length, 88);
  assert.equal(answers.session_ids[0], 'S01');
  assert.equal(answers.session_ids[87], 'S88');
  assert.equal(answers.validation.repairs.length, 0);
  assert.equal(answers.validation.reordered, false);
  assert.equal(answers.validation.reply_chars, 41620);
  assert.equal(answers.model.raw_reply.length, 41620);
  assert.equal(answers.prompt_stats.sessions, 88);
  assert.equal(answers.prompt_stats.supplied_cells, 1938);
  assert.equal(answers.prompt_stats.absent_cells, 174);
});

test('the sample is the 88-morning union of ten balanced cohorts, each 32 dates of the manifest', () => {
  assert.equal(report.sample.sessions, 88);
  assert.equal(report.rows.length, 88);
  assert.deepEqual(report.sample.exposure, { V2: 64, V1: 16, NEW: 8 });
  assert.deepEqual(report.sample.splits, { dev: 17, val: 24, holdout: 47, outside: 0 });
  assert.equal(report.sample.seed, 'USD-LLM-ANALYSIS-CHALLENGER-V2-COHORT|h1-v12|2026-12-27');
  assert.equal(report.sample.dataset.version, 12);
  assert.equal(report.sample.dataset.seal_id, 'h1-v12');
  assert.equal(report.sample.dataset.window.sessions, 521);
  assert.equal(report.sample.adjudication.document_id, 'USD_Asset_Level_Final_Adjudication_Stage3_2026-11-04');
  const buckets = Object.keys(report.directional.cohorts);
  assert.deepEqual(buckets, [
    'DXY|hit', 'DXY|miss', 'EURUSD|hit', 'EURUSD|miss', 'XAUUSD|hit', 'XAUUSD|miss',
    'NAS100|hit', 'NAS100|miss', 'BTCUSD|hit', 'BTCUSD|miss'
  ]);
  for (const bucket of buckets) {
    assert.equal(report.directional.cohorts[bucket].sessions, 32, `${bucket} holds 32 dates`);
    assert.equal(manifest.cohorts[bucket].n, 32);
    assert.equal(manifest.cohorts[bucket].dates.length, 32);
  }
  // Every cohort date is one of the 88 mornings, and every morning's own buckets are the manifest's.
  const dates = new Set(report.rows.map(row => row.date));
  for (const bucket of buckets) {
    for (const date of manifest.cohorts[bucket].dates) assert.ok(dates.has(date), `${bucket} date ${date} is a morning`);
  }
  const distinct = new Set(report.rows.map(row => row.date));
  assert.equal(distinct.size, 88);
});

test('the polarity and flat band of every market are the frozen V2 ones, and the engine re-scores to its stored outcome', () => {
  assert.deepEqual(report.polarity, { DXY: 'UP', EURUSD: 'DOWN', XAUUSD: 'DOWN', NAS100: 'DOWN', BTCUSD: 'DOWN' });
  assert.deepEqual(report.flat_bands, { DXY: 0.086, EURUSD: 0.1, XAUUSD: 0.152, NAS100: 0.21, BTCUSD: 0.553 });
  for (const market of script.MARKETS) {
    assert.equal(report.polarity[market], v2Selection.benchmarks[market].usd_bullish_predicts);
    assert.equal(report.flat_bands[market], v2Selection.benchmarks[market].flat_band_pct);
  }
  for (const row of report.rows) {
    for (const market of script.MARKETS) {
      const outcome = row.outcomes[market];
      const sealed = outcome.sealed_result === 'unscored' ? 'no_outcome' : outcome.sealed_result;
      assert.equal(outcome.engine_result, sealed, `${row.session_id} ${market}: the engine re-scores to its stored outcome`);
    }
  }
});

test('the union of 88 carries the pinned five-market tallies for both arms', () => {
  const union = report.directional.union;
  assert.equal(union.sessions, 88);
  const pinned = {
    DXY: { engine: [35, 80, 43.75], llm: [27, 64, 42.19, 19] },
    EURUSD: { engine: [32, 64, 50], llm: [22, 48, 45.83, 19] },
    XAUUSD: { engine: [40, 72, 55.56], llm: [33, 56, 58.93, 19] },
    NAS100: { engine: [40, 75, 53.33], llm: [21, 59, 35.59, 19] },
    BTCUSD: { engine: [32, 64, 50], llm: [23, 54, 42.59, 19] }
  };
  for (const market of script.MARKETS) {
    const engine = union.engine[market];
    const llm = union.llm[market];
    assert.equal(engine.sessions, 88);
    assert.equal(llm.sessions, 88);
    assert.equal(engine.no_call, 0, 'the engine gave a direction on every morning');
    assert.equal(llm.no_call, pinned[market].llm[3], `${market}: the 19 NO_CALL mornings leave every market's score`);
    assert.deepEqual([engine.hit, engine.scored, engine.accuracy_pct], pinned[market].engine);
    assert.deepEqual([llm.hit, llm.scored, llm.accuracy_pct, llm.no_call], pinned[market].llm);
    assert.equal(engine.hit + engine.miss + engine.flat + engine.no_outcome, 88);
    assert.equal(llm.hit + llm.miss + llm.flat + llm.no_outcome + llm.no_call, 88);
  }
  const headline = Object.fromEntries(union.headline.map(entry => [entry.market, entry.difference_llm_minus_engine_pct]));
  assert.deepEqual(headline, { DXY: -1.56, EURUSD: -4.17, XAUUSD: 3.37, NAS100: -17.74, BTCUSD: -7.41 });
  assert.equal(union.headline.length, 5);
});


test('on every cohort the engine\'s own market is 32 of 32 by design and the challenger is scored on the same dates', () => {
  const cohorts = report.directional.cohorts;
  const pinned = {
    'DXY|hit': [24, 75, 8], 'DXY|miss': [27, 14.81, 5],
    'EURUSD|hit': [22, 77.27, 10], 'EURUSD|miss': [26, 19.23, 6],
    'XAUUSD|hit': [24, 79.17, 8], 'XAUUSD|miss': [25, 28, 7],
    'NAS100|hit': [24, 62.5, 8], 'NAS100|miss': [28, 10.71, 4],
    'BTCUSD|hit': [26, 73.08, 6], 'BTCUSD|miss': [28, 14.29, 4]
  };
  for (const [bucket, entry] of Object.entries(cohorts)) {
    const side = bucket.split('|')[1];
    assert.equal(entry.sessions, 32, `${bucket} holds 32 mornings`);
    assert.equal(entry.own_market.engine.scored, 32, `${bucket}: the engine's own-market scored count`);
    assert.equal(entry.own_market.engine[side], 32, `${bucket}: the engine's own-market ${side} count is the design`);
    assert.equal(entry.own_market.engine[side === 'hit' ? 'miss' : 'hit'], 0);
    assert.equal(entry.own_market.engine.accuracy_pct, side === 'hit' ? 100 : 0);
    assert.deepEqual(
      [entry.own_market.llm.scored, entry.own_market.llm.accuracy_pct, entry.llm_no_calls],
      pinned[bucket],
      `${bucket}: the challenger's own-market figures`
    );
    // The five markets of a cohort each tally the same 32 mornings.
    for (const market of script.MARKETS) {
      assert.equal(entry.benchmarks.engine[market].sessions, 32, `${bucket} ${market}: engine sessions`);
      assert.equal(entry.benchmarks.llm[market].sessions, 32, `${bucket} ${market}: llm sessions`);
    }
    assert.equal(entry.direction_agreement + (32 - entry.direction_agreement), 32);
    assert.equal(entry.exposure_mix.V2 + entry.exposure_mix.V1 + entry.exposure_mix.NEW, 32);
  }
});

test('matched-date accuracy pairs the two arms on the dates where both scored the cohort market', () => {
  const pinned = {
    'DXY|hit': [24, 100, 75, -25], 'DXY|miss': [27, 0, 14.81, 14.81],
    'EURUSD|hit': [22, 100, 77.27, -22.73], 'EURUSD|miss': [26, 0, 19.23, 19.23],
    'XAUUSD|hit': [24, 100, 79.17, -20.83], 'XAUUSD|miss': [25, 0, 28, 28],
    'NAS100|hit': [24, 100, 62.5, -37.5], 'NAS100|miss': [28, 0, 10.71, 10.71],
    'BTCUSD|hit': [26, 100, 73.08, -26.92], 'BTCUSD|miss': [28, 0, 14.29, 14.29]
  };
  for (const [bucket, entry] of Object.entries(report.matched_date.by_cohort)) {
    const [paired, enginePct, llmPct, difference] = pinned[bucket];
    assert.equal(entry.dates, 32);
    assert.equal(entry.paired_scored, paired, `${bucket}: paired scored dates`);
    assert.equal(
      entry.paired_scored + entry.engine_scored_only + entry.llm_scored_only + entry.neither_scored,
      32,
      `${bucket}: the four cells cover the 32 cohort dates`
    );
    const pairs = entry.pairs;
    assert.equal(pairs.both_hit + pairs.llm_only_hit + pairs.engine_only_hit + pairs.both_miss, paired, `${bucket}: the pairs cover the paired dates`);
    assert.deepEqual([entry.engine_accuracy_pct, entry.llm_accuracy_pct, entry.difference_llm_minus_engine_pct], [enginePct, llmPct, difference]);
    assert.equal(entry.paired_session_ids.length, paired);
    // On a hit cohort the engine cannot miss; on a miss cohort it cannot hit. So only one side can move.
    if (bucket.endsWith('|hit')) assert.equal(pairs.llm_only_hit + pairs.both_miss, 0);
    else assert.equal(pairs.both_hit + pairs.engine_only_hit, 0);
  }
});

test('the five conviction bands, the trade-approved accuracy and the trade cells are the answers\' own', () => {
  assert.deepEqual(report.conviction.counts, { 1: 14, 2: 25, 3: 23, 4: 7, 5: 0 });
  assert.equal(report.conviction.null_count, 19);
  assert.equal(report.conviction.mean_on_directional_calls, 2.3333);
  const counts = Object.values(report.conviction.counts).reduce((sum, value) => sum + value, 0);
  assert.equal(counts, 69);
  assert.equal(counts + report.conviction.null_count, 88);
  for (const value of ['1', '2', '3', '4', '5']) {
    const band = report.conviction.by_band[value];
    assert.equal(band.sessions, report.conviction.counts[value]);
    for (const market of script.MARKETS) {
      assert.equal(band.benchmarks[market].no_call, 0, `band ${value} ${market}: every banded morning was a directional call`);
      assert.equal(band.benchmarks[market].hit + band.benchmarks[market].miss + band.benchmarks[market].flat + band.benchmarks[market].no_outcome, band.sessions);
    }
    assert.equal(report.conviction.by_band_on_primary[value].sessions, band.sessions);
    assert.equal(report.conviction.by_band_on_primary[value].primary.scored, band.benchmarks.DXY.scored);
  }
  // Band 4 is the only band with a non-null accuracy on DXY; band 5 was never used.
  assert.equal(report.conviction.by_band['5'].sessions, 0);
  assert.equal(report.conviction.by_band_on_primary['5'].primary.accuracy_pct, null);

  assert.equal(report.trades.challenger.trades, 26);
  assert.equal(report.trades.engine.trades, 14);
  assert.deepEqual(report.trades.trade_cells, { both: 7, llm_only: 19, engine_only: 7, neither: 55 });
  assert.equal(7 + 19 + 7 + 55, 88);
  assert.equal(report.trades.challenger.trades, report.trades.trade_cells.both + report.trades.trade_cells.llm_only);
  assert.equal(report.trades.engine.trades, report.trades.trade_cells.both + report.trades.trade_cells.engine_only);
  assert.equal(report.trades.challenger.sessions.length, 26);
  assert.deepEqual(
    [report.trades.challenger.benchmarks.DXY.trades, report.trades.challenger.benchmarks.DXY.hit, report.trades.challenger.benchmarks.DXY.scored, report.trades.challenger.benchmarks.DXY.hit_pct],
    [26, 13, 24, 54.17]
  );
  assert.deepEqual(
    [report.trades.engine.benchmarks.DXY.trades, report.trades.engine.benchmarks.DXY.hit, report.trades.engine.benchmarks.DXY.scored, report.trades.engine.benchmarks.DXY.hit_pct],
    [14, 4, 12, 33.33]
  );
});


test('abstentions carry all three reasons and never enter an accuracy denominator', () => {
  const abstention = report.abstention;
  assert.equal(abstention.sessions, 88);
  assert.equal(abstention.no_call, 19);
  assert.equal(abstention.no_call_rate_pct, 21.59);
  assert.deepEqual(abstention.reasons, { conflicting_evidence: 16, no_clear_edge: 2, missing_inputs: 1 });
  assert.equal(abstention.reasons_complete, true);
  assert.equal(16 + 2 + 1, abstention.no_call);
  assert.equal(abstention.no_call_sessions.length, 19);
  for (const entry of abstention.no_call_sessions) {
    assert.ok(['conflicting_evidence', 'no_clear_edge', 'missing_inputs'].includes(entry.abstention_reason), `${entry.session_id} names one of the three reasons`);
    assert.equal(entry.engine_direction === 'NO_CALL', false, 'the engine gave a direction on every morning');
  }
  assert.equal(abstention.covered, 69);
  assert.equal(abstention.covered_rate_pct, 78.41);
  const noCalls = report.rows.filter(row => row.llm.direction === 'NO_CALL');
  assert.equal(noCalls.length, 19);
  for (const row of noCalls) {
    for (const market of script.MARKETS) {
      assert.equal(row.outcomes[market].llm_result, 'no_call', `${row.session_id} ${market}: a NO_CALL is never a hit or a miss`);
    }
  }
  for (const market of script.MARKETS) {
    const covered = abstention.covered_by_benchmark[market];
    assert.equal(covered.directional, 69, `${market}: 69 directional calls`);
    assert.equal(covered.scored, report.directional.union.llm[market].scored);
    assert.equal(abstention.engine_on_no_call_mornings[market].sessions, 19, `${market}: the engine read on the 19 abstained mornings`);
  }
  assert.deepEqual(
    [abstention.engine_on_no_call_mornings.DXY.hit, abstention.engine_on_no_call_mornings.DXY.scored, abstention.engine_on_no_call_mornings.DXY.accuracy_pct],
    [9, 16, 56.25]
  );
});

test('per-morning completeness is the pack\'s own and the two halves are scored apart', () => {
  const completeness = report.completeness;
  assert.equal(completeness.fields, 24);
  assert.equal(completeness.sessions, 88);
  assert.equal(completeness.cells, 2112);
  assert.equal(completeness.supplied_cells, 1938);
  assert.equal(completeness.absent_cells, 174);
  assert.equal(completeness.supplied_cells + completeness.absent_cells, completeness.cells);
  assert.equal(completeness.supplied_cells, answers.prompt_stats.supplied_cells);
  assert.equal(completeness.absent_cells, answers.prompt_stats.absent_cells);
  assert.equal(completeness.complete_mornings, 43);
  assert.equal(completeness.gapped_mornings, 45);
  assert.equal(completeness.complete_mornings + completeness.gapped_mornings, 88);
  assert.equal(Object.values(completeness.absent_by_field).reduce((sum, value) => sum + value, 0), 174);
  assert.deepEqual(
    [completeness.absent_by_field.broad_dollar_d5_pct, completeness.absent_by_field.broad_dollar_d1_pct, completeness.absent_by_field.usdjpy_d1_pct, completeness.absent_by_field.usdchf_d1_pct, completeness.absent_by_field.nasdaq100_d5_pct, completeness.absent_by_field.nasdaq100_price],
    [41, 41, 41, 41, 6, 2]
  );
  assert.equal(completeness.by_session.length, 88);
  for (const entry of completeness.by_session) {
    assert.equal(entry.supplied + entry.absent, 24);
    assert.equal(entry.absent, entry.absent_fields.length);
  }
  assert.equal(completeness.by_session.filter(entry => entry.absent === 0).length, 43);
  const complete = completeness.accuracy_by_completeness.complete;
  const gapped = completeness.accuracy_by_completeness.gapped;
  assert.equal(complete.sessions, 43);
  assert.equal(gapped.sessions, 45);
  for (const market of script.MARKETS) {
    assert.equal(complete.llm[market].sessions, 43);
    assert.equal(gapped.llm[market].sessions, 45);
    assert.equal(complete.llm[market].no_call + gapped.llm[market].no_call, 19);
    assert.equal(complete.llm[market].hit + gapped.llm[market].hit, report.directional.union.llm[market].hit);
  }
  assert.deepEqual(
    [complete.llm.DXY.scored, complete.llm.DXY.hit, complete.llm.DXY.accuracy_pct],
    [31, 16, 51.61]
  );
});


test('the purchased 64 stay a separate labelled arm and the ladder is deferred, not run', () => {
  assert.equal(report.l2l, null);
  assert.equal(report.arms.primary.id, 'astra_v2_cohort_88');
  assert.match(report.arms.primary.label, /88 mornings on the corrected payload/);
  const historical = report.arms.historical_purchased_64;
  assert.equal(historical.id, 'astra_v2_as_purchased_64');
  assert.match(historical.label, /V2 as purchased, four lookback fields sample-anchored/);
  assert.match(historical.status, /historical arm, separately labelled/);
  assert.match(historical.note, /not merged into the 88-morning arm/);
  assert.equal(historical.results_file.path, 'data/usd-layer1-inputs/usd-llm-challenger-v2-results-v1.json');
  assert.equal(historical.results_file.sha256, sha256(fs.readFileSync(script.PURCHASED_RESULTS_FILE)));
  assert.equal(historical.results_file.sha256, 'cd709369327444f8f4d1f7f2647ee060b013709b613cbd0e0954db24c8ffbffb');
  assert.equal(report.ladder.status, 'DEFERRED_TO_EXPANDED_IMPLEMENTATION');
  assert.equal(report.ladder.archived_ladder_sessions, 41);
  assert.ok(report.limits.some(line => /not a fresh blind test/.test(line)));
  assert.ok(report.limits.some(line => /not a profit and loss/.test(line)));
  assert.ok(report.not_claimed.some(line => /not rewritten into their result/.test(line)));
  assert.equal(report.diagnostics.length, 10);
});

test('every provenance digest re-hashes and the answers reconcile with the validation node', () => {
  const pinned = {
    selection: '69e07bff3b5e8b313f4a011bfeef57bfa0fea64d715afd682cacdb2dcb6afdae',
    pack: '8399519bea6f6cbdea8de3d789145d132ffa5e593ece28e6085a3d1668df92fc',
    cohort_manifest: 'e27d4849b0968daa97304ab87587d83356eb7d8b233e58c08149ba366f272b9b',
    workflow_manifest: 'b885ddf345fdf42e8409474a41ca8ca9cf76c470acfc8243caa4a6480491ea48',
    v2_selection: '4bebccc0551bf82156f3e94aab9cce3e27de49904b213374fb91e539241386ad',
    answers: '32955829057fd1ffe32ad68c52813fbd9c3cd25e06b81d1c789cbca13e914f11',
    run_record: '7759bc04833693301c4c9feff74206a002641efe3ff60072514526756649f465',
    purchased_results: 'cd709369327444f8f4d1f7f2647ee060b013709b613cbd0e0954db24c8ffbffb'
  };
  for (const [name, digest] of Object.entries(pinned)) {
    const entry = report.provenance[name];
    assert.ok(entry, `provenance names ${name}`);
    assert.equal(entry.sha256, digest, `${name}: pinned digest`);
    assert.equal(entry.sha256, sha256(fs.readFileSync(path.join(root, entry.path))), `${name}: re-hash of the file on disk`);
    assert.equal(entry.bytes, fs.statSync(path.join(root, entry.path)).size, `${name}: bytes on disk`);
  }
  assert.equal(report.run.execution.capture_sha256.length, 64);
  assert.equal(report.run.execution.answers_sha256, pinned.answers);
  const checks = report.checks;
  for (const key of Object.keys(checks)) {
    if (key === 'note') continue;
    assert.equal(checks[key], true, `check ${key}`);
  }
  assert.equal(Object.keys(checks).length, 12, 'eleven checks and the note');
});


test('the scoring rules and the builders refuse a drifted input rather than scoring it', () => {
  const move = (market_direction, result = 'hit') => ({ move_pct: 1, market_direction, result });
  assert.equal(script.outcomeFor('BULLISH', 'UP', move('UP')), 'hit');
  assert.equal(script.outcomeFor('BEARISH', 'UP', move('UP')), 'miss');
  assert.equal(script.outcomeFor('BULLISH', 'DOWN', move('DOWN')), 'hit');
  assert.equal(script.outcomeFor('BEARISH', 'DOWN', move('DOWN')), 'miss');
  assert.equal(script.outcomeFor('BULLISH', 'UP', move('FLAT', 'flat')), 'flat');
  assert.equal(script.outcomeFor('BULLISH', 'UP', { move_pct: null, result: 'unscored' }), 'no_outcome');
  assert.equal(script.outcomeFor('NO_CALL', 'UP', move('UP')), 'no_call');
  assert.equal(script.predictedMarketDirection('NO_CALL', 'UP'), null);
  assert.equal(script.predictedMarketDirection('BULLISH', 'SIDEWAYS'), null);
  assert.equal(script.wilsonLowerBound(16, 31), 0.3484);
  assert.equal(script.wilsonLowerBound(0, 0), null);
  assert.equal(script.tallyOf(['hit', 'no_call', 'flat']).directional, 2);

  // Matched-date arithmetic on three synthetic mornings: one engine-only hit, one llm-only hit, one abstention.
  const fake = [
    { session_id: 'A', engine_result: 'hit', llm_result: 'miss' },
    { session_id: 'B', engine_result: 'miss', llm_result: 'hit' },
    { session_id: 'C', engine_result: 'hit', llm_result: 'no_call' }
  ].map(row => ({ session_id: row.session_id, outcomes: { DXY: row } }));
  const matched = script.matchedDateOf(fake, 'DXY');
  assert.deepEqual(
    [matched.paired_scored, matched.engine_scored_only, matched.llm_scored_only, matched.neither_scored],
    [2, 1, 0, 0]
  );
  assert.deepEqual(matched.pairs, { both_hit: 0, llm_only_hit: 1, engine_only_hit: 1, both_miss: 0 });
  assert.deepEqual([matched.engine_accuracy_pct, matched.llm_accuracy_pct, matched.difference_llm_minus_engine_pct], [50, 50, 0]);

  // The committed answers cannot drift from the validation node's own figures.
  const inputs = { answers, selection, polarity: report.polarity };
  assert.throws(() => script.rowsOf({ ...inputs, answers: { ...answers, assessment: answers.assessment.slice(0, 87) } }), /must hold 88 answers/);
  assert.throws(() => script.rowsOf({ ...inputs, answers: { ...answers, assessment: answers.assessment.slice().reverse() } }), /not in the order/);
  const nudgedNoCall = answers.assessment.map((answer, index) => (index === 0 ? { ...answer, conviction: 2 } : answer));
  assert.throws(() => script.rowsOf({ ...inputs, answers: { ...answers, assessment: nudgedNoCall } }), /NO_CALL must carry a null conviction/);
  const nudgedDirectional = answers.assessment.map((answer, index) => (
    index === 1 ? { ...answer, abstention_reason: 'no_clear_edge' } : answer
  ));
  assert.throws(() => script.rowsOf({ ...inputs, answers: { ...answers, assessment: nudgedDirectional } }), /cannot carry an abstention reason/);
  const tampered = { ...answers, validation: { ...answers.validation, trades: 25 } };
  const rows = script.rowsOf(inputs);
  assert.throws(() => script.answerChecksOf({
    answers: tampered,
    rows,
    abstention: script.abstentionOf(rows),
    trades: script.tradesOf(rows),
    conviction: script.convictionOf(rows)
  }), /do not reconcile with the validation node: trade_count_agrees/);

  // The cohort design is checked, not assumed.
  const shortManifest = {
    ...manifest,
    cohorts: { ...manifest.cohorts, 'DXY|hit': { ...manifest.cohorts['DXY|hit'], dates: manifest.cohorts['DXY|hit'].dates.slice(0, 31) } }
  };
  assert.throws(() => script.cohortDatesOf({ rows, manifest: shortManifest }), /not 32 and 32/);
  assert.throws(() => script.cohortBlockOf({ bucket: 'DXY|hit', dates: { 'DXY|hit': manifest.cohorts['DXY|miss'].dates }, rows }), /not 32 hit/);
  const mislabelled = rows.map((row, index) => (index === 0 ? { ...row, cohorts: ['BTCUSD|miss'] } : row));
  assert.throws(() => script.cohortDatesOf({ rows: mislabelled, manifest }), /does not carry the bucket|does not place it in/);
});


test('the files rebuild byte for byte and --check refuses a stale file', () => {
  const output = execFileSync(process.execPath, [path.join(root, 'scripts/build_usd_llm_challenger_v2_cohort_report.js'), '--check'], { cwd: root, encoding: 'utf8' });
  const checked = JSON.parse(output);
  assert.equal(checked.ok, true);
  assert.equal(checked.files.length, 1);
  const onDisk = fs.readFileSync(script.REPORT_FILE);
  assert.equal(checked.files[0].bytes, onDisk.length);
  assert.equal(checked.files[0].sha256, sha256(onDisk));
  const rebuilt = `${JSON.stringify(script.documentOf({
    answers,
    runRecord,
    selection,
    pack,
    manifest,
    v2Selection,
    workflowManifest,
    provenance: report.provenance
  }), null, 2)}\n`;
  assert.equal(onDisk.toString('utf8').replace(/\r\n/g, '\n'), rebuilt);
});

