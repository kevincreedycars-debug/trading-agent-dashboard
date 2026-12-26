"use strict";

/**
 * Outcome scoring for the intended 25-factor offline run, on the benchmarks the project already froze.
 *
 * The adapter that produces the run scores nothing. This module reads the run's per-session answers and puts
 * them against two declared outcome series, under the frozen scoring contract:
 *
 *   - EUR/USD from the sealed one-hour tape (`eurusd_h1_tape`), a 05:00-London-to-next-05:00 move read from bars
 *     that had completed at each endpoint (`inputs.priceAtCompletedBar`, never the leaky `priceAtHour`), with the
 *     project's frozen flat band of 0.100 % (`run-v1.json#run.flat_bands.EURUSD`);
 *   - the broker DXY.cash from the sealed `ice` bundle, whose every record is already the 05:00-to-05:00 simple
 *     return between two of its own boundary operands, with the frozen 0.086 % band
 *     (`run-v1.json#results.dxy_broker_cfd.flat_band_pct`).
 *
 * What the scoring contract fixes and this module obeys: a blocked morning never enters a denominator; an
 * abstention is not a hit and not a miss; a move inside the flat band is excluded from the denominator and counted
 * separately; every accuracy figure is printed with its own denominator and a Wilson 95 % lower bound; no figure is
 * blended across markets; and the declared development / validation / holdout split is printed with every count.
 *
 * Research only. Nothing here approves a rule, claims an edge, sizes a position or places a trade.
 */

const fs = require("node:fs");
const path = require("node:path");

const controller = require("../../backtester/lib/usd_layer1_backtester/backtest_controller");
const inputs = require("../../backtester/lib/usd_layer1_backtester/inputs");

const VERSION = "usd-l1-intended-25f-scoring-v1";
const RUN_V1 = "data/usd-layer1-backtester/run-v1.json";

function round(value, decimals) {
  if (!Number.isFinite(value)) return null;
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/** The sealed one-hour tape as `priceAtCompletedBar` reads it: closes keyed by the bar's opening instant. */
function seriesFromTape(entry) {
  const closes = new Map();
  for (const record of (entry && entry.records) || []) {
    const openMs = Date.parse(record && record.open_utc);
    const close = Number(record && record.close);
    if (!Number.isFinite(openMs) || !Number.isFinite(close)) continue;
    closes.set(new Date(Math.floor(openMs / 3600000) * 3600000).toISOString(), close);
  }
  const stamps = [...closes.keys()].sort();
  return { closes, first: stamps[0] || null, last: stamps[stamps.length - 1] || null, bars: stamps.length };
}

/**
 * The broker DXY.cash moves the sealed `ice` bundle carries, keyed by the session each move starts from.
 *
 * A record's value is the simple return from the previous boundary operand to the record's own boundary operand.
 * The move is keyed by the date of that previous operand, so it is read as the session that operand opened.
 */
function dxyMovesFromBundle(entry) {
  const moves = new Map();
  for (const record of (entry && entry.records) || []) {
    const operands = Array.isArray(record.operands) ? record.operands : [];
    if (operands.length < 2) continue;
    const previous = operands[operands.length - 2];
    const current = operands[operands.length - 1];
    const fromDay = typeof previous.observed_at_utc === "string" ? previous.observed_at_utc.slice(0, 10) : null;
    const toDay = typeof current.observed_at_utc === "string" ? current.observed_at_utc.slice(0, 10) : null;
    const value = Number(record.value);
    if (!fromDay || !toDay || !Number.isFinite(value)) continue;
    moves.set(fromDay, { to: toDay, move_pct: value, from: Number(previous.value), to_price: Number(current.value) });
  }
  return moves;
}

/** UP / DOWN / FLAT against a frozen band, the classification the contract spends. */
function classify(movePct, flatBandPct) {
  if (!Number.isFinite(movePct) || !Number.isFinite(flatBandPct)) return null;
  if (Math.abs(movePct) <= flatBandPct) return "FLAT";
  return movePct > 0 ? "UP" : "DOWN";
}

/** Did the market do what the USD call predicted? */
function resultOf(callDirection, marketDirection, usdBullishPredicts) {
  if (!callDirection || callDirection === "NO_CALL" || !marketDirection) return "unscored";
  if (marketDirection === "FLAT") return "flat";
  const predicted = callDirection === "BULLISH"
    ? usdBullishPredicts
    : usdBullishPredicts === "DOWN" ? "UP" : "DOWN";
  return marketDirection === predicted ? "hit" : "miss";
}

function emptyTally() {
  return { hit: 0, miss: 0, flat: 0, no_outcome: 0, scored: 0, accuracy: null, wilson_lower_95: null };
}

function addTo(tally, result) {
  if (result === "hit") {
    tally.hit += 1;
    tally.scored += 1;
  } else if (result === "miss") {
    tally.miss += 1;
    tally.scored += 1;
  } else if (result === "flat") {
    tally.flat += 1;
  } else {
    tally.no_outcome += 1;
  }
  tally.accuracy = tally.scored ? round(tally.hit / tally.scored, 4) : null;
  tally.wilson_lower_95 = tally.scored ? controller.wilsonLowerBound(tally.hit, tally.scored) : null;
}

/** Which declared split a date falls in, read from `run-v1` and never re-cut here. */
function splitOf(date, splits) {
  for (const [name, range] of Object.entries(splits || {})) {
    if (date >= range.start && date <= range.end) return name;
  }
  return "outside_the_declared_split";
}

/**
 * Score one run over the two declared benchmarks.
 *
 * @param {object} options
 * @param {object[]} options.perSession the run's per-session records (`date`, `outcome`, `direction`, `band`)
 * @param {object} options.loaded the sealed dataset read the run was made from
 * @param {string} [options.root] dashboard repository root
 * @returns {object} the scoring block: benchmarks, per-session outcomes, by-band and by-split tallies
 */
function scoreRun({ perSession = [], loaded, root }) {
  const runV1 = JSON.parse(fs.readFileSync(path.join(root, RUN_V1), "utf8"));
  const flatBands = runV1.run.flat_bands;
  const dxyBand = runV1.results.dxy_broker_cfd.flat_band_pct;
  const splits = runV1.run.splits;
  const eurBand = flatBands.EURUSD.flat_band_pct;

  const eurSeries = seriesFromTape(loaded && loaded.byInput ? loaded.byInput.eurusd_h1_tape : null);
  const dxyMoves = dxyMovesFromBundle(loaded && loaded.byInput ? loaded.byInput.ice : null);
  const dates = perSession.map((row) => row.date);

  const benchmarks = [
    {
      key: "EURUSD",
      label: "EUR/USD",
      instrument: "OANDA EUR/USD one-hour tape (sealed eurusd_h1_tape)",
      usd_bullish_predicts: "DOWN",
      flat_band_pct: eurBand,
      flat_band_source:
        "run-v1.json#run.flat_bands.EURUSD.flat_band_pct (20th percentile of the development-window absolute move, frozen before scoring)",
      read:
        "the closed bar at the 05:00 London cut-off and the closed bar at the next local date's 05:00 (inputs.priceAtCompletedBar: no bar that had not completed is read)",
      bars: eurSeries.bars
    },
    {
      key: "DXY",
      label: "DXY.cash (FTMO spot CFD)",
      instrument: "FTMO DXY.cash one-hour tape (sealed ice bundle)",
      usd_bullish_predicts: "UP",
      flat_band_pct: dxyBand,
      flat_band_source: "run-v1.json#results.dxy_broker_cfd.flat_band_pct (the lane's own frozen band)",
      read:
        "the sealed record's own 05:00-to-05:00 simple return between its two boundary operands, keyed to the session the opening operand belongs to",
      bars: ((loaded && loaded.byInput && loaded.byInput.ice && loaded.byInput.ice.records) || []).length
    }
  ];

  const perSessionOut = [];
  const tallies = {};
  const byBand = {};
  const bySplit = {};
  for (const benchmark of benchmarks) {
    tallies[benchmark.key] = { ...emptyTally(), calls: 0, blocked_with_a_call: 0, abstained_with_a_call: 0 };
    byBand[benchmark.key] = {};
    bySplit[benchmark.key] = {};
  }

  for (let index = 0; index < perSession.length; index += 1) {
    const row = perSession[index];
    const endpoints = inputs.sessionEndpoints(row.date);
    const open = inputs.priceAtCompletedBar(eurSeries, endpoints.cutoff_at_utc);
    const close = inputs.priceAtCompletedBar(eurSeries, endpoints.endpoint_at_utc);
    const eurMove = open.price !== null && close.price !== null && open.price > 0
      ? round((close.price / open.price - 1) * 100, 4)
      : null;
    const nextDate = index + 1 < dates.length ? dates[index + 1] : null;
    const dxy = dxyMoves.get(row.date) || null;
    const dxyMove = dxy && nextDate && dxy.to === nextDate ? dxy.move_pct : null;

    const marketDirections = {
      EURUSD: classify(eurMove, eurBand),
      DXY: classify(dxyMove, dxyBand)
    };
    const results = {};
    for (const benchmark of benchmarks) {
      const direction = marketDirections[benchmark.key];
      results[benchmark.key] = {
        move_pct: benchmark.key === "EURUSD" ? eurMove : dxyMove,
        market_direction: direction,
        result: resultOf(row.direction, direction, benchmark.usd_bullish_predicts)
      };
    }

    const called = row.direction && row.direction !== "NO_CALL";
    for (const benchmark of benchmarks) {
      const tally = tallies[benchmark.key];
      if (row.outcome === "blocked") {
        // A blocked morning never enters a denominator; its band, when one was computed, is counted apart.
        if (called) tally.blocked_with_a_call += 1;
        continue;
      }
      if (!called) continue;
      tally.calls += 1;
      if (row.outcome === "abstained") tally.abstained_with_a_call += 1;
      addTo(tally, results[benchmark.key].result);
      const bandKey = row.band === null || row.band === undefined ? "no_band" : String(row.band);
      byBand[benchmark.key][bandKey] = byBand[benchmark.key][bandKey] || { ...emptyTally(), calls: 0 };
      byBand[benchmark.key][bandKey].calls += 1;
      addTo(byBand[benchmark.key][bandKey], results[benchmark.key].result);
      const split = splitOf(row.date, splits);
      bySplit[benchmark.key][split] = bySplit[benchmark.key][split] || { ...emptyTally(), calls: 0 };
      bySplit[benchmark.key][split].calls += 1;
      addTo(bySplit[benchmark.key][split], results[benchmark.key].result);
    }

    perSessionOut.push({
      date: row.date,
      outcome: row.outcome,
      direction: row.direction,
      band: row.band,
      EURUSD: { move_pct: eurMove, market_direction: marketDirections.EURUSD, result: results.EURUSD.result },
      DXY: { move_pct: dxyMove, market_direction: marketDirections.DXY, result: results.DXY.result }
    });
  }

  const withAccuracy = (tally) => ({
    ...tally,
    accuracy_pct: tally.accuracy === null ? null : round(tally.accuracy * 100, 2),
    wilson_lower_95_pct: tally.wilson_lower_95 === null ? null : round(tally.wilson_lower_95 * 100, 2),
    denominator:
      "mornings with a directional call, a readable outcome and a move outside the frozen flat band; a blocked morning never enters it"
  });

  return {
    version: VERSION,
    scored_on: "the sealed dataset the run was made from; no outcome series is fetched or fitted here",
    contract: {
      source: "lib/layer1_backtesting/scoring_contract.js (FROZEN_BEFORE_SCORING) and run-v1.json#run.splits, flat_bands",
      splits: Object.fromEntries(Object.entries(splits || {}).map(([name, range]) => [name, { start: range.start, end: range.end }])),
      flat_treatment: "a move inside the frozen band is excluded from the denominator and counted separately",
      abstention: "an abstention is neither a hit nor a miss; a called abstention still scores, because the direction was issued",
      blocked: "a blocked morning never enters a denominator, even when a band was computed",
      uncertainty: "every accuracy is printed with its denominator and a Wilson 95% lower bound"
    },
    benchmarks: benchmarks.map((benchmark) => {
      const tally = tallies[benchmark.key];
      const sortKeys = (object) => Object.fromEntries(Object.entries(object).sort((a, b) => a[0].localeCompare(b[0])));
      return {
        ...benchmark,
        ...withAccuracy(tally),
        calls: tally.calls,
        by_band: sortKeys(byBand[benchmark.key]),
        by_split: sortKeys(bySplit[benchmark.key])
      };
    }),
    per_session: perSessionOut,
    note:
      "research arithmetic on a declared benchmark: no figure here is an approval, a validated edge or a licensed series. The EUR/USD tape and the DXY.cash bundle are the two outcome series the seal already holds; the other declared markets (XAU/USD, BTC/USD, NAS100) have no sealed outcome tape and are not scored"
  };
}

module.exports = { VERSION, RUN_V1, seriesFromTape, dxyMovesFromBundle, classify, resultOf, splitOf, scoreRun };
