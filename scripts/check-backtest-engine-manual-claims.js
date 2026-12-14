#!/usr/bin/env node
// Re-read every number the Backtest Engine manual states, and fail if one has moved.
//
//   node scripts/check-backtest-engine-manual-claims.js
//   node scripts/check-backtest-engine-manual-claims.js --report <file>
//
// The manual (docs/backtester-architecture/backtest-engine-architecture-v2.0.html)
// prints counts on its main pages and lists them in Appendix 4. Each one is read here
// from the committed artefact that publishes it, compared with the value the manual
// states, and reported. Nothing is fetched and nothing is recomputed from a model:
// this checks that the document still agrees with its own sources.
//
// It also checks that every task-board card the manual cites still exists, because a
// citation to a card that has been renamed is a broken promise in the same way.
//
// Exit code is 0 when every claim holds and 1 when any does not, so the check can run
// in the test suite or by hand.
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const REPO_ROOT = path.resolve(__dirname, "..");
const DOCUMENT = "docs/backtester-architecture/backtest-engine-architecture-v2.0.html";

const FILES = {
  run: "data/usd-layer1-backtester/usd-25f-h1-521-run-v1.json",
  fair: "data/usd-layer1-backtester/fair-comparison-v1.json",
  inputStatus: "data/usd-layer1-backtester/input-status-v1.json",
  readiness: "data/usd-layer1-backtester/market-readiness-v1.json",
  register: "backtester/assets/component-requirements.register.json",
  delivery: "data/usd-layer1-inputs/gatherer-delivery-note-v1.json",
  index: "data/usd-layer1-backtester/engine-runs/index.json"
};

const LANES = "data/backtest-engine-board/lanes";

function readJson(relative) {
  const file = path.join(REPO_ROOT, relative);
  if (!fs.existsSync(file)) throw new Error(`missing artefact: ${relative}`);
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function argValue(flag) {
  const index = process.argv.indexOf(flag);
  return index === -1 ? null : process.argv[index + 1] || null;
}

const run = readJson(FILES.run);
const fair = readJson(FILES.fair);
const inputStatus = readJson(FILES.inputStatus);
const readiness = readJson(FILES.readiness);
const register = readJson(FILES.register);
const delivery = readJson(FILES.delivery);
const index = readJson(FILES.index);

const perMarket = run.performance.per_market;
const calledMarketMornings = Object.values(perMarket)
  .reduce((total, market) => total + market.scored + market.flat + market.no_outcome, 0);
const fairCoverage = fair.coverage.models;
const pairedMarket = market => fair.paired.by_market[market];
const pairedHits = (market, side) => pairedMarket(market).both_correct + pairedMarket(market)[`${side}_only_correct`];

// Every number the manual prints, with the page that prints it.
const CLAIMS = [
  { id: "sessions", page: "4, 14, 16", what: "mornings requested in the period", expect: 521, actual: run.window.sessions },
  { id: "with-every-input", page: "14, 16", what: "mornings with every scoring input", expect: 455, actual: run.coverage.sessions_with_every_scoring_input },
  { id: "calls", page: "10, 16", what: "directional calls", expect: 229, actual: run.coverage.directional_calls },
  { id: "abstentions", page: "10, 16", what: "valid abstentions", expect: 226, actual: run.coverage.valid_abstentions },
  { id: "insufficient", page: "12, 14", what: "insufficient-data mornings", expect: 66, actual: run.coverage.sessions_with_some_inputs_missing },
  { id: "called-market-mornings", page: "16", what: "called market-mornings", expect: 916, actual: calledMarketMornings },
  { id: "scored", page: "16", what: "scored market-mornings", expect: 607, actual: run.performance.pooled.scored },
  { id: "hits", page: "17", what: "hits", expect: 310, actual: run.performance.pooled.hit },
  { id: "misses", page: "17", what: "misses", expect: 297, actual: run.performance.pooled.miss },
  { id: "too-small", page: "16", what: "called market-mornings too small to count", expect: 144, actual: run.performance.pooled.flat },
  { id: "no-outcome", page: "16", what: "called market-mornings with no price", expect: 165, actual: run.performance.pooled.no_outcome },
  { id: "accuracy", page: "17", what: "pooled accuracy", expect: 0.5107, actual: run.performance.pooled.accuracy },
  { id: "lower-bound", page: "17", what: "lower edge of the plausible range", expect: 0.471, actual: run.performance.pooled.wilson_lower_95 },
  { id: "gold-accuracy", page: "17", what: "gold accuracy", expect: 0.5839, actual: perMarket.XAUUSD.accuracy },
  { id: "index-accuracy", page: "17", what: "dollar-index accuracy", expect: 0.4422, actual: perMarket.DXY.accuracy },
  { id: "shared-sessions", page: "17, appendix 4", what: "shared sessions in the date-range overlap", expect: 486, actual: fair.overlap.sessions },
  { id: "overlap-basis", page: "17, appendix 4", what: "how the shared sessions were formed", expect: "date_range_overlap", actual: fair.overlap.basis },
  { id: "bt002-status", page: "17, appendix 3", what: "BT002 status", expect: "pending", actual: fair.bt002_status },
  { id: "paired-denominator", page: "17, appendix 4", what: "paired market-mornings", expect: 455, actual: fair.paired.denominator },
  { id: "bt001-paired-hits", page: "17, appendix 4", what: "BT001 paired hits", expect: 243, actual: fair.paired.bt001_hits },
  { id: "replay-paired-hits", page: "17, appendix 4", what: "research replay paired hits", expect: 241, actual: fair.paired.bt002_hits },
  { id: "bt001-accuracy", page: "17", what: "BT001 paired accuracy", expect: 0.5341, actual: fair.paired.bt001_accuracy },
  { id: "replay-accuracy", page: "17", what: "research replay paired accuracy", expect: 0.5297, actual: fair.paired.bt002_accuracy },
  { id: "difference-pp", page: "17, appendix 4", what: "paired difference in percentage points", expect: -0.44, actual: fair.paired.difference_pp },
  { id: "interval-low-pp", page: "17, appendix 4", what: "lower edge of the paired interval, points", expect: -4.15, actual: fair.paired.difference_ci95_pp[0] },
  { id: "interval-high-pp", page: "17, appendix 4", what: "upper edge of the paired interval, points", expect: 3.27, actual: fair.paired.difference_ci95_pp[1] },
  { id: "mcnemar-p", page: "17, appendix 4", what: "McNemar exact p", expect: 0.9076, actual: fair.paired.mcnemar_exact_p },
  { id: "eurusd-paired", page: "17", what: "EUR/USD paired market-mornings", expect: 147, actual: pairedMarket("EURUSD").paired },
  { id: "eurusd-bt001", page: "17", what: "BT001 paired hits on EUR/USD", expect: 73, actual: pairedHits("EURUSD", "bt001") },
  { id: "eurusd-replay", page: "17", what: "research replay paired hits on EUR/USD", expect: 68, actual: pairedHits("EURUSD", "bt002") },
  { id: "gold-paired", page: "17", what: "gold paired market-mornings", expect: 159, actual: pairedMarket("XAUUSD").paired },
  { id: "gold-bt001", page: "17", what: "BT001 paired hits on gold", expect: 95, actual: pairedHits("XAUUSD", "bt001") },
  { id: "gold-replay", page: "17", what: "research replay paired hits on gold", expect: 92, actual: pairedHits("XAUUSD", "bt002") },
  { id: "nasdaq-paired", page: "17", what: "US technology index paired market-mornings", expect: 149, actual: pairedMarket("NAS100").paired },
  { id: "nasdaq-bt001", page: "17", what: "BT001 paired hits on US technology index", expect: 75, actual: pairedHits("NAS100", "bt001") },
  { id: "nasdaq-replay", page: "17", what: "research replay paired hits on US technology index", expect: 81, actual: pairedHits("NAS100", "bt002") },
  { id: "bt001-called-mornings", page: "17, appendix 4", what: "BT001 mornings with a call on shared sessions", expect: 479, actual: fairCoverage.bt001.called_mornings },
  { id: "bt001-call-rate", page: "17, appendix 4", what: "BT001 call rate on shared sessions", expect: 0.9856, actual: fairCoverage.bt001.call_rate },
  { id: "bt001-incomplete", page: "17, appendix 4", what: "BT001 shared mornings with an input missing", expect: 44, actual: fairCoverage.bt001.incomplete_mornings },
  { id: "bt001-no-call-mornings", page: "17", what: "BT001 shared mornings with no call", expect: 7, actual: fairCoverage.bt001.no_call_mornings },
  { id: "bt001-no-call-cells", page: "17, appendix 4", what: "BT001 no-call market-mornings", expect: 21, actual: fairCoverage.bt001.no_call_market_mornings },
  { id: "bt001-own-scored-outside", page: "17, appendix 4", what: "BT001 scored cells outside the paired denominator", expect: 460, actual: fairCoverage.bt001.scored_outside_paired },
  { id: "replay-called-mornings", page: "17, appendix 4", what: "replay mornings with a call on shared sessions", expect: 229, actual: fairCoverage.bt002.called_mornings },
  { id: "replay-call-rate", page: "17, appendix 4", what: "replay call rate on shared sessions", expect: 0.4712, actual: fairCoverage.bt002.call_rate },
  { id: "replay-incomplete", page: "17, appendix 4", what: "replay shared mornings with an input missing", expect: 31, actual: fairCoverage.bt002.incomplete_mornings },
  { id: "replay-no-call-mornings", page: "17", what: "replay shared mornings with no call", expect: 257, actual: fairCoverage.bt002.no_call_mornings },
  { id: "replay-no-call-cells", page: "17, appendix 4", what: "replay no-call market-mornings", expect: 771, actual: fairCoverage.bt002.no_call_market_mornings },
  { id: "replay-own-scored-outside", page: "17, appendix 4", what: "replay scored cells outside the paired denominator", expect: 5, actual: fairCoverage.bt002.scored_outside_paired },
  { id: "scoring-market-mornings", page: "17, appendix 4", what: "scoring market-mornings on shared sessions", expect: 1458, actual: fair.coverage.scoring_market_mornings },
  { id: "excluded-market-mornings", page: "17, appendix 4", what: "scoring market-mornings outside the paired denominator", expect: 1003, actual: fair.coverage.excluded_market_mornings },
  { id: "mornings-ready", page: "8, 24", what: "mornings ready", expect: 0, actual: inputStatus.totals.ready },
  { id: "mornings-blocked", page: "8", what: "mornings blocked", expect: 521, actual: inputStatus.totals.blocked },
  { id: "input-cells", page: "8", what: "input-mornings in the window", expect: 4689, actual: inputStatus.totals.cells },
  { id: "input-cells-evidenced", page: "8", what: "input-mornings with original evidence", expect: 3759, actual: inputStatus.totals.eligible_cells },
  { id: "bundles-declared", page: "8", what: "input bundles declared", expect: 9, actual: inputStatus.totals.inputs },
  { id: "bundles-valid", page: "8", what: "input bundles valid", expect: 8, actual: inputStatus.totals.bundles_valid },
  { id: "sessions-with-outcome", page: "14", what: "mornings with an outcome", expect: 486, actual: inputStatus.outcome_coverage.sessions_with_outcome },
  { id: "sessions-without-outcome", page: "14", what: "mornings awaiting an outcome", expect: 35, actual: inputStatus.outcome_coverage.sessions_without_outcome },
  { id: "combinations", page: "8", what: "market x test combinations", expect: 24, actual: readiness.published.combinations },
  { id: "combinations-ready", page: "8", what: "combinations ready", expect: 0, actual: readiness.published.counts.ready },
  { id: "combinations-scored", page: "8", what: "combinations scored", expect: 4, actual: readiness.published.counts.scored },
  { id: "combinations-proxy", page: "8", what: "combinations proxy-scored", expect: 1, actual: readiness.published.counts.proxy_scored },
  { id: "combinations-tick", page: "8", what: "combinations measured by tick replay", expect: 8, actual: readiness.published.counts.measured_tick_replay },
  { id: "combinations-blocked", page: "8", what: "combinations blocked", expect: 11, actual: readiness.published.counts.blocked },
  { id: "chains", page: "6, 8, 25", what: "declared chains", expect: 25, actual: register.identity.requirements.chains },
  { id: "requirements", page: "6, 25", what: "declared requirements", expect: 62, actual: register.identity.requirements.requirements },
  { id: "dataset-engine-version", page: "8, 25", what: "dataset version the engine reads", expect: "3", actual: register.identity.dataset.version },
  { id: "period-sessions", page: "4, 25", what: "sessions in the registered period", expect: 521, actual: register.identity.period.sessions },
  { id: "dataset-delivered-version", page: "8, 25", what: "newest delivered dataset version", expect: "6", actual: delivery.delivery.dataset_version },
  { id: "packages-stored", page: "8", what: "packages in the delivered set", expect: 521, actual: delivery.delivery.packages_stored },
  { id: "digests-reproduced", page: "8", what: "digests reproduced", expect: 521, actual: delivery.delivery.digests_reproduced },
  { id: "cutoff-leaks", page: "8", what: "rows using a value from the future", expect: 0, actual: delivery.delivery.cutoff_leak_rows },
  { id: "delivery-status", page: "8", what: "delivery status", expect: "DELIVERED_NOT_CONSUMED", actual: delivery.status },
  { id: "delivery-is-not-input", page: "7, 8", what: "the delivery counts as engine input", expect: false, actual: delivery.counts_as_engine_input },
  { id: "published-runs", page: "18, 21", what: "published runs", expect: 6, actual: index.runs.length },
  { id: "local-publications", page: "21", what: "runs published locally", expect: 4, actual: index.runs.filter(entry => entry.source && entry.source.kind === "local").length },
  { id: "hosted-runs", page: "21", what: "runs executed by a hosted job", expect: 2, actual: index.runs.filter(entry => entry.source && entry.source.kind === "dispatch").length },
  { id: "closing-5r", page: "15", what: "closing balance of the 5R demonstration", expect: 103583.72, actual: index.runs[0].accounting.modules[0].closing_equity },
  { id: "closing-3r", page: "15", what: "closing balance of the 3R demonstration", expect: 105718.09, actual: index.runs[0].accounting.modules[1].closing_equity }
];

// Every board card the manual cites, so a renamed card cannot leave a dangling promise.
const CARDS = ["BT-101", "BT-102", "BT-103", "BT-104", "BT-105", "BT-106",
  "BT-201", "BT-202", "BT-204", "BT-205", "BT-206", "BT-301", "BT-302", "BT-303",
  "BT-402", "BT-403", "BT-602", "BT-702", "BT-801"];

function readCards() {
  const dir = path.join(REPO_ROOT, LANES);
  const byId = new Map();
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith(".json")) continue;
    const lane = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
    for (const card of lane.cards || []) byId.set(card.id, card);
  }
  return byId;
}

function main() {
  const reportPath = argValue("--report");
  const cards = readCards();
  const results = CLAIMS.map(claim => ({
    id: claim.id,
    page: claim.page,
    what: claim.what,
    expected: claim.expect,
    actual: claim.actual,
    ok: claim.actual === claim.expect
  }));
  const cardResults = CARDS.map(id => {
    const card = cards.get(id);
    return { id, title: card ? card.title : null, status: card ? card.status : null, ok: Boolean(card) };
  });

  const failed = results.filter(entry => !entry.ok);
  const missingCards = cardResults.filter(entry => !entry.ok);
  const report = {
    schema_version: "backtest-engine-manual-claims-v1",
    checked_at: new Date().toISOString(),
    document: DOCUMENT,
    sources: Object.values(FILES),
    claims: results.length,
    failed: failed.length,
    cards: cardResults.length,
    cards_missing: missingCards.length,
    results,
    card_results: cardResults,
    status: failed.length === 0 && missingCards.length === 0 ? "ok" : "failed"
  };

  for (const entry of results) {
    process.stdout.write(`${entry.ok ? "ok  " : "FAIL"} ${entry.id.padEnd(24)} ${String(entry.actual).padEnd(26)} page ${entry.page}\n`);
  }
  for (const entry of missingCards) {
    process.stdout.write(`FAIL card ${entry.id} is cited by the manual and is not on the board\n`);
  }
  process.stdout.write(`\n${results.length - failed.length} of ${results.length} claims hold; ` +
    `${cardResults.length - missingCards.length} of ${cardResults.length} cited cards exist.\n`);

  if (reportPath) {
    const target = path.resolve(reportPath);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, `${JSON.stringify(report, null, 2)}\n`, "utf8");
    process.stdout.write(`report written to ${path.relative(REPO_ROOT, target)}\n`);
  }

  if (report.status !== "ok") process.exitCode = 1;
}

main();
