// The selected USD backtest is the only backtest whose requirements, evidence and run may be drawn: an artefact
// that names another model, rulebook, factor count, dataset seal, dataset version or session window is refused
// before a row is built, and no run that is not this model's run can turn a row green. These are executable guard
// rails, not a description of one: each refusal is driven by mutating one artefact and re-reading it.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const MODEL = require(path.join(root, "backtester/assets/required-inputs-model.js"));
const INTENDED = require(path.join(root, "backtester/assets/required-inputs-intended.js"));
const CHECKLIST = require(path.join(root, "backtester/assets/required-inputs-checklist.js"));

const read = relative => JSON.parse(fs.readFileSync(path.join(root, relative), "utf8"));
const manifest = read("backtester/assets/backtest-engine-v2.manifest.json");
const BACKTEST = manifest.build.assets[0].backtests[0];
const SPEC = BACKTEST.requirements;

// The four artefacts the requirement set names: the intended model's filing, the phase 12 gap ledger counted on
// sealed dataset version 10, the offline executable with its run, and the earlier collection feed.
const BASE = {
  requirements: read("data/usd-layer1-inputs/usd-25f-implementation-requirements-v1.json"),
  ledger: read("data/usd-layer1-inputs/usd-25f-phase12-gap-ledger-v1.json"),
  executable: read("data/usd-layer1-inputs/usd-25f-intended-executable-v12.json"),
  collection: read("data/usd-layer1-inputs/usd-25f-collection-feed-v1.json")
};

const copy = value => JSON.parse(JSON.stringify(value));
const clone = (over = {}) => Object.assign({}, copy(BASE), over);
const build = (over = {}, spec = SPEC) => CHECKLIST.build(clone(over), spec, BACKTEST);

// The selection declares the model it was approved for, and the artefacts agree with it.
test("the approved USD selection binds one model, rulebook, seal, version, factor count and period", () => {
  const expected = CHECKLIST.expectation(SPEC, BACKTEST);
  assert.equal(expected.asset, "USD");
  assert.equal(expected.backtest, "usd-25-factor-research");
  assert.equal(expected.model.id, "usd_candidate_25f_v1");
  assert.equal(expected.model.version, "usd-l1-decision-rules-v1.0.0");
  assert.equal(expected.model.rulebook, "usd-l1-factor-rulebook-v1.0.0");
  assert.deepEqual(expected.dataset, { seal: "h1-v12", version: 12 });
  // The period is declared once: the binding borrows the manifest's own expected period.
  assert.deepEqual(expected.period, { start: "2024-12-01", end: "2026-11-30", sessions: 521 });
  assert.equal(expected.sessions, 521);
  // A declaration the manifest does not make is not filled in: no assignment and no register belong to this
  // filing, and the identity is read from the four intended artefacts rather than from the legacy register's.
  assert.equal(expected.assignment, null);
  assert.equal(expected.requirements, null);
  // The factor count and the seal name travel in the intended reader's own expectation, which is the one the
  // identity check compares against.
  const expectedRows = INTENDED.expectedFrom(SPEC);
  assert.equal(expectedRows.factors, 25);
  assert.deepEqual(expectedRows.dataset, { id: "h1-v12", version: 12 });
  assert.deepEqual(expectedRows.ledger, { id: "h1-v10", version: 10 });
  assert.deepEqual(expectedRows.model,
    { id: "usd_candidate_25f_v1", version: "usd-l1-decision-rules-v1.0.0", rulebook: "usd-l1-factor-rulebook-v1.0.0" });
  assert.equal(expectedRows.backtest, "usd-25-factor-research");
});

test("the real artefacts name that selection, so its 25 factor rows are drawn and none is ready", () => {
  const result = build();
  assert.equal(result.identity.state, "match");
  assert.equal(result.identity.mismatched.length, 0);
  assert.equal(result.identity.undeclared.length, 0);
  assert.equal(result.identity.items.every(item => item.ok), true);
  // Every field the panel compares is declared by the manifest on both sides, field by field.
  assert.deepEqual(
    result.identity.items.map(item => [item.field, item.state]),
    [["asset", "declared"], ["backtest", "declared"], ["model", "match"], ["model version", "match"],
      ["rulebook version", "match"], ["factor rows", "match"], ["dataset seal", "match"],
      ["dataset version", "match"], ["ledger seal", "match"], ["ledger dataset version", "match"],
      ["period start", "match"], ["period end", "match"], ["sessions", "match"]]
  );
  assert.equal(result.identity.statement,
    "The artefacts name the selected backtest: usd_candidate_25f_v1 (usd-l1-decision-rules-v1.0.0, rulebook " +
    "usd-l1-factor-rulebook-v1.0.0) over sealed dataset h1-v12 version 12, 521 sessions and 25 factor rows, " +
    "from 2024-12-01 to 2026-11-30. The phase 12 gap ledger counts the nine declared H1 inputs on sealed " +
    "dataset h1-v10 version 10, which is the basis it names and not a second reading of the engine's own.");
  assert.equal(result.rows.length, 25);
  assert.deepEqual(result.rows.map(row => row.factorId), Array.from({ length: 25 }, (unused, index) => `F${index + 1}`));
  // The identity is a match and nothing is ready: 11 rows read Identified, 6 are blocked without one and 8 ask for
  // nothing at all.
  assert.equal(result.rows.filter(row => row.status === "partial").length, 11);
  assert.equal(result.rows.filter(row => row.status === "blocked").length, 6);
  assert.equal(result.rows.filter(row => row.status === "excluded").length, 8);
  assert.equal(result.rows.filter(row => row.engineReady).length, 0);
  assert.equal(result.rows.filter(row => row.status === "ready").length, 0);
  assert.equal(result.sentence,
    "Summary: 0 of 25 ready \u00b7 11 identified, not ready \u00b7 6 without an established identity \u00b7 " +
    "8 not asked \u00b7 the offline run allowed 17 of 521 sessions, carried 109 research calls and 17 trades over " +
    "sealed dataset version 12 (h1-v12)");
});

// An artefact that names another model is not a warning beside the rows: it is no requirement set at all, and the
// sentence carries both values of the disagreement rather than one of them.
test("an executable that ran another model is refused with both values of the disagreement", () => {
  const executable = copy(BASE.executable);
  executable.model.key = "usd_l1_25f_h1";
  const result = build({ executable });
  assert.equal(result.identity.state, "mismatch");
  assert.equal(result.rows.length, 0);
  assert.equal(result.sum, null);
  assert.equal(result.identity.mismatched.length, 1);
  assert.match(result.identity.statement, /no row and no tick is drawn from them/);
  assert.match(result.identity.statement,
    /model: expected usd_candidate_25f_v1, received usd_l1_25f_h1 and usd_candidate_25f_v1/);
});

test("an executable that ran another rulebook or counted another factor total is refused too", () => {
  const otherRulebook = copy(BASE.executable);
  otherRulebook.model.rulebook_version = "usd-l1-factor-rulebook-v0.9.0";
  const rulebook = build({ executable: otherRulebook });
  assert.equal(rulebook.identity.state, "mismatch");
  assert.equal(rulebook.rows.length, 0);
  assert.match(rulebook.identity.statement,
    /rulebook version: expected usd-l1-factor-rulebook-v1.0.0, received usd-l1-factor-rulebook-v0\.9\.0 and usd-l1-factor-rulebook-v1\.0\.0/);

  const shortFiling = copy(BASE.requirements);
  shortFiling.factors = shortFiling.factors.slice(0, 24);
  const counted = build({ requirements: shortFiling });
  assert.equal(counted.identity.state, "mismatch");
  assert.equal(counted.rows.length, 0);
  assert.match(counted.identity.statement, /factor rows: expected 25, received 24 and 25/);
});

// The ledger is counted on a sealed dataset version; a ledger counted on another version is another book, and the
// refusal prints both numbers because one side agreeing is not agreement.
test("a ledger counted on another dataset version or seal is refused with both values", () => {
  const ledger = copy(BASE.ledger);
  ledger.ledger.dataset.version = 9;
  ledger.ledger.dataset.seal_id = "h1-v9";
  const result = build({ ledger });
  assert.equal(result.identity.state, "mismatch");
  assert.equal(result.rows.length, 0);
  assert.equal(result.sum, null);
  assert.match(result.identity.statement,
    /ledger seal: expected h1-v10, received h1-v9/);
  assert.match(result.identity.statement,
    /ledger dataset version: expected 10, received 9/);
  // The engine's own seal is read from the executable alone and still matches; the ledger names its own basis
  // and is compared against the ledger binding, never merged with the engine's.
  assert.equal(result.identity.items.find(item => item.field === "dataset seal").state, "match");
  assert.equal(result.identity.mismatched.length, 2);
  assert.deepEqual(result.identity.mismatched.map(item => item.field), ["ledger seal", "ledger dataset version"]);
});

test("a ledger over another session window is refused rather than read over the wrong mornings", () => {
  const ledger = copy(BASE.ledger);
  ledger.ledger.window.sessions = 480;
  ledger.ledger.window.start = "2024-11-01";
  const result = build({ ledger });
  assert.equal(result.identity.state, "mismatch");
  assert.equal(result.rows.length, 0);
  assert.match(result.identity.statement, /sessions: expected 521, received 480/);
  assert.match(result.identity.statement, /period start: expected 2024-12-01, received 2024-11-01/);
  // The end of the window still agreed, and an agreed field is not listed as a disagreement.
  assert.equal(result.identity.mismatched.some(item => item.field === "period end"), false);
});

test("a selection whose manifest declares no binding refuses rather than defaulting to a model", () => {
  const unbound = copy(SPEC);
  delete unbound.binding;
  const result = CHECKLIST.build(clone(), unbound, BACKTEST);
  assert.equal(result.identity.state, "absent");
  assert.equal(result.rows.length, 0);
  assert.equal(result.sum, null);
  assert.match(result.identity.statement, /is never filled in with another model's/);
  // Every artefact-side field is undeclared, and nothing is silently supplied for any of them.
  assert.ok(result.identity.undeclared.length > 0);
  result.identity.undeclared.forEach(item => {
    assert.equal(item.expected, "");
    assert.equal(item.state, "undeclared");
    assert.equal(item.ok, false);
  });
});

// What the artefacts said, before any comparison: one value per field, with the two sides of the identity named
// apart from the collection feed's earlier read.
test("the identity as received names the model, the seal and the period, and the feed's own earlier version", () => {
  const got = INTENDED.receivedIdentity(clone());
  assert.equal(got.model, "usd_candidate_25f_v1");
  assert.equal(got.modelVersion, "usd-l1-decision-rules-v1.0.0");
  assert.equal(got.rulebook, "usd-l1-factor-rulebook-v1.0.0");
  assert.equal(got.factors, "25");
  assert.equal(got.seal, "h1-v12");
  assert.equal(got.datasetVersion, "12");
  assert.equal(got.ledgerSeal, "h1-v10");
  assert.equal(got.ledgerDatasetVersion, "10");
  assert.equal(got.start, "2024-12-01");
  assert.equal(got.end, "2026-11-30");
  assert.equal(got.sessions, "521");
  // The collection feed is quoted as the earlier read it is: its model name and its dataset version 6 are the
  // feed's own record and are never compared against the binding.
  assert.equal(got.feedModel, "usd-layer1-challenger-v1");
  assert.equal(got.feedAssignment, "usd-l1-london-pit-conditional");
  assert.equal(got.feedAssignmentVersion, "v0.1.2");
  assert.equal(got.feedDatasetVersion, "6");
  assert.notEqual(got.feedDatasetVersion, got.datasetVersion);
});

// The nine-input H1 table is another model's contract. It may corroborate, never identify.
test("an H1 input slot alone cannot identify one of this book's series", () => {
  const ctx = {
    seriesById: { us_release_schedule: { id: "us_release_schedule" } },
    bookFieldsBySeries: {},
    slotsBySeries: { us_release_schedule: { key: "front", source: "fred", instrument: "DGS2" } },
    identityMap: [],
    coverageByKey: {}
  };
  const support = MODEL.supportFor({ identified: true, verdict: "named" }, "us_release_schedule", ctx);
  assert.equal(support.state, "unsupported");
  assert.match(support.why, /another model/);
  assert.equal(support.ties.length, 0);
  assert.ok(support.corroboration.length > 0);
});

test("this book's own contract still identifies a series, with the H1 slot as corroboration only", () => {
  const ctx = {
    seriesById: { h15_dgs2: { id: "h15_dgs2", source: "fred", instrument: "DGS2" } },
    bookFieldsBySeries: {},
    slotsBySeries: { h15_dgs2: { key: "front", source: "fred", instrument: "DGS2" } },
    identityMap: [],
    coverageByKey: {}
  };
  const support = MODEL.supportFor({ identified: true, verdict: "named" }, "h15_dgs2", ctx);
  assert.equal(support.state, "supported");
  assert.equal(support.ties.some(tie => /H1 input/.test(tie)), false);
  assert.equal(support.corroboration.some(tie => /H1 input/.test(tie)), true);
});
