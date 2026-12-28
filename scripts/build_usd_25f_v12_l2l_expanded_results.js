#!/usr/bin/env node
"use strict";

/**
 * The expanded-grid L2L results over the whole 521-session window (research only).
 *
 * This is the run the owner's instruction of 2026-12-27 asks for, on the grid `build_usd_25f_v12_l2l_expanded_grid.js`
 * builds mechanically from the user-marked anchors and spacing:
 *
 *   1. Standalone Full L2L 5R: `documented_reclaim_5r` on the full grid, direction both;
 *   2. Standalone Half L2L 3R: `documented_reclaim_3r` on the full grid plus its midpoints, direction both;
 *   3. the programmatic 25-factor direction-filtered Full L2L 5R: the same rule, armed only on the side the engine's
 *      own call implies (a BULLISH dollar call arms the short side of every USD-quoted lane, BEARISH the long side,
 *      and a morning with no call or no direction arms nothing);
 *   4. the programmatic 25-factor direction-filtered Half L2L 3R.
 *
 * All four run wherever execution data exists: the private Phase 22 package carries a two-sided five-minute tape for
 * every one of the 521 sessions in four lanes (three tapes are recorded market closures, and they are counted as such,
 * never filled). Mechanics are the documented reclaim executed on genuine bid/ask sides, `first_per_pair` (owner
 * decision D1), exactly as Phase 22 ran them; the only thing that changes is the grid and the window.
 *
 * A fifth block is the matched-session comparison the owner asks for: Astra V2's 64 committed assessments and the
 * programmatic engine's own call on those same 64 sessions, both run through the identical expanded grid and the
 * identical mechanics, each under its own directional and trade gate.
 *
 * What the pass is not: it does not replace or edit the 41-session historical results in the Phase 22 artefact. It is
 * a retrospective fixed-grid reconstruction for every session that opened before the anchors were marked
 * (2026-10-05), and it says so wherever a figure from it is printed.
 *
 *   node scripts/build_usd_25f_v12_l2l_expanded_results.js --package <dir> [--manifest <file>]
 *   node scripts/build_usd_25f_v12_l2l_expanded_results.js --package <dir> --check
 *
 * Research only. Nothing here approves a rule, claims an edge, sizes a position or places a trade.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const bidAsk = require("../lib/layer1_backtesting/l2l_reclaim_bid_ask");
const reclaim = require("../lib/layer1_backtesting/l2l_reclaim");
const inputs = require("../backtester/lib/usd_layer1_backtester/inputs");
const { equityOf, verifyPackageFiles, findManifest } = require("./build_usd_25f_v12_phase22_results");

const ROOT = path.join(__dirname, "..");
const OUT_PATH = "data/usd-layer1-inputs/usd-25f-v12-direction-filtered-l2l-v1.json";
const GRID_PATH = "data/usd-layer1-inputs/usd-25f-v12-l2l-expanded-grid-v1.json";
const PHASE22_PATH = "data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json";
const EXECUTABLE_PATH = "data/usd-layer1-inputs/usd-25f-intended-executable-v12.json";
const EXPORT_PATH = "data/usd-layer1-inputs/usd-llm-challenger-v2-assessment-export.json";
const V2_REPORT_PATH = "data/usd-layer1-inputs/usd-llm-challenger-v2-report.json";
const MANIFEST_PIN = "20640f6b4241f448b0a413ac56a550d648daea591c7bffc60811e38eadea0f08";
const BUILT_ON = "2026-12-27";
const ARMING = "first_per_pair";
const STARTING_UNITS = 100;

const LANES = Object.freeze([
  Object.freeze({ key: "EURUSD", label: "EUR/USD" }),
  Object.freeze({ key: "XAUUSD", label: "XAU/USD" }),
  Object.freeze({ key: "NAS100", label: "NAS100" }),
  Object.freeze({ key: "BTCUSD", label: "BTC/USD" })
]);
const RULES = Object.freeze(["documented_reclaim_5r", "documented_reclaim_3r"]);
/** The Astra V2 lane's own side rule, applied identically to both arms of the matched-session comparison. */
const SIDE_OF_DIRECTION = Object.freeze({ BULLISH: "short", BEARISH: "long" });

function readText(file) {
  return fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
}
function readJson(file) {
  return JSON.parse(readText(file));
}
function repo(relative) {
  return path.join(ROOT, relative);
}
function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}
function sha256File(file) {
  return sha256(fs.readFileSync(file));
}
function sha256Text(text) {
  return sha256(Buffer.from(text, "utf8"));
}
function round(value, decimals) {
  if (!Number.isFinite(value)) return null;
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/** One path as the artefact stores it: the same row Phase 22 publishes, plus the grid step it sits on. */
function pathRow({ date, market, rule, stepOf, path }) {
  return {
    date,
    market,
    rule,
    direction: path.direction,
    line: path.line,
    line_step: stepOf === null ? null : stepOf,
    entry: path.entry,
    stop: path.stop,
    target: path.target,
    risk: path.risk,
    reward: path.reward,
    ladder: path.ladder,
    target_level: path.target_level,
    outcome: path.outcome,
    filled: path.filled,
    first_event: path.first_event,
    armed_at_utc: path.armed_at_utc,
    reclaim: path.reclaim,
    fill_at_utc: path.fill_at_utc,
    exit_at_utc: path.exit_at_utc,
    exit: path.exit,
    candles_held: path.candles_held,
    r_gross: path.r_gross,
    r_net: path.r_net,
    conservative: path.conservative === undefined ? null : path.conservative,
    cancelled: path.cancelled || null,
    closed_at_session_end: Boolean(path.closed_at_session_end)
  };
}

/** One market's, one rule's, one arm's filled paths and refusals, summarised in the Phase 22 shape. */
function summariseLane({ market, label, paths, refusals, sessionsTested, sessionsWithSetup, setsArmed, setsTaken }) {
  const counts = { target: 0, stop: 0, open: 0, no_fill: 0 };
  for (const path of paths) counts[path.outcome] = (counts[path.outcome] || 0) + 1;
  const filled = paths.filter((path) => path.filled);
  const resolved = counts.target + counts.stop;
  const equity = equityOf(filled);
  return {
    market,
    label,
    sessions_tested: sessionsTested,
    sessions_with_a_setup: sessionsWithSetup,
    setups_armed: setsArmed,
    setups_taken: setsTaken,
    orders: paths.length,
    filled: filled.length,
    target: counts.target,
    stop: counts.stop,
    open: counts.open,
    no_fill: counts.no_fill,
    resolved,
    win_rate: resolved === 0 ? null : round(counts.target / resolved, 4),
    win_rate_pct: resolved === 0 ? null : round((counts.target / resolved) * 100, 2),
    r_gross_total: equity.r_net_total,
    r_net_total: equity.r_net_total,
    mean_r: filled.length === 0 ? null : round(equity.r_net_total / filled.length, 4),
    max_drawdown_r: equity.max_drawdown_r,
    max_drawdown_pct: equity.max_drawdown_pct,
    equity_curve: equity.equity_curve,
    refusals: {
      count: refusals.length,
      by_code: refusals.reduce((totals, refusal) => {
        totals[refusal.code] = (totals[refusal.code] || 0) + 1;
        return totals;
      }, {}),
      rows: refusals
    }
  };
}

/** The pooled block from the four markets' paths, in the same date-and-lane order Phase 22 uses. */
function summarisePooled({ paths, sessionsTested, marketSessionsWithSetup }) {
  const laneOrder = Object.fromEntries(LANES.map((lane, index) => [lane.key, index]));
  const filled = paths
    .filter((path) => path.filled)
    .map((path, index) => Object.assign({ order: index }, path))
    .sort(
      (left, right) =>
        left.date.localeCompare(right.date) ||
        laneOrder[left.market] - laneOrder[right.market] ||
        left.armed_at_utc.localeCompare(right.armed_at_utc)
    );
  const equity = equityOf(filled);
  const counts = { target: 0, stop: 0, open: 0, no_fill: 0 };
  for (const path of paths) counts[path.outcome] = (counts[path.outcome] || 0) + 1;
  const resolved = counts.target + counts.stop;
  return {
    sessions_tested: sessionsTested,
    market_sessions_tested: sessionsTested * LANES.length,
    market_sessions_with_a_setup: marketSessionsWithSetup,
    orders: paths.length,
    filled: filled.length,
    target: counts.target,
    stop: counts.stop,
    open: counts.open,
    no_fill: counts.no_fill,
    resolved,
    win_rate: resolved === 0 ? null : round(counts.target / resolved, 4),
    win_rate_pct: resolved === 0 ? null : round((counts.target / resolved) * 100, 2),
    r_gross_total: equity.r_net_total,
    r_net_total: equity.r_net_total,
    mean_r: filled.length === 0 ? null : round(equity.r_net_total / filled.length, 4),
    max_drawdown_r: equity.max_drawdown_r,
    max_drawdown_pct: equity.max_drawdown_pct,
    equity_curve: equity.equity_curve
  };
}

/** The arm set: two published sources plus the four matched-session readings. */
const ARMS = Object.freeze([
  Object.freeze({ id: "standalone", source: true, ruleSide: () => "both", label: "standalone, direction both" }),
  Object.freeze({ id: "engine_direction", source: true, ruleSide: null, label: "programmatic 25-factor direction-filtered" }),
  Object.freeze({ id: "engine_directional", source: false, label: "25-factor engine, directional gate" }),
  Object.freeze({ id: "engine_trade", source: false, label: "25-factor engine, trade gate" }),
  Object.freeze({ id: "astra_directional", source: false, label: "Astra V2, directional gate" }),
  Object.freeze({ id: "astra_trade", source: false, label: "Astra V2, trade gate" })
]);

/** The side an arm arms on one session, or null when it arms nothing. */
function sideFor(armId, { engineDirection, engineTrade, astraDirection, astraTrade }) {
  if (armId === "standalone") return "both";
  if (armId === "engine_direction" || armId === "engine_directional") return SIDE_OF_DIRECTION[engineDirection] || null;
  if (armId === "engine_trade") return engineTrade === true ? SIDE_OF_DIRECTION[engineDirection] || null : null;
  if (armId === "astra_directional") return SIDE_OF_DIRECTION[astraDirection] || null;
  if (armId === "astra_trade") return astraTrade === true ? SIDE_OF_DIRECTION[astraDirection] || null : null;
  throw new Error(`unknown arm ${armId}`);
}

/** The grid step a line sits on, in half steps for a midpoint: 0 at the lower seed, 1 at the upper one. */
function stepOfLine(price, anchorLow, spacing) {
  return round(((price - anchorLow) / spacing) * 2, 0) / 2;
}

/**
 * Run every arm over the window, one market and one session at a time so each tape is read once.
 *
 * A session whose tape is a recorded closure is counted as a refusal, never filled: the venue published no bar, so
 * nothing could arm and nothing is invented.
 */
function runArms({ packageDir, dates, grid, calls, matched }) {
  const sessionsOf = {
    standalone: dates,
    engine_direction: dates.filter((date) => calls.has(date)),
    engine_directional: dates.filter((date) => matched.has(date)),
    engine_trade: dates.filter((date) => matched.has(date)),
    astra_directional: dates.filter((date) => matched.has(date)),
    astra_trade: dates.filter((date) => matched.has(date))
  };
  const buckets = {};
  for (const arm of ARMS) {
    buckets[arm.id] = {};
    for (const ruleId of RULES) {
      buckets[arm.id][ruleId] = {};
      for (const lane of LANES) {
        buckets[arm.id][ruleId][lane.key] = {
          paths: [],
          refusals: [],
          sessions_with_a_setup: 0,
          setups_armed: 0,
          setups_taken: 0,
          sessions_tested: sessionsOf[arm.id].length
        };
      }
    }
  }
  for (const lane of LANES) {
    const instrument = grid.instruments[lane.key];
    const levels = instrument.levels.map((row) => row.price);
    for (const ruleId of RULES) {
      const ladder = reclaim.ladderFor(reclaim.RULES[ruleId], levels);
      const expected = ruleId === "documented_reclaim_3r" ? instrument.half_levels : levels;
      if (JSON.stringify(ladder) !== JSON.stringify(expected.slice().sort((a, b) => a - b))) {
        throw new Error(`${lane.key} ${ruleId}: the rule module's ladder is not the expanded grid's`);
      }
    }
    const dir = path.join(packageDir, "m5-tapes", lane.key);
    const tapes = new Map();
    for (const date of dates) {
      const active = ARMS.filter((arm) => sessionsOf[arm.id].includes(date));
      if (!active.length) continue;
      if (!tapes.has(date)) {
        const file = path.join(dir, `${date}.json`);
        tapes.set(date, fs.existsSync(file) ? readJson(file) : null);
      }
      const tape = tapes.get(date);
      const usable = tape && tape.status === "ok" && Array.isArray(tape.m5) && tape.m5.length > 0;
      const endpoints = inputs.sessionEndpoints(date);
      const session = { date, cutoff_at_utc: endpoints.cutoff_at_utc, endpoint_at_utc: endpoints.endpoint_at_utc };
      const call = calls.get(date) || {};
      const match = matched.get(date) || {};
      const context = {
        engineDirection: match.engineDirection || call.engineDirection || null,
        engineTrade: match.engineTrade === undefined ? call.engineTrade === true : match.engineTrade === true,
        astraDirection: match.astraDirection || null,
        astraTrade: match.astraTrade === true
      };
      for (const arm of active) {
        for (const ruleId of RULES) {
          const bucket = buckets[arm.id][ruleId][lane.key];
          if (!usable) {
            bucket.refusals.push({
              date,
              market: lane.key,
              code: tape ? "session_closed" : "no_bars_in_session",
              problem: tape ? "the venue published no bar for this session" : "the package carries no tape for this session"
            });
            continue;
          }
          const side = sideFor(arm.id, context);
          if (!side) continue;
          const result = bidAsk.simulateReclaimsBidAsk({
            session,
            tape: tape.m5,
            levels,
            point: instrument.point,
            rule: ruleId,
            arming: ARMING,
            direction: side
          });
          bucket.setups_armed += result.events.length;
          bucket.setups_taken += result.taken;
          if (result.taken > 0) bucket.sessions_with_a_setup += 1;
          for (const refusal of result.refusals) bucket.refusals.push(Object.assign({ date, market: lane.key }, refusal));
          for (const path of result.paths) {
            bucket.paths.push(
              pathRow({
                date,
                market: lane.key,
                rule: ruleId,
                stepOf: stepOfLine(path.line, instrument.anchors.low, instrument.spacing_price),
                path
              })
            );
          }
        }
      }
    }
  }
  return { buckets, sessionsOf };
}

/** Turn one arm's buckets into the Phase 22 `rules` shape: pooled plus the four market blocks. */
function rulesOfArm({ arm, buckets, sessionsOf }) {
  const out = {};
  for (const ruleId of RULES) {
    const markets = {};
    const pooled = [];
    const refusalsAll = [];
    let marketSessionsWithSetup = 0;
    for (const lane of LANES) {
      const bucket = buckets[arm.id][ruleId][lane.key];
      marketSessionsWithSetup += bucket.sessions_with_a_setup;
      markets[lane.key] = Object.assign(
        summariseLane({
          market: lane.key,
          label: lane.label,
          paths: bucket.paths,
          refusals: bucket.refusals,
          sessionsTested: bucket.sessions_tested,
          sessionsWithSetup: bucket.sessions_with_a_setup,
          setsArmed: bucket.setups_armed,
          setsTaken: bucket.setups_taken
        }),
        { paths: bucket.paths }
      );
      for (const path of bucket.paths) pooled.push(path);
      for (const refusal of bucket.refusals) refusalsAll.push(refusal);
    }
    out[ruleId] = {
      rule: {
        id: ruleId,
        version: reclaim.RULE_VERSION,
        module: "lib/layer1_backtesting/l2l_reclaim.js",
        execution_module: "lib/layer1_backtesting/l2l_reclaim_bid_ask.js",
        label: reclaim.RULES[ruleId].label,
        ladder: reclaim.RULES[ruleId].ladder,
        r_multiple: reclaim.RULES[ruleId].r_multiple,
        multiple_note: reclaim.RULES[ruleId].frozen
      },
      markets,
      pooled: summarisePooled({ paths: pooled, sessionsTested: sessionsOf[arm.id].length, marketSessionsWithSetup }),
      refusals: {
        count: refusalsAll.length,
        by_code: refusalsAll.reduce((totals, refusal) => {
          totals[refusal.code] = (totals[refusal.code] || 0) + 1;
          return totals;
        }, {})
      }
    };
  }
  return out;
}

function buildReport({ packageDir, manifestPath } = {}) {
  if (!packageDir) throw new Error("a package directory is required: --package <dir> or USD25F_PHASE22_PACKAGE");
  if (!manifestPath) throw new Error("the Phase 22 package manifest was not found; name it with --manifest");
  const manifestSha = sha256File(manifestPath);
  if (manifestSha !== MANIFEST_PIN) {
    throw new Error(`the Phase 22 manifest digest ${manifestSha} is not the accepted pin ${MANIFEST_PIN}`);
  }
  const packageFiles = verifyPackageFiles({ packageDir, manifestPath });
  if (packageFiles.problems !== 0) {
    throw new Error(
      `the package does not match its manifest: ${packageFiles.missing.length} missing, ${packageFiles.mismatched.length} mismatched, ${packageFiles.extra_on_disk.length} unlisted`
    );
  }
  const grid = readJson(repo(GRID_PATH));
  const executable = readJson(repo(EXECUTABLE_PATH));
  const exportDoc = readJson(repo(EXPORT_PATH));
  const v2Report = readJson(repo(V2_REPORT_PATH));
  const phase22 = readJson(repo(PHASE22_PATH));
  const dates = (executable.per_session || []).map((row) => row.date);
  const window = { first_session: dates[0], last_session: dates[dates.length - 1], sessions: dates.length };

  // The engine's own call per session, exactly as the sealed record states it. A call is a morning the engine
  // gave a direction on and its own gates did not block: the four-condition report counts 109 such calls and one
  // blocked morning that still carries a band, and a blocked morning is not a call.
  const calls = new Map();
  const engineByDate = new Map();
  let blockedWithADirection = 0;
  for (const row of executable.per_session || []) {
    engineByDate.set(row.date, row);
    if (row.direction && row.direction !== "NO_CALL") {
      if (row.outcome === "blocked") {
        blockedWithADirection += 1;
        continue;
      }
      calls.set(row.date, { engineDirection: row.direction, engineTrade: row.outcome === "allowed" });
    }
  }
  // Astra V2's 64 committed assessments, matched to the engine's own call on the same date. The sealed record
  // carries no `trade` boolean: a morning the engine is allowed to trade is `outcome: allowed`, which is the
  // definition the V2 export uses when it writes `trade: true` only on an allowed morning.
  const matched = new Map();
  for (const row of exportDoc.per_session || []) {
    if (!dates.includes(row.date)) throw new Error(`the V2 assessment ${row.session_id} is dated ${row.date}, outside the window`);
    const sealedRow = engineByDate.get(row.date);
    if (!sealedRow) throw new Error(`the V2 assessment ${row.session_id} (${row.date}) has no sealed engine row`);
    const sealedTrade = sealedRow.outcome === "allowed";
    if (sealedRow.direction !== row.direction || sealedTrade !== (row.trade === true)) {
      throw new Error(`the V2 assessment ${row.session_id} (${row.date}) disagrees with the sealed engine row`);
    }
    const challenger = row.challenger || {};
    matched.set(row.date, {
      session_id: row.session_id,
      balanced: row.balanced === true,
      engine_direction: row.direction || null,
      engine_trade: sealedTrade,
      astra_direction: challenger.direction || null,
      astra_trade: challenger.trade === true,
      engineDirection: row.direction || null,
      engineTrade: sealedTrade,
      astraDirection: challenger.direction || null,
      astraTrade: challenger.trade === true
    });
  }
  const { buckets, sessionsOf } = runArms({ packageDir, dates, grid, calls, matched });

  const rulesPrimary = rulesOfArm({ arm: ARMS.find((a) => a.id === "engine_direction"), buckets, sessionsOf });
  const rulesStandalone = rulesOfArm({ arm: ARMS.find((a) => a.id === "standalone"), buckets, sessionsOf });
  const matchedArms = {};
  for (const id of ["engine_directional", "engine_trade", "astra_directional", "astra_trade"]) {
    const arm = ARMS.find((row) => row.id === id);
    const rules = rulesOfArm({ arm, buckets, sessionsOf });
    const stripped = {};
    for (const ruleId of RULES) {
      const markets = {};
      for (const lane of LANES) {
        const block = Object.assign({}, rules[ruleId].markets[lane.key]);
        delete block.paths;
        markets[lane.key] = block;
      }
      stripped[ruleId] = { rule: rules[ruleId].rule, markets, pooled: rules[ruleId].pooled, refusals: rules[ruleId].refusals };
    }
    matchedArms[id] = {
      label: arm.label,
      sessions: sessionsOf[id].length,
      rules: stripped
    };
  }
  return {
    grid,
    executable,
    exportDoc,
    v2Report,
    phase22,
    packageFiles,
    manifestSha,
    window,
    dates,
    calls,
    matched,
    buckets,
    sessionsOf,
    rulesPrimary,
    rulesStandalone,
    matchedArms,
    blockedWithADirection
  };
}

/** The first session the archived snapshot can price: the day after the anchors' own stamp. */
const FIRST_ARCHIVED_SESSION = "2026-10-05";

function assemble(pieces) {
  const { grid, dates, calls, phase22, blockedWithADirection } = pieces;
  const before = dates.filter((date) => date < FIRST_ARCHIVED_SESSION).length;
  const from = dates.length - before;
  const snapshot = grid.instruments.EURUSD.archived;
  const reference = phase22 && phase22.headline ? phase22.headline.l2l : null;
  const base = {
    schema_version: "usd-25f-v12-direction-filtered-l2l-v1",
    built_on: BUILT_ON,
    research_only: true,
    builder: "scripts/build_usd_25f_v12_l2l_expanded_results.js [--check] --package <dir> [--manifest <file>]",
    purpose:
      "the four L2L runs the owner's instruction of 2026-12-27 asks for, on the expanded fixed grid: standalone Full L2L 5R and Half L2L 3R with direction both, and the programmatic 25-factor direction-filtered Full L2L 5R and Half L2L 3R, over every session of the 521-session window that has an execution tape, with Astra V2's 64 committed assessments compared against the engine on the same sessions, grid and mechanics",
    authority:
      "research only: no rule approved, no PA-1 signed, no trade placed, no edge claimed; a fill is never invented, a no_fill and an open position are never a win or a loss, and the private tapes never enter this repository",
    instruction: {
      given_on: "2026-12-27",
      quoted:
        "Run the following across the full 521-session period wherever execution data is available: Standalone Full L2L 5R; Standalone Half L2L 3R; Programmatic 25-factor direction-filtered Full L2L 5R; Programmatic 25-factor direction-filtered Half L2L 3R. Additionally, use the existing 64 Astra V2 assessments to produce matched-session comparisons against the programmatic engine using the same expanded grids and execution mechanics. Preserve the original 41-session historical results. Label the expanded historical test as a retrospective fixed-grid reconstruction wherever the anchors postdate the tested session. Do not represent reconstructed levels as historically archived marks."
    },
    direction_filter: {
      armed_direction:
        "the 25-factor engine's own direction for the session, read from the sealed executable record's per_session.direction: a BULLISH dollar call arms the short side of every USD-quoted lane, a BEARISH call the long side, and a morning with no call or no direction arms nothing",
      rule: "engine_direction_side_rule_v1",
      note:
        "the side rule is the one the Astra V2 lane already fixed for its own L2L comparison (usd-llm-challenger-v2-assessment-export.json#l2l.side_of_direction); it is applied here to the engine's calls. Arming is first_per_pair and the direction is per market-session, so on a called morning each lane may take its own single setup. A call is a morning the engine gave a direction on and its own gates did not block: " +
        `${calls.size} of the ${dates.length} sessions are calls, and ${blockedWithADirection} further morning carries a direction with its gate closed - a blocked morning is not a call and arms nothing`
    },
    reconstruction: {
      label: "retrospective fixed-grid reconstruction",
      applies_to:
        "every session whose 05:00 London start precedes the anchors' own date, 2026-10-05: these figures price a grid that did not exist when the session traded",
      anchors: {
        snapshot_file: snapshot.snapshot_file,
        snapshot_generated_at_utc: snapshot.snapshot_generated_at_utc,
        note: "the two seed levels of each instrument were marked by hand on 2026-10-03/04 and the snapshot was taken at the stamp above"
      },
      sessions_before_the_anchors: before,
      sessions_from_the_snapshot_on: from,
      first_session_after_the_anchors: FIRST_ARCHIVED_SESSION,
      statement:
        "a session before 2026-10-05 is priced by the expanded grid as a retrospective fixed-grid reconstruction: the same two hand-marked anchors at the same spacing, extended mechanically. The generated rungs are arithmetic on those anchors and are never represented as historically archived marks, and no figure here is a historical as-of-ladder result for those sessions.",
      preserved_historical_results: {
        path: PHASE22_PATH,
        sha256: sha256File(repo(PHASE22_PATH)),
        what: "the 41-session results on the single archived snapshot (22 rungs per instrument), unchanged and still published in the Phase 22 artefact",
        eligible_sessions: reference ? reference.eligible_sessions : null,
        arms: reference ? reference.primary : null,
        note: "the 41 sessions inside this 521-session run are not that result: the grid is wider, so a different line can arm first, and the two sets of figures are filed apart and never added together"
      }
    }
  };
  return Object.assign(base, expandedGridAndSourceOf(pieces), tailOf(pieces));
}


/** Where the grid and every source sit, with the digests of the committed records they were read from. */
function expandedGridAndSourceOf(pieces) {
  const { grid, matchedArms, window } = pieces;
  const gridSha = sha256File(repo(GRID_PATH));
  return {
    expanded_grid: {
      path: GRID_PATH,
      sha256: gridSha,
      schema_version: grid.schema_version,
      totals: grid.totals,
      instruments: Object.fromEntries(
        LANES.map((lane) => {
          const row = grid.instruments[lane.key];
          return [
            lane.key,
            {
              anchors: row.anchors,
              spacing_price: row.spacing_price,
              first_step: row.extension.first_step,
              last_step: row.extension.last_step,
              full_rungs: row.counts.full_rungs,
              half_rungs: row.counts.half_rungs,
              gap_steps_filled: row.extension.gap_steps_filled.length,
              extended_steps: row.extension.extended_steps.length
            }
          ];
        })
      )
    },
    source: {
      executable_record: { path: EXECUTABLE_PATH, sha256: sha256File(repo(EXECUTABLE_PATH)) },
      v2_assessment_export: { path: EXPORT_PATH, sha256: sha256File(repo(EXPORT_PATH)) },
      v2_report: { path: V2_REPORT_PATH, sha256: sha256File(repo(V2_REPORT_PATH)) },
      phase22_artefact: { path: PHASE22_PATH, sha256: sha256File(repo(PHASE22_PATH)) },
      package: {
        manifest_sha256: pieces.manifestSha,
        manifest_pin: MANIFEST_PIN,
        files_verified: pieces.packageFiles.files_verified,
        files_listed: pieces.packageFiles.manifest_files,
        private_copy:
          "the tapes are a private local research copy under the Data Gatherer's .local store; no bar, quote or tick is committed, published or copied here"
      },
      window,
      rule: {
        module: "lib/layer1_backtesting/l2l_reclaim.js",
        version: reclaim.RULE_VERSION,
        execution_module: "lib/layer1_backtesting/l2l_reclaim_bid_ask.js",
        arming: ARMING
      },
      execution_basis: bidAsk.EXECUTION_BASIS
    }
  };
}

/** A pooled block's headline figures without its equity curve: the curve is already in `arms.<id>.rules`. */
function briefOf(pooled) {
  return {
    sessions_tested: pooled.sessions_tested,
    market_sessions_tested: pooled.market_sessions_tested,
    market_sessions_with_a_setup: pooled.market_sessions_with_a_setup,
    orders: pooled.orders,
    filled: pooled.filled,
    target: pooled.target,
    stop: pooled.stop,
    open: pooled.open,
    no_fill: pooled.no_fill,
    resolved: pooled.resolved,
    win_rate_pct: pooled.win_rate_pct,
    r_net_total: pooled.r_net_total,
    mean_r: pooled.mean_r,
    max_drawdown_r: pooled.max_drawdown_r,
    max_drawdown_pct: pooled.max_drawdown_pct
  };
}

function tailOf(pieces) {
  const { grid, dates, matched, rulesPrimary, rulesStandalone, matchedArms } = pieces;
  const sortedDates = Array.from(matched.keys()).sort();
  return {
    sources: [
      {
        role: "primary",
        key: "engine_direction",
        label:
          "programmatic 25-factor direction-filtered pass, expanded fixed grid, 521 sessions, FTMO MT5 tick-rebuilt bid/ask five-minute tapes",
        direction: "per market-session, the side the engine's own call implies (see direction_filter)",
        sessions: {
          tested: pieces.sessionsOf.engine_direction.length,
          window_sessions: dates.length,
          sessions_without_a_direction: dates.length - pieces.sessionsOf.engine_direction.length,
          blocked_with_a_direction: pieces.blockedWithADirection,
          first: dates[0],
          last: dates[dates.length - 1]
        },
        reconstruction: "retrospective fixed-grid reconstruction for the sessions before 2026-10-05",
        rules: rulesPrimary
      },
      {
        role: "standalone",
        key: "standalone_expanded",
        label:
          "standalone, direction both, expanded fixed grid, 521 sessions, FTMO MT5 tick-rebuilt bid/ask five-minute tapes",
        direction: "both",
        sessions: { tested: dates.length, window_sessions: dates.length, first: dates[0], last: dates[dates.length - 1] },
        reconstruction: "retrospective fixed-grid reconstruction for the sessions before 2026-10-05",
        rules: rulesStandalone
      }
    ],
    matched_sessions: {
      subject:
        "Astra V2's 64 committed assessments against the programmatic engine on the same 64 sessions, the same expanded grid and the same execution mechanics",
      source: {
        v2_assessment_export: { path: EXPORT_PATH, sha256: sha256File(repo(EXPORT_PATH)) },
        v2_report: { path: V2_REPORT_PATH, sha256: sha256File(repo(V2_REPORT_PATH)) },
        executable_record: { path: EXECUTABLE_PATH, sha256: sha256File(repo(EXECUTABLE_PATH)) }
      },
      sessions: matched.size,
      balanced_primary: Array.from(matched.values()).filter((row) => row.balanced).length,
      first_session: sortedDates[0],
      last_session: sortedDates[sortedDates.length - 1],
      side_of_direction: SIDE_OF_DIRECTION,
      arming: ARMING,
      gates: {
        directional: "every directional call arms the rule on its side; a NO_CALL arms nothing",
        trade: "only a morning the model answered trade = true arms the rule, on the side its direction implies"
      },
      session_rows: sortedDates.map((date) => {
        const row = matched.get(date);
        return {
          session_id: row.session_id,
          date,
          balanced: row.balanced,
          engine_direction: row.engine_direction,
          engine_trade: row.engine_trade,
          astra_direction: row.astra_direction,
          astra_trade: row.astra_trade
        };
      }),
      arms: matchedArms,
      headline: Object.fromEntries(
        Object.entries(matchedArms).map(([id, arm]) => [
          id,
          { sessions: arm.sessions, five_r: briefOf(arm.rules.documented_reclaim_5r.pooled), three_r: briefOf(arm.rules.documented_reclaim_3r.pooled) }
        ])
      )
    },
    coverage: {
      sessions_in_window: dates.length,
      sessions_with_a_tape: Object.fromEntries(
        LANES.map((lane) => [lane.key, grid.instruments[lane.key].envelope.sessions_with_a_tape])
      ),
      sessions_closed: Object.fromEntries(
        LANES.map((lane) => [lane.key, grid.instruments[lane.key].envelope.sessions_closed.map((row) => row.date)])
      ),
      sessions_missing_a_tape: Object.fromEntries(
        LANES.map((lane) => [lane.key, grid.instruments[lane.key].envelope.sessions_missing_a_tape])
      ),
      note: "a recorded closure is counted as a refusal and never filled; no session of the window is missing a tape file"
    },
    limits: [],
    not_claimed: []
  };
}


function limitsOf() {
  return [
    "the 521-session figures price a grid that existed as a marking only from 2026-10-04: they are a retrospective fixed-grid reconstruction for the 480 earlier sessions and are labelled so everywhere they print",
    "the 41-session results on the archived 22-rung snapshot remain the only as-of-ladder historical result; they are published in the Phase 22 artefact and are not replaced, extended or added to by this pass",
    "the grid is extended at the archived anchors and the archived spacing only: no rung is fitted, no anchor moved and no spacing changed",
    "the spread is inside the two sides of every tape, so no second spread or commission is subtracted and r_net equals r_gross by construction",
    "no money account, lot size or currency is simulated: returns are in R and the equity curve is the cumulative R started at 100 units",
    "the matched-session comparison covers the 64 sessions Astra V2 assessed, 2 of which are ladder-eligible on the archived snapshot: it is a mechanics comparison, not a performance verdict",
    "a NO_CALL morning arms nothing in either arm and is not counted as a miss"
  ];
}

function notClaimedOf() {
  return [
    "that a wider grid proves an edge: it is arithmetic on two hand-marked anchors over the window that was traded",
    "that the direction-filtered pass is the strategy's distribution: it is one arming mode (first_per_pair) under one side rule on one grid",
    "that a rung generated by the extension is a historical mark or was visible before the session it prices",
    "that Astra V2 carries an entry, a stop, a target or an R of its own: its assessments supply a direction and a trade answer, the mechanics belong to the rule module",
    "that the sealed version 12 record, its seal, the four-condition report or the archived snapshot changed: they are byte-identical"
  ];
}

function main(argv = []) {
  const flag = (name) => {
    const index = argv.indexOf(name);
    return index >= 0 && argv[index + 1] ? argv[index + 1] : null;
  };
  const packageArg = flag("--package") || process.env.USD25F_PHASE22_PACKAGE || null;
  const check = argv.includes("--check");
  if (!packageArg) {
    process.stderr.write(
      "--package <dir> (or USD25F_PHASE22_PACKAGE) is required: the runs execute on the private five-minute tapes, which are never committed\n"
    );
    return 2;
  }
  const packageDir = path.resolve(packageArg);
  if (!fs.existsSync(packageDir)) {
    process.stderr.write(`package directory not found: ${packageDir}\n`);
    return 2;
  }
  const manifestPath = path.resolve(flag("--manifest") || process.env.USD25F_PHASE22_MANIFEST || findManifest(packageDir) || "");
  if (!manifestPath || !fs.existsSync(manifestPath)) {
    process.stderr.write("the Phase 22 package manifest (p22-manifest.json) was not found; name it with --manifest\n");
    return 2;
  }
  const pieces = buildReport({ packageDir, manifestPath });
  const report = assemble(pieces);
  report.limits = limitsOf();
  report.not_claimed = notClaimedOf();
  const text = `${JSON.stringify(report, null, 2)}\n`;
  const target = repo(OUT_PATH);
  if (check) {
    const current = fs.existsSync(target) ? fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n") : "";
    if (current !== text) {
      process.stderr.write(`drift ${OUT_PATH}; rerun node scripts/build_usd_25f_v12_l2l_expanded_results.js --package <dir>\n`);
      return 1;
    }
    process.stdout.write(`unchanged ${OUT_PATH}\n`);
    return 0;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, text, "utf8");
  const lines = [report.sources[0], report.sources[1]].map((source) =>
    `  ${source.role}: ` +
    RULES.map((ruleId) => {
      const pooled = source.rules[ruleId].pooled;
      return `${ruleId} orders ${pooled.orders}, filled ${pooled.filled} (target ${pooled.target}, stop ${pooled.stop}, open ${pooled.open}, no fill ${pooled.no_fill}), win rate ${pooled.win_rate_pct === null ? "n/a" : `${pooled.win_rate_pct} %`}, net ${pooled.r_net_total} R, drawdown ${pooled.max_drawdown_r} R`;
    }).join(" | ")
  );
  const matched = Object.entries(report.matched_sessions.headline).map(
    ([id, arm]) =>
      `    ${id}: 5R orders ${arm.five_r.orders}, filled ${arm.five_r.filled}, net ${arm.five_r.r_net_total} R; 3R orders ${arm.three_r.orders}, filled ${arm.three_r.filled}, net ${arm.three_r.r_net_total} R`
  );
  process.stdout.write(`wrote ${OUT_PATH} (sha256 ${sha256Text(text)})\n${lines.join("\n")}\n  matched sessions (${report.matched_sessions.sessions}):\n${matched.join("\n")}\n`);
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = {
  OUT_PATH,
  GRID_PATH,
  BUILT_ON,
  MANIFEST_PIN,
  ARMING,
  LANES,
  RULES,
  SIDE_OF_DIRECTION,
  FIRST_ARCHIVED_SESSION,
  pathRow,
  summariseLane,
  summarisePooled,
  sideFor,
  stepOfLine,
  runArms,
  rulesOfArm,
  buildReport,
  assemble,
  main
};
