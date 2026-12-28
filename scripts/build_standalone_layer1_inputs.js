#!/usr/bin/env node
"use strict";

/**
 * The standalone Layer 1 intake: the Data Gatherer's four-asset 521-session package, read on the intake contract
 * `docs/dashboard-design/BACKTEST_RESULTS_STANDALONE_LAYER1_CONTRACT_20261228.md` states and on nothing else.
 *
 * The Gatherer's package (`.local/comparative-4asset-20261229/`, untracked and private) holds the four live Layer 1
 * engines' calls for 521 sealed sessions: `runs-521.json` (per morning, per engine, the 24h direction and conviction
 * the export node returned) and `results-521.json` (the published aggregates: hit rate, Wilson interval, mean signed
 * bp, curve, drawdown, conviction buckets, hard/lean split). It carries no per-morning outcome rows, so this script
 * derives them: for each model and morning the 24h move is the close at session i's 05:00 UTC cutoff to the close at
 * session i + 1's cutoff, read from the same sealed hourly tapes the panel is built from, and the outcome is hit, miss
 * or flat on the model's own side of its own market.
 *
 * Nothing private is copied into this repository. The artefacts carry digests, counts, the per-morning rows (date,
 * direction, conviction, band, approval, move, outcome) and the models' own declarations; the tapes stay where they
 * were sealed. Every figure this script writes is checked against the package's own published aggregate before the
 * file is written, and the script exits non-zero when a single one disagrees.
 *
 *   node scripts/build_standalone_layer1_inputs.js --package <comparative dir> [--dry-run]
 *   node scripts/build_standalone_layer1_inputs.js --package <comparative dir> --check   compare with the committed
 *   STANDALONE_L1_PACKAGE=<dir> may stand in for --package
 *
 * Research only. Nothing here approves a rule, claims an edge, sizes a position or places a trade.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const ROOT = path.join(__dirname, "..");
const RESULTS_PATH = "data/standalone-layer1-inputs/standalone-l1-results-v1.json";
const SAME_DATE_PATH = "data/standalone-layer1-inputs/standalone-l1-vs-usd-l1-v1.json";
const USD_COMPARISON_PATH = "data/usd-layer1-inputs/usd-l1-four-engine-comparison-v1.json";
const BUILT_ON = "2026-12-29";
const HOUR_MS = 3600000;

/** The four models of the assignment, each on its own market, with the tape its 24h move is read from. */
const MODELS = Object.freeze([
  Object.freeze({ id: "eur", asset: "eur", market: "EURUSD", label: "EUR Layer 1", export: "exports/eur_layer1_agent.json", tape: "eurusd" }),
  Object.freeze({ id: "gold", asset: "gold", market: "XAUUSD", label: "Gold Layer 1", export: "exports/gold_layer1_agent.json", tape: "gold" }),
  Object.freeze({ id: "nq", asset: "nq", market: "NAS100", label: "Nasdaq Layer 1", export: "exports/nq_layer1_agent.json", tape: "nasdaq100" }),
  Object.freeze({ id: "btc", asset: "btc", market: "BTCUSD", label: "Bitcoin Layer 1", export: "exports/btc_layer1_agent.json", tape: "btc" })
]);

/** The package's own direction vocabulary: two hard calls, two leans, and the abstention. */
const SIDE_OF = Object.freeze({ BULLISH: "long", BEARISH: "short", BULLISH_LEAN: "long", BEARISH_LEAN: "short" });
const HARD = Object.freeze(["BULLISH", "BEARISH"]);
const SIGN = Object.freeze({ BULLISH: 1, BEARISH: -1, BULLISH_LEAN: 1, BEARISH_LEAN: -1 });
/** The conviction buckets `results-521.json` publishes, with the edges its own evaluate script uses. */
const BUCKETS = Object.freeze([["<55", 0, 55], ["55-70", 55, 70], ["70-85", 70, 85], [">=85", 85, 101]]);

/** The sealed tapes, relative to the Data Gatherer's repository root (the package directory's grandparent). */
const TAPES = Object.freeze({
  eurusd: ".local/usd25f/dataset/h1-v12/eurusd_h1_tape.json",
  gold: ".local/usd25f/dataset/oanda-h1-staging-20261226/tapes/oanda_xau_usd_h1.csv",
  nasdaq100: ".local/usd25f/dataset/oanda-h1-staging-20261226/tapes/oanda_nas100_usd_h1.csv",
  btc: ".local/usd25f/dataset/outcome-execution-20261227/outcome/ftmo_btcusd_h1_mid.csv"
});

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
const sha256 = (buf) => crypto.createHash("sha256").update(buf).digest("hex");
const fileSha = (file) => sha256(fs.readFileSync(file));
const r2 = (value) => (typeof value === "number" && isFinite(value) ? Math.round(value * 100) / 100 : null);
const rel = (base, file) => path.relative(base, file).split(path.sep).join("/");
const nonEmpty = (value) => typeof value === "string" && value.trim().length > 0;

/** The Wilson score 95 % lower bound, the same interval section 09 re-derives on load. */
function wilsonLowerPct(hit, n) {
  if (!(n > 0)) return null;
  const z = 1.959963985;
  const p = hit / n;
  const denom = 1 + (z * z) / n;
  const centre = p + (z * z) / (2 * n);
  const margin = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return r2(Math.max(0, (centre - margin) / denom) * 100);
}

// ---------------------------------------------------------------------------------------------------------- tapes

/** One-hour bars as { openMs, close } ascending, from a sealed CSV tape or the sealed EUR/USD tape bundle. */
function loadTape(file) {
  const raw = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  const bars = [];
  if (/\.csv$/i.test(file)) {
    const lines = raw.split(/\r?\n/);
    const head = lines.shift().split(",");
    const iT = head.indexOf("timestamp");
    const iC = head.indexOf("close");
    if (iT < 0 || iC < 0) throw new Error("tape header not recognised: " + file);
    for (const line of lines) {
      if (!line) continue;
      const cols = line.split(",");
      const openMs = Date.parse(cols[iT]);
      const close = Number(cols[iC]);
      if (Number.isFinite(openMs) && Number.isFinite(close)) bars.push({ openMs, close });
    }
  } else {
    for (const rec of readJson(file).records || []) {
      const openMs = Date.parse(rec.open_utc);
      const close = Number(rec.close);
      if (Number.isFinite(openMs) && Number.isFinite(close)) bars.push({ openMs, close });
    }
  }
  bars.sort((a, b) => a.openMs - b.openMs);
  return bars;
}

/** The close of the one-hour bar ending at or before `cutoffMs`, or null when no bar ends within an hour of it. */
function closeAtCutoff(bars, cutoffMs) {
  let lo = 0;
  let hi = bars.length - 1;
  let hit = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (bars[mid].openMs + HOUR_MS <= cutoffMs) { hit = mid; lo = mid + 1; } else hi = mid - 1;
  }
  if (hit < 0) return null;
  const bar = bars[hit];
  if (cutoffMs - (bar.openMs + HOUR_MS) > HOUR_MS) return null;
  return bar.close;
}

// ---------------------------------------------------------------------------------------------------- derivation

/** The conviction band the package's own buckets put a 0-100 conviction in, or "" when it publishes none. */
function bandOf(conviction) {
  if (typeof conviction !== "number" || !isFinite(conviction)) return "";
  const hit = BUCKETS.filter(([, lo, hi]) => conviction >= lo && conviction < hi)[0];
  return hit ? hit[0] : "";
}

/**
 * One model's mornings: the direction and conviction the export node returned, the move it met, and the outcome.
 *
 * The node's own 24h label is kept verbatim in `direction_raw`. The package counts a lean as a directional call
 * (490 EUR calls = 420 full + 70 lean) and the section's vocabulary has only BULLISH and BEARISH as calls, so
 * `direction` is the side the label points to (BULLISH/BEARISH) and a morning the node did not point anywhere
 * (NO_CLEAR_BIAS) is `NO_CALL`. `trade_approved` is the full call only: the node publishes no separate approval flag
 * and its lean rule is what separates a full call from a lean.
 */
function modelRows(model, sessions, moves) {
  return sessions.map((session, i) => {
    const calls = session.engines[model.asset].calls["24h"];
    const raw = calls[0];
    const conviction = calls[1];
    const move = moves[i];
    const side = SIDE_OF[raw] || null;
    let outcome;
    if (!side) outcome = "no_call";
    else if (move === null) outcome = "no_outcome";
    else if (move === 0) outcome = "flat";
    else outcome = (side === "long") === (move > 0) ? "hit" : "miss";
    return {
      date: session.session_date,
      model: model.id,
      market: model.market,
      direction: side ? (side === "long" ? "BULLISH" : "BEARISH") : "NO_CALL",
      direction_raw: raw,
      conviction: typeof conviction === "number" ? conviction : null,
      band: side ? bandOf(conviction) : "",
      trade_approved: HARD.indexOf(raw) >= 0,
      move_pct: move,
      outcome
    };
  });
}

function emptyTally(rows) {
  return { mornings_in_frame: rows.length, records: rows.length, calls: 0, bullish: 0, bearish: 0, hit: 0, miss: 0,
    flat: 0, no_outcome: 0, no_call: 0, scored: 0, trade_approved: 0 };
}

function finishTally(tally) {
  tally.scored = tally.hit + tally.miss;
  tally.accuracy_pct = tally.scored > 0 ? r2((tally.hit / tally.scored) * 100) : null;
  tally.wilson_lower_95_pct = wilsonLowerPct(tally.hit, tally.scored);
  return tally;
}

/** The module's own recount: the same relations section 09 re-derives from the artefact on load. */
function tallyRows(rows, onlyApproved) {
  const tally = emptyTally(rows);
  for (const row of rows) {
    const call = row.direction === "BULLISH" || row.direction === "BEARISH";
    if (!call) { tally.no_call += 1; continue; }
    if (onlyApproved && row.trade_approved !== true) { tally.no_call += 1; continue; }
    tally.calls += 1;
    if (row.direction === "BULLISH") tally.bullish += 1; else tally.bearish += 1;
    if (row.outcome === "hit") tally.hit += 1;
    else if (row.outcome === "miss") tally.miss += 1;
    else if (row.outcome === "flat") tally.flat += 1;
    else tally.no_outcome += 1;
    if (row.trade_approved === true) tally.trade_approved += 1;
  }
  return finishTally(tally);
}

function tallyBands(rows) {
  return BUCKETS.map(([label]) => {
    const band = { band: label, calls: 0, hit: 0, miss: 0, flat: 0, no_outcome: 0, trade_approved: 0 };
    for (const row of rows) {
      if ((row.direction !== "BULLISH" && row.direction !== "BEARISH") || row.band !== label) continue;
      band.calls += 1;
      if (row.outcome === "hit") band.hit += 1;
      else if (row.outcome === "miss") band.miss += 1;
      else if (row.outcome === "flat") band.flat += 1;
      else band.no_outcome += 1;
      if (row.trade_approved === true) band.trade_approved += 1;
    }
    band.scored = band.hit + band.miss;
    band.accuracy_pct = band.scored > 0 ? r2((band.hit / band.scored) * 100) : null;
    band.wilson_lower_95_pct = wilsonLowerPct(band.hit, band.scored);
    return band;
  });
}

/** The signed curve a run of signed percentage moves walks, and the drawdown it takes from its own peak. */
function signedPath(signedMoves) {
  let cum = 0, peak = 0, mdd = 0;
  for (const value of signedMoves) { cum += value; if (cum > peak) peak = cum; if (peak - cum > mdd) mdd = peak - cum; }
  return { total: r2(cum), mdd: r2(mdd) };
}

/** What the package published for one model's 24h row, re-derived from the rows this script built. */
function verifyModel(model, rows, published) {
  const problems = [];
  const want = (what, derived, expected, tol) => {
    if (derived === expected) return;
    if (tol !== undefined && typeof derived === "number" && typeof expected === "number" && Math.abs(derived - expected) <= tol) return;
    problems.push({ what, derived, published: expected });
  };
  const block = published.assets[model.asset].timeframes["24h"];
  const s = block.summary;
  const tally = tallyRows(rows);
  const isCall = (row) => row.direction === "BULLISH" || row.direction === "BEARISH";
  const called = rows.filter((row) => isCall(row) && row.move_pct !== null);
  const signed = called.map((row) => SIGN[row.direction_raw] * row.move_pct);
  const meanSigned = signed.length ? r2((signed.reduce((a, b) => a + b, 0) / signed.length) * 100) : null;
  const curve = signedPath(signed);
  const evaluated = tally.scored + tally.flat;

  // The package's own denominators: `directional_calls` and each bucket's `n` count the calls with a price leg on
  // the outcome, and its hit rates are rounded to two decimals of a fraction. The artefact's `calls` also counts the
  // directional mornings whose outcome leg has no sealed close (they carry outcome "no_outcome").
  want("calls_evaluated", evaluated, s.directional_calls);
  want("calls_without_a_move", tally.no_outcome, rows.filter((row) => isCall(row) && row.move_pct === null).length);
  want("hits", tally.hit, s.hits);
  want("hit_rate", evaluated > 0 ? tally.hit / evaluated : null, s.hit_rate, 0.005);
  want("mean_signed_return_bp", meanSigned, s.mean_signed_return_bp, 0.011);
  want("sessions_evaluated", rows.filter((row) => row.move_pct !== null).length, s.sessions_evaluated);
  want("no_call_sessions", rows.filter((row) => !isCall(row) && row.move_pct !== null).length, s.no_call_sessions);
  want("curve.total_pct", curve.total, block.curve.total_pct, 0.011);
  want("curve.max_drawdown_pct", curve.mdd, block.curve.max_drawdown_pct, 0.011);
  want("calls_without_a_band", rows.filter((row) => isCall(row) && !row.band).length, 0);

  const hard = rows.filter((row) => HARD.indexOf(row.direction_raw) >= 0 && row.move_pct !== null);
  const lean = rows.filter((row) => /_LEAN$/.test(row.direction_raw) && row.move_pct !== null);
  const hitRate = (list) => (list.length > 0 ? list.filter((row) => row.outcome === "hit").length / list.length : null);
  const hardCurve = signedPath(hard.map((row) => SIGN[row.direction_raw] * row.move_pct));
  want("hard_calls", hard.length, block.hard_calls_only.calls);
  want("hard_hit_rate", hitRate(hard), block.hard_calls_only.hit_rate, 0.005);
  want("hard_total_pct", hardCurve.total, block.hard_calls_only.total_pct, 0.011);
  want("hard_max_drawdown_pct", hardCurve.mdd, block.hard_calls_only.max_drawdown_pct, 0.011);
  want("lean_calls", lean.length, block.lean_calls_only.calls);
  want("lean_hit_rate", hitRate(lean), block.lean_calls_only.hit_rate, 0.005);

  const bands = tallyBands(rows);
  for (const band of bands) {
    const pub = (block.conviction_buckets || []).filter((b) => b.bucket === band.band)[0];
    if (!pub) { problems.push({ what: band.band + "/published", derived: band.calls, published: "absent" }); continue; }
    want(band.band + "/n", band.scored + band.flat, pub.n);
    want(band.band + "/hit_rate", band.scored + band.flat > 0 ? band.hit / (band.scored + band.flat) : null, pub.hit_rate, 0.005);
  }
  return { problems, tally, bands, curve, meanSigned };
}

// The report's own §5 table, per asset: what the four engines said on the 521 mornings. Only a cross-check.
const REPORT_SAID = Object.freeze({
  eur: { BULLISH: 241, BEARISH: 186, LEAN: 72, NO_CLEAR_BIAS: 22 },
  gold: { BULLISH: 75, BEARISH: 80, LEAN: 349, NO_CLEAR_BIAS: 17 },
  nq: { BULLISH: 254, BEARISH: 185, LEAN: 50, NO_CLEAR_BIAS: 32 },
  btc: { BULLISH: 55, BEARISH: 51, LEAN: 381, NO_CLEAR_BIAS: 34 }
});

const BAND_LABELS = Object.freeze({ "<55": "0 to 54", "55-70": "55 to 69", "70-85": "70 to 84", ">=85": "85 to 100" });

/** Checks the direction tally of one model's rows against the report's own §5 table. */
function verifySaid(model, rows) {
  const said = REPORT_SAID[model.id];
  const count = (test) => rows.filter((row) => test(row.direction_raw)).length;
  const derived = { BULLISH: count((d) => d === "BULLISH"), BEARISH: count((d) => d === "BEARISH"),
    LEAN: count((d) => /_LEAN$/.test(d)), NO_CLEAR_BIAS: count((d) => d === "NO_CLEAR_BIAS") };
  return Object.keys(said).filter((key) => said[key] !== derived[key])
    .map((key) => ({ what: model.id + "/" + key, derived: derived[key], published: said[key] }));
}

/** One count object in the shape the module recounts, over the rows given. */
function countObject(rows, onlyApproved) {
  return tallyRows(rows, onlyApproved === true);
}

// ---------------------------------------------------------------------------------------------------- artefacts

function resultsArtefact(ctx) {
  const { sessions, rowsByModel, reports, manifest, manifestSha, packageDir, repoRoot, tapes, exports } = ctx;
  const dates = sessions.map((session) => session.session_date);
  const artefact = {
    schema_version: "standalone-l1-results-v1",
    research_only: true,
    built_on: BUILT_ON,
    models: MODELS.map((model) => ({
      id: model.id,
      asset: model.asset.toUpperCase(),
      market: model.market,
      label: model.label,
      horizon: "24h",
      side_of: { BULLISH: "long", BEARISH: "short", BULLISH_LEAN: "long", BEARISH_LEAN: "short" },
      hard_calls: HARD.slice(),
      lean_calls: ["BULLISH_LEAN", "BEARISH_LEAN"],
      abstention: "NO_CLEAR_BIAS",
      trade_approval: "the model's own full call (BULLISH or BEARISH): the node publishes no separate trade-approval " +
        "flag, and its LEAN rule is the gate between a full call and a lean",
      conviction: {
        scale: "the node's own 0-100 conviction for the 24h call, as runs-521.json carries it in calls['24h'][1]",
        calibrated: false,
        bands: BUCKETS.map(([id]) => ({ id, label: BAND_LABELS[id] }))
      },
      sources: [
        { role: "model", path: exports[model.id].path, sha256: exports[model.id].sha256, bytes: exports[model.id].bytes },
        { role: "calls", path: "runs-521.json", sha256: ctx.sha["runs-521.json"], bytes: ctx.bytes["runs-521.json"] },
        { role: "tape", path: tapes[model.tape].path, sha256: tapes[model.tape].sha256, bytes: tapes[model.tape].bytes }
      ]
    })),
    frames: {
      full: { label: "Every sealed morning", sessions: dates.length, first: dates[0], last: dates[dates.length - 1], dates },
      matched_four: { label: "Identical dates, four models", sessions: dates.length, first: dates[0],
        last: dates[dates.length - 1], dates: dates.slice() }
    },
    outcome_rules: {
      horizon: "24h",
      entry: "the close of the sealed one-hour bar ending at the session's 05:00 UTC cutoff",
      exit: "the close of the sealed one-hour bar ending at the next session's 05:00 UTC cutoff",
      move: "the percentage move of the model's own market between those two closes; one unit notional, gross, no costs",
      flat_bands_pct: { EURUSD: 0, XAUUSD: 0, NAS100: 0, BTCUSD: 0 },
      rule: "hit when the move on the model's own side of its market exceeds the market's flat band; miss when it " +
        "exceeds it against the call; flat otherwise. The package's own evaluate script uses no flat band, so a move " +
        "of exactly zero closes as flat and any non-zero move closes as a hit or a miss.",
      no_outcome: "a call whose morning or next morning has no sealed close on the tape",
      no_call_defined: "a morning the model abstained on (NO_CLEAR_BIAS); no_call counts every abstention, whether or " +
        "not the morning was evaluated, so the package's own no_call_sessions (evaluated abstentions only) is smaller",
      convention: "cutoff 05:00 UTC, endpoint T+24h, prices are sealed hourly tape closes; mirrors evaluate_521.js " +
        "and panel.js of the package"
    },
    directional: {},
    conviction: {},
    per_session: [],
    provenance: {},
    limits: [],
    not_claimed: []
  };
  for (const frame of ["full", "matched_four"]) {
    const keep = artefact.frames[frame].dates;
    const byModel = {};
    for (const model of MODELS) {
      const rows = rowsByModel[model.id].filter((row) => keep.indexOf(row.date) >= 0);
      byModel[model.id] = countObject(rows, false);
    }
    artefact.directional[frame] = { sessions: keep.length, by_model: byModel };
  }
  for (const model of MODELS) {
    const rows = rowsByModel[model.id];
    artefact.conviction[model.id] = {
      scale: "the node's own 0-100 conviction, bucketed as the package's own evaluate script buckets it",
      calibrated: false,
      bands: tallyBands(rows).map((band) => ({ band: band.band, label: BAND_LABELS[band.band], calls: band.calls,
        scored: band.scored, hit: band.hit, miss: band.miss, flat: band.flat, no_outcome: band.no_outcome,
        accuracy_pct: band.accuracy_pct, wilson_lower_95_pct: band.wilson_lower_95_pct }))
    };
  }
  for (const model of MODELS) {
    for (const row of rowsByModel[model.id]) artefact.per_session.push(row);
  }
  return artefact;
}

/** The closure relations the module's `closed()` states, applied to any count object here. */
function closureProblems(counts, at) {
  const bad = [];
  const near = (a, b, tol) => (a === b) || (typeof a === "number" && typeof b === "number" && Math.abs(a - b) <= tol);
  if (counts.calls + counts.no_call !== counts.records) bad.push(at + ": calls + no_call != records");
  if (counts.calls !== counts.hit + counts.miss + counts.flat + counts.no_outcome) bad.push(at + ": calls != hit+miss+flat+no_outcome");
  if (counts.scored !== counts.hit + counts.miss) bad.push(at + ": scored != hit + miss");
  const accuracy = counts.scored > 0 ? r2((counts.hit / counts.scored) * 100) : null;
  if (!near(counts.accuracy_pct, accuracy, 0.02)) bad.push(at + ": accuracy_pct " + counts.accuracy_pct + " != " + accuracy);
  const wilson = wilsonLowerPct(counts.hit, counts.scored);
  if (!near(counts.wilson_lower_95_pct, wilson, 0.02)) bad.push(at + ": wilson " + counts.wilson_lower_95_pct + " != " + wilson);
  return bad;
}

/** The USD-only arm's own count for one market, in the module's count shape, quoted and checked. */
function usdMarketCounts(engine, market) {
  const t = engine.tallies[market];
  const records = engine.sessions_in_frame;
  const counts = { mornings_in_frame: records, records, calls: t.calls, hit: t.hit, miss: t.miss, flat: t.flat,
    no_outcome: t.no_outcome, no_call: records - t.calls, scored: t.scored, accuracy_pct: t.accuracy_pct,
    wilson_lower_95_pct: t.wilson_lower_95_pct, trade_approved: engine.trade_approved };
  return { counts, problems: closureProblems(counts, "usd/" + market) };
}

function sameDateArtefact(ctx, dates) {
  const { usd, usdSha, rowsByModel } = ctx;
  // The USD arm declares its own rules once, in `engines.<id>`; its counts on this frame sit in `frames.window_521`.
  const decl = usd.engines.live_layer1_usd_24h;
  const engine = usd.frames.window_521.engines.live_layer1_usd_24h;
  const usdRows = usd.per_session.live_layer1_usd_24h;
  const problems = [];
  const usdDates = usdRows.map((row) => row.date);
  const usdCalls = usdRows.filter((row) => row.direction === "BULLISH" || row.direction === "BEARISH").length;
  if (!decl || !nonEmpty(decl.direction_rule) || !nonEmpty(decl.trade_gate)) {
    problems.push({ what: "usd_engine_declaration", derived: decl ? Object.keys(decl) : null, published: "engines.live_layer1_usd_24h" });
  }
  if (usdDates.length !== dates.length || usdDates.some((date, i) => date !== dates[i])) {
    problems.push({ what: "usd_window_dates", derived: usdDates.length, published: dates.length });
  }
  if (usdCalls !== engine.directional_calls) {
    problems.push({ what: "usd_directional_calls", derived: usdCalls, published: engine.directional_calls });
  }

  const upperArms = {};
  const lowerArms = {};
  for (const model of MODELS) {
    const rows = rowsByModel[model.id];
    const marketsUpper = {};
    const marketsLower = {};
    marketsUpper[model.market] = countObject(rows, false);
    marketsLower[model.market] = countObject(rows, true);
    problems.push(...closureProblems(marketsUpper[model.market], "upper/" + model.id).map((what) => ({ what })));
    problems.push(...closureProblems(marketsLower[model.market], "lower/" + model.id).map((what) => ({ what })));
    upperArms[model.id] = { label: model.label, kind: "standalone", model: model.id, markets: marketsUpper };
    lowerArms[model.id] = { label: model.label, kind: "standalone", model: model.id, markets: marketsLower };
  }
  const usdMarkets = {};
  for (const market of ["EURUSD", "XAUUSD", "NAS100", "BTCUSD"]) {
    const built = usdMarketCounts(engine, market);
    problems.push(...built.problems.map((what) => ({ what })));
    usdMarkets[market] = built.counts;
  }
  upperArms.usd = { label: decl.label, kind: "usd_only", model: decl.id, markets: usdMarkets };
  lowerArms.usd = { label: decl.label, kind: "usd_only", model: decl.id, markets: JSON.parse(JSON.stringify(usdMarkets)) };

  const artefact = {
    schema_version: "standalone-l1-vs-usd-l1-v1",
    research_only: true,
    built_on: BUILT_ON,
    usd_arm: {
      id: decl.id,
      label: decl.label,
      direction_rule: decl.direction_rule,
      trade_gate: decl.trade_gate,
      conviction: decl.conviction,
      source: { path: USD_COMPARISON_PATH, sha256: usdSha, schema_version: usd.schema_version, built_on: usd.built_on,
        engine_declaration: "engines." + decl.id, frame_tally: "frames.window_521.engines." + decl.id,
        per_session: "per_session." + decl.id }
    },
    frame: { id: "same_date", label: "The 521 sealed mornings both models carry", sessions: dates.length, dates },
    by_gate: {
      direction_matched: {
        sessions: dates.length,
        note: "Every morning the arm carried a direction. For a standalone model that is every BULLISH, BEARISH or *_LEAN " +
          "call its node returned on the 24h horizon: the package counts a lean as a directional call (report \u00a71: " +
          "BULLISH/BULLISH_LEAN = +1, BEARISH/BEARISH_LEAN = -1, NO_CLEAR_BIAS = no call). For the USD arm it is the " +
          "engine's own declared rule, quoted: " + JSON.stringify(decl.direction_rule) + " \u2014 " + usdCalls + " calls on this frame, " +
          "as its artefact publishes them.",
        arms: upperArms
      },
      trade_approved_and_direction_matched: {
        sessions: dates.length,
        note: "The standalone Layer 1 exports publish no trade-approval flag; the gate carried here for them is the " +
          "model's own full call (BULLISH or BEARISH) \u2014 the set the package publishes as hard_calls_only \u2014 so a " +
          "*_LEAN sits in the direction_matched table only and is never counted as approved. The USD arm declares its " +
          "own trade gate, quoted: " + JSON.stringify(decl.trade_gate) + " \u2014 it has no trade-approval gate of its own, so its " +
          "counts under this gate are its own direction counts, exactly as its artefact publishes them.",
        arms: lowerArms
      }
    },
    notes: "Same-date comparison on the 521 sealed mornings 2024-12-02 to 2026-11-30. The standalone arms' counts are " +
      "recounted from this package's per-morning rows; the USD arm's counts are read from " + USD_COMPARISON_PATH + " at " +
      "SHA-256 " + usdSha + " and nothing from that file is recounted or re-derived in the standalone packages. Both " +
      "gates are separate tables with separate denominators and are never added together. Research only: no rule " +
      "approved, no trade placed, no edge claimed.",
    problems
  };
  return artefact;
}

// ---------------------------------------------------------------------------------------------------------- main

function parseArgs(argv) {
  const args = { packageDir: process.env.STANDALONE_L1_PACKAGE || "", dryRun: false, check: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--package") { args.packageDir = argv[i + 1] || ""; i += 1; }
    else if (arg === "--dry-run") args.dryRun = true;
    else if (arg === "--check") args.check = true;
    else throw new Error("unknown argument: " + arg);
  }
  if (!args.packageDir) throw new Error("--package <comparative-4asset dir> is required (or STANDALONE_L1_PACKAGE)");
  return args;
}

function fail(lines) {
  lines.forEach((line) => console.error(line));
  process.exit(1);
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const packageDir = path.resolve(args.packageDir);
  const repoRoot = path.resolve(packageDir, "..", "..");
  const manifestFile = path.join(packageDir, "comparative-4asset-build-outputs-v1.json");
  const manifestBuf = fs.readFileSync(manifestFile);
  const manifest = JSON.parse(manifestBuf.toString("utf8").replace(/^\uFEFF/, ""));
  const manifestSha = sha256(manifestBuf);
  const ctx = { packageDir, repoRoot, manifest, manifestSha, sha: {}, bytes: {}, exports: {}, tapes: {} };
  const problems = [];

  // 1. Every artefact the manifest lists, at its listed bytes and SHA-256.
  Object.keys(manifest.artefacts).forEach((name) => {
    const ref = manifest.artefacts[name];
    const file = path.join(packageDir, name);
    if (!fs.existsSync(file)) { problems.push({ what: "artefact/" + name, derived: "absent", published: ref.sha256 }); return; }
    const buf = fs.readFileSync(file);
    ctx.sha[name] = sha256(buf);
    ctx.bytes[name] = buf.length;
    if (ctx.sha[name] !== ref.sha256) problems.push({ what: "artefact/" + name + "/sha256", derived: ctx.sha[name], published: ref.sha256 });
    if (buf.length !== ref.bytes) problems.push({ what: "artefact/" + name + "/bytes", derived: buf.length, published: ref.bytes });
  });
  ["runs-521.json", "results-521.json"].forEach((name) => {
    if (!ctx.sha[name]) problems.push({ what: "artefact/" + name, derived: "absent", published: "required" });
  });

  // 2. The four model exports the run was made from, against the manifest's frozen reference.
  MODELS.forEach((model) => {
    const ref = manifest.frozen_reference[model.export];
    const file = path.join(repoRoot, model.export);
    if (!ref || !fs.existsSync(file)) { problems.push({ what: "export/" + model.export, derived: "absent", published: "listed" }); return; }
    const buf = fs.readFileSync(file);
    ctx.exports[model.id] = { path: model.export, bytes: buf.length, sha256: sha256(buf) };
    if (ctx.exports[model.id].sha256 !== ref.sha256) {
      problems.push({ what: "export/" + model.export + "/sha256", derived: ctx.exports[model.id].sha256, published: ref.sha256 });
    }
  });

  // 3. The sealed tapes the 24h move is read from.
  Object.keys(TAPES).forEach((name) => {
    const file = path.join(repoRoot, TAPES[name]);
    if (!fs.existsSync(file)) { problems.push({ what: "tape/" + name, derived: "absent", published: TAPES[name] }); return; }
    const buf = fs.readFileSync(file);
    ctx.tapes[name] = { path: TAPES[name], bytes: buf.length, sha256: sha256(buf), bars: loadTape(file) };
  });
  if (problems.length) { fail(["intake stopped: the package on disk does not match its own manifest", JSON.stringify(problems, null, 1)]); }

  const runs = readJson(path.join(packageDir, "runs-521.json"));
  const results = readJson(path.join(packageDir, "results-521.json"));
  const usd = readJson(path.join(ROOT, USD_COMPARISON_PATH));
  const usdSha = fileSha(path.join(ROOT, USD_COMPARISON_PATH));
  const sessions = runs.sessions || [];
  if (sessions.length !== runs.window.sessions) {
    fail(["intake stopped: runs-521.json carries " + sessions.length + " sessions, its window says " + runs.window.sessions]);
  }

  // 4. Each model's 24h rows: the node's call, the tape's move, the outcome the move and the side give.
  const rowsByModel = {};
  const verified = {};
  MODELS.forEach((model) => {
    const tape = ctx.tapes[model.tape];
    const closes = sessions.map((session) => closeAtCutoff(tape.bars, Date.parse(session.cutoff_at_utc)));
    const moves = sessions.map((session, i) => {
      const here = closes[i];
      const next = i + 1 < closes.length ? closes[i + 1] : null;
      if (here === null || next === null || !(here > 0)) return null;
      return Math.round(((next / here) - 1) * 100 * 1e6) / 1e6;
    });
    const rows = modelRows(model, sessions, moves);
    rowsByModel[model.id] = rows;
    const check = verifyModel(model, rows, results);
    verified[model.id] = check;
    check.problems.forEach((problem) => problems.push(Object.assign({ model: model.id }, problem)));
    verifySaid(model, rows).forEach((problem) => problems.push(problem));
  });
  if (problems.length) {
    fail(["intake stopped: the derivation disagrees with the package's own published aggregates",
      JSON.stringify(problems.slice(0, 30), null, 1),
      String(problems.length) + " disagreement(s) in total"]);
  }
  runRest(ctx, args, { sessions, results, usd, usdSha, rowsByModel, verified });
}

/** The package's own provenance, limits and not-claimed list, quoted into the results artefact. */
function fillProvenance(artefact, ctx, usdSha) {
  const tapeNames = Object.keys(ctx.tapes);
  const sealedSha = sha256(tapeNames.map((name) => name + ":" + ctx.tapes[name].sha256).join("\n"));
  const artefacts = {};
  Object.keys(ctx.manifest.artefacts).forEach((name) => {
    artefacts[name] = { bytes: ctx.bytes[name], sha256: ctx.sha[name] };
  });
  artefact.provenance = {
    package: {
      path: path.posix.dirname(ctx.manifest.artefacts["runs-521.json"].path),
      manifest: "comparative-4asset-build-outputs-v1.json",
      sha256: ctx.manifestSha,
      built_on: ctx.manifest.built_on,
      scope: ctx.manifest.scope,
      run: ctx.manifest.run
    },
    artefacts,
    exports: ctx.exports,
    sealed_dataset: {
      version: "sealed hourly tapes, one per market, closed at each session's 05:00 UTC cutoff and the next",
      sha256: sealedSha,
      tapes: tapeNames.map((name) => ({ name, path: ctx.tapes[name].path, bytes: ctx.tapes[name].bytes,
        sha256: ctx.tapes[name].sha256 }))
    },
    usd_comparison: { path: USD_COMPARISON_PATH, sha256: usdSha },
    intake: "node scripts/build_standalone_layer1_inputs.js --package " +
      path.posix.dirname(ctx.manifest.artefacts["runs-521.json"].path) + " --check"
  };
  artefact.limits = [
    "Retrospective, exposed window: 521 sessions chosen by a previously sealed study window, on real tapes, with the " +
      "engines' own weights. Nothing was out-of-sample; nothing is an edge claim (package report §9.1).",
    "Gross of costs: no spread, commission, slippage or funding. The price legs are not all on one feed: EUR from the " +
      "OANDA H1 tape, BTC from the FTMO BTCUSD H1 mid tape, GOLD and NQ from the sealed bundle operands (report §9.2).",
    "Not a trading simulation: one unit of notional per directional call, additive returns. The L2L bracket simulator " +
      "(5R / 3R, stop and target paths) has not been run on these 521 sessions in this package, so nothing here is an R " +
      "multiple (report §9.3).",
    "Overlapping horizons: only the 24h horizon is a non-overlapping sequence; the package's 3d/cw/nw/cm windows overlap " +
      "and their t-statistics are optimistic (report §9.4).",
    "Supply, not skill, sets the ceiling: between 24 and 53 of each node's 100 weight points cannot move on the sealed " +
      "dataset; runs-521.json#input_supply names every field never supplied (report §9.5).",
    "NQ F4/F5 are inert at 24h by construction: an NQ 24h reading is the product of 80 weight points, not 100 (report §9.6).",
    "12 sessions have no price leg and are excluded from the roll rather than patched (report §9.7).",
    "Conviction is not calibrated: the number is a gate output, not a probability (report §9.8).",
    "No trade-approval flag is published by the four standalone Layer 1 nodes: the native-approval gate this package " +
      "carries is the model's own full call (BULLISH or BEARISH), the set the package publishes as hard_calls_only.",
    "no_call counts every abstention morning (NO_CLEAR_BIAS), evaluated or not; the package's own no_call_sessions " +
      "counts only the abstentions with a price on the outcome leg."
  ];
  artefact.not_claimed = [
    "No rule approved, no PA-1 signed, no trade placed, no edge claimed.",
    "No asset's Wilson interval clears 50 % on this window (package report §5).",
    "Conviction is not read here as a probability and no band is a forecast.",
    "Not a return, not a compounded account and not a price target.",
    "Not the USD Layer 1, the Equal-Weighted Programmatic Baseline, the research-led candidate or either Astra run: " +
      "the four models take no USD input and vote across no market.",
    "No USD lane figure is quoted in this artefact; the USD-only arm appears only in standalone-l1-vs-usd-l1-v1.json."
  ];
  return artefact;
}

function runRest(ctx, args, data) {
  const { sessions, usd, usdSha, rowsByModel, verified } = data;
  ctx.sessions = sessions;
  ctx.rowsByModel = rowsByModel;
  ctx.usd = usd;
  ctx.usdSha = usdSha;
  const resultsOut = resultsArtefact(ctx);
  fillProvenance(resultsOut, ctx, usdSha);
  const dates = sessions.map((session) => session.session_date);
  const sameDateOut = sameDateArtefact(ctx, dates);
  if (sameDateOut.problems.length) {
    fail(["intake stopped: the same-date comparison does not close", JSON.stringify(sameDateOut.problems.slice(0, 30), null, 1)]);
  }
  delete sameDateOut.problems;

  const files = [
    { rel: RESULTS_PATH, text: JSON.stringify(resultsOut, null, 2) + "\n" },
    { rel: SAME_DATE_PATH, text: JSON.stringify(sameDateOut, null, 2) + "\n" }
  ];
  if (args.check) {
    const bad = files.filter((file) => {
      const full = path.join(ROOT, file.rel);
      return !fs.existsSync(full) || fs.readFileSync(full, "utf8") !== file.text;
    });
    if (bad.length) fail(["the committed artefacts differ from a rebuild: " + bad.map((file) => file.rel).join(", ")]);
    console.log("both artefacts match a rebuild: " + files.map((file) => file.rel).join(", "));
    return;
  }
  if (!args.dryRun) {
    files.forEach((file) => {
      const full = path.join(ROOT, file.rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, file.text);
    });
  }
  printReport(ctx, sessions, rowsByModel, verified, files, args);
}

function printReport(ctx, sessions, rowsByModel, verified, files, args) {
  console.log((args.dryRun ? "dry run, nothing written" : "written") + ": " + files.map((file) => file.rel).join(", "));
  console.log("package " + ctx.manifest.artefacts["runs-521.json"].path + " manifest sha256 " + ctx.manifestSha);
  console.log("sessions " + sessions.length + " " + sessions[0].session_date + ".." + sessions[sessions.length - 1].session_date);
  MODELS.forEach((model) => {
    const check = verified[model.id];
    const t = check.tally;
    const hard = tallyRows(rowsByModel[model.id], true);
    console.log([
      model.id.padEnd(5),
      "calls " + t.calls, "hit " + t.hit, "scored " + t.scored + " (" + t.accuracy_pct + " %)",
      "wilson " + t.wilson_lower_95_pct, "hard " + hard.calls + " (" + hard.accuracy_pct + " %)",
      "no_call " + t.no_call, "no_outcome " + t.no_outcome,
      "curve " + check.curve.total + " %", "mdd " + check.curve.mdd + " %",
      "bands " + check.bands.map((band) => band.band + ":" + band.calls).join("/")
    ].join(" | "));
  });
}

if (require.main === module) main();
