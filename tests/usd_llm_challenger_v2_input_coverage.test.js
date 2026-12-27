'use strict';

// The input-coverage audit is trustworthy only if every count in it is the packs' own, if the 25 factors are
// classified from the committed rulebook and requirements rather than by hand, if the conviction and key-factor
// figures are the purchased compare rows, if the builder refuses a tampered input, and if --check rebuilds the
// file byte for byte. Nothing here calls a model, reads a private tape or writes anything.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const audit = require('../scripts/audit_usd_llm_challenger_v2_inputs');

const root = path.resolve(__dirname, '..');
const inputs = path.join(root, 'data', 'usd-layer1-inputs');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');
const clone = value => JSON.parse(JSON.stringify(value));

const pack = readJson(path.join(inputs, 'usd-llm-challenger-v2-snapshots.json'));
const ladderPack = readJson(path.join(inputs, 'usd-llm-challenger-v2-ladder-pack.json'));
const selection = readJson(path.join(inputs, 'usd-llm-challenger-v2-selection.json'));
const ladderSelection = readJson(path.join(inputs, 'usd-llm-challenger-v2-ladder-selection.json'));
const requirements = readJson(path.join(inputs, 'usd-25f-implementation-requirements-v1.json'));
const rulebook = readJson(path.join(root, 'config', 'usd_l1_factor_rulebook_v1.json'));
const collection = readJson(path.join(inputs, 'usd-25f-factor-collection-table-v1.json'));
const compare = readJson(path.join(inputs, 'usd-llm-challenger-v2-run-8308-compare.json'));
const report = readJson(path.join(inputs, 'usd-llm-challenger-v2-report.json'));
const coverage = readJson(audit.OUT_FILE);

const meta = { key: 'test', label: 'test pack', note: 'test' };

test('the audit sits at its own path with its own schema and states what it is', () => {
  assert.equal(path.basename(audit.OUT_FILE), 'usd-llm-challenger-v2-input-coverage-v1.json');
  assert.equal(audit.SCHEMA, 'usd-l1-llm-challenger-v2-input-coverage-v1');
  assert.equal(coverage.schema_version, 'usd-l1-llm-challenger-v2-input-coverage-v1');
  assert.equal(coverage.built_on, '2026-12-27');
  assert.equal(coverage.research_only, true);
  assert.equal(coverage.status, 'DIAGNOSTIC_ONLY');
  assert.equal(coverage.experiment_id, pack.experiment.id);
  for (const key of [
    'provenance', 'declared_requirements', 'packs', 'factors', 'factor_classes', 'factor_class_notes',
    'conviction_and_factor_use', 'coverage_sensitivity', 'gatherer_reconciliation',
    'remaining_data_requirements', 'proposed_expanded_assessment_scope', 'limits', 'not_claimed'
  ]) {
    assert.ok(Object.prototype.hasOwnProperty.call(coverage, key), `the audit names ${key}`);
  }
  assert.ok(coverage.limits.length >= 5);
  assert.ok(coverage.not_claimed.some(line => /no paid request/i.test(line)));
});

test('the provenance re-hashes every source file the audit read', () => {
  for (const entry of Object.values(coverage.provenance)) {
    const file = path.join(root, entry.path);
    const bytes = fs.readFileSync(file);
    assert.equal(bytes.length, entry.bytes, `${entry.path} bytes`);
    assert.equal(sha256(bytes), entry.sha256, `${entry.path} sha256`);
  }
  assert.deepEqual(Object.keys(coverage.provenance), [
    'pack_v2', 'selection_v2', 'pack_ladder', 'selection_ladder', 'implementation_requirements',
    'factor_rulebook', 'factor_collection', 'compare_record', 'report', 'dataset_v12_seal_record', 'v12_phase22_results'
  ]);
});

test('the 64 purchased mornings: 29 carry all 24 fields, 35 carry a gap, 136 cells are absent', () => {
  const v2 = coverage.packs.v2_purchased;
  assert.equal(v2.sessions, 64);
  assert.deepEqual(v2.cells, { total: 1536, supplied: 1400, missing: 136, density_pct: 91.15 });
  assert.equal(v2.sessions_complete_24_of_24, 29);
  assert.equal(v2.sessions_with_a_gap, 35);
  assert.equal(v2.complete_session_ids.length, 29);
  assert.equal(v2.session_matrix.length, 64);
  assert.equal(v2.session_matrix.filter(row => row.fields_missing === 0).length, 29);
  assert.equal(v2.session_matrix.reduce((sum, row) => sum + row.fields_missing, 0), 136);
  // Every per-field count is the pack's own supplied_in_sample, turned round.
  for (const row of v2.fields) {
    assert.equal(row.supplied, pack.supplied_in_sample[row.field], `${row.field} supplied`);
    assert.equal(row.supplied + row.missing, 64, `${row.field} cells`);
    assert.equal(row.missing_sessions.length, row.missing, `${row.field} missing sessions`);
  }
  assert.deepEqual(v2.session_matrix.map(row => row.session_id), selection.rows.map(row => row.session_id));
});

test('the 41 ladder mornings of the paused proposal: 20 complete, 21 with a gap, 85 cells absent', () => {
  const ladder = coverage.packs.ladder_proposed;
  assert.equal(ladder.sessions, 41);
  assert.deepEqual(ladder.cells, { total: 984, supplied: 899, missing: 85, density_pct: 91.36 });
  assert.equal(ladder.sessions_complete_24_of_24, 20);
  assert.equal(ladder.sessions_with_a_gap, 21);
  assert.equal(ladder.session_matrix.length, 41);
  assert.equal(ladder.session_matrix.reduce((sum, row) => sum + row.fields_missing, 0), 85);
  for (const row of ladder.fields) {
    assert.equal(row.supplied, ladderPack.supplied_in_sample[row.field], `${row.field} supplied`);
    assert.equal(row.supplied + row.missing, 41, `${row.field} cells`);
  }
  assert.match(ladder.note, /NOT_RUN/);
  assert.deepEqual(ladder.session_matrix.map(row => row.session_id), ladderSelection.rows.map(row => row.session_id));
});

test('no supplied reading is stale: every age sits inside the field own declared bound', () => {
  assert.equal(coverage.remaining_data_requirements.stale_readings.v2_purchased_over_age_bound, 0);
  assert.equal(coverage.remaining_data_requirements.stale_readings.ladder_proposed_over_age_bound, 0);
  for (const key of ['v2_purchased', 'ladder_proposed']) {
    for (const row of coverage.packs[key].fields) {
      assert.equal(row.over_age_bound, 0, `${key} ${row.field}`);
      if (row.age_max_business_days !== null) {
        assert.ok(row.age_max_business_days <= row.max_age_business_days, `${key} ${row.field} age bound`);
      }
    }
  }
  const declared = new Map(coverage.declared_requirements.fields.map(row => [row.field, row]));
  assert.equal(declared.size, 24);
  for (const field of pack.field_order) {
    const need = requirements.field_vocabulary.rows.find(entry => entry.id === field);
    assert.equal(declared.get(field).max_age_business_days, need.max_age_business_days, `${field} bound`);
    assert.equal(declared.get(field).age_profile, need.age_profile, `${field} profile`);
    assert.deepEqual(declared.get(field).required_by, need.required_by, `${field} required_by`);
  }
});

test('the 25 factors are classified from the rulebook and requirements, and the classes add up', () => {
  assert.equal(coverage.factors.length, 25);
  assert.deepEqual(coverage.factor_classes.numeric_complete, [
    'live.f2-us-2y-delta', 'live.f4-real-yield-delta', 'rates.relative-front-end-delta', 'live.f6-gold-delta',
    'fx.usd-overnight-range-position', 'fx.usd-session-volatility-regime', 'data.quality-gate-for-abstention'
  ]);
  assert.deepEqual(coverage.factor_classes.numeric_partial, [
    'live.f1-vix-level', 'live.f5-dxy-delta', 'live.f10-equity-versus-usd', 'fx.usd-session-momentum', 'risk.usd-safe-haven-demand'
  ]);
  assert.deepEqual(coverage.factor_classes.consolidated_into_another_factor, [
    'risk.vix-level-and-change-at-cutoff', 'live.f3-us-de-2y-spread-delta', 'rates.us-front-end-delta',
    'rates.real-yield-delta', 'live.f9-dollar-smile', 'risk.risk-on-off-cross-asset-state'
  ]);
  assert.deepEqual(coverage.factor_classes.context_flag_only, [
    'live.f8-fed-bias', 'calendar.known-releases-between-cutoff-and-endpoint', 'calendar.days-since-and-until-high-impact-events'
  ]);
  assert.deepEqual(coverage.factor_classes.no_operational_representation, [
    'rates.term-premium-and-curve', 'rates.credit-spread-delta', 'live.f7-economic-surprise', 'macro.release-surprise-at-first-print'
  ]);
  const all = Object.values(coverage.factor_classes).flat();
  assert.equal(all.length, 25);
  assert.equal(new Set(all).size, 25);
  for (const factor of coverage.factors) {
    assert.ok(coverage.factor_class_notes[factor.classification], `${factor.factor_id} has a stated class`);
    const fc = collection.factors.find(entry => entry.chain_id === factor.factor_id);
    const rb = rulebook.rows.find(entry => entry.id === factor.factor_id);
    assert.equal(factor.requirement_state, fc.requirement.state);
    assert.equal(factor.rulebook_role, rb.role);
    assert.deepEqual(factor.required_observations, fc.required_data.observation_ids || []);
    if (rb.role === 'counted_elsewhere') assert.equal(factor.classification, 'consolidated_into_another_factor');
    if (factor.classification === 'no_operational_representation') assert.equal(factor.payload_fields.length, 0);
    if (factor.coverage) {
      for (const key of ['v2_purchased', 'ladder_proposed']) {
        const block = factor.coverage[key];
        assert.equal(block.cells_required, factor.payload_fields.length * block.sessions, `${factor.factor_id} ${key} cells`);
        assert.equal(block.cells_supplied + block.cells_missing, block.cells_required, `${factor.factor_id} ${key} sum`);
        const summed = factor.payload_fields.reduce((sum, field) => {
          const row = coverage.packs[key].fields.find(entry => entry.field === field);
          return sum + row.missing;
        }, 0);
        assert.equal(block.cells_missing, summed, `${factor.factor_id} ${key} missing cells are the field rows`);
      }
    }
  }
  // One mapping difference is named rather than hidden: the payload lists the USD/JPY momentum under F11.
  const momentum = coverage.factors.find(factor => factor.factor_id === 'fx.usd-session-momentum');
  assert.equal(momentum.field_mapping.agrees_with_rulebook, false);
  assert.deepEqual(momentum.field_mapping.listed_in_payload_only, ['fx_usdjpy_momentum_1s_pct']);
  assert.equal(coverage.factors.filter(factor => !factor.field_mapping.agrees_with_rulebook).length, 1);
});

test('what the payload carries instead of a numeric field: the staged flag and the fed-bias object', () => {
  const v2 = coverage.packs.v2_purchased.context_evidence;
  assert.equal(v2.release_calendar_staged.staged_true, 60);
  assert.equal(v2.release_calendar_staged.staged_false, 4);
  assert.deepEqual(v2.release_calendar_staged.staged_false_sessions, ['S17', 'S32', 'S45', 'S59']);
  assert.equal(v2.fed_bias_at_cutoff.available, 64);
  assert.equal(v2.fed_bias_at_cutoff.unavailable, 0);
  const shiftTotal = Object.values(v2.fed_bias_at_cutoff.shifts).reduce((a, b) => a + b, 0);
  const biasTotal = Object.values(v2.fed_bias_at_cutoff.biases).reduce((a, b) => a + b, 0);
  assert.equal(shiftTotal, 64);
  assert.equal(biasTotal, 64);
  assert.equal(v2.fed_bias_at_cutoff.age_calendar_days_max, 47);
  const ladder = coverage.packs.ladder_proposed.context_evidence;
  assert.equal(ladder.release_calendar_staged.staged_true, 41);
  assert.equal(ladder.fed_bias_at_cutoff.available, 41);
  assert.equal(ladder.fed_bias_at_cutoff.age_calendar_days_max, 41);
});

test('conviction bands continue the report across the five benchmarks, and trades sit only in band 3 and 4', () => {
  const bands = coverage.conviction_and_factor_use.conviction_bands;
  assert.deepEqual(bands.counts, report.conviction.counts);
  assert.equal(bands.null_count, 17);
  assert.equal(bands.mean_on_directional_calls, report.conviction.mean_on_directional_calls);
  const byBand = new Map(bands.bands.map(row => [row.conviction, row]));
  assert.deepEqual([...byBand.keys()], [1, 2, 3, 4, 5, null]);
  assert.deepEqual(bands.bands.map(row => row.sessions), [4, 28, 12, 3, 0, 17]);
  assert.deepEqual(bands.bands.map(row => row.trade_answers), [0, 0, 10, 3, 0, 0]);
  assert.deepEqual(
    [1, 2, 3, 4, 5].map(band => byBand.get(band).by_benchmark.DXY.accuracy_pct),
    [25, 28.57, 50, 33.33, null]
  );
  // The DXY band figures are the report's own, and every benchmark covers the same 64 mornings.
  for (const band of [1, 2, 3, 4]) {
    const row = byBand.get(band).by_benchmark.DXY;
    const reference = report.conviction.bands.find(entry => entry.conviction === band);
    assert.equal(row.hit, reference.hit);
    assert.equal(row.miss, reference.miss);
    assert.equal(row.accuracy_pct, reference.accuracy_pct);
    assert.equal(row.wilson_lower_95_pct, reference.wilson_lower_95_pct);
  }
  for (const row of bands.bands) {
    for (const market of ['DXY', 'EURUSD', 'XAUUSD', 'NAS100', 'BTCUSD']) {
      const block = row.by_benchmark[market];
      assert.equal(block.sessions, row.sessions, `${row.conviction} ${market} sessions`);
      assert.equal(block.scored + block.flat + block.no_outcome, block.directional, `${row.conviction} ${market} outcomes`);
      assert.equal(block.directional + block.no_call, row.sessions, `${row.conviction} ${market} calls`);
    }
  }
  // NO_CALL rows carry no direction, so the 17 abstentions show up as no_call on every benchmark.
  assert.equal(byBand.get(null).by_benchmark.DXY.no_call, 17);
  assert.equal(byBand.get(null).by_benchmark.XAUUSD.no_call, 17);
});

test('factor utilisation: 192 citations of 12 fields, concentrated in three, none of a field that was absent', () => {
  const use = coverage.conviction_and_factor_use.factor_utilisation;
  assert.equal(use.citations_total, 192);
  assert.equal(use.answers_without_a_citation, 0);
  assert.equal(use.cited_fields.length, 12);
  assert.equal(use.never_cited_fields.length, 12);
  assert.deepEqual(use.cited_fields.slice(0, 3).map(row => [row.field, row.cited]), [
    ['fx_usdjpy_momentum_1s_pct', 41], ['fx_eurusd_momentum_1s_pct', 39], ['us_de_2y_spread_d5_bps', 33]
  ]);
  assert.equal(use.cited_fields.reduce((sum, row) => sum + row.cited, 0), 192);
  assert.ok(use.never_cited_fields.includes('vix_level'));
  assert.ok(use.never_cited_fields.includes('fx_eurusd_volatility_ratio_60s'));
  assert.deepEqual([...use.never_cited_fields].sort(), [
    'broad_dollar_d1_pct', 'de_2y_yield', 'fx_eurusd_volatility_120h_pct', 'fx_eurusd_volatility_ratio_60s',
    'fx_overnight_range_pips', 'gold_price', 'nasdaq100_price', 'us_10y_real_yield', 'us_2y_yield',
    'usdchf_d1_pct', 'usdjpy_d1_pct', 'vix_level'
  ]);
  // Recount from the compare rows: the file is the rows and not a hand edit.
  const cited = {};
  for (const row of compare.diagnostic.rows) for (const field of row.llm.key_factors || []) cited[field] = (cited[field] || 0) + 1;
  assert.deepEqual(Object.keys(cited).sort(), use.cited_fields.map(row => row.field).sort());
  for (const row of use.cited_fields) assert.equal(row.cited, cited[row.field], `${row.field} cited`);
  // A citation of a null field would be a data-integrity finding; there is none.
  assert.equal(use.citations_of_a_field_absent_that_morning, 0);
  assert.equal(compare.diagnostic.rows.filter(row => row.llm.key_factors.length > 3).length, 0);
});

test('the coverage split is the same 64 answers: 29 complete mornings against 35 with a gap', () => {
  const s = coverage.coverage_sensitivity;
  assert.equal(s.complete_mornings, 29);
  assert.equal(s.mornings_with_a_gap, 35);
  assert.deepEqual(
    [s.complete_24_of_24.DXY.llm.hit, s.complete_24_of_24.DXY.llm.scored, s.complete_24_of_24.DXY.llm.accuracy_pct],
    [8, 22, 36.36]
  );
  assert.deepEqual(
    [s.with_a_gap.DXY.llm.hit, s.with_a_gap.DXY.llm.scored, s.with_a_gap.DXY.llm.accuracy_pct],
    [8, 25, 32]
  );
  assert.deepEqual(
    [s.complete_24_of_24.DXY.engine.hit, s.complete_24_of_24.DXY.engine.scored, s.complete_24_of_24.DXY.engine.accuracy_pct],
    [15, 29, 51.72]
  );
  assert.deepEqual(
    [s.with_a_gap.DXY.engine.hit, s.with_a_gap.DXY.engine.scored, s.with_a_gap.DXY.engine.accuracy_pct],
    [12, 35, 34.29]
  );
  // The two halves add back up to the report's extended figures.
  assert.equal(s.complete_24_of_24.DXY.llm.hit + s.with_a_gap.DXY.llm.hit, report.directional.samples.extended.llm.DXY.hit);
  assert.equal(s.complete_24_of_24.DXY.llm.miss + s.with_a_gap.DXY.llm.miss, report.directional.samples.extended.llm.DXY.miss);
  assert.equal(s.complete_24_of_24.DXY.engine.hit + s.with_a_gap.DXY.engine.hit, 27);
  assert.match(s.reading, /sensitivity check/);
});

test('the gatherer reconciliation pins the sealed dataset and says plainly the five 32/32 samples were not found', () => {
  const rec = coverage.gatherer_reconciliation;
  assert.equal(rec.dataset.seal_id, 'h1-v12');
  assert.equal(rec.dataset.version, 12);
  assert.equal(rec.dataset.set_sha256, pack.experiment.dataset.set_sha256);
  assert.equal(rec.dataset.window.sessions, 521);
  assert.equal(rec.dataset.both_packs_declare_it, true);
  assert.equal(rec.latest_gatherer_field_pack.sha256, audit.GATHERER_PACK.sha256);
  assert.equal(rec.latest_gatherer_field_pack.bytes, 484051);
  const five = rec.five_market_samples;
  assert.equal(five.found_in_this_checkout, false);
  assert.ok(five.searched.length >= 4);
  assert.match(five.needed, /no such record exists/);
  const totals = five.what_the_repositories_do_hold.sealed_v12_market_outcome_totals;
  assert.deepEqual([totals.DXY.hit, totals.DXY.miss, totals.DXY.scored], [37, 47, 84]);
  assert.deepEqual([totals.EURUSD.hit, totals.EURUSD.miss, totals.EURUSD.scored], [32, 37, 69]);
  assert.deepEqual([totals.XAUUSD.hit, totals.XAUUSD.miss], [50, 35]);
  assert.deepEqual([totals.NAS100.hit, totals.NAS100.miss], [46, 43]);
  assert.deepEqual([totals.BTCUSD.hit, totals.BTCUSD.miss], [39, 40]);
  assert.deepEqual(five.what_the_repositories_do_hold.v2_primary_sample, { mornings: 54, engine_hit: 27, engine_miss: 27 });
  assert.deepEqual(five.what_the_repositories_do_hold.v2_extended_sample, { mornings: 64, engine_hit: 27, engine_miss: 37 });
  const llm64 = five.what_the_repositories_do_hold.llm_outcomes_by_market_on_the_64;
  assert.deepEqual([llm64.DXY.hit, llm64.DXY.miss, llm64.DXY.accuracy_pct], [16, 31, 34.04]);
});

test('the proposed scope asks for approval and proposes no paid request', () => {
  const scope = coverage.proposed_expanded_assessment_scope;
  assert.match(scope.status, /^PROPOSED_FOR_APPROVAL/);
  assert.deepEqual(scope.items.map(item => item.id), ['A1', 'A2', 'A3', 'A4', 'A5', 'A6']);
  assert.ok(scope.not_proposed.some(line => /any further paid model request/.test(line)));
  assert.ok(scope.not_proposed.some(line => /programmatic engine/.test(line)));
  for (const item of scope.items) assert.ok(item.state.length > 10, `${item.id} states its state`);
});

test('the builder refuses a tampered pack, an unknown factor and a wrong gatherer pack', () => {
  const tampered = clone(pack);
  tampered.sessions[0].observations.vix_level = null;
  assert.throws(() => audit.packAudit(tampered, selection, requirements, meta), /absent_fields disagrees/);

  const nonFinite = clone(pack);
  nonFinite.sessions[0].observations.vix_level = 'seventeen';
  assert.throws(() => audit.packAudit(nonFinite, selection, requirements, meta), /not a finite number/);

  const shortRequirements = clone(requirements);
  shortRequirements.field_vocabulary.rows = shortRequirements.field_vocabulary.rows.filter(row => row.id !== 'vix_level');
  assert.throws(() => audit.packAudit(pack, selection, shortRequirements, meta), /not in the declared requirements/);

  const unknownFactor = clone(pack);
  unknownFactor.research_sections[0].factor_id = 'live.not-a-factor';
  const packs = { v2_purchased: coverage.packs.v2_purchased, ladder_proposed: coverage.packs.ladder_proposed };
  assert.throws(() => audit.factorAudit({ pack: unknownFactor, rulebook, collection, packs }), /the rulebook does not hold it/);

  assert.throws(() => audit.gathererPackReport(audit.OUT_FILE, selection, ladderSelection), /not the recorded/);
});

test('--check rebuilds the committed audit byte for byte', () => {
  const stdout = execFileSync(process.execPath, [path.join(root, 'scripts', 'audit_usd_llm_challenger_v2_inputs.js'), '--check'], {
    cwd: root,
    encoding: 'utf8'
  });
  const result = JSON.parse(stdout);
  assert.equal(result.ok, true);
  assert.equal(result.files.length, 1);
  assert.equal(result.files[0].bytes, fs.statSync(audit.OUT_FILE).size);
  assert.equal(result.files[0].sha256, sha256(fs.readFileSync(audit.OUT_FILE)));
});
