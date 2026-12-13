"use strict";

// Dataset version 7, held at the points a seal goes wrong.
//
// A seal is an identity statement: input, bundle, bytes, covered sessions. It is not a completeness claim and not a
// readiness claim, and the tests below hold both halves - the identities reproduce, and the file says in its own
// words that storage is not sealed, that the model binding is open and that a packaged input satisfies no factor.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..");
const read = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));

const sealModule = require("../lib/layer1_backtesting/h1_dataset_seal");

const SEAL = read(sealModule.SEAL_PATH);
const READBACK = read(sealModule.READBACK_PATH);
const RUN = read(sealModule.RUN_PATH);
const clone = (value) => JSON.parse(JSON.stringify(value));

test("the committed seal is exactly what a fresh build produces", () => {
  assert.deepEqual(SEAL, sealModule.buildSeal({ root: ROOT }), "the committed seal is not the builder's own output");
  assert.equal(SEAL.dataset_version, sealModule.DATASET_VERSION);
  assert.equal(SEAL.dataset_version, 7);
  assert.equal(SEAL.kind, "evidence_bundle_seal");
  assert.equal(SEAL.point_at, "checkout_evidence_bundles");
});

test("the read-back reproduces every identity and says so", () => {
  assert.equal(READBACK.result, "REPRODUCES");
  assert.deepEqual(READBACK.problems, []);
  assert.equal(READBACK.dataset_version, SEAL.dataset_version);
  assert.equal(READBACK.totals.inputs, sealModule.INPUT_ORDER.length);
  assert.equal(READBACK.totals.present, 8, "eight bundles are present and the calendar bundle is absent");
  assert.equal(READBACK.totals.reproducing, READBACK.totals.inputs);
  for (const row of READBACK.inputs) {
    assert.equal(row.sha256_matches, true, `${row.input} does not reproduce`);
    assert.equal(row.coverage_matches, true, `${row.input} coverage does not reproduce`);
  }
});

test("the sealed coverage is the 521-session run's own missing counts, computed independently", () => {
  for (const [input, missing] of Object.entries(RUN.coverage.missing_by_input)) {
    const entry = SEAL.packages.find((row) => row.input === input);
    assert.ok(entry, `${input} is not in the seal`);
    assert.equal(entry.missing_in_window, missing, `${input} missing count disagrees with the run record`);
    assert.equal(entry.sessions_in_window, SEAL.window.sessions - missing);
    assert.equal(entry.run_recorded_missing_in_window, missing);
  }
  assert.equal(SEAL.coverage.sessions_requested, 521);
  assert.deepEqual(SEAL.coverage.inputs_short.map((row) => row.input).sort(), [
    "broad",
    "calendar",
    "front",
    "gold",
    "ice",
    "qqq",
    "real",
    "spread",
    "vix",
  ]);
});

test("the absent calendar bundle is named, not silently zero", () => {
  const calendar = SEAL.packages.find((row) => row.input === "calendar");
  assert.equal(calendar.present, false);
  assert.equal(calendar.sha256, null);
  assert.equal(calendar.sessions_in_window, 0);
  assert.equal(calendar.missing_in_window, 521);
  assert.deepEqual(SEAL.coverage.inputs_absent, ["calendar"]);
});

test("the seal states the storage seal it cannot produce, and checks whether its builder is here", () => {
  assert.equal(SEAL.storage.seal_available, false);
  assert.equal(SEAL.storage.read_from_storage, false);
  assert.equal(SEAL.storage.dgs2_seal_builder, "scripts/seal_dataset_version.js");
  assert.equal(
    SEAL.storage.dgs2_seal_builder_present,
    fs.existsSync(path.join(ROOT, "scripts/seal_dataset_version.js")),
    "the seal's own statement about the missing builder is wrong"
  );
  assert.match(SEAL.storage.why, /not in this checkout/);
  assert.match(SEAL.storage.dgs2_session_package_seal_is, /not over input bundles/);
});

test("the seal binds itself to no executable and keeps every factor unready", () => {
  assert.equal(SEAL.model_binding.executable, null);
  assert.equal(SEAL.model_binding.binding_status, "PENDING_COORDINATOR_SELECTION");
  assert.ok(SEAL.what_this_does_not_establish.some((line) => /a packaged input is not a satisfied factor/.test(line)));
  assert.ok(SEAL.what_this_does_not_establish.some((line) => /receipts/.test(line)));
  for (const entry of SEAL.packages.filter((row) => row.present)) {
    assert.ok(entry.receipts === null || entry.receipts === 0, `${entry.input} claims ${entry.receipts} receipt(s)`);
  }
});

test("a changed bundle byte stops the seal from reproducing", () => {
  const tampered = clone(SEAL);
  tampered.packages[0].sha256 = "0".repeat(64);
  const assessment = sealModule.assessSeal(tampered, { root: ROOT });
  assert.equal(assessment.ok, false);
  assert.ok(assessment.problems.some((problem) => problem.includes(tampered.packages[0].input)));
});

test("a seal that claims a storage seal or an executable is refused", () => {
  const claiming = clone(SEAL);
  claiming.storage.seal_available = true;
  claiming.model_binding.executable = "usd_l1_25f_h1";
  const assessment = sealModule.assessSeal(claiming, { root: ROOT });
  assert.equal(assessment.ok, false);
  assert.ok(assessment.problems.some((problem) => problem.includes("storage-side seal")));
  assert.ok(assessment.problems.some((problem) => problem.includes("executable")));
});

test("the seal reads the bundles and writes nothing to them", () => {
  const before = fs.readdirSync(path.join(ROOT, sealModule.EVIDENCE_DIR)).sort();
  const rebuilt = sealModule.buildSeal({ root: ROOT });
  const after = fs.readdirSync(path.join(ROOT, sealModule.EVIDENCE_DIR)).sort();
  assert.deepEqual(after, before, "building the seal changed the evidence directory");
  assert.equal(rebuilt.set_sha256, SEAL.set_sha256);
});
