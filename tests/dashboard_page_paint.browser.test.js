// The Overview page is painted navy, and the guard exists because it was not.
//
// On 2026-11-17 the compact header change painted the canvas itself green: html #04120d, a green radial glow in
// the top left corner and a green-to-black wash down the page. Everything above the canvas - the cards, the panels,
// the side rail, the top bar - is navy, so the whole page read green and the panels had nothing to stand against.
// On 2026-12-27 that paint was replaced with the charcoal-blue the rest of the dashboard already uses, scoped with
// :has(#overviewView) so the pages that share this stylesheet keep their own paint. What is asserted here is that
// the page still paints navy and not green, that the two glows inside the header band are blue as well, that the
// panels still hold their own darker fill so the separation survives, and that the Overview's own canvas paint stays
// scoped, green-free and later in the sheet than the shared green rule it answers - the shared rule itself stays,
// because the other pages that load this sheet still paint with it.
//
// Measured over the repository root before the change: the page canvas painted rgb(16, 44, 37) at 1440px and
// rgb(19, 48, 40) at 390px, green leading blue by 7 and 8. After it: rgb(22, 35, 49) and rgb(25, 38, 53), blue
// leading green by 14 and 15, with the card fill left at rgba(12, 18, 27, 0.98) to rgba(8, 12, 18, 0.98). The
// assertions below sit clear of both states so they fail the green page and pass the navy one.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const zlib = require("node:zlib");
const { chromium } = require("playwright");

const root = path.resolve(__dirname, "..");
const PAGE = "index.html";
// The card and panel fill the page has to stay distinct from.
const CARD_FILL = "rgba(12, 18, 27, 0.98)";
// The green canvas the page is not allowed to drift back to, as it was written in the shared stylesheet.
const GREEN_CANVAS = ["#04120d", "#03100b", "#04130e", "#050b08", "rgba(40, 196, 154"];

// Serves the repository root: this is a published page that loads its own stylesheet and scripts by relative path.
function serve() {
  const types = { ".css": "text/css", ".js": "text/javascript", ".json": "application/json" };
  const server = http.createServer((request, response) => {
    const requested = decodeURIComponent((request.url || "/").split("?")[0]).replace(/^\/+/, "") || PAGE;
    const file = path.resolve(root, requested);
    fs.readFile(file.startsWith(root) ? file : path.join(root, PAGE), (error, content) => {
      response.writeHead(error ? 404 : 200, { "content-type": types[path.extname(file)] || "text/html; charset=utf-8" });
      response.end(error ? "Not found" : content);
    });
  });
  return new Promise(resolve => server.listen(0, "127.0.0.1", () => resolve(server)));
}

// Every colour written inside a computed paint string, as [red, green, blue] triples.
function colours(paint) {
  return [...String(paint || "").matchAll(/rgba?\(([^)]+)\)/g)]
    .map(match => match[1].split(",").slice(0, 3).map(part => Number(part.trim())));
}

// A colour reads green when its green channel leads both others; the gold accent and the blue glow both fail that.
const greenLed = ([r, g, b]) => g > b + 8 && g > r + 8;
// The strongest blue an image carries, which is what the page's own blue glow contributes.
const bluest = triples => triples.reduce((best, [r, g, b]) => Math.max(best, b - g), -255);

// A 1x1 PNG is one row of one pixel: a filter byte followed by the channels, so the payload inflates to the pixel.
function pixelOf(png) {
  const channels = png.readUInt8(25) === 6 ? 4 : 3;
  let offset = 8;
  const chunks = [];
  while (offset < png.length) {
    const length = png.readUInt32BE(offset);
    if (png.toString("ascii", offset + 4, offset + 8) === "IDAT") chunks.push(png.subarray(offset + 8, offset + 8 + length));
    offset += 12 + length;
  }
  const raw = zlib.inflateSync(Buffer.concat(chunks));
  return [raw[1], raw[2], raw[3], channels];
}

// Runs inside the page, so it stands alone: nothing from this file is in scope there. It reads the paint the
// browser has computed and, separately, one point of the canvas with no card over it, so the caller can read the
// pixel the reader actually sees behind the panels.
function paintReadout() {
  const selectorPaint = selector => {
    const element = document.querySelector(selector);
    return element ? { colour: getComputedStyle(element).backgroundColor, image: getComputedStyle(element).backgroundImage } : null;
  };
  const canvasOnly = ".shell, .shell > section, #overviewView, .view, main, .dashboard-frame";
  const bare = element => {
    if (!element || !element.matches(canvasOnly)) return false;
    const style = getComputedStyle(element);
    return style.backgroundImage === "none" && (style.backgroundColor === "rgba(0, 0, 0, 0)" || style.backgroundColor === "transparent");
  };
  let point = null;
  for (let y = 60; y < Math.min(window.innerHeight - 4, 900) && !point; y += 3) {
    for (let x = 240; x < window.innerWidth - 8; x += 3) {
      if (bare(document.elementFromPoint(x, y))) { point = [x, y]; break; }
    }
  }
  const hero = document.querySelector(".hero-primary");
  return {
    canvas: getComputedStyle(document.documentElement).backgroundColor,
    body: getComputedStyle(document.body).backgroundImage,
    globe: selectorPaint(".globe-column"),
    sheen: hero ? getComputedStyle(hero, "::after").backgroundImage : null,
    card: selectorPaint(".overview-stats > *") || selectorPaint(".detail-panel"),
    point,
    marked: Boolean(document.querySelector("#overviewView"))
  };
}

async function openOverview(browser, origin, width) {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 } });
  const page = await context.newPage();
  const failures = [];
  page.on("pageerror", error => failures.push(String(error)));
  await page.goto(`${origin}/${PAGE}`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForTimeout(2500);
  const readout = await page.evaluate(paintReadout);
  const pixel = readout.point
    ? pixelOf(await page.screenshot({ clip: { x: readout.point[0], y: readout.point[1], width: 1, height: 1 } }))
    : null;
  await context.close();
  return { readout, pixel, failures };
}

test("the Overview page is painted navy, not green, at every width", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const width of [1440, 390]) {
      const { readout, pixel, failures } = await openOverview(browser, origin, width);
      assert.equal(readout.marked, true, "the page this guard reads must be the Overview page");
      const canvas = colours(readout.canvas)[0];
      assert.ok(canvas, `the canvas must resolve a colour at ${width}px`);
      assert.ok(canvas[2] > canvas[1], `the canvas must read blue rather than green at ${width}px: it paints ${readout.canvas}`);
      assert.ok(canvas[1] - canvas[0] <= 5, `the canvas must not carry the green cast the compact header gave it at ${width}px: it paints ${readout.canvas}`);
      assert.ok(Math.max(...canvas) <= 24, `the canvas must stay a dark navy at ${width}px: it paints ${readout.canvas}`);
      const body = colours(readout.body);
      assert.ok(body.length >= 3, `the page must be painted by a gradient at ${width}px`);
      assert.deepEqual(body.filter(greenLed), [], `no layer of the page paint may be green at ${width}px: ${readout.body}`);
      assert.ok(bluest(body) >= 30, `the page paint must carry the palette's blue glow at ${width}px: ${readout.body}`);
      assert.ok(pixel, `a bare point of the page canvas must be found at ${width}px`);
      assert.ok(pixel[2] > pixel[1], `the pixel the reader sees behind the panels must read blue at ${width}px: it paints rgb(${pixel.slice(0, 3).join(", ")})`);
      assert.deepEqual(failures, [], `the page must load without a script error at ${width}px`);
    }
  } finally {
    await browser.close();
    server.close();
  }
});

test("the glows inside the header band are blue as well, not green", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const width of [1440, 390]) {
      const { readout } = await openOverview(browser, origin, width);
      const glows = [["the halo behind the globe", readout.globe && readout.globe.image], ["the sheen across the hero panel", readout.sheen]];
      for (const [name, paint] of glows) {
        const triples = colours(paint);
        assert.ok(triples.length > 0, `${name} must still be painted at ${width}px`);
        assert.deepEqual(triples.filter(greenLed), [], `${name} must not be green at ${width}px: ${paint}`);
        assert.ok(bluest(triples) >= 30, `${name} must carry the palette's blue at ${width}px: ${paint}`);
      }
    }
  } finally {
    await browser.close();
    server.close();
  }
});

test("the panels keep their own fill, so the page stays a step away from what sits on it", async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    const { readout, pixel } = await openOverview(browser, origin, 1440);
    assert.ok(readout.card && readout.card.image.includes(CARD_FILL), `the panels and cards must keep their own fill rather than the page paint: ${readout.card && readout.card.image}`);
    assert.ok(pixel, "a bare point of the page canvas must be found");
    // The page has to be measurably distinct from the fill of the cards that sit on it, or the cards stop reading
    // as raised surfaces. The floor is a rounding step and more; the two states measured 22 and 10 apart.
    const fill = colours(readout.card.image)[0];
    const delta = Math.max(...pixel.slice(0, 3).map((value, index) => Math.abs(value - fill[index])));
    assert.ok(delta >= 8, `the page must stay distinct from the card fill: the canvas paints rgb(${pixel.slice(0, 3).join(", ")}) against a card fill of rgb(${fill.join(", ")})`);
  } finally {
    await browser.close();
    server.close();
  }
});

test("the Overview's navy canvas stays scoped to the Overview and still wins over the shared canvas rule", () => {
  const sheet = fs.readFileSync(path.join(root, "styles.css"), "utf8");
  // Comments carry the old green values in prose, so they are dropped before the declarations are read.
  const rules = [...sheet.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .map(match => ({ at: match.index, prelude: match[1].trim(), body: match[2] }));
  const green = token => GREEN_CANVAS.some(value => token.includes(value));
  // The pages that share this stylesheet still carry their own canvas paint, so the shared html and body rules are
  // left alone and the Overview's paint is scoped to the marker only that page carries.
  const sharedCanvas = rules.filter(rule => ["html", "body"].includes(rule.prelude));
  assert.ok(sharedCanvas.some(rule => green(rule.body)), "the shared canvas rule this override answers to must still be in the sheet");
  for (const tag of ["html", "body"]) {
    const scoped = rules.find(rule => rule.prelude === `${tag}:has(#overviewView)`);
    assert.ok(scoped, `the Overview must paint its own ${tag}, scoped to :has(#overviewView)`);
    const leaked = GREEN_CANVAS.filter(token => scoped.body.includes(token));
    assert.deepEqual(leaked, [], `the Overview's own ${tag} must not carry the green canvas: ${leaked.join(", ")}`);
    // Later in the sheet than every shared canvas rule, so it wins on the Overview page whatever the selectors weigh.
    const lastShared = Math.max(...sharedCanvas.map(rule => rule.at));
    assert.ok(scoped.at > lastShared, `the Overview's ${tag} paint must come after the shared canvas rule it replaces`);
  }
  // And nothing that paints a canvas is left unscoped: the pages that are not the Overview keep what they had.
  const unscopedNavy = rules.filter(rule => ["html", "body"].includes(rule.prelude) && rule.body.includes("#05080d"));
  assert.deepEqual(unscopedNavy.map(rule => rule.prelude), [], "the Overview's navy canvas must not be applied to every page that shares this sheet");
});
