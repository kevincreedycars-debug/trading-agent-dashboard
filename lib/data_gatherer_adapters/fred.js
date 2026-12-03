'use strict';

// Read-only FRED / ALFRED adapter. It performs one bounded request per call, never writes a file,
// never writes a database row and never invents a value for a missing observation.

const FRED_BASE = 'https://api.stlouisfed.org/fred';

function nonEmpty(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function requireApiKey(apiKey) {
  if (!nonEmpty(apiKey)) throw new Error('FRED_API_KEY is required');
  return apiKey;
}

function buildUrl(path, params, apiKey) {
  const url = new URL(`${FRED_BASE}/${path.replace(/^\//, '')}`);
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    url.searchParams.set(key, String(value));
  }
  url.searchParams.set('api_key', requireApiKey(apiKey));
  url.searchParams.set('file_type', 'json');
  return url;
}

function sanitizeUrl(rawUrl) {
  const url = new URL(String(rawUrl));
  if (url.searchParams.has('api_key')) url.searchParams.set('api_key', '[REDACTED]');
  return url.toString();
}

async function fetchJson(url, fetchImpl) {
  const response = await fetchImpl(url);
  const body = await response.text();
  if (!response.ok) {
    throw new Error(`FRED HTTP ${response.status} for ${sanitizeUrl(url)}: ${body.slice(0, 300)}`);
  }
  return JSON.parse(body);
}

function normalizeValue(value) {
  if (value === '.' || value === '' || value === null || value === undefined) return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function requirePayload(payload, label) {
  if (!payload || typeof payload !== 'object') throw new Error(`the ALFRED ${label} payload must be an object`);
  return payload;
}

// Pure normalizers: the same functions back the HTTP fetch below and the n8n workflow, where the
// HTTP Request node has already produced the body and only the mapping is missing.
function normalizeInitialReleasePayload(payload, { seriesId, request = null } = {}) {
  if (!nonEmpty(seriesId)) throw new Error('seriesId is required');
  const body = requirePayload(payload, 'initial-release');
  return {
    source: { publisher: 'Federal Reserve Bank of St. Louis (ALFRED)', series_id: seriesId },
    request,
    realtime_start: body.realtime_start || null,
    realtime_end: body.realtime_end || null,
    observations: (body.observations || []).map(row => ({
      date: row.date,
      value: normalizeValue(row.value),
      raw_value: row.value === undefined ? null : row.value,
      release_date: row.realtime_start || null,
      vintage_end: row.realtime_end || null
    }))
  };
}

function normalizeVintageMatrixPayload(payload, { seriesId, request = null } = {}) {
  if (!nonEmpty(seriesId)) throw new Error('seriesId is required');
  const body = requirePayload(payload, 'vintage-matrix');
  const rows = body.observations || [];
  const cells = row => Object.entries(row).filter(([key]) => key.startsWith(`${seriesId}_`));
  return {
    source: { publisher: 'Federal Reserve Bank of St. Louis (ALFRED)', series_id: seriesId },
    request,
    realtime_start: body.realtime_start || null,
    realtime_end: body.realtime_end || null,
    vintage_columns: Object.keys(rows[0] || {}).filter(key => key.startsWith(`${seriesId}_`)),
    observations: rows.map(row => ({
      date: row.date,
      values: Object.fromEntries(cells(row).map(([key, value]) => [key, normalizeValue(value)])),
      raw_values: Object.fromEntries(cells(row).map(([key, value]) => [key, value === undefined ? null : value]))
    }))
  };
}

async function fetchSeriesMetadata({ seriesId, apiKey, fetchImpl = fetch } = {}) {
  if (!nonEmpty(seriesId)) throw new Error('seriesId is required');
  const seriesUrl = buildUrl('series', { series_id: seriesId }, apiKey);
  const releaseUrl = buildUrl('series/release', { series_id: seriesId }, apiKey);
  const [seriesPayload, releasePayload] = await Promise.all([
    fetchJson(seriesUrl, fetchImpl),
    fetchJson(releaseUrl, fetchImpl)
  ]);
  const series = (seriesPayload.seriess || seriesPayload.series || [])[0] || null;
  if (!series) throw new Error(`FRED returned no series metadata for ${seriesId}`);
  const release = (releasePayload.releases || [])[0] || null;
  return {
    source: {
      publisher: 'Federal Reserve Bank of St. Louis (FRED)',
      redistributor: 'FRED',
      release: release ? { id: release.id, name: release.name, press_release: release.press_release } : null
    },
    series: {
      id: series.id,
      title: series.title,
      units: series.units,
      frequency: series.frequency,
      seasonal_adjustment: series.seasonal_adjustment,
      observation_start: series.observation_start,
      observation_end: series.observation_end,
      last_updated: series.last_updated,
      realtime_start: series.realtime_start,
      realtime_end: series.realtime_end,
      notes: series.notes || null
    },
    request: { url: sanitizeUrl(seriesUrl), retrieved_at_utc: new Date().toISOString() }
  };
}

async function fetchObservations({
  seriesId,
  apiKey,
  observationStart,
  observationEnd,
  realtimeStart,
  realtimeEnd,
  limit,
  sortOrder = 'asc',
  fetchImpl = fetch
} = {}) {
  if (!nonEmpty(seriesId)) throw new Error('seriesId is required');
  const url = buildUrl('series/observations', {
    series_id: seriesId,
    observation_start: observationStart,
    observation_end: observationEnd,
    realtime_start: realtimeStart,
    realtime_end: realtimeEnd,
    sort_order: sortOrder,
    limit
  }, apiKey);
  const payload = await fetchJson(url, fetchImpl);
  return {
    source: { publisher: 'Federal Reserve Bank of St. Louis (FRED)', series_id: seriesId },
    request: { url: sanitizeUrl(url), retrieved_at_utc: new Date().toISOString() },
    realtime_start: payload.realtime_start || null,
    realtime_end: payload.realtime_end || null,
    observations: (payload.observations || []).map(row => ({
      date: row.date,
      value: normalizeValue(row.value),
      raw_value: row.value,
      realtime_start: row.realtime_start || null,
      realtime_end: row.realtime_end || null
    }))
  };
}


async function fetchVintageDates({
  seriesId,
  apiKey,
  limit = 5,
  sortOrder = 'desc',
  realtimeEnd,
  fetchImpl = fetch
} = {}) {
  if (!nonEmpty(seriesId)) throw new Error('seriesId is required');
  // realtime_end bounds the answer to the vintages that existed at that date. Without it ALFRED
  // answers from the newest vintage backwards, which is not the question a cutoff-bound slice asks.
  const url = buildUrl(
    'series/vintagedates',
    { series_id: seriesId, sort_order: sortOrder, limit, realtime_end: realtimeEnd },
    apiKey
  );
  const payload = await fetchJson(url, fetchImpl);
  return {
    source: { publisher: 'Federal Reserve Bank of St. Louis (ALFRED)', series_id: seriesId },
    request: { url: sanitizeUrl(url), retrieved_at_utc: new Date().toISOString() },
    count: payload.count,
    vintage_dates: payload.vintage_dates || []
  };
}

async function fetchVintageMatrix({
  seriesId,
  apiKey,
  observationStart,
  observationEnd,
  realtimeStart,
  realtimeEnd,
  fetchImpl = fetch
} = {}) {
  if (!nonEmpty(seriesId)) throw new Error('seriesId is required');
  const url = buildUrl('series/observations', {
    series_id: seriesId,
    observation_start: observationStart,
    observation_end: observationEnd,
    realtime_start: realtimeStart,
    realtime_end: realtimeEnd,
    output_type: 2
  }, apiKey);
  const payload = await fetchJson(url, fetchImpl);
  return normalizeVintageMatrixPayload(payload, {
    seriesId,
    request: { url: sanitizeUrl(url), retrieved_at_utc: new Date().toISOString() }
  });
}

// ALFRED output_type=4 returns the initial release of every observation only.
// Each row's realtime_start is the first vintage date in which the value exists, which is the
// availability evidence the first slice is allowed to use. The raw string is preserved so that a
// "." is stored as a source null instead of being silently dropped.
async function fetchInitialReleaseObservations({
  seriesId,
  apiKey,
  observationStart,
  observationEnd,
  realtimeStart,
  realtimeEnd,
  fetchImpl = fetch
} = {}) {
  if (!nonEmpty(seriesId)) throw new Error('seriesId is required');
  const url = buildUrl('series/observations', {
    series_id: seriesId,
    observation_start: observationStart,
    observation_end: observationEnd,
    realtime_start: realtimeStart,
    realtime_end: realtimeEnd,
    output_type: 4
  }, apiKey);
  const payload = await fetchJson(url, fetchImpl);
  return normalizeInitialReleasePayload(payload, {
    seriesId,
    request: { url: sanitizeUrl(url), retrieved_at_utc: new Date().toISOString() }
  });
}

module.exports = {
  buildUrl,
  fetchInitialReleaseObservations,
  fetchObservations,
  fetchSeriesMetadata,
  fetchVintageDates,
  fetchVintageMatrix,
  normalizeInitialReleasePayload,
  normalizeValue,
  normalizeVintageMatrixPayload,
  sanitizeUrl
};
