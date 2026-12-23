"use strict";

/**
 * The intake check for a filed 25-factor collection submission: the envelope pins the published assignment and
 * the committed requirement, authorisation and dispatch records; section A admits only labelled clocks and
 * receipted or explicit-no-archive vintages; section B closes a date only with a receipt hash inside the
 * authorisation; section C admits a session only where CAL-RULE-2 verifies it. Nothing here approves a rule.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const { SECTION_BY_TASK, pinsFromRecord, validateSubmission } = require("../lib/layer1_backtesting/usd_25f_collection_submission_check");
const validator = require("../scripts/validate_usd_25f_collection_submission");

const ROOT = path.join(__dirname, "..");
const readJson = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8").replace(/^\uFEFF/, ""));

const DISPATCH = readJson(validator.DISPATCH_PATH);
const PINS = validator.pins();
const HASH = "a".repeat(64);

const envelope = (taskId) => ({
  worker_id: "usd-25f-collection",
  assignment_id: "usd-25f-collection-001",
  submission_id: `usd-25f-collection-001-${taskId}-v1`,
  task_id: taskId,
  version: "1",
  requirements_sha256: PINS.requirements_sha256,
  authorisation_sha256: PINS.authorisation_sha256,
  dispatch_sha256: PINS.dispatch_sha256,
});

const judge = (submission) => validateSubmission(submission, { record: DISPATCH, pins: PINS });
const errorCodes = (verdict) => verdict.errors.map((entry) => entry.code);
const warningCodes = (verdict) => verdict.warnings.map((entry) => entry.code);

test("the intake pins the digests of the committed requirement, authorisation and dispatch records", () => {
  assert.equal(PINS.requirements_sha256, "f99fb94340b1d37a3c435df38ba1d45ff7df699399a89df0d58660549b1db347");
  assert.equal(PINS.authorisation_sha256, "c7aff718df071d23eceb93deacedb048d4280779ee643856e513288c3370fa97");
  assert.equal(PINS.dispatch_sha256, "228366d2a65b71f113898f47202d758318923ecb73d05c629bee60b08dd74c56");
  assert.equal(PINS.requirements_sha256, DISPATCH.requirements.sha256);

  const pins = pinsFromRecord(DISPATCH, PINS);
  assert.equal(pins.worker_id, "usd-25f-collection");
  assert.equal(pins.assignment_id, "usd-25f-collection-001");
  assert.deepEqual(Object.keys(pins.tasks).sort(), ["DQ-02", "DQ-04", "DQ-07"]);
  assert.deepEqual(SECTION_BY_TASK, { "DQ-02": "A", "DQ-04": "B", "DQ-07": "C" });
  assert.equal(pins.expected_calendar.verified, 472);
  assert.equal(pins.expected_calendar.unknown, 49);
});

const DQ02_FACTORS = ["F1", "F2", "F3", "F4", "F5", "F7", "F18", "F19", "F21", "F25"];

const clockRow = () => ({
  publisher: "BLS",
  stated_time: "08:30",
  timezone: "America/New_York",
  publish_lag: "PT0M",
  basis: "receipted",
  receipt: { path: ".local/usd25f/clock-receipt-20261221.json", sha256: HASH },
});
const vintageRow = () => ({ as_of_source: "ALFRED", receipt: { url: "https://alfred.stlouisfed.org/series", sha256: HASH } });

const sectionA = (patch) => ({
  ...envelope("DQ-02"),
  rows: DQ02_FACTORS.map((factor_id) => ({ factor_id, clock: clockRow(), vintage: vintageRow() })),
  ...(patch || {}),
});
const withRow = (rows, factorId, change) => rows.map((row) => (row.factor_id === factorId ? { ...row, ...change } : row));

test("section A admits the ten labelled rows and keeps every explicit negative as a negative", () => {
  const accepted = judge(sectionA());
  assert.equal(accepted.accepted, true, JSON.stringify(accepted.errors));
  assert.equal(accepted.section, "A");
  assert.equal(accepted.verdict, "admitted_to_coordinator_review");
  assert.equal(accepted.counts.rows, 10);
  assert.equal(accepted.counts.factors_reported, 10);
  assert.equal(accepted.counts.explicit_negatives, 0);
  assert.equal(accepted.negatives.length, 0);

  const rows = withRow(sectionA().rows, "F21", {
    vintage: { no_archive: true, reason: "no archived vintage exists for this series (F21 is excluded from collection)" },
  });
  const withNegative = judge(sectionA({ rows }));
  assert.equal(withNegative.accepted, true, JSON.stringify(withNegative.errors));
  assert.deepEqual(withNegative.negatives.map((entry) => entry.factor_id), ["F21"]);
  assert.equal(withNegative.negatives[0].kind, "no_archive");

  const reconstructedClock = { ...clockRow(), basis: "reconstructed", receipt: undefined, reconstructed_from: "published release calendar text" };
  const reconstructed = judge(sectionA({ rows: withRow(sectionA().rows, "F18", { clock: reconstructedClock }) }));
  assert.equal(reconstructed.accepted, true, JSON.stringify(reconstructed.errors));

  const unsupported = sectionA({ rows: withRow(sectionA().rows, "F1", { vintage: { as_of_source: "vendor snapshot", receipt: { path: "x", sha256: HASH } } }) });
  assert.equal(judge(unsupported).accepted, true);
  assert.ok(warningCodes(judge(unsupported)).includes("A_VINTAGE_AS_OF_SOURCE_NOT_ALFRED_OR_ARCHIVE"));
});

test("section A rejects a missing input, an unlabelled or unevidenced clock and a vintage without a receipt", () => {
  const missingFactor = sectionA();
  missingFactor.rows = missingFactor.rows.filter((row) => row.factor_id !== "F19");
  assert.ok(errorCodes(judge(missingFactor)).includes("A_INPUT_NOT_REPORTED"));

  const unlabelled = sectionA({ rows: withRow(sectionA().rows, "F2", { clock: { ...clockRow(), basis: undefined } }) });
  assert.ok(errorCodes(judge(unlabelled)).includes("A_CLOCK_BASIS_UNLABELLED"));

  const noReceipt = sectionA({ rows: withRow(sectionA().rows, "F3", { clock: { ...clockRow(), receipt: { path: "x", sha256: "not-a-hash" } } }) });
  assert.ok(errorCodes(judge(noReceipt)).includes("A_CLOCK_RECEIPT_MISSING"));

  const reconstructedWithoutEvidence = sectionA({ rows: withRow(sectionA().rows, "F4", { clock: { ...clockRow(), basis: "reconstructed" } }) });
  assert.ok(errorCodes(judge(reconstructedWithoutEvidence)).includes("A_CLOCK_RECONSTRUCTED_WITHOUT_EVIDENCE"));

  const noClock = sectionA({ rows: withRow(sectionA().rows, "F5", { clock: null }) });
  assert.ok(errorCodes(judge(noClock)).includes("A_CLOCK_ROW_MISSING"));

  const noClockReason = sectionA({ rows: withRow(sectionA().rows, "F5", { clock: { state: "no_clock" } }) });
  assert.ok(errorCodes(judge(noClockReason)).includes("A_CLOCK_NEGATIVE_WITHOUT_REASON"));

  const noVintage = sectionA({ rows: withRow(sectionA().rows, "F7", { vintage: null }) });
  assert.ok(errorCodes(judge(noVintage)).includes("A_VINTAGE_ROW_MISSING"));

  const noArchiveReason = sectionA({ rows: withRow(sectionA().rows, "F7", { vintage: { no_archive: true } }) });
  assert.ok(errorCodes(judge(noArchiveReason)).includes("A_NO_ARCHIVE_WITHOUT_REASON"));

  const extraFactor = sectionA();
  extraFactor.rows = [...extraFactor.rows, { factor_id: "F16", clock: clockRow(), vintage: vintageRow() }];
  assert.ok(errorCodes(judge(extraFactor)).includes("A_FACTOR_NOT_IN_TASK"));

  const duplicated = sectionA();
  duplicated.rows = [...duplicated.rows, duplicated.rows[0]];
  assert.ok(errorCodes(judge(duplicated)).includes("A_DUPLICATE_FACTOR"));
});

const ledgerRow = (over) => ({
  observation: "broad_dollar",
  factor_id: "F5",
  date: "2026-12-18",
  state: "collected",
  reason_code: "TAIL_SESSION_CLOSED_FROM_STORED_SERIES",
  source: "historical_macro_series",
  receipt_sha256: HASH,
  ...(over || {}),
});
const sectionB = (rows, counts) => ({ ...envelope("DQ-04"), rows, ...(counts ? { counts } : {}) });

test("section B admits a per-date ledger whose counts agree with its rows, and refuses a closure with no receipt", () => {
  const rows = [
    ledgerRow(),
    ledgerRow({ date: "2026-12-19", state: "stale", reason_code: "STALE_UNDER_H10_WEEKLY_CADENCE", receipt_sha256: undefined }),
    ledgerRow({ observation: "us_2y_yield", factor_id: "F3", date: "2026-11-20", state: "missing", reason_code: "NO_US_LEG_STORED", receipt_sha256: undefined }),
    ledgerRow({ observation: "qqq_close", factor_id: "F19", date: "2026-10-01", state: "quarantined", reason_code: "QQQ_35_QUARANTINED", receipt_sha256: undefined }),
  ];
  const accepted = judge(sectionB(rows, { collected: 1, stale: 1, missing: 1, quarantined: 1 }));
  assert.equal(accepted.accepted, true, JSON.stringify(accepted.errors));
  assert.equal(accepted.section, "B");
  assert.equal(accepted.counts.rows, 4);
  assert.deepEqual(accepted.counts.by_state, { collected: 1, stale: 1, missing: 1, quarantined: 1 });
  assert.deepEqual(accepted.counts.closed_by_factor, { F5: 1 });

  assert.ok(errorCodes(judge(sectionB([ledgerRow({ receipt_sha256: undefined })]))).includes("B_COLLECTED_WITHOUT_RECEIPT"));
  assert.ok(errorCodes(judge(sectionB([ledgerRow({ factor_id: "F2" })]))).includes("B_COLLECTION_NOT_PERMITTED"));
  assert.ok(errorCodes(judge(sectionB([ledgerRow({ carried_forward: true })]))).includes("B_FILL_OR_CARRY_FORWARD"));
  assert.ok(errorCodes(judge(sectionB([ledgerRow({ observation: "us_calendar_schedule" })]))).includes("B_CALENDAR_NOT_COLLECTED_HERE"));
  assert.ok(errorCodes(judge(sectionB([ledgerRow(), ledgerRow()]))).includes("B_DUPLICATE_ROW"));
  assert.ok(errorCodes(judge(sectionB([ledgerRow({ reason_code: undefined })]))).includes("B_REASON_CODE_MISSING"));
  assert.ok(errorCodes(judge(sectionB([ledgerRow({ date: "18/12/2026" })]))).includes("B_DATE_INVALID"));
  assert.ok(errorCodes(judge(sectionB([ledgerRow()], { collected: 2 }))).includes("B_COUNTS_INCONSISTENT"));

  const outsideTask = judge(sectionB([ledgerRow({ factor_id: "F2", state: "missing", receipt_sha256: undefined })]));
  assert.equal(outsideTask.accepted, true, JSON.stringify(outsideTask.errors));
  assert.ok(warningCodes(outsideTask).includes("B_FACTOR_OUTSIDE_TASK"));
});

const FAMILY_BASE = {
  digest_verified: true,
  archive_digest: "DFQUUC5SAF7YIUSLVATCQ2OPR2C523SK",
  visible_text_length: 7575,
  state: "verified_no_releases",
  reason: "NO_RELEASE_STATED_IN_COVERED_SCHEDULE",
};

const verifiedSession = (patch) => ({
  state: "verified",
  date: "2024-12-02",
  cutoff_at_utc: "2024-12-02T05:00:00.000Z",
  families: [
    { ...FAMILY_BASE, family: "bls_cpi", captured_at_utc: "2024-11-29T15:47:32Z", coverage: { stated_first_release: "2024-11-13", stated_last_release: "2025-12-10" } },
    { ...FAMILY_BASE, family: "bls_employment_situation", captured_at_utc: "2024-11-30T05:01:38Z", coverage: { stated_first_release: "2024-11-01", stated_last_release: "2025-12-05" } },
    { ...FAMILY_BASE, family: "bea_schedule", captured_at_utc: "2024-12-01T18:40:12Z", coverage: { year_header: 2024, stated_first_release: "2024-12-04", stated_last_release: "2024-12-27" }, page_stated_last_modified: { bea_page_last_modified_printed: "11/30/24" } },
    { ...FAMILY_BASE, family: "fed_fomc_calendar", captured_at_utc: "2024-12-02T03:01:19Z", coverage: { years_listed: [2024, 2025, 2026], year_section_present: true }, page_stated_last_modified: { fed_last_update_printed: "November 26, 2024" } },
  ],
  ...(patch || {}),
});

const sectionC = (sessions, over) => ({
  ...envelope("DQ-07"),
  sessions,
  bundle: { digest: HASH, records: sessions.length, readback_equal: true },
  staged_dataset_version: "v9",
  ...(over || {}),
});

test("section C runs CAL-RULE-2 on the filed record and refuses a claim the rule does not support", () => {
  const accepted = judge(sectionC([verifiedSession()]));
  assert.equal(accepted.accepted, true, JSON.stringify(accepted.errors));
  assert.equal(accepted.section, "C");
  assert.deepEqual(accepted.counts.by_claimed_state, { verified: 1, unknown: 0, unverified: 0 });
  assert.ok(warningCodes(accepted).includes("C_COUNTS_DIFFER_FROM_THE_DISPATCH"), "1 session differs from the 472 the dispatch recorded, and says so");
  assert.equal(accepted.rejected_by_rule.length, 0);

  const digestUnverified = verifiedSession();
  digestUnverified.families = digestUnverified.families.map((family) => (family.family === "bls_cpi" ? { ...family, digest_verified: false } : family));
  const rejected = judge(sectionC([digestUnverified]));
  assert.equal(rejected.accepted, false);
  assert.ok(errorCodes(rejected).includes("C_CLAIMED_VERIFIED_BUT_CAL_RULE_2_BLOCKS"));
  assert.deepEqual(rejected.rejected_by_rule.map((entry) => entry.date), ["2024-12-02"]);

  const capturedAtCutoff = verifiedSession();
  capturedAtCutoff.families = capturedAtCutoff.families.map((family) => (family.family === "bea_schedule" ? { ...family, captured_at_utc: "2024-12-02T05:00:00Z" } : family));
  assert.ok(errorCodes(judge(sectionC([capturedAtCutoff]))).includes("C_CLAIMED_VERIFIED_BUT_CAL_RULE_2_BLOCKS"));

  const claimedUnknown = judge(sectionC([verifiedSession({ state: "unknown" })]));
  assert.ok(errorCodes(claimedUnknown).includes("C_CLAIMED_UNKNOWN_BUT_CAL_RULE_2_VERIFIES"));
  assert.ok(errorCodes(claimedUnknown).includes("C_UNKNOWN_WITHOUT_REASON"));

  const blockedFamily = verifiedSession({ state: "unknown" });
  blockedFamily.families = blockedFamily.families.map((family) => (family.family === "bea_schedule" ? { ...family, state: "unverified", reason: "NO_RELEASE_TABLE", coverage: {} } : family));
  const unknown = judge(sectionC([blockedFamily, verifiedSession({ date: "2024-12-03" })]));
  assert.equal(unknown.accepted, true, JSON.stringify(unknown.errors));
  assert.deepEqual(unknown.counts.by_claimed_state, { verified: 1, unknown: 1, unverified: 0 });

  const unrecognised = judge(sectionC([verifiedSession({ state: "stale" })]));
  assert.ok(errorCodes(unrecognised).includes("C_CALENDAR_STATE_UNRECOGNISED"));

  const duplicated = judge(sectionC([verifiedSession(), verifiedSession()]));
  assert.ok(errorCodes(duplicated).includes("C_DUPLICATE_SESSION"));
});

test("section C requires a non-empty bundle digest read back equal and refuses dataset v8 as a staging target", () => {
  assert.ok(errorCodes(judge(sectionC([verifiedSession()], { bundle: { digest: HASH, records: 0, readback_equal: true } }))).includes("C_BUNDLE_EMPTY"));
  assert.ok(errorCodes(judge(sectionC([verifiedSession()], { bundle: { digest: HASH, records: 1, readback_equal: false } }))).includes("C_BUNDLE_READBACK_NOT_EQUAL"));
  assert.ok(errorCodes(judge(sectionC([verifiedSession()], { bundle: { records: 1, readback_equal: true } }))).includes("C_BUNDLE_DIGEST_MISSING"));
  assert.ok(errorCodes(judge(sectionC([verifiedSession()], { bundle: undefined }))).includes("C_BUNDLE_MISSING"));
  assert.ok(errorCodes(judge(sectionC([verifiedSession()], { staged_dataset_version: "v8" }))).includes("C_DATASET_V8_STAGED_HERE"));
  assert.ok(errorCodes(judge(sectionC([verifiedSession()], { staged_dataset_version: "8" }))).includes("C_DATASET_V8_STAGED_HERE"));

  const noStaging = judge(sectionC([verifiedSession()], { staged_dataset_version: undefined }));
  assert.equal(noStaging.accepted, true, JSON.stringify(noStaging.errors));
  assert.ok(warningCodes(noStaging).includes("C_STAGED_DATASET_VERSION_ABSENT"));
});

test("the envelope refuses a foreign assignment, a stale digest and any claim the authorisation does not grant", () => {
  const staleRequirements = judge({ ...sectionA(), requirements_sha256: "b".repeat(64) });
  assert.equal(staleRequirements.accepted, false);
  assert.ok(errorCodes(staleRequirements).includes("ENVELOPE_REQUIREMENTS_SHA"));

  const staleAuthorisation = judge({ ...sectionA(), authorisation_sha256: "b".repeat(64) });
  assert.ok(errorCodes(staleAuthorisation).includes("ENVELOPE_AUTHORISATION_SHA"));

  const staleDispatch = judge({ ...sectionA(), dispatch_sha256: "b".repeat(64) });
  assert.ok(errorCodes(staleDispatch).includes("ENVELOPE_DISPATCH_SHA"));

  const wrongWorker = judge({ ...sectionA(), worker_id: "usd-25f-other" });
  assert.ok(errorCodes(wrongWorker).includes("ENVELOPE_WORKER_ID"));

  const wrongAssignment = judge({ ...sectionA(), assignment_id: "usd-25f-collection-002" });
  assert.ok(errorCodes(wrongAssignment).includes("ENVELOPE_ASSIGNMENT_ID"));

  const noSubmissionId = judge({ ...sectionA(), submission_id: "" });
  assert.ok(errorCodes(noSubmissionId).includes("ENVELOPE_SUBMISSION_ID_MISSING"));

  const noVersion = judge({ ...sectionA(), version: undefined });
  assert.ok(errorCodes(noVersion).includes("ENVELOPE_VERSION_MISSING"));

  const notIssued = judge({ ...sectionA(), task_id: "DQ-01" });
  assert.equal(notIssued.accepted, false);
  assert.ok(errorCodes(notIssued).includes("ENVELOPE_TASK_ID"));
  assert.ok(errorCodes(notIssued).includes("TASK_NOT_ISSUED"));
  assert.equal(notIssued.section, null);

  const approvalClaim = judge({ ...sectionA(), pa1_signed: true });
  assert.equal(approvalClaim.accepted, false);
  assert.ok(errorCodes(approvalClaim).includes("BOUNDARY_CLAIM"));
  assert.ok(errorCodes(judge({ ...sectionC([verifiedSession()]), rule_approved: true })).includes("BOUNDARY_CLAIM"));
  assert.ok(errorCodes(judge({ ...sectionC([verifiedSession()]), dataset_v8_edited: true })).includes("BOUNDARY_CLAIM"));

  const noDispatchSha = judge({ ...sectionA(), dispatch_sha256: undefined });
  assert.equal(noDispatchSha.accepted, true, JSON.stringify(noDispatchSha.errors));
  assert.ok(warningCodes(noDispatchSha).includes("ENVELOPE_DISPATCH_SHA_ABSENT"));
});

test("an admitted response records what it does not establish", () => {
  const accepted = judge(sectionA());
  assert.equal(accepted.schema_version, "usd-l1-25f-collection-submission-intake-v1");
  assert.equal(accepted.pinned.requirements_sha256, PINS.requirements_sha256);
  assert.ok(accepted.what_this_does_not_establish.some((line) => /approves no rule, signs no PA-1/.test(line)));
  assert.ok(accepted.what_this_does_not_establish.some((line) => /writes nothing to the register/.test(line)));
  assert.ok(accepted.what_this_does_not_establish.some((line) => /calendar contract amendment is DQ-08/.test(line)));
});

const DECLARED_INPUTS = ["vix", "front", "spread", "real", "broad", "ice", "gold", "qqq", "calendar"];

test("the intake pins the nine declared inputs the frozen contract names, not ten", () => {
  assert.deepEqual(PINS.declared_inputs, DECLARED_INPUTS);
  assert.equal(PINS.declared_inputs.length, 9);
  assert.ok(!PINS.declared_inputs.includes("F7"), "F7 reads the consensus archive (DQ-06) and has no declared input");
  assert.ok(!PINS.declared_inputs.includes("F21"), "F21 is excluded and has no declared input");
});

const inputKeyedClock = () => ({
  publisher: "Cboe",
  stated_time: "16:15",
  timezone: "America/New_York",
  publish_lag: "PT0M",
  basis: "reconstructed",
  reconstructed_from: "the publisher's own stated end of the RTH window",
});

const inputRow = (input, over) => ({
  input,
  clock: inputKeyedClock(),
  vintage: { no_archive: true, reason: "no as-of archive exists for this series in the pass that read it" },
  ...(over || {}),
});

test("section A is admitted keyed by the declared input, with the nine declared inputs as its coverage", () => {
  const rows = DECLARED_INPUTS.map((input) => inputRow(input));
  const accepted = judge(sectionA({ rows }));
  assert.equal(accepted.accepted, true, JSON.stringify(accepted.errors));
  assert.equal(accepted.section, "A");
  assert.equal(accepted.counts.rows, 9);
  assert.equal(accepted.counts.expected, 9, "the coverage is the nine declared inputs, not the ten factors of the task");
  assert.equal(accepted.counts.factors_reported, 9);
  assert.equal(accepted.negatives.length, 9, "every declared input with no as-of archive stays an explicit negative");

  const short = rows.filter((row) => row.input !== "broad");
  const missing = judge(sectionA({ rows: short }));
  assert.ok(errorCodes(missing).includes("A_INPUT_NOT_REPORTED"));
  assert.ok(missing.errors.some((entry) => entry.code === "A_INPUT_NOT_REPORTED" && /broad/.test(entry.detail)));

  const extra = [...rows, inputRow("consensus")];
  assert.ok(errorCodes(judge(sectionA({ rows: extra }))).includes("A_FACTOR_NOT_IN_TASK"));

  const noKey = judge(sectionA({ rows: [...rows, { clock: inputKeyedClock(), vintage: { no_archive: true, reason: "x" } }] }));
  assert.ok(errorCodes(noKey).includes("A_FACTOR_ID_MISSING"));

  const mixed = judge(sectionA({ rows: [...rows, { factor_id: "F7", clock: inputKeyedClock(), vintage: { no_archive: true, reason: "DQ-06 open" } }] }));
  assert.equal(mixed.accepted, true, JSON.stringify(mixed.errors));
  assert.equal(mixed.counts.rows, 10);
});

test("section C may file its per-session list by reference and the declared digest is checked before any session is judged", () => {
  const { withReferencedSessions } = require("../lib/layer1_backtesting/usd_25f_collection_submission_check");
  const sessions = [verifiedSession()];
  const bytes = Buffer.from(JSON.stringify(sessions), "utf8");
  const digest = crypto.createHash("sha256").update(bytes).digest("hex");

  const inline = sectionC(sessions);
  delete inline.sessions;
  const referenced = { ...inline, sessions_file: "sessions-20261222.json", sessions_sha256: digest };

  const resolved = withReferencedSessions(referenced, bytes);
  assert.equal(resolved.errors.length, 0, JSON.stringify(resolved.errors));
  assert.equal(resolved.submission.sessions.length, 1);
  assert.deepEqual(resolved.submission.sessions_reference, { file: "sessions-20261222.json", sha256: digest, count: 1 });

  const admitted = judge(resolved.submission);
  assert.equal(admitted.accepted, true, JSON.stringify(admitted.errors));
  assert.deepEqual(admitted.counts.by_claimed_state, { verified: 1, unknown: 0, unverified: 0 });
  assert.equal(admitted.sessions_reference.sha256, digest);

  const altered = withReferencedSessions(referenced, Buffer.from(JSON.stringify([verifiedSession({ state: "unknown" })]), "utf8"));
  assert.deepEqual(altered.errors.map((entry) => entry.code), ["C_SESSIONS_DIGEST_MISMATCH"]);
  assert.equal(altered.submission.sessions, undefined, "no session is judged when the digest does not match");

  assert.equal(
    withReferencedSessions(referenced, Buffer.from(JSON.stringify({ sessions }), "utf8")).errors[0].code,
    "C_SESSIONS_DIGEST_MISMATCH",
    "the digest is checked before the file is parsed"
  );

  const noReference = withReferencedSessions({ ...inline }, bytes);
  assert.equal(noReference.errors.length, 0, "a response that names no file is left to the section check");
});

test("the CLI reads a referenced sessions file, admits a matching one and refuses a missing or altered one", () => {
  const os = require("node:os");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "usd25f-intake-"));
  try {
    const sessions = [verifiedSession()];
    const sessionsPath = path.join(dir, "sessions-20261222.json");
    fs.writeFileSync(sessionsPath, JSON.stringify(sessions), "utf8");
    const digest = crypto.createHash("sha256").update(fs.readFileSync(sessionsPath)).digest("hex");

    const inline = sectionC(sessions);
    delete inline.sessions;
    const referenced = { ...inline, sessions_file: "sessions-20261222.json", sessions_sha256: digest };
    const submissionPath = path.join(dir, "submission.json");

    fs.writeFileSync(submissionPath, JSON.stringify(referenced), "utf8");
    const admitted = validator.validateFile(submissionPath);
    assert.equal(admitted.accepted, true, JSON.stringify(admitted.errors));
    assert.equal(admitted.section, "C");
    assert.equal(admitted.sessions_reference.file, "sessions-20261222.json");

    fs.writeFileSync(path.join(dir, "altered.json"), JSON.stringify([verifiedSession({ date: "2024-12-03" })]), "utf8");
    fs.writeFileSync(submissionPath, JSON.stringify({ ...referenced, sessions_file: "altered.json" }), "utf8");
    const altered = validator.validateFile(submissionPath);
    assert.equal(altered.accepted, false);
    assert.ok(errorCodes(altered).includes("C_SESSIONS_DIGEST_MISMATCH"));

    fs.writeFileSync(submissionPath, JSON.stringify({ ...referenced, sessions_file: "absent.json" }), "utf8");
    const missing = validator.validateFile(submissionPath);
    assert.equal(missing.accepted, false);
    assert.ok(errorCodes(missing).includes("C_SESSIONS_FILE_MISSING"));
    assert.equal(missing.verdict, "rejected");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

