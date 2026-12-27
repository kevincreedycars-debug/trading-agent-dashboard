"use strict";

// The Required inputs card for the intended USD 25-factor model is read from the artefacts its manifest declares
// and from nothing else: the model's own implementation-requirements filing, the accepted dataset's own seal
// record over sealed dataset version 12 (which carries every coverage count), the phase 12 gap ledger counted on
// sealed dataset version 10 (read for the source access states, gap codes, blockers and next action it alone
// records), the offline executable adapter with its recorded run over sealed dataset version 12, the
// four-condition report, the Phase 22 results, and the collection feed quoted as an earlier read. These tests
// hold the card to the manifest's declaration of it - the binding, the artefacts, the four columns, the word
// tables and the owners - and hold its words, its row order, its three layers and its nine evidence sections to
// what those artefacts say. Readiness is untouched: 0 of 25 rows and 17 of 521 sessions allowed.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const read = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));
const clone = (value) => JSON.parse(JSON.stringify(value));
const manifest = read("backtester/assets/backtest-engine-v2.manifest.json");
// The page loads the model and the intended module before the checklist, so the test does too.
const MODEL = require("../assets/required-inputs-model.js");
const INTENDED = require("../assets/required-inputs-intended.js");
const CHECKLIST = require("../assets/required-inputs-checklist.js");

const asset = manifest.build.assets.find((entry) => entry.id === "USD");
const BACKTEST = asset.backtests.find((entry) => entry.id === "usd-25-factor-research");
const SPEC = BACKTEST.requirements;

function artefacts() {
  const out = {};
  Object.keys(SPEC.artefacts).forEach((key) => { out[key] = read(SPEC.artefacts[key].path); });
  return out;
}

function build(overrides) {
  const loaded = artefacts();
  Object.keys(overrides || {}).forEach((key) => { loaded[key] = overrides[key]; });
  return CHECKLIST.build(loaded, SPEC, BACKTEST);
}

const RESULT = build();
const ROWS = RESULT.rows;
const row = (code) => ROWS.find((entry) => entry.numberLabel === code);

const NAMES = [
  "VIX level and risk regime", "US 2Y yield delta", "US-DE 2Y spread delta", "US 10Y real yield delta",
  "DXY / broad dollar delta", "Gold delta", "US economic surprise", "Fed bias text", "Dollar smile regime",
  "Equity versus USD", "USD session momentum", "USD overnight range position", "USD session volatility regime",
  "VIX level and change at the cutoff", "Risk-on/off cross-asset state", "USD safe-haven demand",
  "Data quality gate for abstention", "US front-end delta (2Y and 3M)", "Relative front-end delta",
  "Real yield delta (10Y and 5Y)", "Term premium and curve", "Credit spread delta",
  "Known releases inside the window", "Distance from high-impact events", "Release surprise at first print"
];

test("the manifest declares this card as the intended model's own, its seven artefacts, and the two dataset bases it reads", () => {
  assert.equal(SPEC.kind, "intended");
  assert.equal(SPEC.state, "registered");
  assert.deepEqual(Object.keys(SPEC.artefacts),
    ["requirements", "ledger", "executable", "sealRecord", "fourConditions", "phase22Results", "collection"],
    "the card reads seven artefacts and no others");
  assert.deepEqual(Object.keys(SPEC.artefacts).map((key) => SPEC.artefacts[key].path), [
    "data/usd-layer1-inputs/usd-25f-implementation-requirements-v1.json",
    "data/usd-layer1-inputs/usd-25f-phase12-gap-ledger-v1.json",
    "data/usd-layer1-inputs/usd-25f-intended-executable-v12.json",
    "data/usd-layer1-inputs/usd-25f-dataset-v12-seal-record-v1.json",
    "data/usd-layer1-inputs/usd-25f-v12-four-condition-report-v1.json",
    "data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json",
    "data/usd-layer1-inputs/usd-25f-collection-feed-v1.json"
  ]);
  Object.keys(SPEC.artefacts).forEach((key) => {
    const entry = SPEC.artefacts[key];
    assert.equal(typeof entry.label, "string", `${key} has no label`);
    assert.ok(entry.label.length > 0, `${key} has an empty label`);
    assert.equal(fs.existsSync(path.join(ROOT, entry.path)), true, `${key} points at a file that is not there`);
  });
  // The binding the card's identity is checked against is declared here and nowhere else. Two bases, never
  // merged: the engine read is over sealed version 12, the phase 12 gap ledger counts the nine H1 inputs on v10.
  assert.deepEqual(SPEC.binding, {
    asset: "USD",
    backtest: "usd-25-factor-research",
    model: { id: "usd_candidate_25f_v1", version: "usd-l1-decision-rules-v1.0.0", rulebook: "usd-l1-factor-rulebook-v1.0.0" },
    factors: 25,
    dataset: { seal: "h1-v12", version: 12 },
    ledger: { seal: "h1-v10", version: 10 }
  });
  assert.deepEqual(SPEC.expected, { sessions: 521, start: "2024-12-01", end: "2026-11-30" });
  assert.deepEqual(SPEC.columns, ["Factor name", "Source", "Engine input", "Responsible agent"]);
  assert.equal(SPEC.rules.length, 9);
  assert.match(SPEC.rules.join(" "),
    /The four-condition report is built from this record and the committed evidence and nothing else/);
  // The four owners and their rules are the manifest's, and every row's owner is one of them.
  assert.deepEqual(Object.keys(SPEC.owners), ["gatherer", "model", "controller", "none"]);
  assert.equal(SPEC.owners.gatherer.label, "Data gathering agent");
  assert.equal(SPEC.owners.model.label, "Astra");
  assert.equal(SPEC.owners.controller.label, "Coordinator");
  assert.equal(SPEC.owners.none.label, "No agent");
  ROWS.forEach((entry) => {
    assert.ok(SPEC.owners[entry.ownerKey], `${entry.numberLabel} has an owner key the manifest does not declare`);
    assert.equal(entry.owner.label, SPEC.owners[entry.ownerKey].label);
    assert.equal(entry.owner.rule, SPEC.owners[entry.ownerKey].rule);
  });
  // No row has reached the controller's state: no row's every declared input is present and fresh while the
  // offline run still blocks every morning.
  assert.equal(SPEC.owners.controller.rule.startsWith(
    "Every declared input of the row is present and fresh on every requested session"), true);
  assert.equal(ROWS.some((entry) => entry.ownerKey === "controller"), false);
});

test("the card draws the filing's 25 rows in order, joined on the chain id the filing publishes", () => {
  const filing = read(SPEC.artefacts.requirements.path).factors;
  assert.equal(filing.length, 25);
  assert.equal(ROWS.length, 25);
  assert.deepEqual(ROWS.map((entry) => entry.numberLabel), filing.map((entry) => entry.factor_id));
  assert.deepEqual(ROWS.map((entry) => entry.numberLabel), NAMES.map((_, index) => `F${index + 1}`));
  assert.deepEqual(ROWS.map((entry) => entry.name), NAMES);
  ROWS.forEach((entry, index) => {
    // The row is the filing's factor, whole: the card names it by its factor id and keeps the chain id it joined on.
    assert.equal(entry.factorId, filing[index].factor_id);
    assert.equal(entry.numberLabel, filing[index].factor_id);
    assert.equal(entry.number, index + 1);
    assert.equal(entry.f.chain_id, filing[index].chain_id,
      `${entry.numberLabel} is not joined on the filing's chain id`);
    assert.equal(entry.lf.chain_id, filing[index].chain_id,
      `${entry.numberLabel} is not joined to the ledger's own row on that chain id`);
    assert.equal(entry.requirementState, filing[index].requirement_state);
    assert.equal(entry.definitionState, filing[index].definition_state);
    // A factor the filing gives no H1 input carries an empty string, not the filing's null.
    assert.equal(entry.h1Input, filing[index].h1_input || "",
      `${entry.numberLabel} does not name the filing's H1 input`);
    assert.equal(filing[index].h1_input === null ? entry.h1Input === "" : true, true);
    assert.equal(entry.role, filing[index].role);
  });
  assert.deepEqual(ROWS.filter((entry) => entry.requirementState === "REQUIRED").map((entry) => entry.numberLabel),
    ["F1", "F2", "F3", "F4", "F5", "F6", "F19"]);
  const counts = {};
  ROWS.forEach((entry) => { counts[entry.requirementState] = (counts[entry.requirementState] || 0) + 1; });
  assert.deepEqual(counts, {
    REQUIRED: 7,
    REQUIRED_SOURCE_OWNER_DECISION: 7,
    NO_SEPARATE_OBSERVATION: 5,
    INACTIVE: 1,
    NO_FEED_MODEL_RULE: 1,
    EXCLUDED: 2,
    REQUIRED_CONTEXT: 2
  });
  assert.equal(Object.values(counts).reduce((sum, value) => sum + value, 0), 25);
});

test("the card counts 11 partial, 6 blocked and 8 excluded rows, and no row is ready", () => {
  assert.deepEqual([RESULT.sum.total, RESULT.sum.counted, RESULT.sum.ready], [25, 25, 0]);
  assert.deepEqual([RESULT.sum.partial, RESULT.sum.blocked, RESULT.sum.excluded], [11, 6, 8]);
  assert.equal(RESULT.sum.partial + RESULT.sum.blocked + RESULT.sum.excluded, RESULT.sum.counted);
  assert.deepEqual([RESULT.sum.identified, RESULT.sum.notIdentified, RESULT.sum.unknown], [11, 6, 0]);
  assert.deepEqual([RESULT.sum.fixtures, RESULT.sum.fixtureReady, RESULT.sum.cardReady], [0, 0, false]);
  ROWS.forEach((entry) => {
    assert.equal(entry.engineReady, false, `${entry.numberLabel} is reported ready`);
    assert.ok(["partial", "blocked", "excluded"].includes(entry.status), `${entry.numberLabel} has no status`);
  });
  // F6 (gold) and F10 (equities) left the blocked list when the gold and qqq bundles were read under their labels.
  assert.deepEqual(ROWS.filter((entry) => entry.status === "blocked").map((entry) => entry.numberLabel),
    ["F7", "F11", "F12", "F16", "F17", "F25"]);
  assert.deepEqual(ROWS.filter((entry) => entry.status === "excluded").map((entry) => entry.numberLabel),
    ["F9", "F13", "F14", "F15", "F18", "F20", "F21", "F22"]);
});

test("the rows that ask nothing print no Source word and ask no engine question", () => {
  const asked = ROWS.filter((entry) => entry.included === false);
  assert.deepEqual(asked.map((entry) => entry.numberLabel), ["F9", "F13", "F14", "F15", "F18", "F20", "F21", "F22"]);
  asked.forEach((entry) => {
    assert.equal(entry.sourceKey, null, `${entry.numberLabel} carries a Source key`);
    assert.equal(entry.ownerKey, "none");
    assert.deepEqual(CHECKLIST.sourceState(entry, SPEC, null),
      { label: null, tone: "muted", key: "not_applicable" }, `${entry.numberLabel} prints a word for no question`);
  });
  assert.equal(ROWS.filter((entry) => entry.included === true).length, 17);
});

test("a ledger state the manifest's table does not list falls to Not identified, never to Identified", () => {
  const ledger = clone(read(SPEC.artefacts.ledger.path));
  const target = ledger.ledger.factors.find((entry) => entry.factor_id === "F1");
  assert.equal(target.source_access_state, "identified_public_history_permission_open",
    "the fixture no longer starts from a state the table lists");
  target.source_access_state = "identified_by_some_later_filing";
  const result = build({ ledger });
  const changed = result.rows.find((entry) => entry.numberLabel === "F1");
  assert.equal(changed.sourceKey, "not_identified");
  assert.deepEqual(CHECKLIST.sourceState(changed, SPEC, null).label, "Not identified");
  assert.equal(CHECKLIST.sourceState(changed, SPEC, null).key, "not_identified");
  // One row's unlisted state does not touch any other row, and it does not reach readiness either: 5 rows read
  // Not identified over the real ledger, and this one makes 6 while identified falls to 10.
  assert.equal(result.rows.filter((entry) => entry.sourceKey === "not_identified").length, 6);
  assert.equal(result.sum.identified, 10);
  assert.equal(result.sum.notIdentified, 7);
  assert.equal(result.sum.ready, 0);
  // A state the manifest does list, mapped to progress, prints the progress word from the table itself.
  const second = clone(read(SPEC.artefacts.ledger.path));
  second.ledger.factors.find((entry) => entry.factor_id === "F2").source_access_state =
    "specific_positioning_candidate_verified_variable_open";
  const progress = build({ ledger: second }).rows.find((entry) => entry.numberLabel === "F2");
  assert.equal(progress.sourceKey, "in_progress");
  assert.deepEqual(CHECKLIST.sourceState(progress, SPEC, null).label, "In progress");
  assert.equal(CHECKLIST.sourceState(progress, SPEC, null).tone, "part");
});

test("the evidence is printed in nine sections, in this order, under these titles", () => {
  assert.deepEqual(RESULT.evidence.map((section) => section.title), [
    "The evidence read, and the earlier read it is not",
    "Dataset version 12, input by input (the accepted dataset)",
    "The phase 12 gap ledger's own count, dataset version 10, input by input",
    "What the offline adapter read from the sealed dataset",
    "What the offline run returned",
    "The four-condition backtest over sealed dataset version 12 (seal h1-v12)",
    "Outcome and execution results over the Phase 22 package (seal h1-v12)",
    "What this proves",
    "What is not claimed"
  ]);
  RESULT.evidence.forEach((section) => {
    const table = section.table || null;
    const tableRows = table && Array.isArray(table.rows) ? table.rows.length : 0;
    const carried = (section.lines || []).length + (section.list || []).length +
      (section.pairs || []).length + tableRows;
    assert.ok(carried > 0, `${section.title} carries no evidence at all`);
  });
  // The second section is the accepted dataset's own nine inputs, one row per package; the third is the phase 12
  // ledger's version 10 count of the same nine inputs, named as the ledger's own; the fifth is the run's record.
  assert.equal(RESULT.evidence[1].table.rows.length, 9);
  assert.deepEqual(RESULT.evidence[1].table.head,
    ["Input", "Sessions in the sealed window", "Absent", "First record", "Last record", "Digest"]);
  assert.deepEqual(RESULT.evidence[1].table.rows.map((row) => row[0]),
    ["vix", "front", "spread", "real", "broad", "ice", "gold", "qqq", "calendar"]);
  assert.deepEqual(RESULT.evidence[1].table.rows.map((row) => row[2]),
    ["0", "0", "0", "0", "0", "44", "7", "35", "21"], "the accepted dataset's own absent counts");
  assert.match(RESULT.evidence[1].lines[0],
    /^Seal record: 9 inputs declared, 9 present and 0 absent; 4582 input-sessions across those inputs, 4689 requested \(4582 present, 107 absent\), read over the sealed window and reproducing \(REPRODUCES\)\.$/);
  assert.match(RESULT.evidence[1].lines[2],
    /^Inputs short: ice 44 absent \(last record 2026-11-11\); gold 7 absent \(last record 2026-11-30\); qqq 35 absent \(last record 2026-10-12\); calendar 21 absent \(last record 2026-11-30\)\.$/);
  assert.equal(RESULT.evidence[2].table.rows.length, 9);
  assert.equal(RESULT.evidence[2].table.head.length, 6);
  assert.deepEqual(RESULT.evidence[4].pairs.map((pair) => pair[0]), ["Failed checks", "Signals", "Scored"],
    "the fifth section prints the run's failed checks, its per-signal availability and its scored outcomes");
  assert.match(RESULT.evidence[4].lines[0],
    /^521 sessions run over sealed dataset version 12 \(h1-v12\): 17 allowed, 186 abstained, 318 blocked\./);
  assert.equal(RESULT.evidence[4].lines[1],
    "Sessions run: 521 from 2024-12-02 to 2026-11-30; allowed 17, blocked 318, abstained 186.");
  // The sixth section reads the four-condition report: two scored conditions and the two blocked L2L tests.
  assert.deepEqual(RESULT.evidence[5].pairs.map((pair) => pair[0]), [
    "Sessions", "Gate", "Missing data", "L2L tapes",
    "Condition 1 readiness", "Condition 2 readiness", "Condition 3 readiness", "Condition 4 readiness"
  ]);
  // Each condition states three things apart and never as one number: what the seal collected for the model,
  // whether the model is executable at all, and whether that condition can be tested on it.
  const readiness = (id) => RESULT.evidence[5].pairs[3 + id][1];
  const EXECUTABLE_WORD = "; executable model: usd_candidate_25f_v1 (decision rules usd-l1-decision-rules-v1.0.0, " +
    "rulebook usd-l1-factor-rulebook-v1.0.0, FROZEN_EXPERIMENTAL); the adapter read 24 of 24 model fields from " +
    "seal h1-v12 and the offline run allowed 17 of 521 sessions; condition readiness: ";
  [1, 2, 3, 4].forEach((id) => {
    assert.match(readiness(id), /^collected model inputs: /);
    assert.equal(readiness(id).includes(EXECUTABLE_WORD), true, `condition ${id} states the executable model apart`);
  });
  assert.match(readiness(1), /4582 of 4689 declared input-sessions present in the accepted sealed dataset v12 \(h1-v12\), 107 absent; the DXY\.cash outcome tape carries 477 of 521 sessions/);
  assert.match(readiness(1), /condition readiness: scored$/);
  assert.match(readiness(2), /BTC\/USD 0 of 521 sessions carry an outcome/);
  assert.match(readiness(2), /condition readiness: scored on three of four markets \(BTC\/USD not scored, 0 of 521 sessions carry an outcome\)$/);
  assert.match(readiness(3), /five-minute tape EURUSD 0, XAUUSD 0, NAS100 0, BTCUSD 0 of 521 sessions; pre-session ladder 41 of 521 sessions from 1 archived snapshot stamped 2026-10-04T16:14:19Z carrying 22 rungs; declared setups 0/);
  assert.match(readiness(3), /condition readiness: blocked on no sealed five-minute execution tape and no declared pre-session ladder setups$/);
  assert.match(readiness(4), /condition readiness: blocked on the same tapes, ladders and setups the full grid needs, plus the midpoint grid they imply$/);
  // A blocked condition is not a collected-input count and the executable model is not a passing condition: the
  // readiness words are the report's own status words, not a score this module invents.
  const FOUR = read(SPEC.artefacts.fourConditions ? SPEC.artefacts.fourConditions.path
    : "data/usd-layer1-inputs/usd-25f-v12-four-condition-report-v1.json");
  [1, 2, 3, 4].forEach((id) => {
    const status = FOUR.conditions.find((condition) => condition.id === id).status;
    assert.equal(readiness(id).includes(status === "scored" ? "condition readiness: scored" : status === "blocked" ? "condition readiness: blocked" : "condition readiness: scored on three of four"), true);
  });
  assert.match(RESULT.evidence[5].lines[0], /^Condition 1, USD direction against the FTMO DXY\.cash: /);
  assert.match(RESULT.evidence[5].lines[0], /accuracy 44\.05%, Wilson 95% lower bound 33\.92%/);
  assert.match(RESULT.evidence[5].lines[1], /^Condition 2, direction across EUR\/USD, XAU\/USD, NAS100 and BTC\/USD: /);
  assert.match(RESULT.evidence[5].lines[1], /XAU\/USD \(OANDA broker spot quote\): 109 calls, 85 scored .*; accuracy 58\.82%/);
  assert.match(RESULT.evidence[5].lines[1], /NAS100 \(OANDA NAS100_USD broker CFD quote\): 109 calls, 89 scored .*; accuracy 51\.69%/);
  assert.match(RESULT.evidence[5].lines[2], /^BTC\/USD is not scored: sealed dataset version 12 carries no BTC\/USD series/);
  assert.match(RESULT.evidence[5].lines[3], /^Condition 3, Full L2L 5R mechanics test: blocked, 0 trades, win rate none, drawdown none, an empty equity curve/);
  assert.match(RESULT.evidence[5].lines[4], /^Condition 4, Half L2L 3R mechanics test: blocked, 0 trades/);
  // The seventh section reads the Phase 22 results: the accepted package, BTC/USD scored on the collected series,
  // and the two L2L reclaim simulations on the 41 ladder-eligible sessions. The artefact's limits are printed as
  // a list and its counts are the artefact's own.
  const PHASE22 = read(SPEC.artefacts.phase22Results.path);
  assert.deepEqual(RESULT.evidence[6].pairs.map((pair) => pair[0]), [
    "Four markets", "Eligible ladder", "Execution basis", "Private tapes"
  ]);
  assert.match(RESULT.evidence[6].lines[0], /^The Phase 22 package was read on the intake contract and accepted: 8 of 8 checks passed; 2102 of 2102 files verified/);
  assert.match(RESULT.evidence[6].lines[0], /2081 of 2084 lane-session tapes \(99\.86 %\); 510 of 521 BTC\/USD sessions carry both boundary bars\.$/);
  assert.match(RESULT.evidence[6].lines[1], /^Condition 2, BTC\/USD, BTC\/USD \(FTMO BTCUSD broker crypto CFD, hourly mid\): 109 calls, 79 scored \(39 hit, 40 miss\), 28 flat, 2 with no outcome; accuracy 49\.37%, Wilson 95% lower bound 38\.63% against the frozen flat band 0\.553%\./);
  assert.match(RESULT.evidence[6].lines[1], /OANDA series filed apart, which reads 65 scored and accuracy 47\.69% on its own 409 sessions/);
  assert.match(RESULT.evidence[6].lines[2], /^Conditions 3 and 4, Documented L2L reclaim, full grid, target the next marked line, stop at reward\/5 on FTMO MT5 tick-rebuilt five-minute bid\/ask tapes .* armed first_per_pair over the 41 ladder-eligible sessions: 129 orders, 122 trades/);
  assert.match(RESULT.evidence[6].lines[2], /win rate 10\.38% over 106 resolved paths; R -20\.043 gross and net/);
  assert.match(RESULT.evidence[6].lines[3], /^Conditions 3 and 4, Documented L2L reclaim, half grid, target the next half line, stop at reward\/3/);
  assert.match(RESULT.evidence[6].lines[3], /win rate 25% over 128 resolved paths; R 3\.1498 gross and net/);
  assert.match(RESULT.evidence[6].lines[4], /^Second source, not the primary basis: /);
  assert.equal(RESULT.evidence[6].lines.length, 7, "two lines of intake and accuracy, four of the two sources and two rules, and the line that the sealed report is unchanged");
  assert.match(RESULT.evidence[6].lines[6], /^The four-condition report over the sealed record is unchanged/);
  assert.match(RESULT.evidence[6].pairs[0][1], /XAU\/USD .*accuracy 58\.82%/);
  assert.match(RESULT.evidence[6].pairs[0][1], /BTC\/USD \(FTMO BTCUSD broker crypto CFD, hourly mid\): 109 calls, 79 scored/);
  assert.match(RESULT.evidence[6].pairs[1][1], /^41 of 521 sessions \(2026-10-05 to 2026-11-30\) from l2l-levels-2026-10-04T16-14-19Z\.json stamped 2026-10-04T16:14:19Z; 480 sessions excluded: owner decision D2/);
  assert.match(RESULT.evidence[6].pairs[2][1], /^closed M5 candles, bid closes: held, then left, then reclaimed/);
  assert.match(RESULT.evidence[6].pairs[2][1], /limit buy at the line fills when ask\.low <= line; exit at the bid/);
  assert.match(RESULT.evidence[6].pairs[2][1], /limit sell at the line fills when bid\.high >= line; exit at the ask/);
  assert.match(RESULT.evidence[6].pairs[3][1], /private local research copy/);
  assert.equal(RESULT.evidence[6].list.length, PHASE22.limits.length, "the limits are the artefact's own");
  assert.match(RESULT.evidence[6].list[0], /^BTC\/USD is scored on the FTMO BTCUSD broker crypto CFD series/);
  // The last two sections are lists only: what the evidence proves, and what it does not claim.
  assert.deepEqual(Object.keys(RESULT.evidence[7]), ["title", "list"]);
  assert.deepEqual(Object.keys(RESULT.evidence[8]), ["title", "list"]);
  assert.equal(RESULT.evidence[7].list.length, 10);
  assert.equal(RESULT.evidence[8].list.length, 10);
});

test("the summary sentence is the same four counts in the same order, and it is not a readiness claim", () => {
  assert.equal(RESULT.sentence,
    "Summary: 0 of 25 ready · 11 identified, not ready · 6 without an established identity · 8 not asked · " +
    "the offline run allowed 17 of 521 sessions, carried 109 research calls and 17 trades over sealed dataset version 12 (h1-v12)");
  assert.equal(RESULT.sum.sentence, RESULT.sentence);
  assert.equal(RESULT.sentence.startsWith("Summary: 0 of 25 ready"), true);
  // Each word in the sentence is the manifest's own word, not one written into the module.
  assert.equal(SPEC.source_words.identified, "Identified");
  assert.equal(SPEC.source_words.not_identified, "Not identified");
  assert.equal(SPEC.engine_words.ready, "Ready");
  assert.equal(SPEC.engine_words.not_ready, "Not ready");
});

test("the three layers are carried on the card's foot and no layer is summed with another", () => {
  assert.deepEqual(Object.keys(RESULT.sum.layers), ["values", "packaged", "ready"]);
  // The first two layers count the accepted sealed dataset v12 itself; the ledger's own v10 count is quoted
  // beside them, named as the ledger's, never in their place.
  assert.equal(RESULT.sum.layers.values.label, "Stored in accepted sealed dataset v12");
  assert.match(RESULT.sum.layers.values.word,
    /^4582 of 4689 requested input-sessions present in the accepted sealed dataset v12 \(h1-v12\), sealed 2026-12-27, 107 absent \(2\.28%\)\./);
  assert.match(RESULT.sum.layers.values.word,
    /The seal record restates no stale count; the phase 12 gap ledger counted 135 stale input-sessions under the declared freshness rules on its own sealed dataset v10\.$/);
  assert.match(RESULT.sum.layers.packaged.word,
    /^10 of 25 rows have every declared input present on all 521 sessions in the accepted sealed dataset v12; on the phase 12 gap ledger's own dataset v10, 7 of 25 rows had every declared input present and fresh$/);
  assert.match(RESULT.sum.layers.ready.word, /^17 of 521 sessions allowed by the offline run/);
  // None of the three words quotes another layer's total, and the card never prints one percentage of readiness.
  assert.equal(/ready/.test(RESULT.sum.layers.values.word), false);
  assert.equal(/ready/.test(RESULT.sum.layers.packaged.word), false);
  assert.equal(/%/.test(RESULT.sum.layers.ready.word), false);
  assert.equal(RESULT.sum.cardReady, false);
});

test("the word table falls back to the four declared words when a manifest declares none", () => {
  const table = INTENDED.sourceWordTable({});
  assert.deepEqual(table, {
    identified: "Identified",
    in_progress: "In progress",
    not_identified: "Not identified",
    unreported: "Not yet reported",
    states: {},
    refused: "not_identified",
    noSource: "not_identified"
  });
});
