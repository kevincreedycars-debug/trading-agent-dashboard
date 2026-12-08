"use strict";

// The engine's acceptance step: the checks that stand between a delivered dataset version and the published
// consumption record. These cases hold the step to four promises without a browser and without the gatherer: it
// refuses a version the evidence does not name, it accepts a version whose identities and digests agree - using the
// manifest's own digest field name - it writes the consumer's record only when asked and only after every check
// passes, and it holds the scoring verdict to the register's own state rather than to a fixed list of open
// requirements. A pass here is a connection between two stores, never a readiness claim and never a model-rule
// approval: while the register carries `UNRESOLVED`, scoring must be refused and named, and once the register carries
// a resolution the step reads that instead of requiring it to stay open.

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const acceptance = require("../scripts/accept_gatherer_dataset");
const consumer = require("../lib/layer1_backtesting/challenger_input_consumer");
const scoringEligibility = require("../lib/layer1_backtesting/scoring_eligibility");
const target = require("../lib/layer1_backtesting/target_model_identity");

const ROOT = path.resolve(__dirname, "..");
const REAL_RECORD = path.join(ROOT, consumer.OUTPUT_PATH);

function digest(text) {
  return crypto.createHash("sha256").update(text).digest("hex");
}

/** 521 consecutive dates, so the fixture is the size of the requested period rather than a sample of it. */
function sessionDates(count) {
  const dates = [];
  const start = Date.parse("2025-01-01T00:00:00Z");
  for (let index = 0; index < count; index += 1) {
    dates.push(new Date(start + index * 86400000).toISOString().slice(0, 10));
  }
  return dates;
}

/**
 * A store that agrees with itself at one version, laid out where the loader and the consumer look. The manifest rows
 * carry the gatherer's own digest field name (`sha256`), which is what a republished status will carry.
 */
function buildAgreeingStore({ version = 9, sessions = 521, manifestTamper = null } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "accept-gatherer-"));
  const dates = sessionDates(sessions);
  const packages = dates.map((date, index) => {
    const package_id = `us_2y_yield-${digest(`${version}-${date}`).slice(0, 16)}`;
    return { date, index, package_id, content_sha256: digest(`${version}-${date}-content`) };
  });

  const status = JSON.parse(fs.readFileSync(path.join(ROOT, consumer.STATUS_PATH), "utf8"));
  status.identity.dataset.version = String(version);
  status.package_identity.dataset_version = String(version);
  status.package_identity.storage = { ...(status.package_identity.storage || {}), packages: sessions };
  status.period = { ...status.period, sessions };

  const assignment = JSON.parse(fs.readFileSync(path.join(ROOT, consumer.ASSIGNMENT_PATH), "utf8"));
  const manifest = assignment.runtime_evidence.manifest;
  manifest.dataset_version = version;
  manifest.packages = {
    ...manifest.packages,
    count: sessions,
    dataset_version: version,
    rows: packages.map((entry, index) => {
      const row = {
        package_id: entry.package_id,
        session_date: entry.date,
        dataset_version: version,
        sha256: entry.content_sha256,
        status: "PUBLISHED_CURRENT"
      };
      if (manifestTamper && index === manifestTamper.index) Object.assign(row, manifestTamper.row(row));
      return row;
    })
  };

  const document = {
    schema_version: "usd-l1-gatherer-dataset-v1",
    dataset: {
      provider: "data-gatherer",
      dataset_version: version,
      component_id: consumer.COMPONENT.component_id,
      series_key: consumer.COMPONENT.series_key,
      hashes_reproduced: sessions,
      read_at_utc: "2026-12-07T00:00:00.000Z",
      packages: packages.map((entry) => ({
        package_id: entry.package_id,
        session_date: entry.date,
        content_sha256: entry.content_sha256,
        source_status: "PUBLISHED_CURRENT",
        session_status: {
          decision_status: "COLLECTED",
          input_completeness: "COMPLETE",
          input_verification: "VERIFIED",
          label_availability: "PENDING",
          reasons: {}
        }
      }))
    },
    records: packages.map((entry) => ({
      session_date: entry.date,
      value: 12.5,
      clock_verified: false,
      clock_basis: "ALFRED first-vintage bound",
      observed_at_utc: `${entry.date}T20:00:00Z`,
      published_at_utc: `${entry.date}T21:00:00Z`,
      received_at_utc: `${entry.date}T21:05:00Z`,
      package: {
        package_id: entry.package_id,
        content_sha256: entry.content_sha256,
        sha256_reproduced: true,
        source_status: "PUBLISHED_CURRENT"
      }
    }))
  };

  fs.mkdirSync(path.join(tmp, "data", "usd-layer1-inputs"), { recursive: true });
  fs.mkdirSync(path.join(tmp, "data", "usd-layer1-backtester", "gatherer"), { recursive: true });
  fs.writeFileSync(path.join(tmp, consumer.STATUS_PATH), JSON.stringify(status, null, 2));
  fs.writeFileSync(path.join(tmp, consumer.ASSIGNMENT_PATH), JSON.stringify(assignment, null, 2));
  fs.copyFileSync(path.join(ROOT, acceptance.IDENTITY_PATH), path.join(tmp, acceptance.IDENTITY_PATH));
  // The register travels with the store: the scoring gate is read from it, so a fixture without it is a fixture with an
  // unreadable gate rather than a permissive one.
  const registerPath = path.join(tmp, acceptance.REGISTER_PATH);
  fs.mkdirSync(path.dirname(registerPath), { recursive: true });
  fs.copyFileSync(path.join(ROOT, acceptance.REGISTER_PATH), registerPath);
  fs.writeFileSync(path.join(tmp, "data", "usd-layer1-backtester", "gatherer", `front.v${version}.json`), JSON.stringify(document, null, 2));
  return tmp;
}

function checkOf(result, id) {
  const entry = result.checks.find((item) => item.id === id);
  assert.ok(entry, `${id} must be checked on every run`);
  return entry;
}

test("this checkout cannot accept version 6: the status names another version and the export is absent", () => {
  const before = fs.readFileSync(REAL_RECORD);
  const result = acceptance.runAcceptance({ root: ROOT, datasetVersion: 6, datasetDir: ".local/engine-input/gatherer" });
  assert.equal(result.ok, false);
  assert.equal(result.would_replace_record, false);
  const versionCheck = checkOf(result, "dataset_version");
  assert.equal(versionCheck.ok, false);
  assert.ok(
    versionCheck.problems.some((line) => /identity\.dataset\.version: expected 6, received 3/.test(line)),
    "the status's own version must be named as the disagreement"
  );
  const file = checkOf(result, "dataset_file");
  assert.equal(file.ok, false);
  assert.match(file.problems.join(" "), /front\.v6\.json is absent, so nothing is selected/);
  const read = checkOf(result, "consumer_read");
  assert.equal(read.ok, false);
  assert.match(read.problems.join(" "), /refused at dataset/);
  // Scoring is refused for a reason that is not the data, so the check passes even when nothing was read.
  assert.equal(checkOf(result, "scoring_gate").ok, true);
  const gate = checkOf(result, "scoring_gate").detail;
  assert.deepEqual(gate.unresolved, ["X-06", "X-07", "X-11", "TGT-03"], "the register's own state is what the gate reads");
  assert.deepEqual(gate.resolved, []);
  // Every applicable requirement is counted, not just the four rule rows: 36 `UNRESOLVED` and 1 `CONDITIONAL`.
  assert.equal(gate.applicable_requirements, 62);
  assert.equal(gate.open_count, 37);
  assert.equal(gate.eligibility.eligible, false, "no register artefact exists, so no score is eligible on this checkout");
  assert.deepEqual(fs.readFileSync(REAL_RECORD), before, "a refused version must leave the published record byte-identical");
});

test("the published record's own version is not accepted either, because the period is not covered", () => {
  const result = acceptance.runAcceptance({ root: ROOT });
  assert.equal(result.selected, "3", "with no version given, the version under acceptance is the one the status names");
  assert.equal(checkOf(result, "candidate_model_requirements").ok, true);
  assert.equal(checkOf(result, "period").ok, true);
  assert.equal(checkOf(result, "dataset_version").ok, true);
  assert.equal(checkOf(result, "consumer_read").ok, true);
  const file = checkOf(result, "dataset_file");
  assert.equal(file.ok, false, "six records is not a 521-session period");
  assert.match(file.problems.join(" "), /6 record\(s\) for a 521-session period/);
  assert.equal(result.ok, false);
});

test("a version whose identities and digests agree is accepted, and the record is written only when asked", (t) => {
  const tmp = buildAgreeingStore();
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

  const result = acceptance.runAcceptance({ root: tmp, datasetVersion: 9 });
  const failing = result.checks.filter((entry) => !entry.ok);
  assert.equal(result.ok, true, `every check must pass: ${JSON.stringify(failing)}`);

  const identities = checkOf(result, "package_identities");
  assert.equal(identities.detail.matched, 521, "every stored package must join the manifest");
  assert.equal(identities.detail.unidentified, 0);
  assert.equal(identities.detail.mismatched, 0);
  assert.equal(identities.detail.digests_reproduced, 521);
  assert.equal(identities.detail.records_with_a_prepared_value, 521);

  assert.equal(result.record.rows.length, 521);
  assert.equal(result.record.scoring.allowed, false, "a full window does not make the model scorable");
  assert.deepEqual(result.record.scoring.blocked_by[0].requirement, ["X-06", "X-07", "X-11", "TGT-03"]);
  assert.equal(result.record.readiness.model.state, "BLOCKED");
  assert.equal(result.record.readiness.morning.state, "NOT_READY");
  assert.equal(checkOf(result, "scoring_gate").ok, true);

  const recordPath = path.join(tmp, consumer.OUTPUT_PATH);
  assert.equal(fs.existsSync(recordPath), false, "an acceptance probe writes nothing");
  assert.equal(acceptance.main(["--root", tmp, "--dataset-version", "9"]), 0);
  assert.equal(fs.existsSync(recordPath), false, "an acceptance probe still writes nothing");
  assert.equal(acceptance.main(["--root", tmp, "--dataset-version", "9", "--write"]), 0);
  const written = JSON.parse(fs.readFileSync(recordPath, "utf8"));
  assert.equal(written.ok, true);
  assert.equal(written.rows.length, 521);
  assert.equal(written.identity.dataset.version, "9");
});

test("a manifest digest that disagrees with the stored package is refused, and nothing is written", (t) => {
  const tmp = buildAgreeingStore({ manifestTamper: { index: 7, row: () => ({ sha256: digest("tampered") }) } });
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

  const result = acceptance.runAcceptance({ root: tmp, datasetVersion: 9 });
  assert.equal(result.ok, false);
  const identities = checkOf(result, "package_identities");
  assert.equal(identities.ok, false);
  assert.match(identities.problems.join(" "), /status_agreement\.mismatched: expected 0, received 1/);
  assert.match(identities.problems.join(" "), /status_agreement: the published status does not hold this set of packages/);
  // A failing acceptance may not replace the record, even when the writer is asked for it.
  assert.equal(acceptance.main(["--root", tmp, "--dataset-version", "9", "--write"]), 1);
  assert.equal(fs.existsSync(path.join(tmp, consumer.OUTPUT_PATH)), false);
});

test("a status that names another version is refused before a value is read", (t) => {
  const tmp = buildAgreeingStore();
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const statusPath = path.join(tmp, consumer.STATUS_PATH);
  const status = JSON.parse(fs.readFileSync(statusPath, "utf8"));
  status.identity.dataset.version = "8";
  fs.writeFileSync(statusPath, JSON.stringify(status, null, 2));

  const result = acceptance.runAcceptance({ root: tmp, datasetVersion: 9 });
  assert.equal(result.ok, false);
  assert.ok(
    checkOf(result, "dataset_version").problems.some((line) => /identity\.dataset\.version: expected 9, received 8/.test(line))
  );
  assert.equal(checkOf(result, "consumer_read").ok, false, "the consumer refuses a status that names another version");
});

/** The same register with the four rule rows carrying a resolution, as they would once each decision is registered. */
function withResolvedRules(registerPath) {
  const register = JSON.parse(fs.readFileSync(registerPath, "utf8"));
  register.requirements = register.requirements.map((row) =>
    ["X-06", "X-07", "X-11", "TGT-03"].includes(row.id) ? { ...row, status: "FIXED", value: "frozen-artefact-v1" } : row
  );
  return register;
}

test("the scoring gate reads the register: an unresolved row forbids a score, a resolved one is not refused", () => {
  const open = JSON.parse(fs.readFileSync(path.join(ROOT, acceptance.REGISTER_PATH), "utf8"));
  const resolved = withResolvedRules(path.join(ROOT, acceptance.REGISTER_PATH));
  const blockAll = { id: "model_rules_undefined", requirement: ["X-06", "X-07", "X-11", "TGT-03"] };

  const premature = acceptance.assessScoringGate({ register: open, scoring: { allowed: true, blocked_by: [] } });
  assert.equal(premature.ok, false, "a score while a rule is unresolved is refused");
  assert.match(premature.problems.join(" "), /scoring\.allowed is true while X-06, X-07, X-11, TGT-03 remain unresolved/);

  const unnamed = acceptance.assessScoringGate({ register: open, scoring: { allowed: false, blocked_by: [] } });
  assert.equal(unnamed.ok, false, "a disabled gate that names no requirement is not an explanation");
  assert.match(unnamed.problems.join(" "), /X-06 is unresolved and not named among the scoring blockers/);

  const held = acceptance.assessScoringGate({ register: open, scoring: { allowed: false, blocked_by: [blockAll] } });
  assert.equal(held.ok, true);
  assert.deepEqual(held.detail.unresolved, ["X-06", "X-07", "X-11", "TGT-03"]);

  // The correction: once the register resolves a row, this step must not require it to stay open.
  const stillClosed = acceptance.assessScoringGate({ register: resolved, scoring: { allowed: false, blocked_by: [blockAll] } });
  assert.equal(stillClosed.ok, true, "a resolved register is not a reason to refuse a dataset");
  assert.match(stillClosed.detail.model_rule_approval, /reads it and does not grant it/);
  assert.deepEqual(stillClosed.detail.stale_rule_blockers, ["X-06", "X-07", "X-11", "TGT-03"], "the stale citation is reported, not hidden");

  // The correction this test now holds: four resolved rows are not a scorable model. The requirements the register
  // scopes to execution, evaluation and publication are still open and no artefact is offered, so an allowed verdict
  // has nothing behind it.
  const fourOnly = acceptance.assessScoringGate({ register: resolved, scoring: { allowed: true, blocked_by: [] } });
  assert.equal(fourOnly.ok, false, "closing the four rule rows does not make the model scorable");
  assert.match(fourOnly.problems.join(" "), /requirement\(s\) still block a score/);
  assert.match(fourOnly.problems.join(" "), /without admissible eligibility evidence/);
  assert.equal(fourOnly.detail.eligibility.present, false, "no eligibility record existed, and the gate says so");
  assert.equal(fourOnly.detail.blocking.count > 0, true, "the blocking set is not empty");
  assert.ok(
    fourOnly.detail.blocking.by_scope.evaluation.includes("X-09"),
    "and its grounds are named by scope: the evaluation rows X-06 does not cover"
  );

  // A record that merely says it is eligible is not evidence: the fields it must carry are re-read.
  const closedRegister = { ...resolved, requirements: resolved.requirements.map((row) => ({ ...row, status: "FIXED" })) };
  const unproven = acceptance.assessScoringGate({
    register: closedRegister,
    scoring: { allowed: true, blocked_by: [] },
    evidence: { schema_version: "usd-l1-scoring-eligibility-v2", eligible: true },
  });
  assert.equal(unproven.ok, false, "an unproven claim of eligibility is refused");
  assert.match(unproven.problems.join(" "), /no scoring-eligibility record accompanied|cites no rule artefact/);

  const unreadable = acceptance.assessScoringGate({ register: null, scoring: { allowed: false, blocked_by: [blockAll] } });
  assert.equal(unreadable.ok, false, "an unreadable register is not agreement");
  assert.match(unreadable.problems.join(" "), /could not be read/);

  const vanished = { ...open, requirements: open.requirements.filter((row) => row.id !== "TGT-03") };
  const missing = acceptance.assessScoringGate({ register: vanished, scoring: { allowed: false, blocked_by: [blockAll] } });
  assert.equal(missing.ok, false, "a requirement that has disappeared is not a resolution");
  assert.match(missing.problems.join(" "), /no longer carries TGT-03/);
});

test("a resolved register does not stop a dataset being accepted, and the pass is not the approval", (t) => {
  const tmp = buildAgreeingStore();
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  fs.writeFileSync(path.join(tmp, acceptance.REGISTER_PATH), JSON.stringify(withResolvedRules(path.join(ROOT, acceptance.REGISTER_PATH)), null, 2));

  const result = acceptance.runAcceptance({ root: tmp, datasetVersion: 9 });
  const failing = result.checks.filter((entry) => !entry.ok);
  assert.equal(result.ok, true, `resolving the rules must not make acceptance impossible: ${JSON.stringify(failing)}`);
  const gate = checkOf(result, "scoring_gate");
  assert.deepEqual(gate.detail.unresolved, []);
  assert.deepEqual(gate.detail.resolved.map((entry) => entry.requirement), ["X-06", "X-07", "X-11", "TGT-03"]);
  assert.deepEqual(gate.detail.stale_rule_blockers, ["X-06", "X-07", "X-11", "TGT-03"], "the consumer still cites them, and that is recorded");
  assert.match(gate.detail.note, /dataset acceptance and model-rule approval are separate/);
  // The record still carries the consumer's own verdict; nothing here flips it open on the register's behalf.
  assert.equal(result.record.scoring.allowed, false);
});


test("a dataset is accepted while scoring is refused, and neither answer is borrowed from the other", (t) => {
  const tmp = buildAgreeingStore();
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const register = JSON.parse(fs.readFileSync(path.join(ROOT, acceptance.REGISTER_PATH), "utf8"));
  fs.writeFileSync(path.join(tmp, acceptance.REGISTER_PATH), JSON.stringify(register, null, 2));

  const result = acceptance.runAcceptance({ root: tmp, datasetVersion: 9 });
  assert.equal(result.ok, true, JSON.stringify(result.checks.filter((entry) => !entry.ok)));
  assert.equal(result.record.scoring.allowed, false, "the record still refuses the score");

  // The scoring question, asked of the same register with no artefacts offered: refused, and refused on the grounds
  // the register declares rather than on the dataset's state.
  const eligibility = scoringEligibility.assess({
    register,
    model: { id: target.CANDIDATE.id, rule_defined: target.CANDIDATE.rule_defined, is_the_candidate: true },
    root: tmp,
    registerPath: acceptance.REGISTER_PATH,
  });
  assert.equal(eligibility.eligible, false);
  assert.equal(scoringEligibility.admissible(eligibility.evidence).ok, false);

  const gate = checkOf(result, "scoring_gate");
  assert.equal(gate.ok, true, "the gate agrees with the register's state");
  assert.equal(gate.detail.blocking.count, 11);
  assert.ok(gate.detail.deferred_inputs.length > 0, "the open inputs are disclosed, not counted as blockers");
  assert.deepEqual(gate.detail.missing_data_rules.ok, true);
});

