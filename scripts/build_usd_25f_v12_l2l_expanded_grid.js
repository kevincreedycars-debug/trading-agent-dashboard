#!/usr/bin/env node
"use strict";

/**
 * The expanded historical L2L grid for the USD 25-factor backtest (research only).
 *
 * The owner's instruction of 2026-12-27 corrects the L2L backtesting scope: the 22 archived rungs are not the
 * limits of the trading range. The ladder is an expandable mathematical grid - two hand-marked seed prices and the
 * distance between them repeated - so it is extended here mechanically, and only mechanically:
 *
 *   1. the anchors and the spacing are read from the user-marked levels that already exist: the archived snapshot in
 *      force for the 41 eligible sessions and the live marking file, which share the same two seeds and the same
 *      `spacing_price` on every generated rung;
 *   2. every integer step from the lowest to the highest required is generated as
 *      `price(step) = anchor_low + step * spacing`, rounded to the instrument's own digits - always the same
 *      arithmetic the duplication already uses, never a new spacing and never a re-anchor;
 *   3. the range required is the first rung beyond the highest high and the lowest low the 521-session execution
 *      window actually recorded on the private two-sided five-minute tapes, plus one further rung each way so an
 *      entry and the next-line target always exist; the range is never allowed to be narrower than the archived one;
 *   4. the half grid is the midpoint of every adjacent pair of that full grid, by the rule module's own
 *      `midpointLadder`, so the midpoint methodology is the one already frozen in `l2l_simulation.js`.
 *
 * What the extension is NOT: it is not a re-anchor, not a re-spacing, not an optimisation against outcomes, and it
 * does not claim to be a historically archived mark. The 22 archived rungs keep their provenance as marks; the
 * generated rungs are arithmetic on the two seeds. A session before the anchors' own date is priced by a grid that
 * did not exist when it traded - the results artefact labels that a retrospective fixed-grid reconstruction.
 *
 * The price envelope is read from the private package, which is never committed: the artefact carries the envelope,
 * the counts and the digests only, never a bar.
 *
 *   node scripts/build_usd_25f_v12_l2l_expanded_grid.js --package <dir> [--manifest <file>]
 *   node scripts/build_usd_25f_v12_l2l_expanded_grid.js --package <dir> --check
 *   USD25F_PHASE22_PACKAGE / USD25F_PHASE22_MANIFEST may stand in for the two flags.
 *
 * Research only. Nothing here approves a rule, claims an edge, sizes a position or places a trade.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const reclaim = require("../lib/layer1_backtesting/l2l_reclaim");
const simulation = require("../lib/layer1_backtesting/l2l_simulation");
const { verifyPackageFiles, findManifest } = require("./build_usd_25f_v12_phase22_results");

const ROOT = path.join(__dirname, "..");
const OUT_PATH = "data/usd-layer1-inputs/usd-25f-v12-l2l-expanded-grid-v1.json";
const LEVELS_PATH = "data/l2l-levels.json";
const SNAPSHOT_PATH = "data/usd-layer1-backtester/level-snapshots/l2l-levels-2026-10-04T16-14-19Z.json";
const INDEX_PATH = "data/usd-layer1-backtester/level-snapshots/index.json";
const EXECUTABLE_PATH = "data/usd-layer1-inputs/usd-25f-intended-executable-v12.json";
/** The accepted Phase 22 package manifest digest: the same pin the private preview authorisation carries. */
const MANIFEST_PIN = "20640f6b4241f448b0a413ac56a550d648daea591c7bffc60811e38eadea0f08";
const BUILT_ON = "2026-12-27";

const LANES = Object.freeze([
  Object.freeze({ key: "EURUSD", label: "EUR/USD", ladder_symbol: "EURUSD" }),
  Object.freeze({ key: "XAUUSD", label: "XAU/USD", ladder_symbol: "XAUUSD" }),
  Object.freeze({ key: "NAS100", label: "NAS100", ladder_symbol: "US100.cash" }),
  Object.freeze({ key: "BTCUSD", label: "BTC/USD", ladder_symbol: "BTCUSD" })
]);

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

/** The two seeds and the spacing of one instrument, read from a level list and checked against itself. */
function anchorsOf(instrument, fileLabel) {
  const levels = Array.isArray(instrument.levels) ? instrument.levels : [];
  const seeds = levels.filter((level) => level.role === "seed").map((level) => Number(level.price));
  const derived = levels.filter((level) => level.role !== "seed");
  const spacings = Array.from(
    new Set(derived.map((level) => Number(level.spacing_price)).filter((value) => Number.isFinite(value) && value > 0))
  );
  if (seeds.length !== 2) throw new Error(`${fileLabel}: ${instrument.symbol} carries ${seeds.length} seed levels, expected 2`);
  if (spacings.length !== 1) throw new Error(`${fileLabel}: ${instrument.symbol} carries ${spacings.length} spacings, expected 1`);
  const anchorLow = Math.min(...seeds);
  const anchorHigh = Math.max(...seeds);
  const spacing = spacings[0];
  const measured = round(anchorHigh - anchorLow, 10);
  if (Math.abs(measured - spacing) > 1e-9) {
    throw new Error(`${fileLabel}: ${instrument.symbol} spacing ${spacing} is not the distance between its seeds (${measured})`);
  }
  // Every generated rung must sit an integer number of steps from the lower seed at that spacing, and none may
  // carry a different anchor pair: a rung that fails either test is a different grid, not this one.
  const steps = derived.map((level) => {
    const step = Math.round((Number(level.price) - anchorLow) / spacing);
    if (Math.abs(anchorLow + step * spacing - Number(level.price)) > Math.abs(spacing) * 1e-6) {
      throw new Error(`${fileLabel}: ${instrument.symbol} rung ${level.price} is not an integer step from the seeds at ${spacing}`);
    }
    if (level.anchor_low !== undefined && Math.abs(Number(level.anchor_low) - anchorLow) > 1e-9) {
      throw new Error(`${fileLabel}: ${instrument.symbol} rung ${level.price} was measured from another anchor low`);
    }
    if (level.anchor_high !== undefined && Math.abs(Number(level.anchor_high) - anchorHigh) > 1e-9) {
      throw new Error(`${fileLabel}: ${instrument.symbol} rung ${level.price} was measured from another anchor high`);
    }
    return step;
  });
  return { anchorLow, anchorHigh, spacing, steps, seedSteps: [0, 1], count: levels.length };
}

function instrumentOf(document, ladderSymbol) {
  return (document.instruments || []).find((row) => row.symbol === ladderSymbol) || null;
}

/**
 * Walk the private tapes of the window and measure the price envelope each lane actually traded.
 *
 * Only the extremes, the counts and the dates are kept: no bar, quote or tick leaves this function.
 */
function measureEnvelope({ packageDir, dates }) {
  const envelopes = {};
  for (const lane of LANES) {
    const dir = path.join(packageDir, "m5-tapes", lane.key);
    const facts = {
      sessions_scanned: dates.length,
      sessions_with_a_tape: 0,
      sessions_closed: [],
      sessions_missing_a_tape: [],
      bars: 0,
      low: null,
      high: null,
      point: null,
      digits: null,
      broker_symbol: lane.ladder_symbol
    };
    for (const date of dates) {
      const file = path.join(dir, `${date}.json`);
      if (!fs.existsSync(file)) {
        facts.sessions_missing_a_tape.push(date);
        continue;
      }
      const tape = readJson(file);
      if (tape.point !== undefined) facts.point = tape.point;
      if (tape.digits !== undefined) facts.digits = tape.digits;
      if (tape.status !== "ok" || !Array.isArray(tape.m5) || tape.m5.length === 0) {
        facts.sessions_closed.push({ date, status: tape.status === undefined ? null : tape.status });
        continue;
      }
      facts.sessions_with_a_tape += 1;
      for (const bar of tape.m5) {
        facts.bars += 1;
        if (facts.low === null || bar.bid.low < facts.low.price) facts.low = { price: bar.bid.low, date };
        if (facts.high === null || bar.ask.high > facts.high.price) facts.high = { price: bar.ask.high, date };
      }
    }
    envelopes[lane.key] = facts;
  }
  return envelopes;
}

/** The integer step range that covers an envelope with one further rung each way. */
function extensionRange({ anchorLow, spacing, archivedSteps, envelope }) {
  const archivedMin = Math.min(...archivedSteps);
  const archivedMax = Math.max(...archivedSteps);
  const stepAtLow = Math.floor((envelope.low.price - anchorLow) / spacing);
  const stepAtHigh = Math.ceil((envelope.high.price - anchorLow) / spacing);
  const first = Math.min(archivedMin, stepAtLow) - 1;
  const last = Math.max(archivedMax, stepAtHigh) + 1;
  return { first, last, stepAtLow, stepAtHigh, archivedMin, archivedMax };
}

function archivedLevelCount(snapshot) {
  const out = {};
  for (const lane of LANES) {
    const doc = instrumentOf(snapshot, lane.ladder_symbol);
    out[lane.ladder_symbol] = doc ? doc.levels.length : 0;
  }
  return out;
}

/** One instrument's expanded grid: the same anchors, the same spacing, every integer step the range needs. */
function expandInstrument({ lane, snapshot, live, envelope, digits }) {
  const archivedDoc = instrumentOf(snapshot, lane.ladder_symbol);
  const liveDoc = instrumentOf(live, lane.ladder_symbol);
  if (!archivedDoc) throw new Error(`the archived snapshot carries no ${lane.ladder_symbol} ladder`);
  const archived = anchorsOf(archivedDoc, "archived snapshot");
  const liveAnchors = liveDoc ? anchorsOf(liveDoc, "live marking file") : null;
  if (liveAnchors) {
    if (Math.abs(liveAnchors.anchorLow - archived.anchorLow) > 1e-9 || Math.abs(liveAnchors.anchorHigh - archived.anchorHigh) > 1e-9) {
      throw new Error(`${lane.key}: the live marking file carries different anchors from the archived snapshot`);
    }
    if (Math.abs(liveAnchors.spacing - archived.spacing) > 1e-9) {
      throw new Error(`${lane.key}: the live marking file carries a different spacing from the archived snapshot`);
    }
  }
  if (!envelope.low || !envelope.high) throw new Error(`${lane.key}: the package carries no tape inside the window`);
  const snapshotSteps = new Set(archived.steps);
  const liveSteps = new Set(liveAnchors ? liveAnchors.steps : []);
  const recordedSteps = new Set(Array.from(snapshotSteps).concat(Array.from(liveSteps)));
  const recordedMin = Math.min(...recordedSteps, 0);
  const recordedMax = Math.max(...recordedSteps, 1);
  const range = extensionRange({
    anchorLow: archived.anchorLow,
    spacing: archived.spacing,
    archivedSteps: Array.from(recordedSteps),
    envelope
  });
  const levels = [];
  for (let step = range.first; step <= range.last; step += 1) {
    const price = round(archived.anchorLow + step * archived.spacing, digits);
    const origin =
      step === 0 || step === 1
        ? "seed"
        : snapshotSteps.has(step)
          ? "snapshot_rung"
          : liveSteps.has(step)
            ? "live_file_rung"
            : step < recordedMin || step > recordedMax
              ? "extended"
              : "gap_filled";
    levels.push({ step, price, origin });
  }
  const fullPrices = levels.map((row) => row.price);
  const halfPrices = reclaim.ladderFor(reclaim.RULES.documented_reclaim_3r, fullPrices);
  const halfGenerated = simulation.midpointLadder(fullPrices);
  if (JSON.stringify(halfGenerated) !== JSON.stringify(halfPrices)) {
    throw new Error(`${lane.key}: the rule module's midpoint grid and l2l_simulation's disagree`);
  }
  const archivedPrices = archivedDoc.levels.map((level) => Number(level.price));
  for (const price of archivedPrices) {
    if (!fullPrices.some((candidate) => Math.abs(candidate - price) < 1e-9)) {
      throw new Error(`${lane.key}: the expanded grid does not reproduce the archived rung ${price}`);
    }
  }
  return {
    key: lane.key,
    label: lane.label,
    ladder_symbol: lane.ladder_symbol,
    digits,
    point: envelope.point,
    anchors: { low: archived.anchorLow, high: archived.anchorHigh },
    spacing_price: archived.spacing,
    spacing_points: envelope.point ? Math.round(archived.spacing / envelope.point) : null,
    archived: {
      snapshot_file: path.basename(SNAPSHOT_PATH),
      snapshot_generated_at_utc: snapshot.generated_at_utc,
      rungs: archived.count,
      steps: { first: Math.min(...archived.steps, 0), last: Math.max(...archived.steps, 1) },
      rungs_in_live_marking_file: liveDoc ? liveDoc.levels.length : 0,
      steps_in_live_marking_file: Array.from(liveSteps).sort((a, b) => a - b),
      reproduced_from_anchors: true
    },
    recorded_grid: {
      note: "the union of the archived snapshot in force and the live marking file: the two grids the user has already marked or duplicated, both at the same anchors and the same spacing",
      first_step: recordedMin,
      last_step: recordedMax,
      rungs: levels.filter((row) => row.origin !== "gap_filled" && row.origin !== "extended").length
    },
    envelope: {
      source:
        "the private FTMO tick-rebuilt two-sided M5 tapes of the 521-session window: the lowest bid low and the highest ask high",
      sessions_scanned: envelope.sessions_scanned,
      sessions_with_a_tape: envelope.sessions_with_a_tape,
      sessions_closed: envelope.sessions_closed,
      sessions_missing_a_tape: envelope.sessions_missing_a_tape,
      bars: envelope.bars,
      low: envelope.low,
      high: envelope.high
    },
    extension: {
      first_step: range.first,
      last_step: range.last,
      step_at_the_low: range.stepAtLow,
      step_at_the_high: range.stepAtHigh,
      added_above_the_recorded_high: Math.max(0, range.last - recordedMax),
      added_below_the_recorded_low: Math.max(0, recordedMin - range.first),
      gap_steps_filled: levels.filter((row) => row.origin === "gap_filled").map((row) => row.step),
      extended_steps: levels.filter((row) => row.origin === "extended").map((row) => row.step)
    },
    counts: { full_rungs: levels.length, half_rungs: halfPrices.length },
    levels,
    half_levels: halfPrices
  };
}

function buildGrid({ packageDir, manifestPath } = {}) {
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
  const snapshot = readJson(repo(SNAPSHOT_PATH));
  const live = readJson(repo(LEVELS_PATH));
  const index = readJson(repo(INDEX_PATH));
  const executable = readJson(repo(EXECUTABLE_PATH));
  const dates = (executable.per_session || []).map((row) => row.date);
  const indexed = (index.snapshots || []).find((row) => row.file === path.basename(SNAPSHOT_PATH)) || null;
  const snapshotSha = sha256File(repo(SNAPSHOT_PATH));
  if (!indexed || indexed.sha256 !== snapshotSha) {
    throw new Error("the archived snapshot's digest does not match its own entry in level-snapshots/index.json");
  }
  const envelopes = measureEnvelope({ packageDir, dates });
  const instruments = {};
  for (const lane of LANES) {
    const envelope = envelopes[lane.key];
    instruments[lane.key] = expandInstrument({
      lane,
      snapshot,
      live,
      envelope,
      digits: envelope.digits === null ? 5 : envelope.digits
    });
  }
  const totals = {
    full_rungs: Object.values(instruments).reduce((total, row) => total + row.counts.full_rungs, 0),
    half_rungs: Object.values(instruments).reduce((total, row) => total + row.counts.half_rungs, 0)
  };
  return {
    schema_version: "usd-l1-usd-25f-l2l-expanded-grid-v1",
    built_on: BUILT_ON,
    research_only: true,
    builder: "scripts/build_usd_25f_v12_l2l_expanded_grid.js [--check] --package <dir> [--manifest <file>]",
    purpose:
      "the mechanical extension of the four user-marked L2L ladders across the whole 521-session execution window: the same two anchors and the same spacing, every integer step that covers the window's recorded price range plus one rung of headroom each way, and the half grid as the midpoint of every adjacent pair",
    authority:
      "research only: no rule approved, no PA-1 signed, no trade placed, no edge claimed; the generated rungs are arithmetic on the two hand-marked seeds and are never represented as historically archived marks",
    instruction: {
      given_on: "2026-12-27",
      quoted:
        "The 22 archived L2L levels are not the limits of the trading range. Read the existing user-marked anchors and established grid spacing, mechanically extend the original grid upwards and downwards to cover every historical trading session, including sufficient levels beyond price for entry and target calculations, and generate Half L2L levels using the existing midpoint methodology. Do not change the original spacing, re-anchor to historical outcomes or optimise the grid."
    },
    source: {
      l2l_levels: { path: LEVELS_PATH, sha256: sha256File(repo(LEVELS_PATH)), marked_by: live.marked_by || null },
      archived_snapshot: {
        path: SNAPSHOT_PATH,
        sha256: snapshotSha,
        generated_at_utc: snapshot.generated_at_utc,
        levels_per_instrument: archivedLevelCount(snapshot)
      },
      level_snapshot_index: { path: INDEX_PATH, sha256: sha256File(repo(INDEX_PATH)) },
      executable_record: { path: EXECUTABLE_PATH, sha256: sha256File(repo(EXECUTABLE_PATH)) },
      package: {
        manifest_sha256: manifestSha,
        manifest_pin: MANIFEST_PIN,
        files_verified: packageFiles.files_verified,
        files_listed: packageFiles.manifest_files,
        private_copy:
          "the tapes are a private local research copy under the Data Gatherer's .local store; no bar, quote or tick is committed, published or copied here"
      },
      window: { first_session: dates[0], last_session: dates[dates.length - 1], sessions: dates.length }
    },
    method: {
      arithmetic:
        "price(step) = anchor_low + step * spacing, rounded to the instrument's own digits; step 0 is the lower hand-marked seed and step 1 the upper one",
      anchors:
        "the two hand-marked seed levels of each instrument, read from the archived snapshot in force for the 41 eligible sessions and checked to agree with the live marking file",
      spacing: "the `spacing_price` each generated rung already carries, which equals the distance between the two seeds",
      range:
        "from one rung below the lowest of (the lowest rung already recorded, the rung at the window's lowest bid low) to one rung above the highest of (the highest rung already recorded, the rung at the window's highest ask high): the grid the user has already marked is never narrowed and a full rung of headroom exists beyond price on both sides for an entry and its next-line target",
      half_grid:
        "the midpoint of every adjacent pair of the full grid, merged and sorted by l2l_reclaim.ladderFor('levels_plus_midpoints'), cross-checked against l2l_simulation.midpointLadder",
      recorded_grid:
        "the union of the archived snapshot in force for the 41 eligible sessions and the live marking file, which carry the same two seeds and the same spacing",
      not_done: [
        "no spacing changed: every rung is at the archived spacing_price",
        "no re-anchoring: the two hand-marked seeds are the anchors of every rung",
        "no optimisation: the extension is a function of the recorded price range and the recorded grid alone, never of any outcome",
        "no rung is presented as a historically archived mark: `origin` keeps seed, snapshot_rung, live_file_rung, gap_filled and extended apart"
      ],
      gap_or_absence: {
        market_data_gap:
          "a session whose tape is recorded closed (status empty, zero ticks) or whose tape file is absent is a market-data or market-calendar gap; it is named in `envelope.sessions_closed` and `envelope.sessions_missing_a_tape` and no level is generated to hide it",
        grid_coverage_gap:
          "a step that the archived snapshot and the live marking file never produced, between two rungs they did produce, is a missing rung of the grid rather than a missing market: it is listed in `extension.gap_steps_filled` and generated at the established spacing"
      }
    },
    instruments,
    totals,
    not_claimed: [
      "that a generated rung was marked or archived before any session it prices: the anchors are dated 2026-10-03/04 and the extension is arithmetic on them",
      "that the extended grid is a re-anchored or re-spaced ladder: the two seeds and the spacing are the archived ones, unchanged",
      "that one grid is optimal for the window: nothing was fitted, selected or compared against outcomes",
      "that a price beyond the recorded envelope would have been covered: the envelope is the window's own recorded bid low and ask high",
      "that the sealed version 12 record, its seal, the four-condition report, the archived snapshot or the live marking file changed: they are byte-identical"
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
      "--package <dir> (or USD25F_PHASE22_PACKAGE) is required: the price envelope is measured on the private tapes, which are never committed\n"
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
  const grid = buildGrid({ packageDir, manifestPath });
  const text = `${JSON.stringify(grid, null, 2)}\n`;
  const target = repo(OUT_PATH);
  if (check) {
    const current = fs.existsSync(target) ? fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n") : "";
    if (current !== text) {
      process.stderr.write(`drift ${OUT_PATH}; rerun node scripts/build_usd_25f_v12_l2l_expanded_grid.js --package <dir>\n`);
      return 1;
    }
    process.stdout.write(`unchanged ${OUT_PATH}\n`);
    return 0;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, text, "utf8");
  process.stdout.write(
    `wrote ${OUT_PATH} (sha256 ${sha256Text(text)})\n` +
      LANES.map((lane) => {
        const row = grid.instruments[lane.key];
        return `  ${lane.key}: anchors ${row.anchors.low}/${row.anchors.high} at ${row.spacing_price}, steps ${row.extension.first_step} to ${row.extension.last_step}, ${row.counts.full_rungs} full rungs and ${row.counts.half_rungs} half rungs; envelope ${row.envelope.low.price} (${row.envelope.low.date}) to ${row.envelope.high.price} (${row.envelope.high.date}); ${row.extension.gap_steps_filled.length} gap steps filled, ${row.extension.extended_steps.length} extended`;
      }).join("\n") +
      "\n"
  );
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = {
  OUT_PATH,
  BUILT_ON,
  MANIFEST_PIN,
  LANES,
  anchorsOf,
  measureEnvelope,
  extensionRange,
  expandInstrument,
  buildGrid,
  main
};

