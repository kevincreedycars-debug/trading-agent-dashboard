// The selected USD backtest is the only backtest whose requirements, evidence and run may be drawn: an artefact
// that names another model is refused before a row is built, and no run that is not this model's run can turn a
// row green. These are executable guard rails, not a description of one.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const MODEL = require(path.join(root, "backtester/assets/required-inputs-model.js"));
const CHECKLIST = require(path.join(root, "backtester/assets/required-inputs-checklist.js"));

const read = relative => JSON.parse(fs.readFileSync(path.join(root, relative), "utf8"));
const manifest = read("backtester/assets/backtest-engine-v2.manifest.json");
const BACKTEST = manifest.build.assets[0].backtests[0];
const SPEC = BACKTEST.requirements;
const BASE = {
  requirements: read("docs/data-gatherer/assignments/usd-l1-london-pit-conditional/v0.1.2/requirements.register.json"),
  contract: read("data/usd-layer1-inputs/contract-v1.json"),
  status: read("data/usd-layer1-inputs/gatherer-status-v2.json"),
  assignment: read("data/usd-layer1-inputs/gatherer-assignment-v1.json"),
  inputPath: read("data/usd-layer1-inputs/gatherer-input-path-v1.json")
};

const copy = value => JSON.parse(JSON.stringify(value));
const clone = (over = {}) => Object.assign({}, copy(BASE), over);
const build = (over = {}, spec = SPEC) => CHECKLIST.build(clone(over), spec, BACKTEST);

// The selection declares the model it was approved for, and the artefacts agree with it.
test("the approved USD selection binds one asset, model, assignment, register, period and dataset", () => {
  const expected = CHECKLIST.expectation(SPEC, BACKTEST);
  assert.equal(expected.asset, "USD");
  assert.equal(expected.backtest, "usd-25-factor-research");
  assert.equal(expected.model.id, "usd-layer1-challenger-v1");
  assert.equal(expected.assignment.id, "usd-l1-london-pit-conditional");
  assert.equal(expected.requirements.chains, 25);
  assert.equal(expected.dataset.id, "dgs2-session-package-v1");
  // The period is declared once: the binding borrows the manifest's own expected period.
  assert.deepEqual(expected.period, { start: "2024-12-01", end: "2026-11-30", sessions: 521 });
  assert.equal(expected.sessions, 521);
});

test("the real artefacts name that selection, so its own twenty-five chains are drawn and none is ready", () => {
  const result = build();
  assert.equal(result.identity.state, "match");
  assert.match(result.identity.statement, /usd-layer1-challenger-v1/);
  assert.match(result.identity.statement, /25 requirement chains/);
  assert.equal(result.rows.length, 25);
  assert.deepEqual(
    result.rows.map(row => row.factorId).sort(),
    BASE.requirements.chains.map(chain => chain.id).sort()
  );
  assert.equal(result.rows.filter(row => row.status === "ready").length, 0);
  assert.equal(MODEL.headline(result.sum),
    "Summary: 0 of 25 ready \u00b7 8 identified, not ready \u00b7 17 without an established identity \u00b7 " +
    "evidence published 2026-12-02, as of 2026-12-03 \u00b7 5 shared requirements outstanding");
});

// An artefact that names another model is not a warning beside the rows: it is no requirement set at all.
test("a status that names H1 refuses the selection before a row is built", () => {
  const status = copy(BASE.status);
  status.identity.executable_model = { id: "usd_l1_25f_h1", version: "usd_l1_25f_h1" };
  const result = build({ status });
  assert.equal(result.identity.state, "mismatch");
  assert.equal(result.rows.length, 0);
  assert.equal(result.sum, null);
  assert.match(result.identity.statement, /expected usd-layer1-challenger-v1/);
  assert.match(result.identity.statement, /received usd_l1_25f_h1/);
});


test("a register that belongs to another assignment refuses the selection and names both counts", () => {
  const requirements = copy(BASE.requirements);
  requirements.assignment_id = "h1-london-pit-conditional";
  requirements.assignment_version = "v0.0.9";
  requirements.chains = requirements.chains.slice(0, 9);
  const result = build({ requirements });
  assert.equal(result.identity.state, "mismatch");
  assert.equal(result.rows.length, 0);
  assert.match(result.identity.statement,
    /register assignment: expected usd-l1-london-pit-conditional, received h1-london-pit-conditional/);
  assert.match(result.identity.statement, /register version: expected v0.1.2, received v0.0.9/);
  assert.match(result.identity.statement, /chains: expected 25, received 9/);
});

test("a selection whose manifest declares no binding refuses rather than defaulting to a model", () => {
  const unbound = copy(SPEC);
  delete unbound.binding;
  const result = CHECKLIST.build(clone(), unbound, BACKTEST);
  assert.equal(result.identity.state, "absent");
  assert.equal(result.rows.length, 0);
  assert.equal(result.sum, null);
  assert.match(result.identity.statement, /never filled in with another model's/);
});

// The status currently records a development run of the legacy book and of H1. It is quoted, refused, and it
// cannot make a row ready even if the status claims the engine consumed the dataset.
test("a claimed run of the legacy book or H1 is refused, so no row can be turned green", () => {
  const status = copy(BASE.status);
  status.progress.engine.consumed = true;
  status.progress.engine.connected = 9;
  status.progress.engine.denominator = 9;
  const result = build({ status });
  assert.equal(result.identity.state, "match");
  assert.equal(result.ctx.engine.consumed, false);
  assert.ok(result.ctx.engine.refused);
  assert.match(result.ctx.engine.refused.why, /usd_candidate_25f_v1/);
  assert.match(result.ctx.engine.refused.why, /usd_l1_25f_h1/);
  assert.match(result.ctx.engine.refused.why, /not usd-layer1-challenger-v1/);
  assert.equal(result.rows.filter(row => row.status === "ready").length, 0);
  assert.equal(result.ctx.loader.own, false);
  assert.equal(result.ctx.loader.model, "usd_candidate_25f_v1");
});

test("a run that names this model but selected another dataset version is refused too", () => {
  const status = copy(BASE.status);
  status.progress.engine.consumed = true;
  status.progress.engine.controller_run = {
    development_run: false,
    selected_model: { key: "usd-layer1-challenger-v1" },
    dataset_versions: [9],
    proven: true
  };
  const result = build({ status });
  assert.equal(result.ctx.engine.consumed, false);
  assert.match(result.ctx.engine.refused.why, /dataset version 9, not version 3/);
});

test("a run of this model on the declared dataset version is not refused", () => {
  const status = copy(BASE.status);
  status.progress.engine.consumed = true;
  status.progress.engine.controller_run = {
    development_run: false,
    selected_model: { key: "usd-layer1-challenger-v1" },
    dataset_versions: [3],
    proven: true
  };
  const result = build({ status });
  assert.equal(result.ctx.engine.refused, undefined);
  assert.equal(result.ctx.engine.consumed, true);
  // Connection is still not readiness: the sessions and packages the rows ask for are not all there.
  assert.equal(result.rows.filter(row => row.status === "ready").length, 0);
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
