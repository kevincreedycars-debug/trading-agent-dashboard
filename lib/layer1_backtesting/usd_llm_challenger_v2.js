'use strict';

/**
 * USD LLM Analysis Challenger V2: the research document, the sample, the blinded pack and the answer key.
 *
 * V2 asks the same kind of question as V1 of one language model on a fresh, prespecified set of sealed
 * mornings, but the payload no longer carries the frozen rulebook: in its place sits the research
 * programme's own final USD 25-factor adjudication, supplied whole. The model reaches its own read, its
 * own conviction, its own counter-narrative and its own trade answer; no vote rule, weight, deadband,
 * band lookup or trade formula is supplied and none is expected of it. The engine's own answer and
 * every later outcome stay withheld in the answer key.
 *
 * Everything here is deterministic: the adjudication identity, the sample, the redaction rule and the
 * answer key are functions of the committed research document, the sealed dataset and the frozen
 * configs. Nothing in this module calls a model, the network or the clock.
 *
 * Hard limits carried by this file:
 *   - the adjudication text is read from the repository and checked against the registered manifest by
 *     SHA-256 and byte count before it enters a prompt; a modified or missing document is refused;
 *   - the document is scanned for session-outcome leakage before it is packed: no calendar date
 *     (YYYY-MM-DD), no sealed session date, no engine answer key, no outcome word from the answer key;
 *   - a blinded session carries no date, no engine answer, no outcome and no balanced-sample flag;
 *     `assertBlinded` refuses a pack where a forbidden key or a calendar date appears;
 *   - the balanced primary sample (27 DXY engine hits and 27 seed-drawn DXY engine misses) is drawn from
 *     the committed seed before anything is paid for, and the extended sample is every one of the 64
 *     DXY-scored mornings V1 never touched.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const f8 = require('../../backtester/lib/usd_layer1_backtester/f8_fed_bias');
const v1 = require('./usd_llm_challenger_v1');

const EXPERIMENT = Object.freeze({
  id: 'USD-LLM-ANALYSIS-CHALLENGER-V2',
  title: 'USD LLM Analysis Challenger V2',
  status: 'DIAGNOSTIC_ONLY',
  research_only: true,
  built_on: '2026-12-27',
  // The seed is committed so anyone can reproduce the draw. It is never sent to a model.
  seed: 'USD-LLM-ANALYSIS-CHALLENGER-V2|h1-v12|2026-12-27',
  dataset_series: 'usd-l1-london-pit-conditional',
  dataset_version: 12,
  cutoff_local: '05:00 Europe/London',
  benchmark: 'DXY',
  cohorts: Object.freeze({ miss: 'engine_miss', hit: 'engine_hit' }),
  cohort_order: Object.freeze(['engine_miss', 'engine_hit']),
  // Extended sample: every DXY-scored morning of the sealed version 12 run that V1 did not use.
  sessions: 64,
  // Balanced primary sample: all 27 engine hits the pool holds plus 27 of its 37 engine misses, drawn by seed.
  balanced: Object.freeze({ per_cohort: 27, sessions: 54 }),
  v1_excluded: 20,
  engine: 'USD Layer 1 intended 25-factor engine, dataset version 12'
});

/**
 * The research document the payload carries whole: the final USD asset-level adjudication, stage 3 of 3,
 * dated 4 November 2026. Identity is registered in `data/research/usd-session/final-adjudication-manifest.json`
 * and pinned here by SHA-256 and byte count, so a substituted or edited document is refused.
 */
const ADJUDICATION = Object.freeze({
  document_id: 'USD_Asset_Level_Final_Adjudication_Stage3_2026-11-04',
  title: 'USD asset-level final adjudication \u2014 stage 3 of 3',
  repo_path: 'docs/research/final/usd/final-asset-analysis/USD_Asset_Level_Final_Adjudication_Stage3_2026-11-04.md',
  manifest_path: 'data/research/usd-session/final-adjudication-manifest.json',
  source_branch: 'research/usd-f2-stage1-20261103',
  source_commit: 'ce300a2c',
  registered_on: '2026-11-04',
  sha256: '7f71c76ff2f61db03be0b2ef2c4a13f4c4b1a03b496cc4a3fea73a266731ff76',
  bytes: 140703,
  lines: 780,
  prose_date: '4 November 2026'
});

// How the model is told to read the document. This is a reading instruction, not a summary of the
// research: the document itself is the research, and nothing about its verdicts is restated here.
const RESEARCH_READING = Object.freeze({
  what_it_is:
    'research_adjudication.text is the research programme\u2019s own final USD 25-factor adjudication, stage 3 of 3, ' +
    'supplied whole and unedited: its corrected final conclusions, its finding-by-finding decisions, the claims it ' +
    'accepts, rejects and leaves unresolved, its cross-factor and causal audit, its macro-regime and event coverage ' +
    'decisions, its sources and limits, the 182 factor probes, and the conditional candidate specification it ends with.',
  how_to_read_it:
    'It is research guidance and caveat, not a rule set and not a scoring recipe. Its own stated disposition is ' +
    'insufficient exact-session and incremental evidence with a conditional candidate specification blocked from ' +
    'execution (CONFIG_BLOCKED), and its parameters are unresolved. Weigh it as one analyst would weigh a ' +
    'colleague\u2019s research note: take what you judge sound, discount what you judge weak or double-counted, and ' +
    'do not try to execute any formula, weight or threshold it describes.',
  sections_index:
    'research_sections lists the field names this morning\u2019s dataset supplies under each factor id, with the ' +
    'adjudication\u2019s own section heading for that factor, so a reading can be joined to the document\u2019s own words.'
});

// The conviction scale is the analyst's own, not the frozen rulebook's band definition.
const CONVICTION_SCALE = Object.freeze({
  1: 'a slight lean you would not act on',
  2: 'a modest lean',
  3: 'a considered call',
  4: 'a strong call',
  5: 'as confident as this dataset allows'
});

const ABSTENTION_REASONS = Object.freeze(['conflicting_evidence', 'missing_inputs', 'no_clear_edge']);

// A key that would tell the model the morning's date, the engine's answer or the later outcome.
const FORBIDDEN_BLIND_KEYS = Object.freeze([
  'date', 'session_date', 'observed_at', 'observation_date', 'cutoff_at_utc', 'cutoff_utc',
  'cohort', 'cohort_rank', 'cohort_digest', 'blinding_digest', 'outcome', 'direction', 'band',
  'net_score', 'failed_checks', 'usable_signals', 'usable_families', 'gate', 'gate_value',
  'engine_v1', 'result', 'move_pct', 'market_direction', 'hit', 'miss', 'actual', 'trade',
  'balanced', 'balanced_reason', 'DXY', 'EURUSD', 'XAUUSD', 'NAS100', 'BTCUSD'
]);

const SESSION_KEYS = Object.freeze([
  'session_id', 'observations', 'observation_age_business_days', 'absent_fields',
  'release_calendar_staged', 'fed_bias_at_cutoff'
]);
const FED_BIAS_KEYS = Object.freeze(['available', 'shift', 'bias', 'score', 'age_calendar_days']);
const SHIFTS = Object.freeze(['no_change', 'hawkish_shift', 'dovish_shift']);
const BIASES = Object.freeze(['hawkish', 'dovish', 'neutral']);
const SESSION_ID_PATTERN = /^S(0[1-9]|[1-5][0-9]|6[0-4])$/;
const CALENDAR_DATE_PATTERN = /\b(19|20)\d{2}-\d{2}-\d{2}\b/;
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

/**
 * Reads the research adjudication from the repository and verifies it against both the registered
 * manifest and the pinned identity. A missing file, a different byte count, a different SHA-256 or a
 * manifest that names another document is refused: the prompt may only carry the registered research.
 */
function verifyAdjudication(root = path.resolve(__dirname, '..', '..')) {
  const manifestFile = path.join(root, ADJUDICATION.manifest_path);
  if (!fs.existsSync(manifestFile)) throw new Error(`the registered adjudication manifest is absent: ${ADJUDICATION.manifest_path}`);
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8').replace(/^\uFEFF/, ''));
  const output = manifest.output || {};
  if (output.repo_path !== ADJUDICATION.repo_path) throw new Error(`the manifest names ${output.repo_path}, not ${ADJUDICATION.repo_path}`);
  if (output.sha256 !== ADJUDICATION.sha256) throw new Error(`the manifest registers sha256 ${output.sha256}, not ${ADJUDICATION.sha256}`);
  if (output.bytes !== ADJUDICATION.bytes) throw new Error(`the manifest registers ${output.bytes} bytes, not ${ADJUDICATION.bytes}`);
  if (output.lines !== ADJUDICATION.lines) throw new Error(`the manifest registers ${output.lines} lines, not ${ADJUDICATION.lines}`);
  const file = path.join(root, ADJUDICATION.repo_path);
  if (!fs.existsSync(file)) throw new Error(`the adjudication document is absent: ${ADJUDICATION.repo_path}`);
  const buffer = fs.readFileSync(file);
  const digest = sha256(buffer);
  if (buffer.length !== ADJUDICATION.bytes) throw new Error(`the adjudication is ${buffer.length} bytes, not the registered ${ADJUDICATION.bytes}`);
  if (digest !== ADJUDICATION.sha256) throw new Error(`the adjudication is sha256 ${digest}, not the registered ${ADJUDICATION.sha256}`);
  const text = buffer.toString('utf8');
  const lines = text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
  if (lines !== ADJUDICATION.lines) throw new Error(`the adjudication is ${lines} lines, not the registered ${ADJUDICATION.lines}`);
  if (text.includes('\r')) throw new Error('the adjudication carries a carriage return; the registered bytes are LF-only');
  const headings = text.split('\n').filter(line => /^#{1,3} /.test(line)).map(line => line.replace(/^#+\s*/, ''));
  const factorSections = text.split('\n')
    .filter(line => /^### (live|risk|rates|fx|macro|calendar|data)\./.test(line))
    .map(line => line.slice(4).trim());
  return {
    document_id: ADJUDICATION.document_id,
    title: ADJUDICATION.title,
    repo_path: ADJUDICATION.repo_path,
    manifest_path: ADJUDICATION.manifest_path,
    source_branch: ADJUDICATION.source_branch,
    source_commit: ADJUDICATION.source_commit,
    registered_on: ADJUDICATION.registered_on,
    sha256: digest,
    bytes: buffer.length,
    lines,
    characters: text.length,
    prose_date: ADJUDICATION.prose_date,
    headings,
    factor_sections: factorSections,
    probes: (text.match(/^\| Q\d+ \|/gm) || []).length,
    text
  };
}

/**
 * Scans the research text for anything that could hand the model a sealed morning or its outcome.
 * The document is dated 4 November 2026 in prose and cites literature windows by year; it carries no
 * calendar date (YYYY-MM-DD), no sealed session date, no engine answer key and no outcome word from
 * the answer key. Anything else stops the build here rather than reach a prompt.
 */
function scanAdjudication(adjudication, sessionDates = []) {
  const text = adjudication.text;
  const lower = text.toLowerCase();
  const findings = {
    calendar_dates: (text.match(new RegExp(CALENDAR_DATE_PATTERN.source, 'g')) || []).length,
    session_dates_present: sessionDates.filter(date => text.includes(date)),
    forbidden_key_hits: FORBIDDEN_BLIND_KEYS.filter(key => new RegExp(`"${key}"\\s*:`).test(text)),
    answer_key_words: ['engine_hit', 'engine_miss', 'answer_key', 'sealed dataset', 'h1-v12', 'dataset version 12']
      .filter(word => lower.includes(word.toLowerCase())),
    verdict_word_occurrences: (text.match(/\boutcome\b/gi) || []).length
  };
  const clean =
    findings.calendar_dates === 0 &&
    findings.session_dates_present.length === 0 &&
    findings.forbidden_key_hits.length === 0 &&
    findings.answer_key_words.length === 0;
  if (!clean) {
    throw new Error(
      'the research adjudication carries something that could leak a sealed morning: ' +
      JSON.stringify({
        calendar_dates: findings.calendar_dates,
        session_dates: findings.session_dates_present,
        keys: findings.forbidden_key_hits,
        words: findings.answer_key_words
      })
    );
  }
  return findings;
}

/** The 84-morning frame: every morning the engine called, was not blocked, and DXY scored as a hit or a miss. */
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
 * Draws the V2 sample from the frame V1 used, excluding every V1 morning by date:
 *
 *   - extended sample: every DXY-scored morning of the frame that V1 did not use (64: 27 engine hits
 *     and 37 engine misses);
 *   - balanced primary sample: all 27 engine hits the pool holds, plus the 27 engine misses with the
 *     lowest sha256(seed|balanced_miss|date) digests, so the primary sample is 27 engine hits and 27
 *     engine misses and the draw depends on the seed alone (54 mornings);
 *   - blinding: all 64 mornings are ordered by sha256(seed|blinding|date) and numbered S01 to S64, so a
 *     session number says nothing about the engine's result, the balanced sample or the calendar.
 */
function selectSample(score, v1Dates) {
  const benchmark = EXPERIMENT.benchmark;
  const frame = frameOf(score, benchmark);
  const excluded = new Set(Array.from(v1Dates || []));
  if (excluded.size !== EXPERIMENT.v1_excluded) {
    throw new Error(`the V1 selection must exclude ${EXPERIMENT.v1_excluded} mornings, got ${excluded.size}`);
  }
  const pool = frame.filter(row => !excluded.has(row.date));
  const totals = cohortTotals(pool, benchmark);
  if (pool.length !== EXPERIMENT.sessions || totals.hit !== 27 || totals.miss !== 37) {
    throw new Error(`the untested pool must be 64 mornings of 27 hits and 37 misses, got ${pool.length} of ${totals.hit} and ${totals.miss}`);
  }
  const missesRanked = pool
    .filter(row => row[benchmark].result === 'miss')
    .map(row => ({ row, digest: sha256(`${EXPERIMENT.seed}|balanced_miss|${row.date}`) }))
    .sort((a, b) => a.digest.localeCompare(b.digest) || a.row.date.localeCompare(b.row.date));
  if (missesRanked.length < EXPERIMENT.balanced.per_cohort) {
    throw new Error(`only ${missesRanked.length} engine misses in the pool, need ${EXPERIMENT.balanced.per_cohort}`);
  }
  const drawnMisses = missesRanked.slice(0, EXPERIMENT.balanced.per_cohort);
  const drawnMissDates = new Set(drawnMisses.map(entry => entry.row.date));
  const digestByDate = new Map(missesRanked.map(entry => [entry.row.date, entry.digest]));

  const picks = pool
    .map(row => {
      const cohort = EXPERIMENT.cohorts[row[benchmark].result];
      const balanced = cohort === 'engine_hit' || drawnMissDates.has(row.date);
      return {
        row,
        cohort,
        balanced,
        balanced_reason: cohort === 'engine_hit' ? 'engine_hit' : (balanced ? 'seed_draw' : 'not_drawn'),
        balanced_digest: digestByDate.get(row.date) || null,
        blinding_digest: sha256(`${EXPERIMENT.seed}|blinding|${row.date}`)
      };
    })
    .sort((a, b) => a.blinding_digest.localeCompare(b.blinding_digest) || a.row.date.localeCompare(b.row.date));
  picks.forEach((pick, index) => {
    pick.session_id = sessionId(index);
  });
  if (picks.length !== EXPERIMENT.sessions) throw new Error(`the extended sample must hold ${EXPERIMENT.sessions} mornings, drew ${picks.length}`);
  const balancedCount = picks.filter(pick => pick.balanced).length;
  if (balancedCount !== EXPERIMENT.balanced.sessions) throw new Error(`the balanced sample must hold ${EXPERIMENT.balanced.sessions} mornings, drew ${balancedCount}`);
  return {
    seed: EXPERIMENT.seed,
    frame,
    frame_totals: cohortTotals(frame, benchmark),
    excluded_v1: Array.from(excluded).sort(),
    pool,
    pool_totals: totals,
    balanced_dates: picks.filter(pick => pick.balanced).map(pick => pick.row.date).sort(),
    picks
  };
}

/** The blinded mornings of a pick list: the same fields, the same order and the same guards as V1. */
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

/**
 * Refuses a pack that could leak the morning to the model: whitelist keys, closed vocabulary, no date.
 *
 * `expected` is the number of mornings the pack must carry: the 64 of the V2 pack when it is not given, and
 * the count a caller names when the same guard is applied to another sample (the cohort expansion pack).
 */
function assertBlinded(sessions, fieldOrder, expected = EXPERIMENT.sessions) {
  if (!Array.isArray(sessions) || sessions.length !== expected) {
    const got = Array.isArray(sessions) ? sessions.length : typeof sessions;
    throw new Error(`the blinded pack must hold ${expected} sessions, got ${got}`);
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
  walk(sessions, (key, value, at) => {
    if (forbidden.has(key)) throw new Error(`a forbidden key ${key} survived at ${at}`);
    if (typeof value === 'string' && CALENDAR_DATE_PATTERN.test(value)) throw new Error(`a calendar date survived in the string at ${at}`);
  });
  if (CALENDAR_DATE_PATTERN.test(JSON.stringify(sessions))) {
    throw new Error('a calendar date survived somewhere in the blinded sessions');
  }
  return true;
}

/**
 * The join between the dataset's field names and the adjudication's own factor sections: one row per
 * factor id, listing the supplied fields the factor rulebook binds to it and the document's own
 * heading for that factor. Derived from the rulebook's rows, never typed by hand; the USD/JPY
 * one-session mirror is the other half of the session-momentum pair.
 */
function researchSectionsOf(rulebook, fieldOrder) {
  const supplied = new Set(fieldOrder);
  const rows = (rulebook && rulebook.rows) || [];
  if (rows.length !== 25) throw new Error(`the factor rulebook must carry 25 rows, got ${rows.length}`);
  return rows.map(row => {
    const fields = (row.inputs || []).filter(field => supplied.has(field));
    if (row.id === 'fx.usd-session-momentum' && supplied.has('fx_usdjpy_momentum_1s_pct') && !fields.includes('fx_usdjpy_momentum_1s_pct')) {
      fields.push('fx_usdjpy_momentum_1s_pct');
    }
    return { factor_id: row.id, fields: fields.slice(), section_heading: `### ${row.id}` };
  });
}

/** The blinded pack the workflow carries: the only input the model ever sees, plus the research document. */
function packOf({ picks, fieldsOf, archive, cutoffFor, adjudication, rulebook, seal }) {
  const fieldOrder = fieldsOf.supplied.map(entry => entry.field);
  const sessions = blindedSessionsOf({ picks, fieldsOf, archive, cutoffFor });
  assertBlinded(sessions, fieldOrder);
  const leakage = scanAdjudication(adjudication, picks.map(pick => pick.row.date));
  const suppliedInSample = {};
  for (const field of fieldOrder) {
    suppliedInSample[field] = sessions.filter(session => session.observations[field] !== null).length;
  }
  return {
    schema: 'usd-l1-llm-challenger-v2-blinded-pack',
    experiment: {
      id: EXPERIMENT.id,
      title: EXPERIMENT.title,
      status: EXPERIMENT.status,
      research_only: EXPERIMENT.research_only,
      built_on: EXPERIMENT.built_on,
      seed: EXPERIMENT.seed,
      benchmark: EXPERIMENT.benchmark,
      cohorts: EXPERIMENT.cohort_order,
      sessions: EXPERIMENT.sessions,
      balanced_primary: { sessions: EXPERIMENT.balanced.sessions, per_cohort: EXPERIMENT.balanced.per_cohort },
      cutoff_local: EXPERIMENT.cutoff_local,
      engine: EXPERIMENT.engine,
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
      reading: RESEARCH_READING,
      leakage_scan: leakage,
      text: adjudication.text
    },
    value_presentation: VALUE_PRESENTATION,
    conviction_scale: CONVICTION_SCALE,
    abstention_reasons: ABSTENTION_REASONS,
    field_order: fieldOrder,
    field_definitions: v1.fieldDefinitionsOf(fieldsOf),
    research_sections: researchSectionsOf(rulebook, fieldOrder),
    supplied_in_sample: suppliedInSample,
    sessions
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

/** The benchmark dictionary: the four sealed benchmarks plus BTC/USD from the accepted Phase 22 series. */
function benchmarksOf(score, phase22) {
  const view = {};
  for (const entry of score.benchmarks) {
    view[entry.key] = JSON.parse(JSON.stringify(entry));
  }
  const btc = phase22 && phase22.condition_2_btcusd ? phase22.condition_2_btcusd : null;
  if (!btc) throw new Error('the Phase 22 outcome and execution results carry no BTC/USD benchmark');
  view.BTCUSD = {
    key: btc.key,
    label: btc.label,
    instrument: btc.instrument,
    is_official_benchmark: btc.is_official_benchmark,
    usd_bullish_predicts: btc.usd_bullish_predicts,
    flat_band_pct: btc.flat_band_pct,
    flat_band_source: btc.flat_band_source,
    read: btc.read,
    note: btc.note,
    source: 'data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json#condition_2_btcusd (Phase 22, accepted 2026-12-27)'
  };
  return view;
}

/** One benchmark's outcome for one morning, in the same shape the sealed scoring uses. */
function outcomeEntry(entry) {
  return {
    move_pct: entry && entry.move_pct !== undefined ? entry.move_pct : null,
    market_direction: entry && entry.market_direction !== undefined ? entry.market_direction : null,
    result: entry && entry.result !== undefined ? entry.result : null
  };
}

function outcomesOf(row, keys, btcByDate) {
  const outcomes = {};
  for (const key of keys) {
    outcomes[key] = key === 'BTCUSD'
      ? outcomeEntry(btcByDate ? btcByDate.get(row.date) : null)
      : outcomeEntry(row[key]);
  }
  return outcomes;
}

/** The blinded answer key the compare node carries; it never reaches the model or any other node. */
function answerKeyOf({ picks, score, run, seal, phase22, ladderEligible, adjudication }) {
  const runByDate = new Map(run.per_session.map(row => [row.date, row]));
  const benchmarks = benchmarksOf(score, phase22);
  const keys = Object.keys(benchmarks);
  const btcByDate = new Map((phase22.condition_2_btcusd.per_session || []).map(entry => [entry.date, entry]));
  const ladder = new Set(ladderEligible || []);
  return {
    schema: 'usd-l1-llm-challenger-v2-answer-key',
    experiment: {
      id: EXPERIMENT.id,
      title: EXPERIMENT.title,
      status: EXPERIMENT.status,
      benchmark: EXPERIMENT.benchmark,
      cohorts: EXPERIMENT.cohort_order,
      sessions: EXPERIMENT.sessions,
      balanced_primary: { sessions: EXPERIMENT.balanced.sessions, per_cohort: EXPERIMENT.balanced.per_cohort }
    },
    source: datasetSourceOf(seal),
    adjudication: adjudication
      ? {
          document_id: adjudication.document_id,
          repo_path: adjudication.repo_path,
          source_commit: adjudication.source_commit,
          registered_on: adjudication.registered_on,
          sha256: adjudication.sha256,
          bytes: adjudication.bytes,
          lines: adjudication.lines
        }
      : null,
    benchmarks,
    l2l: {
      ladder_rule:
        'a session may be priced only by the latest archived snapshot stamped before its 05:00 London start; the ' +
        'archived ladder prices 41 sessions, 2026-10-05 to 2026-11-30, and no other session is priced',
      eligible_sessions: (ladderEligible || []).slice(),
      engine_called_in_ladder_window: (score.per_session || [])
        .filter(row => ladder.has(row.date) && row.direction && row.direction !== 'NO_CALL' && row.outcome !== 'blocked')
        .map(row => row.date)
        .sort(),
      note:
        'the two L2L mechanics tests need the Phase 22 bid/ask five-minute tapes, which stay in the private research ' +
        'store and never enter this workflow; the compare node reports the overlap and the offline export script ' +
        'runs the identical mechanics for both models'
    },
    rows: picks.map(pick => Object.assign(
      {
        session_id: pick.session_id,
        date: pick.row.date,
        cohort: pick.cohort,
        balanced: pick.balanced,
        balanced_reason: pick.balanced_reason,
        ladder_eligible: ladder.has(pick.row.date),
        engine: engineAnswerOf(runByDate.get(pick.row.date))
      },
      outcomesOf(pick.row, keys, btcByDate)
    ))
  };
}

function engineAnswerOf(runRow) {
  return v1.engineAnswerOf(runRow);
}

/**
 * The selection record: which mornings were drawn, in which blinded order, which are in the balanced
 * primary sample, and how the engine and the five markets answered on each. Public record of the design.
 */
function selectionOf({ picks, frame, frameTotals, pool, poolTotals, excludedV1, score, run, seal, phase22, ladderEligible }) {
  const runByDate = new Map(run.per_session.map(row => [row.date, row]));
  const benchmarks = benchmarksOf(score, phase22);
  const keys = Object.keys(benchmarks);
  const btcByDate = new Map((phase22.condition_2_btcusd.per_session || []).map(entry => [entry.date, entry]));
  const ladder = new Set(ladderEligible || []);
  return {
    schema: 'usd-l1-llm-challenger-v2-selection',
    experiment: {
      id: EXPERIMENT.id,
      title: EXPERIMENT.title,
      status: EXPERIMENT.status,
      research_only: EXPERIMENT.research_only,
      built_on: EXPERIMENT.built_on,
      seed: EXPERIMENT.seed,
      benchmark: EXPERIMENT.benchmark,
      cohorts: EXPERIMENT.cohort_order,
      sessions: EXPERIMENT.sessions,
      balanced_primary: { sessions: EXPERIMENT.balanced.sessions, per_cohort: EXPERIMENT.balanced.per_cohort },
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
    exclusion: {
      rule: 'every morning V1 drew is excluded by date, read from data/usd-layer1-inputs/usd-llm-challenger-v1-selection.json',
      sessions: excludedV1.length,
      dates: excludedV1.slice()
    },
    untested_pool: { sessions: pool.length, engine_miss: poolTotals.miss, engine_hit: poolTotals.hit },
    selection_rule: {
      extended: 'every morning of the untested pool; ranked and numbered only for blinding',
      balanced:
        'all 27 engine hits the pool holds plus the 27 engine misses with the lowest sha256(seed|balanced_miss|date) digests',
      blinding: 'order all 64 chosen mornings by sha256(seed|blinding|date) ascending and number them S01 to S64',
      seed: EXPERIMENT.seed
    },
    benchmarks,
    l2l: {
      ladder_eligible_sessions: (ladderEligible || []).slice(),
      sessions_in_sample_ladder_eligible: picks
        .filter(pick => ladder.has(pick.row.date))
        .map(pick => ({ session_id: pick.session_id, date: pick.row.date })),
      note: 'the archived ladder prices 41 sessions; the overlap with this sample is named here and simulated offline'
    },
    rows: picks.map(pick => Object.assign(
      {
        session_id: pick.session_id,
        date: pick.row.date,
        cohort: pick.cohort,
        balanced: pick.balanced,
        balanced_reason: pick.balanced_reason,
        balanced_digest: pick.balanced_digest,
        blinding_digest: pick.blinding_digest,
        ladder_eligible: ladder.has(pick.row.date),
        engine: engineAnswerOf(runByDate.get(pick.row.date))
      },
      outcomesOf(pick.row, keys, btcByDate)
    ))
  };
}

module.exports = {
  EXPERIMENT,
  ADJUDICATION,
  RESEARCH_READING,
  CONVICTION_SCALE,
  ABSTENTION_REASONS,
  FORBIDDEN_BLIND_KEYS,
  SESSION_KEYS,
  FED_BIAS_KEYS,
  SHIFTS,
  BIASES,
  SESSION_ID_PATTERN,
  CALENDAR_DATE_PATTERN,
  VALUE_PRESENTATION,
  sha256,
  sessionId,
  verifyAdjudication,
  scanAdjudication,
  frameOf,
  cohortTotals,
  selectSample,
  blindedSessionsOf,
  assertBlinded,
  researchSectionsOf,
  packOf,
  benchmarksOf,
  answerKeyOf,
  selectionOf,
  runCodeNode: v1.runCodeNode
};
