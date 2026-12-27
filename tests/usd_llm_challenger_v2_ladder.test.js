'use strict';

// The second blinded comparison for USD LLM Analysis Challenger V2 is trustworthy only if the ladder id
// space is L01 to L41 and nothing else, if the blinding order is the digest order rebuilt from the seed
// alone, if the exposure map names every morning an earlier request already carried, if the blinded pack
// refuses a leak, if the committed selection and pack are the design and not a hand edit, and if the
// Coordinator report reads the paid run and the prepared arm straight from those files. Nothing here
// calls a model, reads a private tape or writes anything.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync, spawnSync } = require('node:child_process');

const challenger = require('../lib/layer1_backtesting/usd_llm_challenger_v2');
const ladder = require('../lib/layer1_backtesting/usd_llm_challenger_v2_ladder');
const prepScript = require('../scripts/prepare_usd_llm_challenger_v2_ladder');
const reportScript = require('../scripts/build_usd_llm_challenger_v2_report');

const root = path.resolve(__dirname, '..');
const inputs = path.join(root, 'data', 'usd-layer1-inputs');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');

const selection = readJson(prepScript.SELECTION_FILE);
const pack = readJson(prepScript.PACK_FILE);
const compare = readJson(path.join(inputs, 'usd-llm-challenger-v2-run-8308-compare.json'));

test('the ladder id space is L01 to L41 and nothing else', () => {
  assert.equal(ladder.SPEC.sessions, 41);
  assert.equal(ladder.SPEC.status, 'PREPARED_NOT_EXECUTED');
  assert.equal(ladder.SPEC.seed, 'USD-LLM-ANALYSIS-CHALLENGER-V2-LADDER|h1-v12|2026-12-27');
  assert.equal(ladder.sessionId(0), 'L01');
  assert.equal(ladder.sessionId(9), 'L10');
  assert.equal(ladder.sessionId(40), 'L41');
  for (let index = 0; index < 41; index += 1) {
    assert.match(ladder.sessionId(index), ladder.SESSION_ID_PATTERN);
  }
  for (const bad of ['L00', 'L42', 'L1', 'S01', 'l01', 'L41a', 'L0']) {
    assert.equal(ladder.SESSION_ID_PATTERN.test(bad), false, bad);
  }
});

test('the blinding order is the digest order, rebuilt from the seed alone', () => {
  const dates = selection.rows.map(row => row.date).slice().sort();
  assert.equal(dates.length, 41);
  assert.equal(dates[0], '2026-10-05');
  assert.equal(dates[dates.length - 1], '2026-11-30');
  const score = { per_session: dates.map(date => ({ date, direction: 'BULLISH', band: 2, outcome: 'abstained' })) };
  const v1Rows = readJson(path.join(inputs, 'usd-llm-challenger-v1-selection.json')).rows;
  const v2Rows = readJson(path.join(inputs, 'usd-llm-challenger-v2-selection.json')).rows;
  const rebuilt = ladder.selectLadderSample({
    score,
    ladderEligible: dates,
    v1Dates: v1Rows.map(row => row.date),
    v2Rows: v2Rows.map(row => ({ session_id: row.session_id, date: row.date }))
  });
  assert.equal(rebuilt.picks.length, 41);
  assert.deepEqual(rebuilt.picks.map(pick => pick.session_id), selection.rows.map(row => row.session_id));
  assert.deepEqual(rebuilt.picks.map(pick => pick.date), selection.rows.map(row => row.date));
  rebuilt.picks.forEach((pick, index) => {
    assert.equal(pick.blinding_digest, sha256(`${ladder.SPEC.seed}|blinding|${pick.date}`));
    assert.equal(pick.session_id, ladder.sessionId(index));
    if (index > 0) {
      assert.ok(rebuilt.picks[index - 1].blinding_digest <= pick.blinding_digest, `digest ${index} is out of order`);
    }
  });
  assert.throws(() => ladder.selectLadderSample({
    score,
    ladderEligible: dates.slice(1),
    v1Dates: v1Rows.map(row => row.date),
    v2Rows: v2Rows.map(row => ({ session_id: row.session_id, date: row.date }))
  }), /must price 41 sessions, got 40/);
});

test('the exposure map names each morning an earlier request already carried', () => {
  const exposure = selection.exposure;
  assert.deepEqual(exposure.v1_sample_dates, ['2026-11-02']);
  assert.deepEqual(exposure.v2_sample_sessions, [
    { session_id: 'S24', date: '2026-10-05' },
    { session_id: 'S49', date: '2026-11-06' }
  ]);
  assert.deepEqual(exposure.exposed_union_dates, ['2026-10-05', '2026-11-02', '2026-11-06']);
  assert.equal(exposure.exposed_count, 3);
  assert.equal(exposure.fresh_count, 38);
  const exposedDates = new Set(exposure.exposed_union_dates);
  const selectionDates = new Set(selection.rows.map(row => row.date));
  for (const date of exposedDates) assert.ok(selectionDates.has(date), `${date} is not in the ladder`);
});

test('the committed selection is the design, not a hand edit', () => {
  assert.equal(selection.schema, 'usd-l1-llm-challenger-v2-ladder-selection');
  assert.equal(selection.experiment.status, 'PREPARED_NOT_EXECUTED');
  assert.equal(selection.experiment.seed, ladder.SPEC.seed);
  assert.equal(selection.experiment.sessions, 41);
  assert.equal(selection.rows.length, 41);
  selection.rows.forEach((row, index) => {
    assert.equal(row.session_id, ladder.sessionId(index));
    assert.equal(row.blinding_digest, sha256(`${ladder.SPEC.seed}|blinding|${row.date}`));
    assert.ok(row.date >= ladder.SPEC.first_session && row.date <= ladder.SPEC.last_session, row.date);
  });
  assert.equal(new Set(selection.rows.map(row => row.date)).size, 41);
  assert.equal(selection.sample.sessions, 41);
  assert.equal(selection.sample.engine_called, 6);
  assert.equal(selection.sample.engine_trade_answers, 2);
  assert.equal(selection.engine_arm.engine_called_dates.length, 6);
  assert.deepEqual(selection.engine_arm.engine_trade_dates, ['2026-11-12', '2026-11-19']);
  assert.equal(selection.rows.filter(row => row.engine.trade).length, 2);
  assert.equal(selection.rows.filter(row => row.engine_called).length, 6);
  assert.equal(selection.rows.filter(row => row.exposed_v1 || row.exposed_v2_session_id).length, 3);
  // The simulated engine arm on the ladder, the same rules the challenger will face.
  assert.equal(selection.engine_arm.status, 'SIMULATED');
  const directional5 = selection.engine_arm.gates.directional.rules.documented_reclaim_5r.pooled;
  const directional3 = selection.engine_arm.gates.directional.rules.documented_reclaim_3r.pooled;
  const trade5 = selection.engine_arm.gates.trade.rules.documented_reclaim_5r.pooled;
  const trade3 = selection.engine_arm.gates.trade.rules.documented_reclaim_3r.pooled;
  assert.deepEqual([directional5.orders, directional5.r_net_total], [20, 11.9118]);
  assert.deepEqual([directional3.orders, directional3.r_net_total], [21, 4]);
  assert.deepEqual([trade5.orders, trade5.r_net_total], [5, 8.0713]);
  assert.deepEqual([trade3.orders, trade3.r_net_total], [6, 6]);
  // The Phase 22 control over the same 41 mornings, direction both.
  assert.deepEqual([selection.control.primary.documented_reclaim_5r.orders, selection.control.primary.documented_reclaim_5r.r_net_total], [129, -20.043]);
  assert.deepEqual([selection.control.primary.documented_reclaim_3r.orders, selection.control.primary.documented_reclaim_3r.r_net_total], [139, 3.1498]);
  assert.equal(selection.challenger_arm.status, 'NOT_RUN');
});

test('the committed pack blinds every ladder morning and leaks no calendar date', () => {
  assert.equal(pack.schema, 'usd-l1-llm-challenger-v2-ladder-blinded-pack');
  assert.equal(pack.sessions.length, 41);
  assert.equal(pack.field_order.length, 24);
  assert.equal(pack.experiment.seed, ladder.SPEC.seed);
  assert.equal(pack.research_adjudication.identity.sha256, challenger.ADJUDICATION.sha256);
  assert.equal(pack.research_adjudication.identity.repo_path, challenger.ADJUDICATION.repo_path);
  assert.equal(sha256(pack.research_adjudication.text), challenger.ADJUDICATION.sha256);
  assert.equal(pack.research_adjudication.leakage_scan.calendar_dates, 0);
  assert.equal(pack.research_adjudication.leakage_scan.forbidden_key_hits.length, 0);
  assert.equal(ladder.assertBlinded(pack.sessions, pack.field_order), true);
  assert.equal(challenger.CALENDAR_DATE_PATTERN.test(JSON.stringify(pack.sessions)), false);
  assert.deepEqual(pack.sessions.map(session => session.session_id), selection.rows.map(row => row.session_id));
});

test('assertBlinded refuses a leaking or malformed ladder pack', () => {
  const order = pack.field_order;
  const sessions = JSON.parse(JSON.stringify(pack.sessions));
  const mutated = change => {
    const copy = JSON.parse(JSON.stringify(sessions));
    change(copy);
    return copy;
  };
  assert.equal(ladder.assertBlinded(sessions, order), true);
  assert.throws(() => ladder.assertBlinded(mutated(list => list.pop()), order), /must hold 41 sessions, got 40/);
  assert.throws(() => ladder.assertBlinded(mutated(list => { list[3].session_id = 'L99'; }), order), /ladder session 3 must be L04/);
  assert.throws(() => ladder.assertBlinded(mutated(list => { [list[0], list[1]] = [list[1], list[0]]; }), order), /ladder session 0 must be L01/);
  assert.throws(() => ladder.assertBlinded(mutated(list => { list[5]['date'] = '2026-10-05'; }), order), /carries keys .*date/);
  assert.throws(() => ladder.assertBlinded(mutated(list => { list[5][challenger.FORBIDDEN_BLIND_KEYS[0]] = 1; }), order), /carries keys/);
  assert.throws(() => ladder.assertBlinded(mutated(list => { delete list[7].observations[order[0]]; }), order), /observations must list the 24 dictionary fields in order/);
  assert.throws(() => ladder.assertBlinded(mutated(list => {
    const supplied = order.find(field => list[7].observations[field] !== null);
    list[7].observations[supplied] = null;
  }), order), /is null but carries age/);
  assert.throws(() => ladder.assertBlinded(mutated(list => {
    const dated = order.find(field => list[9].observations[field] !== null);
    list[9].observation_age_business_days[dated] = 99;
  }), order), /carries age 99/);
  assert.throws(() => ladder.assertBlinded(mutated(list => { list[11].release_calendar_staged = 'yes'; }), order), /release_calendar_staged must be a boolean/);
  assert.throws(() => ladder.assertBlinded(mutated(list => { list[13].fed_bias_at_cutoff.shift = 'UP'; }), order), /fed_bias shift is outside the vocabulary/);
  assert.throws(() => ladder.assertBlinded(mutated(list => { list[13].fed_bias_at_cutoff.bias = 'HAWKISH'; }), order), /fed_bias bias is outside the vocabulary/);
  assert.throws(() => ladder.assertBlinded(mutated(list => { list[13].fed_bias_at_cutoff.available = false; }), order), /fed_bias_at_cutoff must be available/);
});

test('the report builder prices the one paid request line by line', () => {
  const cost = reportScript.costOf(compare.model.tokens);
  assert.equal(cost.requests, 1);
  assert.equal(cost.currency, 'USD');
  assert.equal(cost.total_usd, 1.059764);
  assert.equal(cost.total_usd_text, 'about $1.06');
  assert.deepEqual(cost.lines.map(line => [line.item, line.tokens, line.rate_per_million, line.cost_usd]), [
    ['30-minute cache write', 74134, 10, 0.74134],
    ['cached input read', 0, 0.4, 0],
    ['remaining input', 3, 8, 0.000024],
    ['output, reasoning tokens included', 7960, 40, 0.3184]
  ]);
  const tokens = compare.model.tokens;
  assert.equal(cost.lines[0].tokens + cost.lines[2].tokens, tokens.input_tokens);
  assert.equal(cost.lines[3].tokens, tokens.output_tokens);
  const summed = cost.lines.reduce((total, line) => total + line.cost_usd, 0);
  assert.equal(Number(summed.toFixed(6)), cost.total_usd);
});

test('the error lists are the row-by-row DXY comparison on all sixty-four mornings', () => {
  const directional = reportScript.directionalOf(compare);
  const extended = directional.headline.extended;
  const balanced = directional.headline.balanced_primary;
  assert.deepEqual([extended.engine.hit, extended.engine.miss, extended.engine.accuracy_pct], [27, 37, 42.19]);
  assert.deepEqual([extended.llm.no_call, extended.llm.scored, extended.llm.hit, extended.llm.miss, extended.llm.accuracy_pct], [17, 47, 16, 31, 34.04]);
  assert.equal(extended.difference_llm_minus_engine_pct, -8.15);
  assert.deepEqual([balanced.engine.hit, balanced.engine.miss, balanced.engine.accuracy_pct], [27, 27, 50]);
  assert.deepEqual([balanced.llm.no_call, balanced.llm.scored, balanced.llm.accuracy_pct], [15, 39, 35.9]);
  assert.equal(balanced.difference_llm_minus_engine_pct, -14.1);
  const counts = directional.errors.counts;
  assert.deepEqual(counts, {
    corrected: 4,
    corrected_balanced: 2,
    new_errors: 3,
    new_errors_balanced: 3,
    net_corrected_minus_new: 1,
    engine_hit_abstained: 12,
    engine_miss_abstained: 5,
    both_hit: 12,
    both_miss: 28
  });
  assert.equal(counts.corrected + counts.new_errors + counts.both_hit + counts.both_miss + counts.engine_hit_abstained + counts.engine_miss_abstained, 64);
  assert.deepEqual(directional.errors.corrected.map(row => row.session_id), ['S14', 'S39', 'S45', 'S52']);
  assert.deepEqual(directional.errors.new_errors.map(row => row.session_id), ['S02', 'S11', 'S41']);
});

test('the trade answers read as the calls they are on both arms', () => {
  const trades = reportScript.tradesOf(compare);
  assert.deepEqual([trades.engine.trades, trades.engine.hit, trades.engine.miss, trades.engine.hit_pct], [10, 3, 7, 30]);
  assert.deepEqual([trades.challenger.trades, trades.challenger.hit, trades.challenger.miss, trades.challenger.hit_pct], [13, 7, 6, 53.85]);
  assert.deepEqual(trades.engine.sessions.map(row => row.session_id), ['S03', 'S06', 'S09', 'S29', 'S32', 'S35', 'S50', 'S53', 'S57', 'S63']);
  assert.deepEqual(trades.challenger.sessions.map(row => row.session_id), ['S01', 'S08', 'S14', 'S20', 'S21', 'S23', 'S24', 'S34', 'S40', 'S50', 'S52', 'S57', 'S63']);
});

test('the committed report carries the paid run, the L2L overlap and the arm that has not run', () => {
  const report = readJson(reportScript.REPORT_FILE);
  assert.equal(report.schema_version, reportScript.SCHEMA);
  assert.equal(report.built_on, '2026-12-27');
  assert.equal(report.status, 'DIAGNOSTIC_ONLY');
  assert.equal(report.research_only, true);
  // The one paid request, from the n8n execution capture.
  assert.equal(report.run.execution.schema_version, reportScript.RUN_RECORD_SCHEMA);
  assert.equal(report.run.execution.execution_id, '8308');
  assert.equal(report.run.execution.workflow_id, 'V43a5gWNOy585o74');
  assert.equal(report.run.execution.mode, 'manual');
  assert.equal(report.run.execution.status, 'success');
  assert.equal(report.run.execution.duration_seconds, 103.3);
  assert.equal(report.run.execution.nodes.length, 6);
  assert.equal(report.run.model.model_id, 'gpt-6.3-astra');
  assert.equal(report.run.model.reasoning_effort, 'high');
  assert.equal(report.run.cost.total_usd, 1.059764);
  assert.deepEqual([report.run.validation.sessions, report.run.validation.trades], [64, 13]);
  assert.equal(report.run.validation.repairs.length, 0);
  assert.equal(report.run.validation.direction_counts.NO_CALL, 17);
  // Sample, coverage and error lists.
  assert.deepEqual([report.sample.extended, report.sample.balanced_primary], [64, 54]);
  assert.deepEqual(report.sample.balanced_cohorts, { engine_miss: 27, engine_hit: 27 });
  assert.deepEqual([report.coverage.no_call, report.coverage.covered], [17, 47]);
  assert.deepEqual(report.coverage.reasons, { conflicting_evidence: 15, no_clear_edge: 2 });
  assert.equal(report.directional.headline.extended.engine.accuracy_pct, 42.19);
  assert.equal(report.directional.headline.extended.llm.accuracy_pct, 34.04);
  assert.equal(report.directional.headline.balanced_primary.engine.accuracy_pct, 50);
  assert.equal(report.directional.headline.balanced_primary.llm.accuracy_pct, 35.9);
  assert.deepEqual(report.directional.errors.corrected.map(row => row.session_id), ['S14', 'S39', 'S45', 'S52']);
  assert.deepEqual(report.directional.errors.new_errors.map(row => row.session_id), ['S02', 'S11', 'S41']);
  assert.deepEqual([report.trades.engine.trades, report.trades.challenger.trades], [10, 13]);
  assert.deepEqual(report.agreement.trade_cells, { both: 3, llm_only: 10, engine_only: 7, neither: 44 });
  // L2L over the two overlap mornings, identical mechanics for both arms.
  assert.equal(report.l2l.overlap.ladder_eligible, 41);
  assert.equal(report.l2l.overlap.overlap_count, 2);
  assert.deepEqual(report.l2l.overlap.overlap_dates, ['2026-10-05', '2026-11-06']);
  assert.deepEqual(report.l2l.overlap.overlap_sessions.map(row => row.session_id), ['S24', 'S49']);
  const l2lEngine = report.l2l.arms.engine_directional.rules.documented_reclaim_5r.pooled;
  const l2lChallenger = report.l2l.arms.challenger_directional.rules.documented_reclaim_5r.pooled;
  assert.deepEqual([l2lEngine.orders, l2lEngine.r_net_total], [7, -5.1725]);
  assert.deepEqual([l2lChallenger.orders, l2lChallenger.r_net_total], [4, -2.1725]);
});

test('the committed report names the ladder arm, the control and the files behind it', () => {
  const report = readJson(reportScript.REPORT_FILE);
  assert.equal(report.ladder.sample.sessions, 41);
  assert.deepEqual([report.ladder.exposure.exposed_count, report.ladder.exposure.fresh_count], [3, 38]);
  assert.equal(report.ladder.engine_arm.status, 'SIMULATED');
  assert.deepEqual(report.ladder.engine_arm.engine_trade_dates, ['2026-11-12', '2026-11-19']);
  const ladderEngine = report.ladder.engine_arm.gates.directional.rules.documented_reclaim_5r.pooled;
  assert.deepEqual([ladderEngine.orders, ladderEngine.filled, ladderEngine.r_net_total, ladderEngine.max_drawdown_r], [20, 19, 11.9118, 4.5002]);
  assert.equal(ladderEngine.equity_curve, undefined);
  assert.equal(ladderEngine.equity_points, 0);
  const ladderTrade = report.ladder.engine_arm.gates.trade.rules.documented_reclaim_5r.pooled;
  assert.deepEqual([ladderTrade.orders, ladderTrade.r_net_total], [5, 8.0713]);
  assert.deepEqual([report.ladder.control.primary.documented_reclaim_5r.orders, report.ladder.control.primary.documented_reclaim_5r.r_net_total], [129, -20.043]);
  assert.deepEqual([report.ladder.control.primary.documented_reclaim_3r.orders, report.ladder.control.primary.documented_reclaim_3r.r_net_total], [139, 3.1498]);
  assert.equal(report.ladder.challenger_arm.status, 'NOT_RUN');
  assert.match(report.ladder.challenger_arm.blocked_on, /paused by the owner on 2026-12-27/);
  assert.equal(report.ladder.challenger_arm.paused_on, '2026-12-27');
  assert.equal(report.next_step.state, 'paused_by_owner');
  assert.equal(report.next_step.paused_by, 'owner');
  assert.match(report.next_step.paused_because, /full-range retrospective L2L grid reconstruction/);
  assert.deepEqual(Object.keys(report.next_step.prepared_artefacts).sort(), ['pack', 'selection']);
  // Every provenance entry is the file as it sits on disk.
  assert.deepEqual(Object.keys(report.provenance).sort(), ['assessment_export', 'compare', 'l2l_results', 'ladder_pack', 'ladder_selection', 'run_record']);
  for (const [name, entry] of Object.entries(report.provenance)) {
    const bytes = fs.readFileSync(path.join(root, entry.path));
    assert.equal(entry.bytes, bytes.length, `${name} size drifted`);
    assert.equal(entry.sha256, sha256(bytes), `${name} digest drifted`);
  }
  assert.equal(report.next_step.prepared_artefacts.selection.sha256, report.provenance.ladder_selection.sha256);
  assert.equal(report.next_step.prepared_artefacts.pack.sha256, report.provenance.ladder_pack.sha256);
});

test('the report rebuilds byte for byte and the run record is on disk', () => {
  const output = execFileSync(process.execPath, [path.join(root, 'scripts/build_usd_llm_challenger_v2_report.js'), '--check'], { cwd: root, encoding: 'utf8' });
  const checked = JSON.parse(output);
  assert.equal(checked.ok, true);
  assert.equal(checked.files.length, 1);
  const onDisk = fs.readFileSync(reportScript.REPORT_FILE);
  assert.equal(checked.files[0].bytes, onDisk.length);
  assert.equal(checked.files[0].sha256, sha256(onDisk));
  const record = readJson(reportScript.RUN_RECORD_FILE);
  assert.equal(record.schema_version, reportScript.RUN_RECORD_SCHEMA);
  assert.equal(record.execution_id, '8308');
  assert.equal(record.capture_sha256, 'e6d1a55282c92458ebf0ed605036591846e1563c36257ffb7fd159cb6d05ec30');
  assert.equal(sha256(fs.readFileSync(reportScript.RUN_RECORD_FILE)), 'bc0419c3d27223e068ebf3bb3010c63381637ef040f37cca074febd12ab66b3d');
  assert.equal(record.nodes.length, 6);
  assert.ok(record.nodes.every(node => node.status === 'success'));
  // --check refuses to be mixed with a new run record.
  const mixed = spawnSync(process.execPath, [path.join(root, 'scripts/build_usd_llm_challenger_v2_report.js'), '--check', '--execution', 'missing.json'], { cwd: root, encoding: 'utf8' });
  assert.notEqual(mixed.status, 0);
});

