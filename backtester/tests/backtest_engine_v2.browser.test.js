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

// The Required inputs card opens a sidebar rather than a wall of state: the intended model's 25 factor rows,
// each with the ledger's own Source word, the engine input word and the agent that answers for it, and one closed
// disclosure at the foot carrying every count. Coverage is the accepted sealed dataset version 12's own, read
// from its seal record, and the phase 12 ledger's version 10 count is quoted beside it as the ledger's, so the
// collection feed's version 6 counts, another model's win rate and the older nine-input book are not drawn.
test("the required-inputs sidebar draws the intended 25 factor rows and counts the accepted dataset version 12", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  const url = file => `http://127.0.0.1:${server.address().port}/${file}`;
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(url("backtest-engine-v2.html"));
    await page.waitForFunction(() => document.querySelector("#crHint") &&
      document.querySelector("#crHint").textContent.includes("evidence sources read"));

    const card = page.locator('[data-node="required"]');
    await card.click();
    await page.waitForFunction(() => document.querySelectorAll(".ri-row").length > 0);

    // The head says the published progress figures name another model, and the panel refuses rather than
    // borrowing them: the identity of the intended filing is a match, so the rows are drawn.
    assert.equal(await page.locator(".cr-progress-title").innerText(), "The requirement set this backtest registers");
    assert.match(await page.locator("#crProgress .cr-progress-state").innerText(), /no readiness count is printed/i);
    assert.equal(await page.locator("#crProgress").getAttribute("data-identity"), "match");

    // The 25 rows are the intended book's, in its own order.
    assert.deepEqual(
      await page.locator(".ri-row").evaluateAll(nodes => nodes.map(node => node.getAttribute("data-requirement"))),
      Array.from({ length: 25 }, (unused, index) => `F${index + 1}`)
    );
    assert.deepEqual(
      await page.locator(".ri-colhead .ri-col").evaluateAll(nodes => nodes.map(node => node.textContent)),
      ["Factor name", "Source", "Engine input", "Responsible agent"]
    );
    // One legend, and it defines the four words the two state columns print.
    assert.deepEqual(
      await page.locator(".ri-legend .ri-legend-item").evaluateAll(nodes => nodes.map(node => node.getAttribute("data-term"))),
      ["identified", "in_progress", "not_identified", "engine_ready"]
    );

    // The Source word is the ledger's access state mapped through the manifest, and a bundle the executable
    // refuses is never called Identified whatever its state says.
    const rows = await page.locator(".ri-row").evaluateAll(nodes => nodes.map(node => ({
      requirement: node.getAttribute("data-requirement"),
      name: node.querySelector(".ri-row-label").textContent,
      state: node.querySelector(".ri-cell-source .ri-word").getAttribute("data-source-state"),
      word: node.querySelector(".ri-cell-source .ri-word").textContent,
      tone: node.querySelector(".ri-cell-source .ri-word").getAttribute("data-tone"),
      engine: node.querySelector(".ri-cell-engine .ri-word").textContent,
      owner: node.querySelector(".ri-cell-owner").textContent,
      blocker: node.querySelector(".ri-word-blocker") ? node.querySelector(".ri-word-blocker").textContent : null
    })));
    const byRequirement = Object.fromEntries(rows.map(row => [row.requirement, row]));
    const wordCount = word => rows.filter(row => row.word === word).length;
    assert.equal(wordCount("Identified"), 11);
    assert.equal(wordCount("In progress"), 1);
    assert.equal(wordCount("Not identified"), 5);
    assert.equal(wordCount("Not asked"), 8);
    assert.equal(rows.length, 11 + 1 + 5 + 8);
    assert.equal(rows.every(row => row.engine === "Not ready"), true,
      "no row is engine-ready while the offline run allows 17 of 521 sessions");
    assert.equal(wordCount("Not asked"), rows.filter(row => row.state === null).length,
      "a factor that is not asked for has no state word of its own");
    assert.equal(byRequirement.F1.state, "identified");
    assert.equal(byRequirement.F16.state, "in_progress");
    assert.equal(byRequirement.F16.tone, "part");
    // The one bundle the executable still refuses - ice for F11 - is in the book and does not read Identified.
    // F6 (gold) and F10 (equities) left that list when the sealed gold and qqq bundles were read under the labels
    // the frozen rulebook puts on them, so both now read Identified with their labels printed beside the row.
    ["F11"].forEach(factor => assert.equal(byRequirement[factor].word, "Not identified"));
    ["F6", "F10"].forEach(factor => assert.equal(byRequirement[factor].word, "Identified"));

    // The blocker sentence is printed under the word only where work is under way, attributed to the ledger.
    assert.deepEqual(rows.filter(row => row.blocker).map(row => row.requirement), ["F16"]);
    assert.match(byRequirement.F16.blocker, /positioning report/);
    const blockers = page.locator(".ri-word-blocker");
    assert.equal(await blockers.count(), 1);
    assert.equal(await blockers.first().getAttribute("data-source-blocker"), "ledger");

    // The responsible agent is the one who answers for the row next: the gatherer where a source is open, the
    // model where a definition is not yet bound, and nobody where the row asks for nothing.
    const owners = [...new Set(rows.map(row => row.owner))];
    owners.forEach(owner => assert.match(owner, /^(Data gathering agent|Astra|No agent)$/));
    assert.equal(rows.filter(row => row.owner === "No agent").length, 8, "a row that asks for nothing has no agent");

    // Nothing that counts, stages or advises is drawn above the rows: the panel is the factor list, and every
    // count sits behind the one closed disclosure directly below it.
    assert.equal(await page.locator("#crProgress .ri-summary-line").isVisible(), false);
    const shape = await page.evaluate(() => {
      const host = document.querySelector("#crChecklist");
      const names = [...host.children].map(node => node.className);
      return {
        names,
        list: names.indexOf("ri-list"),
        foot: names.findIndex(name => name.includes("ri-technical")),
        open: host.querySelector(".ri-technical").open,
        feed: host.querySelectorAll(".ri-feed").length
      };
    });
    assert.equal(shape.foot, shape.list + 1, "one disclosure, directly below the factor rows");
    assert.equal(shape.foot, shape.names.length - 1, "and it is the last thing in the panel");
    assert.equal(shape.open, false, "closed until asked for");
    assert.equal(shape.feed, 0, "the collection feed is quoted in the foot, never drawn as a second storage position");
    // The sidebar is drawn above the drawing it was asked for from, so the reader is not sent past it.
    assert.equal(await page.locator("#crProgress").evaluate(node =>
      (node.compareDocumentPosition(document.querySelector("#crBands")) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0), true);

    // Opened, the foot carries the three coverage layers counted apart, the nine evidence sections and the rules.
    const foot = page.locator("#crProgress .ri-technical");
    await foot.locator("> summary").click();
    assert.equal(await foot.evaluate(node => node.open), true);
    const evidence = await foot.innerText();
    assert.match(evidence, /Summary: 0 of 25 ready \u00b7 11 identified, not ready \u00b7 6 without an established identity \u00b7 8 not asked/);
    assert.match(evidence, /17 of 521 sessions, carried 109 research calls and 17 trades over sealed dataset version 12 \(h1-v12\)/);

    ["COVERAGE, COUNTED IN LAYERS", "THE EVIDENCE READ, AND THE EARLIER READ IT IS NOT",
      "DATASET VERSION 12, INPUT BY INPUT (THE ACCEPTED DATASET)",
      "THE PHASE 12 GAP LEDGER'S OWN COUNT, DATASET VERSION 10, INPUT BY INPUT",
      "WHAT THE OFFLINE ADAPTER READ FROM THE SEALED DATASET",
      "WHAT THE OFFLINE RUN RETURNED", "WHAT THIS PROVES", "WHAT IS NOT CLAIMED", "READ FROM",
      "THE RULES THESE TICKS OBEY"].forEach(title => assert.equal(evidence.includes(title), true,
      `the foot must carry the ${title} section`));
    // Layer one is the accepted dataset's session coverage, layer two the rows complete on their own declared
    // inputs, layer three the engine run. Each is named and none is added to another.
    assert.match(evidence, /4582 of 4689 requested input-sessions present in the accepted sealed dataset v12 \(h1-v12\), sealed 2026-12-27, 107 absent \(2\.28%\)/);
    assert.match(evidence, /The seal record restates no stale count; the phase 12 gap ledger counted 135 stale input-sessions under the declared freshness rules on its own sealed dataset v10/);
    assert.match(evidence, /10 of 25 rows have every declared input present on all 521 sessions in the accepted sealed dataset v12; on the phase 12 gap ledger's own dataset v10, 7 of 25 rows had every declared input present and fresh/);
    assert.match(evidence, /17 of 521 sessions allowed by the offline run; the adapter supplied 24 of the 24 model fields/);
    assert.match(evidence, /No row is engine-ready: the offline run allowed 17 of 521 sessions/);
    // The version 6 collection feed is named as the earlier read and nothing above counts it.
    assert.match(evidence, /Earlier read, quoted by no row above: the collection feed/);
    assert.match(evidence, /names dataset version 6/);
    assert.match(evidence, /Neither the accepted sealed dataset v12 record above nor the phase 12 ledger's version 10 count is that one/);
    assert.equal(/answered an access test/.test(evidence), false, "the feed's route count is not drawn as this card's");
    // The seven artefacts the card read, by path, and the requirement set's own identity.
    assert.match(evidence, /usd-l1-intended-25f-implementation-requirements-v1, as of 2026-12-26/);
    ["usd-25f-implementation-requirements-v1.json", "usd-25f-phase12-gap-ledger-v1.json",
      "usd-25f-intended-executable-v12.json", "usd-25f-dataset-v12-seal-record-v1.json",
      "usd-25f-collection-feed-v1.json"]
      .forEach(file => assert.equal(evidence.includes(file), true, `the foot must name ${file}`));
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


// The ledger's own state is the whole evidence for the Source column: a state the manifest does not list is never
// read as Identified, and a row with no state on record is not filled in from the row beside it. Two ledger rows
// are rewritten in flight, so both words are read from the page's own output.
test("a ledger state the manifest does not list is never read as Identified", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  const url = file => `http://127.0.0.1:${server.address().port}/${file}`;
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/data/usd-layer1-inputs/usd-25f-phase12-gap-ledger-v1.json*", async route => {
      const response = await route.fetch();
      const body = await response.json();
      const listed = body.ledger.factors.find(row => row.factor_id === "F1");
      const blank = body.ledger.factors.find(row => row.factor_id === "F2");
      assert.ok(listed && blank, "the ledger carries the two rows this test rewrites");
      // F1: a state the manifest's table does not list. F2: no state on record at all.
      listed.source_access_state = "a_state_the_manifest_does_not_list";
      blank.source_access_state = null;
      await route.fulfill({ response, json: body });
    });
    await page.goto(url("backtest-engine-v2.html"));
    await page.waitForFunction(() => document.querySelector("#crHint").textContent.includes("evidence sources read"));
    await page.locator('[data-node="required"]').click();
    await page.waitForFunction(() => document.querySelectorAll(".ri-row").length > 0);

    // Two rows that read Identified from the sealed artefacts fall to the negative word, and neither is queued as
    // work in progress: an unlisted state is not a promise and an absent one is not a match.
    const states = await page.locator(".ri-row").evaluateAll(nodes => nodes.map(node => {
      const word = node.querySelector(".ri-cell-source .ri-word");
      return {
        row: node.dataset.requirement,
        status: node.dataset.status,
        state: word.dataset.sourceState || "not_asked",
        label: word.textContent.trim()
      };
    }));
    const count = key => states.filter(row => row.state === key).length;
    assert.deepEqual(states.map(row => row.row), Array.from({ length: 25 }, (unused, index) => `F${index + 1}`));
    assert.equal(count("identified"), 9);
    assert.equal(count("in_progress"), 1);
    assert.equal(count("not_identified"), 7);
    assert.equal(count("not_asked"), 8);
    for (const id of ["F1", "F2"]) {
      const row = states.find(entry => entry.row === id);
      assert.equal(row.state, "not_identified", `${id} must fall to the negative word`);
      assert.equal(row.label, "Not identified");
      assert.equal(row.status, "blocked");
    }
    assert.equal(await page.locator('.ri-row[data-status="partial"]').count(), 9);
    assert.equal(await page.locator('.ri-row[data-status="ready"]').count(), 0);
    // The one summary sentence moves by exactly those two rows and counts nothing from the collection feed.
    assert.equal(
      await page.locator(".ri-summary-line").evaluate(node => node.textContent),
      "Summary: 0 of 25 ready \u00b7 9 identified, not ready \u00b7 8 without an established identity \u00b7 8 not asked" +
      " \u00b7 the offline run allowed 17 of 521 sessions, carried 109 research calls and 17 trades over sealed dataset version 12 (h1-v12)."
    );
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
    await page.route("**/data/usd-layer1-inputs/usd-25f-implementation-requirements-v1.json*",
      route => route.fulfill({ status: 503, body: "unavailable" }));
    await page.goto(url("backtest-engine-v2.html"));
    await page.waitForFunction(() => document.querySelector("#crHint").textContent.includes("evidence sources read"));
    await page.locator('[data-node="required"]').click();

    await page.waitForFunction(() => document.querySelectorAll(".ri-error").length > 0);
    const failure = await page.locator("#crChecklist .ri-error").innerText();
    assert.match(failure, /The requirement set could not be read, so no tick is drawn/);
    assert.match(failure, /usd-25f-implementation-requirements-v1\.json/);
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
    await page.route("**/data/usd-layer1-inputs/usd-25f-intended-executable-v12.json*", async route => {
      const response = await route.fetch();
      const body = await response.json();
      // An adapter that executed another model's rules is another model, whatever the page selected.
      body.model.key = "usd_l1_25f_h1";
      await route.fulfill({ response, json: body });
    });
    await page.goto(url("backtest-engine-v2.html"));
    await page.waitForFunction(() => document.querySelector("#crHint").textContent.includes("evidence sources read"));
    await page.locator('[data-node="required"]').click();
    await page.waitForFunction(() => document.querySelectorAll(".ri-identity").length > 0);

    assert.match(await page.locator(".ri-identity .ri-block-title").textContent(), /^Backtest identity mismatch$/);
    const text = await page.locator(".ri-identity").textContent();
    assert.match(text, /model: expected usd_candidate_25f_v1, received usd_l1_25f_h1 and usd_candidate_25f_v1/);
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

// The collection feed is an earlier read on another dataset version, and it is quoted rather than counted. Even
// when it records that every source route was accepted, that every factor was collected and that every
// requirement is engine-ready, not one row turns green and no count on the card moves: the rows, the Summary and
// the three layers are the accepted version 12 seal record's and the ledger's, and the feed's own claim is
// printed as the earlier read.
test("the collection feed is quoted and never counted, even when it claims every source was accepted", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  const url = file => `http://127.0.0.1:${server.address().port}/${file}`;
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/data/usd-layer1-inputs/usd-25f-collection-feed-v1.json*", async route => {
      const response = await route.fetch();
      const body = await response.json();
      // The feed claims the whole book: every route accepted, every factor collected, every requirement ready.
      body.summary.routes.source_accepted = 14;
      Object.assign(body.summary.factors, { collected: 25, engine_ready: 25, ready: 25 });
      Object.assign(body.summary.requirements, { collected: 62, engine_ready: 62, ready: 62 });
      await route.fulfill({ response, json: body });
    });
    await page.goto(url("backtest-engine-v2.html"));
    await page.waitForFunction(() => document.querySelector("#crHint").textContent.includes("evidence sources read"));
    await page.locator('[data-node="required"]').click();
    await page.waitForFunction(() => document.querySelectorAll(".ri-row").length === 25);

    // The selection still matches and the rows are drawn - and not one of them is ready on the feed's word.
    assert.equal(await page.locator(".ri-identity").count(), 0);
    assert.equal(await page.locator(".ri-row").count(), 25);
    assert.equal(await page.locator('.ri-row[data-status="ready"]').count(), 0);
    assert.equal(await page.locator('[data-engine-state="ready"]').count(), 0);
    const words = await page.locator(".ri-row .ri-cell-source .ri-word").evaluateAll(nodes => nodes.map(node => node.dataset.sourceState || "not_asked"));
    assert.equal(words.filter(key => key === "identified").length, 11, "the feed's collection does not identify a row");
    assert.equal(words.filter(key => key === "in_progress").length, 1);
    assert.equal(words.filter(key => key === "not_identified").length, 5);
    assert.equal(words.filter(key => key === "not_asked").length, 8);

    // The count the page prints is the offline run's, which allowed 17 of the 521 sessions.
    await page.locator("#crChecklist > .ri-technical > summary").click();
    assert.equal(
      await page.locator(".ri-summary-line").evaluate(node => node.textContent),
      "Summary: 0 of 25 ready \u00b7 11 identified, not ready \u00b7 6 without an established identity \u00b7 8 not asked" +
      " \u00b7 the offline run allowed 17 of 521 sessions, carried 109 research calls and 17 trades over sealed dataset version 12 (h1-v12)."
    );
    assert.match(await page.locator('.ri-layer[data-layer="ready"]').innerText(), /17 of 521 sessions allowed/);

    // The feed's claim is printed as the earlier read, in the feed's own numbers, and explicitly not as the count.
    const evidence = await page.locator("#crChecklist > .ri-technical").innerText();
    assert.match(evidence, /names dataset version 6/);
    assert.match(evidence, /Its own record is 14 routes, 5 access-tested and 14 source-accepted, 25 factors and 62 requirements/);
    assert.match(evidence, /Neither the accepted sealed dataset v12 record above nor the phase 12 ledger's version 10 count is that one/);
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
    await page.route("**/data/usd-layer1-inputs/usd-25f-implementation-requirements-v1.json*", async route => {
      const response = await route.fetch();
      await new Promise(resolve => setTimeout(resolve, 1200));
      await route.fulfill({ response });
    });
    await page.goto(url("backtest-engine-v2.html"));
    await page.waitForFunction(() => document.querySelector("#crHint").textContent.includes("evidence sources read"));
    await page.locator('[data-node="required"]').click();
    assert.equal(await page.locator("#crProgress").isVisible(), true);

    // The selection changes while the requirement set is still being read: the checklist goes with it.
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
    assert.deepEqual(before, Array.from({ length: 25 }, (unused, index) => `F${index + 1}`),
      "the book's own 25 rows, in the ledger's order");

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

// The Required inputs panel publishes the accepted dataset version 12's sealed position in three layers that are
// never added together: what the accepted dataset stores, what a row's own declared inputs complete, and what the
// offline run allowed. The phase 12 ledger's version 10 count is quoted as the ledger's own and the collection
// feed's version 6 position as the earlier read, both counted nowhere. The panel survives a width change and a
// selection change without carrying the feed into another backtest.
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
    await page.waitForFunction(() => document.querySelectorAll("#crChecklist .ri-layer").length === 3);

    // Three coverage layers, counted apart: what the accepted dataset stores, what a row's own declared inputs
    // complete, and what the offline run allowed. None is added to another and the last one is zero.
    assert.equal(await page.locator(".ri-layer").count(), 3);
    const values = await page.locator('.ri-layer[data-layer="values"]').evaluate(node => node.textContent);
    assert.match(values, /Stored in accepted sealed dataset v12/);
    assert.match(values, /4582 of 4689 requested input-sessions present in the accepted sealed dataset v12 \(h1-v12\), sealed 2026-12-27, 107 absent \(2\.28%\)/);
    assert.match(values, /The seal record restates no stale count; the phase 12 gap ledger counted 135 stale input-sessions under the declared freshness rules on its own sealed dataset v10/);
    const complete = await page.locator('.ri-layer[data-layer="packaged"]').evaluate(node => node.textContent);
    assert.match(complete, /Complete on the row's own declared inputs/);
    assert.match(complete, /10 of 25 rows have every declared input present on all 521 sessions in the accepted sealed dataset v12; on the phase 12 gap ledger's own dataset v10, 7 of 25 rows had every declared input present and fresh/);
    const ready = await page.locator('.ri-layer[data-layer="ready"]').evaluate(node => node.textContent);
    assert.match(ready, /Engine input ready/);
    assert.match(ready, /17 of 521 sessions allowed by the offline run; the adapter supplied 24 of the 24 model fields, so no row is ready/);
    const layerText = await page.locator(".ri-layer").evaluateAll(nodes => nodes.map(node => node.textContent).join(" "));
    assert.equal(/version 6/.test(layerText), false, "no stored count on the card is version 6's");
    assert.equal(/answered an access test/.test(layerText), false, "nor the feed's route count");

    // The one summary sentence carries the same position, so the page cannot print two answers.
    assert.equal(
      await page.locator(".ri-summary-line").evaluate(node => node.textContent),
      "Summary: 0 of 25 ready \u00b7 11 identified, not ready \u00b7 6 without an established identity \u00b7 8 not asked" +
      " \u00b7 the offline run allowed 17 of 521 sessions, carried 109 research calls and 17 trades over sealed dataset version 12 (h1-v12)."
    );
    // Closed again, so the factor rows are measured at each width without an open foot in the way.
    await technical.locator("> summary").click();

    // Every width: the panel is a page block, so it stacks rather than sending the reader sideways.
    for (const width of [1440, 1180, 860, 768, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForFunction(() => document.querySelectorAll(".ri-row").length === 25);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false,
        `the panel must not send the reader sideways at ${width}px`);
      assert.equal(await page.locator(".ri-row").first().isVisible(), true, `the first row is drawn at ${width}px`);
      assert.equal(await page.locator('.ri-row[data-status="ready"]').count(), 0);
    }

    // Twenty-five rows, none ready, and a row states the accepted dataset's coverage of its own declared input
    // beside the ledger's own version 10 count and the stored observations its bundle carries, so a packaged
    // series count cannot read as the session coverage.
    await page.setViewportSize({ width: 1440, height: 1000 });
    assert.equal(await page.locator(".ri-row").count(), 25);
    const body = page.locator('.ri-row[data-requirement="F2"] .ri-row-body');
    await page.locator('.ri-row[data-requirement="F2"] .ri-row-head').click();
    await page.waitForFunction(() => {
      const node = document.querySelector('.ri-row[data-requirement="F2"] .ri-row-body');
      return Boolean(node) && !node.hidden && node.textContent.includes("accepted sealed dataset v12");
    });
    const text = await body.evaluate(node => node.textContent);
    assert.match(text, /input:front 521 present, 0 absent in the accepted sealed dataset v12 \(last record 2026-11-30\)/);
    assert.match(text, /The phase 12 gap ledger's own count on its sealed dataset v10: input:front 521 present, 0 absent, 0 stale\./);
    assert.match(text, /The sealed bundle packages 458 stored observations of us_2y_yield, which is the packaged side of the bundle and not the session coverage counted above/);
    assert.match(text, /Blocked by G7 publication clock and vintage/);
    assert.equal(/dataset v6/.test(text), false, "a version 6 count is not drawn in a row read from the accepted version 12");
    assert.equal(/answered an access test/.test(text), false, "nor the collection feed's route count");

    // Another asset draws no rows at all, and coming back draws them fresh rather than from a cached selection.
    await page.selectOption("#crAsset", "EUR");
    await page.waitForFunction(() => document.querySelectorAll(".cr-node").length === 0);
    assert.equal(await page.locator("#crProgress").isVisible(), false);
    await page.selectOption("#crAsset", "USD");
    await page.waitForFunction(() => document.querySelectorAll(".cr-node").length > 0);
    await page.locator('[data-node="required"]').click();
    await page.waitForFunction(() => document.querySelectorAll(".ri-row").length === 25);
    assert.equal(await page.locator(".ri-row").count(), 25);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});

// The Required inputs panel defines the four words its rows print, once, under the four column names: the three
// source words and the engine word that closes a row. The definitions are the requirement set's own declared
// sentences rather than new prose, each chip repeats the word and the tone its row carries, and the engine term
// names its column and repeats the short word that column prints, so no reader has to notice the difference.
test("the required inputs panel defines its four words", async () => {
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
    assert.equal(await page.locator("#crChecklist .ri-legend-item").count(), 4, "the legend is four terms and no fifth");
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
    assert.deepEqual(legend.terms.map(term => term.term), ["identified", "in_progress", "not_identified", "engine_ready"]);
    assert.deepEqual(legend.terms.map(term => term.word), ["Identified", "In progress", "Not identified", "Engine input ready"]);
    assert.deepEqual(legend.terms.map(term => term.tone), ["done", "part", "none", "done"]);
    // The fourth term is the only one whose word is not the word the row prints, so it is the only one that says so.
    assert.match(legend.terms[3].note, /printed as .Ready. in the Engine input column/);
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

// The page the reader opens is the version 12 page: the Required inputs foot carries the four-condition report
// built over sealed dataset version 12 (h1-v12) - the FTMO DXY.cash accuracy, the three scored markets with
// BTC/USD declared unscored, and the two L2L mechanics tests reported blocked - and it never prints a legacy
// model's win rate or a historical dataset as this model's.
test("the page carries the four-condition backtest over sealed dataset version 12 and no legacy result", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  const url = file => `http://127.0.0.1:${server.address().port}/${file}`;
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(url("backtest-engine-v2.html"));
    await page.waitForFunction(() => document.querySelector("#crHint") &&
      document.querySelector("#crHint").textContent.includes("evidence sources read"));
    await page.locator('[data-node="required"]').click();
    await page.waitForFunction(() => document.querySelectorAll(".ri-row").length > 0);
    const foot = page.locator("#crProgress .ri-technical");
    await foot.locator("> summary").click();
    const evidence = await foot.innerText();

    // The section is present, titled with the sealed version the report names, and the report file is cited.
    assert.equal(evidence.includes("THE FOUR-CONDITION BACKTEST OVER SEALED DATASET VERSION 12 (SEAL H1-V12)"), true);
    assert.equal(evidence.includes("usd-25f-v12-four-condition-report-v1.json"), true);
    // Condition 1: the broker DXY.cash accuracy, with its own denominator and lower bound.
    assert.match(evidence, /Condition 1, USD direction against the FTMO DXY\.cash: DXY\.cash \(FTMO spot CFD\): 109 calls, 84 scored \(37 hit, 47 miss\), 18 flat, 7 with no outcome; accuracy 44\.05%, Wilson 95% lower bound 33\.92% against the frozen flat band 0\.086%/);
    // Condition 2: three markets scored, each with its own band, and BTC/USD named unscored.
    assert.match(evidence, /Condition 2, direction across EUR\/USD, XAU\/USD, NAS100 and BTC\/USD: EUR\/USD: 109 calls, 69 scored \(32 hit, 37 miss\), 20 flat, 20 with no outcome; accuracy 46\.38%/);
    assert.match(evidence, /XAU\/USD \(OANDA broker spot quote\): 109 calls, 85 scored \(50 hit, 35 miss\), 21 flat, 3 with no outcome; accuracy 58\.82%/);
    assert.match(evidence, /NAS100 \(OANDA NAS100_USD broker CFD quote\): 109 calls, 89 scored \(46 hit, 43 miss\), 14 flat, 6 with no outcome; accuracy 51\.69%/);
    assert.match(evidence, /BTC\/USD is not scored: sealed dataset version 12 carries no BTC\/USD series of any timeframe/);
    // Conditions 3 and 4 are blocked, with no simulated trade, R multiple, drawdown or equity curve.
    assert.match(evidence, /Condition 3, Full L2L 5R mechanics test: blocked, 0 trades, win rate none, drawdown none, an empty equity curve/);
    assert.match(evidence, /Condition 4, Half L2L 3R mechanics test: blocked, 0 trades, win rate none, drawdown none, an empty equity curve/);
    // Each condition prints three things apart - what the seal collected, whether the model is executable, and
    // whether that condition can be tested on it - so a blocked condition is never read as a missing input.
    assert.match(evidence, /Condition 1 readiness/);
    assert.match(evidence, /Condition 4 readiness/);
    assert.match(evidence, /collected model inputs: 4582 of 4689 declared input-sessions present in the accepted sealed dataset v12 \(h1-v12\), 107 absent; the DXY\.cash outcome tape carries 477 of 521 sessions; executable model: usd_candidate_25f_v1 \(decision rules usd-l1-decision-rules-v1\.0\.0, rulebook usd-l1-factor-rulebook-v1\.0\.0, FROZEN_EXPERIMENTAL\)/);
    assert.match(evidence, /condition readiness: blocked on no sealed five-minute execution tape and no declared pre-session ladder setups/);
    assert.match(evidence, /condition readiness: scored on three of four markets \(BTC\/USD not scored, 0 of 521 sessions carry an outcome\)/);
    // The gate counts are reconciled where the reader meets them: E2 316 + E3 6 - 4 = 318 blocked.
    assert.match(evidence, /E2 blocked 316 \(closed 312 \+ undefined 4\); E3 blocked 6, of which 4 were already blocked at E2; 316 \+ 6 - 4 = 318 = blocked mornings/);
    assert.match(evidence, /BTC\/USD \(one-hour bars/);
    assert.equal(evidence.includes("of 521 sessions"), true);
    // No legacy result, no historical dataset and no other model's score is printed as this one's.
    assert.equal(/Win rate - verified/.test(evidence), false);
    assert.equal(/Legacy book consumption/.test(evidence), false);
    assert.equal(/seal h1-v10\)/.test(evidence), true, "the gap ledger's own basis is still named as version 10");
    assert.match(evidence, /read dataset version 12 through the engine's own reader: 15 sealed bundles verified against seal h1-v12/);
    // The Phase 22 section stands beside the four-condition report: the package accepted, BTC/USD scored on the
    // collected broker-CFD series, the two L2L reclaim simulations over the 41 ladder-eligible sessions, and the
    // limits the artefact states. It reports beside the sealed report and never edits it.
    assert.equal(evidence.includes("OUTCOME AND EXECUTION RESULTS OVER THE PHASE 22 PACKAGE (SEAL H1-V12)"), true);
    assert.equal(evidence.includes("usd-25f-v12-phase22-execution-results-v1.json"), true);
    assert.match(evidence, /The Phase 22 package was read on the intake contract and accepted: 8 of 8 checks passed; 2102 of 2102 files verified/);
    assert.match(evidence, /Condition 2, BTC\/USD, BTC\/USD \(FTMO BTCUSD broker crypto CFD, hourly mid\): 109 calls, 79 scored \(39 hit, 40 miss\), 28 flat, 2 with no outcome; accuracy 49\.37%, Wilson 95% lower bound 38\.63% against the frozen flat band 0\.553%/);
    assert.match(evidence, /armed first_per_pair over the 41 ladder-eligible sessions: 129 orders, 122 trades/);
    assert.match(evidence, /win rate 10\.38% over 106 resolved paths; R -20\.043 gross and net/);
    assert.match(evidence, /win rate 25% over 128 resolved paths; R 3\.1498 gross and net/);
    assert.match(evidence, /Second source, not the primary basis/);
    assert.match(evidence, /The four-condition report over the sealed record is unchanged/);
    assert.match(evidence, /BTC\/USD is scored on the FTMO BTCUSD broker crypto CFD series/);
    assert.match(evidence, /usd-25f-intended-executable-v12\.json/);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});



