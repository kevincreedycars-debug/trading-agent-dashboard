"use strict";

/**
 * The expanded historical L2L grid.
 *
 * The price envelope is measured on the private tapes, which are never committed; the grid artefact carries the
 * envelope, the counts and the digests only. These tests hold it to the committed anchors, to the archived rungs and
 * to the arithmetic the instruction names: the same spacing, no re-anchor, no optimisation, and the half grid as the
 * midpoint of every adjacent pair.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");

const reclaim = require("../lib/layer1_backtesting/l2l_reclaim");

const ROOT = path.join(__dirname, "..");
const GRID_PATH = path.join(ROOT, "data/usd-layer1-inputs/usd-25f-v12-l2l-expanded-grid-v1.json");
const SNAPSHOT_PATH = path.join(ROOT, "data/usd-layer1-backtester/level-snapshots/l2l-levels-2026-10-04T16-14-19Z.json");
const LEVELS_PATH = path.join(ROOT, "data/l2l-levels.json");
const INDEX_PATH = path.join(ROOT, "data/usd-layer1-backtester/level-snapshots/index.json");
const EXECUTABLE_PATH = path.join(ROOT, "data/usd-layer1-inputs/usd-25f-intended-executable-v12.json");
const BUILDER = path.join(ROOT, "scripts/build_usd_25f_v12_l2l_expanded_grid.js");

const grid = JSON.parse(fs.readFileSync(GRID_PATH, "utf8"));
const snapshot = JSON.parse(fs.readFileSync(SNAPSHOT_PATH, "utf8"));
const live = JSON.parse(fs.readFileSync(LEVELS_PATH, "utf8"));
const sha256 = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const LANES = [
  ["EURUSD", "EURUSD"],
  ["XAUUSD", "XAUUSD"],
  ["NAS100", "US100.cash"],
  ["BTCUSD", "BTCUSD"]
];
const documentOf = (doc, symbol) => doc.instruments.find((row) => row.symbol === symbol);

test("the grid names what it is, quotes the instruction and pins every committed record it reads", () => {
  assert.equal(grid.schema_version, "usd-l1-usd-25f-l2l-expanded-grid-v1");
  assert.equal(grid.research_only, true);
  assert.equal(grid.built_on, "2026-12-27");
  assert.match(grid.purpose, /mechanical/i);
  assert.match(grid.instruction.quoted, /mechanically extend the original grid/);
  assert.match(grid.instruction.quoted, /Do not change the original spacing/);
  assert.equal(grid.source.l2l_levels.sha256, sha256(LEVELS_PATH));
  assert.equal(grid.source.archived_snapshot.sha256, sha256(SNAPSHOT_PATH));
  assert.equal(grid.source.level_snapshot_index.sha256, sha256(INDEX_PATH));
  assert.equal(grid.source.executable_record.sha256, sha256(EXECUTABLE_PATH));
  const indexed = JSON.parse(fs.readFileSync(INDEX_PATH, "utf8")).snapshots[0];
  assert.equal(grid.source.archived_snapshot.sha256, indexed.sha256, "the snapshot still matches its own index entry");
  assert.equal(grid.source.archived_snapshot.generated_at_utc, "2026-10-04T16:14:19Z");
  assert.deepEqual(grid.source.window, { first_session: "2024-12-02", last_session: "2026-11-30", sessions: 521 });
  assert.equal(grid.source.package.manifest_pin, "20640f6b4241f448b0a413ac56a550d648daea591c7bffc60811e38eadea0f08");
});

test("no bar, quote, tick or private path travelled into the artefact", () => {
  const text = fs.readFileSync(GRID_PATH, "utf8");
  assert.ok(fs.statSync(GRID_PATH).size < 200 * 1024, "the grid is arithmetic and envelopes, not a tape");
  assert.doesNotMatch(text, /m5-tapes/);
  assert.doesNotMatch(text, /\.local[\\/]/);
  assert.doesNotMatch(text, /"bid"\s*:/);
  assert.doesNotMatch(text, /"ask"\s*:/);
  assert.match(grid.source.package.private_copy, /never committed|no bar, quote or tick/);
});

test("every rung is the archived anchor and spacing, and every archived rung is reproduced", () => {
  for (const [key, symbol] of LANES) {
    const row = grid.instruments[key];
    const archived = documentOf(snapshot, symbol);
    const seeds = archived.levels.filter((level) => level.role === "seed").map((level) => Number(level.price));
    const spacing = archived.levels.find((level) => level.spacing_price !== undefined).spacing_price;
    assert.equal(row.anchors.low, Math.min(...seeds), `${key} anchor low`);
    assert.equal(row.anchors.high, Math.max(...seeds), `${key} anchor high`);
    assert.equal(row.spacing_price, spacing, `${key} keeps the archived spacing`);
    assert.ok(
      Math.abs(row.anchors.high - row.anchors.low - row.spacing_price) < 1e-9,
      `${key}: spacing is still the seed distance`
    );
    row.levels.forEach((level, index) => {
      if (index > 0) assert.equal(level.step, row.levels[index - 1].step + 1, `${key} step ${level.step} is consecutive`);
      const expected = Number((row.anchors.low + level.step * row.spacing_price).toFixed(row.digits));
      assert.equal(level.price, expected, `${key} rung ${level.step} is the archived arithmetic`);
      assert.ok(["seed", "snapshot_rung", "live_file_rung", "gap_filled", "extended"].includes(level.origin));
    });
    // The 22 rungs of the snapshot in force are all present, at their own prices and not as `extended`.
    for (const level of archived.levels) {
      const match = row.levels.find((candidate) => Math.abs(candidate.price - Number(level.price)) < 1e-9);
      assert.ok(match, `${key}: the archived rung ${level.price} is reproduced`);
      assert.ok(match.origin === "seed" || match.origin === "snapshot_rung", `${key}: ${level.price} keeps its archived provenance`);
    }
    // The live marking file's own anchors agree with the snapshot's.
    const liveRow = documentOf(live, symbol);
    const liveSeeds = liveRow.levels.filter((level) => level.role === "seed").map((level) => Number(level.price));
    assert.deepEqual(liveSeeds.slice().sort((a, b) => a - b), seeds.slice().sort((a, b) => a - b), `${key} live seeds`);
    assert.equal(
      row.recorded_grid.rungs,
      row.levels.filter((candidate) => candidate.origin !== "gap_filled" && candidate.origin !== "extended").length
    );
  }
});

test("the grid extends past everything the window traded, with a rung of headroom each way", () => {
  for (const [key] of LANES) {
    const row = grid.instruments[key];
    const lowRung = row.levels[0];
    const highRung = row.levels[row.levels.length - 1];
    assert.ok(lowRung.price < row.envelope.low.price, `${key}: the lowest rung sits below the window's lowest bid low`);
    assert.ok(highRung.price > row.envelope.high.price, `${key}: the highest rung sits above the window's highest ask high`);
    assert.ok(row.levels[1].price < row.envelope.low.price, `${key}: one full rung of headroom below price`);
    assert.ok(row.levels[row.levels.length - 2].price > row.envelope.high.price, `${key}: one full rung of headroom above price`);
    assert.ok(row.extension.first_step < row.extension.step_at_the_low, `${key}: extended below the envelope's step`);
    assert.ok(row.extension.last_step > row.extension.step_at_the_high, `${key}: extended above the envelope's step`);
    assert.ok(
      row.extension.first_step <= row.archived.steps.first && row.extension.last_step >= row.archived.steps.last,
      `${key}: never narrower than the archived grid`
    );
    assert.equal(
      row.extension.first_step,
      Math.min(row.recorded_grid.first_step, row.extension.step_at_the_low) - 1,
      `${key}: one rung below the outer of the recorded low and the envelope's step`
    );
    assert.equal(
      row.extension.last_step,
      Math.max(row.recorded_grid.last_step, row.extension.step_at_the_high) + 1,
      `${key}: one rung above the outer of the recorded high and the envelope's step`
    );
    assert.equal(row.envelope.sessions_scanned, 521);
    assert.equal(
      row.envelope.sessions_with_a_tape + row.envelope.sessions_closed.length + row.envelope.sessions_missing_a_tape.length,
      521
    );
  }
  // The three recorded closures are named, not filled: two on gold and one on Nasdaq.
  assert.deepEqual(grid.instruments.XAUUSD.envelope.sessions_closed.map((row) => row.date), ["2025-04-18", "2026-04-03"]);
  assert.deepEqual(grid.instruments.NAS100.envelope.sessions_closed.map((row) => row.date), ["2025-04-18"]);
  assert.deepEqual(grid.instruments.EURUSD.envelope.sessions_closed, []);
  assert.deepEqual(grid.instruments.BTCUSD.envelope.sessions_missing_a_tape, []);
});

test("the half grid is the midpoint of every adjacent pair, by the rule module's own arithmetic", () => {
  for (const [key] of LANES) {
    const row = grid.instruments[key];
    const prices = row.levels.map((level) => level.price);
    const expected = reclaim.ladderFor(reclaim.RULES.documented_reclaim_3r, prices);
    assert.deepEqual(row.half_levels, expected, `${key}: the half grid is the rule module's`);
    assert.equal(row.counts.full_rungs, prices.length);
    assert.equal(row.counts.half_rungs, expected.length);
    assert.equal(row.counts.half_rungs, row.counts.full_rungs * 2 - 1, `${key}: every gap gains exactly one midpoint`);
  }
  assert.equal(grid.totals.full_rungs, 245);
  assert.equal(grid.totals.half_rungs, 486);
});

test("a missing rung and a missing market are kept apart, and the gap is filled at the same spacing", () => {
  const method = grid.method.gap_or_absence;
  assert.match(method.market_data_gap, /closed|absent/);
  assert.match(method.grid_coverage_gap, /never produced|missing rung/);
  const gapSteps = LANES.flatMap(([key]) => grid.instruments[key].extension.gap_steps_filled);
  assert.ok(gapSteps.length > 0, "the recorded grids carry holes that neither file filled");
  for (const [key] of LANES) {
    const row = grid.instruments[key];
    for (const step of row.extension.gap_steps_filled) {
      const rung = row.levels.find((level) => level.step === step);
      assert.equal(rung.origin, "gap_filled");
      assert.ok(
        step > row.recorded_grid.first_step && step < row.recorded_grid.last_step,
        "a gap sits inside the recorded grid, not beyond it"
      );
    }
  }
  assert.deepEqual(
    grid.method.not_done.map((line) => line.split(":")[0]),
    ["no spacing changed", "no re-anchoring", "no optimisation", "no rung is presented as a historically archived mark"]
  );
});

test("the builder refuses to run without the private package and never writes a grid from nothing", () => {
  const result = spawnSync(process.execPath, [BUILDER], {
    encoding: "utf8",
    env: { ...process.env, USD25F_PHASE22_PACKAGE: "" }
  });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /--package/);
});

