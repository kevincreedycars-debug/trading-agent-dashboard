// The page, driving the engine.
//
// The other browser test for this page checks that it *presents* the evidence path: three bands, ten cards, a
// drawer, four widths. That is a rendering check, and it would pass against a page wired to nothing. This one
// checks the other half: that the controls on `backtest-engine-v2.html` call the engine's real execution path and
// report what it returned.
//
// It starts `scripts/serve_engine_control_room.js` on a free port with a temporary run directory, so every save in
// this test lands in a temp folder and no committed record is touched. It then drives the page through
// selection -> dataset -> test selection -> start -> progress -> save -> reopen -> analysis, through a
// cancellation, and through the save refusal a partial record must produce - comparing what the page shows with
// what `run_l1_engine.js` produces for the same declaration.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "../..");
const { start } = require(path.join(ROOT, "scripts", "serve_engine_control_room"));
const cli = require(path.join(ROOT, "backtester", "scripts", "run_l1_engine"));

/** A static server with no /api/engine, which is how the published page is served. */
function serveStatic() {
  const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".json": "application/json" };
  const server = http.createServer((request, response) => {
    const requested = decodeURIComponent((request.url || "/").split("?")[0]).replace(/^\/+/, "") || "index.html";
    const file = path.resolve(ROOT, requested);
    fs.readFile(file, (error, content) => {
      response.writeHead(error ? 404 : 200, { "content-type": types[path.extname(file)] || "application/octet-stream" });
      response.end(error ? "Not found" : content);
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

function field(page, name) {
  return page.locator(`dd[data-field="${name}"]`);
}

test("the page drives the real engine: select, run, progress, save, reopen, analyse", async () => {
  const runDir = fs.mkdtempSync(path.join(os.tmpdir(), "engine-page-"));
  const { server, url } = await start({ port: 0, runDir });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${url}/backtest-engine-v2.html`);

    // Selection: the panel is attached and lists what the registry declares, not a list typed into the page.
    await page.waitForFunction(() => document.querySelector("#crRunPanel").dataset.runState === "idle");
    assert.equal(await page.locator("#crRunAsset option").count(), 4);
    const assets = await page.locator("#crRunAsset option").evaluateAll((options) => options.map((option) => option.value));
    assert.deepEqual(assets, ["usd-engine-demo", "chf-engine-demo", "usd-tape-demo", "usd-documented-l2l"]);

    // Dataset: the tape fixture is the one that carries a ladder and a tape, so it is chosen by name.
    await page.selectOption("#crRunAsset", "usd-tape-demo");
    await page.waitForFunction(() => document.querySelectorAll("#crRunDataset option").length === 1);
    assert.equal(await page.locator("#crRunDataset").inputValue(), "standard");

    // Test selection: the two agreed path modules are defaulted and the extension probe is declared but not
    // defaulted, which is the registry's own distinction carried onto the page.
    const declared = await page.locator("#crRunTests input[name=crRunTest]").evaluateAll((inputs) =>
      inputs.map((input) => ({ id: input.value, checked: input.checked }))
    );
    assert.deepEqual(declared, [
      { id: "l2l_full_5r", checked: true },
      { id: "l2l_half_3r", checked: true },
      { id: "extension_probe_half_3r", checked: false }
    ]);

    // Start: one press, and the engine runs. The page's run id must be the engine's own id for this declaration.
    await page.click("#crRunStart");
    await page.waitForFunction(() => document.querySelector("#crRunPanel").dataset.runState === "completed");
    const expected = cli.execute(cli.resolve({ asset: "usd-tape-demo" }), {});
    assert.equal(await field(page, "run_id").innerText(), expected.run_id);
    assert.equal(await field(page, "state").innerText(), "completed");
    assert.equal(await field(page, "mornings").innerText(), "2 of 2");

    // Progress: one entry per morning, with the morning's own status.
    const log = await page.locator("#crRunLog li").evaluateAll((items) =>
      items.map((item) => `${item.dataset.date}:${item.dataset.status}`)
    );
    assert.deepEqual(log, ["2026-03-30:allowed", "2026-03-31:allowed"]);

    // The account the engine returned: two modules, each carried across both mornings, in the account's currency.
    assert.equal(await field(page, "closing_equity:l2l_full_5r").innerText(), "103583.72 GBP");
    assert.equal(await field(page, "closing_equity:l2l_half_3r").innerText(), "105718.09 GBP");

    // Save: the file the engine wrote exists on disk, in the directory this server was started with.
    await page.click("#crRunSave");
    await page.waitForFunction(() => document.querySelector('dd[data-field="save_file"]'));
    const savedFile = await field(page, "save_file").innerText();
    assert.equal(path.dirname(savedFile), runDir);
    assert.equal(path.basename(savedFile), `${expected.run_id}.json`);
    assert.equal(fs.existsSync(savedFile), true);

    // Reopen: the store recomputes the identity from the record's own declaration and reads the account back.
    await page.click("#crRunOpen");
    await page.waitForFunction(() => document.querySelector('dd[data-field="reopen_identity"]'));
    assert.equal(await field(page, "reopen_identity").innerText(), "true");
    assert.equal(await field(page, "reopen_complete").innerText(), "true");
    assert.equal(await field(page, "reopen_days").innerText(), "2");
    assert.equal(await field(page, "reopen_closing:l2l_full_5r").innerText(), "103583.72 GBP");

    // Analyse: the analysis decomposes the saved record and reconciles it against its own summary.
    await page.click("#crRunAnalyse");
    await page.waitForFunction(() => document.querySelector('dd[data-field="analysis_reconciliation"]'));
    assert.equal(await field(page, "analysis_reconciliation").innerText(), "true");
    assert.equal(await field(page, "analysis_checked").innerText(), "true");
    assert.equal(await field(page, "analysis_mornings").innerText(), "2");
    assert.equal(await field(page, "analysis_modules").innerText(), "l2l_full_5r, l2l_half_3r");
    assert.equal(await field(page, "analysis_reopened").innerText(), "true");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
    fs.rmSync(runDir, { recursive: true, force: true });
  }
});

test("a cancellation keeps the partial record, and the completed twin may not overwrite it", async () => {
  const runDir = fs.mkdtempSync(path.join(os.tmpdir(), "engine-page-cancel-"));
  const { server, url } = await start({ port: 0, runDir });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${url}/backtest-engine-v2.html`);
    await page.waitForFunction(() => document.querySelector("#crRunPanel").dataset.runState === "idle");

    // The eight-morning CHF fixture, stopped after two: the page must say how far it got rather than claim a result.
    await page.selectOption("#crRunAsset", "chf-engine-demo");
    await page.waitForFunction(() => document.querySelectorAll("#crRunDataset option").length === 2);
    await page.fill("#crRunCancelAfter", "2");
    await page.click("#crRunStart");
    await page.waitForFunction(() => document.querySelector("#crRunPanel").dataset.runState === "cancelled");
    assert.equal(await field(page, "state").innerText(), "cancelled");
    assert.equal(await field(page, "mornings").innerText(), "2 of 8");
    assert.equal(await page.locator("#crRunLog li").count(), 2);
    assert.match(await page.locator("#crRunStatus").innerText(), /cancelled after 2 of 8 mornings/);

    // The partial record saves - the mornings that ran are kept.
    await page.click("#crRunSave");
    await page.waitForFunction(() => document.querySelector('dd[data-field="save_file"]'));
    const partialFile = await field(page, "save_file").innerText();
    assert.equal(fs.existsSync(partialFile), true);

    // The same declaration run to the end is the same run id, because an id is an identity and not a state. Saving
    // it must be refused rather than silently destroying the only copy of the partial result, and the page prints
    // the refusal code the store returned.
    await page.fill("#crRunCancelAfter", "0");
    await page.click("#crRunStart");
    await page.waitForFunction(() => document.querySelector("#crRunPanel").dataset.runState === "completed");
    assert.equal(await field(page, "mornings").innerText(), "8 of 8");
    await page.click("#crRunSave");
    await page.waitForFunction(() => document.querySelector('dd[data-field="refusal_code"]'));
    assert.equal(await field(page, "refusal_code").innerText(), "record_would_be_overwritten");
    assert.match(await page.locator("#crRunStatus").innerText(), /record_would_be_overwritten/);
    // The partial record is still on disk, unchanged.
    const stillThere = JSON.parse(fs.readFileSync(partialFile, "utf8"));
    assert.equal(stillThere.state, "cancelled");
    assert.equal(stillThere.decisions.length, 2);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
    fs.rmSync(runDir, { recursive: true, force: true });
  }
});

test("a static copy of the page offers no controls and says why", async () => {
  const server = await serveStatic();
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/backtest-engine-v2.html`);
    await page.waitForFunction(() => document.querySelector("#crRunPanel").dataset.runState === "detached");
    // The panel is attached to nothing, so it says so and disables every control rather than offering buttons that
    // would fail silently.
    assert.match(await page.locator("#crRunStatus").innerText(), /static/);
    assert.match(await page.locator("#crRunStatus").innerText(), /preview:engine/);
    for (const id of ["crRunStart", "crRunCancel", "crRunSave", "crRunOpen", "crRunAnalyse"]) {
      assert.equal(await page.locator(`#${id}`).isDisabled(), true, `${id} must be disabled in a static copy`);
    }
    assert.equal(await page.locator("#crRunAsset").isDisabled(), true);
    // The published register is what a static copy of the page *does* have: one row per run an authenticated
    // dispatch executed and committed. Every field on a row is read from the index, so this asserts the page is a
    // reader of those files and not a second calculator of them.
    await page.waitForFunction(() => document.querySelectorAll("#crPublishedList .cr-published-row").length > 0);
    const index = JSON.parse(fs.readFileSync(path.join(ROOT, "data/usd-layer1-backtester/engine-runs/index.json"), "utf8"));
    const rows = await page.locator("#crPublishedList .cr-published-row").evaluateAll((items) =>
      items.map((item) => ({
        id: item.dataset.runId,
        closing: Array.from(item.querySelectorAll("dd[data-field^='published:closing_equity:']")).map((dd) => dd.textContent),
        arming: item.querySelector("dd[data-field='published:arming']")?.textContent ?? null
      }))
    );
    assert.equal(rows.length, index.runs.length, "the page did not render one row per published run");
    // The arming scope is read off the row, so a scoped run and a dataset-declared run cannot look alike: whichever
    // scope the index names, the page says it came from the run, and a run that names none says so.
    for (const entry of rows) {
      const published = index.runs.find((run) => run.run_id === entry.id);
      assert.equal(
        entry.arming,
        published && published.arming ? `${published.arming} (named by the run)` : "dataset declaration",
        `${entry.id} does not show the arming scope the index records`
      );
    }
    // The register holds more than one asset (a dispatch and a local publication), so the row carrying the account
    // is found by its run id rather than by its position.
    for (const row of rows) assert.ok(index.runs.some((run) => run.run_id === row.id), `${row.id} is not in the index`);
    const withAccount = index.runs.find((run) => run.accounting && run.accounting.modules.length > 0);
    assert.ok(withAccount, "no published run carries an account, so this check would prove nothing");
    const row = rows.find((entry) => entry.id === withAccount.run_id);
    assert.ok(row, "the page did not render the run that carries the account");
    const expected = withAccount.accounting.modules.map(
      (module) => `${module.closing_equity} ${withAccount.accounting.currency}`
    );
    assert.deepEqual(row.closing, expected, "the page shows a balance the record does not carry");
    assert.match(await page.locator("#crPublishedStatus").innerText(), /published run/);
    // The route itself is a link to the authenticated dispatch, never an endpoint this page calls.
    const hrefs = await page.locator(".cr-published-links a").evaluateAll((links) => links.map((link) => link.href));
    assert.ok(
      hrefs.some((href) => href.endsWith("/actions/workflows/engine-run.yml")),
      "the page does not offer the dispatch route"
    );
    // The evidence drawing above it still renders: this is the same page, served without an engine.
    await page.waitForFunction(() => document.querySelector("#crHint").textContent.includes("evidence sources read"));
    assert.equal(await page.locator(".cr-node").count(), 10);

    // The handoff block is the published page's route to the two authorised executors. It is populated from the
    // committed journey document (written from the registry), states the exact dispatch command, and links to the
    // local control room with the declaration in the query - while the engine's own controls stay disabled.
    await page.waitForFunction(() => document.querySelector("#journeyPanel").dataset.journeyState === "ready");
    assert.equal(await page.locator("#journeyAsset option").count(), 4);
    // The first asset runs no documented L2L rule, so no scope is offered and none is sent: the control is disabled,
    // and the command carries no arming argument at all.
    assert.equal(await page.locator("#journeyArming").isDisabled(), true);
    assert.equal(/-f arming=/.test(await page.locator("#journeyCommand").innerText()), false);
    assert.match(await page.locator("#journeyArmingNote").innerText(), /no documented L2L reclaim rule/);

    // The documented fixture: its arming scope is required, so the handoff states no command until one is chosen.
    await page.selectOption("#journeyAsset", "usd-documented-l2l");
    await page.waitForFunction(() => document.querySelector("#journeyDataset").value === "standard");
    assert.equal(await page.locator("#journeyDataset").inputValue(), "standard");
    assert.deepEqual(
      await page.locator("#journeyTests option").evaluateAll((options) => options.map((option) => option.value)),
      ["asset default", "l2l_documented_reclaim", "l2l_documented_half", "l2l_documented_reclaim,l2l_documented_half"]
    );
    assert.deepEqual(
      await page.locator("#journeyArming option").evaluateAll((options) => options.map((option) => option.value)),
      ["", "per_line", "first_per_pair"]
    );
    assert.equal(await page.locator("#journeyArming").isDisabled(), false);
    assert.equal(await page.locator("#journeyArming").inputValue(), "");
    assert.equal(await page.locator("#journeyCommand").getAttribute("data-withheld"), "arming");
    assert.equal(await page.locator("#journeyCommand").innerText(), "");
    assert.equal(await page.locator("#journeyLocal").getAttribute("href"), null);
    assert.equal(await page.locator("#journeyCopy").isDisabled(), true);
    assert.match(await page.locator("#journeyArmingNote").innerText(), /not settled/);

    await page.selectOption("#journeyArming", "first_per_pair");
    const command = await page.locator("#journeyCommand").innerText();
    assert.match(command, /gh workflow run engine-run\.yml/);
    assert.match(command, /-f asset="usd-documented-l2l"/);
    assert.match(command, /-f dataset="standard"/);
    assert.match(command, /-f tests="l2l_documented_reclaim,l2l_documented_half"/);
    assert.match(command, /-f validation="structural"/);
    assert.match(command, /-f arming="first_per_pair"/);
    assert.match(command, /-f publish=true/);
    assert.equal(await page.locator("#journeyCommand").getAttribute("data-withheld"), "");
    const journeyHref = await page.locator("#journeyLocal").getAttribute("href");
    assert.ok(journeyHref.startsWith("http://127.0.0.1:4174/backtest-engine-v2.html?"), journeyHref);
    assert.ok(journeyHref.includes("asset=usd-documented-l2l"), journeyHref);
    assert.ok(journeyHref.includes("tests=l2l_documented_reclaim%2Cl2l_documented_half"), journeyHref);
    assert.ok(journeyHref.includes("arming=first_per_pair"), journeyHref);

    // The choice belongs to the selection, not to the panel: another asset drops it and omits the argument.
    await page.selectOption("#journeyAsset", "usd-tape-demo");
    await page.waitForFunction(() => document.querySelector("#journeyDataset").value === "standard");
    assert.equal(await page.locator("#journeyArming").isDisabled(), true);
    assert.equal(await page.locator("#journeyArming").inputValue(), "");
    assert.equal(/-f arming=/.test(await page.locator("#journeyCommand").innerText()), false);

    // Back to the documented fixture: the scope must be chosen again, and the module choice travels with it.
    await page.selectOption("#journeyAsset", "usd-documented-l2l");
    await page.waitForFunction(() => document.querySelector("#journeyDataset").value === "standard");
    assert.equal(await page.locator("#journeyArming").inputValue(), "", "a scope must not carry over to a new selection");
    await page.selectOption("#journeyArming", "per_line");
    await page.selectOption("#journeyTests", "l2l_documented_reclaim");
    assert.match(await page.locator("#journeyCommand").innerText(), /-f tests="l2l_documented_reclaim"/);
    assert.match(await page.locator("#journeyCommand").innerText(), /-f arming="per_line"/);
    // The handoff does not turn the engine on: the form above is still the disabled one.
    assert.equal(await page.locator("#crRunStart").isDisabled(), true);
    await page.click("#journeyRefresh");
    await page.waitForFunction(() => document.querySelectorAll("#crPublishedList .cr-published-row").length > 0);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});

test("a declaration in the link preselects the local page and runs that declaration", async () => {
  const runDir = fs.mkdtempSync(path.join(os.tmpdir(), "engine-page-link-"));
  const { server, url } = await start({ port: 0, runDir });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(
      `${url}/backtest-engine-v2.html?asset=usd-documented-l2l&dataset=standard&tests=l2l_documented_reclaim&validation=structural`
    );
    await page.waitForFunction(() => document.querySelector("#crRunPanel").dataset.runState === "idle");
    assert.equal(await page.locator("#crRunAsset").inputValue(), "usd-documented-l2l");
    assert.equal(await page.locator("#crRunDataset").inputValue(), "standard");
    const checked = await page
      .locator("#crRunTests input[name=crRunTest]")
      .evaluateAll((inputs) => inputs.filter((input) => input.checked).map((input) => input.value));
    assert.deepEqual(checked, ["l2l_documented_reclaim"]);
    assert.equal(await page.locator("#crRunValidation").inputValue(), "structural");
    // The link names no scope, so the form runs the fixture's declaration - and says which it ran afterwards.
    assert.equal(await page.locator("#crRunArming").isDisabled(), false);
    assert.equal(await page.locator("#crRunArming").inputValue(), "");

    await page.click("#crRunStart");
    await page.waitForFunction(() => document.querySelector("#crRunPanel").dataset.runState === "completed");
    const expected = cli.execute(cli.resolve({ asset: "usd-documented-l2l", tests: "l2l_documented_reclaim" }), {});
    assert.equal(await field(page, "run_id").innerText(), expected.run_id);
    assert.equal(await field(page, "tests").innerText(), "l2l_documented_reclaim");
    assert.equal(await field(page, "mornings").innerText(), "2 of 2");
    assert.equal(await field(page, "arming").innerText(), "dataset declaration");
    // The dataset's own declaration is what armed the setups, and the record says so rather than the request.
    assert.equal(expected.identity.configuration.arming, undefined);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
    fs.rmSync(runDir, { recursive: true, force: true });
  }
});

test("a link that names an arming scope runs that scoped run, from the page's own controls", async () => {
  const runDir = fs.mkdtempSync(path.join(os.tmpdir(), "engine-page-arming-"));
  const { server, url } = await start({ port: 0, runDir });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    // The exact link the published page's handoff produces once a scope is chosen.
    await page.goto(
      `${url}/backtest-engine-v2.html?asset=usd-documented-l2l&dataset=standard` +
        "&tests=l2l_documented_reclaim&validation=structural&arming=first_per_pair"
    );
    await page.waitForFunction(() => document.querySelector("#crRunPanel").dataset.runState === "idle");
    assert.equal(await page.locator("#crRunArming").inputValue(), "first_per_pair");
    assert.match(await page.locator("#crRunArmingNote").innerText(), /l2l_documented_reclaim, l2l_documented_half/);

    // The scope the link names is the scope the run binds, and the page reports it as the run's own.
    await page.click("#crRunStart");
    await page.waitForFunction(() => document.querySelector("#crRunPanel").dataset.runState === "completed");
    const scoped = cli.execute(cli.resolve({ asset: "usd-documented-l2l", tests: "l2l_documented_reclaim" }), {
      arming: "first_per_pair"
    });
    assert.equal(await field(page, "run_id").innerText(), scoped.run_id);
    assert.equal(scoped.identity.configuration.arming, "first_per_pair");
    assert.equal(await field(page, "arming").innerText(), "first_per_pair (named by the run)");

    // The same declaration under the dataset's own scope is a different run, and the page says which one it ran.
    await page.selectOption("#crRunArming", "");
    await page.click("#crRunStart");
    await page.waitForFunction(() => document.querySelector("#crRunPanel").dataset.runState === "completed");
    const declared = cli.execute(cli.resolve({ asset: "usd-documented-l2l", tests: "l2l_documented_reclaim" }), {});
    assert.equal(await field(page, "run_id").innerText(), declared.run_id);
    assert.notEqual(declared.run_id, scoped.run_id);
    assert.equal(await field(page, "arming").innerText(), "dataset declaration");

    // An asset with no documented rule offers no scope, and says the argument does not apply.
    await page.selectOption("#crRunAsset", "usd-tape-demo");
    await page.waitForFunction(() => document.querySelector("#crRunDataset").value === "standard");
    assert.equal(await page.locator("#crRunArming").isDisabled(), true);
    assert.equal(await page.locator("#crRunArming").inputValue(), "");
    assert.match(await page.locator("#crRunArmingNote").innerText(), /no documented L2L module/);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
    fs.rmSync(runDir, { recursive: true, force: true });
  }
});

