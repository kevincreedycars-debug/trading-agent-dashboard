"use strict";

/**
 * The reproducible example selection behind the Backtest Results gallery.
 *
 * Five wins and five losses per market, rule and pass, selected by the smallest SHA-256 digest of
 * "<rule>|<market>|<date>|<direction>|<line>". These tests hold the module's own SHA-256 to node:crypto on the
 * strings it actually hashes, recompute the selection from the committed Phase 22 artefact independently, and hold
 * the shortfall rule: a group with fewer than five of an outcome lists every one it has rather than padding.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const selection = require("../backtester/assets/backtest-results-selection.js");

const ROOT = path.join(__dirname, "..");
const phase22 = JSON.parse(fs.readFileSync(
  path.join(ROOT, "data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json"), "utf8"));
const primary = phase22.l2l_simulation.sources[0];

function digest(value) { return crypto.createHash("sha256").update(value, "utf8").digest("hex"); }

function entriesFor(source) {
  const out = [];
  ["EURUSD", "XAUUSD", "NAS100", "BTCUSD"].forEach((market) => {
    ["documented_reclaim_5r", "documented_reclaim_3r"].forEach((rule) => {
      ((source.rules[rule].markets[market] || {}).paths || []).forEach((entry) => {
        if (entry.filled !== true) return;
        out.push({ market, rule, pass: "standalone", date: entry.date, direction: entry.direction,
          line: entry.line, outcome: entry.outcome });
      });
    });
  });
  return out;
}

test("the module's SHA-256 is node:crypto's, on the selection lines and on other strings", () => {
  const samples = [
    "", "abc", "documented_reclaim_5r|EURUSD|2026-10-05|short|1.11887", "a".repeat(1000),
    "the quick brown fox jumps over the lazy dog", "documented_reclaim_3r|NAS100|2026-11-30|long|26377.49"
  ];
  samples.forEach((sample) => assert.equal(selection.sha256(sample), digest(sample), JSON.stringify(sample)));
  // The line a path is keyed on is the five fields joined by a bar, in that order and no other.
  assert.equal(selection.selectionText({ rule: "r", market: "m", date: "d", direction: "long", line: 1.5 }),
    "r|m|d|long|1.5");
  assert.equal(selection.keyOf({ rule: "r", market: "m", date: "d", direction: "long", line: 1.5 }),
    digest("r|m|d|long|1.5"));
});

test("the five wins and five losses are the smallest digests, recomputed here from the artefact", () => {
  const entries = entriesFor(primary);
  assert.equal(entries.length, 254, "122 filled on the full grid and 132 on the half grid");
  const picked = selection.selectExamples(entries, { perGroup: 5 });
  assert.equal(picked.groups.length, 8, "four markets by two rules");

  const groups = {};
  entries.forEach((entry) => {
    if (entry.outcome !== "target" && entry.outcome !== "stop") return;
    const key = entry.market + "|" + entry.rule;
    groups[key] = groups[key] || { target: [], stop: [] };
    groups[key][entry.outcome].push({ key: digest(selection.selectionText(entry)),
      id: entry.date + "|" + entry.direction + "|" + entry.line });
  });

  picked.groups.forEach((group) => {
    const source = groups[group.market + "|" + group.rule];
    ["target", "stop"].forEach((outcome) => {
      const expected = source[outcome].slice().sort((left, right) =>
        left.key < right.key ? -1 : left.key > right.key ? 1 : 0).slice(0, 5).map((item) => item.id);
      const chosen = (outcome === "target" ? group.wins : group.losses)
        .map((entry) => entry.date + "|" + entry.direction + "|" + entry.line);
      assert.deepEqual(chosen, expected, `${group.market} ${group.rule} ${outcome}`);
      // Ordered by digest, which is the only order the rule states.
      const keys = (outcome === "target" ? group.wins : group.losses).map((entry) => selection.keyOf(entry));
      assert.deepEqual(keys, keys.slice().sort(), "the examples come out in digest order");
    });
  });
});

test("a group short of five lists every example it has and states the shortfall", () => {
  const entries = entriesFor(primary);
  const picked = selection.selectExamples(entries, { perGroup: 5 });
  // BTC/USD on the full grid has one target in the artefact: one is listed and the count says so.
  const btcFull = picked.groups.find((group) => group.market === "BTCUSD" && group.rule === "documented_reclaim_5r");
  assert.equal(btcFull.targets, 1);
  assert.equal(btcFull.wins.length, 1);
  assert.equal(btcFull.stops >= 5, true);
  assert.equal(btcFull.losses.length, 5);
  // Every group lists no more than five of either outcome and never pads one.
  picked.groups.forEach((group) => {
    assert.equal(group.wins.length, Math.min(5, group.targets));
    assert.equal(group.losses.length, Math.min(5, group.stops));
  });
  // A group with nothing of an outcome lists none of it.
  const onlyStops = selection.selectExamples([
    { market: "EURUSD", rule: "r", pass: "standalone", date: "2026-10-05", direction: "short", line: 1, outcome: "stop" }
  ], { perGroup: 5 });
  assert.equal(onlyStops.groups[0].wins.length, 0);
  assert.equal(onlyStops.groups[0].losses.length, 1);
});

test("the two passes are separate groups, and the order asked for is the order listed", () => {
  const entries = entriesFor(primary).concat(entriesFor(primary).map((entry) =>
    Object.assign({}, entry, { pass: "direction_filtered" })));
  const picked = selection.selectExamples(entries, {
    perGroup: 5,
    order: [
      { market: "NAS100", rule: "documented_reclaim_3r", pass: "standalone" },
      { market: "EURUSD", rule: "documented_reclaim_5r", pass: "direction_filtered" }
    ]
  });
  assert.equal(picked.groups.length, 16, "two passes never merge into one group");
  assert.deepEqual([picked.groups[0].market, picked.groups[0].rule, picked.groups[0].pass],
    ["NAS100", "documented_reclaim_3r", "standalone"]);
  assert.deepEqual([picked.groups[1].market, picked.groups[1].rule, picked.groups[1].pass],
    ["EURUSD", "documented_reclaim_5r", "direction_filtered"]);
  // The same path in the two passes has the same digest: the pass is not part of the line.
  const standalone = picked.groups.find((group) => group.pass === "standalone");
  const filtered = picked.groups.find((group) => group.pass === "direction_filtered" &&
    group.market === standalone.market && group.rule === standalone.rule);
  assert.deepEqual(standalone.wins.map((entry) => selection.keyOf(entry)),
    filtered.wins.map((entry) => selection.keyOf(entry)));
  // The examples do not depend on the order the entries arrived in.
  const keysOf = (list) => list.groups.map((group) => group.wins.map((entry) => selection.keyOf(entry)).join(",")).sort();
  assert.deepEqual(keysOf(selection.selectExamples(entries.slice().reverse(), { perGroup: 5 })),
    keysOf(selection.selectExamples(entries, { perGroup: 5 })));
});
