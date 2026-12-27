"use strict";

/**
 * The Backtest Results page: the bytes, the navigation and the separation of the experiments.
 *
 * The page is a static shell and its script draws every figure from three committed artefacts, with two optional
 * artefacts read when they exist. These tests hold the shell to its six sections in order, hold it to the five
 * artefact URLs and to no other source of figures, hold the navigation to the partial's render, and hold the words
 * that keep the twenty-session Astra diagnostic apart from the engine's sealed full-window results.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const nav = require("../backtester/scripts/build_shared_nav");

const ROOT = path.join(__dirname, "..");
const PAGE = path.join(ROOT, "backtest-results.html");
const SCRIPT = path.join(ROOT, "backtester/assets/backtest-results.js");
const PAGE_FILE = "backtest-results.html";
const page = fs.readFileSync(PAGE, "utf8");
const script = fs.readFileSync(SCRIPT, "utf8");

const SECTIONS = [
  ["section-overview", "performance-overview", "Performance overview"],
  ["section-comparison", "analysis-engine-comparison", "Analysis engine comparison"],
  ["section-markets", "market-performance", "Market performance"],
  ["section-strategies", "strategy-performance", "Strategy performance"],
  ["section-curves", "equity-curves", "Equity curves"],
  ["section-gallery", "trade-replay-gallery", "Trade replay gallery"]
];
const STRATEGY_IDS = ["standalone_full_5r", "standalone_half_3r", "direction_filtered_full_5r", "direction_filtered_half_3r"];

test("the page carries the six sections, in order, each as its own element with its own host", () => {
  let lastIndex = -1;
  SECTIONS.forEach(([id, key, title], position) => {
    const index = page.indexOf(`id="${id}"`);
    assert.ok(index > lastIndex, `${id} must appear in the agreed order`);
    lastIndex = index;
    assert.ok(page.includes(`data-br-section="${key}"`), `${id} must carry its own section key ${key}`);
    assert.ok(page.includes(`<span class="br-num">0${position + 1}</span> ${title}</h2>`), `${id} must carry the heading ${title}`);
    const region = page.slice(index, page.indexOf("</section>", index));
    assert.match(region, /id="br[A-Za-z]+Body"/, `section ${title} must own its own render host`);
  });
  ["brOverviewBody", "brComparisonBody", "brMarketsBody", "brStrategiesBody", "brCurvesBody", "brGalleryBody"].forEach((host) => {
    assert.equal(page.split(`id="${host}"`).length - 1, 1, `${host} must be one host, not two`);
  });
});

test("the page carries the four conditions, the words, the examples and the private preview pointer", () => {
  // Each extra block sits inside the section that owns its subject and carries its own host exactly once.
  const blocks = [
    ["brConditionsBody", "section-overview"],
    ["brMeasuresBody", "section-overview"],
    ["brExamplesBody", "section-gallery"]
  ];
  blocks.forEach(([host, section]) => {
    assert.equal(page.split(`id="${host}"`).length - 1, 1, `${host} must be one host`);
    const sectionStart = page.indexOf(`id="${section}"`);
    const sectionEnd = page.indexOf("</section>", sectionStart);
    const hostIndex = page.indexOf(`id="${host}"`);
    assert.ok(hostIndex > sectionStart && hostIndex < sectionEnd, `${host} must sit inside ${section}`);
  });
  ["brConditionsTitle", "brMeasuresTitle", "brExamplesTitle"].forEach((title) => {
    assert.equal(page.split(`id="${title}"`).length - 1, 1, `${title} must be one heading`);
  });
  // The script draws each block, keeps the four conditions apart and never hashes in the page itself: the digest
  // lives in its own module so a node test can hold it to node:crypto.
  ["renderConditions", "renderMeasures", "renderExamples", "renderPrivatePreviewPointer", "renderComparisonSideBySide"]
    .forEach((name) => assert.ok(script.includes(`function ${name}(`), `${name} must be defined`));
  assert.match(script, /The four testing conditions/, "the conditions block must name itself");
  assert.match(script, /private local research copy/, "the preview pointer must say the tape is private");
  assert.ok(script.includes("backtester/private/replay-preview.html"), "the preview page must be named");
  assert.doesNotMatch(script, /function sha256/, "the page must not carry a second digest implementation");
});

test("the page reads the three committed artefacts, the two optional ones, and nothing else", () => {
  const urls = Array.from(script.matchAll(/"((?:data|backtester)\/[^"]+|https?:\/\/[^"]+)"/g), (match) => match[1]);
  assert.deepEqual(
    urls.filter((url) => /^data\//.test(url)).sort(),
    [
      "data/usd-layer1-inputs/usd-llm-challenger-v1-diagnostic-v1.json",
      "data/usd-layer1-inputs/usd-25f-v12-four-condition-report-v1.json",
      "data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json",
      "data/usd-layer1-inputs/usd-25f-v12-direction-filtered-l2l-v1.json",
      "data/usd-layer1-inputs/usd-llm-challenger-v2-results-v1.json"
    ].sort()
  );
  // The only absolute URL the script may carry is the SVG namespace it builds its charts in: nothing is fetched from
  // a host, so any other http(s) reference fails here.
  const hosts = Array.from(script.matchAll(/https?:\/\/[^"'`\s)]+/g), (match) => match[0])
    .filter((url) => url !== "http://www.w3.org/2000/svg");
  assert.deepEqual(hosts, [], "no figure may be fetched from a host");
  assert.doesNotMatch(script, /\beval\s*\(|document\.write|innerHTML/, "the script must build nodes, not parse strings");
  assert.equal(page.split('src="backtester/assets/backtest-results.js?v=20261227-conditions-side-by-side"').length - 1, 1, "the page loads its own script once");
  assert.equal(page.split('src="backtester/assets/backtest-results-selection.js?v=20261227-examples"').length - 1, 1, "the page loads the selection module once");
  assert.ok(page.includes('<link rel="stylesheet" href="styles.css?v=20261117-header-tidy">'), "the page wears the dashboard's own stylesheet");
});

test("the four filters are on the page and the script hears every one of them", () => {
  [["brDataset", "dataset"], ["brEngine", "engine"], ["brMarket", "market"], ["brStrategy", "strategy"]].forEach(([id, key]) => {
    assert.ok(page.includes(`id="${id}"`), `${id} must be on the page`);
    assert.match(script, new RegExp(`\\["${id}", "${key}"\\]`), `the script must listen to ${id}`);
  });
  assert.ok(page.includes('data-br-filter="dataset"'), "the dataset filter must be marked for the page's own guard");
  ["all", "programmatic_25f", "astra_v1", "astra_v2"].forEach((engine) => {
    assert.ok(script.includes(`"${engine}"`), `the engine filter must offer ${engine}`);
  });
  STRATEGY_IDS.forEach((id) => assert.ok(script.includes(`id: "${id}"`), `the strategy filter must offer ${id}`));
});

test("a direction-filtered strategy is named and shown as not run, never given a borrowed figure", () => {
  assert.match(script, /no direction-filtered L2L pass has been published/);
  // The artefact itself carries direction "both" only: there is no direction-filtered pass to print.
  const phase22 = JSON.parse(fs.readFileSync(path.join(ROOT, "data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json"), "utf8"));
  assert.equal(phase22.l2l_simulation.direction, "both");
  const diagnostic = JSON.parse(fs.readFileSync(path.join(ROOT, "data/usd-layer1-inputs/usd-llm-challenger-v1-diagnostic-v1.json"), "utf8"));
  assert.equal(diagnostic.l2l.astra_v1, null);
  assert.match(script, /no L2L for this engine/, "an Astra selection must say it has no L2L result");
});

test("the twenty-session diagnostic is kept apart from the sealed full-window figures", () => {
  assert.match(script, /not_full_period_performance|diagnosticBlock\.caveats/);
  assert.match(script, /never combined into one number/);
  assert.match(script, /Twenty-session stratified diagnostic, not full-period performance\./);
  const diagnostic = JSON.parse(fs.readFileSync(path.join(ROOT, "data/usd-layer1-inputs/usd-llm-challenger-v1-diagnostic-v1.json"), "utf8"));
  assert.match(diagnostic.diagnostic.caveats[0], /twenty-session stratified diagnostic, not full-period performance/);
  assert.match(script, /is the design of the sample/);
});

test("the page carries the shared navigation, and the rail offers it from every page", () => {
  assert.equal(page.split(nav.START).length - 1, 1, "the page must carry one SHARED-NAV block");
  assert.equal(page.split(nav.CLOCK_START).length - 1, 1, "the page must carry one SHARED-CLOCK block");
  assert.ok(nav.PAGES.some((entry) => entry.file === PAGE_FILE && entry.variant === "standalone"), "the builder must know the page");
  ["dashboard", "standalone"].forEach((variant) => {
    const block = nav.renderBlock(variant);
    assert.ok(
      block.includes('<a class="side-rail-link" href="backtest-results.html" target="_top">View Backtest Results</a>'),
      `the ${variant} rail must offer View Backtest Results as an outbound entry`
    );
  });
  const region = nav.findRegion(page);
  assert.ok(region, "the page must carry a navigable block");
  const eol = page.includes("\r\n") ? "\r\n" : "\n";
  assert.equal(region.text, nav.renderBlock("standalone", eol), "the page must carry the partial's render, not a hand-edited copy");
  const alien = eol === "\r\n" ? /(^|[^\r])\n/ : /\r/;
  assert.equal(alien.test(page), false, "the page must keep one line ending from top to bottom");
});

test("the control room carries the View Backtest Results button, and its stylesheet draws it", () => {
  const controlRoom = fs.readFileSync(path.join(ROOT, "backtest-engine-v2.html"), "utf8");
  assert.ok(
    controlRoom.includes('<a class="cr-btn cr-results-cta" id="crViewResults" href="backtest-results.html">View Backtest Results &rarr;</a>'),
    "Backtest Engine v2 must carry the View Backtest Results button"
  );
  const css = fs.readFileSync(path.join(ROOT, "backtester/assets/backtest-engine-v2.css"), "utf8");
  assert.match(css, /\.cr-results-cta\{/, "the button must carry its own styling");
  assert.ok(controlRoom.includes("backtest-engine-v2.css?v=20261227-results-cta"), "the stylesheet's cache-buster must move with the rule");
  // The button sits above the selectors, so it is the first thing a reader looking for results meets.
  assert.ok(controlRoom.indexOf("crViewResults") < controlRoom.indexOf('id="crAsset"'), "the button must sit above the selectors");
});

test("the nav builder's own check passes on the committed pages", () => {
  const check = spawnSync(process.execPath, [path.join(ROOT, "backtester/scripts/build_shared_nav.js"), "--check"], { cwd: ROOT, encoding: "utf8" });
  assert.match(check.stdout, /--check: 17 pages, 21 rail entries, 11 outbound, 0 change\(s\)/);
  assert.doesNotMatch(check.stdout, /: (refreshed|placed)$/m, "no page may still need the block written into it");
});
