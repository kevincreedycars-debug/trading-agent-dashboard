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
const { isIsoDate } = require('./session_package');

// ALFRED needs an observation range that starts before the first requested session: a session on
// 2026-11-23 is priced off the DGS2 release for 2026-11-20. The lead is fixed rather than derived
// from the clock so the request window is reproducible.
const OBSERVATION_LEAD_DAYS = 7;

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

function requireWindow({ start, end } = {}) {
  if (!isIsoDate(start) || !isIsoDate(end) || start > end) {
    throw new Error('window.start and window.end must be ISO dates with start <= end');
  }
  return { start, end, observation_start: shiftIsoDate(start, -OBSERVATION_LEAD_DAYS) };
}

// The ALFRED request windows. They are data, not a request: the caller performs the fetch and hands
// the two responses back, which keeps this module pure.
function alfredRequestPlan({ window } = {}) {
  const range = requireWindow(window);
  return {
    window: range,
    vintage_dates: { seriesId: 'DGS2', limit: 1, sortOrder: 'desc' },
    initial_release: {
      seriesId: 'DGS2',
      observationStart: range.observation_start,
      observationEnd: range.end,
      realtimeStart: range.start
    },
    vintage_matrix: {
      seriesId: 'DGS2',
      observationStart: range.observation_start,
      observationEnd: range.end,
      realtimeStart: range.start
    }
  };
}

// The same requests expressed as FRED query parameters, for the HTTP Request nodes in the
// generated n8n workflow. api_key and file_type are added by the transport, never here.
function alfredRequestQueries({ window } = {}) {
  const plan = alfredRequestPlan({ window });
  const range = plan.window;
  const observations = outputType => ({
    path: 'series/observations',
    query: {
      series_id: plan.initial_release.seriesId,
      observation_start: range.observation_start,
      observation_end: range.end,
      realtime_start: range.start,
      realtime_end: '${REALTIME_END}',
      output_type: outputType
    }
  });
  return {
    vintage_dates: {
      path: 'series/vintagedates',
      query: { series_id: plan.vintage_dates.seriesId, sort_order: 'desc', limit: 1 }
    },
    initial_release: observations(4),
    vintage_matrix: observations(2)
  };
}


// ALFRED rejects a realtime_end that is not an existing vintage date, so the retrieval window is
// closed on the latest published DGS2 vintage instead of on the wall clock. The refusal lives here
// rather than in each runner: a vintage older than the requested window would silently answer a
// different question from the one the run receipt records.
const REALTIME_END_PLACEHOLDER = '${REALTIME_END}';

function bindVintageEnd({ window, vintageDates, queries } = {}) {
  const range = requireWindow(window);
  const dates = (Array.isArray(vintageDates) ? vintageDates : []).filter(isIsoDate);
  const realtimeEnd = dates.slice().sort().pop();
  if (!realtimeEnd) throw new Error('ALFRED reports no DGS2 vintage dates');
  if (realtimeEnd < range.end) {
    throw new Error(`the latest DGS2 vintage ${realtimeEnd} is older than the requested window`);
  }
  const bound = queries || alfredRequestQueries({ window: range });
  const bindQuery = query =>
    Object.fromEntries(
      Object.entries(query).map(([key, value]) => [key, value === REALTIME_END_PLACEHOLDER ? realtimeEnd : value])
    );
  return {
    realtimeEnd,
    queries: {
      vintage_dates: bound.vintage_dates,
      initial_release: { path: bound.initial_release.path, query: bindQuery(bound.initial_release.query) },
      vintage_matrix: { path: bound.vintage_matrix.path, query: bindQuery(bound.vintage_matrix.query) }
    }
  };
}

// A run owns only the vintages released inside its requested window. An observation whose first
// release predates the window belongs to a slice that is already frozen.
function restrictInitialReleaseToWindow({ initialRelease, window } = {}) {
  const range = requireWindow(window);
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
      row.release_date >= range.start && row.release_date <= realtimeEnd)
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
  extraMetadata = {}
} = {}) {
  if (!definition || !definition.component) throw new Error('a slice definition is required');
  if (!Array.isArray(sessions) || !sessions.length) throw new Error('sessions must be a non-empty array');
  const range = requireWindow(window);
  if (!retrieval || !['OK', 'FAILED'].includes(retrieval.status)) {
    throw new Error('retrieval.status must be OK or FAILED');
  }
  if (!Number.isFinite(Date.parse(retrieval.retrieved_at_utc || ''))) {
    throw new Error('retrieval.retrieved_at_utc must be a parseable instant');
  }
  if (!Number.isFinite(Date.parse(generatedAtUtc || ''))) {
    throw new Error('generatedAtUtc must be a parseable instant');
  }
  const scoped = restrictInitialReleaseToWindow({ initialRelease, window: range });
  if (!scoped.observations.length) {
    throw new Error(`ALFRED returned no DGS2 release inside ${range.start}..${range.end}`);
  }
  if (!vintageMatrix || !Array.isArray(vintageMatrix.observations) || !vintageMatrix.observations.length) {
    throw new Error('the ALFRED vintage matrix is empty');
  }
  if (!nonEmpty(initialRelease.request && initialRelease.request.url)) {
    throw new Error('initialRelease.request.url is required');
  }

  const { rows, warnings } = slice.buildObservationRows({ definition, initialRelease: scoped, vintageMatrix });
  const releasedInWindow = rows.filter(row =>
    row.release_at_utc && row.release_at_utc.slice(0, 10) >= range.start).length;
  const payloadSha256 = payloadSha256Of({ initialRelease: scoped, vintageMatrix });
  const sourceUri = initialRelease.request.url;
  const matrixSourceUri = vintageMatrix.request ? vintageMatrix.request.url : null;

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
    generatedAtUtc,
    sourceManifestId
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
    metadata: extraMetadata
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
    realtimeEnd: scoped.realtime_end,
    vintageColumns: vintageMatrix.vintage_columns || [],
    vintageDates: (vintageMatrix.vintage_columns || [])
      .map(column => slice.vintageColumnToDate(column, definition.component.series_key))
      .sort(),
    initialRowCount: initialRelease.observations.length,
    scopedRowCount: scoped.observations.length,
    releasedInWindow,
    payloadSha256
  };
}



module.exports = {
  OBSERVATION_LEAD_DAYS,
  REALTIME_END_PLACEHOLDER,
  alfredRequestPlan,
  alfredRequestQueries,
  bindVintageEnd,
  buildSliceArtifacts,
  payloadSha256Of,
  requireWindow,
  restrictInitialReleaseToWindow,
  shiftIsoDate
};
