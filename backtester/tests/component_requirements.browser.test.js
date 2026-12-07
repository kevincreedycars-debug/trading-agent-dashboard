"use strict";

// Every card of the Backtest Engine v2 drawing answers one question, and the same panel answers "what does this
// component require" behind all of them: one row per registered requirement, the agent who answers for the next
// step, and one brief that can be handed to that agent. This test drives the real page. Each card must carry the
// panel for its own step; each row must be the weakest dependency that card itself reports, in the register's
// words; the Required inputs card - which opens a table rather than a step - must carry the same panel; another
// asset's selection must draw no row at all; and the copy button must never say it succeeded when it did not.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { test } = require("node:test");
const { chromium } = require("playwright");

const root = path.resolve(__dirname, "../..");
const register = JSON.parse(fs.readFileSync(path.join(root, "backtester/assets/component-requirements.register.json"), "utf8"));
const manifest = JSON.parse(fs.readFileSync(path.join(root, "backtester/assets/backtest-engine-v2.manifest.json"), "utf8"));
const backtest = manifest.build.assets[0].backtests[0];

// The page's build vocabulary, the panel's requirement vocabulary and the worst-first order - the same two rules
// the panel applies, restated here so a disagreement is a disagreement on the page rather than in this test.
const FROM_BUILD = { available: "ready", in_progress: "in_progress", missing: "missing" };
const ORDER = ["unchecked", "missing", "in_progress", "ready"];
const WORDS = {
  ready: "Ready",
  in_progress: "In progress",
  missing: "Missing",
  decision: "Needs a decision",
  unchecked: "Not yet checked"
};

function expectedStatus(row, reports) {
  if (!row.deps.length) return "unchecked";
  let status = "ready";
  row.deps.forEach(id => {
    const next = reports[id] ? FROM_BUILD[reports[id]] || "unchecked" : "unchecked";
    if (ORDER.indexOf(next) < ORDER.indexOf(status)) status = next;
  });
  if (row.decision && status === "missing") return "decision";
  return status;
}

function serve() {
  const types = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css",
    ".js": "text/javascript",
    ".json": "application/json"
  };
  const server = http.createServer((request, response) => {
    const requested = decodeURIComponent((request.url || "/").split("?")[0]).replace(/^\/+/, "") || "index.html";
    const file = path.resolve(root, requested);
    fs.readFile(file.startsWith(root) ? file : path.join(root, "index.html"), (error, content) => {
      response.writeHead(error ? 404 : 200, {
        "content-type": types[path.extname(file)] || "application/octet-stream"
      });
      response.end(error ? "Not found" : content);
    });
  });
  return new Promise(resolve => server.listen(0, "127.0.0.1", () => resolve(server)));
}

// The page says when it has finished reading the published artefacts, so nothing below is measured against a
// half-drawn page.
async function ready(page) {
  await page.waitForFunction(() => document.querySelector("#crHint").textContent.includes("evidence sources read"));
}

test("every card of the drawing carries the requirements panel for its own step", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  const url = file => `http://127.0.0.1:${server.address().port}/${file}`;
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(url("backtest-engine-v2.html"));
    await ready(page);

    const panel = page.locator("#crStepRequirements .creq");
    const steps = Object.keys(register.elements).filter(id => id !== "required");
    for (const id of steps) {
      await page.locator(`[data-node="${id}"]`).click();
      await page.waitForSelector("#crStepRequirements .creq:not(.creq-empty)");

      // The panel belongs to the step the reader opened, not to a remembered one.
      assert.equal(await panel.getAttribute("data-element"), id, `the panel under ${id} must name ${id}`);
      assert.equal(await panel.getAttribute("data-backtest"), backtest.id, `the panel under ${id} must name ${backtest.id}`);
      assert.equal(await page.locator("#crStepRequirements .creq-title").innerText(), register.title);
      // And it says which backtest and model it is answering for, so the card's identity travels with it.
      const context = await page.locator("#crStepRequirements .creq-context").innerText();
      assert.ok(context.includes(backtest.label), `the ${id} panel must name the selected backtest`);
      assert.ok(context.includes(register.identity.model), `the ${id} panel must name the executable model`);

      // The table says what it is and what its columns mean, so it can be read without the colour of a tag. The
      // page sets its column heads in caps; the words themselves are the register's.
      assert.equal(await page.locator("#crStepRequirements .creq-caption").count(), 1, `the ${id} table must carry a caption`);
      assert.deepEqual(
        (await page.locator("#crStepRequirements thead th").allInnerTexts()).map(name => name.toLowerCase()),
        register.columns.map(name => name.toLowerCase()),
        `the ${id} table must use the register's columns`
      );

      // One row per requirement the register names for this step, in the register's order.
      const rowIds = await page.locator("#crStepRequirements .creq-row").evaluateAll(nodes => nodes.map(node => node.dataset.requirement));
      assert.deepEqual(rowIds, register.elements[id].rows.map(row => row.id), `the ${id} panel must draw the register's rows`);

      // Every row says its status in words and names an owner: neither is left to a shape or a colour alone.
      const words = await page.locator("#crStepRequirements .creq-row .creq-status-word").allInnerTexts();
      assert.equal(words.length, rowIds.length, `every ${id} row must print its status`);
      words.forEach(word => assert.ok(Object.values(WORDS).includes(word), `${id} printed "${word}", which is not a status word on this page`));
      const owners = await page.locator("#crStepRequirements .creq-row .creq-owner").allInnerTexts();
      assert.equal(owners.length, rowIds.length, `every ${id} row must name who answers for it`);
      owners.forEach(owner => assert.match(owner.trim(), /./, `${id} left an owner blank`));
      const marks = await page.locator("#crStepRequirements .creq-row .creq-status").evaluateAll(nodes => nodes.map(node => node.dataset.status));
      assert.equal(marks.length, rowIds.length, `every ${id} row must carry its status as data, not only as a colour`);

      // The requirement and its status share the first column: "what is missing" is answered where the reader is
      // already looking, rather than in a column of its own.
      const headings = await page.locator("#crStepRequirements .creq-row th").evaluateAll(nodes => nodes.map(node => ({
        requirement: node.querySelector(".creq-requirement") ? node.querySelector(".creq-requirement").textContent : "",
        status: node.querySelector(".creq-status") ? node.querySelector(".creq-status").dataset.status : ""
      })));
      assert.equal(headings.length, rowIds.length, `every ${id} row must head its own requirement`);
      headings.forEach((cell, index) => {
        assert.match(cell.requirement, /./, `${id} row ${index} left the requirement heading blank`);
        assert.ok(Object.keys(WORDS).includes(cell.status), `${id} row ${index} must carry its status in the first column`);
      });

      // The state above the table speaks, and the brief is offered on the panel rather than elsewhere.
      assert.match((await page.locator("#crStepRequirements .creq-state").innerText()).trim(), /./, `the ${id} panel must say where it stands`);
      assert.equal(await page.locator("#crStepRequirements .creq-copy").innerText(), register.copy.label);
      assert.equal(await page.locator("#crStepRequirements .creq-foot").count(), 1, `the ${id} panel must say where its rows come from`);
    }

    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});

test("each row is the weakest dependency the card itself reports, and another selection draws no row", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    const requests = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("request", request => requests.push({ method: request.method(), url: request.url() }));
    await page.goto(`${base}/backtest-engine-v2.html`);
    await ready(page);
    // The page's own furniture - stylesheets and the fonts they name - has loaded by now. Everything recorded
    // from here is what opening a panel and copying its brief cause.
    requests.length = 0;

    // The Historical data card reports its dependencies in the inspector. The panel must repeat exactly those
    // reports: a row is ready only when every dependency it names is, and any that the card is not reporting
    // leaves the row unchecked rather than ready.
    await page.locator('[data-node="history"]').click();
    await page.waitForSelector("#crStepRequirements .creq:not(.creq-empty)");
    const reports = await page.locator("#crInspectorBody .cr-dep-row").evaluateAll(nodes =>
      Object.fromEntries(nodes.map(node => [node.dataset.dependency, node.dataset.status])));
    assert.ok(Object.keys(reports).length, "the Historical data card must report its own dependencies");
    const shown = await page.locator("#crStepRequirements .creq-row").evaluateAll(nodes =>
      nodes.map(node => node.dataset.requirement));
    const printed = await page.locator("#crStepRequirements .creq-row").evaluateAll(nodes =>
      nodes.map(node => node.querySelector(".creq-status-word").textContent.trim()));
    shown.forEach((id, index) => {
      const spec = register.elements.history.rows.find(row => row.id === id);
      const status = expectedStatus(spec, reports);
      assert.equal(printed[index], WORDS[status], `history/${id} must read ${status} from the card's own reports`);
    });

    // The Required inputs card opens a table rather than a step, so the panel is mounted under the table itself
    // and draws the same rows for the same card.
    await page.locator('[data-node="required"]').click();
    assert.equal(await page.locator("#crProgress").isVisible(), true);
    await page.waitForSelector("#crRequiredRequirements .creq:not(.creq-empty)");
    assert.equal(await page.locator("#crRequiredRequirements .creq").getAttribute("data-element"), "required");
    assert.deepEqual(
      await page.locator("#crRequiredRequirements .creq-row").evaluateAll(nodes => nodes.map(node => node.dataset.requirement)),
      register.elements.required.rows.map(row => row.id)
    );

    // Opened a second time, the table carries one panel rather than a stack of them: the page clears the host it
    // draws into, so a reader never meets two copies of the same requirement row.
    await page.keyboard.press("Escape");
    await page.locator('[data-node="required"]').click();
    await page.waitForSelector("#crRequiredRequirements .creq:not(.creq-empty)");
    assert.equal(await page.locator("#crRequiredRequirements").count(), 1, "the table must hold exactly one requirements panel");
    assert.equal(await page.locator("#crProgress .creq").count(), 1, "a second opening must not stack a second panel");

    // The line above the table counts the rows the table draws, rather than publishing a number beside them.
    const requiredStatuses = await page.locator("#crRequiredRequirements .creq-row").evaluateAll(nodes => nodes.map(node => node.dataset.status));
    requiredStatuses.forEach(status => assert.ok(Object.keys(WORDS).includes(status), `the required-inputs panel printed the unknown status ${status}`));
    assert.match(
      await page.locator("#crRequiredRequirements .creq-state").innerText(),
      new RegExp(`${requiredStatuses.filter(status => status === "ready").length} of ${requiredStatuses.length} ready`),
      "the state line must count the rows the table draws"
    );

    // Another asset publishes no backtest, and the register is not for it: no row is borrowed to fill the space,
    // and the table is put away with the drawing.
    await page.selectOption("#crAsset", "EUR");
    await page.waitForFunction(() => document.querySelectorAll(".cr-node").length === 0);
    assert.equal(await page.locator("#crProgress").isVisible(), false);
    assert.equal(await page.locator(".creq").count(), 0, "a selection the register does not name must draw no requirement row");

    // Back to the registered selection, the panel is drawn again from a fresh read rather than left as a stale
    // copy of the last step.
    await page.selectOption("#crAsset", "USD");
    await page.waitForFunction(() => document.querySelectorAll(".cr-node").length > 0);
    await page.locator('[data-node="results"]').click();
    await page.waitForSelector("#crStepRequirements .creq:not(.creq-empty)");
    assert.equal(await page.locator("#crStepRequirements .creq").getAttribute("data-element"), "results");
    assert.equal(await page.locator("#crStepRequirements .creq").getAttribute("data-backtest"), backtest.id);

    // Reading a panel starts nothing: every request it causes is a GET for a file on this page's own origin, and
    // none of them asks a workflow to collect, run or score anything.
    assert.ok(requests.length, "opening a panel must read the register rather than draw from memory");
    assert.equal(requests.every(request => request.method === "GET"), true, "opening the panel must not write anything");
    assert.equal(requests.every(request => request.url.startsWith(base)), true, "opening the panel must not call out to another service");
    // A collection *feed* is a static file this page reads, so the word "collect" is not by itself a side
    // effect: what the panel may not do is reach a workflow, a webhook, a run or a score endpoint.
    assert.equal(requests.some(request => /webhook|n8n|\/run\b|score|\/trigger\b/i.test(request.url)), false, "the panel must not start a collection, a run or a score");

    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});

test("the copy button reports what the clipboard did, and a refusal shows the brief instead of claiming success", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  const url = file => `http://127.0.0.1:${server.address().port}/${file}`;
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, permissions: ["clipboard-read", "clipboard-write"] });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(url("backtest-engine-v2.html"));
    await ready(page);
    await page.locator('[data-node="results"]').click();
    await page.waitForSelector("#crStepRequirements .creq:not(.creq-empty)");

    // Copied: the button says so, and what landed on the clipboard is the brief with the registered identity on
    // it, the work it requests, and what it does not claim.
    const say = page.locator("#crStepRequirements .creq-say");
    const out = page.locator("#crStepRequirements .creq-brief");
    await page.locator("#crStepRequirements .creq-copy").click();
    await page.waitForFunction(() => document.querySelector("#crStepRequirements .creq-say").textContent.trim().length > 0);
    assert.equal(await say.innerText(), register.copy.copied);
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(copied, /^TASK BRIEF/, "the brief must open by saying what it is");
    assert.ok(copied.includes(backtest.id), "the brief must name the registered backtest, so an agent need not guess which model");
    assert.ok(copied.includes(register.copy.request), "the brief must say it requests work rather than reporting it");
    assert.ok(copied.includes(register.copy.not_claimed_heading.toUpperCase()), "the brief must carry what it does not claim");
    assert.ok(copied.includes(register.copy.not_claimed[0]), "the brief must not leave the reader to infer the limits");
    assert.equal(await out.isVisible(), false, "a brief that was copied must not also be dumped under the button");

    // Refused: the panel says the clipboard refused it and shows the same brief, so the reader is never told it
    // was copied when it was not.
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText: () => Promise.reject(new Error("clipboard denied")) }
      });
    });
    await page.locator("#crStepRequirements .creq-copy").click();
    await page.waitForFunction(() => document.querySelector("#crStepRequirements .creq-brief").hidden === false);
    assert.equal(await say.innerText(), register.copy.failed);
    assert.equal(await out.isVisible(), true, "a refused brief must be readable on the page");
    assert.match(await out.innerText(), /^TASK BRIEF/);

    assert.deepEqual(errors, []);
  } finally {
    await context.close();
    await browser.close();
    server.close();
  }
});

test("on a phone the panel stacks into a labelled list rather than sending the reader sideways", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  const url = file => `http://127.0.0.1:${server.address().port}/${file}`;
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(url("backtest-engine-v2.html"));
    await ready(page);
    await page.locator('[data-node="history"]').click();
    await page.waitForSelector("#crStepRequirements .creq:not(.creq-empty)");

    // The table is not scrolled sideways to be read: each row becomes a labelled list, and the column names the
    // header would have given are printed beside the values instead.
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, "the panel must not widen the page");
    assert.equal(
      await page.locator("#crStepRequirements .creq-row td").first().evaluate(node => getComputedStyle(node).display),
      "grid",
      "the phone layout must stack each row's columns"
    );
    const labels = await page.locator("#crStepRequirements .creq-row td").evaluateAll(nodes => nodes.map(node => node.dataset.label));
    assert.ok(labels.includes(register.columns[1]), "the next action keeps its column's name when stacked");
    assert.ok(labels.includes(register.columns[2]), "the owner keeps its column's name when stacked");
    assert.equal(labels.includes(register.columns[0]), false, "the requirement is the row's own heading, so it repeats no column name");
    // The heading keeps the requirement and its status together at the top of each stacked row, so the phone reader
    // meets "what is missing" first rather than last.
    assert.equal(await page.locator("#crStepRequirements .creq-row th .creq-status").count(), register.elements.history.rows.length);
    assert.equal(await page.locator("#crStepRequirements .creq-row").count(), register.elements.history.rows.length);
    assert.equal(await page.locator("#crStepRequirements .creq-copy").isVisible(), true);

    // The sheet is put away, not left open behind the drawing.
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("#crInspector").evaluate(node => node.classList.contains("is-open")), false, "the sheet must close with the panel");

    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
test("switching between two backtests of the same asset reloads the panel rather than inheriting it", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    // A second registration for the same asset, added only to this browser's copy of the manifest: two dropdown
    // entries for USD are what the page has to survive, and the second one must inherit nothing from the first.
    const twoBacktests = JSON.parse(JSON.stringify(manifest));
    const second = JSON.parse(JSON.stringify(backtest));
    second.id = "usd-25-factor-backtest-second-registration";
    second.label = "USD 25-factor backtest (second registration)";
    twoBacktests.build.assets[0].backtests.push(second);
    await page.route("**/backtest-engine-v2.manifest.json", route =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(twoBacktests) }));

    await page.goto(`${base}/backtest-engine-v2.html`);
    await ready(page);
    assert.deepEqual(
      await page.$$eval("#crBacktest option", options => options.map(option => option.textContent)),
      [backtest.label, second.label],
      "the backtest list offers both registrations for the same asset"
    );

    // The registered backtest draws the register's rows on its own cards.
    await page.locator('[data-node="history"]').click();
    await page.waitForSelector("#crStepRequirements .creq:not(.creq-empty)");
    assert.equal(await page.locator("#crStepRequirements .creq").getAttribute("data-backtest"), backtest.id);
    assert.deepEqual(
      await page.locator("#crStepRequirements .creq-row").evaluateAll(nodes => nodes.map(node => node.dataset.requirement)),
      register.elements.history.rows.map(row => row.id)
    );

    // The second registration of the same asset is another backtest: the panel refuses it, borrows no row, and
    // still says who answers for it rather than leaving the reader with an empty box.
    await page.selectOption("#crBacktest", second.id);
    await page.locator('[data-node="history"]').click();
    await page.waitForSelector("#crStepRequirements .creq-empty");
    assert.equal(await page.locator("#crStepRequirements .creq").getAttribute("data-reason"), "mismatch");
    assert.equal(await page.locator("#crStepRequirements .creq-title").innerText(), register.empty.mismatch.title);
    assert.equal(await page.locator("#crStepRequirements .creq-row").count(), 0, "a second registration of the same asset inherits no component row");
    assert.match(await page.locator("#crStepRequirements .creq-empty-owner").innerText(), /./, "an empty panel still names the agent");
    assert.match(await page.locator("#crStepRequirements .creq-empty-next").innerText(), /^Next action:/);

    // A reload keeps the registered selection rather than quietly returning to the default backtest, and the
    // panel is drawn again for the backtest that is actually selected.
    await page.reload();
    await ready(page);
    assert.equal(await page.inputValue("#crBacktest"), second.id, "a reload must keep the backtest the reader chose");
    await page.locator('[data-node="history"]').click();
    await page.waitForSelector("#crStepRequirements .creq-empty");
    assert.equal(await page.locator("#crStepRequirements .creq").getAttribute("data-reason"), "mismatch");

    // The factor checklist under Required inputs refuses for the same reason, so the two tables cannot disagree
    // about which backtest they are describing.
    await page.locator('[data-node="required"]').click();
    await page.waitForSelector("#crRequiredRequirements .creq-empty");
    assert.equal(await page.locator("#crRequiredRequirements .creq-row").count(), 0);
    assert.equal(await page.locator("#crRequiredRequirements .creq").getAttribute("data-reason"), "mismatch");

    // Back to the registered backtest, the rows are drawn again rather than left as the refusal.
    await page.selectOption("#crBacktest", backtest.id);
    await page.locator('[data-node="history"]').click();
    await page.waitForSelector("#crStepRequirements .creq:not(.creq-empty)");
    assert.equal(await page.locator("#crStepRequirements .creq").getAttribute("data-backtest"), backtest.id);
    assert.equal(await page.locator("#crStepRequirements .creq-row").count(), register.elements.history.rows.length);

    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});

test("a slow register read cannot paint a panel for a selection the reader has already left", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    // The register is the slowest read on the page. Delaying it is how a late response is made to race the
    // reader, so the test can prove the panel drops it rather than drawing the previous selection's rows.
    await page.route("**/component-requirements.register.json", async route => {
      await new Promise(resolve => setTimeout(resolve, 700));
      await route.continue();
    });

    await page.goto(`${base}/backtest-engine-v2.html`);
    await ready(page);
    await page.locator('[data-node="results"]').click();
    await page.locator('[data-node="history"]').click();
    // Another asset and back while the read is still in flight: the page draws no tree for an asset with no
    // registered backtest, and the panel follows the tree rather than staying behind.
    await page.selectOption("#crAsset", "EUR");
    await page.waitForFunction(() => document.querySelectorAll(".cr-node").length === 0);
    assert.equal(await page.locator(".creq").count(), 0, "an asset with no backtest draws no requirement panel");
    await page.selectOption("#crAsset", "USD");
    await page.locator('[data-node="matrix"]').click();

    await page.waitForSelector("#crStepRequirements .creq");
    const panel = page.locator("#crStepRequirements .creq");
    assert.equal(await panel.getAttribute("data-element"), "matrix", "the panel names the step the reader is on");
    assert.equal(await panel.getAttribute("data-backtest"), backtest.id, "and the backtest the reader is on");
    assert.equal(await page.locator("#crInspectorBody .creq").count(), 1, "the dropped read leaves no second panel behind");
    assert.deepEqual(
      await page.locator("#crStepRequirements .creq-row").evaluateAll(nodes => nodes.map(node => node.dataset.requirement)),
      register.elements.matrix.rows.map(row => row.id),
      "the rows are the current step's, not the step the reader left"
    );

    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});