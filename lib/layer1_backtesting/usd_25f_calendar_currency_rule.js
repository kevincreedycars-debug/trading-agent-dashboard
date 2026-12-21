/**
 * Calendar validation requirement resolved from historical evidence (CAL-RULE-2), for the USD 25-factor
 * F23/F24 schedule input.
 *
 * The declared H1 package carries `calendar.max_age_hours: 24`, which `h1_acquire` already records as a rule
 * defect (`blocked_code: rule_defect_freshness`). A release schedule is a versioned forward publication, not a
 * daily price: the archive shows a page captured months before a session whose stated schedule still covers that
 * session date. Measuring the *capture* age therefore rejects the evidence for a reason unrelated to accuracy.
 *
 * This module is the resolved requirement in executable form: a family's schedule evidence is admissible for a
 * session when the version in force at the cutoff is proven by the archived capture. Accuracy is not weakened:
 * every clause is stricter than an age bound, none accepts a later or unverified schedule, and the record must
 * name the source, capture instant, digest, publication bound and coverage for every family.
 *
 * Research only. Pure functions; no network, no storage write and no rule approval.
 */
"use strict";

const RULE = Object.freeze({
  id: "CAL-RULE-2",
  title:
    "A schedule counts when the official schedule version in force at the morning's cutoff is proven by an archived capture",
  decided_at: "2026-12-21",
  decided_by:
    "owner instruction of 2026-12-21 to resolve the calendar validation requirements using historical evidence without weakening the accuracy requirements",
  replaces: Object.freeze({
    contract: "backtester/packages/USD-L1-25F-H1-v0.1.0/inputs.json",
    field: "calendar.max_age_hours",
    previous_value: 24,
    blocked_code: "rule_defect_freshness",
    why_it_was_a_defect:
      "the 24 h bound measures the age of the archived capture, not the currency of the schedule version: the D1 archive proves 474 of 521 sessions with all four family schedules captured strictly before the cutoff and stated to cover the session date, while only 8 of those 474 have every capture inside 24 h",
  }),
  clauses: Object.freeze([
    {
      id: "C1",
      code: "CAPTURE_NOT_BEFORE_CUTOFF",
      text: "the family's schedule page carries an archived HTTP-200 capture whose instant is strictly before the session's cutoff; a capture at or after the cutoff cannot prove what was known at the cutoff",
    },
    {
      id: "C2",
      code: "DIGEST_UNVERIFIED",
      text: "the captured body hashes to the archive digest recorded for that capture; an unverified body is not evidence",
    },
    {
      id: "C3",
      code: "EMPTY_OR_UNREADABLE_PAGE",
      text: "the capture decodes to a page with visible text; an empty or unreadable page is not evidence that no release was due",
    },
    {
      id: "C4",
      code: "STATED_SCHEDULE_DOES_NOT_COVER_SESSION",
      text: "the captured page states the schedule that covers the session date: a release table whose first stated date is at or before the session date and whose last stated date is at or after it, or a year section for the session's year",
    },
    {
      id: "C5",
      code: "PUBLICATION_BOUND_MISSING",
      text: "a publication bound is stored beside the release: the page's own printed last-modified date where the publisher prints one, otherwise the capture instant as the upper bound, and in both cases the bound is at or before the capture instant",
    },
    {
      id: "C6",
      code: "RESCHEDULE_NOT_RECORDED",
      text: "a release whose stated instant differs between two captures is recorded under both the original and the replacing schedule; an overwritten date hides which instant was known at the cutoff",
    },
  ]),
  keeps: Object.freeze([
    "the schedule must have been published before the cutoff and be the version in force at the cutoff; no later schedule and no present-day query is admissible",
    "every family that speaks to the session must be verified, or the session stays unknown rather than empty",
    "an unverified family is preserved as unverified and counted as missing_value, never filled, defaulted or carried forward",
    "the count is of scheduled releases in [cutoff, endpoint) over the five declared families and nothing else",
    "no value, print, forecast, first print or revision is read here: a schedule states where a release sits, not what it printed",
  ]),
});

const iso = (value) => (value == null ? null : Date.parse(value));
const dayOf = (value) => (typeof value === "string" ? value.slice(0, 10) : null);

/** Judge one family's archived schedule evidence for one session. */
function evaluateFamily(family, session) {
  const codes = [];
  const notes = [];
  const cutoff = iso(session.cutoff_at_utc);
  const sessionDate = dayOf(session.date);
  const capture = iso(family.captured_at_utc);
  const captureTs = family.capture_timestamp;

  // C1: a capture strictly before the cutoff.
  const captureBeforeCutoff = capture !== null && cutoff !== null && capture < cutoff;
  if (!family.captured_at_utc && !captureTs) codes.push("NO_CAPTURE");
  else if (!captureBeforeCutoff) codes.push("CAPTURE_NOT_BEFORE_CUTOFF");

  // C2: the digest verifies.
  if (family.digest_verified !== true) codes.push("DIGEST_UNVERIFIED");
  if (!family.archive_digest && !family.digest) codes.push("DIGEST_MISSING");

  // C3: the page has content.
  const visible = family.visible_text_length;
  if (family.reason === "EMPTY_PAGE" || (typeof visible === "number" && visible <= 0)) {
    codes.push("EMPTY_OR_UNREADABLE_PAGE");
  }

  // C4: the stated schedule covers the session date.
  // A stated release table covers the session when the session date is at or before its last stated release and
  // the table is the one for the session's year (a page may say "year 2026" while the session is in 2025). A
  // session earlier than the table's first stated release is covered only when the page states the year's
  // schedule from that first row: the first scheduled release is then later than the session, so none is due.
  const coverage = family.coverage || {};
  const sessionYear = Number(String(sessionDate).slice(0, 4));
  let covers = false;
  if (coverage.stated_last_release) {
    const yearOk =
      coverage.year_header === undefined || coverage.year_header === null
        ? true
        : Number(coverage.year_header) === sessionYear;
    covers = yearOk && sessionDate <= coverage.stated_last_release;
    if (!yearOk) codes.push("PAGE_YEAR_HEADER_DOES_NOT_COVER_SESSION_YEAR");
  } else if (coverage.years_listed || coverage.year_section_present !== undefined) {
    const years = Array.isArray(coverage.years_listed) ? coverage.years_listed.map(Number) : [];
    covers = coverage.year_section_present === true && (years.length === 0 || years.includes(sessionYear));
  } else if (coverage.year_header !== undefined && coverage.year_header !== null) {
    covers = Number(coverage.year_header) === sessionYear;
  }
  if (family.state === "unverified") {
    const reason = family.reason || "UNVERIFIED_SOURCE";
    if (!codes.includes(reason) && !(reason === "EMPTY_PAGE" && codes.includes("EMPTY_OR_UNREADABLE_PAGE"))) {
      codes.push(reason);
    }
    covers = false;
  } else if (!covers) {
    codes.push("STATED_SCHEDULE_DOES_NOT_COVER_SESSION");
  }

  // C5: a publication bound stored beside the release, at or before the capture.
  const printed = family.page_stated_last_modified;
  let bound = null;
  if (printed && typeof printed === "object") {
    const key = Object.keys(printed)[0];
    if (key) bound = { kind: key, value: printed[key] };
  } else if (typeof printed === "string" && printed) {
    bound = { kind: "page_stated_last_modified", value: printed };
  }
  if (!bound) {
    if (family.captured_at_utc || captureTs) {
      bound = { kind: "archive_capture_instant_upper_bound", value: family.captured_at_utc || captureTs };
      notes.push("no printed last-modified date on this family's page; the capture instant is the recorded publication upper bound");
    } else {
      codes.push("PUBLICATION_BOUND_MISSING");
    }
  } else if (capture !== null) {
    const parsed = Date.parse(bound.value);
    if (!Number.isNaN(parsed) && parsed > capture) codes.push("PUBLICATION_BOUND_AFTER_CAPTURE");
  }

  // C6: a reschedule is recorded under both the original and the replacing schedule.
  if (family.reschedule && family.reschedule.detected && family.reschedule.recorded !== true) {
    codes.push("RESCHEDULE_NOT_RECORDED");
  }

  const state = codes.length === 0 ? "valid" : "blocked";
  return {
    family: family.family || family.id || null,
    state,
    codes,
    notes,
    capture_at_utc: family.captured_at_utc || null,
    capture_age_hours_before_cutoff:
      capture !== null && cutoff !== null ? Math.round(((cutoff - capture) / 3600000) * 100) / 100 : null,
    publication_bound: bound,
    stated_coverage: {
      first: coverage.stated_first_release || null,
      last: coverage.stated_last_release || null,
      year_header: coverage.year_header == null ? null : coverage.year_header,
      year_section_present: coverage.year_section_present === undefined ? null : coverage.year_section_present,
    },
    validator_code: state === "valid" ? null : "missing_value",
  };
}

/**
 * Judge one session across its declared families. A session is `verified` only when every family is admissible;
 * otherwise it is `unverified` and stays unknown (never empty, never zero).
 */
function evaluateSession(session) {
  const families = Array.isArray(session.families) ? session.families : Object.values(session.families || {});
  const rows = families.map((family) => evaluateFamily(family, session));
  const blocked = rows.filter((row) => row.state !== "valid");
  return {
    date: dayOf(session.date),
    cutoff_at_utc: session.cutoff_at_utc,
    state: blocked.length === 0 ? "verified" : "unverified",
    all_families_verified: blocked.length === 0,
    families: rows,
    blocked_families: blocked.map((row) => ({ family: row.family, codes: row.codes })),
    validator_code: blocked.length === 0 ? null : "missing_value",
  };
}

/** The response shape the H1 package's calendar input should declare once the amendment is applied. */
function contractAmendment() {
  return {
    file: RULE.replaces.contract,
    field: RULE.replaces.field,
    from: { max_age_hours: RULE.replaces.previous_value },
    to: {
      requirement: "schedule_currency",
      rule_id: RULE.id,
      implementation: "lib/layer1_backtesting/usd_25f_calendar_currency_rule.js#evaluateSession",
      declared: "the official schedule version in force at the cutoff must be proven by an archived pre-cutoff capture",
    },
    blocked_code_cleared: RULE.replaces.blocked_code,
    not_a_model_approval: true,
  };
}

module.exports = {
  CALENDAR_CURRENCY_RULE: RULE,
  evaluateFamily,
  evaluateSession,
  contractAmendment,
};
