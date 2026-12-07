"use strict";

// The Required inputs panel and the collection feed must describe one storage position.
//
// The panel's own status artefact still binds dataset version 3: six DGS2 packages of 521 requested sessions.
// The collection feed publishes the sealed version 6: 521 of 521. These tests hold the page to reading the
// current position from the feed, labelling version 3 as the earlier read, and never printing six sessions as
// if it were the present state. Readiness is untouched: no factor, requirement or backtest becomes ready.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "../..");
const read = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));
const manifest = read("backtester/assets/backtest-engine-v2.manifest.json");
const checklist = require("../assets/required-inputs-checklist.js");
const model = require("../assets/required-inputs-model.js");

const asset = manifest.build.assets.find((entry) => entry.id === "USD");
const spec = asset.backtests.find((entry) => entry.id === "usd-25-factor-research").requirements;

function artefacts() {
  const at = (key) => read(spec.artefacts[key].path);
  return {
    requirements: at("requirements"),
    contract: at("contract"),
    status: at("status"),
    assignment: at("assignment"),
    inputPath: at("inputPath"),
    collection: at("collection")
  };
}

const result = checklist.build(artefacts(), spec, { id: "usd-25-factor-research" });
const rows = result.rows;
const dgs2Row = rows.find((row) => row.factorId === "live.f2-us-2y-delta");

test("the panel still binds the identity the artefacts name, and nothing is ready", () => {
  assert.equal(result.identity.state, "match", result.identity.statement);
  assert.equal(rows.length, 25);
  assert.equal(result.sum.counted, 25);
  assert.equal(result.sum.ready, 0);
  assert.equal(result.sum.identifiedShort > 0, true);
  assert.match(model.headline(result.sum), /^Summary: 0 of 25 ready/);
});

test("the packaged layer quotes the sealed version 6 and labels the version 3 read as history", () => {
  const packaged = result.sum.layers.packaged;
  assert.equal(packaged.current.sessions, 521);
  assert.equal(packaged.current.requested, 521);
  assert.equal(packaged.current.datasetVersion, 6);
  assert.equal(packaged.current.sealedAt, "2026-12-06T21:25:35.830Z");
  assert.equal(packaged.earlier.sessions, 6);
  assert.equal(packaged.earlier.datasetVersion, 3);
  assert.match(packaged.word, /521 of 521 requested session-inputs are stored in dataset v6/);
  assert.match(packaged.word, /earlier dataset v3 read of 6 session-inputs, preserved as historical evidence/);
  // The current count leads and the earlier one follows it; neither is subtracted from the other.
  assert.equal(packaged.word.indexOf("521 of 521") < packaged.word.indexOf("earlier dataset v3"), true);
});

test("the DGS2 factor states the stored position without turning it into readiness", () => {
  assert.ok(dgs2Row, "the 2Y yield factor row is missing");
  assert.equal(dgs2Row.packagedSessions, 521);
  assert.equal(dgs2Row.packagedVersion, 6);
  assert.equal(dgs2Row.engineReady, false);
  assert.equal(dgs2Row.status, "partial");
  assert.match(dgs2Row.reason, /521 of 521 requested trading days carry a stored package in dataset v6/);
  assert.match(dgs2Row.reason, /a stored package is not a ready morning/);
  assert.equal(/only 6 of them are packaged/.test(dgs2Row.reason), false);
  assert.equal(/\(480 are not\)/.test(dgs2Row.reason), false);
  // The next action is a re-certification and a clock, not another collection run.
  assert.match(dgs2Row.nextAction, /re-certify that status against the sealed version/);
  assert.match(dgs2Row.nextAction, /release clock/);
  const leg = dgs2Row.legs.find((entry) => entry.id === "h15_dgs2");
  assert.ok(leg, "the DGS2 leg is missing");
  assert.equal(leg.packagedSessions, 521);
  assert.equal(leg.packagedVersion, 6);
  assert.equal(leg.packagedSource, "collection_feed");
  assert.deepEqual(leg.packagedEarlier, { sessions: 6, version: 3 });
});

test("no row, leg or next action publishes six packaged sessions as the current position", () => {
  for (const row of rows) {
    assert.notEqual(row.packagedSessions, 6, `${row.factorId} still reports six packaged sessions`);
    assert.equal(/only 6 of them are packaged/.test(row.reason), false, `${row.factorId} reason still cites six`);
    assert.equal(/\(480 are not\)/.test(row.reason), false, `${row.factorId} reason still subtracts six from 486`);
    assert.equal(/only 6 of them are packaged/.test(row.nextAction || ""), false, `${row.factorId} next action still cites six`);
    for (const leg of row.legs) {
      assert.notEqual(leg.packagedSessions, 6, `${row.factorId}/${leg.id} still reports six packaged sessions`);
      if (leg.packagedEarlier) {
        assert.equal(leg.packagedEarlier.sessions, 6, `${row.factorId}/${leg.id} earlier read is not version 3's six`);
      }
    }
  }
});

test("the checklist draws the access-tested and source-accepted counts, and reads no retired field", () => {
  const source = fs.readFileSync(path.join(ROOT, "backtester/assets/required-inputs-checklist.js"), "utf8");
  assert.match(source, /answered an access test with the/);
  assert.match(source, /are source-accepted \(suitability and permissions both established\)/);
  assert.match(source, /carries a sealed dataset/);
  assert.match(source, /Access tested: /);
  assert.match(source, /source_words/);
  assert.equal(/access_verified/.test(source), false, "the checklist still reads a count the feed no longer publishes");
  assert.equal(/source routes verified/.test(source), false, "the checklist still prints the old one-of-fourteen line");
});

test("the model reads the storage position from the feed, never from the status's own coverage", () => {
  const view = result.ctx.collectionView;
  assert.ok(view, "the collection view is missing");
  assert.equal(view.current.version, 6);
  assert.equal(view.bySeries.h15_dgs2.sessions, 521);
  assert.equal(view.bySeries.h15_dgs2.datasetVersion, 6);
  assert.equal(view.history[0].version, 3);
  assert.equal(view.history[0].packages, 6);
});
