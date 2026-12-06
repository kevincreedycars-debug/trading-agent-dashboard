"use strict";

// The Historical data view as a reader works from it: the test's own context first (asset, model, dataset, period,
// each labelled as either what the link named or this page's default), then one checklist row per registered factor
// with the weakest of its sources deciding the answer and the next action written out, and only then the technical
// inventory, collapsed. It also pins the things this view depends on: the status is never painted better than the
// rows support, no factor row is dropped because it has no source, an open row carries no count, a selection this
// page cannot answer is answered with nothing, and a reconstruction is never demoted for want of a receipt.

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

    // 1b. All five values a reader can arrive with are shown, and a link that names none of them says so once, in
    //     words, so a default is never mistaken for a selection. The dataset and the backtest are shown as absences
    //     rather than defaults, because this page publishes no value of its own for either.
    const tileLabels = await page.locator(".ds-context-item .ds-context-label").evaluateAll((nodes) => nodes.map((node) => node.textContent.trim()));
    assert.deepEqual(tileLabels, ["Asset", "Backtest", "Model", "Dataset", "Period"]);
    assert.equal(await page.locator(".ds-context-tag-default").count(), 5);
    assert.match(await page.locator(".ds-context-note").innerText(), /this page's own defaults/);
    assert.match(await page.locator(".ds-context").innerText(), /No backtest identity published/);

    // 1c. A link that names nothing has nothing to hand back, so the way back stays the diagram's own plain address:
    //     the page never invents a query string, and the diagram's test pins this exact href as the way back.
    assert.equal(await page.locator("#back-to-v2").getAttribute("href"), "backtest-engine-v2.html");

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
      if (counted && c.sessions === c.requested) return ["verified", "reconstructed"].indexOf(row.verification && row.verification.state) >= 0 ? "ready" : "awaiting_checks";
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

    // 11. An open row is three answers and one link: what is missing, the next action and the agent responsible. The
    //     count and the receipt are not repeated in the row; they are behind the Technical diagnostics link.
    await page.setViewportSize({ width: 1280, height: 1000 });
    await page.waitForTimeout(150);
    const withSource = contract.factors.find((factor) => (factor.series || []).some((id) => rows.has(id)));
    const openRow = page.locator(".ds-check", { has: page.locator(".ds-check-name", { hasText: new RegExp(`^${escape(withSource.name)}$`) }) });
    await openRow.locator("summary").click();
    const openBody = await openRow.locator(".ds-check-body").innerText();
    assert.match(openBody, /What is missing:/);
    assert.match(openBody, /Next action:/);
    assert.match(openBody, /Responsible:/);
    assert.doesNotMatch(openBody, /\d+ of \d+ sessions/, "the measured count stays out of an open row");
    assert.doesNotMatch(openBody, /receipt:/i, "the receipt stays out of an open row");
    assert.doesNotMatch(openBody, /Measured:/, "the row does not restate a measurement");
    assert.match(openBody, /Counts, receipts and the source's own evidence:/);
    assert.equal(await openRow.locator(".ds-check-tech a").innerText(), "Technical diagnostics");

    // 12. That link opens the inventory in place. The page re-renders on hashchange, so a hash it does not route would
    //     send the reader to the overview tab instead of to the evidence.
    await openRow.locator(".ds-check-tech a").click();
    await page.waitForTimeout(150);
    assert.equal(await page.evaluate(() => location.hash), "#datasources");
    assert.equal(await page.locator("#technical-diagnostics").evaluate((node) => node.open), true);
    assert.equal(await page.locator(".ds-check-list .ds-check").count(), contract.factors.length, "the checklist is still on the page");
    assert.match(await page.locator("#technical-diagnostics").innerText(), /verification: .*— receipt: /);

    // 13. Readiness is the payload's own rule: a full count with a reconstruction recorded is ready, and a missing
    //     receipt on its own never demotes a source. A verification that is not reported at all is not painted ready.
    const rule = await page.evaluate(() => ({
      verified: checkReading({ collection: { sessions: 10, requested: 10 }, verification: { state: "verified" } }),
      reconstructed: checkReading({ collection: { sessions: 10, requested: 10 }, verification: { state: "reconstructed" } }),
      unreported: checkReading({ collection: { sessions: 10, requested: 10 }, verification: { state: "not_reported" } }),
      short: checkReading({ collection: { sessions: 9, requested: 10, state: "partial" }, verification: { state: "reconstructed" } })
    }));
    assert.deepEqual(rule, { verified: "ready", reconstructed: "ready", unreported: "awaiting_checks", short: "partial" });

    // 14. A link that names this page's own selection keeps the checklist, labels the arrived values as arriving, and
    //     the way back carries all four values rather than dropping the reader wherever the diagram last stood.
    const ownPeriod = `${ds.period.start}..${ds.period.end}`;
    const ownModel = ds.summary.selected_model.key;
    await page.goto(`${base}/backtesting.html?asset=USD&model=${encodeURIComponent(ownModel)}&period=${ownPeriod}#datasources`, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForSelector(".ds-check-list .ds-check", { timeout: 30000 });
    assert.equal(await page.locator(".ds-context-tag-link").count(), 3, "asset, model and period are labelled as arriving from the link");
    assert.equal(await page.locator(".ds-context-tag-default").count(), 2, "the dataset and the backtest, which this page publishes nothing for, stay stated absences");
    assert.match(await page.locator(".ds-context-note").innerText(), /Your link named asset, model and period\./);
    const backHref = await page.locator("#back-to-v2").getAttribute("href");
    for (const [key, value] of Object.entries({ asset: "USD", model: ownModel, period: ownPeriod })) {
      assert.ok(backHref.includes(`${key}=${encodeURIComponent(value)}`), `the return link carries ${key}: ${backHref}`);
    }

    // 15. A link that names another test withholds this page's checklist instead of printing USD answers under the
    //     arriving heading, and no measured count arrives with the wrong selection.
    await page.goto(`${base}/backtesting.html?asset=BTCUSD&model=btc_l1_1f_h4#datasources`, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForSelector("#view .ds-mismatch", { timeout: 30000 });
    assert.equal(await page.locator(".ds-check-list").count(), 0, "the checklist is withheld");
    assert.equal(await page.locator("#view .ds-context").count(), 0, "no context strip of this page's own is printed");
    assert.equal(await page.locator("#view .progress-summary").count(), 0, "the five answers are withheld too");
    assert.equal(await page.locator("#technical-diagnostics").count(), 0, "and so is the inventory");
    const withheld = await page.locator("#view .ds-mismatch").innerText();
    assert.match(withheld, /No checklist for the selection this link names/);
    assert.match(withheld, /BTCUSD/);
    assert.match(withheld, /btc_l1_1f_h4/);
    assert.match(withheld, new RegExp(ownModel));
    assert.doesNotMatch(await page.locator("#view").innerText(), /\d+ of \d+ sessions/, "no measured count arrives with the wrong selection");
    // And the way back carries the reader's own two values, not this page's period attached to them.
    const withheldBack = await page.locator("#back-to-v2").getAttribute("href");
    assert.ok(withheldBack.includes("asset=BTCUSD") && withheldBack.includes("model=btc_l1_1f_h4"), withheldBack);
    assert.equal(/period=/.test(withheldBack), false, "this page's period is not attached to another selection");

    // 16. The diagram's challenger backtest names its own model, and this page publishes no checklist for it. The link
    //     is answered with the identity gap - both names, nothing measured - rather than with this page's factors
    //     relabelled as the challenger's, and the way back keeps every value the reader arrived with.
    const challenger = "usd-layer1-challenger-v1";
    await page.goto(`${base}/backtesting.html?asset=USD&backtest=usd-25-factor-research&model=${challenger}&dataset=dgs2-session-package-v1&period=${ownPeriod}#datasources`, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForSelector("#view .ds-mismatch", { timeout: 30000 });
    assert.equal(await page.locator(".ds-check-list .ds-check").count(), 0, "no factor of this page's is printed as the challenger's requirement");
    assert.equal(await page.locator("#data-progress").count(), 0, "and no progress of this page's is printed as its progress");
    const gap = (await page.locator("#view .ds-mismatch").innerText()).replace(/\s+/g, " ");
    assert.match(gap, /identity gap between two pages/);
    assert.match(gap, new RegExp(challenger));
    assert.match(gap, new RegExp(ownModel));
    assert.match(gap, /usd-25-factor-research/);
    assert.doesNotMatch(gap, /sessions packaged/, "no measured count arrives with the refused selection");
    const gapBack = await page.locator("#back-to-v2").getAttribute("href");
    for (const value of ["asset=USD", "backtest=usd-25-factor-research", `model=${challenger}`, "dataset=dgs2-session-package-v1", `period=${ownPeriod}`]) {
      assert.ok(gapBack.includes(value), `the way back carries ${value}: ${gapBack}`);
    }

    assert.deepEqual(pageErrors, []);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

