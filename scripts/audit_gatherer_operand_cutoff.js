'use strict';

// Read-only audit: does the declared six-observation transform read operands that were actually
// published by the session's 05:00 Europe/London cutoff?
//
//   rule A (the pre-repair exporter rule): operand.date <= session_date
//   rule B (the rule the package builder enforces, and the one the exporter now applies):
//          operand.release_at_utc <= the session's input cutoff
//
// The repair of 2026-12-06 replaced A with B in scripts/export_engine_input_dataset.js; this script
// keeps both so the size of the divergence stays measurable against stored data. It is also the
// whole-set guard that no unit test can be: it checks the exporter's own output against rule B for
// every stored session, and reports the count as "departs from rule B".
//
// It prints dates, counts and digests only. No source value is printed, nothing is written, and the
// only network call is the read-only GET of the stored packages.

const gatherer = require('./run_data_gatherer_dgs2_first_slice');
const exportInput = require('./export_engine_input_dataset');
const { sessionInputCutoffAtUtc } = require('../lib/data_gatherer_first_slice/session_package');

const MIN = exportInput.ENGINE_DECLARED.min_operands;

function ruleA(pool, sessionDate) {
  // The rule the exporter used before the repair: availability by observation date only.
  const usable = pool
    .filter((row) => row && typeof row.value === 'number' && Number.isFinite(row.value))
    .filter((row) => String(row.date) <= String(sessionDate))
    .sort((left, right) => String(left.date).localeCompare(String(right.date)));
  return usable.slice(Math.max(0, usable.length - MIN)).map((row) => row.date);
}

function ruleB(pool, sessionDate) {
  const cutoffMs = Date.parse(sessionInputCutoffAtUtc(sessionDate));
  const usable = pool
    .filter((row) => row && typeof row.value === 'number' && Number.isFinite(row.value))
    .filter((row) => row.release_at_utc && Number.isFinite(Date.parse(row.release_at_utc)))
    .filter((row) => Date.parse(row.release_at_utc) <= cutoffMs)
    .sort((left, right) => String(left.date).localeCompare(String(right.date)));
  return usable.slice(Math.max(0, usable.length - MIN)).map((row) => row.date);
}

async function main() {
  const definition = gatherer.readDefinition();
  const rows = await exportInput.fetchStoredPackages({
    window: gatherer.FULL_WINDOW,
    definition,
    component: definition.component,
    packageVersion: gatherer.FULL_WINDOW_PACKAGE_VERSION
  });

  console.log('stored packages:', rows.length,
    'version(s)', JSON.stringify([...new Set(rows.map((r) => r.package_version))]));
  console.log('first session:', rows[0].session_date, 'last session:', rows[rows.length - 1].session_date);

  let sameDateSelected = 0;
  const shortA = [];
  const shortB = [];
  const mismatched = [];
  const countsB = new Map();
  let identical = 0;
  const identicalDates = [];
  const exporterDrift = [];
  let shiftedByOne = 0;
  const shiftedMore = [];
  let poolMin = null;
  let poolMax = null;

  for (const row of rows) {
    const document = row.package && typeof row.package === 'object' ? row.package : {};
    const pool = Array.isArray(document.observations) ? document.observations : [];
    const selected = document.package && document.package.value ? document.package.value : null;

    for (const obs of pool) {
      if (!poolMin || obs.date < poolMin) poolMin = obs.date;
      if (!poolMax || obs.date > poolMax) poolMax = obs.date;
    }
    if (selected && selected.date >= row.session_date) sameDateSelected += 1;

    const a = ruleA(pool, row.session_date);
    const b = ruleB(pool, row.session_date);
    const fromExporter = exportInput
      .operandsFor(pool, row.session_date)
      .map((operand) => String(operand.vintage).replace('first-publication:', ''));
    if (fromExporter.length !== b.length || fromExporter.some((date, index) => date !== b[index])) {
      exporterDrift.push(row.session_date);
    }
    if (a.length < MIN) shortA.push([row.session_date, a.length]);
    if (b.length < MIN) shortB.push([row.session_date, b.length, selected ? selected.date : null, b.join('|')]);
    if (a.length >= MIN && b.length >= MIN && a.join('|') === b.join('|')) {
      identical += 1;
      identicalDates.push(row.session_date);
    } else if (a.length >= MIN && b.length >= MIN) {
      mismatched.push([row.session_date, a[0], a[a.length - 1], b[0], b[b.length - 1]]);
      const onlyA = a.filter((date) => !b.includes(date)).length;
      const onlyB = b.filter((date) => !a.includes(date)).length;
      if (onlyA === 1 && onlyB === 1) shiftedByOne += 1;
      else shiftedMore.push([row.session_date, onlyA, onlyB]);
    }
    countsB.set(b.length, (countsB.get(b.length) || 0) + 1);
  }

  console.log('observation pool carried by a package:', poolMin, '..', poolMax);
  console.log('sessions whose selected level is dated on or after the session date (cutoff leak):', sameDateSelected);
  console.log('rule A (date <= session): sessions short of', MIN, '=', shortA.length, JSON.stringify(shortA.slice(0, 8)));
  console.log('rule B (released by cutoff): sessions short of', MIN, '=', shortB.length);
  for (const entry of shortB.slice(0, 12)) console.log('  short:', entry[0], 'operands', entry[1], 'selected level dated', entry[2], 'dates', entry[3]);
  console.log('rule B operand-count distribution:', JSON.stringify([...countsB.entries()].sort((x, y) => x[0] - y[0])));
  console.log('sessions where A and B name the same six dates:', identical, 'of', rows.length);
  console.log('sessions where A and B differ:', mismatched.length);
  for (const entry of mismatched.slice(0, 6)) {
    console.log('  differs:', entry[0], 'A', entry[1], '..', entry[2], 'B', entry[3], '..', entry[4]);
  }
  for (const entry of identicalDates.slice(0, 6)) console.log('  same:', entry);
  console.log('sessions where the repaired exporter (operandsFor) departs from rule B:', exporterDrift.length,
    JSON.stringify(exporterDrift.slice(0, 6)));
  console.log('of the differing sessions, how many swap exactly one observation at each end:', shiftedByOne,
    'of', mismatched.length);
  console.log('differing sessions that swap more than one (session, only-in-A, only-in-B):',
    JSON.stringify(shiftedMore));

  // What the first two sessions would need to reach six operands under rule B.
  const first = rows[0];
  const pool = first.package.observations || [];
  const known = new Set(pool.map((row) => row.date));
  const cutoff = sessionInputCutoffAtUtc(first.session_date);
  console.log('first session:', first.session_date, 'cutoff', cutoff,
    'rule B dates', ruleB(pool, first.session_date).join(','), 'has', ruleB(pool, first.session_date).length);
  console.log('earliest observation date in the carried pool:', poolMin);
  console.log('rules A and B are equal only when the pool already lacks the session-date observation;',
    'count of packages carrying an observation dated the session date:',
    rows.filter((row) => (row.package.observations || []).some((obs) => obs.date === row.session_date)).length);
  console.log('known observation dates before 2024-12-02:', [...known].filter((d) => d < '2024-12-02').sort().join(','));
}

main().catch((error) => {
  console.error(error.stack || String(error));
  process.exitCode = 1;
});
