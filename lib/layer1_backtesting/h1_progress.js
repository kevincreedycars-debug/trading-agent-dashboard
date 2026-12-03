/**
 * Partial-progress contract for the H1 evidence gatherer (research only).
 *
 * The gatherer used to publish nothing until a whole input had been fetched, parsed and validated, so
 * a caller could not tell four different situations apart: the run has not reached this input yet, the
 * run is reading it now, the publisher has no value for these mornings, and the run failed. This module
 * fixes one vocabulary and one journal, and the gatherer writes the journal after every state change.
 *
 * States, and only these:
 *   planned   the run intends to acquire this input; no request has been made
 *   fetching  files are being read; the record count is not known yet
 *   partial   some sessions in the window carry a record and some do not; both counts are published
 *   complete  every session in the window carries a record
 *   missing   the source was readable but no session in the window carries a record
 *   blocked   the source cannot be read without an action outside this milestone (licence, key, rule repair)
 *   failed    this run could not read the source, or the staged bundle was refused by the validator
 *
 * `missing`, `blocked` and `failed` answer three different questions and must never be collapsed:
 * coverage says nothing about availability, and availability says nothing about this run.
 *
 * Research only. Nothing here reads or writes a production path.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const JOURNAL_VERSION = "usd-l1-h1-progress-journal-v1";

/** Every state the contract allows, in the order a run moves through them. */
const STATES = ["planned", "fetching", "partial", "complete", "missing", "blocked", "failed"];

/** What each state claims, in the words a label or a tooltip may repeat. */
const STATE_MEANING = {
  planned: "the run intends to acquire this input and has not made a request yet",
  fetching: "files are being read, so the record count is not known yet",
  partial: "some sessions in the window carry a record and some do not; both counts are published",
  complete: "every session in the window carries a record",
  missing: "the source was readable but no session in the window carries a record",
  blocked: "the source cannot be read without an action outside this milestone (licence, key, rule repair)",
  failed: "this run could not read the source, or the staged bundle was refused by the validator",
};

/** The three answers a reader must never merge into "no data". */
const DISTINCTIONS = {
  missing: "availability: the publisher has no value for these mornings",
  blocked: "access: a licence, a key or a rule stands between the run and the source",
  failed: "execution: this run could not read a source it is allowed to read",
};

/** A state no later write may leave. A re-run starts a new journal with a new `run_id`. */
const TERMINAL_STATES = ["complete", "missing", "blocked", "failed"];

/**
 * The three states that are a claim about record counts, so a caller may not set one beside counts that
 * contradict it. `failed` and `blocked` may carry counts as context without claiming them.
 */
const COUNT_CLAIMING_STATES = ["partial", "complete", "missing"];


/** Allowed moves. Anything absent here is a contract violation, not a caller's choice. */
const TRANSITIONS = {
  planned: ["planned", "fetching", "blocked", "failed"],
  fetching: ["fetching", "partial", "complete", "missing", "blocked", "failed"],
  partial: ["partial", "fetching", "complete", "failed"],
  complete: ["complete"],
  missing: ["missing"],
  blocked: ["blocked"],
  failed: ["failed"],
};

/**
 * Fields every input entry carries. `sessions_expected` and `sessions_with_records` are legitimately
 * null before the window and the first read are known; they are still required to be present, so a
 * reader can tell "not known yet" from "zero".
 */
const REQUIRED_FIELDS = ["input", "state", "sessions_expected", "sessions_with_records", "updated_at"];

function nowIso() {
  return new Date().toISOString();
}

function assertState(state) {
  if (!STATES.includes(state)) {
    throw new Error(`unknown progress state ${JSON.stringify(state)}; allowed: ${STATES.join(", ")}`);
  }
  return state;
}

/**
 * Refuse a move the contract does not allow.
 *
 * The two moves worth naming: a terminal state never reopens (a re-run is a new journal), and nothing
 * may enter `partial` without a record count, because `partial` is a claim about counts.
 */
function assertTransition(from, to, input) {
  assertState(from);
  assertState(to);
  const allowed = TRANSITIONS[from];
  if (!allowed.includes(to)) {
    throw new Error(
      `input ${input || "?"}: ${from} -> ${to} is not a move the progress contract allows (allowed: ${allowed.join(", ")})`
    );
  }
  return to;
}

/**
 * Turn two counts into a state. This is the only place the "how far along is this input" decision is
 * made, so a caller cannot invent a second reading of the same numbers.
 */
function classifyProgress({ sessions_expected, sessions_with_records }) {
  const expected = Number(sessions_expected);
  const received = Number(sessions_with_records);
  if (!Number.isFinite(expected) || expected <= 0) {
    throw new Error("classifyProgress needs a positive sessions_expected count");
  }
  if (!Number.isFinite(received) || received < 0) {
    throw new Error("classifyProgress needs a non-negative sessions_with_records count");
  }
  if (received > expected) {
    throw new Error(
      `received ${received} record(s) for a window of ${expected} session(s); a bundle may not exceed the window`
    );
  }
  if (received === 0) return "missing";
  if (received < expected) return "partial";
  return "complete";
}

/**
 * Start a journal. Every requested input is published as `planned` immediately, which is the whole
 * point: an input the run has not reached yet is a visible state, not an absent row.
 */
function createJournal({ run_id, inputs, sessions_expected = null, started_at = nowIso() } = {}) {
  const keys = Array.isArray(inputs) ? inputs : Object.keys(inputs || {});
  if (!keys.length) throw new Error("a progress journal needs at least one input");
  const unique = [...new Set(keys)];
  if (unique.length !== keys.length) throw new Error("a progress journal needs unique input keys");
  const journal = {
    journal_version: JOURNAL_VERSION,
    run_id: run_id || `h1-progress-${started_at}`,
    started_at,
    updated_at: started_at,
    finished_at: null,
    sessions_expected,
    states: STATES.slice(),
    state_meaning: { ...STATE_MEANING },
    distinctions: { ...DISTINCTIONS },
    inputs: {},
  };
  for (const key of unique) {
    journal.inputs[key] = {
      input: key,
      state: "planned",
      sessions_expected,
      sessions_with_records: null,
      first_observation: null,
      last_observation: null,
      files_read: null,
      files_failed: null,
      staged_file: null,
      imported: false,
      blocked_code: null,
      reason: null,
      updated_at: started_at,
    };
  }
  return journal;
}

function assertEntry(entry) {
  for (const field of REQUIRED_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(entry, field)) {
      throw new Error(`progress entry for ${entry.input || "?"} is missing ${field}`);
    }
  }
  assertState(entry.state);
  if (entry.state === "partial") {
    const expected = Number(entry.sessions_expected);
    const received = Number(entry.sessions_with_records);
    if (!Number.isFinite(expected) || !Number.isFinite(received) || !(received > 0 && received < expected)) {
      throw new Error(`progress entry for ${entry.input} claims partial without 0 < records < expected`);
    }
  }
  return entry;
}

/**
 * Merge a patch into one input's entry and enforce the contract.
 *
 * The state is decided in this order: an explicit `patch.state` wins, otherwise both counts are
 * classified by `classifyProgress`, otherwise the entry keeps the state it already had. A metadata-only
 * patch therefore cannot silently move an input backwards. An explicit state is still checked against
 * the counts it carries: a bundle of 455 records out of 725 may not be called `complete`, and may not be
 * called `partial` and `failed` at the same time - `failed` is about this run, so it is allowed to carry
 * counts without claiming them.
 */
function recordInput(journal, key, patch = {}) {
  const entry = journal.inputs[key];
  if (!entry) throw new Error(`journal ${journal.run_id} has no input ${key}`);
  const merged = { ...entry, ...patch, input: key };
  const hasBothCounts = patch.sessions_with_records !== undefined && patch.sessions_expected !== undefined;
  const counted = hasBothCounts
    ? classifyProgress({
        sessions_expected: merged.sessions_expected,
        sessions_with_records: merged.sessions_with_records,
      })
    : null;
  if (patch.state !== undefined && counted && patch.state !== counted && COUNT_CLAIMING_STATES.includes(patch.state)) {
    throw new Error(
      `input ${key}: state ${patch.state} disagrees with its own counts (${merged.sessions_with_records}/${merged.sessions_expected} reads as ${counted})`
    );
  }
  const derived = patch.state !== undefined ? patch.state : counted || entry.state;
  assertTransition(entry.state, derived, key);
  merged.state = derived;
  merged.updated_at = patch.updated_at || nowIso();
  if (patch.sessions_expected !== undefined) merged.sessions_expected = patch.sessions_expected;
  if (patch.sessions_with_records !== undefined) merged.sessions_with_records = patch.sessions_with_records;
  assertEntry(merged);
  journal.inputs[key] = merged;
  journal.updated_at = merged.updated_at;
  if (journal.sessions_expected === null && merged.sessions_expected !== null) {
    journal.sessions_expected = merged.sessions_expected;
  }
  return journal;
}


/** Close the run. Every input must have reached a terminal state, or the summary says which did not. */
function finishJournal(journal, { finished_at = nowIso() } = {}) {
  journal.finished_at = finished_at;
  journal.updated_at = finished_at;
  return journal;
}

/** A reader's view: counts per state, and the one number a progress bar would show. */
function summarize(journal) {
  const entries = Object.values(journal.inputs);
  const by_state = {};
  for (const state of STATES) by_state[state] = 0;
  for (const entry of entries) by_state[entry.state] += 1;
  // Only entries that published both counts contribute to the totals: an input this run has not read
  // yet has no count, and a blocked input has no count either. Summing null as zero would claim the
  // publisher has no value when in fact nobody asked.
  const counted = entries.filter(
    (entry) => Number.isFinite(entry.sessions_with_records) && Number.isFinite(entry.sessions_expected)
  );
  const expected = counted.reduce((sum, entry) => sum + Number(entry.sessions_expected), 0);
  const received = counted.reduce((sum, entry) => sum + Number(entry.sessions_with_records), 0);
  return {
    run_id: journal.run_id,
    started_at: journal.started_at,
    updated_at: journal.updated_at,
    finished_at: journal.finished_at,
    inputs: entries.map((entry) => ({
      input: entry.input,
      state: entry.state,
      sessions_expected: entry.sessions_expected,
      sessions_with_records: entry.sessions_with_records,
      blocked_code: entry.blocked_code,
      reason: entry.reason,
      updated_at: entry.updated_at,
    })),
    by_state,
    inputs_total: entries.length,
    inputs_terminal: entries.filter((entry) => TERMINAL_STATES.includes(entry.state)).length,
    inputs_pending: entries.filter((entry) => !TERMINAL_STATES.includes(entry.state)).length,
    inputs_counted: counted.length,
    inputs_uncounted: entries.length - counted.length,
    sessions_expected_total: expected,
    sessions_with_records_total: received,
    share_of_expected_percent: expected ? Number(((received / expected) * 100).toFixed(2)) : null,
  };
}

/** One line a CLI may print after every input, so a person watching a long run sees movement. */
function formatSummary(summary) {
  const states = STATES.filter((state) => summary.by_state[state]).map((state) => `${state} ${summary.by_state[state]}`);
  const counts =
    summary.sessions_expected_total > 0
      ? `${summary.sessions_with_records_total}/${summary.sessions_expected_total} session record(s) over ${summary.inputs_counted} input(s)`
      : `no record counts published yet (${summary.inputs_uncounted} input(s) uncounted)`;
  return `${summary.run_id}: ${states.join(", ")} | ${counts} | pending ${summary.inputs_pending}`;
}

function writeJournal(file, journal) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(journal, null, 2)}\n`);
  return file;
}

function readJournal(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

module.exports = {
  JOURNAL_VERSION,
  STATES,
  STATE_MEANING,
  DISTINCTIONS,
  TERMINAL_STATES,
  COUNT_CLAIMING_STATES,
  TRANSITIONS,
  REQUIRED_FIELDS,
  assertState,
  assertTransition,
  classifyProgress,
  createJournal,
  recordInput,
  finishJournal,
  summarize,
  formatSummary,
  writeJournal,
  readJournal,
};
