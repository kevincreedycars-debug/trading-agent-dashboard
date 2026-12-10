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

test("a genuinely unidentified factor keeps the negative word, in grey", () => {
  for (const code of ["F11", "F12", "F13"]) {
    const state = checklist.sourceState(row(code), spec(), FEED);
    assert.equal(state.label, "Not identified", `${code} is not unidentified any more`);
    assert.equal(state.key, "not_identified");
    assert.equal(state.tone, "none", `${code} is painted as progress without a candidate`);
    assert.equal(state.blocker, undefined);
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

// The legend is four terms and no fifth, and each definition is the requirement set's own sentence. A legend that
// wrote its own prose would be a second opinion about the column; this one can only repeat it. The engine term is
// the one that is not simply the printed word, so the test holds the word the column prints beside it.
test("the legend defines four words with the requirement set's own sentences", () => {
  const block = requirementBlock();
  const terms = checklist.legendTerms(block);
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
    identified: block.source_words.means.identified,
    in_progress: block.source_words.means.in_progress,
    not_identified: block.source_words.means.not_identified,
    engine_ready: block.engine_words.means.ready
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

