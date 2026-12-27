#!/usr/bin/env node
"use strict";

/**
 * The four conditions agreed for the USD 25-factor backtest, read off the version 12 record and the committed
 * evidence. Nothing is fetched, simulated or invented here:
 *
 *   1. the USD direction against the FTMO DXY.cash broker quote (scored, sealed ice bundle);
 *   2. the USD direction across EUR/USD, XAU/USD, NAS100 and BTC/USD - three scored on the sealed tapes and
 *      bundles, BTC/USD declared unscored with the coverage it is missing;
 *   3. the full L2L 5R mechanics test - blocked, with the exact tapes, ladders and setups it needs named;
 *   4. the half L2L 3R mechanics test - blocked on the same evidence, because a midpoint grid needs an original
 *      grid first.
 *
 *   node scripts/build_usd_25f_v12_four_condition_report.js           write the report
 *   node scripts/build_usd_25f_v12_four_condition_report.js --check   fail if the report differs from a fresh build
 *
 * Research only. The report approves no rule, claims no edge, sizes no position and places no trade.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const ROOT = path.join(__dirname, "..");
const REPORT_PATH = "data/usd-layer1-inputs/usd-25f-v12-four-condition-report-v1.json";
const EXECUTABLE_PATH = "data/usd-layer1-inputs/usd-25f-intended-executable-v12.json";
const SEAL_RECORD_PATH = "data/usd-layer1-inputs/usd-25f-dataset-v12-seal-record-v1.json";
const RUN_V1_PATH = "data/usd-layer1-backtester/run-v1.json";
const LEVEL_INDEX_PATH = "data/usd-layer1-backtester/level-snapshots/index.json";
const M5_PATH = "data/usd-layer1-backtester/m5-archive-status.json";
const MATRIX_PATH = "backtester/config/usd_layer1_market_matrix.json";
const BUILT_ON = "2026-12-27";

function readText(relative) {
  return fs.readFileSync(path.join(ROOT, relative), "utf8").replace(/^\uFEFF/, "");
}
function readJson(relative) {
  return JSON.parse(readText(relative));
}
function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

/** One benchmark's scored figures, in the record's own words, without copying the per-session tape. */
function benchmarkSummary(benchmark) {
  const completeness = benchmark.by_data_completeness || null;
  const bucket = (name) => {
    if (!completeness || !completeness[name]) return null;
    const tally = completeness[name];
    return {
      calls: tally.calls,
      hit: tally.hit,
      miss: tally.miss,
      flat: tally.flat,
      no_outcome: tally.no_outcome,
      scored: tally.scored,
      accuracy_pct: tally.accuracy_pct,
      wilson_lower_95_pct: tally.wilson_lower_95_pct
    };
  };
  return {
    key: benchmark.key,
    label: benchmark.label,
    instrument: benchmark.instrument,
    is_official_benchmark: benchmark.is_official_benchmark === undefined ? null : benchmark.is_official_benchmark,
    usd_bullish_predicts: benchmark.usd_bullish_predicts,
    flat_band_pct: benchmark.flat_band_pct,
    flat_band_source: benchmark.flat_band_source,
    read: benchmark.read,
    note: benchmark.note || null,
    calls: benchmark.calls,
    hit: benchmark.hit,
    miss: benchmark.miss,
    flat: benchmark.flat,
    no_outcome: benchmark.no_outcome,
    scored: benchmark.scored,
    accuracy_pct: benchmark.accuracy_pct,
    wilson_lower_95_pct: benchmark.wilson_lower_95_pct,
    by_band: benchmark.by_band,
    by_split: benchmark.by_split,
    by_data_completeness: completeness
      ? {
          definition: completeness.definition,
          all_twelve_signals: bucket("all_twelve_signals"),
          short_of_twelve: bucket("short_of_twelve")
        }
      : null
  };
}


/**
 * The gate counts the run reports, reconciled session by session.
 *
 * The record prints `failed_checks` per check over the whole run (E2 on 316 sessions, E3 on 6) while
 * `outcomes.blocked` counts sessions (318). They are the same sessions: E2 and E3 both block, and the four
 * sessions whose gate is undefined fail both, so the union is 316 + 6 − 4 = 318. E5 and E6 are the abstention
 * checks: they fail on every morning that did not leave the deadband or meet the trade test, blocked mornings
 * included, so they are never a blocking count.
 */
function gateReconciliation(executable) {
  const perSession = executable.per_session || [];
  const combos = {};
  for (const row of perSession) {
    const key = `${row.outcome}|${(row.failed_checks || []).join("+")}`;
    combos[key] = (combos[key] || 0) + 1;
  }
  const failed = (id) => perSession.filter((row) => (row.failed_checks || []).includes(id)).length;
  const e2 = failed("E2");
  const e3 = failed("E3");
  const both = perSession.filter(
    (row) => (row.failed_checks || []).includes("E2") && (row.failed_checks || []).includes("E3")
  ).length;
  const gateOf = (state) => perSession.filter((row) => (row.gate || null) === state).length;
  const blocked = perSession.filter((row) => row.outcome === "blocked");
  return {
    sessions: perSession.length,
    outcomes: { ...executable.run.outcomes },
    failed_checks: { ...executable.run.failed_checks },
    E2: {
      sessions_blocked: e2,
      gate_closed: gateOf("closed"),
      gate_undefined: gateOf(null),
      rule: "E2 blocks a morning whose RG-4 volatility gate is closed or undefined at the 05:00 London cutoff; the gate is read off the sealed EUR/USD one-hour tape",
      check: e2 === gateOf("closed") + gateOf(null)
    },
    E3: {
      sessions_blocked: e3,
      also_blocked_at_E2: both,
      E3_only: e3 - both,
      rule: "E3 blocks a morning whose vote belongs to a direction row that may not vote on it (a missing or stale input); its own provenance list is in the record"
    },
    blocked_union: {
      formula: "E2 + E3 - sessions failing both = blocked mornings",
      arithmetic: `${e2} + ${e3} - ${both} = ${e2 + e3 - both}`,
      blocked_outcome: blocked.length,
      holds: e2 + e3 - both === blocked.length && blocked.length === executable.run.outcomes.blocked
    },
    gate_states: { open: gateOf("open"), closed: gateOf("closed"), undefined: gateOf(null) },
    blocked_with_a_band: blocked.filter((row) => row.band !== null && row.band !== undefined).length,
    E5_and_E6: {
      E5: executable.run.failed_checks.E5,
      E6: executable.run.failed_checks.E6,
      note: "E5 (the family vote leaves the deadband and nets away from zero) and E6 (the provisional trade rule) abstain rather than block, and the run records them on blocked mornings too, so they are never added to a blocked count"
    },
    by_outcome_and_failed_check: Object.fromEntries(Object.entries(combos).sort((a, b) => a[0].localeCompare(b[0])))
  };
}

/**
 * What the two L2L mechanics tests need and what the evidence holds, market by market.

/**
 * What the two L2L mechanics tests need and what the evidence holds, market by market.
 *
 * The frozen rules (`lib/layer1_backtesting/l2l_simulation.js`) walk a declared level ladder over a declared
 * tape and size the account from the filled paths. They refuse to invent a ladder, and `trade_path_run.js`
 * records `setups_declared: 0` and walks nothing rather than choosing a level. So the audit below names, for
 * each of the four markets, the tape the seal holds, the tape the test needs, the ladder that can price a
 * session and whether any setup was ever declared - and it simulates nothing where one of them is absent.
 */
function l2lAvailability({ sealRecord, levelIndex, m5, matrix, executable }) {
  const packages = Object.fromEntries((sealRecord.dataset.packages || []).map((row) => [row.input, row]));
  const snapshot = (levelIndex.snapshots || [])[0] || null;
  const firstPriceable = snapshot ? snapshot.first_session_this_can_price : null;
  const dates = (executable.per_session || []).map((row) => row.date);
  const priceable = firstPriceable ? dates.filter((date) => date >= firstPriceable) : [];
  const calledPriceable = (executable.per_session || []).filter(
    (row) => firstPriceable && row.date >= firstPriceable && row.direction && row.direction !== "NO_CALL"
  );
  const marketOf = (key) => (matrix.markets || []).find((row) => row.key === key) || {};
  const m5Instrument = (key) => (m5.instruments || []).find((row) => row.key === key) || null;
  const pkg = (input) => {
    const row = packages[input];
    if (!row) return null;
    return { input, records: row.records, sessions_in_window: row.sessions_in_window, bytes: row.bytes, sha256: row.sha256 };
  };

  const rows = [
    {
      key: "EURUSD",
      label: "EUR/USD",
      outcome_tape: pkg("eurusd_h1_tape"),
      one_hour_tape_with_ohlc: {
        sealed_input: "eurusd_h1_tape",
        bars: packages.eurusd_h1_tape ? packages.eurusd_h1_tape.records : 0,
        note: "the sealed tape is one-hour open/high/low/close, so a path could be walked on it"
      },
      five_minute_tape: { sealed_inputs: [], sessions_in_window: 0, bars: 0 }
    },
    {
      key: "XAUUSD",
      label: "XAU/USD",
      outcome_tape: pkg("gold"),
      one_hour_tape_with_ohlc: {
        sealed_input: null,
        bars: 0,
        note: "the sealed gold bundle holds 05:00 London boundary prices on its operands, not bars: no high or low exists to walk a stop or a target through"
      },
      five_minute_tape: { sealed_inputs: [], sessions_in_window: 0, bars: 0 }
    },
    {
      key: "NAS100",
      label: "NAS100 (OANDA NAS100_USD broker CFD quote)",
      outcome_tape: pkg("nasdaq100_cfd"),
      one_hour_tape_with_ohlc: {
        sealed_input: null,
        bars: 0,
        note: "the sealed nasdaq100_cfd bundle holds 05:00 London boundary prices on its operands, not bars; the OANDA NAS100_USD one-hour tape is staged in the gatherer checkout and is not a sealed package"
      },
      five_minute_tape: { sealed_inputs: [], sessions_in_window: 0, bars: 0 }
    },
    {
      key: "BTCUSD",
      label: "BTC/USD",
      outcome_tape: null,
      one_hour_tape_with_ohlc: { sealed_input: null, bars: 0, note: "no BTC/USD series of any timeframe is a sealed package" },
      five_minute_tape: { sealed_inputs: [], sessions_in_window: 0, bars: 0 }
    }
  ];

  const markets = rows.map((row) => {
    const definition = marketOf(row.key);
    const archived = m5Instrument(row.key);
    return {
      ...row,
      matrix_ladder_symbol: definition.ladder_symbol === undefined ? null : definition.ladder_symbol,
      matrix_ladder_note: definition.ladder_note || null,
      pre_session_ladder: {
        snapshots_that_can_price_a_session: snapshot ? 1 : 0,
        snapshot_file: snapshot ? snapshot.file : null,
        snapshot_generated_at_utc: snapshot ? snapshot.generated_at_utc : null,
        levels_in_that_snapshot:
          snapshot && snapshot.levels_per_instrument && definition.ladder_symbol
            ? snapshot.levels_per_instrument[definition.ladder_symbol] || null
            : null,
        first_session_this_can_price: firstPriceable,
        sessions_in_window_it_can_price: priceable.length,
        called_sessions_in_window_it_can_price: calledPriceable.length
      },
      setups_declared: 0,
      paths_walked: 0,
      trades: 0,
      win_rate: null,
      r_gross_total: null,
      r_net_total: null,
      max_drawdown_pct: null,
      equity_curve: [],
      status: "blocked",
      archived_five_minute_replay: archived
        ? {
            instrument: archived.feed_symbol,
            bars: archived.m5_bars,
            first_bar_utc: archived.first_bar_utc,
            last_bar_utc: archived.last_bar_utc,
            has_bid_ask: archived.has_bid_ask,
            ladder_levels: archived.ladder ? archived.ladder.levels : null,
            ladder_marked_at_utc: archived.ladder ? archived.ladder.marked_at : null,
            pre_session_for_the_saved_sessions: archived.ladder ? archived.ladder.pre_session_for_the_saved_sessions : null,
            blocker: archived.blocker
          }
        : null
    };
  });

  return {
    verdict: "blocked_no_simulation_run",
    why:
      "the two frozen L2L tests need a declared execution tape and a declared level ladder with setups for each market. The seal holds no five-minute tape for any session in the window, only one archived pre-session ladder exists and it can price 41 of the 521 sessions (six of them called), and no setup - which line to arm, and against which line - has ever been declared, so the engine records setups_declared: 0 and walks nothing rather than choosing a level",
    sessions_in_window: dates.length,
    markets,
    ladder_evidence: {
      rule: levelIndex.rule,
      why_this_exists: levelIndex.why_this_exists,
      snapshots: (levelIndex.snapshots || []).map((row) => ({
        file: row.file,
        sha256: row.sha256,
        generated_at_utc: row.generated_at_utc,
        levels_per_instrument: row.levels_per_instrument,
        latest_mark_at_utc: row.latest_mark_at_utc,
        first_session_this_can_price: row.first_session_this_can_price
      }))
    },
    five_minute_archive: {
      schema_version: m5.schema_version,
      generated_at: m5.generated_at,
      status: m5.status,
      coverage: m5.coverage,
      note: m5.note || null,
      missing: m5.missing || []
    },
    blocking_rule:
      "trade_path_run.js: which level to arm, and against which line, is an unresolved research decision; a dataset that carries no setups therefore records setups_declared: 0 and walks nothing instead of choosing a level for you. l2l_reclaim.js: marked lines are data; the backtest never invents, snaps or interpolates one",
    what_would_unblock: [
      "a five-minute tape for each traded market across the sessions to be tested (the repository's archive contract is recorded in data/usd-layer1-backtester/m5-archive-status.json: mid OHLC plus a spread column, no bid/ask)",
      "a pre-session level ladder snapshot for each morning, archived before its 05:00 London cutoff (level-snapshots/index.json already fixes the rule: a snapshot marked after a session can never price it)",
      "a declared setup per ladder line - the entry line, its stop and its direction - as the dataset's own data, because the engine refuses to choose one",
      "for the documented reclaim rule, closed five-minute candles: its legs are established on M5 and an hourly tape cannot resolve held, left and reclaimed"
    ]
  };
}

/** The honest list of what a reader will find missing, in the order the four conditions meet it. */
function missingData({ scoring, l2l, sealRecord }) {
  const window = sealRecord.dataset.window || {};
  const range = { first_session: window.first_session, last_session: window.last_session };
  const rows = (scoring.unavailable || []).map((row) => ({
    condition: 2,
    instrument: row.label,
    timeframe: row.timeframe,
    date_range: row.date_range,
    sessions_required: row.sessions_required,
    sessions_covered: 0,
    missing_coverage: row.missing_coverage
  }));
  for (const market of l2l.markets) {
    rows.push({
      condition: "3 and 4",
      instrument: market.label,
      timeframe: "five-minute bars (the confirmation and execution timeframe of the L2L rules)",
      date_range: range,
      sessions_required: l2l.sessions_in_window,
      sessions_covered: market.five_minute_tape.sessions_in_window,
      missing_coverage:
        `${market.label}: 0 of ${l2l.sessions_in_window} sessions carry a sealed five-minute tape` +
        (market.one_hour_tape_with_ohlc.bars > 0
          ? `; the seal holds ${market.one_hour_tape_with_ohlc.bars} one-hour OHLC bars for ${market.key}, which can resolve a path only at hourly resolution`
          : `; ${market.one_hour_tape_with_ohlc.note}`)
    });
  }
  const ladder = l2l.markets[0] ? l2l.markets[0].pre_session_ladder : null;
  rows.push({
    condition: "3 and 4",
    instrument: "EUR/USD, XAU/USD, NAS100, BTC/USD",
    timeframe: "pre-session level ladder snapshot",
    date_range: range,
    sessions_required: l2l.sessions_in_window,
    sessions_covered: ladder ? ladder.sessions_in_window_it_can_price : 0,
    missing_coverage: ladder
      ? `one archived snapshot (${ladder.snapshot_file}, generated ${ladder.snapshot_generated_at_utc}, ${ladder.levels_in_that_snapshot} levels per instrument) can price only the ${ladder.sessions_in_window_it_can_price} sessions that start on or after ${ladder.first_session_this_can_price} (${ladder.called_sessions_in_window_it_can_price} of them called); no ladder snapshot exists for the earlier sessions`
      : "no ladder snapshot"
  });
  rows.push({
    condition: "3 and 4",
    instrument: "EUR/USD, XAU/USD, NAS100, BTC/USD",
    timeframe: "declared setup per ladder line (entry, stop, direction)",
    date_range: range,
    sessions_required: l2l.sessions_in_window,
    sessions_covered: 0,
    missing_coverage:
      "no setup has ever been archived: which line to arm, and against which line, is an unresolved research decision the engine refuses to make on a dataset's behalf"
  });
  return rows;
}

/** The report: four conditions, the session and gate counts they were read from, and what is missing. */
function buildReport() {
  const executable = readJson(EXECUTABLE_PATH);
  const sealRecord = readJson(SEAL_RECORD_PATH);
  const levelIndex = readJson(LEVEL_INDEX_PATH);
  const m5 = readJson(M5_PATH);
  const matrix = readJson(MATRIX_PATH);
  const scoring = executable.scoring;
  const packages = Object.fromEntries((sealRecord.dataset.packages || []).map((row) => [row.input, row]));
  const benchmark = (key) => (scoring.benchmarks || []).find((row) => row.key === key) || null;
  const gate = gateReconciliation(executable);
  const l2l = l2lAvailability({ sealRecord, levelIndex, m5, matrix, executable });
  const calls = ((executable.remaining || {}).calls) || {};
  const perSession = executable.per_session || [];
  const twelve = perSession.filter((row) => row.usable_signals === 12).length;
  const tape = (input, provenance) => {
    const row = packages[input];
    return row
      ? {
          sealed_input: input,
          records: row.records,
          sessions_in_window: row.sessions_in_window,
          first_record: row.first_record === undefined ? null : row.first_record,
          last_record: row.last_record === undefined ? null : row.last_record,
          sha256: row.sha256,
          provenance
        }
      : null;
  };

  const conditions = [
    {
      id: 1,
      key: "usd_direction_ftmo_dxy_cash",
      title: "USD directional accuracy against the FTMO DXY.cash",
      status: "scored",
      outcome_tape: tape(
        "ice",
        "the FTMO DXY.cash one-hour export the sealed ice bundle carries; not the ICE cash DXY, whose licence stays open"
      ),
      benchmark: benchmark("DXY") ? benchmarkSummary(benchmark("DXY")) : null
    },
    {
      id: 2,
      key: "direction_four_markets",
      title: "Directional accuracy across EUR/USD, XAU/USD, NAS100 and BTC/USD",
      status: "scored_on_three_of_four",
      markets: ["EURUSD", "XAUUSD", "NAS100"]
        .map((key) => (benchmark(key) ? benchmarkSummary(benchmark(key)) : null))
        .filter(Boolean),
      unavailable: scoring.unavailable || [],
      note:
        "one contract for all four: a USD-bullish call predicts a quote-convention market down (EUR/USD, XAU/USD, NAS100) and the USD index up (DXY.cash); no accuracy is blended across markets, and every figure carries its own denominator, frozen flat band and Wilson 95 % lower bound"
    },
    {
      id: 3,
      key: "l2l_full_5r",
      title: "Full L2L 5R mechanics test",
      status: "blocked",
      rule: {
        module: "lib/layer1_backtesting/l2l_simulation.js",
        rule: "full_5r",
        ladder: "original_levels",
        target_r: 5,
        stop_r: 1,
        label: "the original level ladder, entry on a touch of the level, a 1R stop behind the entry and a 5R target"
      },
      trades: 0,
      win_rate: null,
      r_gross_total: null,
      r_net_total: null,
      max_drawdown_pct: null,
      equity_curve: [],
      blocked_on: "no sealed five-minute execution tape and no declared pre-session ladder setups",
      audit: "l2l_availability"
    },
    {
      id: 4,
      key: "l2l_half_3r",
      title: "Half L2L 3R mechanics test",
      status: "blocked",
      rule: {
        module: "lib/layer1_backtesting/l2l_simulation.js",
        rule: "half_3r",
        ladder: "levels_plus_midpoints",
        target_r: 3,
        stop_r: 1,
        label: "the original ladder plus the midpoint of every adjacent pair, the same entry and stop, and a 3R target"
      },
      trades: 0,
      win_rate: null,
      r_gross_total: null,
      r_net_total: null,
      max_drawdown_pct: null,
      equity_curve: [],
      blocked_on: "the same tapes, ladders and setups the full grid needs, plus the midpoint grid they imply",
      audit: "l2l_availability"
    }
  ];


  return {
    schema_version: "usd-l1-usd-25f-four-condition-report-v1",
    built_on: BUILT_ON,
    research_only: true,
    builder: "scripts/build_usd_25f_v12_four_condition_report.js [--check]",
    purpose:
      "the four conditions agreed for the final USD 25-factor backtest, read off the version 12 record and the committed evidence: two directional conditions, scored on the sealed outcome series, and the two L2L mechanics simulations, blocked with the exact coverage they are missing",
    authority:
      "research only: no rule approved, no PA-1 signed, no trade placed, no edge claimed; an abstention is neither a hit nor a miss and a blocked morning never enters a denominator",
    source: {
      executable_record: EXECUTABLE_PATH,
      executable_sha256: sha256(readText(EXECUTABLE_PATH)),
      seal_record: SEAL_RECORD_PATH,
      seal_record_sha256: sha256(readText(SEAL_RECORD_PATH)),
      seal_id: sealRecord.dataset.seal_id,
      dataset_version: sealRecord.dataset.version,
      seal_sha256: sealRecord.dataset.seal_sha256,
      window: executable.run
        ? { first_session: executable.run.first_session, last_session: executable.run.last_session, sessions: executable.run.sessions }
        : null,
      model: executable.model
        ? { id: executable.model.id, version: executable.model.version, rulebook: executable.model.rulebook }
        : null,
      scoring_version: scoring.version,
      scoring_contract: scoring.contract
    },
    sessions: {
      run: executable.run.sessions,
      outcomes: { ...executable.run.outcomes },
      calls: calls.mornings_with_a_call === undefined ? null : calls.mornings_with_a_call,
      bullish: calls.bullish === undefined ? null : calls.bullish,
      bearish: calls.bearish === undefined ? null : calls.bearish,
      trades: executable.run.trade_answers,
      abstentions: {
        total: executable.run.outcomes.abstained,
        deadband_no_call: calls.deadband_abstentions === undefined ? null : calls.deadband_abstentions,
        called_but_abstained: executable.run.outcomes.abstained - (calls.deadband_abstentions || 0)
      },
      bands: { ...executable.run.band_counts },
      blocked_with_a_band: gate.blocked_with_a_band,
      sessions_with_all_twelve_signals: twelve,
      calls_on_all_twelve_signals: perSession.filter(
        (row) => row.outcome !== "blocked" && row.direction && row.direction !== "NO_CALL" && row.usable_signals === 12
      ).length
    },
    gate_reconciliation: gate,
    conditions,
    l2l_availability: l2l,
    missing_data: missingData({ scoring, l2l, sealRecord }),
    not_claimed: [
      "that any figure here is an approval, a validated edge or a licensed series: the outcome scoring is research arithmetic on declared benchmarks",
      "that the DXY.cash or NAS100 series is an official benchmark: both are broker quotes (FTMO spot CFD and OANDA CFD) labelled as such",
      "that the L2L tests were simulated: they are blocked, and no trade, R multiple, drawdown or equity curve has been computed for them",
      "that a tape from another lane (the legacy five-minute archive, another instrument's series, a different timeframe) may stand in for a missing one"
    ]
  };
}


function main(argv) {
  const check = argv.includes("--check");
  const text = JSON.stringify(buildReport(), null, 2) + "\n";
  const target = path.join(ROOT, REPORT_PATH);
  if (check) {
    const current = fs.existsSync(target) ? fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n") : "";
    if (current !== text) {
      process.stderr.write(`drift ${REPORT_PATH}; rerun node scripts/build_usd_25f_v12_four_condition_report.js\n`);
      return 1;
    }
    process.stdout.write(`unchanged ${REPORT_PATH}\n`);
    return 0;
  }
  fs.writeFileSync(target, text, "utf8");
  const report = JSON.parse(text);
  process.stdout.write(
    `wrote ${REPORT_PATH} (conditions ${report.conditions.map((row) => `${row.id}:${row.status}`).join(", ")}, ` +
      `sessions ${report.sessions.run}, sha256 ${sha256(Buffer.from(text, "utf8"))})\n`
  );
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { REPORT_PATH, BUILT_ON, buildReport, gateReconciliation, l2lAvailability, main };
