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
  inputPath: read("data/usd-layer1-inputs/gatherer-input-path-v1.json"),
  // The selection the page draws declares this feed, so the rows are built the way the page builds them. Without
  // it a factor whose own requirement names an input no artefact identifies would read as identified from the
  // legs the contract happens to carry, and this file would be testing a configuration the page never uses.
  collection: read("data/usd-layer1-inputs/usd-25f-collection-feed-v1.json")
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

// Every row quotes the gatherer feed's own record of its factor: the feed's source word, its engine sentence, its
// owners and its next action. The panel may repeat that record; it may not replace it with a sentence of its own,
// which is why a decided factor's action is the recorded decision rather than the advice to name a provider.
test("every row carries the feed's own record, and a decided factor's action is the decision's", () => {
  const result = build();
  const feed = BASE.collection;
  assert.equal(feed.factors.length, result.rows.length);
  result.rows.forEach(row => {
    const entry = feed.factors.find(factor => factor.code === row.numberLabel);
    assert.ok(row.recorded, `${row.numberLabel} carries no record`);
    assert.equal(row.recorded.code, row.numberLabel);
    assert.equal(row.recorded.access.word, entry.access.word);
    assert.equal(row.recorded.engine_input.word, entry.engine_input.word);
    assert.equal(row.recorded.engine_input.words, entry.engine_input.words);
    assert.deepEqual(row.recorded.owner, entry.owner);
    assert.equal(row.recorded.next_action, entry.next_action);
  });
  // F3 is decided, so the action under it is the recorded decision and never the fallback advice.
  const clock = result.rows.find(row => row.numberLabel === "F3");
  const decided = feed.factors.find(factor => factor.code === "F3");
  assert.equal(clock.nextAction, decided.next_action, "F3's action is not the feed's recorded action");
  assert.equal(clock.nextAction, clock.recorded.next_action);
  assert.doesNotMatch(clock.nextAction, /provider/i);
  // The engine sentence is carried whole, and a source word cannot be read as the engine's answer.
  assert.match(clock.recorded.engine_input.words, /no run of this model has loaded/i);
  // Without the feed there is no record at all, and the row falls back to its own sentence rather than quoting one.
  const withoutFeed = build({ collection: undefined });
  assert.equal(withoutFeed.rows.every(row => row.recorded === null), true);
});

// The floor of the panel is still the register's own advice, and it is printed only where the feed has no record:
// the fallback is a fallback, not a second opinion that runs beside the feed's action.
test("a row without a feed record keeps the register's own next action", () => {
  const withoutFeed = build({ collection: undefined });
  const rows = withoutFeed.rows.filter(row => row.nextAction && row.recorded === null);
  assert.ok(rows.length > 0, "no row exercises the fallback");
  const withProviderAdvice = rows.filter(row => /provider/i.test(row.nextAction));
  assert.ok(withProviderAdvice.length > 0, "the register's fallback advice is not being read any more");
  // The same factor, once the feed records it, prints the feed's action instead of the fallback.
  const code = withProviderAdvice[0].numberLabel;
  const fed = build().rows.find(row => row.numberLabel === code);
  assert.notEqual(fed.nextAction, withProviderAdvice[0].nextAction);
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
    "Summary: 0 of 25 ready \u00b7 7 identified, not ready \u00b7 18 without an established identity \u00b7 " +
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

// Identification is asked of every input a factor's own requirement declares, not only of the series the contract
// happens to list. One requirement still names a further input no artefact resolves to one identity, and the
// collection feed publishes the gap on the factor's row, so the row is blocked and says which input is open -
// instead of reading as identified from the legs it does carry. A second such input was resolved on 2026-12-09,
// and its row is identified with its readiness blocker published beside the identity.
test("a factor whose own requirement names an unidentified input is not Identified", () => {
  const result = build();
  const gaps = result.rows.filter(row => row.identityGap);
  assert.deepEqual(gaps.map(row => row.numberLabel).sort(), ["F18"]);

  const front = gaps.find(row => row.numberLabel === "F18");
  assert.equal(front.identified, false);
  assert.equal(front.status, "blocked");
  assert.equal(front.identityGap.requirement, "CH-F18");
  assert.equal(front.identityGap.declared_input, "named 3M bill series");
  // The row's own sentence and next action are the gap's, not a sentence about the legs it does carry.
  assert.equal(front.reason, front.identityGap.words);
  assert.equal(front.nextAction, front.identityGap.next_action);
  assert.match(front.reason, /two competing identities/);

  // The resolved factor carries no gap, and the legs it declares still resolve on their own.
  const real = result.rows.find(row => row.numberLabel === "F20");
  assert.equal(real.identityGap, null);
  assert.equal(real.identified, true);
  assert.equal(real.status, "partial");
  assert.equal(real.legs.every(leg => leg.identified), true);

  // Without the feed the same artefacts are read and the remaining gap resolves, so the word F18 carries now
  // comes from the published gap rather than from a change somewhere else in the book.
  const withoutFeed = build({ collection: undefined });
  assert.equal(withoutFeed.rows.filter(row => row.identityGap).length, 0);
  assert.equal(withoutFeed.rows.find(row => row.numberLabel === "F18").identified, true, "F18 is not identified without the feed");
  assert.equal(result.sum.identified, withoutFeed.sum.identified - 1);
  assert.equal(result.sum.blocked, withoutFeed.sum.blocked + 1);
  // Nothing is ready either way: an identity gap is not the only reason a row is held back.
  assert.equal(result.sum.ready, 0);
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
