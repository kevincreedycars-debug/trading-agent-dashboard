"use strict";

/**
 * The phase 10 intake check for the six Data Gatherer submissions of assignment `usd-25f-collection-002`: the
 * envelope pins the published assignment and the committed requirement, authorisation, table and dispatch
 * records, and each task is held to the rows its acceptance in note 38 names. A missing value is not zero, a stale
 * row keeps its printed value and stays ineligible, dataset version 9 is not edited, F7 and F25 stay absent rather
 * than zero and nothing here approves a rule, signs a PA-1, seals a dataset or promotes a route.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const {
  ASSIGNMENT_ID,
  BOUNDARY_CLAIMS,
  PHASE10_TASKS,
  validatePhase10Submission,
  withReferencedRows,
} = require("../lib/layer1_backtesting/usd_25f_collection_phase10_check");
const validator = require("../scripts/validate_usd_25f_collection_phase10_submission");

const PINS = validator.pins();
const HASH = "a".repeat(64);

const envelope = (taskId) => ({
  worker_id: "usd-25f-collection",
  assignment_id: ASSIGNMENT_ID,
  submission_id: `usd-25f-collection-002-${taskId.toLowerCase()}-v1`,
  task_id: taskId,
  version: "1",
  requirements_sha256: PINS.requirements_sha256,
  authorisation_sha256: PINS.authorisation_sha256,
  table_sha256: PINS.table_sha256,
  dispatch_sha256: PINS.dispatch_sha256,
  research_only: true,
  checks: { the_arithmetic_ties_to_the_filed_rows: true },
  claims: ["one sentence per claim, as note 38 asks"],
  negatives: [],
});

const judge = (submission) => validatePhase10Submission(submission, { pins: PINS });
const errorCodes = (verdict) => verdict.errors.map((entry) => entry.code);
const warningCodes = (verdict) => verdict.warnings.map((entry) => entry.code);
const dates = (count) =>
  Array.from({ length: count }, (_, index) => new Date(Date.UTC(2026, 0, 1) + index * 86400000).toISOString().slice(0, 10));

test("the intake pins the phase 10 assignment and the digests of the committed records", () => {
  assert.equal(PINS.worker_id, "usd-25f-collection");
  assert.equal(PINS.assignment_id, "usd-25f-collection-002");
  assert.equal(PINS.requirements_sha256, "f99fb94340b1d37a3c435df38ba1d45ff7df699399a89df0d58660549b1db347");
  assert.equal(PINS.authorisation_sha256, "c7aff718df071d23eceb93deacedb048d4280779ee643856e513288c3370fa97");
  assert.equal(PINS.dispatch_sha256, "228366d2a65b71f113898f47202d758318923ecb73d05c629bee60b08dd74c56");
  assert.match(PINS.table_sha256, /^[0-9a-f]{64}$/);
  assert.deepEqual(Object.keys(PHASE10_TASKS).sort(), ["DQ-09", "DQ-10", "DQ-11", "DQ-12", "DQ-13", "DQ-14"]);
  assert.equal(PHASE10_TASKS["DQ-09"].rows, 70);
  assert.equal(PHASE10_TASKS["DQ-11"].rows, 49);
  assert.equal(PHASE10_TASKS["DQ-12"].rows, 521);
  assert.equal(PHASE10_TASKS["DQ-12"].collects_values, false, "DQ-12 stores nothing: qqq stays quarantined");
  assert.equal(PHASE10_TASKS["DQ-13"].collects_values, false, "DQ-13 is an audit and promotes no route");
});

const tailRow = (observation, date, state) => ({
  observation,
  date,
  state,
  reason_code:
    state === "eligible"
      ? "TAIL_SESSION_CLOSED_FROM_STORED_SERIES"
      : state === "stale"
        ? "STALE_UNDER_H10_WEEKLY_CADENCE"
        : "NO_LEG_STORED",
  ledger_state: "collected",
  ledger_reason_code: "LEDGER_ROW_CARRIED_FORWARD",
  legs_sha256: HASH,
  bundle_sha256: HASH,
  value_present: state !== "missing",
  value: state === "missing" ? null : 0.1234,
  failed_rungs: state === "stale" ? ["fresh"] : [],
  received_at_utc: null,
});

const tailFixture = () => {
  const tailDates = dates(35);
  const spread = tailDates.map((date, index) => tailRow("spread", date, index === 0 ? "stale" : "eligible"));
  const broad = tailDates.map((date, index) => tailRow("broad", date, index < 8 ? "stale" : "eligible"));
  return {
    ...envelope("DQ-09"),
    rows: { inline: true, records: 70, rows: [...spread, ...broad] },
    counts: { rows: 70, spread: { eligible: 34, stale: 1 }, broad: { eligible: 27, stale: 8 } },
    staged: {
      spread: { file: "spread-tail-35.json", sha256: HASH, bytes: 1000 },
      broad: { file: "broad-tail-35.json", sha256: HASH, bytes: 1000 },
      status: "staged_not_sealed",
      dataset_v9_byte_unchanged: true,
    },
  };
};

test("DQ-09 admits the two 35-date tails and keeps a stale row stale with its printed value", () => {
  const accepted = judge(tailFixture());
  assert.equal(accepted.accepted, true, JSON.stringify(accepted.errors));
  assert.equal(accepted.verdict, "admitted_to_coordinator_review");
  assert.equal(accepted.lane, "usd-25f-tail");
  assert.deepEqual(accepted.counts.spread, { eligible: 34, stale: 1, missing: 0 });
  assert.deepEqual(accepted.counts.broad, { eligible: 27, stale: 8, missing: 0 });
  assert.deepEqual(accepted.counts.dates_per_observation, { spread: 35, broad: 35 });
  assert.equal(accepted.counts.rows, 70);

  const staleIndex = tailFixture().rows.rows.findIndex((row) => row.state === "stale");
  const lostValue = tailFixture();
  lostValue.rows.rows[staleIndex] = { ...lostValue.rows.rows[staleIndex], value_present: false, value: null };
  assert.ok(errorCodes(judge(lostValue)).includes("DQ09_STALE_ROW_LOST_ITS_VALUE"));

  const noFailedRung = tailFixture();
  noFailedRung.rows.rows[staleIndex] = { ...noFailedRung.rows.rows[staleIndex], failed_rungs: [] };
  assert.ok(errorCodes(judge(noFailedRung)).includes("DQ09_STALE_ROW_WITHOUT_FAILING_RUNG"));

  const eligibleWithoutValue = tailFixture();
  eligibleWithoutValue.rows.rows[1] = { ...eligibleWithoutValue.rows.rows[1], value_present: false, value: null };
  assert.ok(errorCodes(judge(eligibleWithoutValue)).includes("DQ09_ELIGIBLE_ROW_WITHOUT_VALUE"));

  const eligibleFailingRung = tailFixture();
  eligibleFailingRung.rows.rows[1] = { ...eligibleFailingRung.rows.rows[1], failed_rungs: ["fresh"] };
  assert.ok(errorCodes(judge(eligibleFailingRung)).includes("DQ09_ELIGIBLE_ROW_FAILS_A_RUNG"));

  const duplicated = tailFixture();
  duplicated.rows.rows = [...duplicated.rows.rows, tailRow("spread", duplicated.rows.rows[0].date, "eligible")];
  assert.ok(errorCodes(judge(duplicated)).includes("DQ09_DUPLICATE_ROW"));

  const stranger = tailFixture();
  stranger.rows.rows = [...stranger.rows.rows, tailRow("qqq", "2026-06-01", "eligible")];
  assert.ok(errorCodes(judge(stranger)).includes("DQ09_OBSERVATION_UNRECOGNISED"));

  const badDate = tailFixture();
  badDate.rows.rows = [...badDate.rows.rows, tailRow("spread", "18/12/2026", "eligible")];
  assert.ok(errorCodes(judge(badDate)).includes("DQ09_DATE_INVALID"));

  const short = tailFixture();
  short.rows.rows = short.rows.rows.filter((row) => row.date !== "2026-02-04");
  assert.ok(errorCodes(judge(short)).includes("DQ09_DATES_NOT_35"));

  const filled = tailFixture();
  filled.rows.rows[2] = { ...filled.rows.rows[2], carried_forward: true };
  assert.ok(errorCodes(judge(filled)).includes("P10_FILL_OR_CARRY_FORWARD"));

  const sealed = tailFixture();
  sealed.staged = { ...sealed.staged, status: "sealed" };
  assert.ok(errorCodes(judge(sealed)).includes("DQ09_STAGED_STATUS"));

  const editedV9 = tailFixture();
  editedV9.staged = { ...editedV9.staged, dataset_v9_byte_unchanged: false };
  assert.ok(errorCodes(judge(editedV9)).includes("DQ09_DATASET_V9_CHANGED"));

  const wrongCounts = tailFixture();
  wrongCounts.counts = { ...wrongCounts.counts, broad: { eligible: 28, stale: 7 } };
  assert.ok(errorCodes(judge(wrongCounts)).includes("DQ09_COUNTS_INCONSISTENT"));

  const noCounts = tailFixture();
  delete noCounts.counts;
  assert.ok(errorCodes(judge(noCounts)).includes("DQ09_COUNTS_MISSING"));

  const noStaged = tailFixture();
  delete noStaged.staged;
  assert.ok(errorCodes(judge(noStaged)).includes("DQ09_STAGED_MISSING"));
});

const goldRow = (date, over) => ({
  observation: "input:gold",
  input: "gold",
  date,
  state: "missing",
  reason_code: "no_05:00_bar_on_session_date",
  value_present: false,
  value: null,
  amendment: "H1-A03",
  competing_instruments: [
    { instrument: "LBMA Gold Price benchmark", operator: "IBA" },
    { instrument: "COMEX gold futures", venue: "CME" },
  ],
  ...(over || {}),
});

const goldFixture = () => {
  const openDates = dates(7);
  return {
    ...envelope("DQ-10"),
    rows: { inline: true, records: 7, rows: openDates.map((date) => goldRow(date)) },
    rows_filed: { count: 7, dated: openDates },
    nothing_staged: { staged_files: [], dataset_v9_byte_unchanged: true },
  };
};

test("DQ-10 admits seven absences as absences and refuses a value that carries no capture", () => {
  const accepted = judge(goldFixture());
  assert.equal(accepted.accepted, true, JSON.stringify(accepted.errors));
  assert.equal(accepted.lane, "usd-25f-gold");
  assert.deepEqual(accepted.counts, { rows: 7, with_value: 0, absences: 7, staged: 0 });
  assert.equal(warningCodes(accepted).length, 0, "the LBMA/IBA and CME instruments are named on every row");

  const withValue = goldFixture();
  withValue.rows.rows[0] = goldRow(withValue.rows.rows[0].date, { state: "value", value_present: true, value: 2345.67, receipt_sha256: HASH });
  const valued = judge(withValue);
  assert.equal(valued.accepted, true, JSON.stringify(valued.errors));
  assert.equal(valued.counts.with_value, 1);

  const noCapture = goldFixture();
  noCapture.rows.rows[0] = goldRow(noCapture.rows.rows[0].date, { value_present: true, value: 2345.67 });
  assert.ok(errorCodes(judge(noCapture)).includes("DQ10_VALUE_WITHOUT_CAPTURE"));

  const absenceWithValue = goldFixture();
  absenceWithValue.rows.rows[0] = goldRow(absenceWithValue.rows.rows[0].date, { value: 0 });
  assert.ok(errorCodes(judge(absenceWithValue)).includes("DQ10_ABSENCE_CARRIES_A_VALUE"));

  const six = goldFixture();
  six.rows.rows = six.rows.rows.slice(0, 6);
  assert.ok(errorCodes(judge(six)).includes("DQ10_ROW_COUNT"));

  const staged = goldFixture();
  staged.nothing_staged = { staged_files: ["gold-absence-record.json"], dataset_v9_byte_unchanged: true };
  assert.ok(errorCodes(judge(staged)).includes("DQ10_ABSENCE_STAGED"));

  const editedV9 = goldFixture();
  editedV9.nothing_staged = { staged_files: [], dataset_v9_byte_unchanged: false };
  assert.ok(errorCodes(judge(editedV9)).includes("DQ10_DATASET_V9_CHANGED"));

  const declaredWrong = goldFixture();
  declaredWrong.rows_filed = { count: 8, dated: [...declaredWrong.rows_filed.dated] };
  assert.ok(errorCodes(judge(declaredWrong)).includes("DQ10_COUNTS_INCONSISTENT"));

  const notGold = goldFixture();
  notGold.rows.rows[0] = { ...goldRow("2026-01-01"), observation: "input:spread", input: "spread" };
  assert.ok(errorCodes(judge(notGold)).includes("DQ10_NOT_GOLD"));

  const unamended = goldFixture();
  unamended.rows.rows[0] = goldRow(unamended.rows.rows[0].date, { amendment: undefined });
  assert.ok(warningCodes(judge(unamended)).includes("DQ10_AMENDMENT_NOT_NAMED"));

  const noCompeting = goldFixture();
  noCompeting.rows.rows[0] = goldRow(noCompeting.rows.rows[0].date, { competing_instruments: [] });
  assert.ok(warningCodes(judge(noCompeting)).includes("DQ10_COMPETING_INSTRUMENTS_NOT_NAMED"));
});

const calendarFamilies = () => ({
  bls_cpi: { digest_verified: true },
  bls_employment_situation: { digest_verified: true },
  bea_schedule: { digest_verified: true },
  fed_fomc_calendar: { digest_verified: true },
});

const calendarRow = (date, over) => ({
  session_date: date,
  state: "unknown",
  reason: "the stated schedule does not cover the session date",
  validator_code: "CAL_RULE_2_STATED_SCHEDULE_DOES_NOT_COVER_SESSION",
  all_families_verified: false,
  blocked_families: [{ family: "bea_schedule", codes: [{ code: "STATED_SCHEDULE_DOES_NOT_COVER_SESSION" }] }],
  families: calendarFamilies(),
  ...(over || {}),
});

const calendarFixture = () => ({
  ...envelope("DQ-11"),
  rows: { inline: true, records: 49, rows: dates(49).map((date) => calendarRow(date)) },
  counts: {
    rows_filed: 49,
    unknown_sessions_rerun: 49,
    verified_sessions_rerun: 472,
    sealed_records: 472,
    sessions_without_record: 49,
  },
});

test("DQ-11 files 49 unknown sessions and refuses a session that claims to have cleared every clause", () => {
  const accepted = judge(calendarFixture());
  assert.equal(accepted.accepted, true, JSON.stringify(accepted.errors));
  assert.equal(accepted.lane, "usd-25f-calendar-vintage");
  assert.equal(accepted.counts.rows, 49);
  assert.equal(accepted.counts.cleared_every_clause, 0);
  assert.deepEqual(accepted.counts.blocked_family_clauses, { "bea_schedule:STATED_SCHEDULE_DOES_NOT_COVER_SESSION": 49 });

  const claimed = calendarFixture();
  claimed.rows.rows[0] = calendarRow(claimed.rows.rows[0].session_date, { state: "verified", all_families_verified: true });
  const rejected = judge(claimed);
  assert.equal(rejected.accepted, false);
  assert.ok(errorCodes(rejected).includes("DQ11_CLAIMED_NOT_UNKNOWN"));

  const noBlocked = calendarFixture();
  noBlocked.rows.rows[0] = calendarRow(noBlocked.rows.rows[0].session_date, { blocked_families: [] });
  assert.ok(errorCodes(judge(noBlocked)).includes("DQ11_UNKNOWN_WITHOUT_BLOCKED_FAMILY"));

  const moved = calendarFixture();
  moved.counts = { ...moved.counts, sealed_records: 471 };
  assert.ok(errorCodes(judge(moved)).includes("DQ11_CALENDAR_MOVED"));

  const stagedWithoutClear = calendarFixture();
  stagedWithoutClear.staged = { records: 3, file: "calendar-staged.json" };
  assert.ok(errorCodes(judge(stagedWithoutClear)).includes("DQ11_STAGED_WITHOUT_A_CLEARED_SESSION"));

  const threeFamilies = calendarFixture();
  const families = calendarFamilies();
  delete families.fed_fomc_calendar;
  threeFamilies.rows.rows[0] = calendarRow(threeFamilies.rows.rows[0].session_date, { families });
  assert.ok(warningCodes(judge(threeFamilies)).includes("DQ11_FAMILIES_NOT_FOUR"));

  const duplicated = calendarFixture();
  duplicated.rows.rows = [...duplicated.rows.rows, calendarRow(dates(1)[0])];
  assert.ok(errorCodes(judge(duplicated)).includes("DQ11_DUPLICATE_SESSION"));
});

const equityRow = (date, over) => ({
  session_date: date,
  observation: "input:qqq",
  factor: "F10",
  state: "NOT_COLLECTED",
  reason_code: "PERMISSION_UNVERIFIED",
  qqq_value_written_by_this_pass: false,
  ...(over || {}),
});

const equityFixture = () => ({
  ...envelope("DQ-12"),
  rows: { inline: true, records: 521, rows: dates(521).map((date) => equityRow(date)) },
  counts: { rows_filed: 521, values_written: 0, sessions_collected: 0, collection_permitted: false, routes_on_record_read: 9 },
  nothing_stored: {
    values_written_under_input_qqq: 0,
    sessions_collected: 0,
    dataset_v9_qqq_bytes_before: HASH,
    dataset_v9_qqq_bytes_after: HASH,
    h1_v1_bytes_before: HASH,
    h1_v1_bytes_after: HASH,
  },
});

test("DQ-12 keeps the 521 sessions quarantined and refuses a written value, a collected session or a moved seal", () => {
  const accepted = judge(equityFixture());
  assert.equal(accepted.accepted, true, JSON.stringify(accepted.errors));
  assert.equal(accepted.lane, "usd-25f-equity");
  assert.equal(accepted.counts.rows, 521);
  assert.deepEqual(accepted.counts.by_state, { "NOT_COLLECTED|PERMISSION_UNVERIFIED": 521 });
  assert.equal(accepted.counts.values_written, 0);

  const written = equityFixture();
  written.rows.rows[0] = equityRow(written.rows.rows[0].session_date, { qqq_value_written_by_this_pass: true });
  assert.ok(errorCodes(judge(written)).includes("DQ12_VALUE_WRITTEN"));

  const collected = equityFixture();
  collected.rows.rows[0] = equityRow(collected.rows.rows[0].session_date, { state: "COLLECTED", reason_code: "CLOSE_FROM_OFFICIAL_SOURCE" });
  assert.ok(errorCodes(judge(collected)).includes("DQ12_ROW_NOT_QUARANTINED"));

  const permitted = equityFixture();
  permitted.counts = { ...permitted.counts, collection_permitted: true };
  assert.ok(errorCodes(judge(permitted)).includes("DQ12_COLLECTION_PERMITTED"));

  const noRoutes = equityFixture();
  noRoutes.counts = { ...noRoutes.counts, routes_on_record_read: 0 };
  assert.ok(errorCodes(judge(noRoutes)).includes("DQ12_ROUTES_NOT_READ"));

  const short = equityFixture();
  short.rows.rows = short.rows.rows.slice(0, 520);
  assert.ok(errorCodes(judge(short)).includes("DQ12_ROW_COUNT"));

  const movedQqq = equityFixture();
  movedQqq.nothing_stored = { ...movedQqq.nothing_stored, dataset_v9_qqq_bytes_after: "b".repeat(64) };
  assert.ok(errorCodes(judge(movedQqq)).includes("DQ12_SEALED_BYTES_MOVED"));

  const movedH1 = equityFixture();
  movedH1.nothing_stored = { ...movedH1.nothing_stored, h1_v1_bytes_after: "b".repeat(64) };
  assert.ok(errorCodes(judge(movedH1)).includes("DQ12_SEALED_BYTES_MOVED"));

  const noStatement = equityFixture();
  delete noStatement.nothing_stored;
  assert.ok(errorCodes(judge(noStatement)).includes("DQ12_NOTHING_STORED_ABSENT"));

  const badDate = equityFixture();
  badDate.rows.rows = [...badDate.rows.rows, equityRow("18/12/2026")];
  assert.ok(errorCodes(judge(badDate)).includes("DQ12_DATE_INVALID"));
});

const auditRow = (index, over) => ({
  audit_row: index + 1,
  source_id: `source-${index + 1}`,
  capture_path: `.local/usd25f/phase10-20261223/captures/source-${index + 1}.json`,
  anchor_sha256: HASH,
  carries_a_consensus_as_of_instant: "absent",
  carries_a_separable_first_print: false,
  supplies_a_pre_release_consensus_for_F7_or_F25: false,
  verdict: "no consensus as-of instant, no release clock and no vintage field in this capture",
  ...(over || {}),
});

const consensusFixture = () => ({
  ...envelope("DQ-13"),
  rows: {
    inline: true,
    records: 17,
    rows: Array.from({ length: 17 }, (_, index) => auditRow(index, index === 7 || index === 8 ? { carries_a_separable_first_print: true } : {})),
  },
  findings: [
    { id: "F-1", what: "no consensus as-of instant exists in the subscribed calendar" },
    { id: "F-2", what: "the BLS release archive holds a separable first print and no consensus" },
  ],
  counts: {
    sources_audited: 17,
    findings: 2,
    values_written: 0,
    observations_collected: 0,
    observations_staged: 0,
    routes_reaching_source_accepted: 0,
  },
});

test("DQ-13 keeps F7 and F25 absent, reads a separable first print as evidence and refuses a consensus claim", () => {
  const accepted = judge(consensusFixture());
  assert.equal(accepted.accepted, true, JSON.stringify(accepted.errors));
  assert.equal(accepted.lane, "usd-25f-f7consensus");
  assert.deepEqual(accepted.counts, { rows: 17, findings: 2, with_consensus_as_of: 0, with_first_print: 2 });

  const supplied = consensusFixture();
  supplied.rows.rows[0] = auditRow(0, { supplies_a_pre_release_consensus_for_F7_or_F25: true });
  assert.ok(errorCodes(judge(supplied)).includes("DQ13_CONSENSUS_SUPPLIED"));

  const asOf = consensusFixture();
  asOf.rows.rows[0] = auditRow(0, { carries_a_consensus_as_of_instant: true });
  assert.ok(errorCodes(judge(asOf)).includes("DQ13_CONSENSUS_AS_OF_CLAIMED"));

  const miscounted = consensusFixture();
  miscounted.counts = { ...miscounted.counts, sources_audited: 18 };
  assert.ok(errorCodes(judge(miscounted)).includes("DQ13_COUNTS_INCONSISTENT"));

  const noFindings = consensusFixture();
  noFindings.findings = [];
  noFindings.counts = { ...noFindings.counts, findings: 0 };
  assert.ok(errorCodes(judge(noFindings)).includes("DQ13_FINDINGS_MISSING"));

  const promoted = consensusFixture();
  promoted.counts = { ...promoted.counts, routes_reaching_source_accepted: 1 };
  assert.ok(errorCodes(judge(promoted)).includes("DQ13_ROUTE_PROMOTED"));

  const noDigest = consensusFixture();
  noDigest.rows.rows[0] = { ...auditRow(0), anchor_sha256: undefined };
  assert.ok(errorCodes(judge(noDigest)).includes("DQ13_DIGEST_MISSING"));

  const noVerdict = consensusFixture();
  noVerdict.rows.rows[0] = auditRow(0, { verdict: undefined });
  assert.ok(warningCodes(judge(noVerdict)).includes("DQ13_VERDICT_ABSENT"));
});

const quotationRow = (index) => ({
  id: `Q-${String(index + 1).padStart(2, "0")}`,
  document_id: `document-${(index % 9) + 1}`,
  quote: "the clause as the publisher prints it",
  source_url: "https://www.cboe.com/publish/terms/",
  fetch_instant_utc: "2026-12-23T15:04:11Z",
  capture_sha256: HASH,
});

const rightsFixture = () => ({
  ...envelope("DQ-14"),
  rows: { inline: true, records: 28, rows: Array.from({ length: 28 }, (_, index) => quotationRow(index)) },
  rights_records: [
    { record_id: "R-F1", factors: ["F1", "F14"], register_effect: "F1 stays blocked on the permission leg; no value is collected" },
    { record_id: "R-F6", factors: ["F6"], register_effect: "F6 stays on the owner decision list; a licence is not bought here" },
    { record_id: "R-F22", factors: ["F22"], register_effect: "F22 stays blocked until the owner writes; the request is a draft" },
  ],
  counts: {
    quotations: 28,
    documents_read: 9,
    rights_records: 3,
    enquiries_sent: 0,
    observations_stored: 0,
    values_written: 0,
    purchases: 0,
    routes_reaching_source_accepted: 0,
  },
  ice_permission_request: { status: "DRAFT_not_sent", sent: false, submitted_through_a_contact_form: false },
});

test("DQ-14 admits the 28 quotations and refuses a sent enquiry, a promoted route and a lane with no rights record", () => {
  const accepted = judge(rightsFixture());
  assert.equal(accepted.accepted, true, JSON.stringify(accepted.errors));
  assert.equal(accepted.lane, "usd-25f-rights");
  assert.deepEqual(accepted.counts, { quotations: 28, documents_quoted: 9, rights_records: 3 });
  assert.equal(warningCodes(accepted).length, 0);

  const sent = rightsFixture();
  sent.ice_permission_request = { status: "DRAFT_not_sent", sent: true };
  assert.ok(errorCodes(judge(sent)).includes("DQ14_ENQUIRY_SENT"));

  const submitted = rightsFixture();
  submitted.ice_permission_request = { status: "DRAFT_not_sent", submitted_through_a_contact_form: true };
  assert.ok(errorCodes(judge(submitted)).includes("DQ14_ENQUIRY_SENT"));

  const purchased = rightsFixture();
  purchased.counts = { ...purchased.counts, purchases: 1 };
  assert.ok(errorCodes(judge(purchased)).includes("DQ14_COUNTS_INCONSISTENT"));

  const promoted = rightsFixture();
  promoted.counts = { ...promoted.counts, routes_reaching_source_accepted: 1 };
  assert.ok(errorCodes(judge(promoted)).includes("DQ14_ROUTE_PROMOTED"));

  const uncovered = rightsFixture();
  uncovered.rights_records = uncovered.rights_records.filter((record) => !record.factors.includes("F22"));
  uncovered.counts = { ...uncovered.counts, rights_records: 2 };
  assert.ok(errorCodes(judge(uncovered)).includes("DQ14_LANE_NOT_COVERED"));

  const duplicated = rightsFixture();
  duplicated.rows.rows[1] = { ...duplicated.rows.rows[1], id: duplicated.rows.rows[0].id };
  assert.ok(errorCodes(judge(duplicated)).includes("DQ14_DUPLICATE_QUOTATION_ID"));

  const noQuote = rightsFixture();
  noQuote.rows.rows[0] = { ...noQuote.rows.rows[0], quote: undefined };
  assert.ok(errorCodes(judge(noQuote)).includes("DQ14_QUOTE_MISSING"));

  const noUrl = rightsFixture();
  noUrl.rows.rows[0] = { ...noUrl.rows.rows[0], source_url: "the publisher's terms page" };
  assert.ok(errorCodes(judge(noUrl)).includes("DQ14_SOURCE_URL_MISSING"));

  const noInstant = rightsFixture();
  noInstant.rows.rows[0] = { ...noInstant.rows.rows[0], fetch_instant_utc: "23 December 2026" };
  assert.ok(errorCodes(judge(noInstant)).includes("DQ14_FETCH_INSTANT_MISSING"));

  const noCapture = rightsFixture();
  noCapture.rows.rows[0] = { ...noCapture.rows.rows[0], capture_sha256: undefined };
  assert.ok(errorCodes(judge(noCapture)).includes("DQ14_CAPTURE_DIGEST_MISSING"));

  const noDraft = rightsFixture();
  delete noDraft.ice_permission_request;
  assert.ok(errorCodes(judge(noDraft)).includes("DQ14_ICE_DRAFT_MISSING"));

  const notDraft = rightsFixture();
  notDraft.ice_permission_request = { status: "queued_for_the_owner_to_send", sent: false };
  assert.ok(warningCodes(judge(notDraft)).includes("DQ14_DRAFT_STATUS"));
});

test("the envelope pins the assignment, the four committed digests, research-only and the boundary", () => {
  const baseline = judge(tailFixture());
  assert.equal(baseline.accepted, true, JSON.stringify(baseline.errors));
  assert.deepEqual(baseline.what_this_does_not_establish.length, 4);
  assert.match(baseline.what_this_does_not_establish.join(" "), /a missing value is not zero/);
  assert.match(baseline.what_this_does_not_establish.join(" "), /staged and not sealed/);

  const wrongWorker = judge({ ...tailFixture(), worker_id: "usd-25f-sentinel" });
  assert.ok(errorCodes(wrongWorker).includes("P10_ENVELOPE_WORKER_ID"));

  const wrongAssignment = judge({ ...tailFixture(), assignment_id: "usd-25f-collection-001" });
  assert.ok(errorCodes(wrongAssignment).includes("P10_ENVELOPE_ASSIGNMENT_ID"));

  const noVersion = judge({ ...tailFixture(), version: undefined });
  assert.ok(errorCodes(noVersion).includes("P10_ENVELOPE_VERSION_MISSING"));

  const noId = judge({ ...tailFixture(), submission_id: " " });
  assert.ok(errorCodes(noId).includes("P10_ENVELOPE_SUBMISSION_ID_MISSING"));

  for (const [field, code] of [
    ["requirements_sha256", "P10_ENVELOPE_REQUIREMENTS_SHA"],
    ["authorisation_sha256", "P10_ENVELOPE_AUTHORISATION_SHA"],
    ["table_sha256", "P10_ENVELOPE_TABLE_SHA"],
    ["dispatch_sha256", "P10_ENVELOPE_DISPATCH_SHA"],
  ]) {
    const stale = judge({ ...tailFixture(), [field]: "c".repeat(64) });
    assert.equal(stale.accepted, false);
    assert.ok(errorCodes(stale).includes(code), `${field} is pinned`);
  }

  const noDispatch = judge({ ...tailFixture(), dispatch_sha256: undefined });
  assert.equal(noDispatch.accepted, true, JSON.stringify(noDispatch.errors));
  assert.ok(warningCodes(noDispatch).includes("P10_ENVELOPE_DISPATCH_SHA_ABSENT"));

  const notResearch = judge({ ...tailFixture(), research_only: "yes" });
  assert.ok(errorCodes(notResearch).includes("P10_RESEARCH_ONLY_NOT_TRUE"));

  const unissued = judge({ ...tailFixture(), task_id: "DQ-08" });
  assert.equal(unissued.accepted, false);
  assert.ok(errorCodes(unissued).includes("P10_ENVELOPE_TASK_ID"));
  assert.ok(errorCodes(unissued).includes("P10_TASK_NOT_ISSUED"));
  assert.equal(unissued.lane, null);
  assert.deepEqual(unissued.factors, []);
  assert.equal(unissued.verdict, "rejected");

  const noChecks = judge({ ...tailFixture(), checks: {} });
  assert.ok(errorCodes(noChecks).includes("P10_CHECKS_MISSING"));

  const failedCheck = judge({ ...tailFixture(), checks: { the_arithmetic_ties_to_the_filed_rows: false } });
  assert.ok(errorCodes(failedCheck).includes("P10_DECLARED_CHECK_FALSE"));

  const noClaims = judge({ ...tailFixture(), claims: undefined });
  assert.ok(errorCodes(noClaims).includes("P10_CLAIMS_MISSING"));

  const noNegatives = judge({ ...tailFixture(), negatives: undefined });
  assert.equal(noNegatives.accepted, true, JSON.stringify(noNegatives.errors));
  assert.ok(warningCodes(noNegatives).includes("P10_NEGATIVES_ABSENT"), "an explicit negative is a result and is retained");

  const retainedElsewhere = judge({ ...tailFixture(), negatives: undefined, negatives_retained: ["no value is filed for F7 or F25"] });
  assert.equal(retainedElsewhere.accepted, true, JSON.stringify(retainedElsewhere.errors));
  assert.equal(warningCodes(retainedElsewhere).length, 0, "note 38 asks that a negative be retained, not that the key be named negatives");
});

test("no phase 10 response claims a rule approval, a PA-1, a purchase, a dataset edit or a proxy substitution", () => {
  for (const claim of BOUNDARY_CLAIMS) {
    const claimed = judge({ ...tailFixture(), [claim]: true });
    assert.equal(claimed.accepted, false, `${claim} is refused`);
    assert.ok(errorCodes(claimed).includes("P10_BOUNDARY_CLAIM"), `${claim} is a boundary claim`);
  }
  assert.ok(BOUNDARY_CLAIMS.includes("proxy_substituted"), "the OANDA gold proxy is not approved and is not substituted");
  assert.ok(BOUNDARY_CLAIMS.includes("provider_enquiry_sent"), "the ICE request stays a draft");
  assert.ok(BOUNDARY_CLAIMS.includes("dataset_v9_edited"), "dataset version 9 is not edited");

  const declared = judge({ ...tailFixture(), dataset_v9_edited: false, rule_approved: "no" });
  assert.equal(declared.accepted, true, JSON.stringify(declared.errors), "a negative or qualified statement is not a claim");
});

const referencedTail = (fileObject, over) => {
  const bytes = Buffer.from(JSON.stringify(fileObject), "utf8");
  const digest = crypto.createHash("sha256").update(bytes).digest("hex");
  const tail = tailFixture();
  delete tail.rows.rows;
  const filed = {
    ...tail,
    rows: { inline: false, records: fileObject.records, rows_file: "spread-broad-tail-35.json", rows_sha256: digest, rows_bytes: bytes.length },
    ...(over || {}),
  };
  return { bytes, digest, filed };
};

test("rows filed by reference are read only after the declared digest and byte count match", () => {
  const rows = tailFixture().rows.rows;
  const envelopeFile = { schema_version: "usd-l1-25f-rows-v1", assignment_id: ASSIGNMENT_ID, task_id: "DQ-09", records: 70, rows };

  const { bytes, digest, filed } = referencedTail(envelopeFile);
  const resolved = withReferencedRows(filed, bytes);
  assert.equal(resolved.errors.length, 0, JSON.stringify(resolved.errors));
  assert.equal(resolved.submission.resolved_rows.length, 70);
  assert.deepEqual(resolved.submission.rows_reference, { file: "spread-broad-tail-35.json", sha256: digest, bytes: bytes.length, count: 70 });
  const admitted = judge(resolved.submission);
  assert.equal(admitted.accepted, true, JSON.stringify(admitted.errors));
  assert.equal(admitted.rows_reference.sha256, digest);
  assert.deepEqual(admitted.counts.spread, { eligible: 34, stale: 1, missing: 0 });

  const rowsAltered = withReferencedRows(filed, Buffer.from(JSON.stringify({ ...envelopeFile, rows: rows.slice(1) }), "utf8"));
  assert.deepEqual(rowsAltered.errors.map((entry) => entry.code), ["ROWS_DIGEST_MISMATCH"]);
  assert.equal(rowsAltered.submission.resolved_rows, undefined, "no row is judged when the digest does not match");

  const badBytes = { ...filed, rows: { ...filed.rows, rows_bytes: bytes.length + 1 } };
  assert.deepEqual(withReferencedRows(badBytes, bytes).errors.map((entry) => entry.code), ["ROWS_BYTES_MISMATCH"]);

  const wrongTask = referencedTail({ ...envelopeFile, task_id: "DQ-10" });
  assert.ok(withReferencedRows(wrongTask.filed, wrongTask.bytes).errors.map((entry) => entry.code).includes("ROWS_FILE_TASK_MISMATCH"));

  const wrongAssignment = referencedTail({ ...envelopeFile, assignment_id: "usd-25f-collection-001" });
  assert.ok(withReferencedRows(wrongAssignment.filed, wrongAssignment.bytes).errors.map((entry) => entry.code).includes("ROWS_FILE_ASSIGNMENT_MISMATCH"));

  const miscounted = referencedTail({ ...envelopeFile, records: 71 });
  assert.ok(withReferencedRows(miscounted.filed, miscounted.bytes).errors.map((entry) => entry.code).includes("ROWS_COUNT_DISAGREES_WITH_FILE"));

  const notAList = referencedTail({ schema_version: "usd-l1-25f-rows-v1", records: 0, rows: "the rows are in the attachment" });
  assert.ok(withReferencedRows(notAList.filed, notAList.bytes).errors.map((entry) => entry.code).includes("ROWS_FILE_NOT_A_LIST"));

  const bareArray = referencedTail(rows);
  const bareResolved = withReferencedRows(bareArray.filed, bareArray.bytes);
  assert.equal(bareResolved.errors.length, 0, "a bare array is a rows file too");
  assert.equal(bareResolved.submission.resolved_rows.length, 70);
});

test("the CLI reads a referenced rows file, admits a matching one and refuses a missing or altered one", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "usd25f-phase10-"));
  try {
    const rows = tailFixture().rows.rows;
    const rowsPath = path.join(dir, "spread-broad-tail-35.json");
    fs.writeFileSync(rowsPath, JSON.stringify({ schema_version: "usd-l1-25f-rows-v1", assignment_id: ASSIGNMENT_ID, task_id: "DQ-09", records: 70, rows }), "utf8");
    const digest = crypto.createHash("sha256").update(fs.readFileSync(rowsPath)).digest("hex");

    const tail = tailFixture();
    delete tail.rows.rows;
    const filed = { ...tail, rows: { inline: false, records: 70, rows_file: "spread-broad-tail-35.json", rows_sha256: digest } };
    const submissionPath = path.join(dir, "response.json");

    fs.writeFileSync(submissionPath, JSON.stringify(filed), "utf8");
    const admitted = validator.validateFile(submissionPath);
    assert.equal(admitted.accepted, true, JSON.stringify(admitted.errors));
    assert.equal(admitted.lane, "usd-25f-tail");
    assert.equal(admitted.rows_reference.file, "spread-broad-tail-35.json");
    assert.equal(admitted.rows_reference.sha256, digest);
    assert.deepEqual(admitted.counts.spread, { eligible: 34, stale: 1, missing: 0 });

    fs.writeFileSync(path.join(dir, "altered.json"), JSON.stringify({ records: 70, rows: rows.slice(1) }), "utf8");
    fs.writeFileSync(submissionPath, JSON.stringify({ ...filed, rows: { ...filed.rows, rows_file: "altered.json" } }), "utf8");
    const altered = validator.validateFile(submissionPath);
    assert.equal(altered.accepted, false);
    assert.equal(altered.verdict, "rejected");
    assert.ok(errorCodes(altered).includes("ROWS_DIGEST_MISMATCH"));

    fs.writeFileSync(submissionPath, JSON.stringify({ ...filed, rows: { ...filed.rows, rows_file: "absent.json" } }), "utf8");
    const missing = validator.validateFile(submissionPath);
    assert.equal(missing.accepted, false);
    assert.ok(errorCodes(missing).includes("ROWS_FILE_MISSING"));

    fs.writeFileSync(submissionPath, JSON.stringify({ ...tail, rows: { inline: true, records: 70, rows } }), "utf8");
    const inline = validator.validateFile(submissionPath);
    assert.equal(inline.accepted, true, JSON.stringify(inline.errors));
    assert.equal(inline.rows_reference, null, "an inline response reads no file");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
