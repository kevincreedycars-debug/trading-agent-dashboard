'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const fred = require('../lib/data_gatherer_adapters/fred');
const treasury = require('../lib/data_gatherer_adapters/treasury');
const forexFactory = require('../lib/data_gatherer_adapters/forex_factory');
const dxyGuard = require('../lib/data_gatherer_adapters/dxy_guard');

function response(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => body
  };
}

function officialDxySource(overrides = {}) {
  return {
    publisher: 'ICE Data Indices, LLC',
    instrument_kind: 'cash_index',
    official_cash_dxy: true,
    index_name: 'U.S. Dollar Index',
    methodology_version: '2026-01',
    stamp_convention: 'publisher timestamp, recorded with UTC offset',
    licence_or_entitlement: 'ICE Data Indices entitlement',
    history_available: true,
    ...overrides
  };
}

test('FRED metadata and observations are normalized and the key is redacted', async () => {
  const calls = [];
  const fetchImpl = async url => {
    calls.push(String(url));
    if (String(url).includes('/series/release')) {
      return response(JSON.stringify({ releases: [{ id: 18, name: 'H.15 Selected Interest Rates', press_release: true }] }));
    }
    return response(JSON.stringify({
      seriess: [{
        id: 'DGS10',
        title: 'Market Yield on U.S. Treasury Securities at 10-Year Constant Maturity',
        units: 'Percent',
        frequency: 'Daily',
        seasonal_adjustment: 'Not Seasonally Adjusted',
        observation_start: '1962-01-02',
        observation_end: '2026-11-27',
        last_updated: '2026-11-30 15:17:00-06',
        realtime_start: '2026-11-30',
        realtime_end: '2026-11-30',
        notes: 'H.15 Statistical Release'
      }]
    }));
  };

  const metadata = await fred.fetchSeriesMetadata({ seriesId: 'DGS10', apiKey: 'secret', fetchImpl });
  assert.equal(metadata.series.id, 'DGS10');
  assert.equal(metadata.source.release.name, 'H.15 Selected Interest Rates');
  assert.ok(metadata.request.url.includes('api_key=%5BREDACTED%5D'));
  assert.ok(!metadata.request.url.includes('secret'));
  assert.equal(calls.length, 2);

  const observations = await fred.fetchObservations({
    seriesId: 'DGS10',
    apiKey: 'secret',
    observationStart: '2026-11-25',
    observationEnd: '2026-11-27',
    fetchImpl: async () => response(JSON.stringify({
      realtime_start: '2026-11-30',
      realtime_end: '2026-11-30',
      observations: [
        { date: '2026-11-25', value: '4.01', realtime_start: '2026-11-30', realtime_end: '2026-11-30' },
        { date: '2026-11-26', value: '.', realtime_start: '2026-11-30', realtime_end: '2026-11-30' }
      ]
    }))
  });
  assert.equal(observations.observations[0].value, 4.01);
  assert.equal(observations.observations[1].value, null);
});

test('ALFRED vintage matrix exposes one column per vintage date', async () => {
  const result = await fred.fetchVintageMatrix({
    seriesId: 'DGS10',
    apiKey: 'secret',
    observationStart: '2024-01-02',
    observationEnd: '2024-01-02',
    realtimeStart: '2024-01-01',
    realtimeEnd: '2024-01-10',
    fetchImpl: async () => response(JSON.stringify({
      realtime_start: '2024-01-01',
      realtime_end: '2024-01-10',
      observations: [{ date: '2024-01-02', DGS10_20240103: '3.95', DGS10_20240104: '3.96', DGS10_20240105: '.' }]
    }))
  });
  assert.deepEqual(result.vintage_columns, ['DGS10_20240103', 'DGS10_20240104', 'DGS10_20240105']);
  assert.equal(result.observations[0].values.DGS10_20240104, 3.96);
  // The numeric view normalizes a "." cell to null, the raw view keeps it verifiable.
  assert.equal(result.observations[0].values.DGS10_20240105, null);
  assert.equal(result.observations[0].raw_values.DGS10_20240105, '.');
  assert.equal(result.observations[0].raw_values.DGS10_20240104, '3.96');
});

test('ALFRED initial-release rows keep the first vintage and a "." source null', async () => {
  const calls = [];
  const result = await fred.fetchInitialReleaseObservations({
    seriesId: 'DGS2',
    apiKey: 'secret',
    observationStart: '2026-11-20',
    observationEnd: '2026-11-27',
    realtimeStart: '2026-11-23',
    realtimeEnd: '2026-12-01',
    fetchImpl: async url => {
      calls.push(String(url));
      return response(JSON.stringify({
        realtime_start: '2026-11-23',
        realtime_end: '2026-12-01',
        observations: [
          { date: '2026-11-20', value: '4.63', realtime_start: '2026-11-23', realtime_end: '2026-11-23' },
          { date: '2026-11-26', value: '.', realtime_start: '2026-11-30', realtime_end: '2026-12-01' }
        ]
      }));
    }
  });

  assert.equal(calls.length, 1);
  assert.ok(calls[0].includes('output_type=4'));
  assert.ok(calls[0].includes('observation_start=2026-11-20'));
  assert.ok(calls[0].includes('observation_end=2026-11-27'));
  assert.ok(calls[0].includes('realtime_start=2026-11-23'));
  assert.ok(!result.request.url.includes('secret'));
  assert.equal(result.source.series_id, 'DGS2');
  assert.equal(result.realtime_start, '2026-11-23');
  assert.deepEqual(result.observations[0], {
    date: '2026-11-20',
    value: 4.63,
    raw_value: '4.63',
    release_date: '2026-11-23',
    vintage_end: '2026-11-23'
  });
  assert.equal(result.observations[1].value, null);
  assert.equal(result.observations[1].raw_value, '.');
  assert.equal(result.observations[1].release_date, '2026-11-30');

  await assert.rejects(
    () => fred.fetchInitialReleaseObservations({ seriesId: 'DGS2', apiKey: 'secret', fetchImpl: async () => response('denied', 500) }),
    /FRED HTTP 500/
  );
  await assert.rejects(
    () => fred.fetchInitialReleaseObservations({ seriesId: 'DGS2', apiKey: '', fetchImpl: async () => response('{}') }),
    /FRED_API_KEY is required/
  );
  await assert.rejects(
    () => fred.fetchInitialReleaseObservations({ seriesId: '', apiKey: 'secret', fetchImpl: async () => response('{}') }),
    /seriesId is required/
  );
});


test('Treasury CSV parsing preserves quoted headers and values', async () => {
  const parsed = treasury.parseCsv('Date,"1 Mo","2 Mo"\n11/27/2026,4.10,4.05\n');
  assert.deepEqual(parsed.columns, ['Date', '1 Mo', '2 Mo']);
  assert.equal(parsed.rows[0]['1 Mo'], '4.10');

  const result = await treasury.fetchDailyYieldCurve({
    year: 2026,
    fetchImpl: async () => response('Date,"1 Mo","2 Mo"\n11/27/2026,4.10,4.05\n')
  });
  assert.equal(result.source.publisher, 'U.S. Department of the Treasury');
  assert.equal(result.row_count, 1);
  assert.equal(result.first_row['2 Mo'], '4.05');
});

test('Forex Factory reports a missing subscription as a subscription failure', async () => {
  await assert.rejects(
    () => forexFactory.fetchCalendarDay({
      date: '2024-01-11',
      apiKey: 'secret',
      fetchImpl: async () => response('{"message":"You are not subscribed to this API."}', 403)
    }),
    error => {
      assert.equal(error.status, 403);
      assert.equal(error.subscriptionFailure, true);
      assert.ok(error.message.includes('not subscribed'));
      return true;
    }
  );
});

test('Forex Factory normalizes a bounded one-day calendar response', async () => {
  const result = await forexFactory.fetchCalendarDay({
    date: '2024-01-11',
    apiKey: 'secret',
    fetchImpl: async () => response(JSON.stringify([{
      id: 'fixture-cpi',
      currency: 'USD',
      name: 'Inflation Rate MoM',
      date: '2024-01-11',
      time: '8:30am',
      impact: 'High',
      actual: '0.3%',
      forecast: '0.2%',
      previous: '0.1%'
    }]))
  });
  assert.equal(result.raw_item_count, 1);
  assert.equal(result.normalized_rows.length, 1);
  assert.equal(result.normalized_rows[0].event_key, 'CPI_MOM');
  assert.equal(result.normalized_rows[0].forecast_numeric, 0.2);
  assert.equal(result.source.publisher, 'Forex Factory via RapidAPI');
  assert.ok(!result.request.url.includes('secret'));
});

test('the official DXY guard rejects broker, futures and broad-dollar proxies', () => {
  assert.deepEqual(dxyGuard.validateOfficialDxySource(officialDxySource()), []);

  const brokerErrors = dxyGuard.validateOfficialDxySource(officialDxySource({
    publisher: 'FTMO Global Markets Ltd',
    instrument_kind: 'broker_cfd',
    official_cash_dxy: false,
    index_name: 'DXY.cash',
    licence_or_entitlement: ''
  }));
  assert.ok(brokerErrors.some(error => error.includes('publisher must be ICE Data Indices')));
  assert.ok(brokerErrors.some(error => error.includes('instrument_kind must be cash_index')));
  assert.ok(brokerErrors.some(error => error.includes('official_cash_dxy must be true')));

  const futuresErrors = dxyGuard.validateOfficialDxySource(officialDxySource({
    instrument_kind: 'futures',
    index_name: 'US Dollar Index Futures DX'
  }));
  assert.ok(futuresErrors.some(error => error.includes('instrument_kind must be cash_index')));

  const broadErrors = dxyGuard.validateOfficialDxySource(officialDxySource({
    publisher: 'Federal Reserve Board',
    instrument_kind: 'trade_weighted_index',
    official_cash_dxy: false,
    index_name: 'Nominal Broad U.S. Dollar Index (DTWEXBGS)'
  }));
  assert.ok(broadErrors.some(error => error.includes('publisher must be ICE Data Indices')));
  assert.ok(broadErrors.some(error => error.includes('official_cash_dxy must be true')));
});

// The n8n workflow lets the HTTP Request nodes fetch and then calls these normalizers directly, so
// the pure normalizer and the fetching adapter must agree byte for byte.
test('the ALFRED initial-release normalizer matches the fetching adapter', async () => {
  const body = {
    realtime_start: '2026-11-23',
    realtime_end: '2026-11-30',
    observations: [
      { date: '2026-11-20', value: '4.63', realtime_start: '2026-11-23', realtime_end: '2026-11-30' },
      { date: '2026-11-25', value: '.', realtime_start: '2026-11-27', realtime_end: '2026-11-30' }
    ]
  };
  const fetched = await fred.fetchInitialReleaseObservations({
    seriesId: 'DGS2',
    apiKey: 'secret',
    observationStart: '2026-11-16',
    observationEnd: '2026-11-30',
    realtimeStart: '2026-11-23',
    realtimeEnd: '2026-11-30',
    fetchImpl: async () => response(JSON.stringify(body))
  });
  const normalized = fred.normalizeInitialReleasePayload(body, { seriesId: 'DGS2' });
  assert.deepEqual(fetched.observations, normalized.observations);
  assert.equal(fetched.realtime_end, '2026-11-30');
  assert.equal(fetched.observations[1].value, null);
  assert.equal(fetched.observations[1].raw_value, '.');
  assert.equal(fetched.observations[1].release_date, '2026-11-27');
  assert.ok(fetched.request.url.includes('output_type=4'));
  assert.ok(fetched.request.url.includes('api_key=%5BREDACTED%5D'));
  assert.ok(!JSON.stringify(fetched).includes('secret'));
});

test('the ALFRED vintage-matrix normalizer matches the fetching adapter', async () => {
  const body = {
    realtime_start: '2026-11-23',
    realtime_end: '2026-11-30',
    observations: [
      { date: '2026-11-20', DGS2_20261123: '4.63', DGS2_20261130: '4.70' },
      { date: '2026-11-25', DGS2_20261123: '.', DGS2_20261130: '4.61' }
    ]
  };
  const fetched = await fred.fetchVintageMatrix({
    seriesId: 'DGS2',
    apiKey: 'secret',
    observationStart: '2026-11-16',
    observationEnd: '2026-11-30',
    realtimeStart: '2026-11-23',
    realtimeEnd: '2026-11-30',
    fetchImpl: async () => response(JSON.stringify(body))
  });
  const normalized = fred.normalizeVintageMatrixPayload(body, { seriesId: 'DGS2' });
  assert.deepEqual(fetched.observations, normalized.observations);
  assert.deepEqual(fetched.vintage_columns, ['DGS2_20261123', 'DGS2_20261130']);
  assert.equal(fetched.observations[1].values.DGS2_20261123, null);
  assert.equal(fetched.observations[1].raw_values.DGS2_20261123, '.');
  assert.ok(fetched.request.url.includes('output_type=2'));
});

test('the ALFRED normalizers refuse a missing series id and a non-object body', () => {
  assert.throws(() => fred.normalizeInitialReleasePayload({ observations: [] }, {}), /seriesId is required/);
  assert.throws(() => fred.normalizeVintageMatrixPayload(null, { seriesId: 'DGS2' }), /must be an object/);
  assert.deepEqual(
    fred.normalizeInitialReleasePayload({ observations: [] }, { seriesId: 'DGS2' }).observations,
    []
  );
  assert.deepEqual(
    fred.normalizeVintageMatrixPayload({ observations: [] }, { seriesId: 'DGS2' }).vintage_columns,
    []
  );
});

