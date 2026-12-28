'use strict';

// The page-ready results file, the Data Gatherer export and the next-evaluation specification are trustworthy
// only if every figure is the committed cohort report's own, if the published 64-morning arm is recorded and
// untouched, if the export's engine side is the sealed executable record's own fields, if the specification
// names all 25 rulebook factors and nothing is run, and if each builder rebuilds byte for byte and refuses a
// drifted input. Nothing here calls a model, reads a private tape or writes anything.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const resultsScript = require('../scripts/build_usd_llm_challenger_v2_cohort_results_v1');
const exportScript = require('../scripts/export_usd_llm_challenger_v2_cohort_assessments');
const specScript = require('../scripts/build_usd_llm_challenger_v3_all25_spec');
const l2l = require('../lib/layer1_backtesting/usd_llm_challenger_v2_l2l');

const root = path.resolve(__dirname, '..');
const readText = file => fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
const readJson = file => JSON.parse(readText(file));
const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');

const report = readJson(resultsScript.REPORT_FILE);
const resultsText = readText(resultsScript.OUT_FILE);
const results = JSON.parse(resultsText);
const exported = readJson(exportScript.OUT_FILE);
const specText = readText(specScript.OUT_FILE);
const spec = JSON.parse(specText);
const rulebook = readJson(specScript.RULEBOOK_FILE);
const selection = readJson(exportScript.SELECTION_FILE);
const purchasedText = readText(resultsScript.PURCHASED_RESULTS_FILE);
const purchased = JSON.parse(purchasedText);
const runRecord = readJson(resultsScript.RUN_RECORD_FILE);

const reportRow = id => report.rows.find(row => row.session_id === id);
const selectionRow = id => selection.answer_key.rows.find(row => row.session_id === id);

test('the three artefacts sit at their contracted paths with their schemas and statuses', () => {
  assert.equal(path.basename(resultsScript.OUT_FILE), 'usd-llm-challenger-v2-cohort-results-v1.json');
  assert.equal(path.basename(exportScript.OUT_FILE), 'usd-llm-challenger-v2-cohort-assessment-export.json');
  assert.equal(path.basename(specScript.OUT_FILE), 'usd-llm-challenger-v3-all25-evaluation-spec-v1.json');
  assert.equal(results.schema_version, 'usd-llm-challenger-v2-cohort-results-v1');
  assert.equal(results.status, 'published');
  assert.equal(results.research_only, true);
  assert.equal(exported.schema_version, 'usd-l1-llm-challenger-v2-cohort-assessment-export-v1');
  assert.equal(exported.research_only, true);
  assert.equal(spec.schema_version, 'usd-l1-llm-challenger-v3-all25-evaluation-spec-v1');
  assert.equal(spec.status, 'PREPARED_NOT_RUN');
  assert.equal(spec.executed, false);
  assert.equal(spec.research_only, true);
  assert.equal(report.schema_version, 'usd-l1-llm-challenger-v2-cohort-report');
  assert.equal(results.report.schema_version, report.schema_version);
  assert.equal(results.provenance.report.sha256, sha256(readText(resultsScript.REPORT_FILE)));
});

test('the page-ready file carries one engine block, execution 8310 and the union figures of the report', () => {
  assert.equal(results.engines.length, 1);
  const engine = results.engines[0];
  assert.equal(engine.id, 'astra_v2_cohort_expansion');
  assert.equal(engine.arm, 'cohort_expansion_88');
  assert.equal(engine.model, 'gpt-6.3-astra');
  assert.equal(engine.execution.execution_id, 8310);
  assert.equal(engine.execution.n8n_workflow_id, 'd4bZMtPctf0q2dh2');
  assert.equal(engine.execution.capture_sha256, report.run.execution.capture_sha256);
  assert.equal(engine.execution.status, 'success');
  assert.equal(engine.cost.total_usd, 1.298594);
  assert.equal(engine.cost.requests, 1);
  assert.equal(results.l2l, null);
  for (const field of resultsScript.METRIC_FIELDS) {
    assert.equal(engine.dxy[field], report.directional.union.llm.DXY[field], `DXY ${field}`);
  }
  assert.equal(engine.dxy.accuracy_pct, 42.19);
  assert.equal(engine.dxy.scored, 64);
  assert.equal(engine.dxy.no_call, 19);
  assert.deepEqual(engine.other_benchmarks.map(market => market.market), resultsScript.OTHER_MARKETS);
  for (const market of engine.other_benchmarks) {
    for (const field of resultsScript.METRIC_FIELDS) {
      assert.equal(market[field], report.directional.union.llm[market.market][field], `${market.market} ${field}`);
    }
  }
  assert.deepEqual(engine.other_benchmarks.map(market => market.accuracy_pct), [45.83, 58.93, 35.59, 42.59]);
  assert.deepEqual(results.headline.map(entry => entry.market), resultsScript.MARKETS);
  assert.equal(results.headline[0].llm.accuracy_pct, 42.19);
  assert.equal(results.headline[0].engine.accuracy_pct, 43.75);
  assert.equal(results.headline[0].difference_llm_minus_engine_pct, -1.56);
  assert.equal(results.sample.mornings, 88);
  assert.equal(results.sessions.length, 88);
  assert.equal(results.page_ready.supersedes, null);
  assert.deepEqual(results.page_ready.merges_with, []);
});

test('the challenger answers on the 88 mornings are the validation node\u2019s own counts', () => {
  const answers = results.engines[0].answers;
  assert.deepEqual(answers, { BULLISH: 35, BEARISH: 34, NO_CALL: 19, trade_yes: 26 });
  assert.equal(answers.BULLISH, report.run.validation.direction_counts.BULLISH);
  assert.equal(answers.BEARISH, report.run.validation.direction_counts.BEARISH);
  assert.equal(answers.NO_CALL, report.run.validation.direction_counts.NO_CALL);
  assert.equal(answers.trade_yes, report.run.validation.trades);
  assert.equal(answers.BULLISH + answers.BEARISH + answers.NO_CALL, 88);
  const fromRows = results.sessions.filter(session => session.challenger.trade === true).length;
  assert.equal(fromRows, 26);
});

test('the ten balanced 32/32 cohorts are all present with the own-market comparison and matched dates', () => {
  assert.equal(results.cohorts.length, 10);
  assert.deepEqual(results.cohorts.map(cohort => cohort.bucket), resultsScript.BUCKETS);
  for (const cohort of results.cohorts) {
    const source = report.directional.cohorts[cohort.bucket];
    assert.equal(cohort.sessions, 32);
    assert.equal(cohort.market, cohort.bucket.split('|')[0]);
    assert.equal(cohort.side, cohort.bucket.split('|')[1]);
    assert.equal(cohort.own_market.engine.sessions, 32);
    assert.equal(cohort.own_market.engine.scored, 32);
    if (cohort.side === 'hit') {
      assert.equal(cohort.own_market.engine.accuracy_pct, 100, `${cohort.bucket} is the design`);
      assert.equal(cohort.own_market.engine.hit, 32);
    } else {
      assert.equal(cohort.own_market.engine.accuracy_pct, 0, `${cohort.bucket} is the design`);
      assert.equal(cohort.own_market.engine.hit, 0);
    }
    assert.equal(cohort.own_market.llm.accuracy_pct, source.own_market.llm.accuracy_pct);
    assert.equal(cohort.own_market.llm.no_call, source.own_market.llm.no_call);
    assert.equal(cohort.benchmarks.engine[cohort.market].accuracy_pct, source.benchmarks.engine[cohort.market].accuracy_pct);
    assert.equal(cohort.benchmarks.llm[cohort.market].accuracy_pct, source.benchmarks.llm[cohort.market].accuracy_pct);
    assert.equal(cohort.matched_date.paired_scored, source.matched_date.paired_scored);
    assert.equal(cohort.matched_date.engine_accuracy_pct, source.matched_date.engine_accuracy_pct);
    assert.equal(cohort.matched_date.llm_accuracy_pct, source.matched_date.llm_accuracy_pct);
    assert.equal(cohort.matched_date.paired_session_ids.length, cohort.matched_date.paired_scored);
    const pairs = cohort.matched_date.pairs;
    assert.equal(pairs.both_hit + pairs.llm_only_hit + pairs.engine_only_hit + pairs.both_miss, cohort.matched_date.paired_scored);
    assert.equal(cohort.direction_agreement, source.direction_agreement);
  }
  const dxyWin = results.cohorts.find(cohort => cohort.bucket === 'DXY|hit');
  assert.equal(dxyWin.own_market.llm.accuracy_pct, 75);
  assert.equal(dxyWin.matched_date.pairs.engine_only_hit, 6);
  const dxyMiss = results.cohorts.find(cohort => cohort.bucket === 'DXY|miss');
  assert.equal(dxyMiss.own_market.llm.accuracy_pct, 14.81);
  assert.equal(dxyMiss.matched_date.pairs.llm_only_hit, 4);
});

test('the conviction bands, trade-approved accuracy and abstentions are the report\u2019s own figures', () => {
  const conviction = results.conviction;
  assert.deepEqual(conviction.counts, { 1: 14, 2: 25, 3: 23, 4: 7, 5: 0 });
  assert.equal(conviction.null_count, 19);
  assert.equal(conviction.mean_on_directional_calls, 2.3333);
  assert.deepEqual(conviction.bands.map(band => band.band), [1, 2, 3, 4, 5]);
  assert.deepEqual(conviction.bands.map(band => band.sessions), [14, 25, 23, 7, 0]);
  for (const band of conviction.bands) {
    const source = report.conviction.by_band[String(band.band)];
    assert.equal(band.dxy.accuracy_pct, source.benchmarks.DXY.accuracy_pct, `band ${band.band} DXY`);
    assert.equal(band.dxy.scored, source.benchmarks.DXY.scored, `band ${band.band} DXY scored`);
    assert.equal(band.other_benchmarks.length, 4);
    for (const market of band.other_benchmarks) {
      assert.equal(market.accuracy_pct, source.benchmarks[market.market].accuracy_pct, `band ${band.band} ${market.market}`);
    }
  }
  const trades = results.trades;
  assert.equal(trades.challenger.trades, 26);
  assert.equal(trades.engine.trades, 14);
  assert.equal(trades.challenger.session_ids.length, 26);
  assert.equal(trades.engine.session_ids.length, 14);
  assert.equal(trades.challenger.benchmarks.DXY.hit_pct, 54.17);
  assert.equal(trades.engine.benchmarks.DXY.hit_pct, 33.33);
  for (const market of resultsScript.MARKETS) {
    assert.equal(trades.challenger.benchmarks[market].hit_pct, report.trades.challenger.benchmarks[market].hit_pct);
    assert.equal(trades.engine.benchmarks[market].hit_pct, report.trades.engine.benchmarks[market].hit_pct);
  }
  const abstention = results.abstention;
  assert.equal(abstention.no_call, 19);
  assert.equal(abstention.no_call_rate_pct, 21.59);
  assert.deepEqual(abstention.reasons, { conflicting_evidence: 16, no_clear_edge: 2, missing_inputs: 1 });
  assert.equal(abstention.covered, 69);
  assert.equal(abstention.covered_rate_pct, 78.41);
  assert.equal(abstention.engine_on_no_call_mornings.DXY.accuracy_pct, 56.25);
  assert.equal(abstention.no_call_sessions.length, 19);
  for (const entry of abstention.no_call_sessions) {
    const session = results.sessions.find(row => row.session_id === entry.session_id);
    assert.equal(session.challenger.direction, 'NO_CALL');
    assert.equal(session.challenger.conviction, null);
    assert.equal(session.challenger.abstention_reason, entry.abstention_reason);
    assert.equal(session.engine.direction, entry.engine_direction);
  }
});

test('the 88 session-level assessments carry both arms, all five market outcomes and the payload completeness', () => {
  const sessions = results.sessions;
  assert.equal(sessions.length, 88);
  assert.equal(new Set(sessions.map(session => session.session_id)).size, 88);
  assert.equal(new Set(sessions.map(session => session.date)).size, 88);
  for (const session of sessions) {
    const source = reportRow(session.session_id);
    assert.equal(session.date, source.date);
    assert.equal(session.engine.direction, source.engine.direction);
    assert.equal(session.engine.band, source.engine.band);
    assert.equal(session.engine.trade, source.engine.trade);
    assert.equal(session.challenger.direction, source.llm.direction);
    assert.equal(session.challenger.conviction, source.llm.conviction);
    assert.equal(session.challenger.trade, source.llm.trade);
    assert.equal(session.challenger.abstention_reason, source.llm.abstention_reason);
    assert.deepEqual(session.challenger.key_factors, source.llm.key_factors);
    assert.equal(session.challenger.counter_narrative, source.llm.counter_narrative);
    assert.equal(session.challenger.rationale, source.llm.rationale);
    assert.deepEqual(Object.keys(session.markets), resultsScript.MARKETS);
    for (const market of resultsScript.MARKETS) {
      assert.equal(session.markets[market].move_pct, source.outcomes[market].move_pct);
      assert.equal(session.markets[market].engine_result, source.outcomes[market].engine_result);
      assert.equal(session.markets[market].llm_result, source.outcomes[market].llm_result);
    }
    assert.equal(session.completeness.supplied + session.completeness.absent, 24);
    if (session.ladder_eligible) assert.equal(session.challenger.direction !== undefined, true);
  }
  const dxyCut = { hit: 0, miss: 0, flat: 0, no_outcome: 0, no_call: 0 };
  for (const session of sessions) dxyCut[session.markets.DXY.llm_result] += 1;
  assert.equal(dxyCut.hit, results.engines[0].dxy.hit);
  assert.equal(dxyCut.miss, results.engines[0].dxy.miss);
  assert.equal(dxyCut.flat, results.engines[0].dxy.flat);
  assert.equal(dxyCut.no_outcome, results.engines[0].dxy.no_outcome);
  assert.equal(dxyCut.no_call, results.engines[0].dxy.no_call);
  const completeness = results.completeness;
  assert.equal(completeness.sessions, 88);
  assert.equal(completeness.cells, 2112);
  assert.equal(completeness.supplied_cells, 1938);
  assert.equal(completeness.absent_cells, 174);
  assert.equal(completeness.complete_mornings, 43);
  assert.equal(completeness.gapped_mornings, 45);
  assert.equal(
    results.sessions.filter(session => session.completeness.absent === 0).length,
    completeness.complete_mornings
  );
  assert.deepEqual(
    results.sample.ladder_eligible_mornings.map(entry => entry.session_id).sort(),
    ['S20', 'S29', 'S31', 'S51', 'S84']
  );
});

test('the published 64-morning arm is recorded at its own bytes and digest and left untouched', () => {
  const published = results.published_arms.purchased_64;
  assert.equal(published.path, 'data/usd-layer1-inputs/usd-llm-challenger-v2-results-v1.json');
  assert.equal(published.bytes, Buffer.byteLength(purchasedText, 'utf8'));
  assert.equal(published.sha256, sha256(purchasedText));
  assert.equal(published.schema_version, 'usd-llm-challenger-v2-results-v1');
  assert.equal(published.status, 'published');
  assert.equal(purchased.schema_version, 'usd-llm-challenger-v2-results-v1');
  assert.equal(purchased.status, 'published');
  assert.equal(results.provenance.purchased_results.sha256, sha256(purchasedText));
  assert.equal(results.provenance.purchased_results.bytes, Buffer.byteLength(purchasedText, 'utf8'));
  assert.equal(results.sample.mornings, 88);
  assert.equal('balanced_primary' in results.sample, false);
  assert.equal(results.engines.length, 1);
  assert.deepEqual(Object.keys(results.published_arms), ['purchased_64']);
});

test('the Data Gatherer export is engine-compatible and carries one row per morning', () => {
  assert.equal(exported.per_session.length, 88);
  assert.equal(new Set(exported.per_session.map(row => row.session_id)).size, 88);
  const engineFields = ['outcome', 'direction', 'band', 'net_score', 'failed_checks', 'usable_signals',
    'usable_families', 'gate', 'gate_value', 'calendar_staged', 'trade'];
  for (const row of exported.per_session) {
    const key = selectionRow(row.session_id);
    const source = reportRow(row.session_id);
    assert.equal(row.date, key.date);
    assert.equal(row.date, source.date);
    assert.deepEqual(row.cohorts, key.cohorts);
    assert.equal(row.ladder_eligible, key.ladder_eligible);
    for (const field of engineFields) {
      assert.deepEqual(row[field], key.engine[field], `${row.session_id} engine ${field}`);
    }
    assert.equal(row.usable_signals, key.engine.usable_signals);
    assert.equal(row.challenger.direction, source.llm.direction);
    assert.equal(row.challenger.band, source.llm.conviction);
    assert.equal(row.challenger.trade, source.llm.trade);
    assert.equal(row.challenger.abstention_reason, source.llm.abstention_reason);
    assert.deepEqual(row.challenger.key_factors, source.llm.key_factors);
    for (const market of exportScript.MARKETS) {
      assert.equal(row.outcomes[market].move_pct, source.outcomes[market].move_pct);
      assert.equal(row.outcomes[market].llm_result, source.outcomes[market].llm_result);
      assert.equal(row.outcomes[market].engine_result, source.outcomes[market].engine_result);
    }
  }
  assert.equal(exported.summary.sessions, 88);
  assert.deepEqual(exported.summary.challenger_directions, { BULLISH: 35, BEARISH: 34, NO_CALL: 19 });
  assert.equal(exported.summary.challenger_trades, 26);
  assert.equal(exported.summary.engine_trades, 14);
  assert.deepEqual(exported.summary.challenger_abstention_reasons,
    { conflicting_evidence: 16, no_clear_edge: 2, missing_inputs: 1 });
  assert.equal(exported.model.execution_id, 8310);
  assert.equal(exported.model.model_id, 'gpt-6.3-astra');
  assert.equal(exported.source.report.sha256, sha256(readText(exportScript.REPORT_FILE)));
  assert.equal(exported.source.selection.sha256, sha256(readText(exportScript.SELECTION_FILE)));
});

test('the export l2l block defers to the expanded implementation and names the 5-morning overlap', () => {
  const block = exported.l2l;
  assert.equal(block.status, 'DEFERRED_TO_EXPANDED_IMPLEMENTATION');
  assert.equal(block.simplified_ladder_run_here, false);
  assert.deepEqual(block.legacy_rules_not_run, l2l.RULES);
  assert.deepEqual(block.side_of_direction, l2l.SIDE_OF_DIRECTION);
  assert.equal(block.side_rule, l2l.SIDE_RULE);
  assert.equal(block.arming, l2l.ARMING);
  assert.deepEqual(block.gates, { primary: 'directional', secondary: 'trade' });
  assert.deepEqual(block.lanes_traded, ['EURUSD', 'XAUUSD', 'NAS100', 'BTCUSD']);
  assert.equal(block.primary_benchmark, 'DXY');
  assert.equal(block.archived_ladder_sessions, 41);
  assert.deepEqual(block.ladder_eligible_sessions, selection.l2l.ladder_eligible_sessions);
  assert.equal(block.overlap_count, 5);
  assert.deepEqual(block.overlap_sessions.map(entry => entry.session_id).sort(), ['S20', 'S29', 'S31', 'S51', 'S84']);
  assert.deepEqual(block.overlap_sessions.map(entry => entry.date).sort(),
    ['2026-10-05', '2026-11-02', '2026-11-06', '2026-11-12', '2026-11-19']);
  for (const entry of block.overlap_sessions) {
    const row = exported.per_session.find(session => session.session_id === entry.session_id);
    assert.equal(entry.engine.direction, row.direction);
    assert.equal(entry.engine.trade, row.trade);
    assert.equal(entry.challenger.direction, row.challenger.direction);
    assert.equal(entry.challenger.band, row.challenger.band);
    assert.equal(entry.challenger.trade, row.challenger.trade);
    assert.equal(row.ladder_eligible, true);
  }
  assert.equal(exported.per_session.filter(row => row.ladder_eligible).length, 5);
});

test('the next evaluation specification names all 25 rulebook factors and requires one view of each', () => {
  assert.equal(rulebook.rows.length, 25);
  assert.equal(spec.factor_count, 25);
  assert.equal(spec.factor_requirements.length, 25);
  assert.deepEqual(
    spec.factor_requirements.map(requirement => requirement.factor_id),
    rulebook.rows.map(row => row.id)
  );
  for (const requirement of spec.factor_requirements) {
    const source = rulebook.rows.find(row => row.id === requirement.factor_id);
    assert.equal(requirement.role, source.role);
    assert.deepEqual(requirement.inputs, source.inputs);
    assert.deepEqual(requirement.stances, specScript.STANCES_BY_ROLE[source.role]);
    assert.equal(requirement.required, true);
    assert.equal(requirement.applies_when, source.applies_when);
    assert.equal(requirement.usability.expires, source.usability.expires);
  }
  assert.equal(spec.factor_roles.direction, 11);
  assert.equal(spec.factor_roles.counted_elsewhere, 6);
  assert.equal(spec.factor_roles.excluded, 2);
  assert.equal(spec.factor_roles.event_missing, 2);
  assert.equal(spec.factor_roles.inactive, 1);
  assert.equal(spec.factor_roles.calendar_window, 2);
  assert.equal(spec.factor_roles.gate, 1);
  assert.deepEqual(spec.answer_contract.per_morning_fields,
    ['session_id', 'direction', 'conviction', 'trade', 'factor_views']);
  assert.ok(/25 rulebook factor ids/.test(spec.answer_contract.factor_views));
  assert.ok(Array.isArray(spec.answer_contract.validation) && spec.answer_contract.validation.length >= 4);
  assert.ok(spec.answer_contract.validation.some(line => /25 rulebook factor ids/.test(line)));
  assert.ok(spec.answer_contract.validation.some(line => /never repaired/.test(line)));
  assert.deepEqual(
    Object.keys(spec.answer_contract.stance_by_role).sort(),
    Object.keys(specScript.STANCES_BY_ROLE).sort()
  );
  assert.equal(spec.provenance.rulebook.sha256, sha256(readText(specScript.RULEBOOK_FILE)));
  assert.equal(spec.sample.mornings, 88);
});

test('the specification is prepared and not executed: no workflow, no request, no spend', () => {
  assert.equal(spec.status, 'PREPARED_NOT_RUN');
  assert.equal(spec.executed, false);
  assert.equal(spec.request_plan.requests, 1);
  assert.equal(spec.request_plan.retry, false);
  assert.equal(spec.request_plan.schedule, null);
  assert.equal(spec.request_plan.webhook, null);
  assert.equal(spec.request_plan.writes, null);
  assert.match(spec.request_plan.workflow, /not built and not registered/);
  assert.equal(spec.request_plan.model_id, 'gpt-6.3-astra');
  assert.equal(specText.includes('d4bZMtPctf0q2dh2'), false);
  assert.equal(specText.includes('V43a5gWNOy585o74'), false);
  assert.equal(specText.includes('"workflow_id"'), false);
  assert.ok(spec.not_authorised.some(line => /no n8n workflow/.test(line)));
  assert.ok(spec.not_authorised.some(line => /no further spend/.test(line)));
  assert.equal(spec.relation_to_previous.published_64.results.sha256, sha256(purchasedText));
  assert.equal(spec.relation_to_previous.cohort_expansion_88.results.sha256, sha256(resultsText));
  assert.equal(spec.relation_to_previous.cohort_expansion_88.export.sha256, sha256(readText(exportScript.OUT_FILE)));
});

test('the specification cost band is computed from the measured execution 8310 tokens and rates', () => {
  const recomputed = specScript.costBandOf(report, 25);
  assert.deepEqual(spec.cost, recomputed);
  assert.equal(spec.cost.measured.execution_id, 8310);
  assert.equal(spec.cost.measured.input_tokens, 88656);
  assert.equal(spec.cost.measured.output_tokens, 10301);
  assert.equal(spec.cost.measured.cost_usd, 1.298594);
  assert.equal(spec.cost.factor_views_per_morning, 25);
  assert.ok(spec.cost.output_tokens.low < spec.cost.output_tokens.high);
  assert.ok(spec.cost.total_usd.low < spec.cost.total_usd.high);
  assert.ok(spec.cost.total_usd.low > spec.cost.measured.cost_usd);
  assert.ok(spec.cost.budget_usd >= spec.cost.total_usd.high);
  assert.ok(spec.cost.budget_usd - spec.cost.total_usd.high < 0.05);
  assert.ok(spec.cost.hard_cap_usd > spec.cost.budget_usd);
  assert.equal(Math.round(spec.cost.budget_usd * 20) / 20, spec.cost.budget_usd);
});

test('all three builders rebuild byte for byte and their --check passes', () => {
  for (const script of [
    'scripts/build_usd_llm_challenger_v2_cohort_results_v1.js',
    'scripts/export_usd_llm_challenger_v2_cohort_assessments.js',
    'scripts/build_usd_llm_challenger_v3_all25_spec.js'
  ]) {
    const output = execFileSync(process.execPath, [path.join(root, script), '--check'], { cwd: root, encoding: 'utf8' });
    const parsed = JSON.parse(output);
    assert.equal(parsed.ok, true, script);
    assert.equal(parsed.files.length, 1, script);
    assert.equal(parsed.files[0].sha256, sha256(readText(path.join(root, parsed.files[0].file))), script);
  }
  const clone = value => JSON.parse(JSON.stringify(value));

  const driftedCount = clone(report);
  driftedCount.run.validation.trades = 25;
  assert.throws(() => resultsScript.documentOf({
    report: driftedCount,
    runRecord,
    purchased,
    provenance: results.provenance
  }), /trade answers/);

  const driftedExecution = clone(runRecord);
  driftedExecution.execution_id = '8308';
  assert.throws(() => resultsScript.documentOf({
    report,
    runRecord: driftedExecution,
    purchased,
    provenance: results.provenance
  }), /not 8310/);

  const driftedCohort = clone(report);
  driftedCohort.directional.cohorts['DXY|hit'].sessions = 31;
  assert.throws(() => resultsScript.documentOf({
    report: driftedCohort,
    runRecord,
    purchased,
    provenance: results.provenance
  }), /not 32/);

  const driftedRows = clone(report);
  driftedRows.rows = driftedRows.rows.slice(0, 87);
  assert.throws(() => exportScript.documentOf({
    report: driftedRows,
    selection,
    provenance: exported.source
  }), /88-morning/);

  const driftedEngine = clone(report);
  driftedEngine.rows[0].engine.net_score = 0;
  assert.throws(() => exportScript.documentOf({
    report: driftedEngine,
    selection,
    provenance: exported.source
  }), /net_score differs/);

  const driftedRulebook = clone(rulebook);
  driftedRulebook.rows = driftedRulebook.rows.slice(0, 24);
  assert.throws(() => specScript.documentOf({
    rulebook: driftedRulebook,
    report,
    selection,
    provenance: spec.provenance
  }), /25 factor rows/);
});

