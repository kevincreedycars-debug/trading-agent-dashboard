"use strict";

// The engine's acceptance step: the checks that stand between a delivered dataset version and the published
// consumption record. These cases hold the step to three promises without a browser and without the gatherer: it
// refuses a version the evidence does not name, it accepts a version whose identities and digests agree - using the
// manifest's own digest field name - and it writes the consumer's record only when asked, only after every check
// passes. A pass here is a connection between two stores, never a readiness claim, so scoring stays disabled.

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const acceptance = require("../scripts/accept_gatherer_dataset");
const consumer = require("../lib/layer1_backtesting/challenger_input_consumer");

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
  assert.equal(checkOf(result, "scoring_still_disabled").ok, true);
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
  assert.equal(checkOf(result, "scoring_still_disabled").ok, true);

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
