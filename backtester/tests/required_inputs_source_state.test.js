"use strict";

// The Source column's three words on the intended book, held apart from each other.
//
// The manifest declares which ledger access state prints which of the three words, and the ledger's own
// source_access_state is the evidence. These tests hold the table to the ledger: every state the ledger uses is
// listed, a state the table does not list falls to the negative word, a bundle the executable refuses is never
// Identified whatever the ledger records, only work under way prints a blocker (attributed to the ledger), and a
// row that is not asked for prints no word at all. No DOM and no clock is needed: sourceState() takes plain
// objects.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const read = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));

// The page loads the two modules the checklist reads before the checklist itself, so the test does too.
require("../assets/required-inputs-model.js");
require("../assets/required-inputs-intended.js");
const checklist = require("../assets/required-inputs-checklist.js");

const MANIFEST = read("backtester/assets/backtest-engine-v2.manifest.json");
const BACKTEST = MANIFEST.build.assets[0].backtests[0];
const spec = BACKTEST.requirements;

// The four artefacts the requirement set names, read from the manifest and nowhere else.
function loaded() {
  const out = {};
  Object.keys(spec.artefacts).forEach((key) => { out[key] = read(spec.artefacts[key].path); });
  return out;
}

const ARTEFACTS = loaded();
const result = checklist.build(loaded(), spec, BACKTEST);
const row = (code) => result.rows.find((entry) => entry.numberLabel === code);
const words = spec.source_words;


test("the word table covers every ledger state, and each state prints its own word", () => {
  const table = words.states;
  const states = [...new Set(ARTEFACTS.ledger.ledger.factors.map((factor) => factor.source_access_state))];
  assert.ok(states.length > 10, "the ledger's access states have collapsed into a handful");
  states.forEach((state) => {
    assert.ok(Object.prototype.hasOwnProperty.call(table, state),
      `the manifest maps no word to the ledger state ${state}`);
    assert.ok(["identified", "in_progress", "not_identified"].includes(table[state]),
      `the ledger state ${state} is mapped to a word the Source column never prints`);
  });
  const tone = { identified: "done", in_progress: "part", not_identified: "none" };
  result.rows.filter((entry) => entry.included).forEach((entry) => {
    const state = checklist.sourceState(entry, spec);
    // Two things answer before the table: a bundle the executable refuses, and a factor that names no declared
    // input and no series and is only a candidate at the cutoff. Both print the negative word.
    const cutoffOnly = !entry.lf.declared_inputs.length && !entry.f.series.length &&
      entry.definitionState === "NO_SOURCE_AT_THE_CUTOFF_CANDIDATE_ONLY";
    const expected = entry.refusals.length || cutoffOnly ? "not_identified" : (table[entry.lf.source_access_state] || "not_identified");
    assert.equal(entry.sourceKey, expected,
      `${entry.numberLabel} does not carry the word its state (${entry.lf.source_access_state}) maps to`);
    assert.equal(state.key, expected, `${entry.numberLabel} prints another word than its state maps to`);
    assert.equal(state.tone, tone[expected], `${entry.numberLabel} is painted as another word`);
    assert.equal(state.attribution, "ledger", "the word is the ledger's, and the row says so");
  });
  // Two rows are recorded in states the table reads as Identified and still print Not identified: F7 and F25 name
  // no source at the cutoff. F6 and F10 used to sit here as refused bundles; their bundles are read now, under
  // the labels the frozen rulebook puts on the readings.
  const overridden = result.rows
    .filter((entry) => entry.included && table[entry.lf.source_access_state] === "identified" && entry.sourceKey !== "identified")
    .map((entry) => entry.numberLabel);
  assert.deepEqual(overridden, ["F7", "F25"]);
});

test("a ledger state the manifest does not list falls to the negative word, never to Identified", () => {
  // F1 and F2 both read Identified on the real ledger, so both are moved to a state the table does not list. The
  // word a missing state prints is the negative one: an unreadable state is not evidence of an identity, and it is
  // not the amber word either, which would claim work is under way.
  const moved = loaded();
  moved.ledger.ledger.factors.forEach((factor) => {
    if (factor.factor_id === "F1") { factor.source_access_state = "identified_candidate_pending"; }
    if (factor.factor_id === "F2") { factor.source_access_state = null; }
  });
  const built = checklist.build(moved, spec, BACKTEST);
  ["F1", "F2"].forEach((code) => {
    const entry = built.rows.find((candidate) => candidate.numberLabel === code);
    const state = checklist.sourceState(entry, spec);
    assert.equal(entry.sourceKey, "not_identified");
    assert.equal(state.label, "Not identified");
    assert.equal(state.tone, "none");
    assert.equal(state.blocker, null);
  });
  assert.equal(built.sum.identified, 9);
  assert.equal(built.sum.notIdentified, 8);
  assert.match(built.sentence, /9 identified, not ready/);
  assert.match(built.sentence, /8 without an established identity/);
  // No row anywhere reads a word the manifest does not declare.
  const declared = [words.identified, words.in_progress, words.not_identified];
  built.rows.filter((entry) => entry.included).forEach((entry) => {
    assert.ok(declared.includes(checklist.sourceState(entry, spec).label));
  });
});

test("a bundle the executable refuses is never called Identified, whatever the ledger records", () => {
  const refused = result.rows.filter((entry) => entry.refusals.length).map((entry) => entry.numberLabel);
  assert.deepEqual(refused, ["F11"], "ice is the one bundle the adapter still refuses as a model field");
  refused.forEach((code) => {
    const entry = row(code);
    const state = checklist.sourceState(entry, spec);
    assert.equal(entry.sourceKey, "not_identified");
    assert.equal(state.label, "Not identified");
    assert.equal(state.tone, "none");
    assert.match(entry.reason,
      new RegExp("The executable's adapter refuses " + entry.refusals[0].input + " as a model field"));
  });
  // F11's own ledger state (raw_source_variant_conflict) already maps to Not identified; the refusal is stated
  // beside it rather than being what decides the word.
  assert.equal(words.states[row("F11").lf.source_access_state], "not_identified");
  assert.match(row("F11").reason, /refuses ice as a model field/);
  // The gold and qqq rows are read now, each carrying the label the frozen rulebook puts on its reading.
  assert.deepEqual(row("F6").refusals, []);
  assert.deepEqual(row("F10").refusals, []);
  assert.match(row("F6").reason, /OANDA|XAU\/USD/i);
  assert.match(row("F10").reason, /QQQ/);
});

test("only work under way prints a blocker, and the sentence is the ledger's", () => {
  const progressing = result.rows.filter((entry) => checklist.sourceState(entry, spec).key === "in_progress");
  assert.deepEqual(progressing.map((entry) => entry.numberLabel), ["F16"],
    "the ledger records work under way on one factor only");
  const state = checklist.sourceState(progressing[0], spec);
  assert.equal(state.label, "In progress");
  assert.equal(state.tone, "part");
  assert.equal(state.attribution, "ledger");
  assert.equal(state.blocker, progressing[0].sourceBlocker);
  assert.match(state.blocker, /positioning report/);
  assert.match(state.blocker, /lag and revision practice/);
  // Every other row included in the book prints no blocker at all, whatever its state.
  result.rows.filter((entry) => entry.included && entry.numberLabel !== "F16").forEach((entry) => {
    assert.equal(checklist.sourceState(entry, spec).blocker, null,
      `${entry.numberLabel} prints a blocker without work under way`);
  });
});

test("a row that is not asked for prints no source word, only the absence of the question", () => {
  const notAsked = result.rows.filter((entry) => !entry.included);
  assert.deepEqual(notAsked.map((entry) => entry.numberLabel),
    ["F9", "F13", "F14", "F15", "F18", "F20", "F21", "F22"]);
  notAsked.forEach((entry) => {
    assert.equal(entry.sourceKey, null, "a row that asks for nothing carries no ledger state");
    assert.equal(entry.status, "excluded");
    assert.deepEqual(checklist.sourceState(entry, spec), { label: null, tone: "muted", key: "not_applicable" });
    // The ledger still records an access state for the factor; it is the requirement state that says the row asks
    // for nothing, so the ledger's word is never printed against it.
    assert.ok(["NO_SEPARATE_OBSERVATION", "INACTIVE", "EXCLUDED"].includes(entry.requirementState),
      `${entry.numberLabel} asks for nothing for another reason than the three the ledger allows`);
    assert.notEqual(words.states[entry.lf.source_access_state], undefined);
  });
});

test("the words the panel prints are the words the manifest declares", () => {
  assert.deepEqual(
    [words.identified, words.in_progress, words.not_identified, words.unreported],
    ["Identified", "In progress", "Not identified", "Not yet reported"]
  );
  // "In progress" is a statement about work under way, and says what it does not mean.
  assert.deepEqual(Object.keys(words.means).sort(),
    ["identified", "in_progress", "not_identified", "unreported"]);
  assert.match(words.means.in_progress, /does not mean an identity is accepted/);
  assert.match(words.means.in_progress, /value was collected/);
  // The identified word names what it does not claim, including the refused bundle, and the negative word names
  // the four ways a factor reaches it rather than claiming a value is absent.
  assert.match(words.means.identified, /never printed for a bundle the executable refuses/);
  assert.match(words.means.not_identified, /no source was named at the cutoff/);
  assert.match(words.means.not_identified, /the executable refuses the only bundle that carries it/);
});

// The legend is four terms and no fifth, and each definition is the requirement set's own sentence. A legend that
// wrote its own prose would be a second opinion about the column; this one can only repeat it. The engine term is
// the one that is not simply the printed word, so the test holds the word the column prints beside it.
test("the legend defines four words with the requirement set's own sentences", () => {
  const terms = checklist.legendTerms(spec);
  assert.equal(terms.length, 4, "the legend is the three source words and the one engine word");
  assert.deepEqual(terms.map((term) => term.key), ["identified", "in_progress", "not_identified", "engine_ready"]);
  assert.deepEqual(
    terms.map((term) => term.term),
    ["Identified", "In progress", "Not identified", "Engine input ready"]
  );
  // The chips in the legend carry the tones the row chips carry, so word and tone agree.
  assert.deepEqual(terms.map((term) => term.tone), ["done", "part", "none", "done"]);
  // The first three are the printed word itself; the fourth names its column and repeats the word that column
  // prints, because "Ready" is shorter than "Engine input ready" and the row must not look like a different word.
  assert.deepEqual(terms.map((term) => term.printed), ["Identified", "In progress", "Not identified", "Ready"]);
  // No sentence is new: every definition appears verbatim in the manifest the panel reads.
  const raw = fs.readFileSync(path.join(ROOT, "backtester/assets/backtest-engine-v2.manifest.json"), "utf8");
  const declared = {
    identified: words.means.identified,
    in_progress: words.means.in_progress,
    not_identified: words.means.not_identified,
    engine_ready: spec.engine_words.means.ready
  };
  terms.forEach((term) => {
    assert.equal(term.meaning, declared[term.key], `the ${term.key} definition must be the declared sentence`);
    assert.ok(raw.includes(term.meaning), `the ${term.key} definition must be read from the manifest, not written here`);
  });
  // A word the legend does not define is not smuggled in under another name.
  assert.equal(terms.some((term) => term.key === "unreported"), false);
});

// A requirement set that declares no definitions draws no legend, rather than four empty lines.
test("a requirement set without declared meanings draws no legend terms", () => {
  const terms = checklist.legendTerms({
    source_words: { identified: "Identified", in_progress: "In progress", not_identified: "Not identified", means: {} },
    engine_words: {}
  });
  assert.deepEqual(terms, []);
});

