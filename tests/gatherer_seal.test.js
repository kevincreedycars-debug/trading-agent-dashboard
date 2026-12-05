"use strict";

/**
 * The seal that settles which six package identities dataset version 3 names.
 *
 * Storage returned six identities and the controller artefact reproduces all six; the run record names six the
 * storage read never held. These tests pin the seal to the storage read, pin the run record's set as kept and
 * superseded, and pin the refusals - no recorded storage read, a digest that is not a digest, a duplicated session,
 * an intersection that would mean this finding is stale - so a future re-read that changes the answer stops the seal
 * instead of silently re-certifying the wrong set. Nothing here writes: the dataset file is hashed before and after.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const {
  SEAL_SCHEMA_VERSION,
  SEAL_PATH,
  FINDING_PATH,
  DATASET_FILE,
  STORAGE_SOURCE,
  setDigest,
  storageIdentitiesOf,
  runRecordIdentitiesOf,
  buildSeal,
  assessSeal,
  assertPointsAtStorage,
} = require("../lib/layer1_backtesting/gatherer_seal");
const { buildFinding, renderDoc, DOC_PATH } = require("../scripts/build_gatherer_seal");
const { STATUS_PATH } = require("../lib/layer1_backtesting/gatherer_status");

const ROOT = path.join(__dirname, "..");
const readJson = (relative) => JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8"));
const readText = (relative) => fs.readFileSync(path.join(ROOT, relative), "utf8");
const clone = (value) => JSON.parse(JSON.stringify(value));
const sha256 = (buffer) => crypto.createHash("sha256").update(buffer).digest("hex");

const FRONT = readJson(DATASET_FILE);
const GATHERER = readJson("data/usd-layer1-inputs/gatherer-assignment-v1.json");
const STATUS = readJson(STATUS_PATH);
const SEAL = buildSeal({ front: FRONT, gatherer: GATHERER });

test("the seal names the six identities storage returned, and digest the set instead of the bodies", () => {
  assert.equal(SEAL.schema_version, SEAL_SCHEMA_VERSION);
  assert.equal(SEAL.point_at, "storage");
  assert.equal(SEAL.storage.source, STORAGE_SOURCE);
  assert.equal(SEAL.storage.packages, 6);
  assert.equal(SEAL.storage.set_sha256, setDigest(SEAL.storage.identities));
  // The sealed identities are the dataset file's, in the order it carries them.
  assert.deepEqual(SEAL.storage.identities, storageIdentitiesOf(FRONT));
  assert.deepEqual(
    SEAL.storage.identities.map((entry) => entry.content_sha256),
    FRONT.records.map((record) => record.package.content_sha256)
  );
  // The read is recorded, so the seal is dated by the read rather than by the moment the file was written.
  assert.match(SEAL.sealed_at_basis, /recorded storage read/);
  assert.equal(SEAL.storage.read_at_utc, FRONT.dataset.read_at_utc);
});

test("the run record's six identities are kept, named, and published as superseded", () => {
  assert.equal(SEAL.run_record.packages, 6);
  assert.equal(SEAL.run_record.status, "SUPERSEDED_NOT_STORAGE");
  assert.equal(SEAL.run_record.overlap, 0);
  assert.equal(SEAL.run_record.set_sha256, setDigest(runRecordIdentitiesOf(GATHERER)));
  assert.deepEqual(SEAL.run_record.identities, runRecordIdentitiesOf(GATHERER));
  assert.match(SEAL.run_record.note, /named, not deleted/);
  // Every identity the run published is still there: nothing was dropped to make the sets agree.
  const runIds = SEAL.run_record.identities.map((entry) => entry.package_id);
  assert.equal(runIds.length, GATHERER.runtime_evidence.manifest.packages.rows.length);
});

test("the dataset file is read, never replaced: its bytes are the same before and after a seal", () => {
  const before = sha256(fs.readFileSync(path.join(ROOT, DATASET_FILE)));
  buildSeal({ front: readJson(DATASET_FILE), gatherer: GATHERER });
  const after = sha256(fs.readFileSync(path.join(ROOT, DATASET_FILE)));
  assert.equal(after, before);
  assert.equal(SEAL.does_not_overwrite.file, DATASET_FILE);
  assert.match(SEAL.does_not_overwrite.rule, /never rewritten/);
});

test("the seal refuses a dataset file that does not record a read of storage", () => {
  const front = clone(FRONT);
  delete front.dataset.read_via;
  assert.throws(() => buildSeal({ front, gatherer: GATHERER }), /does not record a read of supabase:data_gatherer_current_session_packages/);
});

test("the seal refuses an identity whose digest is not a digest", () => {
  const front = clone(FRONT);
  front.dataset.packages[0].content_sha256 = "96a35cb2";
  assert.throws(() => buildSeal({ front, gatherer: GATHERER }), /without a 64-character content digest/);
});

test("the seal refuses one session dated twice", () => {
  const front = clone(FRONT);
  front.dataset.packages[1].session_date = front.dataset.packages[0].session_date;
  assert.throws(() => buildSeal({ front, gatherer: GATHERER }), /names 2026-11-23 twice/);
});

test("an intersection stops the seal: it means storage now holds the run record's identities, so this finding is stale", () => {
  const gatherer = clone(GATHERER);
  const rows = gatherer.runtime_evidence.manifest.packages.rows;
  // Make the run record claim one package storage actually returned, keeping its digest valid.
  rows[0].sha256 = FRONT.records[0].package.content_sha256;
  rows[0].package_id = FRONT.records[0].package.package_id;
  assert.throws(() => buildSeal({ front: FRONT, gatherer }), /re-read storage before sealing, because this finding is stale/);
  assert.throws(() => buildSeal({ front: FRONT, gatherer }), /us_2y_yield-96a35cb2374be8e5/);
});

test("the committed seal is a fresh build, and it still passes its own assessment", () => {
  const committed = readJson(SEAL_PATH);
  assert.deepEqual(committed, SEAL);
  assert.deepEqual(assessSeal(committed, { front: FRONT, gatherer: GATHERER }), { ok: true, problems: [] });
});

test("assessSeal refuses a seal whose identities no longer reproduce from the files it was drawn from", () => {
  const drifted = clone(SEAL);
  drifted.storage.identities[0].content_sha256 = "0".repeat(64);
  const driftedResult = assessSeal(drifted, { front: FRONT, gatherer: GATHERER });
  assert.equal(driftedResult.ok, false);
  assert.ok(driftedResult.problems.some((line) => /drifted from the dataset file/.test(line)));

  const retampered = clone(SEAL);
  retampered.storage.set_sha256 = "1".repeat(64);
  const digestResult = assessSeal(retampered, { front: FRONT, gatherer: GATHERER });
  assert.equal(digestResult.ok, false);
  assert.ok(digestResult.problems.some((line) => /set_sha256 does not reproduce/.test(line)));

  const repointed = clone(SEAL);
  repointed.point_at = "run_record";
  const pointedResult = assessSeal(repointed, { front: FRONT, gatherer: GATHERER });
  assert.equal(pointedResult.ok, false);
  assert.ok(pointedResult.problems.some((line) => /not at storage/.test(line)));
});

test("assessSeal refuses a seal that publishes the run record's set as current", () => {
  const relabelled = clone(SEAL);
  relabelled.run_record.status = "CURRENT";
  const assessment = assessSeal(relabelled, { front: FRONT, gatherer: GATHERER });
  assert.equal(assessment.ok, false);
  assert.ok(assessment.problems.some((line) => /not published as superseded/.test(line)));
});

test("a seal that points at the run record cannot be used to publish an identity", () => {
  assert.equal(assertPointsAtStorage(SEAL), SEAL);
  assert.throws(() => assertPointsAtStorage({ ...SEAL, point_at: "run_record" }), /does not point at storage/);
  assert.throws(() => assertPointsAtStorage(null), /does not point at storage/);
});

test("the finding says which set the published status names, and says so from the status itself", () => {
  const finding = buildFinding({ front: FRONT, gatherer: GATHERER, seal: SEAL, status: STATUS });
  const published = finding.records.find((row) => row.record === "published status");
  assert.equal(published.names_the_storage_set, true);
  assert.equal(published.packages, 6);
  assert.equal(finding.status, "SETTLED_AGAINST_STORAGE");
  assert.equal(finding.comparison.storage_against_controller.matched, 6);
  assert.equal(finding.comparison.storage_against_run_record.matched, 0);

  // A status that still names the run record's ids is reported as not naming the sealed set, not assumed to agree.
  const staleStatus = clone(STATUS);
  const series = staleStatus.coverage.series.find((entry) => entry.package_ids_source === "storage_read");
  series.package_ids = GATHERER.runtime_evidence.manifest.packages.rows.map((row) => row.package_id);
  const staleFinding = buildFinding({ front: FRONT, gatherer: GATHERER, seal: SEAL, status: staleStatus });
  const staleRow = staleFinding.records.find((row) => row.record === "published status");
  assert.equal(staleRow.names_the_storage_set, false);
  assert.match(staleRow.note, /republish it from the seal/);
});

test("the committed finding and doc agree with the seal, and the doc names both sets", () => {
  const committedFinding = readJson(FINDING_PATH);
  const fresh = buildFinding({ front: FRONT, gatherer: GATHERER, seal: SEAL, status: STATUS });
  assert.deepEqual(committedFinding, fresh);

  const doc = readText(DOC_PATH);
  assert.equal(doc.replace(/\r\n/g, "\n"), renderDoc({ seal: SEAL, finding: fresh }));
  assert.ok(doc.includes(SEAL.storage.set_sha256));
  assert.ok(doc.includes(SEAL.run_record.set_sha256));
  for (const entry of SEAL.storage.identities) assert.ok(doc.includes(entry.package_id), `the doc omits ${entry.package_id}`);
  // The superseded ids stay in the seal, not in the doc's identity table: the doc names their set digest instead.
  for (const entry of SEAL.run_record.identities) assert.equal(doc.includes(entry.package_id), false);
  assert.match(doc, /SUPERSEDED_NOT_STORAGE/);
  assert.match(doc, /not applied unchanged/);
  // The doc repeats the limits rather than implying a completeness claim from six sealed identities.
  assert.match(doc, /six sessions of 521/);
  assert.match(doc, /`clock_verified` is false/);
});
