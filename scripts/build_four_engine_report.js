#!/usr/bin/env node
// Build the Four-Engine Comparative Backtest Report from its committed artefacts.
//
//   node scripts/build_four_engine_report.js                 # write HTML, PDF, evidence and page renders
//   node scripts/build_four_engine_report.js --check         # verify the committed copy byte for byte
//   node scripts/build_four_engine_report.js --research-ref <ref>
//
// The report renders with the same Chromium print path as the Backtest Engine architecture manual
// (scripts/build-backtest-engine-architecture-pdf.js) and the measured house style of the Trading
// PDF Publisher (docs/reports/.../theme.json, copied from the SOP v1.9 tokens). The build refuses
// to write while any page overflows, misses its furniture, or any source digest disagrees.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { pathToFileURL } = require("node:url");
const { loadSources, DEFAULT_RESEARCH_REF, PINS } = require("./four_engine_report/sources");
const { renderReport, TITLE } = require("./four_engine_report/pages");

const ROOT = path.resolve(__dirname, "..");
const REPORT_DIR = path.join(ROOT, "docs", "reports", "four-engine-comparative-20261228");
const HTML_PATH = path.join(REPORT_DIR, "four-engine-comparative-report.html");
const PDF_PATH = path.join(REPORT_DIR, "four-engine-comparative-report-v1.0.pdf");
const EVIDENCE_DIR = path.join(REPORT_DIR, "evidence");
const REPORT_PATH = path.join(EVIDENCE_DIR, "build-report.json");
const PNG_DIR = path.join(EVIDENCE_DIR, "pages");
const PAGE_IDS = ["FEC-01", "FEC-02", "FEC-03", "FEC-04", "FEC-05", "FEC-06", "FEC-07", "FEC-08", "FEC-09", "FEC-10", "FEC-11"];

function arg(flag) {
  const i = process.argv.indexOf(flag);
  return i === -1 ? null : process.argv[i + 1] || null;
}
const CHECK = process.argv.includes("--check");
const NO_PDF = process.argv.includes("--no-pdf");
const NO_PNG = process.argv.includes("--no-png");
const RESEARCH_REF = arg("--research-ref") || DEFAULT_RESEARCH_REF;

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
        content.querySelectorAll("table, figure, h2, p, dl, .cards, .grid2, .grid2wide, .legend").forEach((el) => {
          const r = el.getBoundingClientRect();
          if (r.height === 0 && r.width === 0) return;
          const name = `${el.tagName.toLowerCase()}${el.className ? "." + String(el.className).split(" ")[0] : ""}`;
          if (r.bottom > box.bottom + 1) problems.push(`${id}: ${name} runs below the content box by ${Math.round(r.bottom - box.bottom)}px`);
          if (r.right > box.right + 1) problems.push(`${id}: ${name} runs past the right edge by ${Math.round(r.right - box.right)}px`);
        });
      }
      const note = node.querySelector(".note");
      if (note && note.scrollHeight > note.clientHeight + 1) problems.push(`${id}: the closing callout overflows by ${note.scrollHeight - note.clientHeight}px`);
      const foot = node.querySelector(".foot");
      if (foot && foot.getBoundingClientRect().bottom > node.getBoundingClientRect().bottom + 1) problems.push(`${id}: the footer runs past the page`);
    });
    return { pages: pages.length, ids: pages.map((n) => n.id), problems };
  };
}

async function main() {
  const loaded = loadSources({ researchRef: RESEARCH_REF });
  const { html, pages } = renderReport({ A: loaded.artefacts, sources: loaded.sources, researchRef: RESEARCH_REF });
  const htmlBytes = Buffer.from(html, "utf8");

  if (CHECK) {
    if (!fs.existsSync(HTML_PATH)) throw new Error(`no committed HTML at ${HTML_PATH}`);
    const onDisk = fs.readFileSync(HTML_PATH);
    if (!onDisk.equals(htmlBytes)) throw new Error(`the committed HTML differs from a fresh render (${onDisk.length} bytes on disk, ${htmlBytes.length} rebuilt)`);
    if (!fs.existsSync(REPORT_PATH)) throw new Error("no evidence/build-report.json — run the build once");
    const report = JSON.parse(fs.readFileSync(REPORT_PATH, "utf8"));
    if (report.status !== "ok" || (report.problems || []).length) throw new Error(`the committed build report is not clean: ${JSON.stringify(report.problems)}`);
    if (report.html.sha256 !== sha256(htmlBytes)) throw new Error("the build report's HTML digest does not match this render");
    if (!fs.existsSync(PDF_PATH)) throw new Error("the PDF named by the build report is missing");
    const pdf = fs.readFileSync(PDF_PATH);
    if (sha256(pdf) !== report.pdf.sha256) throw new Error("the PDF on disk does not match the digest in evidence/build-report.json — rebuild the PDF");
    if (report.pdf.pages !== PAGE_IDS.length) throw new Error(`the PDF has ${report.pdf.pages} pages, expected ${PAGE_IDS.length}`);
    if (!fs.readFileSync(HTML_PATH, "utf8").includes("Review copy")) throw new Error("the HTML is not marked as a review copy");
    process.stdout.write(`check ok: ${PAGE_IDS.length} pages, HTML ${htmlBytes.length} bytes, PDF ${pdf.length} bytes, ${loaded.sources.length} pinned sources\n`);
    return;
  }

  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  fs.writeFileSync(HTML_PATH, htmlBytes);
  process.stdout.write(`wrote ${path.relative(ROOT, HTML_PATH)} (${htmlBytes.length} bytes)\n`);

  const report = {
    title: TITLE,
    built_on: "2026-12-28",
    builder: "scripts/build_four_engine_report.js [--check]",
    status: "pending",
    pages,
    expected_page_ids: PAGE_IDS,
    page_ids: [],
    html: { path: path.relative(ROOT, HTML_PATH).replace(/\\/g, "/"), bytes: htmlBytes.length, sha256: sha256(htmlBytes) },
    sources: loaded.sources,
    research_ref: loaded.researchRef,
    research_commit: loaded.researchCommit,
    pinned: PINS,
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
