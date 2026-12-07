"use strict";

// The conditional backtest's own status page. One selection, its own requirements: the page answers what is missing,
// who handles it and what the engine last did, and it answers only from the engine's consumption record, the target
// identity and a dated delivery note for a version the engine has not consumed. It must never borrow the USD 25-factor
// backtest's checklist, contract or screen payload: those belong to that backtest's selection, so a page that read them
// would present another selection's requirements as this candidate's.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const test = require("node:test");
const { chromium } = require("playwright");

const rootDir = path.resolve(__dirname, "..");
const PAGE = "usd-l1-conditional-status.html";
const RECORD_URL = "data/usd-layer1-inputs/challenger-input-consumption-v1.json";
const IDENTITY_URL = "data/usd-layer1-inputs/target-model-identity-v1.json";
const DELIVERY_URL = "data/usd-layer1-inputs/gatherer-delivery-note-v1.json";
const source = fs.readFileSync(path.join(rootDir, PAGE), "utf8");
const record = JSON.parse(fs.readFileSync(path.join(rootDir, RECORD_URL), "utf8"));
const identity = JSON.parse(fs.readFileSync(path.join(rootDir, IDENTITY_URL), "utf8"));
const delivery = JSON.parse(fs.readFileSync(path.join(rootDir, DELIVERY_URL), "utf8"));

// The artefacts that belong to the USD 25-factor backtest's own page. None of them may be fetched, linked or quoted
// here: this page answers for the conditional candidate, and its evidence is its own record.
const OTHER_BACKTEST = [
  "usd_l1_25f_h1",
  "backtesting-screen-v1.json",
  "contract-v1.json",
  "usd-l1-decision-rules-v1.html",
  "gatherer-input-path-v1.json",
  "gatherer-status-v2.json"
];

function contentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".html") return "text/html; charset=utf-8";
  if (ext === ".js") return "application/javascript; charset=utf-8";
  if (ext === ".css") return "text/css; charset=utf-8";
  if (ext === ".json") return "application/json; charset=utf-8";
  return "text/plain; charset=utf-8";
}

function serveRepo() {
  return http.createServer((request, response) => {
    const urlPath = decodeURIComponent((request.url || "/").split("?")[0]);
    const filePath = path.resolve(rootDir, urlPath.replace(/^\/+/, ""));
    if (!filePath.startsWith(rootDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Not found");
      return;
    }
    response.writeHead(200, { "Content-Type": contentType(filePath), "Cache-Control": "no-store" });
    response.end(fs.readFileSync(filePath));
  });
}

async function listenSafe(server) {
  const blocked = new Set([4045, 5060, 5061, 6000, 6665, 6666, 6667, 6668, 6669, 6697, 10080]);
  for (let attempt = 0; attempt < 12; attempt += 1) {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    if (!blocked.has(server.address().port)) return;
    await new Promise((resolve) => server.close(resolve));
  }
  throw new Error("no usable local port for the conditional status test");
}

test("the page names its three published records and the artefacts of no other model", () => {
  const fetched = [...source.matchAll(/fetch\(([^)]*)\)/g)].map((match) => match[1].trim());
  for (const call of fetched) {
    // The third fetch is guarded inline (`fetch(DELIVERY_URL).then(...)`), so its first argument still reads as the name.
    assert.ok(
      call === "RECORD_URL" || call === "IDENTITY_URL" || call === "DELIVERY_URL",
      `the page must fetch one of its three named records, not ${call}`
    );
  }
  assert.deepEqual(fetched, ["RECORD_URL", "IDENTITY_URL", "DELIVERY_URL"]);
  assert.ok(source.includes(`const RECORD_URL="${RECORD_URL}"`), "the record URL must be the consumption record");
  assert.ok(source.includes(`const IDENTITY_URL="${IDENTITY_URL}"`), "the identity URL must be the target identity");
  assert.ok(source.includes(`const DELIVERY_URL="${DELIVERY_URL}"`), "the delivery URL must be the dated delivery note");
  for (const artefact of OTHER_BACKTEST) {
    assert.equal(source.includes(artefact), false, `${artefact} belongs to another backtest's selection and must not appear`);
  }
  assert.equal((source.match(/<details/g) || []).length >= 2, true, "the evidence must sit behind at least two disclosures");
  assert.ok(source.includes('id="scope"'), "the scope label must have a place on the page, above the rows");
  assert.match(source, /It shares\s+no checklist with the 25-factor book's backtest page/, "the page must say whose requirements it does not use");
});

test("the version bar states the candidate, the assignment and the published dataset version, from the two records", () => {
  const declared = identity.target;
  assert.equal(declared.candidate.id, "USD-L1-LONDON-PIT-CONDITIONAL");
  assert.equal(declared.candidate.config_status, "CONFIG_BLOCKED");
  assert.equal(declared.candidate.rule_defined, false);
  assert.equal(declared.assignment.requirements, 62);
  assert.equal(declared.assignment.chains, 25);
  assert.equal(record.identity.assignment.id, declared.assignment.id, "the assignment the engine consumed must be the one the identity publishes");
  assert.equal(record.identity.dataset.id, "dgs2-session-package-v1");
  assert.equal(record.identity.dataset.version, "3", "the consumption record must have been made at the published version");
  assert.equal(record.identity.period.sessions, 521);
  assert.equal(record.identity.candidate.id, declared.candidate.id, "both records must name the same candidate");
});


test("the delivery note is the only place a version this page has not consumed is described", () => {
  const noted = delivery.delivery;
  // A changing version number or collection total typed into the page goes stale the moment the gatherer stores again.
  const typed = [
    `Version ${noted.dataset_version}:`,
    `${noted.records_carrying_a_prepared_value} records carrying`,
    `${noted.packages_stored} stored of`
  ];
  for (const text of typed) {
    assert.equal(source.includes(text), false, `${JSON.stringify(text)} must be read from ${DELIVERY_URL}, not typed into the page`);
  }
  // The note is dated, attributable, and says what it is not.
  assert.match(delivery.note_date, /^\d{4}-\d{2}-\d{2}$/, "the note must carry its own date");
  assert.equal(delivery.counts_as_engine_input, false, "a delivery note is not engine input");
  assert.equal(delivery.status, "DELIVERED_NOT_CONSUMED", "the note must say the delivery is not consumed");
  assert.equal(typeof delivery.provenance.transcribed_from, "string");
  assert.ok(delivery.provenance.section, "the note must name the section it transcribes");
  assert.equal(delivery.provenance.transcribed_on, delivery.note_date, "the note and its provenance are dated the same day");
  assert.ok(delivery.what_this_note_is_not.length >= 2, "the note must say what it is not");
  // The version it describes has no published dataset file and no status naming it, so the note cannot be read as a result.
  assert.equal(fs.existsSync(path.join(rootDir, "data/usd-layer1-backtester/gatherer", `front.v${noted.dataset_version}.json`)), false,
    "the note describes a version with no export in this checkout, which is why the consumer cannot read it");
  const status = JSON.parse(fs.readFileSync(path.join(rootDir, "data/usd-layer1-inputs/gatherer-status-v2.json"), "utf8"));
  assert.notEqual(String(status.identity.dataset.version), String(noted.dataset_version),
    "the published status must still name the version the engine read, not the delivered one");
});

test("the page shows what is missing, who handles it and the engine's own next action, for this selection only", async () => {
  const server = serveRepo();
  await listenSafe(server);
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1400, height: 1100 } });
  const pageErrors = [];
  const jsonRequests = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") pageErrors.push(message.text());
  });
  page.on("request", (request) => {
    const url = request.url();
    if (/\.json(\?|$)/.test(url)) jsonRequests.push(new URL(url).pathname.replace(/^\//, ""));
  });

  try {
    const response = await page.goto(`${base}/${PAGE}`, { waitUntil: "networkidle", timeout: 60000 });
    assert.equal(response.status(), 200);
    await page.waitForSelector("#tasks .task", { timeout: 30000 });

    // One page about one selection: a single title, and the selection named in its version bar.
    assert.equal(await page.locator("h1").count(), 1);
    const versionbar = (await page.locator("#versionbar").innerText()).replace(/\s+/g, " ");
    assert.match(versionbar, /USD-L1-LONDON-PIT-CONDITIONAL/);
    assert.match(versionbar, /62 requirements · 25 factor chains/);
    assert.match(versionbar, /dgs2-session-package-v1 v3/);
    assert.match(versionbar, /usd-layer1-challenger-v1/);

    // The scope label, between the tags and the rows: the version the engine last read, why version 6 is refused, and
    // the record's own numbers behind both claims.
    const scope = (await page.locator("#scope").innerText()).replace(/\s+/g, " ");
    const dataset = record.identity.dataset;
    const agreement = record.loader.status_agreement;
    assert.match(
      scope,
      new RegExp(`Last validated engine input: version ${dataset.version}, ${dataset.packages} packages`),
      "the scope label must name the last validated engine input"
    );
    assert.match(scope, new RegExp(`${record.join.matched} of ${dataset.packages} joined`), "the join count must be the record's own");
    assert.match(
      scope,
      new RegExp(`${agreement.matched} of ${dataset.packages} identified, ${agreement.unidentified} unidentified`),
      "the gatherer's published ids must be stated as a different set, not as this run's packages"
    );
    // The delivery note, read from the note itself: a version this page has not consumed is named, dated and kept out,
    // and none of its figures are typed into the page.
    const noted = delivery.delivery;
    assert.equal(delivery.counts_as_engine_input, false, "the delivery note must never count as engine input");
    assert.notEqual(String(noted.dataset_version), String(dataset.version), "the note describes a version this page has not consumed");
    assert.match(
      scope,
      new RegExp(`Version ${noted.dataset_version}: delivered, measured, and not counted here\\.`),
      "the delivery note's version must be named as delivered and kept out"
    );
    assert.ok(
      scope.includes(`${noted.records_carrying_a_prepared_value} records carrying a prepared value`),
      "the note's prepared-value count must be printed as the note holds it"
    );
    assert.ok(
      scope.includes(`${delivery.comparable_earlier_delivery.records_carrying_a_prepared_value} under version ${delivery.comparable_earlier_delivery.dataset_version}`),
      "the comparable earlier figure must come from the note, so it is not rounded away"
    );
    assert.ok(scope.includes(delivery.note_date), "the delivery note must be dated where it is printed");
    assert.ok(scope.includes("gatherer-delivery-note-v1.json"), "the page must name the note its delivery figures come from");
    assert.ok(scope.includes(delivery.provenance.section), "the note must carry its provenance where it is printed");
    assert.match(scope, /USD 25-factor model/, "the scope label must name the model this candidate runs on");
    assert.match(
      scope,
      new RegExp(`${record.scoring.blocked_by[0].requirement.join(", ")} unresolved`),
      "the requirements that block scoring must be named in the scope label"
    );
    assert.equal(
      JSON.stringify(record).includes("records carrying a prepared value"),
      false,
      "the delivery figures are not in either published record, so the page must attribute them to the note rather than to the record"
    );

    // The published numbers, not a summary of them.
    const metrics = (await page.locator("#metrics").innerText()).replace(/\s+/g, " ");
    assert.match(metrics, new RegExp(`${record.readiness.collection.sessions_collected} of ${record.readiness.collection.sessions_requested}`));
    assert.match(metrics, new RegExp(record.readiness.model.state));
    assert.match(metrics, new RegExp(String(record.readiness.morning.ready_sessions)));

    // The next action is the record's sentence, printed whole.
    const nextAction = (await page.locator("#next-action").innerText()).replace(/\s+/g, " ").trim();
    assert.ok(nextAction.includes(record.next_action.replace(/\s+/g, " ")), "the next action must be the record's own words");

    // Five answers, kept apart, each with its state and its wording.
    assert.equal(await page.locator("#answers .card").count(), 5);
    const answers = (await page.locator("#answers").innerText()).replace(/\s+/g, " ");
    for (const key of ["collection", "verification", "consumption", "model", "morning"]) {
      assert.ok(answers.includes(record.readiness[key].label || key), `${key} must carry its label`);
      assert.ok(answers.includes(record.readiness[key].wording.replace(/\s+/g, " ")), `${key} must carry its wording`);
    }

    // One card per gap the record names: what is missing, who handles it, why behind a disclosure.
    const cards = page.locator("#tasks .task");
    assert.equal(await cards.count(), record.gaps.length);
    for (let index = 0; index < record.gaps.length; index += 1) {
      const gap = record.gaps[index];
      const shown = (await cards.nth(index).innerText()).replace(/\s+/g, " ");
      const whole = (await cards.nth(index).evaluate((node) => node.textContent)).replace(/\s+/g, " ");
      assert.ok(shown.includes("What is missing:"), `card ${index} must show the missing item without a click`);
      assert.ok(shown.includes(gap.blocked.replace(/\s+/g, " ")), `card ${index} must print the record's blocked sentence`);
      assert.ok(shown.includes("Who handles it:"), `card ${index} must show the owner without a click`);
      assert.ok(shown.includes(gap.owner.replace(/\s+/g, " ")), `card ${index} must print the record's owner`);
      assert.ok(whole.includes(gap.what.replace(/\s+/g, " ")), `card ${index} must state what is missing`);
      assert.ok(whole.includes(gap.why.slice(0, 40).replace(/\s+/g, " ")), `card ${index} must keep the why`);
      assert.equal(await cards.nth(index).locator("details").count(), 1, `card ${index} needs one disclosure`);
      assert.equal(await cards.nth(index).locator("details[open]").count(), 0, `card ${index} must start closed`);
    }

    // The technical evidence is the loader, the join and the permission, and it is one click away.
    await page.locator("#technical summary").click();
    const technical = (await page.locator("#technical-body").innerText()).replace(/\s+/g, " ");
    assert.ok(technical.includes(record.loader.file_sha256), "the reader's file digest must be shown");
    assert.ok(technical.includes(record.loader.dataset_path), "the file the reader opened must be shown");
    assert.ok(technical.includes("scoring allowed false"), "the page must say scoring is not allowed");
    for (const blocker of record.scoring.blocked_by) {
      assert.ok(technical.includes(blocker.id), `${blocker.id} must be named as a blocker`);
    }
    assert.equal(record.scoring.allowed, false, "this backtest may not score");

    // Nothing else was read from the store.
    assert.deepEqual([...new Set(jsonRequests)].sort(), [DELIVERY_URL, IDENTITY_URL, RECORD_URL].sort());
    assert.deepEqual(pageErrors, []);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
