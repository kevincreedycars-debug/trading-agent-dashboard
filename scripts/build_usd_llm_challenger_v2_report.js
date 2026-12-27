'use strict';

/**
 * One machine-readable Coordinator report for USD LLM Analysis Challenger V2: the paid run 8308
 * results over the 64-morning sample (run compare, assessment export, the two L2L mechanics tests)
 * together with the prepared-but-not-executed second blinded comparison over the 41 ladder-eligible
 * sessions. Every figure is read from a committed artefact or computed from one; nothing is re-run,
 * no model is called and nothing is written outside this repository.
 *
 *   node scripts/build_usd_llm_challenger_v2_report.js [--execution <n8n execution capture>] [--check]
 *
 *   --execution <file>  read one already fetched n8n execution capture and write the small committed
 *                       run record (id, workflow, mode, status, timestamps, per-node time, capture
 *                       digest). No network call is made here.
 *   --check             rebuild in memory and confirm the committed files are identical.
 *
 * Output (both committed, both rebuilt by --check):
 *   - data/usd-layer1-inputs/usd-llm-challenger-v2-report.json       the consolidated report;
 *   - data/usd-layer1-inputs/usd-llm-challenger-v2-run-8308-record.json  the execution identity.
 *
 * Research only. A diagnostic comparison, not an edge, an approval, a position or an order.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const INPUTS = path.join(ROOT, 'data', 'usd-layer1-inputs');
const COMPARE_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-run-8308-compare.json');
const EXPORT_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-assessment-export.json');
const L2L_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-l2l-results.json');
const SELECTION_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-ladder-selection.json');
const PACK_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-ladder-pack.json');
const REPORT_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-report.json');
const RUN_RECORD_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-run-8308-record.json');
const SCHEMA = 'usd-l1-llm-challenger-v2-report';
const RUN_RECORD_SCHEMA = 'usd-l1-llm-challenger-v2-run-record';
const BUILT_ON = '2026-12-27';

/** Published OpenAI rates per 1M tokens, read on 2026-12-27 for gpt-6.3-astra, as the V1 record used. */
const RATES = {
  currency: 'USD',
  read_on: '2026-12-27',
  basis: 'published OpenAI rates for gpt-6.3-astra, read on 2026-12-27 and recorded in the V1 build record; one request, one price list, no estimate substituted',
  per_million: { input: 8, cached_input: 0.4, cache_write_30m: 10, output: 40 }
};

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

function argValue(flag) {
  const index = process.argv.indexOf(flag);
  if (index === -1) return null;
  const value = process.argv[index + 1];
  if (!value || value.startsWith('--')) throw new Error(`${flag} needs a value`);
  return value;
}

function relative(file) {
  return path.relative(ROOT, file).replace(/\\/g, '/');
}

function round(value, places) {
  if (value === null || value === undefined || Number.isNaN(value)) return null;
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

/** The exact bytes and digest of each source file, so the Coordinator can pin the report to them. */
function provenanceOf(files) {
  const out = {};
  for (const [name, file] of Object.entries(files)) {
    if (!file || !fs.existsSync(file)) continue;
    const bytes = fs.readFileSync(file);
    out[name] = { path: relative(file), bytes: bytes.length, sha256: sha256(bytes) };
  }
  return out;
}

/** What the single paid request cost, line by line, from the usage block the provider returned. */
function costOf(tokens) {
  const cached = tokens.cached_input_tokens || 0;
  const cacheWrite = tokens.cache_write_tokens || 0;
  const input = tokens.input_tokens || 0;
  const plainInput = Math.max(0, input - cacheWrite - cached);
  const output = tokens.output_tokens || 0;
  const lines = [
    { item: '30-minute cache write', tokens: cacheWrite, rate: RATES.per_million.cache_write_30m },
    { item: 'cached input read', tokens: cached, rate: RATES.per_million.cached_input },
    { item: 'remaining input', tokens: plainInput, rate: RATES.per_million.input },
    { item: 'output, reasoning tokens included', tokens: output, rate: RATES.per_million.output }
  ].map(line => ({
    item: line.item,
    tokens: line.tokens,
    rate_per_million: line.rate,
    cost_usd: round((line.tokens * line.rate) / 1e6, 6)
  }));
  const total = lines.reduce((sum, line) => sum + line.cost_usd, 0);
  return {
    currency: RATES.currency,
    rates_read_on: RATES.read_on,
    basis: RATES.basis,
    requests: 1,
    lines,
    total_usd: round(total, 6),
    total_usd_text: `about $${round(total, 2).toFixed(2)}`
  };
}

/** The execution identity, from an already fetched n8n execution capture; no network call. */
function runRecordOf(capture, captureSha) {
  const runData = (((capture || {}).data || {}).resultData || {}).runData || {};
  const nodes = Object.entries(runData).map(([node, runs]) => {
    const run = Array.isArray(runs) && runs.length ? runs[runs.length - 1] : {};
    return {
      node,
      status: run.executionStatus || null,
      execution_time_ms: typeof run.executionTime === 'number' ? run.executionTime : null
    };
  });
  const startedMs = capture.startedAt ? Date.parse(capture.startedAt) : null;
  const stoppedMs = capture.stoppedAt ? Date.parse(capture.stoppedAt) : null;
  return {
    schema_version: RUN_RECORD_SCHEMA,
    built_on: BUILT_ON,
    research_only: true,
    builder: 'scripts/build_usd_llm_challenger_v2_report.js --execution <capture>',
    execution_id: capture.id,
    workflow_id: capture.workflowId || null,
    mode: capture.mode || null,
    status: capture.status || null,
    started_at: capture.startedAt || null,
    stopped_at: capture.stoppedAt || null,
    duration_seconds: startedMs && stoppedMs ? round((stoppedMs - startedMs) / 1000, 1) : null,
    nodes,
    capture_sha256: captureSha
  };
}

const RESULTS = ['hit', 'miss', 'flat', 'no_outcome', 'no_call'];

function resultOf(outcome, key) {
  const value = outcome[key];
  if (!RESULTS.includes(value)) throw new Error(`unexpected DXY result vocabulary: ${key}=${value}`);
  return value;
}

/** Where the challenger beat the engine on DXY, where it broke an engine hit, and the two abstention cases. */
function errorListsOf(rows) {
  const entry = row => {
    const dxy = row.outcomes.DXY;
    return {
      session_id: row.session_id,
      date: row.date,
      balanced: row.balanced,
      cohort: row.cohort,
      market_direction: dxy.market_direction,
      move_pct: dxy.move_pct,
      engine_direction: row.engine.direction,
      engine_result: resultOf(dxy, 'engine_result'),
      llm_direction: row.llm.direction,
      llm_conviction: row.llm.conviction,
      llm_result: resultOf(dxy, 'llm_result')
    };
  };
  const pick = (engine, llm) => rows.filter(row => (
    resultOf(row.outcomes.DXY, 'engine_result') === engine && resultOf(row.outcomes.DXY, 'llm_result') === llm
  ));
  const corrected = pick('miss', 'hit');
  const added = pick('hit', 'miss');
  const skippedHit = pick('hit', 'no_call');
  const skippedMiss = pick('miss', 'no_call');
  const shared = pick('hit', 'hit');
  const sharedMiss = pick('miss', 'miss');
  return {
    basis: 'DXY, the primary benchmark, read row by row from the compare record: an engine miss the challenger called right, an engine hit the challenger called wrong, an engine hit the challenger abstained on, and an engine miss the challenger abstained on',
    counts: {
      corrected: corrected.length,
      corrected_balanced: corrected.filter(row => row.balanced).length,
      new_errors: added.length,
      new_errors_balanced: added.filter(row => row.balanced).length,
      net_corrected_minus_new: corrected.length - added.length,
      engine_hit_abstained: skippedHit.length,
      engine_miss_abstained: skippedMiss.length,
      both_hit: shared.length,
      both_miss: sharedMiss.length
    },
    corrected: corrected.map(entry),
    new_errors: added.map(entry),
    engine_hit_abstained: skippedHit.map(entry),
    engine_miss_abstained: skippedMiss.map(entry)
  };
}

function modelBrief(metrics) {
  return {
    sessions: metrics.sessions,
    directional: metrics.directional,
    no_call: metrics.no_call,
    hit: metrics.hit,
    miss: metrics.miss,
    flat: metrics.flat,
    no_outcome: metrics.no_outcome,
    scored: metrics.scored,
    accuracy_pct: metrics.accuracy_pct,
    wilson_lower_95_pct: metrics.wilson_lower_95_pct
  };
}

function headlineOf(sample) {
  const engine = modelBrief(sample.engine.DXY);
  const llm = modelBrief(sample.llm.DXY);
  return {
    sessions: sample.sessions,
    engine,
    llm,
    difference_llm_minus_engine_pct: round(llm.accuracy_pct - engine.accuracy_pct, 2),
    note: 'difference is challenger accuracy minus engine accuracy on the same mornings; negative means the engine scored higher on this sample'
  };
}

/** Directional accuracy: both samples, every benchmark, engine against challenger, plus the error lists. */
function directionalOf(compare) {
  const diagnostic = compare.diagnostic;
  return {
    basis: 'engine and challenger scored by the same sealed polarity rule and the same frozen flat band; accuracy is hits over scored mornings, and the Wilson figure is the lower 95% bound the compare record already computes',
    primary_benchmark: 'DXY',
    benchmarks: Object.keys(diagnostic.samples.extended.engine),
    samples: diagnostic.samples,
    headline: {
      extended: headlineOf(diagnostic.samples.extended),
      balanced_primary: headlineOf(diagnostic.samples.balanced)
    },
    cohorts: { extended: diagnostic.sample.cohorts, balanced_primary: diagnostic.sample.balanced_cohorts },
    errors: errorListsOf(diagnostic.rows)
  };
}

/** The challenger's own 1 to 5 conviction, with accuracy per band on the primary benchmark. */
function convictionOf(compare) {
  const conviction = compare.diagnostic.conviction;
  const bands = Object.entries(conviction.by_band_on_primary).map(([band, entry]) => ({
    conviction: Number(band),
    sessions: entry.sessions,
    hit: entry.primary.hit,
    miss: entry.primary.miss,
    scored: entry.primary.scored,
    accuracy_pct: entry.primary.accuracy_pct,
    wilson_lower_95_pct: entry.primary.wilson_lower_95_pct
  }));
  return {
    counts: conviction.counts,
    null_count: conviction.null_count,
    mean_on_directional_calls: conviction.mean_on_directional_calls,
    bands,
    by_band_on_primary: conviction.by_band_on_primary,
    note: conviction.note
  };
}

/** How many mornings each arm marked trade, and how those calls read on DXY; not a profit and loss. */
function tradesOf(compare) {
  const rows = compare.diagnostic.rows;
  const agreement = compare.diagnostic.agreement;
  const armOf = (took, model, resultKey, otherModel) => {
    const hit = took.filter(row => resultOf(row.outcomes.DXY, resultKey) === 'hit').length;
    const miss = took.filter(row => resultOf(row.outcomes.DXY, resultKey) === 'miss').length;
    const scored = hit + miss;
    return {
      trades: took.length,
      hit,
      miss,
      scored,
      hit_pct: scored ? round((hit / scored) * 100, 2) : null,
      sessions: took.map(row => ({
        session_id: row.session_id,
        date: row.date,
        balanced: row.balanced,
        direction: row[model].direction,
        conviction: model === 'llm' ? row.llm.conviction : null,
        band: model === 'engine' ? row.engine.band : null,
        dxy_result: resultOf(row.outcomes.DXY, resultKey),
        other_arm_traded: row[otherModel].trade === true
      }))
    };
  };
  return {
    basis: 'mornings each arm marked trade=true in the compare record; the DXY hit rate of those mornings reads the calls and is not a profit and loss, and no execution mechanic is attached to it here',
    engine: armOf(rows.filter(row => row.engine.trade === true), 'engine', 'engine_result', 'llm'),
    challenger: armOf(rows.filter(row => row.llm.trade === true), 'llm', 'llm_result', 'engine'),
    overlap: agreement.trade_cells,
    challenger_trades_above_conviction_1: agreement.llm_trades_above_conviction_1,
    note: 'the engine was called on every morning and abstained on 54 by its own checks; the challenger answered NO_CALL on 17'
  };
}

/** Pooled totals without the equity curve, so the report stays readable; the curve stays in its own file. */
function pooledOf(pooled) {
  const { equity_curve: equityCurve, ...rest } = pooled || {};
  return { ...rest, equity_points: Array.isArray(equityCurve) ? equityCurve.length : 0 };
}

/** One mechanics summary per arm and gate, with the equity curve dropped and the totals kept whole. */
function armsOf(comparison) {
  const arms = {};
  for (const [arm, entry] of Object.entries(comparison)) {
    const rules = {};
    for (const [ruleId, rule] of Object.entries(entry.rules)) {
      rules[ruleId] = {
        rule: rule.rule,
        pooled: pooledOf(rule.pooled),
        skipped: rule.skipped || null,
        refusals: rule.refusals || null
      };
    }
    arms[arm] = {
      model: entry.model,
      gate: entry.gate,
      arming: entry.arming,
      direction_rule: entry.direction_rule || null,
      rules
    };
  }
  return arms;
}

function mechanicsBriefOf(mechanics) {
  return {
    module: mechanics.module,
    version: mechanics.version,
    rule_module: mechanics.rule_module,
    execution_module: mechanics.execution_module,
    arming: mechanics.arming,
    rules: mechanics.rules,
    side_rule: mechanics.side_rule,
    identical_between_models: mechanics.identical_between_models
  };
}

/** Conditions C and D on the two mornings that are both ladder-eligible and in the 64-morning sample. */
function l2lOf(results) {
  return {
    what: results.purpose,
    sources: results.source,
    overlap: results.sessions,
    mechanics: mechanicsBriefOf(results.mechanics),
    arms: armsOf(results.comparison),
    phase22_reference: results.phase22_reference,
    limits: results.limits,
    not_claimed: results.not_claimed
  };
}

/** The prepared second comparison: 41 ladder-eligible mornings, the engine arm, the control, the pending request. */
function ladderOf(selection) {
  const arm = selection.engine_arm;
  return {
    schema_version: selection.schema,
    built_on: selection.built_on,
    experiment: selection.experiment,
    selection_rule: selection.selection_rule,
    sample: selection.sample,
    exposure: selection.exposure,
    mechanics: {
      module: selection.mechanics.module,
      version: selection.mechanics.version,
      rule_module: selection.mechanics.rule_module,
      execution_module: selection.mechanics.execution_module,
      arming: selection.mechanics.arming,
      rules: selection.mechanics.rules,
      side_rule: selection.mechanics.side_rule
    },
    control: selection.control,
    engine_arm: {
      status: arm.status,
      note: arm.note,
      engine_called_dates: arm.engine_called_dates,
      engine_trade_dates: arm.engine_trade_dates,
      gates: armsOf(arm.gates)
    },
    challenger_arm: selection.challenger_arm,
    sessions: selection.rows.map(row => ({
      session_id: row.session_id,
      date: row.date,
      exposed: row.exposed_v1 === true || Boolean(row.exposed_v2_session_id),
      exposed_v1: row.exposed_v1 === true,
      exposed_v2_session_id: row.exposed_v2_session_id || null,
      engine_called: row.engine_called === true,
      engine: row.engine
    })),
    limits: selection.limits,
    not_claimed: selection.not_claimed
  };
}

/** The whole report, assembled from the committed artefacts; no file is read here. */
function documentOf(inputs) {
  const { compare, l2lResults, selection, runRecord, provenance } = inputs;
  const model = compare.model;
  const diagnostic = compare.diagnostic;
  return {
    schema_version: SCHEMA,
    built_on: BUILT_ON,
    experiment_id: compare.experiment_id,
    title: compare.title,
    status: compare.status,
    research_only: true,
    builder: 'scripts/build_usd_llm_challenger_v2_report.js [--execution <n8n execution capture>] [--check]',
    purpose: 'one machine-readable account of USD LLM Analysis Challenger V2 for the Coordinator dashboard: the paid run 8308 results over the 64-morning sample, the two L2L mechanics tests on the overlap, and the prepared-but-not-executed second blinded comparison over the 41 ladder-eligible sessions',
    authority: 'research only: a diagnostic comparison, not an edge, an approval, a rule change, a position or an order; the private five-minute tapes stay out of this repository and nothing here calls a model or a workflow',
    provenance,
    run: {
      execution: runRecord || null,
      model: {
        provider: model.provider,
        node: model.node,
        model_id: model.model_id,
        api: model.api,
        reasoning_effort: model.reasoning_effort,
        built_in_tools: model.built_in_tools,
        returned_model: model.returned_model,
        status: model.status,
        incomplete_details: model.incomplete_details,
        reasoning: model.reasoning,
        finish_reason: model.finish_reason
      },
      reply: {
        chars: diagnostic.validation.reply_chars,
        note: 'one JSON reply, validated without repair; the reply text stays in the compare record and its per-morning content in the assessment export'
      },
      tokens: model.tokens,
      cost: costOf(model.tokens),
      validation: diagnostic.validation
    },
    sample: {
      selection: diagnostic.sample.selection,
      extended: diagnostic.sample.extended,
      balanced_primary: diagnostic.sample.balanced_primary,
      cohorts: diagnostic.sample.cohorts,
      balanced_cohorts: diagnostic.sample.balanced_cohorts,
      dataset: diagnostic.dataset,
      adjudication: diagnostic.adjudication
    },
    directional: directionalOf(compare),
    coverage: diagnostic.abstention,
    conviction: convictionOf(compare),
    trades: tradesOf(compare),
    agreement: diagnostic.agreement,
    l2l: l2lOf(l2lResults),
    ladder: ladderOf(selection),
    next_step: {
      state: 'paused_by_owner',
      paused_on: selection.challenger_arm.paused_on,
      paused_by: selection.challenger_arm.paused_by,
      paused_because: selection.challenger_arm.paused_because,
      what: 'one further blinded request over the 41 ladder-eligible mornings, then the identical L2L mechanics over the challenger answers, read against the engine arm and the standalone control on the same 41 mornings',
      needs: selection.challenger_arm.needs,
      blocked_on: selection.challenger_arm.blocked_on,
      estimate: selection.challenger_arm.estimate,
      prepared_artefacts: {
        selection: provenance.ladder_selection || null,
        pack: provenance.ladder_pack || null
      },
      after_approval: [
        'send one request from the blinded pack, nothing else attached',
        'validate the answers without repair and export them as the 64-morning assessment export was exported',
        'simulate both arms through the same mechanics module on the same ladder and the same tapes',
        'rebuild this report with the challenger arm filled in, the three exposed mornings reported apart from the 38 fresh ones'
      ]
    },
    not_claimed: [
      'that any figure here is an edge, a validated strategy, an approval, a licence to trade, a position or an order',
      'that the 41-session comparison has been run: the challenger arm is NOT_RUN; the owner paused the proposed further paid request on 2026-12-27',
      'that the corrected and new error lists say anything beyond the 64 mornings they are drawn from',
      'that the two-morning mechanics test is a performance reading: it shows the same mechanics wire up for both models, nothing more'
    ],
    narrative: compare.report_lines,
    diagnostics: diagnostic.diagnostics
  };
}

function main() {
  const check = process.argv.includes('--check');
  const executionPath = argValue('--execution');
  if (check && executionPath) throw new Error('--check rebuilds from the committed files only; run --execution on its own first');
  const outputs = [];
  if (executionPath) {
    const raw = fs.readFileSync(executionPath);
    const capture = JSON.parse(raw.toString('utf8').replace(/^\uFEFF/, ''));
    const recordText = text(runRecordOf(capture, sha256(raw)));
    outputs.push({ file: RUN_RECORD_FILE, text: recordText });
    fs.mkdirSync(path.dirname(RUN_RECORD_FILE), { recursive: true });
    fs.writeFileSync(RUN_RECORD_FILE, recordText, 'utf8');
  }
  const compare = readJson(COMPARE_FILE);
  const l2lResults = readJson(L2L_FILE);
  const selection = readJson(SELECTION_FILE);
  const hasRecord = fs.existsSync(RUN_RECORD_FILE);
  const runRecord = hasRecord ? readJson(RUN_RECORD_FILE) : null;
  const provenance = provenanceOf({
    compare: COMPARE_FILE,
    assessment_export: EXPORT_FILE,
    l2l_results: L2L_FILE,
    ladder_selection: SELECTION_FILE,
    ladder_pack: PACK_FILE,
    run_record: hasRecord ? RUN_RECORD_FILE : null
  });
  const doc = documentOf({ compare, l2lResults, selection, runRecord, provenance });
  outputs.push({ file: REPORT_FILE, text: text(doc) });
  const fileList = files => files.map(output => ({
    file: relative(output.file),
    bytes: Buffer.byteLength(output.text, 'utf8'),
    sha256: sha256(output.text)
  }));
  if (check) {
    for (const output of outputs) {
      const current = fs.existsSync(output.file) ? fs.readFileSync(output.file, 'utf8').replace(/\r\n/g, '\n') : null;
      if (current !== output.text) {
        console.error(`${relative(output.file)} is stale against this build; rebuild it without --check`);
        process.exit(1);
      }
    }
    console.log(JSON.stringify({ ok: true, files: fileList(outputs) }, null, 2));
    return;
  }
  for (const output of outputs) {
    fs.mkdirSync(path.dirname(output.file), { recursive: true });
    fs.writeFileSync(output.file, output.text, 'utf8');
  }
  console.log(JSON.stringify({
    ok: true,
    generated: fileList(outputs),
    headline: {
      sessions: doc.sample.extended,
      balanced_primary: doc.sample.balanced_primary,
      dxy_extended: {
        engine_accuracy_pct: doc.directional.headline.extended.engine.accuracy_pct,
        llm_accuracy_pct: doc.directional.headline.extended.llm.accuracy_pct,
        llm_no_call: doc.directional.headline.extended.llm.no_call
      },
      dxy_balanced_primary: {
        engine_accuracy_pct: doc.directional.headline.balanced_primary.engine.accuracy_pct,
        llm_accuracy_pct: doc.directional.headline.balanced_primary.llm.accuracy_pct,
        llm_no_call: doc.directional.headline.balanced_primary.llm.no_call
      },
      errors: doc.directional.errors.counts,
      trades: { engine: doc.trades.engine.trades, challenger: doc.trades.challenger.trades },
      cost_usd: doc.run.cost.total_usd,
      l2l_overlap_sessions: doc.l2l.overlap.overlap_count,
      ladder: {
        sessions: doc.ladder.sample.sessions,
        exposed: doc.ladder.exposure.exposed_count,
        fresh: doc.ladder.exposure.fresh_count,
        challenger_arm: doc.ladder.challenger_arm.status
      }
    }
  }, null, 2));
}

if (require.main === module) main();

module.exports = {
  SCHEMA,
  RUN_RECORD_SCHEMA,
  REPORT_FILE,
  RUN_RECORD_FILE,
  RATES,
  costOf,
  runRecordOf,
  errorListsOf,
  directionalOf,
  tradesOf,
  documentOf
};
