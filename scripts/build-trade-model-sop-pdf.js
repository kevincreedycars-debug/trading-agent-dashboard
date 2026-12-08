#!/usr/bin/env node
// Build the visual trade-model SOP PDF from its editable HTML source.
//
//   node scripts/build-trade-model-sop-pdf.js
//   node scripts/build-trade-model-sop-pdf.js --png <dir> --report <file>
//   node scripts/build-trade-model-sop-pdf.js --source <html> --out <pdf>
//
// The source is docs/live-trading/sop/trade-model-sop.html: one A4 page per
// <section class="page">, every chart drawn as inline SVG from the numbers in
// that same file. Nothing here fetches anything and nothing needs the network.
// `--source` and `--out` exist for the approved copy, which is the same
// document with only its approval and status wording changed
// (docs/live-trading/sop/trade-model-sop-approved-v1.9.html): every layout
// guard below applies to it exactly as it does to the draft.
//
// The build refuses to write the PDF if any page overflows its A4 box, if a
// chart failed to draw, or if a page is missing its footer, so a clipped or
// half-drawn page cannot be shipped quietly.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { pathToFileURL } = require("node:url");

const REPO_ROOT = path.resolve(__dirname, "..");
const DEFAULT_SOURCE = path.join(REPO_ROOT, "docs", "live-trading", "sop", "trade-model-sop.html");
const DEFAULT_OUT = path.join(REPO_ROOT, "docs", "live-trading", "sop",
  "Trading_Model_SOP_Draft_for_Approval_v1.9_20261207.pdf");

function argValue(flag) {
  const index = process.argv.indexOf(flag);
  return index === -1 ? null : process.argv[index + 1] || null;
}

// Playwright is installed at the repository root in the normal case. A worktree
// checked out under .local has no node_modules of its own, so walk upwards for
// the first copy rather than assuming one location.
function loadChromium() {
  const tried = [];
  try {
    return require("playwright").chromium;
  } catch (error) {
    tried.push("playwright (module resolution)");
  }
  const candidates = [];
  let dir = REPO_ROOT;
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
  throw new Error(`playwright could not be loaded. Tried: ${tried.join(", ")}. Run "npm install" at the repository root.`);
}


async function main() {
  const SOURCE = path.resolve(argValue("--source") || DEFAULT_SOURCE);
  if (!fs.existsSync(SOURCE)) throw new Error(`source not found: ${SOURCE}`);
  const outPath = path.resolve(argValue("--out") || DEFAULT_OUT);
  const pngDir = argValue("--png") ? path.resolve(argValue("--png")) : null;
  const reportPath = argValue("--report") ? path.resolve(argValue("--report")) : null;

  const chromium = loadChromium();
  const browser = await chromium.launch({ headless: true });
  const report = { source: SOURCE, out: outPath, pages: 0, charts: 0, problems: [], png: [] };
  try {
    const page = await browser.newPage({ viewport: { width: 1120, height: 1584 }, deviceScaleFactor: 1 });
    page.on("pageerror", error => report.problems.push(`page error: ${error.message}`));
    await page.goto(pathToFileURL(SOURCE).href, { waitUntil: "load" });
    await page.waitForFunction(() => document.documentElement.dataset.ready === "1", null, { timeout: 30000 });

    const audit = await page.evaluate(() => {
      const pages = Array.from(document.querySelectorAll(".page"));
      const problems = [];
      let charts = 0;
      pages.forEach((pageNode, index) => {
        const label = `page ${index + 1}`;
        if (!pageNode.querySelector(".foot")) problems.push(`${label}: no footer`);
        if (pageNode.scrollHeight > pageNode.clientHeight + 1) {
          problems.push(`${label}: content overflows downwards by ${pageNode.scrollHeight - pageNode.clientHeight}px`);
        }
        if (pageNode.scrollWidth > pageNode.clientWidth + 1) {
          problems.push(`${label}: content overflows sideways by ${pageNode.scrollWidth - pageNode.clientWidth}px`);
        }
        // The footer sits over the page, so a box that merely fits the padding
        // can still be printed behind it. Measure the lowest visible block
        // against the footer's own top edge.
        const foot = pageNode.querySelector(".foot");
        if (foot) {
          const footTop = foot.getBoundingClientRect().top;
          let lowest = pageNode.getBoundingClientRect().top;
          pageNode.querySelectorAll("p, li, td, th, h1, h2, h3, h4, figcaption, figure, .card, .note, .warn, .decision, .tl, .chk, .toc")
            .forEach(node => {
              const box = node.getBoundingClientRect();
              if (box.height > 0 && box.bottom > lowest) lowest = box.bottom;
            });
          if (lowest > footTop - 6) {
            problems.push(`${label}: content runs into the footer by ${Math.round(lowest - footTop + 6)}px`);
          }
        }
        pageNode.querySelectorAll("[data-chart]").forEach(figure => {
          const svg = figure.querySelector("svg");
          const name = figure.getAttribute("data-chart");
          if (!svg) { problems.push(`${label}: chart "${name}" did not draw`); return; }
          charts += 1;
          const box = svg.getBoundingClientRect();
          if (box.width < 100 || box.height < 100) {
            problems.push(`${label}: chart "${name}" is only ${Math.round(box.width)}x${Math.round(box.height)}`);
          }
        });
      });
      return { pages: pages.length, charts, problems };
    });

    report.pages = audit.pages;
    report.charts = audit.charts;
    report.problems.push(...audit.problems);

    if (pngDir) {
      fs.mkdirSync(pngDir, { recursive: true });
      const handles = await page.$$(".page");
      for (let i = 0; i < handles.length; i += 1) {
        const file = path.join(pngDir, `page-${String(i + 1).padStart(2, "0")}.png`);
        await handles[i].screenshot({ path: file });
        report.png.push(file);
      }
    }

    if (report.problems.length === 0) {
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      await page.pdf({ path: outPath, format: "A4", printBackground: true, preferCSSPageSize: true });
      const bytes = fs.readFileSync(outPath);
      report.pdf = {
        bytes: bytes.length,
        sha256: crypto.createHash("sha256").update(bytes).digest("hex"),
        header: bytes.subarray(0, 5).toString("ascii")
      };
      report.status = report.pdf.header === "%PDF-" ? "ok" : "failed";
      if (report.status !== "ok") report.problems.push(`the written file is not a PDF (header ${report.pdf.header})`);
    } else {
      report.status = "failed";
    }
  } finally {
    await browser.close();
  }

  const text = JSON.stringify(report, null, 2);
  if (reportPath) fs.writeFileSync(reportPath, text, "utf8");
  process.stdout.write(text + "\n");
  if (report.status !== "ok") process.exitCode = 1;
}

main().catch(error => {
  process.stderr.write(`${error && error.stack ? error.stack : error}\n`);
  process.exitCode = 1;
});
