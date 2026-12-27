#!/usr/bin/env node
"use strict";

/**
 * The Phase 22 outcome and execution results over sealed dataset version 12 (research only).
 *
 * The Data Gatherer's Phase 22 package (a private local research copy: two-sided five-minute tapes for the four
 * lanes, a BTC/USD hourly outcome series and the archived L2L level snapshot with its coverage) is accepted here
 * on the intake contract `docs/research/usd-session/v12/L2L_EXECUTION_REQUIREMENTS_20261227.md` states, and only on
 * that contract. Nothing is fetched, nothing is re-acquired and nothing private is copied into this repository:
 * the artefact carries digests, counts and aggregate results, and the tapes stay where they were collected.
 *
 * What this script computes, each on the owner's recorded decision:
 *
 *   1. BTC/USD directional accuracy (condition 2, fourth market) on the FTMO BTCUSD broker CFD hourly mid rebuilt
 *      from the broker's own ticks, read at the 05:00 London boundaries with the sealed record's own
 *      `inputs.priceAtHour` convention - the one the other three markets are scored with - against the frozen
 *      flat band run-v1 already froze for BTCUSD (0.553 %, 20th percentile of the development window) and the
 *      sealed run's 109 calls. The OANDA BTC_USD series is filed beside it as a separate second read.
 *   2. The four-market directional comparison (EUR/USD, XAU/USD, NAS100 from the sealed scoring, unchanged, and
 *      BTC/USD from the new series), with no figure blended across markets.
 *   3. The full L2L 5R simulation and 4. the half L2L 3R simulation, both through `l2l_reclaim.js` (decision D5:
 *      the documented three-leg reclaim, limit at the reclaimed line after the arming close, next line as target,
 *      stop at reward/5 or reward/3), armed `first_per_pair` (D1), on the 41 sessions the one archived pre-session
 *      ladder can price and no others (D2), executed on genuine bid/ask sides (D3: long fills on the ask, exits on
 *      the bid; short fills on the bid, exits on the ask).
 *   5. Win rate, R returns, drawdown and the equity curve for each market, each rule and pooled, over the setups
 *      that actually armed and filled on those 41 sessions.
 *
 *   node scripts/build_usd_25f_v12_phase22_results.js --package <dir> [--manifest <file>]
 *   node scripts/build_usd_25f_v12_phase22_results.js --package <dir> --check     compare with the committed file
 *   USD25F_PHASE22_PACKAGE=<dir> may stand in for --package
 *
 * Research only. Nothing here approves a rule, claims an edge, sizes a position or places a trade.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const bidAsk = require("../lib/layer1_backtesting/l2l_reclaim_bid_ask");
const reclaim = require("../lib/layer1_backtesting/l2l_reclaim");
const levelSnapshots = require("../backtester/lib/usd_layer1_backtester/level_snapshots");
const levelProvenance = require("../backtester/lib/usd_layer1_backtester/level_provenance");
const inputs = require("../backtester/lib/usd_layer1_backtester/inputs");
const controller = require("../backtester/lib/usd_layer1_backtester/backtest_controller");

const ROOT = path.join(__dirname, "..");
const OUT_PATH = "data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json";
const EXECUTABLE_PATH = "data/usd-layer1-inputs/usd-25f-intended-executable-v12.json";
const SEAL_RECORD_PATH = "data/usd-layer1-inputs/usd-25f-dataset-v12-seal-record-v1.json";
const REPORT_PATH = "data/usd-layer1-inputs/usd-25f-v12-four-condition-report-v1.json";
const LEVEL_INDEX_PATH = "data/usd-layer1-backtester/level-snapshots/index.json";
const RUN_V1_PATH = "data/usd-layer1-backtester/run-v1.json";
const MATRIX_PATH = "backtester/config/usd_layer1_market_matrix.json";
const BUILT_ON = "2026-12-27";

const LANES = Object.freeze([
  Object.freeze({ key: "EURUSD", label: "EUR/USD", ladder_symbol: "EURUSD" }),
  Object.freeze({ key: "XAUUSD", label: "XAU/USD", ladder_symbol: "XAUUSD" }),
  Object.freeze({ key: "NAS100", label: "NAS100", ladder_symbol: "US100.cash" }),
  Object.freeze({ key: "BTCUSD", label: "BTC/USD", ladder_symbol: "BTCUSD" })
]);

const RULES = Object.freeze(["documented_reclaim_5r", "documented_reclaim_3r"]);
const ARMING = "first_per_pair";
/** The equity curve's starting level in R units: 100 units, so one R moves it by one unit. */
const STARTING_UNITS = 100;


/** The owner's decisions of 2026-12-27, in their own words, carried into the artefact. */
const OWNER_DECISIONS = Object.freeze([
  Object.freeze({
    id: "D1",
    decision: "first_per_pair",
    words: "first_per_pair, matching the documented live approach",
    how_it_is_applied:
      "l2l_reclaim arming mode first_per_pair: one setup per market-session, the earliest armed reclaim"
  }),
  Object.freeze({
    id: "D2",
    decision: "the 41 ladder-eligible sessions only",
    words: "Use the 41 historically evidenced L2L sessions. Do not invent levels for the remaining 480 sessions.",
    how_it_is_applied:
      "level_snapshots.snapshotInForce against each session's 05:00 London start; no ladder is extended, seeded or back-dated"
  }),
  Object.freeze({
    id: "D3",
    decision: "genuine bid/ask execution",
    words:
      "Use genuine bid/ask execution data as the primary basis. Preserve instrument identity and documented source-use restrictions. Keep alternative source results separate where necessary.",
    how_it_is_applied:
      "l2l_reclaim_bid_ask.js: legs on bid closes, long fills on the ask and exits on the bid, short fills on the bid and exits on the ask; the FTMO tick-rebuilt tapes are primary and the OANDA price=BA series is reported apart"
  }),
  Object.freeze({
    id: "D4",
    decision: "the collected FTMO BTCUSD outcome series, labelled as the broker CFD",
    words:
      "Integrate the collected BTC/USD H1 outcome data, with FTMO BTCUSD explicitly labelled as the broker CFD. Coverage is 510/521 sessions.",
    how_it_is_applied:
      "the BTC/USD directional benchmark reads outcome/ftmo_btcusd_h1_mid.csv, labelled a broker crypto CFD, with the OANDA BTC_USD series beside it"
  }),
  Object.freeze({
    id: "D5",
    decision: "l2l_reclaim.js and the documented three-leg reclaim",
    words:
      "Use l2l_reclaim.js and the documented three-leg reclaim mechanism for both Full L2L 5R and Half L2L 3R.",
    how_it_is_applied:
      "rule ids documented_reclaim_5r (original_levels, reward/5) and documented_reclaim_3r (levels_plus_midpoints, reward/3)"
  })
]);

function readText(file) {
  return fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
}
function readJson(file) {
  return JSON.parse(readText(file).replace(/^\uFEFF/, ""));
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

/**
 * Verify the package file by file against the manifest it shipped with: every listed file is re-read and its
 * bytes and sha256 recomputed, and any file on disk the manifest does not list is reported rather than ignored.
 */
function verifyPackageFiles({ packageDir, manifestPath }) {
  const manifest = readJson(manifestPath);
  const prefix = `${String(manifest.package_directory || "").replace(/\/$/, "")}/`;
  const listed = new Set();
  const missing = [];
  const mismatched = [];
  let verified = 0;
  let bytes = 0;
  for (const entry of manifest.files || []) {
    const relative = entry.path.startsWith(prefix) ? entry.path.slice(prefix.length) : entry.path;
    listed.add(relative);
    const absolute = path.join(packageDir, relative);
    if (!fs.existsSync(absolute)) {
      missing.push(relative);
      continue;
    }
    const buffer = fs.readFileSync(absolute);
    const digest = sha256(buffer);
    if (buffer.length !== entry.bytes || digest !== entry.sha256) {
      mismatched.push({ file: relative, bytes: buffer.length, expected_bytes: entry.bytes, sha256: digest, expected_sha256: entry.sha256 });
      continue;
    }
    verified += 1;
    bytes += buffer.length;
  }
  const extra = listFiles(packageDir).filter((file) => !listed.has(file));
  return {
    manifest_sha256: sha256File(manifestPath),
    manifest_schema: manifest.schema_version || null,
    manifest_built_at_utc: manifest.built_at_utc || null,
    manifest_files: (manifest.files || []).length,
    manifest_bytes: sum((manifest.files || []).map((entry) => entry.bytes || 0)),
    files_verified: verified,
    bytes_verified: bytes,
    missing,
    mismatched,
    extra_on_disk: extra,
    counts_claimed: manifest.counts || null,
    window_claimed: manifest.window || null,
    problems: missing.length + mismatched.length + extra.length
  };
}

/**
 * Re-check every lane tape against the session contract and the rule's own window: the tape's window equals the
 * resolved 05:00 London session, every bar sits on the five-minute grid inside it, bid and ask are separate and
 * ordered, and no bar is stamped at or after the endpoint.
 */
function verifyTapes({ packageDir, dates }) {
  const lanes = {};
  for (const lane of LANES) {
    const dir = path.join(packageDir, "m5-tapes", lane.key);
    const facts = {
      sessions: dates.length,
      files_present: 0,
      status_ok: 0,
      closed_market: [],
      not_ok: [],
      bars: 0,
      bars_expected: 0,
      window_mismatch: [],
      symbol_mismatch: [],
      bars_off_grid: 0,
      bars_not_increasing: 0,
      bars_outside_window: 0,
      bars_crossed_or_unordered: 0,
      points: [],
      digits: []
    };
    for (const date of dates) {
      const file = path.join(dir, `${date}.json`);
      if (!fs.existsSync(file)) continue;
      facts.files_present += 1;
      const tape = readJson(file);
      const session = inputs.sessionEndpoints(date);
      const cutoff = Date.parse(session.cutoff_at_utc);
      const endpoint = Date.parse(session.endpoint_at_utc);
      if (Date.parse(tape.window_start_utc) !== cutoff || Date.parse(tape.window_end_utc) !== endpoint) {
        facts.window_mismatch.push(date);
      }
      if (tape.symbol !== lane.key || tape.broker_symbol !== lane.ladder_symbol) facts.symbol_mismatch.push(date);
      if (tape.point !== undefined && !facts.points.includes(tape.point)) facts.points.push(tape.point);
      if (tape.digits !== undefined && !facts.digits.includes(tape.digits)) facts.digits.push(tape.digits);
      if (tape.status !== "ok" || !Array.isArray(tape.m5) || tape.m5.length === 0) {
        // A recorded market closure: the tape says it is empty, nothing ticked and nothing was filled in.
        if (tape.status === "empty" && tape.tick_count === 0 && Array.isArray(tape.m5) && tape.m5.length === 0) {
          facts.closed_market.push(date);
        } else {
          facts.not_ok.push(date);
        }
        continue;
      }
      facts.status_ok += 1;
      facts.bars += tape.m5.length;
      facts.bars_expected += tape.bars_expected || 0;
      let previous = -Infinity;
      for (const bar of tape.m5) {
        const stamp = Date.parse(bar.time_utc);
        if (!Number.isFinite(stamp) || stamp % 300000 !== 0) facts.bars_off_grid += 1;
        if (!(stamp > previous)) facts.bars_not_increasing += 1;
        previous = stamp;
        if (stamp < cutoff || stamp >= endpoint) facts.bars_outside_window += 1;
        const ordered =
          bar.bid.high >= bar.bid.low &&
          bar.ask.high >= bar.ask.low &&
          bar.ask.low >= bar.bid.low &&
          bar.ask.high >= bar.bid.high &&
          bar.ask.close >= bar.bid.close;
        if (!ordered) facts.bars_crossed_or_unordered += 1;
      }
    }
    lanes[lane.key] = facts;
  }
  const problems = sum(
    Object.values(lanes).map(
      (facts) =>
        facts.window_mismatch.length +
        facts.symbol_mismatch.length +
        facts.bars_off_grid +
        facts.bars_not_increasing +
        facts.bars_outside_window +
        facts.bars_crossed_or_unordered +
        facts.not_ok.length
    )
  );
  return { lanes, problems };
}

function round(value, decimals) {
  if (!Number.isFinite(value)) return null;
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}
function sum(values) {
  return values.reduce((total, value) => total + value, 0);
}
function listFiles(dir, base = dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const absolute = path.join(dir, entry.name);
    if (entry.isDirectory()) listFiles(absolute, base, out);
    else out.push(path.relative(base, absolute).replace(/\\/g, "/"));
  }
  return out.sort();
}

/**
 * Read one hourly mid outcome series at the 05:00 London boundaries with the sealed record's own reader
 * (`inputs.priceAtHour`: the close of the one-hour bar opening at the boundary), and check the package's own
 * per-session read against it rather than taking it on trust.
 */
function readOutcomeSeries({ packageDir, csv, read, dates }) {
  const csvFile = path.join(packageDir, "outcome", csv);
  const series = inputs.readHourlySeries(csvFile);
  if (!series) throw new Error(`the outcome series ${csv} is missing from the package`);
  const claimedRead = readJson(path.join(packageDir, "outcome", read));
  const claimedByDate = new Map((claimedRead.sessions || []).map((row) => [row.date, row]));
  const sessions = [];
  const mismatches = [];
  for (const date of dates) {
    const endpoints = inputs.sessionEndpoints(date);
    const open = inputs.priceAtHour(series, endpoints.cutoff_at_utc);
    const close = inputs.priceAtHour(series, endpoints.endpoint_at_utc);
    const present = Number.isFinite(open.price) && Number.isFinite(close.price) && open.price > 0;
    const move = present ? round((close.price / open.price - 1) * 100, 4) : null;
    const claimed = claimedByDate.get(date);
    if (claimed) {
      if (Boolean(claimed.present) !== present) {
        mismatches.push({ date, field: "present", recomputed: present, claimed: Boolean(claimed.present) });
      } else if (present && (claimed.open !== open.price || claimed.close !== close.price)) {
        mismatches.push({ date, field: "prices", recomputed: [open.price, close.price], claimed: [claimed.open, claimed.close] });
      }
    }
    sessions.push({
      date,
      present,
      open: present ? open.price : null,
      close: present ? close.price : null,
      move_pct: move,
      bar_open_utc: present ? open.bar : null,
      bar_close_utc: present ? close.bar : null
    });
  }
  const missing = sessions.filter((row) => !row.present).map((row) => row.date);
  return {
    file: `outcome/${csv}`,
    sha256: sha256File(csvFile),
    rows: series.bars,
    first_bar_utc: series.first,
    last_bar_utc: series.last,
    reader: "inputs.priceAtHour on inputs.readHourlySeries (the read every sealed benchmark was scored with)",
    sessions_total: dates.length,
    sessions_present: sessions.length - missing.length,
    sessions_missing: missing.length,
    missing_dates: missing,
    package_read: { file: `outcome/${read}`, sha256: sha256File(path.join(packageDir, "outcome", read)), claimed_present: claimedRead.sessions_present === undefined ? null : claimedRead.sessions_present },
    agreement_with_package_read: { compared: sessions.length, mismatches },
    sessions
  };
}

/**
 * Which sessions the archived ladder can honestly price, resolved by the committed rule.
 *
 * `level_provenance.buildLevelProvenance` reads `level_snapshots.loadArchive` (each snapshot verified against the
 * sha256 the index records) and resolves `snapshotInForce` against each session's 05:00 London start, so a ladder
 * marked after a session can never price it.
 */
function levelEligibility({ dates }) {
  const archive = levelSnapshots.loadArchive({ rootDir: ROOT });
  const provenance = levelProvenance.buildLevelProvenance({ ladder: null, dates, archive });
  const snapshot = archive.snapshots[0] || null;
  const priceOf = (instrument) => {
    const lane = levelProvenance.LANES.find((row) => row.key === instrument.key);
    const marked = levelProvenance.laneInstrument(snapshot, lane);
    return marked && Array.isArray(marked.levels)
      ? marked.levels.map((level) => level.price).filter((price) => Number.isFinite(price)).sort((a, b) => a - b)
      : [];
  };
  const instruments = Object.fromEntries(
    provenance.instruments.map((instrument) => [
      instrument.key,
      {
        broker_symbol: instrument.broker_symbol,
        levels: instrument.levels,
        seeds: instrument.seeds,
        derived: instrument.derived,
        prices: priceOf(instrument),
        snapshot_file: instrument.snapshot_file,
        snapshot_stamp_utc: instrument.ladder_stamp_utc,
        first_eligible_session: instrument.first_eligible_session,
        sessions_eligible: instrument.sessions_eligible,
        sessions_before_the_marks: instrument.sessions_before_the_marks
      }
    ])
  );
  return {
    index_path: archive.index_path,
    rule: provenance.eligibility_rule,
    snapshots_verified: archive.snapshots.length,
    archive_problems: archive.problems,
    snapshot: snapshot
      ? {
          file: snapshot.file,
          path: snapshot.path,
          sha256: snapshot.verified_sha256,
          generated_at_utc: snapshot.generated_at_utc,
          marked_by: snapshot.marked_by || null,
          levels_per_instrument: snapshot.levels_per_instrument
        }
      : null,
    instruments,
    sessions_eligible_for_all_four: provenance.totals.sessions_eligible_for_all_four,
    sessions_eligible_for_all_four_list: provenance.totals.sessions_eligible_for_all_four_list
  };
}



// --- The directional scoring contract, exactly as the sealed run applied it ------------------------------
// `lib/layer1_backtesting/usd_25f_intended_scoring.js` scored the three markets sealed dataset version 12
// carries. The functions below are that module's, restated against the committed record so this checkout - which
// does not carry the sealed bundles - can score the fourth market with the same arithmetic and prove it by
// re-deriving the published EUR/USD, XAU/USD and NAS100 tallies from the executable's own per-session results.

function classify(movePct, flatBandPct) {
  if (!Number.isFinite(movePct) || !Number.isFinite(flatBandPct)) return null;
  if (Math.abs(movePct) <= flatBandPct) return "FLAT";
  return movePct > 0 ? "UP" : "DOWN";
}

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

function splitOf(date, splits) {
  for (const [name, range] of Object.entries(splits || {})) {
    if (date >= range.start && date <= range.end) return name;
  }
  return "outside_the_declared_split";
}

function withAccuracy(tally) {
  return {
    ...tally,
    accuracy_pct: tally.accuracy === null ? null : round(tally.accuracy * 100, 2),
    wilson_lower_95_pct: tally.wilson_lower_95 === null ? null : round(tally.wilson_lower_95 * 100, 2),
    denominator:
      "mornings with a directional call, a readable outcome and a move outside the frozen flat band; a blocked morning never enters it"
  };
}

/**
 * Score one market over the sealed run's per-session answers.
 *
 * `moveOf(row)` returns the session's move in per cent or null when the series has no boundary price for it. The
 * tallies, the band and split cuts and the data-completeness cut are the sealed scoring module's own; the caller
 * checks them by rebuilding a market the sealed record already scored.
 */
function scoreMarket({ perSession, moveOf, usdBullishPredicts, flatBandPct, splits, votingSignals }) {
  const tally = { ...emptyTally(), calls: 0, blocked_with_a_call: 0, abstained_with_a_call: 0 };
  const byBand = {};
  const bySplit = {};
  const byCompleteness = {
    all_twelve_signals: { ...emptyTally(), calls: 0 },
    short_of_twelve: { ...emptyTally(), calls: 0 }
  };
  const rows = [];
  for (const row of perSession) {
    const move = moveOf(row);
    const marketDirection = classify(move, flatBandPct);
    const result = resultOf(row.direction, marketDirection, usdBullishPredicts);
    rows.push({ date: row.date, move_pct: move, market_direction: marketDirection, result });
    const called = row.direction && row.direction !== "NO_CALL";
    if (row.outcome === "blocked") {
      if (called) tally.blocked_with_a_call += 1;
      continue;
    }
    if (!called) continue;
    tally.calls += 1;
    if (row.outcome === "abstained") tally.abstained_with_a_call += 1;
    addTo(tally, result);
    const bandKey = row.band === null || row.band === undefined ? "no_band" : String(row.band);
    byBand[bandKey] = byBand[bandKey] || { ...emptyTally(), calls: 0 };
    byBand[bandKey].calls += 1;
    addTo(byBand[bandKey], result);
    const split = splitOf(row.date, splits);
    bySplit[split] = bySplit[split] || { ...emptyTally(), calls: 0 };
    bySplit[split].calls += 1;
    addTo(bySplit[split], result);
    const bucket = Number(row.usable_signals) === votingSignals ? "all_twelve_signals" : "short_of_twelve";
    byCompleteness[bucket].calls += 1;
    addTo(byCompleteness[bucket], result);
  }
  const sortKeys = (object) => Object.fromEntries(Object.entries(object).sort((a, b) => a[0].localeCompare(b[0])));
  return {
    ...withAccuracy(tally),
    calls: tally.calls,
    blocked_with_a_call: tally.blocked_with_a_call,
    abstained_with_a_call: tally.abstained_with_a_call,
    by_band: sortKeys(byBand),
    by_split: sortKeys(bySplit),
    by_data_completeness: {
      definition:
        `a morning with all twelve voting signals usable (usable_signals = ${votingSignals}) is 100 % verified required data; every other called morning is reported beside it and never mixed into it`,
      all_twelve_signals: withAccuracy(byCompleteness.all_twelve_signals),
      short_of_twelve: withAccuracy(byCompleteness.short_of_twelve)
    },
    per_session: rows
  };
}

// --- The L2L simulations: documented reclaim, genuine bid/ask execution, 41 sessions ----------------------

/** Parse one OANDA price=BA five-minute CSV into two-sided bars stamped in UTC, in time order. */
function parseOandaCsv(file) {
  const lines = readText(file).split(/\r?\n/).filter((line) => line.trim().length);
  const header = lines[0].split(",").map((name) => name.trim());
  const column = (name) => {
    const index = header.indexOf(name);
    if (index < 0) throw new Error(`${path.basename(file)} has no ${name} column`);
    return index;
  };
  const at = {
    t: column("timestamp_utc"),
    bo: column("bid_open"),
    bh: column("bid_high"),
    bl: column("bid_low"),
    bc: column("bid_close"),
    ao: column("ask_open"),
    ah: column("ask_high"),
    al: column("ask_low"),
    ac: column("ask_close")
  };
  const stamps = [];
  const bars = [];
  for (const line of lines.slice(1)) {
    const cells = line.split(",");
    const ms = Date.parse(cells[at.t]);
    if (!Number.isFinite(ms)) continue;
    stamps.push(ms);
    bars.push({
      time_utc: new Date(ms).toISOString(),
      bid: { open: Number(cells[at.bo]), high: Number(cells[at.bh]), low: Number(cells[at.bl]), close: Number(cells[at.bc]) },
      ask: { open: Number(cells[at.ao]), high: Number(cells[at.ah]), low: Number(cells[at.al]), close: Number(cells[at.ac]) }
    });
  }
  return { stamps, bars, file };
}

/** The bars of a parsed series stamped inside `[cutoff, endpoint)`, by binary search on the sorted stamps. */
function windowOf(series, cutoffMs, endpointMs) {
  let low = 0;
  let high = series.stamps.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (series.stamps[middle] < cutoffMs) low = middle + 1;
    else high = middle;
  }
  const start = low;
  low = start;
  high = series.stamps.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (series.stamps[middle] < endpointMs) low = middle + 1;
    else high = middle;
  }
  return series.bars.slice(start, low);
}

/**
 * The R returns, the equity curve and the drawdown of one list of filled paths, in the order given.
 *
 * The curve is the cumulative R started at 100 units (equity_units = 100 + cumulative R), so a drawdown is the
 * largest peak-to-trough fall of the curve in R and as a percentage of its own peak. No money account, size or
 * currency is assumed anywhere: the spread is already inside the bid/ask sides, so nothing else is charged.
 */
function equityOf(paths) {
  let cumulative = 0;
  let peak = STARTING_UNITS;
  let maxDrawdownR = 0;
  let maxDrawdownPct = 0;
  const curve = [];
  for (const path of paths) {
    const r = round(path.r_gross, 4);
    cumulative += r;
    const equity = round(STARTING_UNITS + cumulative, 4);
    peak = Math.max(peak, equity);
    const drawdownR = peak - equity;
    const drawdownPct = peak > 0 ? (drawdownR / peak) * 100 : 0;
    if (drawdownR > maxDrawdownR) maxDrawdownR = drawdownR;
    if (drawdownPct > maxDrawdownPct) maxDrawdownPct = drawdownPct;
    curve.push({
      trade: curve.length + 1,
      date: path.date,
      market: path.market,
      direction: path.direction,
      line: path.line,
      outcome: path.outcome,
      r_net: r,
      cumulative_r: round(cumulative, 4),
      equity_units: equity,
      drawdown_r: round(drawdownR, 4),
      drawdown_pct: round(drawdownPct, 3)
    });
  }
  return {
    filled: paths.length,
    r_net_total: round(cumulative, 4),
    max_drawdown_r: round(maxDrawdownR, 4),
    max_drawdown_pct: round(maxDrawdownPct, 2),
    equity_curve: curve
  };
}

/** One market's, one rule's, one source's filled paths and setups, summarised without hiding a refusal. */
function summariseLane({ market, label, paths, refusals, sessionsTested, sessionsWithSetup, setupsArmed, setupsTaken }) {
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
    setups_armed: setupsArmed,
    setups_taken: setupsTaken,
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

/** One path as the artefact stores it: every field the outcome, the R and the exit instant need. */
function pathRow({ date, market, rule, path }) {
  return {
    date,
    market,
    rule,
    direction: path.direction,
    line: path.line,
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

/**
 * Run both documented rules over the eligible sessions for one execution source.
 *
 * @param {object} input
 * @param {string[]} input.eligibleDates the sessions the archived ladder can price
 * @param {object} input.levelsByLane `{[laneKey]: number[]}` the marked ladder of each lane
 * @param {object} input.points `{[laneKey]: number}` the instrument's declared grid point
 * @param {function} input.barsFor `(lane, date, session) => bars` the two-sided tape of that lane-session
 */
function simulateSource({ eligibleDates, levelsByLane, points, barsFor }) {
  const byRule = {};
  for (const ruleId of RULES) {
    const markets = {};
    const pooled = [];
    const refusalsAll = [];
    let sessionsWithASetup = 0;
    for (const lane of LANES) {
      const paths = [];
      const refusals = [];
      let sessionsWithSetup = 0;
      let setupsArmed = 0;
      let setupsTaken = 0;
      for (const date of eligibleDates) {
        const endpoints = inputs.sessionEndpoints(date);
        const session = {
          date,
          cutoff_at_utc: endpoints.cutoff_at_utc,
          endpoint_at_utc: endpoints.endpoint_at_utc
        };
        const bars = barsFor(lane, date, session);
        if (!Array.isArray(bars) || bars.length === 0) {
          refusals.push({ date, market: lane.key, code: "no_bars_in_session", problem: "the source carries no bar inside the session window" });
          continue;
        }
        const result = bidAsk.simulateReclaimsBidAsk({
          session,
          tape: bars,
          levels: levelsByLane[lane.key],
          point: points[lane.key],
          rule: ruleId,
          arming: ARMING,
          direction: "both"
        });
        setupsArmed += result.events.length;
        setupsTaken += result.taken;
        if (result.taken > 0) sessionsWithSetup += 1;
        for (const refusal of result.refusals) refusals.push(Object.assign({ date, market: lane.key }, refusal));
        for (const path of result.paths) paths.push(pathRow({ date, market: lane.key, rule: ruleId, path }));
      }
      sessionsWithASetup += sessionsWithSetup;
      markets[lane.key] = Object.assign(
        summariseLane({
          market: lane.key,
          label: lane.label,
          paths,
          refusals,
          sessionsTested: eligibleDates.length,
          sessionsWithSetup,
          setupsArmed,
          setupsTaken
        }),
        { paths }
      );
      for (const path of paths) pooled.push(path);
      for (const refusal of refusals) refusalsAll.push(refusal);
    }
    const laneOrder = Object.fromEntries(LANES.map((lane, index) => [lane.key, index]));
    const filledPooled = pooled
      .filter((path) => path.filled)
      .map((path, index) => Object.assign({ order: index }, path))
      .sort((left, right) => left.date.localeCompare(right.date) || laneOrder[left.market] - laneOrder[right.market] || left.armed_at_utc.localeCompare(right.armed_at_utc));
    const pooledEquity = equityOf(filledPooled);
    const counts = { target: 0, stop: 0, open: 0, no_fill: 0 };
    for (const path of pooled) counts[path.outcome] = (counts[path.outcome] || 0) + 1;
    const resolved = counts.target + counts.stop;
    byRule[ruleId] = {
      rule: {
        id: ruleId,
        version: reclaim.RULE_VERSION,
        module: "lib/layer1_backtesting/l2l_reclaim.js",
        label: reclaim.RULES[ruleId].label,
        ladder: reclaim.RULES[ruleId].ladder,
        r_multiple: reclaim.RULES[ruleId].r_multiple,
        multiple_note: reclaim.RULES[ruleId].frozen
      },
      markets,
      pooled: {
        sessions_tested: eligibleDates.length,
        market_sessions_tested: eligibleDates.length * LANES.length,
        market_sessions_with_a_setup: sessionsWithASetup,
        orders: pooled.length,
        filled: filledPooled.length,
        target: counts.target,
        stop: counts.stop,
        open: counts.open,
        no_fill: counts.no_fill,
        resolved,
        win_rate: resolved === 0 ? null : round(counts.target / resolved, 4),
        win_rate_pct: resolved === 0 ? null : round((counts.target / resolved) * 100, 2),
        r_gross_total: pooledEquity.r_net_total,
        r_net_total: pooledEquity.r_net_total,
        mean_r: filledPooled.length === 0 ? null : round(pooledEquity.r_net_total / filledPooled.length, 4),
        max_drawdown_r: pooledEquity.max_drawdown_r,
        max_drawdown_pct: pooledEquity.max_drawdown_pct,
        equity_curve: pooledEquity.equity_curve
      },
      refusals: {
        count: refusalsAll.length,
        by_code: refusalsAll.reduce((totals, refusal) => {
          totals[refusal.code] = (totals[refusal.code] || 0) + 1;
          return totals;
        }, {})
      }
    };
  }
  return byRule;
}


function tallyFingerprint(tally) {
  return JSON.stringify({
    calls: tally.calls === undefined ? null : tally.calls,
    hit: tally.hit,
    miss: tally.miss,
    flat: tally.flat,
    no_outcome: tally.no_outcome,
    scored: tally.scored,
    accuracy: tally.accuracy,
    wilson: tally.wilson_lower_95
  });
}

/**
 * Rebuild one benchmark the sealed record already scored, from the executable's own per-session results, and
 * compare the tallies. A mismatch means the arithmetic here is not the sealed contract's, and the build says so.
 */
function rederiveSealedBenchmark({ executable, key, splits, votingSignals }) {
  const benchmark = (executable.scoring.benchmarks || []).find((row) => row.key === key);
  if (!benchmark) return { key, what: "the sealed scoring block carries this benchmark", pass: false, detail: "benchmark absent" };
  const cells = new Map((executable.scoring.per_session || []).map((row) => [row.date, row[key] || null]));
  const rederived = scoreMarket({
    perSession: executable.per_session || [],
    moveOf: (row) => {
      const cell = cells.get(row.date);
      return cell && Number.isFinite(cell.move_pct) ? cell.move_pct : null;
    },
    usdBullishPredicts: benchmark.usd_bullish_predicts,
    flatBandPct: benchmark.flat_band_pct,
    splits,
    votingSignals
  });
  const diffs = [];
  if (tallyFingerprint(rederived) !== tallyFingerprint(benchmark)) diffs.push("headline tally");
  for (const cut of ["by_band", "by_split"]) {
    const mine = rederived[cut];
    const theirs = benchmark[cut] || {};
    for (const name of Object.keys(mine)) {
      if (!theirs[name]) diffs.push(`${cut} ${name} missing in the sealed block`);
      else if (tallyFingerprint(mine[name]) !== tallyFingerprint(theirs[name])) diffs.push(`${cut} ${name}`);
    }
    for (const name of Object.keys(theirs)) {
      if (!mine[name]) diffs.push(`${cut} ${name} missing here`);
    }
  }
  const mineBuckets = rederived.by_data_completeness;
  const theirBuckets = benchmark.by_data_completeness || {};
  for (const bucket of ["all_twelve_signals", "short_of_twelve"]) {
    if (!theirBuckets[bucket] || tallyFingerprint(mineBuckets[bucket]) !== tallyFingerprint(theirBuckets[bucket])) {
      diffs.push(`by_data_completeness ${bucket}`);
    }
  }
  return {
    key,
    what: "re-derive the sealed benchmark's tallies from the executable's own per-session results",
    pass: diffs.length === 0,
    detail: diffs.length
      ? diffs.join("; ")
      : `calls ${rederived.calls}, hit ${rederived.hit}, miss ${rederived.miss}, flat ${rederived.flat}, no_outcome ${rederived.no_outcome}, scored ${rederived.scored}, accuracy ${rederived.accuracy_pct} %, Wilson lower ${rederived.wilson_lower_95_pct} %`
  };
}

/** The digest of the exact tapes the simulations read: one line per session, in date order, per lane. */
function tapesReadDigest({ packageDir, dates }) {
  const perLane = {};
  for (const lane of LANES) {
    const lines = [];
    for (const date of dates) {
      const file = path.join(packageDir, "m5-tapes", lane.key, `${date}.json`);
      lines.push(`${date}:${sha256File(file)}`);
    }
    perLane[lane.key] = { files: lines.length, digest: sha256Text(lines.join("\n")) };
  }
  return perLane;
}

/** The manifest beside the package: a sibling file, or the phase directory one level up. */
function findManifest(packageDir) {
  const candidates = [
    path.join(packageDir, "p22-manifest.json"),
    path.join(packageDir, "..", "p22-manifest.json"),
    path.join(packageDir, "..", "..", "phase22-20261227", "p22-manifest.json")
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return path.resolve(candidate);
  }
  return null;
}


/**
 * Condition 2's fourth market: BTC/USD directional accuracy on the collected hourly mid outcome series.
 *
 * The read is the sealed contract's (`inputs.priceAtHour` at both 05:00 London boundaries, the simple return
 * between them, the frozen BTC/USD flat band run-v1 already froze, the Wilson 95 % lower bound), and the series
 * is labelled for what it is: the FTMO BTCUSD broker crypto CFD, not Binance BTCUSDT spot. The OANDA BTC_USD
 * series stands beside it as a second, separate read and is never blended into the first.
 */
function btcusdDirection({ executable, ftmo, oanda, splits, votingSignals, flatBand }) {
  const scoreOf = (outcome) => {
    const moves = new Map(outcome.sessions.map((row) => [row.date, row.present ? row.move_pct : null]));
    return scoreMarket({
      perSession: executable.per_session || [],
      moveOf: (row) => (moves.has(row.date) ? moves.get(row.date) : null),
      usdBullishPredicts: "DOWN",
      flatBandPct: flatBand.flat_band_pct,
      splits,
      votingSignals
    });
  };
  const primary = scoreOf(ftmo);
  const secondary = scoreOf(oanda);
  const { per_session: primaryRows, ...primaryTallies } = primary;
  const { per_session: secondaryRows, ...secondaryTallies } = secondary;
  const coverage = (outcome) => ({
    sessions_total: outcome.sessions_total,
    sessions_present: outcome.sessions_present,
    sessions_missing: outcome.sessions_missing,
    coverage_pct: round((outcome.sessions_present / outcome.sessions_total) * 100, 2),
    missing_dates: outcome.missing_dates,
    series: {
      file: outcome.file,
      sha256: outcome.sha256,
      rows: outcome.rows,
      first_bar_utc: outcome.first_bar_utc,
      last_bar_utc: outcome.last_bar_utc,
      reader: outcome.reader
    }
  });
  return {
    key: "BTCUSD",
    label: "BTC/USD (FTMO BTCUSD broker crypto CFD, hourly mid)",
    instrument: "FTMO MT5 BTCUSD ticks, mid of bid and ask, aggregated to the hour (Phase 22 primary outcome series)",
    is_official_benchmark: false,
    usd_bullish_predicts: "DOWN",
    flat_band_pct: flatBand.flat_band_pct,
    flat_band_source:
      "run-v1.json#run.flat_bands.BTCUSD.flat_band_pct (20th percentile of the absolute 05:00-to-05:00 move over development dates, rounded to 3 decimals, frozen before scoring; sample " +
      `${flatBand.sample === undefined ? "not stated" : flatBand.sample})`,
    read:
      "the close of the one-hour bar opening at the session's 05:00 London cutoff and the close of the one-hour bar opening at its endpoint (inputs.priceAtHour on the collected hourly series: the read the sealed record scored its other markets with), and the simple return between them",
    coverage: coverage(ftmo),
    note:
      "a broker crypto CFD labelled as such: FTMO BTCUSD (Crypto I CFD), not Binance BTCUSDT spot, which is the series the market matrix declares for BTCUSD and which no authorised connection serves. Owner decision D4 of 2026-12-27 integrated this series as the BTC/USD outcome series (BLK-22-2)",
    ...primaryTallies,
    per_session: primaryRows,
    alternative_series: {
      key: "BTCUSD",
      label: "BTC/USD (OANDA BTC_USD hourly mid)",
      instrument: "OANDA BTC_USD hourly mid candles (price=M), the second authorised broker series",
      role: "second read, reported apart: never blended into the primary figure and never a substitute where the primary series is absent",
      usd_bullish_predicts: "DOWN",
      flat_band_pct: flatBand.flat_band_pct,
      flat_band_source: "the same frozen BTC/USD band as the primary series (run-v1.json#run.flat_bands.BTCUSD)",
      coverage: coverage(oanda),
      ...secondaryTallies,
      per_session: secondaryRows
    }
  };
}


/** Condition 2 side by side: the three markets the sealed record scored, unchanged, and BTC/USD beside them. */
function fourMarketDirection({ executable, btcusd }) {
  const sealed = ["EURUSD", "XAUUSD", "NAS100"].map((key) => {
    const benchmark = (executable.scoring.benchmarks || []).find((row) => row.key === key) || {};
    return {
      key,
      label: benchmark.label || key,
      instrument: benchmark.instrument || null,
      is_official_benchmark: benchmark.is_official_benchmark === undefined ? null : benchmark.is_official_benchmark,
      usd_bullish_predicts: benchmark.usd_bullish_predicts,
      flat_band_pct: benchmark.flat_band_pct,
      calls: benchmark.calls,
      hit: benchmark.hit,
      miss: benchmark.miss,
      flat: benchmark.flat,
      no_outcome: benchmark.no_outcome,
      scored: benchmark.scored,
      accuracy_pct: benchmark.accuracy_pct,
      wilson_lower_95_pct: benchmark.wilson_lower_95_pct,
      source: "sealed scoring, unchanged (usd-25f-intended-executable-v12.json#scoring.benchmarks)",
      note: benchmark.note || null
    };
  });
  const btcRow = {
    key: btcusd.key,
    label: btcusd.label,
    instrument: btcusd.instrument,
    is_official_benchmark: btcusd.is_official_benchmark,
    usd_bullish_predicts: btcusd.usd_bullish_predicts,
    flat_band_pct: btcusd.flat_band_pct,
    calls: btcusd.calls,
    hit: btcusd.hit,
    miss: btcusd.miss,
    flat: btcusd.flat,
    no_outcome: btcusd.no_outcome,
    scored: btcusd.scored,
    accuracy_pct: btcusd.accuracy_pct,
    wilson_lower_95_pct: btcusd.wilson_lower_95_pct,
    source: "new in this artefact: the Phase 22 outcome series, scored on the sealed run's own calls",
    note: btcusd.note
  };
  const markets = sealed.concat([btcRow]);
  const ranked = markets
    .filter((row) => row.accuracy_pct !== null)
    .slice()
    .sort((left, right) => right.accuracy_pct - left.accuracy_pct || right.scored - left.scored);
  const first = ranked[0] || null;
  const last = ranked.length ? ranked[ranked.length - 1] : null;
  return {
    markets,
    comparison: {
      markets_scored: markets.length,
      order_by_accuracy: ranked.map((row) => row.key),
      highest: first
        ? { key: first.key, accuracy_pct: first.accuracy_pct, wilson_lower_95_pct: first.wilson_lower_95_pct, scored: first.scored }
        : null,
      lowest: last
        ? { key: last.key, accuracy_pct: last.accuracy_pct, wilson_lower_95_pct: last.wilson_lower_95_pct, scored: last.scored }
        : null,
      spread_pp: ranked.length > 1 ? round(first.accuracy_pct - last.accuracy_pct, 2) : null,
      no_aggregate:
        "no accuracy is blended across the four markets: every market keeps its own denominator, its own frozen flat band and its own Wilson 95 % lower bound, and the spread between the highest and the lowest is reported instead of a mean"
    },
    note:
      "the three sealed markets are quoted exactly as the version 12 record scored them and are recomputed here from the record's own per-session results as a check; BTC/USD is scored on the Phase 22 outcome series with the same contract and the frozen BTC/USD band"
  };
}


/** The blockers the Phase 22 package recorded, carried in its own words so a reader sees what stays open. */
const BLOCKERS_ACKNOWLEDGED = Object.freeze([
  Object.freeze({
    id: "BLK-22-1",
    item: "the L2L ladder before 2026-10-05",
    status: "ACCEPTED_AS_SCOPED_BY_D2",
    note: "one archived snapshot prices 41 of 521 sessions; owner decision D2 scopes the L2L tests to those 41 and refuses to invent levels for the other 480"
  }),
  Object.freeze({
    id: "BLK-22-2",
    item: "BTC/USD outcome series identity",
    status: "CLOSED_BY_D4_AS_A_LABELLED_BROKER_CFD",
    note: "the FTMO BTCUSD series is the BTC/USD outcome series, labelled a broker crypto CFD, with the OANDA BTC_USD series beside it; the Binance spot series the matrix declares was not fetched"
  }),
  Object.freeze({
    id: "BLK-22-3",
    item: "FTMO market-data usage permission (phase 18 gate G2)",
    status: "OWNER_INSTRUCTION_ONLY_UNCHANGED",
    note: "the tapes are a private local research copy under the gatherer's .local store: not committed, not redistributed, not published"
  }),
  Object.freeze({
    id: "BLK-22-4",
    item: "broker five-minute bars disagree with the tick-rebuilt bars on 2026-10-20",
    status: "RECORDED_DATA_DISAGREEMENT",
    note: "the tapes carry the ticks, not the terminal bar; nothing was patched"
  }),
  Object.freeze({
    id: "BLK-22-5",
    item: "market closures inside session windows",
    status: "RECORDED_MARKET_CLOSURE",
    note: "three lane-sessions have no tick at all; no bar was moved, stretched or filled to cover a closure"
  }),
  Object.freeze({
    id: "BLK-22-6",
    item: "BTC/USD outcome on 11 Friday sessions",
    status: "RECORDED_MARKET_CLOSURE",
    note: "the primary series has no bar opening at the Saturday endpoint on those 11 sessions; they stay no_outcome and are named"
  })
]);


/**
 * Build the whole artefact from the committed record and the package on disk.
 *
 * @param {object} input
 * @param {string} input.packageDir the Phase 22 package directory (private, never committed)
 * @param {string} input.manifestPath the package manifest (`p22-manifest.json`)
 */
function buildReport({ packageDir, manifestPath } = {}) {
  if (!packageDir) throw new Error("a package directory is required: --package <dir> or USD25F_PHASE22_PACKAGE");
  if (!manifestPath) throw new Error("the Phase 22 package manifest was not found beside the package; name it with --manifest");
  const executable = readJson(repo(EXECUTABLE_PATH));
  const sealRecord = readJson(repo(SEAL_RECORD_PATH));
  const fourCondition = readJson(repo(REPORT_PATH));
  const runV1 = readJson(repo(RUN_V1_PATH));
  const matrix = readJson(repo(MATRIX_PATH));
  const manifest = readJson(manifestPath);
  const perSession = executable.per_session || [];
  const dates = perSession.map((row) => row.date);
  const splits = runV1.run.splits;
  const flatBands = runV1.run.flat_bands;
  const votingSignals = Object.keys(executable.run.signals || {}).length;

  // --- the package, re-read and re-checked ------------------------------------
  const files = verifyPackageFiles({ packageDir, manifestPath });
  const packageVerification = readJson(path.join(packageDir, "verification.json"));
  const tapes = verifyTapes({ packageDir, dates });
  const ftmo = readOutcomeSeries({ packageDir, csv: "ftmo_btcusd_h1_mid.csv", read: "btcusd-session-outcomes.json", dates });
  const oanda = readOutcomeSeries({ packageDir, csv: "oanda_btcusd_h1_mid.csv", read: "oanda-btcusd-session-outcomes.json", dates });
  const levels = levelEligibility({ dates });

  // --- condition 2: BTC/USD and the four-market comparison ---------------------
  const btcusd = btcusdDirection({ executable, ftmo, oanda, splits, votingSignals, flatBand: flatBands.BTCUSD });
  const fourMarket = fourMarketDirection({ executable, btcusd });
  const sealedChecks = ["EURUSD", "XAUUSD", "NAS100"].map((key) =>
    rederiveSealedBenchmark({ executable, key, splits, votingSignals })
  );

  // --- conditions 3 and 4: the two L2L simulations ----------------------------
  const eligibleDates = levels.sessions_eligible_for_all_four_list;
  const levelsByLane = Object.fromEntries(LANES.map((lane) => [lane.key, levels.instruments[lane.key].prices]));
  const points = {};
  const pointNotes = {};
  for (const lane of LANES) {
    const declared = tapes.lanes[lane.key].points;
    const digits = (matrix.markets || []).find((row) => row.key === lane.key);
    points[lane.key] = declared.length === 1 ? declared[0] : null;
    pointNotes[lane.key] = {
      tape_point: declared,
      tape_digits: tapes.lanes[lane.key].digits,
      matrix_digits: digits && digits.digits !== undefined ? digits.digits : null,
      agrees_with_matrix:
        digits && digits.digits !== undefined && declared.length === 1
          ? Math.abs(declared[0] - 10 ** -digits.digits) < 1e-12
          : null
    };
  }
  const tapeCache = new Map();
  const ftmoBars = (lane, date) => {
    const key = `${lane.key}/${date}`;
    if (!tapeCache.has(key)) tapeCache.set(key, readJson(path.join(packageDir, "m5-tapes", lane.key, `${date}.json`)).m5);
    return tapeCache.get(key);
  };
  const ftmoRules = simulateSource({ eligibleDates, levelsByLane, points, barsFor: ftmoBars });
  const oandaSeries = Object.fromEntries(
    LANES.map((lane) => [lane.key, parseOandaCsv(path.join(packageDir, "oanda-m5-ba", `${lane.key}.csv`))])
  );
  const oandaRules = simulateSource({
    eligibleDates,
    levelsByLane,
    points,
    barsFor: (lane, date, session) =>
      windowOf(oandaSeries[lane.key], Date.parse(session.cutoff_at_utc), Date.parse(session.endpoint_at_utc))
  });
  const tapeDigest = tapesReadDigest({ packageDir, dates: eligibleDates });
  return assemble({
    executable,
    sealRecord,
    fourCondition,
    runV1,
    matrix,
    manifest,
    dates,
    flatBands,
    files,
    packageVerification,
    tapes,
    ftmo,
    oanda,
    levels,
    btcusd,
    fourMarket,
    sealedChecks,
    eligibleDates,
    points,
    pointNotes,
    ftmoRules,
    oandaRules,
    tapeDigest,
    oandaSeries,
    packageDir
  });
}


/** The artefact: intake, the two directional blocks, the two L2L simulations and what is not claimed. */
function assemble(pieces) {
  const {
    executable,
    sealRecord,
    fourCondition,
    manifest,
    files,
    packageVerification,
    tapes,
    ftmo,
    oanda,
    levels,
    btcusd,
    fourMarket,
    sealedChecks,
    eligibleDates,
    points,
    pointNotes,
    ftmoRules,
    oandaRules,
    tapeDigest,
    oandaSeries,
    packageDir,
    dates
  } = pieces;

  const laneSessionsTotal = dates.length * LANES.length;
  const laneSessionsWithTape = sum(LANES.map((lane) => tapes.lanes[lane.key].status_ok));
  const noBars = (rules) => RULES.map((rule) => rules[rule].refusals.by_code.no_bars_in_session || 0);
  const intakeChecks = [
    {
      id: "P1",
      what: "every file the package manifest lists is present and its bytes and sha256 recompute",
      pass: files.problems === 0,
      detail: `${files.files_verified} of ${files.manifest_files} files verified, ${files.bytes_verified} of ${files.manifest_bytes} bytes; ${files.missing.length} missing, ${files.mismatched.length} mismatched, ${files.extra_on_disk.length} unlisted`
    },
    {
      id: "P2",
      what: "every lane tape equals the resolved 05:00 London session, sits on the five-minute grid inside it, keeps bid and ask separate and ordered, and carries no bar at or after the endpoint",
      pass: tapes.problems === 0,
      detail: LANES.map((lane) => {
        const facts = tapes.lanes[lane.key];
        return `${lane.key} ${facts.status_ok}/${facts.sessions} tapes, ${facts.bars} bars, ${facts.closed_market.length} recorded closures (${facts.closed_market.join(", ") || "none"}), ${facts.not_ok.length} unreadable, ${facts.window_mismatch.length} window mismatches, ${facts.bars_outside_window} bars outside`;
      }).join("; ")
    },
    {
      id: "P3",
      what: "lane-session tape coverage meets the 90 % target",
      pass: laneSessionsTotal > 0 && (laneSessionsWithTape / laneSessionsTotal) * 100 >= 90,
      detail: `${laneSessionsWithTape} of ${laneSessionsTotal} lane-sessions = ${round((laneSessionsWithTape / laneSessionsTotal) * 100, 2)} %`
    },
    {
      id: "P4",
      what: "the primary BTC/USD outcome series has both boundary bars on a session and the package's own per-session read agrees with a fresh read",
      pass:
        ftmo.agreement_with_package_read.mismatches.length === 0 && (ftmo.sessions_present / ftmo.sessions_total) * 100 >= 90,
      detail: `${ftmo.sessions_present} of ${ftmo.sessions_total} sessions = ${round((ftmo.sessions_present / ftmo.sessions_total) * 100, 2)} %; ${ftmo.agreement_with_package_read.mismatches.length} mismatches against the package read; ${ftmo.sessions_missing} absent sessions named`
    },
    {
      id: "P5",
      what: "the archived ladder in force prices the sessions it is used for, and no other session is priced",
      pass: levels.sessions_eligible_for_all_four === eligibleDates.length && levels.archive_problems.length === 0,
      detail: `${eligibleDates.length} sessions eligible (${eligibleDates[0]} to ${eligibleDates[eligibleDates.length - 1]}); snapshot ${levels.snapshot ? levels.snapshot.file : "none"} stamped ${levels.snapshot ? levels.snapshot.generated_at_utc : "none"}; ${dates.length - eligibleDates.length} sessions excluded`
    },
    {
      id: "P6",
      what: "the package's own verification passed",
      pass: packageVerification.pass === true,
      detail: `${(packageVerification.checks || []).filter((check) => check.pass).length} of ${(packageVerification.checks || []).length} checks passed in verification.json`
    },
    {
      id: "P7",
      what: "the directional arithmetic re-derives the three benchmarks the sealed record already scored",
      pass: sealedChecks.every((check) => check.pass),
      detail: sealedChecks.map((check) => `${check.key}: ${check.pass ? "matches" : check.detail}`).join("; ")
    },
    {
      id: "P8",
      what: "every eligible session carries a tape in both sources, so no setup is refused for a missing tape",
      pass: noBars(ftmoRules).every((count) => count === 0) && noBars(oandaRules).every((count) => count === 0),
      detail: `FTMO sessions without bars: ${sum(noBars(ftmoRules))}; OANDA sessions without bars: ${sum(noBars(oandaRules))}`
    }
  ];
  const intakePassed = intakeChecks.every((check) => check.pass);


  const packageIntake = {
    phase: 22,
    accepted: intakePassed,
    private_copy:
      "the package is a private local research copy under the Data Gatherer's .local store: its tapes are not committed, not redistributed and not published; only digests and aggregate results appear in this artefact",
    manifest: {
      schema: files.manifest_schema,
      sha256: files.manifest_sha256,
      built_at_utc: files.manifest_built_at_utc,
      files_listed: files.manifest_files,
      bytes_listed: files.manifest_bytes,
      files_verified: files.files_verified,
      bytes_verified: files.bytes_verified,
      missing: files.missing,
      mismatched: files.mismatched,
      unlisted_on_disk: files.extra_on_disk,
      not_included: (manifest && manifest.not_included) || []
    },
    package_verification: {
      file: "verification.json",
      sha256: sha256File(path.join(packageDir, "verification.json")),
      pass: packageVerification.pass === true,
      checks: (packageVerification.checks || []).map((check) => ({ id: check.id, what: check.what, pass: check.pass })),
      summary: packageVerification.summary || null
    },
    tapes: {
      lanes: tapes.lanes,
      problems: tapes.problems,
      lane_sessions_total: laneSessionsTotal,
      lane_sessions_with_tape: laneSessionsWithTape,
      coverage_pct: round((laneSessionsWithTape / laneSessionsTotal) * 100, 2)
    },
    outcome_series: {
      primary: {
        file: ftmo.file,
        sha256: ftmo.sha256,
        rows: ftmo.rows,
        first_bar_utc: ftmo.first_bar_utc,
        last_bar_utc: ftmo.last_bar_utc,
        sessions_total: ftmo.sessions_total,
        sessions_present: ftmo.sessions_present,
        sessions_missing: ftmo.sessions_missing,
        missing_dates: ftmo.missing_dates,
        agreement_with_package_read: ftmo.agreement_with_package_read,
        reader: ftmo.reader
      },
      second: {
        file: oanda.file,
        sha256: oanda.sha256,
        rows: oanda.rows,
        sessions_total: oanda.sessions_total,
        sessions_present: oanda.sessions_present,
        sessions_missing: oanda.sessions_missing,
        agreement_with_package_read: oanda.agreement_with_package_read,
        reader: oanda.reader
      }
    },
    level_eligibility: levels,
    checks: intakeChecks,
    blockers_acknowledged: BLOCKERS_ACKNOWLEDGED
  };


  const l2lSimulation = {
    rule_source: {
      module: "lib/layer1_backtesting/l2l_reclaim.js",
      version: reclaim.RULE_VERSION,
      execution_module: "lib/layer1_backtesting/l2l_reclaim_bid_ask.js",
      execution_version: bidAsk.VERSION,
      established: reclaim.ESTABLISHED,
      execution_basis: bidAsk.EXECUTION_BASIS,
      rules: RULES.map((id) => ({
        id,
        label: reclaim.RULES[id].label,
        ladder: reclaim.RULES[id].ladder,
        r_multiple: reclaim.RULES[id].r_multiple,
        frozen: reclaim.RULES[id].frozen
      }))
    },
    arming: {
      mode: ARMING,
      modes: reclaim.ARMING_MODES.slice(),
      why: "owner decision D1 of 2026-12-27: first_per_pair, matching the documented live approach",
      what_it_does:
        "one setup per market-session: the earliest armed reclaim on the lane's ladder, on either side, is the only order placed that session",
      what_remains_open: reclaim.UNRESOLVED.one_active_setup_per_pair
    },
    direction: "both",
    eligible_sessions: {
      count: eligibleDates.length,
      first: eligibleDates[0] || null,
      last: eligibleDates[eligibleDates.length - 1] || null,
      sessions_in_window: dates.length,
      excluded_sessions: dates.length - eligibleDates.length,
      rule: levels.rule,
      snapshot: levels.snapshot,
      decision:
        "owner decision D2 of 2026-12-27: the 41 historically evidenced sessions only; no level is invented for the remaining 480"
    },
    grid_points: Object.fromEntries(LANES.map((lane) => [lane.key, points[lane.key]])),
    grid_point_evidence: pointNotes,
    sources: [
      {
        key: "ftmo_mt5_ticks",
        role: "primary",
        label: "FTMO MT5 tick-rebuilt five-minute bid/ask tapes (EURUSD, XAUUSD, US100.cash, BTCUSD)",
        instrument_identity: {
          EURUSD: "FTMO EURUSD",
          XAUUSD: "FTMO XAUUSD",
          NAS100: "FTMO US100.cash (the ladder's own symbol for NAS100)",
          BTCUSD: "FTMO BTCUSD (Crypto I CFD), not Binance BTCUSDT spot"
        },
        source_use:
          "a private local research copy under the gatherer's .local store; the owner instruction of 2026-12-27 is the authority relied on (BLK-22-3 unchanged)",
        tapes_read: tapeDigest,
        rules: ftmoRules
      },
      {
        key: "oanda_m5_ba",
        role: "alternative",
        label: "OANDA price=BA five-minute bid/ask candles (EUR_USD, XAU_USD, NAS100_USD, BTC_USD)",
        instrument_identity: {
          EURUSD: "OANDA EUR_USD",
          XAUUSD: "OANDA XAU_USD",
          NAS100: "OANDA NAS100_USD",
          BTCUSD: "OANDA BTC_USD"
        },
        source_use:
          "a second authorised venue, reported apart: its spread and its bars are its own and are never averaged with the tick tapes",
        files: Object.fromEntries(
          LANES.map((lane) => [
            lane.key,
            {
              file: `oanda-m5-ba/${lane.key}.csv`,
              rows: oandaSeries[lane.key].bars.length,
              sha256: sha256File(path.join(packageDir, "oanda-m5-ba", `${lane.key}.csv`))
            }
          ])
        ),
        rules: oandaRules
      }
    ],
    definitions: {
      sessions_tested: "the 41 sessions the archived ladder can price, counted once per lane",
      setups_armed: "every reclaim the three legs state on the lane's ladder that session, on either side",
      setups_taken: "the orders first_per_pair selects out of the armed setups: at most one per lane-session",
      orders: "the taken setups that carry a valid geometry (a next line exists and the stop is at least one grid point)",
      filled: "orders whose limit was reached on the dealing side of the book (ask for a long, bid for a short)",
      trades:
        "filled orders: target, stop and open together; `open` is a position marked at the last price inside the session and is never a win or a loss",
      win_rate:
        "target / (target + stop): only filled paths that reached a target or a stop enter it; no_fill and open are reported beside it",
      r_gross_and_r_net:
        "the sum of each filled path's R. The spread is inside the two sides of every tape, so no second spread or commission is subtracted and r_gross_total equals r_net_total; nothing else is charged and no slippage is assumed",
      drawdown_and_equity:
        "the equity curve is the cumulative R started at 100 units (equity_units = 100 + cumulative R) in date order, pooled across lanes in the order EURUSD, XAUUSD, NAS100, BTCUSD; max_drawdown_r is the largest peak-to-trough fall in R and max_drawdown_pct the same fall as a percentage of the peak. No money account, lot size or currency is assumed",
      no_carry: "no position is carried past the 05:00 London endpoint and no bar at or after it is read"
    },
    not_claimed: [
      "that these figures are an edge, a validated strategy or a licence to trade: they are mechanics arithmetic over 41 sessions of one archived ladder",
      "that the ladder can be extended to the other 480 sessions: it cannot, and no level was seeded, interpolated or back-dated",
      "that a five-minute bar carrying both sides proves a stop would have filled there: it records the quotes the venue published",
      "that the OANDA figures are the same measurement as the FTMO ones: they are a second venue, reported apart"
    ]
  };


  const headlineOf = (rules) =>
    Object.fromEntries(
      RULES.map((rule) => [
        rule,
        {
          eligible_sessions: eligibleDates.length,
          orders: rules[rule].pooled.orders,
          trades: rules[rule].pooled.filled,
          target: rules[rule].pooled.target,
          stop: rules[rule].pooled.stop,
          open: rules[rule].pooled.open,
          no_fill: rules[rule].pooled.no_fill,
          win_rate_pct: rules[rule].pooled.win_rate_pct,
          r_net_total: rules[rule].pooled.r_net_total,
          max_drawdown_r: rules[rule].pooled.max_drawdown_r,
          max_drawdown_pct: rules[rule].pooled.max_drawdown_pct
        }
      ])
    );

  return {
    schema_version: "usd-l1-usd-25f-phase22-execution-results-v1",
    built_on: BUILT_ON,
    research_only: true,
    builder: "scripts/build_usd_25f_v12_phase22_results.js [--check] --package <dir> [--manifest <file>]",
    purpose:
      "the Phase 22 outcome and execution results over sealed dataset version 12: BTC/USD directional accuracy on the collected hourly mid series, the four-market directional comparison, and the full L2L 5R and half L2L 3R simulations on the 41 sessions the archived ladder can price, executed on genuine bid/ask sides",
    authority:
      "research only: no rule approved, no PA-1 signed, no trade placed, no edge claimed; a blocked morning never enters a denominator, a no_fill and an open position are never a win or a loss, and the private tapes never enter this repository",
    source: {
      executable_record: EXECUTABLE_PATH,
      executable_sha256: sha256Text(readText(repo(EXECUTABLE_PATH))),
      seal_record: SEAL_RECORD_PATH,
      seal_record_sha256: sha256Text(readText(repo(SEAL_RECORD_PATH))),
      seal_id: sealRecord.dataset.seal_id,
      dataset_version: sealRecord.dataset.version,
      seal_sha256: sealRecord.dataset.seal_sha256,
      four_condition_report: REPORT_PATH,
      four_condition_report_sha256: sha256Text(readText(repo(REPORT_PATH))),
      four_condition_report_conditions: (fourCondition.conditions || []).map((row) => `${row.id}:${row.status}`),
      level_snapshot_index: LEVEL_INDEX_PATH,
      level_snapshot_index_sha256: sha256Text(readText(repo(LEVEL_INDEX_PATH))),
      run_v1_flat_bands: RUN_V1_PATH,
      run_v1_sha256: sha256Text(readText(repo(RUN_V1_PATH))),
      market_matrix: MATRIX_PATH,
      market_matrix_sha256: sha256Text(readText(repo(MATRIX_PATH))),
      session_contract:
        "backtester/lib/usd_session_engine_interface.js resolveSession (05:00 Europe/London to 05:00 Europe/London)",
      window: {
        first_session: dates[0] || null,
        last_session: dates[dates.length - 1] || null,
        sessions: dates.length
      },
      model: executable.model
        ? { id: executable.model.key, version: executable.model.version, rulebook: executable.model.rulebook_version }
        : null,
      scoring_version: executable.scoring ? executable.scoring.version : null
    },
    owner_decisions: OWNER_DECISIONS,
    package_intake: packageIntake,
    condition_2_btcusd: btcusd,
    four_market_direction: fourMarket,
    l2l_simulation: l2lSimulation,
    headline: {
      btcusd_direction: {
        label: btcusd.label,
        calls: btcusd.calls,
        scored: btcusd.scored,
        hit: btcusd.hit,
        miss: btcusd.miss,
        flat: btcusd.flat,
        no_outcome: btcusd.no_outcome,
        accuracy_pct: btcusd.accuracy_pct,
        wilson_lower_95_pct: btcusd.wilson_lower_95_pct,
        sessions_present: btcusd.coverage.sessions_present,
        sessions_total: btcusd.coverage.sessions_total
      },
      four_market_direction: fourMarket.comparison,
      l2l: {
        eligible_sessions: eligibleDates.length,
        arming: ARMING,
        primary_source: "ftmo_mt5_ticks",
        primary: headlineOf(ftmoRules),
        alternative_source: "oanda_m5_ba",
        alternative: headlineOf(oandaRules)
      }
    },

    limits: [
      "BTC/USD is scored on the FTMO BTCUSD broker crypto CFD series, labelled as such, not on Binance BTCUSDT spot: the matrix's declared spot series is not on an authorised connection (BLK-22-2 closed by owner decision D4 as a labelled broker CFD)",
      `the L2L figures cover the ${eligibleDates.length} sessions the one archived pre-session ladder can price (${eligibleDates[0]} to ${eligibleDates[eligibleDates.length - 1]}); the other ${dates.length - eligibleDates.length} sessions have no ladder that existed before their start and no L2L figure is stated for them (owner decision D2)`,
      "the outcome read uses inputs.priceAtHour at both boundaries - the read the sealed record scored EUR/USD, XAU/USD, NAS100 and DXY.cash with - so the four markets are compared on one convention; that reader takes the close of the bar opening at the boundary",
      "no money account, lot size or currency is simulated: returns are in R and the equity curve is the cumulative R started at 100 units",
      "the spread is inside the two sides of every tape, so no second spread or commission is subtracted and no slippage is assumed; r_net equals r_gross by construction",
      "the FTMO tapes are rebuilt from the broker's own ticks; the terminal's own five-minute bars disagree with them on 2026-10-20 (BLK-22-4) and the tapes carry the ticks, not the terminal bar",
      "the OANDA price=BA series is a second venue with its own spread and its own bars; it is reported apart and never averaged with the tick tapes"
    ],
    not_claimed: [
      "that BTC/USD or any market here is an approval, a validated edge or a licensed series: the figures are research arithmetic on declared benchmarks",
      "that the L2L simulations are the strategy's distribution: they are 41 sessions of one ladder under the first_per_pair arming the owner chose, not a forward test",
      "that a five-minute bar carrying both sides proves a stop would have filled there: it records the quotes the venue published",
      "that the ladder, the spreads or the missing 11 BTC/USD Friday endpoints were filled, interpolated or carried: nothing was",
      "that the sealed version 12 record, its seal, the four-condition report or the live trading systems changed: they are byte-identical"
    ]
  };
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
      "--package <dir> (or USD25F_PHASE22_PACKAGE) is required: the Phase 22 package is a private local copy and is never committed, so the artefact cannot be rebuilt without it\n"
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
  const report = buildReport({ packageDir, manifestPath });
  const text = `${JSON.stringify(report, null, 2)}\n`;
  const target = repo(OUT_PATH);
  if (check) {
    const current = fs.existsSync(target) ? fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n") : "";
    if (current !== text) {
      process.stderr.write(`drift ${OUT_PATH}; rerun node scripts/build_usd_25f_v12_phase22_results.js --package <dir>\n`);
      return 1;
    }
    process.stdout.write(`unchanged ${OUT_PATH}\n`);
    return report.package_intake.accepted ? 0 : 1;
  }
  if (!report.package_intake.accepted) {
    const failed = report.package_intake.checks.filter((row) => !row.pass).map((row) => `${row.id}: ${row.detail}`);
    process.stderr.write(`the package was not accepted; nothing was written:\n${failed.join("\n")}\n`);
    return 1;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, text, "utf8");
  const btc = report.headline.btcusd_direction;
  const l2l = report.headline.l2l.primary;
  process.stdout.write(
    `wrote ${OUT_PATH} (sha256 ${sha256Text(text)})\n` +
      `  BTC/USD direction: ${btc.calls} calls, ${btc.scored} scored, ${btc.hit} hit, ${btc.miss} miss, ${btc.flat} flat, ${btc.no_outcome} no outcome, accuracy ${btc.accuracy_pct} % (Wilson lower ${btc.wilson_lower_95_pct} %)\n` +
      `  L2L ${report.headline.l2l.eligible_sessions} eligible sessions, first_per_pair, FTMO bid/ask:\n` +
      RULES.map((rule) => {
        const row = l2l[rule];
        return `    ${rule}: orders ${row.orders}, trades ${row.trades} (target ${row.target}, stop ${row.stop}, open ${row.open}, no fill ${row.no_fill}), win rate ${row.win_rate_pct === null ? "n/a" : `${row.win_rate_pct} %`}, R ${row.r_net_total}, max drawdown ${row.max_drawdown_r} R (${row.max_drawdown_pct} %)`;
      }).join("\n") +
      "\n"
  );
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = {
  OUT_PATH,
  BUILT_ON,
  OWNER_DECISIONS,
  RULES,
  ARMING,
  STARTING_UNITS,
  buildReport,
  verifyPackageFiles,
  verifyTapes,
  readOutcomeSeries,
  levelEligibility,
  classify,
  resultOf,
  splitOf,
  scoreMarket,
  rederiveSealedBenchmark,
  btcusdDirection,
  fourMarketDirection,
  parseOandaCsv,
  windowOf,
  equityOf,
  simulateSource,
  findManifest,
  main
};

