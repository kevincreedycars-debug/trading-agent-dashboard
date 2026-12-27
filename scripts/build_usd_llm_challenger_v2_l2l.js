'use strict';

// Runs the two L2L mechanics tests of USD LLM Analysis Challenger V2 (conditions C and D) on the
// evidence the Phase 22 run was accepted on, and writes the comparison.
//
// What it reads:
//   - the assessment export (`data/usd-layer1-inputs/usd-llm-challenger-v2-assessment-export.json`,
//     built by scripts/export_usd_llm_challenger_v2_assessments.js from the one paid V2 run);
//   - the accepted Phase 22 outcome and execution results, for the ladder-eligible session list, the
//     declared grid points and the published engine figures over all 41 eligible sessions;
//   - the archived pre-session ladder in the repository, verified against its index sha256 and resolved
//     through `level_provenance` (the same rule the Phase 22 run used: a snapshot can price only the
//     sessions that start after it was marked);
//   - the private Phase 22 five-minute bid/ask tapes (`--package <dir>`, or USD25F_PHASE22_PACKAGE),
//     which stay in the private research store and never enter the repository.
//
// What it does: for each model (engine, challenger) and each gate reading (directional: every
// directional call arms the rule on its side; trade: only mornings answered trade = true), it walks
// the documented three-leg reclaim on the two-sided tapes with `l2l_reclaim_bid_ask.js` for both rules
// (documented_reclaim_5r and documented_reclaim_3r), `first_per_pair`, on the sessions that are both
// ladder-eligible and in the export. No level is invented and no stop is widened.
//
//   node scripts/build_usd_llm_challenger_v2_l2l.js --package <dir> [--manifest <file>] [--export <file>] [--out <file>]
//   node scripts/build_usd_llm_challenger_v2_l2l.js --package <dir> --check
//
// Research only. Nothing here is a verdict, a position or an order.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const l2l = require('../lib/layer1_backtesting/usd_llm_challenger_v2_l2l');
const challenger = require('../lib/layer1_backtesting/usd_llm_challenger_v2');
const levelSnapshots = require('../backtester/lib/usd_layer1_backtester/level_snapshots');
const levelProvenance = require('../backtester/lib/usd_layer1_backtester/level_provenance');

const ROOT = path.resolve(__dirname, '..');
const OUT_FILE = path.join(ROOT, 'data', 'usd-layer1-inputs', 'usd-llm-challenger-v2-l2l-results.json');
const EXPORT_FILE = path.join(ROOT, 'data', 'usd-layer1-inputs', 'usd-llm-challenger-v2-assessment-export.json');
const PHASE22_FILE = path.join(ROOT, 'data', 'usd-layer1-inputs', 'usd-25f-v12-phase22-execution-results-v1.json');
const SCHEMA = 'usd-l1-llm-challenger-v2-l2l-results-v1';

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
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

/**
 * The archived ladder in force for the window, verified against the index and resolved by the
 * committed provenance rule. Returns the ladder prices per lane and the eligible session list.
 */
function ladderOf(dates) {
  const archive = levelSnapshots.loadArchive({ rootDir: ROOT });
  if (!archive.snapshots || archive.snapshots.length !== 1) {
    throw new Error(`the archive must hold exactly one verified snapshot, got ${archive.snapshots && archive.snapshots.length}`);
  }
  if (Array.isArray(archive.problems) && archive.problems.length) {
    throw new Error(`the ladder archive carries problems: ${JSON.stringify(archive.problems)}`);
  }
  const provenance = levelProvenance.buildLevelProvenance({ ladder: null, dates, archive });
  const snapshot = archive.snapshots[0];
  const pricesByLane = {};
  for (const lane of l2l.LANES) {
    const instrument = provenance.instruments.find(entry => entry.key === lane.key);
    if (!instrument) throw new Error(`the archived ladder carries no ${lane.key} instrument`);
    const marked = levelProvenance.laneInstrument(snapshot, levelProvenance.LANES.find(row => row.key === lane.key));
    const prices = (marked && Array.isArray(marked.levels) ? marked.levels : [])
      .map(level => level.price)
      .filter(price => Number.isFinite(price))
      .sort((a, b) => a - b);
    if (prices.length === 0) throw new Error(`the archived ladder holds no finite price for ${lane.key}`);
    pricesByLane[lane.key] = prices;
  }
  return {
    snapshot,
    index_path: archive.index_path,
    eligible_dates: provenance.totals.sessions_eligible_for_all_four_list,
    prices_by_lane: pricesByLane
  };
}

/**
 * The two-sided tape reader, with the checks the Phase 22 intake made on every tape it read: the file
 * belongs to the lane, the window is the resolved 05:00-to-05:00 session, and every bar carries both a
 * bid and an ask block. A tape that fails a check stops the run rather than being stretched or skipped.
 */
function tapeReader(packageDir) {
  const cache = new Map();
  return function barsFor(lane, date) {
    const key = `${lane.key}/${date}`;
    if (cache.has(key)) return cache.get(key);
    const file = path.join(packageDir, 'm5-tapes', lane.key, `${date}.json`);
    if (!fs.existsSync(file)) throw new Error(`the Phase 22 package carries no tape for ${lane.key} on ${date}: ${file}`);
    const tape = readJson(file);
    if (tape.symbol !== lane.key) throw new Error(`the ${lane.key} tape for ${date} is labelled ${tape.symbol}`);
    if (tape.broker_symbol !== lane.ladder_symbol) throw new Error(`the ${lane.key} tape for ${date} carries broker symbol ${tape.broker_symbol}, not ${lane.ladder_symbol}`);
    const bars = tape.m5;
    if (!Array.isArray(bars) || bars.length === 0) throw new Error(`the ${lane.key} tape for ${date} carries no bars`);
    for (const bar of bars) {
      if (!bar || typeof bar.time_utc !== 'string' || !bar.bid || !bar.ask) {
        throw new Error(`the ${lane.key} tape for ${date} carries a bar without both quote sides at ${bar && bar.time_utc}`);
      }
    }
    cache.set(key, bars);
    return bars;
  };
}

/** The comparison document: both models through the same mechanics, under both gates, on the overlap. */
function buildResults({ exportDoc, exportPath, exportSha, phase22, phase22Path, phase22Sha, ladder, packageDir, manifestSha, barsFor }) {
  const ladderEligible = ladder.eligible_dates;
  const sampleDates = exportDoc.per_session.map(row => row.date);
  const overlap = l2l.overlapOf(ladderEligible, sampleDates);
  if (overlap.length === 0) throw new Error('the export shares no session with the 41 ladder-eligible sessions, so the L2L tests have nothing to simulate');
  if (ladderEligible.length !== 41) throw new Error(`the archived ladder must price 41 sessions, resolved ${ladderEligible.length}`);
  const points = phase22.l2l_simulation.grid_points;
  for (const lane of l2l.LANES) {
    if (!Number.isFinite(points[lane.key]) || points[lane.key] <= 0) throw new Error(`no declared grid point for ${lane.key}`);
  }

  const comparison = {};
  for (const model of ['engine', 'challenger']) {
    const assessments = l2l.assessmentMapOf({ exportDoc, model });
    for (const gate of l2l.GATES) {
      comparison[`${model}_${gate}`] = l2l.simulateModel({
        model,
        gate,
        assessments,
        eligibleDates: overlap,
        levelsByLane: ladder.prices_by_lane,
        points,
        barsFor
      });
    }
  }
  const overlapRows = exportDoc.per_session.filter(row => overlap.includes(row.date));
  return {
    schema_version: SCHEMA,
    built_on: challenger.EXPERIMENT.built_on,
    research_only: true,
    builder: 'scripts/build_usd_llm_challenger_v2_l2l.js [--check] --package <dir> [--manifest <file>]',
    purpose:
      'conditions C and D of USD LLM Analysis Challenger V2: the full L2L 5R and half L2L 3R mechanics tests, run ' +
      'for the engine and the challenger with identical execution mechanics on the Phase 22 bid/ask tapes and the ' +
      'archived pre-session ladder, over the sessions that are both ladder-eligible and in the V2 sample',
    authority:
      'research only: a mechanics comparison, not an edge, an approval, a position or an order; the private tapes ' +
      'never enter this repository',
    source: {
      export: path.relative(ROOT, exportPath).replace(/\\/g, '/'),
      export_sha256: exportSha,
      phase22_results: path.relative(ROOT, phase22Path).replace(/\\/g, '/'),
      phase22_results_sha256: phase22Sha,
      package_manifest_sha256: manifestSha,
      ladder_index: path.relative(ROOT, ladder.index_path || '').replace(/\\/g, '/'),
      ladder_snapshot: {
        file: ladder.snapshot.file,
        sha256: ladder.snapshot.verified_sha256,
        generated_at_utc: ladder.snapshot.generated_at_utc,
        levels_per_instrument: ladder.snapshot.levels_per_instrument
      },
      package_directory: packageDir
    },
    experiment: exportDoc.experiment,
    adjudication: exportDoc.adjudication,
    model: exportDoc.model,
    sessions: {
      ladder_eligible: ladderEligible.length,
      ladder_eligible_first: ladderEligible[0],
      ladder_eligible_last: ladderEligible[ladderEligible.length - 1],
      sample_dates: sampleDates.length,
      overlap_count: overlap.length,
      overlap_dates: overlap,
      overlap_sessions: overlapRows.map(row => ({
        session_id: row.session_id,
        date: row.date,
        balanced: row.balanced,
        engine_direction: row.direction,
        engine_trade: row.trade,
        challenger_direction: row.challenger.direction,
        challenger_trade: row.challenger.trade
      }))
    },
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
      points,
      identical_between_models: true
    },
    comparison,
    phase22_reference: {
      note:
        'the accepted Phase 22 run (direction both, arming first_per_pair, all 41 ladder-eligible sessions, the ' +
        'engine\u2019s own ladder rule, no model assessment): printed for reference only and never mixed into the overlap',
      source: 'data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json#headline.l2l',
      primary: phase22.headline.l2l.primary,
      alternative: phase22.headline.l2l.alternative
    },
    limits: [
      'the overlap is small and is reported as it is: only the sessions that are both ladder-eligible and in the V2 sample enter the comparison',
      'a session is armed only on the side the model\u2019s direction names, so the comparison reads the models\u2019 calls, not the full ladder distribution',
      'the Phase 22 reference figures cover all 41 eligible sessions with direction both and are not the same measurement as the overlap',
      'a no_fill and an open position are never a win or a loss; a stop under one grid point is refused by the rule, never widened',
      'the OANDA alternative source is not simulated here: the primary basis is the FTMO bid/ask tape, as in Phase 22'
    ],
    not_claimed: [
      'that any figure here is an edge, a validated strategy, an approval or a licence to trade',
      'that the ladder can price any session before 2026-10-05: it cannot, and no level was seeded or back-dated',
      'that an assessment-gated overlap measures the same thing as the 41-session mechanics run'
    ]
  };
}

function findManifest(packageDir) {
  for (const candidate of [path.join(packageDir, 'p22-manifest.json'), path.join(packageDir, '..', 'p22-manifest.json')]) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function main() {
  const packageDir = argValue('--package') || process.env.USD25F_PHASE22_PACKAGE || null;
  if (!packageDir) {
    console.error('usage: node scripts/build_usd_llm_challenger_v2_l2l.js --package <dir> [--manifest <file>] [--export <file>] [--out <file>] [--check]');
    process.exit(1);
  }
  const manifestPath = argValue('--manifest') || process.env.USD25F_PHASE22_MANIFEST || findManifest(packageDir);
  const exportPath = path.resolve(argValue('--export') || EXPORT_FILE);
  if (!fs.existsSync(exportPath)) {
    console.error(`the assessment export is absent: ${exportPath}; build it from the V2 run with scripts/export_usd_llm_challenger_v2_assessments.js`);
    process.exit(1);
  }
  const exportText = fs.readFileSync(exportPath, 'utf8').replace(/^\uFEFF/, '');
  const exportDoc = JSON.parse(exportText);
  const phase22Text = fs.readFileSync(PHASE22_FILE, 'utf8').replace(/^\uFEFF/, '');
  const phase22 = JSON.parse(phase22Text);
  let manifestSha = null;
  if (manifestPath && fs.existsSync(manifestPath)) {
    manifestSha = sha256(fs.readFileSync(manifestPath));
    const recorded = phase22.package_intake.manifest.sha256;
    if (manifestSha !== recorded) throw new Error(`the Phase 22 package manifest is sha256 ${manifestSha}, not the accepted ${recorded}`);
  }
  const executable = readJson(path.join(ROOT, 'data/usd-layer1-inputs/usd-25f-intended-executable-v12.json'));
  const ladder = ladderOf(executable.per_session.map(row => row.date));
  const expected = phase22.package_intake.level_eligibility.sessions_eligible_for_all_four_list;
  if (ladder.eligible_dates.length !== expected.length || ladder.eligible_dates.some((date, index) => date !== expected[index])) {
    throw new Error('the archived ladder in force does not resolve to the 41 sessions the Phase 22 run recorded');
  }
  const results = buildResults({
    exportDoc,
    exportPath,
    exportSha: sha256(exportText),
    phase22,
    phase22Path: PHASE22_FILE,
    phase22Sha: sha256(phase22Text),
    ladder,
    packageDir,
    manifestSha,
    barsFor: tapeReader(packageDir)
  });
  const outFile = path.resolve(argValue('--out') || OUT_FILE);
  const outputText = `${JSON.stringify(results, null, 2)}\n`;
  if (process.argv.includes('--check')) {
    const current = fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8').replace(/\r\n/g, '\n') : null;
    if (current !== outputText) {
      console.error(`${path.relative(ROOT, outFile)} is stale against this simulation; rebuild it without --check`);
      process.exit(1);
    }
    console.log(JSON.stringify({ ok: true, out: path.relative(ROOT, outFile), sha256: sha256(outputText) }, null, 2));
    return;
  }
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, outputText, 'utf8');
  const summary = Object.fromEntries(Object.entries(results.comparison).map(([key, entry]) => [key, Object.fromEntries(
    Object.entries(entry.rules).map(([ruleId, rule]) => [ruleId, {
      sessions: rule.pooled.sessions_tested,
      orders: rule.pooled.orders,
      filled: rule.pooled.filled,
      target: rule.pooled.target,
      stop: rule.pooled.stop,
      open: rule.pooled.open,
      no_fill: rule.pooled.no_fill,
      win_rate_pct: rule.pooled.win_rate_pct,
      r_net_total: rule.pooled.r_net_total,
      max_drawdown_r: rule.pooled.max_drawdown_r,
      max_drawdown_pct: rule.pooled.max_drawdown_pct,
      skipped: rule.skipped,
      refusals: rule.refusals.count
    }])
  )]));
  console.log(JSON.stringify({
    ok: true,
    out: path.relative(ROOT, outFile).replace(/\\/g, '/'),
    bytes: outputText.length,
    sha256: sha256(outputText),
    overlap_dates: results.sessions.overlap_dates,
    comparison: summary
  }, null, 2));
}

if (require.main === module) main();

module.exports = { SCHEMA, OUT_FILE, ladderOf, tapeReader, buildResults, findManifest };
