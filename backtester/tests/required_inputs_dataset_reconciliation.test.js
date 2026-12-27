"use strict";

// The Required inputs panel counts the accepted sealed dataset version 12 for coverage and the phase 12 gap
// ledger's own version 10 count for the source states it alone records; the collection feed it also declares is
// an earlier read at version 6.
//
// The panel reconciles three different denominators - the input-sessions the accepted dataset's packages carry,
// the factor rows whose own declared inputs are complete, and the sessions the offline run allowed - and prints
// them apart. These tests hold the arithmetic to the seal record's own totals and to the ledger's, hold the
// packaged word off the session coverage, and hold the feed to being quoted rather than counted: no row
// publishes a version 6 count, and no factor, requirement or backtest becomes ready. Readiness is untouched:
// 0 of 25 rows are ready and 17 of 521 sessions were allowed.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const read = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));
const manifest = read("backtester/assets/backtest-engine-v2.manifest.json");
// The page loads the two modules the checklist reads before the checklist itself, so the test does too.
require("../assets/required-inputs-model.js");
require("../assets/required-inputs-intended.js");
const checklist = require("../assets/required-inputs-checklist.js");

const asset = manifest.build.assets.find((entry) => entry.id === "USD");
const BACKTEST = asset.backtests.find((entry) => entry.id === "usd-25-factor-research");
const spec = BACKTEST.requirements;

function artefacts() {
  const out = {};
  Object.keys(spec.artefacts).forEach((key) => { out[key] = read(spec.artefacts[key].path); });
  return out;
}

const LOADED = artefacts();
const result = checklist.build(artefacts(), spec, BACKTEST);
const rows = result.rows;
const row = (code) => rows.find((entry) => entry.numberLabel === code);
const ledgerSummary = LOADED.ledger.summary;

test("the three layers are counted apart and none of them is added to another", () => {
  const layers = result.sum.layers;
  assert.deepEqual(Object.keys(layers), ["values", "packaged", "ready"],
    "the panel prints three layers in this order, and no fourth total");
  assert.equal(layers.values.label, "Stored in accepted sealed dataset v12");
  assert.equal(layers.values.word,
    "4582 of 4689 requested input-sessions present in the accepted sealed dataset v12 (h1-v12), sealed 2026-12-27, " +
    "107 absent (2.28%). The seal record restates no stale count; the phase 12 gap ledger counted 135 stale " +
    "input-sessions under the declared freshness rules on its own sealed dataset v10.");
  assert.equal(layers.packaged.label, "Complete on the row's own declared inputs");
  assert.equal(layers.packaged.word,
    "10 of 25 rows have every declared input present on all 521 sessions in the accepted sealed dataset v12; " +
    "on the phase 12 gap ledger's own dataset v10, 7 of 25 rows had every declared input present and fresh");
  assert.equal(layers.ready.label, "Engine input ready");
  assert.equal(layers.ready.word,
    "17 of 521 sessions allowed by the offline run; the adapter supplied 24 of the 24 model fields, so no row is ready");
  // Each word carries its own denominator and no other layer's: the input-sessions are not rows, the rows are not
  // sessions, and the sessions are not rows either.
  assert.match(layers.values.word, /4689 requested input-sessions/);
  assert.equal(/row/.test(layers.values.word), false);
  assert.match(layers.packaged.word, /of 25 rows/);
  assert.equal(/input-session|sessions allowed/.test(layers.packaged.word), false);
  assert.match(layers.ready.word, /of 521 sessions allowed/);
  assert.equal(/input-session|rows have/.test(layers.ready.word), false);
  // The summary and the sentence are the same three counts, and the sentence closes on the run's own record.
  assert.equal(result.sum.ready, 0);
  assert.equal(result.sum.total, 25);
  assert.match(result.sentence, /0 of 25 ready/);
  assert.match(result.sentence,
    /the offline run allowed 17 of 521 sessions, carried 109 research calls and 17 trades over sealed dataset version 12 \(h1-v12\)$/);
});

test("the stored layer reconciles with the ledger's own totals and names the inputs that are short", () => {
  assert.equal(ledgerSummary.inputs, 9);
  assert.equal(ledgerSummary.sessions, 521);
  assert.equal(ledgerSummary.records_requested, 4689);
  assert.equal(ledgerSummary.records_present, 4554);
  assert.equal(ledgerSummary.records_absent, 135);
  assert.equal(ledgerSummary.records_absent_pct, 2.88);
  assert.equal(ledgerSummary.records_present + ledgerSummary.records_absent, ledgerSummary.records_requested);
  assert.equal(ledgerSummary.records_stale, 135);
  assert.equal(Object.values(ledgerSummary.stale_by_input).reduce((sum, value) => sum + value, 0),
    ledgerSummary.records_stale, "the stale count is the sum of its own nine inputs, nothing held outside it");
  // Five inputs cover every requested session; the four that do not are named with their own missing counts,
  // and those four add up to the absent total - the absent and stale counts are each other's complement here.
  assert.deepEqual(ledgerSummary.inputs_covering_every_session, ["vix", "front", "spread", "real", "broad"]);
  assert.deepEqual(ledgerSummary.inputs_short.map((entry) => [entry.input, entry.missing]),
    [["ice", 44], ["gold", 7], ["qqq", 35], ["calendar", 49]]);
  assert.equal(ledgerSummary.inputs_short.reduce((sum, entry) => sum + entry.missing, 0), ledgerSummary.records_absent);
  // Staleness is recomputed from the sealed record bytes, not read off a flag: spread 20 and broad 115 carry it.
  assert.equal(ledgerSummary.stale_by_input.spread, 20);
  assert.equal(ledgerSummary.stale_by_input.broad, 115);
  assert.equal(ledgerSummary.stale_by_input.vix + ledgerSummary.stale_by_input.front +
    ledgerSummary.stale_by_input.real + ledgerSummary.stale_by_input.spread + ledgerSummary.stale_by_input.broad, 135);
  // The panel prints the stored position from the accepted dataset's own seal record and quotes the ledger's
  // version 10 count beside it, named as the ledger's own and never in the accepted version's place.
  assert.match(result.evidence[0].lines[1],
    /^Accepted dataset: sealed dataset v12 \(h1-v12\), sealed 2026-12-27, set sha256 [0-9a-f]{64}, readback REPRODUCES/);
  assert.match(result.evidence[0].lines[2],
    /9 inputs, 521 sessions requested per input, 4689 requested input-sessions, 4554 present and 135 absent \(2\.88%\), counted on dataset version 10 sealed 2026-12-24 \(seal h1-v10, readback REPRODUCES\)\. That is the ledger's own basis and not the accepted version's count\./);
});

test("the complete rows are the ones whose own declared inputs are whole, counted on the accepted dataset", () => {
  // The accepted sealed dataset v12 packages: ten rows have every declared input present on all 521 sessions.
  const completeSealed = rows.filter((entry) => /0 absent in the accepted sealed dataset v12/.test(entry.reason) &&
    entry.legs.filter((leg) => /^input:/.test(leg.id)).every((leg) => leg.packagedSessions === 521));
  assert.deepEqual(completeSealed.map((entry) => entry.numberLabel),
    ["F1", "F2", "F3", "F4", "F5", "F14", "F15", "F18", "F19", "F20"]);
  assert.equal(completeSealed.length, 10);
  // The phase 12 ledger's own version 10 count has seven of them: the spread and broad rows are present on every
  // session there too, but carry stale records under the freshness rule, which the seal record does not restate.
  const completeLedger = rows.filter((entry) => /0 absent, 0 stale/.test(entry.reason) &&
    entry.legs.filter((leg) => /^input:/.test(leg.id)).every((leg) => leg.packagedSessions === 521));
  assert.deepEqual(completeLedger.map((entry) => entry.numberLabel), ["F1", "F2", "F4", "F14", "F15", "F18", "F20"]);
  assert.equal(completeLedger.length, 7);
  // Four of the seven ask for nothing (they are the NO_SEPARATE_OBSERVATION rows): the layer counts declared
  // inputs, not questions, so a row that asks nothing still has its input whole, and prints no word.
  assert.equal(completeLedger.filter((entry) => entry.included === false && entry.sourceKey === null).length, 4);
  completeLedger.filter((entry) => entry.included === false).forEach((entry) => {
    assert.equal(entry.sourceKey, null, `${entry.numberLabel} prints a word for a row that asks nothing`);
  });
  // The rows that are short are short for their own input's reason, in both counts: the accepted dataset's
  // coverage first, then the phase 12 ledger's own version 10 count.
  assert.match(row("F3").reason, /input:spread 521 present, 0 absent in the accepted sealed dataset v12/);
  assert.match(row("F3").reason, /ledger's own count on its sealed dataset v10: input:spread 521 present, 0 absent, 20 stale/);
  assert.match(row("F5").reason, /ledger's own count on its sealed dataset v10: input:broad 521 present, 0 absent, 115 stale/);
  assert.match(row("F6").reason, /input:gold 514 present, 7 absent in the accepted sealed dataset v12/);
  assert.match(row("F6").reason, /ledger's own count on its sealed dataset v10: input:gold 514 present, 7 absent, 0 stale/);
  assert.match(row("F10").reason, /input:qqq 486 present, 35 absent in the accepted sealed dataset v12/);
  assert.match(row("F10").reason, /ledger's own count on its sealed dataset v10: input:qqq 486 present, 35 absent, 0 stale/);
  assert.match(row("F11").reason, /input:ice 477 present, 44 absent in the accepted sealed dataset v12/);
  assert.match(row("F11").reason, /ledger's own count on its sealed dataset v10: input:ice 477 present, 44 absent, 0 stale/);
  assert.match(row("F23").reason, /input:calendar 500 present, 21 absent in the accepted sealed dataset v12/);
  assert.match(row("F23").reason, /ledger's own count on its sealed dataset v10: input:calendar 472 present, 49 absent, 0 stale/);
  // The absent counts are the ledger's own, per input, not a count taken off the packaged bundles; the accepted
  // dataset's own four short packages add up to its own absent total.
  const absent = ledgerSummary.absent_by_input;
  assert.deepEqual([absent.gold, absent.qqq, absent.ice, absent.calendar], [7, 35, 44, 49]);
  assert.deepEqual(LOADED.sealRecord.dataset.inputs_short.map((entry) => [entry.input, entry.missing]),
    [["ice", 44], ["gold", 7], ["qqq", 35], ["calendar", 21]]);
});

test("the F2 row reports its sealed coverage on the leg and never turns it into a ready morning", () => {
  const row2 = row("F2");
  assert.equal(row2.status, "partial");
  assert.equal(row2.engineReady, false);
  // The session coverage lives on the input leg: a row can be complete on its input and still not be ready.
  assert.equal(row2.packagedSessions, undefined,
    "the row no longer carries a session count of its own; that count is the leg's");
  const leg = row2.legs.find((entry) => entry.id === "input:front");
  assert.ok(leg, "the front input leg is missing");
  assert.equal(leg.packagedSessions, 521);
  assert.equal(leg.packagedVersion, 12, "the leg states the accepted dataset's coverage, version 12");
  assert.equal(leg.packagedEarlier, null, "there is no earlier read of this input to quote");
  assert.match(leg.access,
    /^Collecting: 521 of 521 requested sessions carry a record in the accepted sealed dataset v12 \(0 absent, last record 2026-11-30\)/);
  // The row says which side of the bundle 458 refers to, so it is not read as this row's session coverage.
  assert.match(row2.reason, /The sealed bundle packages 458 stored observations of us_2y_yield, which is the packaged side of the bundle and not the session coverage counted above/);
  assert.match(row2.reason, /Blocked by G7 publication clock and vintage/);
  assert.match(row2.nextAction, /input:front is complete for the window; record the H\.15 publication clock and the ALFRED vintage row/);
});

test("no row, leg or next action publishes a version 6 or six-session count as the current position", () => {
  for (const entry of rows) {
    const text = [entry.reason, entry.nextAction || ""].join(" ");
    assert.equal(/dataset v6|version 6|sealed v6/.test(text), false, `${entry.numberLabel} still cites version 6`);
    assert.equal(/only 6 of them are packaged/.test(text), false, `${entry.numberLabel} still cites six packaged`);
    assert.equal(/\(480 are not\)/.test(text), false, `${entry.numberLabel} still subtracts six`);
    for (const leg of entry.legs) {
      if (leg.packagedSessions === null || leg.packagedSessions === undefined) continue;
      assert.equal(leg.packagedVersion, 12, `${entry.numberLabel}/${leg.id} does not quote the accepted version 12`);
      assert.notEqual(leg.packagedSessions, 6, `${entry.numberLabel}/${leg.id} still reports six sessions`);
    }
  }
});

test("the calendar is counted under its amendment, not as stale, and its 49 unknown sessions stay unknown", () => {
  assert.equal(ledgerSummary.calendar.rule_id, "CAL-RULE-2");
  assert.equal(ledgerSummary.calendar.verified, 472);
  assert.equal(ledgerSummary.calendar.unknown, 49);
  assert.equal(ledgerSummary.calendar.verified + ledgerSummary.calendar.unknown, ledgerSummary.sessions);
  assert.equal(ledgerSummary.stale_by_input.calendar, 0);
  const list = result.evidence[0].list.join("\n");
  assert.match(list, /under CAL-RULE-2 the calendar has 472 verified records and 49 unknown sessions and no stale record/);
  assert.match(list, /a 24 h age test would have failed 464 of the 472 records and passed 8/);
  // The 49 unknown sessions are absent input-sessions, counted once, under the calendar and nowhere else; on the
  // accepted dataset the phase 15 calendar rebuild carries 500 of 521 sessions, 21 absent.
  assert.equal(ledgerSummary.absent_by_input.calendar, 49);
  assert.equal(row("F23").reason.includes("input:calendar 472 present, 49 absent, 0 stale"), true);
  assert.equal(row("F23").reason.includes("input:calendar 500 present, 21 absent in the accepted sealed dataset v12"), true);
});

test("the collection feed is quoted as the earlier read, with its own denominators and none of its readiness", () => {
  const feed = LOADED.collection;
  // Its record is a count of routes, factors and requirements: three denominators, none of them the ledger's.
  assert.deepEqual([feed.summary.routes.total, feed.summary.routes.access_tested,
    feed.summary.routes.source_accepted, feed.summary.routes.carries_a_sealed_dataset], [14, 5, 0, 1]);
  assert.equal(feed.summary.routes.no_access_test_recorded, 8);
  assert.equal(feed.summary.routes.answered_not_the_requested_sample, 1);
  assert.deepEqual([feed.summary.factors.total, feed.summary.factors.with_any_stored_series,
    feed.summary.factors.with_packaged_component, feed.summary.factors.collected, feed.summary.factors.ready],
    [25, 16, 5, 0, 0]);
  assert.deepEqual([feed.summary.requirements.total, feed.summary.requirements.ready], [62, 0]);
  // The feed's storage position is version 6 with 521 packages, and version 3's six packages are its history.
  assert.equal(feed.dataset.current.version, 6);
  assert.equal(feed.dataset.current.packages, 521);
  assert.equal(feed.dataset.current.requested, 521);
  assert.equal(feed.dataset.history[0].version, 3);
  assert.equal(feed.dataset.history[0].packages, 6);
  assert.equal(feed.dataset.history[0].superseded_by, 6);
  // The panel quotes that read once, in the evidence, and never counts it: the sentence it prints is the accepted
  // dataset's, with the ledger's version 10 count named beside it.
  const line = result.evidence[0].lines[3];
  assert.match(line, /^Earlier read, quoted by no row above: the collection feed this backtest also declares names dataset version 6/);
  assert.match(line, /assignment usd-l1-london-pit-conditional v0\.1\.2 and model usd-layer1-challenger-v1/);
  assert.match(line, /Its own record is 14 routes, 5 access-tested and 0 source-accepted, 25 factors and 62 requirements/);
  assert.match(line, /Neither the accepted sealed dataset v12 record above nor the phase 12 ledger's version 10 count is that one\.$/);
  assert.equal(/version 6|dataset version 6/.test(result.sentence), false,
    "the summary sentence is version 10's and does not quote the feed");
  // Nothing in the feed's record reaches readiness in the panel: 0 of 521 sessions, 0 of 25 rows, 0 packaged
  // components turned into a collected factor.
  assert.equal(result.sum.ready, 0);
  assert.equal(result.sum.layers.ready.word.startsWith("17 of 521 sessions allowed"), true);
  assert.equal(rows.some((entry) => entry.engineReady === true), false);
  assert.equal(feed.summary.factors.with_packaged_component > 0 && feed.summary.factors.collected === 0, true,
    "the feed still packages five components and still collects none of them");
});
