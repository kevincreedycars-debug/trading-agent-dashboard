'use strict';

/**
 * USD LLM Analysis Challenger V1: the sample, the blinded pack and the answer key.
 *
 * The experiment asks one blinded question of a language model: given only the point-in-time inputs
 * that were supplied at 05:00 Europe/London, what USD direction, conviction band and trade answer
 * would an independent analyst reach on these twenty mornings? Ten mornings are DXY misses of the
 * frozen USD Layer 1 intended engine (dataset version 12) and ten are DXY hits. The engine's own
 * answer and every later outcome are withheld from the model and kept in the answer key.
 *
 * Everything here is deterministic: the sample, the redaction rule and the answer key are functions
 * of the sealed dataset and the frozen configs. Nothing in this module calls a model, the network or
 * the clock; the single model call is one node in the n8n workflow.
 *
 * Hard limits carried by this file:
 *   - a blinded session carries no date, no engine answer and no outcome; `assertBlinded` refuses a
 *     pack where a forbidden key or a calendar date appears, and the permitted value vocabulary is a
 *     whitelist, not a blacklist;
 *   - a field the dataset did not supply is null and is listed in absent_fields, never zero-filled;
 *   - no number is edited except the removal of binary floating-point noise (12 significant digits);
 *     the raw library values stay untouched in the sealed dataset, which remains the record.
 */

const crypto = require('node:crypto');
const f8 = require('../../backtester/lib/usd_layer1_backtester/f8_fed_bias');
const ruleWiring = require('../../backtester/lib/usd_layer1_backtester/rule_wiring');

const EXPERIMENT = Object.freeze({
  id: 'USD-LLM-ANALYSIS-CHALLENGER-V1',
  title: 'USD LLM Analysis Challenger V1',
  status: 'DIAGNOSTIC_ONLY',
  research_only: true,
  built_on: '2026-12-27',
  // The seed is committed so anyone can reproduce the twenty mornings. It is never sent to a model.
  seed: 'USD-LLM-ANALYSIS-CHALLENGER-V1|h1-v12|2026-12-27',
  dataset_series: 'usd-l1-london-pit-conditional',
  dataset_version: 12,
  cutoff_local: '05:00 Europe/London',
  benchmark: 'DXY',
  cohorts: Object.freeze({ miss: 'engine_miss', hit: 'engine_hit' }),
  cohort_order: Object.freeze(['engine_miss', 'engine_hit']),
  per_cohort: 10,
  sessions: 20,
  engine: 'USD Layer 1 intended 25-factor engine, dataset version 12'
});

// The confidence scale a band number means, as the frozen decision rules define it. The model is
// asked for its own band on this shared scale; the meaning of a number is not a fact about the engine.
const BAND_SCALE = Object.freeze({
  1: 'watch: a direction exists, but the book is close to its deadband or mostly absent',
  2: 'weak: a weak directional read, not a trade',
  3: 'provisional trade: the inherited research floor, not evidence of edge',
  4: 'strong: broad agreement across most families and most signals',
  5: 'full book: near-unanimous agreement with the release calendar staged'
});

// A key that would tell the model the morning's date, the engine's answer or the later outcome.
const FORBIDDEN_BLIND_KEYS = Object.freeze([
  'date', 'session_date', 'observed_at', 'observation_date', 'cutoff_at_utc', 'cutoff_utc',
  'cohort', 'cohort_rank', 'cohort_digest', 'blinding_digest', 'outcome', 'direction', 'band',
  'net_score', 'failed_checks', 'usable_signals', 'usable_families', 'gate', 'gate_value',
  'engine_v1', 'result', 'move_pct', 'market_direction', 'hit', 'miss', 'actual', 'trade',
  'DXY', 'EURUSD', 'XAUUSD', 'NAS100'
]);

const SESSION_KEYS = Object.freeze([
  'session_id', 'observations', 'observation_age_business_days', 'absent_fields',
  'release_calendar_staged', 'fed_bias_at_cutoff'
]);
const FED_BIAS_KEYS = Object.freeze(['available', 'shift', 'bias', 'score', 'age_calendar_days']);
const SHIFTS = Object.freeze(['no_change', 'hawkish_shift', 'dovish_shift']);
const BIASES = Object.freeze(['hawkish', 'dovish', 'neutral']);
const SESSION_ID_PATTERN = /^S(0[1-9]|1[0-9]|20)$/;
const CALENDAR_DATE_PATTERN = /\b(19|20)\d{2}-\d{2}-\d{2}\b/;
const VALUE_SIGNIFICANT_DIGITS = 12;
const MAX_OBSERVATION_AGE_BUSINESS_DAYS = 25;

const VALUE_PRESENTATION =
  'Each supplied observation is rounded to 12 significant digits to remove binary floating-point noise ' +
  '(for example -9.999999999999964 is shown as -10); nothing else about a value changes. ' +
  'null means the dataset did not supply that field for that morning: the reading was not carried, or it ' +
  'was older than the declared age bound of that field. A null is missing evidence, never zero. ' +
  'observation_age_business_days is the age of that reading in business days at the cut-off.';

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function sessionId(index) {
  return `S${String(index + 1).padStart(2, '0')}`;
}

/** Rounds away binary floating-point noise only; a null stays null and a finite number stays numeric. */
function present(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`an observation must be a finite number or null, got ${JSON.stringify(value)}`);
  }
  return Number(value.toPrecision(VALUE_SIGNIFICANT_DIGITS));
}
/**
 * The frame the sample is drawn from: every morning of the sealed version 12 run on which the engine
 * issued a direction, was not blocked, and the DXY outcome scored as a hit or a miss. That is the
 * same 84 DXY-scored rows the published v12 tallies count.
 */
function frameOf(score, benchmark = EXPERIMENT.benchmark) {
  return score.per_session.filter(row =>
    row.direction && row.direction !== 'NO_CALL' &&
    row.outcome !== 'blocked' &&
    row[benchmark] && (row[benchmark].result === 'hit' || row[benchmark].result === 'miss'));
}

function cohortTotals(frame, benchmark = EXPERIMENT.benchmark) {
  const totals = {};
  for (const cohort of ['miss', 'hit']) {
    totals[cohort] = frame.filter(row => row[benchmark].result === cohort).length;
  }
  return totals;
}

/**
 * Draws ten DXY misses and ten DXY hits: within each cohort, rank every candidate by
 * sha256(seed|cohort|date) and keep the ten lowest digests; then order the twenty chosen mornings by
 * sha256(seed|blinding|date) and number them S01..S20 so the session number says nothing about the
 * cohort or the calendar order.
 */
function selectSample(score) {
  const benchmark = EXPERIMENT.benchmark;
  const frame = frameOf(score, benchmark);
  const chosen = [];
  for (const cohort of ['miss', 'hit']) {
    const ranked = frame
      .filter(row => row[benchmark].result === cohort)
      .map(row => ({ row, digest: sha256(`${EXPERIMENT.seed}|${cohort}|${row.date}`) }))
      .sort((a, b) => a.digest.localeCompare(b.digest) || a.row.date.localeCompare(b.row.date));
    if (ranked.length < EXPERIMENT.per_cohort) {
      throw new Error(`only ${ranked.length} DXY ${cohort} mornings in the frame, need ${EXPERIMENT.per_cohort}`);
    }
    ranked.slice(0, EXPERIMENT.per_cohort).forEach((entry, index) => {
      chosen.push({
        cohort: EXPERIMENT.cohorts[cohort],
        cohort_rank: index + 1,
        cohort_digest: entry.digest,
        blinding_digest: sha256(`${EXPERIMENT.seed}|blinding|${entry.row.date}`),
        row: entry.row
      });
    });
  }
  chosen.sort((a, b) => a.blinding_digest.localeCompare(b.blinding_digest) || a.row.date.localeCompare(b.row.date));
  chosen.forEach((entry, index) => {
    entry.session_id = sessionId(index);
  });
  if (chosen.length !== EXPERIMENT.sessions) {
    throw new Error(`the sample must hold ${EXPERIMENT.sessions} mornings, drew ${chosen.length}`);
  }
  return { seed: EXPERIMENT.seed, frame, frame_totals: cohortTotals(frame, benchmark), picks: chosen };
}

/** The dictionary of the 24 supplied fields: the library's own wording of what each reading is. */
function fieldDefinitionsOf(fieldsOf) {
  const definitions = {};
  for (const entry of fieldsOf.supplied) {
    const item = { definition: entry.how, derived: entry.derived === true };
    if (entry.labelled_proxy === true) {
      item.proxy_note =
        `${entry.instrument || entry.field} (${entry.provider || 'provider not named'}): a broker quote or ` +
        'contract for difference, not an official benchmark.';
    }
    definitions[entry.field] = item;
  }
  return definitions;
}
/**
 * Builds the twenty blinded sessions. Per morning it takes only what the dataset supplied at that
 * morning's cut-off: the observation values, the age of each reading in business days, the staged
 * calendar flag, and the FOMC label the archive carried at the cut-off. The observation dates in
 * `fieldsOf.meta` are dropped on purpose: an observation date is the session date or one step back
 * from it, so it would hand the model the calendar.
 */
function blindedSessionsOf({ picks, fieldsOf, archive, cutoffFor }) {
  const order = fieldsOf.supplied.map(entry => entry.field);
  return picks.map(pick => {
    const date = pick.row.date;
    const supplied = fieldsOf.fields.get(date) || {};
    const meta = new Map((fieldsOf.meta.get(date) || []).map(entry => [entry[0], entry]));
    const calendar = fieldsOf.calendar.get(date) || null;
    const cutoff = cutoffFor(date);
    const cutoffUtc = cutoff && cutoff.session ? cutoff.session.cutoff_at_utc : null;
    if (!cutoffUtc) throw new Error(`no session cut-off for ${date}`);
    const label = f8.labelAsOf(archive, { cutoffUtc });
    // The F8 rule votes only on a statement released at or before the cut-off. Every sampled morning
    // has one; a morning without a label would be a declared absent input, not a silently dropped
    // block, so the pack refuses to guess rather than ship one.
    if (!label || label.available !== true) throw new Error(`the F8 label is not available at the cut-off for ${date}`);
    const observations = {};
    const ages = {};
    const absent = [];
    for (const field of order) {
      const value = supplied[field];
      if (value === undefined || value === null) {
        observations[field] = null;
        ages[field] = null;
        absent.push(field);
        continue;
      }
      observations[field] = present(value);
      const entry = meta.get(field);
      if (!entry) throw new Error(`${field} was supplied on ${date} without an age in the fieldsOf meta`);
      ages[field] = entry[2];
    }
    return {
      session_id: pick.session_id,
      observations,
      observation_age_business_days: ages,
      absent_fields: absent,
      release_calendar_staged: Boolean(calendar && calendar.verified === true && calendar.state === 'verified'),
      fed_bias_at_cutoff: {
        available: true,
        shift: label.shift,
        bias: label.bias,
        score: label.score,
        age_calendar_days: label.age_calendar_days
      }
    };
  });
}
function walk(value, visit, path = '') {
  if (Array.isArray(value)) {
    value.forEach((item, index) => walk(item, visit, `${path}[${index}]`));
    return;
  }
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) {
      visit(key, value[key], path);
      walk(value[key], visit, `${path}.${key}`);
    }
  }
}

/**
 * Refuses a pack that could leak the morning to the model. The checks are a whitelist: exact key
 * order on every session, a closed vocabulary for every string, and a deep scan for a forbidden key
 * name and for anything shaped like a calendar date.
 */
function assertBlinded(sessions, fieldOrder) {
  if (!Array.isArray(sessions) || sessions.length !== EXPERIMENT.sessions) {
    const got = Array.isArray(sessions) ? sessions.length : typeof sessions;
    throw new Error(`the blinded pack must hold ${EXPERIMENT.sessions} sessions, got ${got}`);
  }
  const seen = new Set();
  sessions.forEach((session, index) => {
    if (!SESSION_ID_PATTERN.test(session.session_id) || session.session_id !== sessionId(index)) {
      throw new Error(`session ${index} must be ${sessionId(index)}, got ${JSON.stringify(session.session_id)}`);
    }
    if (seen.has(session.session_id)) throw new Error(`duplicate session ${session.session_id}`);
    seen.add(session.session_id);
    if (Object.keys(session).join(',') !== SESSION_KEYS.join(',')) {
      throw new Error(`${session.session_id} carries keys ${Object.keys(session).join(',')}, expected ${SESSION_KEYS.join(',')}`);
    }
    if (Object.keys(session.observations).join(',') !== fieldOrder.join(',')) {
      throw new Error(`${session.session_id} observations must list the ${fieldOrder.length} dictionary fields in order`);
    }
    if (Object.keys(session.observation_age_business_days).join(',') !== fieldOrder.join(',')) {
      throw new Error(`${session.session_id} observation ages must list the ${fieldOrder.length} dictionary fields in order`);
    }
    const absent = [];
    for (const field of fieldOrder) {
      const value = session.observations[field];
      const age = session.observation_age_business_days[field];
      if (value === null) {
        if (age !== null) throw new Error(`${session.session_id}.${field} is null but carries age ${age}`);
        absent.push(field);
        continue;
      }
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new Error(`${session.session_id}.${field} must be a finite number or null`);
      }
      if (!Number.isInteger(age) || age < 0 || age > MAX_OBSERVATION_AGE_BUSINESS_DAYS) {
        throw new Error(`${session.session_id}.${field} carries age ${JSON.stringify(age)}`);
      }
    }
    if (session.absent_fields.join(',') !== absent.join(',')) {
      throw new Error(`${session.session_id} absent_fields does not match the null observations`);
    }
    if (typeof session.release_calendar_staged !== 'boolean') {
      throw new Error(`${session.session_id} release_calendar_staged must be a boolean`);
    }
    const bias = session.fed_bias_at_cutoff;
    if (Object.keys(bias).join(',') !== FED_BIAS_KEYS.join(',')) {
      throw new Error(`${session.session_id} fed_bias_at_cutoff carries keys ${Object.keys(bias).join(',')}`);
    }
    if (bias.available !== true) throw new Error(`${session.session_id} fed_bias_at_cutoff must be available`);
    if (!SHIFTS.includes(bias.shift)) throw new Error(`${session.session_id} fed_bias shift ${JSON.stringify(bias.shift)} is outside the vocabulary`);
    if (!BIASES.includes(bias.bias)) throw new Error(`${session.session_id} fed_bias bias ${JSON.stringify(bias.bias)} is outside the vocabulary`);
    if (typeof bias.score !== 'number' || !Number.isFinite(bias.score)) throw new Error(`${session.session_id} fed_bias score must be a number`);
    if (!Number.isInteger(bias.age_calendar_days) || bias.age_calendar_days < 0) throw new Error(`${session.session_id} fed_bias age must be a whole number of days`);
  });
  const forbidden = new Set(FORBIDDEN_BLIND_KEYS);
  walk(sessions, (key, value, path) => {
    if (forbidden.has(key)) throw new Error(`a forbidden key ${key} survived at ${path}`);
    if (typeof value === 'string' && CALENDAR_DATE_PATTERN.test(value)) {
      throw new Error(`a calendar date survived in the string at ${path}`);
    }
  });
  if (CALENDAR_DATE_PATTERN.test(JSON.stringify(sessions))) {
    throw new Error('a calendar date survived somewhere in the blinded sessions');
  }
  return true;
}
/** The frozen adjudication the comparison is read against, projected from the committed configs. */
function adjudicatorOf(rules, rulebook) {
  const wiring = new Map((Array.isArray(ruleWiring.RULES) ? ruleWiring.RULES : Object.values(ruleWiring.RULES)).map(rule => [rule.id, rule]));
  const volatility = wiring.get('RG-4');
  const fedBias = rules.families
    .reduce((found, family) => found.concat(family.signals.map(signal => ({ family: family.id, signal }))), [])
    .find(entry => entry.family === 'event');
  return {
    decision_rules_version: rules.version,
    decision_rules_frozen_on: rules.frozen_on,
    rulebook_version: rulebook.version,
    rulebook_frozen_on: rulebook.frozen_on,
    cutoff: rules.cutoff,
    how_the_engine_uses_these_rules:
      'For each morning the engine reads the supplied inputs under these frozen rules and answers one of three ways: ' +
      'allowed (the trade rule passed and a trade would be taken), abstained (a direction and a band may exist, but ' +
      'the trade rule or another check failed) or blocked (a data-quality check failed). A missing factor is ' +
      'abstained on, never filled with zero.',
    direction: rules.direction,
    eligibility: rules.eligibility,
    gate: rules.non_voting_gate.rule,
    volatility_gate: volatility
      ? { id: 'RG-4', rule: volatility.frozen, floor: ruleWiring.VOLATILITY_FLOOR, field: volatility.inputs[0] }
      : null,
    families: rules.families.map(family => ({
      id: family.id,
      label: family.label,
      weight: family.weight,
      signals: family.signals.map(signal => ({ id: signal.id, label: signal.label, vote_rule: signal.vote_rule }))
    })),
    bands: rules.bands.map(band => ({
      band: band.band,
      label: band.label,
      min_agreement: band.min_agreement,
      min_participation: band.min_participation
    })),
    caps: rules.caps,
    trade_rule: rules.trade_rule,
    event_rule: {
      fed_bias_rule: rules.event_context.fed_bias_rule,
      rule: fedBias ? fedBias.signal.vote_rule : null,
      calendar:
        'When the release calendar was not staged for a morning, band 5 cannot be reached and the band-4 cap applies. ' +
        'release_calendar_staged in each session reports whether the calendar was staged for that morning.'
    },
    interaction_rules: rulebook.interaction_rules.map(rule => ({ id: rule.id, rule: rule.rule, detail: rule.detail }))
  };
}
/**
 * The published tallies of the sealed run, per benchmark, copied whole: hits, misses, flats,
 * no-outcomes, calls, scored, accuracy and Wilson lower bound in both scales, the frozen flat band
 * and polarity, and the published breakdowns by band, split and data completeness. The diagnostic
 * cites the full-run record beside the twenty-morning comparison, so it is carried unedited.
 */
function benchmarkView(score) {
  const view = {};
  for (const entry of score.benchmarks) {
    view[entry.key] = JSON.parse(JSON.stringify(entry));
  }
  return view;
}

function engineAnswerOf(runRow) {
  if (!runRow) throw new Error('a sampled morning has no run row');
  if ((runRow.outcome === 'allowed') !== (runRow.failed_checks.length === 0)) {
    throw new Error(
      `run row ${runRow.date}: allowed must be the same as an empty failed_checks, got ` +
      `${runRow.outcome} and ${JSON.stringify(runRow.failed_checks)}`
    );
  }
  return {
    outcome: runRow.outcome,
    direction: runRow.direction,
    band: runRow.band,
    net_score: runRow.net_score,
    trade: runRow.outcome === 'allowed',
    failed_checks: runRow.failed_checks,
    usable_signals: runRow.usable_signals,
    usable_families: runRow.usable_families,
    gate: runRow.gate,
    gate_value: runRow.gate_value,
    calendar_staged: runRow.calendar_staged
  };
}

function datasetSourceOf(seal) {
  return {
    series: EXPERIMENT.dataset_series,
    version: EXPERIMENT.dataset_version,
    seal_id: seal.seal_id,
    set_sha256: seal.set_sha256,
    sealed_on: seal.sealed_on,
    window: seal.window || null
  };
}
function outcomesOf(scoreRow, keys) {
  const outcomes = {};
  for (const key of keys) {
    const entry = scoreRow[key] || {};
    outcomes[key] = {
      move_pct: entry.move_pct === undefined ? null : entry.move_pct,
      market_direction: entry.market_direction === undefined ? null : entry.market_direction,
      result: entry.result === undefined ? null : entry.result
    };
  }
  return outcomes;
}

/**
 * The selection record: which twenty mornings were drawn, in which order, from which frame, and how
 * the engine and the market answered on each. This file is the public record of the experiment.
 */
function selectionOf({ picks, frame, frameTotals, score, run, seal }) {
  const runByDate = new Map(run.per_session.map(row => [row.date, row]));
  const benchmarks = benchmarkView(score);
  return {
    schema: 'usd-l1-llm-challenger-v1-selection',
    experiment: {
      id: EXPERIMENT.id,
      title: EXPERIMENT.title,
      status: EXPERIMENT.status,
      research_only: EXPERIMENT.research_only,
      built_on: EXPERIMENT.built_on,
      seed: EXPERIMENT.seed,
      benchmark: EXPERIMENT.benchmark,
      cohorts: EXPERIMENT.cohort_order,
      per_cohort: EXPERIMENT.per_cohort,
      sessions: EXPERIMENT.sessions,
      cutoff_local: EXPERIMENT.cutoff_local,
      engine: EXPERIMENT.engine
    },
    source: datasetSourceOf(seal),
    frame: {
      rule:
        'every morning of the sealed version 12 run on which the engine issued a direction, was not blocked, ' +
        'and the DXY outcome scored as a hit or a miss',
      sessions: frame.length,
      engine_miss: frameTotals.miss,
      engine_hit: frameTotals.hit
    },
    selection_rule: {
      rank: 'within each cohort, order candidates by sha256(seed|cohort|date) ascending and keep the ten lowest digests',
      blinding: 'order the twenty chosen mornings by sha256(seed|blinding|date) ascending and number them S01 to S20',
      seed: EXPERIMENT.seed
    },
    benchmarks,
    rows: picks.map(pick => ({
      session_id: pick.session_id,
      date: pick.row.date,
      cohort: pick.cohort,
      cohort_rank: pick.cohort_rank,
      cohort_digest: pick.cohort_digest,
      blinding_digest: pick.blinding_digest,
      engine: engineAnswerOf(runByDate.get(pick.row.date)),
      outcomes: outcomesOf(pick.row, Object.keys(benchmarks))
    }))
  };
}

/** The answer key the comparison node carries: the withheld half of the twenty mornings. */
function answerKeyOf({ picks, score, run, seal }) {
  const runByDate = new Map(run.per_session.map(row => [row.date, row]));
  const benchmarks = benchmarkView(score);
  const keys = Object.keys(benchmarks);
  return {
    schema: 'usd-l1-llm-challenger-v1-answer-key',
    experiment: {
      id: EXPERIMENT.id,
      title: EXPERIMENT.title,
      status: EXPERIMENT.status,
      benchmark: EXPERIMENT.benchmark,
      cohorts: EXPERIMENT.cohort_order,
      per_cohort: EXPERIMENT.per_cohort,
      sessions: EXPERIMENT.sessions
    },
    source: datasetSourceOf(seal),
    benchmarks,
    rows: picks.map(pick => Object.assign(
      {
        session_id: pick.session_id,
        date: pick.row.date,
        cohort: pick.cohort,
        cohort_rank: pick.cohort_rank,
        engine: engineAnswerOf(runByDate.get(pick.row.date))
      },
      outcomesOf(pick.row, keys)
    ))
  };
}

/** The blinded pack the workflow carries: the only input the model ever sees, plus the adjudication. */
function packOf({ picks, fieldsOf, archive, cutoffFor, rules, rulebook, seal }) {
  const fieldOrder = fieldsOf.supplied.map(entry => entry.field);
  const sessions = blindedSessionsOf({ picks, fieldsOf, archive, cutoffFor });
  assertBlinded(sessions, fieldOrder);
  const suppliedInSample = {};
  for (const field of fieldOrder) {
    suppliedInSample[field] = sessions.filter(session => session.observations[field] !== null).length;
  }
  return {
    schema: 'usd-l1-llm-challenger-v1-blinded-pack',
    experiment: {
      id: EXPERIMENT.id,
      title: EXPERIMENT.title,
      status: EXPERIMENT.status,
      research_only: EXPERIMENT.research_only,
      built_on: EXPERIMENT.built_on,
      seed: EXPERIMENT.seed,
      benchmark: EXPERIMENT.benchmark,
      cohorts: EXPERIMENT.cohort_order,
      per_cohort: EXPERIMENT.per_cohort,
      sessions: EXPERIMENT.sessions,
      cutoff_local: EXPERIMENT.cutoff_local,
      engine: EXPERIMENT.engine,
      dataset: datasetSourceOf(seal)
    },
    value_presentation: VALUE_PRESENTATION,
    band_scale: BAND_SCALE,
    field_order: fieldOrder,
    field_definitions: fieldDefinitionsOf(fieldsOf),
    supplied_in_sample: suppliedInSample,
    adjudicator: adjudicatorOf(rules, rulebook),
    sessions
  };
}

/**
 * Runs a Code node body the way n8n does: the body is a function body that ends in a `return`.
 * Used by the builder (to pin the prompt digests) and by the tests (to prove the shipped code runs).
 */
function runCodeNode(code, { input = [], nodes = {}, env = {} } = {}) {
  const itemsOf = name => {
    const items = nodes[name];
    if (!items) throw new Error(`no items were supplied for node ${name}`);
    return items;
  };
  const $input = {
    first: () => input[0] || { json: {} },
    all: () => input,
    last: () => input[input.length - 1] || { json: {} }
  };
  const $ = name => {
    const items = itemsOf(name);
    return {
      first: () => items[0] || { json: {} },
      all: () => items,
      last: () => items[items.length - 1]
    };
  };
  const body = new Function('$input', '$json', '$', '$env', 'console', `${code}\n`);
  return body($input, input[0] ? input[0].json : {}, $, env, console);
}

module.exports = {
  EXPERIMENT,
  BAND_SCALE,
  FORBIDDEN_BLIND_KEYS,
  SESSION_KEYS,
  FED_BIAS_KEYS,
  SHIFTS,
  BIASES,
  SESSION_ID_PATTERN,
  CALENDAR_DATE_PATTERN,
  VALUE_SIGNIFICANT_DIGITS,
  VALUE_PRESENTATION,
  sha256,
  sessionId,
  present,
  frameOf,
  cohortTotals,
  selectSample,
  fieldDefinitionsOf,
  blindedSessionsOf,
  assertBlinded,
  adjudicatorOf,
  benchmarkView,
  engineAnswerOf,
  datasetSourceOf,
  outcomesOf,
  selectionOf,
  answerKeyOf,
  packOf,
  runCodeNode
};
