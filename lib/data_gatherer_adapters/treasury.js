'use strict';

// Read-only official U.S. Treasury daily yield-curve adapter. The Treasury CSV is the publisher's
// own file; this module parses it and returns rows. It performs no database write.

const TREASURY_CSV_BASE =
  'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv';

function buildDailyYieldCurveUrl({ year, type = 'daily_treasury_yield_curve' } = {}) {
  if (!Number.isInteger(Number(year)) || Number(year) < 1990) {
    throw new Error('year must be a four-digit year');
  }
  const url = new URL(`${TREASURY_CSV_BASE}/${Number(year)}/all`);
  url.searchParams.set('type', type);
  url.searchParams.set('field_tdr_date_value', String(Number(year)));
  url.searchParams.set('page', '1');
  url.searchParams.set('_format', 'csv');
  return url;
}

function parseCsvLine(line) {
  const fields = [];
  let current = '';
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"') {
      if (quoted && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === ',' && !quoted) {
      fields.push(current);
      current = '';
    } else {
      current += character;
    }
  }
  fields.push(current);
  return fields.map(value => value.trim());
}

function parseCsv(text) {
  const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).filter(line => line.trim());
  if (!lines.length) return { columns: [], rows: [] };
  const columns = parseCsvLine(lines[0]);
  const rows = lines.slice(1).map(line => {
    const values = parseCsvLine(line);
    return Object.fromEntries(columns.map((column, index) => [column, values[index] ?? null]));
  });
  return { columns, rows };
}

async function fetchDailyYieldCurve({ year, type, fetchImpl = fetch } = {}) {
  const url = buildDailyYieldCurveUrl({ year, type });
  const response = await fetchImpl(url);
  const body = await response.text();
  if (!response.ok) {
    throw new Error(`U.S. Treasury HTTP ${response.status} for ${url}: ${body.slice(0, 300)}`);
  }
  const parsed = parseCsv(body);
  return {
    source: {
      publisher: 'U.S. Department of the Treasury',
      dataset: type || 'daily_treasury_yield_curve',
      url: url.toString()
    },
    request: { url: url.toString(), retrieved_at_utc: new Date().toISOString() },
    columns: parsed.columns,
    rows: parsed.rows,
    row_count: parsed.rows.length,
    first_row: parsed.rows[0] || null,
    last_row: parsed.rows[parsed.rows.length - 1] || null
  };
}

module.exports = {
  buildDailyYieldCurveUrl,
  fetchDailyYieldCurve,
  parseCsv,
  parseCsvLine
};
