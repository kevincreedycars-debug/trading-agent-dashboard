'use strict';

/**
 * Prepares the second, separate blinded comparison for USD LLM Analysis Challenger V2: all 41 sessions
 * the archived pre-session ladder can price, with the previous sample exposure named, the engine's own
 * assessments run through the identical L2L mechanics, and the standalone unfiltered L2L strategy quoted
 * as the control. No model is called, no workflow is registered and no paid request is made.
 *
 *   node scripts/prepare_usd_llm_challenger_v2_ladder.js --package <dir> [--manifest <file>] [--check]
 *
 * Output (both committed, both rebuilt by --check):
 *   - data/usd-layer1-inputs/usd-llm-challenger-v2-ladder-selection.json  the design record: sample,
 *     blinding, exposure map, mechanics, control, engine arm, and the pending challenger arm;
 *   - data/usd-layer1-inputs/usd-llm-challenger-v2-ladder-pack.json  the blinded payload a single
 *     future request would carry: 41 mornings labelled L01 to L41 and the research adjudication whole.
 *
 * Research only. Nothing here calls a model or writes outside this repository.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const challenger = require('../lib/layer1_backtesting/usd_llm_challenger_v2');
const ladderLib = require('../lib/layer1_backtesting/usd_llm_challenger_v2_ladder');
const l2l = require('../lib/layer1_backtesting/usd_llm_challenger_v2_l2l');
const workflowBuilder = require('./build_usd_llm_challenger_v2_workflow');
const l2lBuilder = require('./build_usd_llm_challenger_v2_l2l');
const execution = require('../lib/layer1_backtesting/usd_25f_intended_execution');
const engine = require('../backtester/lib/usd_layer1_backtester/engine_v1');
const f8 = require('../backtester/lib/usd_layer1_backtester/f8_fed_bias');

const ROOT = path.resolve(__dirname, '..');
const INPUTS = path.join(ROOT, 'data', 'usd-layer1-inputs');
const SELECTION_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-ladder-selection.json');
const PACK_FILE = path.join(INPUTS, 'usd-llm-challenger-v2-ladder-pack.json');
const V1_SELECTION = path.join(INPUTS, 'usd-llm-challenger-v1-selection.json');
const V2_SELECTION = path.join(INPUTS, 'usd-llm-challenger-v2-selection.json');
const PHASE22_FILE = path.join(INPUTS, 'usd-25f-v12-phase22-execution-results-v1.json');
const SCHEMA = 'usd-l1-llm-challenger-v2-ladder-selection';

function text(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
}

function argValue(flag) {
  const index = process.argv.indexOf(flag);
  if (index === -1) return null;
  const value = process.argv[index + 1];
  if (!value || value.startsWith('--')) throw new Error(`${flag} needs a value`);
  return value;
}

/** The engine's own assessment per date, in the shape the L2L mechanics module reads. */
function engineAssessmentsOf(run, dates) {
  const byDate = new Map((run.per_session || []).map(row => [row.date, row]));
  const assessments = new Map();
  for (const date of dates) {
    const row = byDate.get(date);
    if (!row) throw new Error(`the executable record carries no row for ${date}`);
    assessments.set(date, {
      direction: row.direction,
      trade: row.outcome === 'allowed',
      band: row.band === undefined ? null : row.band,
      session_id: null
    });
  }
  return assessments;
}

/** A gate's result without the equity curve, so the design record stays readable. */
function gateSummaryOf(simulation) {
  const rules = {};
  for (const ruleId of Object.keys(simulation.rules || {})) {
    const rule = simulation.rules[ruleId];
    const lanes = {};
    for (const laneKey of Object.keys(rule.markets || {})) {
      const lane = rule.markets[laneKey];
      lanes[laneKey] = {
        label: lane.label,
        sessions_tested: lane.sessions_tested,
        sessions_with_a_setup: lane.sessions_with_a_setup,
        setups_armed: lane.setups_armed,
        setups_taken: lane.setups_taken,
        orders: lane.orders,
        filled: lane.filled,
        target: lane.target,
        stop: lane.stop,
        open: lane.open,
        no_fill: lane.no_fill,
        resolved: lane.resolved,
        win_rate_pct: lane.win_rate_pct,
        r_net_total: lane.r_net_total,
        max_drawdown_r: lane.max_drawdown_r,
        max_drawdown_pct: lane.max_drawdown_pct,
        refusals: lane.refusals
      };
    }
    rules[ruleId] = {
      rule: rule.rule,
      pooled: {
        sessions_tested: rule.pooled.sessions_tested,
        market_sessions_tested: rule.pooled.market_sessions_tested,
        market_sessions_with_a_setup: rule.pooled.market_sessions_with_a_setup,
        orders: rule.pooled.orders,
        filled: rule.pooled.filled,
        target: rule.pooled.target,
        stop: rule.pooled.stop,
        open: rule.pooled.open,
        no_fill: rule.pooled.no_fill,
        resolved: rule.pooled.resolved,
        win_rate_pct: rule.pooled.win_rate_pct,
        r_net_total: rule.pooled.r_net_total,
        max_drawdown_r: rule.pooled.max_drawdown_r,
        max_drawdown_pct: rule.pooled.max_drawdown_pct
      },
      markets: lanes,
      skipped: rule.skipped,
      refusals: rule.refusals
    };
  }
  return { model: simulation.model, gate: simulation.gate, arming: simulation.arming, direction_rule: simulation.direction_rule, rules };
}

/**
 * The whole preparation, pure apart from the reads and the private tape reader it is handed.
 * The engine arm is simulated here; the challenger arm stays explicitly NOT_RUN.
 */
function buildPrep({ root = ROOT, packageDir, manifestPath }) {
  const inputs = workflowBuilder.buildInputs(root);
  const v1Dates = readJson(V1_SELECTION).rows.map(row => row.date);
  const v2Rows = readJson(V2_SELECTION).rows.map(row => ({ session_id: row.session_id, date: row.date }));
  const sample = ladderLib.selectLadderSample({
    score: inputs.score,
    ladderEligible: inputs.ladderEligible,
    v1Dates,
    v2Rows
  });
  const ladder = l2lBuilder.ladderOf(sample.dates);
  if (ladder.eligible_dates.length !== ladderLib.SPEC.sessions) {
    throw new Error(`the ladder provenance resolves ${ladder.eligible_dates.length} sessions, not ${ladderLib.SPEC.sessions}`);
  }
  if (ladder.eligible_dates.slice().sort().join(',') !== sample.dates.join(',')) {
    throw new Error('the ladder provenance and the Phase 22 eligible list disagree on the 41 sessions');
  }
  const points = inputs.phase22.l2l_simulation.grid_points;
  for (const lane of l2l.LANES) {
    if (!Number.isFinite(points[lane.key]) || points[lane.key] <= 0) {
      throw new Error(`no declared grid point for ${lane.key}`);
    }
  }

  const fieldsOf = execution.fieldsOf(inputs.loaded, sample.dates);
  const archive = f8.loadArchive({ rootDir: root });
  const rulebook = readJson(path.join(root, 'config', 'usd_l1_factor_rulebook_v1.json'));
  const pack = ladderLib.packOf({
    picks: sample.picks,
    fieldsOf,
    archive,
    cutoffFor: engine.cutoffFor,
    adjudication: inputs.adjudication,
    rulebook,
    seal: inputs.loaded.seal,
    f8
  });

  if (!manifestPath || !fs.existsSync(manifestPath)) {
    throw new Error('the Phase 22 package manifest is needed to record which tapes the engine arm ran on');
  }
  const manifestSha = sha256(fs.readFileSync(manifestPath));
  const recordedManifest = inputs.phase22.package_intake.manifest.sha256;
  if (manifestSha !== recordedManifest) {
    throw new Error(`the Phase 22 package manifest is sha256 ${manifestSha}, not the accepted ${recordedManifest}`);
  }
  const barsFor = l2lBuilder.tapeReader(packageDir);
  const assessments = engineAssessmentsOf(inputs.run, sample.dates);
  const engineArm = {};
  for (const gate of l2l.GATES) {
    engineArm[gate] = gateSummaryOf(l2l.simulateModel({
      model: 'engine',
      gate,
      assessments,
      eligibleDates: sample.dates,
      levelsByLane: ladder.prices_by_lane,
      points,
      barsFor
    }));
  }
  return { inputs, sample, ladder, pack, manifestSha, engineArm };
}

/** The design record: what is fixed before any request exists, and what still waits for approval. */
function documentOf({ root = ROOT, inputs, sample, ladder, pack, manifestSha, engineArm, packageDir }) {
  const packText = text(pack);
  return {
    schema: SCHEMA,
    built_on: ladderLib.SPEC.built_on,
    research_only: true,
    builder: 'scripts/prepare_usd_llm_challenger_v2_ladder.js [--check] --package <dir> [--manifest <file>]',
    purpose:
      'the second, separate blinded comparison of USD LLM Analysis Challenger V2: all 41 sessions the archived ' +
      'pre-session ladder can price, prepared in full and NOT run. The sample, the blinding, the exposure map, the ' +
      'mechanics, the control and the engine arm are fixed here before any request exists; the challenger arm ' +
      'needs one paid request and the owner\u2019s approval.',
    authority:
      'research only: no model was called to build this, no workflow was registered, no edge is claimed, and the ' +
      'private tapes never enter this repository',
    experiment: {
      id: ladderLib.SPEC.id,
      title: ladderLib.SPEC.title,
      status: ladderLib.SPEC.status,
      research_only: ladderLib.SPEC.research_only,
      built_on: ladderLib.SPEC.built_on,
      seed: ladderLib.SPEC.seed,
      benchmark: ladderLib.SPEC.benchmark,
      cohorts: ladderLib.SPEC.cohort_order,
      sessions: ladderLib.SPEC.sessions,
      session_ids: `${ladderLib.sessionId(0)} to ${ladderLib.sessionId(ladderLib.SPEC.sessions - 1)}`,
      cutoff_local: ladderLib.SPEC.cutoff_local,
      engine: ladderLib.SPEC.engine,
      l2l_control: ladderLib.SPEC.l2l_control
    },
    source: {
      dataset: ladderLib.datasetSourceOf(inputs.loaded.seal),
      v1_selection: 'data/usd-layer1-inputs/usd-llm-challenger-v1-selection.json',
      v1_selection_sha256: sha256(fs.readFileSync(V1_SELECTION)),
      v2_selection: 'data/usd-layer1-inputs/usd-llm-challenger-v2-selection.json',
      v2_selection_sha256: sha256(fs.readFileSync(V2_SELECTION)),
      phase22_results: 'data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json',
      phase22_results_sha256: sha256(fs.readFileSync(PHASE22_FILE)),
      package_manifest_sha256: manifestSha,
      package_directory: packageDir,
      ladder_index: path.relative(root, ladder.index_path || '').replace(/\\/g, '/'),
      ladder_snapshot: {
        file: ladder.snapshot.file,
        sha256: ladder.snapshot.verified_sha256,
        generated_at_utc: ladder.snapshot.generated_at_utc,
        levels_per_instrument: ladder.snapshot.levels_per_instrument
      },
      adjudication: {
        document_id: inputs.adjudication.document_id,
        sha256: inputs.adjudication.sha256,
        bytes: inputs.adjudication.bytes,
        lines: inputs.adjudication.lines
      },
      blinded_pack: 'data/usd-layer1-inputs/usd-llm-challenger-v2-ladder-pack.json',
      blinded_pack_sha256: sha256(packText)
    },
    sample: {
      sessions: sample.dates.length,
      first: sample.dates[0],
      last: sample.dates[sample.dates.length - 1],
      rule:
        'every session the one archived pre-session ladder can price, read from the accepted Phase 22 results ' +
        '(package_intake.level_eligibility.sessions_eligible_for_all_four_list); no level is invented, snapped, ' +
        'widened or extrapolated, and the other sessions of the run are not priced',
      engine_called: sample.exposure.engine_called_count,
      engine_trade_answers: sample.picks.filter(pick => pick.engine_outcome === 'allowed').length
    },
    selection_rule: {
      sample: 'all 41 ladder-eligible sessions; nothing is drawn and nothing is excluded',
      blinding:
        'order the 41 sessions by sha256(seed|blinding|date) ascending and number them L01 to L41, a new seed and a ' +
        'new id space so no ladder session id can be confused with a V2 session id',
      seed: ladderLib.SPEC.seed
    },
    exposure: sample.exposure,
    mechanics: {
      module: 'lib/layer1_backtesting/usd_llm_challenger_v2_l2l.js',
      version: l2l.VERSION,
      rule_module: 'lib/layer1_backtesting/l2l_reclaim.js',
      execution_module: 'lib/layer1_backtesting/l2l_reclaim_bid_ask.js',
      arming: l2l.ARMING,
      rules: l2l.RULES.slice(),
      side_of_direction: l2l.SIDE_OF_DIRECTION,
      side_rule: l2l.SIDE_RULE,
      gates: { primary: 'directional', secondary: 'trade' },
      points: inputs.phase22.l2l_simulation.grid_points,
      identical_between_models: true,
      levels: 'the one archived pre-session ladder snapshot, resolved by the committed provenance rule, for both models',
      tapes: 'the Phase 22 FTMO five-minute bid/ask tapes, the same reader and the same bars for both models'
    },
    control: ladderLib.controlOf(inputs.phase22),
    engine_arm: {
      status: 'SIMULATED',
      note:
        'the engine\u2019s own assessments over all 41 ladder-eligible sessions, run through the same mechanics module ' +
        'on the same ladder and the same tapes. This is the arm the challenger is read against. The engine\u2019s ' +
        'direction and DXY outcome are published for all 41 sessions, so this arm is a record, not a blind forecast.',
      engine_called_dates: sample.exposure.engine_called_dates,
      engine_trade_dates: sample.picks.filter(pick => pick.engine_outcome === 'allowed').map(pick => pick.date).sort(),
      gates: engineArm
    },
    challenger_arm: {
      status: 'NOT_RUN',
      paused_on: '2026-12-27',
      paused_by: 'owner',
      paused_because:
        'the owner paused the proposed further paid request on 2026-12-27 until the results already purchased are ' +
        'evaluated: the Coordinator will implement the full-range retrospective L2L grid reconstruction, so the 64 ' +
        'Astra V2 assessments already bought can be read over a wider execution comparison than the two-morning ' +
        'overlap the archived ladder allows here, and no further paid request is made until that reading exists',
      needs: 'one blinded request carrying the 41 mornings of the blinded pack and the research adjudication whole, then the same mechanics module over the answers',
      blocked_on: 'paused by the owner on 2026-12-27; no request was made in this preparation and no further paid request is made until the retrospective reading of the 64 purchased assessments exists',
      estimate: {
        input_tokens_rough: 'about 50,000 to 60,000, the 41 blinded mornings and the research document whole in one prompt',
        output_tokens_rough: 'a few thousand, the JSON answer for 41 mornings plus reasoning tokens at high effort',
        basis: 'the V2 request sent 74,137 input tokens and 7,960 output tokens for 64 mornings and cost about $1.06'
      }
    },
    rows: sample.picks.map(pick => ({
      session_id: pick.session_id,
      date: pick.date,
      blinding_digest: pick.blinding_digest,
      ladder_eligible: true,
      exposed_v1: pick.exposed_v1,
      exposed_v2_session_id: pick.exposed_v2_session_id,
      engine_called: pick.engine_called,
      engine: {
        direction: pick.engine_direction,
        band: pick.engine_band,
        trade: pick.engine_outcome === 'allowed',
        outcome: pick.engine_outcome,
        benchmark_result: pick.row[ladderLib.SPEC.benchmark] ? pick.row[ladderLib.SPEC.benchmark].result : null
      }
    })),
    limits: [
      '41 sessions cannot establish an edge: this comparison is a mechanics and integration reading, sized to the only sessions the ladder can price',
      'three of the 41 mornings already passed through an earlier language-model request (one in V1, two in V2); those three are named and the 38 fresh mornings are reported apart when the answers exist',
      'the engine\u2019s answer and DXY outcome are published for all 41 sessions, so the engine arm is a record, not a blind forecast',
      'a session is armed only on the side the model\u2019s direction names, so a filtered arm reads the model\u2019s calls, not the full ladder distribution',
      'a no_fill and an open position are never a win or a loss; a stop under one grid point is refused by the rule, never widened',
      'the OANDA alternative source is quoted in the control only: the filtered arms run on the primary FTMO bid/ask tape, as Phase 22 did'
    ],
    not_claimed: [
      'that any figure here is an edge, a validated strategy, an approval or a licence to trade',
      'that the comparison has been run: the challenger arm is NOT_RUN, the owner paused the proposed further paid request on 2026-12-27',
      'that a 41-session filtered arm beating the control would mean anything beyond those 41 sessions'
    ]
  };
}

function main() {
  const packageDir = argValue('--package') || process.env.USD25F_PHASE22_PACKAGE || null;
  if (!packageDir) {
    console.error('usage: node scripts/prepare_usd_llm_challenger_v2_ladder.js --package <dir> [--manifest <file>] [--check]');
    process.exit(1);
  }
  const manifestPath = argValue('--manifest') || process.env.USD25F_PHASE22_MANIFEST || l2lBuilder.findManifest(packageDir);
  const prep = buildPrep({ root: ROOT, packageDir, manifestPath });
  const doc = documentOf({
    root: ROOT,
    inputs: prep.inputs,
    sample: prep.sample,
    ladder: prep.ladder,
    pack: prep.pack,
    manifestSha: prep.manifestSha,
    engineArm: prep.engineArm,
    packageDir
  });
  const selectionText = text(doc);
  const packText = text(prep.pack);
  const outputs = [
    { file: SELECTION_FILE, text: selectionText },
    { file: PACK_FILE, text: packText }
  ];
  if (process.argv.includes('--check')) {
    for (const output of outputs) {
      const current = fs.existsSync(output.file) ? fs.readFileSync(output.file, 'utf8').replace(/\r\n/g, '\n') : null;
      if (current !== output.text) {
        console.error(`${path.relative(ROOT, output.file)} is stale against this preparation; rebuild it without --check`);
        process.exit(1);
      }
    }
    console.log(JSON.stringify({
      ok: true,
      files: outputs.map(output => ({
        file: path.relative(ROOT, output.file).replace(/\\/g, '/'),
        bytes: Buffer.byteLength(output.text, 'utf8'),
        sha256: sha256(output.text)
      }))
    }, null, 2));
    return;
  }
  for (const output of outputs) {
    fs.mkdirSync(path.dirname(output.file), { recursive: true });
    fs.writeFileSync(output.file, output.text, 'utf8');
  }
  const summary = {};
  for (const gate of Object.keys(prep.engineArm)) {
    summary[gate] = Object.fromEntries(Object.entries(prep.engineArm[gate].rules).map(([ruleId, rule]) => [ruleId, {
      orders: rule.pooled.orders,
      filled: rule.pooled.filled,
      target: rule.pooled.target,
      stop: rule.pooled.stop,
      open: rule.pooled.open,
      no_fill: rule.pooled.no_fill,
      win_rate_pct: rule.pooled.win_rate_pct,
      r_net_total: rule.pooled.r_net_total,
      max_drawdown_r: rule.pooled.max_drawdown_r,
      skipped: rule.skipped
    }]));
  }
  console.log(JSON.stringify({
    ok: true,
    generated: outputs.map(output => ({
      file: path.relative(ROOT, output.file).replace(/\\/g, '/'),
      bytes: Buffer.byteLength(output.text, 'utf8'),
      sha256: sha256(output.text)
    })),
    sample: {
      sessions: prep.sample.dates.length,
      first: prep.sample.dates[0],
      last: prep.sample.dates[prep.sample.dates.length - 1],
      exposed: prep.sample.exposure.exposed_count,
      exposed_dates: prep.sample.exposure.exposed_union_dates,
      fresh: prep.sample.exposure.fresh_count,
      engine_called: prep.sample.exposure.engine_called_count,
      engine_trades: doc.sample.engine_trade_answers
    },
    engine_arm: summary,
    challenger_arm: 'NOT_RUN'
  }, null, 2));
}

if (require.main === module) main();

module.exports = { SCHEMA, SELECTION_FILE, PACK_FILE, buildPrep, documentOf };
