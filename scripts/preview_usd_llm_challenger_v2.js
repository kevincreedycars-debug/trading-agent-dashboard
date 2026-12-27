'use strict';

// Read-only preview of the proposed USD LLM Analysis Challenger V2. Nothing here is registered,
// sent or written: the script prints two things the owner is asked to approve before any build:
//
//   1. the factor guidance block V2 would carry, projected from the registered adjudication review
//      (`REVIEW.verdict`, `REVIEW.candidate` verbatim) and the factor rulebook's own field lists, so
//      the guidance is derived from the research record and is not hand-typed;
//   2. the seed-only draw of the proposed evaluation sample: the sealed version 12 frame minus the
//      twenty V1 mornings, ranked by sha256(seed|sample|date), blinded by sha256(seed|blinding|date).
//
// The V1 build module is required only to read the sealed frame and the twenty V1 dates; the V1
// experiment, its files and its execution are not touched.
//
//   node scripts/preview_usd_llm_challenger_v2.js [--sample 32] [--json] [--dates]

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const build = require('./build_usd_llm_challenger_v1_workflow');
const review = require('../backtester/lib/usd_layer1_backtester/adjudication_review');

const ROOT = path.resolve(__dirname, '..');
const SEED = 'USD-LLM-ANALYSIS-CHALLENGER-V2|h1-v12|2026-12-27';
const BENCHMARK = 'DXY';

function sha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function sampleSize() {
  const index = process.argv.indexOf('--sample');
  if (index === -1) return 32;
  const value = Number(process.argv[index + 1]);
  if (!Number.isInteger(value) || value < 1) throw new Error('--sample needs a whole number');
  return value;
}

/**
 * One guidance entry per factor: the field names in the pack that feed it and the adjudication's own
 * verdict and candidate. A factor with no supplied field is listed with an empty field list, so the
 * reader can see what the research names and this dataset does not carry.
 */
function guidanceOf(pack, rulebook, suppliedFields) {
  const supplied = new Set(suppliedFields);
  return rulebook.rows.map(row => {
    const fields = (row.inputs || []).filter(field => supplied.has(field));
    const judged = review.REVIEW.find(entry => entry.factor_id === row.id);
    const entry = {
      factor_id: row.id,
      label: judged ? judged.label : row.id,
      fields
    };
    // The USD/JPY one-session mirror is half of the session-momentum pair and shares its entry.
    if (row.id === 'fx.usd-session-momentum') entry.pair_mirror_fields = ['fx_usdjpy_momentum_1s_pct'];
    if (judged) {
      entry.research_disposition = judged.disposition;
      entry.research_verdict = judged.verdict;
      entry.research_candidate = judged.candidate;
    }
    return entry;
  }).filter(entry => entry.fields.length > 0 || entry.pair_mirror_fields ||
    (entry.research_disposition && review.REVIEW.find(judged => judged.factor_id === entry.factor_id).data_class === 'absent'));
}

function samplePreview(inputs, size) {
  const v1Dates = new Set(inputs.selectionRecord.rows.map(row => row.date));
  const frame = inputs.selection.frame;
  const pool = frame.filter(row => !v1Dates.has(row.date));
  const ranked = pool
    .map(row => ({ row, digest: sha256(`${SEED}|sample|${row.date}`) }))
    .sort((a, b) => a.digest.localeCompare(b.digest) || a.row.date.localeCompare(b.row.date));
  if (ranked.length < size) throw new Error(`only ${ranked.length} mornings remain in the frame, need ${size}`);
  const picked = ranked.slice(0, size).map(entry => ({
    date: entry.row.date,
    cohort: entry.row[BENCHMARK].result,
    digest: entry.digest,
    blinding: sha256(`${SEED}|blinding|${entry.row.date}`)
  })).sort((a, b) => a.blinding.localeCompare(b.blinding));
  picked.forEach((entry, index) => { entry.session_id = `S${String(index + 1).padStart(2, '0')}`; });
  const hits = picked.filter(entry => entry.cohort === 'hit').length;
  const frameHits = frame.filter(row => row[BENCHMARK].result === 'hit').length;
  return {
    seed: SEED,
    frame_sessions: frame.length,
    frame_hits: frameHits,
    frame_accuracy_pct: Number(((frameHits / frame.length) * 100).toFixed(2)),
    v1_mornings_excluded: v1Dates.size,
    pool_sessions: pool.length,
    pool_hits: pool.filter(row => row[BENCHMARK].result === 'hit').length,
    sample_sessions: picked.length,
    sample_engine_hits: hits,
    sample_engine_accuracy_pct: Number(((hits / picked.length) * 100).toFixed(2)),
    sample_digest: sha256(picked.map(entry => `${entry.session_id}:${entry.digest}`).join('|')),
    picked
  };
}

function main() {
  const inputs = build.buildInputs();
  const pack = inputs.pack;
  const rulebook = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'usd_l1_factor_rulebook_v1.json'), 'utf8'));
  const guidance = guidanceOf(pack, rulebook, pack.field_order);
  const guidanceText = JSON.stringify(guidance);
  const sample = samplePreview(inputs, sampleSize());
  const summary = {
    note: 'preview only: nothing is written, registered, sent or paid for',
    experiment_id: 'USD-LLM-ANALYSIS-CHALLENGER-V2',
    supplied_fields: pack.field_order.length,
    guidance_entries: guidance.length,
    guidance_bytes: guidanceText.length,
    guidance_sha256: sha256(guidanceText),
    guidance_factors_with_no_supplied_field: guidance.filter(entry => entry.fields.length === 0).map(entry => entry.factor_id),
    sample: process.argv.includes('--dates') ? sample : Object.assign({}, sample, { picked: undefined })
  };
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify({ summary, guidance }, null, 2));
    return;
  }
  console.log(JSON.stringify(summary, null, 2));
  console.log('\n--- guidance entries (first four, verbatim) ---');
  guidance.slice(0, 4).forEach(entry => console.log(JSON.stringify(entry)));
  if (process.argv.includes('--dates')) {
    console.log('\n--- proposed sample, blinded order, date and cohort for the approval record only ---');
    sample.picked.forEach(entry => console.log(entry.session_id, entry.date, entry.cohort, entry.blinding.slice(0, 12)));
  }
}

if (require.main === module) main();

module.exports = { SEED, guidanceOf, samplePreview };
