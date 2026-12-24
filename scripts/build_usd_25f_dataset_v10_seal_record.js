/**
 * Build the committed dashboard record of dataset version 10: the coordinator's seal over the nine declared
 * inputs after the DQ-09 tail merge, its read-back and the six accepted phase 10 filings.
 *
 * Usage:
 *   node scripts/build_usd_25f_dataset_v10_seal_record.js
 *   node scripts/build_usd_25f_dataset_v10_seal_record.js --check
 *
 * Writes only data/usd-layer1-inputs/usd-25f-dataset-v10-seal-record-v1.json.
 *
 * The sealed dataset is private in the data-gatherer checkout (.local/usd25f), as versions 8 and 9 were.
 * This record copies no byte of it: it names each file by absolute path, byte count and sha256, refuses to
 * build if any of those moves, and takes every count from the seal's own coverage and tail_merge blocks.
 * It claims no factor ready, no requirement satisfied, no receipted clock and no engine read of version 10.
 *
 * Research only. Writes nothing else and runs no engine.
 */
"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const GATHERER = "D:/trading-agent-data-gatherer";
const TARGET = "data/usd-layer1-inputs/usd-25f-dataset-v10-seal-record-v1.json";
const SCHEMA_VERSION = "usd-l1-usd-25f-dataset-v10-seal-record-v1";
const BUILT_ON = "2026-12-24";
const INPUT_STATUS = "data/usd-layer1-backtester/input-status-v1.json";
const CHECKER_MODULE = "0438dec5a7829b2319bf78f125f1c75825929d981bc352e81e201fe85d9fc61f";

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function readGatherer(relative) {
  return fs.readFileSync(path.join(GATHERER, relative));
}

function readGathererJson(relative) {
  return JSON.parse(readGatherer(relative).toString("utf8").replace(/^\uFEFF/, ""));
}

function readJson(relative) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relative), "utf8").replace(/^\uFEFF/, ""));
}

const OUT = ".local/usd25f/out";
const ENVELOPES = ".local/usd25f/phase10-20261223/envelopes";
const INBOX = ".local/orchestration/inbox/usd-25f-collection";
const REPLIES = ".local/orchestration/replies/usd-25f-collection";

/**
 * The six accepted phase 10 filings. Each digest below was re-hashed when the reply was written; the build
 * refuses to run if any of the filed bytes has moved since.
 */
const FILINGS = Object.freeze([
  {
    task_id: "DQ-09",
    slug: "dq09-tail",
    lane: "usd-25f-tail",
    factors: ["F3", "F19", "F5"],
    submission_id: "usd-25f-collection-002-dq09-tail-20261223",
    counts: { rows: 70, spread: { eligible: 34, stale: 1, missing: 0 }, broad: { eligible: 27, stale: 8, missing: 0 }, dates_per_observation: { spread: 35, broad: 35 } },
    states:
      "the tail of spread and broad filed for 2026-10-13..2026-11-30 and staged as filed; 34 of 35 spread sessions and 27 of 35 broad sessions are eligible, the rest stale, none missing; the coordinator merged the two tails into dataset version 10",
    envelope: { bytes: 9877, sha256: "54157c86690353ededf875466cf722691558ac5931318d82cd2415fdbf2ec9e3" },
    inbox: { bytes: 9966, sha256: "78144a1a75c7dc78c45b932f7c0120bfb22fc2bedc80106133aa056f205467b3" },
    response: { bytes: 109938, sha256: "553f6d55283be10d4309cf31465b38771cf44fdfdd49aa95c08285bb1f2ba615" },
    receipt: { bytes: 3632, sha256: "aec1eb476adb2ee05d10c45b290a0a86d6e13435d743199c831507dd157f4bb3" },
    reply: { bytes: 5442, sha256: "1a85c7004c89e0c21a1499e8dc2f6b1a2b70d08c87c57a5055d427321b9b7e22" },
  },
  {
    task_id: "DQ-10",
    slug: "dq10-gold",
    lane: "usd-25f-gold",
    factors: ["F6"],
    submission_id: "usd-25f-collection-002-dq10-gold-20261223",
    counts: { rows: 7, with_value: 0, absences: 7, staged: 0 },
    states: "the seven gold sessions 2026-11-16..2026-11-30 filed as absences, none with a value, nothing staged; the OANDA XAU/USD proxy is not extended to F6 by this filing",
    envelope: { bytes: 11433, sha256: "1d1efa845c59317b4eca53bedf039f78601207a4daad8d1e7f1b5a204541148d" },
    inbox: { bytes: 11518, sha256: "b4dae1ea3a8e70ca1deb0d08e00e426ece3c0d4a1fba613ce090c564ebcbe2ed" },
    response: { bytes: 55988, sha256: "66db19191d90f32d5a6856f58797ff0019c7337b2bd36833b34fc32a48497c40" },
    receipt: { bytes: 3386, sha256: "f3eaf91cf1a028af2a66ffeca59c4629f812512b2fd293d9d9d85eb2b524b3bf" },
    reply: { bytes: 4755, sha256: "0b706aa029012489d446635864b05fdf078154a56e9885969b5bda170ba2a78e" },
  },
  {
    task_id: "DQ-11",
    slug: "dq11-calendar-unknown",
    lane: "usd-25f-calendar-vintage",
    factors: ["F23", "F24"],
    submission_id: "usd-25f-collection-002-dq11-calendar-vintage-20261223",
    counts: {
      rows: 49,
      cleared_every_clause: 0,
      blocked_family_clauses: {
        "bea_schedule:STATED_SCHEDULE_DOES_NOT_COVER_SESSION": 2,
        "bea_schedule:NO_RELEASE_TABLE": 3,
        "bea_schedule:PAGE_YEAR_HEADER_DOES_NOT_COVER_SESSION_YEAR": 7,
        "bls_employment_situation:STATED_SCHEDULE_ENDS_BEFORE_SESSION": 15,
        "bls_cpi:STATED_SCHEDULE_ENDS_BEFORE_SESSION": 13,
        "bls_employment_situation:EMPTY_OR_UNREADABLE_PAGE": 22,
      },
    },
    states: "the 49 calendar sessions CAL-RULE-2 cannot verify filed one row each; every one stays unknown and none clears every clause, so the calendar keeps 472 verified and 49 unknown",
    envelope: { bytes: 14718, sha256: "660ac18b61e63fec6e6401ffe208e039a1196bbf243b1c507a9ca0741ade476a" },
    inbox: { bytes: 14814, sha256: "c6d5c992362a0a6039b5ba9400fea76a39d6c313c710665102e06f754ba4f9ca" },
    response: { bytes: 126510, sha256: "a75211d14d48612969fb52ea40fad2373b107e4af98069c7fe64485c0e99e1ed" },
    receipt: { bytes: 4097, sha256: "137a0f216bc61d56025da6065cb3c0ee9413fe7283e531d0ec879784c41ff20c" },
    reply: { bytes: 5355, sha256: "739637f2c0a622d08d8b409db8659cef20e278e82cd680757d92fd7f67962f0e" },
  },
  {
    task_id: "DQ-12",
    slug: "dq12-equity-route",
    lane: "usd-25f-equity",
    factors: ["F10"],
    submission_id: "usd-25f-collection-002-dq12-equity-20261223",
    counts: { rows: 521, by_state: { "NOT_COLLECTED|PERMISSION_UNVERIFIED": 521 }, values_written: 0 },
    states: "the equity route filed for all 521 sessions; F10 is NOT_COLLECTED|PERMISSION_UNVERIFIED on every session and no value is written, so no route is promoted",
    envelope: { bytes: 15247, sha256: "04cc208f787aee9ee8d66539c254d6e1774e5825ad2b7a99f42b4b8320d99c47" },
    inbox: { bytes: 15345, sha256: "bcd04d5c9ddd68b155ffbe7cdabb696098973f6d1a02971bd695f80178e48c19" },
    response: { bytes: 60233, sha256: "7c93509b5a946ca47834c8958d27e0e7cda0fd23fc4d8b62da71a3ff4108846a" },
    receipt: { bytes: 3720, sha256: "a7ef3db5ac4f3884186cfc78c54745b3e4435c0975ce7076bebb260f1c6621f3" },
    reply: { bytes: 4936, sha256: "1ae435a4985311a88ebf3131b32dc1e5fb011dcb5d4aa4ae46245b32b0665e0b" },
  },
  {
    task_id: "DQ-13",
    slug: "dq13-consensus",
    lane: "usd-25f-f7consensus",
    factors: ["F7", "F25"],
    submission_id: "usd-25f-collection-002-dq13-consensus-20261223",
    counts: { rows: 17, findings: 10, with_consensus_as_of: 0, with_first_print: 2 },
    states: "the consensus survey filed 17 rows in 10 findings; no row carries a pre-release consensus and two carry a first print, so F7 and F25 stay absent rather than zero",
    envelope: { bytes: 12975, sha256: "c6d9eb1741e31dc6fda25e362f0773e0236cb57b580089d1c37e1dd51baf20e3" },
    inbox: { bytes: 13097, sha256: "1a7235d7f82484cbb460f3b9abf70698cda5d69f595e49c426d680aa76124ea0" },
    response: { bytes: 97104, sha256: "1eb64a03c612bd1d2de0ee7e8742f862f141688054fb82ce2873b13efe1b7522" },
    receipt: { bytes: 3477, sha256: "b1a08ae30ff945b4604c29b04f616a241a7a8185e817680a41bb8c88a33bd15f" },
    reply: { bytes: 4352, sha256: "357342d3c5a5d0743877d9ce78dd5f8215843c6703b1199b431bb6d0e6241acd" },
  },
  {
    task_id: "DQ-14",
    slug: "dq14-rights",
    lane: "usd-25f-rights",
    factors: ["F1", "F6", "F22"],
    submission_id: "usd-25f-collection-002-dq14-rights-20261223",
    counts: { quotations: 28, documents_quoted: 9, rights_records: 3 },
    states: "the rights survey quoted 28 passages from nine documents and filed three rights records; no rights conclusion is approved and the terms stay open for the owner",
    envelope: { bytes: 13160, sha256: "8109431d369ca69981ad6e6a65b14fa5e2b3c3044650cf243242185f65726443" },
    inbox: { bytes: 13286, sha256: "f3b8c3f267c4217893167c3f0276431aa26b8bf44840349e0b44b6b66a70d785" },
    response: { bytes: 88770, sha256: "3b862c6522d9032148feccc320e77fac354b0cb8ee9046729ac10da10de17e6c" },
    receipt: { bytes: 3670, sha256: "245adbe8c1a9d0ad28481bf00227d9d64810d2208e40e233e9cb5fdeae9b804c" },
    reply: { bytes: 4703, sha256: "d6e129bf32e5723be2789790ad7a6c724c7e56789b16633f353ac0bb8a5a86a2" },
  },
]);

/** Every gatherer file this record rests on, re-hashed when the six filings were accepted. */
const SOURCES = Object.freeze([
  { role: "dataset v10 seal (coordinator)", relative: ".local/usd25f/dataset/h1.v10.seal.json", bytes: 32109, sha256: "b0c3d487f0cc8901d057065ec3bd710ee98964926cdd393856bf92ca2a13be24" },
  { role: "v10 seal read-back", relative: ".local/usd25f/out/h1-dataset-v10-readback.json", bytes: 2534, sha256: "c774b5f7765ade4c0e70128efe02105f1df28030034716010d8097a530507c62" },
  { role: "dataset v9 seal (base, untouched)", relative: ".local/usd25f/dataset/h1.v9.seal.json", bytes: 15835, sha256: "97aa7acf4d39a09b6981ea7bed5ef74960a123bc01b9d05c5138013156b0f5cc" },
  { role: "DQ-09 tail staging manifest", relative: ".local/usd25f/phase10-20261223/tail/manifest.json", bytes: 1615, sha256: "9af125b2fe0afd2e86e3f32a3fae4691d3bd301173c2fd2912b9e01858b81561" },
  { role: "DQ-09 staged spread tail bundle", relative: ".local/usd25f/phase10-20261223/tail/spread-tail-35.json", bytes: 71393, sha256: "3ffc75eb8ddd3f8117487e170e63e0f798a4dc76f98744a9e8486575933917f6" },
  { role: "DQ-09 staged broad tail bundle", relative: ".local/usd25f/phase10-20261223/tail/broad-tail-35.json", bytes: 60794, sha256: "cecf03fee26161c24b166470f6e9abce0c35dfa9c5a70025f8646f7a1f044c17" },
]);

function filingSources() {
  return FILINGS.flatMap((filing) => [
    { role: `${filing.task_id} filed envelope`, relative: `${ENVELOPES}/${filing.submission_id}.json`, bytes: filing.envelope.bytes, sha256: filing.envelope.sha256 },
    { role: `${filing.task_id} inbox report`, relative: `${INBOX}/${filing.submission_id}.json`, bytes: filing.inbox.bytes, sha256: filing.inbox.sha256 },
    { role: `${filing.task_id} accepted response`, relative: `${OUT}/usd-25f-phase10-${filing.slug}-response-20261223.json`, bytes: filing.response.bytes, sha256: filing.response.sha256 },
    { role: `${filing.task_id} checker verdict receipt`, relative: `${OUT}/usd-25f-phase10-${filing.slug}-checker-verdict-20261224.json`, bytes: filing.receipt.bytes, sha256: filing.receipt.sha256 },
    { role: `${filing.task_id} acceptance reply`, relative: `${REPLIES}/${filing.submission_id}.json`, bytes: filing.reply.bytes, sha256: filing.reply.sha256 },
  ]);
}

const OPEN_AFTER_ACCEPTANCE = Object.freeze([
  "DQ-01: the seven DXY head sessions 2024-12-02..2024-12-10 and the tape limits (a licensed ICE DXY or same-source intraday path, or accept the recorded gaps)",
  "DQ-03: model approval and PA-1",
  "DQ-05: research binding, partially resolved",
  "DQ-06: a licensed pre-release consensus archive for F7 and F25; DQ-13 filed the survey and found no free archive, so the choice stays with the owner",
  "DQ-10: the seven gold absences stay absent under the filed rule and the OANDA XAU/USD proxy approved for H1-A03 is not extended to F6",
  "DQ-11: all 49 calendar sessions CAL-RULE-2 cannot verify stay unknown; the filed clauses clear none of them",
  "DQ-12: F10 stays NOT_COLLECTED|PERMISSION_UNVERIFIED on all 521 sessions and no equity route is promoted",
  "DQ-14: the three rights records and 28 quotations need owner decisions; no rights conclusion is approved",
  "F16: a positioning, skew or flow source, or the decision to drop it",
  "F22: ICE BofA US HY OAS storage terms",
  "F21: the role, if reopened",
  "K-3M-CONVENTION and the remaining gating decisions stay open",
]);

const NOT_CLAIMED = Object.freeze([
  "that any factor is ready or any requirement satisfied by the seal",
  "that the release clock is receipted: received_at_utc is null on every record of every bundle and receipts stay 0 on the series bundles, so every clock stays reconstructed",
  "that the dataset is complete: after the tail merge ice (44), gold (7), qqq (35) and calendar (49) remain short of 521 sessions",
  "that the spread and broad tails are fully fresh: 34 of 35 spread sessions and 27 of 35 broad sessions are eligible, the rest stale and none missing",
  "that the seven gold absences are filled: DQ-10 filed absences and no proxy is adopted for F6",
  "that the engine reads dataset version 10: the engine's loader reads its own committed evidence",
  "that dataset version 9 was edited: it is byte-unchanged and keeps its own seal",
  "that a model is bound: binding_status remains PENDING_COORDINATOR_SELECTION",
]);

function hashSources() {
  return SOURCES.concat(filingSources()).map((source) => {
    const buffer = readGatherer(source.relative);
    const digest = sha256(buffer);
    if (buffer.length !== source.bytes || digest !== source.sha256) {
      throw new Error(`${source.relative} is ${buffer.length} B ${digest}, not the accepted ${source.bytes} B ${source.sha256}`);
    }
    return { path: `${GATHERER}/${source.relative}`, bytes: buffer.length, sha256: digest, role: source.role };
  });
}

function build() {
  const sourceRows = hashSources();
  const seal = readGathererJson(".local/usd25f/dataset/h1.v10.seal.json");
  const readback = readGathererJson(".local/usd25f/out/h1-dataset-v10-readback.json");
  const tailManifest = readGathererJson(".local/usd25f/phase10-20261223/tail/manifest.json");
  const status = readJson(INPUT_STATUS);

  const accepted = seal.based_on.accepted_submissions;
  const byTask = Object.fromEntries(accepted.map((submission) => [submission.task_id, submission]));
  const packageOf = (input) => seal.packages.find((entry) => entry.input === input) || null;
  const merge = seal.tail_merge.per_input;

  const checks = {
    dataset_is_10: seal.dataset_version === 10 && readback.dataset_version === 10 && seal.seal_id === "h1-v10",
    set_digest_reproduces: readback.set_sha256 === seal.set_sha256 && readback.set_sha256_reproduces === true,
    readback_reproduces:
      readback.result === "REPRODUCES" && readback.totals.reproducing === readback.totals.inputs && readback.totals.inputs === seal.coverage.inputs_declared,
    nine_of_nine_present: seal.coverage.inputs_present === seal.coverage.inputs_declared && seal.coverage.inputs_absent.length === 0,
    six_filings_accepted:
      accepted.length === FILINGS.length &&
      FILINGS.every((filing) => {
        const submission = byTask[filing.task_id];
        return (
          submission &&
          submission.submission_id === filing.submission_id &&
          submission.reply.decision === "accepted" &&
          submission.checker_receipt.verdict === "admitted_to_coordinator_review" &&
          submission.checker_receipt.errors === 0 &&
          submission.checker_receipt.warnings === 0 &&
          submission.checker_receipt.module_sha256 === CHECKER_MODULE
        );
      }),
    only_dq09_carried_bytes: accepted.filter((submission) => submission.carries_bundle_bytes).map((submission) => submission.task_id).join(",") === "DQ-09",
    base_v9_untouched: seal.based_on.base_seal.adopted_as_base === true && seal.based_on.base_seal.re_sealed === false && seal.preserves_v9.equal_before_after === true,
    tail_manifest_not_edited: seal.based_on.tail_staging_manifest.edited === false && tailManifest.status === "staged_not_sealed",
    tail_merged:
      seal.tail_merge.applies_to.join(",") === "spread,broad" &&
      seal.tail_merge.appended_records === 70 &&
      seal.tail_merge.report_recomputed === true &&
      seal.tail_merge.staged_block_dropped === true &&
      merge.spread.appended_records === 35 &&
      merge.broad.appended_records === 35 &&
      merge.spread.records === 521 &&
      merge.broad.records === 521 &&
      readback.against_tail_staging.tail_staged_block_carried === false,
    seven_carried_byte_for_byte:
      seal.changes_from_v9.carried_byte_for_byte.length === 7 &&
      seal.changes_from_v9.carried_byte_for_byte.every((row) => row.bytes_identical_to_v9 === true && row.v9.sha256 === row.v10.sha256),
    readback_against_v9: readback.against_v9.equal_before_after === true && readback.against_v9.files_hashed === seal.preserves_v9.files_hashed,
    model_unbound: seal.model_binding.binding_status === "PENDING_COORDINATOR_SELECTION",
  };
  const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
  if (failed.length) throw new Error(`dataset v10 record refused: ${failed.join(", ")}`);

  const sealSource = sourceRows.find((row) => row.role === "dataset v10 seal (coordinator)");
  const v9Source = sourceRows.find((row) => row.role === "dataset v9 seal (base, untouched)");
  const tailSource = sourceRows.find((row) => row.role === "DQ-09 tail staging manifest");
  const calendarBundle = packageOf("calendar");

  const record = {
    schema_version: SCHEMA_VERSION,
    built_on: BUILT_ON,
    research_only: true,
    builder: "scripts/build_usd_25f_dataset_v10_seal_record.js [--check]",
    purpose:
      "the committed record of dataset version 10: the coordinator's seal over the nine declared inputs after the DQ-09 tail merge, its read-back and the six accepted phase 10 filings. The dataset stays private in the data-gatherer checkout and no byte of it is copied here",
    sources: sourceRows,
    dataset: {
      version: 10,
      seal_id: seal.seal_id,
      seal: sealSource.path,
      seal_bytes: sealSource.bytes,
      seal_sha256: sealSource.sha256,
      sealed_on: seal.sealed_on,
      sealed_by: seal.sealed_by,
      private_location: `${GATHERER}/${seal.private_location}`,
      readback: `${GATHERER}/.local/usd25f/out/h1-dataset-v10-readback.json`,
      readback_result: readback.result,
      set_sha256: seal.set_sha256,
      inputs_declared: seal.coverage.inputs_declared,
      inputs_present: seal.coverage.inputs_present,
      inputs_absent: seal.coverage.inputs_absent,
      inputs_reproducing: readback.totals.reproducing,
      input_sessions_total: seal.coverage.input_sessions_total,
      inputs_covering_every_session: seal.coverage.inputs_covering_every_session,
      inputs_short: seal.coverage.inputs_short.map((row) => ({ input: row.input, missing: row.missing, last_record: row.last_record })),
      packages: seal.packages.map((pkg) => ({
        input: pkg.input,
        bundle: pkg.bundle,
        bytes: pkg.bytes,
        sha256: pkg.sha256,
        records: pkg.records,
        sessions_in_window: pkg.sessions_in_window,
        missing_in_window: pkg.missing_in_window,
        receipts: pkg.receipts,
      })),
      window: seal.window,
      calendar: {
        bundle_sha256: calendarBundle.sha256,
        bytes: calendarBundle.bytes,
        records: calendarBundle.records,
        sessions_in_window: calendarBundle.sessions_in_window,
        sessions_without_record: calendarBundle.missing_in_window,
        note: "the calendar bundle is the v9 bytes unchanged: 472 verified sessions and the same 49 unknown; DQ-11 filed the 49 rows and cleared none of them",
      },
      based_on_v9: {
        seal: v9Source.path,
        seal_bytes: v9Source.bytes,
        seal_sha256: v9Source.sha256,
        set_sha256: seal.based_on.base_seal.set_sha256,
        adopted_as_base: seal.based_on.base_seal.adopted_as_base === true,
        re_sealed: seal.based_on.base_seal.re_sealed === true,
        files_hashed: seal.preserves_v9.files_hashed,
        unchanged: seal.preserves_v9.equal_before_after === true,
        why: seal.based_on.base_seal.why,
      },
      tail_merge: {
        applies_to: seal.tail_merge.applies_to,
        rule: seal.tail_merge.rule,
        appended_records: seal.tail_merge.appended_records,
        staged_block_dropped: seal.tail_merge.staged_block_dropped === true,
        report_recomputed: seal.tail_merge.report_recomputed === true,
        manifest: {
          path: tailSource.path,
          bytes: tailSource.bytes,
          sha256: tailSource.sha256,
          assignment_id: seal.based_on.tail_staging_manifest.assignment_id,
          task_id: seal.based_on.tail_staging_manifest.task_id,
          staged_at_utc: seal.based_on.tail_staging_manifest.staged_at_utc,
          status_on_the_manifest: tailManifest.status,
          manifest_edited: false,
        },
        per_input: seal.tail_merge.applies_to.map((input) => {
          const row = merge[input];
          return {
            input,
            base: { file: row.base.file, bytes: row.base.bytes, sha256: row.base.sha256, records: row.base.records },
            tail: { file: row.tail.file, bytes: row.tail.bytes, sha256: row.tail.sha256, records: row.tail.records, first_record: row.tail.first_record, last_record: row.tail.last_record },
            appended_records: row.appended_records,
            records: row.records,
            report: row.report,
            report_recomputed: row.report_recomputed === true,
            tail_staged_block_carried: row.tail_staged_block_carried === true,
          };
        }),
      },
      changes_from_v9: {
        extended: seal.changes_from_v9.extended.map((row) => ({ input: row.input, v9: row.v9, v10: row.v10 })),
        carried_byte_for_byte: seal.changes_from_v9.carried_byte_for_byte.map((row) => row.input),
        note: seal.changes_from_v9.note,
      },
    },
    acceptance: {
      accepted_on: BUILT_ON,
      gate: `the dashboard phase 10 intake checker (lib/layer1_backtesting/usd_25f_collection_phase10_check.js, module sha256 ${CHECKER_MODULE}) at admitted_to_coordinator_review with 0 errors and 0 warnings, then a hash-bound coordinator reply`,
      closed_tasks: FILINGS.map((filing) => filing.task_id),
      filings: FILINGS.map((filing) => ({
        task_id: filing.task_id,
        lane: filing.lane,
        factors: filing.factors,
        submission_id: filing.submission_id,
        counts: filing.counts,
        states: filing.states,
        carries_bundle_bytes: byTask[filing.task_id].carries_bundle_bytes === true,
        decision: byTask[filing.task_id].reply.decision,
      })),
      staged_into_v10: {
        carries_bundle_bytes: ["DQ-09"],
        nothing_staged: FILINGS.filter((filing) => filing.task_id !== "DQ-09").map((filing) => filing.task_id),
        merged_inputs: seal.tail_merge.applies_to,
        appended_records: seal.tail_merge.appended_records,
        note: "only DQ-09 staged bundle bytes; the other five are findings with nothing staged, so no bundle of version 10 comes from them",
      },
      open_after_acceptance: OPEN_AFTER_ACCEPTANCE,
    },
    dashboard_reading: {
      input_status: INPUT_STATUS,
      sessions: status.totals.sessions,
      ready: status.totals.ready,
      blocked: status.totals.blocked,
      eligible_cells: status.totals.eligible_cells,
      note: "the committed input status reads data/usd-layer1-backtester/h1-v1 and not the private version 10, so its totals are unchanged by the seal: no factor is collected, none is ready, no requirement is satisfied and no PA-1 is signed",
      engine_read_of_v10: "not done: the engine's loader reads its own committed evidence",
      board_cards: { seal_decision: "BT-902", engine_read: "BT-301/BT-303" },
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
      `${record.dataset.inputs_present}/${record.dataset.inputs_declared} inputs, input sessions ${record.dataset.input_sessions_total}, ` +
      `${record.acceptance.closed_tasks.length} filings accepted, ready ${record.dashboard_reading.ready} of ${record.dashboard_reading.sessions}`
  );
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { build, main, SOURCES, FILINGS, TARGET };
