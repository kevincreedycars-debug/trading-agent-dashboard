"use strict";

/**
 * The Backtest Results page: the bytes, the navigation and the separation of the experiments.
 *
 * The page is a static shell and its script draws every figure from three committed artefacts, with seven more read
 * when they exist: the two optional passes of the earlier sections and the five sources of section 07, the session-level
 * evidence, whose own module is tested beside this file. These tests hold the shell to its nine sections in order, hold
 * the page script to the sixteen USD artefact URLs and to no other source of figures, hold the navigation to the
 * partial's render, and hold the words that keep the twenty-session Astra diagnostic apart from the engine's sealed
 * full-window results. Section 09 keeps three artefacts of its own under data/standalone-layer1-inputs/, read by its own
 * module and guarded by tests/backtest_results_standalone_layer1.test.js: the page script names none of them.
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
  ["section-gallery", "trade-replay-gallery", "Trade replay gallery"],
  ["section-evidence", "session-evidence", "Session-level evidence"],
  ["section-four-engine", "four-engine-comparison", "Four-engine comparison"],
  ["section-standalone-layer1", "standalone-layer1-baseline", "Standalone Layer 1 baseline"]
];
const STRATEGY_IDS = ["standalone_full_5r", "standalone_half_3r", "direction_filtered_full_5r", "direction_filtered_half_3r"];

test("the page carries the nine sections, in order, each as its own element with its own host", () => {
  let lastIndex = -1;
  SECTIONS.forEach(([id, key, title], position) => {
    const index = page.indexOf(`id="${id}"`);
    assert.ok(index > lastIndex, `${id} must appear in the agreed order`);
    lastIndex = index;
    assert.ok(page.includes(`data-br-section="${key}"`), `${id} must carry its own section key ${key}`);
    assert.ok(page.includes(`<span class="br-num">0${position + 1}</span> ${title}</h2>`), `${id} must carry the heading ${title}`);
    const region = page.slice(index, page.indexOf("</section>", index));
    assert.match(region, /id="br[A-Za-z0-9]+Body"/, `section ${title} must own its own render host`);
  });
  ["brOverviewBody", "brComparisonBody", "brMarketsBody", "brStrategiesBody", "brCurvesBody", "brGalleryBody", "brSessionEvidenceBody", "brFourEngineBody", "brStandaloneLayer1Body"].forEach((host) => {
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

test("the page reads the three committed artefacts, the optional ones, and nothing else", () => {
  const urls = Array.from(script.matchAll(/"((?:data|backtester)\/[^"]+|https?:\/\/[^"]+)"/g), (match) => match[1]);
  assert.deepEqual(
    urls.filter((url) => /^data\//.test(url)).sort(),
    [
      "data/usd-layer1-inputs/usd-llm-challenger-v1-diagnostic-v1.json",
      "data/usd-layer1-inputs/usd-25f-v12-four-condition-report-v1.json",
      "data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json",
      "data/usd-layer1-inputs/usd-25f-v12-direction-filtered-l2l-v1.json",
      "data/usd-layer1-inputs/usd-llm-challenger-v2-results-v1.json",
      "data/usd-layer1-inputs/usd-25f-intended-executable-v12.json",
      "data/usd-layer1-inputs/usd-25f-implementation-requirements-v1.json",
      "data/usd-layer1-inputs/usd-llm-challenger-v2-assessment-export.json",
      "data/usd-layer1-inputs/usd-l1-research-led-replay-v1.json",
      "data/usd-layer1-inputs/usd-l1-research-led-factor-audit-v1.json",
      "data/usd-layer1-inputs/usd-l1-four-engine-comparison-v1.json",
      "data/usd-layer1-inputs/usd-l1-four-engine-comparison-summary-v1.json",
      "data/usd-layer1-inputs/usd-l1-research-led-coordinator-transfer-v1.json",
      "data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-results-v1.json",
      "data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-run-8310-answers.json",
      "data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-run-8310-record.json"
    ].sort()
  );
  // The only absolute URL the script may carry is the SVG namespace it builds its charts in: nothing is fetched from
  // a host, so any other http(s) reference fails here.
  const hosts = Array.from(script.matchAll(/https?:\/\/[^"'`\s)]+/g), (match) => match[0])
    .filter((url) => url !== "http://www.w3.org/2000/svg");
  assert.deepEqual(hosts, [], "no figure may be fetched from a host");
  assert.doesNotMatch(script, /\beval\s*\(|document\.write|innerHTML/, "the script must build nodes, not parse strings");
  assert.equal(page.split('src="backtester/assets/backtest-results.js?v=20261228-four-engine"').length - 1, 1, "the page loads its own script once");
  assert.equal(page.split('src="backtester/assets/backtest-results-selection.js?v=20261227-examples"').length - 1, 1, "the page loads the selection module once");
  assert.equal(page.split('src="backtester/assets/backtest-results-session-evidence.js?v=20261227-session-evidence"').length - 1, 1, "the page loads the session-evidence module once");
  assert.equal(page.split('src="backtester/assets/backtest-results-comparison.js?v=20261228-four-engine"').length - 1, 1, "the page loads the four-engine comparison module once");
  assert.equal(page.split('id="section-four-engine"').length - 1, 1, "the page carries one four-engine section");
  assert.equal(page.split('href="#section-four-engine"').length - 1, 1, "the page links its four-engine section once");
  // Section 09 is its own section, its own script and its own host: the sixteen USD artefacts above are untouched by it.
  assert.equal(page.split('src="backtester/assets/backtest-results-standalone-layer1.js?v=20261229-l2l-ladder"').length - 1, 1,
    "the page loads the standalone Layer 1 module once, at the ladder package's own cache key");
  assert.equal(page.split('id="section-standalone-layer1"').length - 1, 1, "the page carries one standalone Layer 1 section");
  assert.equal(page.split('href="#section-standalone-layer1"').length - 1, 1, "the page links its standalone Layer 1 section once");
  assert.equal(page.split('id="brStandaloneLayer1Body"').length - 1, 1, "the section owns one render host");
  assert.ok(page.indexOf('id="section-standalone-layer1"') > page.indexOf('id="section-four-engine"'),
    "section 09 follows section 08");
  assert.ok(page.indexOf('src="backtester/assets/backtest-results-standalone-layer1.js') >
    page.indexOf('src="backtester/assets/backtest-results-comparison.js'), "the standalone module loads after section 08's");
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

test("the three things this page names are labelled apart, and the candidate is called not built", () => {
  // The names are labels only: the engine filter offers the three of them under their own names and the ids stay.
  ["Equal-Weighted Programmatic Baseline (programmatic_25f)",
    "Independent Astra analysis \\u00b7 V1 (gpt-6.3-astra, twenty-morning diagnostic)",
    "Independent Astra analysis \\u00b7 V2 (gpt-6.3-astra, its own sample)"].forEach((label) => {
    assert.ok(script.includes(`label: "${label}"`), `the engine filter must offer ${label}`);
  });
  ["Equal-Weighted Programmatic Baseline", "Independent Astra analysis", "Research-led programmatic candidate"]
    .forEach((name) => assert.ok(script.includes(`label: "${name}"`), `${name} must be named in its own row`));
  // The naming block is drawn with the rest of the page, is one host, and sits in section 01.
  assert.equal(page.split('id="brNamingBody"').length - 1, 1, "brNamingBody must be one host");
  const sectionStart = page.indexOf('id="section-overview"');
  const namingIndex = page.indexOf('id="brNamingBody"');
  assert.ok(namingIndex > sectionStart && namingIndex < page.indexOf("</section>", sectionStart),
    "the naming block must sit inside section 01");
  assert.ok(page.includes('id="brNamingTitle"'), "the naming block must carry its own heading");
  assert.ok(script.includes("renderNaming()"), "the naming block must be drawn with the rest of the page");
  assert.ok(script.includes('["brOverviewBody", "brNamingBody"'), "a missing naming block must fail the render check");
  // The candidate row says it is not built and carries no figure of any kind.
  assert.match(script, /Nowhere on this page, because it is not built/);
  assert.match(script, /no figure here belongs to it/i);
  // The equal weighting is the book's own construction: six families of weight 1, twelve signals in all.
  const rules = JSON.parse(fs.readFileSync(path.join(ROOT, "config/usd_l1_decision_rules_v1.json"), "utf8"));
  assert.equal(rules.families.length, 6);
  assert.deepEqual(rules.families.map((family) => family.weight), [1, 1, 1, 1, 1, 1]);
  assert.equal(rules.families.reduce((total, family) => total + family.signals.length, 0), 12);
  assert.ok(script.includes("Six families, one unit each."), "the naming block must quote the rulebook's IR-8");
  // No string the reader can see still calls the independent Astra analysis a challenger.
  assert.doesNotMatch(script, /challenger has an L2L result/i);
  assert.doesNotMatch(script, /replayed for either challenger/i);
  assert.doesNotMatch(script, /to all three engines/i);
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
