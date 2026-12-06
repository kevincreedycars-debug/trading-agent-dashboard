const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { chromium } = require("playwright");

// The fourth strip in the corner rack speaks for the cTrader relay, and it is the one strip a reader is most
// likely to misread, because "the copier is on" is a promise about money moving. These checks hold it to five
// words and to the record behind them: a healthy relay with nothing to copy is Active, an old copy or an old poll
// is Stale however many ok fields it carries, a kill switch or a dry run is Paused, a failed poll is Error, and a
// document that is not published is Unavailable. They also pin the strip into the rack beside the three trader
// strips at the same box, prove the card behind the word opens for a keyboard as well as a mouse, prove the strip
// opens the copier's own view, and prove it can carry no control, because a corner that could act is an order
// path waiting to happen.
const repoRoot = path.resolve(__dirname, "..");
const DOCUMENT_PATH = "/data/live-ctrader-copier.json";

function contentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".html") return "text/html; charset=utf-8";
  if (ext === ".js") return "application/javascript; charset=utf-8";
  if (ext === ".css") return "text/css; charset=utf-8";
  if (ext === ".json") return "application/json; charset=utf-8";
  if (ext === ".svg") return "image/svg+xml";
  return "text/plain; charset=utf-8";
}

// The copier's published document, written the way the trading host writes it: one health record from the
// copier's last poll, one heartbeat reduced from it, one read of the destination. Every clock the strip reads is
// set here, in seconds before now, so a case can age the copy and the poll apart - which is the whole point of
// the strip, since a fresh copy of an old poll is still a relay nobody has heard from.
function relayDocument({
  publishedAgeSeconds = 20,
  pollAgeSeconds = 20,
  status = "ok",
  mode = "live",
  dryRun = false,
  connected = true,
  sourceOk = true,
  positions = 0,
  beatState = "ok",
  notes = [],
  environment = "demo",
  withHealth = true
} = {}) {
  const polledAt = new Date(Date.now() - pollAgeSeconds * 1000).toISOString();
  return {
    schema_version: "live-ctrader-copier-v1",
    generated_at_utc: new Date(Date.now() - publishedAgeSeconds * 1000).toISOString(),
    stale_after_seconds: 1800,
    read_only: true,
    order_functions_called: false,
    publisher: "scripts/publish-ctrader-copier.js",
    source: { lane: "ftmo-1", label: "FTMO account 1", positions_seen: positions },
    destination: { broker: "ftmo", environment, demo: environment === "demo" },
    connection: { connected, broker: "ftmo", environment, read_at_utc: polledAt },
    copier: {
      version: "copier-20261124.1",
      mode,
      heartbeat: withHealth
        ? {
          state: beatState,
          label: beatState.toUpperCase(),
          age_seconds: pollAgeSeconds,
          last_poll_utc: polledAt,
          last_success_utc: status === "ok" ? polledAt : null,
          detail: "the last poll finished " + pollAgeSeconds + "s ago and reported " + status
        }
        : {
          state: "missing",
          label: "NO HEARTBEAT",
          age_seconds: null,
          last_poll_utc: null,
          last_success_utc: null,
          detail: "no health file has been published: the copier has not run on this account yet"
        },
      last_poll_utc: withHealth ? polledAt : null,
      last_success_utc: withHealth && status === "ok" ? polledAt : null,
      health: withHealth
        ? {
          status,
          started_utc: polledAt,
          finished_utc: polledAt,
          polls: 1,
          dry_run: dryRun,
          source: {
            ok: sourceOk,
            account: { login: 511428614, server: "FTMO-Server" },
            positions,
            rows: [],
            cause: sourceOk ? null : "the positions probe timed out",
            probed_at_utc: polledAt,
            orders: []
          },
          destination: { account_id: "42585819", symbols: [], exposure: {}, spec_refusals: [] },
          reconcile: { checked: 0, mapped: 0, dropped: 0, filled: 0 },
          refusals: [],
          actions: [],
          closes: [],
          stops: [],
          pending_orders: { placed: [], amended: [], cancelled: [], checked: [] },
          notes
        }
        : null
    }
  };
}

// Serves the published dashboard from this checkout. Only the copier's document is overridable, and null means
// "this file is absent from the deployment" - a state the strip must survive, because the document arrives in the
// publisher's commit after the page does.
async function createHarness() {
  const overrides = new Map();
  const server = http.createServer((req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    const pathname = url.pathname;

    if (overrides.has(pathname)) {
      const body = overrides.get(pathname);
      if (body === null) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not found");
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(body));
      return;
    }

    const relativePath = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
    const filePath = path.resolve(repoRoot, relativePath);
    if (!filePath.startsWith(repoRoot) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }

    res.writeHead(200, { "Content-Type": contentType(filePath) });
    res.end(fs.readFileSync(filePath));
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });

  return {
    origin,
    async open({ width = 1440, height = 1000, isMobile = false } = {}) {
      const context = await browser.newContext({
        viewport: { width, height },
        isMobile,
        hasTouch: isMobile,
        reducedMotion: "reduce"
      });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.goto(`${origin}/`, { waitUntil: "domcontentloaded" });
      // The strip is in the markup from the first byte and paints after its own read, so the guard waits for the
      // state word to leave its placeholder rather than for the element.
      await page.waitForFunction(() => {
        const detail = document.querySelector("#liveTraderStatusCtraderRelay .live-trader-detail");
        return Boolean(detail && detail.textContent.trim() && detail.textContent.trim() !== "Checking…");
      });
      return { page, context, errors };
    },
    setFile(pathname, body) { overrides.set(pathname, body); },
    async close() {
      await browser.close();
      await new Promise((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
    }
  };
}

// What the strip says and what it is painted as: the label the markup owns, the one word the widget owns, the card
// behind the word, and the box it shares with the rack.
async function relayStrip(page) {
  return page.evaluate(() => {
    const node = document.getElementById("liveTraderStatusCtraderRelay");
    const tip = document.getElementById("liveTraderStatusCtraderRelayTip");
    const box = node.getBoundingClientRect();
    const tipBox = tip ? tip.getBoundingClientRect() : null;
    const tipStyle = tip ? getComputedStyle(tip) : null;
    return {
      tag: node.tagName.toLowerCase(),
      label: node.querySelector(".live-trader-label").textContent.trim(),
      detail: node.querySelector(".live-trader-detail").textContent.trim(),
      className: node.getAttribute("class") || "",
      href: node.getAttribute("href") || "",
      describedBy: node.getAttribute("aria-describedby") || "",
      // The card lives inside the link, so the strip's own words are its children other than the card.
      text: Array.from(node.children)
        .filter(child => !child.classList.contains("live-trader-tip"))
        .map(child => child.textContent)
        .join("")
        .replace(/\s+/g, " ")
        .trim(),
      tip: (tip ? tip.textContent : "").replace(/\s+/g, " ").trim(),
      tipShown: Boolean(tipStyle && tipStyle.visibility === "visible" && Number(tipStyle.opacity) > 0.5),
      box: { left: box.left, top: box.top, right: box.right, bottom: box.bottom, width: box.width, height: box.height },
      tipBox: tipBox ? { left: tipBox.left, top: tipBox.top, right: tipBox.right, bottom: tipBox.bottom } : null
    };
  });
}

test("a healthy relay with nothing to copy reads as Active, in the rack's own box", async () => {
  const harness = await createHarness();
  try {
    harness.setFile(DOCUMENT_PATH, relayDocument({ publishedAgeSeconds: 20, pollAgeSeconds: 20, positions: 0 }));
    const { page, context, errors } = await harness.open();
    const strip = await relayStrip(page);

    assert.equal(strip.tag, "a", "the strip is a link into the copier's view, so the keyboard can reach it");
    assert.equal(strip.href, "#live-ctrader-copier", "the link target is the copier's own view and nothing else");
    assert.equal(strip.label, "cTrader Relay", "the label is the strip's own name, written by the markup");
    assert.equal(strip.detail, "Active", `a poll 20s old that reported ok is Active, saw "${strip.detail}"`);
    assert.match(strip.className, /\blive\b/, `the strip must wear the live tone it shares with the trader lamps, saw "${strip.className}"`);
    assert.match(strip.text, /^cTrader Relay · Active$/, `the strip reads as its name and one word, saw "${strip.text}"`);

    // The card behind the word: what the relay is for, both clocks, and the reason the word is Active.
    assert.equal(strip.describedBy, "liveTraderStatusCtraderRelayTip", "the card must be the strip's accessible description");
    assert.match(strip.tip, /^Copies Live L2L Directional \(FTMO 1\) to cTrader demo/, `the card must say what the relay copies, saw "${strip.tip}"`);
    assert.match(strip.tip, /Last poll \d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} UTC/, `the card must date the last poll, saw "${strip.tip}"`);
    assert.match(strip.tip, /Published \d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} UTC/, `the card must date the last publication, saw "${strip.tip}"`);
    assert.match(strip.tip, /reported ok/, `the card must carry the poll's own result, saw "${strip.tip}"`);
    assert.match(strip.tip, /nothing to copy rather than a stopped one/, `an idle relay must not read as a fault, saw "${strip.tip}"`);
    assert.equal(strip.tipShown, false, "the card stays shut until it is asked for");

    // A link to a read is not a control on the order path.
    assert.equal(
      await page.locator("#liveTraderStatusCtraderRelay button, #liveTraderStatusCtraderRelay input, #liveTraderStatusCtraderRelay form, #liveTraderStatusCtraderRelay [contenteditable]").count(),
      0,
      "the strip carries nothing that could place, change or close an order"
    );
    assert.doesNotMatch(strip.href, /^https?:/i, "the strip never leaves the dashboard");
    assert.deepEqual(errors, [], "the strip must paint without a page error");
    await context.close();
  } finally {
    await harness.close();
  }
});

test("the fourth strip is one rack with the three trader strips", async () => {
  const harness = await createHarness();
  try {
    harness.setFile(DOCUMENT_PATH, relayDocument());
    const { page, context } = await harness.open();
    // The trader lamps paint after the lane document, so the rack is measured once they have settled.
    await page.waitForFunction(() => document.getElementById("liveTraderStatusFtmo3").textContent.trim().length > 0);
    const rack = await page.evaluate(() => ["liveTraderStatusFtmo2", "liveTraderStatusFtmo3", "liveTraderStatusCtraderRelay"]
      .map(id => {
        const node = document.getElementById(id);
        const box = node.getBoundingClientRect();
        return {
          id,
          width: Math.round(box.width * 10) / 10,
          height: Math.round(box.height * 10) / 10,
          right: Math.round(box.right * 10) / 10,
          top: Math.round(box.top * 10) / 10,
          bottom: Math.round(box.bottom * 10) / 10
        };
      }));
    const [laneTwo, laneThree, relay] = rack;
    assert.equal(new Set(rack.map(item => item.width)).size, 1, `the relay strip shares the rack's width, saw ${JSON.stringify(rack)}`);
    assert.ok(rack.every(item => item.height === 30), `every strip is the compact 30px row, saw ${JSON.stringify(rack)}`);
    assert.equal(relay.right, laneTwo.right, "the relay strip shares the rack's right edge");
    assert.ok(Math.abs(relay.top - laneThree.bottom - 5) < 1.5, `the relay strip sits under the third at the rack's 5px gap, saw ${JSON.stringify(rack)}`);
    assert.ok(relay.bottom < 500, `the rack stays at the top right on a wide window, saw ${relay.bottom}`);
    await context.close();
  } finally {
    await harness.close();
  }
});

test("under the wide window the rack keeps the footprint it had with three strips, so it never covers the refresh control", async () => {
  const harness = await createHarness();
  try {
    harness.setFile(DOCUMENT_PATH, relayDocument());
    // 1024 wide is the width where the workflow's refresh button sits in the rack's corner; the rack is anchored
    // to the bottom there and grows upward, so the fourth strip is the one that would have reached it.
    const { page, context } = await harness.open({ width: 1024, height: 768 });
    await page.waitForFunction(() => document.getElementById("liveTraderStatusFtmo3").textContent.trim().length > 0);

    const measured = await page.evaluate(() => {
      const strips = ["liveTraderStatus", "liveTraderStatusFtmo3", "liveTraderStatusFtmo2", "liveTraderStatusCtraderRelay"].map(id => {
        const box = document.getElementById(id).getBoundingClientRect();
        return { id, top: box.top, bottom: box.bottom, height: box.height, left: box.left, right: box.right };
      });
      const rack = document.querySelector(".trader-status-strips").getBoundingClientRect();
      const button = document.getElementById("runWorkflowButton").getBoundingClientRect();
      return {
        strips,
        rack: { left: rack.left, top: rack.top, right: rack.right, bottom: rack.bottom, height: rack.height },
        button: { left: button.left, top: button.top, right: button.right, bottom: button.bottom, width: button.width, height: button.height }
      };
    });
    const { rack, button } = measured;
    // A trader lane's strip is in the markup from the first byte and only takes its row once the lane has a state,
    // so the rows the rack is actually holding are the ones with a box.
    const rows = measured.strips.filter(strip => strip.height > 0).length;
    const coveredWidth = Math.min(rack.right, button.right) - Math.max(rack.left, button.left);
    const coveredHeight = Math.min(rack.bottom, button.bottom) - Math.max(rack.top, button.top);
    const covered = coveredWidth > 0 && coveredHeight > 0;

    assert.ok(rows >= 2, `the rack must be holding rows to measure, saw ${JSON.stringify(measured.strips)}`);
    assert.ok(button.width > 0 && button.height > 0, `the refresh control this guards must be on the page, saw ${JSON.stringify(button)}`);
    assert.ok(
      measured.strips.filter(strip => strip.height > 0).every(strip => Math.abs(strip.height - 22) < 0.5),
      `below the wide window the rows tighten to 22px, saw ${JSON.stringify(measured.strips)}`
    );
    assert.ok(
      Math.abs(rack.height - (22 * rows + 4 * (rows - 1))) <= 1,
      `${rows} rows keep the 22px row and 4px gap, saw ${rack.height}`
    );
    assert.ok(
      rack.height <= 101,
      `four rows may not grow past the 100px the three-strip rack could take, saw ${rack.height}`
    );
    assert.equal(
      covered,
      false,
      `the rack may not cover the refresh control, rack ${JSON.stringify(rack)} button ${JSON.stringify(button)}`
    );
    await context.close();
  } finally {
    await harness.close();
  }
});

test("the five words hold: idle is Active, silence is Stale, a stop is Paused, a failure is Error, no record is Unavailable", async () => {
  const harness = await createHarness();
  try {
    const cases = [
      ["a healthy relay with nothing to copy", relayDocument(), "Active", "live", [/nothing to copy/]],
      ["a copy nobody has republished for over an hour", relayDocument({ publishedAgeSeconds: 4000 }), "Stale", "stale",
        [/No new copy of the document for 1h/, /past its 30m window/, /says nothing about the relay now/]],
      ["a poll that stopped half an hour ago in a fresh copy", relayDocument({ pollAgeSeconds: 1800 }), "Stale", "stale",
        [/No poll for 30m/, /past the 25m/]],
      ["the copier's kill switch", relayDocument({ status: "killed", beatState: "killed" }), "Paused", "waiting",
        [/kill switch is present/, /sent nothing/]],
      ["a copier in dry run", relayDocument({ mode: "dry run", dryRun: true }), "Paused", "waiting",
        [/dry run/, /sends nothing to the destination/]],
      ["a poll that failed", relayDocument({ status: "failed", beatState: "error", notes: ["the positions probe timed out"] }), "Error", "error",
        [/could not copy/, /the positions probe timed out/]],
      ["a source account nobody could read", relayDocument({ status: "source_unreadable", beatState: "error", sourceOk: false }), "Error", "error",
        [/the source account could not be read/]],
      ["a document that is not published", null, "Unavailable", "unknown",
        [/could not be read/, /nothing here can say whether the relay is copying/]],
      ["a document with no poll record", relayDocument({ withHealth: false }), "Unavailable", "unknown",
        [/poll record is not published/]]
    ];

    for (const [title, document_, word, tone, phrases] of cases) {
      harness.setFile(DOCUMENT_PATH, document_);
      const { page, context, errors } = await harness.open();
      const strip = await relayStrip(page);

      assert.equal(strip.label, "cTrader Relay", `${title}: the label stays the strip's own name, saw "${strip.label}"`);
      assert.equal(strip.detail, word, `${title}: the state word is one of the five, saw "${strip.detail}"`);
      assert.equal(strip.className, "live-trader-status " + tone, `${title}: the tone must match the word, saw "${strip.className}"`);
      assert.match(strip.text, new RegExp("^cTrader Relay · " + word + "$"), `${title}: the strip reads as its name and one word, saw "${strip.text}"`);
      for (const phrase of phrases) {
        assert.match(strip.tip, phrase, `${title}: the card must carry the reason, saw "${strip.tip}"`);
      }
      if (word !== "Active") {
        assert.doesNotMatch(strip.detail, /active/i, `${title}: nothing may read as active here`);
      }
      assert.equal(strip.tipShown, false, `${title}: the card stays shut until it is asked for`);
      assert.deepEqual(errors, [], `${title}: the strip must paint without a page error`);
      await context.close();
    }
  } finally {
    await harness.close();
  }
});

test("the card behind the word opens for a mouse and for a keyboard, and stays inside the window", async () => {
  const harness = await createHarness();
  try {
    harness.setFile(DOCUMENT_PATH, relayDocument());
    const { page, context } = await harness.open();

    // A mouse asks by resting on the strip. The suite runs several browsers at once, so a hover that lands while
    // the machine is busy gets a second and a third attempt before it is called a failure - what is being proved
    // is that resting on the strip opens the card, not that a starved browser paints it inside a fixed moment.
    await page.mouse.move(4, 4);
    assert.equal((await relayStrip(page)).tipShown, false, "the card is shut before the mouse arrives");
    let hovered = null;
    for (let attempt = 0; attempt < 3 && !hovered; attempt += 1) {
      await page.mouse.move(4, 4);
      await page.locator("#liveTraderStatusCtraderRelay").hover();
      try {
        await page.waitForFunction(() => {
          const tip = document.getElementById("liveTraderStatusCtraderRelayTip");
          return getComputedStyle(tip).visibility === "visible" && Number(getComputedStyle(tip).opacity) > 0.9;
        }, null, { timeout: 9000 });
        hovered = await relayStrip(page);
      } catch {
        hovered = null;
      }
    }
    assert.ok(hovered, "hovering the strip must open the card");
    assert.equal(hovered.tipShown, true, "hovering the strip must open the card");
    assert.ok(hovered.tipBox.top >= hovered.box.bottom, `on a wide window the card opens under its strip, saw ${JSON.stringify(hovered.tipBox)}`);
    assert.ok(hovered.tipBox.bottom <= 1000, `the card may not fall past the window, saw ${JSON.stringify(hovered.tipBox)}`);
    assert.ok(hovered.tipBox.left >= 0 && hovered.tipBox.right <= 1440, `the card may not run off the window, saw ${JSON.stringify(hovered.tipBox)}`);
    assert.ok(hovered.tipBox.bottom - hovered.tipBox.top > 30, "the card is several lines of the facts, not one clipped line");
    assert.equal(
      await page.evaluate(() => getComputedStyle(document.getElementById("liveTraderStatusCtraderRelayTip")).pointerEvents),
      "none",
      "the card may not take the pointer, or it would swallow the click that opens the copier"
    );

    // A keyboard asks by arriving on the strip, and the card answers the same way.
    await page.mouse.move(4, 4);
    await page.waitForFunction(() => getComputedStyle(document.getElementById("liveTraderStatusCtraderRelayTip")).visibility === "hidden");
    let reached = false;
    for (let presses = 0; presses < 160 && !reached; presses += 1) {
      await page.keyboard.press("Tab");
      reached = await page.evaluate(() => document.activeElement && document.activeElement.id === "liveTraderStatusCtraderRelay");
    }
    assert.ok(reached, "the relay strip must be reachable with the Tab key");
    await page.waitForFunction(() => {
      const tip = document.getElementById("liveTraderStatusCtraderRelayTip");
      return getComputedStyle(tip).visibility === "visible" && Number(getComputedStyle(tip).opacity) > 0.9;
    });
    const focused = await relayStrip(page);
    assert.equal(focused.tipShown, true, "focusing the strip must open the same card, because a native title never opens for a keyboard");
    assert.equal(
      await page.evaluate(() => getComputedStyle(document.getElementById("liveTraderStatusCtraderRelay")).outlineStyle),
      "solid",
      "the focused strip must wear a visible ring"
    );
    await context.close();
  } finally {
    await harness.close();
  }
});

test("pressing the strip opens the copier's own view and changes nothing else", async () => {
  const harness = await createHarness();
  try {
    harness.setFile(DOCUMENT_PATH, relayDocument());
    const { page, context, errors } = await harness.open();

    await page.locator("#liveTraderStatusCtraderRelay").click();
    await page.waitForFunction(() => location.hash === "#live-ctrader-copier"
      && document.getElementById("liveCtraderCopierView").classList.contains("active-view"));

    assert.equal(await page.evaluate(() => location.pathname), "/", "the strip opens a view in this page, it does not leave the dashboard");
    assert.equal(
      await page.evaluate(() => document.getElementById("liveCtraderCopierView").classList.contains("active-view")),
      true,
      "the press must land on the copier's own view"
    );
    // A route to a read carries no order: the press may not run the widget again or alter what the strip said.
    const after = await relayStrip(page);
    assert.equal(after.detail, "Active", "the press must not change the strip's own word");
    assert.match(after.text, /^cTrader Relay · Active$/, `the strip reads the same after the press, saw "${after.text}"`);
    assert.equal(await page.evaluate(() => document.querySelectorAll(".trader-status-strips .live-trader-status").length), 4,
      "the rack still holds four strips after the press");
    assert.deepEqual(errors, [], "the press must not raise a page error");
    await context.close();
  } finally {
    await harness.close();
  }
});

test("on a phone the rack is at the bottom and the card opens upward, inside the screen", async () => {
  const harness = await createHarness();
  try {
    harness.setFile(DOCUMENT_PATH, relayDocument());
    const { page, context } = await harness.open({ width: 390, height: 844, isMobile: true });
    await page.waitForFunction(() => document.getElementById("liveTraderStatusFtmo3").textContent.trim().length > 0);

    const rack = await page.evaluate(() => ["liveTraderStatusFtmo2", "liveTraderStatusFtmo3", "liveTraderStatusCtraderRelay"]
      .map(id => {
        const box = document.getElementById(id).getBoundingClientRect();
        return {
          id,
          width: Math.round(box.width * 10) / 10,
          height: Math.round(box.height * 10) / 10,
          left: Math.round(box.left * 10) / 10,
          right: Math.round(box.right * 10) / 10,
          top: Math.round(box.top * 10) / 10,
          bottom: Math.round(box.bottom * 10) / 10
        };
      }));
    const [laneTwo, laneThree, relay] = rack;
    assert.equal(new Set(rack.map(item => item.width)).size, 1, `the relay strip is the same width as its neighbours, saw ${JSON.stringify(rack)}`);
    assert.ok(rack.every(item => item.height === 26), `the phone rack keeps its 26px rows, saw ${JSON.stringify(rack)}`);
    assert.ok(relay.right <= 390 && relay.left >= 0, `the rack stays on the screen, saw ${JSON.stringify(relay)}`);
    assert.ok(relay.bottom <= 844 && relay.bottom > 844 / 2, `on a phone the rack moves to the bottom, saw ${relay.bottom}`);
    assert.ok(Math.abs(relay.top - laneThree.bottom - 4) < 1.5, `the phone rack keeps its 4px gap, saw ${JSON.stringify(rack)}`);
    assert.equal(laneTwo.right, relay.right, "the rack keeps one right edge on a phone");
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= 391),
      "the fourth strip may not add a sideways scroll to a phone"
    );

    // The card is opened here without a pointer, because a phone has none to hover with; what is measured is
    // where the card lands, which is the rule the strip depends on at this width.
    await page.addStyleTag({ content: ".live-trader-tip{opacity:1 !important;visibility:visible !important;}" });
    const open = await relayStrip(page);
    assert.ok(open.tipBox.bottom <= relay.top + 0.5, `on a phone the card opens above its strip, saw ${JSON.stringify(open.tipBox)}`);
    assert.ok(open.tipBox.top >= 0, `the card may not fall off the top of a phone, saw ${JSON.stringify(open.tipBox)}`);
    assert.ok(open.tipBox.left >= 0 && open.tipBox.right <= 390, `the card may not run off a phone, saw ${JSON.stringify(open.tipBox)}`);
    await context.close();
  } finally {
    await harness.close();
  }
});
