'use strict';

// Read-only Forex Factory calendar adapter using the repository's existing RapidAPI path.
// It makes one bounded request for one date and never writes the warehouse. A 403 is reported as a
// subscription failure, not as an empty calendar.

const {
  buildDailyUrl,
  normalizeDailyPayload
} = require('../../backtester/importers/usd_events/import_usd_events');

const DEFAULT_HOST = 'forex-factory-scraper1.p.rapidapi.com';
const DEFAULT_TIMEZONE = 'GMT-06:00 Central Time (US & Canada)';
const DEFAULT_TIME_FORMAT = '12h';
const DEFAULT_CURRENCY = 'USD';

function clean(value) {
  return typeof value === 'string' ? value.trim() : '';
}

async function fetchCalendarDay({
  date,
  apiKey,
  host = DEFAULT_HOST,
  timezone = DEFAULT_TIMEZONE,
  timeFormat = DEFAULT_TIME_FORMAT,
  currency = DEFAULT_CURRENCY,
  fetchImpl = fetch
} = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) throw new Error('date must be YYYY-MM-DD');
  if (!clean(apiKey)) throw new Error('RAPIDAPI_KEY is required');

  const url = buildDailyUrl(date, { host, currency, timezone, timeFormat });
  const response = await fetchImpl(url, {
    headers: {
      'Content-Type': 'application/json',
      'x-rapidapi-host': host,
      'x-rapidapi-key': apiKey
    }
  });
  const body = await response.text();
  if (!response.ok) {
    const subscriptionFailure = response.status === 403 && /not subscribed/i.test(body);
    const error = new Error(
      `Forex Factory HTTP ${response.status} for ${date}: ${body.slice(0, 300)}`
    );
    error.status = response.status;
    error.subscriptionFailure = subscriptionFailure;
    throw error;
  }

  let payload;
  try {
    payload = JSON.parse(body);
  } catch (error) {
    throw new Error(`Forex Factory returned non-JSON for ${date}: ${body.slice(0, 300)}`);
  }
  const rows = normalizeDailyPayload(date, payload, { currency, timezone });
  return {
    source: {
      publisher: 'Forex Factory via RapidAPI',
      host,
      currency,
      timezone,
      time_format: timeFormat,
      note: 'calendar vendor, not an official statistical agency'
    },
    request: { url: url.toString(), date, retrieved_at_utc: new Date().toISOString() },
    raw_item_count: Array.isArray(payload) ? payload.length : Array.isArray(payload.value) ? payload.value.length : 0,
    normalized_rows: rows
  };
}

module.exports = {
  DEFAULT_HOST,
  DEFAULT_TIMEZONE,
  DEFAULT_TIME_FORMAT,
  fetchCalendarDay
};
