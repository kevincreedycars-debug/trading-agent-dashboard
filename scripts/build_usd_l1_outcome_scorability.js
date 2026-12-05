#!/usr/bin/env node
'use strict';

// Which of the 35 declared sessions each market can actually be scored on, and why the rest cannot.
//
// The fetch record says 35 start candles and 27 end candles. This rebuild audits the same tapes against the endpoint
// rule the proposal's own transforms need (the close of the bar that closes into the boundary), and states the
// number per market, the reason for every absence, and the one session on which the two rules disagree.

const fs = require('node:fs');
const path = require('node:path');

const {
  REASONS,
  HOUR_MS,
  sessionWindows,
  readTape,
  auditMarket,
  crossMarket
} = require('../lib/layer1_backtesting/outcome_session_scorability');

const ROOT = path.join(__dirname, '..');
const read = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), 'utf8'));

const FETCH_RECORD = 'data/usd-layer1-backtester/h1-v1/oanda-outcome-tape-fetch-2026-12-05T16-44-37-234Z.json';
const TAPES = {
  XAU_USD: { tape: 'backtester/tmp/oanda_xau_usd_h1.csv', record_flag: 'xau_usd_candle_at_end' },
  NAS100_USD: { tape: 'backtester/tmp/oanda_nas100_usd_h1.csv', record_flag: null },
  EUR_USD: { tape: 'backtester/tmp/oanda_eur_usd_h1.csv', record_flag: null }
};
const RECORD_FILE = 'data/usd-layer1-backtester/h1-v1/outcome-session-scorability-v1.json';
const DOC_FILE = 'docs/research/usd-session/v2/OUTCOME_SESSION_SCORABILITY_20261205.md';

function build() {
  const fetchRecord = read(FETCH_RECORD);
  const declared = fetchRecord.sessions.map((session) => session.session_start_london).sort();
  const [firstYear, firstMonth, firstDay] = declared[0].split('-').map(Number);
  const lastDate = declared[declared.length - 1].split('-').map(Number);
  const windows = sessionWindows(
    { year: firstYear, month: firstMonth, day: firstDay },
    { year: lastDate[0], month: lastDate[1], day: lastDate[2] }
  );

  // The declared window is the authority on which sessions exist; a mismatch means the two disagree about the
  // calendar and neither count can be trusted.
  const declaredDates = windows.map((window) => window.start_date_london);
  if (declaredDates.length !== declared.length || declaredDates.some((date, index) => date !== declared[index])) {
    throw new Error(`the rebuilt session list (${declaredDates.length}) does not match the fetch record (${declared.length})`);
  }
  // The boundaries are recomputed, not copied: a record that names 05:00 London has to survive an independent clock.
  const boundaryDrift = [];
  for (const session of fetchRecord.sessions) {
    const window = windows.find((candidate) => candidate.start_date_london === session.session_start_london);
    const drifted = window.start_boundary_at_utc !== session.start_boundary_at_utc || window.end_boundary_at_utc !== session.end_boundary_at_utc;
    if (drifted) {
      boundaryDrift.push({
        session_start_london: session.session_start_london,
        record: { start: session.start_boundary_at_utc, end: session.end_boundary_at_utc },
        rebuilt: { start: window.start_boundary_at_utc, end: window.end_boundary_at_utc }
      });
    }
  }
  if (boundaryDrift.length) throw new Error(`${boundaryDrift.length} sessions disagree with a rebuilt London 05:00 clock`);

  const markets = {};
  for (const [name, entry] of Object.entries(TAPES)) {
    markets[name] = auditMarket(readTape(path.join(ROOT, entry.tape)), windows);
  }

  // The one place the two endpoint rules can disagree: the record asks for a bar OPENING at the boundary, this audit
  // asks for the bar that CLOSES into it. On the final session the opening bar lies outside the requested window.
  const reconcile = fetchRecord.sessions
    .map((session) => {
      const ours = markets.XAU_USD.sessions.find((candidate) => candidate.start_date_london === session.session_start_london);
      return {
        session_start_london: session.session_start_london,
        record_end_candle: session.xau_usd_candle_at_end,
        audited_scorable: ours.scorable,
        reason: ours.reason,
        disagree: session.xau_usd_candle_at_end !== ours.scorable
      };
    })
    .filter((row) => row.disagree);

  const scorableDates = markets.XAU_USD.sessions.filter((session) => session.scorable).map((session) => session.start_date_london);
  return {
    schema_version: 'usd-l1-outcome-session-scorability-v1',
    label:
      'Which of the 35 declared outcome sessions each declared market can be scored on, the boundary rule the audit applies, the reason for every absent endpoint, and the nearest disclosed print. Research only: a count of scorable sessions is not an accuracy figure.',
    research_only: true,
    status: 'FOR_REVIEW',
    window: {
      session_start_first: declared[0],
      session_start_last: declared[declared.length - 1],
      declared_sessions: declared.length,
      end_boundary_of_last_session: windows[windows.length - 1].end_boundary_at_utc
    },
    boundary_rule: {
      start_price:
        'the OPEN of the bar timestamped at the start boundary, the first price of the session, known at the boundary',
      endpoint_price:
        'the CLOSE of the bar timestamped one hour before the end boundary, the last price printed before the boundary, known at the boundary',
      no_look_ahead: 'both instants sit at or before the boundary, so no value reads a price printed after the cutoff it is used at',
      nothing_substituted:
        'an absent boundary price is never replaced by the nearest print, by a carry, or by an interpolation; the session is not scorable and says why'
    },
    reasons: REASONS,
    markets,
    cross_market: crossMarket(markets),
    reconciliation_with_the_fetch_record: {
      record: FETCH_RECORD,
      record_sessions_with_a_start_candle: fetchRecord.sessions_with_a_start_candle,
      record_sessions_with_an_end_candle: fetchRecord.sessions_with_an_end_candle,
      record_sessions_with_both_boundaries: fetchRecord.sessions_with_both_boundaries,
      audited_scorable_sessions: scorableDates.length,
      difference: scorableDates.length - fetchRecord.sessions_with_both_boundaries,
      disagreements: reconcile,
      explanation:
        'The record counts a session as having an endpoint when a bar OPENS at the end boundary; this audit counts it when a bar CLOSES into that boundary. The rules agree on every session except the last, whose end boundary is 2026-12-01T05:00Z: the bar opening there is the first bar of the next session and lies outside the requested window, while the bar closing into it (2026-12-01T04:00Z) is inside the tape'
    },
    what_changes_for_scoring: {
      usable_sessions: scorableDates.length,
      unusable_sessions: declared.length - scorableDates.length,
      unusable_dates: declared.filter((date) => !scorableDates.includes(date)),
      still_provisional: [
        'the six-signal and four-family floor stays provisional at this sample size: 28 sessions cannot separate a real edge from noise, and nothing here changes that',
        'confidence stays "Not calibrated": a count of scorable sessions is a data-sufficiency statement, not a calibration'
      ]
    },
    what_this_does_not_establish: [
      'that the 28 scorable sessions arrived at their boundary prices correctly: the tapes are the OANDA H1 cache, and this audit reads their timestamps and completeness flags rather than re-fetching',
      'that the seven absent endpoints could not be reconstructed another way: the nearest print is disclosed for each, hours before the boundary, and is deliberately not used without a decision that changes the session definition',
      'that any market was tradable at these boundaries: a scorable session says a price printed, not that it could have been dealt on'
    ]
  };
}

function renderDoc(record) {
  const cell = (value) => String(value === null || value === undefined ? '' : value).replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
  const lines = [
    '# Which of the 35 outcome sessions can be scored, per market',
    '',
    `window ${record.window.session_start_first} to ${record.window.session_start_last} · research only · \`${record.status}\` · rebuilt from the cached H1 tapes and the fetch record`,
    '',
    'A session is scorable when both of its boundary prices exist. The start price is the **open** of the bar',
    'timestamped at the start boundary. The endpoint price is the **close** of the bar timestamped one hour before the',
    'end boundary, because that is the bar that closes into the boundary. Both instants sit at or before the boundary,',
    'so neither reads a price printed after the cutoff it is used at.',
    '',
    'Nothing is substituted for an absent price: no carry, no interpolation, no nearest print. The nearest print is',
    'disclosed for every absent endpoint so the alternative can be ruled on deliberately, and it is not used here.',
    '',
    '## Per market',
    '',
    '| Market | Declared | Scorable | Not scorable | Reasons | Bars per session (min / median / max) |',
    '| --- | --- | --- | --- | --- | --- |'
  ];
  for (const [name, market] of Object.entries(record.markets)) {
    const reasons = Object.entries(market.by_reason)
      .map(([reason, count]) => `${reason} ${count}`)
      .join(', ');
    const bars = market.bars_per_session;
    lines.push(
      `| \`${name}\` | ${market.declared_sessions} | ${market.scorable_sessions} | ${market.unscorable_sessions} | ${cell(reasons)} | ${bars.min} / ${bars.median} / ${bars.max} |`
    );
  }
  lines.push(
    '',
    `All three markets agree: ${record.cross_market.scorable_in_every_market} sessions are scorable in every market and`,
    `${record.cross_market.not_scorable_everywhere.length} in none. The cross-market set is the intersection, because a date on`,
    'which any leg is unpriced cannot carry a cross-market row.',
    '',
    '## The sessions that cannot be scored, and why',
    '',
    '| Session | Weekday | Reason | Bars in session | XAU/USD nearest print before the endpoint | NAS100 nearest print | EUR/USD nearest print |',
    '| --- | --- | --- | --- | --- | --- | --- |'
  );
  const absent = record.markets.XAU_USD.sessions.filter((session) => !session.scorable);
  for (const session of absent) {
    const nearest = (market) => {
      const row = record.markets[market].sessions.find((candidate) => candidate.start_date_london === session.start_date_london);
      const print = row.nearest_print_before_endpoint;
      return print ? `${print.close} at ${print.bar_at_utc}, ${print.hours_before_endpoint}h earlier` : 'n/a';
    };
    lines.push(
      `| ${session.start_date_london} | ${session.weekday} | \`${session.reason}\` | ${session.bars_in_session} | ${cell(nearest('XAU_USD'))} | ${cell(nearest('NAS100_USD'))} | ${cell(nearest('EUR_USD'))} |`
    );
  }
  lines.push(
    '',
    `Every one of the ${absent.length} is a Friday: the market trades to about 21:00Z on Friday and reopens on Sunday, so`,
    'a Saturday 05:00 boundary has no print at all. This is a property of the declared session, not a defect in the',
    'tape, and it will repeat for every Friday in any window with a London 05:00 to 05:00 definition.',
    '',
    '## Reconcile with the fetch record',
    '',
    `The fetch record reports ${record.reconciliation_with_the_fetch_record.record_sessions_with_a_start_candle} start candles, ${record.reconciliation_with_the_fetch_record.record_sessions_with_an_end_candle} end candles and`,
    `${record.reconciliation_with_the_fetch_record.record_sessions_with_both_boundaries} sessions with both. This audit finds **${record.reconciliation_with_the_fetch_record.audited_scorable_sessions}**`,
    `scorable, a difference of ${record.reconciliation_with_the_fetch_record.difference}.`,
    '',
    record.reconciliation_with_the_fetch_record.explanation + '.',
    '',
    '| Session | Record: end candle | Audit: scorable | Reason |',
    '| --- | --- | --- | --- |'
  );
  for (const row of record.reconciliation_with_the_fetch_record.disagreements) {
    lines.push(`| ${row.session_start_london} | ${row.record_end_candle} | ${row.audited_scorable} | \`${row.reason}\` |`);
  }
  lines.push(
    '',
    '## What this changes, and what it does not',
    '',
    `Usable sessions: ${record.what_changes_for_scoring.usable_sessions}. Unusable: ${record.what_changes_for_scoring.unusable_sessions}.`
  );
  for (const line of record.what_changes_for_scoring.still_provisional) lines.push(`- ${line}`);
  lines.push('', '## What this does not establish', '');
  for (const line of record.what_this_does_not_establish) lines.push(`- ${line}`);
  lines.push(
    '',
    'Rebuild and check: `node scripts/build_usd_l1_outcome_scorability.js [--check]`. The record it reads is',
    `\`${FETCH_RECORD}\`; the tapes are the OANDA H1 caches under \`backtester/tmp/\`. This file audits which sessions`,
    'have prices. It does not score any of them and publishes no accuracy figure.',
    ''
  );
  return lines.join('\n');
}

function writeOrCompare(file, text, check, result) {
  const absolute = path.join(ROOT, file);
  const relative = file.replace(/\\/g, '/');
  if (check) {
    const current = fs.existsSync(absolute) ? fs.readFileSync(absolute, 'utf8') : '';
    if (current !== text) {
      result.drift.push(relative);
      console.log(`drift ${relative}`);
    } else {
      console.log(`unchanged ${relative}`);
    }
    return;
  }
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  fs.writeFileSync(absolute, text, 'utf8');
  console.log(`wrote ${relative}`);
  result.written.push(relative);
}

function main(argv) {
  const check = argv.includes('--check');
  const record = build();
  const result = { written: [], drift: [] };
  writeOrCompare(RECORD_FILE, JSON.stringify(record, null, 2) + '\n', check, result);
  writeOrCompare(DOC_FILE, renderDoc(record), check, result);
  const summary = Object.entries(record.markets)
    .map(([name, market]) => `${name} ${market.scorable_sessions}/${market.declared_sessions}`)
    .join(', ');
  console.log(`${summary}; cross-market ${record.cross_market.scorable_in_every_market}; record said ${record.reconciliation_with_the_fetch_record.record_sessions_with_both_boundaries}`);
  if (check && result.drift.length) {
    console.error(`drift: ${result.drift.join(', ')}`);
    process.exitCode = 1;
  }
  return record;
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { build, renderDoc, main, RECORD_FILE, DOC_FILE, HOUR_MS };
