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
   // Pressing a card opens that card's requirements above the drawing. The step's own artefact detail is one
   // more press away, in the drawer, so the card no longer opens a panel full of detail on its own.
   await page.locator('[data-node="call"]').click();
   assert.equal(await page.locator('#crProgress').isVisible(),true);
   assert.equal(await page.locator('.cr-progress-title').innerText(),'Generate call');
   await page.waitForFunction(()=>document.querySelectorAll('#crCardRequirements .creq-item').length>0);
   await page.locator('text=Open this step\'s evidence').click();
   assert.equal(await page.locator('#crInspectorTitle').innerText(),'Generate call');
   assert.ok(await page.locator('#crInspectorBody a[href*="/workflow/89uk5JnPbWPL5lGD"]').count());
   await page.locator('#crInspectorBody summary').filter({hasText:'Fresh-call proof'}).click();
   assert.equal(await page.locator('#crInspectorBody [data-dimension="deployed"]').count()>0,true);
   await page.keyboard.press('Escape');
   if(width<=1000) assert.equal(await page.locator('#crInspector').evaluate(n=>n.classList.contains('is-open')),false);
   else assert.equal(await page.locator('.cr-node.is-selected').count(),0);
   // The checklist opens at this width too, and it stacks rather than sending the reader sideways to read it.
   await page.locator('[data-node="required"]').click();
   assert.equal(await page.locator('#crProgress').isVisible(),true);
   await page.waitForFunction(()=>document.querySelectorAll('.ri-row').length>0);
   assert.equal(await page.locator('.ri-row').count()>0,true);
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

// The Required inputs card opens a sidebar rather than a wall of state: four columns - what the requirement is,
// whether its source is identified, whether the engine input is ready, and who answers for it - with the
// register's cross-cutting data requirements and every technical sentence collapsed behind a disclosure. The
// drawing leads the page, so the sidebar is a question the reader chooses to ask and can put away three ways.
test("the required-inputs checklist opens from the drawing, closes, and resets on a new choice", async () => {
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
    assert.equal(await card.locator(".cr-node-toggle").innerText(), "Show requirements");

    // Pressed, it opens on the four columns, one row per factor this backtest registers.
    await card.click();
    assert.equal(await page.locator("#crProgress").isVisible(), true);
    assert.equal(await card.getAttribute("aria-expanded"), "true");
    assert.equal(await card.locator(".cr-node-toggle").innerText(), "Hide requirements");
    await page.waitForFunction(() => document.querySelectorAll(".ri-row").length > 0);
    // The panel publishes the identity it drew from, so a reader (and a test) can see it agreed.
    assert.equal(await page.locator("#crProgress").getAttribute("data-identity"), "match");
    assert.deepEqual(
      await page.locator(".ri-colhead .ri-col").allTextContents(),
      ["Factor name", "Source", "Engine input", "Responsible agent"]
    );
    assert.equal(await page.locator(".ri-row").count(), 25);

    // The head names the requirement set - and it publishes no readiness count, because the progress block in
    // the gatherer status counts another model (the H1 package). The count that does belong to this backtest is
    // the one the checklist itself draws, from this backtest's own requirement set.
    assert.equal(await page.locator(".cr-progress-title").innerText(), "The requirement set this backtest registers");
    const state = await page.locator(".cr-progress-state").innerText();
    assert.match(state, /^No readiness count is printed: the published progress figures name usd_l1_25f_h1/, "the head refuses another model's counts");
    assert.match(state, /usd-layer1-challenger-v1/, "and says which model this backtest runs instead");
    assert.equal(await page.locator(".cr-progress-state").getAttribute("data-state"), "unknown", "a refused count is never drawn as ready or not ready");

    // Nothing is drawn above or below the factor list: no second requirement table, no count line and no stage
    // summary. Everything of that kind is behind the one closed "Technical details" disclosure at the foot.
    assert.equal(await page.locator("#crChecklist .creq").count(), 0, "the card's requirements view is the factor list");
    assert.equal(await page.locator("#crChecklist .ri-summary-line").isVisible(), false);
    assert.equal(await page.locator("#crChecklist > .ri-technical").evaluate(node => node.open), false);
    assert.equal(await page.locator("#crChecklist details[open]").count(), 0);

    // Each row states its own answer in words, not only in colour: three source words and two engine words.
    const first = page.locator('.ri-row[data-requirement="live.f1-vix-level"]');
    assert.equal(await first.getAttribute("data-status"), "partial");
    const firstText = await first.innerText();
    assert.match(firstText, /F1/);
    assert.match(firstText, /Identified/);
    assert.match(firstText, /Not ready/);
    assert.match(firstText, /Data gathering agent/);
    assert.equal(await first.locator(".ri-cell-source .ri-word").getAttribute("data-source-state"), "identified");
    const unidentified = page.locator('.ri-row[data-requirement="live.f3-us-de-2y-spread-delta"]');
    assert.equal(await unidentified.getAttribute("data-status"), "blocked");
    assert.match(await unidentified.innerText(), /In progress/);
    assert.match(await unidentified.innerText(), /Astra/);
    // A factor whose own requirement names an input no artefact resolves is not identified, even when it carries
    // legs that are: F18 has DGS2 collected and its 3M bill leg has two identities on record, so the word says
    // what is still open and the sentence under it names the declared input and who moves next.
    const frontEnd = page.locator('.ri-row[data-requirement="rates.us-front-end-delta"]');
    assert.equal(await frontEnd.getAttribute("data-status"), "blocked");
    assert.equal(await frontEnd.locator(".ri-cell-source .ri-word").innerText(), "Not identified");
    assert.equal(await frontEnd.locator(".ri-cell-source .ri-word").getAttribute("data-source-state"), "not_identified");
    assert.equal(await frontEnd.locator(".ri-cell-source .ri-word").getAttribute("data-tone"), "none");
    const frontBlocker = frontEnd.locator(".ri-cell-source .ri-word-blocker");
    assert.match(await frontBlocker.innerText(), /named 3M bill series/, "the blocker names the declared input");
    assert.match(await frontBlocker.innerText(), /CH-F18/, "the blocker names the requirement it reads");
    assert.equal(await frontBlocker.getAttribute("data-source-blocker"), "gap", "a gap sentence is not a stage note");
    // The three source words cover the whole list between them, and no row claims an engine input is ready.
    const sourceWords = await page.locator(".ri-cell-source .ri-word").allInnerTexts();
    const tally = sourceWords.reduce((seen, word) => { seen[word] = (seen[word] || 0) + 1; return seen; }, {});
    assert.deepEqual(Object.keys(tally).sort(), ["Identified", "In progress", "Not identified"]);
    assert.equal(Object.values(tally).reduce((sum, count) => sum + count, 0), 25);
    assert.deepEqual([...new Set(await page.locator(".ri-cell-engine .ri-word").allInnerTexts())], ["Not ready"]);

    // A row opens on the two answers a reader came for, and its technical material stays closed inside it.
    assert.equal(await first.locator(".ri-row-body").isVisible(), false);
    await first.locator(".ri-row-head").click();
    assert.equal(await first.locator(".ri-row-body").isVisible(), true);
    const body = await first.locator(".ri-row-body").innerText();
    assert.match(body, /^MISSING/i);
    assert.match(body, /486 of 521 requested trading days carry a value/);
    assert.match(body, /NEXT ACTION/i);
    assert.equal(await first.locator(".ri-row-body > details").evaluate(node => node.open), false, "the row's evidence is closed");
    assert.equal(await first.locator(".ri-row-body > details > summary").innerText(), "Technical details");

    // The event-scoped requirements reach only the rows that ask for an event or a calendar: four rows carry a
    // longer dependency list and the other twenty-one do not. Every row is opened, because a row's body is built
    // the first time it is asked for, and each row's own disclosure is opened to read it.
    const eventRow = page.locator('.ri-row[data-requirement="live.f7-economic-surprise"]');
    await eventRow.locator(".ri-row-head").click();
    for (const head of await page.locator(".ri-row-head").all()) {
      if (await head.getAttribute("aria-expanded") === "false") { await head.click(); }
    }
    for (const node of await page.locator(".ri-row-body > details").all()) {
      if (!(await node.evaluate(item => item.open))) await node.locator("> summary").click();
    }
    assert.equal(await page.locator(".ri-row-body").filter({ hasText: "3 OF 18 OPEN" }).count(), 21);
    assert.equal(await page.locator(".ri-row-body").filter({ hasText: "5 OF 23 OPEN" }).count(), 4);

    // The foot's one disclosure names the counts, the storage position, the coverage layers, the loader
    // connection, the finding in the evidence, the source routes and the requirements the other cards own.
    const foot = page.locator("#crChecklist > .ri-technical");
    await foot.locator("> summary").click();
    const evidence = await foot.innerText();
    assert.match(evidence, /Summary: 0 of 25 ready/);
    assert.match(evidence, /7 identified, not ready/);
    assert.match(evidence, /18 without an established identity/);
    assert.match(evidence, /evidence published 2026-12-02/);
    assert.match(evidence, /5 shared requirements outstanding/);
    assert.match(evidence, /486 of 521 trading days carry a value on the longest measured series/);
    assert.match(evidence, /521 of 521 requested session-inputs are stored in dataset v6/);
    assert.match(evidence, /earlier dataset v3 read of 6 session-inputs, preserved as historical evidence/);
    assert.match(evidence, /0 of 521 mornings carry every declared input/);
    assert.match(evidence, /the loader read 6 packages with different ids/);
    assert.match(evidence, /not a statement that live storage is broken/);
    assert.match(evidence, /1 model-definition requirement in the register, 1 outstanding/);
    assert.match(evidence, /13 label and evaluation requirements in the register, 9 outstanding/);
    assert.match(evidence, /inputs ready is not the same claim as model ready/);
    assert.match(evidence, /5 of 14 source routes answered an access test/);
    ["LED-10", "EV-01", "EV-03", "EV-07", "X-12"].forEach(id => assert.match(evidence, new RegExp(id)));
    ["requirements.register.json", "contract-v1.json", "gatherer-status-v2.json", "gatherer-input-path-v1.json"]
      .forEach(file => assert.match(evidence, new RegExp(file.replace(/\./g, "\\."))));

    // The sidebar is drawn above the drawing it was asked for from, so the reader is not sent past it.
    assert.equal(await page.locator("#crProgress").evaluate(node =>
      (node.compareDocumentPosition(document.querySelector("#crBands")) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0), true);
    assert.match(await foot.innerText(), /as of 2026-12-03/);
    await foot.locator("> summary").click();
    assert.equal(await foot.evaluate(node => node.open), false, "the disclosure closes again");
    // The scored figures and the older book's consumption belong to another model, so they are not printed under
    // this backtest at all.
    const printed = await page.locator("#crProgress").innerText();
    assert.equal(/Win rate - verified/.test(printed), false, "another model's win rate is not printed under this backtest");
    assert.equal(/Legacy book consumption/.test(printed), false, "nor the older book's consumption");
    assert.match(await page.locator("#crAnnounce").textContent(), /Required inputs opened: the 25 factor rows/);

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

    // Pressing another card replaces these rows with that card's requirements: one area, never a stack.
    await card.click();
    await page.locator('[data-node="call"]').click();
    assert.equal(await page.locator("#crProgress").isVisible(), true);
    assert.equal(await page.locator(".cr-progress-title").innerText(), "Generate call");
    assert.equal(await page.locator(".ri-row").count(), 0, "the factor rows are replaced, not stacked under");
    await page.waitForFunction(() => document.querySelectorAll("#crCardRequirements .creq-item").length > 0);
    assert.equal(await page.locator("#crCardRequirements .creq-item").count() > 0, true);

    // Another asset has no research backtest registered, so it publishes no requirements of this asset's.
    await card.click();
    assert.equal(await page.locator("#crProgress").isVisible(), true);
    await page.selectOption("#crAsset", "EUR");
    assert.equal(await page.locator("#crProgress").isVisible(), false);
    assert.equal(await page.locator(".ri-row").count(), 0);
    // And back on USD the area is closed until it is asked for again.
    await page.selectOption("#crAsset", "USD");
    await page.waitForFunction(() => document.querySelectorAll(".cr-node").length > 0);
    assert.equal(await page.locator("#crProgress").isVisible(), false);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); server.close(); }
});


// "The audit did not measure it" and "the model has defined it as fixed" are two different statements, and the
// sidebar keeps them apart: a series with no measurement is never read as ready or as a zero, and the shared line
// is the register's own status rather than a remembered count. Two served records are rewritten in flight, so
// both are read from the page's own output.
test("a missing measurement is never read as ready, and the shared line follows the register as it stands", async () => {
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
      const unmeasured = body.progress.missing.series.find(row => row.id === "cboe_vix_close");
      Object.assign(unmeasured, {
        access: "present",
        collection: "not_reported",
        sessions: null,
        reason: "the audit published no close for this window"
      });
      await route.fulfill({ response, json: body });
    });
    await page.route("**/requirements.register.json*", async route => {
      const response = await route.fetch();
      const body = await response.json();
      // One data requirement is answered, so the line that counts the open ones moves by exactly one.
      const answered = body.requirements.find(requirement => requirement.id === "EV-01");
      answered.status = "FIXED";
      await route.fulfill({ response, json: body });
    });
    await page.goto(url("backtest-engine-v2.html"));
    await page.waitForFunction(() => document.querySelector("#crHint").textContent.includes("evidence sources read"));
    await page.locator('[data-node="required"]').click();
    await page.waitForFunction(() => document.querySelectorAll(".ri-row").length > 0);

    // No measurement: the row says so in words and stays out of green. It is not a zero and not a closure.
    const vix = page.locator('.ri-row[data-requirement="live.f1-vix-level"]');
    assert.equal(await vix.getAttribute("data-status"), "partial");
    await vix.locator(".ri-row-head").click();
    const body = await vix.locator(".ri-row-body").innerText();
    assert.match(body, /no published status measures this series/);
    assert.doesNotMatch(body, /Every declared input is packaged/);
    // The series-level sentence is technical, so it is one press further down, in the row's own disclosure.
    await vix.locator(".ri-row-body > details > summary").click();
    assert.match(await vix.locator(".ri-row-body > details").innerText(), /not measured against the requested period/);

    // The shared line counts the register as it now stands, and the answered requirement is no longer named.
    const foot = page.locator("#crChecklist > .ri-technical");
    await foot.locator("> summary").click();
    assert.equal(await page.locator(".ri-shared-line").innerText(), "Shared requirements: 4 outstanding.");
    assert.match(await page.locator(".ri-summary-line").innerText(), /4 shared requirements outstanding/);
    const shared = await page.locator('.ri-block[data-shared="true"]').innerText();
    assert.doesNotMatch(shared, /EV-01/);
    assert.match(shared, /LED-10/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); server.close(); }
});

// An artefact that will not load leaves the checklist unwritten rather than empty: the panel names the file it
// could not read, draws no row, and claims no state. A missing file is never a zero and never a green tick.
test("an unreadable requirement artefact is named and no row is drawn from a remembered copy", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  const url = file => `http://127.0.0.1:${server.address().port}/${file}`;
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/requirements.register.json*", route => route.fulfill({ status: 503, body: "unavailable" }));
    await page.goto(url("backtest-engine-v2.html"));
    await page.waitForFunction(() => document.querySelector("#crHint").textContent.includes("evidence sources read"));
    await page.locator('[data-node="required"]').click();

    await page.waitForFunction(() => document.querySelectorAll(".ri-error").length > 0);
    const failure = await page.locator("#crChecklist .ri-error").innerText();
    assert.match(failure, /The requirement set could not be read, so no tick is drawn/);
    assert.match(failure, /requirements\.register\.json/);
    assert.match(failure, /HTTP 503/);
    assert.equal(await page.locator(".ri-row").count(), 0);
    assert.equal(await page.locator(".ri-tick").count(), 0);
    assert.equal(await page.locator(".ri-summary-line").count(), 0);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); server.close(); }
});
// The page draws one backtest's requirements. When an artefact names another model, the panel refuses with both
// sides of the comparison rather than drawing this backtest's rows from another model's evidence.
test("an artefact that names another model is refused with expected and received, and no row is drawn", async () => {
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
      body.identity.executable_model = { id: "usd_l1_25f_h1", version: "usd_l1_25f_h1" };
      await route.fulfill({ response, json: body });
    });
    await page.goto(url("backtest-engine-v2.html"));
    await page.waitForFunction(() => document.querySelector("#crHint").textContent.includes("evidence sources read"));
    await page.locator('[data-node="required"]').click();
    await page.waitForFunction(() => document.querySelectorAll(".ri-identity").length > 0);

    assert.match(await page.locator(".ri-identity .ri-block-title").textContent(), /^Backtest identity mismatch$/);
    const text = await page.locator(".ri-identity").textContent();
    assert.match(text, /model: expected usd-layer1-challenger-v1, received usd_l1_25f_h1/);
    assert.equal(await page.locator(".ri-identity-pair").count() > 0, true);
    // Nothing is drawn from an artefact that names another backtest.
    assert.equal(await page.locator(".ri-row").count(), 0);
    assert.equal(await page.locator(".ri-tick").count(), 0);
    assert.equal(await page.locator(".ri-summary-line").count(), 0);
    assert.equal(await page.locator(".ri-shared-line").count(), 0);
    assert.equal(await page.locator(".ri-evidence").count(), 0);

    // The head, the card and the panel carry the refusal too, so no surface is left looking satisfied.
    await page.waitForFunction(() => document.querySelector(".cr-progress-state").textContent === "Backtest identity mismatch");
    assert.equal(await page.locator('[data-node="required"]').getAttribute("data-identity"), "mismatch");
    assert.match(await page.locator("#crAnnounce").textContent(), /do not name the selected backtest, so no row and no tick is drawn/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); server.close(); }
});

// The status currently records a development run of the legacy 25-factor book and of H1. A page that counted it
// would show this backtest's rows as engine-ready on another model's run, so it is quoted and refused.
test("a recorded run of the legacy book cannot turn a row green, even when the status claims it consumed the dataset", async () => {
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
      body.progress.engine.consumed = true;
      body.progress.engine.connected = 9;
      body.progress.engine.denominator = 9;
      await route.fulfill({ response, json: body });
    });
    await page.goto(url("backtest-engine-v2.html"));
    await page.waitForFunction(() => document.querySelector("#crHint").textContent.includes("evidence sources read"));
    await page.locator('[data-node="required"]').click();
    await page.waitForFunction(() => document.querySelectorAll(".ri-row").length > 0);

    // The selection itself still matches, so the rows are drawn - and not one of them is ready.
    assert.equal(await page.locator(".ri-identity").count(), 0);
    assert.equal(await page.locator(".ri-row").count(), 25);
    await page.locator("#crChecklist > .ri-technical > summary").click();
    assert.match(await page.locator(".ri-summary-line").innerText(), /Summary: 0 of 25 ready/);
    assert.equal(await page.locator('.ri-row[data-status="ready"]').count(), 0);

    // The evidence names the run it refused, in the status's own terms.
    const evidence = await page.locator("#crChecklist > .ri-technical").innerText();
    assert.match(evidence, /the recorded run is not this model's run/i);
    assert.match(evidence, /usd_candidate_25f_v1/i);
    assert.match(evidence, /not usd-layer1-challenger-v1/i);
    assert.match(evidence, /no row is ready from it/i);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); server.close(); }
});
// A read that belongs to one selection must not land under another, and a reload must keep the choice rather
// than quietly putting the reader in front of the default backtest.
test("a slow read cannot draw under another selection, and a reload keeps the choice", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  const url = file => `http://127.0.0.1:${server.address().port}/${file}`;
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/requirements.register.json*", async route => {
      const response = await route.fetch();
      await new Promise(resolve => setTimeout(resolve, 1200));
      await route.fulfill({ response });
    });
    await page.goto(url("backtest-engine-v2.html"));
    await page.waitForFunction(() => document.querySelector("#crHint").textContent.includes("evidence sources read"));
    await page.locator('[data-node="required"]').click();
    assert.equal(await page.locator("#crProgress").isVisible(), true);

    // The selection changes while the register is still being read: the checklist goes with it.
    await page.selectOption("#crAsset", "EUR");
    assert.equal(await page.locator("#crProgress").isVisible(), false);
    assert.equal(await page.locator(".ri-row").count(), 0);
    await page.waitForTimeout(1800);
    assert.equal(await page.locator(".ri-row").count(), 0);
    assert.equal(await page.locator(".ri-identity").count(), 0);
    assert.equal(await page.locator(".ri-summary-line").count(), 0);
    assert.equal(await page.locator("#crProgress").isVisible(), false);

    // A reload restores the choice that was made, so the reader is not moved to another asset or backtest.
    await page.reload();
    await page.waitForFunction(() => document.querySelector("#crHint").textContent.includes("evidence sources read"));
    assert.equal(await page.locator("#crAsset").inputValue(), "EUR");
    assert.equal(await page.locator(".cr-node").count(), 0);
    assert.equal(await page.locator("#crProgress").isVisible(), false);

    // Back on the registered asset the checklist draws its own rows again, still closed until asked for.
    await page.selectOption("#crAsset", "USD");
    await page.waitForFunction(() => document.querySelectorAll(".cr-node").length > 0);
    assert.equal(await page.locator("#crProgress").isVisible(), false);
    await page.locator('[data-node="required"]').click();
    await page.waitForFunction(() => document.querySelectorAll(".ri-row").length > 0);
    assert.equal(await page.locator(".ri-row").count(), 25);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); server.close(); }
});





// The Historical data panel is a second page, and this page reaches it the way a reader would: the inspector
// offers it by name and the click-through is what a reader does, so it is what this test does.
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

    // The Historical data card's requirements open above the drawing; the panel itself is offered by name in the
    // step's own evidence, so the click-through is what a reader does and what this test does.
    await page.locator("[data-node=\"history\"]").click();
    await page.waitForFunction(() => document.querySelectorAll("#crCardRequirements .creq-item").length > 0);
    await page.locator("text=Open this step's evidence").click();
    const link = page.locator("#crInspectorBody [data-target=\"historical-data-panel\"]");
    assert.equal(await link.count(), 1);
    assert.equal(await link.innerText(), "Open the Historical data panel");
    // The inspector's link carries the same selection the card's foot does, so following either one lands on the same
    // comparison instead of on a page left to answer for whichever model it happens to publish.
    const href = await link.getAttribute("href");
    assert.match(href, /^backtesting\.html\?/, href);
    for (const [key, value] of Object.entries({
      asset: "USD",
      backtest: "usd-25-factor-research",
      model: "usd-layer1-challenger-v1",
      dataset: "dgs2-session-package-v1",
      period: "2024-12-01..2026-11-30"
    })) {
      assert.ok(href.includes(`${key}=${encodeURIComponent(value)}`), `the inspector link carries ${key}: ${href}`);
    }
    assert.equal(/#datasources$/.test(href), true, `the panel's own anchor stays last: ${href}`);

    // Unfollowed, the panel is still the page it is: its own test and its long-form input record.
    await page.goto(url("backtesting.html#datasources"));
    await page.waitForSelector("#data-progress", { timeout: 30000 });
    assert.equal(await page.locator("#data-progress .progress-head h3").innerText(), "What this backtest needs, and what we have");
    assert.match(await page.locator("#data-progress").innerText(), /Not ready/);
    assert.match(await page.locator("#data-progress").innerText(), /6 of 521 sessions packaged/);
    assert.equal(await page.locator("#back-to-v2").getAttribute("href"), "backtest-engine-v2.html");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); server.close(); }
});

// The diagram's own link into the Historical data panel sits inside the required-inputs panel, one click from the page
// it opens, and the two pages answer for different models: this backtest runs `usd-layer1-challenger-v1`, while the
// panel publishes the H1 screening test's payload. The link therefore names this backtest's model, and what the panel
// must do with it is state the identity gap and withhold its rows - not print its own model's checklist under this
// backtest's name, which is the one thing that would make H1's factors read as the challenger's requirements.
test("the diagram's progress link names this backtest's model, and the panel withholds its own checklist", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  const url = file => `http://127.0.0.1:${server.address().port}/${file}`;
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(url("backtest-engine-v2.html"));
    await page.waitForFunction(() => document.querySelector("#crHint").textContent.includes("evidence sources read"));
    await page.locator("[data-node=\"required\"]").click();
    await page.waitForFunction(() => document.querySelectorAll(".ri-row").length > 0);

    // The link names the backtest, the model that backtest runs, the asset, the dataset and the period.
    const href = await page.locator("#crProgress [data-target=\"historical-data-panel\"]").first().getAttribute("href");
    assert.match(href, /^backtesting\.html\?/, `the link names its selection: ${href}`);
    assert.match(href, /asset=USD/, href);
    assert.match(href, /backtest=usd-25-factor-research/, href);
    assert.match(href, /model=usd-layer1-challenger-v1/, href);
    assert.match(href, /dataset=dgs2-session-package-v1/, href);
    assert.match(href, /period=2024-12-01\.\.2026-11-30/, href);
    assert.equal(/#datasources$/.test(href), true, `the panel's own anchor stays last: ${href}`);

    // Followed, the panel states the identity gap: no checklist, no counts and no inventory of its own test are
    // printed as this selection's, and both models are named so the reader can see which is which.
    await page.goto(url(href));
    await page.waitForSelector("#view .ds-mismatch", { timeout: 30000 });
    assert.equal(await page.locator(".ds-check-list .ds-check").count(), 0, "another model's checklist is not drawn");
    assert.equal(await page.locator("#data-progress").count(), 0, "and its progress is withheld with it");
    assert.equal(await page.locator(".ds-context").count(), 0, "no context strip of the panel's own is printed");
    const stated = (await page.locator("#view .ds-mismatch").innerText()).replace(/\s+/g, " ");
    assert.match(stated, /No checklist for the selection this link names/);
    assert.match(stated, /identity gap between two pages/);
    assert.match(stated, /usd-layer1-challenger-v1/);
    assert.match(stated, /usd_l1_25f_h1/);
    // The way back carries the selection the reader came with, so the diagram is not left guessing.
    const back = await page.locator("#back-to-v2").getAttribute("href");
    assert.match(back, /asset=USD/);
    assert.match(back, /backtest=usd-25-factor-research/);
    assert.match(back, /model=usd-layer1-challenger-v1/);
    assert.match(back, /period=2024-12-01\.\.2026-11-30/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); server.close(); }
});

// The handoff runs both ways. The panel publishes its own model name, and a link that carries that name back to this
// page arrives in a vocabulary this page does not register - so the page states the difference beside the selection
// it kept, rather than adopting the arriving value or drawing nothing.
test("a link written in the panel's model vocabulary is stated on the diagram, not adopted", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  const url = file => `http://127.0.0.1:${server.address().port}/${file}`;
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    // The four keys the panel answers, carrying the model the panel's own payload names rather than the executable
    // this diagram registers.
    await page.goto(url("backtest-engine-v2.html?asset=USD&backtest=usd-25-factor-research&model=usd_l1_25f_h1&period=2024-12-01..2026-11-30"));
    await page.waitForFunction(() => document.querySelector("#crHint").textContent.includes("evidence sources read"));

    // The note names both values and says which one the page kept.
    const note = page.locator("#crSelectNote");
    assert.equal(await note.getAttribute("data-state"), "problem", "a link that names another model is stated, not passed over");
    const stated = (await note.innerText()).replace(/\s+/g, " ");
    assert.match(stated, /names model usd_l1_25f_h1/);
    assert.match(stated, /this backtest registers usd-layer1-challenger-v1/);
    assert.match(stated, /does not adopt another model's/);

    // The registered backtest is still the one drawn, and the selection it keeps is the one in the dropdowns.
    assert.equal(await page.locator(".cr-node").count() > 0, true, "the registered tree is drawn beside the stated link problem");
    assert.equal(await page.locator("#crBacktest").inputValue(), "usd-25-factor-research");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); server.close(); }
});



// The handoff has to survive the full trip, not just the click out. Following the link and following the way back must
// leave the same registered backtest selected with its own 25 requirement rows drawn, and neither half of the trip may
// show the panel's factors as this backtest's requirements.
test("the challenger keeps its own requirement rows and selection across the trip to the panel and back", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  const url = file => `http://127.0.0.1:${server.address().port}/${file}`;
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(url("backtest-engine-v2.html"));
    await page.waitForFunction(() => document.querySelector("#crHint").textContent.includes("evidence sources read"));
    await page.locator("[data-node=\"required\"]").click();
    await page.waitForFunction(() => document.querySelectorAll(".ri-row").length > 0);

    // The challenger's own requirement set, as the diagram draws it before the handoff.
    const before = await page.locator(".ri-row").evaluateAll(nodes => nodes.map(node => node.dataset.requirement));
    assert.equal(before.length, 25);
    assert.ok(before.includes("live.f1-vix-level"), `the register's own chain ids: ${before.slice(0, 3).join(", ")}`);

    // Out: the panel answers with the identity gap, and draws none of its own factors.
    const href = await page.locator("#crProgress [data-target=\"historical-data-panel\"]").first().getAttribute("href");
    await page.goto(url(href));
    await page.waitForSelector("#view .ds-mismatch", { timeout: 30000 });
    assert.equal(await page.locator(".ds-check-list").count(), 0, "the panel's factor checklist is not drawn for this selection");

    // Back: the way the panel offers returns the same selection, and the diagram states no problem with it.
    const back = await page.locator("#back-to-v2").getAttribute("href");
    assert.match(back, /backtest-engine-v2\.html/, back);
    await page.goto(url(back));
    await page.waitForFunction(() => document.querySelector("#crHint").textContent.includes("evidence sources read"));
    assert.equal(await page.locator("#crAsset").inputValue(), "USD");
    assert.equal(await page.locator("#crBacktest").inputValue(), "usd-25-factor-research");
    assert.equal(await page.locator("#crSelectNote").getAttribute("data-state"), "registered",
      "the returning link names the selection this page registers, so no problem is stated");

    // The challenger's own rows are the ones drawn, unchanged, and the panel's checklist is nowhere on this page.
    await page.locator("[data-node=\"required\"]").click();
    await page.waitForFunction(() => document.querySelectorAll(".ri-row").length > 0);
    const after = await page.locator(".ri-row").evaluateAll(nodes => nodes.map(node => node.dataset.requirement));
    assert.deepEqual(after, before, "the same requirement rows come back, not another model's");
    assert.equal(await page.locator(".ds-check").count(), 0, "the panel's rows never travel into the diagram");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); server.close(); }
});

// The Required inputs panel publishes the sealed storage position of dataset version 6, keeps the panel's own
// version 3 read as labelled history, and never prints six stored sessions as the present state. The access
// count names what it measures: four routes answered an access test, none is a source-accepted route. The
// panel survives a width change and a selection change without carrying the feed into another backtest.
test("the USD 25-factor Required inputs panel publishes the sealed position, at every width", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  const url = `http://127.0.0.1:${server.address().port}/backtest-engine-v2.html`;
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(url);
    await page.waitForFunction(() => document.querySelector("#crHint").textContent.includes("evidence sources read"));
    await page.selectOption("#crAsset", "USD");
    await page.waitForFunction(() => document.querySelector("#crBacktest").value === "usd-25-factor-research");
    await page.locator('[data-node="required"]').click();
    await page.waitForFunction(() => document.querySelectorAll(".ri-row").length > 0);
    // The storage, export and engine stages are technical, so they are read inside the one closed disclosure at
    // the foot of the factor list - one press, and nothing of them is in the way of the rows.
    const technical = page.locator("#crChecklist > .ri-technical");
    assert.equal(await technical.evaluate(node => node.open), false);
    await technical.locator("> summary").click();
    await page.waitForFunction(() => {
      const line = document.querySelector(".ri-feed .ri-feed-line");
      return Boolean(line) && line.textContent.includes("answered an access test");
    });

    // Three stages, each with a word: storage, export and engine consumption.
    assert.equal(await page.locator(".ri-feed .ri-stage").count(), 3);
    const stages = (await page.locator(".ri-feed .ri-stage").evaluateAll(nodes => nodes.map(node => node.textContent))).join("\n");
    assert.match(stages, /521 of 521 requested session starts are stored in dataset version 6/);
    assert.match(stages, /Export prepared/);
    assert.match(stages, /Not loaded by the engine/);

    // The counts name their denominators, and access tested is not source accepted.
    const lines = await page.locator(".ri-feed .ri-feed-line").evaluateAll(nodes => nodes.map(node => node.textContent));
    assert.match(lines[0], /5 of 14 source routes answered an access test with the requested sample/);
    assert.match(lines[0], /0 of 14 are source-accepted/);
    assert.match(lines[0], /1 carries a sealed dataset/);
    assert.match(lines[1], /25 factors, 62 requirements: 0 factors collected, 0 factors engine-ready/);
    const feedText = await page.locator(".ri-feed").evaluate(node => node.textContent);
    assert.match(feedText, /Access tested: the endpoint returned the requested sample/);
    assert.match(feedText, /Source accepted: the source's suitability for the named instrument and its permissions are both established/);
    // The German leg answered an access test on 2026-12-07, its source was decided the same day, and its
    // publication clock is still unverified: the row says all three.
    assert.match(feedText, /Access tested, publication clock unverified/);
    assert.match(feedText, /ZAR 2\.0-year derived yield/);
    assert.match(feedText, /Astra answers F3-CLOCK/);
    assert.match(feedText, /Deutsche Bundesbank/);

    // The earlier position is labelled as history, not published as the current one.
    const history = await page.locator(".ri-feed .ri-feed-history").evaluate(node => node.textContent);
    assert.match(history, /Dataset version 3 held 6 of 521 requested session-inputs/);
    assert.match(history, /preserved as historical evidence and superseded by version 6/);
    const earlier = await page.locator(".ri-feed p", { hasText: "Earlier read, not the storage position" }).first().evaluate(node => node.textContent);
    assert.match(earlier, /dataset version 3 with 6 packaged session/);

    // Twenty-five rows, none ready, and the DGS2 row states the stored position beside the measurement.
    assert.equal(await page.locator(".ri-row").count(), 25);
    assert.equal(await page.locator('.ri-row[data-status="ready"]').count(), 0);
    const body = page.locator('.ri-row[data-requirement="live.f2-us-2y-delta"] .ri-row-body');
    await page.locator('.ri-row[data-requirement="live.f2-us-2y-delta"] .ri-row-head').click();
    await page.waitForFunction(() => {
      const node = document.querySelector('.ri-row[data-requirement="live.f2-us-2y-delta"] .ri-row-body');
      return Boolean(node) && !node.hidden && node.textContent.includes("dataset v6");
    });
    const text = await body.evaluate(node => node.textContent);
    assert.match(text, /521 of 521 requested trading days carry a stored package in dataset v6/);
    assert.match(text, /a stored package is not a ready morning/);
    assert.match(text, /earlier dataset v3 read of 6/);
    assert.equal(/only 6 of them are packaged/.test(text), false);
    assert.equal(/\(480 are not\)/.test(text), false);
    // The per-series packaging count is one press further down, in the row's own disclosure.
    await body.locator("> details > summary").click();
    assert.match(await body.evaluate(node => node.textContent), /521 of 521 inside dataset v6/);

    // The foot's coverage layers carry the same position, so the page cannot print two answers.
    const layers = await page.locator('.ri-layer[data-layer="packaged"]').evaluate(node => node.textContent);
    assert.match(layers, /521 of 521 requested session-inputs are stored in dataset v6/);

    // A phone width: the panel is a page block, so it stacks rather than sending the reader sideways.
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 390, height: 900 });
    await page.locator('[data-node="required"]').click();
    await page.waitForFunction(() => document.querySelectorAll(".ri-row").length > 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.equal(await page.locator(".ri-row").first().isVisible(), true);
    assert.equal(await page.locator('.ri-row[data-status="ready"]').count(), 0);

    // Another asset draws no rows at all, and coming back draws them fresh rather than from a cached selection.
    await page.selectOption("#crAsset", "EUR");
    await page.waitForFunction(() => document.querySelectorAll(".cr-node").length === 0);
    assert.equal(await page.locator("#crProgress").isVisible(), false);
    await page.selectOption("#crAsset", "USD");
    await page.waitForFunction(() => document.querySelectorAll(".cr-node").length > 0);
    await page.locator('[data-node="required"]').click();
    await page.waitForFunction(() => document.querySelectorAll(".ri-row").length > 0);
    assert.equal(await page.locator(".ri-row").count(), 25);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});

// The Required inputs panel defines every word its rows print, once, under the four column names: the three
// source words and both engine words, because the negative engine word is the one every row of this requirement
// set prints today. The definitions are the requirement set's own declared sentences rather than new prose, each
// chip repeats the word and the tone its row carries, and an engine term names its column and repeats the short
// word that column prints, so no reader has to notice the difference.
test("the required inputs panel defines every word its rows print", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/backtest-engine-v2.html`);
    await page.waitForFunction(() => document.querySelector("#crHint").textContent.includes("evidence sources read"));
    await page.locator('[data-node="required"]').click();
    await page.waitForFunction(() => document.querySelectorAll("#crChecklist .ri-legend-item").length > 0);
    assert.equal(await page.locator("#crChecklist .ri-legend-item").count(), 5, "the legend is five terms and no sixth");
    const legend = await page.evaluate(() => {
      const host = document.querySelector("#crChecklist");
      const items = Array.from(host.querySelectorAll(".ri-legend-item"));
      const head = host.querySelector(".ri-colhead");
      const list = host.querySelector(".ri-list");
      // The legend is the only thing between the four column names and the rows those names head.
      const between = [];
      for (let node = head && head.nextElementSibling; node && node !== list; node = node.nextElementSibling) {
        between.push(node.className);
      }
      return {
        between,
        title: (host.querySelector(".ri-legend .ri-block-title") || {}).textContent || "",
        terms: items.map(item => {
          const word = item.querySelector(".ri-word");
          const note = item.querySelector(".ri-legend-print");
          return {
            term: item.dataset.term,
            word: word.textContent.trim(),
            tone: word.dataset.tone,
            meaning: item.querySelector(".ri-legend-meaning").textContent.trim(),
            note: note ? note.textContent.trim() : ""
          };
        })
      };
    });
    assert.deepEqual(legend.between, ["ri-legend"], "nothing but the legend may sit between the column names and the rows");
    // Its title counts its own list, so a term added or removed cannot leave the title saying the wrong number.
    assert.equal(legend.title, "What the five words mean");
    assert.deepEqual(legend.terms.map(term => term.term),
      ["identified", "in_progress", "not_identified", "engine_ready", "engine_not_ready"]);
    assert.deepEqual(legend.terms.map(term => term.word),
      ["Identified", "In progress", "Not identified", "Engine input ready", "Engine input not ready"]);
    assert.deepEqual(legend.terms.map(term => term.tone), ["done", "part", "none", "done", "none"]);
    // The two engine terms are the only ones whose word is not the word the row prints, so they are the only ones
    // that say so - in the column's own name.
    assert.match(legend.terms[3].note, /printed as .Ready. in the Engine input column/);
    assert.match(legend.terms[4].note, /printed as .Not ready. in the Engine input column/);
    assert.deepEqual(legend.terms.slice(0, 3).map(term => term.note), ["", "", ""]);
    // No definition is new prose: each one is a sentence the manifest declares for these words.
    const manifest = JSON.parse(fs.readFileSync(path.join(root, "backtester/assets/backtest-engine-v2.manifest.json"), "utf8"));
    const declared = [];
    ((manifest.build || {}).assets || []).forEach(asset => (asset.backtests || []).forEach(backtest => {
      const block = backtest.requirements || {};
      [block.source_words, block.engine_words].forEach(words => {
        Object.values((words && words.means) || {}).forEach(text => declared.push(text));
      });
    }));
    assert.ok(declared.length > 0, "the manifest declares the sentences the legend is allowed to print");
    legend.terms.forEach(term => {
      assert.ok(declared.includes(term.meaning), `the ${term.term} definition must be a declared sentence, not new prose`);
      assert.ok(term.meaning.length > 40, `the ${term.term} definition must say something`);
    });
    // A phone width stacks the legend rather than sending the reader sideways to read it.
    await page.setViewportSize({ width: 390, height: 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.equal(await page.locator("#crChecklist .ri-legend-item").first().isVisible(), true);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});

// A row leaves nothing for the reader to infer about who is holding it. The engine column prints the feed's own
// sentence under its word, so an unread package and an unpackaged input do not read the same, and the open row
// draws both bottlenecks side by side in the feed's words - which is also where a reader learns that part of the
// next move is an owner decision, not something the gatherer or the model can take.
test("an open row draws both bottlenecks in the feed's words, and names the read that is the owner's", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/backtest-engine-v2.html`);
    await page.waitForFunction(() => document.querySelector("#crHint").textContent.includes("evidence sources read"));
    await page.locator('[data-node="required"]').click();
    await page.waitForFunction(() => document.querySelectorAll(".ri-row").length === 25);
    const feed = JSON.parse(fs.readFileSync(path.join(root, "data/usd-layer1-inputs/usd-25f-collection-feed-v1.json"), "utf8"));
    const factor = code => feed.factors.find(entry => entry.code === code);
    // The row states its own number, so it is found by that number rather than by an id that only some rows carry.
    const rowOf = code => page.locator(`.ri-row:has(.ri-row-label:text-is("${code}"))`).first();

    // The engine column: the word is the manifest's, and the sentence under it is the feed's record of this factor,
    // never a sentence inferred from the source column's answer.
    const engineCell = rowOf("F3").locator(".ri-cell-engine");
    assert.equal(await engineCell.locator(".ri-word").getAttribute("data-engine-state"), "not_ready");
    assert.equal(await engineCell.locator(".ri-word-blocker").getAttribute("data-engine-blocker"), "feed");
    assert.equal((await engineCell.locator(".ri-word-blocker").textContent()).trim(), factor("F3").engine_input.words);
    // Every row carries the feed's sentence for its own engine input, so none of the twenty-five is blank there.
    const measured = await page.evaluate(() => Array.from(document.querySelectorAll(".ri-row")).map(row => {
      const cell = row.querySelector(".ri-cell-engine");
      const blocker = cell.querySelector(".ri-word-blocker");
      return {
        code: ((row.querySelector(".ri-row-label") || {}).textContent || "").trim(),
        from: blocker ? blocker.getAttribute("data-engine-blocker") : null,
        words: blocker ? blocker.textContent.trim() : ""
      };
    }));
    assert.equal(measured.length, 25);
    measured.forEach(row => {
      assert.match(row.code, /^F\d+$/, "every row states its own factor number");
      assert.equal(row.from, "feed", `${row.code}'s engine sentence is not the feed's`);
      assert.equal(row.words, factor(row.code).engine_input.words, `${row.code}'s engine sentence is not the recorded one`);
    });

    // F3's open row: both bottlenecks, the owners the feed records, and the feed's own action as the next move. The
    // reader is not one of F3's recorded owners, so the owner note is absent here.
    await rowOf("F3").locator(".ri-row-head").click();
    const clock = rowOf("F3").locator(".ri-row-body");
    await clock.waitFor({ state: "visible" });
    assert.equal((await clock.locator(".ri-next").textContent()).trim(), factor("F3").next_action);
    assert.doesNotMatch(await clock.locator(".ri-next").textContent(), /must name one provider/i);
    const bottlenecks = clock.locator(".ri-block", { hasText: "The two bottlenecks, in the feed's words" });
    assert.equal(await bottlenecks.count(), 1);
    const pairs = await bottlenecks.locator(".ri-kv-row").evaluateAll(rows => rows.map(row => [
      row.querySelector("dt").textContent.trim(),
      row.querySelector("dd").textContent.trim()
    ]));
    assert.deepEqual(pairs, [
      ["Source", factor("F3").access.word],
      ["Engine input", factor("F3").engine_input.word],
      ["Recorded by", "Data gathering agent, Astra"]
    ]);
    assert.equal(await clock.locator(".ri-user-only").count(), 0,
      "F3 records no owner decision, so its row must not ask the reader for one");
    // The whole record is quoted inside the row's one disclosure, not summarised into the open state.
    const details = clock.locator("details.ri-evidence", { hasText: "Technical details" });
    const engineQuote = details.locator(".ri-quote", { hasText: factor("F3").engine_input.words });
    assert.equal(await engineQuote.isVisible(), false, "the feed's sentences must stay behind the closed disclosure");
    await details.locator("summary").first().click();
    assert.equal(await engineQuote.isVisible(), true);
    assert.equal(await details.locator(".ri-quote", { hasText: factor("F3").access.words }).first().isVisible(), true);

    // F1's feed record names the owner of the book, so the row says plainly that part of the move is the reader's.
    await rowOf("F1").locator(".ri-row-head").click();
    const vix = rowOf("F1").locator(".ri-row-body");
    await vix.waitFor({ state: "visible" });
    assert.equal(factor("F1").owner.includes("owner"), true, "the fixture is no longer an owner decision");
    const yours = vix.locator(".ri-user-only");
    assert.equal(await yours.count(), 1);
    assert.equal(await yours.getAttribute("data-user-action"), "owner");
    assert.match(await yours.textContent(), /owner decision/);
    assert.match(await vix.locator(".ri-block", { hasText: "The two bottlenecks, in the feed's words" }).textContent(),
      /Owner \(you\)/);

    // Two open rows and a phone width still stack: the new blocks never send the reader sideways.
    await page.setViewportSize({ width: 390, height: 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.equal(await yours.isVisible(), true);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});


