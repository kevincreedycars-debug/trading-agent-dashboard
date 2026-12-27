'use strict';

// Backtest Results is the page that prints the committed backtest artefacts, so this guard opens it the way a
// reader meets it: under the shared bar and rail, over the repository's own server, with JavaScript on. It reads the
// six sections back, holds the twenty-session Astra diagnostic to the words that keep it apart from the engine's
// sealed full-window figures, works every filter, and checks the gallery narrows and pages without inventing a trade.
// It also counts the requests the page makes: its own files, its fonts and the three artefacts, and nothing else.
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

test('the page draws its six sections from the three artefacts, under the shared bar and rail, and asks for nothing else', async () => {
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const errors = [];
    const outside = [];
    const optional = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      // The two optional artefacts are absent on this commit, so the browser logs one 404 for each: that is the
      // awaiting state, not a script error, and the requests below prove both were asked for.
      if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) errors.push(message.text());
    });
    page.on('request', request => {
      const url = new URL(request.url());
      if (!ALLOWED_HOSTS.has(url.hostname)) outside.push(request.url());
      if (/direction-filtered-l2l|challenger-v2-results/.test(url.pathname)) optional.push(url.pathname);
    });

    const response = await page.goto(`http://127.0.0.1:${server.address().port}/backtest-results.html`, { waitUntil: 'load' });
    assert.equal(response.status(), 200);
    await ready(page);
    assert.deepEqual(errors, [], 'the page must open without a script error');
    assert.deepEqual(outside, [], 'the page must fetch nothing outside the repository and its fonts');
    assert.deepEqual(optional.sort(), [
      '/data/usd-layer1-inputs/usd-25f-v12-direction-filtered-l2l-v1.json',
      '/data/usd-layer1-inputs/usd-llm-challenger-v2-results-v1.json'
    ], 'the page asks for both optional artefacts and degrades when they are absent');

    // One bar, one rail, and the rail entry the button on the control room also offers.
    assert.equal(await page.locator('.topbar.site-nav').count(), 1);
    assert.equal(await page.locator('.side-rail.site-nav').count(), 1);
    const railEntry = page.locator('.side-rail nav a.side-rail-link[href="backtest-results.html"]');
    assert.equal(await railEntry.count(), 1, 'the rail must offer the page from itself');
    assert.equal(flat(await railEntry.textContent()), 'View Backtest Results');
    const railBox = await page.locator('.side-rail').boundingBox();
    const mainBox = await page.locator('#backtestResults').boundingBox();
    assert.ok(mainBox.x >= railBox.x + railBox.width - 100, 'the page must sit beside the rail, not under its column');

    // The six sections, in the agreed order, each with its own host filled.
    const headings = (await page.locator('.br-section > h2').allInnerTexts()).map(flat);
    assert.deepEqual(headings, [
      '01 Performance overview', '02 Analysis engine comparison', '03 Market performance',
      '04 Strategy performance', '05 Equity curves', '06 Trade replay gallery'
    ]);
    for (const id of ['brOverviewBody', 'brConditionsBody', 'brMeasuresBody', 'brComparisonBody', 'brMarketsBody',
      'brStrategiesBody', 'brCurvesBody', 'brGalleryBody', 'brExamplesBody']) {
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
    assert.equal(rows.length, 3, 'engine, Astra V1 and the Astra V2 proposal');
    assert.match(rows[0], /USD 25-factor programmatic engine/);
    assert.match(rows[0], /20 of 20 50\.00 % 29\.93 % 0/);
    assert.match(rows[1], /Astra V1 \(gpt-6\.3-astra\)/);
    assert.match(rows[1], /18 of 20 44\.44 % 24\.56 % 2 \(S08, S16\) \$0\.249004 for one request/);
    assert.match(rows[2], /Astra V2/);
    assert.match(rows[2], /nothing paid, nothing built/);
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

    // 04 Strategy performance: two standalone rules, pooled and per market, and the two not-run variants.
    const strategyTable = page.locator('#brStrategiesBody table').first();
    const strategyRows = (await strategyTable.locator('tbody tr').allInnerTexts()).map(flat);
    assert.equal(strategyRows.length, 12, 'two rules x (pooled + four markets) + two not-run rows');
    assert.match(strategyRows[0], /Standalone Full L2L 5R · pooled, four markets RUN 41 sessions 129 122 \(11 target, 95 stop, 16 open, 7 never filled\) 10\.38 % −20\.0430 34\.3244 R \(32\.27 %\)/);
    assert.match(strategyRows[5], /Standalone Half L2L 3R · pooled, four markets RUN 41 sessions 139 132 \(32 target, 96 stop, 4 open, 7 never filled\) 25\.00 % \+3\.1498 13\.9138 R \(12\.09 %\)/);
    assert.match(strategyRows[10], /Direction-filtered Full L2L 5R NOT RUN/);
    assert.match(strategyRows[10], /no direction-filtered L2L pass has been published/);
    const strategies = await bodyText(page, 'brStrategiesBody');
    assert.match(strategies, /version l2l-reclaim-backtest-v1/);
    assert.match(strategies, /Arming is first_per_pair \(owner decision D1\), direction both/);
    assert.match(strategies, /the other 480/);
    assert.match(strategies, /Second source, filed apart and never blended/);
    assert.match(strategies, /127 121 10\.58 % −13\.3074 23\.6045 R \(22\.21 %\)/);

    // 05 Equity curves: the pooled curve and one per market, each carrying both rules.
    assert.equal(await page.locator('#brCurvesBody svg').count(), 5, 'pooled plus four markets');
    assert.equal(await page.locator('#brCurvesBody svg path').count(), 10, 'two rules on each chart');
    const curveText = await bodyText(page, 'brCurvesBody');
    assert.match(curveText, /Pooled, four markets/);
    assert.match(curveText, /Full L2L 5R: 122 trades, net −20\.0430 R, max drawdown 34\.3244 R/);
    assert.match(curveText, /Half L2L 3R: 132 trades, net \+3\.1498 R, max drawdown 13\.9138 R/);

    // 06 Trade replay gallery: eighteen cards on the first page, each with its own schematic.
    assert.equal(await page.locator('#brGalleryBody .br-trade').count(), 18);
    assert.equal(await page.locator('#brGalleryBody .br-trade svg').count(), 18);
    const first = flat(await page.locator('#brGalleryBody .br-trade').first().innerText());
    assert.match(first, /EUR\/USD · 2026-11-30/);
    assert.match(first, /Reclaim line 1\.09150/);
    assert.match(first, /Outcome stop · −1\.0000 R/);
    assert.match(first, /target 1\.09361 entry 1\.09150 stop 1\.09080/);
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
      /the direction-filtered pass is present, Astra V2's results are present\.$/);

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

    // 04: the direction-filtered rows are run rows in their own pass, and the standalone rows are untouched.
    const strategyRows = (await page.locator('#brStrategiesBody table').first().locator('tbody tr').allInnerTexts()).map(flat);
    assert.equal(strategyRows.length, 20, 'two standalone rules x five rows, plus two direction-filtered rules x five rows');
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
    assert.equal(await mainStrategies().count(), 4, 'two rules, one row each, plus the two not-run rows');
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
    assert.match(await bodyText(page, 'brStrategiesBody'), /Neither challenger has an L2L result/);
    assert.match(await bodyText(page, 'brCurvesBody'), /There is no equity curve for either challenger/);
    assert.match(await bodyText(page, 'brGalleryBody'), /No trades are replayed for either challenger/);

    await page.selectOption('#brEngine', 'astra_v2');
    const v2Row = flat(await page.locator('#brComparisonBody table').first().locator('tbody tr').first().innerText());
    assert.match(v2Row, /^Astra V2 Proposal only/);
    assert.match(v2Row, /nothing paid, nothing built/);
    assert.match(await bodyText(page, 'brCaveats'), /Astra V2 is shown as a proposal only/);
    assert.match(await bodyText(page, 'brOverviewBody'), /not run/);
    await page.selectOption('#brEngine', 'all');

    // Strategy: a direction-filtered selection is named and shown as not run in every section that would carry it.
    await page.selectOption('#brStrategy', 'direction_filtered_full_5r');
    const notRun = flat(await mainStrategies().first().innerText());
    assert.match(notRun, /^Direction-filtered Full L2L 5R NOT RUN/);
    assert.equal(await mainStrategies().count(), 1);
    assert.match(await bodyText(page, 'brCurvesBody'), /Direction-filtered equity curves: no direction-filtered L2L pass has been published/);
    assert.match(await bodyText(page, 'brGalleryBody'), /Direction-filtered trades: no direction-filtered L2L pass has been published/);
    assert.match(await bodyText(page, 'brOverviewBody'), /DIRECTION-FILTERED L2L · FULL 5R AND HALF 3R not run/);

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

    // The gallery counts the paths the artefact publishes: 122 filled trades on the full grid and 132 on the half grid.
    assert.match(await bodyText(page, 'brGalleryBody'), /254 trades match the filters; the newest are shown first\./);
    assert.equal(await cards().count(), 18, 'the first page is eighteen cards');

    // Targets only: the chip narrows the same list, the count follows, and every card is a target.
    await page.click('[data-br-outcome="target"]');
    assert.match(await bodyText(page, 'brGalleryBody'), /43 trades match the filters; the newest are shown first\./);
    for (const className of await cards().evaluateAll(nodes => nodes.map(node => node.className))) {
      assert.match(className, /is-target/, 'a target chip must leave only targets');
    }
    assert.equal(await page.locator('[data-br-outcome="target"]').getAttribute('aria-pressed'), 'true');

    // Paging adds the next batch rather than replacing the first.
    await page.click('[data-br-more="true"]');
    assert.equal(await cards().count(), 36, 'the next eighteen are added');
    await page.click('[data-br-more="true"]');
    assert.equal(await cards().count(), 43, 'the last batch stops at the forty-three targets');
    assert.equal(await page.locator('[data-br-more="true"]').count(), 0, 'no Show more once the list is whole');

    // Stops only, and then open: the class on the card is the outcome the artefact states.
    await page.click('[data-br-outcome="stop"]');
    assert.match(await bodyText(page, 'brGalleryBody'), /191 trades match the filters/);
    await page.click('[data-br-outcome="open"]');
    assert.match(await bodyText(page, 'brGalleryBody'), /20 trades match the filters/);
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
