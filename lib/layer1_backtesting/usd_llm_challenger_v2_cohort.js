'use strict';

/**
 * The 88-date cohort expansion of USD LLM Analysis Challenger V2: the design, the blinded payload and the
 * answer rows for the mornings of the Data Gatherer's five balanced 32/32 cohorts that no V2 assessment covers.
 *
 * The cohort manifest (`data/usd-layer1-inputs/usd-l1-cohort-manifest-v1.json`, built by the Data Gatherer on
 * 2026-12-27) names 88 mornings: the 64 already assessed in execution 8308, 16 mornings Astra V1 drew, and 8
 * mornings no Astra challenger has seen. Every one of the 88 is a morning of the frozen version 12 run on
 * which the engine issued a research direction and was not blocked.
 *
 * This module only *reads* that manifest and the sealed dataset version 12. It builds:
 *   - the blinded payload of the mornings that need a new assessment, by the identical field, age and blinding
 *     rules the V2 pack used, so a morning answered here is answered on the same evidence as the 64;
 *   - the reuse test: the payload of every one of the 64 purchased mornings, rebuilt from the sealed dataset,
 *     compared byte for byte with the session execution 8308 carried.
 *
 * Nothing here calls a model, writes a file or scores an outcome.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const challenger = require('./usd_llm_challenger_v2');
const v1 = require('./usd_llm_challenger_v1');

const COHORT = Object.freeze({
  id: 'USD-LLM-ANALYSIS-CHALLENGER-V2-COHORT',
  title: 'USD LLM Analysis Challenger V2 \u2014 88-date cohort expansion',
  status: 'DIAGNOSTIC_ONLY',
  research_only: true,
  built_on: '2026-12-27',
  // Committed so anyone can reproduce the blinding order. It is never sent to a model.
  seed: 'USD-LLM-ANALYSIS-CHALLENGER-V2-COHORT|h1-v12|2026-12-27',
  sample_tag: 'cohort-expansion',
  dataset_series: 'usd-l1-london-pit-conditional',
  dataset_version: 12,
  cutoff_local: '05:00 Europe/London',
  engine: 'USD Layer 1 intended 25-factor engine, dataset version 12',
  benchmark_order: Object.freeze(['DXY', 'EURUSD', 'XAUUSD', 'NAS100', 'BTCUSD']),
  manifest: Object.freeze({
    file: 'data/usd-layer1-inputs/usd-l1-cohort-manifest-v1.json',
    bytes: 132941,
    sha256: 'e27d4849b0968daa97304ab87587d83356eb7d8b233e58c08149ba366f272b9b',
    schema_version: 'usd-l1-cohort-manifest-v1',
    union_dates: 88,
    by_exposure: Object.freeze({ V2: 64, V1: 16, NEW: 8 }),
    cohorts: 10,
    per_cohort: 32
  }),
  // The one paid run this line holds: the 64 assessments the cohort expansion reuses.
  v2_run: Object.freeze({ execution_id: '8308', workflow_id: 'V43a5gWNOy585o74', paid_requests: 1 })
});

const V2_SELECTION = 'data/usd-layer1-inputs/usd-llm-challenger-v2-selection.json';
const V2_PACK = 'data/usd-layer1-inputs/usd-llm-challenger-v2-snapshots.json';
const V1_SELECTION = 'data/usd-layer1-inputs/usd-llm-challenger-v1-selection.json';

const MAX_OBSERVATION_AGE_BUSINESS_DAYS = 25;
// S01 to S98: the 88 mornings of the cohort frame, and room for a slightly wider sample without a new pattern.
const SESSION_ID_PATTERN = /^S(0[1-9]|[1-8][0-9]|9[0-8])$/;

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function sessionId(index) {
  return `S${String(index + 1).padStart(2, '0')}`;
}

function readJson(root, relative) {
  return JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8').replace(/^\uFEFF/, ''));
}

/**
 * The committed cohort manifest, verified against the pinned byte count and SHA-256, and checked for the
 * shape the design rests on: 88 union dates of the three exposure classes, ten cohorts of 32.
 */
function manifestOf(root = path.resolve(__dirname, '..', '..')) {
  const file = path.join(root, COHORT.manifest.file);
  if (!fs.existsSync(file)) throw new Error(`the cohort manifest is absent: ${COHORT.manifest.file}`);
  const buffer = fs.readFileSync(file);
  const digest = sha256(buffer);
  if (buffer.length !== COHORT.manifest.bytes || digest !== COHORT.manifest.sha256) {
    throw new Error(
      `the cohort manifest is ${buffer.length} B ${digest}, not the ${COHORT.manifest.bytes} B ${COHORT.manifest.sha256} this line pins`
    );
  }
  const manifest = JSON.parse(buffer.toString('utf8').replace(/^\uFEFF/, ''));
  if (manifest.schema_version !== COHORT.manifest.schema_version) {
    throw new Error(`the cohort manifest is schema ${manifest.schema_version}, not ${COHORT.manifest.schema_version}`);
  }
  const union = manifest.union_dates || [];
  if (union.length !== COHORT.manifest.union_dates) {
    throw new Error(`the cohort manifest holds ${union.length} union dates, not ${COHORT.manifest.union_dates}`);
  }
  const byExposure = {};
  for (const row of union) byExposure[row.exposure] = (byExposure[row.exposure] || 0) + 1;
  for (const key of Object.keys(COHORT.manifest.by_exposure)) {
    if (byExposure[key] !== COHORT.manifest.by_exposure[key]) {
      throw new Error(`the cohort manifest holds ${byExposure[key]} ${key} dates, not ${COHORT.manifest.by_exposure[key]}`);
    }
  }
  const cohorts = manifest.cohorts || {};
  const cohortNames = Object.keys(cohorts);
  if (cohortNames.length !== COHORT.manifest.cohorts) {
    throw new Error(`the cohort manifest holds ${cohortNames.length} cohorts, not ${COHORT.manifest.cohorts}`);
  }
  for (const name of cohortNames) {
    const dates = cohorts[name].dates || [];
    if (dates.length !== COHORT.manifest.per_cohort) {
      throw new Error(`cohort ${name} holds ${dates.length} dates, not ${COHORT.manifest.per_cohort}`);
    }
    for (const date of dates) {
      if (!union.some((row) => row.date === date)) throw new Error(`cohort ${name} names ${date}, which is not in the union`);
    }
  }
  return { manifest, bytes: buffer.length, sha256: digest };
}

/** The mornings the cohort frame needs a new assessment for: every union date that is not one of the 64 purchased. */
function newMorningsOf({ manifest, v2Dates, v1Dates }) {
  const purchased = new Set(v2Dates);
  const v1Seen = new Set(v1Dates);
  const rows = manifest.union_dates.filter((row) => !purchased.has(row.date));
  for (const row of rows) {
    const observed = v1Seen.has(row.date) ? 'V1' : 'NEW';
    if (row.exposure !== observed) {
      throw new Error(
        `the cohort manifest calls ${row.date} ${row.exposure}; the V1 selection ${v1Seen.has(row.date) ? 'does' : 'does not'} draw it`
      );
    }
  }
  return rows;
}

/** Orders the mornings by a committed digest and numbers them S01.. so a session number says nothing. */
function blindingOrderOf(dates, seed = COHORT.seed) {
  return dates
    .map((date) => ({ date, digest: sha256(`${seed}|blinding|${date}`) }))
    .sort((a, b) => a.digest.localeCompare(b.digest) || a.date.localeCompare(b.date));
}

/**
 * The blinded sessions of one pick list, by the identical rules the V2 pack used: the same fields in the same
 * order, the same twelve-significant-digit presentation, the same absent-field list, the same F8 label read at
 * the cut-off. `challenger.blindedSessionsOf` is the one implementation of that; nothing is restated here.
 */
function blindedSessionsOf({ picks, fieldsOf, archive, cutoffFor }) {
  return challenger.blindedSessionsOf({ picks, fieldsOf, archive, cutoffFor });
}

/**
 * The same blinding guard the V2 pack carries, applied to a pack of any count up to S98: whitelist keys, the
 * closed shift and bias vocabularies, a finite number or null with its age, and no calendar date anywhere.
 */
function assertBlindedSessions(sessions, fieldOrder, expected) {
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
    if (Object.keys(session).join(',') !== challenger.SESSION_KEYS.join(',')) {
      throw new Error(`${session.session_id} carries keys ${Object.keys(session).join(',')}`);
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
    if (Object.keys(bias).join(',') !== challenger.FED_BIAS_KEYS.join(',')) {
      throw new Error(`${session.session_id} fed_bias_at_cutoff carries keys ${Object.keys(bias).join(',')}`);
    }
    if (bias.available !== true) throw new Error(`${session.session_id} fed_bias_at_cutoff must be available`);
    if (!challenger.SHIFTS.includes(bias.shift)) throw new Error(`${session.session_id} fed_bias shift ${JSON.stringify(bias.shift)} is outside the vocabulary`);
    if (!challenger.BIASES.includes(bias.bias)) throw new Error(`${session.session_id} fed_bias bias ${JSON.stringify(bias.bias)} is outside the vocabulary`);
    if (typeof bias.score !== 'number' || !Number.isFinite(bias.score)) throw new Error(`${session.session_id} fed_bias score must be a number`);
    if (!Number.isInteger(bias.age_calendar_days) || bias.age_calendar_days < 0) {
      throw new Error(`${session.session_id} fed_bias age must be a whole number of days`);
    }
  });
  const forbidden = new Set(challenger.FORBIDDEN_BLIND_KEYS);
  const walk = (value, visit, at) => {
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
  };
  walk(sessions, (key, value, at) => {
    if (forbidden.has(key)) throw new Error(`a forbidden key ${key} survived at ${at}`);
    if (typeof value === 'string' && challenger.CALENDAR_DATE_PATTERN.test(value)) {
      throw new Error(`a calendar date survived in the string at ${at}`);
    }
  });
  if (challenger.CALENDAR_DATE_PATTERN.test(JSON.stringify(sessions))) {
    throw new Error('a calendar date survived somewhere in the blinded sessions');
  }
  return true;
}

/** The blinded pack of the cohort expansion: the mornings needing a new assessment and the adjudication whole. */
function packOf({ picks, fieldsOf, archive, cutoffFor, adjudication, rulebook, seal, leakage }) {
  const fieldOrder = fieldsOf.supplied.map((entry) => entry.field);
  const sessions = blindedSessionsOf({ picks, fieldsOf, archive, cutoffFor });
  assertBlindedSessions(sessions, fieldOrder, picks.length);
  const suppliedInSample = {};
  for (const field of fieldOrder) {
    suppliedInSample[field] = sessions.filter((session) => session.observations[field] !== null).length;
  }
  return {
    schema: 'usd-l1-llm-challenger-v2-blinded-pack',
    experiment: {
      id: COHORT.id,
      title: COHORT.title,
      status: COHORT.status,
      research_only: COHORT.research_only,
      built_on: COHORT.built_on,
      seed: COHORT.seed,
      sample: COHORT.sample_tag,
      cohorts: [COHORT.sample_tag],
      sessions: picks.length,
      cutoff_local: COHORT.cutoff_local,
      engine: COHORT.engine,
      covers: 'every morning of the 88-date cohort frame, each on the payload the engine run itself reads',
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

function datasetSourceOf(seal) {
  return {
    series: COHORT.dataset_series,
    version: COHORT.dataset_version,
    seal_id: seal.seal_id,
    set_sha256: seal.set_sha256,
    sealed_on: seal.sealed_on,
    window: seal.window || null
  };
}

/**
 * The reuse test, one row per purchased morning: the blinded session rebuilt from sealed version 12 (lookback over
 * the sealed session calendar, as the engine run reads it) against the session execution 8308 carried, by session
 * id. `identical` is a byte comparison of the two JSON strings; `differing_fields` names each field whose supplied
 * reading, age or absence is not the same, so a morning that cannot be reused says exactly why.
 */
function reuseOf({ rebuiltSessions, purchasedPack, selectionRows }) {
  const carried = new Map(purchasedPack.sessions.map((session) => [session.session_id, session]));
  if (carried.size !== purchasedPack.sessions.length) throw new Error('the purchased pack carries a duplicate session id');
  if (selectionRows.length !== rebuiltSessions.length) {
    throw new Error(`the V2 selection holds ${selectionRows.length} mornings and the rebuild ${rebuiltSessions.length}`);
  }
  const fieldOrder = Object.keys(rebuiltSessions[0].observations);
  return selectionRows
    .map((row, index) => {
      const rebuilt = rebuiltSessions[index];
      const travelled = carried.get(row.session_id);
      if (!travelled) throw new Error(`the purchased pack carries no ${row.session_id} for ${row.date}`);
      const differingFields = fieldOrder.filter((field) => {
        const here = rebuilt.observations[field];
        const there = travelled.observations[field];
        const sameValue = here === there || (typeof here === 'number' && typeof there === 'number' && here === there);
        const sameAge = rebuilt.observation_age_business_days[field] === travelled.observation_age_business_days[field];
        return !(sameValue && sameAge);
      });
      const here = JSON.stringify(rebuilt);
      const there = JSON.stringify(travelled);
      return {
        date: row.date,
        v2_session_id: row.session_id,
        rebuilt_session_sha256: sha256(here),
        purchased_session_sha256: sha256(there),
        identical: here === there,
        differing_fields: differingFields,
        reused: here === there
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** The outcome object of one morning on one benchmark, in the shape the sealed scoring uses. */
function outcomeEntry(entry) {
  return {
    move_pct: entry && entry.move_pct !== undefined ? entry.move_pct : null,
    market_direction: entry && entry.market_direction !== undefined ? entry.market_direction : null,
    result: entry && entry.result !== undefined ? entry.result : null
  };
}

module.exports = {
  COHORT,
  SESSION_ID_PATTERN,
  V2_SELECTION,
  V2_PACK,
  V1_SELECTION,
  sha256,
  sessionId,
  readJson,
  manifestOf,
  newMorningsOf,
  blindingOrderOf,
  blindedSessionsOf,
  assertBlindedSessions,
  packOf,
  datasetSourceOf,
  reuseOf,
  outcomeEntry
};
