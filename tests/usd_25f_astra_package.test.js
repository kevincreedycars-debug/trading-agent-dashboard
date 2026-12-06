'use strict';

// The Astra review package is generated, so these tests check it is current and that it keeps the
// distinctions the assignment depends on: identification is not approval, collection is not storage,
// and storage is not engine readiness.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const identity = require('../lib/data_gatherer_identity');
const generator = require('../scripts/build_usd_25f_astra_package');

const root = path.resolve(__dirname, '..');
const text = fs.readFileSync(generator.OUT, 'utf8');
const inventory = JSON.parse(
  fs.readFileSync(path.join(root, identity.ASSIGNMENT_DIR, 'inventory/usd-25f-central-inventory.json'), 'utf8')
);

test('the committed package is current', () => {
  execFileSync(process.execPath, [path.join(root, 'scripts/build_usd_25f_astra_package.js'), '--check'], {
    cwd: root,
    stdio: 'pipe'
  });
});

test('every one of the 25 factors gets its own section with the seven review headings', () => {
  const headings = [
    '**What the source document requires**',
    '**What compatible data already exists**',
    '**Recommended source and supporting evidence**',
    '**What remains missing**',
    '**The exact question Astra or the owner must resolve**',
    '**Next action and responsible agent**'
  ];
  assert.equal(inventory.factors.length, 25);
  for (const factor of inventory.factors) {
    const start = text.indexOf(`### ${factor.code} — `);
    assert.ok(start > 0, `${factor.code} has no section`);
    const next = text.indexOf('\n### ', start + 1);
    const section = text.slice(start, next === -1 ? undefined : next);
    for (const heading of headings) assert.ok(section.includes(heading), `${factor.code} is missing ${heading}`);
    assert.ok(section.includes(factor.id), `${factor.code} must name its chain`);
  }
});

test('a factor with no recorded question says so instead of borrowing one', () => {
  const unasked = inventory.factors.filter((factor) => !factor.open_question).map((factor) => factor.code);
  for (const factor of inventory.factors) {
    const start = text.indexOf(`### ${factor.code} — `);
    const next = text.indexOf('\n### ', start + 1);
    const section = text.slice(start, next === -1 ? undefined : next);
    if (factor.open_question) {
      assert.ok(section.includes(`- ${factor.open_question}: `), `${factor.code} must quote ${factor.open_question} rather than paraphrase it`);
      assert.doesNotMatch(section, /No open question is recorded/, `${factor.code} has a question, so it must not say it has none`);
    } else {
      assert.match(
        section,
        new RegExp(`No open question is recorded for ${factor.code} in the register; one must be written before a source can be approved\\.`)
      );
    }
  }
  // The count is published where a reader starts, not only inside 25 sections.
  const summary = text.split('\n').find((line) => line.includes('have no open question recorded in the register'));
  assert.ok(summary, 'the package must state how many factors have no question to answer');
  for (const code of unasked) {
    assert.ok(summary.includes(code), `${code} must be named in that statement`);
    const row = text.split('\n').find((line) => line.startsWith(`| ${code} — `));
    assert.ok(row && row.includes('**none in the register**'), `${code} must not show a silent dash in the glance table`);
  }
});

test('the package keeps identification, approval, collection, storage and readiness apart', () => {
  assert.match(text, /not given for any factor/i);
  assert.match(text, /PROPOSED_PENDING_SAMPLE_VERIFICATION/);
  assert.match(text, /\*\*0 of 521 mornings\*\*/);
  assert.match(text, /dataset version 6 holds 521 DGS2 sessions and every one carries a computed change/);
  // It names the backtest the way a reader is told to call it.
  assert.match(text, /USD 25-factor backtest/);
});

test('it invents no source for a factor the decision sheet does not cover', () => {
  const covered = new Set(generator.FAMILIES.flatMap((family) => family.factors));
  for (const factor of inventory.factors) {
    if (covered.has(factor.code)) continue;
    const start = text.indexOf(`### ${factor.code} — `);
    const next = text.indexOf('\n### ', start + 1);
    const section = text.slice(start, next === -1 ? undefined : next);
    assert.match(section, /No source family in `07_SOURCE_DECISION_SHEET\.md` §A names this factor; none is invented here\./);
  }
});
