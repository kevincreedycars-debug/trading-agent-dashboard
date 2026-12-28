#!/usr/bin/env node
// Build the v1.1 Four-Engine Comparative Backtest Report from the sealed 2026-12-28 Data Gatherer package.
//
//   node scripts/build_four_engine_report_v11.js            # write HTML, PDF, evidence and page renders
//   node scripts/build_four_engine_report_v11.js --check     # verify the committed v1.1 copy byte for byte
//   node scripts/build_four_engine_report_v11.js --no-pdf    # HTML only
//   FOUR_ENGINE_SEALED_DIR=<dir> node ...                    # read the sealed package from elsewhere
//
// The v1.0 files in the same folder are read by nothing here and written by nothing here: the v1.1 output has
// its own names and its own evidence folder. Rendering uses the same Chromium print path as v1.0
// (scripts/build_four_engine_report.js) and the same theme tokens; the build refuses to write while any page
// overflows, misses its furniture, or any sealed digest disagrees with the pin.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { pathToFileURL } = require("node:url");
const { loadSealed, sealedRoot, PINS } = require("./four_engine_report/sources_v11");
const { renderReport, TITLE, VERSION } = require("./four_engine_report/pages_v11");
const { TOTAL } = require("./four_engine_report/pagekit_v11");

const ROOT = path.resolve(__dirname, "..");
const REPORT_DIR = path.join(ROOT, "docs", "reports", "four-engine-comparative-20261228");
const HTML_PATH = path.join(REPORT_DIR, "four-engine-comparative-report-v1.1.html");
const PDF_PATH = path.join(REPORT_DIR, "four-engine-comparative-report-v1.1.pdf");
const EVIDENCE_DIR = path.join(REPORT_DIR, "evidence-v1.1");
const REPORT_PATH = path.join(EVIDENCE_DIR, "build-report.json");
const PNG_DIR = path.join(EVIDENCE_DIR, "pages");
const PAGE_IDS = ["FEC-R01", "FEC-R02", "FEC-R03", "FEC-R04", "FEC-R05", "FEC-R06", "FEC-R07", "FEC-R08"];

const CHECK = process.argv.includes("--check");
const NO_PDF = process.argv.includes("--no-pdf");
const NO_PNG = process.argv.includes("--no-png");

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function loadChromium() {
  const tried = [];
  try {
    return require("playwright").chromium;
  } catch (error) {
    tried.push("playwright (module resolution)");
  }
  const candidates = [];
  let dir = ROOT;
  for (let step = 0; step < 6; step += 1) {
    candidates.push(path.join(dir, "node_modules", "playwright"));
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  for (const candidate of candidates) {
    tried.push(candidate);
    try {
      return require(candidate).chromium;
    } catch (error) {
      /* keep looking */
    }
  }
  throw new Error(`playwright could not be loaded. Tried: ${tried.join(", ")}`);
}

// The same audit v1.0 runs: every page keeps its furniture, nothing runs out of the content box, the
// closing callout holds its text and the footer stays on the page.
function auditScript() {
  return () => {
    const problems = [];
    const pages = Array.from(document.querySelectorAll(".page"));
    pages.forEach((node, i) => {
      const id = node.id || `page ${i + 1}`;
      [".eyebrow", ".badge", "h1.title", ".rule", ".lead", ".content", ".note", ".evidence", ".foot"].forEach((sel) => {
        if (!node.querySelector(sel)) problems.push(`${id}: missing ${sel}`);
      });
      const content = node.querySelector(".content");
      if (content) {
        if (content.scrollHeight > content.clientHeight + 1) problems.push(`${id}: content overflows by ${content.scrollHeight - content.clientHeight}px`);
        if (content.scrollWidth > content.clientWidth + 1) problems.push(`${id}: content overflows sideways by ${content.scrollWidth - content.clientWidth}px`);
        const box = content.getBoundingClientRect();
        content.querySelectorAll("table, figure, h2, p, dl, ol, ul, .cards, .grid2, .grid2wide, .legend").forEach((el) => {
          const r = el.getBoundingClientRect();
          if (r.height === 0 && r.width === 0) return;
          const name = `${el.tagName.toLowerCase()}${el.className ? "." + String(el.className).split(" ")[0] : ""}`;
          if (r.bottom > box.bottom + 1) problems.push(`${id}: ${name} runs below the content box by ${Math.round(r.bottom - box.bottom)}px`);
          if (r.right > box.right + 1) problems.push(`${id}: ${name} runs past the right edge by ${Math.round(r.right - box.right)}px`);
        });
      }
      const note = node.querySelector(".note");
      if (note && note.scrollHeight > note.clientHeight + 1) problems.push(`${id}: the closing callout overflows by ${note.scrollHeight - note.clientHeight}px`);
      const lead = node.querySelector(".lead");
      if (lead && lead.scrollHeight > lead.clientHeight + 1) problems.push(`${id}: the lead runs past its box by ${lead.scrollHeight - lead.clientHeight}px`);
      const foot = node.querySelector(".foot");
      if (foot && foot.getBoundingClientRect().bottom > node.getBoundingClientRect().bottom + 1) problems.push(`${id}: the footer runs past the page`);
    });
    return { pages: pages.length, ids: pages.map((n) => n.id), problems };
  };
}

async function main() {
  const sealed = loadSealed({});
  const rendered = renderReport({ sealed });
  const htmlBytes = Buffer.from(rendered.html, "utf8");
  const V = rendered.view;
  const d = V.derive;

  if (CHECK) {
    if (!fs.existsSync(HTML_PATH)) throw new Error(`no committed v1.1 HTML at ${HTML_PATH}`);
    const onDisk = fs.readFileSync(HTML_PATH);
    if (!onDisk.equals(htmlBytes)) throw new Error(`the committed v1.1 HTML differs from a fresh render (${onDisk.length} bytes on disk, ${htmlBytes.length} rebuilt)`);
    if (!fs.existsSync(REPORT_PATH)) throw new Error("no evidence-v1.1/build-report.json - run the build once");
    const report = JSON.parse(fs.readFileSync(REPORT_PATH, "utf8"));
    if (report.status !== "ok" || (report.problems || []).length) throw new Error(`the committed build report is not clean: ${JSON.stringify(report.problems)}`);
    if (report.html.sha256 !== sha256(htmlBytes)) throw new Error("the build report's HTML digest does not match this render");
    if (!fs.existsSync(PDF_PATH)) throw new Error("the v1.1 PDF named by the build report is missing");
    const pdf = fs.readFileSync(PDF_PATH);
    if (sha256(pdf) !== report.pdf.sha256) throw new Error("the v1.1 PDF on disk does not match the digest in evidence-v1.1/build-report.json - rebuild the PDF");
    if (report.pdf.pages !== PAGE_IDS.length) throw new Error(`the v1.1 PDF has ${report.pdf.pages} pages, expected ${PAGE_IDS.length}`);
    if (!fs.readFileSync(HTML_PATH, "utf8").includes("Review copy")) throw new Error("the v1.1 HTML is not marked as a review copy");
    if (d.xchecksPassed !== d.xchecks) throw new Error(`the execution identities do not all pass: ${d.xchecksPassed}/${d.xchecks}`);
    process.stdout.write(`check ok: ${PAGE_IDS.length} pages, HTML ${htmlBytes.length} bytes, PDF ${pdf.length} bytes, ${sealed.sources.length} pinned sealed sources, ${d.xchecksPassed}/${d.xchecks} identities\n`);
    return;
  }

  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  fs.writeFileSync(HTML_PATH, htmlBytes);
  process.stdout.write(`wrote ${path.relative(ROOT, HTML_PATH)} (${htmlBytes.length} bytes)\n`);
  const report = {
    title: TITLE,
    version: VERSION,
    built_on: "2026-12-28",
    builder: "scripts/build_four_engine_report_v11.js [--check]",
    status: "pending",
    pages: rendered.pages,
    expected_page_ids: PAGE_IDS,
    page_ids: [],
    html: { path: path.relative(ROOT, HTML_PATH).replace(/\\/g, "/"), bytes: htmlBytes.length, sha256: sha256(htmlBytes) },
    sealed_root: sealed.root,
    sources: sealed.sources,
    pinned: PINS,
    view_checks: {
      sealed_checks: d.checks,
      execution_identities: `${d.xchecksPassed}/${d.xchecks}`,
      band_cells: d.bandSum.cells,
      band_cells_drifted: d.bandSum.moved,
      band_drift_max_abs_r: d.bandSum.max_abs,
      frame_agreement: d.frameAgreement.map((f) => ({ engine: f.engine, cells: f.compared, identical: f.identical })),
      armed_orders_compared: d.armedOrdersCompared,
      armed_order_mismatches: d.armedMismatches,
      trade_ledger_rows: d.ledgerRows,
      market_separation: d.marketSeparation.map((m) => ({ market: m.market, leader: m.leader, any_clears: m.any_clears }))
    },
    png: [],
    problems: []
  };

  if (!NO_PDF) {
    const chromium = loadChromium();
    const browser = await chromium.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 1 });
      page.on("pageerror", (error) => report.problems.push(`page error: ${error.message}`));
      await page.goto(pathToFileURL(HTML_PATH).href, { waitUntil: "load" });
      await page.evaluate(() => document.fonts && document.fonts.ready);
      await page.waitForFunction(() => document.fonts.status === "loaded");
      const audit = await page.evaluate(auditScript());
      report.page_ids = audit.ids;
      report.pages = audit.pages;
      report.problems.push(...audit.problems);
      if (audit.pages !== PAGE_IDS.length) report.problems.push(`the document has ${audit.pages} pages, expected ${PAGE_IDS.length}`);
      PAGE_IDS.forEach((id, i) => {
        if (audit.ids[i] !== id) report.problems.push(`page ${i + 1} is ${audit.ids[i] || "unlabelled"}, expected ${id}`);
      });
      if (!NO_PNG) {
        fs.mkdirSync(PNG_DIR, { recursive: true });
        const handles = await page.$$(".page");
        for (let i = 0; i < handles.length; i += 1) {
          const file = path.join(PNG_DIR, `page-${String(i + 1).padStart(2, "0")}.png`);
          await handles[i].screenshot({ path: file });
          report.png.push(path.relative(ROOT, file).replace(/\\/g, "/"));
        }
      }
      if (report.problems.length === 0) {
        fs.mkdirSync(path.dirname(PDF_PATH), { recursive: true });
        await page.pdf({ path: PDF_PATH, format: "A4", printBackground: true, preferCSSPageSize: true, margin: { top: "0", right: "0", bottom: "0", left: "0" } });
        const bytes = fs.readFileSync(PDF_PATH);
        const text = bytes.toString("latin1");
        const pdfPages = (text.match(/\/Type\s*\/Page\b(?!s)/g) || []).length;
        report.pdf = {
          path: path.relative(ROOT, PDF_PATH).replace(/\\/g, "/"),
          bytes: bytes.length,
          sha256: sha256(bytes),
          header: bytes.subarray(0, 5).toString("ascii"),
          pages: pdfPages
        };
        if (report.pdf.header !== "%PDF-") report.problems.push("the written file is not a PDF");
        if (pdfPages !== PAGE_IDS.length) report.problems.push(`the written PDF has ${pdfPages} pages, expected ${PAGE_IDS.length}`);
        report.status = report.problems.length ? "failed" : "ok";
      } else {
        report.status = "failed";
      }
    } finally {
      await browser.close();
    }
  } else {
    report.status = "html-only";
  }

  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2) + "\n", "utf8");
  process.stdout.write(`${JSON.stringify({ status: report.status, pages: report.pages, problems: report.problems, pdf: report.pdf || null }, null, 2)}\n`);
  if (report.status === "failed") process.exitCode = 1;
}

main().catch((error) => {
  process.stderr.write(`${error && error.stack ? error.stack : error}\n`);
  process.exitCode = 1;
});

