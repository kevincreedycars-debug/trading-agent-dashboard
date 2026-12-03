'use strict';

// Pure first-slice builder for one source component (DGS2 in the committed fixture).
// It performs no network access, no database write and no workflow deployment.
// A passing package is a component package, not a complete 25-factor dataset.

const crypto = require('node:crypto');
const { resolveSession } = require('../../backtester/lib/usd_session_engine_interface');

const SCHEMA_VERSION = 'data-gatherer-component-session-package-v1';
const CONSUMER_VERSION = 'usd-session-engine-interface-v2';

function nonEmpty(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  return Number.isFinite(Date.parse(`${value}T00:00:00Z`));
}

function finite(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : null;
  }
  return null;
}

function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map(key => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function addDays(date, days) {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}

function weekday(date) {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

function previousBusinessDay(date) {
  let candidate = addDays(date, -1);
  while (weekday(candidate) === 0 || weekday(candidate) === 6) candidate = addDays(candidate, -1);
  return candidate;
}

function businessDaysBetween(fromDate, toDate) {
  if (!isIsoDate(fromDate) || !isIsoDate(toDate) || fromDate > toDate) return null;
  let count = 0;
  let cursor = addDays(fromDate, 1);
  while (cursor <= toDate) {
    const day = weekday(cursor);
    if (day >= 1 && day <= 5) count += 1;
    cursor = addDays(cursor, 1);
  }
  return count;
}

function listSessionDates(start, end) {
  if (!isIsoDate(start) || !isIsoDate(end) || start > end) {
    throw new Error('start and end must be ISO dates with start <= end');
  }
  const sessions = [];
  let cursor = start;
  while (cursor <= end) {
    const day = weekday(cursor);
    if (day >= 1 && day <= 5) sessions.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return sessions;
}

// The instant a session's input is fixed: 05:00 Europe/London on the session date, read back from
// the shared session contract rather than re-derived here. Acquisition for a bounded slice is
// bounded by this instant of its last session; it is neither the newest archive vintage nor the
// session's outcome endpoint.
function sessionInputCutoffAtUtc(sessionDate) {
  if (!isIsoDate(sessionDate)) throw new Error(`not an ISO date: ${sessionDate}`);
  const session = resolveSession(Date.parse(`${sessionDate}T00:00:00Z`));
  const cutoff = session && session.cutoff_at_utc;
  if (!Number.isFinite(Date.parse(cutoff || ''))) {
    throw new Error(`the session contract reports no input cutoff for ${sessionDate}`);
  }
  return cutoff;
}

function packageKey({ assignmentId, assignmentVersion, sessionDate, componentId }) {
  return [assignmentId, assignmentVersion, sessionDate, componentId].join('|');
}

function normalizeObservation(row, index) {
  if (!row || !isIsoDate(row.date)) {
    throw new Error(`observation ${index} needs a valid date`);
  }
  const observedAt = row.release_at_utc || null;
  if (observedAt !== null && !Number.isFinite(Date.parse(observedAt))) {
    throw new Error(`observation ${index} release_at_utc is not a parseable instant`);
  }
  return {
    date: row.date,
    value: finite(row.value),
    raw_value: row.raw_value === undefined ? null : row.raw_value,
    release_at_utc: observedAt,
    clock_verified: row.clock_verified === true,
    clock_basis: row.clock_basis || null,
    revision_tag: row.revision_tag || 'base',
    is_revised: row.is_revised === true,
    source_observation_id: row.source_observation_id || null
  };
}

function selectObservation(observations, cutoffAtUtc) {
  const cutoffMs = Date.parse(cutoffAtUtc);
  if (!Number.isFinite(cutoffMs)) throw new Error('cutoffAtUtc must be a parseable instant');
  const released = observations
    .filter(row => row.release_at_utc && Number.isFinite(Date.parse(row.release_at_utc)))
    .filter(row => Date.parse(row.release_at_utc) <= cutoffMs);
  const usable = released
    .filter(row => row.value !== null)
    .sort((left, right) => {
      const byRelease = Date.parse(left.release_at_utc) - Date.parse(right.release_at_utc);
      return byRelease !== 0 ? byRelease : left.date.localeCompare(right.date);
    });
  return usable.length ? usable[usable.length - 1] : null;
}

function sourceStatusFor({ retrieval, selected, observations, sessionDate, cutoffAtUtc }) {
  if (retrieval.status !== 'OK') return 'RETRIEVAL_FAILED';
  if (selected) {
    return selected.date < previousBusinessDay(sessionDate)
      ? 'PREVIOUS_RELEASE_STILL_CURRENT'
      : 'PUBLISHED_CURRENT';
  }
  const future = observations.some(row =>
    row.release_at_utc &&
    Number.isFinite(Date.parse(row.release_at_utc)) &&
    Date.parse(row.release_at_utc) > Date.parse(cutoffAtUtc)
  );
  if (future) return 'NOT_YET_PUBLISHED';
  if (!observations.length) return 'MISSING_AT_SOURCE';
  return observations.every(row => row.value === null) ? 'MISSING_AT_SOURCE' : 'UNKNOWN';
}

function inputVerificationFor({ retrieval, selected }) {
  if (retrieval.status !== 'OK' || !selected) return 'UNVERIFIED';
  return selected.clock_verified ? 'VERIFIED' : 'PARTIALLY_VERIFIED';
}


function buildSessionPackage({
  assignment,
  period,
  sessionDate,
  component,
  observations,
  retrieval,
  packageVersion = 1,
  generatedAtUtc = new Date().toISOString()
} = {}) {
  if (!assignment || !nonEmpty(assignment.id) || !nonEmpty(assignment.version)) {
    throw new Error('assignment.id and assignment.version are required');
  }
  if (!period || !isIsoDate(period.start) || !isIsoDate(period.end) || sessionDate < period.start || sessionDate > period.end) {
    throw new Error('sessionDate must sit inside the configured period');
  }
  if (!isIsoDate(sessionDate) || [0, 6].includes(weekday(sessionDate))) {
    throw new Error('sessionDate must be a Monday-to-Friday session start');
  }
  if (!component || !nonEmpty(component.id) || !nonEmpty(component.series_key)) {
    throw new Error('component.id and component.series_key are required');
  }
  if (!retrieval || !['OK', 'FAILED'].includes(retrieval.status)) {
    throw new Error('retrieval.status must be OK or FAILED');
  }
  if (!Number.isInteger(packageVersion) || packageVersion < 1) {
    throw new Error('packageVersion must be a positive integer');
  }

  const session = resolveSession(Date.parse(`${sessionDate}T00:00:00Z`));
  if (!session.session_starts_weekday) throw new Error('resolved session is not eligible');

  const normalized = (Array.isArray(observations) ? observations : []).map(normalizeObservation);
  const selected = retrieval.status === 'OK' ? selectObservation(normalized, session.cutoff_at_utc) : null;
  const sourceStatus = sourceStatusFor({
    retrieval,
    selected,
    observations: normalized,
    sessionDate,
    cutoffAtUtc: session.cutoff_at_utc
  });
  const inputCompleteness = selected ? 'COMPLETE' : 'INCOMPLETE';
  const inputVerification = inputVerificationFor({ retrieval, selected });
  const stalenessBusinessDays = selected ? businessDaysBetween(selected.date, sessionDate) : null;

  const sessionStatus = {
    input_completeness: inputCompleteness,
    input_verification: inputVerification,
    decision_status: 'NO_CALL',
    label_availability: 'PENDING',
    reasons: {
      input_completeness: selected
        ? `the component value is present from the ${selected.date} release`
        : `the component value is absent (${sourceStatus})`,
      input_verification: inputVerification === 'VERIFIED'
        ? 'identity, clock and as-of checks passed'
        : inputVerification === 'PARTIALLY_VERIFIED'
          ? 'value and as-of bound pass; the historical release clock is not yet verified'
          : 'no verified value is available for this session',
      decision_status: 'the first slice is a data component only and makes no model call',
      label_availability: 'the DXY target label is outside this independent component'
    }
  };

  const key = packageKey({
    assignmentId: assignment.id,
    assignmentVersion: assignment.version,
    sessionDate,
    componentId: component.id
  });

  const allSessions = listSessionDates(period.start, period.end);
  const core = {
    schema_version: SCHEMA_VERSION,
    consumer_contract: CONSUMER_VERSION,
    assignment: { id: assignment.id, version: assignment.version },
    period: {
      start: period.start,
      end: period.end,
      session_date: sessionDate,
      session_index: allSessions.indexOf(sessionDate) + 1,
      total_sessions: allSessions.length
    },
    component: {
      id: component.id,
      series_key: component.series_key,
      series_family: component.series_family || null,
      unit: component.unit || null,
      publisher: component.publisher || null,
      release: component.release || null,
      clock_policy: component.clock_policy || null
    },
    session,
    package: {
      natural_key: key,
      package_version: packageVersion,
      generated_at_utc: generatedAtUtc,
      source_status: sourceStatus,
      retrieval: {
        status: retrieval.status,
        request_id: retrieval.request_id || null,
        retrieved_at_utc: retrieval.retrieved_at_utc || null,
        error: retrieval.error || null
      },
      session_status: sessionStatus,
      value: selected
        ? {
            date: selected.date,
            value: selected.value,
            release_at_utc: selected.release_at_utc,
            clock_verified: selected.clock_verified,
            clock_basis: selected.clock_basis,
            revision_tag: selected.revision_tag,
            is_revised: selected.is_revised,
            staleness_business_days: stalenessBusinessDays
          }
        : null,
      null_observations: normalized
        .filter(row => row.value === null)
        .map(row => ({ date: row.date, raw_value: row.raw_value, release_at_utc: row.release_at_utc })),
      late_or_future_observations: normalized
        .filter(row => row.release_at_utc && Date.parse(row.release_at_utc) > Date.parse(session.cutoff_at_utc))
        .map(row => ({ date: row.date, value: row.value, release_at_utc: row.release_at_utc })),
      component_complete: inputCompleteness === 'COMPLETE',
      is_complete_dataset: false,
      note: 'One source component. This is not a 25-factor dataset and does not establish DXY, consensus or model readiness.'
    },
    observations: normalized
  };

  const contentSha256 = sha256(stableStringify({
    ...core,
    package: { ...core.package, generated_at_utc: null }
  }));
  const packageId = `${component.id}-${contentSha256.slice(0, 16)}`;
  return {
    ...core,
    package: { ...core.package, package_id: packageId, content_sha256: contentSha256 }
  };
}


function toEngineSnapshot(sessionPackage) {
  if (!sessionPackage || !sessionPackage.package || !sessionPackage.session) {
    throw new Error('a built session package is required');
  }
  const selected = sessionPackage.package.value;
  const observations = selected
    ? [{
        key: sessionPackage.component.id,
        value: selected.value,
        observed_at_utc: selected.release_at_utc,
        source: sessionPackage.component.publisher
          ? `${sessionPackage.component.publisher} ${sessionPackage.component.series_key}`
          : sessionPackage.component.series_key,
        source_status: sessionPackage.package.source_status,
        revision_tag: selected.revision_tag
      }]
    : [];
  return {
    session_id: `${sessionPackage.assignment.id}:${sessionPackage.assignment.version}:${sessionPackage.period.session_date}:${sessionPackage.component.id}`,
    day_utc: `${sessionPackage.period.session_date}T00:00:00.000Z`,
    session: sessionPackage.session,
    observations
  };
}

module.exports = {
  SCHEMA_VERSION,
  CONSUMER_VERSION,
  addDays,
  businessDaysBetween,
  isIsoDate,
  listSessionDates,
  packageKey,
  previousBusinessDay,
  selectObservation,
  sessionInputCutoffAtUtc,
  stableStringify,
  toEngineSnapshot,
  buildSessionPackage
};

