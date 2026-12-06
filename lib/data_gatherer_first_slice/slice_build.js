'use strict';

// Orchestration for the bounded DGS2 first slice.
//
// It turns two already-fetched ALFRED responses (the output_type=4 initial releases and the
// output_type=2 vintage matrix) into the single payload that data_gatherer_ingest_slice accepts.
// It performs no network access, no database access and never reads the system clock: the caller
// passes the retrieval receipt and the generation instant, so the same responses always produce the
// same rows, the same packages and the same run key.
//
// The same file is used by scripts/run_data_gatherer_dgs2_first_slice.js and by the generated
// runtime behind the disabled, manual-only n8n workflow, so the two paths cannot drift.

const crypto = require('node:crypto');
const slice = require('./dgs2_slice');
const { isIsoDate, sessionInputCutoffAtUtc } = require('./session_package');

// ALFRED needs an observation range that starts before the first requested session: a session on
// 2026-11-23 is priced off the DGS2 release for 2026-11-20. The lead is fixed rather than derived
// from the clock so the request window is reproducible.
const OBSERVATION_LEAD_DAYS = 7;

// A declared warm-up can be wider than that fixed lead. Version 6 reads eleven calendar days before
// its first session so the first two sessions have six *released* operands rather than four and five,
// and a request whose observation range stopped at the seven-day lead could not return the two
// earliest of them however wide realtime_start was set: ALFRED filters rows on the observation date.
// When the warm-up is wider than the lead the observation window therefore starts exactly at the
// warm-up rather than at the lead, so the request reaches its own recorded floor and no further. A
// warm-up of seven days or fewer leaves every earlier version's request byte-for-byte unchanged.
function observationStartFor({ start, warmUpDays, basis }) {
  const leadStart = shiftIsoDate(start, -OBSERVATION_LEAD_DAYS);
  if (warmUpDays <= OBSERVATION_LEAD_DAYS) return leadStart;
  return shiftIsoDate(basis, -warmUpDays);
}

// The package version this slice definition writes.
//
// Version 1 is the 2026-12-01 read, whose ALFRED vintage window closed on 2026-11-30. Version 2
// re-read the same six sessions after the archive moved, with the window closed on the newest
// published vintage (2026-12-01) instead. That bound asked today's archive a question the sessions
// never asked: it pulled the 2026-11-30 observation, released in the 2026-12-01 vintage, into a slice
// whose last session priced its input at 05:00 Europe/London on 2026-11-30. Any later publication
// then moved the payload hash again and storage refused the rebuild with PACKAGE_VERSION_CONFLICT.
//
// Version 3 bounds the acquisition on that input cutoff: only vintages archived by 05:00
// Europe/London on the last requested session are read, so a post-cutoff publication cannot change
// the source fingerprint, and a genuine historical correction still shows up as a revision inside the
// cutoff rather than as a new version. Storage never overwrites a stored version, so versions 1 and 2
// keep their meaning beside this one.
//
// Bumping this is a decision about the stored slice, not a build detail: raise it only when the
// source the six sessions are built from has changed and the old row must keep its meaning.
const PACKAGE_VERSION = 3;

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function nonEmpty(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function shiftIsoDate(date, days) {
  if (!isIsoDate(date)) throw new Error(`not an ISO date: ${date}`);
  const shifted = new Date(`${date}T00:00:00Z`);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

// A run reads its session window, and may declare a warm-up: calendar days before the first session
// whose published observations are operands for a change but are not themselves scored sessions. The
// warm-up exists because a declared n-interval transform needs n operands on the first session too; a
// run that starts at the first session can only ever offer it the observations it happened to publish
// inside the window, which is how four sessions of version 4 came to carry 2-5 operands instead of 6.
//
// Warm-up is 0 by default, so every version that declared none keeps its exact request plan, filter and
// payload hash. The warm-up cannot change which value a session selects: selection is still bounded by
// the session's own 05:00 cutoff, and warm-up rows are strictly older than the first session.
//
// The warm-up is counted back from the first session, not from the window's calendar start: the
// assignment's window opens on 2024-12-01, a Sunday, and seven days before that date is a day earlier
// than the archive read the recorded collection authorisation names.
function firstSessionOf(sessions) {
  const dates = (Array.isArray(sessions) ? sessions : []).filter(isIsoDate).sort();
  return dates.length ? dates[0] : null;
}

function requireWindow({ start, end } = {}, warmUpDays = 0, warmUpFrom = null) {
  if (!isIsoDate(start) || !isIsoDate(end) || start > end) {
    throw new Error('window.start and window.end must be ISO dates with start <= end');
  }
  if (!Number.isInteger(warmUpDays) || warmUpDays < 0) {
    throw new Error(`warmUpDays must be a non-negative integer, got ${JSON.stringify(warmUpDays)}`);
  }
  if (warmUpFrom !== null && !isIsoDate(warmUpFrom)) {
    throw new Error(`warmUpFrom must be an ISO date or null, got ${JSON.stringify(warmUpFrom)}`);
  }
  const basis = warmUpFrom || start;
  const warmUpStart = warmUpDays > 0 ? shiftIsoDate(basis, -warmUpDays) : start;
  const observationStart = observationStartFor({ start, warmUpDays, basis });
  // The observation window starts at the warm-up whenever that is wider than the fixed lead, so this
  // only refuses a warm-up counted back from a basis earlier than the window start: that plan would
  // still promise rows outside its own range.
  if (warmUpStart < observationStart) {
    throw new Error(
      `a ${warmUpDays}-day warm-up starts ${warmUpStart}, before the observation window ${observationStart}; ` +
        'the request would not carry the observations it claims'
    );
  }
  return { start, end, observation_start: observationStart, warm_up_start: warmUpStart, warm_up_days: warmUpDays };
}

// The recorded collection authorisation bounds the archive request it granted ("one ALFRED request
// over 2024-11-25..2026-11-30"), so a warm-up that reached past that bound would read more than was
// authorised. It is a refusal, not a clamp: a plan that asks for more than the record grants is a plan
// that has to be re-based, not silently shortened.
function assertWarmUpWithinFloor({ warmUpDays, warmUpStart, warmUpFloor }) {
  if (!warmUpDays || !warmUpFloor) return;
  if (!isIsoDate(warmUpFloor)) {
    throw new Error(`warmUpFloor must be an ISO date or null, got ${JSON.stringify(warmUpFloor)}`);
  }
  if (warmUpStart < warmUpFloor) {
    throw new Error(
      `a ${warmUpDays}-day warm-up starts ${warmUpStart}, before the recorded collection authorisation's ` +
        `request bound ${warmUpFloor}; shorten the warm-up or record a wider authorisation first`
    );
  }
}


// The ALFRED request windows. They are data, not a request: the caller performs the fetch and hands
// the two responses back, which keeps this module pure.
//
// The vintage-dates read is not "give me the newest vintage": ALFRED is asked for the vintages up to
// the last requested session's date, and for enough of them that a vintage archived before that
// session's 05:00 Europe/London cutoff is still in the answer. Asking for the newest one alone made a
// publication after the cutoff look like the only available bound.
const VINTAGE_DATES_LIMIT = 10;

function alfredRequestPlan({ window, sessions, warmUpDays = 0, warmUpFloor = null } = {}) {
  const range = requireWindow(window, warmUpDays, firstSessionOf(sessions));
  assertWarmUpWithinFloor({ warmUpDays, warmUpStart: range.warm_up_start, warmUpFloor });
  const horizon = inputHorizon({ window: range, sessions });
  return {
    window: range,
    vintage_dates: { seriesId: 'DGS2', limit: VINTAGE_DATES_LIMIT, sortOrder: 'desc', realtimeEnd: horizon.lastSession },
    initial_release: {
      seriesId: 'DGS2',
      observationStart: range.observation_start,
      observationEnd: range.end,
      // ALFRED filters output_type=4 rows on the first release instant, not on the observation date, so
      // realtime_start has to reach back to the warm-up as well. With realtime_start at the first
      // session, an observation dated inside the warm-up but released inside it was never returned.
      realtimeStart: range.warm_up_start
    },
    vintage_matrix: {
      seriesId: 'DGS2',
      observationStart: range.observation_start,
      observationEnd: range.end,
      realtimeStart: range.warm_up_start
    }
  };
}

// The same requests expressed as FRED query parameters, for the HTTP Request nodes in the
// generated n8n workflow. api_key and file_type are added by the transport, never here.
function alfredRequestQueries({ window, sessions, warmUpDays = 0, warmUpFloor = null } = {}) {
  const plan = alfredRequestPlan({ window, sessions, warmUpDays, warmUpFloor });
  const range = plan.window;
  const observations = outputType => ({
    path: 'series/observations',
    query: {
      series_id: plan.initial_release.seriesId,
      observation_start: range.observation_start,
      observation_end: range.end,
      realtime_start: range.warm_up_start,
      realtime_end: '${REALTIME_END}',
      output_type: outputType
    }
  });
  return {
    vintage_dates: {
      path: 'series/vintagedates',
      query: {
        series_id: plan.vintage_dates.seriesId,
        sort_order: plan.vintage_dates.sortOrder,
        limit: plan.vintage_dates.limit,
        realtime_end: plan.vintage_dates.realtimeEnd
      }
    },
    initial_release: observations(4),
    vintage_matrix: observations(2)
  };
}


// ALFRED rejects a realtime_end that is not an existing vintage date, so the retrieval window is
// closed on a published vintage instead of on the wall clock. The refusal lives here rather than in
// each runner: a vintage older than the requested window would silently answer a different question
// from the one the run receipt records.
//
// Which vintage closes the window is decided by the input clock, not by the archive: the last
// requested session is fixed at 05:00 Europe/London, so a vintage ALFRED archived after that instant
// is invisible to this slice. Bounding on the newest published vintage instead lets a later
// publication move the payload hash and force a new package version for unchanged inputs - which is
// exactly what happened when version 2 replaced version 1. The bound is a pure function of the
// archive and the session list: the order ALFRED returns cannot change it.
const REALTIME_END_PLACEHOLDER = '${REALTIME_END}';

// The instant the last requested session's input is fixed, and the session it belongs to.
function inputHorizon({ window, sessions } = {}) {
  const range = requireWindow(window);
  const dates = (Array.isArray(sessions) ? sessions : []).filter(isIsoDate).sort();
  const lastSession = dates[dates.length - 1] || range.end;
  const cutoffAtUtc = sessionInputCutoffAtUtc(lastSession);
  return { window: range, lastSession, cutoffAtUtc, cutoffMs: Date.parse(cutoffAtUtc) };
}

// A vintage date is readable by a session only once that vintage has been archived: ALFRED stamps
// the release at 00:00 America/New_York on the vintage date itself. An ALFRED vintage date alone
// therefore does not prove intraday availability - the session cutoff does.
function vintageArchivedBy(vintageDate, cutoffMs) {
  if (!isIsoDate(vintageDate)) return false;
  return Date.parse(slice.startOfNewYorkDayUtc(vintageDate)) <= cutoffMs;
}

function bindVintageEnd({ window, vintageDates, queries, sessions } = {}) {
  const horizon = inputHorizon({ window, sessions });
  const range = horizon.window;
  const dates = (Array.isArray(vintageDates) ? vintageDates : []).filter(isIsoDate);
  if (!dates.length) throw new Error('ALFRED reports no DGS2 vintage dates');
  const eligible = dates.filter(date => vintageArchivedBy(date, horizon.cutoffMs)).sort();
  const realtimeEnd = eligible[eligible.length - 1];
  if (!realtimeEnd) {
    throw new Error(
      `ALFRED reports no DGS2 vintage archived by the ${horizon.lastSession} input cutoff ${horizon.cutoffAtUtc}`
    );
  }
  if (realtimeEnd < range.end) {
    throw new Error(
      `the latest DGS2 vintage archived by the ${horizon.lastSession} input cutoff is ${realtimeEnd}, older than the requested window`
    );
  }
  const bound = queries || alfredRequestQueries({ window: range });
  const bindQuery = query =>
    Object.fromEntries(
      Object.entries(query).map(([key, value]) => [key, value === REALTIME_END_PLACEHOLDER ? realtimeEnd : value])
    );
  return {
    realtimeEnd,
    inputCutoffAtUtc: horizon.cutoffAtUtc,
    inputCutoffSession: horizon.lastSession,
    vintageDates: dates.slice().sort(),
    queries: {
      vintage_dates: bound.vintage_dates,
      initial_release: { path: bound.initial_release.path, query: bindQuery(bound.initial_release.query) },
      vintage_matrix: { path: bound.vintage_matrix.path, query: bindQuery(bound.vintage_matrix.query) }
    }
  };
}

// A run owns the vintages released inside its requested window, plus - when it declares one - the
// warm-up releases before the first session that its transform needs as operands. An observation whose
// first release predates both belongs to a slice that is already frozen.
function restrictInitialReleaseToWindow({ initialRelease, window, warmUpDays = 0, warmUpFrom = null } = {}) {
  const range = requireWindow(window, warmUpDays, warmUpFrom);
  if (!initialRelease || !Array.isArray(initialRelease.observations)) {
    throw new Error('initialRelease.observations is required');
  }
  const realtimeEnd = initialRelease.realtime_end;
  if (!isIsoDate(realtimeEnd)) throw new Error('initialRelease.realtime_end must be an ISO date');
  if (realtimeEnd < range.end) {
    throw new Error(`the latest DGS2 vintage ${realtimeEnd} is older than the requested window`);
  }
  return {
    ...initialRelease,
    observations: initialRelease.observations.filter(row =>
      row.release_date >= range.warm_up_start && row.release_date <= realtimeEnd)
  };
}

// The source bodies, reduced to what the archive held at the last session's input cutoff. Anything
// published afterwards is not part of this slice: keeping it would let a later publication change the
// payload hash of an unchanged slice, and would put a revision in front of a session that could not
// have seen it. Earlier vintages are kept, so lookbacks and the previous valid release survive.
function clipSourcesToHorizon({ initialRelease, vintageMatrix, window, sessions, seriesId = 'DGS2' } = {}) {
  const horizon = inputHorizon({ window, sessions });
  const available = date => vintageArchivedBy(date, horizon.cutoffMs);
  if (!initialRelease || !Array.isArray(initialRelease.observations)) {
    throw new Error('initialRelease.observations is required');
  }
  if (!vintageMatrix || !Array.isArray(vintageMatrix.observations)) {
    throw new Error('vintageMatrix.observations is required');
  }

  // An initial release row whose first vintage was archived after the cutoff was not published when
  // the last session priced its input, so no session in this window may use it.
  const keptObservations = initialRelease.observations.filter(
    row => !isIsoDate(row.release_date) || available(row.release_date)
  );
  const droppedReleases = initialRelease.observations
    .filter(row => isIsoDate(row.release_date) && !available(row.release_date))
    .map(row => ({ date: row.date, release_date: row.release_date }));

  // A vintage column archived after the cutoff is dropped from every matrix row, and a matrix row for
  // an observation the slice never acquired is dropped with it: the fingerprint must cover the source
  // data the six sessions use, so a later archive cannot add to it.
  const acquiredDates = new Set(keptObservations.map(row => row.date).filter(isIsoDate));
  const keptMatrixRows = vintageMatrix.observations.filter(row => !isIsoDate(row.date) || acquiredDates.has(row.date));
  const droppedMatrixDates = vintageMatrix.observations
    .filter(row => isIsoDate(row.date) && !acquiredDates.has(row.date))
    .map(row => row.date);
  const declaredColumns = Array.isArray(vintageMatrix.vintage_columns) ? vintageMatrix.vintage_columns : [];
  const allColumns = declaredColumns.length
    ? declaredColumns
    : [...new Set(keptMatrixRows.flatMap(row => Object.keys((row && row.raw_values) || {})))];
  const keptColumns = allColumns.filter(column => available(slice.vintageColumnToDate(column, seriesId)));
  const keptColumnSet = new Set(keptColumns);
  const droppedColumns = allColumns.filter(column => !keptColumnSet.has(column));
  const columnsWithin = values =>
    Object.fromEntries(Object.entries(values || {}).filter(([column]) => keptColumnSet.has(column)));
  const clippedMatrix = droppedColumns.length || droppedMatrixDates.length
    ? {
        ...vintageMatrix,
        vintage_columns: keptColumns,
        observations: keptMatrixRows.map(row => ({
          ...row,
          values: columnsWithin(row && row.values),
          raw_values: columnsWithin(row && row.raw_values)
        }))
      }
    : vintageMatrix;

  const warnings = [];
  const reported = isIsoDate(initialRelease.realtime_end) ? initialRelease.realtime_end : null;
  const candidates = [
    ...keptColumns.map(column => slice.vintageColumnToDate(column, seriesId)),
    ...keptObservations.map(row => row.release_date).filter(isIsoDate)
  ].filter(available).sort();
  const realtimeEnd = reported && available(reported) ? reported : candidates[candidates.length - 1] || null;
  if (!realtimeEnd) {
    throw new Error(
      `no DGS2 vintage was archived by the ${horizon.lastSession} input cutoff ${horizon.cutoffAtUtc}`
    );
  }
  if (reported && !available(reported)) {
    warnings.push(
      `ALFRED was asked for vintage ${reported} but the ${horizon.lastSession} input cutoff ${horizon.cutoffAtUtc} ends the slice at ${realtimeEnd}`
    );
  }
  if (droppedReleases.length) {
    warnings.push(
      `${droppedReleases.length} initial release row(s) published after the ${horizon.lastSession} input cutoff were not acquired`
    );
  }

  // A row read with a later realtime_end can report a vintage_end past this slice's end. As of the
  // cutoff the value was current only through the bound, so clamping keeps the source body a function
  // of the bounded read instead of a function of when it happened to be taken.
  const boundedObservations = keptObservations.map(row =>
    isIsoDate(row.vintage_end) && row.vintage_end > realtimeEnd ? { ...row, vintage_end: realtimeEnd } : row
  );

  return {
    initialRelease: { ...initialRelease, realtime_end: realtimeEnd, observations: boundedObservations },
    vintageMatrix: clippedMatrix,
    realtimeEnd,
    lastSession: horizon.lastSession,
    inputCutoffAtUtc: horizon.cutoffAtUtc,
    droppedReleases,
    droppedVintageDates: droppedColumns.map(column => slice.vintageColumnToDate(column, seriesId)),
    droppedMatrixDates,
    warnings
  };
}

// Stable over the source data alone: no retrieval instant, so a repeat retrieval of the same
// archivals produces the same run key and is recognised as a replay rather than a new run.
function payloadSha256Of({ initialRelease, vintageMatrix } = {}) {
  if (!initialRelease || !Array.isArray(initialRelease.observations)) {
    throw new Error('initialRelease.observations is required');
  }
  if (!vintageMatrix || !Array.isArray(vintageMatrix.observations)) {
    throw new Error('vintageMatrix.observations is required');
  }
  return sha256(JSON.stringify({
    initial: initialRelease.observations,
    matrix: vintageMatrix.observations
  }));
}

function buildSliceArtifacts({
  definition,
  sessions,
  window,
  initialRelease,
  vintageMatrix,
  retrieval,
  sourceManifestId = null,
  generatedAtUtc,
  workflow = {},
  deploymentStatus = 'DISABLED_MANUAL',
  retrievalMode = 'ALFRED_VINTAGE_SWEEP',
  requestCount = 3,
  packageVersion = PACKAGE_VERSION,
  evidenceWindowDays = null,
  warmUpDays = 0,
  warmUpFloor = null,
  extraMetadata = {}
} = {}) {
  if (!definition || !definition.component) throw new Error('a slice definition is required');
  if (!Array.isArray(sessions) || !sessions.length) throw new Error('sessions must be a non-empty array');
  if (!Number.isInteger(packageVersion) || packageVersion < 1) {
    throw new Error(`packageVersion must be a positive integer, got ${packageVersion}`);
  }
  if (evidenceWindowDays !== null && (!Number.isInteger(evidenceWindowDays) || evidenceWindowDays < 1)) {
    throw new Error(`evidenceWindowDays must be a positive integer or null, got ${JSON.stringify(evidenceWindowDays)}`);
  }
  if (!Number.isInteger(warmUpDays) || warmUpDays < 0) {
    throw new Error(`warmUpDays must be a non-negative integer, got ${JSON.stringify(warmUpDays)}`);
  }
  const warmUpFrom = firstSessionOf(sessions);
  const range = requireWindow(window, warmUpDays, warmUpFrom);
  assertWarmUpWithinFloor({ warmUpDays, warmUpStart: range.warm_up_start, warmUpFloor });
  if (!retrieval || !['OK', 'FAILED'].includes(retrieval.status)) {
    throw new Error('retrieval.status must be OK or FAILED');
  }
  if (!Number.isFinite(Date.parse(retrieval.retrieved_at_utc || ''))) {
    throw new Error('retrieval.retrieved_at_utc must be a parseable instant');
  }
  if (!Number.isFinite(Date.parse(generatedAtUtc || ''))) {
    throw new Error('generatedAtUtc must be a parseable instant');
  }
  // Everything the slice reads is what the archive held at the last session's input cutoff. The
  // clipping happens before any hash, so a publication after that instant cannot move the fingerprint.
  const clipped = clipSourcesToHorizon({
    initialRelease,
    vintageMatrix,
    window: range,
    sessions,
    seriesId: definition.component.series_key
  });
  const scoped = restrictInitialReleaseToWindow({
    initialRelease: clipped.initialRelease,
    window: range,
    warmUpDays,
    warmUpFrom
  });
  if (!scoped.observations.length) {
    throw new Error(`ALFRED returned no DGS2 release inside ${range.start}..${range.end}`);
  }
  if (!clipped.vintageMatrix.observations.length) {
    throw new Error('the ALFRED vintage matrix is empty');
  }
  if (!nonEmpty(initialRelease.request && initialRelease.request.url)) {
    throw new Error('initialRelease.request.url is required');
  }

  const matrix = clipped.vintageMatrix;
  const observedRows = slice.buildObservationRows({ definition, initialRelease: scoped, vintageMatrix: matrix });
  const rows = observedRows.rows;
  const warnings = [...clipped.warnings, ...observedRows.warnings];
  const releasedInWindow = rows.filter(row =>
    row.release_at_utc && row.release_at_utc.slice(0, 10) >= range.start).length;
  // Warm-up releases are operands only: they are dated before the first session, so no session can
  // select one as its reading, and the session list is unchanged by them.
  const releasedBeforeWindow = rows.filter(row =>
    row.release_at_utc && row.release_at_utc.slice(0, 10) < range.start).length;
  const payloadSha256 = payloadSha256Of({ initialRelease: scoped, vintageMatrix: matrix });
  const sourceUri = initialRelease.request.url;
  const matrixSourceUri = matrix.request ? matrix.request.url : null;

  const observationRecords = slice.buildObservationRecords(rows, {
    definition,
    retrieval,
    realtimeEnd: scoped.realtime_end,
    sourceUri,
    matrixSourceUri,
    payloadSha256
  });
  const evidenceRecords = slice.buildEvidenceRecords(rows, {
    definition,
    retrieval,
    realtimeEnd: scoped.realtime_end,
    sourceUri,
    matrixSourceUri
  });
  const entries = slice.buildSessionPackages({
    definition,
    sessions,
    rows,
    retrieval,
    packageVersionFor: () => packageVersion,
    generatedAtUtc,
    sourceManifestId,
    evidenceWindowDays
  });
  const run = slice.buildRunReceipt({
    definition,
    retrieval,
    rows,
    sessionPackages: entries,
    retrievalMode,
    requestedStart: range.start,
    requestedEnd: range.end,
    realtimeStart: range.start,
    realtimeEnd: scoped.realtime_end,
    payloadSha256,
    sourceUri,
    sourceManifestId,
    workflow,
    deploymentStatus,
    requestCount,
    metadata: {
      ...extraMetadata,
      package_version: packageVersion,
      // Only version 4 carries this: a v1-v3 rebuild has to keep the run record it stored, so the
      // field is absent rather than null on those versions.
      ...(evidenceWindowDays === null
        ? {}
        : {
            evidence_window_days: evidenceWindowDays,
            evidence_window_rule: `each package carries the observations from ${evidenceWindowDays} days before its own session, so a 521-session dataset does not repeat the whole window in every package`
          }),
      input_cutoff_at_utc: clipped.inputCutoffAtUtc,
      input_cutoff_session: clipped.lastSession,
      input_cutoff_basis:
        'the acquisition is bounded by the last requested session\'s 05:00 Europe/London input cutoff, not by the newest archive vintage',
      // Only a run that declares a warm-up carries these: an earlier version's run record has no such
      // field, so a v1-v4 rebuild keeps the receipt it stored instead of acquiring a new one.
      ...(warmUpDays > 0
        ? {
            warm_up_days: warmUpDays,
            warm_up_start: range.warm_up_start,
            warm_up_end: shiftIsoDate(warmUpFrom || range.start, -1),
            warm_up_release_rows: releasedBeforeWindow,
            warm_up_rule:
              `${range.warm_up_start}..${shiftIsoDate(warmUpFrom || range.start, -1)} is read as operands for the ` +
              'first sessions\' declared transform; those observations are not sessions, add no package and are ' +
              'never selected as a session reading'
          }
        : {}),
      dropped_vintage_dates: clipped.droppedVintageDates,
      dropped_release_rows: clipped.droppedReleases.map(row => `${row.date}@${row.release_date}`)
    }
  });
  const payload = slice.buildSlicePayload({
    run,
    observationRecords,
    evidenceRecords,
    sessionPackages: entries
  });
  const verdict = slice.validateSlice({
    definition,
    sessions,
    rows,
    sessionPackages: entries,
    observationRecords,
    evidenceRecords,
    run,
    retrieval
  });
  const summary = slice.summarizeSlice({ definition, sessions, sessionPackages: entries, rows, run, warnings });

  return {
    definition,
    sessions,
    rows,
    payload,
    run,
    entries,
    verdict,
    summary,
    warnings,
    packageVersion,
    realtimeEnd: scoped.realtime_end,
    inputCutoffAtUtc: clipped.inputCutoffAtUtc,
    inputCutoffSession: clipped.lastSession,
    vintageColumns: matrix.vintage_columns || [],
    vintageDates: (matrix.vintage_columns || [])
      .map(column => slice.vintageColumnToDate(column, definition.component.series_key))
      .sort(),
    droppedVintageDates: clipped.droppedVintageDates,
    droppedReleases: clipped.droppedReleases,
    droppedMatrixDates: clipped.droppedMatrixDates,
    initialRowCount: initialRelease.observations.length,
    scopedRowCount: scoped.observations.length,
    releasedInWindow,
    releasedBeforeWindow,
    warmUpDays,
    warmUpStart: range.warm_up_start,
    payloadSha256
  };
}



module.exports = {
  OBSERVATION_LEAD_DAYS,
  PACKAGE_VERSION,
  REALTIME_END_PLACEHOLDER,
  alfredRequestPlan,
  alfredRequestQueries,
  assertWarmUpWithinFloor,
  bindVintageEnd,
  buildSliceArtifacts,
  clipSourcesToHorizon,
  firstSessionOf,
  inputHorizon,
  payloadSha256Of,
  requireWindow,
  restrictInitialReleaseToWindow,
  shiftIsoDate,
  vintageArchivedBy
};
