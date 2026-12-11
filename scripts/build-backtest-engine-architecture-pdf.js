#!/usr/bin/env node
// Build the Backtest Engine architecture PDF from its editable HTML source.
//
//   node scripts/build-backtest-engine-architecture-pdf.js
//   node scripts/build-backtest-engine-architecture-pdf.js --png <dir> --report <file>
//   node scripts/build-backtest-engine-architecture-pdf.js --source <html> --out <pdf>
//
// The source is docs/backtester-architecture/backtest-engine-architecture-v2.0.html:
// one A4-landscape page per <section class="page">, with every diagram either an
// inline SVG drawn from the same file or a PNG captured from the live control room
// by scripts/capture-backtest-engine-architecture-shots.js. Nothing here fetches
// anything and nothing needs the network. The older v1.0 document still builds:
// pass it with --source and --out.
//
// The build refuses to write the PDF if a page overflows its landscape box, if a
// page is missing its footer, if content runs behind the footer, or if any image
// failed to load - so a clipped page or a broken figure cannot be shipped quietly.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { pathToFileURL } = require("node:url");

const REPO_ROOT = path.resolve(__dirname, "..");
const DEFAULT_SOURCE = path.join(REPO_ROOT, "docs", "backtester-architecture",
  "backtest-engine-architecture-v2.0.html");
const DEFAULT_OUT = path.join(REPO_ROOT, "docs", "backtester-architecture",
  "backtest-engine-architecture-v2.0.pdf");

// A4 landscape at 96 dpi: the CSS page box is 297mm x 210mm, so the measuring
// viewport has to be the same shape or every mm-based measurement is read wrong.
const VIEWPORT = { width: 1123, height: 794 };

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
  const report = { source: SOURCE, out: outPath, pages: 0, figures: 0, images: [], problems: [], png: [] };
  try {
    const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 });
    page.on("pageerror", error => report.problems.push(`page error: ${error.message}`));
    await page.goto(pathToFileURL(SOURCE).href, { waitUntil: "load" });
    // Every figure is a local PNG; wait until the browser has decoded each one,
    // otherwise a screenshot of an unfinished image looks like a design choice.
    await page.waitForFunction(() => Array.from(document.images).every(img => img.complete), null, { timeout: 30000 });
    await page.evaluate(() => document.fonts && document.fonts.ready);

    const audit = await page.evaluate(() => {
      const pages = Array.from(document.querySelectorAll(".page"));
      const problems = [];
      let figures = 0;
      const images = [];
      pages.forEach((pageNode, index) => {
        const label = `page ${index + 1}`;
        if (!pageNode.querySelector(".foot")) problems.push(`${label}: no footer`);
        if (pageNode.scrollHeight > pageNode.clientHeight + 1) {
          problems.push(`${label}: content overflows downwards by ${pageNode.scrollHeight - pageNode.clientHeight}px`);
        }
        if (pageNode.scrollWidth > pageNode.clientWidth + 1) {
          problems.push(`${label}: content overflows sideways by ${pageNode.scrollWidth - pageNode.clientWidth}px`);
        }
        // The footer is absolutely positioned over the page, so a block that fits
        // the padding can still print behind it. Measure the lowest visible block
        // against the footer's own top edge.
        const foot = pageNode.querySelector(".foot");
        if (foot) {
          const footTop = foot.getBoundingClientRect().top;
          let lowest = pageNode.getBoundingClientRect().top;
          pageNode.querySelectorAll("p, li, td, th, h1, h2, h3, h4, figcaption, figure, table, .card, .note, .warn, .ok, .bad, .quote, .toc, .kpis, .legend")
            .forEach(node => {
              const box = node.getBoundingClientRect();
              if (box.height > 0 && box.bottom > lowest) lowest = box.bottom;
            });
          if (lowest > footTop - 4) {
            problems.push(`${label}: content runs into the footer by ${Math.round(lowest - footTop + 4)}px`);
          }
        }
        pageNode.querySelectorAll("figure").forEach(figure => {
          figures += 1;
          const caption = figure.querySelector("figcaption");
          if (!caption) problems.push(`${label}: a figure has no caption`);
        });
        pageNode.querySelectorAll("img").forEach(img => {
          const entry = {
            page: index + 1,
            file: img.getAttribute("src"),
            natural: `${img.naturalWidth}x${img.naturalHeight}`,
            rendered: `${Math.round(img.getBoundingClientRect().width)}x${Math.round(img.getBoundingClientRect().height)}`
          };
          images.push(entry);
          if (!img.complete || img.naturalWidth === 0) problems.push(`${label}: image "${entry.file}" did not load`);
          if (img.getBoundingClientRect().width < 40) problems.push(`${label}: image "${entry.file}" is only ${entry.rendered}`);
        });
      });
      return { pages: pages.length, figures, images, problems };
    });

    report.pages = audit.pages;
    report.figures = audit.figures;
    report.images = audit.images;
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
      await page.pdf({
        path: outPath,
        format: "A4",
        landscape: true,
        printBackground: true,
        preferCSSPageSize: true,
        margin: { top: "0", right: "0", bottom: "0", left: "0" }
      });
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
