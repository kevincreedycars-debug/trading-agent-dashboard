/**
 * The H1 gatherer's partial-progress contract.
 *
 * These tests guard the vocabulary a caller reads while a fetch is running: that an input the run has
 * not reached is a visible state and not an absent row, that `partial` cannot be claimed without a
 * record count, that a finished input never reopens, and that `missing` (availability), `blocked`
 * (access) and `failed` (this run) are three different answers.
 */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const {
  JOURNAL_VERSION,
  STATES,
  STATE_MEANING,
  DISTINCTIONS,
  TERMINAL_STATES,
  COUNT_CLAIMING_STATES,
  TRANSITIONS,
  classifyProgress,
  createJournal,
  recordInput,
  finishJournal,
  summarize,
  formatSummary,
  writeJournal,
  readJournal,
} = require("../lib/layer1_backtesting/h1_progress");

test("every state has a meaning and the three distinctions stay apart", () => {
  assert.deepEqual(STATES, ["planned", "fetching", "partial", "complete", "missing", "blocked", "failed"]);
  for (const state of STATES) {
    assert.equal(typeof STATE_MEANING[state], "string", `${state} has no meaning`);
    assert.ok(STATE_MEANING[state].length > 20, `${state} meaning is too short to be a sentence`);
  }
  assert.deepEqual(Object.keys(DISTINCTIONS).sort(), ["blocked", "failed", "missing"]);
  assert.match(DISTINCTIONS.missing, /^availability/);
  assert.match(DISTINCTIONS.blocked, /^access/);
  assert.match(DISTINCTIONS.failed, /^execution/);
  assert.deepEqual(TERMINAL_STATES.slice().sort(), ["blocked", "complete", "failed", "missing"]);
  assert.deepEqual(COUNT_CLAIMING_STATES.slice().sort(), ["complete", "missing", "partial"]);
});

test("a new journal publishes every requested input as planned, with no count", () => {
  const journal = createJournal({ run_id: "run-1", inputs: ["vix", "gold"], sessions_expected: 725 });
  assert.equal(journal.journal_version, JOURNAL_VERSION);
  assert.equal(journal.finished_at, null);
  assert.deepEqual(Object.keys(journal.inputs), ["vix", "gold"]);
  for (const entry of Object.values(journal.inputs)) {
    assert.equal(entry.state, "planned");
    assert.equal(entry.sessions_expected, 725);
    assert.equal(entry.sessions_with_records, null, "a planned input claims no records");
  }
  assert.throws(() => createJournal({ inputs: [] }), /at least one input/);
  assert.throws(() => createJournal({ inputs: ["vix", "vix"] }), /unique input keys/);
});

test("a fetch walks planned to fetching to partial to complete and keeps both counts", () => {
  const journal = createJournal({ run_id: "run-2", inputs: ["broad"], sessions_expected: 725 });
  recordInput(journal, "broad", { state: "fetching" });
  assert.equal(journal.inputs.broad.state, "fetching");
  assert.equal(journal.inputs.broad.sessions_with_records, null);

  recordInput(journal, "broad", { sessions_expected: 725, sessions_with_records: 400 });
  assert.equal(journal.inputs.broad.state, "partial", "counts decide the state when no state is given");
  assert.equal(journal.inputs.broad.sessions_with_records, 400);

  recordInput(journal, "broad", { sessions_expected: 725, sessions_with_records: 725 });
  assert.equal(journal.inputs.broad.state, "complete");

  const summary = summarize(finishJournal(journal, { finished_at: "2026-01-01T00:00:00.000Z" }));
  assert.equal(summary.by_state.complete, 1);
  assert.equal(summary.inputs_pending, 0);
  assert.equal(summary.inputs_counted, 1);
  assert.equal(summary.sessions_with_records_total, 725);
  assert.equal(summary.share_of_expected_percent, 100);
  assert.match(formatSummary(summary), /complete 1/);
});

test("partial is only legal between zero and the window", () => {
  assert.equal(classifyProgress({ sessions_expected: 725, sessions_with_records: 0 }), "missing");
  assert.equal(classifyProgress({ sessions_expected: 725, sessions_with_records: 1 }), "partial");
  assert.equal(classifyProgress({ sessions_expected: 725, sessions_with_records: 724 }), "partial");
  assert.equal(classifyProgress({ sessions_expected: 725, sessions_with_records: 725 }), "complete");
  assert.throws(() => classifyProgress({ sessions_expected: 725, sessions_with_records: 726 }), /may not exceed/);
  assert.throws(() => classifyProgress({ sessions_expected: 0, sessions_with_records: 0 }), /positive/);
  assert.throws(() => classifyProgress({ sessions_expected: 725, sessions_with_records: -1 }), /non-negative/);
});

test("a finished input never reopens, and a run cannot skip the ladder", () => {
  const complete = createJournal({ run_id: "run-3", inputs: ["vix"] });
  recordInput(complete, "vix", { state: "fetching" });
  recordInput(complete, "vix", { sessions_expected: 725, sessions_with_records: 725 });
  assert.equal(complete.inputs.vix.state, "complete");
  assert.throws(() => recordInput(complete, "vix", { state: "fetching" }), /is not a move the progress contract allows/);

  const missing = createJournal({ run_id: "run-4", inputs: ["gold"] });
  recordInput(missing, "gold", { state: "fetching" });
  recordInput(missing, "gold", { sessions_expected: 725, sessions_with_records: 0 });
  assert.equal(missing.inputs.gold.state, "missing");
  assert.throws(() => recordInput(missing, "gold", { state: "fetching" }), /is not a move the progress contract allows/);

  const fresh = createJournal({ run_id: "run-5", inputs: ["calendar"] });
  assert.throws(() => recordInput(fresh, "calendar", { sessions_expected: 725, sessions_with_records: 725 }), /not a move/);
  assert.throws(() => recordInput(fresh, "calendar", { state: "missing" }), /not a move/);
  assert.deepEqual(TRANSITIONS.planned, ["planned", "fetching", "blocked", "failed"]);
});

test("blocked and failed may carry counts without claiming them", () => {
  const journal = createJournal({ run_id: "run-6", inputs: ["ice", "real"] });
  recordInput(journal, "ice", { state: "blocked", blocked_code: "licence_required", reason: "no key" });
  assert.equal(journal.inputs.ice.state, "blocked");
  assert.equal(journal.inputs.ice.blocked_code, "licence_required");

  recordInput(journal, "real", { state: "fetching" });
  recordInput(journal, "real", { state: "failed", reason: "staged bundle refused", sessions_expected: 725, sessions_with_records: 455 });
  assert.equal(journal.inputs.real.state, "failed", "failed is this run, not a count of coverage");
  assert.equal(journal.inputs.real.sessions_with_records, 455, "the counts stay visible as context");
});

test("an explicit state may not contradict the counts it carries", () => {
  const journal = createJournal({ run_id: "run-7", inputs: ["spread"] });
  recordInput(journal, "spread", { state: "fetching" });
  assert.throws(
    () => recordInput(journal, "spread", { state: "complete", sessions_expected: 725, sessions_with_records: 455 }),
    /disagrees with its own counts/,
  );
  assert.throws(
    () => recordInput(journal, "spread", { state: "partial", sessions_expected: 725, sessions_with_records: 725 }),
    /disagrees with its own counts/,
  );
  // The same counts without a contradictory state are accepted and classified.
  recordInput(journal, "spread", { sessions_expected: 725, sessions_with_records: 455 });
  assert.equal(journal.inputs.spread.state, "partial");
});

test("a metadata-only patch cannot move an input backwards", () => {
  const journal = createJournal({ run_id: "run-8", inputs: ["qqq"] });
  recordInput(journal, "qqq", { state: "fetching" });
  recordInput(journal, "qqq", { sessions_expected: 725, sessions_with_records: 700 });
  recordInput(journal, "qqq", { files_read: 4, staged_file: "data/q.json" });
  assert.equal(journal.inputs.qqq.state, "partial");
  assert.equal(journal.inputs.qqq.files_read, 4);
  assert.equal(journal.inputs.qqq.sessions_with_records, 700);
});

test("an uncounted input is not counted as zero", () => {
  const journal = createJournal({ run_id: "run-9", inputs: ["vix", "gold", "calendar"], sessions_expected: 725 });
  recordInput(journal, "vix", { state: "fetching" });
  recordInput(journal, "vix", { sessions_expected: 725, sessions_with_records: 725 });
  recordInput(journal, "gold", { state: "blocked", blocked_code: "bundle_absent" });
  const summary = summarize(journal);
  assert.equal(summary.inputs_total, 3);
  assert.equal(summary.inputs_counted, 1, "only vix published both counts");
  assert.equal(summary.inputs_uncounted, 2);
  assert.equal(summary.sessions_expected_total, 725);
  assert.equal(summary.sessions_with_records_total, 725);
  assert.equal(summary.by_state.planned, 1, "calendar is still planned");
  assert.equal(summary.inputs_pending, 1, "only the planned input is still pending; blocked is terminal");
  assert.match(formatSummary(summary), /pending 1/);

  const empty = summarize(createJournal({ run_id: "run-10", inputs: ["front"], sessions_expected: 725 }));
  assert.equal(empty.inputs_counted, 0);
  assert.equal(empty.share_of_expected_percent, null);
  assert.match(formatSummary(empty), /no record counts published yet/);
});

test("the journal round-trips through disk", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "h1-progress-"));
  const file = path.join(directory, "nested", "progress.json");
  const journal = createJournal({ run_id: "run-11", inputs: ["front"], sessions_expected: 725, started_at: "2026-01-01T00:00:00.000Z" });
  recordInput(journal, "front", { state: "fetching", updated_at: "2026-01-01T00:00:01.000Z" });
  writeJournal(file, journal);
  const read = readJournal(file);
  assert.equal(read.run_id, "run-11");
  assert.equal(read.inputs.front.state, "fetching");
  assert.equal(read.state_meaning.partial, STATE_MEANING.partial);
  assert.deepEqual(read.states, STATES);
  fs.rmSync(directory, { recursive: true, force: true });
});
