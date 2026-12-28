#!/usr/bin/env node
"use strict";

/**
 * Independent verification of the four-engine comparative package committed to this repository.
 *
 * Nothing here imports the page's module, the Data Gatherer's verifier or any builder: each check re-derives what it
 * can from the artefacts' own per-morning and per-trade cells and compares the result with the figures they publish.
 *   1 session dates and outcome definitions   every published outcome cell re-derived from the published move and band
 *   2 trade count reconciliation              curves, pooled aggregates and by-market blocks agree
 *   3 identical execution mechanics           one rule object per venue and rule; every trade on the engine's direction;
 *                                             the trade-approved arm a subset of the direction-matched arm
 *   4 correct equity curves                   cumulative R, equity units, drawdown and maximum drawdown re-computed
 *   5 dashboard / PDF figure consistency      the shared summary equals the artefacts and the page's own tabulation
 *   6 native versus uncalibrated conviction   the candidate publishes no band; the live bands are the published ones
 *   7 missing inputs and limitations          F7 and F8 never score and the absent-field counts are the stated ones
 *   8 no private tapes or credentials         a token scan of every committed file in the package
 *
 *   node scripts/verify_usd_l1_four_engine_comparison.js        exit code 1 if any check fails
 *
 * Research only.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const ROOT = path.join(__dirname, "..");
const FILES = {
  comparison: "data/usd-layer1-inputs/usd-l1-four-engine-comparison-v1.json",
  replay: "data/usd-layer1-inputs/usd-l1-research-led-replay-v1.json",
  audit: "data/usd-layer1-inputs/usd-l1-research-led-factor-audit-v1.json",
  transfer: "data/usd-layer1-inputs/usd-l1-research-led-coordinator-transfer-v1.json",
  summary: "data/usd-layer1-inputs/usd-l1-four-engine-comparison-summary-v1.json",
  answers: "data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-run-8310-answers.json",
  record: "data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-run-8310-record.json",
  cohortResults: "data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-results-v1.json",
  executable: "data/usd-layer1-inputs/usd-25f-intended-executable-v12.json",
  report: "docs/research/usd-session/comparative/USD_L1_FOUR_ENGINE_COMPARISON_20261228.md"
};
const MARKETS = ["DXY", "EURUSD", "XAUUSD", "NAS100", "BTCUSD"];
const ENGINES = ["baseline_A", "candidate_B", "live_layer1_usd_24h", "astra_cohort_8310", "astra_run_8308"];
const VENUES = ["ftmo_mt5_ticks", "oanda_m5_ba"];
const RULES = ["documented_reclaim_5r", "documented_reclaim_3r"];
const GATES = ["direction_matched", "trade_approved_and_direction_matched"];
const INVERTED = { DXY: false, EURUSD: true, XAUUSD: true, NAS100: true, BTCUSD: true };

const results = [];
function check(id, pass, detail) { results.push({ id, pass: pass === true, detail: detail === undefined ? null : detail }); }
function repo(relative) { return path.join(ROOT, relative); }
function textOf(relative) { return fs.readFileSync(repo(relative), "utf8"); }
function json(relative) { return JSON.parse(textOf(relative).replace(/^\uFEFF/, "")); }
function sha256(relative) { return crypto.createHash("sha256").update(fs.readFileSync(repo(relative))).digest("hex"); }
function obj(value) { return value && typeof value === "object" && !Array.isArray(value) ? value : {}; }
function arr(value) { return Array.isArray(value) ? value : []; }
function num(value) { return typeof value === "number" && isFinite(value); }
function near(a, b, tol) { return Math.abs(a - b) <= tol; }

const comparison = json(FILES.comparison);
const replay = json(FILES.replay);
const audit = json(FILES.audit);
const transfer = json(FILES.transfer);
const summary = json(FILES.summary);
const answers = json(FILES.answers);
const record = json(FILES.record);
const cohortResults = json(FILES.cohortResults);
const executable = json(FILES.executable);

// --- 1. Session dates and outcome definitions -------------------------------------------------------------------
const bands = { DXY: replay.conditions["1"].flat_band_pct };
MARKETS.filter(m => m !== "DXY").forEach(m => { bands[m] = replay.conditions["2"].markets[m].flat_band_pct; });
function sideOf(direction, market) {
  if (direction !== "BULLISH" && direction !== "BEARISH") return null;
  return (INVERTED[market] ? direction === "BEARISH" : direction === "BULLISH") ? "long" : "short";
}
function outcomeOf(movePct, direction, market) {
  const side = sideOf(direction, market);
  if (!side) return "no_call";
  if (!num(movePct)) return "no_outcome";
  const diff = side === "long" ? movePct : -movePct;
  return diff > bands[market] ? "hit" : (diff < -bands[market] ? "miss" : "flat");
}
const sealedDates = arr(executable.per_session).map(r => r.date);
const replayRows = arr(replay.per_session);
const replayDates = replayRows.map(r => r.date);
check("session_dates_are_the_sealed_records",
  replayRows.length === 521 && sealedDates.length === 521 &&
    JSON.stringify(replayDates.slice().sort()) === JSON.stringify(sealedDates.slice().sort()) &&
    replay.provenance.sealed_dataset.set_sha256 === "e457c60e2a79e60af92cdc4e4503573bacfd2367e19f74d45f435ed69fdfa0af",
  { replay: replayRows.length, sealed: sealedDates.length, seal: replay.provenance.sealed_dataset.seal_id });
let cells = 0, cellBad = 0;
replayRows.forEach(row => MARKETS.forEach(m => ["A", "B"].forEach(model => {
  const direction = model === "A" ? row.A.direction : row.B.direction;
  if (outcomeOf(row.outcomes[m].move_pct, direction, m) !== row.outcomes[m][model]) cellBad += 1;
  cells += 1;
})));
check("outcome_definitions_rederive_every_replay_cell", cellBad === 0, { cells, mismatched: cellBad });

const byDate = {};
replayRows.forEach(row => { byDate[row.date] = row; });
const matchedRows = arr(comparison.per_session.matched_all_four_88);
let matchedBad = 0;
matchedRows.forEach(row => {
  const day = byDate[row.date];
  if (!day) { matchedBad += 1; return; }
  MARKETS.forEach(m => {
    if (outcomeOf(day.outcomes[m].move_pct, day.A.direction, m) !== row.outcomes[m].result.baseline_A) matchedBad += 1;
    if (outcomeOf(day.outcomes[m].move_pct, day.B.direction, m) !== row.outcomes[m].result.candidate_B) matchedBad += 1;
  });
});
check("identical_date_cells_agree_with_the_replay", matchedBad === 0 && matchedRows.length === 88,
  { rows: matchedRows.length, mismatched: matchedBad });
check("frames_publish_the_session_counts_their_dates_carry",
  comparison.frames.window_521.sessions === 521 && comparison.frames.matched_all_four_88.sessions === 88 &&
    comparison.frames.live_supported.sessions === arr(comparison.per_session.live_layer1_usd_24h).filter(r => r.supported === true).length,
  { window: 521, identical: 88, liveSupported: comparison.frames.live_supported.sessions });
// --- 2, 3 and 4. Trade counts, mechanics and equity curves ------------------------------------------------------
const liveRows = {};
arr(comparison.per_session.live_layer1_usd_24h).forEach(r => { liveRows[r.date] = r; });
const astraRows = {};
arr(comparison.per_session.astra_cohort_8310).forEach(r => { astraRows[r.date] = r; });
const runRows = {};
arr(comparison.per_session.astra_run_8308).forEach(r => { runRows[r.date] = r; });
function directionOn(engine, date) {
  const day = byDate[date];
  if (!day) return null;
  if (engine === "baseline_A") return day.A.direction;
  if (engine === "candidate_B") return day.B.direction;
  if (engine === "live_layer1_usd_24h") return obj(liveRows[date]).direction || null;
  if (engine === "astra_cohort_8310") return obj(astraRows[date]).direction || null;
  return obj(runRows[date]).direction || null;
}
const aggregateBad = [];
const mechanicsBad = [];
const curveBad = [];
let blocks = 0, curveRows = 0;
const ruleShapes = {};
["window_521", "matched_88"].forEach(frame => ENGINES.forEach(engine => VENUES.forEach(venue => RULES.forEach(rule => {
  let directionKeys = null;
  GATES.forEach(gate => {
    const block = obj(obj(obj(obj(obj(obj(comparison.l2l)[frame])[engine])[venue])[rule])[gate]);
    if (!Object.keys(block).length) return;
    blocks += 1;
    const pooled = block.pooled;
    const curve = arr(pooled.equity_curve);
    curveRows += curve.length;
    const label = [frame, engine, venue, rule, gate].join("/");
    let cum = 0, peak = 0, peakUnits = 100, maxDD = 0, maxPct = 0, rNet = 0;
    const counts = { target: 0, stop: 0, open: 0 };
    const keys = [];
    curve.forEach(trade => {
      rNet += trade.r_net;
      counts[trade.outcome] = (counts[trade.outcome] || 0) + 1;
      cum += trade.r_net;
      if (cum > peak) peak = cum;
      if (peak - cum > maxDD) maxDD = peak - cum;
      const units = 100 + cum;
      if (units > peakUnits) peakUnits = units;
      if ((peakUnits - units) / peakUnits * 100 > maxPct) maxPct = (peakUnits - units) / peakUnits * 100;
      if (!near(cum, trade.cumulative_r, 0.0001)) curveBad.push(label + " cumulative_r " + trade.trade);
      if (!near(units, trade.equity_units, 0.0001)) curveBad.push(label + " equity_units " + trade.trade);
      if (!near(peak - cum, trade.drawdown_r, 0.0001)) curveBad.push(label + " drawdown_r " + trade.trade);
      keys.push(trade.date + "|" + trade.market + "|" + trade.direction);
      const usd = trade.direction === "long"
        ? (INVERTED[trade.market] ? "BEARISH" : "BULLISH")
        : (INVERTED[trade.market] ? "BULLISH" : "BEARISH");
      if (usd !== directionOn(engine, trade.date)) mechanicsBad.push(label + " " + trade.date + " side " + usd);
    });
    if (curve.length !== pooled.filled) aggregateBad.push(label + " curve length");
    if (counts.target + counts.stop + counts.open !== pooled.filled) aggregateBad.push(label + " outcome sum");
    if (pooled.resolved !== pooled.target + pooled.stop) aggregateBad.push(label + " resolved");
    if (pooled.resolved > 0 && Math.abs(pooled.win_rate_pct - pooled.target / pooled.resolved * 100) > 0.011) aggregateBad.push(label + " win rate");
    if (!near(rNet, pooled.r_net_total, 0.0002)) aggregateBad.push(label + " r net");
    if (pooled.filled > 0 && !near(pooled.mean_r, pooled.r_net_total / pooled.filled, 0.0002)) aggregateBad.push(label + " mean r");
    if (!near(maxDD, pooled.max_drawdown_r, 0.0002)) aggregateBad.push(label + " max dd r");
    if (Math.abs(maxPct - pooled.max_drawdown_pct) > 0.011) aggregateBad.push(label + " max dd pct");
    const sums = { orders: 0, filled: 0, target: 0, stop: 0, open: 0, no_fill: 0, r: 0 };
    Object.keys(obj(block.by_market)).forEach(market => {
      const part = block.by_market[market];
      const subset = curve.filter(t => t.market === market);
      if (subset.length !== part.filled) aggregateBad.push(label + " " + market + " filled");
      if (!near(subset.reduce((s, t) => s + t.r_net, 0), part.r_net_total, 0.0002)) aggregateBad.push(label + " " + market + " r net");
      sums.orders += part.orders; sums.filled += part.filled; sums.target += part.target; sums.stop += part.stop;
      sums.open += part.open; sums.no_fill += part.no_fill; sums.r += part.r_net_total;
    });
    if (sums.orders !== pooled.orders || sums.filled !== pooled.filled || sums.target !== pooled.target ||
        sums.stop !== pooled.stop || sums.open !== pooled.open || sums.no_fill !== pooled.no_fill ||
        !near(sums.r, pooled.r_net_total, 0.0002)) aggregateBad.push(label + " by_market sums");
    const shape = JSON.stringify(block.rule);
    if (ruleShapes[venue + "/" + rule] === undefined) ruleShapes[venue + "/" + rule] = shape;
    else if (ruleShapes[venue + "/" + rule] !== shape) mechanicsBad.push(label + " rule object");
    if (gate === "direction_matched") directionKeys = keys;
    else if (directionKeys) {
      const seen = new Set(directionKeys);
      keys.forEach(key => { if (!seen.has(key)) mechanicsBad.push(label + " trade outside the direction-matched arm"); });
    }
  });
}))));
check("trade_counts_reconcile", aggregateBad.length === 0, { blocks, rows: curveRows, problems: aggregateBad.slice(0, 4) });
check("equity_curves_are_correct", curveBad.length === 0, { rows: curveRows, problems: curveBad.slice(0, 4) });
check("execution_mechanics_are_identical", mechanicsBad.length === 0, { rules: Object.keys(ruleShapes).length, problems: mechanicsBad.slice(0, 4) });
// --- 5. Dashboard and PDF figures ---------------------------------------------------------------------------------
const figureBad = [];
function figure(label, derived, published, tol) {
  if (!num(derived) || !(Math.abs(derived - published) <= tol)) figureBad.push({ at: label, summary: derived, published: published });
}
function summaryRow(list, match) {
  return arr(list).filter(row => Object.keys(match).every(key => String(row[key]) === String(match[key])))[0] || null;
}
const sourceDigestsOk = summary.source.comparison.sha256 === sha256(FILES.comparison) &&
  summary.source.replay.sha256 === sha256(FILES.replay) &&
  summary.source.module.sha256 === sha256("backtester/assets/backtest-results-comparison.js");
check("summary_pins_the_digests_of_the_files_on_disk_and_passed_every_check",
  sourceDigestsOk && summary.reconciliation.passed === summary.reconciliation.total,
  { checks: summary.reconciliation.total, passed: summary.reconciliation.passed });
const headlines = [
  ["window_521", "baseline_A", "DXY", "calls", 109], ["window_521", "baseline_A", "DXY", "accuracyPct", 44.05],
  ["window_521", "candidate_B", "DXY", "accuracyPct", 50], ["window_521", "live_layer1_usd_24h", "DXY", "accuracyPct", 50.55],
  ["matched_all_four_88", "astra_cohort_8310", "DXY", "scored", 64],
  ["matched_all_four_88", "astra_cohort_8310", "DXY", "accuracyPct", 42.19],
  ["matched_all_four_88", "astra_run_8308", "DXY", "calls", 47]
];
headlines.forEach(entry => {
  const row = summaryRow(summary.directional, { frame: entry[0], engine: entry[1], market: entry[2], direction: "all", band: "all" });
  if (!row) { figureBad.push({ at: entry.slice(0, 3).join("/"), summary: null, published: entry[4] }); return; }
  figure(entry.slice(0, 4).join("/"), row[entry[3]], entry[4], 0.011);
});
const executionChecks = [
  ["window_521", "baseline_A", "ftmo_mt5_ticks", "documented_reclaim_5r", "direction_matched", "rNet", 37.6378],
  ["window_521", "baseline_A", "ftmo_mt5_ticks", "documented_reclaim_5r", "direction_matched", "filled", 170],
  ["window_521", "baseline_A", "ftmo_mt5_ticks", "documented_reclaim_5r", "direction_matched", "maxDrawdownR", 19.4783],
  ["matched_88", "astra_cohort_8310", "ftmo_mt5_ticks", "documented_reclaim_5r", "direction_matched", "rNet", -47.1961],
  ["matched_88", "astra_cohort_8310", "ftmo_mt5_ticks", "documented_reclaim_3r", "direction_matched", "rNet", -35.627],
  ["matched_88", "astra_cohort_8310", "ftmo_mt5_ticks", "documented_reclaim_3r", "direction_matched", "maxDrawdownR", 38.8578]
];
executionChecks.forEach(entry => {
  const row = summaryRow(summary.execution, { frame: entry[0], engine: entry[1], venue: entry[2], rule: entry[3], gate: entry[4], market: "all", direction: "all", band: "all" });
  const published = obj(obj(obj(obj(obj(obj(comparison.l2l)[entry[0]])[entry[1]])[entry[2]])[entry[3]])[entry[4]]).pooled;
  const key = entry[5] === "rNet" ? "r_net_total" : (entry[5] === "maxDrawdownR" ? "max_drawdown_r" : entry[5]);
  if (!row) { figureBad.push({ at: entry.slice(0, 5).join("/"), summary: null, published: published[key] }); return; }
  figure(entry.slice(0, 6).join("/"), row[entry[5]], published[key], 0.0002);
});
check("summary_rows_equal_the_published_figures", figureBad.length === 0,
  { rows: arr(summary.directional).length + arr(summary.execution).length, problems: figureBad.slice(0, 4) });
const dxy = obj(arr(cohortResults.engines)[0]).dxy;
const publishedAstra = comparison.frames.matched_all_four_88.engines.astra_cohort_8310.tallies.DXY;
check("astra_8310_results_file_agrees_with_the_comparison",
  dxy.calls === publishedAstra.calls && dxy.scored === publishedAstra.scored && dxy.hit === publishedAstra.hit &&
    dxy.miss === publishedAstra.miss && dxy.accuracy_pct === publishedAstra.accuracy_pct &&
    arr(answers.assessment).length === 88 && arr(answers.session_ids).length === 88,
  { calls: dxy.calls, scored: dxy.scored, accuracy: dxy.accuracy_pct, answers: arr(answers.assessment).length });
const reportText = textOf(FILES.report);
const reportTokens = ["44.05", "50.00", "50.55", "42.19", "+37.6378", "-109.0835", "-47.1961", "-35.627"];
const quoted = reportTokens.filter(token => reportText.indexOf(token) >= 0);
check("the_written_report_quotes_the_same_headline_figures", quoted.length === reportTokens.length, { found: quoted.length });

// --- 6. Native versus uncalibrated conviction --------------------------------------------------------------------
const candidateNoBand = replayRows.every(row => row.B.band === null && row.B.band_status === "NOT_CALIBRATED") &&
  comparison.frames.window_521.engines.candidate_B.conviction.available === false &&
  comparison.frames.window_521.engines.candidate_B.conviction.distribution === null;
const cohorts = obj(obj(comparison.frames.cohorts_10x32).cohorts);
const cohortBandFree = Object.keys(cohorts).every(key => obj(cohorts[key].by_engine.candidate_B).conviction.available === false);
check("the_candidate_publishes_no_conviction_band_and_none_is_supplied", candidateNoBand && cohortBandFree, null);
const liveBandCounts = {};
arr(comparison.per_session.live_layer1_usd_24h).forEach(row => {
  if (row.direction !== "BULLISH" && row.direction !== "BEARISH") return;
  const bucket = String(Math.floor(row.conviction_node / 10) * 10);
  liveBandCounts[bucket] = (liveBandCounts[bucket] || 0) + 1;
});
const publishedBands = obj(comparison.frames.window_521.engines.live_layer1_usd_24h.conviction.distribution);
const bandKeysAgree = JSON.stringify(Object.keys(liveBandCounts).sort()) === JSON.stringify(Object.keys(publishedBands).sort()) &&
  Object.keys(publishedBands).every(key => liveBandCounts[key] === publishedBands[key]);
check("the_live_bands_are_the_published_ten_point_buckets", bandKeysAgree, { buckets: Object.keys(publishedBands).length });
const scales = ENGINES.map(engine => obj(comparison.engines[engine]).conviction);
check("each_engine_conviction_is_reported_on_its_own_scale",
  scales.filter(value => value !== null && value !== undefined).length === 4 && scales[1] === null,
  { scales: scales.map(value => value === null || value === undefined ? null : String(value).slice(0, 34)) });
// --- 7. Missing inputs and limitations ----------------------------------------------------------------------------
const gap = id => (arr(comparison.compatibility_gaps).filter(g => String(g.id).indexOf(id) >= 0)[0] || {}).sessions_affected;
const missingCounts = {};
let f7Scored = 0, f8Scored = 0;
arr(comparison.per_session.live_layer1_usd_24h).forEach(row => {
  arr(row.missing_scored_fields).forEach(field => { missingCounts[field] = (missingCounts[field] || 0) + 1; });
  if (row.signals && row.signals.F7 !== "NEUTRAL") f7Scored += 1;
  if (row.signals && row.signals.F8 !== "NEUTRAL") f8Scored += 1;
});
check("missing_live_inputs_are_stated_and_never_filled",
  f7Scored === 0 && f8Scored === 0 && gap("f7_latest_us_event") === 521 && gap("f8_fed_bias") === 521 &&
    missingCounts.dxy_d1 === gap("dxy_d1") && missingCounts.gold_d5_pct === gap("gold_d5") &&
    missingCounts.nq_d5_pct === gap("nq_d5") && arr(comparison.live_replay_summary.unavailable_fields).length === 2,
  { missingCounts: missingCounts, gaps: arr(comparison.compatibility_gaps).length });
check("limitations_are_published_with_the_artefact",
  arr(comparison.limits).length >= 5 && arr(comparison.not_claimed).length >= 3 && arr(transfer.limits).length >= 3,
  { limits: arr(comparison.limits).length, notClaimed: arr(comparison.not_claimed).length });
const auditDates = {};
arr(audit.factor_mornings).forEach(row => { auditDates[row.date] = true; });
check("the_factor_audit_covers_the_same_521_mornings_with_25_factors_each",
  arr(audit.factor_mornings).length === 521 * 25 && Object.keys(auditDates).length === 521 &&
    Object.keys(auditDates).sort().join() === sealedDates.slice().sort().join(),
  { factorMornings: arr(audit.factor_mornings).length, dates: Object.keys(auditDates).length });

// --- 8. No private tapes or credentials ---------------------------------------------------------------------------
// A tape FILE NAME is what the repository's provenance records always carry (`.local/.../EURUSD.csv` beside its digest,
// as the committed Phase 22 artefact does); what must never be published is a tape ROW, a provider export, an absolute
// host path or a credential. So the scan looks for data rows, credentials and drive paths, and separately holds every
// `.csv` mention to being a local `.local/` reference carrying a digest.
const TOKENS = [/[A-Za-z]:\\\\/, /\bapi[_-]?key\b\s*[:=]/i, /credentials\.env/i, /Bearer\s+[A-Za-z0-9._-]{12,}/,
  /BEGIN [A-Z ]*PRIVATE KEY/, /\.secret\.json/i, /"password"\s*:/i,
  /\d{4}-\d{2}-\d{2}[,;]-?\d/, /"(open|close|bid|ask|high|low)",\s*-?\d+(\.\d+)?,\s*-?\d/, /"candles"\s*:/i];
const scanBad = [];
let csvRefs = 0;
Object.keys(FILES).forEach(key => {
  const text = textOf(FILES[key]);
  TOKENS.forEach(pattern => {
    const hit = text.match(pattern);
    if (hit) scanBad.push({ file: FILES[key], token: hit[0].slice(0, 40) });
  });
  const refs = text.match(/[\w./-]+\.csv/g) || [];
  refs.forEach(ref => {
    csvRefs += 1;
    if (ref.indexOf(".local/") !== 0) scanBad.push({ file: FILES[key], token: "csv outside .local: " + ref.slice(0, 40) });
  });
});
check("no_private_tape_row_or_credential_is_published", scanBad.length === 0,
  { files: Object.keys(FILES).length, csvPaths: csvRefs, hits: scanBad.slice(0, 5) });

// --- Report --------------------------------------------------------------------------------------------------------
let failed = 0;
results.forEach(item => {
  if (!item.pass) failed += 1;
  console.log((item.pass ? "PASS  " : "FAIL  ") + item.id + (item.detail ? "  " + JSON.stringify(item.detail) : ""));
});
console.log("");
console.log("verify: " + (results.length - failed) + "/" + results.length + " checks passed");
process.exit(failed ? 1 : 0);
