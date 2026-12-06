"use strict";

/**
 * The challenger's consumer of the gatherer's prepared session packages.
 *
 * These tests hold the boundaries the handoff depends on: the identity is validated whole before a value is read, a
 * wrong model is refused rather than defaulted, the loader is the only way to reach stored data, a fixture never
 * becomes collected coverage or a score, and a job that started under one selection cannot seal under another.
 *
 * They read the committed artefacts. Nothing here calls the network, the store or a model.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const consumer = require("../lib/layer1_backtesting/challenger_input_consumer");
const target = require("../lib/layer1_backtesting/target_model_identity");

const ROOT = path.resolve(__dirname, "..");

function readJson(relative) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8").replace(/^\uFEFF/, ""));
}

/** A labelled fixture: the stored document's shape, two sessions, package ids of its own, marked synthetic. */
function labelledFixture() {
  const stored = readJson("data/usd-layer1-backtester/gatherer/front.v3.json");
  const records = stored.records.slice(0, 2).map((record, index) => {
    const packageId = `fixture-us_2y_yield-${index + 1}`;
    return {
      ...record,
      session_date: "2026-12-01",
      package: { ...record.package, package_id: packageId }
    };
  });
  return {
    schema_version: stored.schema_version,
    synthetic: true,
    synthetic_note: "a labelled fixture: it proves the consumer's plumbing and is never collected coverage",
    input: stored.input,
    source: stored.source,
    instrument: stored.instrument,
    transform: stored.transform,
    dataset: {
      ...stored.dataset,
      packages: records.map((record) => ({ ...(stored.dataset.packages[0] || {}), package_id: record.package.package_id }))
    },
    records
  };
}

test("the record binds the candidate, its vehicle, the assignment, the dataset and the period", () => {
  const record = consumer.build({ root: ROOT });
  assert.equal(record.ok, true);
  assert.equal(record.refused, null);
  assert.equal(record.fixture, false);
  assert.equal(record.identity.candidate.id, target.CANDIDATE.id);
  assert.equal(record.identity.candidate.specification_version, target.CANDIDATE.specification_version);
  assert.equal(record.identity.candidate.rule_defined, false);
  assert.equal(record.identity.executable_model.id, target.CHALLENGER.id);
  assert.equal(record.identity.executable_model.frozen_on, "2026-11-10");
  assert.equal(record.identity.assignment.id, "usd-l1-london-pit-conditional");
  assert.equal(record.identity.assignment.version, "v0.1.2");
  assert.equal(record.identity.assignment.requirements, 62);
  assert.equal(record.identity.assignment.chains, 25);
  assert.equal(record.identity.dataset.id, "dgs2-session-package-v1");
  assert.equal(record.identity.dataset.version, "3");
  assert.deepEqual(record.identity.period, { start: "2024-12-01", end: "2026-11-30", sessions: 521, requested_period_confirmed: true });
  assert.equal(record.identity.evidence_at.status_published_at, "2026-12-02");
  assert.equal(record.identity.evidence_at.assignment_reported_at, "2026-12-03");
});

test("every stored package is recorded with its own identity and digest, read through the loader", () => {
  const record = consumer.build({ root: ROOT });
  assert.equal(record.rows.length, 6);
  assert.equal(record.loader.module, "lib/layer1_backtesting/gatherer_dataset.js");
  assert.equal(record.loader.entry, "resolve");
  assert.equal(record.loader.dataset_path, "data/usd-layer1-backtester/gatherer/front.v3.json");
  assert.match(record.loader.file_sha256, /^[0-9a-f]{64}$/);
  const ids = new Set(record.rows.map((row) => row.package_id));
  assert.equal(ids.size, 6, "each session carries a distinct package id");
  for (const row of record.rows) {
    assert.match(row.content_sha256, /^[0-9a-f]{64}$/);
    assert.equal(row.sha256_reproduced, true);
    assert.equal(row.collection, "collected");
    assert.equal(row.cutoff.cutoff_local, "05:00");
    assert.equal(row.cutoff.cutoff_zone, "Europe/London");
  }
});

test("collection and consumption are joined on package identity, not on a name", () => {
  const record = consumer.build({ root: ROOT });
  assert.equal(record.join.record, consumer.INPUT_PATH_PATH);
  assert.equal(record.join.packages_in_controller_record, 6);
  assert.equal(record.join.matched, 6);
  assert.equal(record.join.digest_mismatched, 0);
  const [row] = record.rows;
  const stitched = consumer.rowFor({
    record: {
      session_date: row.session_date,
      value: null,
      observed_at_utc: row.cutoff.observed_at_utc,
      published_at_utc: row.cutoff.published_at_utc,
      clock_verified: false,
      clock_basis: row.cutoff.clock_basis,
      value_absent_reason: row.value_absent_reason,
      package: { package_id: row.package_id, content_sha256: row.content_sha256, sha256_reproduced: true }
    },
    packageEntry: null,
    controllerPackage: { package_id: row.package_id, content_sha256: "0".repeat(64) },
    fixture: false
  });
  assert.equal(stitched.package_id, row.package_id);
  assert.equal(stitched.consumption, "not_consumed");
  assert.equal(stitched.consumed_by.digest_matches, false);
});

test("a value the gatherer could not prepare stays missing, with its own reason", () => {
  const record = consumer.build({ root: ROOT });
  const unpriced = record.rows.filter((row) => !row.value_present);
  assert.equal(unpriced.length, 6);
  for (const row of unpriced) {
    assert.equal(row.value, null);
    assert.match(row.value_absent_reason, /observation\(s\) behind the reading/);
    assert.ok(row.blockers.some((blocker) => blocker.code === "value_not_prepared"));
    assert.ok(row.blockers.some((blocker) => blocker.code === "clock_not_verified"));
  }
});

test("the four answers stay apart, and none of them is readiness", () => {
  const record = consumer.build({ root: ROOT });
  assert.equal(record.readiness.collection.state, "PARTIAL");
  assert.equal(record.readiness.collection.sessions_collected, 6);
  assert.equal(record.readiness.collection.sessions_requested, 521);
  assert.equal(record.readiness.collection.counts_as_collected, true);
  assert.equal(record.readiness.verification.state, "PARTIAL");
  assert.equal(record.readiness.consumption.state, "CONSUMED");
  assert.equal(record.readiness.model.state, "BLOCKED");
  assert.equal(record.readiness.model.rules_defined, false);
  assert.equal(record.readiness.morning.state, "NOT_READY");
  assert.equal(record.readiness.morning.ready_sessions, 0);
  assert.deepEqual(record.readiness.model.blocked_requirements, ["X-06", "X-07", "X-11", "TGT-03"]);
});

test("no prediction is produced while the candidate has no rule", () => {
  const record = consumer.build({ root: ROOT });
  assert.equal(record.scoring.allowed, false);
  assert.deepEqual(
    record.scoring.blocked_by.map((entry) => entry.id),
    ["model_rules_undefined", "declared_inputs_incomplete", "label_unresolved"]
  );
  assert.deepEqual(record.scoring.blocked_by[0].requirement, ["X-06", "X-07", "X-11", "TGT-03"]);
  assert.equal(record.performance, undefined);
  assert.equal(record.call, undefined);
});

test("the gaps are named with an owner, and the unowned transformation is not implemented", () => {
  const record = consumer.build({ root: ROOT });
  const byId = new Map(record.gaps.map((gap) => [gap.id, gap]));
  assert.equal(byId.get("input_transform_us_2y_d5_bps").state, "NO_OWNER_DECLARED");
  assert.match(byId.get("input_transform_us_2y_d5_bps").owner, /Astra/);
  assert.equal(byId.get("value_not_prepared").state, "PRESERVED_WITH_REASON");
  assert.equal(byId.get("release_clock").state, "BOUNDED_NOT_VERIFIED");
  assert.equal(byId.get("dataset_identity_overlap").state, "OPEN");
  assert.match(byId.get("remaining_sessions").what, /^515 /);
  assert.equal(record.validation.run, false, "the rung ladder is not run on a borrowed contract");
});

function tempStatus(mutate) {
  const status = readJson("data/usd-layer1-inputs/gatherer-status-v2.json");
  const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "challenger-consumer-"));
  const file = path.join(dir, "status.json");
  fs.writeFileSync(file, JSON.stringify(mutate(status), null, 2), "utf8");
  return { file, remove: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test("a status naming another model is refused, and no row is drawn under it", () => {
  const temp = tempStatus((status) => ({
    ...status,
    identity: {
      ...status.identity,
      research_specification: { ...status.identity.research_specification, id: "USD-L1-25F-H1-v0.1.0" },
      executable_model: { ...status.identity.executable_model, id: "usd_l1_25f_h1", version: "usd_l1_25f_h1" }
    }
  }));
  try {
    const record = consumer.consume({ root: ROOT, statusPath: temp.file });
    assert.equal(record.ok, false);
    assert.equal(record.refused.stage, "identity");
    assert.equal(record.rows.length, 0);
    assert.ok(record.refused.problems.some((entry) => entry.field === "binding"));
    assert.ok(record.refused.problems.some((entry) => /USD-L1-25F-H1-v0\.1\.0 is refused as the target challenger/.test(entry.why)));
    assert.equal(record.readiness.collection.state, "ABSENT");
    assert.equal(record.scoring.allowed, false);
  } finally {
    temp.remove();
  }
});

test("a missing identity is reported rather than defaulted", () => {
  const bare = consumer.verifyIdentity({});
  assert.equal(bare.ok, false);
  assert.deepEqual(bare.problems.map((entry) => entry.field), ["status", "assignment"]);
  const record = consumer.consume({ root: ROOT, statusPath: "data/usd-layer1-inputs/there-is-no-such-status.json" });
  assert.equal(record.ok, false);
  assert.equal(record.refused.stage, "identity");
  assert.equal(record.rows.length, 0);
  assert.equal(record.readiness.collection.state, "ABSENT");
});

test("a dataset version the loader does not hold is refused before anything is scored", () => {
  const record = consumer.consume({ root: ROOT, datasetVersion: 4 });
  assert.equal(record.ok, false);
  assert.equal(record.refused.stage, "dataset");
  assert.equal(record.refused.problems[0].field, "dataset");
  assert.equal(record.rows.length, 0);
  assert.equal(record.readiness.morning.state, "NOT_READY");
  assert.equal(record.scoring.allowed, false);
});

test("a labelled fixture is consumed, and never counted as collected coverage or a result", () => {
  const record = consumer.consume({ root: ROOT, document: labelledFixture() });
  assert.equal(record.ok, true);
  assert.equal(record.fixture, true);
  assert.equal(record.rows.length, 2);
  assert.equal(record.readiness.collection.state, "FIXTURE_ONLY");
  assert.equal(record.readiness.collection.counts_as_collected, false);
  assert.equal(record.readiness.verification.counts_as_verified, false);
  assert.equal(record.readiness.morning.state, "FIXTURE_ONLY");
  assert.equal(record.join.matched, 0, "fixture package ids join nothing the controller consumed");
  assert.ok(record.scoring.blocked_by.some((entry) => entry.id === "fixture"));
  assert.equal(record.scoring.allowed, false);
  assert.throws(() => consumer.write({ record, root: ROOT }), /fixture record must not be written/);
});

test("an unlabelled document cannot bypass the loader", () => {
  const stored = readJson("data/usd-layer1-backtester/gatherer/front.v3.json");
  assert.throws(() => consumer.consume({ root: ROOT, document: stored }), /only when it is labelled a fixture/);
});

test("switching selection leaves no previous row behind", () => {
  const stored = consumer.build({ root: ROOT });
  const fixture = consumer.consume({ root: ROOT, document: labelledFixture() });
  const storedIds = new Set(stored.rows.map((row) => row.package_id));
  assert.equal(fixture.rows.some((row) => storedIds.has(row.package_id)), false);
  const refused = consumer.consume({ root: ROOT, datasetVersion: 9 });
  assert.deepEqual(refused.rows, []);
});

test("a run that started under one identity cannot seal under another", () => {
  const run = consumer.openRun({ root: ROOT });
  assert.equal(run.ok, true);
  assert.match(run.identity_digest, /^[0-9a-f]{64}$/);
  assert.equal(consumer.sealRun(run, { identity: run.identity }).ok, true);
  const other = { ...run.identity, dataset: { ...run.identity.dataset, version: "4" } };
  const sealed = consumer.sealRun(run, { identity: other });
  assert.equal(sealed.ok, false);
  assert.equal(sealed.started_under, run.identity_digest);
  assert.notEqual(sealed.finishing_under, run.identity_digest);
  assert.equal(consumer.sealRun({ ok: false }, {}).ok, false);
});

test("a stored version the published status does not name is refused at identity, and the path is not the problem", () => {
  // The real condition on 2026-12-06: storage holds dataset version 4 while the published status still declares
  // version 3. The refusal is the identity join, and it is proved to be the version rather than the directory by
  // reading the same directory cleanly at the version the status does name.
  const stored = readJson("data/usd-layer1-backtester/gatherer/front.v3.json");
  const dir = fs.mkdtempSync(path.join(ROOT, "tmp", "challenger-v4-"));
  try {
    fs.copyFileSync(
      path.join(ROOT, "data/usd-layer1-backtester/gatherer/front.v3.json"),
      path.join(dir, "front.v3.json")
    );
    fs.writeFileSync(
      path.join(dir, "front.v4.json"),
      JSON.stringify({ ...stored, dataset: { ...stored.dataset, dataset_version: 4 } }, null, 2),
      "utf8"
    );
    const relative = path.relative(ROOT, dir).replace(/\\/g, "/");

    const refused = consumer.consume({ root: ROOT, datasetVersion: 4, datasetDir: relative });
    assert.equal(refused.ok, false);
    assert.equal(refused.refused.stage, "identity");
    const versionProblem = refused.refused.problems.find((entry) => entry.field === "dataset.version");
    assert.ok(versionProblem, "the disagreement is named on the field that carries it");
    assert.equal(versionProblem.expected, "3", "the published status is the reference, not the newer file");
    assert.equal(versionProblem.received, "4");
    assert.equal(refused.rows.length, 0, "no row is drawn from a version the status does not name");
    assert.equal(refused.scoring.allowed, false);
    assert.equal(refused.readiness.collection.state, "ABSENT");

    const accepted = consumer.consume({ root: ROOT, datasetVersion: 3, datasetDir: relative });
    assert.equal(accepted.ok, true, "the same directory reads cleanly at the version the status declares");
    assert.equal(accepted.rows.length, 6);
    assert.equal(accepted.readiness.consumption.state, "CONSUMED");
    assert.equal(accepted.scoring.allowed, false, "a clean load is still not permission to score");
    assert.equal(
      fs.readFileSync(path.join(ROOT, consumer.OUTPUT_PATH), "utf8"),
      `${JSON.stringify(consumer.build({ root: ROOT }), null, 2)}\n`,
      "asking about another directory must not touch the published record"
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the consumer reads files and nothing else: opening a panel cannot collect or execute", () => {
  const source = fs.readFileSync(path.join(ROOT, "lib/layer1_backtesting/challenger_input_consumer.js"), "utf8");
  const requires = [...source.matchAll(/require\("([^"]+)"\)/g)].map((match) => match[1]);
  assert.deepEqual(requires, ["node:fs", "node:path", "./gatherer_dataset", "./target_model_identity", "./input_preparation", "./engine"]);
  for (const forbidden of ["fetch(", "http.request", "child_process", "supabase", "runBacktest", "score("]) {
    assert.equal(source.includes(forbidden), false, `${forbidden} must not appear in the consumer`);
  }
});
test("asking whether another version could be consumed is a report, not a record", () => {
  const cli = require("../scripts/consume_gatherer_dataset");
  assert.equal(cli.datasetVersionFromArgv([]), null);
  assert.equal(cli.datasetVersionFromArgv(["--dataset-version", "4"]), 4);
  assert.equal(cli.datasetVersionFromArgv(["--dataset-version=4"]), 4);
  assert.throws(() => cli.datasetVersionFromArgv(["--dataset-version", "four"]), /is not a whole number/);

  const before = fs.readFileSync(path.join(ROOT, consumer.OUTPUT_PATH), "utf8");
  const lines = [];
  const refused = {
    ok: false,
    rows: [],
    refused: { stage: "identity", problems: [{ field: "dataset.version", expected: "3", received: "4", why: "the status and the dataset document disagree" }] },
    scoring: { allowed: false }
  };
  assert.equal(cli.reportSelection(refused, 4, (text) => lines.push(text)), 1);
  const report = lines.join("");
  assert.match(report, /nothing was written/);
  assert.match(report, /refused at: identity/);
  assert.match(report, /dataset\.version: expected "3", received "4"/);
  assert.equal(fs.readFileSync(path.join(ROOT, consumer.OUTPUT_PATH), "utf8"), before, "a refused selection must not replace the record");

  const accepted = { ...refused, ok: true, refused: { stage: null, problems: [] } };
  const acceptedLines = [];
  assert.equal(cli.reportSelection(accepted, 4, (text) => acceptedLines.push(text)), 0);
  assert.match(acceptedLines.join(""), /refused at: nothing was refused/);
});

test("the dataset directory is a parameter, so a private export can be selected without being published", () => {
  const cli = require("../scripts/consume_gatherer_dataset");
  assert.equal(cli.datasetDirFromArgv([]), null);
  assert.equal(cli.datasetDirFromArgv(["--dataset-dir", ".local/engine-input/gatherer"]), ".local/engine-input/gatherer");
  assert.equal(cli.datasetDirFromArgv(["--dataset-dir=.local/engine-input/gatherer/"]), ".local/engine-input/gatherer");
  assert.equal(cli.datasetDirFromArgv(["--dataset-dir", ".local\\engine-input\\gatherer"]), ".local/engine-input/gatherer");

  const elsewhere = consumer.consume({ root: ROOT, datasetVersion: 3, datasetDir: "tmp/there-is-no-such-dataset-dir" });
  assert.equal(elsewhere.ok, false);
  assert.equal(elsewhere.refused.stage, "dataset");
  assert.equal(
    elsewhere.refused.problems[0].expected,
    "tmp/there-is-no-such-dataset-dir/front.v3.json",
    "the refusal names the directory that was actually searched"
  );
  assert.equal(elsewhere.rows.length, 0);

  // An absent flag reads the published directory, so the published record is untouched by this parameter.
  const published = consumer.consume({ root: ROOT, datasetVersion: 3 });
  assert.equal(published.ok, true);
  assert.equal(published.reading.dataset.path, "data/usd-layer1-backtester/gatherer/front.v3.json");
});

