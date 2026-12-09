"use strict";

/**
 * Session-target and as-of-cutoff interfaces for the USD session engine (research only, 2026-10-13;
 * session horizon corrected to 05:00 London to 05:00 London on 2026-10-14).
 *
 * This file is an interface contract, not the engine. It exists so that every later implementation of a
 * historical or prospective run resolves the two endpoints and the as-of rule in one place, and so a
 * leakage mistake is caught by construction rather than by review.
 *
 * Both ends of the session are wall-clock local times in Europe/London: the session runs from 05:00 London
 * on its own local date to 05:00 London on the next local date. Offsets are derived from declared
 * transition instants, never from a fixed hour count.
 *
 * America/New_York is no longer part of the session definition. Its transitions are kept in
 * ZONE_TRANSITIONS only because the macro as-of builder times the Fed's H.10 release in that zone.
 *
 * Europe/Zurich is declared here for the second-currency demonstration: a dataset may carry its own
 * `session_contract` (a local cutoff time and zone, an endpoint time and zone, and the weekday rule), and
 * `resolveSessionInContract` resolves it from the same declared transitions. The default contract below is
 * unchanged, so a dataset that declares nothing keeps resolving to 05:00 Europe/London exactly as before - the
 * second currency is a second declaration, never a second engine.
 *
 * Nothing here reads the network, the warehouse, the dispatcher or a production path.
 */

const SESSION_CONTRACT = Object.freeze({
  cutoff_local: "05:00",
  cutoff_zone: "Europe/London",
  endpoint_local: "05:00",
  endpoint_zone: "Europe/London",
  endpoint_day_offset: 1,
  nominal_hours: 24,
  session_start_weekdays: [1, 2, 3, 4, 5],
  session_start_rule: "a session starts on Monday to Friday only, so the Saturday and Sunday starts are never sessions; the Saturday start is the only one that can contain a London DST transition, which is why every eligible session is exactly 24 hours"
});

/**
 * Declared daylight-saving transitions from the official rules (last Sunday of March/October for the EU,
 * second Sunday of March / first Sunday of November for the US). Extend by year; a missing year throws
 * rather than guessing an offset.
 */
const ZONE_TRANSITIONS = Object.freeze({
  "Europe/London": {
    spring_forward_utc: { 2023: "2023-03-26T01:00:00Z", 2024: "2024-03-31T01:00:00Z", 2025: "2025-03-30T01:00:00Z", 2026: "2026-03-29T01:00:00Z", 2027: "2027-03-28T01:00:00Z" },
    fall_back_utc: { 2023: "2023-10-29T01:00:00Z", 2024: "2024-10-27T01:00:00Z", 2025: "2025-10-26T01:00:00Z", 2026: "2026-10-25T01:00:00Z", 2027: "2027-10-31T01:00:00Z" },
    standard_offset_minutes: 0,
    summer_offset_minutes: 60,
    standard_abbrev: "GMT",
    summer_abbrev: "BST"
  },
  "America/New_York": {
    spring_forward_utc: { 2023: "2023-03-12T07:00:00Z", 2024: "2024-03-10T07:00:00Z", 2025: "2025-03-09T07:00:00Z", 2026: "2026-03-08T07:00:00Z", 2027: "2027-03-14T07:00:00Z" },
    fall_back_utc: { 2023: "2023-11-05T06:00:00Z", 2024: "2024-11-03T06:00:00Z", 2025: "2025-11-02T06:00:00Z", 2026: "2026-11-01T06:00:00Z", 2027: "2027-11-07T06:00:00Z" },
    standard_offset_minutes: -300,
    summer_offset_minutes: -240,
    standard_abbrev: "EST",
    summer_abbrev: "EDT"
  },
  // The EU change is the same instant in Zurich as in London (01:00 UTC on the last Sunday of March and
  // October); what differs is the offset, CET +01:00 and CEST +02:00. A second currency's cutoff is therefore a
  // different UTC instant on the same declared transition dates, which is exactly what a dataset must be able to
  // declare rather than inherit from the USD contract.
  "Europe/Zurich": {
    spring_forward_utc: { 2023: "2023-03-26T01:00:00Z", 2024: "2024-03-31T01:00:00Z", 2025: "2025-03-30T01:00:00Z", 2026: "2026-03-29T01:00:00Z", 2027: "2027-03-28T01:00:00Z" },
    fall_back_utc: { 2023: "2023-10-29T01:00:00Z", 2024: "2024-10-27T01:00:00Z", 2025: "2025-10-26T01:00:00Z", 2026: "2026-10-25T01:00:00Z", 2027: "2027-10-31T01:00:00Z" },
    standard_offset_minutes: 60,
    summer_offset_minutes: 120,
    standard_abbrev: "CET",
    summer_abbrev: "CEST"
  }
});

class SessionContractError extends Error {
  constructor(message) {
    super(message);
    this.name = "SessionContractError";
  }
}

function offsetMinutesAt(instantUtcMs, zone) {
  const zoneRule = ZONE_TRANSITIONS[zone];
  if (!zoneRule) throw new SessionContractError(`unknown zone ${zone}`);
  const utcYear = new Date(instantUtcMs).getUTCFullYear();
  const spring = zoneRule.spring_forward_utc[utcYear];
  const fall = zoneRule.fall_back_utc[utcYear];
  if (!spring || !fall) {
    throw new SessionContractError(`no declared DST transition for ${zone} in ${utcYear}`);
  }
  const isSummer = instantUtcMs >= Date.parse(spring) && instantUtcMs < Date.parse(fall);
  return {
    offset_minutes: isSummer ? zoneRule.summer_offset_minutes : zoneRule.standard_offset_minutes,
    abbrev: isSummer ? zoneRule.summer_abbrev : zoneRule.standard_abbrev
  };
}

const HOUR_MS = 3600 * 1000;

/** The instant a wall-clock local time denotes in a declared zone, on a given UTC day. */
function instantForLocalTime(dayUtcMs, hours, minutes, zone) {
  const zoneRule = ZONE_TRANSITIONS[zone];
  if (!zoneRule) throw new SessionContractError(`unknown zone ${zone}`);
  const firstGuess = dayUtcMs + hours * HOUR_MS + minutes * 60 * 1000;
  const guessOffset = offsetMinutesAt(firstGuess, zone).offset_minutes;
  let candidate = firstGuess - guessOffset * 60 * 1000;
  const settledOffset = offsetMinutesAt(candidate, zone).offset_minutes;
  if (settledOffset !== guessOffset) {
    candidate = firstGuess - settledOffset * 60 * 1000;
  }
  return candidate;
}

/**
 * Whether the session starting on this local date is an eligible session.
 *
 * A London local date is the same calendar date as its UTC date: at 05:00 London the UTC clock reads 05:00Z on
 * GMT or 04:00Z on BST, so the date never rolls over and the weekday can be read straight off the UTC date.
 *
 * @param {number} dayUtcMs UTC midnight of the session's local date.
 * @returns {boolean} true for a Monday-to-Friday start, false for a Saturday or Sunday start.
 */
function isSessionStart(dayUtcMs) {
  const weekday = new Date(dayUtcMs).getUTCDay();
  return SESSION_CONTRACT.session_start_weekdays.includes(weekday);
}

/**
 * Resolve one session's cutoff and endpoint.
 *
 * Both instants are resolved from declared London transitions. The EU change happens at 01:00 UTC on the
 * last Sunday of March and October, which always falls inside the session that starts on the preceding
 * Saturday (05:00 Saturday to 05:00 Sunday), so that start measures 23 hours in spring and 25 in autumn.
 * A Saturday start is not an eligible session, and no Monday-to-Friday start ever contains a transition.
 *
 * @param {number} dayUtcMs UTC midnight of the session's local date.
 * @returns {object} instants, offset abbreviations, the nominal length, the measured length and whether
 *   the start is an eligible session.
 */
function resolveSession(dayUtcMs) {
  return resolveSessionInContract(dayUtcMs, SESSION_CONTRACT);
}

/**
 * Read a declared `HH:MM` wall-clock time.
 *
 * A malformed declaration throws rather than falling back to the default: a second currency whose cutoff was
 * silently replaced by 05:00 London would produce a session window nobody declared.
 */
function localTimeParts(text, field) {
  if (typeof text !== "string" || !/^\d{1,2}:\d{2}$/.test(text.trim())) {
    throw new SessionContractError(`${field} must be an HH:MM wall-clock time, received ${JSON.stringify(text)}`);
  }
  const parts = text.trim().split(":");
  const hours = Number(parts[0]);
  const minutes = Number(parts[1]);
  if (!(hours >= 0 && hours <= 23) || !(minutes >= 0 && minutes <= 59)) {
    throw new SessionContractError(`${field} is not a real time of day: ${text}`);
  }
  return { hours, minutes };
}

/** The weekday rule a contract declares, checked before it is used. */
function sessionStartWeekdays(contract) {
  const days = Array.isArray(contract.session_start_weekdays) ? contract.session_start_weekdays : null;
  if (!days || days.length === 0 || days.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) {
    throw new SessionContractError("session_start_weekdays must be a non-empty list of 0-6 day numbers");
  }
  return days;
}

/**
 * Resolve one session under a declared contract.
 *
 * The contract names a local cutoff and endpoint (time and zone) and the weekday rule; the instants are always
 * derived from the declared transitions in `ZONE_TRANSITIONS`, never from a fixed hour count. That is what makes a
 * daylight-saving boundary checkable: the wall-clock cutoff stays at its declared local time while its UTC instant
 * moves by the zone's own offset change, and a zone with no declared transition for the year throws instead of
 * guessing.
 *
 * The default contract is the committed 05:00 Europe/London one, so `resolveSession` keeps its exact output.
 *
 * @param {number} dayUtcMs UTC midnight of the session's local date.
 * @param {object} [contract] a declared session contract.
 * @returns {object} the same shape `resolveSession` has always returned.
 */
function resolveSessionInContract(dayUtcMs, contract = SESSION_CONTRACT) {
  if (!contract || typeof contract !== "object") {
    throw new SessionContractError("a session contract must be an object");
  }
  const cutoff = localTimeParts(contract.cutoff_local, "cutoff_local");
  const endpoint = localTimeParts(contract.endpoint_local, "endpoint_local");
  if (!contract.cutoff_zone) throw new SessionContractError("a session contract needs a cutoff_zone");
  if (!contract.endpoint_zone) throw new SessionContractError("a session contract needs an endpoint_zone");
  if (contract.endpoint_zone !== contract.cutoff_zone) {
    throw new SessionContractError(
      `the endpoint zone ${contract.endpoint_zone} is not the cutoff zone ${contract.cutoff_zone}; a session is one ` +
        "local day in one zone"
    );
  }
  const dayOffset = Number.isInteger(contract.endpoint_day_offset) ? contract.endpoint_day_offset : 1;
  const weekdays = sessionStartWeekdays(contract);
  const cutoffMs = instantForLocalTime(dayUtcMs, cutoff.hours, cutoff.minutes, contract.cutoff_zone);
  const endpointDayMs = dayUtcMs + dayOffset * 24 * HOUR_MS;
  const endpointMs = instantForLocalTime(endpointDayMs, endpoint.hours, endpoint.minutes, contract.endpoint_zone);
  return {
    cutoff_at_utc: new Date(cutoffMs).toISOString(),
    cutoff_offset_abbrev: offsetMinutesAt(cutoffMs, contract.cutoff_zone).abbrev,
    endpoint_at_utc: new Date(endpointMs).toISOString(),
    endpoint_offset_abbrev: offsetMinutesAt(endpointMs, contract.endpoint_zone).abbrev,
    nominal_hours: Number.isInteger(contract.nominal_hours) ? contract.nominal_hours : 24,
    window_hours: (endpointMs - cutoffMs) / HOUR_MS,
    session_starts_weekday: weekdays.includes(new Date(dayUtcMs).getUTCDay())
  };
}

/**
 * Reject a value that could not have been known at the cutoff.
 *
 * @param {object} observation `{ key, value, observed_at_utc, source }`
 * @param {number} cutoffMs the session's cutoff instant in ms.
 * @returns {object} the accepted observation, or throws.
 */
function assertAsOf(observation, cutoffMs) {
  if (!observation || typeof observation !== "object") {
    throw new SessionContractError("observation must be an object");
  }
  const { key, observed_at_utc: observedAt } = observation;
  if (!key) throw new SessionContractError("observation needs a key");
  if (!observedAt) throw new SessionContractError(`${key}: observation needs observed_at_utc`);
  const observedMs = Date.parse(observedAt);
  if (!Number.isFinite(observedMs)) throw new SessionContractError(`${key}: unparseable observed_at_utc`);
  if (observedMs > cutoffMs) {
    throw new SessionContractError(
      `${key}: observed at ${observedAt} after the cutoff ${new Date(cutoffMs).toISOString()} - look-ahead refused`
    );
  }
  return observation;
}

/** Build the as-of snapshot the engine consumes, refusing every late value. */
function buildAsOfSnapshot({ session_id, day_utc, observations }) {
  if (!session_id) throw new SessionContractError("snapshot needs a session_id");
  if (!day_utc) throw new SessionContractError("snapshot needs a day_utc");
  const dayMs = Date.parse(day_utc);
  if (!Number.isFinite(dayMs)) throw new SessionContractError("unparseable day_utc");
  const session = resolveSession(dayMs);
  const cutoffMs = Date.parse(session.cutoff_at_utc);
  const accepted = (observations || []).map((observation) => assertAsOf(observation, cutoffMs));
  return { session_id, day_utc, session, observations: accepted };
}

/**
 * The trace a run must produce. The engine fills the calculation; the contract fixes the shape so an
 * auditable record exists for every historical and prospective session.
 */
function buildTraceRecord({ session, observations, factor_verdicts, combination, decision }) {
  return {
    session,
    observations: observations || [],
    factor_verdicts: factor_verdicts || [],
    combination: combination || null,
    decision: decision || null,
    engine_version: "usd-session-engine-interface-v2",
    note: "interface placeholder: the numeric engine is not implemented in this checkpoint"
  };
}

module.exports = {
  SESSION_CONTRACT,
  ZONE_TRANSITIONS,
  SessionContractError,
  offsetMinutesAt,
  instantForLocalTime,
  localTimeParts,
  isSessionStart,
  resolveSession,
  resolveSessionInContract,
  assertAsOf,
  buildAsOfSnapshot,
  buildTraceRecord
};
