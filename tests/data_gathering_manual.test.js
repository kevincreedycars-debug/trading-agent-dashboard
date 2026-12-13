'use strict';

// The Data Gathering manual is a document first and a build artefact second, so this guard
// holds the four things that make it worth publishing. It is complete: twenty-two closed
// pages, each with a footer and a page number, and every <div> is closed. It is illustrated:
// five captioned figures, each drawn inline so the PDF cannot lose one. Its promises are
// joined up: every R-* token in a section box has exactly one row in Appendix 3 and the
// reverse. And its numbers still hold: the claims script re-reads all thirty-eight of them
// against the committed artefacts and fails here rather than in a reader's head.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const SOURCE = path.join(ROOT, 'docs', 'data-gatherer', 'data-gathering-manual-v1.html');
const PDF = path.join(ROOT, 'docs', 'data-gatherer', 'data-gathering-manual-v1.pdf');
const CLAIMS = path.join(ROOT, 'scripts', 'check-data-gathering-manual-claims.js');
const PAGES = 22;

const html = fs.readFileSync(SOURCE, 'utf8');
// Each page opens with the same tag, so splitting on it gives one chunk per page, footer included.
const pages = html.split('<section class="page">').slice(1);

test('the document is complete: 22 closed pages, each with a footer and a page number', () => {
  assert.equal(pages.length, PAGES, 'the manual is twenty-two pages; the footer and the contents both say so');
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

test('every block is closed: the open and closing div counts are equal', () => {
  const open = (html.match(/<div\b/g) || []).length;
  const close = (html.match(/<\/div>/g) || []).length;
  assert.equal(open, close, 'a <div> is left open, which shifts the page boxes');
  assert.ok(open > 100, `the manual uses the two-column layout: ${open} div(s)`);
});


test('five figures, numbered in order, each captioned and drawn inline', () => {
  const captions = [...html.matchAll(/<figcaption><b>Figure (\d+)\./g)].map(match => Number(match[1]));
  assert.equal(captions.length, 5, 'five figures');
  assert.deepEqual(captions, [1, 2, 3, 4, 5], 'figures are numbered 1 to 5 in reading order');
  const bodies = [...html.matchAll(/<figcaption>([\s\S]*?)<\/figcaption>/g)].map(match =>
    match[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  );
  for (const body of bodies) {
    assert.ok(body.length > 200, `a caption says what it counts: ${body.length} characters`);
    assert.ok(body.length < 400, `a caption stays a caption: ${body.length} characters`);
  }
  // The data gathering manual carries no photographs: every figure is an inline SVG drawn
  // from the same file, which is why the PDF cannot lose one on the way through.
  assert.equal((html.match(/<img\b/g) || []).length, 0, 'no external image can go missing');
  const figures = [...html.matchAll(/<figure[^>]*>([\s\S]*?)<\/figure>/g)];
  assert.equal(figures.length, 5, 'five <figure> blocks');
  for (const figure of figures) {
    assert.match(figure[1], /<svg\b/, 'every figure carries a drawing');
    assert.match(figure[1], /<figcaption>/, 'every drawing carries a caption');
  }
});

test('every promise in a section box has exactly one row in Appendix 3, and the reverse', () => {
  const promised = [...html.matchAll(/<span class="ref">(R-[A-P]\d)<\/span>/g)].map(match => match[1]);
  const mapped = [...html.matchAll(/<tr><td><strong>(R-[A-P]\d)<\/strong>/g)].map(match => match[1]);
  assert.equal(promised.length, 31, `the manual carries thirty-one promises: ${promised.length}`);
  assert.equal(mapped.length, 31, `Appendix 3 maps thirty-one promises: ${mapped.length}`);
  assert.deepEqual([...new Set(promised)].sort(), [...new Set(mapped)].sort(),
    'the references in the boxes and the rows of Appendix 3 are the same set');
  assert.equal(new Set(promised).size, promised.length, 'no promise is stated twice');
  assert.equal(new Set(mapped).size, mapped.length, 'no promise is mapped twice');
});

test('the claims script re-reads every number and finds them all unchanged', () => {
  const report = path.join(os.tmpdir(), `data-gathering-claims-${process.pid}.json`);
  const result = spawnSync(process.execPath, [CLAIMS, '--report', report], { encoding: 'utf8' });
  assert.equal(result.status, 0, `claims check failed:\n${result.stdout}\n${result.stderr}`);
  const written = JSON.parse(fs.readFileSync(report, 'utf8'));
  fs.rmSync(report, { force: true });
  assert.equal(written.status, 'ok');
  assert.equal(written.document, 'docs/data-gatherer/data-gathering-manual-v1.html');
  assert.equal(written.claims.length, 38, 'the claims script checks the whole manual, not a sample');
  assert.equal(written.numbers.failed, 0, 'every number still holds against its artefact');
  assert.equal(written.document_checks.failed, 0, 'every document promise still holds');
  assert.ok(written.sources.length >= 10, 'the numbers are read from the artefacts, not repeated');
  for (const claim of written.claims) {
    assert.ok(claim.id && claim.states && claim.where, `${claim.id} carries its meaning and its source`);
    assert.ok(
      claim.page === null || (claim.page >= 1 && claim.page <= PAGES),
      `${claim.id} points at a page of the manual`
    );
  }
});

test('the published PDF is the built document, not a stale copy', () => {
  assert.ok(fs.existsSync(PDF), 'the PDF is committed beside its source');
  const bytes = fs.readFileSync(PDF);
  assert.equal(bytes.subarray(0, 5).toString('latin1'), '%PDF-', 'the file is a PDF');
  assert.ok(bytes.length > 100 * 1024, `the PDF carries its drawings: ${bytes.length} bytes`);
  assert.ok(
    fs.statSync(PDF).mtimeMs >= fs.statSync(SOURCE).mtimeMs - 1000,
    'the PDF is at least as new as the HTML it is built from'
  );
});
