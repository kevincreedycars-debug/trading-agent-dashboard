"use strict";

/**
 * The evidence interfaces, and the reconstruction question answered on the committed ladder (research only).
 *
 * The important result in this file is a negative one: the published ladder carries removed rungs, so it cannot be
 * rebuilt from the seed pair and a step *count* alone. It can be rebuilt exactly from the seed pair and the step
 * *set*. That distinction is the difference between "the arithmetic is deterministic" and "the artefact is
 * reconstructible", and it decides what has to be archived for a historical run.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const evidence = require("../lib/layer1_engine/evidence_interfaces");
const cli = require("../scripts/run_l1_engine");

const ROOT = path.resolve(__dirname, "..", "..");
const levelsFile = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "l2l-levels.json"), "utf8"));
const dataset = JSON.parse(
  fs.readFileSync(path.join(ROOT, "backtester", "fixtures", "engine-demo", "documented-l2l-dataset-v1.json"), "utf8")
);

function seedsOf(instrument) {
  const derived = instrument.levels.filter((level) => level.role === "derived");
  const first = derived[0];
  const point = first.spacing_price / first.spacing_points;
  return {
    seedHigh: first.anchor_high,
    seedLow: first.anchor_low,
    spacingPrice: first.spacing_price,
    digits: evidence.digitsFromPoint(point),
    point
  };
}

test("every published rung's price is deterministic from the seed pair and its step", () => {
  for (const instrument of levelsFile.instruments) {
    const seeds = seedsOf(instrument);
    const steps = instrument.levels.map((level) => Math.round((level.price - seeds.seedHigh) / seeds.spacingPrice));
    const rebuilt = evidence.reconstructLadder(Object.assign({ steps }, seeds));
    assert.equal(rebuilt.length, instrument.levels.length, instrument.symbol);
    assert.equal(evidence.samePrices(rebuilt, instrument.levels), true, instrument.symbol);
    for (const level of instrument.levels) {
      const step = Math.round((level.price - seeds.seedHigh) / seeds.spacingPrice);
      const expectedRole = step === 0 || step === -1 ? "seed" : "derived";
      assert.equal(level.role, expectedRole, `${instrument.symbol} ${level.price} role`);
    }
  }
});

test("the published ladder cannot be rebuilt from a step count, because rungs were removed", () => {
  const eurusd = levelsFile.instruments.find((instrument) => instrument.symbol === "EURUSD");
  const seeds = seedsOf(eurusd);
  const above = eurusd.levels.filter((level) => level.price > seeds.seedHigh).length;
  const below = eurusd.levels.filter((level) => level.price < seeds.seedLow).length;
  const counted = evidence.reconstructLadder(Object.assign({ stepsAbove: above, stepsBelow: below }, seeds));
  assert.equal(evidence.samePrices(counted, eurusd.levels), false);
  const steps = eurusd.levels.map((level) => Math.round((level.price - seeds.seedHigh) / seeds.spacingPrice));
  const contiguous = [];
  for (let step = Math.min(...steps); step <= Math.max(...steps); step += 1) contiguous.push(step);
  const missing = contiguous.filter((step) => !steps.includes(step));
  assert.deepEqual(missing, [-25, -23, -21, -19, -12]);

  const validated = evidence.validateLadder({
    declared: { levels: eurusd.levels, point: seeds.point },
    provenance: {
      instrument: "EURUSD",
      source: "data/l2l-levels.json",
      artifact: "data/l2l-levels.json",
      marked_at_utc: "2026-10-04T15:26:24.282Z",
      available_at_utc: "2026-10-04T15:26:24.282Z",
      seed_high: seeds.seedHigh,
      seed_low: seeds.seedLow,
      spacing_price: seeds.spacingPrice,
      point: seeds.point,
      steps_above: above,
      steps_below: below
    },
    cutoffAtUtc: "2026-12-10T05:00:00Z"
  });
  assert.equal(validated.ok, true);
  assert.equal(validated.notes.length, 1);
  assert.match(validated.notes[0], /removed rung/);
  assert.deepEqual(validated.steps, steps.slice().sort((left, right) => left - right));

  assert.throws(() => evidence.reconstructLadder({}), /without the two hand-marked seed prices/);
});

test("the acceptance fixture carries the interfaces it needs, and its bars outside the session are counted", () => {
  const market = dataset.sessions[0].trade_paths.EURUSD;
  const provenance = dataset.trade_path_provenance.EURUSD;
  const ladder = evidence.validateLadder({
    declared: market,
    provenance: provenance.ladder,
    cutoffAtUtc: dataset.sessions[0].cutoff_at_utc
  });
  assert.equal(ladder.ok, true, ladder.problems.join("; "));
  assert.deepEqual(ladder.steps, [-2, -1, 0, 1]);
  assert.equal(ladder.digest.length, 64);

  const tape = evidence.validateTape({
    declared: market,
    provenance: provenance.tape,
    session: dataset.sessions[0]
  });
  assert.equal(tape.ok, true, tape.problems.join("; "));
  assert.equal(tape.outside_session, 2);
  assert.equal(tape.digest.length, 64);

  // A ladder that became available after the cutoff is not pre-setup evidence.
  const late = evidence.validateLadder({
    declared: market,
    provenance: Object.assign({}, provenance.ladder, { available_at_utc: "2026-03-30T05:00:00Z" }),
    cutoffAtUtc: dataset.sessions[0].cutoff_at_utc
  });
  assert.equal(late.ok, false);
  assert.match(late.problems.join(" "), /after the session cutoff/);

  // No provenance is a refusal, not a default.
  assert.equal(evidence.validateLadder({ declared: market, provenance: null }).ok, false);
  assert.equal(evidence.validateTape({ declared: market, provenance: null }).ok, false);

  // A mid tape that claims to be bid/ask without the four OHLC sides is refused.
  const mislabelled = evidence.validateTape({
    declared: market,
    provenance: Object.assign({}, provenance.tape, { kind: "bid_ask" }),
    session: dataset.sessions[0]
  });
  assert.equal(mislabelled.ok, false);
  assert.match(mislabelled.problems.join(" "), /bid_open/);
});

test("the engine's documented path carries setup evidence with its leg instants and digests", () => {
  const record = cli.execute(cli.resolve({ asset: "usd-documented-l2l" }), {});
  const module = record.decisions[0].tests.trade_paths.modules.find((entry) => entry.id === "l2l_documented_reclaim");
  const [path] = module.paths;
  assert.equal(path.evidence.line, 1.1);
  assert.equal(path.evidence.side, "long");
  assert.deepEqual(path.evidence.legs, {
    held_at_utc: "2026-03-30T04:05:00Z",
    left_at_utc: "2026-03-30T04:10:00Z",
    reclaimed_at_utc: "2026-03-30T04:15:00Z"
  });
  assert.equal(path.evidence.armed_at_utc, "2026-03-30T04:15:00Z");
  assert.equal(path.evidence.fill_at_utc, "2026-03-30T04:20:00Z");
  assert.equal(path.evidence.exit_at_utc, "2026-03-30T04:30:00Z");
  assert.equal(path.evidence.outcome, "target");
  assert.equal(path.evidence.provenance.rule_version, "l2l-reclaim-backtest-v1");
  assert.equal(path.evidence.provenance.tape_digest.length, 64);
  assert.equal(path.evidence.provenance.ladder_digest.length, 64);
  assert.deepEqual(path.evidence.provenance.session, {
    date: "2026-03-30",
    cutoff_at_utc: "2026-03-30T04:00:00.000Z",
    endpoint_at_utc: "2026-03-31T04:00:00.000Z"
  });

  const document = evidence.interfaces();
  assert.equal(document.version, evidence.EVIDENCE_VERSION);
  assert.ok(document.tape.required_provenance.includes("retrieved_at_utc"));
  assert.ok(document.ladder.required_provenance.includes("available_at_utc"));
  assert.ok(document.setup.fields.some((field) => field.includes("armed_at_utc")));
  assert.match(document.reconstruction.not_deterministic, /step set/);
});
