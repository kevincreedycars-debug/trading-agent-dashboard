// Node: "Compare against the engine". Scores the LLM's sixty-four blinded answers against the answer key
// on the balanced primary sample and on the extended sample alike, and writes the diagnostic. Nothing
// here is a verdict: the experiment is DIAGNOSTIC_ONLY and the report says so. One scoring rule is used
// for both sides of every benchmark comparison, namely the polarity and flat band the published
// version 12 tallies and the accepted Phase 22 BTC/USD read use, and the engine side is checked against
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
  const convictionDifference = answer.conviction === null || engine.band === null ? null : answer.conviction - engine.band;
  return {
    session_id: keyRow.session_id,
    date: keyRow.date,
    cohort: keyRow.cohort,
    balanced: keyRow.balanced === true,
    balanced_reason: keyRow.balanced_reason === undefined ? null : keyRow.balanced_reason,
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

// The two samples the owner asked to be reported apart: the extended sample (all 64 mornings) and the
// balanced primary sample (the 27 engine hits the pool holds and the 27 seed-drawn engine misses).
function sampleView(sampleRows) {
  const engineTallies = {};
  const llmTallies = {};
  for (const benchmarkKey of benchmarkKeys) {
    engineTallies[benchmarkKey] = tallyOf(sampleRows.map(row => row.outcomes[benchmarkKey].engine_result));
    llmTallies[benchmarkKey] = tallyOf(sampleRows.map(row => row.outcomes[benchmarkKey].llm_result));
  }
  return { sessions: sampleRows.length, engine: engineTallies, llm: llmTallies };
}
const extendedRows = rows;
const balancedRows = rows.filter(row => row.balanced);
const extended = sampleView(extendedRows);
const balanced = sampleView(balancedRows);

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
    balanced_sessions: inCohort.filter(row => row.balanced).length,
    direction_agreement: inCohort.filter(row => row.agreement.direction).length,
    engine_trades: inCohort.filter(row => row.engine.trade).length,
    llm_trades: inCohort.filter(row => row.llm.trade).length,
    llm_no_calls: inCohort.filter(row => row.llm.direction === 'NO_CALL').length,
    benchmarks: perBenchmark
  };
}

const convictionDifferences = rows.map(row => row.agreement.conviction_difference).filter(value => value !== null);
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

// Abstentions are a first-class line in V2: a NO_CALL is never a hit and never a miss, the reason is
// tallied, and the hit rate among covered mornings is printed beside the rate over all 64.
const noCallRows = rows.filter(row => row.llm.direction === 'NO_CALL');
const abstentionReasons = {};
noCallRows.forEach(row => {
  const reason = row.llm.abstention_reason === null ? 'none_given' : row.llm.abstention_reason;
  abstentionReasons[reason] = (abstentionReasons[reason] || 0) + 1;
});
const coveredCount = rows.length - noCallRows.length;
const coveredByBenchmark = {};
for (const benchmarkKey of benchmarkKeys) {
  const tally = extended.llm[benchmarkKey];
  coveredByBenchmark[benchmarkKey] = {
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
}
const abstention = {
  sessions: rows.length,
  no_call: noCallRows.length,
  no_call_rate_pct: pct(noCallRows.length / rows.length),
  no_call_sessions: noCallRows.map(row => row.session_id),
  reasons: abstentionReasons,
  covered: coveredCount,
  covered_rate_pct: pct(coveredCount / rows.length),
  covered_by_benchmark: coveredByBenchmark,
  rule: 'a NO_CALL is neither a hit nor a miss: it leaves the denominator and is reported here on its own line'
};

// Conviction and the trade answer are the analyst's own in V2; the engine's band and trade are printed beside them.
const convictionCounts = {};
const directionalRows = rows.filter(row => row.llm.direction !== 'NO_CALL');
directionalRows.forEach(row => {
  const key = String(row.llm.conviction);
  convictionCounts[key] = (convictionCounts[key] || 0) + 1;
});
const meanConviction = directionalRows.length
  ? round(directionalRows.reduce((sum, row) => sum + row.llm.conviction, 0) / directionalRows.length, 4)
  : null;
const convictionBands = {};
for (const value of ['1', '2', '3', '4', '5']) {
  const inBand = rows.filter(row => row.llm.conviction !== null && String(row.llm.conviction) === value);
  convictionBands[value] = {
    sessions: inBand.length,
    primary: tallyOf(inBand.map(row => row.outcomes[primary].llm_result))
  };
}
const conviction = {
  counts: convictionCounts,
  null_count: noCallRows.length,
  mean_on_directional_calls: meanConviction,
  by_band_on_primary: convictionBands,
  note: 'conviction is the analyst\u2019s own 1 to 5 answer; the engine\u2019s band is a rulebook lookup and the two are not the same scale'
};

const agreement = {
  direction_same: rows.filter(row => row.agreement.direction).length,
  direction_same_pct: pct(rows.filter(row => row.agreement.direction).length / rows.length),
  llm_directional: rows.filter(row => row.llm.direction !== 'NO_CALL').length,
  llm_no_calls: noCallRows.length,
  conviction_cells: convictionDifferences.length,
  mean_abs_conviction_difference: convictionDifferences.length === 0
    ? null
    : round(convictionDifferences.reduce((sum, value) => sum + Math.abs(value), 0) / convictionDifferences.length, 4),
  llm_trades: rows.filter(row => row.llm.trade).length,
  llm_trades_above_conviction_1: rows.filter(row => row.llm.trade && row.llm.conviction !== null && row.llm.conviction >= 2).length,
  engine_trades: rows.filter(row => row.engine.trade).length,
  engine_abstained_with_direction: rows.filter(row => !row.engine.trade && row.engine.direction !== 'NO_CALL').length,
  trade_cells: tradeCells,
  engine_failed_check_counts: failedCheckCounts
};

// The two L2L mechanics tests need the Phase 22 bid/ask tapes, which never enter n8n. The compare node
// names the real overlap so the offline export and simulation run on exactly those mornings.
const ladderRows = rows.filter(row => row.ladder_eligible);
const l2lOverlap = {
  ladder_rule: ANSWER_KEY.l2l.ladder_rule,
  ladder_eligible_sessions: ANSWER_KEY.l2l.eligible_sessions.length,
  sample_sessions_ladder_eligible: ladderRows.map(row => ({ session_id: row.session_id, date: row.date, balanced: row.balanced })),
  sample_ladder_eligible_count: ladderRows.length,
  balanced_ladder_eligible_count: ladderRows.filter(row => row.balanced).length,
  engine_called_in_ladder_window: ANSWER_KEY.l2l.engine_called_in_ladder_window,
  engine_called_in_ladder_window_count: ANSWER_KEY.l2l.engine_called_in_ladder_window.length,
  note: ANSWER_KEY.l2l.note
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
const checksText = Object.keys(agreement.engine_failed_check_counts).length === 0
  ? 'no check failed'
  : 'checks failed: ' + Object.keys(agreement.engine_failed_check_counts)
    .map(check => check + ' on ' + agreement.engine_failed_check_counts[check]).join(', ');
const polarityText = benchmarkKeys
  .map(benchmarkKey => benchmarkKey + ' ' + benchmarks[benchmarkKey].usd_bullish_predicts + ' on a bullish dollar view')
  .join(', ');
const reasonsText = Object.keys(abstentionReasons).length === 0
  ? 'none'
  : Object.keys(abstentionReasons).map(reason => reason + ' on ' + abstentionReasons[reason]).join(', ');
const ladderText = l2lOverlap.sample_ladder_eligible_count === 0
  ? 'none of the ' + rows.length + ' mornings falls inside the ' + l2lOverlap.ladder_eligible_sessions +
    ' sessions the archived ladder can price'
  : l2lOverlap.sample_sessions_ladder_eligible
    .map(entry => entry.session_id + ' ' + entry.date + (entry.balanced ? ' (balanced primary)' : ''))
    .join(', ');

const diagnostics = [
  'Samples: the extended sample is all ' + rows.length + ' DXY-scored mornings of the sealed version 12 run that the V1 ' +
    'challenger never touched (' + cohortView.engine_hit.sessions + ' engine hits and ' + cohortView.engine_miss.sessions +
    ' engine misses). The balanced primary sample is ' + balancedRows.length + ' of them: the ' + cohortView.engine_hit.sessions +
    ' engine hits the pool holds and the ' + balancedRows.filter(row => row.cohort === 'engine_miss').length +
    ' engine misses with the lowest sha256(seed|balanced_miss|date) digests. On the balanced sample the engine\u2019s ' +
    cohortView.engine_hit.benchmarks[primary].engine.hit + ' hits and ' + cohortView.engine_miss.benchmarks[primary].engine.miss +
    ' misses are the design, not a measurement; on the extended sample the engine\u2019s record is a measurement of that slice.',
  'Full-run record, for reading the sample against the whole run: on the sealed version 12 run the engine\u2019s ' +
    'published DXY record is ' + fmtPct(published.accuracy_pct) + ' over ' + published.scored + ' scored calls (' +
    published.hit + ' hit, ' + published.miss + ' miss, ' + published.flat + ' flat, ' + published.no_outcome +
    ' no outcome) with a Wilson lower 95% bound of ' + fmtPct(published.wilson_lower_95_pct) + '.',
  'Research document carried whole: ' + (ANSWER_KEY.adjudication
    ? ANSWER_KEY.adjudication.document_id + ', sha256 ' + ANSWER_KEY.adjudication.sha256 + ', ' +
      ANSWER_KEY.adjudication.bytes + ' bytes, ' + ANSWER_KEY.adjudication.lines + ' lines'
    : 'n/a') + '. No voting rule, weight, threshold, band lookup or trade formula was supplied in the payload.',
  'The trade answer is the analyst\u2019s own in V2 and is read as given, never derived: the engine answered trade on ' +
    agreement.engine_trades + ' of ' + rows.length + ' mornings and abstained with a direction held on ' +
    agreement.engine_abstained_with_direction + ' (' + checksText + '); the LLM answered trade on ' + agreement.llm_trades +
    '. Trade answers agree on ' + (tradeCells.both + tradeCells.neither) + ' of ' + rows.length + ' (both trade ' +
    tradeCells.both + ', neither ' + tradeCells.neither + '; LLM only ' + tradeCells.llm_only + ', engine only ' +
    tradeCells.engine_only + ').',
  'Abstentions: the LLM answered NO_CALL on ' + abstention.no_call + ' of ' + rows.length + ' mornings (' +
    fmtPct(abstention.no_call_rate_pct) + '), reasons: ' + reasonsText + '. A NO_CALL is never a hit or a miss; ' +
    abstention.covered + ' mornings were covered and are scored above.',
  'Primary benchmark, DXY, extended sample: the LLM made ' + extended.llm[primary].directional + ' directional calls (' +
    extended.llm[primary].no_call + ' NO_CALL), scoring ' + extended.llm[primary].hit + ' hit and ' +
    extended.llm[primary].miss + ' miss of ' + extended.llm[primary].scored + ' scored, accuracy ' +
    fmtPct(extended.llm[primary].accuracy_pct) + ', Wilson lower 95% ' + fmtPct(extended.llm[primary].wilson_lower_95_pct) +
    '; the engine scored ' + extended.engine[primary].hit + ' hit and ' + extended.engine[primary].miss + ' miss of ' +
    extended.engine[primary].scored + '. Both intervals are wide and overlap.',
  'Primary benchmark, DXY, balanced primary sample (' + balancedRows.length + ' mornings, 27 engine hits and 27 engine ' +
    'misses by design): the LLM scored ' + balanced.llm[primary].hit + ' hit and ' + balanced.llm[primary].miss +
    ' miss of ' + balanced.llm[primary].scored + ' scored, accuracy ' + fmtPct(balanced.llm[primary].accuracy_pct) +
    ', Wilson lower 95% ' + fmtPct(balanced.llm[primary].wilson_lower_95_pct) + '; the engine scored ' +
    balanced.engine[primary].hit + ' hit and ' + balanced.engine[primary].miss + ' miss of ' + balanced.engine[primary].scored + '.',
  'Cross-benchmark scores: the single direction given for each morning is scored against DXY, EURUSD, XAUUSD, NAS100 ' +
    'and BTCUSD under each benchmark\u2019s own documented polarity (' + polarityText + ') and its own frozen flat band; ' +
    'the four non-DXY scores read the same call four more ways and are not four more calls.',
  'Agreement with the engine: direction matched on ' + agreement.direction_same + ' of ' + rows.length + ' mornings (' +
    fmtPct(agreement.direction_same_pct) + '); where both gave a conviction/band number the mean absolute difference is ' +
    fmtNum(agreement.mean_abs_conviction_difference, 2) + ' over ' + agreement.conviction_cells + ' calls. The two ' +
    'numbers are not the same scale: the engine band is a rulebook lookup, the LLM conviction is the analyst\u2019s own.',
  'L2L overlap: ' + ladderText + '. The engine was called on ' + l2lOverlap.engine_called_in_ladder_window_count +
    ' of the 41 ladder-eligible sessions (' + l2lOverlap.engine_called_in_ladder_window.join(', ') + '). The two L2L ' +
    'mechanics tests are simulated offline from this run\u2019s exported assessments on the identical Phase 22 bid/ask ' +
    'tapes, the documented three-leg reclaim and the archived pre-session ladder.',
  (validation && validation.repairs && validation.repairs.length)
    ? 'The reply needed ' + validation.repairs.length + ' repairs before comparison: ' +
      validation.repairs.slice(0, 6).join('; ') + (validation.repairs.length > 6 ? '; ...' : '') + '.'
    : 'The reply parsed as JSON and met the output contract with no repairs' +
      (validation && validation.fences_stripped ? ' (a markdown fence was stripped)' : '') + '.',
  'Standing: a diagnostic comparison on ' + rows.length + ' preselected mornings, one model, one prompt, run once. It is ' +
    'not a live call, not a change to any rule, weight, seal, workflow or dashboard, and not evidence of edge.'
];

const reportLines = [];
reportLines.push('USD LLM Analysis Challenger V2 - diagnostic comparison');
reportLines.push('status: DIAGNOSTIC_ONLY, research only. Not a live call, not a rule change, not a validated edge.');
reportLines.push('model: ' + model.model_id + ' via ' + model.provider +
  (model.api ? ', ' + model.api : '') +
  (model.reasoning_effort ? ' at reasoning effort ' + model.reasoning_effort : '') +
  (model.built_in_tools ? ', built-in tools ' + model.built_in_tools : '') +
  ', one blinded request over ' + rows.length + ' mornings');
reportLines.push('source: sealed dataset ' + ANSWER_KEY.source.series + ' version ' + ANSWER_KEY.source.version + ', seal ' + ANSWER_KEY.source.seal_id);
reportLines.push('research: ' + (ANSWER_KEY.adjudication
  ? ANSWER_KEY.adjudication.document_id + ' (stage 3 of 3, ' + ANSWER_KEY.adjudication.registered_on + '), sha256 ' +
    ANSWER_KEY.adjudication.sha256 + ', ' + ANSWER_KEY.adjudication.bytes + ' bytes and ' + ANSWER_KEY.adjudication.lines +
    ' lines, supplied whole and unedited'
  : 'n/a'));
reportLines.push('sample: ' + rows.length + ' weekday mornings = the extended sample, every DXY-scored morning of the sealed version 12 run the V1 challenger never touched');
reportLines.push('balanced primary sample: ' + balancedRows.length + ' of them, 27 DXY engine hits and 27 seed-drawn DXY engine misses; the other ' +
  (rows.length - balancedRows.length) + ' engine misses sit outside it and stay in the extended sample');
reportLines.push('');
reportLines.push('EXTENDED sample (' + extended.sessions + ' mornings), per benchmark, engine and LLM scored by the same polarity and flat band:');
for (const benchmarkKey of benchmarkKeys) {
  reportLines.push('  ' + tallyText(benchmarkKey + ' engine', extended.engine[benchmarkKey]));
  reportLines.push('  ' + tallyText(benchmarkKey + ' llm   ', extended.llm[benchmarkKey]));
}
reportLines.push('');
reportLines.push('BALANCED PRIMARY sample (' + balanced.sessions + ' mornings: 27 engine hits and 27 engine misses by design):');
for (const benchmarkKey of benchmarkKeys) {
  reportLines.push('  ' + tallyText(benchmarkKey + ' engine', balanced.engine[benchmarkKey]));
  reportLines.push('  ' + tallyText(benchmarkKey + ' llm   ', balanced.llm[benchmarkKey]));
}
reportLines.push('');
reportLines.push('abstentions: LLM NO_CALL on ' + abstention.no_call + ' of ' + rows.length + ' (' + fmtPct(abstention.no_call_rate_pct) +
  '); reasons: ' + reasonsText + '; covered ' + abstention.covered + ' of ' + rows.length + '; DXY accuracy among covered ' +
  fmtPct(abstention.covered_by_benchmark[primary].accuracy_pct) + ' (Wilson lower 95% ' +
  fmtPct(abstention.covered_by_benchmark[primary].wilson_lower_95_pct) + ')');
reportLines.push('conviction (LLM, own 1 to 5 scale): mean ' + fmtNum(conviction.mean_on_directional_calls, 2) +
  ' on directional calls; counts ' + Object.keys(conviction.counts).sort().map(value => value + ':' + conviction.counts[value]).join(', ') +
  '; null on ' + conviction.null_count + ' NO_CALL mornings');
reportLines.push('conviction against the primary benchmark, ' + primary + ': ' + ['1', '2', '3', '4', '5']
  .map(value => value + ' scored ' + conviction.by_band_on_primary[value].primary.scored + ' at ' +
    fmtPct(conviction.by_band_on_primary[value].primary.accuracy_pct)).join('; '));
reportLines.push('trade answers: both ' + tradeCells.both + ', LLM only ' + tradeCells.llm_only + ', engine only ' +
  tradeCells.engine_only + ', neither ' + tradeCells.neither + ' (LLM trade ' + agreement.llm_trades + ', engine trade ' +
  agreement.engine_trades + ')');
reportLines.push('engine answers on these mornings: trade ' + agreement.engine_trades + ', abstained with a direction held ' +
  agreement.engine_abstained_with_direction);
reportLines.push('direction agreement: ' + agreement.direction_same + ' of ' + rows.length + ' mornings; LLM NO_CALL on ' + agreement.llm_no_calls);
reportLines.push('L2L overlap: ' + l2lOverlap.sample_ladder_eligible_count + ' of the ' + rows.length +
  ' mornings fall inside the ' + l2lOverlap.ladder_eligible_sessions + ' sessions the archived ladder can price (' + ladderText + ')');
reportLines.push('');
reportLines.push('by cohort on the primary benchmark, ' + primary + ':');
for (const cohort of cohortOrder) {
  const view = cohortView[cohort];
  reportLines.push('  ' + cohort + ' (' + view.sessions + ' mornings, ' + view.balanced_sessions + ' in the balanced primary sample) ' +
    tallyText('llm', view.benchmarks[primary].llm));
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
  const tags = [row.balanced ? 'balanced' : 'extended only'];
  if (row.ladder_eligible) tags.push('ladder-eligible');
  reportLines.push('  ' + row.session_id + ' ' + row.date + ' ' + row.cohort + ' ' + tags.join(' ') +
    ' | engine ' + row.engine.direction + ' band ' + row.engine.band + (row.engine.trade ? ' trade' : ' no trade') +
    ' ' + row.engine.outcome + checks +
    ' | llm ' + row.llm.direction + ' conviction ' + (row.llm.conviction === null ? 'none' : row.llm.conviction) +
    (row.llm.trade ? ' trade' : ' no trade') +
    (row.llm.abstention_reason ? ' (' + row.llm.abstention_reason + ')' : '') +
    ' | direction ' + (row.agreement.direction ? 'same' : 'different') + ', conviction ' +
    (row.agreement.conviction_difference === null ? 'n/a' : signed(row.agreement.conviction_difference)) + ', trade ' +
    (row.agreement.trade ? 'same' : 'different') + ' | ' + primary + ' engine ' +
    row.outcomes[primary].engine_result + ', llm ' + row.outcomes[primary].llm_result);
  reportLines.push('       why: ' + (row.llm.key_factors.length ? row.llm.key_factors.join(', ') + ' - ' : '') + row.llm.rationale);
  reportLines.push('       counter: ' + (row.llm.counter_narrative || 'none given'));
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
    (tokens.cache_write_tokens === null || tokens.cache_write_tokens === undefined ? '' : ' (cache write ' + tokens.cache_write_tokens + ')') +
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
  adjudication: ANSWER_KEY.adjudication || null,
  sample: {
    extended: extended.sessions,
    balanced_primary: balanced.sessions,
    cohorts: {
      engine_miss: cohortView.engine_miss.sessions,
      engine_hit: cohortView.engine_hit.sessions
    },
    balanced_cohorts: {
      engine_miss: cohortView.engine_miss.balanced_sessions,
      engine_hit: cohortView.engine_hit.balanced_sessions
    },
    selection: 'extended: every DXY-scored morning V1 never touched; balanced primary: all 27 engine hits plus 27 engine misses drawn by the committed sha256 seed; numbered S01 to S64 by a second digest'
  },
  benchmarks,
  samples: { extended, balanced },
  cohorts: cohortView,
  abstention,
  conviction,
  agreement,
  l2l_overlap: l2lOverlap,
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
