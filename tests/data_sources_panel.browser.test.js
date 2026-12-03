"use strict";

// The Historical data sources panel as a reader meets it: one row per contract series, a scope selector that narrows
// the same rows instead of recomputing them, and the three blocks the panel reads rather than re-derives — the source
// decision sheet, the live gatherer manifest and the adapter's development run. It also asserts the tab renders
// without a page error, because a payload the page cannot read is not a preview.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const test = require("node:test");
const { chromium } = require("playwright");

const rootDir = path.resolve(__dirname, "..");
const payload = JSON.parse(fs.readFileSync(path.join(rootDir, "data", "usd-layer1-backtester", "backtesting-screen-v1.json"), "utf8"));
const dataSources = payload.data_sources;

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
  throw new Error("no usable local port for the data source panel test");
}

const visibleRows = (page) =>
  page.$$eval("[data-ds-row]", (nodes) =>
    nodes.filter((node) => !node.hidden).map((node) => node.getAttribute("data-ds-row"))
  );


test("the Historical data sources panel shows one row per series and narrows them by scope", async () => {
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
    await page.waitForSelector("[data-ds-table='true']", { timeout: 30000 });

    // One row per declared series, and none of them invented by the page.
    assert.deepEqual(await visibleRows(page), dataSources.rows.map((row) => row.id));

    // The scope selector offers the panel's own denominators and starts on "all".
    const buttons = await page.$$eval(".scope-btn", (nodes) => nodes.map((node) => node.textContent));
    assert.equal(buttons.length, 6);
    assert.match(buttons[0], new RegExp(`All ${dataSources.rows.length} declared series`));
    const storedCount = dataSources.rows.filter((row) => row.gatherer_stored.stored).length;
    assert.match(buttons[2], new RegExp(`Gatherer-stored only \\(${storedCount}\\)`));
    assert.match(await page.locator(".scope-btn.on").textContent(), /^All/);

    // Narrowing leaves exactly the rows in that scope, and the way back restores all of them.
    await page.locator(".scope-btn").nth(2).click();
    assert.deepEqual(
      await visibleRows(page),
      dataSources.rows.filter((row) => row.gatherer_stored.stored).map((row) => row.id)
    );
    await page.locator(".scope-btn").nth(4).click();
    assert.deepEqual(
      await visibleRows(page),
      dataSources.rows.filter((row) => !row.source_decision.family).map((row) => row.id)
    );
    await page.locator(".scope-btn").first().click();
    assert.deepEqual(await visibleRows(page), dataSources.rows.map((row) => row.id));

    // A series on both paths says so, and the stored package is never called an engine input.
    const dgs2 = await page.locator("[data-ds-row='h15_dgs2']").textContent();
    assert.match(dgs2, /sheet: us_nominal_rates · FACT/);
    assert.match(dgs2, /requirement disposition\(s\)/);
    assert.match(dgs2, /a disposition is not an approval/);
    assert.match(dgs2, /input path: legacy dataset and gatherer package/);
    assert.match(dgs2, /legacy file: backtester\/tmp\/usdsession-macro-asof-frame\.json/);
    assert.match(dgs2, /consumed by the engine: no/);

    // An off-the-sheet series says so rather than borrowing another family's evidence.
    const offSheet = dataSources.rows.find((row) => !row.source_decision.family);
    assert.match(await page.locator(`[data-ds-row='${offSheet.id}']`).textContent(), /sheet: NOT ON THE SHEET/);

    assert.deepEqual(pageErrors, [], "the panel must render without a page error");
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("the panel reads the decision sheet, the live manifest and the adapter run as artefacts", async () => {
  const server = serveRepo();
  await listenSafe(server);
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1200 } });
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  try {
    await page.goto(`${base}/backtesting.html#inputpath`, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForSelector("[data-ds-table='true']", { timeout: 30000 });
    const text = () => page.locator("#view").textContent();

    // The summary cards answer the two denominators and the adapter's state.
    assert.match(await text(), /0 approved of 17/);
    assert.match(await text(), /11 of 17/);
    assert.match(await text(), /not importable/);

    const body = await text();
    // A field the payload does not carry is not a value: the panel must not print one as if it were.
    assert.doesNotMatch(body, /\bundefined\b|\bNaN\b/, "the panel printed a missing field as a value");
    // The decision sheet: its families, its off-the-sheet rows and its own class legend.
    assert.match(body, /Where the source decisions come from, and what they do not decide/);
    assert.match(body, /a family class is not an approval/);
    assert.match(body, /NOT ON THE SHEET/);
    assert.match(body, new RegExp(`${dataSources.source_decisions.families.length} families`));
    assert.match(body, new RegExp(`The ${dataSources.source_decisions.off_the_sheet.length} series the decision sheet does not cover`));

    // The manifest: an execution, a stored package and a dataset version kept apart.
    assert.match(body, /Two input paths, and which series each one carries/);
    assert.match(body, /n8n executions/);
    assert.match(body, /does not prove a package was stored/);
    assert.match(body, /component package is one input/);
    assert.match(body, /None recorded/);
    // The workflow's status is stated first, checked at a time; its own name disagreeing is a separate, stale-name
    // flag, and activity is never read as a successful execution.
    const workflow = dataSources.gatherer_runtime.workflow;
    assert.match(body, new RegExp(`Workflow status: ${workflow.status_label}, checked at ${workflow.checked_at}`));
    assert.match(body, /does not prove an execution succeeded/);
    if (workflow.active === true && /disabled/i.test(workflow.name)) {
      assert.match(body, /Its name says "disabled" while the schedule flag answered at .* is active/);
    }

    // The engine consumption record: the real engine read the adapter's frame, and the coverage gap is stated.
    const consumption = dataSources.engine_consumption;
    assert.match(body, /What the engine actually consumes/);
    assert.match(body, new RegExp(`${consumption.run.sessions_consumed} of ${consumption.run.sessions_eligible} eligible session\\(s\\) consumed`));
    assert.match(body, /incomplete model coverage/);
    assert.match(body, new RegExp(`Engine consumption checks: ${consumption.checks.results.filter((c) => c.holds).length}/${consumption.checks.results.length} hold`));

    // The adapter: five gates, three closed, and an importability that follows the gates.
    assert.match(body, /The gatherer→engine adapter, exercised as a development run/);
    assert.match(body, /Not importable/);
    assert.match(body, new RegExp(`${dataSources.adapter.gates_closed.length} closed`));
    const gateRows = await page.evaluate(() => {
      for (const table of document.querySelectorAll("#view table")) {
        const head = [...table.querySelectorAll("th")].map((cell) => cell.textContent.trim());
        if (head[0] === "Gate" && head.includes("What opens it")) return table.querySelectorAll("tbody tr").length;
      }
      return -1;
    });
    assert.equal(gateRows, dataSources.adapter.gates.length);

    // The panel prints both artefacts' own checks, and each set holds.
    const adapterChecks = dataSources.adapter.checks.results;
    assert.match(body, new RegExp(`Adapter run checks: ${adapterChecks.filter((c) => c.holds).length}/${adapterChecks.length} hold`));
    const decisionChecks = dataSources.source_decisions.checks.results;
    assert.match(body, new RegExp(`Source decision checks: ${decisionChecks.filter((c) => c.holds).length}/${decisionChecks.length} hold`));

    assert.deepEqual(pageErrors, [], "the panel must render without a page error");
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

