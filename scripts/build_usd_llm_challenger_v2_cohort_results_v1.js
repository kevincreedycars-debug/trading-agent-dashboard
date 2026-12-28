'use strict';

/**
 * The 88-morning USD LLM Analysis Challenger V2 cohort expansion in the shape the Coordinator's
 * Backtest Results page reads, ready for an additions-only page entry:
 *
 *   data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-results-v1.json
 *
 * The file follows the published V2 results contract (docs/dashboard-design/BACKTEST_RESULTS_ARTEFACT_CONTRACTS_20261227.md
 * section 2: schema_version, status published, one engine block, l2l null) and carries the figures of the one paid
 * request of execution 8310 over the Data Gatherer's ten balanced 32-hit and 32-miss cohorts: the five-market
 * comparison on the union of 88 mornings and on each of the ten cohorts, the conviction bands, the trade-approved
 * accuracy of both arms, the abstentions and the per-morning assessment of all 88 mornings.
 *
 * Every figure is read from the committed cohort report; nothing is re-run, no model is called, no private tape is
 * read and no published file is written. The published 64-morning arm (usd-llm-challenger-v2-results-v1.json) is
 * recorded by its bytes and digest and left exactly as it is; no figure here is merged or averaged with it.
 *
 *   node scripts/build_usd_llm_challenger_v2_cohort_results_v1.js           # writes the file
 *   node scripts/build_usd_llm_challenger_v2_cohort_results_v1.js --check   # rebuilds in memory, byte for byte
 *
 * Research only. A diagnostic comparison, not an edge, an approval, a position or an order.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const INPUTS = path.join(ROOT, 'data', 'usd-layer1-inputs');
const REPORT_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-cohort-report.json');
const ANSWERS_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-cohort-run-8310-answers.json');
const RUN_RECORD_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-cohort-run-8310-record.json');
const SELECTION_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-cohort-selection.json');
const PACK_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-cohort-pack.json');
const COHORT_MANIFEST_FILE = path.join(INPUTS, 'usd-l1-cohort-manifest-v1.json');
const PURCHASED_RESULTS_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-results-v1.json');
const OUT_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-cohort-results-v1.json');

/** This projection's own schema string and the report schema it is built from. */
const SCHEMA = 'usd-llm-challenger-v2-cohort-results-v1';
const REPORT_SCHEMA = 'usd-l1-llm-challenger-v2-cohort-report';
const PURCHASED_SCHEMA = 'usd-llm-challenger-v2-results-v1';
const BUILT_ON = '2026-12-28';

/** The five markets in the order the contract, the report and the page use. */
const MARKETS = ['DXY', 'EURUSD', 'XAUUSD', 'NAS100', 'BTCUSD'];
const OTHER_MARKETS = ['EURUSD', 'XAUUSD', 'NAS100', 'BTCUSD'];
const BUCKETS = [
  'DXY|hit', 'DXY|miss',
  'EURUSD|hit', 'EURUSD|miss',
  'XAUUSD|hit', 'XAUUSD|miss',
  'NAS100|hit', 'NAS100|miss',
  'BTCUSD|hit', 'BTCUSD|miss'
];

/** The tally fields every report metric object carries, in this order. */
const METRIC_FIELDS = [
  'sessions', 'directional', 'no_call', 'hit', 'miss', 'flat', 'no_outcome', 'scored',
  'accuracy', 'accuracy_pct', 'wilson_lower_95', 'wilson_lower_95_pct'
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

/** One report metric object, its own fields copied in the report's own order and nothing invented or dropped. */
function copyMetrics(metric) {
  if (!metric || typeof metric !== 'object' || Array.isArray(metric)) {
    throw new Error('a metric object is missing from the report');
  }
  const out = {};
  for (const field of Object.keys(metric)) {
    const value = metric[field];
    if (value !== null && typeof value === 'object') {
      throw new Error(`the metric field ${field} is not a single value`);
    }
    out[field] = value;
  }
  if (Object.keys(out).length === 0) throw new Error('a metric object carried no fields');
  return out;
}

/** Five markets of metric objects, keyed in the report's own market order. */
function marketMap(metrics, label) {
  const out = {};
  for (const market of MARKETS) {
    if (!metrics || !metrics[market]) throw new Error(`${label}: no ${market} figures`);
    out[market] = copyMetrics(metrics[market]);
  }
  return out;
}

/** The challenger's answer counts on the 88 mornings, checked against the validation node's own figures. */
function answersOf(report) {
  const tally = { BULLISH: 0, BEARISH: 0, NO_CALL: 0, trade_yes: 0 };
  for (const row of report.rows) {
    const direction = row.llm && row.llm.direction;
    if (!Object.prototype.hasOwnProperty.call(tally, direction)) {
      throw new Error(`unexpected challenger direction on ${row.session_id}: ${direction}`);
    }
    tally[direction] += 1;
    if (row.llm.trade !== true && row.llm.trade !== false) {
      throw new Error(`the challenger's trade answer on ${row.session_id} is not a boolean`);
    }
    if (row.llm.trade === true) tally.trade_yes += 1;
  }
  const validation = report.run.validation;
  if (tally.BULLISH !== validation.direction_counts.BULLISH ||
      tally.BEARISH !== validation.direction_counts.BEARISH ||
      tally.NO_CALL !== validation.direction_counts.NO_CALL) {
    throw new Error('the rows disagree with the validation node on the direction counts');
  }
  if (tally.trade_yes !== validation.trades) {
    throw new Error(`the rows carry ${tally.trade_yes} trade answers, the validation node ${validation.trades}`);
  }
  return tally;
}

/** One cohort's balanced comparison: the own market both arms were drawn on, plus the other four markets. */
function cohortOf(cohort) {
  const bucket = cohort.bucket;
  const matched = cohort.matched_date;
  if (!matched || matched.market !== cohort.market) {
    throw new Error(`${bucket}: the matched-date block is missing or names another market`);
  }
  return {
    bucket,
    market: cohort.market,
    side: cohort.side,
    sessions: cohort.sessions,
    exposure_mix: cohort.exposure_mix,
    own_market: {
      engine: copyMetrics(cohort.own_market.engine),
      llm: copyMetrics(cohort.own_market.llm)
    },
    benchmarks: {
      engine: marketMap(cohort.benchmarks.engine, `${bucket} engine`),
      llm: marketMap(cohort.benchmarks.llm, `${bucket} challenger`)
    },
    matched_date: {
      market: matched.market,
      dates: matched.dates,
      paired_scored: matched.paired_scored,
      engine_scored_only: matched.engine_scored_only,
      llm_scored_only: matched.llm_scored_only,
      neither_scored: matched.neither_scored,
      pairs: matched.pairs,
      engine_accuracy_pct: matched.engine_accuracy_pct,
      llm_accuracy_pct: matched.llm_accuracy_pct,
      difference_llm_minus_engine_pct: matched.difference_llm_minus_engine_pct,
      paired_session_ids: matched.paired_session_ids.slice()
    },
    direction_agreement: cohort.direction_agreement,
    engine_trades: cohort.engine_trades,
    llm_trades: cohort.llm_trades,
    llm_no_calls: cohort.llm_no_calls
  };
}

/** The conviction bands 1 to 5 on the union of 88, the DXY benchmark first and the other four markets beside it. */
function convictionOf(conviction) {
  const bands = [];
  for (const band of ['1', '2', '3', '4', '5']) {
    const entry = conviction.by_band[band];
    if (!entry) throw new Error(`the report holds no conviction band ${band}`);
    const own = copyMetrics(entry.benchmarks.DXY);
    if (own.sessions !== entry.sessions) {
      throw new Error(`conviction band ${band}: ${own.sessions} DXY sessions are not the ${entry.sessions} mornings`);
    }
    bands.push({
      band: Number(band),
      sessions: entry.sessions,
      dxy: own,
      other_benchmarks: OTHER_MARKETS.map(market => ({
        market,
        ...copyMetrics(entry.benchmarks[market])
      }))
    });
  }
  const banded = bands.reduce((sum, band) => sum + band.sessions, 0);
  const counted = conviction.counts['1'] + conviction.counts['2'] + conviction.counts['3'] +
    conviction.counts['4'] + conviction.counts['5'];
  if (banded !== counted) throw new Error('the conviction bands do not add up to the conviction counts');
  return {
    basis: conviction.note,
    scale: 'the analyst\u2019s own conviction 1 to 5, null on NO_CALL; the engine band is a rulebook lookup and not the same scale',
    primary_benchmark: 'DXY',
    counts: {
      1: conviction.counts['1'],
      2: conviction.counts['2'],
      3: conviction.counts['3'],
      4: conviction.counts['4'],
      5: conviction.counts['5']
    },
    null_count: conviction.null_count,
    mean_on_directional_calls: conviction.mean_on_directional_calls,
    bands
  };
}

/** Both arms' trade answers and the hit rate of each arm on its trade-approving mornings, by market. */
function tradesOf(trades) {
  const armOf = (arm, label) => {
    if (!arm) throw new Error(`the report holds no ${label} trade arm`);
    return {
      trades: arm.trades,
      benchmarks: marketMap(arm.benchmarks, `${label} trades`),
      session_ids: arm.sessions.map(session => session.session_id),
      sessions: arm.sessions.map(session => ({
        session_id: session.session_id,
        date: session.date,
        exposure: session.exposure,
        cohorts: session.cohorts.slice(),
        direction: session.direction,
        conviction: session.conviction,
        band: session.band
      }))
    };
  };
  return {
    basis: trades.basis,
    note: trades.note,
    challenger: armOf(trades.challenger, 'challenger'),
    engine: armOf(trades.engine, 'engine'),
    trade_cells: trades.trade_cells,
    challenger_trades_above_conviction_1: trades.challenger_trades_above_conviction_1,
    engine_trade_answering_mornings_in_frame: trades.engine_trade_answering_mornings_in_frame
  };
}

/** The challenger's 19 NO_CALL mornings, their stated reasons and what the engine did on those same mornings. */
function abstentionOf(abstention) {
  const reasons = abstention.reasons || {};
  const reasonTotal = Object.values(reasons).reduce((sum, count) => sum + count, 0);
  if (reasonTotal !== abstention.no_call) {
    throw new Error(`the abstention reasons add to ${reasonTotal}, not the ${abstention.no_call} NO_CALLs`);
  }
  return {
    sessions: abstention.sessions,
    no_call: abstention.no_call,
    no_call_rate_pct: abstention.no_call_rate_pct,
    reasons,
    reasons_complete: abstention.reasons_complete,
    covered: abstention.covered,
    covered_rate_pct: abstention.covered_rate_pct,
    covered_by_benchmark: marketMap(abstention.covered_by_benchmark, 'covered by benchmark'),
    engine_on_no_call_mornings: marketMap(abstention.engine_on_no_call_mornings, 'engine on NO_CALL mornings'),
    engine_on_no_call_note: abstention.engine_on_no_call_note,
    rule: abstention.rule,
    no_call_sessions: abstention.no_call_sessions.map(entry => ({
      session_id: entry.session_id,
      date: entry.date,
      abstention_reason: entry.abstention_reason,
      engine_direction: entry.engine_direction,
      engine_trade: entry.engine_trade
    }))
  };
}

/** How much of each morning's payload arrived; the accuracy split is cut from the same mornings. */
function completenessOf(completeness) {
  const split = {};
  for (const key of Object.keys(completeness.accuracy_by_completeness)) {
    const entry = completeness.accuracy_by_completeness[key];
    split[key] = {
      sessions: entry.sessions,
      engine: marketMap(entry.engine, `completeness ${key} engine`),
      llm: marketMap(entry.llm, `completeness ${key} challenger`)
    };
  }
  return {
    definition: completeness.definition,
    fields: completeness.fields,
    sessions: completeness.sessions,
    cells: completeness.cells,
    supplied_cells: completeness.supplied_cells,
    absent_cells: completeness.absent_cells,
    absent_by_field: completeness.absent_by_field,
    complete_mornings: completeness.complete_mornings,
    gapped_mornings: completeness.gapped_mornings,
    accuracy_by_completeness: split
  };
}

/** The 88 session-level assessments: both arms' answers, the five market outcomes and the payload completeness. */
function sessionsOf(report) {
  const completenessBySession = new Map(
    report.completeness.by_session.map(entry => [entry.session_id, entry])
  );
  if (completenessBySession.size !== report.rows.length) {
    throw new Error(`${completenessBySession.size} completeness rows are not the ${report.rows.length} mornings`);
  }
  return report.rows.map(row => {
    const completeness = completenessBySession.get(row.session_id);
    if (!completeness || completeness.date !== row.date) {
      throw new Error(`no completeness reading for ${row.session_id} on ${row.date}`);
    }
    const markets = {};
    for (const market of MARKETS) {
      const outcome = row.outcomes[market];
      if (!outcome) throw new Error(`${row.session_id}: no ${market} outcome`);
      markets[market] = {
        move_pct: outcome.move_pct,
        market_direction: outcome.market_direction,
        engine_result: outcome.engine_result,
        llm_result: outcome.llm_result
      };
    }
    return {
      session_id: row.session_id,
      date: row.date,
      exposure: row.exposure,
      split: row.split,
      cohorts: row.cohorts.slice(),
      ladder_eligible: row.ladder_eligible,
      engine: {
        direction: row.engine.direction,
        band: row.engine.band,
        trade: row.engine.trade,
        outcome: row.engine.outcome,
        failed_checks: row.engine.failed_checks.slice()
      },
      challenger: {
        direction: row.llm.direction,
        conviction: row.llm.conviction,
        trade: row.llm.trade,
        abstention_reason: row.llm.abstention_reason,
        key_factors: row.llm.key_factors.slice(),
        counter_narrative: row.llm.counter_narrative,
        rationale: row.llm.rationale
      },
      agreement: {
        direction_same: row.agreement.direction,
        conviction_difference: row.agreement.conviction_difference,
        trade_same: row.agreement.trade
      },
      markets,
      completeness: {
        supplied: completeness.supplied,
        absent: completeness.absent,
        absent_fields: completeness.absent_fields.slice()
      }
    };
  });
}

/** The one engine block the contract names, read from the report and the committed run record. */
function engineOf(report, runRecord, answers) {
  const union = report.directional.union;
  const cost = report.run.cost;
  const executionId = Number(runRecord.execution_id);
  if (!Number.isInteger(executionId) || String(executionId) !== String(runRecord.execution_id)) {
    throw new Error(`the run record execution id ${runRecord.execution_id} is not a number the contract can carry`);
  }
  const flatBands = report.flat_bands;
  const polarity = report.polarity;
  return {
    id: 'astra_v2_cohort_expansion',
    label: `Astra V2 cohort expansion (${report.run.model.model_id}), 88 mornings`,
    model: report.run.model.model_id,
    arm: 'cohort_expansion_88',
    sample: 'union_88',
    dxy: {
      benchmark: 'DXY.cash',
      flat_band_pct: flatBands.DXY,
      polarity: `usd_bullish_predicts ${polarity.DXY}`,
      ...copyMetrics(union.llm.DXY)
    },
    other_benchmarks: OTHER_MARKETS.map(market => ({
      market,
      flat_band_pct: flatBands[market],
      polarity: `usd_bullish_predicts ${polarity[market]}`,
      ...copyMetrics(union.llm[market])
    })),
    answers,
    cost: {
      currency: cost.currency,
      total_usd: cost.total_usd,
      total_usd_text: cost.total_usd_text,
      requests: cost.requests,
      rates_read_on: cost.rates_read_on,
      basis: cost.basis,
      lines: cost.lines
    },
    execution: {
      execution_id: executionId,
      n8n_workflow_id: runRecord.workflow_id,
      mode: runRecord.mode,
      status: runRecord.status,
      started_at: runRecord.started_at,
      stopped_at: runRecord.stopped_at,
      capture_sha256: runRecord.capture_sha256
    }
  };
}

/** The whole file, assembled from the committed artefacts; no network call and no model call. */
function documentOf(inputs) {
  const { report, runRecord, purchased, provenance } = inputs;
  if (report.schema_version !== REPORT_SCHEMA) {
    throw new Error(`the report schema is ${report.schema_version}, not ${REPORT_SCHEMA}`);
  }
  if (report.sample.sessions !== 88 || report.rows.length !== 88) {
    throw new Error('the report is not the 88-morning cohort expansion this projection names');
  }
  if (!runRecord) throw new Error('the run 8310 record is needed for the execution block');
  if (String(runRecord.execution_id) !== '8310') {
    throw new Error(`the run record names execution ${runRecord.execution_id}, not 8310`);
  }
  if (purchased.schema_version !== PURCHASED_SCHEMA) {
    throw new Error(`the published 64-morning arm carries schema ${purchased.schema_version}`);
  }
  const cohortKeys = Object.keys(report.directional.cohorts);
  if (cohortKeys.length !== BUCKETS.length || BUCKETS.some(bucket => !report.directional.cohorts[bucket])) {
    throw new Error('the report\u2019s ten cohorts are not the ten balanced 32/32 buckets');
  }
  const cohorts = BUCKETS.map(bucket => cohortOf(report.directional.cohorts[bucket]));
  for (const cohort of cohorts) {
    if (cohort.sessions !== 32) throw new Error(`cohort ${cohort.bucket} carries ${cohort.sessions} mornings, not 32`);
  }
  const answers = answersOf(report);
  const dataset = report.sample.dataset;
  return {
    schema_version: SCHEMA,
    built_on: BUILT_ON,
    research_only: true,
    builder: 'scripts/build_usd_llm_challenger_v2_cohort_results_v1.js [--check]',
    experiment_id: report.experiment_id,
    title: 'USD LLM Analysis Challenger V2 \u2014 88-morning cohort expansion results',
    status: 'published',
    purpose:
      'the completed 88-morning comparison from the one paid gpt-6.3-astra request (execution 8310) against the ' +
      'frozen 25-factor engine over the Data Gatherer\u2019s ten balanced 32-hit and 32-miss cohorts: five markets, ' +
      'conviction bands, trade-approved accuracy, abstentions and the per-morning assessment, ready for an ' +
      'additions-only entry on the Backtest Results page',
    authority: report.authority,
    page_ready: {
      target: 'the Coordinator\u2019s Backtest Results page, as an additions-only entry; the page itself is not changed here',
      contract: 'docs/dashboard-design/BACKTEST_RESULTS_ARTEFACT_CONTRACTS_20261227.md section 2 shape: status published, one engine block, l2l null',
      supersedes: null,
      merges_with: [],
      note: 'no figure in this file is averaged, merged or read as one number with any other arm; the published 64-morning arm and the sealed engine result stay apart'
    },
    report: {
      path: provenance.report ? provenance.report.path : 'data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-report.json',
      schema_version: report.schema_version,
      status: report.status,
      built_on: report.built_on
    },
    published_arms: {
      purchased_64: {
        path: provenance.purchased_results
          ? provenance.purchased_results.path
          : 'data/usd-layer1-inputs/usd-llm-challenger-v2-results-v1.json',
        bytes: provenance.purchased_results ? provenance.purchased_results.bytes : null,
        sha256: provenance.purchased_results ? provenance.purchased_results.sha256 : null,
        schema_version: purchased.schema_version,
        status: purchased.status,
        arm: 'V2 as purchased, four lookback fields sample-anchored; execution 8308',
        note: 'untouched: this file is a separate, later arm and nothing here recomputes, merges or withdraws its published figures'
      }
    },
    provenance,
    sample: {
      design: report.sample.design,
      mornings: report.sample.sessions,
      cohorts: report.sample.cohorts,
      exposure: report.sample.exposure,
      splits: report.sample.splits,
      seed: report.sample.seed,
      selection_rule: report.sample.selection_rule,
      series: dataset.series,
      dataset_version: dataset.version,
      seal_id: dataset.seal_id,
      sealed_on: dataset.sealed_on,
      set_sha256: dataset.set_sha256,
      window: dataset.window,
      ladder_eligible_sessions: report.rows.filter(row => row.ladder_eligible).map(row => row.date),
      ladder_eligible_mornings: report.rows
        .filter(row => row.ladder_eligible)
        .map(row => ({ session_id: row.session_id, date: row.date }))
    },
    engines: [engineOf(report, runRecord, answers)],
    l2l: null,
    headline: report.directional.union.headline.map(entry => ({
      market: entry.market,
      sessions: entry.sessions,
      engine: copyMetrics(entry.engine),
      llm: copyMetrics(entry.llm),
      difference_llm_minus_engine_pct: entry.difference_llm_minus_engine_pct,
      note: entry.note
    })),
    directional_basis: report.directional.basis,
    cohorts,
    matched_date_definition: report.matched_date.definition,
    conviction: convictionOf(report.conviction),
    trades: tradesOf(report.trades),
    abstention: abstentionOf(report.abstention),
    completeness: completenessOf(report.completeness),
    agreement: {
      direction_same: report.agreement.direction_same,
      direction_same_pct: report.agreement.direction_same_pct,
      llm_directional: report.agreement.llm_directional,
      llm_no_calls: report.agreement.llm_no_calls,
      conviction_cells: report.agreement.conviction_cells,
      mean_abs_conviction_difference: report.agreement.mean_abs_conviction_difference,
      llm_trades: report.agreement.llm_trades,
      engine_trades: report.agreement.engine_trades,
      engine_abstained_with_direction: report.agreement.engine_abstained_with_direction,
      engine_failed_check_counts: report.agreement.engine_failed_check_counts
    },
    checks: report.checks,
    sessions: sessionsOf(report),
    limits: report.limits.slice(),
    not_claimed: report.not_claimed.slice()
  };
}

function main() {
  const check = process.argv.includes('--check');
  const report = readJson(REPORT_FILE);
  const runRecord = readJson(RUN_RECORD_FILE);
  const purchased = readJson(PURCHASED_RESULTS_FILE);
  const provenance = provenanceOf({
    report: REPORT_FILE,
    answers: ANSWERS_FILE,
    run_record: RUN_RECORD_FILE,
    selection: SELECTION_FILE,
    pack: PACK_FILE,
    cohort_manifest: COHORT_MANIFEST_FILE,
    purchased_results: PURCHASED_RESULTS_FILE
  });
  const output = text(documentOf({ report, runRecord, purchased, provenance }));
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
  PURCHASED_SCHEMA,
  BUILT_ON,
  OUT_FILE,
  REPORT_FILE,
  ANSWERS_FILE,
  RUN_RECORD_FILE,
  SELECTION_FILE,
  PACK_FILE,
  COHORT_MANIFEST_FILE,
  PURCHASED_RESULTS_FILE,
  MARKETS,
  OTHER_MARKETS,
  BUCKETS,
  METRIC_FIELDS,
  copyMetrics,
  marketMap,
  answersOf,
  cohortOf,
  convictionOf,
  tradesOf,
  abstentionOf,
  completenessOf,
  sessionsOf,
  engineOf,
  documentOf
};

