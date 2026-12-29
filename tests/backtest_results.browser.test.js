'use strict';

// Backtest Results is the page that prints the committed backtest artefacts, so this guard opens it the way a
// reader meets it: under the shared bar and rail, over the repository's own server, with JavaScript on. It reads the
// nine sections back, holds the twenty-session Astra diagnostic to the words that keep it apart from the engine's
// sealed full-window figures, works every filter, and checks the gallery narrows and pages without inventing a trade.
// Section 07 is held to the same rule from the other side: its per-morning rows are drawn from the sealed record, an
// Astra V2 cell says in words that nothing is published for that model, and the two artefacts it validates but this
// commit does not carry read as awaiting rather than as zeroes. The per-morning replay is then served at its contracted
// URL twice: once sealed over this dataset, where its own words fill the outcome cells, and once sealed over another,
// where it is refused in full and the cells go back to awaiting.
// Section 09 stands apart from all of it: it asks for its own three artefacts under data/standalone-layer1-inputs/.
// All three are committed - the results package, the ladder package and the same-date comparison - so the section reads
// Published, passes its own checks on load, draws both ladders from the ladder package's own per-trade rows and quotes
// the pending-review statement that ladder artefact carries: the results are not marked validated and are not final.
// Sections 10 to 14 are the four-artefact review: its module reads four committed USD artefacts of its own - the
// expanded grid is new to the page, while the four-condition report, the direction-filtered ladder pass and the
// comparison summary the sections above already read are read a second time, because the review reconciles its own
// four from its own read - and it paints all five of its hosts.
// Sections 15 to 17 are the live-rules update: its own module reads two further committed USD artefacts - the Astra
// execution 8310 reconciliation, where the first reading is kept as history beside its live-rule revision, and the
// Phase 3 direction tables on the live rules - and it paints its own three hosts, reading neither of the review's
// four nor borrowing any figure the sections above drew.
// It also counts the requests the page makes: its own files, its fonts, the three committed artefacts, the thirteen
// optional USD ones, section 09's own three and the live-rules update's own two, and nothing else.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const ALLOWED_HOSTS = new Set(['127.0.0.1', 'fonts.googleapis.com', 'fonts.gstatic.com']);

function serve() {
  const types = { '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.html': 'text/html; charset=utf-8' };
  const server = http.createServer((request, response) => {
    const requested = decodeURIComponent((request.url || '/').split('?')[0]).replace(/^\/+/, '') || 'index.html';
    const file = path.resolve(ROOT, requested);
    fs.readFile(file.startsWith(ROOT) ? file : path.join(ROOT, 'index.html'), (error, content) => {
      response.writeHead(error ? 404 : 200, { 'content-type': types[path.extname(file)] || 'text/plain; charset=utf-8' });
      response.end(error ? 'Not found' : content);
    });
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

const flat = value => value.replace(/\s+/g, ' ').trim();
const ready = page => page.waitForFunction(() => /Read from the three committed artefacts/.test(document.getElementById('brStatus').textContent), null, { timeout: 20000 });
const bodyText = async (page, id) => flat(await page.locator(`#${id}`).innerText());

test('the page draws its eighteen sections from the three committed artefacts, the thirteen optional USD ones, section 09\'s own three, the review\'s own four, the live-rules update\'s own two and the final comparison\'s own one, under the shared bar and rail, and asks for nothing else', async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const errors = [];
    const outside = [];
    const optional = [];
    const standalone = [];
    const review = [];
    const liveRules = [];
    const modelComparison = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      // Optional USD artefacts are absent on this commit, so the browser logs a 404 for each: that is the awaiting
      // state section 07 names, not a script error, and the requests below prove every one of them was asked for.
      // Section 09's three own artefacts are all committed, so it makes no 404.
      if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) errors.push(message.text());
    });
    page.on('request', request => {
      const url = new URL(request.url());
      if (!ALLOWED_HOSTS.has(url.hostname)) outside.push(request.url());
      if (/direction-filtered-l2l|challenger-v2-results|intended-executable-v12|implementation-requirements-v1|challenger-v2-assessment-export|research-led-replay|research-led-factor-audit|four-engine-comparison|coordinator-transfer|cohort-run-8310|cohort-results/.test(url.pathname)) {
        optional.push(url.pathname);
      }
      if (/standalone-layer1-inputs/.test(url.pathname)) standalone.push(url.pathname);
      // The two artefacts no optional bucket above covers: the expanded grid is the review's alone, while the
      // four-condition report is the one section 01 already reads for its four testing conditions.
      if (/usd-25f-v12-(four-condition-report|l2l-expanded-grid)-v1\.json$/.test(url.pathname)) review.push(url.pathname);
      // The live-rules update's own two: the Astra reconciliation and the Phase 3 direction tables.
      if (/usd-l1-(astra-headline-reconciliation|direction-tables-live)-v1\.json$/.test(url.pathname)) liveRules.push(url.pathname);
      // The final comparison's own one: the Data Gatherer's four-model record, read once by section 18 alone.
      if (/usd-layer1-inputs\/model-comparison-v1\.json$/.test(url.pathname)) modelComparison.push(url.pathname);
    });
    // Section 09's three requests are issued on DOMContentLoaded and settle after the page's own status line, so they
    // are awaited by URL: the page is only finished when its last section has its answer.
    const standaloneSettled = ['standalone-l1-results-v1.json', 'standalone-l1-l2l-v1.json', 'standalone-l1-vs-usd-l1-v1.json']
      .map(name => page.waitForResponse(response => response.url().endsWith('/data/standalone-layer1-inputs/' + name),
        { timeout: 20000 }));

    const response = await page.goto(`http://127.0.0.1:${server.address().port}/backtest-results.html`, { waitUntil: 'load' });
    assert.equal(response.status(), 200);
    await ready(page);
    await Promise.all(standaloneSettled);
    // The four-artefact review issues its own four reads on DOMContentLoaded and fills its last host only once all
    // four have settled, so the page's requests are only complete when that host is drawn.
    await page.waitForFunction(() => {
      const host = document.getElementById('brReviewStatusBody');
      return !!host && host.children.length > 0;
    }, null, { timeout: 20000 });
    // The live-rules update issues its own two reads on DOMContentLoaded and fills its last host only once both have
    // settled, so the page's requests are complete when that host is drawn.
    await page.waitForFunction(() => {
      const host = document.getElementById('brLiveRulesStatusBody');
      return !!host && host.children.length > 0;
    }, null, { timeout: 20000 });
    // The final comparison issues its own one read on DOMContentLoaded and fills its status host once it settles.
    await page.waitForFunction(() => {
      const host = document.getElementById('brModelComparisonStatusBody');
      return !!host && host.children.length > 0;
    }, null, { timeout: 20000 });
    assert.deepEqual(errors, [], 'the page must open without a script error');
    assert.deepEqual(outside, [], 'the page must fetch nothing outside the repository and its fonts');
    assert.deepEqual(optional.sort(), [
      '/data/usd-layer1-inputs/usd-25f-implementation-requirements-v1.json',
      '/data/usd-layer1-inputs/usd-25f-intended-executable-v12.json',
      '/data/usd-layer1-inputs/usd-25f-v12-direction-filtered-l2l-v1.json',
      // The review reads the direction-filtered pass and the comparison summary again, from its own read, rather
      // than borrowing the copies the sections above drew.
      '/data/usd-layer1-inputs/usd-25f-v12-direction-filtered-l2l-v1.json',
      '/data/usd-layer1-inputs/usd-l1-four-engine-comparison-summary-v1.json',
      '/data/usd-layer1-inputs/usd-l1-four-engine-comparison-summary-v1.json',
      '/data/usd-layer1-inputs/usd-l1-four-engine-comparison-v1.json',
      '/data/usd-layer1-inputs/usd-l1-research-led-coordinator-transfer-v1.json',
      '/data/usd-layer1-inputs/usd-l1-research-led-factor-audit-v1.json',
      '/data/usd-layer1-inputs/usd-l1-research-led-replay-v1.json',
      '/data/usd-layer1-inputs/usd-llm-challenger-v2-assessment-export.json',
      '/data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-results-v1.json',
      '/data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-run-8310-answers.json',
      '/data/usd-layer1-inputs/usd-llm-challenger-v2-cohort-run-8310-record.json',
      '/data/usd-layer1-inputs/usd-llm-challenger-v2-results-v1.json'
    ], 'the page asks for every optional artefact once, and the review\'s two shared reads a second time, and degrades when one is absent');
    // The review's two artefacts that no bucket above counts: the expanded grid is asked for once, by the review
    // alone, and the four-condition report twice - once by section 01's four testing conditions and once by the
    // review, which keeps to its own read.
    assert.deepEqual(review.sort(), [
      '/data/usd-layer1-inputs/usd-25f-v12-four-condition-report-v1.json',
      '/data/usd-layer1-inputs/usd-25f-v12-four-condition-report-v1.json',
      '/data/usd-layer1-inputs/usd-25f-v12-l2l-expanded-grid-v1.json'
    ], 'the four-artefact review asks for the expanded grid once and reads the four-condition report as its own too');
    assert.deepEqual(standalone.sort(), [
      '/data/standalone-layer1-inputs/standalone-l1-l2l-v1.json',
      '/data/standalone-layer1-inputs/standalone-l1-results-v1.json',
      '/data/standalone-layer1-inputs/standalone-l1-vs-usd-l1-v1.json'
    ], 'section 09 asks for its own three artefacts once, and the USD sections ask for none of them');
    assert.deepEqual(liveRules.sort(), [
      '/data/usd-layer1-inputs/usd-l1-astra-headline-reconciliation-v1.json',
      '/data/usd-layer1-inputs/usd-l1-direction-tables-live-v1.json'
    ], 'the live-rules update asks for its own two artefacts once each and reads none of the review\'s four');
    assert.deepEqual(modelComparison, ['/data/usd-layer1-inputs/model-comparison-v1.json'],
      'the final comparison asks for its own one artefact once and reads none of the sections above');

    // One bar, one rail, and the rail entry the button on the control room also offers.
    assert.equal(await page.locator('.topbar.site-nav').count(), 1);
    assert.equal(await page.locator('.side-rail.site-nav').count(), 1);
    const railEntry = page.locator('.side-rail nav a.side-rail-link[href="backtest-results.html"]');
    assert.equal(await railEntry.count(), 1, 'the rail must offer the page from itself');
    assert.equal(flat(await railEntry.textContent()), 'View Backtest Results');
    const railBox = await page.locator('.side-rail').boundingBox();
    const mainBox = await page.locator('#backtestResults').boundingBox();
    assert.ok(mainBox.x >= railBox.x + railBox.width - 100, 'the page must sit beside the rail, not under its column');

    // The eighteen sections, in the agreed order, each with its own host filled.
    const headings = (await page.locator('.br-section > h2').allInnerTexts()).map(flat);
    assert.deepEqual(headings, [
      '01 Performance overview', '02 Analysis engine comparison', '03 Market performance',
      '04 Strategy performance', '05 Equity curves', '06 Trade replay gallery', '07 Session-level evidence',
      '08 Four-engine comparison', '09 Standalone Layer 1 baseline',
      '10 Arrival statistics \u2014 the 521 sealed mornings', '11 The four USD models \u2014 three frames, five markets',
      '12 The ladder ledger \u2014 simulation, replay and the 64 matched mornings',
      '13 The order-row gallery \u2014 every card is a ledger row',
      '14 The four artefacts read, the checks and the limits',
      '15 Astra execution 8310 \u2014 the first reading and the live-rule revision',
      '16 The direction tables on the live rules \u2014 the session, the horizon and the bands',
      '17 The live-rules update read \u2014 the checks and the limits',
      '18 The final four-model comparison \u2014 the identical 88 mornings, the identical 26, and each model\u2019s own'
    ]);
    for (const id of ['brOverviewBody', 'brConditionsBody', 'brMeasuresBody', 'brComparisonBody', 'brMarketsBody',
      'brStrategiesBody', 'brCurvesBody', 'brGalleryBody', 'brExamplesBody', 'brSessionEvidenceBody', 'brFourEngineBody',
      'brStandaloneLayer1Body', 'brReviewArrivalBody', 'brReviewModelsBody', 'brReviewExecutionBody',
      'brReviewGalleryBody', 'brReviewStatusBody', 'brLiveRulesV2Body', 'brLiveRulesDirectionBody',
      'brLiveRulesStatusBody', 'brModelComparisonBody', 'brModelComparisonStatusBody']) {
      assert.ok(await page.locator(`#${id} > *`).count() > 0, `${id} must be drawn`);
    }
    // The four testing conditions, the words, the selected examples and the private preview pointer.
    const conditions = await bodyText(page, 'brConditionsBody');
    assert.match(conditions, /1 · USD directional accuracy against the FTMO DXY\.cash/);
    assert.match(conditions, /2 · Directional accuracy across EUR\/USD, XAU\/USD, NAS100 and BTC\/USD/);
    assert.match(conditions, /3 · Full L2L 5R mechanics test execution mechanics/);
    assert.match(conditions, /4 · Half L2L 3R mechanics test/);
    assert.match(conditions, /SCORED 44\.05 %/);
    assert.match(conditions, /SCORED ON THREE OF FOUR/);
    assert.match(conditions, /BLOCKED 0 trades, no win rate, no R and no drawdown for this condition/);
    const measures = await bodyText(page, 'brMeasuresBody');
    assert.match(measures, /Directional call A direction and a conviction band/);
    assert.match(measures, /109 calls \(54 bullish, 55 bearish\) over 521 mornings/);
    assert.match(measures, /186 abstentions: 94 with no call, 92 called but abstained/);
    assert.match(measures, /Win rate Target \/ \(target \+ stop\) over the resolved paths/);
    assert.match(measures, /Execution trade An order the rule placed that filled on the tape/);
    assert.match(measures, /Cumulative R The running sum, in date order/);

    // The caveat sits above the sections and carries the diagnostic's own words.
    const caveats = await bodyText(page, 'brCaveats');
    assert.match(caveats, /twenty-session stratified diagnostic, not full-period performance/);
    assert.match(caveats, /never combined into one number/);

    // 01 Performance overview: the four-market range, the diagnostic's DXY accuracy and the pooled L2L cards.
    const overview = await bodyText(page, 'brOverviewBody');
    assert.match(overview, /46\.38 %/);
    assert.match(overview, /58\.82 %/);
    assert.match(overview, /44\.05 %/, 'the DXY reading must be named');
    assert.match(overview, /44\.44 %/);
    assert.match(overview, /8 hit, 10 miss, 2 NO_CALL; 18 scored of 20 mornings/);
    assert.match(overview, /122 \/ 132/, 'the pooled filled trades of both rules');
    assert.match(overview, /10\.38 % \/ 25\.00 %/);
    assert.match(overview, /34\.3244 R \(32\.27 %\)/);

    // 01: the three things this page names, one row each, the candidate called not built and given no figure.
    const naming = await bodyText(page, 'brNamingBody');
    const namingRows = (await page.locator('#brNamingBody tbody tr').allInnerTexts()).map(flat);
    assert.equal(namingRows.length, 3, 'the baseline, the independent Astra analysis and the research-led candidate');
    assert.match(namingRows[0], /^Equal-Weighted Programmatic Baseline The frozen intended 25-factor engine exactly as the two frozen books state it/);
    assert.match(namingRows[1], /^Independent Astra analysis gpt-6\.3-astra's own answers on the same mornings/);
    assert.match(namingRows[2], /^Research-led programmatic candidate .* Nowhere on this page, because it is not built/);
    assert.match(naming, /twelve voting signals in six voting families, one unit of say per family/);
    assert.match(naming, /Six families, one unit each\./);
    assert.match(naming, /the frozen intended 25-factor engine, the sealed record's own answers: twelve voting signals, equal family weights/);
    assert.equal(/\d+(\.\d+)? ?%/.test(namingRows[2]), false, 'the candidate row must carry no figure at all');
    // The engine filter offers the same three names, and the ids it filters on do not move.
    assert.deepEqual((await page.locator('#brEngine option').allInnerTexts()).map(flat), [
      'All three, each on its own denominator',
      'Equal-Weighted Programmatic Baseline (programmatic_25f)',
      'Independent Astra analysis · V1 (gpt-6.3-astra, twenty-morning diagnostic)',
      'Independent Astra analysis · V2 (gpt-6.3-astra, its own sample)'
    ]);
    assert.deepEqual(await page.locator('#brEngine option').evaluateAll(nodes => nodes.map(node => node.value)),
      ['all', 'programmatic_25f', 'astra_v1', 'astra_v2'], 'the names are labels; the ids key the artefacts');

    // 07 Session-level evidence: the four testing conditions as chips, one row per morning of the sealed record, and
    // the two artefacts the Data Gatherer published on 2026-12-28 both validated against the sealed record.
    assert.deepEqual((await page.locator('#brSessionEvidenceBody [data-br-evidence-view]').allInnerTexts()).map(flat), [
      '1 · Original gated directional analysis', '2 · Unfiltered directional diagnostic',
      '3 · Full L2L 5R performance', '4 · Half L2L 3R performance'
    ]);
    const evidence = await bodyText(page, 'brSessionEvidenceBody');
    assert.deepEqual(await page.locator('#brSessionEvidenceBody .br-pill').allTextContents(), ['Validated', 'Validated'],
      'the replays and the factor audit both validate before a cell is drawn from them');
    assert.match(evidence,
      /Read from data\/usd-layer1-inputs\/usd-l1-research-led-replay-v1\.json\. It states the sealed dataset this page reads and the 521 mornings of the sealed record/);
    assert.match(evidence,
      /Read from data\/usd-layer1-inputs\/usd-l1-research-led-factor-audit-v1\.json\. It states the sealed dataset this page reads and the 521 mornings of the sealed record/);
    assert.equal(await page.locator('[data-br-evidence-count]').getAttribute('data-br-evidence-count'), '521',
      'one row per morning of the sealed record, and Astra V2 on its own model');
    assert.match(evidence, /521 rows match these filters; the newest morning is listed first\./);
    const evidenceRows = page.locator('#brSessionEvidenceBody [data-br-evidence-row]');
    assert.equal(await evidenceRows.count(), 24, 'the newest twenty-four mornings, then the reader asks for more');
    const newestMorning = flat(await evidenceRows.first().innerText());
    assert.match(newestMorning, /^2026-11-30 Equal-Weighted Programmatic Baseline DXY \(the benchmark\) No call/);
    assert.match(newestMorning, /no band/, 'a morning the sealed record calls NO_CALL carries no band at all');
    assert.equal(/Awaiting the per-morning replay/.test(evidence), false, 'the published replay fills the outcome cells');
    assert.match(evidence, /Per-morning outcomes published in the validated replay: 521 of 585 rows carry an outcome cell/);
    assert.match(evidence, /Input counts and factor rows published in the validated audit: 25 factor rows per morning/);

    // 09 Standalone Layer 1 baseline: all three of its own artefacts are committed - the results package, the ladder
    // package and the same-date comparison - so the section reads Published, passes its own checks on load, draws both
    // ladders from the ladder package's own per-trade rows, and quotes the pending-review statement the ladder artefact
    // carries. Nothing here is borrowed from the USD sections.
    const standaloneText = await bodyText(page, 'brStandaloneLayer1Body');
    assert.deepEqual(await page.locator('#brStandaloneLayer1Body .br-pill').allTextContents(), ['Published']);
    assert.match(standaloneText, /21 checks passed on load · four standalone models, each on its own market · research only, no rule approved, no PA-1 signed, no trade placed, no edge claimed/);
    // The review statement: pending audits, not validated and not final, printed above the tables rather than buried.
    assert.match(standaloneText, /Review status: pending-audits · validated: no · final: no\./);
    assert.match(standaloneText, /not marked fully validated and not final/);
    assert.match(standaloneText, /no backtest was re-run on intake and no figure was changed/);
    assert.match(standaloneText, /gold-5r-execution-audit · Focused Gold 5R execution audit in progress between the Data Gatherer and the Designer: ten full-session trade charts, directional alignment, L2L execution verification and subsequent re-entry opportunities\./);
    assert.match(standaloneText, /explicit-null-vs-omitted-field · Unresolved explicit-null versus omitted-field discrepancy affecting live-model fidelity/);
    assert.equal(await page.locator('#brStandaloneLayer1Body').getAttribute('data-br-standalone-host'),
      'standalone-layer1-baseline', 'the module mounts on its own host and marks it');
    // Its own five controls, and the page's own four filters do not reach it.
    assert.deepEqual(await page.$$eval('#brStandaloneLayer1Body select', nodes => nodes.map(node => node.id)),
      ['brStandaloneModel', 'brStandaloneVenue', 'brStandaloneGate', 'brStandaloneRule', 'brStandaloneOutcome']);
    assert.ok(await page.locator('#brStandaloneLayer1Body table').count() >= 6,
      'directional, conviction, both ladders, the same-date comparison and the coverage block are drawn');
    assert.equal(await page.locator('#brStandaloneLayer1Body svg').count(), 2, 'one pooled cumulative-R chart per ladder');
    // Full L2L 5R at the primary venue, on the maximum-opportunity gate the section opens with.
    assert.match(standaloneText, /Full L2L 5R · pooled and own market, FTMO MT5 tick-rebuilt five-minute bid\/ask tapes/);
    assert.match(standaloneText, /EUR Layer 1 EUR\/USD Pooled, every market 485 457 52 358 47 28 410 12\.68 % -35\.9762 49\.7910 48\.87 %/);
    assert.match(standaloneText, /Gold Layer 1 Gold \(XAU\/USD\) Pooled, every market 376 351 22 218 111 25 240 9\.17 % \+0\.0894 30\.9501 29\.94 %/);
    assert.match(standaloneText, /Half L2L 3R · pooled and own market/);
    assert.match(standaloneText, /EUR Layer 1 EUR\/USD Pooled, every market 516 462 103 352 7 54 455 22\.64 % -41\.7877 51\.4188 51\.19 %/);
    assert.match(standaloneText, /Execution: Full L2L 5R \(documented_reclaim_5r: ladder original_levels, 5R, l2l-reclaim-backtest-v1\)/);
    assert.match(standaloneText, /costs: gross of costs: no spread, commission, slippage or swap is charged/);
    // The replay examples are the artefact's own first filled trades, with the marks the package's path rows carry.
    assert.match(standaloneText, /2024-12-02 · EUR Layer 1 · EUR\/USD · long · stop · R -1\.0000 · entry 1\.05151 · stop 1\.050668 · target 1\.05572 · exit_price 1\.050668/);
    // The same-date comparison names the USD-only arm and keeps its two gates apart; it is the only USD figure here.
    assert.match(standaloneText, /USD-only arm: Live USD Layer 1 24H call \(the call the live trading lanes read\) \(live_layer1_usd_24h\)/);
    assert.equal(await page.locator('#brStandaloneLayer1Body table').filter({ hasText: 'usd_only' }).count(), 2,
      'the USD-only arm is printed by the two same-date gate tables alone');
    // The page's own four filters do not reach section 09, and it sets none of them.
    await page.selectOption('#brMarket', 'EURUSD');
    assert.equal(await bodyText(page, 'brStandaloneLayer1Body'), standaloneText,
      'the page-wide market filter leaves section 09 alone');
    await page.selectOption('#brMarket', 'all');
  } finally {
    await browser.close();
    server.close();
  }
});

test('the comparison, the markets, the strategies and the curves print the artefacts\' own figures', async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    await page.goto(`http://127.0.0.1:${server.address().port}/backtest-results.html`, { waitUntil: 'load' });
    await ready(page);

    // 02 Analysis engine comparison.
    const rows = (await page.locator('#brComparisonBody table').first().locator('tbody tr').allInnerTexts()).map(flat);
    assert.equal(rows.length, 3, 'engine, Astra V1 and Astra V2');
    assert.match(rows[0], /USD 25-factor programmatic engine/);
    assert.match(rows[0], /20 of 20 50\.00 % 29\.93 % 0/);
    assert.match(rows[1], /Astra V1 \(gpt-6\.3-astra\)/);
    assert.match(rows[1], /18 of 20 44\.44 % 24\.56 % 2 \(S08, S16\) \$0\.249004 for one request/);
    assert.match(rows[2], /Astra V2 \(gpt-6\.3-astra\)/);
    assert.match(rows[2], /Published: .*execution 8308/);
    assert.match(rows[2], /47 of 64 34\.04 % 22\.17 % 17 \$1\.059764 for 1 request/);
    const comparison = await bodyText(page, 'brComparisonBody');
    assert.match(comparison, /0 of 10 of the engine's ten DXY misses the model corrected none/);
    assert.match(comparison, /8 of 10 of the engine's ten DXY hits the model retained eight/);
    assert.match(comparison, /17 of 20/);
    assert.match(comparison, /7 of 18 identical/);
    assert.match(comparison, /16 of 20 agree/);
    assert.match(comparison, /Band 1 2 of 3 · 66\.67 % 0 of 3 · 0\.00 %/);
    assert.match(comparison, /EUR\/USD 12 scored · 41\.67 % 12 scored · 33\.33 % \(3 flat\)/);
    assert.match(comparison, /\$0\.249004 \(about 25 cents\)/);
    assert.match(comparison, /execution 8307/);
    assert.match(comparison, /gpt-6\.3-astra/);

    // 03 Market performance.
    const marketRows = (await page.locator('#brMarketsBody tbody tr').allInnerTexts()).map(flat);
    assert.equal(marketRows.length, 5, 'DXY, EUR/USD, gold, Nasdaq and BTC/USD');
    assert.match(marketRows[0], /^DXY 44\.05 % · 84 of 109 calls scored · Wilson lower 33\.92 % · band 0\.086 %/);
    assert.match(marketRows[0], /8 of 18 scored \(2 NO_CALL\) · 44\.44 % · Wilson lower 24\.56 %/);
    assert.match(marketRows[0], /no L2L row · DXY is the benchmark/);
    assert.match(marketRows[1], /EUR\/USD 46\.38 % · 69 of 109 calls scored/);
    assert.match(marketRows[1], /35 trades · 11\.76 % win · −6\.0689 R 39 trades · 28\.21 % win · \+4\.7536 R/);
    assert.match(marketRows[4], /BTC\/USD 49\.37 % · 79 of 109 calls scored/);
    assert.match(marketRows[4], /not scored in the diagnostic/);

    // 04 Strategy performance: the archived 41-session rules, the expanded-grid rules and the direction-filtered
    // rules, pooled and per market, each pass kept apart.
    const strategyTable = page.locator('#brStrategiesBody table').first();
    const strategyRows = (await strategyTable.locator('tbody tr').allInnerTexts()).map(flat);
    assert.equal(strategyRows.length, 30, 'six strategies x (pooled + four markets)');
    assert.match(strategyRows[0], /Standalone Full L2L 5R · pooled, four markets RUN 41 sessions 129 122 \(11 target, 95 stop, 16 open, 7 never filled\) 10\.38 % −20\.0430 34\.3244 R \(32\.27 %\)/);
    assert.match(strategyRows[5], /Standalone Half L2L 3R · pooled, four markets RUN 41 sessions 139 132 \(32 target, 96 stop, 4 open, 7 never filled\) 25\.00 % \+3\.1498 13\.9138 R \(12\.09 %\)/);
    assert.match(strategyRows[10], /Direction-filtered Full L2L 5R · pooled, four markets RUN 109 sessions 375 345 \(46 target, 248 stop, 51 open, 30 never filled\) 15\.65 % \+29\.3742 31\.2836 R \(23\.57 %\) direction-filtered pass: programmatic 25-factor direction-filtered pass, expanded fixed grid, 521 sessions/);
    assert.match(strategyRows[20], /Standalone Full L2L 5R · expanded fixed grid · pooled, four markets RUN 521 sessions 1826 1712 \(171 target, 1303 stop, 238 open, 114 never filled\) 11\.60 % −180\.8295 182\.6675 R \(179\.37 %\) expanded fixed grid: standalone, direction both, expanded fixed grid, 521 sessions.* retrospective fixed-grid reconstruction before 2026-10-05/);
    const strategies = await bodyText(page, 'brStrategiesBody');
    assert.match(strategies, /version l2l-reclaim-backtest-v1/);
    assert.match(strategies, /Arming is first_per_pair \(owner decision D1\), direction both/);
    assert.match(strategies, /the other 480/);
    assert.match(strategies, /Second source, filed apart and never blended/);
    assert.match(strategies, /127 121 10\.58 % −13\.3074 23\.6045 R \(22\.21 %\)/);
    assert.match(strategies, /retrospective fixed-grid reconstruction/);
    assert.match(strategies, /Expanded fixed grid, read from data\/usd-layer1-inputs\/usd-25f-v12-l2l-expanded-grid-v1\.json/);
    assert.match(strategies, /Matched sessions: Astra V2's assessments against the engine, same grid and same mechanics/);
    assert.match(strategies, /25-factor engine · directional gate Full L2L 5R 64 sessions 225 204 \(21 target, 149 stop, 34 open, 21 never filled\) 12\.35 % −14\.2719/);

    // 05 Equity curves: the pooled curve and one per market, each carrying all six strategies.
    assert.equal(await page.locator('#brCurvesBody svg').count(), 5, 'pooled plus four markets');
    assert.equal(await page.locator('#brCurvesBody svg path').count(), 30, 'six strategies on each chart');
    const curveText = await bodyText(page, 'brCurvesBody');
    assert.match(curveText, /Pooled, four markets/);
    assert.match(curveText, /Full L2L 5R: 122 trades, net −20\.0430 R, max drawdown 34\.3244 R/);
    assert.match(curveText, /Half L2L 3R: 132 trades, net \+3\.1498 R, max drawdown 13\.9138 R/);
    assert.match(curveText, /Full L2L 5R \(direction-filtered\): 345 trades, net \+29\.3742 R, max drawdown 31\.2836 R/);
    assert.match(curveText, /Full L2L 5R \(expanded grid\): 1712 trades, net −180\.8295 R, max drawdown 182\.6675 R/);

    // 06 Trade replay gallery: eighteen cards on the first page, each with its own schematic.
    assert.equal(await page.locator('#brGalleryBody .br-trade').count(), 18);
    assert.equal(await page.locator('#brGalleryBody .br-trade svg').count(), 18);
    const first = flat(await page.locator('#brGalleryBody .br-trade').first().innerText());
    assert.match(first, /BTC\/USD · 2026-11-30/);
    assert.match(first, /Standalone Half L2L 3R · expanded fixed grid · long · stop/);
    assert.match(first, /Reclaim line 59835\.7/);
    assert.match(first, /Outcome stop · −1\.0000 R/);
    assert.match(first, /target 60563\.2 entry 59835\.7 stop 59593\.3/);
  } finally {
    await browser.close();
    server.close();
  }
});

test('the page consumes the direction-filtered pass and Astra V2 results when they are published', async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/usd-25f-v12-direction-filtered-l2l-v1.json', route => route.fulfill({ json: directionFilteredFixture() }));
    await page.route('**/usd-llm-challenger-v2-results-v1.json', route => route.fulfill({ json: astraV2Fixture() }));
    await page.goto(`http://127.0.0.1:${server.address().port}/backtest-results.html`, { waitUntil: 'load' });
    await ready(page);
    assert.deepEqual(errors, [], 'the page must open without a script error');

    // The status line names both as present rather than awaiting.
    assert.match(await page.locator('#brStatus').innerText(),
      /the direction-filtered pass is present, Astra V2's results are present\./);

    // 01: the direction-filtered cards carry the fixture's own figures, filed apart from the standalone cards.
    const overview = await bodyText(page, 'brOverviewBody');
    assert.match(overview, /DIRECTION-FILTERED · TRADES · L2L FILLED \(FULL 5R \/ HALF 3R\) 7 \/ 7/);
    assert.match(overview, /50\.00 % \/ 50\.00 %/);
    assert.match(overview, /\+1\.2345 \/ \+1\.2345/);
    assert.match(overview, /direction-filtered pass \(armed direction the morning's own call by call_direction_only\)/);

    // 02: the side-by-side table gains a published Astra V2 column, and the rows table its figures.
    const comparisonRows = (await page.locator('#brComparisonBody table').first().locator('tbody tr').allInnerTexts()).map(flat);
    assert.equal(comparisonRows.length, 3);
    assert.match(comparisonRows[2], /Astra V2 \(fixture-model\)/);
    assert.match(comparisonRows[2], /19 of 20 63\.16 % 41\.03 % 1 \$0\.310000 for 1 request/);
    const sideBySide = page.locator('#brComparisonBody table').nth(1);
    assert.match(flat(await sideBySide.locator('thead').innerText()), /ASTRA V2 \(FIXTURE-MODEL\)/);
    const sideRows = (await sideBySide.locator('tbody tr').allInnerTexts()).map(flat);
    assert.match(sideRows.find(row => row.startsWith('DXY accuracy')), /63\.16 %/);
    assert.match(sideRows.find(row => row.startsWith('Trade answer')), /would trade 5 of 20/);
    assert.match(sideRows.find(row => row.startsWith('Cost of the run')), /\$0\.310000 for 1 request\(s\)/);
    assert.match(await bodyText(page, 'brComparisonBody'), /Astra V2's figures are read from data\/usd-layer1-inputs\/usd-llm-challenger-v2-results-v1\.json \(built 2026-12-28\)/);

    // 03: the V2 column of the markets table reads from the published results.
    const marketRows = (await page.locator('#brMarketsBody tbody tr').allInnerTexts()).map(flat);
    assert.match(marketRows[0], /19 scored · 63\.16 % \(published\)/);
    assert.match(marketRows[1], /19 scored · 57\.89 % \(published\)/);
    assert.match(marketRows[2], /not scored in the published results/);

    // 04: the direction-filtered rows are run rows in their own pass, and the standalone rows are untouched. The
    // fixture carries no `standalone` source, so the two expanded-grid rows have nothing to read and say so.
    const strategyRows = (await page.locator('#brStrategiesBody table').first().locator('tbody tr').allInnerTexts()).map(flat);
    assert.equal(strategyRows.length, 22, 'two archived rules x five rows, two direction-filtered rules x five rows, two expanded rows with no source');
    assert.match(strategyRows[0], /Standalone Full L2L 5R · pooled, four markets RUN 41 sessions 129 122/);
    assert.match(strategyRows.find(row => row.startsWith('Direction-filtered Full L2L 5R · pooled, four markets')),
      /RUN 41 sessions 8 7 \(3 target, 3 stop, 1 open, 1 never filled\) 50\.00 % \+1\.2345 2\.5000 R \(2\.04 %\) direction-filtered pass: Fixture/);
    assert.match(await bodyText(page, 'brStrategiesBody'),
      /Direction-filtered pass, read from data\/usd-layer1-inputs\/usd-25f-v12-direction-filtered-l2l-v1\.json/);

    // 05: every chart carries four series - the two standalone rules and the two direction-filtered ones.
    assert.equal(await page.locator('#brCurvesBody svg').count(), 5);
    assert.equal(await page.locator('#brCurvesBody svg path').count(), 20);
    assert.match(await bodyText(page, 'brCurvesBody'), /Full L2L 5R \(direction-filtered\): 7 trades, net \+1\.2345 R/);

    // 06: the gallery and the examples both read the filtered paths as their own pass.
    assert.match(await bodyText(page, 'brGalleryBody'), /508 trades match the filters; the newest are shown first\./);
    const exampleRows = (await page.locator('#brExamplesBody tbody tr').allInnerTexts()).map(flat);
    assert.equal(exampleRows.length, 16, 'two passes x two rules x four markets');
    assert.match(exampleRows[0], /^EUR\/USD Standalone Full L2L 5R/);
    assert.match(exampleRows.find(row => row.startsWith('EUR/USD Direction-filtered Full L2L 5R')),
      /Direction-filtered Full L2L 5R \(pass\)/);
  } finally {
    await browser.close();
    server.close();
  }
});

test('the filters narrow every section and never invent a figure for a selection that has none', async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    await page.goto(`http://127.0.0.1:${server.address().port}/backtest-results.html`, { waitUntil: 'load' });
    await ready(page);
    const mainStrategies = () => page.locator('#brStrategiesBody table').first().locator('tbody tr');

    // The dataset filter offers one version and says so: nothing is hidden under another version's name.
    assert.deepEqual(await page.locator('#brDataset option').allInnerTexts(), ['12 · seal h1-v12 (the only version published)']);

    // Market: one market narrows the markets table, the strategy rows, the charts and the gallery together.
    await page.selectOption('#brMarket', 'EURUSD');
    assert.equal(await page.locator('#brMarketsBody tbody tr').count(), 1);
    assert.match(flat(await page.locator('#brMarketsBody tbody tr').first().innerText()), /^EUR\/USD 46\.38 %/);
    assert.equal(await mainStrategies().count(), 6, 'six strategies, one row each, with the four markets narrowed to one');
    assert.equal(await page.locator('#brCurvesBody svg').count(), 1);
    assert.equal(await page.locator('#brGalleryBody .br-trade').count(), 18);
    assert.match(await bodyText(page, 'brOverviewBody'), /DIRECTIONAL ACCURACY · ENGINE · EUR\/USD 46\.38 %/);

    // DXY has an accuracy and no L2L row: every L2L surface says so instead of borrowing a figure.
    await page.selectOption('#brMarket', 'DXY');
    assert.match(flat(await page.locator('#brMarketsBody tbody tr').first().innerText()), /no L2L row · DXY is the benchmark/);
    assert.match(await bodyText(page, 'brStrategiesBody'), /DXY is the directional benchmark and not one of the four traded lanes/);
    assert.match(await bodyText(page, 'brCurvesBody'), /DXY has no L2L curve/);
    assert.match(await bodyText(page, 'brGalleryBody'), /DXY has no L2L trade to replay/);
    assert.match(await bodyText(page, 'brOverviewBody'), /no L2L row/);
    await page.selectOption('#brMarket', 'all');

    // Engine: an Astra selection drops the engine's own figures and says what is not there.
    await page.selectOption('#brEngine', 'astra_v1');
    assert.equal(await page.locator('#brComparisonBody table').first().locator('tbody tr').count(), 1);
    assert.match(await bodyText(page, 'brOverviewBody'), /L2L TRADES, WIN RATE, NET R AND DRAWDOWN no L2L for this engine/);
    assert.deepEqual((await page.locator('#brMarketsBody thead').innerText()).replace(/\s+/g, ' ').trim(), 'MARKET ASTRA V1, TWENTY-MORNING DIAGNOSTIC');
    assert.match(await bodyText(page, 'brStrategiesBody'), /Neither Astra analysis has an L2L result/);
    assert.match(await bodyText(page, 'brCurvesBody'), /There is no equity curve for either Astra analysis/);
    assert.match(await bodyText(page, 'brGalleryBody'), /No trades are replayed for either Astra analysis/);

    await page.selectOption('#brEngine', 'astra_v2');
    const v2Row = flat(await page.locator('#brComparisonBody table').first().locator('tbody tr').first().innerText());
    assert.match(v2Row, /^Astra V2 \(gpt-6\.3-astra\)/);
    assert.match(v2Row, /47 of 64 34\.04 % 22\.17 % 17 \$1\.059764 for 1 request/);
    assert.match(await bodyText(page, 'brCaveats'), /Astra V2's results are read from data\/usd-layer1-inputs\/usd-llm-challenger-v2-results-v1\.json/);
    assert.match(await bodyText(page, 'brOverviewBody'), /DIRECTIONAL ACCURACY · ASTRA V2 · DXY 34\.04 %/);
    await page.selectOption('#brEngine', 'all');

    // Strategy: a direction-filtered selection reads its own pass and never borrows the standalone figures.
    await page.selectOption('#brStrategy', 'direction_filtered_full_5r');
    const filtered = flat(await mainStrategies().first().innerText());
    assert.match(filtered, /^Direction-filtered Full L2L 5R · pooled, four markets RUN 109 sessions 375 345/);
    assert.equal(await mainStrategies().count(), 5, 'pooled plus the four markets of its own pass');
    assert.match(await bodyText(page, 'brCurvesBody'), /Full L2L 5R \(direction-filtered\): 345 trades, net \+29\.3742 R/);
    assert.match(await bodyText(page, 'brGalleryBody'), /trade.* match the filters; the newest are shown first\./);
    assert.match(await bodyText(page, 'brOverviewBody'), /345 Filled orders, with target, stop and open together/);

    // One expanded-grid rule: it reads its own source and says which scope it is on.
    await page.selectOption('#brStrategy', 'standalone_full_5r_expanded');
    const expanded = flat(await mainStrategies().first().innerText());
    assert.match(expanded, /^Standalone Full L2L 5R · expanded fixed grid · pooled, four markets RUN 521 sessions 1826 1712/);
    assert.match(await bodyText(page, 'brOverviewBody'), /1712 Filled orders, with target, stop and open together/);
    assert.match(await bodyText(page, 'brOverviewBody'), /retrospective fixed-grid reconstruction before 2026-10-05/);
    assert.match(await bodyText(page, 'brCurvesBody'), /Full L2L 5R \(expanded grid\): 1712 trades, net −180\.8295 R/);

    // One standalone rule: only its own curve is drawn and its own figures are shown.
    await page.selectOption('#brStrategy', 'standalone_half_3r');
    assert.equal(await page.locator('#brCurvesBody svg path').count(), 5, 'one rule on each of the five charts');
    assert.match(await bodyText(page, 'brOverviewBody'), /132/, 'the half-grid filled trades');
    assert.match(await bodyText(page, 'brStrategiesBody'), /Standalone Half L2L 3R/);
    assert.equal(await page.locator('#brStrategiesBody table').first().locator('tbody tr').count(), 5, 'pooled plus the four markets, and no not-run row for a standalone selection');
  } finally {
    await browser.close();
    server.close();
  }
});

// The two optional artefacts are absent on this commit, and the page is built to consume them without any change to
// its structure. These tests serve a fixture at each URL through the browser's own routing, so the path that will
// read the real direction-filtered pass and the real Astra V2 results is the path that is exercised here.
function directionFilteredFixture() {
  const phase22 = JSON.parse(fs.readFileSync(
    path.join(ROOT, 'data/usd-layer1-inputs/usd-25f-v12-phase22-execution-results-v1.json'), 'utf8'));
  const source = JSON.parse(JSON.stringify(phase22.l2l_simulation.sources[0]));
  source.role = 'primary';
  source.label = 'Fixture direction-filtered five-minute tapes';
  ['documented_reclaim_5r', 'documented_reclaim_3r'].forEach((rule) => {
    Object.assign(source.rules[rule].pooled, {
      orders: 8, filled: 7, target: 3, stop: 3, open: 1, no_fill: 1,
      win_rate_pct: 50, r_net_total: 1.2345, max_drawdown_r: 2.5, max_drawdown_pct: 2.04
    });
  });
  return {
    schema_version: 'usd-25f-v12-direction-filtered-l2l-v1', built_on: '2026-12-28', research_only: true,
    direction_filter: { armed_direction: "the morning's own call", rule: 'call_direction_only', note: 'fixture only' },
    sources: [source]
  };
}

function astraV2Fixture() {
  return {
    schema_version: 'usd-llm-challenger-v2-results-v1', built_on: '2026-12-28', research_only: true,
    status: 'published', purpose: 'a fixture for the awaiting page',
    sample: { mornings: 20, frame_mornings: 521, seed: 'fixture' },
    engines: [{
      id: 'astra_v2', label: 'Astra V2 (fixture-model)', model: 'fixture-model',
      dxy: { benchmark: 'DXY.cash', calls: 20, scored: 19, hit: 12, miss: 7, no_call: 1,
        accuracy_pct: 63.16, wilson_lower_95_pct: 41.03 },
      other_benchmarks: [{ market: 'EURUSD', scored: 19, accuracy_pct: 57.89 }],
      answers: { BULLISH: 10, BEARISH: 9, NO_CALL: 1, trade_yes: 5 },
      cost: { total_usd: 0.31, requests: 1 },
      execution: { execution_id: 9001, n8n_workflow_id: 'fixture-workflow' }
    }],
    l2l: null, limits: ['fixture only'], not_claimed: ['fixture only']
  };
}

test('the trade replay gallery narrows by outcome and pages in batches, and every card is a real path', async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    await page.goto(`http://127.0.0.1:${server.address().port}/backtest-results.html`, { waitUntil: 'load' });
    await ready(page);
    const cards = () => page.locator('#brGalleryBody .br-trade');

    // The gallery counts the paths the artefacts publish: 254 on the archived 41-session ladder, 4251 on the expanded
    // grid (standalone and direction-filtered), 4505 together.
    assert.match(await bodyText(page, 'brGalleryBody'), /4505 trades match the filters; the newest are shown first\./);
    assert.equal(await cards().count(), 18, 'the first page is eighteen cards');

    // Targets only: the chip narrows the same list, the count follows, and every card is a target.
    await page.click('[data-br-outcome="target"]');
    assert.match(await bodyText(page, 'brGalleryBody'), /746 trades match the filters; the newest are shown first\./);
    for (const className of await cards().evaluateAll(nodes => nodes.map(node => node.className))) {
      assert.match(className, /is-target/, 'a target chip must leave only targets');
    }
    assert.equal(await page.locator('[data-br-outcome="target"]').getAttribute('aria-pressed'), 'true');

    // Paging adds the next batch rather than replacing the first. The pager is the gallery's own: section 09 carries a
    // pager of its own on the same attribute, so every selector here stays inside the gallery.
    await page.click('#brGalleryBody [data-br-more="true"]');
    assert.equal(await cards().count(), 36, 'the next eighteen are added');
    await page.click('#brGalleryBody [data-br-more="true"]');
    assert.equal(await cards().count(), 54, 'each click adds eighteen more');
    assert.equal(await page.locator('#brGalleryBody [data-br-more="true"]').count(), 1,
      'the list is not whole yet: 746 targets remain filtered');
    assert.equal(await page.locator('#brStandaloneLayer1Body [data-br-more="true"]').count(), 1,
      'section 09 keeps its own session pager and it is untouched by the gallery');

    // Stops only, and then open: the class on the card is the outcome the artefact states.
    await page.click('[data-br-outcome="stop"]');
    assert.match(await bodyText(page, 'brGalleryBody'), /3344 trades match the filters/);
    await page.click('[data-br-outcome="open"]');
    assert.match(await bodyText(page, 'brGalleryBody'), /415 trades match the filters/);
    for (const className of await cards().evaluateAll(nodes => nodes.map(node => node.className))) {
      assert.match(className, /is-open/, 'an open trade is neither a win nor a loss');
    }
    assert.match(flat(await cards().first().innerText()), /Outcome open · /);

    // A filter change resets the outcome chip, so a reader is never left on a stale slice.
    await page.click('[data-br-outcome="stop"]');
    await page.selectOption('#brMarket', 'XAUUSD');
    assert.equal(await page.locator('[data-br-outcome="all"]').getAttribute('aria-pressed'), 'true');
    assert.match(await bodyText(page, 'brGalleryBody'), /\d+ trades match the filters/);
    for (const label of await cards().evaluateAll(nodes => nodes.map(node => node.querySelector('h3').textContent))) {
      assert.match(label, /Gold \(XAU\/USD\)/, 'the market filter must reach the gallery');
    }
  } finally {
    await browser.close();
    server.close();
  }
});

test('section 07 opens a morning onto its 25 register rows, and says in words what is published for Astra V2', async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    await page.goto(`http://127.0.0.1:${server.address().port}/backtest-results.html`, { waitUntil: 'load' });
    await ready(page);
    const rows = page.locator('#brSessionEvidenceBody [data-br-evidence-row]');

    // The baseline's own row: the band is the frozen lookup's, and the 25 register rows open beneath it in the
    // published factor audit's own words.
    const firstToggle = rows.first().locator('[data-br-evidence-toggle]');
    assert.equal(flat(await firstToggle.innerText()), 'Show the 25 factors');
    await firstToggle.click();
    const detail = flat(await page.locator('#brSessionEvidenceBody [data-br-evidence-detail]').first().innerText());
    assert.match(detail, /^THE INPUTS BEHIND THE 2026-11-30 MORNING/i);
    assert.match(detail, /Input counts: 16 available · 6 missing · 1 older but valid · 2 rejected as stale\./);
    assert.equal(await page.locator('#brSessionEvidenceBody [data-br-evidence-detail] tbody tr').count(), 25,
      'the 25-factor register, one row per factor');
    assert.equal(await page.locator('#brSessionEvidenceBody [data-br-evidence-detail] tbody tr.is-muted').count(), 0,
      'the published audit fills every register row');
    const factorCells = await page.locator('#brSessionEvidenceBody [data-br-evidence-detail] tbody tr')
      .evaluateAll(nodes => nodes.map(node => Array.from(node.children).map(child => child.textContent.trim())));
    factorCells.forEach((cell) => {
      assert.match(cell[0], /^F\d+$/, "the register codes are the artefact's own");
      assert.ok(['FRESH', 'OLDER_BUT_VALID', 'STALE', 'MISSING', 'UNAVAILABLE', 'CONTEXT_ONLY_NO_FIELD', 'CONTEXT_IN_FORCE']
        .includes(cell[5]), `the freshness column is the audit's own class, not a word this page invented: ${cell[5]}`);
      assert.match(cell[6], /^-?\d+\.\d{4}$|^[A-Z][A-Z0-9_]*(:.*)?$/,
        "a factor's contribution is the audit's own number or its own reason, never a value this page computed");
    });
    assert.match(detail,
      /The freshness column is the factor-level audit's own class for the morning: FRESH, OLDER_BUT_VALID, STALE, MISSING, UNAVAILABLE, CONTEXT_ONLY_NO_FIELD and CONTEXT_IN_FORCE are its words/);
    // A trade-and-outcome filter narrows the same list: the mornings the gate allowed, and no row left open that the
    // filter no longer shows.
    await page.selectOption('#brEvidenceOutcome', 'status:allowed');
    assert.equal(await page.locator('[data-br-evidence-count]').getAttribute('data-br-evidence-count'), '17',
      'the mornings the gate allowed, and no others');
    assert.equal(await page.locator('#brSessionEvidenceBody [data-br-evidence-detail]').count(), 0,
      'the open morning is not in the filtered set, so nothing stays open');

    // Astra V2 on its own model: its own band, labelled as self-reported, and no outcome, score or gate figure
    // borrowed from the baseline.
    await page.selectOption('#brEvidenceModel', 'astra_v2');
    assert.equal(await page.locator('[data-br-evidence-count]').getAttribute('data-br-evidence-count'), '64',
      "Astra V2's own sample of mornings, not the baseline's 521");
    const cells = await page.locator('#brSessionEvidenceBody [data-br-evidence-row]')
      .evaluateAll(nodes => nodes.map(node => Array.from(node.children).map(child => child.textContent.trim())));
    assert.equal(cells.length, 24, 'Astra V2 pages in the same batches');
    for (const cell of cells) {
      assert.match(cell[0], /^20\d\d-\d\d-\d\d$/, 'the morning itself');
      assert.equal(cell[1], 'Independent Astra analysis · V2');
      assert.equal(cell[2], 'DXY (the benchmark)');
      assert.equal(cell[4], '\u2014', 'Astra V2 publishes no net score, so the cell carries none');
      assert.match(cell[5], /^(band [1-4], as its own answer states it: no calibration is published for this model, so it is never read as a probability|no band)$/,
        'a band is either its own self-reported one, named as such, or none at all');
      assert.equal(cell[8], 'Not published for this model', 'no outcome cell is borrowed from the baseline');
    }
    await rows.first().locator('[data-br-evidence-toggle]').click();
    const v2Detail = flat(await page.locator('#brSessionEvidenceBody [data-br-evidence-detail]').first().innerText());
    assert.match(v2Detail, /The factors its own answer names: /, "V2's own key factors are printed as its export states them");
    assert.match(v2Detail, /Its own rationale: /);
  } finally {
    await browser.close();
    server.close();
  }
});

// The per-morning replay is not committed on this branch either, so it is served here at its contracted URL: this is
// the path section 07 takes when the Data Gatherer publishes one, and it is drawn only after the artefact proves it
// belongs to the sealed dataset the page already reads.
function replayFixture() {
  const executable = JSON.parse(fs.readFileSync(
    path.join(ROOT, 'data/usd-layer1-inputs/usd-25f-intended-executable-v12.json'), 'utf8'));
  const sample = JSON.parse(fs.readFileSync(
    path.join(ROOT, 'data/usd-layer1-inputs/usd-llm-challenger-v1-diagnostic-v1.json'), 'utf8')).sample;
  const markets = ['DXY', 'EURUSD', 'XAUUSD', 'NAS100', 'BTCUSD'];
  return {
    schema_version: 'usd-l1-research-led-replay-v1', built_on: '2026-12-27', research_only: true,
    provenance: {
      sealed_dataset: {
        seal_id: sample.seal_id, set_sha256: sample.set_sha256, dataset_version: sample.dataset_version,
        sessions: sample.window.sessions,
        sha256: '4b07ff268498e8daa138c681ccd891bea2e88d701204a250792810883fdea4df'
      }
    },
    per_session: executable.per_session.map((session) => {
      const outcomes = {};
      const word = session.direction === 'NO_CALL' ? 'no_call' : (session.outcome === 'allowed' ? 'hit' : 'flat');
      markets.forEach((market) => { outcomes[market] = { A: word, B: 'no_call' }; });
      return {
        date: session.date, gate: session.gate,
        A: { direction: session.direction, band: session.band, outcome: session.outcome,
          usable_signals: session.usable_signals, usable_families: session.usable_families,
          net_score: session.net_score, trade: session.outcome === 'allowed' },
        B: { direction: 'NO_CALL', status: 'ABSTAIN_INTEGRITY', band: null },
        outcomes: outcomes
      };
    })
  };
}

test('section 07 fills the outcome cell from a validated per-morning replay, and nothing from one that is not this sealed dataset', async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/usd-l1-research-led-replay-v1.json', route => route.fulfill({ json: replayFixture() }));
    await page.goto(`http://127.0.0.1:${server.address().port}/backtest-results.html`, { waitUntil: 'load' });
    await ready(page);
    assert.deepEqual(errors, [], 'the page must open without a script error');

    const evidence = await bodyText(page, 'brSessionEvidenceBody');
    assert.deepEqual(await page.locator('#brSessionEvidenceBody .br-pill').allTextContents(), ['Validated', 'Validated'],
      'the replay validated, and the published factor audit with it: it pins the same seal file');
    assert.match(evidence,
      /Read from data\/usd-layer1-inputs\/usd-l1-research-led-replay-v1\.json\. It states the sealed dataset this page reads and the 521 mornings of the sealed record, so its rows are drawn below\./);
    assert.match(evidence,
      /Per-morning outcomes published in the validated replay: 521 of 585 rows carry an outcome cell · the 64 Astra V2 rows carry none: the replay scores the baseline's own call, and V2's export publishes no per-morning market outcome/);
    assert.equal(/Awaiting the per-morning replay/.test(evidence), false,
      'a validated replay fills every baseline row');
    assert.match(evidence, /Input counts and factor rows published in the validated audit: 25 factor rows per morning/);

    const outcomes = await page.locator('#brSessionEvidenceBody [data-br-evidence-row]')
      .evaluateAll(nodes => nodes.map(node => node.children[8].textContent.trim()));
    assert.equal(outcomes.length, 24);
    outcomes.forEach((word) => {
      assert.ok(['Correct', 'Incorrect', 'Flat (inside the frozen band)', 'No call', 'Unscorable (no outcome)']
        .indexOf(word) >= 0, `the outcome cell is the replay's own word, not a figure the page computed: ${word}`);
    });

    // The same URL serving a replay sealed over a different dataset: the artefact is named, its problem is printed,
    // and every outcome cell goes back to the awaiting wording rather than to a figure from it.
    const stale = replayFixture();
    stale.provenance.sealed_dataset.set_sha256 = 'a'.repeat(64);
    await page.unroute('**/usd-l1-research-led-replay-v1.json');
    await page.route('**/usd-l1-research-led-replay-v1.json', route => route.fulfill({ json: stale }));
    await page.reload({ waitUntil: 'load' });
    await ready(page);
    assert.deepEqual(await page.locator('#brSessionEvidenceBody .br-pill').allTextContents(), ['Rejected', 'Validated'],
      'a replay sealed over another dataset is refused; the audit, which pins the same seal file, still validates');
    const rejected = await bodyText(page, 'brSessionEvidenceBody');
    assert.match(rejected,
      /Published at data\/usd-layer1-inputs\/usd-l1-research-led-replay-v1\.json but not usable, so nothing from it is drawn/);
    assert.match(rejected,
      /the replay's sealed dataset \(h1-v12 · aaaaaaaaaaaa\) is not the sealed dataset this page reads \(h1-v12 · e457c60e2a79\)/);
    assert.match(rejected,
      /Per-morning outcomes awaiting data\/usd-layer1-inputs\/usd-l1-research-led-replay-v1\.json/);
    assert.equal(/Awaiting the per-morning replay/.test(rejected), true,
      'no outcome is drawn from a replay the page cannot stand behind');
  } finally {
    await browser.close();
    server.close();
  }
});

test('section 08 draws the four-engine comparison from the published artefact and the shared summary', async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/backtest-results.html`, { waitUntil: 'load' });
    await ready(page);
    assert.deepEqual(errors, [], 'the page must open without a script error');

    const headline = await bodyText(page, 'brFourEngineBody');
    assert.match(headline, /PUBLISHED · 2026-12-28 · 18 checks passed on load/);
    assert.match(headline,
      /The shared comparison summary at data\/usd-layer1-inputs\/usd-l1-four-engine-comparison-summary-v1\.json \(built 2026-12-28\) carries these very rows: 1035 directional rows and 848 execution rows, the same rows the comparative evidence PDF reads\./);
    assert.match(headline, /Comparison artefact sha256 fb91657fff061eac1892912bb6a840dead65fe2f5c722aba517ce4516f87f5a3\./);
    assert.match(headline, /The reviewed comparative evidence PDF is not published yet at docs\/research\/usd-session\/comparative\/USD_L1_FOUR_ENGINE_COMPARISON_20261228\.pdf\./);
    assert.match(headline, /The Data Gatherer's written report . carries the same figures this table does\./);

    const directional = page.locator('#brFourEngineBody table').first();
    assert.deepEqual((await directional.locator('thead th').allInnerTexts()).map(flat), [
      'ENGINE', 'MARKET', 'MORNINGS IN FRAME', 'MORNINGS WITH A RECORD', 'DIRECTIONAL CALLS', 'SCORED (DENOMINATOR)',
      'HIT', 'MISS', 'FLAT (INSIDE THE BAND)', 'NO OUTCOME', 'DIRECTIONAL ACCURACY', 'WILSON LOWER 95 %',
      'TRADE-APPROVED MORNINGS'
    ]);
    const rows = (await directional.locator('tbody tr').allInnerTexts()).map(flat);
    assert.deepEqual(rows, [
      'Equal-Weighted Programmatic Baseline DXY 521 521 109 84 37 47 18 7 44.05 % 33.92 % 17',
      'Research-led candidate v0.2.1 DXY 521 521 196 140 70 70 40 16 50.00 % 41.83 % 189',
      'Live USD Layer 1 24H DXY 521 521 507 364 184 180 94 49 50.55 % 45.43 % 507',
      'Astra run 8310 DXY 521 88 69 64 27 37 2 3 42.19 % 30.87 % 26',
      'Astra run 8308 DXY 521 64 47 47 16 31 0 0 34.04 % 22.17 % 13'
    ]);
    // The market filter reaches the table; DXY carries no L2L row and the page says so rather than inventing one.
    await page.selectOption('#brCmpMarket', 'all');
    assert.equal(await page.locator('#brFourEngineBody table').first().locator('tbody tr').count(), 25,
      'five arms x five markets, each on its own denominator');
    const execution = page.locator('#brFourEngineBody table').nth(1);
    assert.deepEqual((await execution.locator('thead th').allInnerTexts()).map(flat), [
      'ENGINE', 'MARKET', 'ORDERS (DENOMINATOR)', 'FILLED', 'WINNING (TARGET)', 'LOSING (STOP)', 'OPEN',
      'UNFILLED (NO FILL)', 'RESOLVED', 'EXECUTION WIN RATE', 'NET R', 'MAX DRAWDOWN R', 'MAX DRAWDOWN %'
    ]);
    const execRows = (await execution.locator('tbody tr').allInnerTexts()).map(flat);
    assert.equal(execRows.length, 25, 'five arms x four L2L markets plus the pooled row each');
    [
      'Equal-Weighted Programmatic Baseline Four markets (pooled) 185 170 26 119 25 15 145 17.93 % +37.6378 +19.4783 14.37 %',
      'Equal-Weighted Programmatic Baseline EUR/USD 55 49 8 36 5 6 44 18.18 % +8.7150 +8.0000 7.05 %',
      'Live USD Layer 1 24H Four markets (pooled) 863 818 77 619 122 45 696 11.06 % -109.0835 +109.0835 109.08 %',
      'Astra run 8310 Four markets (pooled) 132 121 6 93 22 11 99 6.06 % -47.1961 +50.0813 49.10 %'
    ].forEach((row) => assert.ok(execRows.includes(row), row));

    // The direction and conviction-band filters count the artefact's own per-morning cells: the published 54 bullish
    // calls of the baseline, and the 15 calls of band 1, add back up to the published 109.
    await page.selectOption('#brCmpDirection', 'BULLISH');
    const bullish = (await page.locator('#brFourEngineBody table').first().locator('tbody tr').allInnerTexts()).map(flat);
    assert.match(bullish[0], /^Equal-Weighted Programmatic Baseline DXY 521 521 54 40 17 23 9 5 42\.50 % 28\.51 % 10$/);
    assert.match(flat(await page.locator('#brFourEngineBody').innerText()),
      /Direction and conviction-band rows are counted from the artefact's own per-morning records/);
    await page.selectOption('#brCmpDirection', 'all');
    await page.selectOption('#brCmpEngine', 'baseline_A');
    await page.selectOption('#brCmpBand', '1');
    const bandOne = (await page.locator('#brFourEngineBody table').first().locator('tbody tr').allInnerTexts()).map(flat);
    assert.match(bandOne[0], /^Equal-Weighted Programmatic Baseline DXY 521 521 15 13 7 6 2 0 53\.85 % 29\.14 % 0$/);

    // One of the ten 32/32 cohorts: its own 32 mornings on its own market, and no L2L aggregate for a cohort cell.
    await page.selectOption('#brCmpBand', 'all');
    await page.selectOption('#brCmpEngine', 'all');
    await page.selectOption('#brCmpCohort', 'DXY|hit');
    const cohortRows = (await page.locator('#brFourEngineBody table').first().locator('tbody tr').allInnerTexts()).map(flat);
    assert.equal(cohortRows[0], 'Equal-Weighted Programmatic Baseline DXY 32 32 32 32 32 0 0 0 100.00 % 89.28 % 3');
    assert.match(flat(await page.locator('#brFourEngineBody').innerText()),
      /The artefact draws the ten 32\/32 cohorts on the directional calls and publishes no L2L aggregate for them/);
  } finally {
    await browser.close();
    server.close();
  }
});

test('section 08 links the reviewed PDF prominently the moment it is published, and never invents one', async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const pdfUrl = /docs\/research\/usd-session\/comparative\/USD_L1_FOUR_ENGINE_COMPARISON_20261228\.pdf$/;
    await page.route('**/USD_L1_FOUR_ENGINE_COMPARISON_20261228.pdf', route => route.fulfill({
      status: 200, contentType: 'application/pdf', body: '%PDF-1.4 fixture'
    }));
    await page.goto(`http://127.0.0.1:${server.address().port}/backtest-results.html`, { waitUntil: 'load' });
    await ready(page);
    const links = page.locator('#brFourEngineBody .br-compare-pdf a');
    assert.equal(await links.count(), 1, 'one prominent link, and it is the PDF');
    assert.equal(flat(await links.innerText()), 'Four-engine comparative evidence · reviewed PDF ↗');
    assert.match(await links.getAttribute('href'), /^docs\/research\/usd-session\/comparative\/USD_L1_FOUR_ENGINE_COMPARISON_20261228\.pdf$/);
    assert.match(flat(await page.locator('#brFourEngineBody .br-compare-pdf').innerText()),
      /^Four-engine comparative evidence · reviewed PDF ↗$/);
    assert.equal(/not published yet/.test(await bodyText(page, 'brFourEngineBody')), false);
    // The written report stays one link away in the sources table whatever the PDF's state.
    const sources = flat(await page.locator('#brSourcesBody').textContent());
    assert.match(sources, /data\/usd-layer1-inputs\/usd-l1-four-engine-comparison-v1\.json/);
    assert.match(sources, /the reviewed four-engine comparative evidence PDF, linked from section 08/);
    assert.equal(pdfUrl.test(await links.getAttribute('href')), true);
  } finally {
    await browser.close();
    server.close();
  }
});

test('sections 15 to 17 print the first reading beside its live-rule revision, the direction tables and the limits', async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) errors.push(message.text());
    });
    await page.goto(`http://127.0.0.1:${server.address().port}/backtest-results.html`, { waitUntil: 'load' });
    await ready(page);
    await page.waitForFunction(() => {
      const host = document.getElementById('brLiveRulesStatusBody');
      return !!host && host.children.length > 0;
    }, null, { timeout: 20000 });
    assert.deepEqual(errors, [], 'the page must open without a script error');

    // Section 15: the four revised headline figures, with the first reading still printed beside them.
    const v2 = await bodyText(page, 'brLiveRulesV2Body');
    assert.match(v2, /\+25\.9474 R/, 'the Full 5R model-approved revision');
    assert.match(v2, /\+17\.3245 R/, 'the Half 3R model-approved revision');
    assert.match(v2, /-65\.4326 R/, 'the Full 5R predicted-direction revision');
    assert.match(v2, /-44\.9683 R/, 'the Half 3R predicted-direction revision');
    assert.match(v2, /\+49\.4789/, 'the first reading of the headline condition is kept as history');
    assert.match(v2, /First reading \(v1, kept as history\)/);
    assert.match(v2, /Live-rule revision \(v2\)/);
    assert.match(v2, /ORDERS FILLED TRADES POSITIVE R OUTCOMES NEGATIVE R OUTCOMES/, 'the plain-English columns');
    assert.match(v2, /WIN RATE REALISED REWARD-TO-RISK NET R DRAWDOWN \(R\)/);
    assert.match(v2, /Change, revised minus first/, 'the change is the revision less the first reading');
    assert.equal(/NaN|\[object /.test(v2), false);

    // Section 16: the session, the horizon split and the 270-of-270 check.
    const direction = await bodyText(page, 'brLiveRulesDirectionBody');
    assert.match(direction, /270 of 270 pairs move against each other/);
    assert.match(direction, /270 of 270 scored pairs inverse, 0 same direction|270 of 270/);
    assert.match(direction, /The four UK clock changes inside the window/);
    assert.match(direction, /Monday to Thursday against the weekend hold/);
    assert.match(direction, /One denominator per market/, 'the common basis is printed and named');
    assert.match(direction, /No band is harmonised across models/);
    assert.equal(/NaN|\[object /.test(direction), false);

    // Section 17: what was read, the checks re-run on load and the records' own limits.
    const status = await bodyText(page, 'brLiveRulesStatusBody');
    assert.match(status, /28 reconciliations re-derived in the browser from these two files/);
    // The check list sits inside a closed disclosure, so it is read from its text rather than its inner text.
    const statusDetails = flat(await page.locator('#brLiveRulesStatusBody details').textContent());
    assert.match(statusDetails, /All 28 pass\./);
    assert.match(statusDetails, /directions_native_bands_sum_to_the_calls/, 'the checks are listed by name');
    assert.match(status, /usd-l1-astra-headline-reconciliation-v1\.json/);
    assert.match(status, /usd-l1-direction-tables-live-v1\.json/);
    assert.match(status, /no model is selected/);
    assert.match(status, /No price path, no candle and no historical tape/);
  } finally {
    await browser.close();
    server.close();
  }
});

test('section 18 prints the decisive finding, the three comparisons and the unique trading mornings behind Astra\'s fills', async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) errors.push(message.text());
    });
    await page.goto(`http://127.0.0.1:${server.address().port}/backtest-results.html`, { waitUntil: 'load' });
    await ready(page);
    await page.waitForFunction(() => {
      const host = document.getElementById('brModelComparisonStatusBody');
      return !!host && host.children.length > 0;
    }, null, { timeout: 20000 });
    assert.deepEqual(errors, [], 'the page must open without a script error');

    // The decisive finding, first in the section, and the two Astra books it names.
    const body = await bodyText(page, 'brModelComparisonBody');
    assert.match(body, /\+25\.9474 R/, 'the Full 5R Astra book on the 26 mornings');
    assert.match(body, /\+17\.3245 R/, 'the Half 3R Astra book on the 26 mornings');
    assert.match(body, /26 of 26 agree/, 'A, C and D call the same side on all 26 mornings');
    assert.match(body, /identical directions and generated identical revised v2 trade outcomes/i);
    assert.match(body, /associated with Astra's selection of trading days, not with superior directional/i);
    assert.match(body, /182 orders, 129 fills and \+25\.9474 R on Full 5R/);
    assert.match(body, /459 orders, 321 fills and \+17\.3245 R on Half 3R/);

    // The three comparisons, each with Full 5R and Half 3R on their own table, in the accepted column order.
    assert.match(body, /Comparison 1 · all four models across the identical 88 mornings/i);
    assert.match(body, /Comparison 2 · all four models across the identical 26 Astra-selected mornings/i);
    assert.match(body, /Comparison 3 · each model on its own trade-recommended mornings/i);
    assert.match(body, /MODEL ARM MORNINGS IN FRAME APPROVED MORNINGS MORNINGS ARMED MORNINGS FILLED EXIT DATES ORDERS FILLS/);
    assert.match(body, /WIN RATE REALISED REWARD-TO-RISK NET R DRAWDOWN \(R\)/);
    assert.equal(await page.locator('#brModelComparisonBody table').count(), 9,
      'six comparison tables, the agreement, the accuracy and the trading days');
    assert.match(body, /PROVISIONAL/i, 'every Half 3R surface is labelled provisional');
    assert.match(body, /every Half 3R cell is provisional/);
    assert.match(body, /A, C and D call the same side on every one of the 26 dates; B differs on 1 of them/);
    assert.match(body, /182/, 'the Full 5R orders');
    assert.match(body, /116 1481 1034/, 'A on its own 85 mornings, Half 3R: armed, filled, orders, fills');
    assert.match(body, /45\.15/, 'the Wilson lower bound of A on the 88 mornings');
    assert.match(body, /no per-market drawdown is added to it/);
    assert.equal(/NaN|\[object /.test(body), false);

    // The status host: the seal, the frames, the sealed inputs, the checks re-run and the record's own limits.
    const status = await bodyText(page, 'brModelComparisonStatusBody');
    assert.match(status, /23 reconciliations re-derived in the browser from this one file/);
    const details = flat(await page.locator('#brModelComparisonStatusBody details').textContent());
    assert.match(details, /All 23 pass\./);
    assert.match(details, /comparison_astra_26_books_are_identical_for_a_c_and_d/, 'the checks are listed by name');
    assert.match(status, /603ae681d5108205/, 'the seal the package manifest names is printed');
    assert.match(status, /model-comparison-v1\.json/);
    assert.match(status, /tmp\/live-trading-orders\.log/, 'the absent journal is named');
    assert.match(status, /4,114/, 'the disputed figure is named, not confirmed or refuted');
    assert.match(status, /not a verdict on which model is best/);
    assert.match(status, /Half 3R cell is provisional/);
    assert.match(status, /No price path, no candle and no historical tape/);
    assert.equal(/NaN|\[object /.test(status), false);
  } finally {
    await browser.close();
    server.close();
  }
});
