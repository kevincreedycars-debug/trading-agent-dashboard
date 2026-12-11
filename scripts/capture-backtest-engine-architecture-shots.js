#!/usr/bin/env node
/**
 * Capture the live Backtest Engine control room for the architecture document.
 *
 *   node scripts/capture-backtest-engine-architecture-shots.js
 *   node scripts/capture-backtest-engine-architecture-shots.js --out <dir> --width 1728
 *   node scripts/capture-backtest-engine-architecture-shots.js --live-url <url>
 *
 * Every screenshot below is taken from a page the reader can open, at a named element,
 * so a caption in the architecture document can name the element it came from and the
 * reader can check it. Nothing is drawn by hand here: if the page changes, the
 * screenshots change with it.
 *
 * Two surfaces are captured, because they are two different things:
 *   - the live published page, fetched over HTTPS from the host that serves it
 *     (default: GitHub Pages). Its run controls are disabled by design - there is no
 *     `/api/engine` behind them. `--live-url` may name another host; the manifest then
 *     records the URL that was actually read rather than the one intended.
 *   - the local control room (`scripts/serve_engine_control_room.js`), where the same
 *     controls are live because a real Node controller is behind them. Runs are
 *     pointed at a temporary directory so nothing is written into the checkout.
 *
 * A JSON sidecar (`shots.json`) records, for each image: the file, the URL, the
 * selector, the viewport and the page state read at the moment of the capture.
 * `states.json` records the page's own words (selection note, run status, published
 * rows, every flow card) so the document can quote them exactly instead of
 * paraphrasing a screenshot.
 */
"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const REPO_ROOT = path.resolve(__dirname, "..");
const DEFAULT_OUT = path.join(REPO_ROOT, "docs", "backtester-architecture", "evidence");
const PAGE = "backtest-engine-v2.html";
const LIVE_URL = `https://kevincreedycars-debug.github.io/trading-agent-dashboard/${PAGE}`;

function argValue(flag) {
  const index = process.argv.indexOf(flag);
  return index === -1 ? null : process.argv[index + 1] || null;
}

/** Playwright is installed at the repository root in the normal case. */
function loadChromium() {
  const tried = [];
  try {
    return require("playwright").chromium;
  } catch (error) {
    tried.push("playwright (module resolution)");
  }
  let dir = REPO_ROOT;
  for (let step = 0; step < 6; step += 1) {
    const candidate = path.join(dir, "node_modules", "playwright");
    tried.push(candidate);
    try {
      return require(candidate).chromium;
    } catch (error) {
      /* keep looking */
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error(`playwright could not be loaded. Tried: ${tried.join(", ")}. Run "npm install" at the repository root.`);
}

function closeServer(server) {
  return new Promise((resolve) => {
    if (!server || !server.listening) { resolve(); return; }
    server.close(() => resolve());
  });
}


/** Wait until the flow has actually drawn: three bands, then a beat for the wires. */
async function waitForFlow(page) {
  await page.waitForFunction(() => {
    const bands = document.getElementById("crBands");
    if (!bands) return false;
    const painted = Array.from(bands.querySelectorAll("section.cr-band"))
      .filter((band) => band.getBoundingClientRect().height > 10);
    return painted.length >= 3 && bands.querySelectorAll("button.cr-node").length >= 8;
  }, null, { timeout: 30000 });
  await page.waitForTimeout(1200);
}

/** Read the page's own words, so the document quotes rather than describes. */
async function readState(page) {
  return page.evaluate(() => {
    const text = (id) => {
      const node = document.getElementById(id);
      return node ? node.innerText.replace(/\s+\n/g, "\n").trim() : null;
    };
    const options = (id) => Array.from(document.querySelectorAll(`#${id} option`)).map((option) => option.value);
    return {
      selection_note: text("crSelectNote"),
      asset_options: options("crAsset"),
      backtest_options: options("crBacktest"),
      run_status: text("crRunStatus"),
      run_asset_options: options("crRunAsset"),
      run_dataset_options: options("crRunDataset"),
      run_test_boxes: Array.from(document.querySelectorAll("#crRunTests input")).map((input) => ({
        value: input.value,
        checked: input.checked,
        disabled: input.disabled
      })),
      run_controls: Array.from(document.querySelectorAll("#crRunPanel button, #crRunPanel select"))
        .map((node) => ({ id: node.id || node.name || node.type, disabled: node.disabled })),
      published_status: text("crPublishedStatus"),
      published_rows: Array.from(document.querySelectorAll("#crPublishedList .cr-published-row"))
        .map((row) => ({ run_id: row.dataset.runId || null, text: row.innerText.replace(/\s+\n/g, "\n").trim() })),
      cards: Array.from(document.querySelectorAll("#crBands button.cr-node"))
        .map((node) => node.innerText.replace(/\s+\n/g, "\n").trim()),
      inspector_title: text("crInspectorTitle"),
      inspector_role: text("crInspectorRole"),
      inspector_body: text("crInspectorBody"),
      progress: text("crProgress"),
      journey_state: document.getElementById("journeyPanel")
        ? document.getElementById("journeyPanel").dataset.journeyState || null
        : null,
      journey_status: text("journeyStatus"),
      journey_command: text("journeyCommand"),
      journey_asset_options: options("journeyAsset"),
      journey_dataset_options: options("journeyDataset"),
      journey_test_options: options("journeyTests"),
      journey_arming_options: options("journeyArming")
    };
  });
}

/** Screenshot one element, growing the viewport if the element is taller than it. */
async function shoot(page, { file, selector, size, note, url, maxHeight, index }) {
  const handle = page.locator(selector).nth(index || 0);
  await handle.scrollIntoViewIfNeeded();
  let box = await handle.boundingBox();
  if (!box) throw new Error(`selector did not resolve to a visible box: ${selector}`);
  const viewport = page.viewportSize();
  // Grow the viewport to hold the region we intend to keep, then pin the element to the
  // top of that viewport. Without the pin, a panel taller than the viewport is aligned to
  // its bottom, the clip starts mid-panel, and the caption no longer matches the frame.
  const budget = maxHeight ? maxHeight + 48 : Math.ceil(box.height + 48);
  if (budget > viewport.height) {
    await page.setViewportSize({ width: viewport.width, height: Math.min(4000, Math.ceil(budget) + 60) });
    await page.waitForTimeout(250);
  }
  await handle.evaluate((el) => el.scrollIntoView({ block: "start" }));
  await page.waitForTimeout(250);
  box = await handle.boundingBox();
  const grown = page.viewportSize();
  const element = size === "element";
  const x = element ? Math.max(0, Math.round(box.x) - 16) : 0;
  const y = Math.max(0, Math.round(box.y) - 24);
  const height = Math.min(Math.round(box.height) + 48, maxHeight ? maxHeight + 48 : Infinity, grown.height - y);
  const clip = {
    x,
    y,
    width: element ? Math.min(grown.width - x, Math.round(box.width) + 32) : grown.width,
    height
  };
  if (maxHeight && box.height + 48 > maxHeight + 48) clip.cropped = true;
  await page.screenshot({ path: file, clip: { x: clip.x, y: clip.y, width: clip.width, height: clip.height }, animations: "disabled" });
  const stat = fs.statSync(file);
  return {
    file: path.relative(REPO_ROOT, file).split(path.sep).join("/"),
    selector,
    note,
    url,
    clip,
    crop_note: clip.cropped ? `cropped to the first ${maxHeight}px of a ${Math.round(box.height)}px panel; the panel continues below` : null,
    bytes: stat.size
  };
}

/** Click a flow card by its leading label, so the inspector shows that card's own facts. */

async function main() {
  const outDir = path.resolve(argValue("--out") || DEFAULT_OUT);
  const width = Number.parseInt(argValue("--width") || "1728", 10);
  fs.mkdirSync(outDir, { recursive: true });

  const chromium = loadChromium();
  const browser = await chromium.launch({ headless: true });
  const shots = [];
  const states = {};
  let liveServer = null;
  const tempRunDir = fs.mkdtempSync(path.join(os.tmpdir(), "engine-shot-"));
  try {
    // ---- the live published page, fetched over HTTPS from its own host -----
    const liveUrl = argValue("--live-url") || LIVE_URL;
    const livePage = await browser.newPage({ viewport: { width, height: 1100 }, deviceScaleFactor: 2 });
    const responses = [];
    const pageErrors = [];
    livePage.on("response", (response) => {
      const url = response.url();
      if (/\/backtest-engine-v2\.html|\/engine-runs\/[a-z-]+\.json/.test(url)) {
        responses.push({ url, status: response.status() });
      }
    });
    livePage.on("pageerror", (error) => pageErrors.push(String((error && error.message) || error)));
    await livePage.goto(liveUrl, { waitUntil: "load", timeout: 90000 });
    await waitForFlow(livePage);
    await livePage
      .waitForFunction(() => {
        const list = document.getElementById("crPublishedList");
        return !!list && list.querySelectorAll(".cr-published-row").length > 0;
      }, null, { timeout: 45000 })
      .catch(() => {});
    await livePage.waitForTimeout(1500);
    states.live = Object.assign(await readState(livePage), { page_errors: pageErrors, responses });
    process.stderr.write(`  live ${liveUrl} :: ${responses.length} watched responses :: ${pageErrors.length} page errors\n`);

    const shot = async (options) => {
      const result = await shoot(livePage, { size: "element", ...options, url: liveUrl });
      shots.push(result);
      process.stderr.write(`  ${path.basename(result.file)} ${result.clip.width}x${result.clip.height}\n`);
    };

    await shot({
      file: path.join(outDir, "01-live-selection.png"),
      selector: ".cr-head",
      note: "The live page's selection controls and the sentence it prints for the selected asset: one research backtest registered."
    });
    await shot({
      file: path.join(outDir, "02-live-flow.png"),
      selector: "#crStage",
      size: "element",
      note: "The three bands of the flow (configurable inputs, fixed core, test & compare) as the live page draws them from its manifest."
    });
    await shot({
      file: path.join(outDir, "03-live-published-runs.png"),
      selector: "#crPublished",
      maxHeight: 1080,
      note: "The Published runs register on the live page: one row per index entry, read from engine-runs/index.json over HTTPS."
    });
    await shot({
      file: path.join(outDir, "04-live-journey.png"),
      selector: "#journeyPanel",
      maxHeight: 780,
      note: "The handoff block on the live page: a registry-derived declaration, the exact dispatch command, and the local deep link."
    });
    await shot({
      file: path.join(outDir, "05-live-run-panel.png"),
      selector: "#crRunPanel",
      maxHeight: 620,
      note: "The run panel on the live page: every control disabled, because GitHub Pages serves files and runs no Node."
    });

    // Clicking a card does not open a drawer: it fills the detail panel beside
    // the flow, so that panel is what the reader is shown here.
    const inputsCard = await clickCard(livePage, "Required inputs");
    states.card_inputs = { card: inputsCard, detail: (await readState(livePage)).progress };
    await shot({
      file: path.join(outDir, "06-live-inputs-detail.png"),
      selector: "#crProgress",
      size: "element",
      maxHeight: 740,
      note: `The detail panel the live page opens for the "${inputsCard}" card: the requirements it reads and who answers for each.`
    });
    await livePage.close();

    // ---- the local control room, where the same controls are live ----------
    const controlRoom = require("./serve_engine_control_room.js");
    const started = await controlRoom.start({ port: 0, runDir: tempRunDir });
    liveServer = started.server;
    const controlPage = await browser.newPage({ viewport: { width, height: 1100 }, deviceScaleFactor: 2 });
    await controlPage.goto(`${started.url}/${PAGE}`, { waitUntil: "load" });
    await waitForFlow(controlPage);
    states.live_preview = await readState(controlPage);
    const liveShot = await shoot(controlPage, {
      file: path.join(outDir, "07-run-panel-local.png"),
      selector: "#crRunPanel",
      size: "element",
      maxHeight: 620,
      url: `${started.url}/${PAGE}`,
      note: "The same run panel served by scripts/serve_engine_control_room.js on 127.0.0.1: controls enabled, a real registry behind them."
    });
    shots.push(liveShot);
    process.stderr.write(`  ${path.basename(liveShot.file)} ${liveShot.clip.width}x${liveShot.clip.height}\n`);
    await controlPage.close();

    const manifest = {
      captured_at: new Date().toISOString(),
      page: PAGE,
      viewport_width: width,
      device_scale_factor: 2,
      surfaces: {
        live: liveUrl,
        local_control_room: `${started.url}/${PAGE} (scripts/serve_engine_control_room.js, run dir ${tempRunDir})`
      },
      requested_live_url: LIVE_URL,
      shots
    };
    fs.writeFileSync(path.join(outDir, "shots.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");
    fs.writeFileSync(path.join(outDir, "states.json"), JSON.stringify(states, null, 2) + "\n", "utf8");
    process.stdout.write(JSON.stringify({
      ok: true,
      out: path.relative(REPO_ROOT, outDir).split(path.sep).join("/"),
      shots: shots.length,
      states: Object.keys(states)
    }, null, 2) + "\n");
  } finally {
    await browser.close();
    await closeServer(liveServer);
    fs.rmSync(tempRunDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  process.stderr.write(`${error && error.stack ? error.stack : error}\n`);
  process.exitCode = 1;
});

async function clickCard(page, startsWith) {
  const clicked = await page.evaluate((prefix) => {
    const node = Array.from(document.querySelectorAll("#crBands button.cr-node"))
      .find((candidate) => (candidate.innerText || "").trim().startsWith(prefix));
    if (!node) return null;
    node.click();
    return (node.innerText || "").trim().split("\n")[0];
  }, startsWith);
  if (!clicked) throw new Error(`no flow card starts with "${startsWith}"`);
  await page.waitForTimeout(700);
  return clicked;
}
