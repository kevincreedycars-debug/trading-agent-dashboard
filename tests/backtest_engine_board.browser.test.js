'use strict';

// The task board is a published page that claims to be read-only, complete and filterable, so this guard opens it
// the way a reader meets it: under the shared bar and rail, with JavaScript and without, at a desktop width and a
// phone width. It counts the cards against the register the page was built from rather than against a number
// written here, so the guard follows the register when a lane adds or finishes a card.
//
// The filter is the one piece of behaviour on the page: it may only narrow the cards already in the document, it
// must say in the count how much of the board is showing, and it must hide the whole column when a filter leaves
// nothing in it. Nothing is fetched, so the only requests the page may make are its own files and its fonts.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const REGISTER = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'backtest-engine-board', 'register.json'), 'utf8'));
const CARDS = REGISTER.cards;
const TOTAL = CARDS.length;
const FIRST_RUN = CARDS.filter(card => card.needed_for_first_run).length;
const YOURS = CARDS.filter(card => card.owner === 'You').length;
const BY_STATUS = REGISTER.counts.by_status;
const WIDTHS = [1440, 1180, 860, 721, 390];

// The page loads its stylesheet from the repository and its fonts from Google, which is what every other
// standalone page does; anything else it asks for would be a page that is not the read-only board it claims.
const ALLOWED_HOSTS = new Set(["127.0.0.1", "fonts.googleapis.com", "fonts.gstatic.com"]);

function serve() {
  const types = { ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".html": "text/html; charset=utf-8" };
  const server = http.createServer((request, response) => {
    const requested = decodeURIComponent((request.url || "/").split("?")[0]).replace(/^\/+/, "") || "index.html";
    const file = path.resolve(ROOT, requested);
    fs.readFile(file.startsWith(ROOT) ? file : path.join(ROOT, "index.html"), (error, content) => {
      response.writeHead(error ? 404 : 200, { "content-type": types[path.extname(file)] || "text/plain; charset=utf-8" });
      response.end(error ? "Not found" : content);
    });
  });
  return new Promise(resolve => server.listen(0, "127.0.0.1", () => resolve(server)));
}

const visible = page => page.locator(".bd-card:not([hidden])").count();
const shownAs = count => `Showing ${count} of ${TOTAL} cards`;

test("the page carries every card under the shared bar and rail, and asks for nothing else", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const errors = [];
    const outside = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("request", request => {
      const host = new URL(request.url()).hostname;
      if (!ALLOWED_HOSTS.has(host)) outside.push(request.url());
    });

    const response = await page.goto(`http://127.0.0.1:${server.address().port}/backtest-engine-board.html`, { waitUntil: "load" });
    assert.equal(response.status(), 200, "the board must be served");

    assert.equal(await page.locator(".topbar.site-nav").count(), 1, "the page must carry the shared bar once");
    assert.equal(await page.locator(".side-rail.site-nav").count(), 1, "the page must carry the shared rail once");
    assert.match(await page.locator("#topbarClock").textContent(), /^UK \d\d:\d\d \| ET \d\d:\d\d$/, "the shared clock must run");

    assert.equal(await page.locator(".bd-card").count(), TOTAL, "every card in the register must be on the page");
    assert.equal(await page.locator(".bd-card[open]").count(), 0, "no card is open until a reader opens one");
    assert.equal(await page.locator("#bdCount").textContent(), shownAs(TOTAL), "the count must start at the whole board");

    const tiles = await page.locator(".bd-tile-n").evaluateAll(nodes => nodes.reduce((sum, node) => sum + Number(node.textContent), 0));
    assert.equal(tiles, TOTAL, "the summary tiles must count the cards the columns hold");
    for (const [status, count] of Object.entries(BY_STATUS)) {
      assert.equal(await page.locator(`#col-${status} .bd-card`).count(), count, `the ${status} column must hold its cards`);
    }

    // Every card is reachable from the action list and by its own anchor, and each anchor is unique.
    for (const card of CARDS) {
      assert.equal(await page.locator(`#${card.id}`).count(), 1, `${card.id} must appear exactly once`);
    }
    assert.equal(await page.locator(".bd-actions-list li").count(), CARDS.filter(card => card.status === "waiting_on_you").length, "the action list must name every card that needs a decision from the reader");

    assert.deepEqual(errors, [], "the page's own script must not throw");
    assert.deepEqual(outside, [], "the page must load nothing but its own files and its fonts");
  } finally {
    await browser.close();
    server.close();
  }
});

test("a card opens to say why it matters, what is next, how it is accepted and where the evidence is", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    await page.goto(`http://127.0.0.1:${server.address().port}/backtest-engine-board.html`, { waitUntil: "load" });

    const card = CARDS.find(entry => entry.status === "waiting_on_you" && entry.user_action);
    await page.locator(`#${card.id} > summary`).click();
    assert.equal(await page.locator(`#${card.id}[open]`).count(), 1, "the card must open on a click");

    const body = await page.locator(`#${card.id} .bd-card-body`).innerText();
    // The labels are set in capitals by the stylesheet, so the guard asks the markup for them, not innerText.
    const labels = await page.locator(`#${card.id} .bd-card-body`).textContent();
    ["Why it matters", "Next action", "Acceptance", "Your action", "Evidence"].forEach(label => {
      assert.ok(labels.includes(label), `an opened card must carry "${label}"`);
    });
    assert.ok(body.includes(card.why.slice(0, 60)), "the card must carry its own why, not a summary of it");
    assert.ok(body.includes(card.user_action.what.slice(0, 60)), "a card waiting on the reader must say what the action is");

    // The evidence named on the page is a link a reader can follow, and the build refuses a path that is missing.
    const links = await page.locator(`#${card.id} .bd-evidence a`).evaluateAll(nodes => nodes.map(node => node.getAttribute("href")));
    assert.ok(links.length >= 1, "an opened card must offer its evidence");
    for (const href of links) {
      assert.ok(/^https?:\/\//.test(href) || fs.existsSync(path.join(ROOT, href)), `${href} must resolve to a page or a committed file`);
    }

    await page.locator(`#${card.id} > summary`).click();
    assert.equal(await page.locator(`#${card.id}[open]`).count(), 0, "the card must close again");
  } finally {
    await browser.close();
    server.close();
  }
});

test("with JavaScript off the whole board still reads, and at every width it fits", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  const url = `http://127.0.0.1:${server.address().port}/backtest-engine-board.html`;
  try {
    const still = await browser.newContext({ javaScriptEnabled: false });
    const plain = await still.newPage();
    await plain.goto(url, { waitUntil: "load" });
    assert.equal(await plain.locator(".bd-card").count(), TOTAL, "every card must be in the generated page, not fetched into it");
    assert.equal(await plain.locator(".bd-card[hidden]").count(), 0, "nothing may be hidden before a reader filters");
    assert.equal(await plain.locator(".bd-actions-list li").count(), CARDS.filter(card => card.status === "waiting_on_you").length);
    // The <noscript> paragraph is rendered as text with scripting off; Playwright's text engine does not read
    // into noscript, so the guard asks the page for the words a reader sees.
    const stillSays = await plain.evaluate(() => document.body.innerText);
    assert.ok(stillSays.includes("Filtering needs JavaScript."), "the page must say why the filter does nothing");
    assert.ok(stillSays.includes(`Showing ${TOTAL} of ${TOTAL} cards`), "the count must still read with scripting off");
    await still.close();

    const page = await browser.newPage();
    await page.goto(url, { waitUntil: "load" });
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      const scrolls = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(scrolls <= 1, `the board must not scroll sideways at ${width}px, it is ${scrolls}px too wide`);
      if (width <= 640) {
        const tracks = await page.evaluate(() => getComputedStyle(document.querySelector(".bd-cols")).gridTemplateColumns.split(" ").length);
        assert.equal(tracks, 1, "on a phone the columns must stack in one track");
      }
    }
  } finally {
    await browser.close();
    server.close();
  }
});

test("the filter narrows what is on the page, counts it, and clears again", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    await page.goto(`http://127.0.0.1:${server.address().port}/backtest-engine-board.html`, { waitUntil: "load" });

    await page.selectOption("#bdOwner", "You");
    assert.equal(await visible(page), YOURS, "the owner filter must show the reader's own cards");
    assert.equal(await page.locator("#bdCount").textContent(), shownAs(YOURS));
    assert.ok(await page.locator(".bd-col[hidden]").count() >= 1, "a column with nothing left in it must be hidden rather than drawn empty");

    await page.click("#bdReset");
    assert.equal(await visible(page), TOTAL, "clearing the filter must show the whole board");
    assert.equal(await page.locator(".bd-col[hidden]").count(), 0, "clearing the filter must bring every column back");
    assert.equal(await page.locator("#bdCount").textContent(), shownAs(TOTAL));

    await page.check("#bdFirstRun");
    assert.equal(await visible(page), FIRST_RUN, "the first-run switch must show the cards the first real run needs");
    assert.equal(await page.locator("#bdCount").textContent(), shownAs(FIRST_RUN));

    const scopes = [...new Set(CARDS.filter(card => card.needed_for_first_run && card.scope.kind !== "selected").map(card => card.scope.kind))];
    await page.selectOption("#bdScope", "selected");
    assert.ok(await visible(page) <= FIRST_RUN, "the scope filter must narrow the first-run cards, never widen them");
    assert.equal(await page.locator("#bdCount").textContent(), shownAs(await visible(page)), "the count must always name what is showing");
    if (scopes.length) assert.ok(await visible(page) < FIRST_RUN, "a scope with no first-run card must narrow the set");

    await page.selectOption("#bdScope", "all");
    await page.uncheck("#bdFirstRun");
    assert.equal(await visible(page), TOTAL);
    assert.equal(await page.locator("#bdCount").textContent(), shownAs(TOTAL));
  } finally {
    await browser.close();
    server.close();
  }
});
