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
    await page.waitForSelector("text=Input path · the requested period", { timeout: 30000 });

    // The tab is reachable from the navigation, not only by hash.
    assert.equal(await page.locator('#tabs a[href="#inputpath"]').count(), 1);

    // The requested period leads, because every count below depends on it.
    assert.match(
      await page.locator("#view .banner strong").first().textContent(),
      /One requested period, one readiness denominator, one preview with its own label/
    );
    const text = () => page.locator("#view").textContent();
    assert.match(await text(), /2024-12-01 → 2026-11-30/);
    assert.match(await text(), /Available-data preview/);
    assert.match(await text(), /2026-10-13 → 2026-11-30/);
    assert.match(await text(), /collection task/);

    // The eight workstreams, with their completion labels and the two open rows.
    const workstreams = payload.input_path.workstreams;
    for (const row of workstreams) {
      assert.ok((await page.locator(`text=${row.id} `).count()) > 0, `${row.id} is on the page`);
    }
    assert.match(await text(), /6 of 8 are marked done/);
    assert.ok((await page.locator("#view .pill.implemented").count()) >= 1, "the implemented label is shown");
    assert.ok(
      (await page.locator("#view .pill.demonstrated_with_synthetic_data").count()) >= 2,
      "WS6 and WS8 are labelled as synthetic demonstrations"
    );

    // The blockers: gold is two instruments, the calendar is on the wrong clock, the lanes are separate.
    assert.match(await text(), /Gold is two instruments, and only one of them needs a licence/);
    assert.match(await text(), /ACCESS\/COST UNCONFIRMED/);
    assert.match(await text(), /The calendar is judged on the wrong clock/);
    assert.match(await text(), /A receipt collected today cannot prove a historical morning/);
    // The gold options are printed, not summarised away.
    assert.match(await text(), /oanda_tape_for_the_book/);
    assert.match(await text(), /cme_futures/);

    // The three decision briefs, each with its recommendation.
    assert.match(await text(), /U1-headline-contract/);
    assert.match(await text(), /U6-calendar-vintage/);
    assert.match(await text(), /input-less-rows/);
    assert.match(await text(), /Recommended: h1_headline/);
    assert.match(await text(), /Recommended: vintage/);
    assert.match(await text(), /Recommended: declare_unmeasurable/);
    assert.match(await text(), /RG-8's frozen minimum/);

    // Progress names its producer, and the two agents are reconciled.
    assert.match(await text(), /Displayed progress comes from the older H1 acquisition pipeline/);
    assert.match(await text(), /trading-agent-data-gatherer/);
    assert.match(await text(), /agrees: the same 521 session starts/);

    // Collected is not covered.
    assert.match(await text(), /That is a fetch, not a ready morning/);

    // Execution is defined for a backtest; the broker receipt is live-only; the synthetic run is labelled.
    assert.match(await text(), /A broker receipt is not a precondition for a historical run/);
    assert.match(await text(), /run-[0-9a-f]{12}/);
    assert.ok((await page.locator("#view .pill.synthetic").count()) >= 1);
    assert.match(await text(), /Recorded run · real · counts as evidence/);
    assert.match(await text(), /Synthetic fixture/);
    assert.equal(payload.input_path.execution.synthetic_block.counts_as_evidence, false);
    assert.equal(payload.input_path.execution.definition.broker_receipt.required_for_a_historical_backtest, false);

    // The block's own checks are on the page, and they hold.
    assert.match(
      await text(),
      new RegExp(`Self-checks: ${payload.input_path.checks.results.length}/${payload.input_path.checks.results.length} hold`)
    );
    assert.equal(payload.input_path.checks.ok, true);

    assert.deepEqual(pageErrors, []);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("the Historical data panel is reachable under Configurable inputs and renders as its own view", async () => {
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
    await page.waitForSelector("text=Historical data · what the selected model needs", { timeout: 30000 });

    // The tab is a real link in the navigation, in its own group, not a heading inside another view.
    assert.ok((await page.locator("#tabs .tab-group", { hasText: "Configurable inputs" }).count()) === 1);
    assert.equal(await page.locator('#tabs a[href="#datasources"]').count(), 1);
    assert.equal(await page.locator('#tabs a[href="#datasources"]').textContent(), "Historical data");

    const text = () => page.locator("#view").textContent();
    assert.match(await text(), /usd_l1_25f_h1/);
    assert.match(await text(), /9 series/);
    assert.match(await text(), /Cross-model inventory/);
    assert.match(await text(), /17 series/);
    assert.match(await text(), /Not yet confirmed/);
    assert.match(await text(), /Not yet consumed/);
    assert.match(await text(), /consumed by the legacy run/);
    // The adapter is on the page and is labelled a development run.
    assert.match(await text(), /Gatherer-to-engine adapter/);
    assert.ok((await page.locator("#view .pill.development").count()) >= 1);

    // A gate answers with one of three states. Two are held on this artefact's own evidence and two are closed, so the
    // import is blocked and the page says which states are which rather than printing a bare yes/no.
    const run = payload.data_sources.adapter_run;
    assert.match(await text(), new RegExp(`The import is ${run.importable ? "" : "not "}importable`));
    assert.match(await text(), /2 gate\(s\) held, 2 closed, 0 open/);
    assert.equal((await page.locator("#view .pill.held").count()) >= 2, true, "held gates carry the held pill");
    assert.equal((await page.locator("#view .pill.closed").count()) >= 2, true, "closed gates carry the closed pill");
    assert.equal(await page.locator("#view .pill.gate_open").count(), 0, "no gate is open yet, so none is painted open");
    assert.match(await text(), /A closed gate stops the import; it is not a warning printed beside one\./);
    for (const gate of run.gates) assert.match(await text(), new RegExp(gate.id));

    // The workflow's own answer is printed beside the name its owner wrote, and the conflict is not reconciled away.
    assert.match(await text(), /The workflow that produced the packages/);
    assert.match(await text(), /deployment status \(n8n's own answer\)/);
    assert.match(await text(), /active at request time/);
    assert.match(await text(), /the name its owner wrote/);
    assert.match(await text(), /The name says disabled and the request-time flag says active\./);

    // The engine module's development run: one input, six mornings, every one refused, and no call.
    const consumption = payload.data_sources.engine_consumption;
    assert.match(await text(), /Engine consumption ·/);
    assert.match(await text(), /the version the repository publishes/);
    assert.match(
      await text(),
      new RegExp(`Offered ${consumption.run.sessions_offered} session\\(s\\) · eligible ${consumption.run.sessions_eligible} · the engine read ${consumption.run.sessions_consumed} · refused ${consumption.run.outcomes.blocked} · abstained ${consumption.run.outcomes.abstained} · allowed ${consumption.run.any_call}`)
    );
    assert.equal(consumption.run.any_call, 0);
    assert.match(await text(), /What the engine read, session by session/);
    assert.equal(await page.locator("#view .pill.blocked").count(), consumption.run.outcomes.blocked);
    // The reading state is printed as its own pill: `fresh` here, painted with the collected class.
    assert.equal(await page.locator("#view .pill").filter({ hasText: /^fresh$/ }).count(), consumption.run.sessions_consumed);
    for (const session of consumption.sessions) assert.match(await text(), new RegExp(session.session_date));
    assert.match(await text(), /What it does not prove:/);

    // The Input path view links here instead of repeating the panel.
    await page.goto(`${base}/backtesting.html#inputpath`, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForSelector("text=Input path · the requested period", { timeout: 30000 });
    assert.equal(await page.locator('#view a[href="#datasources"]').count(), 1);
    // Following the link opens the panel.
    await page.locator('#view a[href="#datasources"]').click();
    await page.waitForSelector("text=Historical data · what the selected model needs", { timeout: 30000 });

    assert.deepEqual(pageErrors, []);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
