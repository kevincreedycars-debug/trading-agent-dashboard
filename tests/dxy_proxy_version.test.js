"use strict";

/**
 * The PROXY_BROKER_DXY binding, kept answerable.
 *
 * Three risks this file guards against, all of them real in this project's history:
 *
 *   1. a proxy quietly becoming the label - the binding must keep `is_official_cash_dxy: false`, keep the ICE
 *      register rows at UNRESOLVED, and refuse to claim it closes anything;
 *   2. a version quietly overwriting a sealed dataset - the binding must declare no overwrite, name the sealed
 *      artefacts it leaves untouched, and pin their digests;
 *   3. the tape drifting under a pinned version - a rebuilt binding must reproduce the same instrument identity
 *      and read rule, and a changed tape must be a *different* version, never a silent edit.
 *
 * The derivation tests run only when the git-ignored tape is present; the shape and refusal tests always run.
 */

const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

const ROOT = path.resolve(__dirname, "..");
const BINDING = path.join(ROOT, "data/usd-layer1-backtester/proxy-dxy-v1/proxy-dxy-binding-v1.json");
const TAPE = path.join(ROOT, "backtester", "tmp", "ftmo_dxy_cash_h1.csv");

const proxy = require("../lib/layer1_backtesting/dxy_proxy_version");
const { ownerDecisions } = require("../lib/layer1_backtesting/owner_decisions");

const binding = JSON.parse(fs.readFileSync(BINDING, "utf8"));
const tapePresent = fs.existsSync(TAPE);
const SKIP = tapePresent ? false : "the git-ignored broker tape is absent from this checkout";

test("the binding is a named proxy version that preserves every earlier version", () => {
  assert.equal(binding.schema_version, "usd-l1-proxy-dxy-version-v1");
  assert.equal(binding.version, "USD-L1-25F-PROXY-DXY-v1.0.0");
  assert.equal(binding.label, "PROXY_BROKER_DXY");
  assert.equal(binding.lineage, "USD-L1-25F-H1-v0.1.2");
  for (const earlier of ["USD-L1-25F-H1-v0.1.0", "USD-L1-25F-H1-v0.1.1-dxy-cash", "USD-L1-25F-H1-v0.1.2"]) {
    assert.ok(binding.preserves.includes(earlier), `${earlier} must stay preserved`);
  }
  assert.equal(binding.package_unchanged, "USD-L1-25F-H1-v0.1.0");
});

test("the instrument is never the official index and never borrows its name", () => {
  assert.equal(binding.instrument.is_official_cash_dxy, false);
  assert.equal(binding.instrument.kind, "broker_cfd");
  assert.match(binding.instrument.symbol, /DXY\.cash/);
  assert.match(binding.label_policy.forbidden, /bare name 'DXY'/);
  assert.match(binding.instrument.why_it_cannot_be_reported_as_test_1, /official/);
});

test("the requirements binding leaves every register row exactly where it was", () => {
  assert.deepEqual(
    binding.requirements_binding.rows.map((row) => row.requirement),
    ["CH-F5", "CH-F11", "CH-F12", "CH-F13"]
  );
  for (const row of binding.requirements_binding.rows) {
    assert.equal(row.register_status, "UNRESOLVED", `${row.requirement} must still read UNRESOLVED`);
    assert.equal(row.official_status_unchanged, true);
    assert.equal(row.closes_requirement, false);
  }
  assert.match(binding.requirements_binding.summary, /closes none/);
});

test("the owner decision is quoted, not paraphrased, and carries what it does not license", () => {
  assert.equal(binding.owner_decision.id, "OD-6");
  assert.equal(binding.owner_decision.dated_on, "2026-12-10");
  assert.ok(
    binding.owner_decision.quoted.some((line) => line.includes("This is not blanket approval to substitute other instruments.")),
    "the limit of the approval must be quoted, not summarised"
  );
  assert.ok(binding.owner_decision.does_not_license.some((line) => /moving CH-F5, CH-F11/.test(line)));
  // The screen's five-decision panel (OD-1..OD-5) is a published artefact and is deliberately not extended here:
  // this decision binds a version, it does not add a dashboard section. OD-6 and OD-7 are appended to the shared
  // file without disturbing the five, and the screen keeps publishing exactly those five.
  const panel = ownerDecisions().map((entry) => entry.id);
  assert.deepEqual(panel.slice(0, 5), ["OD-1", "OD-2", "OD-3", "OD-4", "OD-5"]);
  assert.deepEqual(
    panel.slice(5),
    ["OD-6", "OD-7"],
    "the only decisions added after the published five are OD-6 and OD-7; anything else would reorder a sealed panel"
  );
});

test("a new version never overwrites a sealed dataset, and names what it leaves untouched", () => {
  assert.equal(binding.storage.overwrites, null);
  assert.equal(binding.storage.dataset_version, 1);
  for (const sealed of proxy.SEALED_UNTOUCHED) {
    assert.ok(binding.storage.sealed_untouched.includes(sealed), `${sealed} must be named as untouched`);
  }
  for (const [file, digest] of Object.entries(binding.evidence.digests)) {
    assert.match(digest, /^[0-9a-f]{64}$/, `${file} must carry a real digest`);
  }
  const runDigest = binding.evidence.digests[proxy.RUN_PATH];
  const actualRunDigest = require("node:crypto").createHash("sha256").update(fs.readFileSync(path.join(ROOT, proxy.RUN_PATH))).digest("hex");
  assert.equal(runDigest, actualRunDigest, "run-v1, which holds the official requirement's history, must be unchanged");
});

test("the read rule is the completed bar, and the run-v1 read is kept only for sealed history", () => {
  assert.equal(binding.read_rule.adopted.id, "close_of_the_bar_ending_at_the_boundary");
  assert.equal(binding.read_rule.adopted.shift_hours, 1);
  assert.equal(binding.read_rule.adopted.observable_at, "the boundary itself");
  assert.equal(binding.read_rule.reproduced_for_sealed_history.shift_hours, 0);
  assert.match(binding.read_rule.reproduced_for_sealed_history.why, /not admissible/);
});

test("the binding on disk is what the builder produces from today's artefacts", () => {
  const rebuilt = proxy.buildProxyVersion({ root: ROOT });
  assert.deepEqual(rebuilt, binding, "a stale binding would let a document outlive the data it describes");
});

test("the coverage counts are derived from the tape, not typed into the artefact", { skip: SKIP }, () => {
  const coverage = binding.coverage;
  assert.equal(coverage.available, true);
  assert.equal(coverage.sessions, 725, "the population is run-v1's own session list");
  assert.ok(coverage.sessions_inside_the_tape_window < coverage.sessions, "the tape starts after the panel does");
  assert.equal(coverage.priced + coverage.unpriced, coverage.sessions, "every session is accounted for exactly once");
  const byCause = coverage.unpriced_by_cause;
  const summed = Object.values(byCause).reduce((total, value) => total + value, 0);
  assert.equal(summed, coverage.unpriced, "the causes must add up to the unpriced count");
  assert.equal(byCause.before_the_instruments_first_bar, coverage.sessions_before_the_tape);
  assert.equal(coverage.first_priced, "2024-12-11", "2024-12-10 has its first bar at 13:00Z, after the cutoff");
  assert.ok(coverage.boundaries_moved_by_the_correction > 0, "the correction must be visible in the data");
  assert.deepEqual(binding.read_rule.assertion, { violations: 0, sample: [], admissible: true });

  const june = coverage.genuine_gap_runs.filter((run) => run.from >= "2025-06-01" && run.to <= "2025-07-01");
  assert.ok(june.length > 0, "the June-2025 export hole must be reported as a genuine gap, not folded into a Friday");
  const juneSessions = june.reduce((total, run) => total + run.sessions, 0);
  assert.equal(juneSessions, 13, "the June hole reports 13 non-Friday sessions; its 3 Fridays are structurally unpriced");
  assert.match(coverage.gap_note, /16 sessions a re-export would close/);
});

test("the recovery request names the broker windows and routes them without a purchase", () => {
  const request = binding.recovery_requests;
  assert.match(request.route, /existing authorised broker access/);
  assert.match(request.route, /no purchase/);
  assert.ok(request.windows.head.includes("2024-12-10"));
  assert.ok(request.windows.export_hole.includes("2025-06-09..2025-06-30"));
  assert.ok(request.windows.tail.includes("2026-11-12..2026-11-30"));
  assert.match(request.not_attempted_here, /terminal_info\(\) is None/);
});

test("the rights position is recorded as not held rather than implied by the owner's approval", () => {
  assert.equal(binding.rights.lane_recorded, false);
  assert.match(binding.rights.position, /no recorded usage right/);
  assert.equal(binding.rights.owner_approval_is_not_third_party_permission, true);
  assert.equal(binding.rights.terms_document_held, false);
});
