// The build tree is tested in a real browser: the asset and backtest dropdowns, the three published
// element states, the hover and focus card, the inspector, an asset with no registered backtest, a source
// that will not load, and the phone layout.
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const http=require("node:http");
const path=require("node:path");
const {chromium}=require("playwright");
const root=path.resolve(__dirname,"../..");

function serve(){
  const types={".html":"text/html; charset=utf-8",".css":"text/css",".js":"text/javascript",".json":"application/json"};
  const server=http.createServer((request,response)=>{
    const requested=decodeURIComponent((request.url||"/").split("?")[0]).replace(/^\/+/,"")||"index.html";
    const file=path.resolve(root,requested);
    fs.readFile(file.startsWith(root)?file:path.join(root,"index.html"),(error,content)=>{
      response.writeHead(error?404:200,{"content-type":types[path.extname(file)]||"application/octet-stream"});
      response.end(error?"Not found":content);
    });
  });
  return new Promise(resolve=>server.listen(0,"127.0.0.1",()=>resolve(server)));
}

const ready=page=>page.waitForFunction(()=>document.querySelector("#crHint").textContent.includes("evidence sources read"));
const statuses=page=>page.$$eval(".cr-node",nodes=>
  Object.fromEntries(nodes.map(node=>[node.dataset.node,node.querySelector(".cr-status-word").textContent])));

for(const width of [1440,390]){
  test(`asset-specific build tree at ${width}px`,async()=>{
    const server=await serve();
    const browser=await chromium.launch({headless:true});
    try{
      const page=await browser.newPage({viewport:{width,height:1000}});
      const errors=[];
      page.on("pageerror",error=>errors.push(error.message));
      await page.goto(`http://127.0.0.1:${server.address().port}/backtest-engine-v2.html`);
      await ready(page);

      // 1. The dropdowns, drawn from the manifest.
      assert.deepEqual(await page.$$eval("#crAsset option",options=>options.map(option=>option.textContent)),
        ["USD","EUR","Gold","Silver","NQ","BTC","WTI","GBP"],`the ${width}px asset list must be the registered assets`);
      assert.equal(await page.inputValue("#crAsset"),"USD");
      assert.deepEqual(await page.$$eval("#crBacktest option",options=>options.map(option=>option.textContent)),
        ["USD 25-factor backtest"],`the ${width}px backtest list must offer only the registered research backtest`);
      assert.match(await page.textContent("#crSelectNote"),/1 research backtest registered/);

      // 2. Ten elements, each in one of the three published states.
      assert.equal(await page.locator(".cr-band").count(),3);
      assert.equal(await page.locator(".cr-node").count(),10);
      const seen=await statuses(page);
      assert.deepEqual(seen,{
        strategy:"Element missing",required:"In progress",history:"Element missing",validate:"Element missing",
        blocked:"Available",call:"Available",matrix:"Element missing",prices:"Element missing",
        baseline:"Available",results:"Element missing"
      },`the ${width}px tree must state what the evidence says`);
      assert.equal(await page.locator(".cr-status[data-status='missing'] .cr-status-mark").first().isVisible(),true);
      // Each card shows its own dependencies, so a partly finished element is visible without the panel.
      // The history card's own rows are pinned by id: the panel and the cutoff are available, the receipts
      // are missing, and the gatherer pair is available/build in progress. A count alone would let one row
      // change state without the page saying so.
      assert.ok(await page.locator('[data-node="history"] .cr-dep').count()>=5);
      const historyDeps=await page.$$eval('[data-node="history"] .cr-dep',
        rows=>Object.fromEntries(rows.map(row=>[row.dataset.dependency,row.dataset.status])));
      assert.deepEqual(historyDeps,{
        panel:"available",cutoff:"available",receipts:"missing",
        gatherer:"available","gatherer-data":"in_progress"
      },`the ${width}px history card must show the current dependency contract`);
      // The strategy card names its candidate, version and model, and keeps the candidate's own
      // adjudication red: identity is not validation.
      assert.equal(await page.locator('[data-node="strategy"] .cr-dep').count(),8);
      assert.equal(await page.locator('[data-node="strategy"] .cr-dep[data-status="missing"]').count(),1);

      // 3. The summary keeps software, dataset and completed backtest apart. It is evidence about the whole
      // backtest, so it sits in a step's own drawer rather than over the drawing.
      await page.locator('[data-node="history"]').click();
      await page.locator("text=Open this step's evidence").click();
      assert.deepEqual(await page.$$eval("#crInspectorBody .cr-summary-row",rows=>rows.map(row=>[row.dataset.summary,row.dataset.status])),
        [["software","available"],["dataset","in_progress"],["backtest","missing"]]);
      assert.match(await page.textContent('#crInspectorBody .cr-summary-row[data-summary="backtest"]'),/Ready: 0/);

      // 4. Hovering explains the status and what is missing. Both the evidence drawer and the requirements area
      // are put away first, so the hover is measured on the drawing alone.
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      assert.equal(await page.locator("#crProgress").isVisible(), false);
      await page.locator('[data-node="history"]').hover();
      const tip=page.locator("#crTip");
      await tip.waitFor({state:"visible"});
      assert.match(await tip.textContent(),/Element missing - Receipted mornings/);
      assert.match(await tip.textContent(),/0 of 725 mornings are receipted/);
      const tipBox=await tip.boundingBox();
      assert.ok(tipBox.x>=0&&tipBox.x+tipBox.width<=width+1,`the ${width}px hover card must stay on screen`);

      // 5. Clicking opens that card's requirements above the drawing, and its own evidence is one press further.
      await page.locator('[data-node="history"]').click();
      assert.equal(await page.locator(".cr-progress-title").innerText(),"Historical data");
      assert.equal(await page.locator("#crProgress").isVisible(),true);
      await page.locator("text=Open this step's evidence").click();
      assert.equal(await page.locator("#crInspectorTitle").innerText(),"Historical data");
      assert.match(await page.textContent("#crInspectorBody"),/0 of 725 mornings are receipted/);
      // Both gatherer dependencies are reported separately against the same published status: the
      // deployment is verified, and the dataset it feeds is explicitly still building.
      assert.equal(await page.getAttribute('#crInspectorBody .cr-dep-row[data-dependency="gatherer"]',"data-status"),"available");
      assert.match(await page.textContent('#crInspectorBody .cr-dep-row[data-dependency="gatherer"]'),/The status verifies a deployment and names the evidence for it/);
      assert.equal(await page.getAttribute('#crInspectorBody .cr-dep-row[data-dependency="gatherer-data"]',"data-status"),"in_progress");
      assert.match(await page.textContent('#crInspectorBody .cr-dep-row[data-dependency="gatherer-data"]'),/explicitly reports the dataset as building/);
      await page.keyboard.press("Escape");

      // 6. Keyboard focus shows the same card, and the node describes itself.
      await page.locator('[data-node="matrix"]').focus();
      await tip.waitFor({state:"visible"});
      assert.match(await tip.textContent(),/11 of 24 cells are blocked/);
      assert.equal(await page.getAttribute('[data-node="matrix"]',"aria-describedby"),"crNodeNote-matrix");
      assert.match(await page.textContent("#crNodeNote-matrix"),/Element missing/);
      await page.keyboard.press("Enter");
      assert.equal(await page.locator(".cr-progress-title").innerText(),"Market × test matrix");
      assert.equal(await page.locator("#crProgress").isVisible(),true);
      await page.keyboard.press("Escape");

      // 7. An asset with no registered backtest inherits nothing.
      await page.selectOption("#crAsset","GOLD");
      await page.waitForFunction(()=>document.querySelectorAll(".cr-node").length===0);
      assert.equal(await page.locator(".cr-node").count(),0,`the ${width}px Gold tree must draw no elements`);
      assert.equal(await page.locator("#crBacktest").isDisabled(),true);
      assert.match(await page.textContent("#crBacktest"),/No backtest registered/);
      assert.match(await page.textContent(".cr-unregistered"),/Nothing is inherited from the USD build/);
      assert.equal(await page.locator("#crProgress").isVisible(),false);
      const goldTree=await page.textContent("#crBands");
      assert.doesNotMatch(goldTree,/725|receipted|Fresh-call|USD 25-factor/,`the ${width}px Gold tree must not borrow USD evidence`);
      assert.match(await page.textContent("#crSelectNote"),/no research backtest is registered/);

      // 8. Back to USD restores the tree and its statuses.
      await page.selectOption("#crAsset","USD");
      await page.waitForFunction(()=>document.querySelectorAll(".cr-node").length===10);
      assert.deepEqual(await statuses(page),seen);

      // 9. Refresh re-reads the published evidence and says when.
      await page.locator("#crRefresh").click();
      await ready(page);
      assert.match(await page.textContent("#crHint"),/-?\d+ of \d+ evidence sources read.*read \d{2}:\d{2}:\d{2} UTC/);

      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      assert.deepEqual(errors,[]);
    } finally {await browser.close();server.close();}
  });
}

// A source that will not load must never leave a green element behind it, and the page must say which
// artefact it could not read rather than quietly dropping it.
test("unreadable evidence is named and never reads as available", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/parity-v1.json", route => route.fulfill({ status: 500, body: "unavailable" }));
    await page.goto(`http://127.0.0.1:${server.address().port}/backtest-engine-v2.html`);
    await page.waitForFunction(() => document.querySelector("#crHint").textContent.includes("unavailable"));

    assert.match(await page.textContent("#crHint"), /evidence sources read \u00b7 1 unavailable/);
    // The dependency that reads the missing artefact is missing, and so is the element above it. The
    // comparison dependency does not read parity, so it keeps its own state.
    assert.equal(await page.textContent('[data-node="baseline"] .cr-status-word'), "Element missing");
    assert.equal(await page.locator('[data-node="baseline"] .cr-dep[data-status="missing"]').count(), 2);
    assert.deepEqual(await page.$$eval(".cr-node[data-status='available']", nodes => nodes.map(node => node.dataset.node)),
      ["blocked", "call"]);
    assert.equal(await page.textContent('[data-node="matrix"] .cr-status-word'), "Element missing");

    await page.locator('[data-node="baseline"]').click();
    await page.locator("text=Open this step's evidence").click();
    assert.match(await page.textContent('#crInspectorBody .cr-dep-row[data-dependency="parity"]'),
      /unavailable - the page could not read it/);
    assert.match(await page.textContent('#crInspectorBody .cr-dep-row[data-dependency="parity"] .cr-status-word'),
      /Element missing/);
    // The summary keeps its own reading of the artefacts it names: the software check does not read parity.
    assert.deepEqual(await page.$$eval("#crInspectorBody .cr-summary-row", items => items.map(item => [item.dataset.summary, item.dataset.status])),
      [["software", "available"], ["dataset", "in_progress"], ["backtest", "missing"]]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); server.close(); }
});

// The interface is only worth documenting if the page actually reads it: a published status moves each
// gatherer dependency off "not connected", a deployment is green only when verification names its
// evidence, and a dataset is green only when its own coverage is complete.
test("a published gatherer status is read, and deployment and dataset are judged separately", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  const doc = JSON.parse(fs.readFileSync(path.join(root, "backtester/tests/fixtures/gatherer-status-example.json"), "utf8"));
  const cases = JSON.parse(fs.readFileSync(path.join(root, "backtester/tests/fixtures/gatherer-status-v2-cases.json"), "utf8")).cases;
  const clone = value => JSON.parse(JSON.stringify(value));
  const example = JSON.stringify(doc);
  const incomplete = clone(cases.complete);
  incomplete.coverage.series = incomplete.coverage.series.filter(entry => entry.series !== "DGS2");
  incomplete.coverage.ready_series = 7;
  const verified = JSON.stringify(incomplete);
  const complete = JSON.stringify(cases.complete);
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const url = `http://127.0.0.1:${server.address().port}/backtest-engine-v2.html`;
    const row = kind => page.locator(`#crBands [data-node="history"] .cr-dep[data-dependency="${kind}"]`);

    await page.route("**/gatherer-status-v2.json", route => route.fulfill({ status: 200, contentType: "application/json", body: example }));
    await page.goto(url);
    await ready(page);
    // Self-reported and building: the deployment is not verified, so it is in progress and never green;
    // the dataset is explicitly building, so it too is in progress rather than missing.
    assert.equal(await row("gatherer").getAttribute("data-status"), "in_progress");
    assert.equal(await row("gatherer-data").getAttribute("data-status"), "in_progress");
    await page.locator('[data-node="history"]').click();
    await page.locator("text=Open this step's evidence").click();
    assert.match(await page.textContent('#crInspectorBody .cr-dep-row[data-dependency="gatherer"]'),
      /explicitly reports the gatherer as building/);
    assert.match(await page.textContent('#crInspectorBody .cr-dep-row[data-dependency="gatherer"] .cr-dep-evidence'),
      /gatherer-status-v2\.json/);
    assert.match(await page.textContent('#crInspectorBody .cr-dep-row[data-dependency="gatherer-data"]'),
      /explicitly reports the dataset as building/);
    assert.match(await page.textContent('#crInspectorBody .cr-dep-row[data-dependency="gatherer-data"]'),
      /No session is recorded yet/);

    await page.unroute("**/gatherer-status-v2.json");
    await page.route("**/gatherer-status-v2.json", route => route.fulfill({ status: 200, contentType: "application/json", body: verified }));
    await page.goto(url);
    await ready(page);
    // Verified deployment, but one model-required source identity (DGS2) is absent: the deployment turns
    // green and the dataset does not. A green deployment never stands in for a complete dataset.
    assert.equal(await row("gatherer").getAttribute("data-status"), "available");
    assert.equal(await row("gatherer-data").getAttribute("data-status"), "missing");
    // The element above them is still missing for its own reason: a green dependency does not lift the card.
    assert.equal(await page.textContent('[data-node="history"] .cr-status-word'), "Element missing");
    await page.locator('[data-node="history"]').click();
    await page.locator("text=Open this step's evidence").click();
    assert.match(await page.textContent('#crInspectorBody .cr-dep-row[data-dependency="gatherer-data"]'),
      /missing required source series fred:DGS2/);

    await page.unroute("**/gatherer-status-v2.json");
    await page.route("**/gatherer-status-v2.json", route => route.fulfill({ status: 200, contentType: "application/json", body: complete }));
    await page.goto(url);
    await ready(page);
    // Verified deployment and complete coverage: both dependencies are green, and the element above them
    // is still missing because its own receipts are absent.
    assert.equal(await row("gatherer").getAttribute("data-status"), "available");
    assert.equal(await row("gatherer-data").getAttribute("data-status"), "available");
    assert.equal(await page.textContent('[data-node="history"] .cr-status-word'), "Element missing");
    // The session record is shown in its four independent fields; completeness never rewrites a call or
    // a label.
    await page.locator('[data-node="history"]').click();
    await page.locator("text=Open this step's evidence").click();
    const datasetRow = await page.textContent('#crInspectorBody .cr-dep-row[data-dependency="gatherer-data"]');
    assert.match(datasetRow, /input completeness COMPLETE/);
    assert.match(datasetRow, /input verification VERIFIED/);
    assert.match(datasetRow, /decision status DIRECTIONAL_CALL/);
    assert.match(datasetRow, /label availability SCORABLE/);
    assert.match(datasetRow, /four independent fields; none is inferred from another/);
  } finally { await browser.close(); server.close(); }
});

// The build tree is drawn beside the dashboard's own navigation, not instead of it.
test("the build tree keeps the dashboard's bar and rail", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await page.goto(`http://127.0.0.1:${server.address().port}/backtest-engine-v2.html`);
    await ready(page);
    assert.equal((await page.textContent(".topbar-brand")).trim(), "Asset Directional Movement Dashboard");
    const entries = await page.$$eval(".side-rail-tabs > *", nodes => nodes.map(node => (node.textContent || "").trim().replace(/\s+/g, " ")));
    const evidence = entries.indexOf("Evidence");
    assert.ok(evidence >= 0, "the rail must keep its Evidence group");
    assert.equal(entries[evidence + 1], "Backtest Engine v2", "Backtest Engine v2 must stay directly below Evidence");
    assert.equal(await page.locator(".side-rail-foot").isVisible(), true);
    assert.match(await page.textContent("#topbarClock"), /UK \d{2}:\d{2} \| ET \d{2}:\d{2}/);
  } finally { await browser.close(); server.close(); }
});
