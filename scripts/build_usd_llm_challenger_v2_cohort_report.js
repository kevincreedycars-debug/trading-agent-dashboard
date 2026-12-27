'use strict';

/**
 * One machine-readable account of the 88-morning cohort expansion: the answers of the one paid
 * gpt-6.3-astra request (execution 8310) scored against the frozen 25-factor engine on the Data
 * Gatherer's ten balanced cohorts - five markets x 32 engine hits and 32 engine misses - by the
 * identical polarity rule, flat band and Wilson bound the V2 compare node used. Nothing is re-run,
 * no model is called and every figure is read from a committed artefact or computed from one.
 *
 *   node scripts/build_usd_llm_challenger_v2_cohort_report.js --execution <n8n execution capture>
 *        read one already fetched execution capture and write the two committed run files: the
 *        `Hand back the answers` item verbatim and the small run record (id, workflow, mode,
 *        status, timestamps, per-node time, response id, usage, capture digest). No network call.
 *   node scripts/build_usd_llm_challenger_v2_cohort_report.js
 *        write the report from the committed files only.
 *   node scripts/build_usd_llm_challenger_v2_cohort_report.js --check
 *        rebuild everything in memory and confirm the committed files are identical.
 *
 * Output (all committed, all rebuilt by --check):
 *   - data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-run-8310-answers.json
 *   - data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-run-8310-record.json
 *   - data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-report.json
 *
 * Research only. A diagnostic comparison, not an edge, an approval, a position or an order.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const INPUTS = path.join(ROOT, 'data', 'usd-layer1-inputs');
const SELECTION_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-cohort-selection.json');
const PACK_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-cohort-pack.json');
const COHORT_MANIFEST_FILE = path.join(INPUTS, 'usd-l1-cohort-manifest-v1.json');
const WORKFLOW_MANIFEST_FILE = path.join(ROOT, 'automation', 'n8n', 'usd-llm-analysis-challenger-v2-cohort.manifest.json');
const V2_SELECTION_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-selection.json');
const PURCHASED_RESULTS_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-results-v1.json');
const ANSWERS_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-cohort-run-8310-answers.json');
const RUN_RECORD_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-cohort-run-8310-record.json');
const REPORT_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-cohort-report.json');
const SCHEMA = 'usd-l1-llm-challenger-v2-cohort-report';
const RUN_RECORD_SCHEMA = 'usd-l1-llm-challenger-v2-cohort-run-record';
const BUILT_ON = '2026-12-27';

/** Published OpenAI rates per 1M tokens, read on 2026-12-27 for gpt-6.3-astra, as the V2 record used. */
const RATES = {
  currency: 'USD',
  read_on: '2026-12-27',
  basis: 'published OpenAI rates for gpt-6.3-astra, read on 2026-12-27 and recorded in the V1 build record; one request, one price list, no estimate substituted',
  per_million: { input: 8, cached_input: 0.4, cache_write_30m: 10, output: 40 }
};

const PRIMARY = 'DXY';
const MARKETS = ['DXY', 'EURUSD', 'XAUUSD', 'NAS100', 'BTCUSD'];
const ABSTENTION_REASONS = ['conflicting_evidence', 'no_clear_edge', 'missing_inputs'];

function text(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function readText(file) {
  return fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
}

function readJson(file) {
  return JSON.parse(readText(file));
}

function argValue(flag) {
  const index = process.argv.indexOf(flag);
  if (index === -1) return null;
  const value = process.argv[index + 1];
  if (!value || value.startsWith('--')) throw new Error(`${flag} needs a value`);
  return value;
}

function relative(file) {
  return path.relative(ROOT, file).replace(/\\/g, '/');
}

function round(value, places) {
  if (value === null || value === undefined || Number.isNaN(value)) return null;
  const factor = 10 ** places;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function pct(value, places = 2) {
  return value === null || value === undefined ? null : round(value * 100, places);
}

/** The exact bytes and digest of each source file, so the Coordinator can pin the report to them. */
function provenanceOf(files) {
  const out = {};
  for (const [name, file] of Object.entries(files)) {
    if (!file || !fs.existsSync(file)) continue;
    const bytes = fs.readFileSync(file);
    out[name] = { path: relative(file), bytes: bytes.length, sha256: sha256(bytes) };
  }
  return out;
}

/** What the single paid request cost, line by line, from the usage block the provider returned. */
function costOf(tokens) {
  const cached = tokens.cached_input_tokens || 0;
  const cacheWrite = tokens.cache_write_tokens || 0;
  const input = tokens.input_tokens || 0;
  const plainInput = Math.max(0, input - cacheWrite - cached);
  const output = tokens.output_tokens || 0;
  const lines = [
    { item: '30-minute cache write', tokens: cacheWrite, rate: RATES.per_million.cache_write_30m },
    { item: 'cached input read', tokens: cached, rate: RATES.per_million.cached_input },
    { item: 'remaining input', tokens: plainInput, rate: RATES.per_million.input },
    { item: 'output, reasoning tokens included', tokens: output, rate: RATES.per_million.output }
  ].map(line => ({
    item: line.item,
    tokens: line.tokens,
    rate_per_million: line.rate,
    cost_usd: round((line.tokens * line.rate) / 1e6, 6)
  }));
  const total = lines.reduce((sum, line) => sum + line.cost_usd, 0);
  return {
    currency: RATES.currency,
    rates_read_on: RATES.read_on,
    basis: RATES.basis,
    requests: 1,
    lines,
    total_usd: round(total, 6),
    total_usd_text: `about $${round(total, 2).toFixed(2)}`
  };
}

/** One node's last run out of an n8n execution capture. */
function nodeOutput(capture, nodeName) {
  const runData = (((capture || {}).data || {}).resultData || {}).runData || {};
  const runs = runData[nodeName];
  if (!Array.isArray(runs) || runs.length === 0) throw new Error(`the capture carries no run of the node "${nodeName}"`);
  const main = runs[runs.length - 1].data && runs[runs.length - 1].data.main;
  if (!Array.isArray(main) || !Array.isArray(main[0]) || !main[0][0]) throw new Error(`the node "${nodeName}" returned no item`);
  return main[0][0].json;
}

/** The execution identity and the provider's own response identity, from an already fetched capture. */
function runRecordOf(capture, captureSha, answersSha) {
  const runData = (((capture || {}).data || {}).resultData || {}).runData || {};
  const nodes = Object.entries(runData).map(([node, runs]) => {
    const run = Array.isArray(runs) && runs.length ? runs[runs.length - 1] : {};
    return {
      node,
      status: run.executionStatus || null,
      execution_time_ms: typeof run.executionTime === 'number' ? run.executionTime : null
    };
  });
  const reply = nodeOutput(capture, 'Message a model');
  const answers = nodeOutput(capture, 'Hand back the answers');
  const startedMs = capture.startedAt ? Date.parse(capture.startedAt) : null;
  const stoppedMs = capture.stoppedAt ? Date.parse(capture.stoppedAt) : null;
  return {
    schema_version: RUN_RECORD_SCHEMA,
    built_on: BUILT_ON,
    research_only: true,
    builder: 'scripts/build_usd_llm_challenger_v2_cohort_report.js --execution <capture>',
    execution_id: String(capture.id),
    workflow_id: capture.workflowId || null,
    workflow_version_id: capture.workflowVersionId || null,
    mode: capture.mode || null,
    status: capture.status || null,
    started_at: capture.startedAt || null,
    stopped_at: capture.stoppedAt || null,
    duration_seconds: startedMs && stoppedMs ? round((stoppedMs - startedMs) / 1000, 1) : null,
    nodes,
    response: {
      id: reply.id || null,
      model: reply.model || null,
      status: reply.status || null,
      created_at: typeof reply.created_at === 'number' ? new Date(reply.created_at * 1000).toISOString() : null,
      completed_at: typeof reply.completed_at === 'number' ? new Date(reply.completed_at * 1000).toISOString() : null,
      incomplete_details: reply.incomplete_details === undefined ? null : reply.incomplete_details,
      usage: reply.usage || null
    },
    sessions_answered: Array.isArray(answers.session_ids) ? answers.session_ids.length : null,
    capture_sha256: captureSha,
    answers_sha256: answersSha
  };
}


/** The lower 95% Wilson bound, the identical arithmetic the V2 compare node uses. */
function wilsonLowerBound(hits, scored, z = 1.96) {
  if (!scored) return null;
  const p = hits / scored;
  const denominator = 1 + (z * z) / scored;
  const centre = p + (z * z) / (2 * scored);
  const spread = z * Math.sqrt((p * (1 - p)) / scored + (z * z) / (4 * scored * scored));
  return round(Math.max(0, (centre - spread) / denominator), 4);
}

/** The market direction a dollar view predicts under the benchmark's own documented polarity. */
function predictedMarketDirection(direction, usdBullishPredicts) {
  if (direction !== 'BULLISH' && direction !== 'BEARISH') return null;
  if (usdBullishPredicts !== 'UP' && usdBullishPredicts !== 'DOWN') return null;
  if (direction === 'BULLISH') return usdBullishPredicts;
  return usdBullishPredicts === 'UP' ? 'DOWN' : 'UP';
}

/**
 * The one scoring rule, for the engine's direction and the challenger's direction alike: a call is
 * scored only where the benchmark has a move, a flat move is flat, and otherwise the call hits when
 * the market moved the way the benchmark's documented polarity says a bullish dollar view predicts.
 */
function outcomeFor(direction, usdBullishPredicts, outcome) {
  if (!direction || direction === 'NO_CALL') return 'no_call';
  if (!outcome || outcome.result === 'unscored' || outcome.move_pct === null || outcome.move_pct === undefined) {
    return 'no_outcome';
  }
  if (outcome.result === 'flat' || outcome.market_direction === 'FLAT') return 'flat';
  const predicted = predictedMarketDirection(direction, usdBullishPredicts);
  if (predicted === null) return 'no_outcome';
  return outcome.market_direction === predicted ? 'hit' : 'miss';
}

/** Hits over scored mornings; a NO_CALL leaves the denominator and is counted on its own line. */
function tallyOf(results) {
  const tally = {
    sessions: results.length, directional: 0, no_call: 0, hit: 0, miss: 0, flat: 0, no_outcome: 0, scored: 0,
    accuracy: null, accuracy_pct: null, wilson_lower_95: null, wilson_lower_95_pct: null
  };
  for (const result of results) {
    if (result === 'no_call') { tally.no_call += 1; continue; }
    tally.directional += 1;
    if (result === 'hit') { tally.hit += 1; tally.scored += 1; }
    else if (result === 'miss') { tally.miss += 1; tally.scored += 1; }
    else if (result === 'flat') tally.flat += 1;
    else tally.no_outcome += 1;
  }
  if (tally.scored > 0) {
    tally.accuracy = round(tally.hit / tally.scored, 4);
    tally.accuracy_pct = pct(tally.accuracy);
    tally.wilson_lower_95 = wilsonLowerBound(tally.hit, tally.scored);
    tally.wilson_lower_95_pct = pct(tally.wilson_lower_95);
  }
  return tally;
}

/** Per benchmark, the engine's tally beside the challenger's on one set of mornings. */
function sampleView(sampleRows) {
  const engine = {};
  const llm = {};
  for (const market of MARKETS) {
    engine[market] = tallyOf(sampleRows.map(row => row.outcomes[market].engine_result));
    llm[market] = tallyOf(sampleRows.map(row => row.outcomes[market].llm_result));
  }
  return { sessions: sampleRows.length, engine, llm };
}

function briefOf(tally) {
  return {
    sessions: tally.sessions,
    directional: tally.directional,
    no_call: tally.no_call,
    hit: tally.hit,
    miss: tally.miss,
    flat: tally.flat,
    no_outcome: tally.no_outcome,
    scored: tally.scored,
    accuracy_pct: tally.accuracy_pct,
    wilson_lower_95_pct: tally.wilson_lower_95_pct
  };
}


/**
 * The 88 scored rows: the sealed engine answer and the challenger's answer on the same morning,
 * under the same polarity rule, with the engine side checked against the stored outcome of every
 * market of every row before any tally is written. The answer key is the cohort selection record's
 * own `answer_key.rows`, so no key is read from any other file.
 */
function rowsOf({ answers, selection, polarity }) {
  const keyRows = selection.answer_key.rows;
  if (!Array.isArray(keyRows) || keyRows.length !== 88) {
    throw new Error(`the cohort answer key must hold the 88 mornings, got ${(keyRows || []).length}`);
  }
  const assessment = answers.assessment;
  if (!Array.isArray(assessment) || assessment.length !== keyRows.length) {
    throw new Error(`the assessment must hold ${keyRows.length} answers, got ${assessment && assessment.length}`);
  }
  const ids = assessment.map(answer => answer.session_id).join(',');
  if (ids !== keyRows.map(row => row.session_id).join(',')) {
    throw new Error('the answers are not in the order the prompt asked for');
  }
  const answerById = new Map(assessment.map(answer => [answer.session_id, answer]));
  return keyRows.map(keyRow => {
    const answer = answerById.get(keyRow.session_id);
    if (!answer) throw new Error('the assessment carries no answer for ' + keyRow.session_id);
    if (!['BULLISH', 'BEARISH', 'NO_CALL'].includes(answer.direction)) {
      throw new Error(keyRow.session_id + ': unexpected challenger direction ' + answer.direction);
    }
    if (typeof answer.trade !== 'boolean') throw new Error(keyRow.session_id + ': trade must be true or false');
    if (answer.direction === 'NO_CALL') {
      if (answer.conviction !== null) throw new Error(keyRow.session_id + ': a NO_CALL must carry a null conviction');
      if (!ABSTENTION_REASONS.includes(answer.abstention_reason)) {
        throw new Error(keyRow.session_id + ': a NO_CALL must name one of the three abstention reasons, got ' + answer.abstention_reason);
      }
    } else {
      if (![1, 2, 3, 4, 5].includes(answer.conviction)) {
        throw new Error(keyRow.session_id + ': a directional call must carry a conviction of 1 to 5');
      }
      if (answer.abstention_reason !== null) throw new Error(keyRow.session_id + ': a directional call cannot carry an abstention reason');
    }
    const engine = keyRow.engine;
    const outcomes = {};
    for (const market of MARKETS) {
      const outcome = keyRow[market] || {};
      const sealed = outcome.result === undefined ? null : outcome.result;
      const engineResult = outcomeFor(engine.direction, polarity[market], outcome);
      const sealedAsResult = sealed === 'unscored' ? 'no_outcome' : sealed;
      if (engineResult !== sealedAsResult) {
        throw new Error(
          keyRow.session_id + ' ' + market + ': engine direction ' + engine.direction + ' scores ' + engineResult +
          ' under the polarity rule but the stored outcome says ' + sealed
        );
      }
      outcomes[market] = {
        move_pct: outcome.move_pct === undefined ? null : outcome.move_pct,
        market_direction: outcome.market_direction === undefined ? null : outcome.market_direction,
        sealed_result: sealed,
        engine_predicts: predictedMarketDirection(engine.direction, polarity[market]),
        llm_predicts: predictedMarketDirection(answer.direction, polarity[market]),
        engine_result: engineResult,
        llm_result: outcomeFor(answer.direction, polarity[market], outcome)
      };
    }
    const convictionDifference = answer.conviction === null || engine.band === null ? null : answer.conviction - engine.band;
    return {
      session_id: keyRow.session_id,
      date: keyRow.date,
      exposure: keyRow.exposure,
      split: keyRow.split,
      cohorts: keyRow.cohorts,
      ladder_eligible: keyRow.ladder_eligible === true,
      engine: {
        direction: engine.direction,
        band: engine.band,
        trade: engine.trade,
        outcome: engine.outcome,
        net_score: engine.net_score,
        failed_checks: engine.failed_checks,
        gate: engine.gate,
        gate_value: engine.gate_value,
        calendar_staged: engine.calendar_staged
      },
      llm: {
        direction: answer.direction,
        conviction: answer.conviction,
        trade: answer.trade,
        key_factors: answer.key_factors,
        counter_narrative: answer.counter_narrative,
        rationale: answer.rationale,
        abstention_reason: answer.abstention_reason
      },
      agreement: {
        direction: engine.direction === answer.direction,
        conviction_difference: convictionDifference,
        trade: engine.trade === answer.trade
      },
      outcomes
    };
  });
}


/** The ten balanced cohorts exactly as the Data Gatherer's manifest fixes them, checked against the rows. */
function cohortDatesOf({ rows, manifest }) {
  const buckets = [];
  for (const market of MARKETS) for (const side of ['hit', 'miss']) buckets.push(`${market}|${side}`);
  const keys = Object.keys(manifest.cohorts);
  if (keys.length !== 10 || buckets.some(bucket => !keys.includes(bucket))) {
    throw new Error('the cohort manifest must hold the ten market and side buckets this report scores');
  }
  const byDate = new Map(rows.map(row => [row.date, row]));
  const dates = {};
  for (const bucket of buckets) {
    const entry = manifest.cohorts[bucket];
    if (entry.n !== 32 || entry.dates.length !== 32) {
      throw new Error(`${bucket}: the manifest holds ${entry.n} mornings and ${entry.dates.length} dates, not 32 and 32`);
    }
    for (const date of entry.dates) {
      const row = byDate.get(date);
      if (!row) throw new Error(`${bucket}: the date ${date} is not one of the 88 mornings`);
      if (!row.cohorts.includes(bucket)) throw new Error(`${bucket}: the row for ${date} does not carry the bucket`);
    }
    dates[bucket] = entry.dates.slice();
  }
  for (const row of rows) {
    for (const bucket of row.cohorts) {
      if (!dates[bucket] || !dates[bucket].includes(row.date)) {
        throw new Error(`${row.session_id} ${row.date}: the row names the bucket ${bucket} the manifest does not place it in`);
      }
    }
  }
  return { buckets, dates };
}

/** One balanced cohort: 32 dates, both arms scored on each, the bucket's own market first among the five. */
function cohortBlockOf({ bucket, dates, rows }) {
  const [market, side] = bucket.split('|');
  const inCohort = dates[bucket].map(date => rows.find(row => row.date === date));
  const view = sampleView(inCohort);
  const own = { engine: view.engine[market], llm: view.llm[market] };
  if (own.engine.scored !== 32 || own.engine[side] !== 32) {
    throw new Error(`${bucket}: the engine's own-market tally is ${own.engine.hit} hit and ${own.engine.miss} miss of ${own.engine.scored} scored, not 32 ${side}`);
  }
  const exposureMix = { V2: 0, V1: 0, NEW: 0 };
  for (const row of inCohort) exposureMix[row.exposure] = (exposureMix[row.exposure] || 0) + 1;
  return {
    bucket,
    market,
    side,
    sessions: inCohort.length,
    own_market: own,
    benchmarks: {
      engine: view.engine,
      llm: view.llm
    },
    direction_agreement: inCohort.filter(row => row.agreement.direction).length,
    engine_trades: inCohort.filter(row => row.engine.trade).length,
    llm_trades: inCohort.filter(row => row.llm.trade).length,
    llm_no_calls: inCohort.filter(row => row.llm.direction === 'NO_CALL').length,
    exposure_mix: exposureMix,
    matched_date: matchedDateOf(inCohort, market)
  };
}

/**
 * Matched-date accuracy: each arm read only on the dates where both arms gave a scored directional
 * call on the bucket's own market, so neither side is compared against a wider or narrower set of
 * mornings than the other. The bucket's 32 dates are identical for both arms by design.
 */
function matchedDateOf(inCohort, market) {
  const scoredBy = (row, key) => ['hit', 'miss'].includes(row.outcomes[market][key]);
  const both = inCohort.filter(row => scoredBy(row, 'engine_result') && scoredBy(row, 'llm_result'));
  const engineOnly = inCohort.filter(row => scoredBy(row, 'engine_result') && !scoredBy(row, 'llm_result'));
  const llmOnly = inCohort.filter(row => !scoredBy(row, 'engine_result') && scoredBy(row, 'llm_result'));
  const pairs = {
    both_hit: both.filter(row => row.outcomes[market].engine_result === 'hit' && row.outcomes[market].llm_result === 'hit').length,
    llm_only_hit: both.filter(row => row.outcomes[market].engine_result === 'miss' && row.outcomes[market].llm_result === 'hit').length,
    engine_only_hit: both.filter(row => row.outcomes[market].engine_result === 'hit' && row.outcomes[market].llm_result === 'miss').length,
    both_miss: both.filter(row => row.outcomes[market].engine_result === 'miss' && row.outcomes[market].llm_result === 'miss').length
  };
  const engineHits = pairs.both_hit + pairs.engine_only_hit;
  const llmHits = pairs.both_hit + pairs.llm_only_hit;
  return {
    market,
    dates: inCohort.length,
    paired_scored: both.length,
    engine_scored_only: engineOnly.length,
    llm_scored_only: llmOnly.length,
    neither_scored: inCohort.length - both.length - engineOnly.length - llmOnly.length,
    pairs,
    engine_accuracy_pct: both.length ? pct(engineHits / both.length) : null,
    llm_accuracy_pct: both.length ? pct(llmHits / both.length) : null,
    difference_llm_minus_engine_pct: both.length ? round(pct(llmHits / both.length) - pct(engineHits / both.length), 2) : null,
    paired_session_ids: both.map(row => row.session_id)
  };
}


/** The challenger's own 1 to 5 conviction, tallied per band on every market of the union. */
function convictionOf(rows) {
  const directionalRows = rows.filter(row => row.llm.direction !== 'NO_CALL');
  const counts = {};
  for (const value of ['1', '2', '3', '4', '5']) counts[value] = 0;
  for (const row of directionalRows) counts[String(row.llm.conviction)] += 1;
  if (directionalRows.some(row => !['1', '2', '3', '4', '5'].includes(String(row.llm.conviction)))) {
    throw new Error('a directional answer carried a conviction outside 1 to 5');
  }
  const mean = directionalRows.length
    ? round(directionalRows.reduce((sum, row) => sum + row.llm.conviction, 0) / directionalRows.length, 4)
    : null;
  const byBand = {};
  const byBandPrimary = {};
  for (const value of ['1', '2', '3', '4', '5']) {
    const inBand = rows.filter(row => row.llm.conviction !== null && String(row.llm.conviction) === value);
    byBandPrimary[value] = {
      sessions: inBand.length,
      primary: tallyOf(inBand.map(row => row.outcomes[PRIMARY].llm_result))
    };
    byBand[value] = { sessions: inBand.length, benchmarks: {} };
    for (const market of MARKETS) {
      byBand[value].benchmarks[market] = tallyOf(inBand.map(row => row.outcomes[market].llm_result));
    }
  }
  return {
    counts,
    null_count: rows.length - directionalRows.length,
    mean_on_directional_calls: mean,
    by_band_on_primary: byBandPrimary,
    by_band: byBand,
    note: 'conviction is the analyst\u2019s own 1 to 5 answer; the engine\u2019s band is a rulebook lookup and the two are not the same scale, so the bands are the challenger\u2019s alone'
  };
}

/** How many mornings each arm marked trade, and how those calls read on each market; not a profit and loss. */
function tradesOf(rows) {
  const armOf = (took, model, resultKey) => {
    const benchmarks = {};
    for (const market of MARKETS) {
      const hit = took.filter(row => row.outcomes[market][resultKey] === 'hit').length;
      const miss = took.filter(row => row.outcomes[market][resultKey] === 'miss').length;
      const scored = hit + miss;
      benchmarks[market] = {
        trades: took.length,
        hit,
        miss,
        scored,
        hit_pct: scored ? round((hit / scored) * 100, 2) : null,
        wilson_lower_95_pct: scored ? pct(wilsonLowerBound(hit, scored)) : null
      };
    }
    return {
      trades: took.length,
      benchmarks,
      sessions: took.map(row => ({
        session_id: row.session_id,
        date: row.date,
        exposure: row.exposure,
        cohorts: row.cohorts,
        direction: row[model].direction,
        conviction: model === 'llm' ? row.llm.conviction : null,
        band: model === 'engine' ? row.engine.band : null
      }))
    };
  };
  const tradeCells = { both: 0, llm_only: 0, engine_only: 0, neither: 0 };
  for (const row of rows) {
    if (row.engine.trade && row.llm.trade) tradeCells.both += 1;
    else if (row.llm.trade) tradeCells.llm_only += 1;
    else if (row.engine.trade) tradeCells.engine_only += 1;
    else tradeCells.neither += 1;
  }
  return {
    basis: 'mornings each arm marked trade=true, read on each market by the same polarity rule as the directional tallies; a hit rate over those mornings is not a profit and loss and no execution mechanic is attached to it here',
    challenger: armOf(rows.filter(row => row.llm.trade === true), 'llm', 'llm_result'),
    engine: armOf(rows.filter(row => row.engine.trade === true), 'engine', 'engine_result'),
    trade_cells: tradeCells,
    challenger_trades_above_conviction_1: rows.filter(row => row.llm.trade && row.llm.conviction !== null && row.llm.conviction >= 2).length,
    engine_trade_answering_mornings_in_frame: rows.filter(row => row.engine.trade === true).length,
    note: 'the engine answered trade on the mornings its gate opened and its checks passed; the challenger answered trade on its own judgement, and a NO_CALL never carries trade=true'
  };
}


/**
 * Abstentions are a first-class line: a NO_CALL is never a hit and never a miss, the reason is
 * tallied for all three of the contract's reasons, and what the engine did on those mornings is
 * printed beside them.
 */
function abstentionOf(rows) {
  const noCallRows = rows.filter(row => row.llm.direction === 'NO_CALL');
  const reasons = {};
  for (const reason of ABSTENTION_REASONS) reasons[reason] = 0;
  for (const row of noCallRows) reasons[row.llm.abstention_reason] += 1;
  const coveredCount = rows.length - noCallRows.length;
  const coveredByBenchmark = {};
  const engineOnNoCall = {};
  for (const market of MARKETS) {
    const tally = tallyOf(rows.map(row => row.outcomes[market].llm_result));
    coveredByBenchmark[market] = {
      covered: coveredCount,
      directional: tally.directional,
      hit: tally.hit,
      miss: tally.miss,
      flat: tally.flat,
      no_outcome: tally.no_outcome,
      scored: tally.scored,
      accuracy_pct: tally.accuracy_pct,
      wilson_lower_95_pct: tally.wilson_lower_95_pct
    };
    engineOnNoCall[market] = tallyOf(noCallRows.map(row => row.outcomes[market].engine_result));
  }
  return {
    sessions: rows.length,
    no_call: noCallRows.length,
    no_call_rate_pct: pct(noCallRows.length / rows.length),
    no_call_sessions: noCallRows.map(row => ({
      session_id: row.session_id,
      date: row.date,
      abstention_reason: row.llm.abstention_reason,
      engine_direction: row.engine.direction,
      engine_trade: row.engine.trade
    })),
    reasons,
    reasons_complete: ABSTENTION_REASONS.every(reason => Object.prototype.hasOwnProperty.call(reasons, reason)),
    covered: coveredCount,
    covered_rate_pct: pct(coveredCount / rows.length),
    covered_by_benchmark: coveredByBenchmark,
    engine_on_no_call_mornings: engineOnNoCall,
    engine_on_no_call_note: 'the engine was called on every morning; these are its own tallies per market on the mornings the challenger abstained, so a reader can see what standing aside skipped',
    rule: 'a NO_CALL is neither a hit nor a miss: it leaves the denominator and is reported here on its own line'
  };
}

/** Per-morning completeness of the evidence the challenger was given, read from the committed pack. */
function completenessOf({ pack, rows }) {
  const fields = pack.field_order;
  if (!Array.isArray(fields) || fields.length !== 24) throw new Error('the pack must carry the 24 fields');
  if (pack.sessions.length !== rows.length) throw new Error('the pack and the rows must hold the same mornings');
  const absentByField = {};
  for (const field of fields) absentByField[field] = 0;
  const bySession = [];
  for (const session of pack.sessions) {
    const row = rows.find(entry => entry.session_id === session.session_id);
    if (!row) throw new Error(`the pack's morning ${session.session_id} is not among the scored rows`);
    const absent = session.absent_fields.slice();
    if (absent.length !== fields.filter(field => session.observations[field] === null).length) {
      throw new Error(`${session.session_id}: the absent-field list does not match the null observations`);
    }
    for (const field of absent) absentByField[field] += 1;
    bySession.push({
      session_id: session.session_id,
      date: row.date,
      supplied: fields.length - absent.length,
      absent: absent.length,
      absent_fields: absent
    });
  }
  const complete = rows.filter(row => bySession.find(entry => entry.session_id === row.session_id).absent === 0);
  const gapped = rows.filter(row => bySession.find(entry => entry.session_id === row.session_id).absent > 0);
  const cells = rows.length * fields.length;
  const absentCells = Object.values(absentByField).reduce((sum, value) => sum + value, 0);
  return {
    definition: 'the 24 fields the payload supplies per morning, read from the committed pack: a morning with no absent field is complete, every other morning is reported beside it and never mixed into it',
    fields: fields.length,
    sessions: rows.length,
    cells,
    supplied_cells: cells - absentCells,
    absent_cells: absentCells,
    absent_by_field: absentByField,
    complete_mornings: complete.length,
    gapped_mornings: gapped.length,
    accuracy_by_completeness: {
      complete: { sessions: complete.length, ...sampleView(complete) },
      gapped: { sessions: gapped.length, ...sampleView(gapped) }
    },
    by_session: bySession
  };
}

/** Direction, conviction and trade agreement with the engine, with the engine's own answer counts. */
function agreementOf(rows) {
  const convictionDifferences = rows.map(row => row.agreement.conviction_difference).filter(value => value !== null);
  const failedCheckCounts = {};
  for (const row of rows) {
    for (const check of row.engine.failed_checks || []) {
      failedCheckCounts[check] = (failedCheckCounts[check] || 0) + 1;
    }
  }
  return {
    direction_same: rows.filter(row => row.agreement.direction).length,
    direction_same_pct: pct(rows.filter(row => row.agreement.direction).length / rows.length),
    llm_directional: rows.filter(row => row.llm.direction !== 'NO_CALL').length,
    llm_no_calls: rows.filter(row => row.llm.direction === 'NO_CALL').length,
    conviction_cells: convictionDifferences.length,
    mean_abs_conviction_difference: convictionDifferences.length === 0
      ? null
      : round(convictionDifferences.reduce((sum, value) => sum + Math.abs(value), 0) / convictionDifferences.length, 4),
    llm_trades: rows.filter(row => row.llm.trade).length,
    engine_trades: rows.filter(row => row.engine.trade).length,
    engine_abstained_with_direction: rows.filter(row => !row.engine.trade && row.engine.direction !== 'NO_CALL').length,
    engine_failed_check_counts: failedCheckCounts
  };
}


/** The documented polarity of each benchmark, read from the committed V2 selection record. */
function polarityOf(v2Selection) {
  const polarity = {};
  const bands = {};
  for (const market of MARKETS) {
    const entry = (v2Selection.benchmarks || {})[market];
    if (!entry) throw new Error(`the V2 selection record holds no polarity for ${market}`);
    polarity[market] = entry.usd_bullish_predicts;
    bands[market] = entry.flat_band_pct;
  }
  return { polarity, bands };
}

/** The challenger's answer counts, checked against the figures the validation node wrote for the same reply. */
function answerChecksOf({ answers, rows, abstention, trades, conviction }) {
  const validation = answers.validation || {};
  const directions = { BULLISH: 0, BEARISH: 0, NO_CALL: 0 };
  for (const row of rows) directions[row.llm.direction] += 1;
  const reasons = { conflicting_evidence: 0, no_clear_edge: 0, missing_inputs: 0 };
  for (const row of rows.filter(entry => entry.llm.direction === 'NO_CALL')) reasons[row.llm.abstention_reason] += 1;
  const checks = {
    sessions_88: rows.length === 88,
    validation_sessions_88: validation.sessions === 88,
    no_repair_needed: Array.isArray(validation.repairs) && validation.repairs.length === 0,
    not_reordered: validation.reordered === false,
    direction_counts_agree: ['BULLISH', 'BEARISH', 'NO_CALL'].every(direction => directions[direction] === (validation.direction_counts || {})[direction]),
    trade_count_agrees: trades.challenger.trades === validation.trades,
    abstention_reasons_agree: ABSTENTION_REASONS.every(reason => reasons[reason] === (validation.abstention_reason_counts || {})[reason]),
    conviction_counts_agree: ['1', '2', '3', '4', '5'].every(value => conviction.counts[value] === ((validation.conviction_counts || {})[value] || 0)),
    null_conviction_is_no_call: validation.conviction_counts.null === directions.NO_CALL,
    counter_narratives_88: validation.counter_narratives === 88,
    abstention_reasons_complete: abstention.reasons_complete
  };
  const failed = Object.keys(checks).filter(key => checks[key] !== true);
  if (failed.length) throw new Error('the answers do not reconcile with the validation node: ' + failed.join(', '));
  return { ...checks, note: 'the validation node ran inside the workflow on the same reply; these checks re-read its figures from the committed answers and assert every one of them' };
}

/** One market's headline on the union of the 88 mornings: the engine's figure, the challenger's, the gap. */
function marketHeadlineOf(union, market) {
  const engine = briefOf(union.engine[market]);
  const llm = briefOf(union.llm[market]);
  return {
    market,
    sessions: union.sessions,
    engine,
    llm,
    difference_llm_minus_engine_pct: llm.accuracy_pct === null || engine.accuracy_pct === null
      ? null
      : round(llm.accuracy_pct - engine.accuracy_pct, 2),
    note: 'difference is challenger accuracy minus engine accuracy on the same mornings; negative means the engine scored higher on this frame'
  };
}

/** The two arms the owner asked to see apart, named here and never merged. */
function armsOf(provenance) {
  return {
    primary: {
      id: 'astra_v2_cohort_88',
      label: 'Astra V2 cohort expansion (gpt-6.3-astra), 88 mornings on the corrected payload',
      status: 'reported in this file',
      note: 'one paid request, execution 8310, over the 88-date union the Data Gatherer drew: the corrected chronological lookback on the four dated lookback fields'
    },
    historical_purchased_64: {
      id: 'astra_v2_as_purchased_64',
      label: 'V2 as purchased, four lookback fields sample-anchored (historical arm)',
      status: 'historical arm, separately labelled, published numbers untouched',
      results_file: provenance.purchased_results || null,
      note: 'the 64 purchased assessments of execution 8308 stay on the record as bought: they are not merged into the 88-morning arm and none of their published numbers is recomputed or withdrawn here'
    }
  };
}


function fmtPct(value) {
  return value === null || value === undefined ? 'n/a' : Number(value).toFixed(2) + '%';
}

/** The plain-sentence diagnostics, every figure taken from the blocks of this same report. */
function diagnosticsOf({ union, trades, abstention, completeness, answers, polarity }) {
  return [
    'Sample: the 88 mornings are the Data Gatherer\'s date-deduplicated union of ten balanced cohorts, five markets by 32 engine hits and 32 engine misses, drawn from the frozen version 12 frame of 109 engine directional calls. A morning can sit in several cohorts; each cohort is its own 32 dates.',
    'On every cohort the engine\'s own-market 32 of 32 is the design, not a measurement: the dates were drawn because the engine hit or missed that market. The engine\'s record is read on the union of 88 and on the other four markets of each cohort, where it is a measurement of this slice.',
    'One scoring rule for both arms: the documented polarity of each benchmark (' +
      MARKETS.map(market => market + ' ' + polarity[market] + ' on a bullish dollar view').join(', ') +
      ') and its frozen flat band. The engine side was re-scored and checked against the stored outcome of every market of every morning before any tally was written.',
    'Matched-date accuracy is read on the dates where both arms gave a scored directional call on the cohort\'s own market, so neither side is compared against a wider set of mornings than the other; the two arms already share the identical 32 cohort dates.',
    'Conviction is the analyst\'s own 1 to 5 answer and is tallied per band on the union of 88; the engine\'s band is a rulebook lookup and is not the same scale.',
    'Trade answers: the engine answered trade on ' + trades.engine.trades + ' of 88 mornings and the challenger on ' + trades.challenger.trades +
      '; a trade-answer hit rate reads the directional call on those mornings and is not a profit and loss.',
    'Abstentions: NO_CALL on ' + abstention.no_call + ' of 88 mornings (' + fmtPct(abstention.no_call_rate_pct) + '), reasons conflicting_evidence ' +
      abstention.reasons.conflicting_evidence + ', no_clear_edge ' + abstention.reasons.no_clear_edge + ', missing_inputs ' + abstention.reasons.missing_inputs +
      '. A NO_CALL is never a hit or a miss; ' + abstention.covered + ' mornings were covered and are scored above.',
    'Completeness: the payload supplies ' + completeness.supplied_cells + ' of ' + completeness.cells + ' cells (' + completeness.absent_cells +
      ' absent); ' + completeness.complete_mornings + ' mornings are complete and ' + completeness.gapped_mornings +
      ' carry a gap; the two are scored apart and never mixed.',
    'Reply: ' + (answers.validation && answers.validation.reply_chars !== undefined ? answers.validation.reply_chars : 'n/a') +
      ' characters of one JSON reply, parsed and validated inside the workflow with no repair; the reply is kept whole in the committed answers file.',
    'Standing: a diagnostic comparison on 88 preselected mornings, one model, one prompt, run once. It is not a live call, not a change to any rule, weight, seal, workflow or dashboard, not an approval and not evidence of edge. Only 8 of the 88 mornings were unseen by any Astra challenger.'
  ];
}

/** Directional accuracy: the union of 88, the ten cohorts, and the matched-date reading of each. */
function directionalOf({ rows, manifest, buckets, dates }) {
  const union = sampleView(rows);
  const cohorts = {};
  for (const bucket of buckets) cohorts[bucket] = cohortBlockOf({ bucket, dates, rows });
  return {
    union,
    cohorts,
    block: {
      basis: 'both arms scored by the same polarity rule and the same frozen flat band on the identical dates; accuracy is hits over scored mornings, and the Wilson figure is the lower 95% bound the V2 compare node computes',
      primary_benchmark: PRIMARY,
      benchmarks: MARKETS,
      union: {
        sessions: union.sessions,
        engine: union.engine,
        llm: union.llm,
        headline: MARKETS.map(market => marketHeadlineOf(union, market)),
        difference_rule: 'accuracy_pct is hits over scored mornings; a NO_CALL leaves the denominator and is counted on its own line'
      },
      cohorts,
      cohort_sizes: Object.fromEntries(buckets.map(bucket => [bucket, manifest.cohorts[bucket].n]))
    }
  };
}


/** The paid request's own identity: the execution record, the model, the reply, the tokens and the cost. */
function runOf({ answers, runRecord }) {
  const model = answers.model || {};
  return {
    execution: runRecord,
    model: {
      provider: model.provider,
      node: model.node,
      model_id: model.model_id,
      api: model.api,
      reasoning_effort: model.reasoning_effort,
      built_in_tools: model.built_in_tools,
      returned_model: model.returned_model,
      status: model.status,
      incomplete_details: model.incomplete_details,
      reasoning: model.reasoning,
      finish_reason: model.finish_reason
    },
    reply: {
      chars: answers.validation ? answers.validation.reply_chars : null,
      note: 'one JSON reply, validated without repair; the reply text stays in the committed answers file and its per-morning content in the rows of this report'
    },
    validation: answers.validation,
    tokens: model.tokens,
    cost: costOf(model.tokens)
  };
}


/** The whole report, assembled from the committed artefacts; no file is read here. */
function documentOf(inputs) {
  const { answers, runRecord, selection, pack, manifest, v2Selection, workflowManifest, provenance } = inputs;
  const { polarity, bands } = polarityOf(v2Selection);
  const rows = rowsOf({ answers, selection, polarity });
  const { buckets, dates } = cohortDatesOf({ rows, manifest });
  const directional = directionalOf({ rows, manifest, buckets, dates });
  const conviction = convictionOf(rows);
  const trades = tradesOf(rows);
  const abstention = abstentionOf(rows);
  const completeness = completenessOf({ pack, rows });
  const agreement = agreementOf(rows);
  const checks = answerChecksOf({ answers, rows, abstention, trades, conviction });
  return {
    schema_version: SCHEMA,
    built_on: BUILT_ON,
    research_only: true,
    experiment_id: answers.experiment.id,
    title: selection.experiment.title,
    status: 'DIAGNOSTIC_ONLY',
    builder: 'scripts/build_usd_llm_challenger_v2_cohort_report.js [--execution <n8n execution capture>] [--check]',
    purpose: 'the completed 88-morning directional comparison of the one paid gpt-6.3-astra request (execution 8310) against the frozen 25-factor engine over the five balanced 32-hit and 32-miss cohorts, with conviction bands, trade-approved accuracy, abstentions, per-morning completeness and matched-date accuracy',
    authority: 'research only: a diagnostic comparison, not an edge, an approval, a rule change, a position or an order; no model is called, no workflow is run and nothing outside this repository is written',
    provenance,
    run: runOf({ answers, runRecord }),
    sample: {
      sessions: rows.length,
      design: 'the Data Gatherer\'s ten balanced cohorts: five markets by 32 engine hits and 32 engine misses, date-deduplicated across markets into one union of 88 mornings',
      cohorts: directional.block.cohort_sizes,
      exposure: selection.exposure.by_class,
      splits: manifest.union.by_split,
      seed: selection.experiment.seed,
      selection_rule: manifest.selection_rule.seed,
      dataset: selection.source.dataset,
      adjudication: selection.source.adjudication,
      cohort_manifest: provenance.cohort_manifest || null,
      workflow: workflowManifest ? {
        workflow_id: workflowManifest.workflow.workflow_id,
        deployment_status: workflowManifest.workflow.deployment_status,
        active: workflowManifest.workflow.active === undefined ? null : workflowManifest.workflow.active
      } : null,
      workflow_manifest: provenance.workflow_manifest || null
    },
    polarity,
    flat_bands: bands,
    arms: armsOf(provenance),
    directional: directional.block,
    matched_date: {
      definition: 'per cohort, on the cohort\'s own market: each arm scored only on the dates where both arms gave a scored directional call, with the date-by-date pairs and the two rates side by side',
      by_cohort: Object.fromEntries(buckets.map(bucket => [bucket, directional.cohorts[bucket].matched_date]))
    },
    conviction,
    trades,
    abstention,
    completeness,
    agreement,
    checks,
    l2l: null,
    ladder: {
      status: 'DEFERRED_TO_EXPANDED_IMPLEMENTATION',
      note: 'the simplified Full L2L 5R and Half L2L 3R tests are not run here: the owner reports the Data Gatherer is resolving the expanded mathematical L2L implementation separately, and it will be applied to these Astra predictions afterwards',
      archived_ladder_sessions: 41
    },
    limits: [
      'a diagnostic comparison on 88 preselected mornings, one paid request: it cannot establish an edge and it is not full-period performance',
      'the engine\'s 32 of 32 on a cohort\'s own market is the cohort design, not a measurement; the engine\'s figure on the union of 88 and on the other four markets of each cohort is a measurement of this slice',
      'the four non-own-market scores of each cohort read the same single morning call four more ways; they are not four more calls',
      'only 8 of the 88 mornings were unseen by an Astra challenger; the other 80 have been seen by Astra V1 or V2 on a different or a defective payload, so this is not a fresh blind test',
      'a trade-answer hit rate is not a profit and loss; no entry, stop, target or R is carried, so l2l is null',
      'the 64 purchased assessments of execution 8308 are a separate, labelled historical arm whose payload anchored four lookback fields on the sample order; their published numbers are not recomputed, merged or withdrawn here',
      'the simplified ladder arms are deferred to the expanded mathematical implementation and are not a performance reading',
      'status DIAGNOSTIC_ONLY is the report\'s own standing; any later page entry is a separate, additions-only change'
    ],
    not_claimed: [
      'that any figure here is an edge, a validated strategy, an approval, a licence to trade, a position or an order',
      'that the 64 purchased answers are void: they are what was bought, and the defect is recorded against their payload, not rewritten into their result',
      'that the 88 mornings are the smallest possible union: that is the Data Gatherer\'s design and its manifest states the alternatives it rejected',
      'that the age bound is wrong: the frozen rulebook\'s 4-business-day bound is applied to both arms alike'
    ],
    diagnostics: diagnosticsOf({ union: directional.union, trades, abstention, completeness, answers, polarity }),
    rows
  };
}


/** The two run files, from an already fetched n8n execution capture; no network call. */
function runFilesOf(executionPath) {
  const raw = fs.readFileSync(executionPath);
  const capture = JSON.parse(raw.toString('utf8').replace(/^\uFEFF/, ''));
  const workflowManifest = readJson(WORKFLOW_MANIFEST_FILE);
  if (capture.mode !== 'manual' || capture.status !== 'success') {
    throw new Error(`the capture is a ${capture.mode} execution with status ${capture.status}; only a successful manual run is recorded here`);
  }
  if (String(capture.id) !== '8310' || capture.workflowId !== workflowManifest.workflow.workflow_id) {
    throw new Error(`the capture is execution ${capture.id} of workflow ${capture.workflowId}, not execution 8310 of ${workflowManifest.workflow.workflow_id}`);
  }
  const answers = nodeOutput(capture, 'Hand back the answers');
  const answersText = text(answers);
  const answersSha = sha256(Buffer.from(answersText, 'utf8'));
  const record = runRecordOf(capture, sha256(raw), answersSha);
  return [
    { file: ANSWERS_FILE, text: answersText },
    { file: RUN_RECORD_FILE, text: text(record) }
  ];
}

function main() {
  const check = process.argv.includes('--check');
  const executionPath = argValue('--execution');
  if (check && executionPath) throw new Error('--check rebuilds from the committed files only; run --execution on its own first');
  const outputs = [];
  if (executionPath) {
    const runFiles = runFilesOf(executionPath);
    for (const output of runFiles) {
      fs.mkdirSync(path.dirname(output.file), { recursive: true });
      fs.writeFileSync(output.file, output.text, 'utf8');
    }
    outputs.push(...runFiles);
  }

  const answersBytes = fs.readFileSync(ANSWERS_FILE);
  const answers = JSON.parse(answersBytes.toString('utf8').replace(/^\uFEFF/, ''));
  const runRecord = readJson(RUN_RECORD_FILE);
  if (runRecord.answers_sha256 !== sha256(answersBytes)) {
    throw new Error('the run record does not carry the digest of the committed answers file');
  }
  if (answersBytes.toString('utf8').replace(/\r\n/g, '\n') !== text(answers)) {
    throw new Error('the answers file is not the verbatim `Hand back the answers` item');
  }
  const selection = readJson(SELECTION_FILE);
  const pack = readJson(PACK_FILE);
  const manifest = readJson(COHORT_MANIFEST_FILE);
  const v2Selection = readJson(V2_SELECTION_FILE);
  const workflowManifest = readJson(WORKFLOW_MANIFEST_FILE);
  const provenance = provenanceOf({
    selection: SELECTION_FILE,
    pack: PACK_FILE,
    cohort_manifest: COHORT_MANIFEST_FILE,
    workflow_manifest: WORKFLOW_MANIFEST_FILE,
    v2_selection: V2_SELECTION_FILE,
    answers: ANSWERS_FILE,
    run_record: RUN_RECORD_FILE,
    purchased_results: PURCHASED_RESULTS_FILE
  });
  const doc = documentOf({ answers, runRecord, selection, pack, manifest, v2Selection, workflowManifest, provenance });
  outputs.push({ file: REPORT_FILE, text: text(doc) });

  const fileList = files => files.map(output => ({
    file: relative(output.file),
    bytes: Buffer.byteLength(output.text, 'utf8'),
    sha256: sha256(output.text)
  }));
  if (check) {
    for (const output of outputs) {
      const current = fs.existsSync(output.file) ? fs.readFileSync(output.file, 'utf8').replace(/\r\n/g, '\n') : null;
      if (current !== output.text) {
        console.error(`${relative(output.file)} is stale against this build; rebuild it without --check`);
        process.exit(1);
      }
    }
    console.log(JSON.stringify({ ok: true, files: fileList(outputs) }, null, 2));
    return;
  }
  for (const output of outputs) {
    fs.mkdirSync(path.dirname(output.file), { recursive: true });
    fs.writeFileSync(output.file, output.text, 'utf8');
  }
  console.log(JSON.stringify({
    ok: true,
    generated: fileList(outputs),
    headline: {
      sessions: doc.sample.sessions,
      cost_usd: doc.run.cost.total_usd,
      union: doc.directional.union.headline.map(entry => ({
        market: entry.market,
        engine_accuracy_pct: entry.engine.accuracy_pct,
        llm_accuracy_pct: entry.llm.accuracy_pct,
        difference_llm_minus_engine_pct: entry.difference_llm_minus_engine_pct
      })),
      cohorts_own_market: Object.values(doc.directional.cohorts).map(entry => ({
        bucket: entry.bucket,
        engine_scored: entry.own_market.engine.scored,
        engine_accuracy_pct: entry.own_market.engine.accuracy_pct,
        llm_scored: entry.own_market.llm.scored,
        llm_accuracy_pct: entry.own_market.llm.accuracy_pct,
        llm_no_calls: entry.llm_no_calls
      })),
      abstentions: { no_call: doc.abstention.no_call, reasons: doc.abstention.reasons },
      trades: { challenger: doc.trades.challenger.trades, engine: doc.trades.engine.trades },
      checks_ok: Object.keys(doc.checks).filter(key => doc.checks[key] === true).length
    }
  }, null, 2));
}

if (require.main === module) main();

module.exports = {
  SCHEMA,
  RUN_RECORD_SCHEMA,
  RATES,
  MARKETS,
  SELECTION_FILE,
  PACK_FILE,
  COHORT_MANIFEST_FILE,
  WORKFLOW_MANIFEST_FILE,
  V2_SELECTION_FILE,
  PURCHASED_RESULTS_FILE,
  ANSWERS_FILE,
  RUN_RECORD_FILE,
  REPORT_FILE,
  costOf,
  runRecordOf,
  nodeOutput,
  runFilesOf,
  wilsonLowerBound,
  predictedMarketDirection,
  outcomeFor,
  tallyOf,
  sampleView,
  rowsOf,
  cohortDatesOf,
  cohortBlockOf,
  matchedDateOf,
  convictionOf,
  tradesOf,
  abstentionOf,
  completenessOf,
  agreementOf,
  polarityOf,
  answerChecksOf,
  armsOf,
  directionalOf,
  diagnosticsOf,
  documentOf
};

