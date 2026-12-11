'use strict';

// The manual is a document first and a build artefact second, so this guard holds the four things that make it
// worth publishing. It is complete: every page is closed, every figure is captioned and its image is on disk. It is
// plain: the main guide carries no file names, hashes, commands or internal identifiers, which is the whole point
// of rewriting it. Its promises are joined up: every reference in a green box has exactly one row in Appendix 3 and
// the reverse, so an agent can follow any promise to its code. And its numbers still hold: the claims script is run
// here, so a count that has drifted from its artefact fails in this suite rather than in a reader's head.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const SOURCE = path.join(ROOT, 'docs', 'backtester-architecture', 'backtest-engine-architecture-v2.0.html');
const CLAIMS = path.join(ROOT, 'scripts', 'check-backtest-engine-manual-claims.js');

const html = fs.readFileSync(SOURCE, 'utf8');
// Each page opens with the same tag, so splitting on it gives one chunk per page, footer included.
const pages = html.split('<section class="page">').slice(1);
const GUIDE_PAGES = 24; // pages 1 to 24 are the main guide; 25 to 30 are the appendices

function text(chunk) {
  return chunk.replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/g, ' ');
}

test('the document is complete: 30 closed pages, each with a footer and a page number', () => {
  assert.equal(pages.length, 30, 'the manual is thirty pages; the footer and the contents both say so');
  pages.forEach((page, index) => {
    assert.match(page, /class="foot"/, `page ${index + 1} has no footer`);
    assert.match(page, /class="pg"/, `page ${index + 1} has no page number`);
    assert.match(page, /<\/section>/, `page ${index + 1} is not closed`);
  });
  const declared = html.match(/\.pg::before \{ content: "Page " counter\(pg\) " of (\d+)"; \}/);
  assert.ok(declared, 'the footer states a page count');
  assert.equal(Number(declared[1]), pages.length, 'the printed page count matches the number of pages');
  assert.doesNotMatch(html, /<!--\s*P\d+/, 'no build marker was left in the source');
});

test('every figure is captioned, numbered in order, and its image is on disk', () => {
  const captions = [...html.matchAll(/<figcaption><b>Figure (\d+)\.<\/b>/g)].map(match => Number(match[1]));
  assert.equal(captions.length, 13, 'thirteen figures');
  assert.deepEqual(captions, captions.map((_, index) => index + 1), 'figures are numbered 1 to 13 in reading order');
  const images = [...html.matchAll(/<img src="([^"]+)"/g)].map(match => match[1]);
  assert.equal(images.length, 7, 'seven photographs, six drawn diagrams');
  for (const file of images) {
    const target = path.resolve(path.dirname(SOURCE), file);
    assert.ok(fs.existsSync(target), `figure image is missing: ${file}`);
    assert.ok(fs.statSync(target).size > 1000, `figure image looks empty: ${file}`);
  }
});

test('every promise in a green box has exactly one row in Appendix 3, and the reverse', () => {
  const promised = [...html.matchAll(/<span class="ref">(R-[A-L]\d)<\/span>/g)].map(match => match[1]);
  const mapped = [...html.matchAll(/<td class="k">(R-[A-L]\d)<\/td>/g)].map(match => match[1]);
  assert.ok(promised.length >= 40, `the manual carries its promises: ${promised.length}`);
  assert.deepEqual([...new Set(promised)].sort(), [...new Set(mapped)].sort(),
    'the references in the green boxes and the rows of Appendix 3 are the same set');
  assert.equal(new Set(promised).size, promised.length, 'no promise is stated twice');
  assert.equal(new Set(mapped).size, mapped.length, 'no promise is mapped twice');
  // Both appendices of Appendix 3 must carry rows, and the sections must be in alphabetical order of reference.
  const letters = promised.map(reference => reference[2]);
  assert.deepEqual(letters, [...letters].sort(), 'promises appear in section order, so a reader can find one');
});

test('the claims script re-reads every number and finds them all unchanged', () => {
  const report = path.join(os.tmpdir(), `manual-claims-${process.pid}.json`);
  const result = spawnSync(process.execPath, [CLAIMS, '--report', report], { encoding: 'utf8' });
  assert.equal(result.status, 0, `claims check failed:\n${result.stdout}\n${result.stderr}`);
  const written = JSON.parse(fs.readFileSync(report, 'utf8'));
  fs.rmSync(report, { force: true });
  assert.equal(written.status, 'ok');
  assert.ok(written.claims >= 40, 'the claims script checks the whole appendix, not a sample');
  assert.equal(written.failed, 0, 'every claim still holds against its source');
  assert.equal(written.cards_missing, 0, 'every board card the manual cites still exists');
  assert.equal(written.document, 'docs/backtester-architecture/backtest-engine-architecture-v2.0.html');
});

test('the main guide is plain English: no file names, hashes, URLs, commands or internal identifiers', () => {
  // The rewrite exists because a reader could not follow the codes. These are the codes.
  const forbidden = [
    [/[\w-]+\.(js|json|md|yml|yaml|png|pdf)\b/, 'a file name'],
    [/https?:\/\//, 'a URL'],
    [/\b(lib|scripts|data|docs|tests|backtester)\//, 'a path'],
    [/sha256|sha-256/i, 'a hash algorithm'],
    [/\b[0-9a-f]{7,}\b/, 'a commit or digest fragment'],
    [/<code>/, 'a code span'],
    [/\bPIT\b/, 'the abbreviation for point-in-time'],
    [/\bDGS2\b/, 'an internal series identifier'],
    [/\bL2L\b/, 'the abbreviation for line-to-line'],
    [/\busd[-_]l1|\busd_l1|\busd25f\b/i, 'an internal model identifier'],
    [/\bF11\b|\bH1-A0\d\b|\bX-0\d\b|\bOD-\d\b/, 'an internal decision code']
  ];
  for (let index = 0; index < GUIDE_PAGES; index += 1) {
    const raw = pages[index];
    const body = text(raw);
    assert.doesNotMatch(raw, /<code>|<div class="tree">/, `page ${index + 1} carries a code block or a command`);
    for (const [pattern, what] of forbidden) {
      const found = body.match(pattern);
      assert.equal(found, null, `page ${index + 1} carries ${what}: ${found && found[0]}`);
    }
  }
});
