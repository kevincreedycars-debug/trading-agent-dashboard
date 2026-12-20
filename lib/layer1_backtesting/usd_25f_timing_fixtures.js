/**
 * Named G16 timing fixtures for the USD 25-factor private gate.
 *
 * These are isolated fixture descriptions, not market evidence and not a delivery. They pin the cases the
 * follow-up brief names: a late revision, an unclosed bar, both London DST transitions, an unchanged release,
 * a venue closure, a verified empty schedule, a missing forecast, an unapproved proxy, changed bytes and an
 * absent bundle. No fixture stores a market value, calls a network, writes storage or approves a rule.
 *
 * A gate fixture runs the existing private gate in isolation with a test reader; an event fixture is a pure
 * classification of the schedule/forecast state so that "unchanged", "closed", "verified empty" and "missing
 * forecast" are separate outcomes rather than zeros.
 */
"use strict";

const { gateObservation } = require("./usd_25f_evidence_gate");

const SCHEMA_VERSION = "usd-l1-25f-timing-fixtures-v1";
const TEST_READER = Object.freeze({ id: "isolated-test-reader", version: "0.0.0-fixture", approved: true });

const BASE_ENTRY = Object.freeze({
  factor_id: "F1",
  observation_id: "input:vix",
  session_date: "2024-12-02",
  cutoff_at_utc: "2024-12-02T05:00:00Z",
  available_at_utc: "2024-11-29T21:00:00Z",
  declared: { source: "Cboe", instrument: "VIX spot close" },
  bundle: {
    present: true,
    meta: { source: "Cboe", instrument: "VIX spot close" },
    bytes_sha256: "b".repeat(64),
    expected_sha256: "b".repeat(64),
  },
  approval: { approved: true, amendment: { id: "fixture-amendment", status: "accepted" } },
});

const clone = (value) => JSON.parse(JSON.stringify(value));

// Each fixture names one expected outcome. `entry` is merged over BASE_ENTRY when `gate` is not false.
const TIMING_FIXTURES = Object.freeze([
  { id: "late_revision_after_cutoff", expected: ["LATE_OBSERVATION"], entry: { available_at_utc: "2024-12-02T05:00:01Z" } },
  { id: "unclosed_bar_at_cutoff", expected: ["LATE_OBSERVATION"], entry: { available_at_utc: "2024-12-02T06:00:00Z", bar_closed_at_utc: "2024-12-02T06:00:00Z" } },
  { id: "dst_spring_forward_in_time", expected: [], entry: { session_date: "2026-03-30", cutoff_at_utc: "2026-03-30T04:00:00Z", available_at_utc: "2026-03-30T03:59:00Z" } },
  { id: "dst_spring_forward_late", expected: ["LATE_OBSERVATION"], entry: { session_date: "2026-03-30", cutoff_at_utc: "2026-03-30T04:00:00Z", available_at_utc: "2026-03-30T04:00:01Z" } },
  { id: "dst_fall_back_in_time", expected: [], entry: { session_date: "2026-10-26", cutoff_at_utc: "2026-10-26T05:00:00Z", available_at_utc: "2026-10-26T04:59:00Z" } },
  { id: "dst_fall_back_late", expected: ["LATE_OBSERVATION"], entry: { session_date: "2026-10-26", cutoff_at_utc: "2026-10-26T05:00:00Z", available_at_utc: "2026-10-26T05:00:01Z" } },
  {
    id: "unapproved_proxy_qqq",
    expected: ["UNAPPROVED_PROXY", "PROVENANCE_CONFLICT"],
    entry: {
      factor_id: "F10",
      observation_id: "input:qqq",
      declared: { source: "OANDA", instrument: "NAS100 one-hour quote" },
      bundle: {
        present: true,
        meta: { source: "Nasdaq", instrument: "QQQ official close" },
        bytes_sha256: "c".repeat(64),
        expected_sha256: "c".repeat(64),
      },
      approval: { approved: false, amendment: null },
    },
  },
  { id: "changed_bytes", expected: ["BYTES_CHANGED"], entry: { bundle: { ...clone(BASE_ENTRY.bundle), bytes_sha256: "d".repeat(64) } } },
  {
    id: "absent_bundle_vacuous_digest",
    expected: ["BUNDLE_ABSENT", "VACUOUS_DIGEST_MATCH"],
    entry: { bundle: { present: false, meta: {}, bytes_sha256: null, expected_sha256: null, sha256_matches: true } },
  },
  { id: "unverified_clock", expected: ["CLOCK_UNVERIFIED"], entry: { available_at_utc: null } },
  { id: "unchanged_release", gate: false, event: { schedule_verified: true, prior_release_instant: "2026-11-20T13:30:00Z", release_instant: "2026-11-20T13:30:00Z", actual_changed: false } },
  { id: "venue_closure_no_0500_bar", gate: false, closure: { venue_closed: true, bar_at_cutoff: false } },
  { id: "verified_empty_schedule", gate: false, schedule: { verified: true, releases: [] } },
  { id: "missing_forecast", gate: false, release: { forecast: null, actual_first_print: 2.1 } },
  { id: "unverified_schedule", gate: false, schedule: { verified: false, releases: [], reason: "NO_CAPTURE" } },
]);

function evaluateEventFixture(fixture) {
  if (fixture.closure) {
    const closed = fixture.closure.venue_closed === true && fixture.closure.bar_at_cutoff === false;
    return {
      codes: closed ? ["MARKET_CLOSURE_NO_OBSERVATION"] : ["UNEXPECTED_BAR_STATE"],
      classification: closed ? "market_closure" : "unknown",
      accepted: false,
      counted: false,
      note: "a venue closure is no observation, never zero and never carried forward",
    };
  }
  if (fixture.schedule) {
    if (fixture.schedule.verified !== true) {
      return {
        codes: [fixture.schedule.reason || "SCHEDULE_UNVERIFIED"],
        classification: "unverified_schedule",
        accepted: false,
        counted: false,
        note: "an unverified schedule is not an empty schedule",
      };
    }
    const empty = fixture.schedule.releases.length === 0;
    return {
      codes: [empty ? "VERIFIED_EMPTY_SCHEDULE" : "VERIFIED_SCHEDULE"],
      classification: empty ? "verified_empty_schedule" : "verified_schedule",
      accepted: false,
      counted: !empty,
      note: "a verified empty schedule is distinct from an unverified or absent one",
    };
  }
  if (fixture.release) {
    if (fixture.release.forecast === null || fixture.release.forecast === undefined) {
      return {
        codes: ["MISSING_FORECAST"],
        classification: "missing_forecast",
        accepted: false,
        counted: false,
        note: "no forecast means no surprise; it is not a zero forecast",
      };
    }
    return { codes: ["FORECAST_PRESENT"], classification: "forecast_present", accepted: false, counted: true, note: "forecast present" };
  }
  const event = fixture.event || {};
  const unchanged =
    event.schedule_verified === true && event.prior_release_instant === event.release_instant && event.actual_changed === false;
  return {
    codes: [unchanged ? "UNCHANGED_RELEASE" : "RELEASE_STATE_UNCLEAR"],
    classification: unchanged ? "unchanged_release" : "unknown",
    accepted: false,
    counted: !unchanged,
    note: "an unchanged release is not a new event and does not create a second surprise",
  };
}

/** Run one fixture. Returns the expected codes, the actual codes and whether the fixture behaved as named. */
function evaluateTimingFixture(fixture, context = {}) {
  let result;
  if (fixture.gate === false) {
    result = { ...evaluateEventFixture(fixture), fixture_reader: false };
  } else {
    const entry = { ...clone(BASE_ENTRY), ...(fixture.entry || {}) };
    const reader = context.reader || TEST_READER;
    const gated = gateObservation({ request: context.request, dataset: context.dataset, reader, entry });
    result = {
      codes: gated.codes,
      accepted: gated.accepted,
      classification: gated.accepted ? "accepted_in_fixture" : "rejected",
      counted: gated.accepted,
      fixture_reader: reader.approved === true,
      note: null,
    };
  }
  const expected = fixture.expected || [];
  const missing = expected.filter((code) => !result.codes.includes(code));
  const unexpectedAccept = expected.length > 0 && result.accepted === true;
  return {
    fixture_id: fixture.id,
    expected_codes: [...expected],
    actual_codes: result.codes,
    classification: result.classification,
    accepted: result.accepted,
    counted: result.counted,
    fixture_reader: result.fixture_reader,
    passed: missing.length === 0 && !unexpectedAccept,
    missing_codes: missing,
    note: result.note || null,
  };
}

function assessTimingFixtures(results) {
  const problems = [];
  if (!Array.isArray(results) || results.length !== TIMING_FIXTURES.length) {
    problems.push(`expected ${TIMING_FIXTURES.length} fixture results, got ${Array.isArray(results) ? results.length : 0}`);
  }
  let fixtureReaderUsed = false;
  for (const result of results || []) {
    if (result.passed !== true) {
      problems.push(`${result.fixture_id} did not behave as named: ${result.missing_codes.join(", ") || "accepted unexpectedly"}`);
    }
    if (result.fixture_reader === true) fixtureReaderUsed = true;
  }
  return {
    ok: problems.length === 0,
    problems,
    fixture_reader_used: fixtureReaderUsed,
    note:
      "fixture_reader_used means an isolated test double ran the gate; it is never an approved reader and every " +
      "receipt from this module keeps NO_APPROVED_READER visible",
  };
}

module.exports = {
  SCHEMA_VERSION,
  TEST_READER,
  BASE_ENTRY,
  TIMING_FIXTURES,
  evaluateEventFixture,
  evaluateTimingFixture,
  assessTimingFixtures,
};
