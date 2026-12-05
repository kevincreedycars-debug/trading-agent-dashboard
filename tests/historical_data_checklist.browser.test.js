"use strict";

// The Historical data view as a reader works from it: the test's own context first (asset, backtest, period), then one
// checklist row per registered factor with the weakest of its sources deciding the answer and the next action written
// out, and only then the technical inventory, collapsed. It also pins the two things this view depends on: the status
// is never painted better than the rows support, and no factor row is dropped because it has no source.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const test = require("node:test");
const { chromium } = require("playwright");

const rootDir = path.resolve(__dirname, "..");
const payload = JSON.parse(fs.readFileSync(path.join(rootDir, "data", "usd-layer1-backtester", "backtesting-screen-v1.json"), "utf8"));
const contract = JSON.parse(fs.readFileSync(path.join(rootDir, "data", "usd-layer1-inputs", "contract-v1.json"), "utf8"));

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
  throw new Error("no usable local port for the historical data checklist test");
}


test("the Historical data view leads with the test's context and one row per registered factor", async () => {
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
    await page.goto(`${base}/backtesting.html#datasources`, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForSelector(".ds-check-list .ds-check", { timeout: 30000 });

    const ds = payload.data_sources;
    const rows = new Map(ds.rows.map((row) => [row.id, row]));

    // 1. The context comes first, and it is the payload's own period and model rather than a restatement.
    const context = await page.locator(".ds-context").innerText();
    assert.match(context, new RegExp(ds.period.start));
    assert.match(context, new RegExp(ds.period.end));
    assert.match(context, new RegExp(`${ds.period.sessions} sessions`));
    assert.match(context, new RegExp(ds.summary.selected_model.key));

    // 2. One row for every factor the input contract registers, in the contract's own order, and none invented.
    const names = await page.locator(".ds-check-list .ds-check-name").allInnerTexts();
    assert.deepEqual(names, contract.factors.map((factor) => factor.name));

    // 3. The status is the weakest answer among the sources the row names. Recomputing it here from the payload's own
    //    collection and verification fields is what keeps a row from being painted better than its sources support.
    const ranks = { not_required: 0, undefined_requirement: 1, missing: 2, unknown: 3, partial: 4, awaiting_checks: 5, ready: 6 };
    const labels = { not_required: "Not required", undefined_requirement: "Requirement not defined", missing: "Missing", unknown: "Not yet reported", partial: "Partly collected", awaiting_checks: "Awaiting checks", ready: "Ready" };
    const reading = (row) => {
      const c = row.collection || {};
      const counted = c.sessions !== null && c.sessions !== undefined && c.requested;
      if (counted && c.sessions === c.requested) return row.verification && row.verification.state === "verified" ? "ready" : "awaiting_checks";
      if (c.state === "partial") return "partial";
      if (c.state === "none") return "missing";
      return counted ? "partial" : "unknown";
    };
    const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    for (const factor of contract.factors) {
      const joined = (factor.series || []).map((id) => rows.get(id)).filter(Boolean);
      const expected = joined.length
        ? joined.map(reading).sort((a, b) => ranks[a] - ranks[b])[0]
        : factor.state === "excluded" || factor.role === "excluded"
          ? "not_required"
          : "undefined_requirement";
      const row = page.locator(".ds-check", { has: page.locator(".ds-check-name", { hasText: new RegExp(`^${escape(factor.name)}$`) }) });
      assert.equal(await row.locator(".ds-badge").innerText(), labels[expected], `${factor.name} is ${labels[expected]}`);
    }

    // 4. A row that names no source is kept and says so, with the open decision the contract records for it.
    const orphan = contract.factors.find((factor) => !(factor.series || []).length && factor.state !== "excluded" && factor.role !== "excluded");
    if (orphan) {
      const row = page.locator(".ds-check").filter({ hasText: orphan.name }).first();
      assert.equal(await row.locator(".ds-badge").innerText(), "Requirement not defined");
      await row.locator("summary").click();
      const body = await row.innerText();
      assert.match(body, /No source is named for this row/);
      for (const id of orphan.unresolved || []) {
        const decision = (contract.unresolved || []).find((entry) => entry.id === id);
        if (!decision) continue;
        assert.match(body, new RegExp(decision.id));
        assert.match(body, new RegExp(escape(decision.next_action.slice(0, 40))));
      }
    }

    // 5. The measured count printed beside a row is the source's own sessions of requested, never a rounded figure.
    const short = ds.rows.find((row) => typeof row.collection.sessions === "number" && row.collection.sessions !== row.collection.requested);
    if (short) {
      assert.match(await page.locator(".ds-checklist").innerText(), new RegExp(`${short.collection.sessions} of ${short.collection.requested} sessions`));
    }

    // 6. The multi-source row says which source limits it, rather than an average of the three.
    const multi = contract.factors.find((factor) => (factor.series || []).filter((id) => rows.has(id)).length > 1);
    if (multi) {
      const row = page.locator(".ds-check").filter({ hasText: multi.name }).first();
      assert.match(await row.locator("summary").innerText(), /weakest of \d+ sources/);
    }

    // 7. The technical inventory is still on the page, but it comes after the checklist and it starts closed.
    const tech = page.locator("#view .progress-detail", { hasText: "Technical diagnostics" });
    assert.equal(await tech.count(), 1);
    assert.equal(await tech.evaluate((node) => node.open), false);
    const checklistTop = await page.locator(".ds-checklist").evaluate((node) => node.getBoundingClientRect().top + window.scrollY);
    const techTop = await tech.evaluate((node) => node.getBoundingClientRect().top + window.scrollY);
    assert.ok(checklistTop < techTop, "the checklist leads and the inventory follows it");

    // 8. A phone width does not scroll sideways, does not drop a row's name, and still names each answer beside it.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(250);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
    assert.equal(await page.locator(".ds-check-name").count(), contract.factors.length);
    assert.equal(await page.locator(".ds-check-head").isVisible(), false, "the column head gives way to a label in each row");
    const inline = await page.locator(".ds-check").first().locator(".ds-check-label").first().evaluate((node) => ({
      text: node.textContent.trim(), width: node.getBoundingClientRect().width
    }));
    assert.ok(inline.text.length > 0 && inline.width > 8, `a stacked row keeps its column name on screen: ${JSON.stringify(inline)}`);

    // 9. At the width the page is normally read the head names the columns once, and the repeat in each row is
    //    for a screen reader only, so a headline is never read as an unlabelled value.
    await page.setViewportSize({ width: 1280, height: 1000 });
    await page.waitForTimeout(250);
    assert.equal(await page.locator(".ds-check-head").isVisible(), true);
    const spokenOnly = await page.locator(".ds-check").first().locator(".ds-check-label").first().evaluate((node) => node.getBoundingClientRect().width);
    assert.ok(spokenOnly <= 1, "the per-row column name is on the page for assistive technology, not on screen");

    // 10. A measured count stays on one line. "486 of" above "521 sessions" reads as two numbers, so the status word
    //     and the count are stacked as two pieces and each piece wraps whole.
    for (const width of [900, 768]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.waitForTimeout(250);
      const split = await page.evaluate(() => {
        const broken = [];
        for (const node of document.querySelectorAll(".ds-cover")) {
          const text = (node.textContent || "").trim();
          if (!/^\d+ of \d+ sessions$/.test(text)) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          const tops = new Set(Array.from(range.getClientRects()).map((rect) => Math.round(rect.top)));
          if (tops.size > 1) broken.push(`${text} in ${tops.size} lines`);
        }
        return broken;
      });
      assert.deepEqual(split, [], `at ${width}px a measured count is never split across lines`);
    }

    assert.deepEqual(pageErrors, []);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

