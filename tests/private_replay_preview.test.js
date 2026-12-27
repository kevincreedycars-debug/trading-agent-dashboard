"use strict";

/**
 * The private five-minute candle preview: its geometry and its gates.
 *
 * The candles are a private local research copy and are not in this repository, so no test here reads one. The
 * geometry is held to the committed ladder snapshot and a synthetic tape; the gates are held to a temporary store
 * built in the test, with the committed authorisation record as the template. Every refusal is asserted as a
 * refusal: a request outside the 41 ladder-eligible sessions, for a market the authorisation does not name, or for
 * a tape whose sha256 is not the one the accepted package manifest lists, returns no bar at all.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const preview = require("../scripts/serve_private_replay_preview.js");
const model = require("../backtester/assets/private-replay-model.js");

const ROOT = path.join(__dirname, "..");
const phase22 = JSON.parse(fs.readFileSync(
  path.join(ROOT, "data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json"), "utf8"));
const ladder = JSON.parse(fs.readFileSync(
  path.join(ROOT, "data/usd-layer1-backtester/level-snapshots/l2l-levels-2026-10-04T16-14-19Z.json"), "utf8"));
const authorisation = JSON.parse(fs.readFileSync(path.join(ROOT, preview.AUTHORISATION_PATH), "utf8"));
const primary = phase22.l2l_simulation.sources[0];
const paths = primary.rules.documented_reclaim_5r.markets.EURUSD.paths;
const firstPath = paths.filter((entry) => entry.filled === true && entry.date === "2026-10-05")[0];

/** A synthetic tape in the shape the private tapes carry: never a real bar. */
function syntheticTape(date) {
  const bars = [];
  const start = Date.parse(date + "T04:00:00Z");
  for (let index = 0; index < 24; index += 1) {
    const open = 1.1 + index * 0.0001;
    bars.push({
      time_utc: new Date(start + index * 300000).toISOString().replace(".000Z", "Z"),
      bid: { open, high: open + 0.0002, low: open - 0.0002, close: open + 0.0001 },
      ask: { open: open + 0.00001, high: open + 0.00021, low: open - 0.00019, close: open + 0.00011 },
      spread_last: 0.00001, ticks: 10
    });
  }
  return {
    schema_version: "usd-l1-m5-tape-v1", symbol: "EURUSD", broker_symbol: "EURUSD", date,
    status: "ok", window_start_utc: bars[0].time_utc, window_end_utc: bars[bars.length - 1].time_utc,
    source: "synthetic-test-tape", bars_present: bars.length, bars_expected: bars.length,
    gaps: [], max_gap_minutes: 0, m5: bars
  };
}

test("the path's marks are the artefact's own numbers, and a missing one is null rather than zero", () => {
  const marks = model.marksOf(firstPath);
  assert.equal(marks.line, firstPath.line);
  assert.equal(marks.entry, firstPath.entry);
  assert.equal(marks.stop, firstPath.stop);
  assert.equal(marks.target, firstPath.target);
  assert.equal(marks.exit, firstPath.exit);
  assert.equal(marks.held_at_utc, firstPath.reclaim.held_at_utc);
  assert.equal(marks.reclaimed_at_utc, firstPath.reclaim.reclaimed_at_utc);
  const bare = model.marksOf({ direction: "long" });
  assert.deepEqual([bare.line, bare.entry, bare.stop, bare.target, bare.exit], [null, null, null, null, null]);
});

test("the chart draws the tape's own bars, the ladder's committed levels and the marks at the right place", () => {
  const tape = syntheticTape("2026-10-05");
  const bars = model.barsOf(tape, "bid");
  assert.equal(bars.length, 24);
  assert.equal(bars[0].open, tape.m5[0].bid.open);
  assert.equal(model.barsOf(tape, "ask")[0].open, tape.m5[0].ask.open);
  assert.equal(model.barsOf({}, "bid").length, 0, "a tape with no bars draws none");

  const levels = model.ladderPrices(ladder, "EURUSD");
  assert.equal(levels.length, 22, "the committed snapshot marks 22 levels for EUR/USD");
  assert.equal(model.ladderPrices(ladder, "US100.cash").length, 22, "and 22 on the ladder's own Nasdaq symbol");
  assert.equal(model.ladderPrices(ladder, "NOPE").length, 0);

  const marks = model.marksOf(firstPath);
  const chart = model.chartModel({ bars, ladder: levels, marks });
  assert.equal(chart.candles.length, 24);
  assert.equal(chart.ladderTotal, 22);
  // Every drawn candle sits inside the plot and has a body at least one pixel tall.
  chart.candles.forEach((candle) => {
    assert.ok(candle.highY <= candle.lowY, "high is above low on the page");
    assert.ok(candle.bodyHeight >= 1);
    assert.ok(candle.x > chart.layout.left && candle.x < chart.layout.width - chart.layout.right);
  });
  // The extent covers the bars and every mark, so a target below the day's low is still inside the chart.
  [firstPath.line, firstPath.entry, firstPath.stop, firstPath.target].forEach((price) => {
    assert.ok(price >= chart.extent.min && price <= chart.extent.max, `${price} must be inside the extent`);
  });
  // The three horizontal rules and the exit marker are present because the artefact states them.
  ["target", "entry", "stop", "exit", "held", "left", "reclaimed"].forEach((key) => {
    assert.equal(chart.marks[key].present, true, `${key} must be drawn`);
  });
  assert.equal(chart.marks.exit.price, firstPath.exit);
  // A ladder level outside the session's range is not drawn, and the count says so.
  assert.ok(chart.ladder.length <= 22);
  chart.ladder.forEach((level) => assert.ok(level.price >= chart.extent.min && level.price <= chart.extent.max));
  // The formation marks sit on the candle at or after their own instant.
  const indexOf = (iso) => bars.findIndex((bar) => bar.time >= iso);
  assert.equal(chart.marks.held.x, chart.xOf(indexOf(marks.held_at_utc)));
});

/** A temporary checkout with the committed authorisation as a template and a private store holding one tape. */
function fixture() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "private-preview-"));
  const root = path.join(base, "checkout");
  const store = path.join(base, "store");
  const tapeDirectory = path.join(store, "dataset/outcome-execution-20261227/m5-tapes/EURUSD");
  fs.mkdirSync(path.join(root, "data/usd-layer1-inputs"), { recursive: true });
  fs.mkdirSync(tapeDirectory, { recursive: true });
  fs.mkdirSync(path.join(store, "phase22-20261227"), { recursive: true });
  const relative = "dataset/outcome-execution-20261227/m5-tapes/EURUSD/2026-10-05.json";
  const tapeFile = path.join(store, relative);
  const tapeBytes = JSON.stringify(syntheticTape("2026-10-05"));
  fs.writeFileSync(tapeFile, tapeBytes);
  const tapeSha = crypto.createHash("sha256").update(tapeBytes).digest("hex");
  const manifest = {
    schema_version: "p22-package-manifest-v1",
    files: [{ path: ".local/usd25f/" + relative, bytes: Buffer.byteLength(tapeBytes), sha256: tapeSha }]
  };
  const manifestBytes = JSON.stringify(manifest);
  fs.writeFileSync(path.join(store, "phase22-20261227/p22-manifest.json"), manifestBytes);
  const manifestSha = crypto.createHash("sha256").update(manifestBytes).digest("hex");
  const record = JSON.parse(JSON.stringify(authorisation));
  record.private_store.root = store;
  record.private_store.manifest_sha256 = manifestSha;
  fs.writeFileSync(path.join(root, preview.AUTHORISATION_PATH), JSON.stringify(record, null, 2));
  fs.copyFileSync(path.join(ROOT, "data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json"),
    path.join(root, "data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json"));
  return { base, root, store, tapeFile, record, manifestSha };
}

test("the gates: a permitted tape is served, and every other request is refused with its own code", () => {
  const temp = fixture();
  try {
    const served = preview.readTape({ root: temp.root, market: "EURUSD", date: "2026-10-05" });
    assert.equal(served.ok, true);
    assert.equal(served.tape.m5.length, 24);
    assert.equal(served.digest.verified, true);
    assert.equal(served.digest.actual, served.digest.expected);

    // A market the authorisation does not name.
    const market = preview.readTape({ root: temp.root, market: "DXY", date: "2026-10-05" });
    assert.equal(market.ok, false);
    assert.equal(market.code, "market_not_permitted");
    assert.equal(market.tape, undefined, "a refusal carries no bars");

    // A session outside the 41 the ladder can price, on both sides of the window.
    ["2026-09-01", "2026-12-15"].forEach((date) => {
      const refused = preview.readTape({ root: temp.root, market: "EURUSD", date });
      assert.equal(refused.ok, false);
      assert.equal(refused.code, "session_not_eligible", date);
    });

    // A malformed request never reaches the store.
    assert.equal(preview.readTape({ root: temp.root, market: "../EURUSD", date: "2026-10-05" }).code, "bad_market");
    assert.equal(preview.readTape({ root: temp.root, market: "EURUSD", date: "5 Oct 26" }).code, "bad_date");

    // A tape that is not the bytes the accepted manifest lists is refused, not served.
    fs.writeFileSync(temp.tapeFile, JSON.stringify(syntheticTape("2026-10-05")) + " ");
    const mismatch = preview.readTape({ root: temp.root, market: "EURUSD", date: "2026-10-05" });
    assert.equal(mismatch.ok, false);
    assert.equal(mismatch.code, "tape_digest_mismatch");
    assert.notEqual(mismatch.detail.actual, mismatch.detail.expected);
  } finally {
    fs.rmSync(temp.base, { recursive: true, force: true });
  }
});

test("a manifest off its pin, or a checkout with no authorisation, serves nothing", () => {
  const temp = fixture();
  try {
    // The manifest no longer matches the digest the Phase 22 artefact accepted.
    fs.appendFileSync(path.join(temp.store, "phase22-20261227/p22-manifest.json"), " ");
    const offPin = preview.readTape({ root: temp.root, market: "EURUSD", date: "2026-10-05" });
    assert.equal(offPin.ok, false);
    assert.equal(offPin.code, "manifest_digest_mismatch");
  } finally {
    fs.rmSync(temp.base, { recursive: true, force: true });
  }
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), "private-preview-empty-"));
  try {
    const none = preview.readTape({ root: empty, market: "EURUSD", date: "2026-10-05" });
    assert.equal(none.ok, false);
    assert.equal(none.code, "no_authorisation");
  } finally {
    fs.rmSync(empty, { recursive: true, force: true });
  }
});

test("the committed authorisation is a loopback permission, and the server refuses any other host", async () => {
  assert.equal(authorisation.permits.bind, "127.0.0.1 only");
  assert.equal(authorisation.permits.read_private_tapes, true);
  assert.deepEqual(authorisation.permits.markets, ["EURUSD", "XAUUSD", "NAS100", "BTCUSD"]);
  assert.equal(authorisation.permits.first_session, phase22.l2l_simulation.eligible_sessions.first);
  assert.equal(authorisation.permits.last_session, phase22.l2l_simulation.eligible_sessions.last);
  assert.equal(authorisation.permits.sessions, phase22.l2l_simulation.eligible_sessions.count);
  assert.equal(authorisation.private_store.manifest_sha256, phase22.package_intake.manifest.sha256,
    "the manifest pin is the digest the Phase 22 artefact accepted");
  await assert.rejects(() => preview.start({ host: "0.0.0.0", port: 0 }), /binds 127\.0\.0\.1 only/);
});

test("the committed authorisation names the committed ladder, and its digest is the one the artefact pins", () => {
  const ladderFile = path.join(ROOT, authorisation.ladder.path);
  const digest = crypto.createHash("sha256").update(fs.readFileSync(ladderFile)).digest("hex");
  assert.equal(digest, authorisation.ladder.sha256);
  assert.equal(authorisation.ladder.sha256, phase22.l2l_simulation.eligible_sessions.snapshot.sha256);
  assert.equal(authorisation.ladder.generated_at_utc, phase22.l2l_simulation.eligible_sessions.snapshot.generated_at_utc);
});
