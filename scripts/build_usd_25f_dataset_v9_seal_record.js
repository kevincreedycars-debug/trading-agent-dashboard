/**
 * Build the committed dashboard record of dataset version 9: the coordinator's seal, its read-back, the
 * three accepted phase 9 filings and the coverage the sealed bytes carry.
 *
 * Usage:
 *   node scripts/build_usd_25f_dataset_v9_seal_record.js
 *   node scripts/build_usd_25f_dataset_v9_seal_record.js --check
 *
 * Writes only data/usd-layer1-inputs/usd-25f-dataset-v9-seal-record-v1.json.
 *
 * The sealed dataset is private in the data-gatherer checkout (.local/usd25f), as dataset version 8 was.
 * This record copies no byte of it: it names each file by absolute path, byte count and sha256, refuses to
 * build if any of those moves, and takes every count from the seal's own coverage block and the filed
 * 521-session list. It claims no factor ready, no requirement satisfied, no receipted clock and no engine
 * read of version 9: the committed input status still reads its own evidence.
 *
 * Research only. Writes nothing else and runs no engine.
 */
"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const GATHERER = "D:/trading-agent-data-gatherer";
const TARGET = "data/usd-layer1-inputs/usd-25f-dataset-v9-seal-record-v1.json";
const SCHEMA_VERSION = "usd-l1-usd-25f-dataset-v9-seal-record-v1";
const BUILT_ON = "2026-12-23";
const INPUT_STATUS = "data/usd-layer1-backtester/input-status-v1.json";

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function readGatherer(relative) {
  return fs.readFileSync(path.join(GATHERER, relative));
}

function readJson(relative) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8").replace(/^\uFEFF/, ""));
}

/** Every gatherer file this record rests on, with the digest re-hashed when the filings were accepted. */
const SOURCES = Object.freeze([
  { role: "dataset v9 seal (coordinator)", relative: ".local/usd25f/dataset/h1.v9.seal.json", bytes: 15835, sha256: "97aa7acf4d39a09b6981ea7bed5ef74960a123bc01b9d05c5138013156b0f5cc" },
  { role: "v9 seal read-back", relative: ".local/usd25f/out/h1-dataset-v9-readback.json", bytes: 2372, sha256: "a90f8799cb5a3244d24273652ca958853b1695e891c8fb3e6a5b0c526379d0e5" },
  { role: "staging manifest (worker, adopted as staged)", relative: ".local/usd25f/dataset/h1-v9/_staging_manifest.json", bytes: 21303, sha256: "8ac1ab781f4eaf643e17525f9d46006eaab351a5f2a5e96281ad1e7fe44ac0cd" },
  { role: "section C 521-session CAL-RULE-2 list", relative: ".local/usd25f/out/usd-25f-phase9-dq07-sectionC-sessions-20261223.json", bytes: 1801630, sha256: "b46725af2e16109fc5e0af2afd33e941b7b9bf2af1c780902047cd69f9216c56" },
  { role: "section A (DQ-02) filed envelope", relative: ".local/orchestration/inbox/usd-25f-collection/usd-25f-collection-001-dq02-section-a-20261223.json", bytes: 8249, sha256: "c3ea456f93cf47d20dce1f37b6c118f72385d0913f06e05a081dc891c18a13d0" },
  { role: "section B (DQ-04) filed envelope", relative: ".local/orchestration/inbox/usd-25f-collection/usd-25f-collection-001-dq04-section-b-20261223.json", bytes: 8922, sha256: "2bddf7c4a8d289b98684d918b9bed21a607633deebdbc852b981636f14ad4304" },
  { role: "section C (DQ-07) filed envelope", relative: ".local/orchestration/inbox/usd-25f-collection/usd-25f-collection-001-dq07-section-c-20261223.json", bytes: 9763, sha256: "e8a45da8df612dac618ac8d7cf98b1ef67bc4bcb44a6636c231ea86b5d35be6d" },
  { role: "DQ-02 acceptance reply", relative: ".local/orchestration/replies/usd-25f-collection/usd-25f-collection-001-dq02-section-a-20261223.json", bytes: 5489, sha256: "0eae3852884cba216004ba32ead2734c0ded57aa9ea66f7ec12efed60196c83f" },
  { role: "DQ-04 acceptance reply", relative: ".local/orchestration/replies/usd-25f-collection/usd-25f-collection-001-dq04-section-b-20261223.json", bytes: 5641, sha256: "01597779bb72e704130647fe911124b0ee6d494807d27fb8dcee77950c492437" },
  { role: "DQ-07 acceptance reply", relative: ".local/orchestration/replies/usd-25f-collection/usd-25f-collection-001-dq07-section-c-20261223.json", bytes: 6899, sha256: "6a694fa1f252513c257a357fc465d80b3ccf47380307d6f7d11e4fd577c49da4" },
  { role: "section C accepted response", relative: ".local/usd25f/out/usd-25f-phase9-dq07-sectionC-response-20261223.json", bytes: 42197, sha256: "25e5cbb34c3d1fe18880a1fb8c0e518e9e8df9f152ca2497b6b09241cf18e2fc" },
]);

const FILINGS = Object.freeze([
  { task_id: "DQ-02", requirement: "G7", section: "A", submission_id: "usd-25f-collection-001-dq02-section-a-20261223", reply: "usd-25f-collection-001-dq02-section-a-20261223", counts: { rows: 9, factors_reported: 9, expected: 9, explicit_negatives: 7 }, states: "clock and vintage rows filed for the nine declared inputs; every clock reconstructed, none receipted" },
  { task_id: "DQ-04", requirement: "G5", section: "B", submission_id: "usd-25f-collection-001-dq04-section-b-20261223", reply: "usd-25f-collection-001-dq04-section-b-20261223", counts: { rows: 3126, eligible: 2923, stale: 126, missing: 77, closed: 0 }, states: "gap ledger filed for the six permitted observations; no closure, fill, default, interpolation or carry-forward" },
  { task_id: "DQ-07", requirement: "G11", section: "C", submission_id: "usd-25f-collection-001-dq07-section-c-20261223", reply: "usd-25f-collection-001-dq07-section-c-20261223", counts: { sessions: 521, verified: 472, unknown: 49, unverified: 0 }, states: "calendar package accepted under CAL-RULE-2 and staged as filed into dataset version 9" },
]);

function hashSources() {
  return SOURCES.map((source) => {
    const buffer = readGatherer(source.relative);
    const digest = sha256(buffer);
    if (buffer.length !== source.bytes || digest !== source.sha256) {
      throw new Error(`${source.relative} is ${buffer.length} B ${digest}, not the accepted ${source.bytes} B ${source.sha256}`);
    }
    return { path: `${GATHERER}/${source.relative}`, bytes: buffer.length, sha256: digest, role: source.role };
  });
}

function readGathererJson(relative) {
  return JSON.parse(readGatherer(relative).toString("utf8").replace(/^\uFEFF/, ""));
}

/** Tally the per-family evidence of the filed session list rather than quoting a summary. */
function calendarTally(list) {
  const entries = Array.isArray(list) ? list : Object.values(list);
  const claimed = { verified: 0, unknown: 0, unverified: 0 };
  const reasons = {};
  const unknownDates = [];
  for (const entry of entries) {
    if (Object.prototype.hasOwnProperty.call(claimed, entry.state)) claimed[entry.state] += 1;
    if (entry.state !== "unknown") continue;
    unknownDates.push(entry.date);
    for (const family of entry.families || []) {
      const key = `${family.family} / ${family.state} / ${family.reason || "-"}`;
      reasons[key] = (reasons[key] || 0) + 1;
    }
  }
  return {
    sessions: entries.length,
    by_state: claimed,
    unknown_dates: unknownDates,
    unknown_family_reasons: Object.fromEntries(Object.entries(reasons).sort((left, right) => right[1] - left[1])),
    note:
      "the 49 unknown sessions are the ones CAL-RULE-2 cannot verify from the D1 pre-cutoff archive: pages that are empty, tables that end before the session, or a year header that does not cover it, in at least one family",
  };
}

const OPEN_AFTER_ACCEPTANCE = Object.freeze([
  "DQ-01: the seven DXY head sessions 2024-12-02..2024-12-10 and the tape limits (a licensed ICE DXY or same-source intraday path, or accept the recorded gaps)",
  "DQ-03: model approval and PA-1",
  "DQ-05: research binding, partially resolved",
  "DQ-06: a licensed pre-release consensus archive for F7 and F25",
  "F16: a positioning, skew or flow source, or the decision to drop it",
  "F22: ICE BofA US HY OAS storage terms",
  "F21: the role, if reopened",
  "lanes published on 2026-12-11 and awaiting a worker window: usd-25f-tail, usd-25f-f7consensus, usd-25f-calendar-vintage, usd-25f-equity, usd-25f-rights",
]);

const NOT_CLAIMED = Object.freeze([
  "that any factor is ready or any requirement satisfied by the seal",
  "that the release clock is receipted: received_at_utc is null on every record of every bundle and every clock stays reconstructed",
  "that the dataset is complete: six declared inputs are short of 521 sessions and the calendar carries 472 verified against 49 unknown",
  "that the engine reads dataset version 9: the engine's loader reads its own committed evidence",
  "that dataset version 8 was edited: it is byte-unchanged and keeps its own seal",
  "that a model is bound: binding_status remains PENDING_COORDINATOR_SELECTION",
]);

function build() {
  const sourceRows = hashSources();
  const seal = readGathererJson(".local/usd25f/dataset/h1.v9.seal.json");
  const readback = readGathererJson(".local/usd25f/out/h1-dataset-v9-readback.json");
  const manifest = readGathererJson(".local/usd25f/dataset/h1-v9/_staging_manifest.json");
  const sessions = readGathererJson(".local/usd25f/out/usd-25f-phase9-dq07-sectionC-sessions-20261223.json");
  const status = readJson(INPUT_STATUS);

  const checks = {
    dataset_is_9: seal.dataset_version === 9 && readback.dataset_version === 9 && manifest.dataset_version === 9,
    set_digest_reproduces: seal.set_sha256 === manifest.set_sha256_over_the_nine_packages && readback.set_sha256 === seal.set_sha256,
    readback_reproduces:
      readback.result === "REPRODUCES" && readback.totals.reproducing === readback.totals.inputs && readback.totals.inputs === seal.coverage.inputs_declared,
    nine_of_nine_present: seal.coverage.inputs_present === seal.coverage.inputs_declared && seal.coverage.inputs_absent.length === 0,
    manifest_not_edited: manifest.is_seal === false && manifest.seal_status === "PENDING_COORDINATOR_SEAL",
    v8_untouched: seal.preserves_v8.equal_before_after === true && seal.preserves_v8.equal_to_staging_manifest_v8_untouched === true,
  };
  const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
  if (failed.length) throw new Error(`dataset v9 record refused: ${failed.join(", ")}`);

  const sealSource = sourceRows.find((row) => row.role === "dataset v9 seal (coordinator)");
  const manifestSource = sourceRows.find((row) => row.role.startsWith("staging manifest"));
  const calendarBundle = seal.packages.find((pkg) => pkg.input === "calendar") || null;
  const tally = calendarTally(sessions);

  const record = {
    schema_version: SCHEMA_VERSION,
    built_on: BUILT_ON,
    research_only: true,
    builder: "scripts/build_usd_25f_dataset_v9_seal_record.js [--check]",
    purpose:
      "the committed record of dataset version 9: the coordinator's seal over the nine declared inputs, its read-back, the three accepted collection filings and the coverage those sealed bytes carry. The dataset stays private in the data-gatherer checkout and no byte of it is copied here",
    sources: sourceRows,
    dataset: {
      version: 9,
      seal_id: seal.seal_id,
      seal: sealSource.path,
      seal_bytes: sealSource.bytes,
      seal_sha256: sealSource.sha256,
      sealed_on: seal.sealed_on,
      sealed_by: seal.sealed_by,
      private_location: `${GATHERER}/${seal.private_location}`,
      readback: `${GATHERER}/.local/usd25f/out/h1-dataset-v9-readback.json`,
      readback_result: readback.result,
      set_sha256: seal.set_sha256,
      inputs_declared: seal.coverage.inputs_declared,
      inputs_present: seal.coverage.inputs_present,
      inputs_absent: seal.coverage.inputs_absent,
      inputs_reproducing: readback.totals.reproducing,
      input_sessions_total: seal.coverage.input_sessions_total,
      inputs_covering_every_session: seal.coverage.inputs_covering_every_session,
      inputs_short: seal.coverage.inputs_short,
      staging_manifest: {
        path: manifestSource.path,
        bytes: manifestSource.bytes,
        sha256: manifestSource.sha256,
        adopted_as_staged: seal.based_on.adopted_as_staged === true,
        re_staged: seal.based_on.re_staged === true,
        manifest_edited: false,
        seal_status_on_the_manifest: manifest.seal_status,
      },
      window: seal.window,
      calendar: {
        bundle_sha256: calendarBundle ? calendarBundle.sha256 : null,
        bytes: calendarBundle ? calendarBundle.bytes : null,
        records: calendarBundle ? calendarBundle.records : null,
        sessions_in_window: calendarBundle ? calendarBundle.sessions_in_window : null,
        sessions_without_record: calendarBundle ? calendarBundle.missing_in_window : null,
        built_under: seal.calendar.built_under,
        staged_as_filed: seal.calendar.staged_as_filed,
        bundle_status_string: seal.calendar.bundle_status_string,
      },
      preserves_v8: {
        seal: `${GATHERER}/.local/usd25f/dataset/h1.v8.seal.json`,
        seal_sha256: seal.preserves_v8.seal_sha256,
        unchanged: seal.preserves_v8.equal_before_after === true,
      },
    },
    acceptance: {
      accepted_on: BUILT_ON,
      gate:
        "the dashboard intake checker (lib/layer1_backtesting/usd_25f_collection_submission_check.js) at admitted_to_coordinator_review with 0 errors and 0 warnings, then a hash-bound coordinator reply",
      closed_tasks: FILINGS.map((filing) => filing.task_id),
      filings: FILINGS.map((filing) => ({
        task_id: filing.task_id,
        requirement: filing.requirement,
        section: filing.section,
        submission_id: filing.submission_id,
        counts: filing.counts,
        states: filing.states,
        decision: "accepted",
      })),
      open_after_acceptance: OPEN_AFTER_ACCEPTANCE,
    },
    calendar_sessions: tally,
    dashboard_reading: {
      input_status: INPUT_STATUS,
      sessions: status.totals.sessions,
      ready: status.totals.ready,
      blocked: status.totals.blocked,
      eligible_cells: status.totals.eligible_cells,
      note:
        "the committed input status reads data/usd-layer1-backtester/h1-v1 and not the private version 9, so its totals are unchanged by the seal: no factor is collected, none is ready, no requirement is satisfied and no PA-1 is signed",
      engine_read_of_v9: "not done: cards BT-301 and BT-303",
      board_cards: { calendar: "BT-201", seal_decision: "BT-902", engine_read: "BT-301/BT-303" },
    },
    not_claimed: NOT_CLAIMED,
  };
  return record;
}

function main(argv) {
  const check = argv.includes("--check");
  const record = build();
  const text = `${JSON.stringify(record, null, 2)}\n`;
  const file = path.join(ROOT, TARGET);
  if (check) {
    const current = fs.existsSync(file) ? fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n") : "";
    if (current !== text) {
      console.error(`drift: ${TARGET} is not what a fresh build produces`);
      return 1;
    }
    console.log(`${TARGET} is current (${record.dataset.inputs_present} of ${record.dataset.inputs_declared} inputs, set ${record.dataset.set_sha256.slice(0, 8)}...)`);
    return 0;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, "utf8");
  console.log(
    `wrote ${TARGET} ${Buffer.byteLength(text)} B sha256 ${sha256(Buffer.from(text, "utf8"))} — dataset ${record.dataset.version}, ` +
      `${record.dataset.inputs_present}/${record.dataset.inputs_declared} inputs, calendar ${record.calendar_sessions.by_state.verified} verified / ` +
      `${record.calendar_sessions.by_state.unknown} unknown, ready ${record.dashboard_reading.ready} of ${record.dashboard_reading.sessions}`
  );
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { build, main, SOURCES, FILINGS, TARGET };
