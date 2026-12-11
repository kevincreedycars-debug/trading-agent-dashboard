"use strict";

// The selection contract, held at the four points a run can enter.
//
// The incident these tests reproduce: the page detected H1 progress under the selected model and H1 was executed
// anyway. Nothing refused the run, because the binding was only ever *rendered*. These tests put the binding in
// front of collection, dataset assembly, engine start and result publication, and require a refusal - so the same
// inputs fail a test instead of producing an artefact.
//
// The second half is the sharper one: `usd_l1_25f_h1` is a valid registration. It has its own version, its own
// nine declared input keys and a package that reproduces its fixture. None of that makes it valid for
// `usd-25-factor-research`, which binds `usd-layer1-challenger-v1`, and the refusal has to survive the
// registration rather than depend on the model being unknown.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..");
const read = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));

const identity = require("../lib/layer1_backtesting/target_model_identity");
const registry = require("../backtester/lib/usd_layer1_backtester/model_registry");

const SELECTION = identity.selectionBinding({ root: ROOT });
const H1 = registry.requireModel("usd_l1_25f_h1");
const CHALLENGER = registry.requireModel("challenger_v1");

/** The executable the run actually supplies, per stage and, optionally, per declaration. */
function executable(overrides) {
  return Object.assign(
    {
      model_key: "challenger_v1",
      model_version: CHALLENGER.identity,
      input_keys: CHALLENGER.input_keys,
      dataset_version: SELECTION.dataset.version,
      period: SELECTION.period,
    },
    overrides || {}
  );
}

test("the selection binds one backtest, and the contract is read from the artefacts rather than restated", () => {
  assert.equal(SELECTION.asset, "USD");
  assert.equal(SELECTION.backtest, "usd-25-factor-research");
  assert.equal(SELECTION.candidate, "USD-L1-LONDON-PIT-CONDITIONAL");
  assert.equal(SELECTION.model.id, "usd-layer1-challenger-v1");
  assert.equal(SELECTION.assignment.id, "usd-l1-london-pit-conditional");
  assert.equal(SELECTION.assignment.version, "v0.1.2");
  assert.equal(SELECTION.requirements.chains, 25);
  assert.equal(SELECTION.requirements.requirements, 62);
  assert.equal(SELECTION.dataset.id, "dgs2-session-package-v1");
  assert.equal(SELECTION.dataset.version, "3");
  assert.equal(SELECTION.period.start, "2024-12-01");
  assert.equal(SELECTION.period.end, "2026-11-30");
  assert.equal(SELECTION.period.sessions, 521);
  // The same facts the page renders, read here from the file rather than from the page's copy of them.
  const manifest = read("backtester/assets/backtest-engine-v2.manifest.json");
  const binding = manifest.build.assets.find((asset) => asset.id === "USD").backtests
    .find((entry) => entry.id === "usd-25-factor-research").requirements.binding;
  assert.deepEqual(SELECTION.model, { id: binding.model.id, version: binding.model.version });
  assert.deepEqual(SELECTION.dataset, { id: binding.dataset.id, version: String(binding.dataset.version) });
  // A selection with no binding is refused where it is read, not defaulted into a run.
  assert.throws(
    () => identity.selectionBinding({ root: ROOT, manifest: { build: { assets: [{ id: "USD", backtests: [{ id: "usd-25-factor-research", requirements: {} }] }] } } }),
    /requirements\.binding is absent/
  );
});

test("selecting the USD 25-factor research backtest and supplying H1 is refused at every stage", () => {
  for (const stage of identity.SELECTION_STAGES) {
    const verdict = identity.assessSelection({ stage, selection: SELECTION, executable: executable({ model_key: "usd_l1_25f_h1", model_version: H1.identity, input_keys: H1.input_keys }) });
    assert.equal(verdict.ok, false, `${stage} accepted H1 under the selected model`);
    const text = verdict.problems.join(" ");
    // The refusal names both identities, so a reader can see what was selected and what would have run.
    assert.match(text, /the selection binds model usd-layer1-challenger-v1/);
    assert.match(text, /usd_l1_25f_h1 \(USD-L1-25F-H1-v0\.1\.0\)/);
    assert.match(text, /refused as the executable for this selection/);
    // And it says why H1 is refused, in the identity module's own recorded words.
    assert.match(text, /pre-evaluation hypothesis/);
    assert.throws(
      () => identity.requireSelection({ stage, selection: SELECTION, executable: executable({ model_key: "usd_l1_25f_h1", model_version: H1.identity }) }),
      /does not match the selected backtest at /
    );
  }
  // The stage list is closed: a caller cannot invent a fifth point and call it enforced.
  assert.throws(
    () => identity.assessSelection({ stage: "dashboard", selection: SELECTION, executable: executable() }),
    /unknown selection stage/
  );
});


test("a valid H1 registration is not a licence to run H1 under this selection", () => {
  // Everything a registration can prove is true, and none of it is the question the selection asks.
  assert.ok(H1, "the registry no longer carries the H1 model");
  assert.equal(H1.identity, "USD-L1-25F-H1-v0.1.0");
  assert.equal(H1.role, "challenger");
  assert.equal(H1.kind, "research");
  assert.equal(H1.cloud, false);
  assert.equal(H1.input_keys.length, 9);
  assert.equal(H1.minimum_inputs, 9);
  // The registry resolves it, and the selection still refuses it.
  assert.equal(registry.getModel("usd_l1_25f_h1"), H1);
  const verdict = identity.assessSelection({
    stage: "engine_start",
    selection: SELECTION,
    executable: executable({ model_key: "usd_l1_25f_h1", model_version: H1.identity, input_keys: H1.input_keys }),
  });
  assert.equal(verdict.ok, false);
  // The two books do not even read the same keys, which is the second, independent reason the substitution fails.
  assert.notDeepEqual(H1.input_keys.slice().sort(), CHALLENGER.input_keys.slice().sort());
});

test("an adapter that swaps one book's input contract for another's is refused even when the model is right", () => {
  const verdict = identity.assessSelection({
    stage: "collection",
    selection: SELECTION,
    executable: executable({ input_keys: H1.input_keys }),
  });
  assert.equal(verdict.ok, false);
  assert.match(verdict.problems.join(" "), /an adapter may not swap one book's input contract for another's/);
});

test("a run on another dataset version or another period is refused at every stage", () => {
  for (const stage of identity.SELECTION_STAGES) {
    const otherDataset = identity.assessSelection({
      stage,
      selection: SELECTION,
      executable: executable({ dataset_version: "6" }),
    });
    assert.equal(otherDataset.ok, false, `${stage} accepted dataset version 6 under a version-3 binding`);
    assert.match(otherDataset.problems.join(" "), /binds dataset dgs2-session-package-v1 version 3/);

    const otherPeriod = identity.assessSelection({
      stage,
      selection: SELECTION,
      executable: executable({ period: { start: "2024-01-02", end: "2026-10-12", sessions: 725 } }),
    });
    assert.equal(otherPeriod.ok, false, `${stage} accepted the 725-session panel under a 521-session binding`);
    assert.match(otherPeriod.problems.join(" "), /2024-01-02\.\.2026-10-12 \(725 sessions\)/);

    // A stage that names neither is refused too: an unnamed population is not the selected one.
    const unnamed = identity.assessSelection({
      stage,
      selection: SELECTION,
      executable: executable({ dataset_version: undefined, period: undefined }),
    });
    assert.equal(unnamed.ok, false);
    assert.match(unnamed.problems.join(" "), /must name the dataset version it reads/);
    assert.match(unnamed.problems.join(" "), /must name the period it runs/);
  }
});

test("an unregistered model is refused as a registration gap, not as a substitution", () => {
  const verdict = identity.assessSelection({
    stage: "collection",
    selection: SELECTION,
    executable: executable({ model_key: "usd_l1_something_else", model_version: "v9" }),
  });
  assert.equal(verdict.ok, false);
  assert.match(verdict.problems.join(" "), /which the shared registry does not carry/);
  assert.equal(/refused as the executable/.test(verdict.problems.join(" ")), false);
});

test("the executable the selection does bind passes at all four stages", () => {
  // The guard is not a blanket refusal: the registered model, its own input contract, the bound dataset version
  // and the registered period pass together, which is what keeps this a contract rather than a stop.
  for (const stage of identity.SELECTION_STAGES) {
    const verdict = identity.requireSelection({ stage, selection: SELECTION, executable: executable() });
    assert.equal(verdict.ok, true, `${stage} refused the selection's own model: ${verdict.problems.join("; ")}`);
    assert.deepEqual(verdict.problems, []);
    assert.equal(verdict.executable.dataset_version, "3");
    assert.equal(verdict.executable.period.sessions, 521);
  }
});
