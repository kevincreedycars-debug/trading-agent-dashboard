// The approved presentation groups technical evidence into a simple three-band flow.
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const http=require("node:http");
const path=require("node:path");
const {chromium}=require("playwright");
const root=path.resolve(__dirname,"../..");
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


for (const width of [1440,1180,860,768,390]) {
 test(`approved flow and inspector at ${width}px`,async()=>{
  const server=await serve(); const browser=await chromium.launch({headless:true});
  try {
   const page=await browser.newPage({viewport:{width,height:1000}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(`http://127.0.0.1:${server.address().port}/backtest-engine-v2.html`);
   await page.waitForFunction(()=>document.querySelector('#crHint').textContent.includes('evidence sources read'));
   assert.equal(await page.locator('.cr-band').count(),3);
   assert.equal(await page.locator('.cr-node').count(),10);
   assert.equal(await page.locator('.cr-node .cr-pip').count(),0);
   assert.equal(await page.locator('.cr-wire').count(),9);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   await page.locator('[data-node="call"]').click();
   assert.equal(await page.locator('#crInspectorTitle').innerText(),'Generate call');
   assert.ok(await page.locator('#crInspectorBody a[href*="/workflow/89uk5JnPbWPL5lGD"]').count());
   await page.locator('#crInspectorBody summary').filter({hasText:'Fresh-call proof'}).click();
   assert.equal(await page.locator('#crInspectorBody [data-dimension="deployed"]').count()>0,true);
   await page.keyboard.press('Escape');
   if(width<=1000) assert.equal(await page.locator('#crInspector').evaluate(n=>n.classList.contains('is-open')),false);
   else assert.equal(await page.locator('.cr-node.is-selected').count(),0);
   // The table opens at this width too, and it stacks rather than sending the reader sideways to read it.
   await page.locator('[data-node="required"]').click();
   assert.equal(await page.locator('#crProgress').isVisible(),true);
   assert.equal(await page.locator('.cr-req-table tbody tr').count()>0,true);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   await page.keyboard.press('Escape');
   assert.equal(await page.locator('#crProgress').isVisible(),false);
   await page.locator('#crZoomIn').click();await page.locator('#crZoomFit').click();
   assert.equal(await page.locator('#crZoomValue').innerText(),'100%');
   await page.locator('#crMotion').click();assert.equal(await page.locator('#crMotion').getAttribute('aria-pressed'),'false');
   assert.deepEqual(errors,[]);
  } finally {await browser.close();server.close();}
 });
}

// The bar and the rail are the dashboard's, not this page's. This page may draw a control room beside them,
// but it may not rename the brand, hide the rail's head, foot or clocks, or rebuild the rail into a shorter
// list of its own: the entries, their order and their visibility are measured against a second served page
// that carries the same shared block, so a page-level override or a script that rewrites the rail fails here.
test("the page keeps the dashboard's own bar and rail", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  const url = file => `http://127.0.0.1:${server.address().port}/${file}`;
  const read = view => view.evaluate(() => {
    const shown = node => Boolean(node) && getComputedStyle(node).display !== "none";
    const rail = document.querySelector(".side-rail");
    return {
      brand: document.querySelector(".topbar-brand")?.textContent.trim(),
      meta: shown(document.querySelector(".topbar-meta")),
      date: document.querySelector("#currentDate")?.textContent.trim(),
      clock: document.querySelector("#topbarClock")?.textContent.trim(),
      head: shown(document.querySelector(".side-rail-head")),
      foot: shown(document.querySelector(".side-rail-foot")),
      railWidth: Math.round(rail.getBoundingClientRect().width),
      entries: Array.from(document.querySelectorAll(".side-rail-tabs > *")).map(node => {
        const [kind] = node.className.split(" ");
        return `${kind}: ${(node.textContent || "").trim().replace(/\s+/g, " ")}`;
      })
    };
  });
  try {
    for (const width of [1440, 390]) {
      const shared = await browser.newPage({ viewport: { width, height: 1000 } });
      await shared.goto(url("standing-dashboard.html"));
      const expected = await read(shared);
      const page = await browser.newPage({ viewport: { width, height: 1000 } });
      await page.goto(url("backtest-engine-v2.html"));
      await page.waitForFunction(() => document.querySelector("#crHint").textContent.includes("evidence sources read"));
      const seen = await read(page);
      assert.equal(seen.brand, "Asset Directional Movement Dashboard", `the ${width}px bar must keep the dashboard's brand`);
      assert.deepEqual(seen.entries, expected.entries, `the ${width}px rail must offer the dashboard's entries in its order`);
      assert.deepEqual(
        { meta: seen.meta, head: seen.head, foot: seen.foot, railWidth: seen.railWidth },
        { meta: expected.meta, head: expected.head, foot: expected.foot, railWidth: expected.railWidth },
        `the ${width}px bar and rail must be shown exactly as the dashboard shows them`
      );
      const evidence = seen.entries.findIndex(entry => entry.startsWith("side-rail-group: Evidence"));
      assert.ok(evidence >= 0, `the ${width}px rail must keep its Evidence group`);
      assert.match(seen.entries[evidence + 1], /^side-rail-link: Backtest Engine v2$/, `the ${width}px rail must keep Backtest Engine v2 directly below Evidence`);
      assert.doesNotMatch(seen.date, /Loading/, `the ${width}px bar must fill in the date`);
      assert.match(seen.clock, /UK \d{2}:\d{2} \| ET \d{2}:\d{2}/, `the ${width}px bar must run both clocks`);
      await page.close();
      await shared.close();
    }
  } finally { await browser.close(); server.close(); }
});

// The required-inputs table is the page's answer to "what data do we need, and where are we", and it stays
// closed until the Required inputs card in the drawing asks for it: the drawing leads, and the table is a
// question the reader chooses to ask. One row per declared input, one column per question the reader asks in.
test("the required-inputs table opens from the drawing, closes, and resets on a new choice", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  const url = file => `http://127.0.0.1:${server.address().port}/${file}`;
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(url("backtest-engine-v2.html"));
    await page.waitForFunction(() => document.querySelector("#crHint").textContent.includes("evidence sources read"));

    // Closed to begin with: the drawing is what the reader sees, and the card says what pressing it does.
    const card = page.locator('[data-node="required"]');
    assert.equal(await page.locator("#crProgress").isVisible(), false);
    assert.equal(await card.getAttribute("aria-expanded"), "false");
    assert.equal(await card.locator(".cr-node-toggle").innerText(), "Show table");

    // Pressed, it opens on the four columns, one row per declared input.
    await card.click();
    assert.equal(await page.locator("#crProgress").isVisible(), true);
    assert.equal(await card.getAttribute("aria-expanded"), "true");
    assert.equal(await card.locator(".cr-node-toggle").innerText(), "Hide table");
    assert.deepEqual(
      await page.locator(".cr-req-table thead th").allTextContents(),
      ["Required input", "Collected", "Still missing", "Responsible agent"]
    );
    assert.equal(await page.locator(".cr-req-table tbody tr").count(), 9);
    // The rows are this model's own declared data inputs, and the caption says both what they are and what
    // they are not, so the table is never read as the 25 research factors or as the whole requirement set.
    assert.equal(await page.locator(".cr-progress-title").innerText(), "The nine data inputs this model declares");
    const caption = await page.locator(".cr-req-caption").innerText();
    assert.match(caption, /nine inputs/);
    assert.match(caption, /not the 25 research factors/);
    assert.match(caption, /not a complete requirement set/);
    assert.match(await page.locator(".cr-progress-summary").innerText(), /6 of 521 sessions packaged/);
    // The state line points at the panel that names every reason, not at a table of nine inputs.
    const stateLine = await page.locator(".cr-progress-state").innerText();
    assert.match(stateLine, /^Not ready: \d+ reasons\./);
    assert.match(stateLine, /Historical data panel names every reason/);
    // The table is drawn above the drawing it was asked for from, so the reader is not sent past it.
    assert.equal(await page.locator("#crProgress").evaluate(node =>
      (node.compareDocumentPosition(document.querySelector("#crBands")) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0), true);

    // Each row states a count, the sessions still missing and the agent who answers for it.
    const vix = page.locator('[data-requirement="cboe_vix_close"]');
    assert.equal(await vix.getAttribute("data-state"), "partial");
    const vixCells = vix.locator("td");
    assert.match(await vixCells.nth(0).innerText(), /486 of 521 sessions/);
    assert.match(await vixCells.nth(1).innerText(), /35 sessions/);
    assert.equal(await vixCells.nth(2).getAttribute("data-agent"), "data-gathering-agent");
    const licensed = page.locator('[data-requirement="lbma_gold_pm_usd"]');
    assert.equal(await licensed.getAttribute("data-state"), "none");
    assert.match(await licensed.innerText(), /0 of 521 sessions/);
    assert.match(await licensed.innerText(), /521 sessions/);
    assert.match(await licensed.innerText(), /Licensed source/);
    assert.equal(await licensed.locator("[data-agent=\"data-licensing-owner\"]").count(), 1);
    // An input the audit does not measure reads "Not yet reported" on both sides: it is not a zero, and it is
    // not a missing requirement either - only the record itself can say a requirement is undefined.
    const unmeasured = page.locator('[data-requirement="ice_dxy_0500_fixing"]');
    assert.equal(await unmeasured.getAttribute("data-state"), "not_reported");
    assert.equal(await unmeasured.locator("td").nth(0).locator(".cr-req-value").innerText(), "Not yet reported");
    assert.equal(await unmeasured.locator("td").nth(1).locator(".cr-req-value").innerText(), "Not yet reported");
    assert.doesNotMatch(await unmeasured.innerText(), /Requirement not yet defined/);
    assert.match(await unmeasured.innerText(), /Not measured by the audit/);
    assert.equal(await unmeasured.locator('[data-agent="model-owner"]').count(), 1);
    // Every row names an agent, and the foot names the next move and the date the record was read.
    assert.equal(await page.locator(".cr-req-table tbody td[data-agent=\"unassigned\"]").count(), 0);
    assert.match(await page.locator(".cr-progress-next").innerText(), /^Next: Data gatherer/);
    assert.match(await page.locator(".cr-progress-foot-note").innerText(), /2026-12-03/);
    assert.match(await page.locator("#crAnnounce").textContent(), /Required inputs opened: 9 inputs/);
    // A rate with no scored session is not printed as 0%, and it sits behind its own disclosure.
    assert.match(await page.locator(".cr-progress-more .cr-progress-results").textContent(), /no scored session/);

    // The panel's own button closes it and hands the reader back to the card.
    await page.locator("[data-requirements-close]").click();
    assert.equal(await page.locator("#crProgress").isVisible(), false);
    assert.equal(await card.getAttribute("aria-expanded"), "false");
    assert.equal(await page.evaluate(() => (document.activeElement.dataset || {}).node), "required");

    // Pressed again it opens, and Escape is the other way out.
    await card.click();
    assert.equal(await page.locator("#crProgress").isVisible(), true);
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("#crProgress").isVisible(), false);
    assert.match(await page.locator("#crAnnounce").textContent(), /Required inputs closed/);

    // Choosing a step asks the inspector a different question, so the table goes away rather than standing
    // under an answer to something else.
    await card.click();
    await page.locator('[data-node="call"]').click();
    assert.equal(await page.locator("#crProgress").isVisible(), false);
    assert.equal(await page.locator("#crInspectorTitle").innerText(), "Generate call");

    // Another asset has no registered backtest, so it publishes no table of this asset's numbers.
    await card.click();
    assert.equal(await page.locator("#crProgress").isVisible(), true);
    await page.selectOption("#crAsset", "EUR");
    assert.equal(await page.locator("#crProgress").isVisible(), false);
    assert.equal(await page.locator(".cr-req-table").count(), 0);
    // And back on USD the table is closed until it is asked for again.
    await page.selectOption("#crAsset", "USD");
    await page.waitForFunction(() => document.querySelectorAll(".cr-node").length > 0);
    assert.equal(await page.locator("#crProgress").isVisible(), false);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); server.close(); }
});

// "The audit did not measure it" and "the model has not defined it" are two different statements, and the table
// keeps them apart: a row with no measurement reads "Not yet reported" on both sides, and only a record that says
// the requirement itself is undefined prints "Requirement not yet defined". One served record is rewritten in
// flight to carry both cases, so the difference is read from the page's own output rather than from the manifest.
test("a missing measurement is reported, never read as an undefined requirement", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  const url = file => `http://127.0.0.1:${server.address().port}/${file}`;
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/data/usd-layer1-inputs/gatherer-status-v2.json*", async route => {
      const response = await route.fetch();
      const body = await response.json();
      const rows = body.progress.missing.series;
      const unmeasured = rows.find(row => row.id === "cboe_vix_close");
      Object.assign(unmeasured, {
        access: "present",
        collection: "not_reported",
        sessions: null,
        reason: "the audit published no close for this window"
      });
      const undefinedRequirement = rows.find(row => row.id === "ice_dxy_0500_fixing");
      Object.assign(undefinedRequirement, {
        requirement_defined: false,
        reason: "the model names a fixing whose series has not been named"
      });
      await route.fulfill({ response, json: body });
    });
    await page.goto(url("backtest-engine-v2.html"));
    await page.waitForFunction(() => document.querySelector("#crHint").textContent.includes("evidence sources read"));
    await page.locator('[data-node="required"]').click();

    // No measurement, and nothing says the requirement is undefined: both columns read "Not yet reported" and
    // the row keeps its own owner instead of being handed to the model owner by inference.
    const reported = page.locator('[data-requirement="cboe_vix_close"]');
    assert.equal(await reported.getAttribute("data-state"), "not_reported");
    const reportedCells = reported.locator("td");
    assert.equal(await reportedCells.nth(0).locator(".cr-req-value").innerText(), "Not yet reported");
    assert.equal(await reportedCells.nth(1).locator(".cr-req-value").innerText(), "Not yet reported");
    assert.doesNotMatch(await reported.innerText(), /Requirement not yet defined/);
    assert.equal(await reportedCells.nth(2).getAttribute("data-agent"), "data-gathering-agent");

    // Only a record that states the requirement is undefined prints that sentence, and it is the model owner's.
    const undefinedRow = page.locator('[data-requirement="ice_dxy_0500_fixing"]');
    assert.equal(await undefinedRow.getAttribute("data-state"), "undefined");
    assert.equal(await undefinedRow.locator("td").nth(0).locator(".cr-req-value").innerText(), "Not yet reported");
    assert.equal(await undefinedRow.locator("td").nth(1).locator(".cr-req-value").innerText(), "Requirement not yet defined");
    assert.equal(await undefinedRow.locator('[data-agent="model-owner"]').count(), 1);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); server.close(); }
});

// route to it from this page. The click-through is what a reader does, so it is what this test does.
test("the Historical data inspector reaches the required-data panel and back", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  const url = file => `http://127.0.0.1:${server.address().port}/${file}`;
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(url("backtest-engine-v2.html"));
    await page.waitForFunction(() => document.querySelector("#crHint").textContent.includes("evidence sources read"));

    // The Historical data inspector offers the panel, by name.
    await page.locator("[data-node=\"history\"]").click();
    const link = page.locator("#crInspectorBody [data-target=\"historical-data-panel\"]");
    assert.equal(await link.count(), 1);
    assert.equal(await link.innerText(), "View required data and progress");
    assert.match(await link.getAttribute("href"), /backtesting\.html#datasources$/);

    // Follow it: the panel opens on the same published record and offers the way back.
    await page.goto(url("backtesting.html#datasources"));
    await page.waitForSelector("#data-progress", { timeout: 30000 });
    assert.equal(await page.locator("#data-progress .progress-head h3").innerText(), "What this backtest needs, and what we have");
    assert.match(await page.locator("#data-progress").innerText(), /Not ready/);
    assert.match(await page.locator("#data-progress").innerText(), /6 of 521 sessions packaged/);
    assert.equal(await page.locator("#back-to-v2").getAttribute("href"), "backtest-engine-v2.html");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); server.close(); }
});
