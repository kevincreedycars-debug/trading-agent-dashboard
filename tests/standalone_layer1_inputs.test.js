"use strict";

/**
 * Section 09's intake artefacts: the standalone Layer 1 results package, the ladder package and the same-date
 * comparison.
 *
 * The Data Gatherer's two four-asset 521-session packages are private and stay outside this repository; what is
 * committed is what they published, in the shape the section reads. These tests hold the three committed artefacts to
 * that: the four models and no USD arm in the results package, every published count recounted from the artefacts' own
 * per-morning rows, the direction folding and the zero flat band the package's own evaluate script uses, the two gates
 * kept apart on the same-date frame, the USD arm quoted from the committed USD comparison at its own digest, both
 * ladders recounted block by block from the ladder package's own per-trade rows (the 2026-12-29 5R/3R delivery), and
 * the pending-review statement that keeps those results off a final verdict until the open audits close.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const api = require("../backtester/assets/backtest-results-standalone-layer1");

const ROOT = path.join(__dirname, "..");
const USD_COMPARE = "data/usd-layer1-inputs/usd-l1-four-engine-comparison-v1.json";
const read = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8"));
const results = read("data/standalone-layer1-inputs/standalone-l1-results-v1.json");
const sameDate = read("data/standalone-layer1-inputs/standalone-l1-vs-usd-l1-v1.json");
const l2l = read("data/standalone-layer1-inputs/standalone-l1-l2l-v1.json");
const usdCompare = read(USD_COMPARE);

const MODELS = ["eur", "gold", "nq", "btc"];
const MARKET = { eur: "EURUSD", gold: "XAUUSD", nq: "NAS100", btc: "BTCUSD" };
const HARD = ["BULLISH", "BEARISH"];
const FOLD = { BULLISH: "BULLISH", BEARISH: "BEARISH", BULLISH_LEAN: "BULLISH", BEARISH_LEAN: "BEARISH",
  NO_CLEAR_BIAS: "NO_CALL" };
const COUNT_KEYS = ["mornings_in_frame", "records", "calls", "bullish", "bearish", "hit", "miss", "flat", "no_outcome",
  "no_call", "scored", "trade_approved"];
const RATE_KEYS = ["accuracy_pct", "wilson_lower_95_pct"];
const GATES = ["direction_matched", "trade_approved_and_direction_matched"];
const RULES = ["documented_reclaim_5r", "documented_reclaim_3r"];
const LADDER_KEYS = ["orders", "filled", "target", "stop", "open", "no_fill", "resolved", "win_rate_pct", "net_r",
  "max_drawdown_r", "max_drawdown_pct"];

const round = (value, digits) => Math.round(value * Math.pow(10, digits)) / Math.pow(10, digits);
/** The Wilson score 95 % lower bound, written out here so the test does not lean on the intake script's own copy. */
function wilson(hit, scored) {
  if (!(scored > 0)) return null;
  const z = 1.959963985;
  const p = hit / scored;
  const denom = 1 + (z * z) / scored;
  const centre = p + (z * z) / (2 * scored);
  const margin = z * Math.sqrt((p * (1 - p)) / scored + (z * z) / (4 * scored * scored));
  return round(Math.max(0, (centre - margin) / denom) * 100, 2);
}

const rowsOf = (model) => results.per_session.filter((row) => row.model === model);
const isCall = (row) => row.direction === "BULLISH" || row.direction === "BEARISH";
const onDates = (rows, dates) => { const set = new Set(dates); return rows.filter((row) => set.has(row.date)); };

/** One count object as the module's own `closed()` reads it, recounted from the rows it publishes. */
function recount(rows) {
  const calls = rows.filter(isCall);
  const hit = calls.filter((row) => row.outcome === "hit").length;
  const miss = calls.filter((row) => row.outcome === "miss").length;
  const scored = hit + miss;
  return {
    mornings_in_frame: rows.length, records: rows.length, calls: calls.length,
    bullish: calls.filter((row) => row.direction === "BULLISH").length,
    bearish: calls.filter((row) => row.direction === "BEARISH").length,
    hit, miss, flat: calls.filter((row) => row.outcome === "flat").length,
    no_outcome: calls.filter((row) => row.outcome === "no_outcome").length,
    no_call: rows.length - calls.length, scored,
    trade_approved: calls.filter((row) => row.trade_approved === true).length,
    accuracy_pct: scored > 0 ? round((hit / scored) * 100, 2) : null,
    wilson_lower_95_pct: wilson(hit, scored)
  };
}

function assertCounts(actual, expected, at) {
  for (const key of COUNT_KEYS) assert.equal(actual[key], expected[key], at + "/" + key);
  for (const key of RATE_KEYS) {
    const a = actual[key] === null || actual[key] === undefined ? null : actual[key];
    const b = expected[key] === null || expected[key] === undefined ? null : expected[key];
    if (a === null || b === null) { assert.equal(a, b, at + "/" + key); continue; }
    assert.ok(Math.abs(a - b) <= 0.02, at + "/" + key + ": " + a + " against " + b);
  }
}

test("the results package publishes four standalone models on the 521-morning frame and no USD arm", () => {
  assert.equal(results.schema_version, "standalone-l1-results-v1");
  assert.equal(results.research_only, true);
  assert.match(results.built_on, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(results.models.map((model) => model.id), MODELS);
  for (const model of results.models) {
    assert.equal(model.market, MARKET[model.id], model.id + " stands on its own market");
    assert.deepEqual(model.side_of, { BULLISH: "long", BEARISH: "short", BULLISH_LEAN: "long", BEARISH_LEAN: "short" });
    assert.ok(model.conviction.bands.length > 0, model.id + " declares its conviction bands");
    assert.ok(model.sources.length > 0 && model.sources.every((source) => /^[0-9a-f]{64}$/.test(source.sha256)));
  }
  // The package's own evaluate script compares signs with no dead band, so the flat band is zero on all four markets.
  assert.deepEqual(results.outcome_rules.flat_bands_pct, { EURUSD: 0, XAUUSD: 0, NAS100: 0, BTCUSD: 0 });
  assert.equal(Object.keys(results.outcome_rules.flat_bands_pct).length, 4);

  const dates = results.frames.full.dates;
  assert.equal(results.frames.full.sessions, 521);
  assert.equal(dates.length, 521);
  assert.equal(new Set(dates).size, 521, "no morning is carried twice");
  assert.deepEqual(results.directional.full.by_model && Object.keys(results.directional.full.by_model), MODELS);
  assert.equal(results.directional.full.by_model.usd, undefined, "no USD arm is published in the standalone package");
  for (const frame of Object.keys(results.directional)) {
    assert.equal(results.frames[frame].dates.length, results.directional[frame].sessions, frame + " counts its dates");
  }
  for (const model of MODELS) {
    const rows = rowsOf(model);
    assert.equal(rows.length, 521, model + " carries one row per morning");
    assert.deepEqual(rows.map((row) => row.date), dates, model + " rows are the frame's own dates, in order");
    assert.ok(rows.every((row) => row.market === MARKET[model] && row.model === model));
  }
  assert.equal(results.per_session.length, 521 * MODELS.length);
  assert.equal(results.limits.length > 0, true);
  assert.equal(results.not_claimed.length > 0, true);
});

test("every published directional count is the recount of the artefact's own per-morning rows", () => {
  for (const frame of Object.keys(results.directional)) {
    const dates = results.frames[frame].dates;
    for (const model of MODELS) {
      const published = results.directional[frame].by_model[model];
      assertCounts(published, recount(onDates(rowsOf(model), dates)), frame + "/" + model);
      assert.equal(published.scored, published.hit + published.miss, frame + "/" + model + ": scored = hit + miss");
      assert.equal(published.calls + published.no_call, published.records, frame + "/" + model + " closes");
      assert.equal(published.calls, published.hit + published.miss + published.flat + published.no_outcome);
    }
  }
});

test("a lean is a directional call and only a full call is trade_approved", () => {
  for (const model of MODELS) {
    const rows = rowsOf(model);
    for (const row of rows) {
      assert.equal(FOLD[row.direction_raw], row.direction, row.model + " " + row.date + " folds its own label");
      assert.equal(row.trade_approved, HARD.includes(row.direction_raw), row.model + " " + row.date + " approves a full call only");
      assert.equal(row.band.length > 0, isCall(row), row.model + " " + row.date + " carries a band only on a call");
      assert.equal(row.outcome === "no_call", !isCall(row), row.model + " " + row.date + " abstains exactly when it made no call");
    }
    const calls = rows.filter(isCall);
    assert.equal(calls.filter((row) => row.trade_approved).length, calls.filter((row) => HARD.includes(row.direction_raw)).length);
    assert.ok(calls.some((row) => /_LEAN$/.test(row.direction_raw)), model + " leans are counted inside its calls");
  }
});

test("each morning's outcome follows from the move on the model's own side, with no flat band", () => {
  for (const model of results.models) {
    const rows = rowsOf(model.id);
    const band = results.outcome_rules.flat_bands_pct[model.market];
    for (const row of rows) {
      if (!isCall(row)) { assert.equal(row.outcome, "no_call"); continue; }
      if (row.move_pct === null) { assert.equal(row.outcome, "no_outcome", row.model + " " + row.date); continue; }
      const onSide = model.side_of[row.direction] === "long" ? row.move_pct : -row.move_pct;
      const expected = onSide > band ? "hit" : onSide < -band ? "miss" : "flat";
      assert.equal(row.outcome, expected, row.model + " " + row.date + " from " + row.move_pct + " on " + row.direction);
    }
    assert.equal(rows.filter((row) => row.outcome === "flat").length, 0, model.id + " has no morning that closed flat");
  }
});

test("each conviction band's counts are the recount of the calls it holds", () => {
  for (const model of MODELS) {
    const calls = rowsOf(model).filter(isCall);
    const bands = results.conviction[model].bands;
    assert.ok(bands.length > 0, model + " publishes its bands");
    assert.equal(results.conviction[model].calibrated, false, "conviction is not claimed as a probability");
    let total = 0;
    for (const band of bands) {
      const held = calls.filter((row) => row.band === band.band);
      const at = model + "/" + band.band;
      assert.equal(band.calls, held.length, at + "/calls");
      for (const outcome of ["hit", "miss", "flat", "no_outcome"]) {
        assert.equal(band[outcome], held.filter((row) => row.outcome === outcome).length, at + "/" + outcome);
      }
      assert.equal(band.scored, band.hit + band.miss, at + ": scored = hit + miss");
      assert.equal(band.calls, band.hit + band.miss + band.flat + band.no_outcome, at + " closes");
      const scored = band.hit + band.miss;
      assert.equal(band.accuracy_pct, scored > 0 ? round((band.hit / scored) * 100, 2) : null, at + "/accuracy_pct");
      const bound = wilson(band.hit, scored);
      if (bound === null) assert.equal(band.wilson_lower_95_pct, null, at + "/wilson");
      else assert.ok(Math.abs(band.wilson_lower_95_pct - bound) <= 0.02, at + "/wilson");
      total += band.calls;
    }
    assert.equal(total, results.directional.full.by_model[model].calls, model + ": the bands account for every call");
    assert.ok(calls.every((row) => bands.some((band) => band.band === row.band)), model + ": every call sits in a band");
  }
});

test("the same-date comparison keeps its two gates apart and quotes the USD arm at its own digest", () => {
  assert.equal(sameDate.schema_version, "standalone-l1-vs-usd-l1-v1");
  assert.equal(sameDate.research_only, true);
  assert.deepEqual(sameDate.frame.dates, results.frames.full.dates, "both arms are counted on the same 521 mornings");
  assert.deepEqual(Object.keys(sameDate.by_gate), GATES, "the two gates are separate blocks, in that order");

  const usdTally = usdCompare.frames.window_521.engines.live_layer1_usd_24h;
  const usdDecl = usdCompare.engines.live_layer1_usd_24h;
  const usdBytes = fs.readFileSync(path.join(ROOT, USD_COMPARE));
  assert.equal(sameDate.usd_arm.id, usdDecl.id);
  assert.equal(sameDate.usd_arm.source.path, USD_COMPARE);
  assert.equal(sameDate.usd_arm.source.sha256, crypto.createHash("sha256").update(usdBytes).digest("hex"),
    "the USD arm names the comparison artefact at the digest of the file committed here");
  assert.equal(sameDate.usd_arm.direction_rule, usdDecl.direction_rule, "the direction rule is quoted, not paraphrased");
  assert.equal(sameDate.usd_arm.trade_gate, usdDecl.trade_gate, "the trade gate is quoted, not paraphrased");
  assert.match(sameDate.usd_arm.trade_gate, /no trade-approval gate of its own/);

  for (const gate of GATES) {
    const block = sameDate.by_gate[gate];
    assert.equal(block.sessions, 521);
    assert.deepEqual(Object.keys(block.arms), MODELS.concat(["usd"]), gate + " carries the four models and the USD arm");
    for (const model of MODELS) {
      const arm = block.arms[model];
      assert.equal(arm.kind, "standalone");
      assert.equal(arm.model, model, model + " is named on its own arm");
      assert.deepEqual(Object.keys(arm.markets), [MARKET[model]], model + " is counted on its own market only");
      const counts = arm.markets[MARKET[model]];
      // Under the approval gate the unapproved mornings are still mornings of the frame, so they count as no_call:
      // records stays at 521 and calls narrows to the full calls that were approved.
      const rows = gate === "direction_matched" ? rowsOf(model)
        : rowsOf(model).map((row) => (row.trade_approved === true ? row : Object.assign({}, row, { direction: "NO_CALL" })));
      assertCounts(counts, recount(rows), gate + "/" + model);
      if (gate === "trade_approved_and_direction_matched") {
        assert.equal(counts.calls, counts.trade_approved, model + ": under the approval gate every call is an approved one");
      }
      assert.equal(counts.records, 521);
      assert.equal(counts.calls + counts.no_call, counts.records, gate + "/" + model + " closes");
    }
    const usdArm = block.arms.usd;
    assert.equal(usdArm.kind, "usd_only");
    assert.deepEqual(Object.keys(usdArm.markets), ["EURUSD", "XAUUSD", "NAS100", "BTCUSD"]);
    for (const market of Object.keys(usdArm.markets)) {
      const counts = usdArm.markets[market];
      const tally = usdTally.tallies[market];
      const at = gate + "/usd/" + market;
      for (const key of ["calls", "hit", "miss", "flat", "no_outcome", "scored"]) {
        assert.equal(counts[key], tally[key], at + "/" + key + " is the USD comparison's own figure");
      }
      assert.equal(counts.records, usdTally.sessions_in_frame, at);
      assert.equal(counts.no_call, usdTally.sessions_in_frame - tally.calls, at);
      assert.equal(counts.trade_approved, usdTally.trade_approved,
        at + ": the USD arm has no trade-approval gate of its own, so the same count stands under both gates");
    }
  }
  for (const model of MODELS) {
    const upper = sameDate.by_gate.direction_matched.arms[model].markets[MARKET[model]];
    const lower = sameDate.by_gate.trade_approved_and_direction_matched.arms[model].markets[MARKET[model]];
    assert.ok(lower.calls <= upper.calls, model + ": the approval gate narrows the directional calls, never widens them");
  }
});

/** The module's own aggregation of a block's per-trade rows, written out here so the test does not call the module. */
function aggregate(rows) {
  let rNet = 0, peak = 0, target = 0, stop = 0, mddR = 0, mddPct = 0;
  rows.forEach((row) => {
    if (row.outcome === "target") target += 1;
    else if (row.outcome === "stop") stop += 1;
    rNet += row.r_net;
    if (rNet > peak) peak = rNet;
    if (peak - rNet > mddR) mddR = peak - rNet;
    const peakEquity = 100 + peak;
    if (peakEquity > 0) {
      const drawdownPct = ((peakEquity - (100 + rNet)) / peakEquity) * 100;
      if (drawdownPct > mddPct) mddPct = drawdownPct;
    }
  });
  const resolved = target + stop;
  return { filled: rows.length, target, stop, open: rows.length - target - stop, resolved,
    win_rate_pct: resolved > 0 ? round((target / resolved) * 100, 2) : null, net_r: round(rNet, 4),
    max_drawdown_r: round(mddR, 4), max_drawdown_pct: round(mddPct, 2) };
}

const pick = (row, keys) => keys.reduce((out, key) => { out[key] = row[key]; return out; }, {});

test("the ladder package publishes both ladders for every venue, model and gate, and its rows re-derive its aggregates", () => {
  assert.equal(l2l.schema_version, "standalone-l1-l2l-v1");
  assert.equal(l2l.research_only, true);
  assert.match(l2l.built_on, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(l2l.venues.map((venue) => venue.id), ["ftmo_mt5_ticks", "oanda_m5_ba"],
    "the venues are the package's own, in its own order");
  for (const venue of l2l.venues) assert.ok(venue.label.length > 0 && venue.role.length > 0, venue.id + " is labelled");
  assert.deepEqual(l2l.rules.map((rule) => rule.id), RULES);
  assert.deepEqual(l2l.rules.map((rule) => rule.label), ["Full L2L 5R", "Half L2L 3R"]);
  assert.deepEqual(l2l.rules.map((rule) => rule.r_multiple), [5, 3]);
  assert.ok(l2l.execution.ladder.length > 0 && l2l.execution.costs.length > 0 && l2l.execution.description.length > 0);
  assert.match(l2l.execution.costs, /^gross of costs/, "the package's own costs limit is quoted, not paraphrased");
  assert.ok(l2l.limits.length > 0 && l2l.not_claimed.length > 0, "the package's own limits travel with the ladder");

  for (const rule of RULES) {
    for (const venue of l2l.venues) {
      for (const model of MODELS) {
        for (const gate of GATES) {
          const at = [rule, venue.id, model, gate].join("/");
          const block = l2l.blocks[rule][venue.id][model][gate];
          assert.ok(block && block.pooled && block.by_market, at + " is published");
          const pooled = block.pooled;
          LADDER_KEYS.forEach((key) => assert.ok(pooled[key] !== undefined, at + " publishes " + key));
          assert.ok(pooled.equity_curve.length === pooled.filled, at + " carries one row per filled trade");
          assert.equal(pooled.orders, pooled.filled + pooled.no_fill, at + ": orders = filled + no_fill");
          assert.equal(pooled.resolved, pooled.target + pooled.stop, at + ": resolved = target + stop");
          assert.equal(pooled.filled, pooled.target + pooled.stop + pooled.open, at + ": filled = target + stop + open");

          const agg = aggregate(pooled.equity_curve);
          ["filled", "target", "stop", "open", "resolved"].forEach((key) => {
            assert.equal(agg[key], pooled[key], at + "/" + key + " is the recount of its own rows");
          });
          assert.equal(agg.win_rate_pct, pooled.win_rate_pct, at + "/win_rate_pct");
          assert.ok(Math.abs(agg.net_r - pooled.net_r) <= 0.0002, at + "/net_r");
          assert.ok(Math.abs(agg.max_drawdown_r - pooled.max_drawdown_r) <= 0.0002, at + "/max_drawdown_r");
          assert.ok(Math.abs(agg.max_drawdown_pct - pooled.max_drawdown_pct) <= 0.02, at + "/max_drawdown_pct");

          assert.deepEqual(Object.keys(block.by_market), [MARKET[model]], at + " counts the model's own market only");
          const own = block.by_market[MARKET[model]];
          ["orders", "filled", "target", "stop", "open", "no_fill"].forEach((key) => {
            assert.equal(own[key], pooled[key], at + "/by_market/" + key + " adds up to the pooled block");
          });

          const dates = pooled.equity_curve.map((row) => row.date);
          assert.deepEqual(dates, dates.slice().sort(), at + " rows are in date order");
          assert.equal(new Set(dates).size, dates.length, at + " carries one row per morning");
          for (const row of pooled.equity_curve) {
            assert.equal(row.market, MARKET[model], at + " row market");
            assert.ok(row.direction === "long" || row.direction === "short", at + " row direction");
            assert.ok(["target", "stop", "open"].indexOf(row.outcome) >= 0, at + " row outcome");
            assert.equal(typeof row.r_net, "number", at + " row r_net");
            const marks = ["entry", "stop", "target", "exit_price"].filter((key) => row[key] !== undefined);
            assert.ok(marks.length === 0 || marks.length === 4,
              at + " " + row.date + " carries the path's four marks or none at all");
            if (marks.length === 4) {
              assert.ok([row.entry, row.stop, row.target, row.exit_price].every((value) => typeof value === "number"));
            }
          }
        }
      }
    }
  }
});



test("the native gate narrows the maximum-opportunity ledger and takes the same trades out of it", () => {
  for (const rule of RULES) {
    for (const venue of l2l.venues) {
      for (const model of MODELS) {
        const at = [rule, venue.id, model].join("/");
        const wide = l2l.blocks[rule][venue.id][model].direction_matched.pooled;
        const narrow = l2l.blocks[rule][venue.id][model].trade_approved_and_direction_matched.pooled;
        assert.ok(narrow.orders <= wide.orders, at + ": the gate never adds an order");
        assert.ok(narrow.filled <= wide.filled, at + ": the gate never adds a filled trade");
        const wideByDate = new Map(wide.equity_curve.map((row) => [row.date, row]));
        for (const row of narrow.equity_curve) {
          const same = wideByDate.get(row.date);
          assert.ok(same, at + " " + row.date + " is a date the ungated ledger armed");
          assert.equal(same.direction, row.direction, at + " " + row.date + " takes the same side");
          assert.equal(same.outcome, row.outcome, at + " " + row.date + " closes the same way");
          assert.equal(same.r_net, row.r_net, at + " " + row.date + " books the same R");
        }
      }
    }
  }
});

test("the ladder blocks are the Gatherer's published figures, block for block", () => {
  const native = (rule, venue, model) => l2l.blocks[rule][venue][model].trade_approved_and_direction_matched.pooled;
  const eligible = (rule, venue, model) => l2l.blocks[rule][venue][model].direction_matched.pooled;
  const primary = "ftmo_mt5_ticks";
  const second = "oanda_m5_ba";
  const cells = ["orders", "filled", "target", "stop", "open", "net_r"];

  // The report's native-approval table, primary venue: every cell as published.
  assert.deepEqual(pick(native(RULES[0], primary, "eur"), cells),
    { orders: 195, filled: 184, target: 16, stop: 147, open: 21, net_r: -40.9762 });
  assert.deepEqual(pick(native(RULES[1], primary, "eur"), cells),
    { orders: 208, filled: 184, target: 35, stop: 146, open: 3, net_r: -39.9601 });
  assert.deepEqual(pick(native(RULES[0], primary, "gold"), cells),
    { orders: 49, filled: 48, target: 4, stop: 27, open: 17, net_r: 7.2494 });
  assert.deepEqual(pick(native(RULES[1], primary, "gold"), cells),
    { orders: 74, filled: 63, target: 13, stop: 41, open: 9, net_r: 5.6595 });
  assert.deepEqual(pick(native(RULES[0], primary, "nq"), cells),
    { orders: 200, filled: 186, target: 16, stop: 153, open: 17, net_r: -52.4354 });
  assert.deepEqual(pick(native(RULES[1], primary, "nq"), cells),
    { orders: 212, filled: 191, target: 35, stop: 153, open: 3, net_r: -44.8487 });
  assert.deepEqual(pick(native(RULES[0], primary, "btc"), cells),
    { orders: 51, filled: 47, target: 6, stop: 38, open: 3, net_r: -6.2701 });
  assert.deepEqual(pick(native(RULES[1], primary, "btc"), cells),
    { orders: 52, filled: 47, target: 13, stop: 34, open: 0, net_r: 5 });

  // The maximum-eligible arm is the same ledger with no gate, published beside the native gate.
  assert.equal(eligible(RULES[0], primary, "eur").orders, 485);
  assert.equal(eligible(RULES[0], primary, "eur").net_r, -35.9762);
  assert.equal(eligible(RULES[0], primary, "gold").orders, 376);
  assert.equal(eligible(RULES[0], primary, "gold").net_r, 0.0894);
  assert.equal(eligible(RULES[0], primary, "nq").orders, 456);
  assert.equal(eligible(RULES[0], primary, "nq").net_r, -54.5145);
  assert.equal(eligible(RULES[1], primary, "btc").orders, 521);

  // The second venue's native-approval net R, as the report's own §3 lists them.
  assert.equal(native(RULES[0], second, "eur").net_r, -53.1188);
  assert.equal(native(RULES[1], second, "eur").net_r, -62.2778);
  assert.equal(native(RULES[0], second, "gold").net_r, 2.0674);
  assert.equal(native(RULES[1], second, "gold").net_r, 3.5898);
  assert.equal(native(RULES[0], second, "nq").net_r, -29.4167);
  assert.equal(native(RULES[1], second, "nq").net_r, -39.144);
  assert.equal(native(RULES[0], second, "btc").net_r, 5.423);
  assert.equal(native(RULES[1], second, "btc").net_r, 4);
});


test("the ladder package says in its own words that the results are not validated and not final", () => {
  const review = l2l.review_status;
  assert.equal(review.status, "pending-audits");
  assert.equal(review.validated, false);
  assert.equal(review.final, false);
  assert.match(review.statement, /not marked fully validated/);
  assert.match(review.statement, /not final/);
  assert.match(review.statement, /no backtest was re-run on intake and no figure was changed/);
  const gold = review.pending[0].what;
  assert.equal(review.pending[0].id, "gold-5r-execution-audit");
  assert.match(gold, /Gold 5R execution audit/);
  assert.match(gold, /ten full-session trade charts/);
  assert.match(gold, /directional alignment/);
  assert.match(gold, /re-entry opportunities/);
  const nulls = review.pending[1].what;
  assert.equal(review.pending[1].id, "explicit-null-vs-omitted-field");
  assert.match(nulls, /explicit-null versus omitted-field/);
  assert.match(nulls, /live-model fidelity/);
  assert.match(review.figures, /no figure re-run, re-simulated or changed on intake/);
});

test("the three committed artefacts close: section 09 builds and passes all twenty-one checks", () => {
  const built = api.build({ results, l2l, sameDate });
  assert.equal(built.published, true);
  assert.equal(built.ok, true, built.problems.join("; "));
  assert.equal(built.checks.length, 21);
  assert.ok(built.checks.every((check) => check.pass === true), "every check passes on the committed package");
  assert.deepEqual(built.missing, []);
  assert.equal(api.summaryOf(built).state, "published");
  assert.equal(built.l2l.review_status.status, "pending-audits", "the review statement travels with the package");
  // The two package arm names are carried onto the two gates the section keeps apart.
  assert.deepEqual(l2l.execution.package_arm_names,
    { direction_matched: "maximum_eligible_opportunity", trade_approved_and_direction_matched: "native_approval" });
  assert.equal(built.blockFor(RULES[0], "ftmo_mt5_ticks", "gold", "trade_approved_and_direction_matched").pooled.orders, 49);
});

