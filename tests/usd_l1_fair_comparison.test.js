"use strict";

// Guards the BT001 vs USD 25-factor research replay fair comparison (BT002 pending). The comparison is only
// allowed to score shared dates, markets that carry an outcome in both runs, and mornings on which both runs made
// a non-flat directional call. H1 is an input audit beside the comparison, never part of its denominator.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const comparison = require("../backtester/lib/usd_layer1_backtester/fair_comparison");
const builder = require("../backtester/scripts/build_usd_l1_fair_comparison");

const ROOT = path.join(__dirname, "..");

function committed() {
  return JSON.parse(fs.readFileSync(path.join(ROOT, "data/usd-layer1-backtester/fair-comparison-v1.json"), "utf8").replace(/^\uFEFF/, ""));
}

function bt001Row(date, status) {
  return { date, results: { current: { EURUSD: status } } };
}

function bt002Row(date, direction, status) {
  return { date, directional: { direction }, results: { EURUSD: status } };
}

function bt001Run(sessions, bands = { EURUSD: { flat_band_pct: 0.1 } }) {
  return {
    run: {
      current_model_version: "USD-L1-test",
      date_range: { start: sessions[0] && sessions[0].date, end: sessions[sessions.length - 1] && sessions[sessions.length - 1].date },
      sessions_processed: sessions.length,
      flat_bands: bands,
      session_contract: { cutoff_local: "05:00", cutoff_zone: "Europe/London", endpoint_day_offset: 1 }
    },
    sessions
  };
}

function bt002Run(rows, options = {}) {
  return {
    rows,
    outcomes: {
      markets: options.markets || [{ key: "EURUSD", flat_band: { flat_band_pct: 0.1 } }],
      markets_absent: options.absent || []
    },
    window: {
      start: options.start || "2026-01-05",
      end: options.end || "2026-01-08",
      sessions: options.sessions === undefined ? rows.length : options.sessions,
      cutoff_local: "05:00 Europe/London",
      endpoint: "05:00 Europe/London on the next local calendar date"
    }
  };
}

function h1Status() {
  return {
    window: { start: "2026-01-05", end: "2026-01-08", sessions: 4 },
    totals: { sessions: 4, ready: 0, blocked: 4, inputs: 9 },
    outcome_coverage: { sessions_with_outcome: 0, sessions_without_outcome: 4 },
    inputs: [{ key: "vix" }]
  };
}


test("the committed comparison reproduces from the committed runs", () => {
  assert.equal(`${JSON.stringify(builder.build(), null, 2)}\n`, fs.readFileSync(path.join(ROOT, builder.FILES.output), "utf8").replace(/^\uFEFF/, ""));
});

test("the committed comparison scores only the shared market-mornings", () => {
  const artefact = committed();
  assert.equal(artefact.status, "comparable");
  assert.equal(artefact.comparable, true);
  assert.deepEqual(artefact.markets.scoring, ["EURUSD", "NAS100", "XAUUSD"]);
  assert.deepEqual(artefact.markets.bt002_absent, ["BTCUSD", "GBPUSD", "WTIUSD", "XAGUSD"]);
  assert.equal(artefact.overlap.start, "2024-12-02");
  assert.equal(artefact.overlap.end, "2026-10-12");
  assert.equal(artefact.overlap.sessions, 486);
  assert.equal(artefact.paired.denominator, 455);
  assert.equal(artefact.paired.bt001_hits, 243);
  assert.equal(artefact.paired.bt002_hits, 241);
  assert.equal(artefact.paired.difference_pp, -0.44);
  assert.deepEqual(artefact.paired.difference_ci95_pp, [-4.15, 3.27]);
  assert.equal(artefact.paired.mcnemar_exact_p, 0.9076);
  assert.ok(artefact.checks.every((check) => check.ok));
});

test("the labels name each run and keep H1 as an audit", () => {
  const artefact = committed();
  assert.equal(artefact.labels.bt001_label, "BT001 · Original USD baseline");
  assert.equal(artefact.labels.bt002_label, "BT002 pending · USD 25-factor research replay");
  assert.equal(artefact.labels.h1_label, "H1 · Historical input audit");
  assert.equal(artefact.h1.id, "H1");
  assert.equal(artefact.h1.totals.ready, 0);
  assert.match(artefact.h1.boundary, /not a third arm/);
  assert.equal(artefact.paired.denominator, 455);
});

test("a shared date set still excludes a morning one run did not call", () => {
  const runV1 = bt001Run([
    bt001Row("2026-01-05", "hit"),
    bt001Row("2026-01-06", "hit"),
    bt001Row("2026-01-07", "hit"),
    bt001Row("2026-01-08", "miss")
  ]);
  const run25f = bt002Run([
    bt002Row("2026-01-05", "BULLISH", "miss"),
    bt002Row("2026-01-06", "NO_CALL", "miss"),
    bt002Row("2026-01-07", "BULLISH", "hit"),
    bt002Row("2026-01-08", "BEARISH", "hit")
  ], { markets: [{ key: "DXY", flat_band: { flat_band_pct: 0.086 } }, { key: "EURUSD", flat_band: { flat_band_pct: 0.1 } }] });

  const artefact = comparison.buildComparison({ runV1, run25f });
  assert.equal(artefact.comparable, true, artefact.checks.map((check) => `${check.id}:${check.detail}`).join(" | "));
  assert.deepEqual(artefact.markets.scoring, ["EURUSD"]);
  assert.equal(artefact.paired.denominator, 3);
  assert.equal(artefact.paired.bt001_hits, 2);
  assert.equal(artefact.paired.bt002_hits, 2);
  assert.equal(artefact.paired.bt001_only_correct, 1);
  assert.equal(artefact.paired.bt002_only_correct, 1);
  assert.equal(artefact.paired.mcnemar_exact_p, 1);
  assert.equal(artefact.h1, null);
});

test("coverage counts a toy morning's calls, incomplete inputs and exclusions", () => {
  const runV1 = bt001Run([
    { date: "2026-01-05", results: { current: { EURUSD: "hit" } } },
    { date: "2026-01-06", results: { current: { EURUSD: "miss" } }, inputs_missing: ["us_2y_yield"] },
    { date: "2026-01-07", results: { current: { EURUSD: "flat" } } },
    { date: "2026-01-08", results: { current: { EURUSD: "hit" } } }
  ]);
  const run25f = bt002Run([
    { ...bt002Row("2026-01-05", "BULLISH", "hit"), inputs_missing: [] },
    { ...bt002Row("2026-01-06", "NO_CALL", "miss"), inputs_missing: ["ice"] },
    { ...bt002Row("2026-01-07", "BEARISH", "flat"), inputs_missing: [] },
    { ...bt002Row("2026-01-08", "BULLISH", "hit") }
  ]);
  const artefact = comparison.buildComparison({ runV1, run25f });
  assert.equal(artefact.coverage.shared_sessions, 4);
  assert.equal(artefact.coverage.scoring_market_mornings, 4);
  assert.equal(artefact.coverage.paired_market_mornings, 2);
  assert.equal(artefact.coverage.excluded_market_mornings, 2);

  const bt001 = artefact.coverage.models.bt001;
  assert.equal(bt001.called_mornings, 4);
  assert.equal(bt001.call_rate, 1);
  assert.equal(bt001.no_call_mornings, 0);
  assert.equal(bt001.incomplete_mornings, 1);
  assert.equal(bt001.complete_mornings, 3);
  assert.deepEqual(bt001.missing_by_input, { us_2y_yield: 1 });
  assert.equal(bt001.scored_market_mornings, 3);
  assert.equal(bt001.no_call_market_mornings, 0);
  assert.equal(bt001.scored_outside_paired, 1);

  const replay = artefact.coverage.models.bt002;
  assert.equal(replay.called_mornings, 3);
  assert.equal(replay.call_rate, 0.75);
  assert.equal(replay.no_call_mornings, 1);
  assert.equal(replay.incomplete_mornings, 1);
  assert.equal(replay.complete_mornings, 3);
  assert.deepEqual(replay.missing_by_input, { ice: 1 });
  assert.equal(replay.no_call_market_mornings, 1);
  assert.equal(replay.scored_market_mornings, 2);
  assert.equal(replay.scored_outside_paired, 0);
});

test("a missing shared date makes the comparison not comparable", () => {
  const runV1 = bt001Run([
    bt001Row("2026-01-05", "hit"),
    bt001Row("2026-01-06", "hit"),
    bt001Row("2026-01-07", "hit"),
    bt001Row("2026-01-08", "hit")
  ]);
  const run25f = bt002Run([
    bt002Row("2026-01-05", "BULLISH", "hit"),
    bt002Row("2026-01-06", "BULLISH", "hit"),
    bt002Row("2026-01-08", "BULLISH", "hit")
  ], { sessions: 4 });

  const artefact = comparison.buildComparison({ runV1, run25f });
  assert.equal(artefact.comparable, false);
  assert.equal(artefact.status, "not_comparable");
  assert.equal(artefact.checks.find((check) => check.id === "dates").ok, false);
  assert.match(artefact.headline, /Not comparable yet/);
});

test("different frozen flat bands make the comparison not comparable", () => {
  const runV1 = bt001Run([bt001Row("2026-01-05", "hit")], { EURUSD: { flat_band_pct: 0.1 } });
  const run25f = bt002Run([bt002Row("2026-01-05", "BULLISH", "hit")], {
    markets: [{ key: "EURUSD", flat_band: { flat_band_pct: 0.2 } }]
  });

  const artefact = comparison.buildComparison({ runV1, run25f });
  assert.equal(artefact.comparable, false);
  assert.equal(artefact.checks.find((check) => check.id === "flat_band").ok, false);
  assert.equal(artefact.settings.same_bands, false);
});

test("a market without a BT002 outcome tape is excluded, not scored", () => {
  const runV1 = bt001Run([
    bt001Row("2026-01-05", "hit"),
    { date: "2026-01-06", results: { current: { EURUSD: "hit", XAGUSD: "hit" } } }
  ]);
  const run25f = bt002Run([
    bt002Row("2026-01-05", "BULLISH", "hit")
  ], {
    markets: [{ key: "EURUSD", flat_band: { flat_band_pct: 0.1 } }],
    absent: [{ key: "XAGUSD" }],
    sessions: 2
  });

  const artefact = comparison.buildComparison({ runV1, run25f });
  assert.deepEqual(artefact.markets.scoring, ["EURUSD"]);
  assert.deepEqual(artefact.markets.bt002_absent, ["XAGUSD"]);
  assert.equal(artefact.markets.excluded.find((item) => item.market === "XAGUSD").reason, "No BT002 outcome tape for this market");
});

test("H1 is reported beside the comparison and never inside its denominator", () => {
  const runV1 = bt001Run([bt001Row("2026-01-05", "hit")]);
  const run25f = bt002Run([bt002Row("2026-01-05", "BULLISH", "hit")]);
  const base = comparison.buildComparison({ runV1, run25f });
  const withH1 = comparison.buildComparison({ runV1, run25f, inputStatus: h1Status() });
  assert.equal(base.paired.denominator, 1);
  assert.equal(withH1.paired.denominator, 1);
  assert.equal(withH1.h1.totals.ready, 0);
  assert.match(withH1.h1.boundary, /not a third arm/);
});

test("the exact McNemar tail and normal quantile are reproducible", () => {
  assert.equal(comparison.mcnemarExactP(0, 0), 1);
  assert.equal(comparison.mcnemarExactP(5, 5), 1);
  assert.ok(Math.abs(comparison.normalQuantile(0.975) - 1.959964) < 0.000001);
  assert.equal(comparison.weekdayCount("2026-01-05", "2026-01-09"), 5);
  assert.equal(comparison.weekdayCount("2026-01-10", "2026-01-11"), 0);
});

test("the second arm is named as the research replay and BT002 stays pending", () => {
  const artefact = committed();
  assert.equal(artefact.bt002_status, "pending");
  assert.equal(artefact.experiment.id, "usd-25-factor-research");
  assert.equal(artefact.experiment.label, "USD 25-factor research replay");
  assert.equal(artefact.experiment.model, "USD-L1-25F-H1-v0.1.0");
  assert.equal(artefact.experiment.arm, "directional");
  assert.equal(artefact.experiment.executable, "backtester/scripts/run_usd_25f_h1_521.js");
  assert.equal(artefact.experiment.run, "data/usd-layer1-backtester/usd-25f-h1-521-run-v1.json");
  assert.equal(artefact.experiment.bt002_status, "pending");
  assert.match(artefact.experiment.note, /BT002 is still pending/);
  assert.equal(artefact.runs.BT002.experiment, "USD 25-factor research replay");
  assert.equal(artefact.runs.BT002.bt002_status, "pending");
  assert.doesNotMatch(artefact.labels.comparison_title, /BT002 ·/);
});

test("the 486 shared sessions are stated as a date-range overlap, not a pinned list", () => {
  const artefact = committed();
  assert.equal(artefact.overlap.basis, "date_range_overlap");
  assert.match(artefact.overlap.basis_note, /overlap of BT001's saved window \(2024-01-02 to 2026-10-12\)/);
  assert.match(artefact.overlap.basis_note, /research replay's saved window \(2024-12-02 to 2026-11-30\)/);
  assert.match(artefact.overlap.basis_note, /not a separately pinned list of swapped dates/);
  assert.equal(artefact.overlap.bt001_before_overlap, 239);
  assert.equal(artefact.overlap.bt002_after_overlap, 35);
  assert.equal(artefact.overlap.bt001_missing_from_bt002, 0);
  assert.equal(artefact.overlap.bt002_missing_from_bt001, 0);
});

test("each model's own coverage is reported beside the paired denominator", () => {
  const artefact = committed();
  const coverage = artefact.coverage;
  assert.equal(coverage.shared_sessions, 486);
  assert.deepEqual(coverage.scoring_markets, ["EURUSD", "NAS100", "XAUUSD"]);
  assert.equal(coverage.scoring_market_mornings, 1458);
  assert.equal(coverage.paired_market_mornings, 455);
  assert.equal(coverage.excluded_market_mornings, 1003);
  assert.equal(coverage.excluded_markets.length, 4);

  const bt001 = coverage.models.bt001;
  assert.equal(bt001.label, "BT001 · Original USD baseline");
  assert.equal(bt001.called_mornings, 479);
  assert.equal(bt001.call_rate, 0.9856);
  assert.equal(bt001.no_call_mornings, 7);
  assert.equal(bt001.incomplete_mornings, 44);
  assert.equal(bt001.complete_mornings, 442);
  assert.equal(bt001.no_call_market_mornings, 21);
  assert.equal(bt001.called_market_mornings, 1437);
  assert.equal(bt001.scored_market_mornings, 915);
  assert.equal(bt001.scored_outside_paired, 460);
  assert.equal(bt001.excluded_market_mornings, 1003);

  const replay = coverage.models.bt002;
  assert.equal(replay.label, "BT002 pending · USD 25-factor research replay");
  assert.equal(replay.experiment, "USD 25-factor research replay");
  assert.equal(replay.called_mornings, 229);
  assert.equal(replay.call_rate, 0.4712);
  assert.equal(replay.no_call_mornings, 257);
  assert.equal(replay.incomplete_mornings, 31);
  assert.equal(replay.complete_mornings, 455);
  assert.deepEqual(replay.missing_by_input, { ice: 31, gold: 7 });
  assert.equal(replay.no_call_market_mornings, 771);
  assert.equal(replay.called_market_mornings, 687);
  assert.equal(replay.scored_market_mornings, 460);
  assert.equal(replay.scored_outside_paired, 5);
  assert.equal(replay.excluded_market_mornings, 1003);
});
