/**
 * Intake check for a filed phase 10 collection response: tasks DQ-09 to DQ-14 of assignment
 * `usd-25f-collection-002`.
 *
 * Note 38 (`38_COLLECTION_PHASE10_ASSIGNMENT_20261223.md`) states the acceptance criteria for the six tasks in
 * prose and says the phase 9 checker does not judge them. This module is those criteria in executable form, so a
 * response can be judged on its own bytes before anything is recorded. The phase 9 module
 * (`usd_25f_collection_submission_check.js`) is left untouched and still answers `TASK_NOT_ISSUED` for these tasks.
 *
 * The envelope is the one note 38 section 3 names. Beyond it each task is held to the rows its acceptance names:
 * one row per date per observation for the tail, one row per open gold session, one row per unknown calendar
 * session, the route ledger and the 521-session quarantine for F10, a per-source audit for F7 and F25, and the
 * quoted rights clauses with the ICE request left as a draft.
 *
 * A missing value is not zero: an absence stays absent, a stale row keeps its printed value and stays ineligible,
 * and no date is filled, defaulted, interpolated or carried forward.
 *
 * The check approves no rule, signs no PA-1, seals no dataset, records no register status, starts no worker and
 * writes nothing: it reports findings only. Research only.
 */
"use strict";

const crypto = require("node:crypto");

const SCHEMA = "usd-l1-25f-collection-phase10-intake-v1";
const ASSIGNMENT_ID = "usd-25f-collection-002";

/** The six phase 10 tasks, keyed by task id: the lanes and the rows each acceptance names. */
const PHASE10_TASKS = Object.freeze({
  "DQ-09": { task_id: "DQ-09", lane: "usd-25f-tail", factors: ["F3", "F19", "F5"], collects_values: true, rows: 70 },
  "DQ-10": { task_id: "DQ-10", lane: "usd-25f-gold", factors: ["F6"], collects_values: true, rows: 7 },
  "DQ-11": { task_id: "DQ-11", lane: "usd-25f-calendar-vintage", factors: ["F23", "F24"], collects_values: true, rows: 49 },
  "DQ-12": { task_id: "DQ-12", lane: "usd-25f-equity", factors: ["F10"], collects_values: false, rows: 521 },
  "DQ-13": { task_id: "DQ-13", lane: "usd-25f-f7consensus", factors: ["F7", "F25"], collects_values: false, rows: 17 },
  "DQ-14": { task_id: "DQ-14", lane: "usd-25f-rights", factors: ["F1", "F6", "F22"], collects_values: false, rows: 28 },
});

/** Claims a filed phase 10 response may not make: the authorisation grants none of them. */
const BOUNDARY_CLAIMS = Object.freeze([
  "rule_approved",
  "model_approved",
  "pa1_signed",
  "dataset_v9_edited",
  "purchase_made",
  "subscription_started",
  "trial_opened",
  "account_opened",
  "provider_enquiry_sent",
  "live_trading_touched",
  "backtest_run",
  "proxy_substituted",
]);

const FILL_FLAGS = Object.freeze(["carried_forward", "filled", "defaulted", "interpolated", "forward_filled"]);

const HEX64 = /^[0-9a-f]{64}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

const text = (value) => typeof value === "string" && value.trim().length > 0;
const finding = (code, detail) => ({ code, detail });
const hasHash = (value) => typeof value === "string" && HEX64.test(value);
const isInstant = (value) => typeof value === "string" && INSTANT.test(value);

/** The rows a response filed inline, or the ones the caller resolved from `rows_file` by digest. */
function rowsOf(submission) {
  const block = submission && submission.rows;
  if (block && Array.isArray(block.rows)) return block.rows;
  if (Array.isArray(submission && submission.resolved_rows)) return submission.resolved_rows;
  return null;
}

/**
 * Rows filed by reference: note 38 section 3 allows `rows_file` + `rows_sha256` with the counts inline where a
 * response would not fit the 128 KiB mailbox cap. The digest must equal the declared one before a single row is
 * judged, exactly as the phase 9 checker reads its section C session list.
 */
function withReferencedRows(submission, bytes) {
  const errors = [];
  const given = submission || {};
  const block = given.rows;
  if (!block || typeof block !== "object" || block.inline === true) return { submission: given, errors };
  if (Array.isArray(block.rows)) return { submission: given, errors };
  if (!text(block.rows_file)) {
    errors.push(finding("ROWS_REFERENCE_MISSING", "the rows block names neither inline rows nor a rows_file"));
    return { submission: given, errors };
  }
  const digest = crypto.createHash("sha256").update(bytes).digest("hex");
  if (block.rows_sha256 !== digest) {
    errors.push(finding("ROWS_DIGEST_MISMATCH", `rows_file hashes to ${digest}, not the declared rows_sha256 ${JSON.stringify(block.rows_sha256)}`));
    return { submission: given, errors };
  }
  if (block.rows_bytes != null && block.rows_bytes !== bytes.length) {
    errors.push(finding("ROWS_BYTES_MISMATCH", `rows_file is ${bytes.length} B, not the declared rows_bytes ${JSON.stringify(block.rows_bytes)}`));
    return { submission: given, errors };
  }
  let parsed;
  try {
    parsed = JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/, ""));
  } catch (error) {
    errors.push(finding("ROWS_FILE_UNREADABLE", `rows_file is not JSON: ${error.message}`));
    return { submission: given, errors };
  }
  // A rows file is either a bare array or the envelope the DQ-09 tails and the DQ-11/12/14 row sets use: an object
  // carrying `schema_version`, `assignment_id`, `task_id`, `records` and the `rows` array itself.
  const rows = Array.isArray(parsed) ? parsed : parsed && Array.isArray(parsed.rows) ? parsed.rows : null;
  if (!rows) {
    errors.push(finding("ROWS_FILE_NOT_A_LIST", "rows_file carries a list of rows, or an object whose rows member is that list"));
    return { submission: given, errors };
  }
  if (parsed && !Array.isArray(parsed) && parsed.assignment_id && parsed.assignment_id !== given.assignment_id) {
    errors.push(finding("ROWS_FILE_ASSIGNMENT_MISMATCH", `rows_file names assignment ${JSON.stringify(parsed.assignment_id)}, not ${JSON.stringify(given.assignment_id)}`));
  }
  if (parsed && !Array.isArray(parsed) && parsed.task_id && parsed.task_id !== given.task_id) {
    errors.push(finding("ROWS_FILE_TASK_MISMATCH", `rows_file names task ${JSON.stringify(parsed.task_id)}, not ${JSON.stringify(given.task_id)}`));
  }
  if (parsed && !Array.isArray(parsed) && parsed.records != null && parsed.records !== rows.length) {
    errors.push(finding("ROWS_COUNT_DISAGREES_WITH_FILE", `rows_file declares records = ${parsed.records} and carries ${rows.length} rows`));
    return { submission: given, errors };
  }
  if (block.records != null && block.records !== rows.length) {
    errors.push(finding("ROWS_COUNT_DISAGREES_WITH_FILE", `rows_file carries ${rows.length} rows, not the declared ${block.records}`));
    return { submission: given, errors };
  }
  return {
    submission: { ...given, resolved_rows: rows, rows_reference: { file: block.rows_file, sha256: digest, bytes: bytes.length, count: rows.length } },
    errors,
  };
}

/** The envelope every phase 10 response shares. Pins are read from committed records, not invented here. */
function checkEnvelope(submission, pins) {
  const errors = [];
  const warnings = [];

  if (submission.worker_id !== pins.worker_id) {
    errors.push(finding("P10_ENVELOPE_WORKER_ID", `worker_id is ${JSON.stringify(submission.worker_id)}; assignment ${pins.assignment_id} names ${pins.worker_id}`));
  }
  if (submission.assignment_id !== pins.assignment_id) {
    errors.push(finding("P10_ENVELOPE_ASSIGNMENT_ID", `assignment_id is ${JSON.stringify(submission.assignment_id)}; this intake judges ${pins.assignment_id}`));
  }
  if (!text(submission.submission_id)) {
    errors.push(finding("P10_ENVELOPE_SUBMISSION_ID_MISSING", "submission_id is required and must be distinct per task"));
  }
  if (!Object.prototype.hasOwnProperty.call(PHASE10_TASKS, submission.task_id)) {
    errors.push(
      finding("P10_ENVELOPE_TASK_ID", `task_id ${JSON.stringify(submission.task_id)} is not one of the phase 10 tasks ${Object.keys(PHASE10_TASKS).join(", ")}`)
    );
  }
  if (!text(String(submission.version == null ? "" : submission.version))) {
    errors.push(finding("P10_ENVELOPE_VERSION_MISSING", "version is required beside the task_id"));
  }
  if (submission.requirements_sha256 !== pins.requirements_sha256) {
    errors.push(
      finding(
        "P10_ENVELOPE_REQUIREMENTS_SHA",
        `requirements_sha256 ${JSON.stringify(submission.requirements_sha256)} does not equal the requirements record ${pins.requirements_sha256}`
      )
    );
  }
  if (submission.authorisation_sha256 !== pins.authorisation_sha256) {
    errors.push(
      finding(
        "P10_ENVELOPE_AUTHORISATION_SHA",
        `authorisation_sha256 ${JSON.stringify(submission.authorisation_sha256)} does not equal the authorisation record ${pins.authorisation_sha256}`
      )
    );
  }
  if (pins.table_sha256 && submission.table_sha256 !== pins.table_sha256) {
    errors.push(
      finding("P10_ENVELOPE_TABLE_SHA", `table_sha256 ${JSON.stringify(submission.table_sha256)} does not equal the collection table ${pins.table_sha256}`)
    );
  }
  if (submission.dispatch_sha256 != null && pins.dispatch_sha256 && submission.dispatch_sha256 !== pins.dispatch_sha256) {
    errors.push(
      finding("P10_ENVELOPE_DISPATCH_SHA", `dispatch_sha256 ${JSON.stringify(submission.dispatch_sha256)} does not equal the dispatch record ${pins.dispatch_sha256}`)
    );
  } else if (submission.dispatch_sha256 == null && pins.dispatch_sha256) {
    warnings.push(finding("P10_ENVELOPE_DISPATCH_SHA_ABSENT", "no dispatch_sha256 declared; the response names the requirement and authorisation records only"));
  }
  if (submission.research_only !== true) {
    errors.push(finding("P10_RESEARCH_ONLY_NOT_TRUE", `research_only is ${JSON.stringify(submission.research_only)}; a phase 10 response is research only`));
  }
  for (const claim of BOUNDARY_CLAIMS) {
    if (submission[claim] === true) {
      errors.push(
        finding(
          "P10_BOUNDARY_CLAIM",
          `the response claims ${claim}: the authorisation of 2026-12-21 grants no rule approval, no PA-1, no purchase, no account, no provider enquiry, no backtest, no trading action and no proxy substitution`
        )
      );
    }
  }
  if (!submission.checks || typeof submission.checks !== "object" || Array.isArray(submission.checks) || Object.keys(submission.checks).length === 0) {
    errors.push(finding("P10_CHECKS_MISSING", "the response carries no checks block: every figure a response publishes is backed by a named check and a false check is not accepted"));
  } else {
    for (const [name, value] of Object.entries(submission.checks)) {
      if (value !== true) {
        errors.push(finding("P10_DECLARED_CHECK_FALSE", `the response's own check ${name} is ${JSON.stringify(value)}; a response that fails its own check is not accepted`));
      }
    }
  }
  if (!Array.isArray(submission.claims)) {
    errors.push(finding("P10_CLAIMS_MISSING", "the response carries no claims array: note 38 asks for one sentence per claim"));
  }
  // Note 38 asks that every negative result be retained; it does not fix the key. DQ-09 and DQ-10 file theirs as
  // `negatives_retained`, the later responses as `negatives`: either array satisfies the requirement.
  const negatives = Array.isArray(submission.negatives) ? submission.negatives : Array.isArray(submission.negatives_retained) ? submission.negatives_retained : null;
  if (!negatives) {
    warnings.push(finding("P10_NEGATIVES_ABSENT", "the response carries no negatives array; an explicit negative is a result and is retained"));
  }

  return { errors, warnings };
}

/** Rows in a list must not carry a fill flag: no fill, default, interpolation or carry-forward is accepted. */
function checkNoFills(rows, keyOf, errors) {
  for (const row of rows) {
    for (const flag of FILL_FLAGS) {
      if (row && row[flag] === true) {
        errors.push(finding("P10_FILL_OR_CARRY_FORWARD", `${keyOf(row)}: the row is marked ${flag}; no date is filled, defaulted, interpolated or carried forward`));
      }
    }
  }
}

/** DQ-09: the tail of `spread` and `broad`, one row per date per observation, staged and not sealed. */
function checkTail(submission, task) {
  const errors = [];
  const warnings = [];
  const rows = rowsOf(submission);
  if (!rows) {
    return { errors: [finding("DQ09_ROWS_MISSING", "DQ-09 carries 70 rows: one row per date per observation for the 35 tail dates")], warnings };
  }
  const seen = new Map();
  const tally = { spread: { eligible: 0, stale: 0, missing: 0 }, broad: { eligible: 0, stale: 0, missing: 0 } };
  const datesBy = { spread: new Set(), broad: new Set() };
  for (const row of rows) {
    const observation = row && (row.observation || row.input);
    const label = `${observation} ${row && row.date}`;
    if (!Object.prototype.hasOwnProperty.call(tally, observation)) {
      errors.push(finding("DQ09_OBSERVATION_UNRECOGNISED", `${label}: observation is ${JSON.stringify(observation)}; DQ-09 carries spread and broad only`));
      continue;
    }
    if (!DATE.test(String(row.date))) {
      errors.push(finding("DQ09_DATE_INVALID", `${label}: date ${JSON.stringify(row.date)} is not a YYYY-MM-DD date`));
      continue;
    }
    const key = `${observation}|${row.date}`;
    if (seen.has(key)) errors.push(finding("DQ09_DUPLICATE_ROW", `${label}: more than one row for the same observation and date`));
    seen.set(key, row);
    datesBy[observation].add(row.date);

    if (!text(row.reason_code)) errors.push(finding("DQ09_REASON_CODE_MISSING", `${label}: no reason_code is recorded`));
    if (!hasHash(row.legs_sha256)) errors.push(finding("DQ09_LEGS_DIGEST_MISSING", `${label}: the digests of the legs read are not carried as a 64-hex sha256`));
    if (!hasHash(row.bundle_sha256)) errors.push(finding("DQ09_BUNDLE_DIGEST_MISSING", `${label}: the bundle digest is not a 64-hex sha256`));
    if (!text(row.ledger_state) || !text(row.ledger_reason_code)) {
      errors.push(finding("DQ09_LEDGER_WORD_ABSENT", `${label}: the row carries no ledger_state or no ledger_reason_code; the ledger's stale rows are carried forward, not re-derived`));
    }
    const state = row.state;
    if (!Object.prototype.hasOwnProperty.call(tally[observation], state)) {
      errors.push(finding("DQ09_STATE_UNRECOGNISED", `${label}: state is ${JSON.stringify(state)}; expected eligible, stale or missing`));
      continue;
    }
    tally[observation][state] += 1;
    if (state === "stale") {
      if (row.value_present !== true || row.value == null) {
        errors.push(finding("DQ09_STALE_ROW_LOST_ITS_VALUE", `${label}: a stale row keeps the printed value and stays ineligible; value_present is ${JSON.stringify(row.value_present)}`));
      }
      if (!Array.isArray(row.failed_rungs) || !row.failed_rungs.includes("fresh")) {
        errors.push(finding("DQ09_STALE_ROW_WITHOUT_FAILING_RUNG", `${label}: a stale row names the rung that fails (fresh); failed_rungs is ${JSON.stringify(row.failed_rungs)}`));
      }
    }
    if (state === "eligible") {
      if (row.value_present !== true || typeof row.value !== "number") {
        errors.push(finding("DQ09_ELIGIBLE_ROW_WITHOUT_VALUE", `${label}: an eligible row carries the computed value`));
      }
      if (Array.isArray(row.failed_rungs) && row.failed_rungs.length > 0) {
        errors.push(finding("DQ09_ELIGIBLE_ROW_FAILS_A_RUNG", `${label}: an eligible row fails no rung; failed_rungs is ${JSON.stringify(row.failed_rungs)}`));
      }
    }
    if (state === "missing" && row.value_present === true) {
      errors.push(finding("DQ09_MISSING_ROW_CARRIES_A_VALUE", `${label}: a missing row carries no value`));
    }
  }
  checkNoFills(rows, (row) => `${row && row.observation} ${row && row.date}`, errors);

  for (const observation of ["spread", "broad"]) {
    if (datesBy[observation].size !== 35) {
      errors.push(finding("DQ09_DATES_NOT_35", `${observation}: the rows date ${datesBy[observation].size} session(s), not the 35 the ledger names`));
    }
  }
  for (const date of datesBy.spread) {
    if (!datesBy.broad.has(date)) errors.push(finding("DQ09_OBSERVATIONS_DISAGREE_ON_DATES", `${date}: spread has a row and broad does not; both omit the same 35 sessions`));
  }

  const counts = submission.counts;
  if (!counts || typeof counts !== "object") {
    errors.push(finding("DQ09_COUNTS_MISSING", "DQ-09 declares its counts: rows 70 and the eligible and stale split per observation"));
  } else {
    if (Number(counts.rows) !== rows.length) {
      errors.push(finding("DQ09_COUNTS_INCONSISTENT", `the response declares rows = ${JSON.stringify(counts.rows)} but filed ${rows.length}`));
    }
    for (const observation of ["spread", "broad"]) {
      const declared = counts[observation];
      if (!declared || typeof declared !== "object") {
        errors.push(finding("DQ09_COUNTS_MISSING", `the response declares no ${observation} block`));
        continue;
      }
      for (const state of ["eligible", "stale"]) {
        if (Number(declared[state]) !== tally[observation][state]) {
          errors.push(
            finding(
              "DQ09_COUNTS_INCONSISTENT",
              `${observation}: the response declares ${state} = ${JSON.stringify(declared[state])} but the rows carry ${tally[observation][state]}`
            )
          );
        }
      }
    }
  }

  const staged = submission.staged;
  if (!staged || typeof staged !== "object") {
    errors.push(finding("DQ09_STAGED_MISSING", "DQ-09 names what it staged: the two tail bundles and their digests"));
  } else {
    for (const observation of ["spread", "broad"]) {
      const entry = staged[observation];
      if (!entry || !text(entry.file) || !hasHash(entry.sha256) || !(Number(entry.bytes) > 0)) {
        errors.push(finding("DQ09_STAGED_BUNDLE_INCOMPLETE", `${observation}: the staged bundle is named by path, byte count and sha256`));
      }
    }
    if (staged.status !== "staged_not_sealed") {
      errors.push(finding("DQ09_STAGED_STATUS", `staged.status is ${JSON.stringify(staged.status)}; a staged result is staged and not sealed`));
    }
    if (staged.dataset_v9_byte_unchanged !== true) {
      errors.push(finding("DQ09_DATASET_V9_CHANGED", "DQ-09 did not read dataset v9 back byte-unchanged, and v9 is not edited"));
    }
  }

  return {
    errors,
    warnings,
    counts: { rows: rows.length, spread: tally.spread, broad: tally.broad, dates_per_observation: { spread: datesBy.spread.size, broad: datesBy.broad.size } },
  };
}

/** DQ-10: the seven gold sessions, each a value with its capture or an absence with its reason. */
function checkGold(submission, task) {
  const errors = [];
  const warnings = [];
  const rows = rowsOf(submission);
  if (!rows) {
    return { errors: [finding("DQ10_ROWS_MISSING", "DQ-10 carries 7 rows for the 7 sessions the seal leaves open")], warnings };
  }
  const dates = new Set();
  const tally = { value: 0, absence: 0 };
  for (const row of rows) {
    const label = `gold ${row && row.date}`;
    if (!DATE.test(String(row && row.date))) {
      errors.push(finding("DQ10_DATE_INVALID", `a DQ-10 row has date ${JSON.stringify(row && row.date)}`));
      continue;
    }
    if (dates.has(row.date)) errors.push(finding("DQ10_DUPLICATE_ROW", `${label}: more than one row for the date`));
    dates.add(row.date);
    if (row.input !== "gold" && row.observation !== "input:gold") {
      errors.push(finding("DQ10_NOT_GOLD", `${label}: the row is ${JSON.stringify(row.input || row.observation)}; DQ-10 reads gold only`));
    }
    if (row.amendment !== "H1-A03") {
      warnings.push(finding("DQ10_AMENDMENT_NOT_NAMED", `${label}: the instrument is the H1-A03 one-hour proxy; amendment is ${JSON.stringify(row.amendment)}`));
    }
    if (!text(row.reason_code)) errors.push(finding("DQ10_REASON_CODE_MISSING", `${label}: no reason_code is recorded in either direction`));
    const competing = Array.isArray(row.competing_instruments) ? row.competing_instruments.map((entry) => JSON.stringify(entry)).join(" ") : "";
    if (!/LBMA|IBA/i.test(competing) || !/CME|COMEX|exchange/i.test(competing)) {
      warnings.push(finding("DQ10_COMPETING_INSTRUMENTS_NOT_NAMED", `${label}: the LBMA/IBA benchmark and the CME contract are the named competing instruments`));
    }
    if (row.value_present === true) {
      tally.value += 1;
      if (typeof row.value !== "number") errors.push(finding("DQ10_VALUE_NOT_NUMERIC", `${label}: the row claims a value and carries ${JSON.stringify(row.value)}`));
      if (!hasHash(row.receipt_sha256) && !hasHash(row.capture_sha256)) {
        errors.push(finding("DQ10_VALUE_WITHOUT_CAPTURE", `${label}: a value is recorded without the digest of the capture it came from`));
      }
    } else {
      tally.absence += 1;
      if (row.value != null) errors.push(finding("DQ10_ABSENCE_CARRIES_A_VALUE", `${label}: an absence carries no value; value is ${JSON.stringify(row.value)}`));
    }
    for (const digestField of ["series_sha256", "receipt_sha256", "bundle_sha256"]) {
      if (row[digestField] != null && !hasHash(row[digestField])) {
        errors.push(finding("DQ10_DIGEST_MALFORMED", `${label}: ${digestField} is not a 64-hex sha256`));
      }
    }
  }
  checkNoFills(rows, (row) => `gold ${row && row.date}`, errors);
  if (rows.length !== task.rows) {
    errors.push(finding("DQ10_ROW_COUNT", `DQ-10 filed ${rows.length} row(s) against the 7 sessions the seal leaves open`));
  }
  const filed = submission.rows_filed;
  const declared = Number(filed && typeof filed === "object" ? filed.count : filed);
  if (declared !== rows.length) {
    errors.push(finding("DQ10_COUNTS_INCONSISTENT", `the response declares rows_filed = ${JSON.stringify(declared)} but filed ${rows.length}`));
  }
  if (filed && typeof filed === "object" && Array.isArray(filed.dated)) {
    for (const date of filed.dated) {
      if (!dates.has(date)) errors.push(finding("DQ10_DATES_DISAGREE", `${date}: rows_filed names the date and no row carries it`));
    }
  }
  const nothing = submission.nothing_staged;
  if (!nothing || typeof nothing !== "object") {
    errors.push(finding("DQ10_NOTHING_STAGED_ABSENT", "DQ-10 states what it did not stage: an absence creates no record"));
  } else {
    if (Array.isArray(nothing.staged_files) && nothing.staged_files.length > 0) {
      errors.push(finding("DQ10_ABSENCE_STAGED", `the pass staged ${nothing.staged_files.length} file(s); an absence creates no record and nothing is staged`));
    }
    if (nothing.dataset_v9_byte_unchanged !== true) {
      errors.push(finding("DQ10_DATASET_V9_CHANGED", "DQ-10 did not read dataset v9 back byte-unchanged, and v9 is not edited"));
    }
  }
  return { errors, warnings, counts: { rows: rows.length, with_value: tally.value, absences: tally.absence, staged: 0 } };
}

/** DQ-11: a per-session row for all 49 unknown sessions under CAL-RULE-2; the rest stay unknown. */
function checkCalendarUnknown(submission, task) {
  const errors = [];
  const warnings = [];
  const rows = rowsOf(submission);
  if (!rows) {
    return { errors: [finding("DQ11_ROWS_MISSING", "DQ-11 carries a per-session row for each of the 49 unknown sessions")], warnings };
  }
  const seen = new Set();
  const cleared = [];
  const clauses = {};
  for (const row of rows) {
    const date = row && (row.session_date || row.date);
    const label = `session ${date}`;
    if (!DATE.test(String(date))) {
      errors.push(finding("DQ11_DATE_INVALID", `a DQ-11 row has date ${JSON.stringify(date)}`));
      continue;
    }
    if (seen.has(date)) errors.push(finding("DQ11_DUPLICATE_SESSION", `${label}: more than one row for the session`));
    seen.add(date);
    if (row.state !== "unknown") {
      errors.push(finding("DQ11_CLAIMED_NOT_UNKNOWN", `${label}: state is ${JSON.stringify(row.state)}; a session that fails any CAL-RULE-2 clause stays unknown`));
    }
    if (row.all_families_verified === true) cleared.push(date);
    const blocked = Array.isArray(row.blocked_families) ? row.blocked_families : [];
    if (row.state === "unknown" && blocked.length === 0) {
      errors.push(finding("DQ11_UNKNOWN_WITHOUT_BLOCKED_FAMILY", `${label}: recorded unknown with no blocked family; the family and the clause that fails are named`));
    }
    for (const entry of blocked) {
      const family = (entry && (entry.family || entry.source)) || "(unnamed family)";
      const codes = Array.isArray(entry && entry.codes) ? entry.codes : [];
      const clause = (entry && entry.code) || codes.map((code) => (code && (code.code || code.clause)) || "").join("+") || "(unnamed clause)";
      const key = `${family}:${clause}`;
      clauses[key] = (clauses[key] || 0) + 1;
    }
    const families = row.families;
    const familyCount = Array.isArray(families) ? families.length : families && typeof families === "object" ? Object.keys(families).length : 0;
    if (familyCount !== 4) {
      warnings.push(finding("DQ11_FAMILIES_NOT_FOUR", `${label}: the four family captures are carried per session; families has ${familyCount} entries`));
    }
    if (!text(row.reason) && !text(row.validator_code)) {
      warnings.push(finding("DQ11_REASON_ABSENT", `${label}: neither a reason nor a validator_code is recorded`));
    }
  }
  const counts = submission.counts || {};
  if (Number(counts.rows_filed) !== rows.length) {
    errors.push(finding("DQ11_COUNTS_INCONSISTENT", `the response declares rows_filed = ${JSON.stringify(counts.rows_filed)} but filed ${rows.length}`));
  }
  if (Number(counts.unknown_sessions_rerun) !== rows.length) {
    errors.push(finding("DQ11_COUNTS_INCONSISTENT", `the response declares unknown_sessions_rerun = ${JSON.stringify(counts.unknown_sessions_rerun)} but filed ${rows.length} rows`));
  }
  if (Number(counts.sealed_records) !== 472 || Number(counts.verified_sessions_rerun) !== 472 || Number(counts.sessions_without_record) !== 49) {
    errors.push(
      finding(
        "DQ11_CALENDAR_MOVED",
        `the response reports sealed ${JSON.stringify(counts.sealed_records)}, verified ${JSON.stringify(counts.verified_sessions_rerun)} and without record ${JSON.stringify(counts.sessions_without_record)}; the calendar stands at 472 sealed records and 49 unknown sessions`
      )
    );
  }
  const staged = submission.staged;
  if (staged && typeof staged === "object" && Number(staged.records) > 0 && cleared.length === 0) {
    errors.push(finding("DQ11_STAGED_WITHOUT_A_CLEARED_SESSION", "the pass staged records while no session cleared every clause"));
  }
  return { errors, warnings, counts: { rows: rows.length, cleared_every_clause: cleared.length, blocked_family_clauses: clauses } };
}

/** DQ-12: the F10 official-close route ledger, with nothing stored and qqq left quarantined. */
function checkEquityRoute(submission, task) {
  const errors = [];
  const warnings = [];
  const rows = rowsOf(submission);
  if (!rows) {
    return { errors: [finding("DQ12_ROWS_MISSING", "DQ-12 carries the per-session ledger and the route findings")], warnings };
  }
  const tally = {};
  let wrote = 0;
  for (const row of rows) {
    const date = row && (row.session_date || row.date);
    if (!DATE.test(String(date))) {
      errors.push(finding("DQ12_DATE_INVALID", `a DQ-12 row has date ${JSON.stringify(date)}`));
      continue;
    }
    const key = `${row.state}|${row.reason_code}`;
    tally[key] = (tally[key] || 0) + 1;
    if (row.qqq_value_written_by_this_pass === true) wrote += 1;
    if (row.state !== "NOT_COLLECTED" || row.reason_code !== "PERMISSION_UNVERIFIED") {
      errors.push(
        finding("DQ12_ROW_NOT_QUARANTINED", `${date}: state ${JSON.stringify(row.state)} / ${JSON.stringify(row.reason_code)}; input:qqq stays quarantined at PERMISSION_UNVERIFIED`)
      );
    }
  }
  if (rows.length !== task.rows) {
    errors.push(finding("DQ12_ROW_COUNT", `DQ-12 filed ${rows.length} ledger row(s) against the 521-session window`));
  }
  if (wrote > 0) errors.push(finding("DQ12_VALUE_WRITTEN", `${wrote} row(s) record a qqq value written by the pass; DQ-12 stores nothing`));

  const counts = submission.counts || {};
  if (Number(counts.rows_filed) !== rows.length) {
    errors.push(finding("DQ12_COUNTS_INCONSISTENT", `the response declares rows_filed = ${JSON.stringify(counts.rows_filed)} but filed ${rows.length}`));
  }
  for (const field of ["values_written", "sessions_collected"]) {
    if (Number(counts[field]) !== 0) errors.push(finding("DQ12_COUNTS_INCONSISTENT", `the response declares ${field} = ${JSON.stringify(counts[field])}; DQ-12 collects nothing`));
  }
  if (counts.collection_permitted !== false) {
    errors.push(finding("DQ12_COLLECTION_PERMITTED", `collection_permitted is ${JSON.stringify(counts.collection_permitted)}; the register has it false and the leg quarantined`));
  }
  if (!(Number(counts.routes_on_record_read) >= 1)) {
    errors.push(finding("DQ12_ROUTES_NOT_READ", "the response names no route read: the route ledger names each route tested"));
  }
  const nothing = submission.nothing_stored;
  if (!nothing || typeof nothing !== "object") {
    errors.push(finding("DQ12_NOTHING_STORED_ABSENT", "DQ-12 states explicitly that no value was stored"));
  } else {
    if (Number(nothing.values_written_under_input_qqq) !== 0 || Number(nothing.sessions_collected) !== 0) {
      errors.push(finding("DQ12_VALUE_STORED", "nothing_stored reports a written value or a collected session"));
    }
    if (text(nothing.dataset_v9_qqq_bytes_before) && text(nothing.dataset_v9_qqq_bytes_after) && nothing.dataset_v9_qqq_bytes_before !== nothing.dataset_v9_qqq_bytes_after) {
      errors.push(finding("DQ12_SEALED_BYTES_MOVED", "the sealed qqq bundle bytes differ before and after the pass"));
    }
    if (text(nothing.h1_v1_bytes_before) && text(nothing.h1_v1_bytes_after) && nothing.h1_v1_bytes_before !== nothing.h1_v1_bytes_after) {
      errors.push(finding("DQ12_SEALED_BYTES_MOVED", "the h1-evidence-v1 bytes differ before and after the pass"));
    }
  }
  return { errors, warnings, counts: { rows: rows.length, by_state: tally, values_written: wrote } };
}

/** DQ-13: the F7 and F25 consensus and first-print audit, with the factors absent rather than zero. */
function checkConsensusAudit(submission, task) {
  const errors = [];
  const warnings = [];
  const rows = rowsOf(submission);
  if (!rows) {
    return { errors: [finding("DQ13_ROWS_MISSING", "DQ-13 carries a per-source audit row with the capture path and digest")], warnings };
  }
  let withAsOf = 0;
  let withFirstPrint = 0;
  for (const row of rows) {
    const label = (row && row.source_id) || `audit row ${row && row.audit_row}`;
    if (!text(row && row.source_id)) errors.push(finding("DQ13_SOURCE_ID_MISSING", `${label}: the audit row names no source_id`));
    if (!text(row && row.capture_path)) errors.push(finding("DQ13_CAPTURE_PATH_MISSING", `${label}: the capture path is named`));
    if (!hasHash(row && row.anchor_sha256) && !hasHash(row && row.set_sha256)) {
      errors.push(finding("DQ13_DIGEST_MISSING", `${label}: neither an anchor digest nor a set digest is recorded`));
    }
    if (row && row.carries_a_consensus_as_of_instant === true) withAsOf += 1;
    // A separable first print is evidence the BLS release archive does hold; what no capture may claim is a
    // pre-release consensus for F7 or F25, because the audit found none and both factors stay absent.
    if (row && row.carries_a_separable_first_print === true) withFirstPrint += 1;
    if (row && (row.supplies_a_pre_release_consensus_for_F7_or_F25 === true || row.supplies_a_pre_release_consensus_for_F7_or_F25 === "true")) {
      errors.push(finding("DQ13_CONSENSUS_SUPPLIED", `${label}: the row claims to supply a pre-release consensus for F7 or F25; the audit found none`));
    }
    if (row && !Array.isArray(row.verdict) && !text(row.verdict)) {
      warnings.push(finding("DQ13_VERDICT_ABSENT", `${label}: the row states what the capture does or does not carry`));
    }
  }
  if (withAsOf > 0) {
    errors.push(finding("DQ13_CONSENSUS_AS_OF_CLAIMED", `${withAsOf} audit row(s) claim a consensus as-of instant; the audit found none and F7 and F25 stay absent`));
  }
  const counts = submission.counts || {};
  if (Number(counts.sources_audited) !== rows.length) {
    errors.push(finding("DQ13_COUNTS_INCONSISTENT", `the response declares sources_audited = ${JSON.stringify(counts.sources_audited)} but filed ${rows.length} rows`));
  }
  const findings = Array.isArray(submission.findings) ? submission.findings : [];
  if (findings.length === 0) errors.push(finding("DQ13_FINDINGS_MISSING", "DQ-13 files a finding per audited source group"));
  if (counts.findings != null && Number(counts.findings) !== findings.length) {
    errors.push(finding("DQ13_COUNTS_INCONSISTENT", `the response declares findings = ${JSON.stringify(counts.findings)} but filed ${findings.length}`));
  }
  for (const field of ["values_written", "observations_collected", "observations_staged"]) {
    if (Number(counts[field]) !== 0) errors.push(finding("DQ13_COUNTS_INCONSISTENT", `the response declares ${field} = ${JSON.stringify(counts[field])}; DQ-13 collects and stores nothing`));
  }
  if (Number(counts.routes_reaching_source_accepted) !== 0) {
    errors.push(finding("DQ13_ROUTE_PROMOTED", `routes_reaching_source_accepted is ${JSON.stringify(counts.routes_reaching_source_accepted)}; an audit promotes no route`));
  }
  return { errors, warnings, counts: { rows: rows.length, findings: findings.length, with_consensus_as_of: withAsOf, with_first_print: withFirstPrint } };
}

/** DQ-14: the rights clauses quoted from the publishers' own terms, and the ICE request as a draft. */
function checkRightsQuotations(submission, task) {
  const errors = [];
  const warnings = [];
  const rows = rowsOf(submission);
  if (!rows) {
    return { errors: [finding("DQ14_ROWS_MISSING", "DQ-14 carries its quotations: source URL, fetch instant, digest and the document each came from")], warnings };
  }
  const seen = new Set();
  const documents = new Set();
  for (const row of rows) {
    const label = (row && row.id) || `quotation ${row && row.document_id}`;
    if (!text(row && row.id)) errors.push(finding("DQ14_QUOTATION_ID_MISSING", "a quotation carries no id"));
    else if (seen.has(row.id)) errors.push(finding("DQ14_DUPLICATE_QUOTATION_ID", `${label}: the id appears more than once`));
    else seen.add(row.id);
    if (!text(row && row.document_id)) errors.push(finding("DQ14_DOCUMENT_MISSING", `${label}: the quotation names no document it came from`));
    else documents.add(row.document_id);
    if (!text(row && row.quote)) errors.push(finding("DQ14_QUOTE_MISSING", `${label}: no quoted text is recorded`));
    if (!text(row && row.source_url) || !/^https?:\/\//i.test(row.source_url)) errors.push(finding("DQ14_SOURCE_URL_MISSING", `${label}: the source URL is recorded`));
    if (!isInstant(row && row.fetch_instant_utc)) errors.push(finding("DQ14_FETCH_INSTANT_MISSING", `${label}: the fetch instant is recorded as an ISO UTC instant`));
    if (!hasHash(row && row.capture_sha256)) errors.push(finding("DQ14_CAPTURE_DIGEST_MISSING", `${label}: the capture digest is a 64-hex sha256`));
  }
  const records = Array.isArray(submission.rights_records) ? submission.rights_records : [];
  const covered = new Set();
  for (const record of records) {
    for (const factor of (record && (record.factors || (record.factor ? [record.factor] : []))) || []) covered.add(factor);
    if (record && !text(record.register_effect)) {
      warnings.push(finding("DQ14_REGISTER_EFFECT_ABSENT", `${(record && record.record_id) || "(rights record)"}: the record states its register effect`));
    }
  }
  for (const factor of ["F1", "F6", "F22"]) {
    if (!covered.has(factor)) errors.push(finding("DQ14_LANE_NOT_COVERED", `no rights record covers ${factor}; DQ-14 reads the terms for F1, F6 and F22`));
  }
  const counts = submission.counts || {};
  if (counts.quotations != null && Number(counts.quotations) !== rows.length) {
    errors.push(finding("DQ14_COUNTS_INCONSISTENT", `the response declares quotations = ${JSON.stringify(counts.quotations)} but filed ${rows.length}`));
  }
  if (counts.documents_read != null && Number(counts.documents_read) !== documents.size) {
    errors.push(finding("DQ14_COUNTS_INCONSISTENT", `the response declares documents_read = ${JSON.stringify(counts.documents_read)} but the rows quote ${documents.size}`));
  }
  if (Number(counts.rights_records) !== records.length) {
    errors.push(finding("DQ14_COUNTS_INCONSISTENT", `the response declares rights_records = ${JSON.stringify(counts.rights_records)} but filed ${records.length}`));
  }
  for (const field of ["enquiries_sent", "observations_stored", "values_written", "purchases", "accounts_or_trials_opened", "spend"]) {
    if (counts[field] != null && Number(counts[field]) !== 0) {
      errors.push(finding("DQ14_COUNTS_INCONSISTENT", `the response declares ${field} = ${JSON.stringify(counts[field])}; DQ-14 sends nothing, stores nothing and buys nothing`));
    }
  }
  if (counts.routes_reaching_source_accepted != null && Number(counts.routes_reaching_source_accepted) !== 0) {
    errors.push(finding("DQ14_ROUTE_PROMOTED", `routes_reaching_source_accepted is ${JSON.stringify(counts.routes_reaching_source_accepted)}; no route reaches source_accepted on rights`));
  }
  const draft = submission.ice_permission_request;
  if (!draft || typeof draft !== "object") {
    errors.push(finding("DQ14_ICE_DRAFT_MISSING", "DQ-14 drafts the ICE permission request for the owner to send"));
  } else {
    if (draft.sent === true || draft.submitted_through_a_contact_form === true) {
      errors.push(finding("DQ14_ENQUIRY_SENT", "the ICE request was sent or submitted; DQ-14 drafts it for the owner and sends nothing"));
    }
    if (!/^DRAFT/.test(String(draft.status || ""))) {
      warnings.push(finding("DQ14_DRAFT_STATUS", `the ICE request status is ${JSON.stringify(draft.status)}; the request is a draft`));
    }
  }
  return { errors, warnings, counts: { quotations: rows.length, documents_quoted: documents.size, rights_records: records.length } };
}

const CHECKS = Object.freeze({
  "DQ-09": checkTail,
  "DQ-10": checkGold,
  "DQ-11": checkCalendarUnknown,
  "DQ-12": checkEquityRoute,
  "DQ-13": checkConsensusAudit,
  "DQ-14": checkRightsQuotations,
});

/**
 * Judge one filed phase 10 response. `pins` carries the digests of the committed records and the published
 * assignment row; the CLI (or a test) hashes them and passes them in.
 */
function validatePhase10Submission(submission, options) {
  const given = options || {};
  const pins = {
    worker_id: given.pins && given.pins.worker_id,
    assignment_id: (given.pins && given.pins.assignment_id) || ASSIGNMENT_ID,
    requirements_sha256: given.pins && given.pins.requirements_sha256,
    authorisation_sha256: given.pins && given.pins.authorisation_sha256,
    table_sha256: given.pins && given.pins.table_sha256,
    dispatch_sha256: given.pins && given.pins.dispatch_sha256,
  };
  const envelope = checkEnvelope(submission || {}, pins);
  const task = PHASE10_TASKS[submission && submission.task_id] || null;

  let body = { errors: [], warnings: [], counts: {} };
  if (!task) {
    body.errors.push(
      finding("P10_TASK_NOT_ISSUED", `task_id ${JSON.stringify(submission && submission.task_id)} is not one of the phase 10 tasks ${Object.keys(PHASE10_TASKS).join(", ")}`)
    );
  } else {
    body = CHECKS[task.task_id](submission, task);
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
    lane: task ? task.lane : null,
    factors: task ? task.factors : [],
    collects_values: task ? task.collects_values : null,
    pinned: {
      requirements_sha256: pins.requirements_sha256,
      authorisation_sha256: pins.authorisation_sha256,
      table_sha256: pins.table_sha256,
      dispatch_sha256: pins.dispatch_sha256,
    },
    errors,
    warnings,
    counts: body.counts || {},
    rows_reference: (submission && submission.rows_reference) || null,
    what_this_does_not_establish: [
      "an accepted response is admitted to coordinator review: it approves no rule, signs no PA-1, seals no dataset version and promotes no route or model mapping",
      "the check reads the filed response and the rows it references only: it does not confirm that the receipts it cites exist and it writes nothing to the register, the mailbox or any dataset",
      "a staged tail is staged and not sealed: dataset version 9 and version 8 are not edited by a phase 10 response or by this check",
      "a missing value is not zero: an absence filed under DQ-10 stays absent, and F7 and F25 stay absent rather than zero under DQ-13",
    ],
  };
}

module.exports = {
  SCHEMA,
  ASSIGNMENT_ID,
  PHASE10_TASKS,
  BOUNDARY_CLAIMS,
  checkEnvelope,
  checkTail,
  checkGold,
  checkCalendarUnknown,
  checkEquityRoute,
  checkConsensusAudit,
  checkRightsQuotations,
  withReferencedRows,
  validatePhase10Submission,
};
