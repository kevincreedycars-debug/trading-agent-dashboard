"use strict";

/**
 * The Four-Engine Comparative Backtest Report: the pages, the figures and the pinned sources.
 *
 * The report is generated from committed artefacts, so these tests re-render it and hold the committed HTML, the
 * PDF named by the evidence report and the numbers the pages print to the artefacts they came from. A drift back to
 * an old figure, a typed-in number or a missing "awaiting" fails here.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const { loadSources, PINS } = require("../scripts/four_engine_report/sources");
const { renderReport } = require("../scripts/four_engine_report/pages");

const ROOT = path.join(__dirname, "..");
const DIR = path.join(ROOT, "docs", "reports", "four-engine-comparative-20261228");
const HTML_PATH = path.join(DIR, "four-engine-comparative-report.html");
const PDF_PATH = path.join(DIR, "four-engine-comparative-report-v1.0.pdf");
const REPORT_PATH = path.join(DIR, "evidence", "build-report.json");
const html = fs.readFileSync(HTML_PATH, "utf8");
const report = JSON.parse(fs.readFileSync(REPORT_PATH, "utf8"));
const PAGE_IDS = ["FEC-01", "FEC-02", "FEC-03", "FEC-04", "FEC-05", "FEC-06", "FEC-07", "FEC-08", "FEC-09", "FEC-10", "FEC-11"];

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function pageSlice(id) {
  const start = html.indexOf(`<section class="page" id="${id}"`);
  assert.ok(start >= 0, `page ${id} must exist`);
  const end = html.indexOf("</section>", start);
  return html.slice(start, end);
}

test("the committed HTML is one fresh render of the pinned sources, byte for byte", (t) => {
  let loaded;
  try {
    loaded = loadSources({});
  } catch (error) {
    if (/source missing/.test(error.message)) {
      t.skip("challenger artefacts are not reachable in this clone; fetch research/usd-llm-challenger-v1-20261227 to run this test");
      return;
    }
    throw error;
  }
  const fresh = renderReport({ A: loaded.artefacts, sources: loaded.sources, researchRef: loaded.researchRef }).html;
  assert.equal(fresh, html, "the committed HTML must equal a fresh render; rebuild with node scripts/build_four_engine_report.js");
});

test("eleven pages in order, each with its own furniture and a REVIEW COPY badge", () => {
  PAGE_IDS.forEach((id, i) => {
    const slice = pageSlice(id);
    assert.match(slice, /class="eyebrow"/, `${id}: eyebrow`);
    assert.match(slice, /class="badge">Review copy</, `${id}: review badge`);
    assert.match(slice, /<h1 class="title">/, `${id}: title`);
    assert.match(slice, /class="rule"/, `${id}: accent rule`);
    assert.match(slice, /class="lead"/, `${id}: standfirst`);
    assert.match(slice, /class="content"/, `${id}: content`);
    assert.match(slice, /class="note/, `${id}: closing callout`);
    assert.match(slice, /class="evidence"/, `${id}: evidence strip`);
    assert.match(slice, new RegExp(`${id} · ${i + 1} / 11`), `${id}: footer page number`);
  });
  assert.equal((html.match(/<section class="page"/g) || []).length, 11, "exactly eleven pages");
  assert.ok(html.includes("Four-Engine Comparative Backtest Report · Review copy · v1.0 · 28 December 2026"), "footer names the copy");
});

test("the reported figures are the artefacts' own", (t) => {
  let loaded;
  try {
    loaded = loadSources({});
  } catch (error) {
    if (/source missing/.test(error.message)) {
      t.skip("challenger artefacts are not reachable in this clone; fetch research/usd-llm-challenger-v1-20261227 to run this test");
      return;
    }
    throw error;
  }
  const A = loaded.artefacts;
  const c1 = A.four.conditions.find((x) => x.id === 1).benchmark;
  const p5 = A.p22.headline.l2l.primary.documented_reclaim_5r;
  const p3 = A.p22.headline.l2l.primary.documented_reclaim_3r;
  const must = [
    `${c1.accuracy_pct.toFixed(2)}`, `${c1.hit}/${c1.scored}`, `${c1.wilson_lower_95_pct.toFixed(2)}`,
    A.v1.diagnostic.dxy.astra_v1.accuracy_pct.toFixed(2),
    A.v2.engines[0].dxy.accuracy_pct.toFixed(2),
    A.v2.engines[0].extended.dxy.accuracy_pct.toFixed(2),
    A.cohort.engines[0].dxy.accuracy_pct.toFixed(2),
    A.v2rep.trades.challenger.hit_pct.toFixed(2),
    A.cohort.trades.challenger.benchmarks.DXY.hit_pct.toFixed(2),
    `${p5.orders}`, `${p5.trades}`, `${p5.win_rate_pct.toFixed(2)}`, p5.r_net_total.toFixed(3),
    `${p5.max_drawdown_r.toFixed(2)} R`, `${p5.max_drawdown_pct.toFixed(2)}`,
    `${p3.orders}`, `${p3.trades}`, `${p3.win_rate_pct.toFixed(2)}`, p3.r_net_total.toFixed(3),
    `${p3.max_drawdown_r.toFixed(2)} R`, `${p3.max_drawdown_pct.toFixed(2)}`
  ];
  const plain = html.replace(/\u2212/g, "-");
  must.forEach((fig) => assert.ok(plain.includes(fig), `the report must print the artefact figure ${fig}`));
  assert.ok(plain.includes(A.p22.headline.l2l.alternative.documented_reclaim_5r.r_net_total.toFixed(3)), "OANDA 5R total printed apart");
  assert.ok(plain.includes(A.p22.headline.l2l.alternative.documented_reclaim_3r.r_net_total.toFixed(3)), "OANDA 3R total printed apart");
});
test("the cells that wait say awaiting and nothing is invented for them", () => {
  [["FEC-01", 2], ["FEC-04", 2], ["FEC-05", 2], ["FEC-06", 2], ["FEC-07", 2], ["FEC-11", 6]].forEach(([id, min]) => {
    const count = (pageSlice(id).match(/awaiting/g) || []).length;
    assert.ok(count >= min, `${id} must mark its waiting cells awaiting (found ${count}, expected at least ${min})`);
  });
  const p05 = pageSlice("FEC-05");
  assert.ok(p05.includes("not applicable"), "Astra V1 carries no L2L and the page says so");
  assert.ok(p05.includes("2-session test"), "the Astra V2 mechanics test is labelled as a 2-session test");
  assert.ok(p05.includes("5 overlap mornings"), "the cohort arm's ladder overlap is recorded, not scored");
});

test("the four series colours and the SOP palette are the report's own tokens", () => {
  ["#1B2330", "#1F5FA9", "#5B3FD1", "#0F766E", "#1F7A44", "#7A4D00", "#B3261E", "#F4F8FD", "#DFE4EA"].forEach((hex) => {
    assert.ok(html.includes(hex), `theme colour ${hex} must be used`);
  });
  PAGE_IDS.forEach((id) => {
    assert.ok(pageSlice(id).includes('class="content"'), `${id} keeps its content box`);
  });
});

test("the evidence report names this PDF, this HTML and every pinned source", () => {
  assert.equal(report.status, "ok");
  assert.deepEqual(report.problems, []);
  assert.deepEqual(report.page_ids, PAGE_IDS);
  assert.equal(report.pages, 11);
  assert.equal(report.html.sha256, sha256(fs.readFileSync(HTML_PATH)));
  const pdf = fs.readFileSync(PDF_PATH);
  assert.equal(report.pdf.sha256, sha256(pdf));
  assert.equal(report.pdf.bytes, pdf.length);
  assert.equal(pdf.subarray(0, 5).toString("ascii"), "%PDF-");
  assert.equal(report.pdf.pages, 11);
  assert.equal(report.sources.length, Object.keys(PINS).length);
  report.sources.forEach((s) => {
    const pin = PINS[s.path];
    assert.ok(pin, `unexpected source ${s.path}`);
    assert.equal(s.sha256, pin.sha256);
    assert.equal(s.bytes, pin.bytes);
  });
});

test("the builder's --check passes on the committed copy", { timeout: 60000 }, () => {
  const { spawnSync } = require("node:child_process");
  const res = spawnSync(process.execPath, ["scripts/build_four_engine_report.js", "--check"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  assert.match(res.stdout, /check ok: 11 pages/);
});
