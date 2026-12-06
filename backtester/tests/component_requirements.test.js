"use strict";

// One panel answers "what does this component require" behind every card of the Backtest Engine v2 drawing, and it
// draws only what the register says and the page's own dependency reports already said. These are the promises the
// panel makes that do not need a browser: a row is the worst of the dependencies it names, a dependency the page
// cannot see leaves the row unchecked rather than ready, a row registered as a decision reads needing a decision
// instead of missing, a register written for another asset or backtest draws no row at all, and the brief requests
// work with the registered identity attached rather than claiming anything was received, accepted or started.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const api = require("../assets/component-requirements.js");
const register = require("../assets/component-requirements.register.json");
const manifest = require("../assets/backtest-engine-v2.manifest.json");

const backtest = manifest.build.assets[0].backtests[0];
const asset = manifest.build.assets[0];

function reports(elementId, status) {
  const spec = backtest.elements[elementId];
  return ((spec && spec.dependencies) || []).map(dep => ({
    id: dep.id,
    label: dep.label,
    status: status || "available"
  }));
}

function rows(elementId) {
  return register.elements[elementId].rows;
}

function evaluate(elementId, options) {
  const opts = options || {};
  const declared = backtest.elements[elementId];
  return api.evaluate(register, {
    element: { id: elementId, title: declared ? declared.title : "" },
    backtest: opts.backtest || backtest,
    asset: opts.asset || asset.id,
    deps: opts.deps || reports(elementId, opts.status)
  });
}

test("the register is the requirement set for this page's own asset and backtest, element for element", () => {
  assert.match(String(register.schema_version), /component-requirements-v\d+$/, "the register names its own schema version");
  assert.equal(register.asset, asset.id, "the register names the asset this drawing opens on");
  assert.equal(register.backtest, backtest.id, "the register names the backtest this drawing opens on");
  assert.deepEqual(
    Object.keys(register.elements).sort(),
    Object.keys(backtest.elements).sort(),
    "every element the drawing draws is registered, and nothing else is"
  );
  assert.equal(api.url, "backtester/assets/component-requirements.register.json");
  assert.equal(
    fs.existsSync(path.join(__dirname, "..", "..", api.url)),
    true,
    "the path the panel fetches is the register that ships"
  );
});

test("every row names dependencies of its own element and an owner the register lists", () => {
  Object.keys(register.elements).forEach(elementId => {
    const declared = (backtest.elements[elementId].dependencies || []).map(dep => dep.id);
    rows(elementId).forEach(row => {
      assert.equal(typeof row.requirement, "string");
      assert.equal(row.requirement.length > 0, true, `${elementId}/${row.id} names its requirement`);
      assert.equal(row.deps.length > 0, true, `${elementId}/${row.id} stands on at least one dependency`);
      row.deps.forEach(dep => {
        assert.equal(declared.includes(dep), true, `${elementId}/${row.id} names ${dep}, which its element depends on`);
      });
      assert.equal(Object.prototype.hasOwnProperty.call(register.owners, row.owner), true, `${elementId}/${row.id} has a registered owner`);
    });
  });
});

test("a row is the weakest dependency it names, never the best", () => {
  Object.keys(register.elements).forEach(elementId => {
    const all = evaluate(elementId);
    assert.equal(all.state, "defined");
    assert.equal(all.sum.open, 0, `${elementId}: every row reads ready when every dependency is available`);

    const first = reports(elementId)[0];
    const deps = reports(elementId).map(dep => Object.assign({}, dep, { status: dep.id === first.id ? "missing" : "available" }));
    const one = evaluate(elementId, { deps });
    rows(elementId).forEach(row => {
      const answer = one.rows.find(item => item.id === row.id);
      if (row.deps.includes(first.id)) {
        assert.notEqual(answer.status, "ready", `${elementId}/${row.id} names ${first.id}, so it cannot read ready while it is missing`);
      } else {
        assert.equal(answer.status, "ready", `${elementId}/${row.id} does not name ${first.id}`);
      }
    });
    assert.equal(one.sum.open, rows(elementId).filter(row => row.deps.includes(first.id)).length);
  });
});

test("a dependency the page cannot report leaves the row unchecked rather than ready", () => {
  Object.keys(register.elements).forEach(elementId => {
    const unseen = evaluate(elementId, { deps: [] });
    assert.equal(unseen.state, "defined");
    assert.equal(unseen.sum.ready, 0, `${elementId}: no row is ready on evidence the page did not read`);
    assert.equal(unseen.sum.unchecked, unseen.sum.total);
    unseen.rows.forEach(row => {
      assert.equal(row.status, "unchecked");
      assert.equal(row.readings.every(reading => reading.read === false), true);
    });
  });
  // A dependency reported in a vocabulary the panel does not know is not allowed to become a pass.
  const unknown = evaluate("history", {
    deps: reports("history").map(dep => Object.assign({}, dep, { status: "something_new" }))
  });
  assert.equal(unknown.sum.ready, 0);
});

test("a decision is its own state: an owner has to choose before any work can start", () => {
  const decision = rows("strategy").find(row => row.decision);
  assert.ok(decision, "the register marks at least one requirement as a decision");
  const missing = reports("strategy").map(dep => Object.assign({}, dep, {
    status: decision.deps.includes(dep.id) ? "missing" : "available"
  }));
  const result = evaluate("strategy", { deps: missing });
  const answer = result.rows.find(row => row.id === decision.id);
  assert.equal(answer.status, "decision");
  assert.equal(answer.label, "Needs a decision");
  assert.equal(answer.word, "needing a decision");
  assert.equal(answer.decision, true);
  assert.equal(result.sum.byStatus.decision, 1);
  // The same row is missing - not a decision - once the evidence merely says the work has not begun.
  const progress = reports("strategy").map(dep => Object.assign({}, dep, {
    status: decision.deps.includes(dep.id) ? "in_progress" : "available"
  }));
  assert.equal(evaluate("strategy", { deps: progress }).rows.find(row => row.id === decision.id).status, "in_progress");
});

test("a register written for another asset or backtest draws no row at all", () => {
  const otherBacktest = evaluate("strategy", { backtest: { id: "some-other-backtest" } });
  assert.equal(otherBacktest.state, "undefined");
  assert.equal(otherBacktest.reason, "unregistered");
  assert.deepEqual(otherBacktest.rows, []);
  assert.equal(otherBacktest.expected.backtest, register.backtest);
  assert.equal(otherBacktest.received.backtest, "some-other-backtest");

  const otherAsset = evaluate("strategy", { asset: "EUR" });
  assert.equal(otherAsset.reason, "unregistered");
  assert.deepEqual(otherAsset.rows, []);

  const noSelection = api.evaluate(register, { element: { id: "strategy" }, deps: [] });
  assert.equal(noSelection.reason, "unregistered", "nothing selected is not this register's backtest either");
});

test("an element the register does not name, and a register that will not read, are refused rather than guessed", () => {
  const undeclared = evaluate("not_a_step");
  assert.equal(undeclared.state, "undefined");
  assert.equal(undeclared.reason, "undeclared");
  assert.deepEqual(undeclared.rows, []);

  const unreadable = api.evaluate(null, { element: { id: "strategy" }, backtest, asset: asset.id, deps: [] });
  assert.equal(unreadable.state, "undefined");
  assert.equal(unreadable.reason, "unreadable");
  assert.deepEqual(unreadable.rows, []);

  const malformed = api.evaluate({ asset: asset.id, backtest: backtest.id }, { element: { id: "strategy" }, backtest, asset: asset.id, deps: [] });
  assert.equal(malformed.reason, "unreadable", "a register with no elements is unreadable, not empty");
});

test("the brief requests work with the registered identity attached", () => {
  const deps = reports("strategy", "missing");
  const result = evaluate("strategy", { deps });
  const text = api.brief(result, register, { backtest });

  assert.match(text, /^TASK BRIEF/);
  assert.match(text, new RegExp(backtest.id));
  assert.match(text, new RegExp(register.identity.asset));
  assert.match(text, /Registered backtest:/);
  assert.match(text, new RegExp(register.copy.not_claimed_heading.toUpperCase()));
  register.copy.not_claimed.forEach(line => assert.equal(text.includes(line), true, "the brief carries what it does not claim"));
  assert.match(text, /request for work/i);

  const open = result.rows.filter(row => row.status !== "ready");
  assert.equal(open.length, result.sum.open);
  open.forEach(row => {
    assert.equal(text.includes(row.requirement), true, "every open requirement is named");
    assert.equal(text.includes(row.owner.label), true, "with the agent who answers for it");
  });
  // A brief for work that has not started never says it has: the only sentence that mentions receipt is the one
  // that disclaims it.
  const claimPattern = /\b(received|accepted|started|completed)\b/i;
  const beforeClaims = text.split(/WHAT THIS BRIEF DOES NOT CLAIM/i)[0];
  beforeClaims.split("\n").filter(line => claimPattern.test(line)).forEach(line => {
    assert.match(line, /does not claim/i, `the brief mentions receipt only to disclaim it: ${line}`);
  });
});

test("a brief with nothing open asks for no work and says so", () => {
  const result = evaluate("baseline");
  assert.equal(result.sum.open, 0);
  const text = api.brief(result, register, { backtest });
  assert.match(text, /does not claim/i);
  assert.equal(text.includes(register.copy.none_open), true, "an all-ready component requests nothing");
  result.rows.forEach(row => assert.equal(text.includes(row.requirement), true));
});

test("every row in the brief carries the status word the panel shows", () => {
  const result = evaluate("matrix", { status: "in_progress" });
  const text = api.brief(result, register, { backtest });
  result.rows.forEach(row => {
    assert.equal(text.includes(row.label), true, `the brief prints ${row.label} for ${row.id}`);
  });
  assert.equal(text.includes("Needs a decision") && result.sum.byStatus.decision === undefined, false);
});
