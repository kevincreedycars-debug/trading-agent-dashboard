"use strict";

// The published USD Layer 1 page must show the BT001 vs USD 25-factor research replay comparison (BT002 pending)
// as its own, clearly labelled section: shared ground only, per-model coverage beside the paired score, H1 beside
// it as an input audit, and an honest fallback when the artefact is missing. These are page-level assertions; the
// arithmetic and the no-call exclusion are exercised in tests/usd_l1_fair_comparison.test.js.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const test = require("node:test");
const { chromium } = require("playwright");

const rootDir = path.resolve(__dirname, "..");
const PAGE = "usd-layer1-backtester.html";

function contentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".html") return "text/html; charset=utf-8";
  if (ext === ".js") return "application/javascript; charset=utf-8";
  if (ext === ".css") return "text/css; charset=utf-8";
  if (ext === ".json") return "application/json; charset=utf-8";
  if (ext === ".png") return "image/png";
  if (ext === ".svg") return "image/svg+xml";
  return "text/plain; charset=utf-8";
}

async function listenSafe(server) {
  const blocked = new Set([4045, 5060, 5061, 6000, 6665, 6666, 6667, 6668, 6669, 6697, 10080]);
  for (let attempt = 0; attempt < 12; attempt += 1) {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    if (!blocked.has(server.address().port)) return;
    await new Promise((resolve) => server.close(resolve));
  }
  throw new Error("no usable local port for the USD Layer 1 comparison test");
}

async function openPage() {
  const server = http.createServer((request, response) => {
    const urlPath = decodeURIComponent((request.url || "/").split("?")[0]);
    const filePath = path.resolve(rootDir, urlPath.replace(/^\/+/, ""));
    if (!filePath.startsWith(rootDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Not found");
      return;
    }
    response.writeHead(200, { "Content-Type": contentType(filePath), "Cache-Control": "no-store" });
    response.end(fs.readFileSync(filePath));
  });
  await listenSafe(server);
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1500, height: 1200 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/${PAGE}`, { waitUntil: "domcontentloaded" });
  const selector = '[data-usd-l1-fair-comparison="true"][data-usd-l1-fair-status="comparable"]';
  try {
    await page.waitForSelector(selector, { state: "attached", timeout: 15000 });
  } catch (error) {
    const body = await page.locator("body").innerText().catch(() => "");
    await browser.close();
    server.close();
    throw new Error(`${error.message}\npage errors: ${JSON.stringify(errors)}\nbody: ${body.slice(0, 1200)}`);
  }
  return { server, browser, page, errors };
}


test("the page labels BT001, the research replay, pending BT002 and H1 and renders the paired comparison", async () => {
  const { server, browser, page, errors } = await openPage();
  try {
    const heading = await page.locator(".backtest-title h2").innerText();
    assert.match(heading, /BT001/);
    assert.match(heading, /Original USD baseline/);
    assert.match(heading, /USD 25-factor research replay/);
    assert.doesNotMatch(heading, /BT002 ·/);
    const stamp = await page.locator(".usd-l1-page-stamp").innerText();
    assert.match(stamp, /BT002 pending · USD 25-factor research replay/);
    assert.match(stamp, /BT002 stays pending/);

    const section = page.locator('[data-usd-l1-fair-comparison="true"][data-usd-l1-fair-status="comparable"]');
    assert.equal(await section.getAttribute("data-usd-l1-fair-experiment"), "usd-25-factor-research");
    assert.equal(await section.getAttribute("data-usd-l1-fair-bt002-status"), "pending");
    const text = await section.innerText();
    assert.match(text, /BT001 · Original USD baseline/i);
    assert.match(text, /BT002 pending · USD 25-factor research replay/i);
    assert.match(text, /BT002 is still pending/i);
    assert.match(text, /455/);
    assert.match(text, /53\.41%/);
    assert.match(text, /52\.97%/);
    assert.match(text, /-0\.44 pp/);
    assert.match(text, /McNemar exact p 0\.91/);
    assert.match(text, /EURUSD/);
    assert.match(text, /NAS100/);
    assert.match(text, /XAUUSD/);
    assert.match(text, /Excluded from scoring:/);
    assert.match(text, /BTCUSD/);
    assert.match(text, /not a separately pinned list of swapped dates/);

    const coverage = section.locator('[data-usd-l1-fair-coverage="true"]');
    assert.equal(await coverage.count(), 1);
    const coverageText = await coverage.innerText();
    assert.match(coverageText, /Mornings with a directional call/);
    assert.match(coverageText, /479 \(98\.6%\)/);
    assert.match(coverageText, /229 \(47\.1%\)/);
    assert.match(coverageText, /Mornings with an input missing/);
    assert.match(coverageText, /Mornings with no call/);
    assert.match(coverageText, /No-call market-mornings \(of 1458\)/);
    assert.match(coverageText, /Outside the paired|Own scored market-mornings outside the paired 455/);
    assert.match(coverageText, /460/);
    assert.match(coverageText, /771/);
    assert.match(coverageText, /1003 of 1458 scoring market-mornings/);
    assert.match(coverageText, /4 markets have no outcome tape in the second run/);

    const audit = section.locator('[data-usd-l1-fair-audit="H1"]');
    assert.equal(await audit.count(), 1);
    const auditText = await audit.innerText();
    assert.match(auditText, /H1 · Historical input audit/);
    assert.match(auditText, /outside the comparative denominator/);
    assert.match(auditText, /521 sessions, 0 ready and 521 blocked/);
    assert.match(auditText, /not a third arm/);

    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});

test("a missing or unpaired artefact is shown as an honest, labelled fallback", async () => {
  const { server, browser, page } = await openPage();
  try {
    const states = await page.evaluate(() => {
      const labels = {
        comparison_title: "BT001 vs USD 25-factor research replay · fair comparison",
        bt001_label: "BT001 · Original USD baseline",
        bt002_label: "BT002 pending · USD 25-factor research replay",
        h1_label: "H1 · Historical input audit"
      };
      const incomplete = renderUsdL1FairComparison({
        schema: "usd-layer1-fair-comparison-v1",
        labels,
        status: "not_comparable",
        comparable: false,
        headline: "Not comparable yet.",
        checks: [{ id: "dates", ok: false, detail: "one run is missing a date" }],
        by_market: {},
        markets: { excluded: [{ market: "BTCUSD", reason: "No BT002 outcome tape for this market" }] },
        h1: null,
        paired: {
          denominator: 2,
          bt001_hits: 2,
          bt002_hits: 1,
          bt001_accuracy: 1,
          bt002_accuracy: 0.5,
          difference_pp: -50,
          difference_ci95_pp: [-100, 0],
          bt001_only_correct: 1,
          bt002_only_correct: 0,
          mcnemar_exact_p: 1
        }
      });
      usdLayer1ComparisonError = "HTTP 404";
      const missing = renderUsdL1FairComparison(null);
      return { incomplete, missing };
    });

    assert.match(states.incomplete, /data-usd-l1-fair-status="not_comparable"/);
    assert.match(states.incomplete, /No paired score/);
    assert.match(states.incomplete, /Diagnostic only/);
    assert.match(states.incomplete, /Excluded from scoring:/);
    assert.match(states.incomplete, /BTCUSD/);
    assert.match(states.incomplete, /No market has a call and an outcome in both runs/);
    assert.match(states.incomplete, /Not met · dates/);
    assert.match(states.incomplete, /The input audit is not present/);
    assert.match(states.missing, /data-usd-l1-fair-status="unavailable"/);
    assert.match(states.missing, /HTTP 404/);
    assert.match(states.missing, /build_usd_l1_fair_comparison\.js --write/);
  } finally {
    await browser.close();
    server.close();
  }
});

