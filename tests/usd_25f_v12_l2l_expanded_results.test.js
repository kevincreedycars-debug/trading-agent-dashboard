"use strict";

/**
 * The four expanded-grid L2L runs and the matched-session comparison.
 *
 * The private tapes the runs executed on are never committed. These tests hold the artefact to itself, to the sealed
 * records and committed artefacts it reads, and to the rule module: every tally is recomputed from the paths the
 * artefact publishes, and the 41-session historical results it must preserve are checked to be untouched.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const RESULTS_PATH = path.join(ROOT, "data/usd-layer1-inputs/usd-25f-v12-direction-filtered-l2l-v1.json");
const GRID_PATH = path.join(ROOT, "data/usd-layer1-inputs/usd-25f-v12-l2l-expanded-grid-v1.json");
const PHASE22_PATH = path.join(ROOT, "data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json");
const EXECUTABLE_PATH = path.join(ROOT, "data/usd-layer1-inputs/usd-25f-intended-executable-v12.json");
const EXPORT_PATH = path.join(ROOT, "data/usd-layer1-inputs/usd-llm-challenger-v2-assessment-export.json");
const BUILDER = path.join(ROOT, "scripts/build_usd_25f_v12_l2l_expanded_results.js");

const results = JSON.parse(fs.readFileSync(RESULTS_PATH, "utf8"));
const grid = JSON.parse(fs.readFileSync(GRID_PATH, "utf8"));
const phase22 = JSON.parse(fs.readFileSync(PHASE22_PATH, "utf8"));
const executable = JSON.parse(fs.readFileSync(EXECUTABLE_PATH, "utf8"));
const exportDoc = JSON.parse(fs.readFileSync(EXPORT_PATH, "utf8"));
const sha256 = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const RULES = ["documented_reclaim_5r", "documented_reclaim_3r"];
const LANES = ["EURUSD", "XAUUSD", "NAS100", "BTCUSD"];
const sourceOf = (role) => results.sources.find((row) => row.role === role);

test("the artefact names its four runs, quotes the instruction and pins every record it reads", () => {
  assert.equal(results.schema_version, "usd-25f-v12-direction-filtered-l2l-v1");
  assert.equal(results.research_only, true);
  assert.equal(results.built_on, "2026-12-27");
  assert.match(results.purpose, /standalone Full L2L 5R/);
  assert.match(results.instruction.quoted, /Programmatic 25-factor direction-filtered Full L2L 5R/);
  assert.match(results.instruction.quoted, /Do not represent reconstructed levels as historically archived marks/);
  assert.equal(results.direction_filter.rule, "engine_direction_side_rule_v1");
  assert.match(results.direction_filter.armed_direction, /BULLISH dollar call arms the short side/);
  assert.equal(results.expanded_grid.path, "data/usd-layer1-inputs/usd-25f-v12-l2l-expanded-grid-v1.json");
  assert.equal(results.expanded_grid.sha256, sha256(GRID_PATH));
  assert.equal(results.source.executable_record.sha256, sha256(EXECUTABLE_PATH));
  assert.equal(results.source.v2_assessment_export.sha256, sha256(EXPORT_PATH));
  assert.equal(results.source.phase22_artefact.sha256, sha256(PHASE22_PATH));
  assert.equal(results.source.package.manifest_pin, "20640f6b4241f448b0a413ac56a550d648daea591c7bffc60811e38eadea0f08");
  assert.deepEqual(results.source.window, { first_session: "2024-12-02", last_session: "2026-11-30", sessions: 521 });
  assert.equal(results.source.rule.arming, "first_per_pair");
});

test("the four runs are published: standalone and direction-filtered, each rule, pooled and per market", () => {
  const primary = sourceOf("primary");
  const standalone = sourceOf("standalone");
  assert.ok(primary && standalone, "both sources exist");
  assert.equal(results.sources.length, 2);
  assert.equal(primary.key, "engine_direction");
  assert.equal(standalone.key, "standalone_expanded");
  assert.equal(standalone.direction, "both");
  assert.equal(primary.sessions.tested, 109, "the engine's own 109 calls");
  assert.equal(primary.sessions.blocked_with_a_direction, 1, "the one blocked morning with a band is not a call");
  assert.equal(standalone.sessions.tested, 521);
  for (const source of [primary, standalone]) {
    for (const ruleId of RULES) {
      const rule = source.rules[ruleId];
      assert.equal(rule.rule.id, ruleId);
      assert.equal(rule.rule.version, "l2l-reclaim-backtest-v1");
      assert.deepEqual(Object.keys(rule.markets).sort(), LANES.slice().sort());
      for (const key of LANES) assert.ok(Array.isArray(rule.markets[key].paths), `${source.key} ${ruleId} ${key} paths`);
      const pooled = rule.pooled;
      assert.equal(pooled.sessions_tested, source.sessions.tested);
      assert.equal(pooled.market_sessions_tested, source.sessions.tested * 4);
    }
  }
  assert.equal(primary.rules.documented_reclaim_5r.pooled.orders, 375);
  assert.equal(primary.rules.documented_reclaim_5r.pooled.filled, 345);
  assert.equal(primary.rules.documented_reclaim_5r.pooled.win_rate_pct, 15.65);
  assert.equal(primary.rules.documented_reclaim_5r.pooled.r_net_total, 29.3742);
  assert.equal(primary.rules.documented_reclaim_3r.pooled.orders, 420);
  assert.equal(primary.rules.documented_reclaim_3r.pooled.filled, 364);
  assert.equal(standalone.rules.documented_reclaim_5r.pooled.orders, 1826);
  assert.equal(standalone.rules.documented_reclaim_5r.pooled.filled, 1712);
  assert.equal(standalone.rules.documented_reclaim_5r.pooled.r_net_total, -180.8295);
  assert.equal(standalone.rules.documented_reclaim_3r.pooled.orders, 2022);
  assert.equal(typeof standalone.rules.documented_reclaim_5r.pooled.mean_r, "number");
});

test("every tally recomputes from the paths the artefact publishes, and the curve ends where the R total says", () => {
  for (const source of results.sources) {
    for (const ruleId of RULES) {
      const pooled = source.rules[ruleId].pooled;
      const counts = { target: 0, stop: 0, open: 0, no_fill: 0 };
      let orders = 0;
      let filled = 0;
      for (const key of LANES) {
        const block = source.rules[ruleId].markets[key];
        const local = { target: 0, stop: 0, open: 0, no_fill: 0 };
        for (const path of block.paths) {
          local[path.outcome] += 1;
          counts[path.outcome] += 1;
        }
        orders += block.paths.length;
        assert.equal(block.orders, block.paths.length, `${source.key} ${ruleId} ${key}: orders count the paths`);
        assert.equal(block.filled, block.paths.filter((p) => p.filled === true).length);
        assert.equal(block.target, local.target);
        assert.equal(block.stop, local.stop);
        assert.equal(block.open, local.open);
        assert.equal(block.no_fill, local.no_fill);
        assert.equal(block.equity_curve.length, block.filled, `${source.key} ${ruleId} ${key}: one curve step per filled path`);
        filled += block.filled;
      }
      assert.equal(pooled.orders, orders, `${source.key} ${ruleId}: pooled orders`);
      assert.equal(pooled.filled, filled, `${source.key} ${ruleId}: pooled filled`);
      assert.deepEqual({ target: pooled.target, stop: pooled.stop, open: pooled.open, no_fill: pooled.no_fill }, counts);
      assert.equal(pooled.equity_curve.length, pooled.filled);
      const last = pooled.equity_curve[pooled.equity_curve.length - 1];
      assert.equal(last.trade, pooled.filled);
      assert.ok(Math.abs(last.equity_units - (100 + pooled.r_net_total)) < 1e-6, `${source.key} ${ruleId}: curve end`);
      const total = pooled.equity_curve.reduce((sum, point) => sum + point.r_net, 0);
      assert.ok(Math.abs(total - pooled.r_net_total) < 1e-3, `${source.key} ${ruleId}: the curve sums to the R total`);
    }
  }
});

test("the expanded test is a retrospective fixed-grid reconstruction and the 41-session results are preserved", () => {
  const recon = results.reconstruction;
  assert.equal(recon.label, "retrospective fixed-grid reconstruction");
  assert.equal(recon.sessions_before_the_anchors, 480);
  assert.equal(recon.sessions_from_the_snapshot_on, 41);
  assert.equal(recon.first_session_after_the_anchors, "2026-10-05");
  assert.equal(recon.anchors.snapshot_generated_at_utc, "2026-10-04T16:14:19Z");
  assert.match(recon.statement, /never represented as historically archived marks/);
  const preserved = recon.preserved_historical_results;
  assert.equal(preserved.path, "data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json");
  assert.equal(preserved.sha256, sha256(PHASE22_PATH));
  assert.deepEqual(preserved.arms, phase22.headline.l2l.primary);
  assert.equal(preserved.eligible_sessions, 41);
  assert.match(preserved.note, /never added together/);
  const primary = sourceOf("primary");
  assert.notEqual(primary.rules.documented_reclaim_5r.pooled.orders, phase22.headline.l2l.primary.documented_reclaim_5r.orders);
  for (const key of LANES) {
    const origins = new Set(grid.instruments[key].levels.map((level) => level.origin));
    assert.ok(origins.has("extended") && origins.has("snapshot_rung"), `${key}: origins are kept apart`);
  }
});

test("the matched-session comparison runs Astra V2's 64 assessments and the engine on one grid and one mechanics", () => {
  const matched = results.matched_sessions;
  assert.equal(matched.sessions, 64);
  assert.equal(matched.balanced_primary, 54);
  assert.equal(matched.session_rows.length, 64);
  assert.equal(matched.arming, "first_per_pair");
  assert.deepEqual(matched.side_of_direction, { BULLISH: "short", BEARISH: "long" });
  assert.equal(matched.source.v2_assessment_export.sha256, sha256(EXPORT_PATH));
  const arms = Object.keys(matched.arms).sort();
  assert.deepEqual(arms, ["astra_directional", "astra_trade", "engine_directional", "engine_trade"]);
  for (const id of arms) {
    for (const ruleId of RULES) {
      const pooled = matched.arms[id].rules[ruleId].pooled;
      assert.equal(pooled.sessions_tested, 64, `${id} ${ruleId}: all 64 sessions are the denominator`);
      assert.equal(matched.headline[id][ruleId === "documented_reclaim_5r" ? "five_r" : "three_r"].orders, pooled.orders);
      assert.equal(matched.arms[id].rules[ruleId].markets.EURUSD.paths, undefined, "no path list is carried for a matched arm");
    }
  }
  const bySession = new Map(matched.session_rows.map((row) => [row.date, row]));
  for (const row of exportDoc.per_session) {
    const match = bySession.get(row.date);
    assert.ok(match, `${row.session_id} (${row.date}) is in the exchange row`);
    assert.equal(match.engine_direction, row.direction);
    assert.equal(match.engine_trade, row.trade === true);
    assert.equal(match.astra_direction, row.challenger.direction);
    assert.equal(match.astra_trade, row.challenger.trade === true);
    assert.ok(["BULLISH", "BEARISH", "NO_CALL"].includes(match.astra_direction));
  }
  assert.equal(matched.session_rows.filter((row) => row.astra_direction === "NO_CALL").length, 17);
  assert.equal(matched.session_rows.filter((row) => row.astra_trade === true).length, 13);
  assert.equal(matched.session_rows.filter((row) => row.engine_trade === true).length, 10);
  // A NO_CALL arms nothing: the Astra directional arm has fewer orders than the engine's on the same sessions.
  assert.ok(
    matched.arms.astra_directional.rules.documented_reclaim_5r.pooled.orders <
      matched.arms.engine_directional.rules.documented_reclaim_5r.pooled.orders
  );
});

test("no tape, bar or private path travelled into the artefact, and the builder needs the package", () => {
  const text = fs.readFileSync(RESULTS_PATH, "utf8");
  assert.doesNotMatch(text, /m5-tapes/);
  assert.doesNotMatch(text, /\.local[\\/]/);
  assert.doesNotMatch(text, /"bid"\s*:/);
  assert.match(results.source.package.private_copy, /never committed|no bar, quote or tick/);
  // The three recorded closures are counted as refusals, not filled.
  assert.deepEqual(results.coverage.sessions_closed.XAUUSD, ["2025-04-18", "2026-04-03"]);
  assert.deepEqual(results.coverage.sessions_closed.NAS100, ["2025-04-18"]);
  const standalone = sourceOf("standalone");
  for (const ruleId of RULES) {
    assert.ok((standalone.rules[ruleId].refusals.by_code.session_closed || 0) > 0, "a closure is refused, never filled");
  }
  assert.ok(executable.per_session.length === 521);
  const refused = spawnSync(process.execPath, [BUILDER], {
    encoding: "utf8",
    env: { ...process.env, USD25F_PHASE22_PACKAGE: "" }
  });
  assert.equal(refused.status, 2);
  assert.match(refused.stderr, /--package/);
  assert.ok(Array.isArray(results.limits) && results.limits.length >= 5);
  assert.ok(results.not_claimed.some((line) => /never represented|historical mark/i.test(line)));
});
