'use strict';

/**
 * The second, separate blinded comparison for USD LLM Analysis Challenger V2: all 41 sessions the
 * archived pre-session ladder can price (2026-10-05 to 2026-11-30), prepared, not yet run.
 *
 * Why a second comparison: conditions C and D of V2 could only be simulated on the two V2 mornings
 * that fall inside the ladder window, which is an integration check and not a performance reading.
 * The owner asked for a comparison over all 41 ladder-eligible sessions, with the previous sample
 * exposure named, with identical execution mechanics, levels and bid/ask data for both engines, and
 * with the standalone unfiltered L2L strategy as the control.
 *
 * What this module fixes before any request is made:
 *   - the sample: the 41 dates `sessions_eligible_for_all_four_list` of the accepted Phase 22 results;
 *   - the blinding: a new seed and a new id space, L01 to L41, ordered by sha256(seed|blinding|date);
 *   - the exposure map: which of the 41 an earlier language-model request already carried (V1's 20
 *     mornings: one, 2026-11-02; V2's 64 mornings: two, 2026-10-05 and 2026-11-06), and that the
 *     engine's own answer and outcome are published for all 41;
 *   - the mechanics: the same module (`usd_llm_challenger_v2_l2l.js`), the same rules, arming and side
 *     rule, the same archived ladder and the same Phase 22 bid/ask tapes for both models;
 *   - the control: the accepted Phase 22 headline, direction both, no model assessment, 41 sessions.
 *
 * Research only. Nothing here calls a model, reads a private tape or writes outside this repository.
 */

const challenger = require('./usd_llm_challenger_v2');
const v1 = require('./usd_llm_challenger_v1');

const SPEC = Object.freeze({
  id: 'USD-LLM-ANALYSIS-CHALLENGER-V2-LADDER',
  title: 'USD LLM Analysis Challenger V2 - 41-session ladder comparison',
  status: 'PREPARED_NOT_EXECUTED',
  research_only: true,
  built_on: '2026-12-27',
  seed: 'USD-LLM-ANALYSIS-CHALLENGER-V2-LADDER|h1-v12|2026-12-27',
  dataset_series: challenger.EXPERIMENT.dataset_series,
  dataset_version: challenger.EXPERIMENT.dataset_version,
  cutoff_local: challenger.EXPERIMENT.cutoff_local,
  benchmark: challenger.EXPERIMENT.benchmark,
  sessions: 41,
  id_prefix: 'L',
  first_session: '2026-10-05',
  last_session: '2026-11-30',
  cohorts: challenger.EXPERIMENT.cohorts,
  cohort_order: challenger.EXPERIMENT.cohort_order,
  engine: challenger.EXPERIMENT.engine,
  l2l_control: 'the accepted Phase 22 run, direction both, arming first_per_pair, 41 sessions, no model assessment'
});

const SESSION_ID_PATTERN = /^L(0[1-9]|[1-3][0-9]|4[01])$/;

function sessionId(index) {
  return `${SPEC.id_prefix}${String(index + 1).padStart(2, '0')}`;
}

function datasetSourceOf(seal) {
  return {
    series: SPEC.dataset_series,
    version: SPEC.dataset_version,
    seal_id: seal.seal_id,
    set_sha256: seal.set_sha256,
    sealed_on: seal.sealed_on,
    window: seal.window || null
  };
}

/**
 * The 41 ladder-eligible mornings in blinded order, with the exposure each one carries.
 * Exposure is a fact about the language-model samples, never about the engine: the engine's own
 * answer and DXY outcome are published for all 41 in the accepted Phase 22 and executable records.
 *
 * @param {object} input
 * @param {object} input.score the sealed version 12 scoring record
 * @param {string[]} input.ladderEligible the 41 session dates, read from the Phase 22 results
 * @param {string[]} input.v1Dates the 20 dates of the V1 challenger's sample
 * @param {Array<{session_id: string, date: string}>} input.v2Rows the 64 rows of the V2 selection record
 */
function selectLadderSample({ score, ladderEligible, v1Dates, v2Rows }) {
  const dates = Array.from(ladderEligible || []).slice().sort();
  if (dates.length !== SPEC.sessions) {
    throw new Error(`the archived ladder must price ${SPEC.sessions} sessions, got ${dates.length}`);
  }
  if (dates[0] !== SPEC.first_session || dates[dates.length - 1] !== SPEC.last_session) {
    throw new Error(`the ladder window must run ${SPEC.first_session} to ${SPEC.last_session}, got ${dates[0]} to ${dates[dates.length - 1]}`);
  }
  const byDate = new Map((score.per_session || []).map(row => [row.date, row]));
  const v1Set = new Set(Array.from(v1Dates || []));
  if (v1Set.size !== challenger.EXPERIMENT.v1_excluded) {
    throw new Error(`the V1 sample must hold ${challenger.EXPERIMENT.v1_excluded} mornings, got ${v1Set.size}`);
  }
  const v2ByDate = new Map((v2Rows || []).map(row => [row.date, row.session_id]));
  if (v2ByDate.size !== challenger.EXPERIMENT.sessions) {
    throw new Error(`the V2 selection must hold ${challenger.EXPERIMENT.sessions} mornings, got ${v2ByDate.size}`);
  }
  const picks = dates
    .map(date => {
      const row = byDate.get(date);
      if (!row) throw new Error(`the sealed score carries no row for the ladder session ${date}`);
      return {
        row,
        date,
        blinding_digest: challenger.sha256(`${SPEC.seed}|blinding|${date}`),
        engine_direction: row.direction,
        engine_band: row.band === undefined ? null : row.band,
        engine_outcome: row.outcome,
        engine_called: Boolean(row.direction) && row.direction !== 'NO_CALL' && row.outcome !== 'blocked',
        exposed_v1: v1Set.has(date),
        exposed_v2_session_id: v2ByDate.get(date) || null
      };
    })
    .sort((a, b) => a.blinding_digest.localeCompare(b.blinding_digest) || a.date.localeCompare(b.date));
  picks.forEach((pick, index) => {
    pick.session_id = sessionId(index);
  });
  const seen = new Set();
  for (const pick of picks) {
    if (!SESSION_ID_PATTERN.test(pick.session_id)) throw new Error(`bad ladder session id ${pick.session_id}`);
    if (seen.has(pick.session_id)) throw new Error(`duplicate ladder session id ${pick.session_id}`);
    seen.add(pick.session_id);
  }
  const exposedV1 = picks.filter(pick => pick.exposed_v1).map(pick => pick.date).sort();
  const exposedV2 = picks
    .filter(pick => pick.exposed_v2_session_id)
    .map(pick => ({ session_id: pick.exposed_v2_session_id, date: pick.date }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const exposedUnion = Array.from(
    new Set(picks.filter(pick => pick.exposed_v1 || pick.exposed_v2_session_id).map(pick => pick.date))
  ).sort();
  const calledDates = picks.filter(pick => pick.engine_called).map(pick => pick.date).sort();
  return {
    seed: SPEC.seed,
    dates,
    picks,
    exposure: {
      rule:
        'a morning counts as exposed when an earlier language-model request in this programme already carried it: ' +
        'the V1 challenger\u2019s 20-morning sample or the V2 challenger\u2019s 64-morning sample. The engine\u2019s own ' +
        'answer and DXY outcome are published for all 41 sessions in the accepted Phase 22 and executable records ' +
        'and are not counted as language-model exposure.',
      v1_sample_dates: exposedV1,
      v1_sample_count: exposedV1.length,
      v2_sample_sessions: exposedV2,
      v2_sample_count: exposedV2.length,
      exposed_union_dates: exposedUnion,
      exposed_count: exposedUnion.length,
      fresh_count: picks.length - exposedUnion.length,
      engine_called_dates: calledDates,
      engine_called_count: calledDates.length
    }
  };
}

function walk(value, visit, at = '') {
  if (Array.isArray(value)) {
    value.forEach((item, index) => walk(item, visit, `${at}[${index}]`));
    return;
  }
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) {
      visit(key, value[key], at);
      walk(value[key], visit, `${at}.${key}`);
    }
  }
}

/** Refuses a ladder pack that could leak a morning: whitelist keys, closed vocabulary, no calendar date. */
function assertBlinded(sessions, fieldOrder) {
  if (!Array.isArray(sessions) || sessions.length !== SPEC.sessions) {
    const got = Array.isArray(sessions) ? sessions.length : typeof sessions;
    throw new Error(`the blinded ladder pack must hold ${SPEC.sessions} sessions, got ${got}`);
  }
  sessions.forEach((session, index) => {
    if (!SESSION_ID_PATTERN.test(session.session_id) || session.session_id !== sessionId(index)) {
      throw new Error(`ladder session ${index} must be ${sessionId(index)}, got ${JSON.stringify(session.session_id)}`);
    }
    if (Object.keys(session).join(',') !== challenger.SESSION_KEYS.join(',')) {
      throw new Error(`${session.session_id} carries keys ${Object.keys(session).join(',')}, expected ${challenger.SESSION_KEYS.join(',')}`);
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
      if (!Number.isInteger(age) || age < 0 || age > 25) {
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
    if (Object.keys(bias).join(',') !== challenger.FED_BIAS_KEYS.join(',')) {
      throw new Error(`${session.session_id} fed_bias_at_cutoff carries keys ${Object.keys(bias).join(',')}`);
    }
    if (bias.available !== true) throw new Error(`${session.session_id} fed_bias_at_cutoff must be available`);
    if (!challenger.SHIFTS.includes(bias.shift)) throw new Error(`${session.session_id} fed_bias shift is outside the vocabulary`);
    if (!challenger.BIASES.includes(bias.bias)) throw new Error(`${session.session_id} fed_bias bias is outside the vocabulary`);
  });
  const forbidden = new Set(challenger.FORBIDDEN_BLIND_KEYS);
  walk(sessions, (key, value, at) => {
    if (forbidden.has(key)) throw new Error(`a forbidden key ${key} survived at ${at}`);
    if (typeof value === 'string' && challenger.CALENDAR_DATE_PATTERN.test(value)) {
      throw new Error(`a calendar date survived in the string at ${at}`);
    }
  });
  if (challenger.CALENDAR_DATE_PATTERN.test(JSON.stringify(sessions))) {
    throw new Error('a calendar date survived somewhere in the blinded ladder sessions');
  }
  return true;
}

/** The blinded ladder mornings: the same fields, the same order and the same guards as V1 and V2. */
function blindedSessionsOf({ picks, fieldsOf, archive, cutoffFor, f8 }) {
  const order = fieldsOf.supplied.map(entry => entry.field);
  return picks.map(pick => {
    const date = pick.date;
    const supplied = fieldsOf.fields.get(date) || {};
    const meta = new Map((fieldsOf.meta.get(date) || []).map(entry => [entry[0], entry]));
    const calendar = fieldsOf.calendar.get(date) || null;
    const cutoff = cutoffFor(date);
    const cutoffUtc = cutoff && cutoff.session ? cutoff.session.cutoff_at_utc : null;
    if (!cutoffUtc) throw new Error(`no session cut-off for the ladder session ${date}`);
    const label = f8.labelAsOf(archive, { cutoffUtc });
    if (!label || label.available !== true) throw new Error(`the F8 label is not available at the cut-off for the ladder session ${date}`);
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
      observations[field] = v1.present(value);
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

/** The blinded pack a ladder request would carry: the 41 mornings and the same research document whole. */
function packOf({ picks, fieldsOf, archive, cutoffFor, adjudication, rulebook, seal, f8 }) {
  const fieldOrder = fieldsOf.supplied.map(entry => entry.field);
  const sessions = blindedSessionsOf({ picks, fieldsOf, archive, cutoffFor, f8 });
  assertBlinded(sessions, fieldOrder);
  const leakage = challenger.scanAdjudication(adjudication, picks.map(pick => pick.date));
  const suppliedInSample = {};
  for (const field of fieldOrder) {
    suppliedInSample[field] = sessions.filter(session => session.observations[field] !== null).length;
  }
  return {
    schema: 'usd-l1-llm-challenger-v2-ladder-blinded-pack',
    experiment: {
      id: SPEC.id,
      title: SPEC.title,
      status: SPEC.status,
      research_only: SPEC.research_only,
      built_on: SPEC.built_on,
      seed: SPEC.seed,
      benchmark: SPEC.benchmark,
      cohorts: SPEC.cohort_order,
      sessions: SPEC.sessions,
      session_ids: `${sessionId(0)} to ${sessionId(SPEC.sessions - 1)}`,
      cutoff_local: SPEC.cutoff_local,
      engine: SPEC.engine,
      balanced_primary: null,
      dataset: datasetSourceOf(seal)
    },
    research_adjudication: {
      document_id: adjudication.document_id,
      title: adjudication.title,
      identity: {
        repo_path: adjudication.repo_path,
        source_branch: adjudication.source_branch,
        source_commit: adjudication.source_commit,
        registered_on: adjudication.registered_on,
        registered_on_prose: adjudication.prose_date,
        sha256: adjudication.sha256,
        bytes: adjudication.bytes,
        lines: adjudication.lines
      },
      reading: challenger.RESEARCH_READING,
      leakage_scan: leakage,
      text: adjudication.text
    },
    value_presentation: challenger.VALUE_PRESENTATION,
    conviction_scale: challenger.CONVICTION_SCALE,
    abstention_reasons: challenger.ABSTENTION_REASONS,
    field_order: fieldOrder,
    field_definitions: v1.fieldDefinitionsOf(fieldsOf),
    research_sections: challenger.researchSectionsOf(rulebook, fieldOrder),
    supplied_in_sample: suppliedInSample,
    sessions
  };
}

/** The standalone unfiltered L2L strategy, quoted from the accepted Phase 22 headline, as the control. */
function controlOf(phase22) {
  const headline = phase22 && phase22.headline && phase22.headline.l2l;
  if (!headline) throw new Error('the Phase 22 results carry no headline.l2l block for the control');
  return {
    what:
      'the standalone unfiltered L2L strategy: the accepted Phase 22 run over the same 41 ladder-eligible ' +
      'sessions with direction both, arming first_per_pair, the archived pre-session ladder and the FTMO ' +
      'bid/ask tapes, and no model assessment of any kind. It is the control the two filtered arms are read against.',
    source: 'data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json#headline.l2l',
    primary: headline.primary,
    alternative: headline.alternative,
    note:
      'the control is a measurement of the mechanics alone. A filtered arm that trails it has been made worse by ' +
      'the filter; a filtered arm that leads it on 41 sessions holds one small sample, not an edge.'
  };
}

module.exports = {
  SPEC,
  SESSION_ID_PATTERN,
  sessionId,
  datasetSourceOf,
  selectLadderSample,
  assertBlinded,
  blindedSessionsOf,
  packOf,
  controlOf
};
