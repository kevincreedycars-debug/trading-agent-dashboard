// Node: "Compare against the engine". Scores the LLM's twenty blinded answers against the answer key
// and writes the diagnostic. Nothing here is a verdict: the experiment is DIAGNOSTIC_ONLY and the
// report says so. One scoring rule is used for both sides of every benchmark comparison, namely the
// polarity and flat band the published version 12 tallies use, and the engine side is checked against
// the stored result of every row before any tally is written.
const ANSWER_KEY = __ANSWER_KEY__;

const input = $input.first().json;
const assessment = input.assessment;
const validation = input.validation;
const model = input.model;

const experiment = ANSWER_KEY.experiment;
const primary = experiment.benchmark;
const benchmarkKeys = [primary].concat(Object.keys(ANSWER_KEY.benchmarks).filter(key => key !== primary));
const benchmarks = ANSWER_KEY.benchmarks;
const rowsOfKey = ANSWER_KEY.rows;
const cohortOrder = experiment.cohorts;

if (!Array.isArray(assessment) || assessment.length !== rowsOfKey.length) {
  throw new Error('the assessment must hold ' + rowsOfKey.length + ' answers, got ' + (assessment && assessment.length));
}
const answerById = new Map(assessment.map(answer => [answer.session_id, answer]));

function round(value, decimals) {
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}
function pct(value, decimals = 2) {
  return value === null || value === undefined ? null : round(value * 100, decimals);
}
function signed(value) {
  return value > 0 ? '+' + value : String(value);
}
function wilsonLowerBound(hits, scored, z = 1.96) {
  if (!scored) return null;
  const p = hits / scored;
  const denominator = 1 + (z * z) / scored;
  const centre = p + (z * z) / (2 * scored);
  const spread = z * Math.sqrt((p * (1 - p)) / scored + (z * z) / (4 * scored * scored));
  return round(Math.max(0, (centre - spread) / denominator), 4);
}
function predictedMarketDirection(direction, benchmarkKey) {
  if (direction !== 'BULLISH' && direction !== 'BEARISH') return null;
  const bullish = benchmarks[benchmarkKey].usd_bullish_predicts;
  if (bullish !== 'UP' && bullish !== 'DOWN') return null;
  if (direction === 'BULLISH') return bullish;
  return bullish === 'UP' ? 'DOWN' : 'UP';
}
// The one scoring rule, for the engine's direction and the LLM's direction alike: a call is scored
// only where the benchmark has a move, a flat move is flat, and otherwise the call hits when the
// market moved the way the benchmark's documented polarity says a bullish dollar view predicts.
function outcomeFor(direction, benchmarkKey, outcome) {
  if (!direction || direction === 'NO_CALL') return 'no_call';
  if (!outcome || outcome.result === 'unscored' || outcome.move_pct === null || outcome.move_pct === undefined) {
    return 'no_outcome';
  }
  if (outcome.result === 'flat' || outcome.market_direction === 'FLAT') return 'flat';
  const predicted = predictedMarketDirection(direction, benchmarkKey);
  if (predicted === null) return 'no_outcome';
  return outcome.market_direction === predicted ? 'hit' : 'miss';
}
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

const rows = rowsOfKey.map(keyRow => {
  const answer = answerById.get(keyRow.session_id);
  if (!answer) throw new Error('the assessment carries no answer for ' + keyRow.session_id);
  const engine = keyRow.engine;
  const outcomes = {};
  for (const benchmarkKey of benchmarkKeys) {
    const outcome = keyRow[benchmarkKey] || {};
    const sealed = outcome.result === undefined ? null : outcome.result;
    const engineResult = outcomeFor(engine.direction, benchmarkKey, outcome);
    const sealedAsResult = sealed === 'unscored' ? 'no_outcome' : sealed;
    if (engineResult !== sealedAsResult) {
      throw new Error(
        keyRow.session_id + ' ' + benchmarkKey + ': engine direction ' + engine.direction + ' scores ' + engineResult +
        ' under the polarity rule but the sealed answer key says ' + sealed
      );
    }
    outcomes[benchmarkKey] = {
      move_pct: outcome.move_pct === undefined ? null : outcome.move_pct,
      market_direction: outcome.market_direction === undefined ? null : outcome.market_direction,
      sealed_result: sealed,
      engine_predicts: predictedMarketDirection(engine.direction, benchmarkKey),
      llm_predicts: predictedMarketDirection(answer.direction, benchmarkKey),
      engine_result: engineResult,
      llm_result: outcomeFor(answer.direction, benchmarkKey, outcome)
    };
  }
  const bandDifference = answer.band === null || engine.band === null ? null : answer.band - engine.band;
  return {
    session_id: keyRow.session_id,
    date: keyRow.date,
    cohort: keyRow.cohort,
    cohort_rank: keyRow.cohort_rank,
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
      band: answer.band,
      trade: answer.trade,
      key_factors: answer.key_factors,
      rationale: answer.rationale
    },
    agreement: {
      direction: engine.direction === answer.direction,
      band_difference: bandDifference,
      trade: engine.trade === answer.trade
    },
    outcomes
  };
});

const engineTallies = {};
const llmTallies = {};
for (const benchmarkKey of benchmarkKeys) {
  engineTallies[benchmarkKey] = tallyOf(rows.map(row => row.outcomes[benchmarkKey].engine_result));
  llmTallies[benchmarkKey] = tallyOf(rows.map(row => row.outcomes[benchmarkKey].llm_result));
}

const cohortView = {};
for (const cohort of cohortOrder) {
  const inCohort = rows.filter(row => row.cohort === cohort);
  const perBenchmark = {};
  for (const benchmarkKey of benchmarkKeys) {
    perBenchmark[benchmarkKey] = {
      engine: tallyOf(inCohort.map(row => row.outcomes[benchmarkKey].engine_result)),
      llm: tallyOf(inCohort.map(row => row.outcomes[benchmarkKey].llm_result))
    };
  }
  cohortView[cohort] = {
    sessions: inCohort.length,
    direction_agreement: inCohort.filter(row => row.agreement.direction).length,
    engine_trades: inCohort.filter(row => row.engine.trade).length,
    llm_trades: inCohort.filter(row => row.llm.trade).length,
    llm_no_calls: inCohort.filter(row => row.llm.direction === 'NO_CALL').length,
    benchmarks: perBenchmark
  };
}

const bandDifferences = rows.map(row => row.agreement.band_difference).filter(value => value !== null);
const failedCheckCounts = {};
rows.forEach(row => {
  (row.engine.failed_checks || []).forEach(check => {
    failedCheckCounts[check] = (failedCheckCounts[check] || 0) + 1;
  });
});
const tradeCells = { both: 0, llm_only: 0, engine_only: 0, neither: 0 };
rows.forEach(row => {
  if (row.engine.trade && row.llm.trade) tradeCells.both += 1;
  else if (row.llm.trade) tradeCells.llm_only += 1;
  else if (row.engine.trade) tradeCells.engine_only += 1;
  else tradeCells.neither += 1;
});

const agreement = {
  direction_same: rows.filter(row => row.agreement.direction).length,
  direction_same_pct: pct(rows.filter(row => row.agreement.direction).length / rows.length),
  llm_directional: rows.filter(row => row.llm.direction !== 'NO_CALL').length,
  llm_no_calls: rows.filter(row => row.llm.direction === 'NO_CALL').length,
  llm_no_call_sessions: rows.filter(row => row.llm.direction === 'NO_CALL').map(row => row.session_id),
  band_cells: bandDifferences.length,
  band_differences_exact: bandDifferences.filter(value => value === 0).length,
  mean_abs_band_difference: bandDifferences.length === 0
    ? null
    : round(bandDifferences.reduce((sum, value) => sum + Math.abs(value), 0) / bandDifferences.length, 4),
  mean_band_difference: bandDifferences.length === 0
    ? null
    : round(bandDifferences.reduce((sum, value) => sum + value, 0) / bandDifferences.length, 4),
  llm_band_at_least_3: rows.filter(row => row.llm.band !== null && row.llm.band >= 3).length,
  engine_band_at_least_3: rows.filter(row => row.engine.band >= 3).length,
  engine_trades: rows.filter(row => row.engine.trade).length,
  engine_abstained_with_direction: rows.filter(row => !row.engine.trade && row.engine.direction !== 'NO_CALL').length,
  llm_trades: rows.filter(row => row.llm.trade).length,
  trade_cells: tradeCells,
  engine_failed_check_counts: failedCheckCounts
};

function fmtPct(value) {
  return value === null || value === undefined ? 'n/a' : Number(value).toFixed(2) + '%';
}
function fmtNum(value, decimals) {
  return value === null || value === undefined ? 'n/a' : Number(value).toFixed(decimals);
}
function tallyText(label, tally) {
  return label + ': hit ' + tally.hit + ', miss ' + tally.miss + ', flat ' + tally.flat + ', no outcome ' +
    tally.no_outcome + ', no call ' + tally.no_call + ' | scored ' + tally.scored + ', accuracy ' +
    fmtPct(tally.accuracy_pct) + ', Wilson lower 95% ' + fmtPct(tally.wilson_lower_95_pct);
}

const published = benchmarks[primary];
const primaryEngine = engineTallies[primary];
const primaryLlm = llmTallies[primary];
const missCohort = cohortView['engine_miss'];
const hitCohort = cohortView['engine_hit'];
if (!missCohort || !hitCohort) throw new Error('the answer key does not carry the two cohorts engine_miss and engine_hit');
const checksText = Object.keys(agreement.engine_failed_check_counts).length === 0
  ? 'no check failed'
  : 'checks failed: ' + Object.keys(agreement.engine_failed_check_counts)
    .map(check => check + ' on ' + agreement.engine_failed_check_counts[check]).join(', ');
const polarityText = benchmarkKeys
  .map(benchmarkKey => benchmarkKey + ' ' + benchmarks[benchmarkKey].usd_bullish_predicts + ' on a bullish dollar view')
  .join(', ');

const diagnostics = [
  'Sample design: the twenty mornings are stratified, not a random draw: ten of the ' + published.miss +
    ' DXY engine misses and ten of the ' + published.hit + ' DXY engine hits in the sealed version 12 run, ranked by a ' +
    'committed sha256 seed. The engine\'s ten hits and ten misses on these mornings are the design of the sample, ' +
    'not its accuracy.',
  'Full-run record, for reading the sample against the whole run: on the sealed version 12 run the engine\'s ' +
    'published DXY record is ' + fmtPct(published.accuracy_pct) + ' over ' + published.scored + ' scored calls (' +
    published.hit + ' hit, ' + published.miss + ' miss, ' + published.flat + ' flat, ' + published.no_outcome +
    ' no outcome) with a Wilson lower 95% bound of ' + fmtPct(published.wilson_lower_95_pct) + '; it held a direction on ' +
    published.calls + ' mornings and abstained on ' + published.abstained_with_a_call + ' of them while blocked on ' +
    published.blocked_with_a_call + ' more.',
  'The trade answer is not the direction: on these twenty mornings the engine held a direction on all ' + rows.length +
    ' but answered trade on ' + agreement.engine_trades + '; ' + agreement.engine_abstained_with_direction +
    ' abstained with a direction held (' + checksText + '). The LLM answered trade on ' + agreement.llm_trades +
    '. Trade answers agree on ' + (tradeCells.both + tradeCells.neither) + ' of ' + rows.length + ' (both trade ' +
    tradeCells.both + ', neither ' + tradeCells.neither + '; LLM only ' + tradeCells.llm_only + ', engine only ' +
    tradeCells.engine_only + ').',
  'Primary benchmark, DXY, on the same twenty mornings: the LLM made ' + primaryLlm.directional +
    ' directional calls (' + primaryLlm.no_call + ' NO_CALL), scoring ' + primaryLlm.hit + ' hit and ' + primaryLlm.miss +
    ' miss of ' + primaryLlm.scored + ' scored, accuracy ' + fmtPct(primaryLlm.accuracy_pct) +
    ', Wilson lower 95% ' + fmtPct(primaryLlm.wilson_lower_95_pct) + '; the engine scored ' + primaryEngine.hit +
    ' hit and ' + primaryEngine.miss + ' miss of ' + primaryEngine.scored + '. Both intervals are wide and overlap.',
  'By cohort on DXY: on the ten engine misses the LLM scored ' + missCohort.benchmarks[primary].llm.hit + ' hit and ' +
    missCohort.benchmarks[primary].llm.miss + ' miss of ' + missCohort.benchmarks[primary].llm.scored +
    ' scored and matched the engine direction on ' + missCohort.direction_agreement + ' of ' + missCohort.sessions +
    '; on the ten engine hits it scored ' + hitCohort.benchmarks[primary].llm.hit + ' hit and ' +
    hitCohort.benchmarks[primary].llm.miss + ' miss of ' + hitCohort.benchmarks[primary].llm.scored +
    ' scored and matched on ' + hitCohort.direction_agreement + ' of ' + hitCohort.sessions + '.',
  'Agreement with the engine: direction matched on ' + agreement.direction_same + ' of ' + rows.length + ' mornings (' +
    fmtPct(agreement.direction_same_pct) + '); where both gave a band it was identical on ' +
    agreement.band_differences_exact + ' of ' + agreement.band_cells + ' calls, mean absolute band difference ' +
    fmtNum(agreement.mean_abs_band_difference, 2) + ' (LLM band 3 or higher on ' + agreement.llm_band_at_least_3 +
    ' mornings, engine on ' + agreement.engine_band_at_least_3 + ').',
  'Cross-benchmark scores: the single direction given for each morning is scored against DXY, EURUSD, XAUUSD and ' +
    'NAS100 under each benchmark\'s own documented polarity (' + polarityText +
    ') and its frozen flat band; the three non-DXY scores read the same call three more ways and are not three ' +
    'more calls. EURUSD, the closest mirror: engine ' + engineTallies.EURUSD.hit + ' hit and ' + engineTallies.EURUSD.miss +
    ' miss of ' + engineTallies.EURUSD.scored + ' scored, LLM ' + llmTallies.EURUSD.hit + ' hit and ' +
    llmTallies.EURUSD.miss + ' miss of ' + llmTallies.EURUSD.scored + '.',
  agreement.llm_no_calls > 0
    ? 'The LLM answered NO_CALL on ' + agreement.llm_no_calls + ' mornings: ' + agreement.llm_no_call_sessions.join(', ') + '.'
    : 'The LLM gave a direction on all twenty mornings.',
  (validation && validation.repairs && validation.repairs.length)
    ? 'The reply needed ' + validation.repairs.length + ' repairs before comparison: ' +
      validation.repairs.slice(0, 6).join('; ') + (validation.repairs.length > 6 ? '; ...' : '') + '.'
    : 'The reply parsed as JSON and met the output contract with no repairs' +
      (validation && validation.fences_stripped ? ' (a markdown fence was stripped)' : '') + '.',
  'Standing: a diagnostic comparison on twenty chosen mornings, one model, one prompt, run once. It is not a live ' +
    'call, not a change to any rule, weight, seal, workflow or dashboard, and not evidence of edge; at most it is a ' +
    'candidate input for a later pre-registered test.'
];

const reportLines = [];
reportLines.push('USD LLM Analysis Challenger V1 - diagnostic comparison');
reportLines.push('status: DIAGNOSTIC_ONLY, research only. Not a live call, not a rule change, not a validated edge.');
reportLines.push('model: ' + model.model_id + ' via ' + model.provider +
  (model.api ? ', ' + model.api : '') +
  (model.reasoning_effort ? ' at reasoning effort ' + model.reasoning_effort : '') +
  (model.built_in_tools ? ', built-in tools ' + model.built_in_tools : '') +
  ', one blinded request over ' + rows.length + ' mornings');
reportLines.push('source: sealed dataset ' + ANSWER_KEY.source.series + ' version ' + ANSWER_KEY.source.version + ', seal ' + ANSWER_KEY.source.seal_id);
reportLines.push('sample: ' + rows.length + ' weekday mornings, ten DXY engine misses and ten DXY engine hits, drawn by a committed sha256 seed');
reportLines.push('');
reportLines.push('per benchmark on these ' + rows.length + ' mornings, engine and LLM scored by the same polarity and flat band:');
for (const benchmarkKey of benchmarkKeys) {
  reportLines.push('  ' + tallyText(benchmarkKey + ' engine', engineTallies[benchmarkKey]));
  reportLines.push('  ' + tallyText(benchmarkKey + ' llm   ', llmTallies[benchmarkKey]));
}
reportLines.push('');
reportLines.push('direction agreement: ' + agreement.direction_same + ' of ' + rows.length + ' mornings; LLM NO_CALL on ' + agreement.llm_no_calls);
reportLines.push('trade answers: both ' + tradeCells.both + ', LLM only ' + tradeCells.llm_only + ', engine only ' + tradeCells.engine_only + ', neither ' + tradeCells.neither);
reportLines.push('engine answers on these mornings: trade ' + agreement.engine_trades + ', abstained with a direction held ' + agreement.engine_abstained_with_direction);
reportLines.push('');
reportLines.push('by cohort on the primary benchmark, ' + primary + ':');
for (const cohort of ['engine_miss', 'engine_hit']) {
  const view = cohortView[cohort];
  reportLines.push('  ' + cohort + ' (' + view.sessions + ' mornings) ' + tallyText('llm', view.benchmarks[primary].llm));
  reportLines.push('    ' + tallyText('engine', view.benchmarks[primary].engine));
  reportLines.push('    direction agreement ' + view.direction_agreement + ' of ' + view.sessions + '; engine trades ' +
    view.engine_trades + ', LLM trades ' + view.llm_trades + ', LLM NO_CALL ' + view.llm_no_calls);
}
reportLines.push('');
reportLines.push('notes:');
diagnostics.forEach(line => reportLines.push('- ' + line));
reportLines.push('');
reportLines.push('per session:');
rows.forEach(row => {
  const checks = row.engine.failed_checks && row.engine.failed_checks.length
    ? ' [' + row.engine.failed_checks.join(', ') + ']'
    : '';
  reportLines.push('  ' + row.session_id + ' ' + row.date + ' ' + row.cohort +
    ' | engine ' + row.engine.direction + ' band ' + row.engine.band + (row.engine.trade ? ' trade' : ' no trade') +
    ' ' + row.engine.outcome + checks +
    ' | llm ' + row.llm.direction + ' band ' + (row.llm.band === null ? 'none' : row.llm.band) +
    (row.llm.trade ? ' trade' : ' no trade') +
    ' | direction ' + (row.agreement.direction ? 'same' : 'different') + ', band ' +
    (row.agreement.band_difference === null ? 'n/a' : signed(row.agreement.band_difference)) + ', trade ' +
    (row.agreement.trade ? 'same' : 'different') + ' | ' + primary + ' engine ' +
    row.outcomes[primary].engine_result + ', llm ' + row.outcomes[primary].llm_result);
  reportLines.push('       why: ' + (row.llm.key_factors.length ? row.llm.key_factors.join(', ') + ' - ' : '') + row.llm.rationale);
});
reportLines.push('');
reportLines.push('model reply: ' + (validation && validation.reply_chars !== undefined ? validation.reply_chars : 'n/a') +
  ' characters, status ' + (model.status === null || model.status === undefined ? 'n/a' : model.status) +
  (model.incomplete_details ? ' (' + JSON.stringify(model.incomplete_details) + ')' : '') +
  ', answered by ' + (model.returned_model === null || model.returned_model === undefined ? 'n/a' : model.returned_model) +
  ', repairs ' + (validation && validation.repairs ? validation.repairs.length : 0) + '.');
if (model.tokens) {
  const tokens = model.tokens;
  reportLines.push('model tokens: input ' + (tokens.input_tokens === null ? 'n/a' : tokens.input_tokens) +
    (tokens.cached_input_tokens === null ? '' : ' (cached ' + tokens.cached_input_tokens + ')') +
    ', output ' + (tokens.output_tokens === null ? 'n/a' : tokens.output_tokens) +
    (tokens.reasoning_tokens === null ? '' : ' (reasoning ' + tokens.reasoning_tokens + ')') +
    ', total ' + (tokens.total_tokens === null ? 'n/a' : tokens.total_tokens) +
    '. One request; the cost is these tokens at the OpenAI rate for ' + model.model_id + '.');
} else {
  reportLines.push('model tokens: n/a, the reply item carried no usage block.');
}

const diagnostic = {
  experiment_id: experiment.id,
  title: experiment.title,
  status: 'DIAGNOSTIC_ONLY',
  research_only: true,
  dataset: ANSWER_KEY.source,
  sample: {
    sessions: rows.length,
    cohorts: { engine_miss: missCohort.sessions, engine_hit: hitCohort.sessions },
    selection: 'ten DXY engine misses and ten DXY engine hits ranked by the committed sha256 seed, numbered S01 to S20 by a second digest'
  },
  benchmarks,
  tallies: { engine: engineTallies, llm: llmTallies },
  cohorts: cohortView,
  agreement,
  validation: validation || null,
  rows,
  diagnostics,
  report_lines: reportLines
};

return [{
  json: {
    experiment_id: experiment.id,
    title: experiment.title,
    status: 'DIAGNOSTIC_ONLY',
    research_only: true,
    model: {
      provider: model.provider,
      node: model.node,
      model_id: model.model_id,
      api: model.api === undefined ? null : model.api,
      reasoning_effort: model.reasoning_effort === undefined ? null : model.reasoning_effort,
      built_in_tools: model.built_in_tools === undefined ? null : model.built_in_tools,
      returned_model: model.returned_model === undefined ? null : model.returned_model,
      status: model.status === undefined ? null : model.status,
      incomplete_details: model.incomplete_details === undefined ? null : model.incomplete_details,
      reasoning: model.reasoning === undefined ? null : model.reasoning,
      usage: model.usage === undefined ? null : model.usage,
      tokens: model.tokens === undefined ? null : model.tokens,
      finish_reason: model.finish_reason === undefined ? null : model.finish_reason,
      raw_reply: model.raw_reply
    },
    diagnostic,
    report_lines: reportLines
  }
}];


