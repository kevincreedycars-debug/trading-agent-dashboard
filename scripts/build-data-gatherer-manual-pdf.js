#!/usr/bin/env node
// Build the Data Gathering user manual PDF from its editable HTML source.
//
//   node scripts/build-data-gatherer-manual-pdf.js
//   node scripts/build-data-gatherer-manual-pdf.js --png <dir> --report <file>
//   node scripts/build-data-gatherer-manual-pdf.js --source <html> --out <pdf>
//
// The source is docs/data-gatherer/data-gathering-manual-v1.html: one A4-landscape
// page per <section class="page">, with every diagram an inline SVG drawn from the
// same file. Nothing here fetches anything and nothing needs the network.
//
// The build refuses to write the PDF if a page overflows its landscape box, if a
// page is missing its footer, if content runs behind the footer, if a figure has no
// caption, if a link points at nothing, or if the page count is not the 22 the
// footer counter prints - so a clipped page, a lost page, a figure without a
// caption or a dead link cannot be shipped quietly.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { pathToFileURL } = require("node:url");

const REPO_ROOT = path.resolve(__dirname, "..");
const DEFAULT_SOURCE = path.join(REPO_ROOT, "docs", "data-gatherer", "data-gathering-manual-v1.html");
const DEFAULT_OUT = path.join(REPO_ROOT, "docs", "data-gatherer", "data-gathering-manual-v1.pdf");

// The manual prints "Page n of 22" from a CSS counter, so the expected count is a
// property of the document rather than of this script. Change both or neither.
const EXPECTED_PAGES = 22;
const EXPECTED_FIGURES = 5;

// A4 landscape at 96 dpi: the CSS page box is 297mm x 210mm, so the measuring
// viewport has to be the same shape or every mm-based measurement is read wrong.
const VIEWPORT = { width: 1123, height: 794 };

function argValue(flag) {
  const index = process.argv.indexOf(flag);
  return index === -1 ? null : process.argv[index + 1] || null;
}

// Playwright is installed at the repository root in the normal case. A worktree
// checked out elsewhere has no node_modules of its own, so walk upwards for the
// first copy rather than assuming one location.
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
  const report = {
    source: SOURCE,
    out: outPath,
    expected: { pages: EXPECTED_PAGES, figures: EXPECTED_FIGURES },
    pages: 0,
    figures: 0,
    promises: 0,
    images: [],
    problems: [],
    png: []
  };
  try {
    const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 });
    page.on("pageerror", error => report.problems.push(`page error: ${error.message}`));
    await page.goto(pathToFileURL(SOURCE).href, { waitUntil: "load" });
    await page.waitForFunction(() => Array.from(document.images).every(img => img.complete), null, { timeout: 30000 });
    await page.evaluate(() => document.fonts && document.fonts.ready);

    const audit = await page.evaluate(() => {
      const pages = Array.from(document.querySelectorAll(".page"));
      const problems = [];
      const diagnostics = [];
      let figures = 0;
      let promises = 0;
      const images = [];
      const links = [];
      const seenPromises = [];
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
          pageNode.querySelectorAll("p, li, td, th, h1, h2, h3, h4, figcaption, figure, table, svg, .card, .note, .confirm, .quote, .toc, .kpis, .legend")
            .forEach(node => {
              const box = node.getBoundingClientRect();
              if (box.height > 0 && box.bottom > lowest) lowest = box.bottom;
            });
          if (lowest > footTop - 4) {
            problems.push(`${label}: content runs into the footer by ${Math.round(lowest - footTop + 4)}px`);
          }
          // Report which blocks sit deepest, so a trim can be aimed at the block
          // that actually decides the page height rather than guessed at.
          if (lowest > footTop - 4 || pageNode.scrollHeight > pageNode.clientHeight + 1) {
            const pageTop = pageNode.getBoundingClientRect().top;
            const blocks = Array.from(pageNode.children).map(node => {
              const box = node.getBoundingClientRect();
              const cls = typeof node.className === "string" && node.className.trim()
                ? "." + node.className.trim().split(/\s+/).join(".")
                : "";
              const text = (node.textContent || "").trim().replace(/\s+/g, " ").slice(0, 44);
              const inner = Array.from(node.querySelectorAll("table, svg, figure, figcaption, .card, .note, .confirm, .quote, p, ul"))
                .reduce((max, child) => Math.max(max, child.getBoundingClientRect().bottom - pageTop), 0);
              const columns = Array.from(node.querySelectorAll(".cols-2 > div, .split-l > div, .split-r > div, .split-e > div"))
                .map(column => ({
                  bottom: Math.round(column.getBoundingClientRect().bottom - pageTop),
                  head: (column.textContent || "").trim().replace(/\s+/g, " ").slice(0, 34)
                }));
              return { block: `<${node.tagName.toLowerCase()}${cls}>`, text, bottom: Math.round(box.bottom - pageTop), deepestInside: Math.round(inner), columns };
            });
            diagnostics.push({ page: index + 1, footTop: Math.round(footTop - pageTop), blocks });
          }
        }
        pageNode.querySelectorAll("figure").forEach(figure => {
          figures += 1;
          if (!figure.querySelector("figcaption")) problems.push(`${label}: a figure has no caption`);
          if (!figure.querySelector("svg, img")) problems.push(`${label}: a figure has no drawing`);
        });
        pageNode.querySelectorAll(".ref").forEach(ref => {
          promises += 1;
          seenPromises.push(`${ref.textContent.trim()} on page ${index + 1}`);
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
        });
        pageNode.querySelectorAll("a[href]").forEach(link => {
          links.push({
            page: index + 1,
            text: (link.textContent || "").trim().replace(/\s+/g, " ").slice(0, 70),
            href: link.getAttribute("href") || ""
          });
        });
        pageNode.querySelectorAll("svg").forEach(svg => {
          const box = svg.getBoundingClientRect();
          if (box.height < 20) problems.push(`${label}: an SVG is only ${Math.round(box.height)}px tall`);
        });
      });
      return { pages: pages.length, figures, promises, images, links, problems, diagnostics, seenPromises };
    });

    report.pages = audit.pages;
    report.figures = audit.figures;
    report.promises = audit.promises;
    report.promiseList = audit.seenPromises;
    report.images = audit.images;
    report.diagnostics = audit.diagnostics;
    report.problems.push(...audit.problems);

    // A link is only a link if it resolves: the manual names the published copies of
    // itself and of the engine manual, so a dead one is a documentation defect, not a
    // typo. An https target cannot be checked from the build, but its shape can: the
    // site is GitHub Pages, so mixed content and a missing scheme are both refused.
    report.links = audit.links;
    const deadLinks = audit.links.filter(link => {
      if (!link.href) return true;
      if (/^https:\/\//.test(link.href)) return false;
      if (/^[a-z]+:/i.test(link.href)) return true;
      return !fs.existsSync(path.resolve(path.dirname(SOURCE), link.href));
    });
    for (const link of deadLinks) {
      report.problems.push(`page ${link.page}: the link "${link.text}" points at ${link.href || "(nothing)"} and does not resolve`);
    }

    if (audit.pages !== EXPECTED_PAGES) {
      report.problems.push(`${audit.pages} pages measured, but the footer prints "of ${EXPECTED_PAGES}"`);
    }
    if (audit.figures !== EXPECTED_FIGURES) {
      report.problems.push(`${audit.figures} figures measured, but the manual claims ${EXPECTED_FIGURES}`);
    }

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
