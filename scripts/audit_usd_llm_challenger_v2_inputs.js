'use strict';

/**
 * The input-coverage audit of the USD LLM Analysis Challenger V2 payload: every field and every morning of the
 * two packs this line holds, against the original 25-factor requirements.
 *
 * Output (committed):
 *
 *   data/usd-layer1-inputs/usd-llm-challenger-v2-input-coverage-v1.json
 *
 * It answers, from committed files only:
 *   - which of the 24 declared model fields the payload actually supplied on each of the 64 purchased mornings
 *     (usd-llm-challenger-v2-snapshots.json) and on each of the 41 ladder-eligible mornings the paused proposed
 *     request would have sent (usd-llm-challenger-v2-ladder-pack.json);
 *   - what each field requires (observations, age profile, age bound, the factors that read it) from the
 *     committed implementation requirements, and whether any supplied reading is older than its bound;
 *   - how the 25 factor sections of the research adjudication stand against that payload: complete, partial,
 *     consolidated into another factor, represented only by a contextual flag, or not represented at all;
 *   - the conviction bands and the key-factor citations of the 64 assessments already purchased, continued
 *     from the report's own conviction block.
 *
 *   node scripts/audit_usd_llm_challenger_v2_inputs.js            # writes the file
 *   node scripts/audit_usd_llm_challenger_v2_inputs.js --check    # rebuilds in memory, byte for byte
 *   node scripts/audit_usd_llm_challenger_v2_inputs.js --gatherer-pack <fields-24-candidate.json>
 *       # read-only: checks the private phase 20 field pack against its recorded digest and prints what it
 *       # would change on the two samples; nothing is written and the committed file is not touched
 *
 * Research only. No model, network, credential or private tape is read by the build or the check; the optional
 * `--gatherer-pack` read is a diagnostic print and never writes.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const { wilsonLowerBound } = require('../lib/layer1_backtesting/h1_candidate_dxy_cash');

const ROOT = path.resolve(__dirname, '..');
const INPUTS = path.join(ROOT, 'data', 'usd-layer1-inputs');
const PACK_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-snapshots.json');
const SELECTION_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-selection.json');
const LADDER_PACK_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-ladder-pack.json');
const LADDER_SELECTION_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-ladder-selection.json');
const RULEBOOK_FILE = path.join(ROOT, 'config', 'usd_l1_factor_rulebook_v1.json');
const REQUIREMENTS_FILE = path.join(INPUTS, 'usd-25f-implementation-requirements-v1.json');
const COLLECTION_FILE = path.join(INPUTS, 'usd-25f-factor-collection-table-v1.json');
const COMPARE_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-run-8308-compare.json');
const REPORT_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-report.json');
const SEAL_RECORD_FILE = path.join(INPUTS, 'usd-25f-dataset-v12-seal-record-v1.json');
const V12_RESULTS_FILE = path.join(INPUTS, 'usd-25f-v12-phase22-execution-results-v1.json');
const OUT_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-input-coverage-v1.json');

const SCHEMA = 'usd-l1-llm-challenger-v2-input-coverage-v1';
const BUILT_ON = '2026-12-27';

/** The digest and size of the private Data Gatherer phase 20 field pack the optional read checks against. */
const GATHERER_PACK = Object.freeze({
  path: 'D:/trading-agent-data-gatherer/.local/usd25f/dataset/usd-25f-final-candidate-20261227/fields-24-candidate.json',
  bytes: 484051,
  sha256: 'e169e0f83153783cdf4b2e9c3f11766d91e839a90ab2962c9f7e7d3081c9a800',
  schema: 'usd-25f-fields-24-candidate-v2'
});

/** The five benchmarks the challenger answers, in the order the report and compare record use. */
const MARKETS = ['DXY', 'EURUSD', 'XAUUSD', 'NAS100', 'BTCUSD'];

/** Factors whose only evidence in the payload is a contextual flag or object rather than a supplied field. */
const CONTEXT_ONLY = Object.freeze({
  'live.f8-fed-bias': 'fed_bias_at_cutoff object (available, shift, bias, score, age_calendar_days): a labelled reading, not one of the 24 model fields',
  'calendar.known-releases-between-cutoff-and-endpoint': 'release_calendar_staged boolean only: no release identity, time or window list travels',
  'calendar.days-since-and-until-high-impact-events': 'release_calendar_staged boolean only: no event dates or day counts travel'
});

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

function relative(file) {
  return path.relative(ROOT, file).replace(/\\/g, '/');
}

function round(value, places) {
  const f = 10 ** places;
  return Math.round(value * f) / f;
}

function pct(part, of) {
  return of ? round((part / of) * 100, 2) : null;
}

/** The exact bytes and digest of each source file, so the audit can be pinned to what it read. */
function provenanceOf(files) {
  const out = {};
  for (const [name, file] of Object.entries(files)) {
    const bytes = fs.readFileSync(file);
    out[name] = { path: relative(file), bytes: bytes.length, sha256: sha256(bytes) };
  }
  return out;
}

/** The declared requirement of each of the 24 model fields, keyed by field name. */
function requirementRowsOf(requirements) {
  const rows = new Map();
  for (const row of requirements.field_vocabulary.rows) {
    if (rows.has(row.id)) throw new Error(`the requirements declare ${row.id} twice`);
    rows.set(row.id, row);
  }
  return rows;
}

function histogram(values) {
  const out = {};
  for (const value of values) out[value] = (out[value] || 0) + 1;
  return Object.fromEntries(Object.entries(out).sort((a, b) => Number(a[0]) - Number(b[0])));
}

/**
 * One pack against the 24 declared fields: per field how often it was supplied, which mornings it was absent
 * from, the age of every supplied reading against the field's declared age bound, and per morning what was
 * missing. Nothing here reads a value: only whether a cell carries a number and how old the reading is.
 */
function packAudit(pack, selection, requirements, meta) {
  const dates = {};
  for (const row of selection.rows) dates[row.session_id] = row.date;
  const req = requirementRowsOf(requirements);
  const fields = pack.field_order;
  const perField = {};
  for (const field of fields) {
    const row = req.get(field);
    if (!row) throw new Error(`field ${field} is in the pack and not in the declared requirements`);
    perField[field] = {
      field,
      series: row.series,
      unit: row.unit,
      form: row.form,
      observations_required: row.observations_required,
      age_profile: row.age_profile,
      max_age_business_days: row.max_age_business_days,
      required_by: row.required_by,
      supplied: 0,
      missing: 0,
      missing_sessions: [],
      ages: [],
      over_age_bound_sessions: []
    };
  }
  const sessions = [];
  for (const session of pack.sessions) {
    const missing = [];
    for (const field of fields) {
      const value = session.observations[field];
      const entry = perField[field];
      const age = session.observation_age_business_days[field];
      if (value === null || value === undefined) {
        entry.missing += 1;
        entry.missing_sessions.push(session.session_id);
        missing.push(field);
      } else {
        entry.supplied += 1;
        if (typeof value !== 'number' || !Number.isFinite(value)) {
          throw new Error(`${meta.label} ${session.session_id} ${field} is supplied and not a finite number`);
        }
        if (typeof age !== 'number' || !Number.isInteger(age) || age < 0) {
          throw new Error(`${meta.label} ${session.session_id} ${field} carries no business-day age`);
        }
        entry.ages.push(age);
        if (age > entry.max_age_business_days) entry.over_age_bound_sessions.push(session.session_id);
      }
    }
    if (missing.slice().sort().join(',') !== (session.absent_fields || []).slice().sort().join(',')) {
      throw new Error(`${meta.label} ${session.session_id}: absent_fields disagrees with the null cells`);
    }
    sessions.push({
      session_id: session.session_id,
      date: dates[session.session_id],
      fields_supplied: fields.length - missing.length,
      fields_missing: missing.length,
      complete_24_of_24: missing.length === 0,
      missing
    });
  }
  const fieldRows = fields.map(field => {
    const entry = perField[field];
    return {
      field,
      series: entry.series,
      unit: entry.unit,
      form: entry.form,
      observations_required: entry.observations_required,
      age_profile: entry.age_profile,
      max_age_business_days: entry.max_age_business_days,
      required_by: entry.required_by,
      supplied: entry.supplied,
      missing: entry.missing,
      coverage_pct: pct(entry.supplied, pack.sessions.length),
      age_business_days_histogram: histogram(entry.ages),
      age_max_business_days: entry.ages.length ? Math.max(...entry.ages) : null,
      over_age_bound: entry.over_age_bound_sessions.length,
      over_age_bound_sessions: entry.over_age_bound_sessions,
      missing_sessions: entry.missing_sessions
    };
  });
  const cells = fields.length * pack.sessions.length;
  const missingCells = fieldRows.reduce((sum, row) => sum + row.missing, 0);
  const incomplete = sessions.filter(row => !row.complete_24_of_24);
  const staged = { staged_true: 0, staged_false: 0, staged_false_sessions: [] };
  const fed = { available: 0, unavailable: 0, shifts: {}, biases: {}, scores: {}, age_calendar_days: [] };
  for (const session of pack.sessions) {
    if (session.release_calendar_staged === true) staged.staged_true += 1;
    else {
      staged.staged_false += 1;
      staged.staged_false_sessions.push(session.session_id);
    }
    const f = session.fed_bias_at_cutoff;
    if (f && f.available === true) {
      fed.available += 1;
      fed.shifts[f.shift] = (fed.shifts[f.shift] || 0) + 1;
      fed.biases[f.bias] = (fed.biases[f.bias] || 0) + 1;
      fed.scores[f.score] = (fed.scores[f.score] || 0) + 1;
      fed.age_calendar_days.push(f.age_calendar_days);
    } else fed.unavailable += 1;
  }
  const fedAges = fed.age_calendar_days;
  delete fed.age_calendar_days;
  fed.age_calendar_days_histogram = histogram(fedAges);
  fed.age_calendar_days_max = fedAges.length ? Math.max(...fedAges) : null;
  return {
    key: meta.key,
    label: meta.label,
    note: meta.note,
    sessions: pack.sessions.length,
    date_span: {
      first: sessions.map(row => row.date).sort()[0],
      last: sessions.map(row => row.date).sort().slice(-1)[0]
    },
    cells: {
      total: cells,
      supplied: cells - missingCells,
      missing: missingCells,
      density_pct: pct(cells - missingCells, cells)
    },
    sessions_complete_24_of_24: sessions.length - incomplete.length,
    sessions_with_a_gap: incomplete.length,
    fields: fieldRows,
    complete_session_ids: sessions.filter(row => row.complete_24_of_24).map(row => row.session_id),
    session_matrix: sessions.map(row => ({
      session_id: row.session_id,
      date: row.date,
      fields_supplied: row.fields_supplied,
      fields_missing: row.fields_missing,
      missing: row.missing
    })),
    context_evidence: {
      release_calendar_staged: {
        what_it_is:
          'one boolean per morning: whether a release calendar was staged at the cutoff; no release identity, time, window or day count travels with it',
        ...staged
      },
      fed_bias_at_cutoff: {
        what_it_is:
          'a labelled contextual object per morning (available, shift, bias, score, age_calendar_days); not one of the 24 model fields, and no statement text or release timestamp travels',
        ...fed
      }
    }
  };
}

/** How one factor's own fields stood on one audited pack. */
function factorCoverage(fields, audited) {
  const missingByField = {};
  let cellsSupplied = 0;
  let cellsMissing = 0;
  const rows = new Map(audited.fields.map(row => [row.field, row]));
  for (const field of fields) {
    const row = rows.get(field);
    if (!row) throw new Error(`factor field ${field} is absent from the ${audited.key} audit`);
    cellsSupplied += row.supplied;
    cellsMissing += row.missing;
    if (row.missing) missingByField[field] = row.missing;
  }
  const gapped = audited.session_matrix.filter(row => row.missing.length && row.missing.some(field => fields.includes(field)));
  return {
    sessions: audited.sessions,
    cells_required: fields.length * audited.sessions,
    cells_supplied: cellsSupplied,
    cells_missing: cellsMissing,
    coverage_pct: pct(cellsSupplied, fields.length * audited.sessions),
    sessions_complete: audited.sessions - gapped.length,
    sessions_with_a_gap: gapped.length,
    missing_by_field: missingByField
  };
}

/**
 * The 25 factor sections of the research adjudication against the payload: what each factor requires, what
 * the payload supplies for it, and which of five states it is in.
 *
 *   numeric_complete           every field the factor reads is supplied on every morning of both packs
 *   numeric_partial            the factor reads numeric fields and at least one cell is missing
 *   consolidated_into_another  the rulebook marks the row counted_elsewhere: no vote or read of its own, it
 *                              names data another factor already owns (a duplicate that stays visible)
 *   context_flag_only          the payload carries a contextual flag or object, not one of the 24 fields
 *   no_operational_rep         neither a numeric field nor a contextual flag: excluded or event-missing rows
 */
function factorAudit(inputs) {
  const { pack, rulebook, collection, packs } = inputs;
  const rulebookById = new Map(rulebook.rows.map(row => [row.id, row]));
  const collectionByChain = new Map(collection.factors.map(row => [row.chain_id, row]));
  const v2 = packs.v2_purchased;
  const ladder = packs.ladder_proposed;
  const factors = pack.research_sections.map(section => {
    const factorId = section.factor_id;
    const rb = rulebookById.get(factorId);
    if (!rb) throw new Error(`the payload names factor ${factorId} and the rulebook does not hold it`);
    const fc = collectionByChain.get(factorId);
    if (!fc) throw new Error(`the payload names factor ${factorId} and the collection table does not hold it`);
    const payloadFields = section.fields || [];
    const unknown = payloadFields.filter(field => !pack.field_order.includes(field));
    if (unknown.length) throw new Error(`factor ${factorId} names fields outside the 24: ${unknown.join(', ')}`);
    const rulebookInputs = rb.inputs || [];
    const extraInPayload = payloadFields.filter(field => !rulebookInputs.includes(field));
    const extraInRulebook = rulebookInputs.filter(field => !payloadFields.includes(field));
    let classification;
    let reason;
    if (rb.role === 'counted_elsewhere') {
      classification = 'consolidated_into_another_factor';
      reason = `the rulebook marks this row counted_elsewhere: it carries no vote or reading of its own and names data another factor already owns (${rb.signals.join(', ')})`;
    } else if (!payloadFields.length && CONTEXT_ONLY[factorId]) {
      classification = 'context_flag_only';
      reason = `no numeric field; the payload carries ${CONTEXT_ONLY[factorId]}`;
    } else if (!payloadFields.length) {
      classification = 'no_operational_representation';
      reason = `no numeric field and no contextual flag; rulebook role ${rb.role}, requirement state ${fc.requirement.state}`;
    } else {
      const coverageV2 = factorCoverage(payloadFields, v2);
      const coverageLadder = factorCoverage(payloadFields, ladder);
      classification = coverageV2.cells_missing === 0 && coverageLadder.cells_missing === 0 ? 'numeric_complete' : 'numeric_partial';
      reason =
        classification === 'numeric_complete'
          ? 'every field the factor reads is supplied on every morning of both packs'
          : `numeric fields partly absent: ${Object.keys(coverageV2.missing_by_field).concat(Object.keys(coverageLadder.missing_by_field).filter(f => !(f in coverageV2.missing_by_field))).join(', ')}`;
    }
    const coverage = payloadFields.length
      ? { v2_purchased: factorCoverage(payloadFields, v2), ladder_proposed: factorCoverage(payloadFields, ladder) }
      : null;
    return {
      factor_id: factorId,
      name: fc.name,
      rulebook_role: rb.role,
      reconciled_role: fc.reconciled_role,
      requirement_state: fc.requirement.state,
      adjudication_disposition: fc.adjudication.disposition,
      required_observations: fc.required_data.observation_ids || [],
      declared_inputs: fc.required_data.declared_inputs || [],
      shared_with_factors: fc.required_data.shared_with_factors || [],
      payload_fields: payloadFields,
      rulebook_inputs: rulebookInputs,
      field_mapping: {
        agrees_with_rulebook: extraInPayload.length === 0 && extraInRulebook.length === 0,
        listed_in_payload_only: extraInPayload,
        listed_in_rulebook_only: extraInRulebook
      },
      classification,
      classification_reason: reason,
      coverage
    };
  });
  const classes = {};
  for (const factor of factors) {
    classes[factor.classification] = classes[factor.classification] || [];
    classes[factor.classification].push(factor.factor_id);
  }
  return { factors, classes };
}

/** One conviction band across the five benchmarks, on the 64 purchased mornings. */
function bandRow(conviction, rows) {
  const byBenchmark = {};
  let tradeYes = 0;
  for (const market of MARKETS) {
    const tally = { hit: 0, miss: 0, flat: 0, no_outcome: 0, no_call: 0 };
    for (const row of rows) {
      if (row.llm.direction === 'NO_CALL') {
        tally.no_call += 1;
        continue;
      }
      const result = row.outcomes[market].llm_result;
      if (!Object.prototype.hasOwnProperty.call(tally, result)) {
        throw new Error(`unexpected ${market} llm_result ${result} on ${row.session_id}`);
      }
      tally[result] += 1;
    }
    const scored = tally.hit + tally.miss;
    byBenchmark[market] = {
      sessions: rows.length,
      directional: rows.length - tally.no_call,
      no_call: tally.no_call,
      scored,
      hit: tally.hit,
      miss: tally.miss,
      flat: tally.flat,
      no_outcome: tally.no_outcome,
      accuracy_pct: pct(tally.hit, scored),
      wilson_lower_95_pct: scored ? wilsonLowerBound(tally.hit, scored) : null
    };
  }
  for (const row of rows) if (row.llm.trade === true) tradeYes += 1;
  return {
    conviction,
    sessions: rows.length,
    trade_answers: tradeYes,
    by_benchmark: byBenchmark
  };
}

/**
 * The conviction bands and the key-factor citations of the 64 assessments already purchased, continuing the
 * report's own conviction block across the four non-primary benchmarks and into the fields the model named.
 * Nothing is paid for, modelled or re-asked: every figure is read from the committed compare record.
 */
function convictionAndFactorUse(inputs) {
  const { compare, pack, report } = inputs;
  const rows = compare.diagnostic.rows;
  if (!Array.isArray(rows) || rows.length !== 64) throw new Error('the compare record must hold the 64 mornings');
  const bandKeys = [1, 2, 3, 4, 5];
  const bands = bandKeys.map(band => bandRow(band, rows.filter(row => row.llm.conviction === band)));
  const noCall = bandRow(null, rows.filter(row => row.llm.conviction === null));
  for (const row of rows) {
    if (row.llm.direction === 'NO_CALL' && row.llm.conviction !== null) {
      throw new Error(`${row.session_id}: a NO_CALL carries a conviction`);
    }
    if (row.llm.direction !== 'NO_CALL' && !bandKeys.includes(row.llm.conviction)) {
      throw new Error(`${row.session_id}: a directional call carries conviction ${row.llm.conviction}`);
    }
  }
  const observations = new Map(pack.sessions.map(session => [session.session_id, session.observations]));
  const use = new Map();
  let citations = 0;
  let answersWithoutFactors = 0;
  let citedWhileAbsent = 0;
  for (const row of rows) {
    const factors = row.llm.key_factors || [];
    if (!factors.length) answersWithoutFactors += 1;
    for (const field of factors) {
      if (!pack.field_order.includes(field)) throw new Error(`${row.session_id}: key factor ${field} is not a supplied field name`);
      citations += 1;
      if (observations.get(row.session_id)[field] === null) citedWhileAbsent += 1;
      const entry = use.get(field) || { field, cited: 0, trade_yes: 0, hit: 0, miss: 0, no_call: 0 };
      entry.cited += 1;
      if (row.llm.trade === true) entry.trade_yes += 1;
      const result = row.outcomes.DXY.llm_result;
      if (result === 'hit' || result === 'miss' || result === 'no_call') entry[result] += 1;
      else throw new Error(`${row.session_id}: unexpected DXY llm_result ${result} on a cited factor`);
      use.set(field, entry);
    }
  }
  const cited = pack.field_order
    .filter(field => use.has(field))
    .map(field => {
      const entry = use.get(field);
      const scored = entry.hit + entry.miss;
      return {
        field,
        cited: entry.cited,
        share_of_64_answers_pct: pct(entry.cited, rows.length),
        trade_yes: entry.trade_yes,
        dxy: {
          hit: entry.hit,
          miss: entry.miss,
          no_call: entry.no_call,
          scored,
          accuracy_pct: pct(entry.hit, scored)
        }
      };
    })
    .sort((a, b) => b.cited - a.cited || pack.field_order.indexOf(a.field) - pack.field_order.indexOf(b.field));
  const byBand = {};
  for (const band of ['1', '2', '3', '4', '5', 'null']) {
    const counted = {};
    for (const row of rows) {
      const key = row.llm.conviction === null ? 'null' : String(row.llm.conviction);
      if (key !== band) continue;
      for (const field of row.llm.key_factors || []) counted[field] = (counted[field] || 0) + 1;
    }
    byBand[band] = Object.entries(counted)
      .sort((a, b) => b[1] - a[1] || pack.field_order.indexOf(a[0]) - pack.field_order.indexOf(b[0]))
      .slice(0, 5)
      .map(([field, count]) => ({ field, cited: count }));
  }
  return {
    source: 'data/usd-layer1-inputs/usd-llm-challenger-v2-run-8308-compare.json (rows: llm.conviction, llm.key_factors, llm.trade, outcomes)',
    conviction_bands: {
      note: report.conviction.note,
      counts: compare.diagnostic.conviction.counts,
      null_count: compare.diagnostic.conviction.null_count,
      mean_on_directional_calls: compare.diagnostic.conviction.mean_on_directional_calls,
      bands: bands.concat([{ ...noCall, conviction: null, label: 'NO_CALL' }]),
      reading:
        'conviction 1 and 2 never carry a trade answer; every trade answer sits in band 3 (10 of 12) or band 4 (3 of 3); band 5 was never used'
    },
    factor_utilisation: {
      note:
        'key_factors are the fields the model itself named, at most three per answer; a citation counts answers that named that field, not a weight and not a rule',
      citations_total: citations,
      citations_per_answer_max: 3,
      answers_without_a_citation: answersWithoutFactors,
      citations_of_a_field_absent_that_morning: citedWhileAbsent,
      cited_fields: cited,
      never_cited_fields: pack.field_order.filter(field => !use.has(field)),
      by_conviction_band_top_cited: byBand
    }
  };
}

/** One model's tally on one benchmark over a chosen set of compare rows. */
function marketTally(rows, market, model) {
  const tally = { hit: 0, miss: 0, flat: 0, no_outcome: 0, no_call: 0 };
  for (const row of rows) {
    if (model === 'llm' && row.llm.direction === 'NO_CALL') {
      tally.no_call += 1;
      continue;
    }
    const result = row.outcomes[market][model === 'llm' ? 'llm_result' : 'engine_result'];
    if (!Object.prototype.hasOwnProperty.call(tally, result)) {
      throw new Error(`unexpected ${market} ${model} result ${result} on ${row.session_id}`);
    }
    tally[result] += 1;
  }
  const scored = tally.hit + tally.miss;
  return {
    sessions: rows.length,
    ...tally,
    scored,
    accuracy_pct: pct(tally.hit, scored),
    wilson_lower_95_pct: scored ? wilsonLowerBound(tally.hit, scored) : null
  };
}

/**
 * The same purchased answers split by whether the morning's payload was the full 24 fields. Not a second
 * verdict and not a correction of the report: a sensitivity reading that shows whether the missing cells sit
 * on the mornings where the challenger happened to be right or wrong.
 */
function coverageSensitivity(compare, pack) {
  const complete = new Set(
    pack.sessions
      .filter(session => pack.field_order.every(field => session.observations[field] !== null && session.observations[field] !== undefined))
      .map(session => session.session_id)
  );
  const rows = compare.diagnostic.rows;
  const groups = {
    complete_24_of_24: rows.filter(row => complete.has(row.session_id)),
    with_a_gap: rows.filter(row => !complete.has(row.session_id))
  };
  const out = { complete_mornings: groups.complete_24_of_24.length, mornings_with_a_gap: groups.with_a_gap.length };
  for (const [name, groupRows] of Object.entries(groups)) {
    const block = {};
    for (const market of MARKETS) {
      block[market] = { llm: marketTally(groupRows, market, 'llm'), engine: marketTally(groupRows, market, 'engine') };
    }
    out[name] = block;
  }
  const dxy = name => out[name].DXY;
  out.reading =
    `DXY: the challenger scored ${dxy('complete_24_of_24').llm.hit} of ${dxy('complete_24_of_24').llm.scored} ` +
    `(${dxy('complete_24_of_24').llm.accuracy_pct}%) on the ${out.complete_mornings} complete mornings and ` +
    `${dxy('with_a_gap').llm.hit} of ${dxy('with_a_gap').llm.scored} (${dxy('with_a_gap').llm.accuracy_pct}%) on the ` +
    `${out.mornings_with_a_gap} with a gap; the engine scored ${dxy('complete_24_of_24').engine.hit} of ` +
    `${dxy('complete_24_of_24').engine.scored} (${dxy('complete_24_of_24').engine.accuracy_pct}%) and ` +
    `${dxy('with_a_gap').engine.hit} of ${dxy('with_a_gap').engine.scored} (${dxy('with_a_gap').engine.accuracy_pct}%). ` +
    'A split this small is a sensitivity check, not a finding.';
  return out;
}

/** The reconciliation with the Data Gatherer's declared dataset and its five-market material. */
function gathererReconciliation(inputs) {
  const { pack, ladderPack, report, sealRecord, v12Results, selection } = inputs;
  const declared = pack.experiment.dataset;
  const ceiling = report.sample.dataset;
  if (declared.series !== ceiling.series || declared.version !== ceiling.version || declared.set_sha256 !== ceiling.set_sha256) {
    throw new Error('the pack dataset and the report dataset are not the same sealed dataset');
  }
  if (declared.seal_id !== sealRecord.dataset.seal_id || declared.set_sha256 !== sealRecord.dataset.set_sha256) {
    throw new Error('the payload does not declare the sealed dataset version 12 record');
  }
  const marketTotals = {
    DXY: {
      basis: 'the 84-morning frame of the sealed version 12 run (selection.json#frame)',
      hit: selection.frame.engine_hit,
      miss: selection.frame.engine_miss,
      scored: selection.frame.sessions
    }
  };
  for (const market of v12Results.four_market_direction.markets) {
    marketTotals[market.key] = {
      basis: 'sealed version 12 / Phase 22 four-market directional results',
      hit: market.hit,
      miss: market.miss,
      flat: market.flat,
      no_outcome: market.no_outcome,
      scored: market.scored,
      calls: market.calls
    };
  }
  marketTotals.BTCUSD = {
    basis: 'Phase 22 FTMO BTCUSD broker crypto CFD hourly mid series',
    hit: v12Results.condition_2_btcusd.hit,
    miss: v12Results.condition_2_btcusd.miss,
    flat: v12Results.condition_2_btcusd.flat,
    no_outcome: v12Results.condition_2_btcusd.no_outcome,
    scored: v12Results.condition_2_btcusd.scored,
    calls: v12Results.condition_2_btcusd.calls
  };
  const llmOn64 = {};
  const engineOn64 = {};
  for (const market of MARKETS) {
    const llm = report.directional.samples.extended.llm[market];
    const engine = report.directional.samples.extended.engine[market];
    llmOn64[market] = { hit: llm.hit, miss: llm.miss, flat: llm.flat, no_outcome: llm.no_outcome, no_call: llm.no_call, scored: llm.scored, accuracy_pct: llm.accuracy_pct };
    engineOn64[market] = { hit: engine.hit, miss: engine.miss, flat: engine.flat, no_outcome: engine.no_outcome, no_call: engine.no_call, scored: engine.scored, accuracy_pct: engine.accuracy_pct };
  }
  return {
    dataset: {
      series: declared.series,
      version: declared.version,
      seal_id: declared.seal_id,
      set_sha256: declared.set_sha256,
      sealed_on: declared.sealed_on,
      window: declared.window,
      seal_record: 'data/usd-layer1-inputs/usd-25f-dataset-v12-seal-record-v1.json',
      both_packs_declare_it: ladderPack.experiment.dataset.set_sha256 === declared.set_sha256 && ladderPack.experiment.dataset.seal_id === declared.seal_id
    },
    latest_gatherer_field_pack: {
      note:
        'the Data Gatherer phase 20 24-field candidate of 2026-12-27 (fields-24-candidate.json) is the newest field pack it declares; it is private, not committed here, and was not the source of either challenger pack. Its identity is recorded here; what it would change on these two samples is transcribed in INPUT_COVERAGE_AUDIT_20261227.md and re-readable with --gatherer-pack <path>',
      schema: GATHERER_PACK.schema,
      bytes: GATHERER_PACK.bytes,
      sha256: GATHERER_PACK.sha256
    },
    five_market_samples: {
      looked_for: 'the Data Gatherer five balanced 32-correct/32-incorrect market samples',
      found_in_this_checkout: false,
      searched: [
        'data/usd-layer1-inputs (every JSON in this checkout)',
        'docs/research/usd-session and docs/dashboard-design',
        'docs/orchestration and the 25-factor owner-decision and requirements notes',
        'the Data Gatherer checkout and its private usd25f store (file names and contents)'
      ],
      what_the_repositories_do_hold: {
        sealed_v12_market_outcome_totals: marketTotals,
        v2_primary_sample: {
          mornings: selection.experiment.balanced_primary.sessions,
          engine_hit: report.sample.balanced_cohorts.engine_hit,
          engine_miss: report.sample.balanced_cohorts.engine_miss
        },
        v2_extended_sample: { mornings: report.sample.extended, engine_hit: report.sample.cohorts.engine_hit, engine_miss: report.sample.cohorts.engine_miss },
        llm_outcomes_by_market_on_the_64: llmOn64,
        engine_outcomes_by_market_on_the_64: engineOn64
      },
      needed:
        'the file, sample ids or rule that defines the five 32/32 market samples; no such record exists in either checkout, so none can be reconciled against the payload until it is named'
    }
  };
}

/** The source family each supplied field belongs to, for grouping the gaps in words. */
const FIELD_GROUPS = Object.freeze({
  broad_dollar_d5_pct: 'broad_dollar_and_usd_crosses',
  broad_dollar_d1_pct: 'broad_dollar_and_usd_crosses',
  usdjpy_d1_pct: 'broad_dollar_and_usd_crosses',
  usdchf_d1_pct: 'broad_dollar_and_usd_crosses',
  vix_d5_chg: 'vix_five_session_change',
  fx_eurusd_momentum_1s_pct: 'session_momentum',
  fx_eurusd_momentum_5s_pct: 'session_momentum',
  fx_usdjpy_momentum_1s_pct: 'session_momentum',
  nasdaq100_price: 'equity_proxy',
  nasdaq100_d5_pct: 'equity_proxy'
});

/** Every field the two packs leave short, and every factor the payload cannot represent numerically. */
function remainingRequirements(v2, ladder, factorAudit) {
  const ladderByField = new Map(ladder.fields.map(row => [row.field, row]));
  const gapRows = v2.fields
    .filter(row => row.missing || ladderByField.get(row.field).missing)
    .map(row => {
      const l = ladderByField.get(row.field);
      return {
        field: row.field,
        group: FIELD_GROUPS[row.field] || 'other',
        series: row.series,
        observations_required: row.observations_required,
        age_profile: row.age_profile,
        max_age_business_days: row.max_age_business_days,
        required_by: row.required_by,
        v2_purchased_missing: row.missing,
        v2_purchased_sessions: row.missing_sessions,
        ladder_proposed_missing: l.missing,
        ladder_proposed_sessions: l.missing_sessions,
        over_age_bound: row.over_age_bound + l.over_age_bound
      };
    });
  const groups = {};
  for (const row of gapRows) {
    groups[row.group] = groups[row.group] || { fields: [], v2_missing: 0, ladder_missing: 0 };
    groups[row.group].fields.push(row.field);
    groups[row.group].v2_missing += row.v2_purchased_missing;
    groups[row.group].ladder_missing += row.ladder_proposed_missing;
  }
  const byClass = factorAudit.classes;
  return {
    stale_readings: {
      v2_purchased_over_age_bound: v2.fields.reduce((sum, row) => sum + row.over_age_bound, 0),
      ladder_proposed_over_age_bound: ladder.fields.reduce((sum, row) => sum + row.over_age_bound, 0),
      reading:
        'no supplied reading is older than its declared age bound in either pack: the shortfall is missing evidence, not staleness'
    },
    field_gaps: gapRows,
    gap_groups: groups,
    factor_classes: byClass,
    factors_with_no_operational_representation: (byClass.no_operational_representation || []).map(id => {
      const factor = factorAudit.factors.find(entry => entry.factor_id === id);
      return {
        factor_id: id,
        name: factor.name,
        rulebook_role: factor.rulebook_role,
        requirement_state: factor.requirement_state,
        required_observations: factor.required_observations
      };
    }),
    factors_with_context_only: (byClass.context_flag_only || []).map(id => {
      const factor = factorAudit.factors.find(entry => entry.factor_id === id);
      return {
        factor_id: id,
        name: factor.name,
        required_observations: factor.required_observations,
        what_travels: CONTEXT_ONLY[id]
      };
    }),
    factors_with_partial_numeric_coverage: (byClass.numeric_partial || []).map(id => {
      const factor = factorAudit.factors.find(entry => entry.factor_id === id);
      return { factor_id: id, name: factor.name, missing_by_field: factor.coverage.v2_purchased.missing_by_field };
    })
  };
}

/** What the owner is asked to approve next: assessment work on the bought answers, and nothing paid. */
function proposedExpandedScope(inputs) {
  const { v2, ladder, sensitivity, factorAudit, convictionUse } = inputs;
  const use = convictionUse.factor_utilisation;
  const partial = factorAudit.classes.numeric_partial || [];
  const absent = factorAudit.classes.no_operational_representation || [];
  const contextOnly = factorAudit.classes.context_flag_only || [];
  return {
    status: 'PROPOSED_FOR_APPROVAL: nothing in this list is built, run, registered or paid for',
    principle:
      'every item below reads only the answers already purchased in execution 8308 and the committed files; no item asks a model anything, and no programmatic rule, weight or threshold is designed or changed',
    items: [
      {
        id: 'A1',
        title: 'conviction bands across the five benchmarks',
        what: 'the band table the report prints for DXY, extended to EUR/USD, XAU/USD, NAS100 and BTC/USD, with the trade answers per band',
        state: 'computed from the 64 bought assessments in this file; publishing it needs no paid request',
        evidence: 'conviction 1 and 2 never carry a trade answer; 10 of 12 band-3 answers and 3 of 3 band-4 answers do; band 5 was never used'
      },
      {
        id: 'A2',
        title: 'factor utilisation from the model\'s own key_factors',
        what: 'which of the 24 supplied fields the model named, how often, with what DXY result, and by band',
        state: 'computed in this file; publishing it needs no paid request',
        evidence:
          `${use.citations_total} citations over 64 answers; ${use.cited_fields.length} fields cited, ${use.never_cited_fields.length} never cited; ` +
          `${use.citations_of_a_field_absent_that_morning} citations of a field that was null that morning`
      },
      {
        id: 'A3',
        title: 'coverage-gated sensitivity reading',
        what: 'the same answers split by whether the morning carried all 24 fields (29 mornings) or at least one gap (35 mornings)',
        state: 'computed in this file as a sensitivity check only; it is not a second verdict and does not replace the report figure',
        evidence: sensitivity.reading
      },
      {
        id: 'A4',
        title: 'rebuild both payload packs from the newest Data Gatherer 24-field candidate before any further paid request',
        what:
          'the two packs were built from the version 12 inputs, whose broad-dollar and USD-cross fields are absent on 29 of 64 and 18 of 41 mornings; ' +
          'the Data Gatherer phase 20 candidate of 2026-12-27 carries those fields for every session',
        state: 'needs approval: it changes the payload bytes, so a new pack digest and a new registration would be required before any execution',
        evidence: `V2 pack ${v2.cells.missing} of ${v2.cells.total} cells missing (${v2.sessions_complete_24_of_24} complete mornings); ladder pack ${ladder.cells.missing} of ${ladder.cells.total} missing (${ladder.sessions_complete_24_of_24} complete)`
      },
      {
        id: 'A5',
        title: 'name the five balanced 32/32 market samples',
        what: 'the record the Data Gatherer holds that defines five market samples of 32 correct and 32 incorrect; no file, sample id or rule for it is in either checkout',
        state: 'blocked on the reference; nothing can be reconciled against it until it is named'
      },
      {
        id: 'A6',
        title: 'sources for the factors the payload cannot represent',
        what:
          `${partial.length} factors read numeric fields that are partly missing, ${absent.length} have no operational representation and ${contextOnly.length} travel as a context flag only`,
        state: 'collection question for the Data Gatherer and the owner; no paid model request depends on it now'
      }
    ],
    not_proposed: [
      'any further paid model request: the 41-session ladder stays prepared, packed, unrun and owner-paused',
      'any change to the programmatic engine, its weights, rule, thresholds or band formula',
      'any change to a measured figure in the report, the results file or the dashboard page',
      'any execution on the 41 ladder mornings'
    ]
  };
}

/** The five factor states in words, so a reader does not have to infer them from the code. */
const FACTOR_CLASS_NOTES = Object.freeze({
  numeric_complete: 'every numeric field the factor reads is supplied on every morning of both packs',
  numeric_partial:
    'the factor reads numeric fields and at least one cell is missing on one of the two packs; the missing cells are listed on the factor',
  consolidated_into_another_factor:
    'legitimately consolidated: the rulebook marks the row counted_elsewhere, so it carries no vote or reading of its own and names data another factor already owns; not missing evidence',
  context_flag_only:
    'represented only by a contextual flag or labelled object in the payload, not by one of the 24 numeric fields',
  no_operational_representation:
    'no numeric field and no contextual flag: the row is excluded by the rulebook or its observations are event-missing'
});

function documentOf(inputs) {
  const { pack, selection, ladderPack, ladderSelection, requirements, rulebook, collection, compare, report, provenance } = inputs;
  const v2 = packAudit(pack, selection, requirements, {
    key: 'v2_purchased',
    label: 'the 64 purchased mornings of execution 8308',
    note: 'the blinded pack the paid request sent; 54 of the 64 are the balanced primary sample'
  });
  const ladder = packAudit(ladderPack, ladderSelection, requirements, {
    key: 'ladder_proposed',
    label: 'the 41 ladder-eligible mornings of the paused proposal',
    note: 'L01 to L41, prepared and packed, NOT_RUN: the owner paused the proposed paid request on 2026-12-27'
  });
  const packs = { v2_purchased: v2, ladder_proposed: ladder };
  const factorsResult = factorAudit({ pack, rulebook, collection, packs });
  const convictionUse = convictionAndFactorUse({ compare, pack, report });
  const sensitivity = coverageSensitivity(compare, pack);
  const reconciliation = gathererReconciliation({ pack, ladderPack, report, selection, sealRecord: inputs.sealRecord, v12Results: inputs.v12Results });
  const remaining = remainingRequirements(v2, ladder, factorsResult);
  const scope = proposedExpandedScope({ v2, ladder, sensitivity, factorAudit: factorsResult, convictionUse });
  return {
    schema_version: SCHEMA,
    built_on: BUILT_ON,
    experiment_id: pack.experiment.id,
    title: pack.experiment.title,
    research_only: true,
    status: 'DIAGNOSTIC_ONLY',
    builder: 'scripts/audit_usd_llm_challenger_v2_inputs.js [--check] [--gatherer-pack <fields-24-candidate.json>]',
    purpose:
      'a factor-by-factor and day-by-day audit of the inputs the USD LLM Analysis Challenger V2 payload actually supplied against the original 25-factor adjudication, on the 64 purchased mornings and on the 41 ladder-eligible mornings of the paused proposal, with the conviction-band and key-factor utilisation of the assessments already purchased',
    authority: report.authority,
    provenance,
    declared_requirements: {
      model_fields: requirements.field_vocabulary.rows.length,
      sources: [
        'data/usd-layer1-inputs/usd-25f-implementation-requirements-v1.json#field_vocabulary.rows (observations required, age profile, age bound, the factor that reads each field)',
        'config/usd_l1_factor_rulebook_v1.json#age_profiles (what each age profile means)',
        'data/usd-layer1-inputs/usd-25f-factor-collection-table-v1.json#factors (requirement state and the observations each factor asks for)',
        'docs/research/final/usd/final-asset-analysis/USD_Asset_Level_Final_Adjudication_Stage3_2026-11-04.md (25 factor sections, 182 ordered probes)'
      ],
      age_profiles: rulebook.age_profiles,
      fields: requirements.field_vocabulary.rows.map(row => ({
        field: row.id,
        series: row.series,
        unit: row.unit,
        form: row.form,
        observations_required: row.observations_required,
        age_profile: row.age_profile,
        max_age_business_days: row.max_age_business_days,
        required_by: row.required_by
      }))
    },
    packs,
    factors: factorsResult.factors,
    factor_classes: factorsResult.classes,
    factor_class_notes: FACTOR_CLASS_NOTES,
    conviction_and_factor_use: convictionUse,
    coverage_sensitivity: sensitivity,
    gatherer_reconciliation: reconciliation,
    remaining_data_requirements: remaining,
    proposed_expanded_assessment_scope: scope,
    limits: [
      'this is an audit of what the payload supplied, not of what the sources hold: a cell counted missing here is missing from the pack that was sent, and the Data Gatherer may hold the reading',
      'the ladder pack of 41 mornings is the paused proposal and was never sent to a model; its coverage is reported because it is already built and would be the payload of any further request',
      'a gap is counted per field per morning: the missing cells are counts of absent observations, not of wrong ones',
      'conviction is the analyst own 1 to 5 answer and not the rulebook band; key_factors are the fields the model named and carry no weight',
      'the coverage-gated split is a sensitivity reading on the same answers and is not a second verdict',
      'none of the factors with no operational representation is counted as missing data by the engine: the rulebook excludes two and marks two event-missing',
      'the five balanced 32/32 market samples named in the request were not found in either checkout; the five-market records that do exist are reproduced in gatherer_reconciliation and are not the same thing'
    ],
    not_claimed: [
      'no verdict, no edge, no approval, no validated factor and no position',
      'no paid request: nothing in this audit calls a model or the network',
      'no change to the report, the results file, the ladder selection, the packs, the rulebook, the engine or the dashboard',
      'no claim that the payload carried the wrong dataset: it carried the version 12 inputs it named, and the audit states what those inputs held'
    ]
  };
}

/** Read-only diagnostic: what the newest Data Gatherer 24-field candidate would change on the two samples. */
function gathererPackReport(file, selection, ladderSelection) {
  const bytes = fs.readFileSync(file);
  const digest = sha256(bytes);
  if (bytes.length !== GATHERER_PACK.bytes || digest !== GATHERER_PACK.sha256) {
    throw new Error(
      `the gatherer pack is ${bytes.length} bytes sha256 ${digest}, not the recorded ${GATHERER_PACK.bytes} bytes sha256 ${GATHERER_PACK.sha256}`
    );
  }
  const pack = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
  if (pack.schema_version !== GATHERER_PACK.schema) {
    throw new Error(`the gatherer pack schema is ${pack.schema_version}, not ${GATHERER_PACK.schema}`);
  }
  const index = new Map(pack.sessions.dates.map((date, i) => [date, i]));
  const fields = Object.keys(pack.fields);
  const over = rows => {
    let cells = 0;
    let missing = 0;
    let complete = 0;
    const missingByField = {};
    const incomplete = [];
    for (const row of rows) {
      const i = index.get(row.date);
      if (i === undefined) throw new Error(`the gatherer pack has no session ${row.date}`);
      const gaps = [];
      for (const field of fields) {
        cells += 1;
        const value = pack.fields[field].values[i];
        if (value === null || value === undefined) {
          missing += 1;
          missingByField[field] = (missingByField[field] || 0) + 1;
          gaps.push(field);
        }
      }
      if (!gaps.length) complete += 1;
      else incomplete.push({ session_id: row.session_id, date: row.date, missing: gaps });
    }
    return { sessions: rows.length, cells, supplied: cells - missing, missing, complete_mornings: complete, missing_by_field: missingByField, incomplete };
  };
  return {
    ok: true,
    pack: { path: file, bytes: bytes.length, sha256: digest, schema_version: pack.schema_version, sessions: pack.sessions.count },
    over_v2_purchased: over(selection.rows),
    over_ladder_proposed: over(ladderSelection.rows),
    note: 'read-only: nothing is written, the committed audit file is untouched and this is not part of --check'
  };
}

function main() {
  const gathererIndex = process.argv.indexOf('--gatherer-pack');
  if (gathererIndex !== -1) {
    const file = process.argv[gathererIndex + 1];
    if (!file) throw new Error('--gatherer-pack needs the path of fields-24-candidate.json');
    console.log(JSON.stringify(gathererPackReport(file, readJson(SELECTION_FILE), readJson(LADDER_SELECTION_FILE)), null, 2));
    return;
  }
  const inputs = {
    pack: readJson(PACK_FILE),
    selection: readJson(SELECTION_FILE),
    ladderPack: readJson(LADDER_PACK_FILE),
    ladderSelection: readJson(LADDER_SELECTION_FILE),
    requirements: readJson(REQUIREMENTS_FILE),
    rulebook: readJson(RULEBOOK_FILE),
    collection: readJson(COLLECTION_FILE),
    compare: readJson(COMPARE_FILE),
    report: readJson(REPORT_FILE),
    sealRecord: readJson(SEAL_RECORD_FILE),
    v12Results: readJson(V12_RESULTS_FILE),
    provenance: provenanceOf({
      pack_v2: PACK_FILE,
      selection_v2: SELECTION_FILE,
      pack_ladder: LADDER_PACK_FILE,
      selection_ladder: LADDER_SELECTION_FILE,
      implementation_requirements: REQUIREMENTS_FILE,
      factor_rulebook: RULEBOOK_FILE,
      factor_collection: COLLECTION_FILE,
      compare_record: COMPARE_FILE,
      report: REPORT_FILE,
      dataset_v12_seal_record: SEAL_RECORD_FILE,
      v12_phase22_results: V12_RESULTS_FILE
    })
  };
  const output = text(documentOf(inputs));
  const file = {
    file: relative(OUT_FILE),
    bytes: Buffer.byteLength(output, 'utf8'),
    sha256: sha256(output)
  };
  if (process.argv.includes('--check')) {
    const current = fs.existsSync(OUT_FILE) ? fs.readFileSync(OUT_FILE, 'utf8').replace(/\r\n/g, '\n') : null;
    if (current !== output) {
      console.error(`${file.file} is stale against this build; rebuild it without --check`);
      process.exit(1);
    }
    console.log(JSON.stringify({ ok: true, files: [file] }, null, 2));
    return;
  }
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, output, 'utf8');
  console.log(JSON.stringify({ ok: true, generated: [file] }, null, 2));
}

if (require.main === module) main();

module.exports = {
  SCHEMA,
  OUT_FILE,
  GATHERER_PACK,
  packAudit,
  factorAudit,
  convictionAndFactorUse,
  coverageSensitivity,
  documentOf,
  gathererPackReport
};
