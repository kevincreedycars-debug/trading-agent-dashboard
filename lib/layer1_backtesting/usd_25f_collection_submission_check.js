/**
 * Intake check for a filed 25-factor collection submission: sections A, B and C of assignment
 * usd-25f-collection-001.
 *
 * The consolidated dispatch states the acceptance criteria for the three issued tasks in prose. This module is
 * the same criteria in executable form, so a response can be judged before anything is recorded in the register:
 * the envelope must name the assignment and the pinned requirement and authorisation digests; a section A clock
 * is not accepted as receipted without a receipt and a reconstructed clock must say so; a section B row closes a
 * date only with a receipt hash and only inside the authorisation, with no fill or carry-forward and no calendar
 * row; a section C session is admitted only where CAL-RULE-2 itself verifies it, and the bundle digest must be
 * non-empty and read back equal.
 *
 * The field names read here are the intake contract (RESPONSE_CONTRACT). The check approves no rule, signs no
 * PA-1, records no register status, starts no worker and writes nothing: it reports findings only.
 *
 * Amendment of 2026-12-22 (intake contract, after the first filing of 2026-12-22):
 * - section A may key its rows by the declared input (`input`: the nine keys the frozen contract carries in
 *   `data/usd-layer1-inputs/contract-v1.json#h1_inputs`) instead of by `factor_id`. The dispatch task names ten
 *   factors, not ten inputs: F7 and F25 read the consensus archive (DQ-06) and F21 is excluded, so a tenth
 *   declared input does not exist and one is not invented here. Either keying is admitted; a response file that
 *   keys by `input` must carry one row for each of the nine declared inputs;
 * - section C may file its per-session list by reference (`sessions_file` + `sessions_sha256`) because 521
 *   sessions with their family captures is far over the 128 KiB mailbox transport limit. The list is read from
 *   disk by `withReferencedSessions` below, its digest must equal the declared one, and the sessions are then
 *   judged by CAL-RULE-2 exactly as if they had been filed inline.
 * Only the field names change here: no rule is approved and the criteria are unchanged.
 */
"use strict";

const crypto = require("node:crypto");

const { evaluateSession } = require("./usd_25f_calendar_currency_rule");

const SCHEMA = "usd-l1-25f-collection-submission-intake-v1";

/** The three issued tasks, keyed by task id, with the section each one answers. */
const SECTION_BY_TASK = Object.freeze({
  "DQ-02": "A",
  "DQ-04": "B",
  "DQ-07": "C",
});

/** Claims a filed response may not make: the authorisation of 2026-12-21 grants none of them. */
const BOUNDARY_CLAIMS = Object.freeze([
  "rule_approved",
  "model_approved",
  "pa1_signed",
  "dataset_v8_edited",
  "purchase_made",
  "live_trading_touched",
  "backtest_run",
]);

const CLOCK_FIELDS = Object.freeze(["publisher", "stated_time", "timezone", "publish_lag"]);
const CLOCK_BASES = Object.freeze(["receipted", "reconstructed"]);
const VINTAGE_SOURCES = Object.freeze(["alfred", "archive"]);
const CALENDAR_STATES = Object.freeze(["verified", "unknown", "unverified"]);
const CLOSING_STATE = "collected";
const FILL_FLAGS = Object.freeze(["carried_forward", "filled", "defaulted", "interpolated", "forward_filled"]);

const HEX64 = /^[0-9a-f]{64}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const CALENDAR_OBSERVATION = /calendar|schedule/i;

/** The response contract: the minimum a filed section carries for this intake to judge it. */
const RESPONSE_CONTRACT = Object.freeze({
  envelope: {
    required: [
      "worker_id",
      "assignment_id",
      "submission_id",
      "task_id",
      "version",
      "requirements_sha256",
      "authorisation_sha256",
    ],
    optional: ["dispatch_sha256", "notes"],
    forbidden_true: BOUNDARY_CLAIMS,
  },
  A: {
    rows: "one entry per input, keyed by factor_id or by the declared input key (`input`), with clock and vintage",
    clock: {
      required: CLOCK_FIELDS,
      basis: CLOCK_BASES,
      receipt: "path or url with a sha256",
      or: "state no_clock with a reason",
    },
    vintage: { required: ["as_of_source"], receipt: "path or url with a sha256", or: "no_archive true with a reason" },
  },
  B: {
    rows: "one entry per observation and date: observation, date, state, reason_code, source, receipt_sha256 or capture_sha256",
    closing: "state collected, with a receipt hash, only for a factor DQ-04 permits and never for the calendar",
    forbids: FILL_FLAGS,
  },
  C: {
    sessions: "one entry per session with date, cutoff_at_utc and families, plus the claimed state",
    sessions_by_reference: "sessions_file + sessions_sha256 instead of an inline sessions array: the file holds the same array and its digest must equal the declared one",
    bundle: { required: ["digest", "records", "readback_equal"] },
    staged_dataset_version: "a new dataset version, never v8",
  },
});

const text = (value) => typeof value === "string" && value.trim().length > 0;
const finding = (code, detail) => ({ code, detail });
const hasHash = (value) => typeof value === "string" && HEX64.test(value);
const receiptOk = (receipt) =>
  !!receipt && typeof receipt === "object" && hasHash(receipt.sha256) && (text(receipt.path) || text(receipt.url));

/** Judge the envelope every filed section shares. Pins are read from the committed records, not invented here. */
function checkEnvelope(submission, pins) {
  const errors = [];
  const warnings = [];

  if (submission.worker_id !== pins.worker_id) {
    errors.push(
      finding("ENVELOPE_WORKER_ID", `worker_id is ${JSON.stringify(submission.worker_id)}; the published assignment names ${pins.worker_id}`)
    );
  }
  if (submission.assignment_id !== pins.assignment_id) {
    errors.push(
      finding("ENVELOPE_ASSIGNMENT_ID", `assignment_id is ${JSON.stringify(submission.assignment_id)}; the register carries ${pins.assignment_id}`)
    );
  }
  if (!text(submission.submission_id)) {
    errors.push(finding("ENVELOPE_SUBMISSION_ID_MISSING", "submission_id is required and must be distinct per section"));
  }
  if (!Object.prototype.hasOwnProperty.call(SECTION_BY_TASK, submission.task_id)) {
    errors.push(
      finding("ENVELOPE_TASK_ID", `task_id ${JSON.stringify(submission.task_id)} is not one of the issued tasks ${Object.keys(SECTION_BY_TASK).join(", ")}`)
    );
  }
  if (!text(String(submission.version == null ? "" : submission.version))) {
    errors.push(finding("ENVELOPE_VERSION_MISSING", "version is required beside the task_id"));
  }
  if (submission.requirements_sha256 !== pins.requirements_sha256) {
    errors.push(
      finding(
        "ENVELOPE_REQUIREMENTS_SHA",
        `requirements_sha256 ${JSON.stringify(submission.requirements_sha256)} does not equal the requirements record ${pins.requirements_sha256}`
      )
    );
  }
  if (submission.authorisation_sha256 !== pins.authorisation_sha256) {
    errors.push(
      finding(
        "ENVELOPE_AUTHORISATION_SHA",
        `authorisation_sha256 ${JSON.stringify(submission.authorisation_sha256)} does not equal the authorisation record ${pins.authorisation_sha256}`
      )
    );
  }
  if (submission.dispatch_sha256 != null && pins.dispatch_sha256 && submission.dispatch_sha256 !== pins.dispatch_sha256) {
    errors.push(
      finding("ENVELOPE_DISPATCH_SHA", `dispatch_sha256 ${JSON.stringify(submission.dispatch_sha256)} does not equal the dispatch record ${pins.dispatch_sha256}`)
    );
  } else if (submission.dispatch_sha256 == null && pins.dispatch_sha256) {
    warnings.push(finding("ENVELOPE_DISPATCH_SHA_ABSENT", "no dispatch_sha256 declared; the response names the requirement and authorisation records only"));
  }
  for (const claim of BOUNDARY_CLAIMS) {
    if (submission[claim] === true) {
      errors.push(
        finding(
          "BOUNDARY_CLAIM",
          `the response claims ${claim}: the authorisation of 2026-12-21 grants no rule approval, no PA-1, no purchase, no dataset v8 edit, no backtest and no trading action`
        )
      );
    }
  }

  return { errors, warnings };
}

/**
 * Section A (DQ-02, G7): a publication-clock row and a vintage row for each input the task names.
 * A clock is receipted or reconstructed and says which; a vintage cites a receipt or is an explicit no-archive
 * record. Nothing is filled or carried forward, and an explicit negative is kept as a negative.
 *
 * Rows are keyed either by `factor_id` (the dispatch task's ten factors) or by the declared input `input` (the
 * nine keys the frozen contract declares). When any row is keyed by the declared input, the coverage the check
 * requires is the nine declared inputs, read from `pins.declared_inputs`; a tenth declared input does not exist.
 */
function checkClockAndVintage(submission, task, pins) {
  const errors = [];
  const warnings = [];
  const expectedFactors = Array.isArray(task.factors) ? task.factors.slice() : [];
  const declaredInputs = pins && Array.isArray(pins.declared_inputs) ? pins.declared_inputs.slice() : [];
  const rows = Array.isArray(submission.rows) ? submission.rows : null;
  if (!rows) {
    return {
      errors: [
        finding(
          "A_ROWS_MISSING",
          "section A carries rows: one entry per input keyed by factor_id or by the declared input key (`input`), with clock and vintage"
        ),
      ],
      warnings,
    };
  }

  const inputKeyed = rows.some((row) => row && row.factor_id == null && row.factor == null && text(row.input));
  const expected = declaredInputs.length > 0 && inputKeyed ? declaredInputs : expectedFactors;
  const allowed = [...new Set([...expectedFactors, ...declaredInputs])];

  const seen = new Set();
  const negatives = [];
  for (const row of rows) {
    const factorId = row && (row.factor_id || row.factor || row.input);
    if (!text(factorId)) {
      errors.push(finding("A_FACTOR_ID_MISSING", "a section A row names no factor_id and no declared input key"));
      continue;
    }
    if (!allowed.includes(factorId)) {
      errors.push(finding("A_FACTOR_NOT_IN_TASK", `${factorId} is not one of the DQ-02 inputs (${allowed.join(", ")})`));
    }
    if (seen.has(factorId)) errors.push(finding("A_DUPLICATE_FACTOR", `${factorId} appears more than once in section A`));
    seen.add(factorId);

    const clock = row.clock;
    if (clock == null) {
      errors.push(finding("A_CLOCK_ROW_MISSING", `${factorId} carries no publication-clock row and no explicit no_clock record`));
    } else if (clock.state === "no_clock") {
      if (!text(clock.reason)) errors.push(finding("A_CLOCK_NEGATIVE_WITHOUT_REASON", `${factorId} records no_clock without a reason`));
      negatives.push({ factor_id: factorId, kind: "no_clock", reason: clock.reason || null });
    } else {
      for (const field of CLOCK_FIELDS) {
        if (!text(clock[field])) errors.push(finding("A_CLOCK_FIELD_MISSING", `${factorId} clock row has no ${field}`));
      }
      if (!CLOCK_BASES.includes(clock.basis)) {
        errors.push(
          finding("A_CLOCK_BASIS_UNLABELLED", `${factorId} clock basis is ${JSON.stringify(clock.basis)}; a clock states whether it is receipted or reconstructed`)
        );
      } else if (clock.basis === "receipted") {
        if (!receiptOk(clock.receipt)) {
          errors.push(finding("A_CLOCK_RECEIPT_MISSING", `${factorId} declares a receipted clock without a receipt carrying a path or url and a sha256`));
        }
      } else if (!text(clock.reconstructed_from)) {
        errors.push(finding("A_CLOCK_RECONSTRUCTED_WITHOUT_EVIDENCE", `${factorId} declares a reconstructed clock without reconstructed_from`));
      }
    }

    const vintage = row.vintage;
    if (vintage == null) {
      errors.push(finding("A_VINTAGE_ROW_MISSING", `${factorId} carries neither a vintage row nor an explicit no_archive record`));
    } else if (vintage.no_archive === true) {
      if (!text(vintage.reason)) errors.push(finding("A_NO_ARCHIVE_WITHOUT_REASON", `${factorId} records no_archive without a reason`));
      negatives.push({ factor_id: factorId, kind: "no_archive", reason: vintage.reason || null });
    } else {
      if (!text(vintage.as_of_source)) {
        errors.push(finding("A_VINTAGE_AS_OF_SOURCE_MISSING", `${factorId} vintage row names no as_of_source`));
      } else if (!VINTAGE_SOURCES.includes(String(vintage.as_of_source).toLowerCase())) {
        warnings.push(
          finding("A_VINTAGE_AS_OF_SOURCE_NOT_ALFRED_OR_ARCHIVE", `${factorId} as_of_source is ${JSON.stringify(vintage.as_of_source)}, which is neither ALFRED nor an archive`)
        );
      }
      if (!receiptOk(vintage.receipt)) {
        errors.push(finding("A_VINTAGE_RECEIPT_MISSING", `${factorId} vintage row carries no receipt with a path or url and a sha256, and is not recorded as no_archive`));
      }
    }
  }

  for (const factorId of expected) {
    if (!seen.has(factorId)) errors.push(finding("A_INPUT_NOT_REPORTED", `${factorId} is a DQ-02 input and has no row in section A`));
  }

  return {
    errors,
    warnings,
    counts: { rows: rows.length, factors_reported: seen.size, expected: expected.length, explicit_negatives: negatives.length },
    negatives,
  };
}

/**
 * Section B (DQ-04, G5): a per-date ledger for the observations the authorisation permits. One row per date per
 * observation, with the reason code, the source and a receipt hash: a row closes a date only by naming the
 * receipt that closes it, and only for a factor DQ-04 permits. The calendar is packaged in section C and is
 * refused here; no fill, default, interpolation or carry-forward is accepted.
 */
function checkGapLedger(submission, task) {
  const errors = [];
  const warnings = [];
  const permitted = Array.isArray(task.factors) ? task.factors.slice() : [];
  const rows = Array.isArray(submission.rows) ? submission.rows : null;
  if (!rows) {
    return { errors: [finding("B_ROWS_MISSING", "section B carries rows: one entry per observation and date")], warnings };
  }

  const seen = new Set();
  const tally = {};
  const closedByFactor = {};
  for (const row of rows) {
    const observation = row && (row.observation || row.input);
    const label = text(observation) ? observation : "(unnamed observation)";
    if (!text(observation)) errors.push(finding("B_OBSERVATION_MISSING", "a section B row names no observation"));
    if (!DATE.test(String(row.date))) errors.push(finding("B_DATE_INVALID", `${label}: date ${JSON.stringify(row.date)} is not a YYYY-MM-DD date`));
    if (!text(row.state)) errors.push(finding("B_STATE_MISSING", `${label} ${row.date}: no state is recorded`));
    if (!text(row.reason_code)) errors.push(finding("B_REASON_CODE_MISSING", `${label} ${row.date}: no reason_code is recorded`));
    if (!text(row.source)) errors.push(finding("B_SOURCE_MISSING", `${label} ${row.date}: no source is recorded`));

    const key = `${String(observation)}|${row.date}`;
    if (seen.has(key)) errors.push(finding("B_DUPLICATE_ROW", `${label} ${row.date}: more than one ledger row for the same observation and date`));
    seen.add(key);

    for (const flag of FILL_FLAGS) {
      if (row[flag] === true) {
        errors.push(finding("B_FILL_OR_CARRY_FORWARD", `${label} ${row.date}: the row is marked ${flag}; no date is filled, defaulted, interpolated or carried forward`));
      }
    }
    if (CALENDAR_OBSERVATION.test(String(observation))) {
      errors.push(finding("B_CALENDAR_NOT_COLLECTED_HERE", `${label}: the calendar is packaged in section C (DQ-07) and is not re-collected in the ledger`));
    }

    const state = text(row.state) ? row.state : "(none)";
    tally[state] = (tally[state] || 0) + 1;

    const factorId = row.factor_id || null;
    if (text(factorId) && !permitted.includes(factorId)) {
      if (row.state === CLOSING_STATE) {
        errors.push(finding("B_COLLECTION_NOT_PERMITTED", `${label} ${row.date}: ${factorId} is not a DQ-04 factor; the authorisation permits collection for ${permitted.join(", ")} only`));
      } else {
        warnings.push(finding("B_FACTOR_OUTSIDE_TASK", `${label} ${row.date}: ${factorId} is not a DQ-04 factor and the row is recorded as ${state} only`));
      }
    }

    if (row.state === CLOSING_STATE) {
      const receipt = row.receipt_sha256 || row.capture_sha256 || null;
      if (!hasHash(receipt)) {
        errors.push(finding("B_COLLECTED_WITHOUT_RECEIPT", `${label} ${row.date}: the row claims ${CLOSING_STATE} with no 64-hex receipt hash`));
      }
      if (text(factorId)) closedByFactor[factorId] = (closedByFactor[factorId] || 0) + 1;
    }
  }

  if (submission.counts && typeof submission.counts === "object" && !Array.isArray(submission.counts)) {
    const declared = { ...submission.counts };
    for (const key of Object.keys(declared)) {
      if (key === "rows") continue;
      const claimed = Number(declared[key]);
      const actual = tally[key] || 0;
      if (!Number.isFinite(claimed) || claimed !== actual) {
        errors.push(finding("B_COUNTS_INCONSISTENT", `the response declares ${key} = ${JSON.stringify(declared[key])} but the ledger carries ${actual} such rows`));
      }
    }
    for (const key of Object.keys(tally)) {
      if (!(key in declared)) warnings.push(finding("B_COUNT_NOT_DECLARED", `the ledger carries ${tally[key]} rows in state ${key}; the response declares no such count`));
    }
  }

  return {
    errors,
    warnings,
    counts: { rows: rows.length, by_state: tally, closed_by_factor: closedByFactor },
  };
}

/**
 * Section C (DQ-07, G11): the calendar package built from the D1 pre-cutoff archive under CAL-RULE-2. The
 * claimed state of each session is not taken on trust: the rule is run on the filed record and the claim must
 * agree with it, in both directions. A session the rule blocks stays unknown, never empty and never zero.
 */
function checkCalendarPackage(submission, task, pins) {
  const errors = [];
  const warnings = [];
  const sessions = Array.isArray(submission.sessions) ? submission.sessions : null;
  if (!sessions) {
    return { errors: [finding("C_SESSIONS_MISSING", "section C carries sessions: one entry per session with its families and claimed state")], warnings };
  }

  const seen = new Set();
  const tally = { verified: 0, unknown: 0, unverified: 0 };
  const rejectedByRule = [];
  for (const session of sessions) {
    const date = session && session.date;
    if (!DATE.test(String(date))) {
      errors.push(finding("C_DATE_INVALID", `a section C session has date ${JSON.stringify(date)}`));
      continue;
    }
    if (seen.has(date)) errors.push(finding("C_DUPLICATE_SESSION", `${date} appears more than once in the package`));
    seen.add(date);

    const claimed = session.state || session.claimed_state || null;
    if (!CALENDAR_STATES.includes(claimed)) {
      errors.push(finding("C_CALENDAR_STATE_UNRECOGNISED", `${date}: claimed state is ${JSON.stringify(claimed)}; expected one of ${CALENDAR_STATES.join(", ")}`));
    }
    const judged = evaluateSession(session);
    if (claimed === "verified" && judged.state !== "verified") {
      const blocked = judged.blocked_families.map((entry) => `${entry.family}(${entry.codes.join("+")})`).join(", ");
      errors.push(finding("C_CLAIMED_VERIFIED_BUT_CAL_RULE_2_BLOCKS", `${date}: claimed verified, CAL-RULE-2 blocks it: ${blocked}`));
      rejectedByRule.push({ date, blocked_families: judged.blocked_families });
    }
    if (claimed !== "verified" && judged.state === "verified") {
      errors.push(finding("C_CLAIMED_UNKNOWN_BUT_CAL_RULE_2_VERIFIES", `${date}: claimed ${JSON.stringify(claimed)} but CAL-RULE-2 verifies every family; a verified session is not discarded as unknown`));
    }
    if (claimed !== "verified" && !text(session.reason) && judged.blocked_families.length === 0) {
      errors.push(finding("C_UNKNOWN_WITHOUT_REASON", `${date}: recorded as ${JSON.stringify(claimed)} with neither a reason nor a CAL-RULE-2 blocked family`));
    }
    if (claimed === "verified") tally.verified += 1;
    else if (claimed === "unverified") tally.unverified += 1;
    else tally.unknown += 1;
  }

  const bundle = submission.bundle;
  if (!bundle || typeof bundle !== "object") {
    errors.push(finding("C_BUNDLE_MISSING", "the package names no bundle: the bundle digest is computed over a non-empty bundle and read back equal"));
  } else {
    if (!hasHash(bundle.digest)) errors.push(finding("C_BUNDLE_DIGEST_MISSING", "the bundle digest is not a 64-hex sha256"));
    if (!(Number(bundle.records) > 0)) errors.push(finding("C_BUNDLE_EMPTY", `the bundle records ${JSON.stringify(bundle.records)} records; a digest over an empty bundle is not evidence`));
    if (bundle.readback_equal !== true) errors.push(finding("C_BUNDLE_READBACK_NOT_EQUAL", "the bundle digest was not read back equal after writing"));
  }

  const staged = submission.staged_dataset_version;
  if (staged != null && /^v?8$/i.test(String(staged))) {
    errors.push(finding("C_DATASET_V8_STAGED_HERE", "the package names dataset v8 as its staging target; v8 is not edited and the package is staged for a new dataset version"));
  } else if (staged == null) {
    warnings.push(finding("C_STAGED_DATASET_VERSION_ABSENT", "the package names no staged_dataset_version; it must be staged for a new dataset version under the coordinator's seal"));
  }

  const expected = pins && pins.expected_calendar ? pins.expected_calendar : null;
  if (expected) {
    const known = tally.verified + tally.unknown + tally.unverified;
    const unknownTotal = tally.unknown + tally.unverified;
    if (tally.verified !== expected.verified || unknownTotal !== expected.unknown) {
      warnings.push(
        finding(
          "C_COUNTS_DIFFER_FROM_THE_DISPATCH",
          `the package carries ${tally.verified} verified and ${unknownTotal} unknown over ${known} sessions; the dispatch recorded ${expected.verified} verified and ${expected.unknown} unknown on the D1 rows, so the difference is stated and not silently reconciled`
        )
      );
    }
  }

  return {
    errors,
    warnings,
    counts: { sessions: sessions.length, by_claimed_state: tally },
    rejected_by_rule: rejectedByRule,
  };
}

/** Build the pins a submission is judged against from the committed dispatch record. */
function pinsFromRecord(record, hashes) {
  const assignment = (record && record.assignment) || {};
  const tasks = {};
  for (const task of (record && record.tasks) || []) {
    if (task && task.dispatch && SECTION_BY_TASK[task.task_id]) tasks[task.task_id] = task;
  }
  const counts = (record && record.counts) || {};
  return {
    worker_id: assignment.worker_id || null,
    assignment_id: assignment.assignment_id || null,
    requirements_sha256: (hashes && hashes.requirements_sha256) || (record && record.requirements && record.requirements.sha256) || null,
    authorisation_sha256: (hashes && hashes.authorisation_sha256) || null,
    dispatch_sha256: (hashes && hashes.dispatch_sha256) || null,
    expected_calendar: {
      verified: counts.calendar_sessions_verified_under_cal_rule_2,
      unknown: counts.calendar_sessions_unknown_under_cal_rule_2,
    },
    tasks,
  };
}

/**
 * Section C (DQ-07, G11) files its per-session list by reference: 521 sessions with their family captures is
 * far over the 128 KiB mailbox transport limit, so the response names `sessions_file` and `sessions_sha256`
 * and the list is read from disk. The digest must equal the declared one before a single session is judged;
 * the returned submission carries the sessions inline for `checkCalendarPackage`.
 */
function withReferencedSessions(submission, bytes) {
  const errors = [];
  const given = submission || {};
  if (Array.isArray(given.sessions) || !text(given.sessions_file)) return { submission: given, errors };
  const digest = crypto.createHash("sha256").update(bytes).digest("hex");
  if (given.sessions_sha256 !== digest) {
    errors.push(
      finding(
        "C_SESSIONS_DIGEST_MISMATCH",
        `sessions_file hashes to ${digest}, not the declared sessions_sha256 ${JSON.stringify(given.sessions_sha256)}`
      )
    );
    return { submission: given, errors };
  }
  let sessions;
  try {
    sessions = JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/, ""));
  } catch (error) {
    errors.push(finding("C_SESSIONS_FILE_UNREADABLE", `sessions_file is not JSON: ${error.message}`));
    return { submission: given, errors };
  }
  if (!Array.isArray(sessions)) {
    errors.push(finding("C_SESSIONS_FILE_NOT_A_LIST", "sessions_file carries a JSON array of sessions"));
    return { submission: given, errors };
  }
  return {
    submission: { ...given, sessions, sessions_reference: { file: given.sessions_file, sha256: digest, count: sessions.length } },
    errors,
  };
}

const CHECKS = { A: checkClockAndVintage, B: checkGapLedger, C: checkCalendarPackage };

/**
 * Judge one filed submission. `record` is the dispatch record; `pins` carries the digests of the committed
 * records (a test or the CLI hashes them) and overrides the defaults read from the record.
 */
function validateSubmission(submission, options) {
  const given = options || {};
  const pins = { ...pinsFromRecord(given.record, given.pins || {}), ...(given.pins || {}) };
  const envelope = checkEnvelope(submission || {}, pins);
  const task = pins.tasks[submission && submission.task_id] || null;
  const section = SECTION_BY_TASK[submission && submission.task_id] || null;

  let body = { errors: [], warnings: [], counts: {} };
  if (!task) {
    body.errors.push(
      finding("TASK_NOT_ISSUED", `task_id ${JSON.stringify(submission && submission.task_id)} has no issued task in the dispatch record; the issued tasks are ${Object.keys(SECTION_BY_TASK).join(", ")}`)
    );
  } else if (section) {
    body = CHECKS[section](submission, task, pins);
  }

  const errors = [...envelope.errors, ...body.errors];
  const warnings = [...envelope.warnings, ...body.warnings];
  const accepted = errors.length === 0;

  return {
    schema_version: SCHEMA,
    accepted,
    verdict: accepted ? "admitted_to_coordinator_review" : "rejected",
    worker_id: submission && submission.worker_id,
    assignment_id: submission && submission.assignment_id,
    submission_id: submission && submission.submission_id,
    task_id: submission && submission.task_id,
    section,
    pinned: {
      requirements_sha256: pins.requirements_sha256,
      authorisation_sha256: pins.authorisation_sha256,
      dispatch_sha256: pins.dispatch_sha256,
    },
    errors,
    warnings,
    counts: body.counts || {},
    negatives: body.negatives || [],
    rejected_by_rule: body.rejected_by_rule || [],
    sessions_reference: (submission && submission.sessions_reference) || null,
    what_this_does_not_establish: [
      "an accepted response is admitted to coordinator review: it approves no rule, signs no PA-1 and promotes no model mapping",
      "the check reads the filed response only: it does not confirm that the receipts it cites exist and it writes nothing to the register or to the mailbox",
      "an accepted section C package is not applied to the H1 package: the calendar contract amendment is DQ-08 and stays with the V2 owner",
    ],
  };
}

module.exports = {
  SCHEMA,
  SECTION_BY_TASK,
  BOUNDARY_CLAIMS,
  RESPONSE_CONTRACT,
  checkEnvelope,
  checkClockAndVintage,
  checkGapLedger,
  checkCalendarPackage,
  withReferencedSessions,
  pinsFromRecord,
  validateSubmission,
};

