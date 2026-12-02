"use strict";

// The Input path tab as a reader meets it: the period reconciliation, the eight workstreams, the blockers in plain
// English, the gatherer beside the coverage it does not buy, execution apart from readiness, the definition gap and
// the block's own checks. It also asserts the tab renders without a page error, because a payload the page cannot
// read is not a preview.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const test = require("node:test");
const { chromium } = require("playwright");

const rootDir = path.resolve(__dirname, "..");
const payload = JSON.parse(fs.readFileSync(path.join(rootDir, "data", "usd-layer1-backtester", "backtesting-screen-v1.json"), "utf8"));

function contentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".html") return "text/html; charset=utf-8";
  if (ext === ".js") return "application/javascript; charset=utf-8";
  if (ext === ".css") return "text/css; charset=utf-8";
  if (ext === ".json") return "application/json; charset=utf-8";
  if (ext === ".svg") return "image/svg+xml";
  return "text/plain; charset=utf-8";
}

function serveRepo() {
  return http.createServer((request, response) => {
    const urlPath = decodeURIComponent((request.url || "/").split("?")[0]);
    const relativePath = urlPath === "/" ? "backtesting.html" : urlPath.replace(/^\/+/, "");
    const filePath = path.resolve(rootDir, relativePath);
    if (!filePath.startsWith(rootDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Not found");
      return;
    }
    response.writeHead(200, { "Content-Type": contentType(filePath), "Cache-Control": "no-store" });
    response.end(fs.readFileSync(filePath));
  });
}

async function listenSafe(server) {
  const blocked = new Set([4045, 5060, 5061, 6000, 6665, 6666, 6667, 6668, 6669, 6697, 10080]);
  for (let attempt = 0; attempt < 12; attempt += 1) {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    if (!blocked.has(server.address().port)) return;
    await new Promise((resolve) => server.close(resolve));
  }
  throw new Error("no usable local port for the input path test");
}

test("the Input path tab renders the period, the workstreams, the blockers and both execution paths", async () => {
  const server = serveRepo();
  await listenSafe(server);
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1200 } });
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") pageErrors.push(message.text());
  });

  try {
    await page.goto(`${base}/backtesting.html#inputpath`, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForSelector("text=Input path · what the workflow is waiting on", { timeout: 30000 });

    // The tab is reachable from the navigation, not only by hash.
    assert.equal(await page.locator('#tabs a[href="#inputpath"]').count(), 1);

    // The period reconciliation leads, because every count below depends on it.
    assert.match(await page.locator("#view .banner strong").first().textContent(), /Both counts are right\. 521 is the selected reporting window; 725 is the research panel/);
    assert.match(await page.locator("#view").textContent(), /1 December 2024|2024-12-01/);

    // The eight workstreams, with the one open row and its reason.
    const workstreams = payload.input_path.workstreams;
    for (const row of workstreams) {
      assert.ok(await page.locator(`text=${row.id} `).count() > 0, `${row.id} is on the page`);
    }
    assert.match(await page.locator("#view").textContent(), /7 of 8 are done/);

    // The blockers, in plain English, with gold's refusal and the calendar rule defect.
    assert.match(await page.locator("#view").textContent(), /Gold: access refused \(http_403\)/);
    assert.match(await page.locator("#view").textContent(), /The economic calendar cannot pass its own freshness rule/);

    // Collected is not covered.
    assert.match(await page.locator("#view").textContent(), /That is a complete fetch, not a ready morning/);

    // The synthetic fixture is labelled as synthetic, and the recorded decision is labelled as recorded.
    assert.ok(await page.locator("#view .pill.synthetic").count() >= 1);
    assert.match(await page.locator("#view").textContent(), /Recorded run · real · counts as evidence/);
    assert.match(await page.locator("#view").textContent(), /Synthetic fixture/);
    assert.equal(payload.input_path.execution.synthetic_block.counts_as_evidence, false);

    // The block's own checks are on the page, and they hold.
    assert.match(await page.locator("#view").textContent(), new RegExp(`Self-checks: ${payload.input_path.checks.results.length}/${payload.input_path.checks.results.length} hold`));
    assert.equal(payload.input_path.checks.ok, true);

    assert.deepEqual(pageErrors, []);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
