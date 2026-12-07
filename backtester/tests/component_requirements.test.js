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

test("every row names dependencies of its own element, a next action and an owner the register lists", () => {
  Object.keys(register.elements).forEach(elementId => {
    const declared = (backtest.elements[elementId].dependencies || []).map(dep => dep.id);
    rows(elementId).forEach(row => {
      assert.equal(typeof row.requirement, "string");
      assert.equal(row.requirement.length > 0, true, `${elementId}/${row.id} names its requirement`);
      assert.equal(row.deps.length > 0, true, `${elementId}/${row.id} stands on at least one dependency`);
      row.deps.forEach(dep => {
        assert.equal(declared.includes(dep), true, `${elementId}/${row.id} names ${dep}, which its element depends on`);
      });
      assert.equal(
        typeof row.next === "string" && row.next.length > 0,
        true,
        `${elementId}/${row.id} states the next action, so the panel never has to invent one`
      );
      assert.equal(Object.prototype.hasOwnProperty.call(register.owners, row.owner), true, `${elementId}/${row.id} has a registered owner`);
    });
  });
});

test("the table speaks in the three columns a reader asks for, and the five statuses are the only ones", () => {
  assert.deepEqual(
    register.columns,
    ["What is missing", "Next action", "Who handles it"],
    "the table answers what is missing, what happens next and who handles it; the status sits under the requirement it describes rather than in a column of its own"
  );
  assert.deepEqual(
    register.statuses.map(status => status.label),
    ["Ready", "In progress", "Missing", "Needs a decision", "Not yet checked"],
    "the panel uses the five agreed statuses and no others"
  );
  // The panel's own vocabulary has to agree with the register, or a browser would read one word and a node test another.
  register.statuses.forEach(status => {
    assert.equal(status.word.length > 0, true, `${status.key} carries the word a sentence uses`);
    assert.equal(status.meaning.length > 0, true, `${status.key} says what it means`);
  });
});

test("the register is bound to this backtest's own identity, not to another model's", () => {
  const identity = register.identity;
  const published = manifest.build.gatherer.identity;
  assert.equal(register.backtest, backtest.id);
  assert.equal(identity.backtest, backtest.id);
  assert.equal(identity.candidate, published.research_specification.id, "the candidate is the registered specification");
  assert.equal(identity.model, published.executable_model.id, "the model is the one the gatherer publishes");
  assert.deepEqual(identity.assignment, published.gatherer_assignment, "the assignment is the registered one");
  assert.equal(identity.requirements.chains, 25, "the requirement set is the 25-chain register, not a component list");
  assert.equal(identity.backtest_label, backtest.label, "the brief names the backtest the page offers");
  assert.equal(identity.model_label, "USD 25-factor model");
  assert.equal(backtest.model_label, identity.model_label, "the page and the register use one user-facing model name");
  // The scope label names the dataset version the engine actually read by pointing at the card, and names the delivery
  // note for a later version instead of typing its number or its totals: a reader must not have to infer the dataset
  // scope from a version number alone, and a number copied into this text goes stale the next time the gatherer stores.
  // It sits behind the panel's closed "Technical details" disclosure, so the reader meets the rows first and the
  // scope statement one press later - the statement is kept, not dropped.
  assert.equal(
    register.technical.includes("Last validated engine input: the dataset version the card names"),
    true,
    "the panel must state the last validated engine input where the reader meets the rows"
  );
  assert.match(
    register.technical,
    /gatherer-delivery-note-v1\.json.*not republished/,
    "a delivered package is never counted as this register's"
  );
  assert.equal(
    /\bversion \d|\b\d+ packages\b/i.test(register.technical),
    false,
    "the technical line must not type a version number or a package total the published evidence already carries"
  );
  assert.equal(
    /\bversion \d|\b\d+ packages\b/i.test(register.intro),
    false,
    "the intro must not type a version number or a package total the published evidence already carries"
  );
  assert.match(identity.register_path, /usd-l1-london-pit-conditional/, "the register points at this assignment's own package");
  // Nothing here names the other book: a requirement set that mentioned H1 or the older book would be another model's.
  const text = JSON.stringify(register);
  assert.equal(/\bH1\b/.test(text), false, "no component requirement is drawn from the H1 book");
  assert.equal(/older book/i.test(text), false, "no component requirement is drawn from the older book");
});

test("an empty panel asks for a selection or names the mismatch, and still says what happens next", () => {
  ["select", "mismatch", "unreadable", "unreported", "next_action", "next_owner"].forEach(key => {
    assert.equal(
      Object.prototype.hasOwnProperty.call(register.empty, key),
      true,
      `the register supplies the "${key}" wording, so an empty panel is never a blank box`
    );
  });
  assert.equal(register.empty.select.title, "Select a backtest.");
  assert.equal(register.empty.mismatch.title, "Backtest identity mismatch.");
  assert.equal(register.empty.title, "Requirements not yet defined");
  assert.equal(register.empty.unreported, "Not yet reported.");
  // An empty panel that named no owner would leave the reader guessing who to ask.
  assert.match(register.empty.next_owner, /Astra|coordinator/i);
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
  assert.equal(otherBacktest.reason, "mismatch");
  assert.deepEqual(otherBacktest.rows, []);
  assert.equal(otherBacktest.expected.backtest, register.backtest);
  assert.equal(otherBacktest.received.backtest, "some-other-backtest");

  const otherAsset = evaluate("strategy", { asset: "EUR" });
  assert.equal(otherAsset.reason, "mismatch");
  assert.deepEqual(otherAsset.rows, []);

  const noSelection = api.evaluate(register, { element: { id: "strategy" }, deps: [] });
  assert.equal(noSelection.reason, "select", "nothing selected asks for a selection rather than defaulting to a model");
  assert.deepEqual(noSelection.rows, []);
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

test("the brief carries the dataset, the action, the deliverable and the completion check", () => {
  const result = evaluate("history", { deps: reports("history", "missing") });
  const text = api.brief(result, register, { backtest });
  const open = result.rows.filter(row => row.status !== "ready");
  assert.ok(open.length, "the history card has open work to brief");

  assert.equal(text.includes(register.identity.dataset.id), true, "the brief names the dataset the selection reads");
  assert.equal(
    text.includes(register.identity.period.start) && text.includes(register.identity.period.end),
    true,
    "the brief names the period it applies to"
  );
  assert.equal(text.includes(register.identity.candidate), true, "the brief names the registered candidate");
  assert.equal(text.includes(register.identity.model), true, "the brief names the executable model");
  assert.equal(text.includes(register.identity.model_label), true, "and the model's user-facing name");
  open.forEach(row => {
    assert.equal(text.includes("Next: " + row.next), true, `${row.id} carries the specific action, not just a status`);
    assert.equal(
      text.includes(row.requirement),
      true,
      `${row.id} carries the requirement it is about`
    );
  });
  assert.equal(text.includes("Expected deliverable:"), true, "each task says what it should produce");
  assert.equal(text.includes("Completion check:"), true, "each task says how completion is checked");
  assert.equal(text.includes(backtest.label), true, "the completion check names the backtest it is checked against");

  // Evidence the page has not read is reported as such: a brief for an unread card never leaves the field blank.
  const unread = api.brief(evaluate("history", { deps: [] }), register, { backtest });
  assert.equal(unread.includes(register.empty.unreported), true, "unsupplied evidence reads Not yet reported.");
});
test("every row in the brief carries the status word the panel shows", () => {
  const result = evaluate("matrix", { status: "in_progress" });
  const text = api.brief(result, register, { backtest });
  result.rows.forEach(row => {
    assert.equal(text.includes(row.label), true, `the brief prints ${row.label} for ${row.id}`);
  });
  assert.equal(text.includes("Needs a decision") && result.sum.byStatus.decision === undefined, false);
});
