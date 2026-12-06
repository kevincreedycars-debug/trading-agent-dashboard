"use strict";

/**
 * The gatherer's dataset as a selectable input source for the engine's own loader.
 *
 * What is pinned here is the selection, not a value: a version that is held is read and its six package
 * identities come through, a version that is not held is refused by name, a file whose own version is not
 * the one asked for is refused rather than read as if it were, and an input that names no dataset keeps
 * reading the bundle set it read before. The last case is the one that matters most: adding a selection
 * must not move any input nobody selected.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const gathererDataset = require("../lib/layer1_backtesting/gatherer_dataset");
const { prepareInputs, DEFAULT_EVIDENCE_DIR } = require("../lib/layer1_backtesting/input_preparation");

const ROOT = path.resolve(__dirname, "..");
const readJson = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));

const CONTRACT = readJson("data/usd-layer1-inputs/contract-v1.json");

/** The declared contract in the shape `normaliseContract` takes; the same mapping the verifier uses. */
function contractFor(keys) {
  const inputs = CONTRACT.h1_inputs
    .filter((input) => keys.includes(input.key))
    .map((input) => ({
      key: input.key,
      label: input.key,
      source: input.source,
      instrument: input.instrument,
      transform: input.transform,
      max_age_hours: input.max_age_hours,
      min_operands: input.min_operands,
      kind: "series",
      lookback_rule: "operands"
    }));
  const factors = CONTRACT.factors
    .filter((factor) => keys.includes(factor.h1_input))
    .map((factor) => ({ id: factor.id, name: factor.name, role: factor.role, input: factor.h1_input }));
  return { inputs, factors };
}

function preparedFront({ datasets }) {
  const window = { start: "2026-11-26", end: "2026-11-30", sessions: ["2026-11-26", "2026-11-27", "2026-11-30"] };
  const prepared = prepareInputs({
    contract: contractFor(["front", "vix"]),
    window,
    root: ROOT,
    dir: DEFAULT_EVIDENCE_DIR,
    datasets,
    sessions: window.sessions.map((date) => ({ date }))
  });
  return prepared.inputs.find((input) => input.key === "front");
}

test("dataset version 3 is selected by name and brings its six package identities", () => {
  const selection = gathererDataset.resolve({ root: ROOT, key: "front", version: 3 });
  assert.equal(selection.ok, true, selection.reason || "");
  assert.equal(selection.dataset.dataset_version, 3);
  assert.equal(selection.dataset.packages.length, 6);
  assert.equal(selection.dataset.hashes_reproduced, 6);
  for (const pkg of selection.dataset.packages) {
    assert.match(pkg.package_id, /^us_2y_yield-[0-9a-f]{16}$/);
    assert.match(pkg.content_sha256, /^[0-9a-f]{64}$/);
    assert.match(pkg.session_date, /^\d{4}-\d{2}-\d{2}$/);
  }
});

test("a dataset version that is not held is refused by name, not approximated", () => {
  const selection = gathererDataset.resolve({ root: ROOT, key: "front", version: 9 });
  assert.equal(selection.ok, false);
  assert.match(selection.reason, /no gatherer dataset version 9 exists for front/);
  assert.equal(selection.document, undefined);
});

test("a file whose own version is not the one selected is refused", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "gatherer-dataset-"));
  const dir = path.join(root, gathererDataset.DATASET_DIR);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, "front.v3.json"),
    JSON.stringify({
      dataset: { provider: "data-gatherer", dataset_version: 2, packages: [{}, {}], hashes_reproduced: 2 },
      records: [{ session_date: "2026-11-23" }, { session_date: "2026-11-24" }]
    })
  );
  const selection = gathererDataset.resolve({ root, key: "front", version: 3 });
  assert.equal(selection.ok, false);
  assert.match(selection.reason, /carries dataset version 2, not the 3 that was selected/);
});

test("the loader reads the selected dataset version for the input that names it", () => {
  const front = preparedFront({ datasets: { front: 3 } });
  assert.equal(front.dataset.provider, "data-gatherer");
  assert.equal(front.dataset.state, "selected");
  assert.equal(front.dataset.version, 3);
  assert.equal(front.dataset.package_count, 6);
  assert.equal(front.bundle.path, "data/usd-layer1-backtester/gatherer/front.v3.json");
  assert.equal(front.bundle.present, true);
  assert.match(front.bundle.sha256, /^[0-9a-f]{64}$/);
  // The records are incomplete against a six-observation transform and the loader says so, per record,
  // rather than reading an empty bundle as a pass.
  assert.equal(front.bundle.errors.length > 0, true);
});

test("an input that names no dataset keeps reading the bundle set it read before", () => {
  const front = preparedFront({ datasets: null });
  assert.equal(front.dataset.provider, "h1-bundle");
  assert.equal(front.dataset.version, null);
  assert.equal(front.bundle.path, `${DEFAULT_EVIDENCE_DIR}/front.json`);
  assert.equal(front.bundle.present, true);
});

// The selection the controller makes is the only dataset this input may read. A version that is not held, or a
// file whose own version is not the one selected, blocks the input: it is never scored from a bundle that was
// not selected, and the H1 bundle set does not stand in for it.
test("an incompatible dataset version blocks the input instead of falling back to another dataset", () => {
  const front = preparedFront({ datasets: { front: 9 } });
  assert.equal(front.dataset.state, "refused");
  assert.equal(front.dataset.version, null);
  assert.equal(front.bundle.present, false);
  assert.equal(front.bundle.records, 0);
  assert.match(front.bundle.errors.join(" "), /no gatherer dataset version 9 exists for front/);
  assert.notEqual(front.bundle.path, `${DEFAULT_EVIDENCE_DIR}/front.json`);
});

test("only the named input is routed to the gatherer; the rest are untouched", () => {
  const window = { start: "2026-11-30", end: "2026-11-30", sessions: ["2026-11-30"] };
  const prepared = prepareInputs({
    contract: contractFor(["front", "vix"]),
    window,
    root: ROOT,
    dir: DEFAULT_EVIDENCE_DIR,
    datasets: { front: 3 },
    sessions: [{ date: "2026-11-30" }]
  });
  const vix = prepared.inputs.find((input) => input.key === "vix");
  assert.equal(vix.dataset.provider, "h1-bundle");
  assert.equal(vix.bundle.path, `${DEFAULT_EVIDENCE_DIR}/vix.json`);
  assert.equal(prepared.inputs.find((input) => input.key === "front").dataset.provider, "data-gatherer");
});
