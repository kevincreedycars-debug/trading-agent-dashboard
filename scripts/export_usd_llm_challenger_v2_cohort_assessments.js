'use strict';

/**
 * The 88-morning USD LLM Analysis Challenger V2 cohort expansion assessments, exported in the shape the
 * backtester reads, for the Data Gatherer's expanded mathematical L2L simulation:
 *
 *   data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-assessment-export.json
 *   (schema usd-l1-llm-challenger-v2-cohort-assessment-export-v1)
 *
 * Each per_session row carries the engine's answer in the sealed executable record's own field names, read from
 * the committed cohort selection record (answer_key.rows), and the challenger's answer of execution 8310 under
 * `challenger`, read from the committed cohort report. The five market outcomes of every morning sit on the row
 * so either arm can be scored offline with the same code.
 *
 * The l2l block is the handover: the side rule, the arming and the gate readings the two models are mapped
 * through, the 41 sessions the archived ladder can price, and the 5 of the 88 mornings that overlap them. No
 * simulation is run here and no price is read; the expanded mathematical implementation is the consumer.
 *
 *   node scripts/export_usd_llm_challenger_v2_cohort_assessments.js           # writes the file
 *   node scripts/export_usd_llm_challenger_v2_cohort_assessments.js --check   # rebuilds in memory, byte for byte
 *
 * Research only. A diagnostic comparison, not an edge, an approval, a position or an order.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const l2l = require('../lib/layer1_backtesting/usd_llm_challenger_v2_l2l');

const ROOT = path.resolve(__dirname, '..');
const INPUTS = path.join(ROOT, 'data', 'usd-layer1-inputs');
const REPORT_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-cohort-report.json');
const SELECTION_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-cohort-selection.json');
const ANSWERS_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-cohort-run-8310-answers.json');
const RUN_RECORD_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-cohort-run-8310-record.json');
const PURCHASED_RESULTS_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-results-v1.json');
const OUT_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-cohort-assessment-export.json');

const SCHEMA = 'usd-l1-llm-challenger-v2-cohort-assessment-export-v1';
const REPORT_SCHEMA = 'usd-l1-llm-challenger-v2-cohort-report';
const BUILT_ON = '2026-12-28';

/** The five markets in the order the contract, the report and the page use. */
const MARKETS = ['DXY', 'EURUSD', 'XAUUSD', 'NAS100', 'BTCUSD'];
/** The four USD-quoted lanes an L2L simulation can trade; DXY is the benchmark only. */
const LANES_TRADED = ['EURUSD', 'XAUUSD', 'NAS100', 'BTCUSD'];
/** The engine fields carried in the sealed executable record's own field names. */
const ENGINE_FIELDS = [
  'outcome', 'direction', 'band', 'net_score', 'failed_checks', 'usable_signals', 'usable_families',
  'gate', 'gate_value', 'calendar_staged', 'trade'
];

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

function provenanceOf(files) {
  const out = {};
  for (const [name, file] of Object.entries(files)) {
    if (!file || !fs.existsSync(file)) continue;
    const bytes = fs.readFileSync(file);
    out[name] = { path: relative(file), bytes: bytes.length, sha256: sha256(bytes) };
  }
  return out;
}

function sameArray(left, right) {
  return Array.isArray(left) && Array.isArray(right) &&
    left.length === right.length && left.every((value, index) => value === right[index]);
}

/**
 * One engine-compatible row: the engine's answer from the committed selection record's answer key, the
 * challenger's answer from the cohort report, and the five market outcomes of the same morning.
 */
function rowOf(reportRow, keyRow) {
  const id = reportRow.session_id;
  if (!keyRow) throw new Error(`the selection answer key carries no row for ${id}`);
  if (keyRow.date !== reportRow.date) {
    throw new Error(`${id}: the report date ${reportRow.date} is not the answer key's ${keyRow.date}`);
  }
  if (!sameArray(keyRow.cohorts, reportRow.cohorts)) {
    throw new Error(`${id}: the report cohorts differ from the answer key's`);
  }
  if (keyRow.ladder_eligible !== reportRow.ladder_eligible) {
    throw new Error(`${id}: the report ladder flag differs from the answer key's`);
  }
  for (const field of ['direction', 'band', 'trade', 'outcome', 'net_score', 'gate', 'gate_value', 'calendar_staged']) {
    if (keyRow.engine[field] !== reportRow.engine[field]) {
      throw new Error(`${id}: the report engine ${field} differs from the answer key's`);
    }
  }
  if (!sameArray(keyRow.engine.failed_checks, reportRow.engine.failed_checks)) {
    throw new Error(`${id}: the report engine failed_checks differ from the answer key's`);
  }
  const engineSide = {};
  for (const field of ENGINE_FIELDS) {
    if (keyRow.engine[field] === undefined) {
      throw new Error(`${id}: the answer key carries no engine ${field}`);
    }
    engineSide[field] = Array.isArray(keyRow.engine[field]) ? keyRow.engine[field].slice() : keyRow.engine[field];
  }
  const outcomes = {};
  for (const market of MARKETS) {
    const outcome = reportRow.outcomes[market];
    if (!outcome) throw new Error(`${id}: no ${market} outcome`);
    outcomes[market] = {
      move_pct: outcome.move_pct,
      market_direction: outcome.market_direction,
      engine_predicts: outcome.engine_predicts,
      llm_predicts: outcome.llm_predicts,
      engine_result: outcome.engine_result,
      llm_result: outcome.llm_result
    };
  }
  return {
    session_id: id,
    date: reportRow.date,
    exposure: reportRow.exposure,
    split: reportRow.split,
    cohorts: reportRow.cohorts.slice(),
    ladder_eligible: reportRow.ladder_eligible,
    ...engineSide,
    challenger: {
      direction: reportRow.llm.direction,
      band: reportRow.llm.conviction === undefined ? null : reportRow.llm.conviction,
      trade: reportRow.llm.trade === true,
      key_factors: reportRow.llm.key_factors.slice(),
      counter_narrative: reportRow.llm.counter_narrative,
      rationale: reportRow.llm.rationale,
      abstention_reason: reportRow.llm.abstention_reason === undefined ? null : reportRow.llm.abstention_reason
    },
    outcomes
  };
}

/** The l2l handover block: the side rule, the ladder eligibility and the overlap, with no simulation run. */
function l2lBlockOf(rows, selection) {
  const eligible = selection.l2l && Array.isArray(selection.l2l.ladder_eligible_sessions)
    ? selection.l2l.ladder_eligible_sessions.slice()
    : null;
  if (!eligible || eligible.length !== 41) {
    throw new Error(`the selection records ${eligible ? eligible.length : 0} ladder-eligible sessions, not 41`);
  }
  const overlap = rows.filter(row => row.ladder_eligible).map(row => ({
    session_id: row.session_id,
    date: row.date,
    exposure: row.exposure,
    cohorts: row.cohorts.slice(),
    engine: { direction: row.direction, trade: row.trade },
    challenger: { direction: row.challenger.direction, band: row.challenger.band, trade: row.challenger.trade }
  }));
  return {
    consumer: 'the Data Gatherer expanded mathematical L2L implementation, applied afterwards to these Astra predictions',
    status: 'DEFERRED_TO_EXPANDED_IMPLEMENTATION',
    simplified_ladder_run_here: false,
    legacy_rules_not_run: l2l.RULES.slice(),
    side_of_direction: { ...l2l.SIDE_OF_DIRECTION },
    side_rule: l2l.SIDE_RULE,
    arming: l2l.ARMING,
    gates: { primary: 'directional', secondary: 'trade' },
    lanes_traded: LANES_TRADED.slice(),
    primary_benchmark: 'DXY',
    archived_ladder_sessions: eligible.length,
    ladder_eligible_sessions: eligible,
    overlap_sessions: overlap,
    overlap_count: overlap.length,
    note:
      'every one of the 88 mornings is carried so the expanded implementation can price whatever its own rule ' +
      'allows; the 5 mornings here are the ones inside the 41 sessions the archived ladder can already price, ' +
      'and they are recorded for comparison, not scored'
  };
}

/** The whole export, assembled from the committed cohort report and selection record. */
function documentOf(inputs) {
  const { report, selection, provenance } = inputs;
  if (report.schema_version !== REPORT_SCHEMA) {
    throw new Error(`the report schema is ${report.schema_version}, not ${REPORT_SCHEMA}`);
  }
  if (report.rows.length !== 88 || report.sample.sessions !== 88) {
    throw new Error('the report is not the 88-morning cohort expansion this export names');
  }
  const keyRows = selection.answer_key && Array.isArray(selection.answer_key.rows)
    ? selection.answer_key.rows
    : null;
  if (!keyRows || keyRows.length !== 88) {
    throw new Error('the selection record must carry the 88-row answer key');
  }
  const keyById = new Map(keyRows.map(row => [row.session_id, row]));
  const rows = report.rows.map(reportRow => rowOf(reportRow, keyById.get(reportRow.session_id)));
  if (new Set(rows.map(row => row.session_id)).size !== rows.length) {
    throw new Error('the export rows repeat a session id');
  }
  const overlap = l2lBlockOf(rows, selection);
  if (overlap.overlap_count !== 5) {
    throw new Error(`the ladder overlap is ${overlap.overlap_count} mornings, not the 5 the selection records`);
  }
  const reasons = rows.reduce((tally, row) => {
    const reason = row.challenger.abstention_reason;
    if (reason !== null) tally[reason] = (tally[reason] || 0) + 1;
    return tally;
  }, {});
  const run = report.run;
  return {
    schema_version: SCHEMA,
    built_on: BUILT_ON,
    research_only: true,
    builder: 'scripts/export_usd_llm_challenger_v2_cohort_assessments.js [--check]',
    purpose:
      'the USD LLM Analysis Challenger V2 cohort expansion assessments over the 88-morning balanced union, ' +
      'exported in the shape the backtester reads so the Data Gatherer\u2019s expanded mathematical L2L ' +
      'implementation can be applied to these Astra predictions afterwards with the engine\u2019s own field names ' +
      'and one side rule for both models',
    authority: report.authority,
    source: {
      report: provenance.report,
      selection: provenance.selection,
      answers: provenance.answers,
      run_record: provenance.run_record,
      purchased_results: provenance.purchased_results
    },
    experiment: {
      id: report.experiment_id,
      title: report.title,
      arm: 'cohort_expansion_88',
      sessions: report.sample.sessions,
      cohorts: report.sample.cohorts,
      exposure: report.sample.exposure,
      splits: report.sample.splits
    },
    model: {
      provider: run.model.provider,
      model_id: run.model.model_id,
      api: run.model.api,
      reasoning_effort: run.model.reasoning_effort,
      built_in_tools: run.model.built_in_tools,
      returned_model: run.model.returned_model,
      tokens: run.tokens,
      execution_id: Number(run.execution.execution_id),
      cost_usd: run.cost.total_usd
    },
    assessment_contract: {
      direction: 'BULLISH, BEARISH or NO_CALL',
      band: 'the analyst\u2019s own conviction, 1 to 5, null on NO_CALL',
      trade: 'the analyst\u2019s own yes or no, read as given',
      extra_fields: ['key_factors', 'counter_narrative', 'rationale', 'abstention_reason'],
      engine_fields: ENGINE_FIELDS.slice(),
      outcomes: 'the five market moves and both arms\u2019 scored results per morning, as the committed cohort report records them'
    },
    l2l: overlap,
    per_session: rows,
    summary: {
      sessions: rows.length,
      ladder_eligible_mornings: overlap.overlap_sessions.map(entry => entry.date),
      challenger_directions: {
        BULLISH: rows.filter(row => row.challenger.direction === 'BULLISH').length,
        BEARISH: rows.filter(row => row.challenger.direction === 'BEARISH').length,
        NO_CALL: rows.filter(row => row.challenger.direction === 'NO_CALL').length
      },
      challenger_trades: rows.filter(row => row.challenger.trade === true).length,
      challenger_abstention_reasons: reasons,
      engine_trades: rows.filter(row => row.trade === true).length,
      engine_outcomes: rows.reduce((tally, row) => {
        tally[row.outcome] = (tally[row.outcome] || 0) + 1;
        return tally;
      }, {})
    },
    limits: report.limits.slice(),
    not_claimed: report.not_claimed.slice()
  };
}

function main() {
  const check = process.argv.includes('--check');
  const report = readJson(REPORT_FILE);
  const selection = readJson(SELECTION_FILE);
  const provenance = provenanceOf({
    report: REPORT_FILE,
    selection: SELECTION_FILE,
    answers: ANSWERS_FILE,
    run_record: RUN_RECORD_FILE,
    purchased_results: PURCHASED_RESULTS_FILE
  });
  const output = text(documentOf({ report, selection, provenance }));
  const file = {
    file: relative(OUT_FILE),
    bytes: Buffer.byteLength(output, 'utf8'),
    sha256: sha256(output)
  };
  if (check) {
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
  REPORT_SCHEMA,
  BUILT_ON,
  OUT_FILE,
  REPORT_FILE,
  SELECTION_FILE,
  ANSWERS_FILE,
  RUN_RECORD_FILE,
  PURCHASED_RESULTS_FILE,
  MARKETS,
  LANES_TRADED,
  ENGINE_FIELDS,
  rowOf,
  l2lBlockOf,
  documentOf
};

