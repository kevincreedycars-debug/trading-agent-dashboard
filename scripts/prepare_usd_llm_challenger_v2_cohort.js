'use strict';

/**
 * Prepares the 88-date cohort expansion of USD LLM Analysis Challenger V2 and the one request it would cost.
 * No model is called, no workflow is registered and no paid request is made.
 *
 *   node scripts/prepare_usd_llm_challenger_v2_cohort.js [--gatherer-pack <fields-24-candidate.json>] [--check]
 *
 * Output (the first two are rebuilt by --check):
 *   - data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-selection.json  the design record: the 88 mornings of
 *     the Data Gatherer's five balanced 32/32 cohorts, which of them execution 8308 already answered on a payload
 *     that is byte-identical to the one built here, which need a new assessment, and the answer rows;
 *   - data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-pack.json  the blinded payload of the mornings that
 *     need a new assessment: the same 24 fields, ages, absent-field lists and F8 label rules as the V2 pack, with
 *     the final 25-factor adjudication supplied whole;
 *   - data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-candidate-eligibility-v1.json  written only when
 *     --gatherer-pack names the Data Gatherer's private phase 20 field pack: what that pack offers for every
 *     cell the sealed dataset left absent in these 88 mornings, with the observation date and the age of each
 *     reading against the field's declared age bound.
 *
 * Research only. Nothing here scores an outcome, calls a model or writes outside this repository.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const cohort = require('../lib/layer1_backtesting/usd_llm_challenger_v2_cohort');
const challenger = require('../lib/layer1_backtesting/usd_llm_challenger_v2');
const v1 = require('../lib/layer1_backtesting/usd_llm_challenger_v1');
const dataset = require('../lib/layer1_backtesting/usd_25f_versioned_dataset');
const execution = require('../lib/layer1_backtesting/usd_25f_intended_execution');
const scoring = require('../lib/layer1_backtesting/usd_25f_intended_scoring');
const engine = require('../backtester/lib/usd_layer1_backtester/engine_v1');
const f8 = require('../backtester/lib/usd_layer1_backtester/f8_fed_bias');

const ROOT = path.resolve(__dirname, '..');
const INPUTS = path.join(ROOT, 'data', 'usd-layer1-inputs');
const SELECTION_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-cohort-selection.json');
const PACK_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-cohort-pack.json');
const ELIGIBILITY_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-cohort-candidate-eligibility-v1.json');
const PHASE22_FILE = path.join(INPUTS, 'usd-25f-v12-phase22-execution-results-v1.json');
const RULEBOOK_FILE = path.join(ROOT, 'config', 'usd_l1_factor_rulebook_v1.json');
const SCHEMA = 'usd-l1-llm-challenger-v2-cohort-selection';
const ELIGIBILITY_SCHEMA = 'usd-l1-llm-challenger-v2-cohort-candidate-eligibility-v1';

/** The identity of the Data Gatherer's private phase 20 field pack, when a read of it is asked for. */
const GATHERER = Object.freeze({
  pack: Object.freeze({
    label: 'usd-25f-fields-24-candidate-v2',
    bytes: 484051,
    sha256: 'e169e0f83153783cdf4b2e9c3f11766d91e839a90ab2962c9f7e7d3081c9a800'
  }),
  daily: Object.freeze({
    label: 'book-fields-daily-12-candidate',
    bytes: 697635,
    sha256: '9674558f4a7ad2be7d111f8f714c86c45ce358ef51b377451849d2d6312e2a2c'
  })
});

function text(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function argValue(flag) {
  const index = process.argv.indexOf(flag);
  if (index === -1) return null;
  const value = process.argv[index + 1];
  if (!value || value.startsWith('--')) throw new Error(`${flag} needs a value`);
  return value;
}

function businessDaysBetween(fromDate, toDate) {
  const from = Date.parse(`${fromDate}T00:00:00.000Z`);
  const to = Date.parse(`${toDate}T00:00:00.000Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return 0;
  let days = 0;
  for (let ms = from + 86400000; ms <= to; ms += 86400000) {
    const weekday = new Date(ms).getUTCDay();
    if (weekday !== 0 && weekday !== 6) days += 1;
  }
  return days;
}

/** The declared age bound of one field, read from the frozen rulebook the engine withholds readings by. */
function ageBoundOf(rulebook, field) {
  const profile = rulebook.input_ages ? rulebook.input_ages[field] : null;
  if (!profile) return null;
  const entry = rulebook.age_profiles ? rulebook.age_profiles[profile] : null;
  if (!entry || !Number.isFinite(entry.max_age_business_days)) return null;
  return { profile, bound: entry.max_age_business_days };
}

/**
 * The observation date of one candidate reading: the date the reading is dated, not the date it was published.
 * The book daily pack carries it per reading; a tape reading is the bar that closes at the cut-off, so its date
 * is the session date itself.
 */
function observationDateOf({ field, date, bookDaily, candidateIndex }) {
  const book = bookDaily.fields ? bookDaily.fields[field] : null;
  if (!book) return { date, rule: 'the bar closing at the cut-off on the session date' };
  const index = candidateIndex.get(date);
  const reading = index === undefined ? null : book.values[index];
  if (!reading || typeof reading !== 'object') return { date: null, rule: 'no dated reading in the book pack' };
  const dated = ['to_date', 'close_date', 'obs_date', 'print_date'].filter((key) => typeof reading[key] === 'string');
  return {
    date: dated.length ? reading[dated[0]] : null,
    rule: dated.length ? `book pack date field on the reading (${dated.join('/')})` : 'no dated reading in the book pack'
  };
}

/** Reads one private field pack, refusing bytes that are not the ones this read pins. */
function pinnedPack(file, expected, label) {
  const buffer = fs.readFileSync(file);
  const digest = sha256(buffer);
  if (buffer.length !== expected.bytes || digest !== expected.sha256) {
    throw new Error(`${label} is ${buffer.length} B ${digest}, not the ${expected.bytes} B ${expected.sha256} this read pins`);
  }
  return { buffer, digest, document: JSON.parse(buffer.toString('utf8').replace(/^\uFEFF/, '')) };
}

/**
 * One cell the sealed dataset left absent: what the Gatherer's phase 20 pack offers for it, the observation date
 * of that reading, its age in business days and whether it is eligible under the frozen age bound of its field.
 */
function eligibilityCellOf({ date, field, candidate, candidateIndex, bookDaily, rulebook }) {
  const index = candidateIndex.get(date);
  const entry = candidate.fields ? candidate.fields[field] : null;
  const value = index === undefined || !entry ? undefined : entry.values[index];
  const flag = index === undefined || !entry ? undefined : entry.flags[index];
  const bound = ageBoundOf(rulebook, field);
  const reading = observationDateOf({ field, date, bookDaily, candidateIndex });
  const age = reading.date ? businessDaysBetween(reading.date, date) : null;
  const finite = typeof value === 'number' && Number.isFinite(value);
  const eligible =
    finite && reading.date !== null && reading.date <= date && bound !== null && age !== null && age <= bound.bound;
  return {
    date,
    field,
    candidate_finite: finite,
    candidate_flag: flag === undefined ? null : flag,
    observation_date: reading.date,
    observation_date_rule: reading.rule,
    age_business_days: age,
    age_profile: bound ? bound.profile : null,
    declared_age_bound_business_days: bound ? bound.bound : null,
    eligible
  };
}

/**
 * What the Gatherer's phase 20 field pack offers for every cell the sealed dataset left absent in the 88 mornings.
 *
 * A reading is **eligible** only when it is finite, dated at or before the session cut-off, and no older than the
 * age bound its own field is declared under in `config/usd_l1_factor_rulebook_v1.json`: the frozen rulebook the
 * sealed engine refuses a stale reading by, and the bound the V2 payload's own value_presentation states.
 */
function eligibilityOf({ fieldsOf, fieldOrder, unionDates, rulebook, candidatePath, dailyPath }) {
  const candidatePack = pinnedPack(candidatePath, GATHERER.pack, 'the phase 20 field pack');
  const dailyPack = pinnedPack(dailyPath, GATHERER.daily, 'the book daily pack');
  const candidate = candidatePack.document;
  const bookDaily = dailyPack.document;
  const candidateIndex = new Map((candidate.sessions.dates || []).map((date, index) => [date, index]));
  const cells = [];
  const byField = {};
  for (const date of unionDates) {
    const supplied = fieldsOf.fields.get(date) || {};
    for (const field of fieldOrder) {
      if (supplied[field] !== undefined && supplied[field] !== null) continue;
      const cell = eligibilityCellOf({ date, field, candidate, candidateIndex, bookDaily, rulebook });
      cells.push(cell);
      if (!byField[field]) {
        const bound = ageBoundOf(rulebook, field);
        byField[field] = {
          absent_cells: 0,
          candidate_finite: 0,
          eligible: 0,
          stale: 0,
          candidate_absent: 0,
          age_profile: bound ? bound.profile : null,
          max_age_business_days: bound ? bound.bound : null,
          ages: {}
        };
      }
      const row = byField[field];
      row.absent_cells += 1;
      if (cell.candidate_finite) {
        row.candidate_finite += 1;
        const ageKey = String(cell.age_business_days);
        row.ages[ageKey] = (row.ages[ageKey] || 0) + 1;
        if (cell.eligible) row.eligible += 1;
        else row.stale += 1;
      } else {
        row.candidate_absent += 1;
      }
    }
  }
  return eligibilityRecordOf({ cells, byField, unionDates, rulebook, candidatePack, dailyPack, candidatePath, dailyPath });
}

/** The eligibility record: the cells, the per-field counts and the identity of the two private packs. */
function eligibilityRecordOf({ cells, byField, unionDates, rulebook, candidatePack, dailyPack, candidatePath, dailyPath }) {
  const candidate = candidatePack.document;
  const total = cells.length;
  const finite = cells.filter((cell) => cell.candidate_finite).length;
  const eligible = cells.filter((cell) => cell.eligible).length;
  const ages = {};
  for (const cell of cells) {
    if (!cell.candidate_finite) continue;
    const key = `age_${cell.age_business_days}`;
    ages[key] = (ages[key] || 0) + 1;
  }
  const profiles = {};
  for (const key of Object.keys(rulebook.age_profiles || {})) {
    profiles[key] = rulebook.age_profiles[key].max_age_business_days;
  }
  return {
    schema_version: ELIGIBILITY_SCHEMA,
    built_on: '2026-12-27',
    research_only: true,
    builder: 'scripts/prepare_usd_llm_challenger_v2_cohort.js --gatherer-pack <path>',
    what:
      'what the Data Gatherer phase 20 24-field candidate pack offers for every cell the sealed dataset version 12 left absent on the 88 mornings of the balanced 32/32 cohort frame, and whether that reading is eligible under the frozen rulebook age bound',
    source: {
      candidate_pack: {
        label: GATHERER.pack.label,
        path: candidatePath.replace(/\\/g, '/'),
        bytes: candidatePack.buffer.length,
        sha256: candidatePack.digest,
        schema_version: candidate.schema_version,
        built_at_utc: candidate.built_at_utc,
        sessions: (candidate.sessions.dates || []).length,
        private: 'a private Data Gatherer artefact; never committed here and never the source of a payload'
      },
      book_daily_pack: {
        label: GATHERER.daily.label,
        path: dailyPath.replace(/\\/g, '/'),
        bytes: dailyPack.buffer.length,
        sha256: dailyPack.digest,
        role: 'the dated readings the candidate daily fields are computed from; read here for the observation date of each reading'
      },
      age_bound:
        'config/usd_l1_factor_rulebook_v1.json#input_ages and #age_profiles (the bound the sealed engine withholds a reading by)'
    },
    rule: {
      eligibility:
        'a candidate reading is eligible for a payload only when it is finite, its observation date is at or before the session cut-off, and its age in business days is within the bound its field is declared under',
      why_it_matters:
        'the sealed engine withholds a reading older than its bound rather than carrying it; a payload that carried one would give the challenger evidence the engine arm was refused, and would break the like-for-like comparison',
      nothing_filled: 'no candidate value is written into any payload or into any committed file but this record of the read'
    },
    age_profiles: profiles,
    union_mornings: unionDates.length,
    cells_absent_in_sealed_dataset: total,
    candidate_finite: finite,
    eligible,
    not_eligible_stale: finite - eligible,
    candidate_absent: total - finite,
    ages_of_candidate_readings: ages,
    by_field: byField,
    cells
  };
}

/** The outcome reading of one morning on one benchmark, in the shape the sealed scoring uses. */
function outcomesFor(date, scoreRow, btcByDate) {
  const outcomes = {};
  for (const benchmark of cohort.COHORT.benchmark_order) {
    outcomes[benchmark] = benchmark === 'BTCUSD'
      ? cohort.outcomeEntry(btcByDate.get(date) || null)
      : cohort.outcomeEntry(scoreRow ? scoreRow[benchmark] : null);
  }
  return outcomes;
}

/**
 * Everything the cohort expansion rests on, rebuilt from committed artefacts and the sealed dataset version 12:
 * the 88 mornings, the corrected payload, the reuse test against the 64 purchased sessions, and the answer rows.
 */
function buildInputs(root = ROOT) {
  const cohortManifest = cohort.manifestOf(root);
  const manifest = cohortManifest.manifest;
  const v2Selection = cohort.readJson(root, cohort.V2_SELECTION);
  const v2Pack = cohort.readJson(root, cohort.V2_PACK);
  const v1Selection = cohort.readJson(root, cohort.V1_SELECTION);
  const v2Dates = v2Selection.rows.map((row) => row.date).sort();
  const v1Dates = v1Selection.rows.map((row) => row.date).sort();
  const newRows = cohort.newMorningsOf({ manifest, v2Dates, v1Dates });

  const loaded = dataset.loadSealedDataset({ version: 12, root });
  if (!loaded.ok) throw new Error(`sealed dataset version 12 did not load: ${loaded.reason}`);
  const seal = loaded.seal;
  const run = execution.runOverSealed({ version: 12, root, loaded });
  const score = scoring.scoreRun({ perSession: run.per_session, loaded, root, version: 12 });
  const phase22 = JSON.parse(fs.readFileSync(PHASE22_FILE, 'utf8').replace(/^\uFEFF/, ''));
  const ladderEligible = phase22.package_intake.level_eligibility.sessions_eligible_for_all_four_list;
  if (!Array.isArray(ladderEligible) || ladderEligible.length !== 41) {
    throw new Error(`the Phase 22 results must name the 41 ladder-eligible sessions, got ${ladderEligible && ladderEligible.length}`);
  }
  const adjudication = challenger.verifyAdjudication(root);
  const rulebook = JSON.parse(fs.readFileSync(RULEBOOK_FILE, 'utf8').replace(/^\uFEFF/, ''));
  const archive = f8.loadArchive({ rootDir: root });

  // The lookback universe is the sealed session calendar, which is the list the engine run itself reads. The V2
  // builder passed its 64 sample dates here instead, so four of its fields were anchored on the sample order.
  const sealedSessions = execution.sessionsOf(loaded);
  const fieldsOf = execution.fieldsOf(loaded, sealedSessions);
  const fieldOrder = fieldsOf.supplied.map((entry) => entry.field);

  const unionDates = manifest.union_dates.map((row) => row.date).slice().sort();
  const order = cohort.blindingOrderOf(unionDates, cohort.COHORT.seed);
  const byDate = new Map(manifest.union_dates.map((row) => [row.date, row]));
  const picks = order.map((entry, index) => ({
    session_id: cohort.sessionId(index),
    date: entry.date,
    blinding_digest: entry.digest,
    manifest: byDate.get(entry.date)
  }));
  const leakage = challenger.scanAdjudication(adjudication, unionDates);
  const pack = cohort.packOf({
    picks: picks.map((pick) => ({ session_id: pick.session_id, row: { date: pick.date } })),
    fieldsOf,
    archive,
    cutoffFor: engine.cutoffFor,
    adjudication,
    rulebook,
    seal,
    leakage
  });

  const lookbacks = cohort.lookbackAnchorsOf({
    loaded,
    sessions: sealedSessions,
    picks: picks.map((pick) => ({ session_id: pick.session_id, date: pick.date })),
    pack,
    cutoffFor: engine.cutoffFor
  });

  const rebuiltV2 = cohort.blindedSessionsOf({
    picks: v2Selection.rows.map((row) => ({ session_id: row.session_id, row: { date: row.date } })),
    fieldsOf,
    archive,
    cutoffFor: engine.cutoffFor
  });
  const reuse = cohort.reuseOf({ rebuiltSessions: rebuiltV2, purchasedPack: v2Pack, selectionRows: v2Selection.rows });

  const runByDate = new Map(run.per_session.map((row) => [row.date, row]));
  const scoreByDate = new Map(score.per_session.map((row) => [row.date, row]));
  const btcByDate = new Map((phase22.condition_2_btcusd.per_session || []).map((entry) => [entry.date, entry]));
  const ladder = new Set(ladderEligible);
  const rows = picks.map((pick) => Object.assign(
    {
      session_id: pick.session_id,
      date: pick.date,
      exposure: pick.manifest.exposure,
      split: pick.manifest.split,
      cohorts: pick.manifest.cohorts.slice(),
      blinding_digest: pick.blinding_digest,
      ladder_eligible: ladder.has(pick.date),
      engine: v1.engineAnswerOf(runByDate.get(pick.date))
    },
    outcomesFor(pick.date, scoreByDate.get(pick.date), btcByDate)
  ));

  return {
    cohortManifest, manifest, v2Selection, v2Pack, v1Selection, v2Dates, v1Dates, newRows, loaded, seal, run, score,
    phase22, ladderEligible, adjudication, rulebook, archive, fieldsOf, fieldOrder, pickOrder: picks, picks, pack,
    reuse, lookbacks, rows, sealedSessions
  };
}

/** The fields whose supplied reading on the purchased payload is not the one the sealed session calendar gives. */
const LOOKBACK_FIELDS = Object.freeze(['vix_d5_chg', 'fx_eurusd_momentum_5s_pct', 'fx_eurusd_momentum_1s_pct', 'fx_usdjpy_momentum_1s_pct']);

/** The coverage of the 88-morning payload: cells supplied and absent, by field and by morning. */
function coverageOf(pack) {
  const fieldOrder = pack.field_order;
  const perField = {};
  for (const field of fieldOrder) perField[field] = { supplied: 0, absent: 0, max_age_business_days: null };
  let complete = 0;
  const gapped = [];
  for (const session of pack.sessions) {
    let absentHere = 0;
    for (const field of fieldOrder) {
      const value = session.observations[field];
      if (value === null) {
        perField[field].absent += 1;
        absentHere += 1;
        continue;
      }
      perField[field].supplied += 1;
      const age = session.observation_age_business_days[field];
      if (perField[field].max_age_business_days === null || age > perField[field].max_age_business_days) {
        perField[field].max_age_business_days = age;
      }
    }
    if (absentHere === 0) complete += 1;
    else gapped.push({ session_id: session.session_id, absent_fields: absentHere });
  }
  const cells = pack.sessions.length * fieldOrder.length;
  const absent = Object.values(perField).reduce((total, row) => total + row.absent, 0);
  return {
    mornings: pack.sessions.length,
    fields: fieldOrder.length,
    cells,
    supplied: cells - absent,
    absent,
    mornings_complete: complete,
    mornings_with_a_gap: gapped.length,
    per_field: perField,
    gapped_mornings: gapped
  };
}

/** The reuse finding: how many of the 64 purchased mornings could be reused, and which fields stopped the rest. */
function reuseBlockOf(reuse) {
  const fieldCounts = {};
  for (const row of reuse) {
    for (const field of row.differing_fields) fieldCounts[field] = (fieldCounts[field] || 0) + 1;
  }
  const unexpected = Object.keys(fieldCounts).filter((field) => !LOOKBACK_FIELDS.includes(field));
  if (unexpected.length) {
    throw new Error(`the rebuild differs from the purchased payload on ${unexpected.join(', ')}, which is not one of the four lookback fields`);
  }
  const identical = reuse.filter((row) => row.identical).length;
  return {
    rule:
      'a morning execution 8308 already answered is reused only when the blinded session built here is byte-identical to the session that run carried',
    purchased_mornings: reuse.length,
    identical,
    changed: reuse.length - identical,
    mornings_reused: identical,
    differing_field_counts: fieldCounts,
    cause: {
      what:
        'the purchased payload was built from execution.fieldsOf(loaded, sampleDates) with the 64 sample dates passed as the session calendar, and fieldsOf anchors its lookbacks on the list it is given',
      consequence:
        'on the purchased payload vix_d5_chg is the change against the VIX level on the fifth previous sampled morning, fx_eurusd_momentum_5s_pct the cut-off close against the fifth previous sampled morning, and the two one-session momentum fields the change against the previous sampled morning; the gap between sampled mornings is not one session',
      engine_side:
        'the engine run reads execution.fieldsOf(loaded, execution.sessionsOf(loaded)) - the 521 sealed sessions - so the challenger was shown four fields on a different anchor from the arm it is compared with',
      this_rebuild: 'execution.fieldsOf(loaded, execution.sessionsOf(loaded)): the same function and the same universe the engine run uses',
      fields: LOOKBACK_FIELDS.slice()
    },
    rows: reuse
  };
}

/**
 * The chronological-anchor block of the design record: the four computed lookback fields recomputed from the raw
 * sealed records at the complete sealed session calendar, morning by morning, beside what the morning-order anchor
 * would have given. Nothing here reads the pack's answer key or a model reply.
 */
function lookbackBlockOf(lookbacks) {
  return {
    question:
      'is every lagged observation in this payload calculated from the complete chronological historical series rather than from neighbouring sampled mornings?',
    anchor: lookbacks.anchor,
    anchor_sessions: lookbacks.anchor_sessions,
    mornings_checked: lookbacks.mornings,
    fields_checked: lookbacks.fields_checked,
    readings_checked: lookbacks.matched + lookbacks.mismatches,
    matched: lookbacks.matched,
    mismatches: lookbacks.mismatches,
    per_field: lookbacks.per_field,
    sample_order_would_differ_on: lookbacks.sample_order.mornings_differing,
    sample_order_note: lookbacks.sample_order.note,
    rule: lookbacks.rule,
    finding:
      lookbacks.mismatches === 0
        ? `every one of the ${lookbacks.matched} readings the four computed lookback fields carry in the pack is the value the complete sealed session calendar of ${lookbacks.anchor_sessions} sessions gives; anchoring on the mornings in their own order would have given a different reading on ${lookbacks.sample_order.mornings_differing} of them`
        : `${lookbacks.mismatches} readings do not match the complete-sealed-session recomputation`
  };
}

/** The design record: the 88 mornings, the payload built for them, why none of the 64 purchased answers is reused. */
function selectionRecordOf(inputs, eligibility) {
  const { manifest, cohortManifest, pack, rows, newRows, adjudication, seal, ladderEligible, phase22 } = inputs;
  const coverage = coverageOf(pack);
  const cohortNames = Object.keys(manifest.cohorts);
  const ladder = new Set(ladderEligible);
  return {
    schema: SCHEMA,
    built_on: '2026-12-27',
    research_only: true,
    builder: 'scripts/prepare_usd_llm_challenger_v2_cohort.js',
    what:
      'the 88-morning cohort expansion of USD LLM Analysis Challenger V2: the mornings of the Data Gatherer\u2019s five balanced 32/32 directional cohorts, the blinded payload built for them from sealed dataset version 12, and the test of which purchased answers can be reused',
    experiment: {
      id: cohort.COHORT.id,
      title: cohort.COHORT.title,
      status: cohort.COHORT.status,
      research_only: cohort.COHORT.research_only,
      built_on: cohort.COHORT.built_on,
      seed: cohort.COHORT.seed,
      sample: cohort.COHORT.sample_tag,
      sessions: pack.sessions.length,
      cutoff_local: cohort.COHORT.cutoff_local,
      engine: cohort.COHORT.engine,
      benchmarks: cohort.COHORT.benchmark_order.slice()
    },
    source: {
      dataset: cohort.datasetSourceOf(seal),
      phase22_btcusd: 'data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json#condition_2_btcusd',
      adjudication: {
        document_id: adjudication.document_id,
        repo_path: adjudication.repo_path,
        source_branch: adjudication.source_branch,
        source_commit: adjudication.source_commit,
        registered_on: adjudication.registered_on,
        sha256: adjudication.sha256,
        bytes: adjudication.bytes,
        lines: adjudication.lines,
        supplied_whole: true
      }
    },
    cohort_manifest: {
      file: cohort.COHORT.manifest.file,
      bytes: cohortManifest.bytes,
      sha256: cohortManifest.sha256,
      schema_version: manifest.schema_version,
      built_on: manifest.built_on,
      builder: manifest.builder,
      what: manifest.purpose,
      union_dates: manifest.union_dates.length,
      by_class: manifest.union.by_class,
      by_split: manifest.union.by_split,
      checks: { total: manifest.checks.length, failed: manifest.checks.filter((check) => !check.ok).length },
      cohorts: cohortNames.map((name) => ({
        bucket: name,
        n: manifest.cohorts[name].n,
        eligible_in_union: manifest.cohorts[name].eligible_in_union,
        eligible_in_frame: manifest.cohorts[name].eligible_in_frame,
        exposure_mix: manifest.cohorts[name].exposure_mix,
        by_split: manifest.cohorts[name].by_split
      }))
    },
    exposure: {
      rule:
        'V2: already answered by Astra in execution 8308; V1: drawn by Astra V1 on a different payload; NEW: never put to an Astra challenger',
      by_class: manifest.union.by_class,
      v1_dates: rows.filter((row) => row.exposure === 'V1').map((row) => row.date).sort(),
      new_dates: rows.filter((row) => row.exposure === 'NEW').map((row) => row.date).sort(),
      new_mornings_never_assessed: newRows.map((row) => row.date).sort()
    },
    payload: {
      rule:
        'every morning is blinded by the identical rules the V2 pack used: the same 24 fields in the same order, values rounded to twelve significant digits, the age of each reading in business days, the absent-field list, the staged-calendar flag and the FOMC label at the cut-off',
      lookback_universe:
        'the 521 sealed sessions of dataset version 12, which is the list the engine run itself reads; the V2 builder passed its 64 sample dates instead',
      field_order: pack.field_order,
      coverage
    },
    reuse: reuseBlockOf(inputs.reuse),
    lookback_verification: lookbackBlockOf(inputs.lookbacks),
    candidate: eligibility,
    request: {
      mornings: pack.sessions.length,
      sessions: rows.map((row) => ({
        session_id: row.session_id,
        date: row.date,
        exposure: row.exposure,
        split: row.split,
        cohorts: row.cohorts
      })),
      pack_file: 'data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-pack.json',
      pack_sha256: sha256(JSON.stringify(pack)),
      prompt: 'built by automation/n8n/templates/usd-llm-challenger-v2-cohort-prepare-prompt.js; the digests are in the workflow manifest'
    },
    answer_key: {
      note:
        'one row per morning: the engine answer, the five market outcomes the sealed scoring gives, and which balanced cohorts the morning belongs to. It never reaches the model: the cohort workflow carries no answer key at all and scores offline.',
      rows
    },
    l2l: {
      ladder_eligible_sessions: ladderEligible.slice(),
      mornings_in_request_ladder_eligible: rows.filter((row) => ladder.has(row.date)).map((row) => ({ session_id: row.session_id, date: row.date })),
      engine_called_in_ladder_window: rows
        .filter((row) => ladder.has(row.date) && row.engine.direction && row.engine.direction !== 'NO_CALL' && row.engine.outcome !== 'blocked')
        .map((row) => row.date)
        .sort(),
      note:
        'the archived ladder prices 41 sessions, 2026-10-05 to 2026-11-30; the overlap with the request is named here and the two L2L mechanics tests run offline on the Phase 22 bid/ask tapes'
    },
    not_claimed: [
      'no model was called, no workflow was registered and no paid request was made by this build',
      'no candidate reading from the Gatherer phase 20 pack is in any payload: none of them is eligible under the frozen age bound (see the candidate block)',
      'no verdict, edge, factor approval or position; the comparison is a diagnostic over five balanced directional cohorts',
      'no change to the sealed dataset, the frozen rulebook, the research adjudication, the V1 or V2 selections or any committed result'
    ]
  };
}

/** The committed eligibility read, cited by path, byte count and digest; nothing is re-read from the private store. */
function candidateBlockOf() {
  const relative = 'data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-candidate-eligibility-v1.json';
  if (!fs.existsSync(ELIGIBILITY_FILE)) {
    return { record: null, note: 'the candidate eligibility read has not been made on this line yet' };
  }
  const buffer = fs.readFileSync(ELIGIBILITY_FILE);
  const doc = JSON.parse(buffer.toString('utf8').replace(/^\uFEFF/, ''));
  return {
    record: { file: relative, bytes: buffer.length, sha256: sha256(buffer), schema_version: doc.schema_version, built_on: doc.built_on },
    source: doc.source,
    rule: doc.rule.eligibility,
    cells_absent_in_sealed_dataset: doc.cells_absent_in_sealed_dataset,
    candidate_finite: doc.candidate_finite,
    eligible: doc.eligible,
    not_eligible_stale: doc.not_eligible_stale,
    candidate_absent: doc.candidate_absent,
    ages_of_candidate_readings: doc.ages_of_candidate_readings,
    by_field: doc.by_field,
    finding:
      doc.eligible === 0
        ? 'no reading the phase 20 candidate pack offers for an absent cell is eligible: every one is dated 5 to 7 business days before its morning against the 4-business-day bound the frozen rulebook declares for those fields, which is why the sealed engine withheld them in the first place'
        : `${doc.eligible} candidate readings are eligible under the frozen age bound`
  };
}

function main() {
  const gathererPack = argValue('--gatherer-pack');
  const inputs = buildInputs();
  if (gathererPack) {
    const gathererDaily = argValue('--gatherer-daily') || path.join(path.dirname(gathererPack), 'book-fields-daily-12-candidate.json');
    const eligibility = eligibilityOf({
      fieldsOf: inputs.fieldsOf,
      fieldOrder: inputs.fieldOrder,
      unionDates: inputs.rows.map((row) => row.date).slice().sort(),
      rulebook: inputs.rulebook,
      candidatePath: gathererPack,
      dailyPath: gathererDaily
    });
    const eligibilityText = text(eligibility);
    fs.writeFileSync(ELIGIBILITY_FILE, eligibilityText, 'utf8');
    console.log(JSON.stringify({
      ok: true,
      wrote: path.relative(ROOT, ELIGIBILITY_FILE).replace(/\\/g, '/'),
      bytes: eligibilityText.length,
      cells_absent_in_sealed_dataset: eligibility.cells_absent_in_sealed_dataset,
      candidate_finite: eligibility.candidate_finite,
      eligible: eligibility.eligible,
      not_eligible_stale: eligibility.not_eligible_stale,
      candidate_absent: eligibility.candidate_absent,
      ages_of_candidate_readings: eligibility.ages_of_candidate_readings
    }, null, 2));
  }
  const eligibility = candidateBlockOf();
  const selectionText = text(selectionRecordOf(inputs, eligibility));
  const packText = text(inputs.pack);
  const currentSelection = fs.existsSync(SELECTION_FILE) ? fs.readFileSync(SELECTION_FILE, 'utf8') : null;
  const currentPack = fs.existsSync(PACK_FILE) ? fs.readFileSync(PACK_FILE, 'utf8') : null;
  if (process.argv.includes('--check')) {
    const stale = [];
    if (currentSelection !== selectionText) stale.push(path.relative(ROOT, SELECTION_FILE));
    if (currentPack !== packText) stale.push(path.relative(ROOT, PACK_FILE));
    if (stale.length) {
      console.error(`${stale.join(' and ')} stale; run node scripts/prepare_usd_llm_challenger_v2_cohort.js`);
      process.exit(1);
    }
    console.log(JSON.stringify({
      ok: true,
      selection: path.relative(ROOT, SELECTION_FILE).replace(/\\/g, '/'),
      selection_bytes: selectionText.length,
      pack: path.relative(ROOT, PACK_FILE).replace(/\\/g, '/'),
      pack_bytes: packText.length,
      pack_sha256: sha256(JSON.stringify(inputs.pack)),
      mornings: inputs.pack.sessions.length,
      reused_mornings: inputs.reuse.filter((row) => row.identical).length,
      lookback_readings_checked: inputs.lookbacks.matched + inputs.lookbacks.mismatches,
      lookback_mismatches: inputs.lookbacks.mismatches
    }, null, 2));
    return;
  }
  fs.writeFileSync(SELECTION_FILE, selectionText, 'utf8');
  fs.writeFileSync(PACK_FILE, packText, 'utf8');
  const coverage = coverageOf(inputs.pack);
  console.log(JSON.stringify({
    ok: true,
    files: [SELECTION_FILE, PACK_FILE].map((file) => path.relative(ROOT, file).replace(/\\/g, '/')),
    selection_bytes: selectionText.length,
    pack_bytes: packText.length,
    pack_sha256: sha256(JSON.stringify(inputs.pack)),
    mornings: inputs.pack.sessions.length,
    exposure: inputs.manifest.union.by_class,
    reused_mornings: inputs.reuse.filter((row) => row.identical).length,
    changed_mornings: inputs.reuse.filter((row) => !row.identical).length,
    coverage: { cells: coverage.cells, supplied: coverage.supplied, absent: coverage.absent, mornings_complete: coverage.mornings_complete },
    candidate_eligible: eligibility.eligible,
    lookback_readings_checked: inputs.lookbacks.matched + inputs.lookbacks.mismatches,
    lookback_mismatches: inputs.lookbacks.mismatches
  }, null, 2));
}

if (require.main === module) main();

module.exports = {
  ROOT,
  SELECTION_FILE,
  PACK_FILE,
  ELIGIBILITY_FILE,
  SCHEMA,
  ELIGIBILITY_SCHEMA,
  LOOKBACK_FIELDS,
  GATHERER,
  eligibilityOf,
  coverageOf,
  reuseBlockOf,
  lookbackBlockOf,
  selectionRecordOf,
  candidateBlockOf,
  buildInputs
};

