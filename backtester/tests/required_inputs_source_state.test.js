"use strict";

// The Source column's three words, held apart from each other.
//
// The panel draws "Identified", "In progress" or "Not identified" from two artefacts: the row's own identity
// evidence, and the collection feed's record of what is in hand for the factor's route. These tests keep the
// three from collapsing: a factor that declares an input no artefact resolves keeps the negative word even when a
// candidate is in hand for it, a candidate without such a gap is progress (amber) and never "Identified", and an
// artefact that reports nothing is not a negative measurement. No DOM and no clock is needed: sourceState() takes
// plain objects.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const read = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));

const checklist = require("../assets/required-inputs-checklist.js");
const FEED = read("data/usd-layer1-inputs/usd-25f-collection-feed-v1.json");
const MANIFEST = read("backtester/assets/backtest-engine-v2.manifest.json");

function sourceWords() {
  const found = [];
  (function walk(node) {
    if (!node || typeof node !== "object") { return; }
    if (node.source_words && node.source_words.in_progress_states) { found.push(node.source_words); return; }
    Object.values(node).forEach(walk);
  })(MANIFEST);
  assert.equal(found.length, 1, "the manifest must declare exactly one source-word block");
  return found[0];
}

// The legend reads the whole requirement block, not only its word list: the definitions live beside the words.
function requirementBlock() {
  const found = [];
  (function walk(node) {
    if (!node || typeof node !== "object") { return; }
    if (node.source_words && node.source_words.means && node.engine_words && node.engine_words.means) {
      found.push(node);
      return;
    }
    Object.values(node).forEach(walk);
  })(MANIFEST);
  assert.equal(found.length, 1, "the manifest must declare exactly one block that defines both word families");
  return found[0];
}

// The shape the panel passes in: the word list from the manifest, plus a register row keyed by its own label.
function spec() {
  const words = sourceWords();
  return {
    source_words: {
      identified: words.identified,
      in_progress: words.in_progress,
      not_identified: words.not_identified,
      unreported: words.unreported,
      in_progress_states: words.in_progress_states.slice()
    },
    engine_words: {}
  };
}

function row(code, extra) {
  return Object.assign({
    included: true,
    identified: false,
    numberLabel: code,
    factorId: code,
    legs: [],
    note: null,
    nextAction: null
  }, extra || {});
}

const copy = (value) => JSON.parse(JSON.stringify(value));

// The record the model puts on a row (required-inputs-model.js, collectionView().factors): only the fields the
// panel prints, keyed by the factor number so a feed for another requirement set matches no row.
function record(code) {
  const entry = FEED.factors.find((item) => item.code === code);
  assert.ok(entry, `the feed no longer carries ${code}`);
  return {
    code,
    access: { state: entry.access.state, word: entry.access.word, words: entry.access.words },
    engine_input: { state: entry.engine_input.state, word: entry.engine_input.word, words: entry.engine_input.words },
    owner: entry.owner.slice(),
    next_action: entry.next_action,
    decision: entry.decision ? { status: entry.decision.status } : null
  };
}

test("a feed factor with a candidate reads In progress in amber, with its own blocker printed", () => {
  const credit = FEED.factors.find((entry) => entry.code === "F22");
  const state = checklist.sourceState(row("F22"), spec(), FEED);
  assert.equal(state.label, "In progress");
  assert.equal(state.tone, "part");
  assert.equal(state.key, "in_progress");
  assert.equal(state.investigation, credit.investigation.state);
  assert.equal(state.candidate, credit.investigation.candidate);
  assert.equal(state.blocker, credit.next_action, "the blocker printed is not the row's own next action");
  assert.ok(state.blocker.length > 20, "the blocker is a word, not a sentence");
});

test("a candidate in hand does not turn a declared input's gap into progress", () => {
  // F18 is the hard case: DGS3MO and DTB3 are both on record for its 3M bill leg, so the feed has a named
  // candidate for it, and CH-F18 is still UNRESOLVED. The word answers identity, so the row says "Not identified"
  // and prints the declared input and the register's next action rather than claiming work has been done.
  const front = FEED.factors.find((entry) => entry.code === "F18");
  assert.equal(front.investigation.state, "named_candidate", "the feed no longer carries the candidate this holds");
  const state = checklist.sourceState(row("F18", { identityGap: front.identity_gap }), spec(), FEED);
  assert.equal(state.label, "Not identified");
  assert.equal(state.tone, "none");
  assert.equal(state.key, "not_identified");
  assert.equal(state.identityGap, true);
  assert.equal(state.investigation, null);
  assert.equal(state.candidate, front.identity_gap.declared_input);
  assert.equal(state.blocker, front.identity_gap.next_action);
});

test("a factor that needs no external source keeps the negative word, and says why in the words under it", () => {
  // F17 is the row the negative word now describes, and it is not a negative measurement of a source: CH-F17 is
  // FIXED and reads the gatherer's own identity, clock, completeness and age states, so no candidate identity can
  // exist for it. The feed carries the stage, and the row paints grey rather than amber because "In progress"
  // would claim a collection. Until 2026-12-10 the same three words described F11/F12/F13; the owner's approval of
  // the FTMO proxy moved those rows to a candidate, and the feed still refuses to call them identified.
  const state = checklist.sourceState(row("F17"), spec(), FEED);
  assert.equal(state.label, "Not identified");
  assert.equal(state.key, "not_identified");
  assert.equal(state.tone, "none", "F17 is painted as progress although there is no source to collect");
  assert.equal(state.blocker, undefined);
  const quality = FEED.factors.find((entry) => entry.code === "F17");
  assert.equal(quality.access.state, "internal_rule_no_external_source");
  assert.match(quality.access.words, /no external provider to identify/);
  assert.match(quality.refresh.page_word_note, /three words and none means/);
  // The factors an owner approved an instrument for read as progress and never as identified.
  for (const code of ["F11", "F12", "F13"]) {
    const approved = checklist.sourceState(row(code), spec(), FEED);
    assert.equal(approved.label, "In progress", `${code} no longer reads as progress`);
    assert.equal(approved.key, "in_progress");
    assert.match(String(approved.blocker), /Coordinator:/, `${code}'s blocker is not the open decision`);
  }
});

test("a declared input with no identity on record keeps the negative word and prints the gap's own action", () => {
  // F18 is the factor that still carries a gap, so it is the fixture here. A factor that carries one says which
  // declared input is open and who moves next, rather than leaving a reader to infer it from a route stage.
  const gap = FEED.factors.find((entry) => entry.code === "F18").identity_gap;
  assert.ok(gap, "no factor publishes an identity gap any more");
  const state = checklist.sourceState(row("F11", { identityGap: gap }), spec(), FEED);
  assert.equal(state.label, "Not identified");
  assert.equal(state.tone, "none");
  assert.equal(state.key, "not_identified");
  assert.equal(state.candidate, gap.declared_input);
  assert.equal(state.blocker, gap.next_action);
  // The row's own identity evidence still comes first: no gap is published against a factor the artefacts identify.
  const identified = checklist.sourceState(row("F11", { identified: true, identityGap: gap }), spec(), FEED);
  assert.equal(identified.label, "Identified");
});

test("an identity the artefacts establish is Identified, and a candidate cannot weaken or upgrade it", () => {
  // F22 carries an evidenced candidate and would read In progress if the flag were the only input: the row's own
  // identity evidence has to win, because that flag is what the amber word is not allowed to become.
  const identified = checklist.sourceState(row("F22", { identified: true }), spec(), FEED);
  assert.equal(identified.label, "Identified");
  assert.equal(identified.tone, "done");
  assert.equal(identified.key, "identified");
  // And a factor no artefact reports at all is not a negative measurement.
  const unreported = checklist.sourceState(row("F99"), spec(), FEED);
  assert.equal(unreported.label, "Not yet reported");
  assert.equal(unreported.key, "unreported");
});

test("a stage that is progress on its own still prints a blocker, and an excluded factor is not asked", () => {
  // F1 carries a candidate through its stage as well; the blocker must still be a sentence from the feed.
  const vix = checklist.sourceState(row("F1"), spec(), FEED);
  assert.equal(vix.label, "In progress");
  assert.ok(String(vix.blocker || "").length > 20, "an amber row without a blocker tells a reader to guess");
  const excluded = checklist.sourceState(row("F22", { included: false }), spec(), FEED);
  assert.equal(excluded.label, null);
  assert.equal(excluded.key, "not_applicable");
});

test("the words the panel prints are the words the manifest declares", () => {
  const words = sourceWords();
  assert.deepEqual(
    [words.identified, words.in_progress, words.not_identified, words.unreported],
    ["Identified", "In progress", "Not identified", "Not yet reported"]
  );
  // "In progress" is a statement about work under way, and says what it does not mean.
  assert.match(words.means.in_progress, /does not mean an identity is accepted/);
  assert.match(words.means.in_progress, /terms allow storage/);
  assert.match(words.means.in_progress, /not mean the values were collected|value was collected/);
});

// The legend defines every word a row prints and no other, and each definition is the requirement set's own
// sentence. A legend that wrote its own prose would be a second opinion about the column; this one can only repeat
// it. Both engine terms are the ones that are not simply the printed word, so the test holds the word each column
// prints beside them - including the negative one, which is the word every row of this requirement set prints.
test("the legend defines every word its rows print, in the requirement set's own sentences", () => {
  const block = requirementBlock();
  const terms = checklist.legendTerms(block);
  assert.equal(terms.length, 5, "the legend is the three source words and both engine words");
  assert.deepEqual(terms.map((term) => term.key),
    ["identified", "in_progress", "not_identified", "engine_ready", "engine_not_ready"]);
  assert.deepEqual(
    terms.map((term) => term.term),
    ["Identified", "In progress", "Not identified", "Engine input ready", "Engine input not ready"]
  );
  // The chips in the legend carry the tones the row chips carry, so word and tone agree.
  assert.deepEqual(terms.map((term) => term.tone), ["done", "part", "none", "done", "none"]);
  // The first three are the printed word itself; the two engine terms name their column and repeat the word that
  // column prints, because "Ready" and "Not ready" are shorter than the term and the row must not look like a
  // different word.
  assert.deepEqual(terms.map((term) => term.printed),
    ["Identified", "In progress", "Not identified", "Ready", "Not ready"]);
  assert.deepEqual(terms.map((term) => term.printed !== term.term), [false, false, false, true, true]);
  // No sentence is new: every definition appears verbatim in the manifest the panel reads.
  const raw = fs.readFileSync(path.join(ROOT, "backtester/assets/backtest-engine-v2.manifest.json"), "utf8");
  const declared = {
    identified: block.source_words.means.identified,
    in_progress: block.source_words.means.in_progress,
    not_identified: block.source_words.means.not_identified,
    engine_ready: block.engine_words.means.ready,
    engine_not_ready: block.engine_words.means.not_ready
  };
  terms.forEach((term) => {
    assert.equal(term.meaning, declared[term.key], `the ${term.key} definition must be the declared sentence`);
    assert.ok(raw.includes(term.meaning), `the ${term.key} definition must be read from the manifest, not written here`);
  });
  // The two engine definitions answer opposite questions and are not the same sentence reused.
  assert.notEqual(declared.engine_ready, declared.engine_not_ready);
  assert.match(declared.engine_not_ready, /No run of this model has loaded/);
  // A word the legend does not define is not smuggled in under another name.
  assert.equal(terms.some((term) => term.key === "unreported"), false);
});

// The engine column is a different question from the source column, and neither is inferred from the other: a
// factor can be identified, and even packaged, while no run of this model has loaded what is packaged.
test("the engine column answers with the feed's own sentence, and no source word can make it ready", () => {
  const spec = requirementBlock();
  const factor = FEED.factors.find((entry) => entry.code === "F3");
  const row = { included: true, identified: true, numberLabel: "F3", recorded: record("F3"), engineReady: false };
  const engine = checklist.engineState(row, spec);
  assert.equal(engine.label, "Not ready");
  assert.equal(engine.key, "not_ready");
  assert.equal(engine.tone, "none");
  assert.equal(engine.record, "feed");
  assert.equal(engine.word, factor.engine_input.word);
  assert.equal(engine.blocker, factor.engine_input.words);
  assert.match(engine.blocker, /no run of this model has loaded it/);
  // The Source column's own answer is not consulted, in either direction.
  assert.deepEqual(checklist.engineState(Object.assign({}, row, { identified: false }), spec), engine);
  // A factor the feed does not carry prints the word and invents no sentence for it.
  const unreported = checklist.engineState({ included: true, numberLabel: "F99", engineReady: false }, spec);
  assert.equal(unreported.label, "Not ready");
  assert.equal(unreported.blocker, null);
  assert.equal(unreported.record, null);
  // And a row the engine has loaded is not given a blocker at all.
  const ready = checklist.engineState({ engineReady: true, recorded: record("F3") }, spec);
  assert.equal(ready.label, "Ready");
  assert.equal(ready.tone, "done");
  assert.equal(ready.blocker, null);
});

// A row that keeps the negative word without a candidate still states the feed's recorded action rather than
// leaving a reader to open the row: a decision or a permission is a real bottleneck, and it belongs under the word.
test("a grey row privileges the feed's recorded action over a guess, unless the feed records no source at all", () => {
  const feed = copy(FEED);
  // F6 is the fixture: with its candidate and its progress stage removed, nothing is left but the recorded action.
  const factor = feed.factors.find((entry) => entry.code === "F6");
  factor.investigation = { state: "none" };
  factor.access.state = "access_not_established";
  const state = checklist.sourceState(row("F6"), spec(), feed);
  assert.equal(state.label, "Not identified");
  assert.equal(state.tone, "none");
  assert.equal(state.key, "not_identified");
  assert.equal(state.record, true);
  assert.equal(state.blocker, factor.next_action);
  // F17 records that there is no external source to collect, so its word carries no action sentence.
  const internal = feed.factors.find((entry) => entry.code === "F17");
  assert.equal(internal.access.state, "internal_rule_no_external_source");
  const quiet = checklist.sourceState(row("F17"), spec(), feed);
  assert.equal(quiet.label, "Not identified");
  assert.equal(quiet.blocker, undefined);
  assert.equal(quiet.record, false);
});

// A requirement set that declares no definitions draws no legend, rather than four empty lines.
test("a requirement set without declared meanings draws no legend terms", () => {
  const terms = checklist.legendTerms({
    source_words: { identified: "Identified", in_progress: "In progress", not_identified: "Not identified", means: {} },
    engine_words: {}
  });
  assert.deepEqual(terms, []);
});

