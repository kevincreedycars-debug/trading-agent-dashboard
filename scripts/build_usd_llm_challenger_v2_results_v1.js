'use strict';

/**
 * The USD LLM Analysis Challenger V2 results in the shape the Coordinator's Backtest Results page reads:
 *
 *   data/usd-layer1-inputs/usd-llm-challenger-v2-results-v1.json
 *
 * as docs/dashboard-design/BACKTEST_RESULTS_ARTEFACT_CONTRACTS_20261227.md section 2 fixes it: schema_version
 * usd-llm-challenger-v2-results-v1, status published, one astra_v2 engine, l2l null. Every figure is read from
 * the committed report, the committed compare record and the committed run record; nothing is re-run, no model
 * is called and no private tape is read.
 *
 *   node scripts/build_usd_llm_challenger_v2_results_v1.js           # writes the file
 *   node scripts/build_usd_llm_challenger_v2_results_v1.js --check   # rebuilds in memory, byte for byte
 *
 * The page reads `sample.mornings`, `engines[].dxy`, `engines[].other_benchmarks`, `engines[].answers`,
 * `engines[].cost` and `engines[].execution`. The primary block is the balanced primary sample of 54 mornings,
 * the pre-specified comparison; the extended sample of 64 mornings sits beside it in `engines[0].extended`, and
 * neither is merged with the other or with the engine's sealed full-window figure.
 *
 * Research only. A diagnostic comparison, not an edge, an approval, a position or an order.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const INPUTS = path.join(ROOT, 'data', 'usd-layer1-inputs');
const REPORT_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-report.json');
const COMPARE_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-run-8308-compare.json');
const SELECTION_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-selection.json');
const RUN_RECORD_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-run-8308-record.json');
const ASSESSMENT_EXPORT_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-assessment-export.json');
const L2L_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-l2l-results.json');
const LADDER_SELECTION_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-ladder-selection.json');
const LADDER_PACK_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-ladder-pack.json');
const OUT_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-results-v1.json');

/** The contract's own schema string and the report schema this projection is built from. */
const SCHEMA = 'usd-llm-challenger-v2-results-v1';
const REPORT_SCHEMA = 'usd-l1-llm-challenger-v2-report';
const BUILT_ON = '2026-12-27';

/** The four traded lanes beside the DXY benchmark, in the order the contract and the page use. */
const OTHER_MARKETS = ['EURUSD', 'XAUUSD', 'NAS100', 'BTCUSD'];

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

/** The exact bytes and digest of each source file, so the Coordinator can pin this file to them. */
function provenanceOf(files) {
  const out = {};
  for (const [name, file] of Object.entries(files)) {
    if (!file || !fs.existsSync(file)) continue;
    const bytes = fs.readFileSync(file);
    out[name] = { path: relative(file), bytes: bytes.length, sha256: sha256(bytes) };
  }
  return out;
}

/** The challenger's answer counts on one set of compare rows: a direction split and the trade answers. */
function answersOf(rows, label) {
  const tally = { BULLISH: 0, BEARISH: 0, NO_CALL: 0, trade_yes: 0 };
  for (const row of rows) {
    const direction = row.llm && row.llm.direction;
    if (!Object.prototype.hasOwnProperty.call(tally, direction)) {
      throw new Error(`unexpected challenger direction on ${label}: ${direction}`);
    }
    tally[direction] += 1;
    if (row.llm.trade === true) tally.trade_yes += 1;
  }
  return tally;
}

/**
 * One benchmark's challenger figures, in the contract's own field names. `calls` is every morning of the
 * sample that carried an answer, a direction or a NO_CALL; a NO_CALL leaves `scored` and is counted apart.
 */
function metricsOf(sample, market, model) {
  const m = (sample[model] || {})[market];
  if (!m) throw new Error(`the report holds no ${model} figures for ${market}`);
  const calls = m.directional + m.no_call;
  if (calls !== m.sessions) throw new Error(`${market} ${model}: ${calls} calls are not the ${m.sessions} mornings`);
  return {
    calls,
    scored: m.scored,
    hit: m.hit,
    miss: m.miss,
    no_call: m.no_call,
    accuracy_pct: m.accuracy_pct,
    wilson_lower_95_pct: m.wilson_lower_95_pct,
    sessions: m.sessions,
    directional: m.directional,
    flat: m.flat,
    no_outcome: m.no_outcome,
    accuracy: m.accuracy,
    wilson_lower_95: m.wilson_lower_95
  };
}

/** One sample's block: the DXY benchmark, the four traded lanes and the challenger's answers. */
function blockOf(report, selection, sampleKey, sampleRows) {
  const sample = report.directional.samples[sampleKey];
  if (!sample) throw new Error(`the report holds no ${sampleKey} sample`);
  const dxy = selection.benchmarks.DXY;
  return {
    sample: sampleKey,
    sessions: sample.sessions,
    dxy: {
      benchmark: 'DXY.cash',
      benchmark_label: dxy.label,
      instrument: dxy.instrument,
      flat_band_pct: dxy.flat_band_pct,
      polarity: `usd_bullish_predicts ${dxy.usd_bullish_predicts}`,
      ...metricsOf(sample, 'DXY', 'llm')
    },
    other_benchmarks: OTHER_MARKETS.map(market => ({
      market,
      label: selection.benchmarks[market].label,
      ...metricsOf(sample, market, 'llm')
    })),
    answers: answersOf(sampleRows, `${sampleKey} sample`)
  };
}

/** The one engine the contract names, read from the report and the two committed run files. */
function engineOf(report, selection, compare, runRecord) {
  const rows = compare.diagnostic.rows;
  if (!Array.isArray(rows) || rows.length !== 64) throw new Error('the compare record must hold the 64 mornings');
  const balancedRows = rows.filter(row => row.balanced === true);
  if (balancedRows.length !== 54) throw new Error(`the balanced sample is ${balancedRows.length} mornings, not 54`);
  const primary = blockOf(report, selection, 'balanced', balancedRows);
  const extended = blockOf(report, selection, 'extended', rows);
  const cost = report.run.cost;
  const executionId = Number(runRecord.execution_id);
  if (!Number.isInteger(executionId) || String(executionId) !== String(runRecord.execution_id)) {
    throw new Error(`the run record execution id ${runRecord.execution_id} is not a number the contract can carry`);
  }
  return {
    id: 'astra_v2',
    label: `Astra V2 (${report.run.model.model_id})`,
    model: report.run.model.model_id,
    sample: 'balanced_primary',
    dxy: primary.dxy,
    other_benchmarks: primary.other_benchmarks,
    answers: primary.answers,
    cost: {
      currency: cost.currency,
      total_usd: cost.total_usd,
      requests: cost.requests,
      rates_read_on: cost.rates_read_on,
      basis: cost.basis
    },
    execution: {
      execution_id: executionId,
      n8n_workflow_id: runRecord.workflow_id,
      mode: runRecord.mode,
      status: runRecord.status,
      started_at: runRecord.started_at,
      stopped_at: runRecord.stopped_at,
      capture_sha256: runRecord.capture_sha256
    },
    extended
  };
}

/** The whole file, assembled from the committed artefacts; no network call and no model call. */
function documentOf(inputs) {
  const { report, selection, compare, runRecord, provenance } = inputs;
  if (report.schema_version !== REPORT_SCHEMA) {
    throw new Error(`the report schema is ${report.schema_version}, not ${REPORT_SCHEMA}`);
  }
  if (report.sample.balanced_primary !== 54 || report.sample.extended !== 64) {
    throw new Error('the report sample is not the 54 balanced primary and 64 extended mornings this projection names');
  }
  const dataset = report.sample.dataset;
  if (!runRecord) throw new Error('the run 8308 record is needed for the execution block');
  return {
    schema_version: SCHEMA,
    built_on: report.built_on,
    research_only: true,
    builder: 'scripts/build_usd_llm_challenger_v2_results_v1.js [--check]',
    experiment_id: report.experiment_id,
    title: report.title,
    status: 'published',
    purpose:
      'one blinded paid request (execution 8308) putting the 54 balanced primary weekday mornings to ' +
      'gpt-6.3-astra and scoring its dollar call against the frozen 25-factor engine\'s, with the 64-morning ' +
      'extended sample beside it',
    authority: report.authority,
    report: {
      path: 'data/usd-layer1-inputs/usd-llm-challenger-v2-report.json',
      schema_version: report.schema_version,
      status: report.status
    },
    provenance,
    sample: {
      design: 'balanced primary: all 27 DXY engine hits and the 27 seed-drawn DXY engine misses of the 64-morning untested pool; the extended sample is the whole pool',
      mornings: report.sample.balanced_primary,
      frame_mornings: report.sample.extended,
      frame_definition: 'every DXY-scored morning of the sealed version 12 run the V1 twenty-morning diagnostic never touched: the 84-morning frame less the 20 V1 mornings',
      extended_mornings: report.sample.extended,
      cohorts: report.sample.balanced_cohorts,
      extended_cohorts: report.sample.cohorts,
      seed: selection.selection_rule.seed,
      series: dataset.series,
      dataset_version: dataset.version,
      seal_id: dataset.seal_id,
      sealed_on: dataset.sealed_on,
      set_sha256: dataset.set_sha256,
      window: dataset.window
    },
    engines: [engineOf(report, selection, compare, runRecord)],
    l2l: null,
    headline: {
      extended: report.directional.headline.extended,
      balanced_primary: report.directional.headline.balanced_primary
    },
    limits: [
      'the primary block is the balanced primary sample of 54 mornings (27 DXY engine hits, 27 seed-drawn DXY engine misses); the extended sample of 64 mornings is engines[0].extended and the two are never merged into one figure',
      'a diagnostic comparison on one paid request: 54 or 64 mornings cannot establish an edge, and neither is full-period performance',
      'the engine figures here are its answers re-read by the challenger\'s comparator on the same mornings, not the engine\'s sealed full-window result',
      'the challenger answers a direction, a conviction and a trade yes or no; it carries no entry, stop, target or R, so l2l is null and the page prints that it carries no trade',
      'the L2L arms in usd-llm-challenger-v2-report.json are a mechanics test on the two overlap mornings and are not a performance reading',
      'the 41-session ladder comparison is NOT_RUN: the owner paused the proposed further paid request on 2026-12-27 pending the retrospective full-range L2L grid reading of the 64 purchased assessments',
      'status published is this contract\'s gate for the page to print the figures; the report\'s own status stays DIAGNOSTIC_ONLY'
    ],
    not_claimed: report.not_claimed
  };
}

function main() {
  const check = process.argv.includes('--check');
  const report = readJson(REPORT_FILE);
  const selection = readJson(SELECTION_FILE);
  const compare = readJson(COMPARE_FILE);
  const runRecord = readJson(RUN_RECORD_FILE);
  const provenance = provenanceOf({
    report: REPORT_FILE,
    run_record: RUN_RECORD_FILE,
    compare: COMPARE_FILE,
    assessment_export: ASSESSMENT_EXPORT_FILE,
    l2l_results: L2L_FILE,
    ladder_selection: LADDER_SELECTION_FILE,
    ladder_pack: LADDER_PACK_FILE
  });
  const output = text(documentOf({ report, selection, compare, runRecord, provenance }));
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
  OUT_FILE,
  REPORT_FILE,
  RUN_RECORD_FILE,
  COMPARE_FILE,
  SELECTION_FILE,
  OTHER_MARKETS,
  answersOf,
  metricsOf,
  blockOf,
  engineOf,
  documentOf
};

