'use strict';

// The 88-date cohort expansion is trustworthy only if the cohort frame is the Data Gatherer's own verified manifest,
// if the blinded payload is the one sealed dataset version 12 gives over the session calendar the engine reads, if the
// reuse test really refuses the four lookback fields the purchased payload anchored on the sample order, if no
// candidate reading is claimed eligible without an age inside the frozen bound, and if --check rebuilds every file
// byte for byte. Nothing here calls a model, reads a private tape or writes anything.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const cohort = require('../lib/layer1_backtesting/usd_llm_challenger_v2_cohort');
const prepare = require('../scripts/prepare_usd_llm_challenger_v2_cohort');
const builder = require('../scripts/build_usd_llm_challenger_v2_cohort_workflow');
const execution = require('../lib/layer1_backtesting/usd_25f_intended_execution');
const dataset = require('../lib/layer1_backtesting/usd_25f_versioned_dataset');
const v1 = require('../lib/layer1_backtesting/usd_llm_challenger_v1');
const tapeFields = require('../lib/layer1_backtesting/usd_25f_tape_fields');
const engine = require('../backtester/lib/usd_layer1_backtester/engine_v1');

const root = path.resolve(__dirname, '..');
const inputs = path.join(root, 'data', 'usd-layer1-inputs');
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

const manifest = readJson(path.join(inputs, 'usd-l1-cohort-manifest-v1.json'));
const selection = readJson(prepare.SELECTION_FILE);
const pack = readJson(prepare.PACK_FILE);
const eligibility = readJson(prepare.ELIGIBILITY_FILE);
const workflow = readJson(builder.WORKFLOW_FILE);
const workflowManifest = readJson(builder.MANIFEST_FILE);
const purchasedPack = readJson(path.join(inputs, 'usd-llm-challenger-v2-snapshots.json'));

test('the cohort frame is the Data Gatherer manifest, pinned and verified', () => {
  const buffer = fs.readFileSync(path.join(inputs, 'usd-l1-cohort-manifest-v1.json'));
  assert.equal(buffer.length, cohort.COHORT.manifest.bytes);
  assert.equal(sha256(buffer), cohort.COHORT.manifest.sha256);
  assert.equal(manifest.union_dates.length, 88);
  const byExposure = {};
  for (const row of manifest.union_dates) byExposure[row.exposure] = (byExposure[row.exposure] || 0) + 1;
  assert.deepEqual(byExposure, { V2: 64, V1: 16, NEW: 8 });
  assert.equal(Object.keys(manifest.cohorts).length, 10);
  for (const bucket of Object.keys(manifest.cohorts)) assert.equal(manifest.cohorts[bucket].dates.length, 32, bucket);
  assert.equal(manifest.checks.filter((check) => !check.ok).length, 0);
});

test('the selection record names the 88 mornings and the exposure of every one of them', () => {
  assert.equal(selection.schema, prepare.SCHEMA);
  assert.equal(selection.research_only, true);
  assert.equal(selection.request.mornings, 88);
  assert.equal(selection.answer_key.rows.length, 88);
  assert.deepEqual(selection.cohort_manifest.by_class, { V2: 64, V1: 16, NEW: 8 });
  assert.equal(selection.cohort_manifest.checks.failed, 0);
  assert.equal(selection.exposure.v1_dates.length, 16);
  assert.equal(selection.exposure.new_dates.length, 8);
  const dates = selection.answer_key.rows.map((row) => row.date).sort();
  assert.equal(new Set(dates).size, 88);
  assert.deepEqual(dates, manifest.union_dates.map((row) => row.date).sort());
  for (const row of selection.answer_key.rows) {
    assert.equal(row.cohorts.length >= 1, true, `${row.date} belongs to a cohort`);
    for (const benchmark of ['DXY', 'EURUSD', 'XAUUSD', 'NAS100', 'BTCUSD']) {
      assert.ok(row[benchmark], `${row.date} carries its ${benchmark} outcome`);
    }
  }
});

test('every balanced cohort of the frame is served by the 88 mornings, 32 a side', () => {
  const counts = {};
  for (const row of selection.answer_key.rows) {
    for (const bucket of row.cohorts) counts[bucket] = (counts[bucket] || 0) + 1;
  }
  assert.equal(Object.keys(counts).length, 10);
  for (const bucket of Object.keys(counts)) assert.equal(counts[bucket], 32, bucket);
});

test('no purchased answer is reused: the four lookback fields differ on every morning they could', () => {
  assert.equal(selection.reuse.purchased_mornings, 64);
  assert.equal(selection.reuse.identical, 0);
  assert.equal(selection.reuse.mornings_reused, 0);
  assert.equal(selection.reuse.changed, 64);
  assert.deepEqual(selection.reuse.differing_field_counts, {
    vix_d5_chg: 64,
    fx_eurusd_momentum_5s_pct: 64,
    fx_eurusd_momentum_1s_pct: 51,
    fx_usdjpy_momentum_1s_pct: 51
  });
  for (const row of selection.reuse.rows) {
    assert.equal(row.identical, false, row.date);
    for (const field of row.differing_fields) {
      assert.equal(prepare.LOOKBACK_FIELDS.includes(field), true, `${row.date} ${field} is a lookback field`);
    }
    assert.notEqual(row.rebuilt_session_sha256, row.purchased_session_sha256);
  }
});

test('the purchased payload carried the sample-order lookback; the rebuild carries the session-calendar one', () => {
  const loaded = dataset.loadSealedDataset({ version: 12, root });
  assert.equal(loaded.ok, true);
  const fieldsOf = execution.fieldsOf(loaded, execution.sessionsOf(loaded));
  const v2Selection = readJson(path.join(inputs, 'usd-llm-challenger-v2-selection.json'));
  const carried = new Map(purchasedPack.sessions.map((session) => [session.session_id, session]));
  let differingOnCalendar = 0;
  for (const row of v2Selection.rows) {
    const purchasedValue = carried.get(row.session_id).observations.vix_d5_chg;
    const row$ = fieldsOf.fields.get(row.date);
    const calendarValue = row$ ? row$.vix_d5_chg : undefined;
    const expected = calendarValue === undefined || calendarValue === null ? null : v1.present(calendarValue);
    const same = (purchasedValue === null && expected === null) || (purchasedValue !== null && expected !== null && Math.abs(purchasedValue - expected) < 1e-9);
    if (!same) differingOnCalendar += 1;
  }
  assert.equal(differingOnCalendar, 64, 'the purchased vix_d5_chg is not the five-session change on any of the 64 mornings');
  const dateOf = new Map(selection.answer_key.rows.map((row) => [row.session_id, row.date]));
  let checked = 0;
  for (const session of pack.sessions) {
    const date = dateOf.get(session.session_id);
    const row$ = fieldsOf.fields.get(date);
    const calendarValue = row$ ? row$.vix_d5_chg : undefined;
    const expected = calendarValue === undefined || calendarValue === null ? null : v1.present(calendarValue);
    const got = session.observations.vix_d5_chg;
    const same = (got === null && expected === null) || (got !== null && expected !== null && Math.abs(got - expected) < 1e-9);
    assert.equal(same, true, `${session.session_id} ${date} vix_d5_chg`);
    checked += 1;
  }
  assert.equal(checked, 88);
});

test('every lagged observation in the payload comes from the complete chronological series, not from neighbouring mornings', () => {
  const record = selection.lookback_verification;
  assert.equal(record.anchor_sessions, 521);
  assert.equal(record.mornings_checked, 88);
  assert.equal(record.readings_checked, 352);
  assert.equal(record.matched, 352);
  assert.equal(record.mismatches, 0);
  assert.equal(record.sample_order_would_differ_on, 352);
  for (const field of prepare.LOOKBACK_FIELDS) {
    assert.equal(record.per_field[field].matched, 88, field);
    assert.equal(record.per_field[field].outside_sealed_calendar_lookback, 0, field);
  }

  // Recomputed here, without the audit function: the VIX change and the EUR/USD five-session change read straight
  // off the raw sealed records at the position the definition names in the sealed session calendar.
  const loaded = dataset.loadSealedDataset({ version: 12, root });
  assert.equal(loaded.ok, true);
  const sessions = execution.sessionsOf(loaded);
  assert.equal(sessions.length, 521);
  const position = new Map(sessions.map((date, index) => [date, index]));
  const vix = new Map(loaded.byInput.vix.records.map((row) => [row.session_date, row.value]));
  const bars = tapeFields.barsOf(loaded.byInput.eurusd_h1_tape);
  const eurusdClose = (date) => {
    const bar = tapeFields.closeAtOrBefore(bars, Date.parse(engine.cutoffFor(date).session.cutoff_at_utc));
    return bar ? bar.close : null;
  };
  const dateOf = new Map(selection.answer_key.rows.map((row) => [row.session_id, row.date]));
  let vixChecked = 0;
  let momentumChecked = 0;
  for (const session of pack.sessions) {
    const date = dateOf.get(session.session_id);
    const index = position.get(date);
    assert.equal(Number.isInteger(index), true, `${date} is a sealed session`);
    const vixExpected = v1.present(vix.get(date) - vix.get(sessions[index - 5]));
    assert.equal(Math.abs(session.observations.vix_d5_chg - vixExpected) < 1e-9, true, `${date} vix_d5_chg`);
    vixChecked += 1;
    const from = eurusdClose(sessions[index - 5]);
    const to = eurusdClose(date);
    const momentumExpected = from === null || to === null ? null : tapeFields.round((to / from - 1) * 100, 4);
    const gotMomentum = session.observations.fx_eurusd_momentum_5s_pct;
    const same = (momentumExpected === null && gotMomentum === null)
      || (momentumExpected !== null && gotMomentum !== null && Math.abs(gotMomentum - v1.present(momentumExpected)) < 1e-9);
    assert.equal(same, true, `${date} fx_eurusd_momentum_5s_pct`);
    momentumChecked += 1;
  }
  assert.equal(vixChecked, 88);
  assert.equal(momentumChecked, 88);

  // The audit has teeth: a pack whose five-session change is replaced by another morning's reading fails.
  const audit = cohort.lookbackAnchorsOf({
    loaded,
    sessions,
    picks: pack.sessions.map((session) => ({ session_id: session.session_id, date: dateOf.get(session.session_id) })),
    pack,
    cutoffFor: engine.cutoffFor
  });
  assert.equal(audit.mismatches, 0);
  assert.equal(audit.matched, 352);
  const tampered = JSON.parse(JSON.stringify(pack));
  tampered.sessions[10].observations.vix_d5_chg += 0.01;
  const failed = cohort.lookbackAnchorsOf({
    loaded,
    sessions,
    picks: pack.sessions.map((session) => ({ session_id: session.session_id, date: dateOf.get(session.session_id) })),
    pack: tampered,
    cutoffFor: engine.cutoffFor
  });
  assert.equal(failed.mismatches, 1);
  assert.equal(failed.per_field.vix_d5_chg.mismatched[0].session_id, 'S11');
});

test('no candidate reading is eligible: every one is stale against the frozen age bound', () => {
  assert.equal(eligibility.schema_version, prepare.ELIGIBILITY_SCHEMA);
  assert.equal(eligibility.union_mornings, 88);
  assert.equal(eligibility.cells_absent_in_sealed_dataset, 174);
  assert.equal(eligibility.candidate_finite, 164);
  assert.equal(eligibility.eligible, 0);
  assert.equal(eligibility.not_eligible_stale, 164);
  assert.equal(eligibility.candidate_absent, 10);
  assert.deepEqual(Object.keys(eligibility.ages_of_candidate_readings).sort(), ['age_5', 'age_6', 'age_7']);
  const fields = Object.keys(eligibility.by_field).sort();
  assert.deepEqual(fields, [
    'broad_dollar_d1_pct', 'broad_dollar_d5_pct', 'fx_eurusd_momentum_1s_pct', 'fx_usdjpy_momentum_1s_pct',
    'nasdaq100_d5_pct', 'nasdaq100_price', 'usdchf_d1_pct', 'usdjpy_d1_pct'
  ]);
  for (const field of ['broad_dollar_d1_pct', 'broad_dollar_d5_pct', 'usdchf_d1_pct', 'usdjpy_d1_pct']) {
    assert.equal(eligibility.by_field[field].absent_cells, 41, field);
    assert.equal(eligibility.by_field[field].candidate_finite, 41, field);
    assert.equal(eligibility.by_field[field].eligible, 0, field);
    assert.equal(eligibility.by_field[field].stale, 41, field);
    assert.equal(eligibility.by_field[field].candidate_absent, 0, field);
    assert.equal(eligibility.by_field[field].max_age_business_days, 4, field);
  }
  // The other four absent fields the candidate cannot fill at all: it flags them missing itself.
  for (const [field, absent] of [['fx_eurusd_momentum_1s_pct', 1], ['fx_usdjpy_momentum_1s_pct', 1], ['nasdaq100_d5_pct', 6], ['nasdaq100_price', 2]]) {
    assert.equal(eligibility.by_field[field].absent_cells, absent, field);
    assert.equal(eligibility.by_field[field].candidate_finite, 0, field);
    assert.equal(eligibility.by_field[field].candidate_absent, absent, field);
  }
  for (const cell of eligibility.cells) assert.equal(cell.eligible, false, `${cell.date} ${cell.field}`);
  assert.equal(selection.candidate.eligible, 0);
  assert.equal(/no reading the phase 20 candidate pack offers/.test(selection.candidate.finding), true);
});

test('the blinded pack carries 88 mornings of the 24 fields and leaks nothing', () => {
  assert.equal(pack.schema, 'usd-l1-llm-challenger-v2-blinded-pack');
  assert.equal(pack.experiment.sample, 'cohort-expansion');
  assert.equal(pack.sessions.length, 88);
  assert.equal(pack.field_order.length, 24);
  assert.equal(pack.sessions[0].session_id, 'S01');
  assert.equal(pack.sessions[87].session_id, 'S88');
  assert.equal(cohort.assertBlindedSessions(pack.sessions, pack.field_order, 88), true);
  assert.equal(selection.payload.coverage.cells, 2112);
  assert.equal(selection.payload.coverage.supplied, 1938);
  assert.equal(selection.payload.coverage.absent, 174);
  assert.equal(selection.payload.coverage.mornings_complete, 43);
  assert.equal(selection.payload.coverage.mornings_with_a_gap, 45);
  for (const field of pack.field_order) {
    const present = pack.sessions.filter((session) => session.observations[field] !== null).length;
    assert.equal(pack.supplied_in_sample[field], present, field);
  }
  const tampered = JSON.parse(JSON.stringify(pack.sessions));
  tampered[0].observations.date = '2026-01-02';
  assert.throws(() => cohort.assertBlindedSessions(tampered, pack.field_order, 88), /observations must list|forbidden key/);
  assert.throws(() => cohort.assertBlindedSessions(pack.sessions.slice(0, 87), pack.field_order, 88), /must hold 88 sessions/);
});

test('the workflow is inactive, manual, one paid node, and carries no answer key', () => {
  assert.equal(workflow.active, false);
  assert.equal(workflow.settings.timezone, 'Europe/London');
  const triggers = workflow.nodes.filter((node) => /trigger/i.test(node.type));
  assert.equal(triggers.length, 1);
  assert.equal(triggers[0].type, 'n8n-nodes-base.manualTrigger');
  const modelNodes = workflow.nodes.filter((node) => node.type === '@n8n/n8n-nodes-langchain.openAi');
  assert.equal(modelNodes.length, 1);
  assert.equal(modelNodes[0].parameters.modelId.value, 'gpt-6.3-astra');
  assert.equal(modelNodes[0].parameters.options.reasoning.reasoningOptions.effort, 'high');
  assert.equal(modelNodes[0].retryOnFail, false);
  const names = workflow.nodes.map((node) => node.name);
  for (const name of ['Load blinded sample', 'Prepare blinded prompt', 'Validate assessment', 'Hand back the answers']) {
    assert.equal(names.includes(name), true, name);
  }
  const text = JSON.stringify(workflow);
  assert.equal(/ANSWER_KEY/.test(text), false, 'the workflow embeds no answer key');
  for (const forbidden of ['engine_hit', 'engine_miss', 'balanced_primary', 'Compare against the engine']) {
    assert.equal(text.includes(forbidden), false, `the workflow carries no ${forbidden}`);
  }
  assert.equal(workflowManifest.workflow.active, false);
  assert.equal(workflowManifest.workflow.deployment_status, 'REGISTERED_INACTIVE');
  assert.equal(workflowManifest.paid_calls.requested, false);
  assert.equal(workflowManifest.paid_calls.approved, false);
  assert.equal(workflowManifest.sample.sessions, 88);
  assert.equal(workflowManifest.sample.reuse.mornings_reused, 0);
  assert.equal(workflowManifest.sample.cohort_frame_sha256, cohort.COHORT.manifest.sha256);
});

test('the one request is costed from the one measured request and names its count', () => {
  const cost = workflowManifest.cost;
  assert.equal(cost.requests, 1);
  assert.equal(cost.mornings, 88);
  assert.ok(cost.prompt_chars > 251908, 'the prompt is longer than the V2 prompt of 64 mornings');
  assert.ok(cost.input_tokens_estimated > 74137);
  assert.ok(cost.output_tokens_estimated > 7960);
  assert.ok(cost.estimate_usd.at_plain_input_rate < cost.estimate_usd.with_cache_write_rate);
  assert.ok(cost.estimate_usd.with_cache_write_rate < 2, 'the one request is budgeted below two dollars');
  assert.equal(/1\.059764/.test(cost.basis), true);
  const prompts = builder.promptsOf(pack);
  assert.equal(prompts.prompt_stats.sessions, 88);
  assert.equal(prompts.prompt_stats.supplied_cells, 1938);
  assert.equal(prompts.prompt_stats.absent_cells, 174);
  assert.equal(/eighty-eight anonymised weekday mornings labelled S01 to S88/.test(prompts.system_prompt), true);
  assert.equal(/S01 to S88/.test(prompts.user_prompt), true);
  assert.equal(/sixty-four/.test(prompts.system_prompt), false);
  assert.equal(prompts.user_prompt.includes(pack.research_adjudication.text), false, 'the JSON prompt escapes the newlines');
  const payload = JSON.parse(prompts.user_prompt);
  assert.equal(payload.research_adjudication.text, pack.research_adjudication.text, 'the adjudication travels whole');
  assert.equal(payload.research_adjudication.identity.sha256, pack.research_adjudication.identity.sha256);
  assert.equal(payload.sessions.length, 88);
  assert.equal(workflowManifest.prompts.system_sha256, sha256(prompts.system_prompt));
  assert.equal(workflowManifest.prompts.user_prompt_sha256, sha256(prompts.user_prompt));
});

test('--check rebuilds the design record, the pack and the workflow byte for byte', () => {
  const prepareOut = execFileSync(process.execPath, [path.join(root, 'scripts', 'prepare_usd_llm_challenger_v2_cohort.js'), '--check'], { cwd: root, encoding: 'utf8' });
  assert.equal(JSON.parse(prepareOut).ok, true);
  const buildOut = execFileSync(process.execPath, [path.join(root, 'scripts', 'build_usd_llm_challenger_v2_cohort_workflow.js'), '--check'], { cwd: root, encoding: 'utf8' });
  assert.equal(JSON.parse(buildOut).ok, true);
});

test('the workflow is registered inactive under the owner-approved id, on the one manual trigger', () => {
  assert.equal(workflowManifest.workflow.workflow_id, 'd4bZMtPctf0q2dh2');
  assert.equal(workflowManifest.workflow.deployment_status, 'REGISTERED_INACTIVE');
  assert.equal(workflowManifest.workflow.active, false);
  assert.equal(workflow.nodes.filter((node) => /trigger/i.test(node.type)).length, 1);
  assert.equal(workflowManifest.notes.some((line) => /lookback universe/.test(line)), true);
  assert.equal(workflowManifest.sample.pack_sha256, selection.request.pack_sha256);
});
