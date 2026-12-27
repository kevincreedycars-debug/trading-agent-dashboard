/**
 * Build the committed dashboard record of dataset version 12: the coordinator's seal over the nine declared H1
 * inputs and six extension packages, its read-back and the mailbox acceptances it rests on.
 *
 * Usage:
 *   node scripts/build_usd_25f_dataset_v12_seal_record.js
 *   node scripts/build_usd_25f_dataset_v12_seal_record.js --check
 *
 * Writes only data/usd-layer1-inputs/usd-25f-dataset-v12-seal-record-v1.json.
 *
 * Version 12 moves two things from version 11 and nothing else: the calendar bundle becomes the phase 15 rebuild
 * (500 records, 11/11 verification) and the new nasdaq100_cfd package carries the OANDA NAS100_USD one-hour broker
 * CFD tape the owner ruling of 2026-12-27 names for nasdaq100_price and nasdaq100_d5_pct. The other thirteen bytes
 * are the version 11 bytes or the accepted phase 20 candidate's copies of them, byte for byte.
 *
 * The sealed dataset is private in the data-gatherer checkout (.local/usd25f), as versions 10 and 11 were. This
 * record copies no byte of it: it names each file by absolute path, byte count and sha256, refuses to build if any
 * of those moves, and takes every count from the seal's own blocks. It claims no factor ready, no requirement
 * satisfied, no rule approved, no receipted clock and no signed PA-1.
 *
 * Research only. Writes nothing else and runs no engine.
 */
"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const GATHERER = "D:/trading-agent-data-gatherer";
const TARGET = "data/usd-layer1-inputs/usd-25f-dataset-v12-seal-record-v1.json";
const SCHEMA_VERSION = "usd-l1-usd-25f-dataset-v12-seal-record-v1";
const BUILT_ON = "2026-12-27";
const SEAL = ".local/usd25f/dataset/h1.v12.seal.json";
const READBACK = ".local/usd25f/out/h1-dataset-v12-readback.json";
const V11_SEAL = ".local/usd25f/dataset/h1.v11.seal.json";
const V11_RECORD = "data/usd-layer1-inputs/usd-25f-dataset-v11-seal-record-v1.json";
const PINNED_SEAL_SHA256 = "4b07ff268498e8daa138c681ccd891bea2e88d701204a250792810883fdea4df";

/** The filings that carried bytes or findings into version 12, and what each one carried. */
const CARRIED = Object.freeze({
  "usd-25f-collection-003-phase20-broker-fields-rebuild-20261227": ["nasdaq100_cfd", "gold", "calendar"]
});

/** The equity leg version 12 binds, read by the engine adapter off the face of this record. */
const EQUITY_BINDING = Object.freeze({
  input: "nasdaq100_cfd",
  fields: Object.freeze(["nasdaq100_price", "nasdaq100_d5_pct"]),
  identity:
    "OANDA NAS100_USD one-hour CFD quote: a broker contract for difference on the Nasdaq-100, not the Nasdaq-100 Index (NDX) level, not an official index value and not the Invesco QQQ Trust close",
  instrument: "NAS100_USD contract for difference on the Nasdaq-100",
  provider: "OANDA Corporation",
  is_official_benchmark: false,
  row: "live.f10-equity-versus-usd",
  source_kind: "oanda_broker_cfd_tape_nas100usd",
  blocker: "BLK-20-2",
  price_how:
    "the last boundary level the record carries: the close of the OANDA NAS100_USD one-hour bar that ends at the 05:00 Europe/London cutoff, a broker CFD quote and not an official index value",
  declaration:
    "owner ruling of 2026-12-27, relayed with the phase 20 brief: the OANDA NAS100_USD one-hour CFD tape is the approved source for nasdaq100_price and nasdaq100_d5_pct in this dataset version, labelled a broker CFD quote; OD-19-3 is superseded for version 12, the qqq bundle feeds no field, the NDX daily close feeds no field, and BLK-20-2 stays open as a licensing question"
});

/** The gold leg version 11 bound and version 12 carries unchanged. */
const GOLD_BINDING = Object.freeze({
  input: "gold",
  fields: Object.freeze(["gold_price", "gold_d1_pct", "gold_d5_pct"]),
  identity:
    "XAU/USD (OANDA v20 one-hour candle, price=M): a broker quote stream, not the LBMA Gold Price PM auction and not a COMEX settlement",
  instrument: "XAU/USD (OANDA v20 one-hour candle)",
  provider: "OANDA Corporation",
  is_official_benchmark: false,
  row: "live.f6-gold-delta",
  source_kind: "oanda_broker_spot_tape_xauusd",
  blocker: "BLK-20-1",
  declaration:
    "owner ruling of 2026-12-26: the three gold fields are the OANDA XAU/USD broker spot quote, labelled a broker instrument; BLK-20-1 stays open as a retention and redistribution question"
});

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function gathererFile(relative) {
  return path.join(GATHERER, relative);
}

function digestOf(relative) {
  const buffer = fs.readFileSync(gathererFile(relative));
  return { path: `${GATHERER}/${relative}`, bytes: buffer.length, sha256: sha256(buffer) };
}

function readGathererJson(relative) {
  return JSON.parse(fs.readFileSync(gathererFile(relative), "utf8").replace(/^\uFEFF/, ""));
}

/** The gatherer files version 12 rests on, each hashed here and named by absolute path. */
function sources() {
  const list = [
    [SEAL, "dataset v12 seal (coordinator)"],
    [READBACK, "v12 seal read-back"],
    [V11_SEAL, "dataset v11 seal (base, untouched)"],
    [".local/usd25f/dataset/usd-25f-final-candidate-20261227/candidate-manifest.json", "phase 20 candidate manifest (accepted)"],
    [".local/usd25f/dataset/usd-25f-final-candidate-20261227/calendar-v12-verification.json", "phase 15 calendar rebuild verification (11/11)"],
    [".local/usd25f/dataset/usd-25f-final-candidate-20261227/fields-24-candidate.json", "phase 20 candidate pack, 24 fields"],
    [".local/usd25f/dataset/usd-25f-final-candidate-20261227/broker-fields-5-candidate.json", "phase 20 broker fields candidate"],
    [".local/usd25f/dataset/oanda-h1-staging-20261226/tapes/oanda_nas100_usd_h1.csv", "the staged OANDA NAS100_USD H1 tape the equity leg is built from"],
    [".local/usd25f/phase21-20261227/p21_coordinator_seal.js", "version 12 seal builder"]
  ];
  return list.map(([relative, role]) => ({ ...digestOf(relative), role }));
}

/**
 * The filings of the lane with the reply that answers each, hash-bound, as the mailbox held them when dataset
 * version 12 was sealed: a filing dated after BUILT_ON belongs to a later version and cannot rewrite this record.
 * The clear-mailbox gate below still reads the live mailbox, so nothing is written while a filing is unanswered.
 */
function mailboxState() {
  const { createMailbox } = require(gathererFile("scripts/coordination.js"));
  const check = createMailbox(GATHERER).check("usd-25f-collection");
  const filedOn = (submissionId) => {
    const stamp = /-(\d{8})$/.exec(submissionId);
    return stamp ? stamp[1] : null;
  };
  const asOf = BUILT_ON.replace(/-/g, "");
  const rows = check.submissions.filter((row) => {
    const stamp = filedOn(row.submission_id);
    return stamp === null || stamp <= asOf;
  }).map((row) => {
    const replyPath = row.reply_path ? path.relative(GATHERER, row.reply_path).replace(/\\/g, "/") : null;
    const reply = replyPath ? digestOf(replyPath) : null;
    return {
      submission_id: row.submission_id,
      assignment_id: row.assignment_id,
      inbox: { path: row.submission_path.replace(/\\/g, "/"), bytes: null, sha256: row.sha256 },
      reply: reply ? { path: reply.path, bytes: reply.bytes, sha256: reply.sha256 } : null,
      decision: row.state,
      stale_assignment: row.stale_assignment === true,
      carried_into_v12: CARRIED[row.submission_id] ? CARRIED[row.submission_id].slice() : []
    };
  });
  for (const row of rows) row.inbox.bytes = fs.statSync(row.inbox.path).size;
  rows.sort((left, right) => left.submission_id.localeCompare(right.submission_id));
  const states = {};
  for (const row of rows) states[row.decision] = (states[row.decision] || 0) + 1;
  return {
    total: rows.length,
    pending: check.pending,
    errors: check.errors,
    states,
    worker: check.workers[0] ? { id: check.workers[0].id, assignment_id: check.workers[0].assignment_id, status: check.workers[0].status } : null,
    filings: rows
  };
}

function build() {
  const sealDigest = digestOf(SEAL);
  if (sealDigest.sha256 !== PINNED_SEAL_SHA256) {
    throw new Error(`the v12 seal is ${sealDigest.bytes} B ${sealDigest.sha256}, not the sealed ${PINNED_SEAL_SHA256}`);
  }
  const seal = readGathererJson(SEAL);
  const readback = readGathererJson(READBACK);
  if (readback.result !== "REPRODUCES" || readback.seal_sha256 !== sealDigest.sha256) {
    throw new Error(`the v12 read-back does not reproduce the seal: ${readback.result}`);
  }
  if (readback.against_v11.equal_before_after !== true) throw new Error("dataset version 11 moved while version 12 was sealed");
  if (seal.preserves_v11.equal_before_after !== true) throw new Error("the v12 seal does not record version 11 as preserved");
  if (seal.dataset_version !== 12 || seal.seal_id !== "h1-v12") throw new Error("the seal is not dataset version 12");
  if (seal.packages.length !== 15 || seal.extension_packages.count !== 6) {
    throw new Error(`the v12 seal names ${seal.packages.length} packages and ${seal.extension_packages.count} extension packages, not 15 and 6`);
  }
  const equity = seal.extension_packages.rows.find((row) => row.input === EQUITY_BINDING.input);
  if (!equity) throw new Error(`the v12 seal carries no ${EQUITY_BINDING.input} package`);
  if (equity.source_kind !== EQUITY_BINDING.source_kind) {
    throw new Error(`${EQUITY_BINDING.input} is sealed as ${equity.source_kind}, not ${EQUITY_BINDING.source_kind}`);
  }
  const priceField = equity.fields.find((row) => row.field === "nasdaq100_price");
  const d5Field = equity.fields.find((row) => row.field === "nasdaq100_d5_pct");
  if (!priceField || !d5Field || priceField.present !== 510 || d5Field.present !== 501) {
    throw new Error(`the ${EQUITY_BINDING.input} package does not read back 510 and 501 sessions`);
  }
  const v11Record = JSON.parse(fs.readFileSync(path.join(ROOT, V11_RECORD), "utf8"));
  if (v11Record.dataset.seal_sha256 !== readback.against_v11.seal_sha256) {
    throw new Error("the committed version 11 record and the v12 read-back name different version 11 seals");
  }
  const mailbox = mailboxState();
  if (mailbox.pending !== 0 || mailbox.errors.length) {
    throw new Error(`the mailbox is not clear: pending ${mailbox.pending}, errors ${mailbox.errors.length}`);
  }
  return { sealDigest, seal, readback, mailbox };
}

function recordOf({ sealDigest, seal, readback, mailbox }) {
  return {
    schema_version: SCHEMA_VERSION,
    built_on: BUILT_ON,
    research_only: true,
    builder: "scripts/build_usd_25f_dataset_v12_seal_record.js [--check]",
    purpose:
      "the committed record of dataset version 12: the coordinator's seal over the nine declared H1 inputs and six extension packages, its read-back, and the mailbox acceptances it rests on. Version 12 rebuilds the calendar bundle to the phase 15 500-record bundle and adds the nasdaq100_cfd broker CFD package the owner ruling of 2026-12-27 names for nasdaq100_price and nasdaq100_d5_pct; the other thirteen bundles are the version 11 bytes. The dataset stays private in the data-gatherer checkout and no byte of it is copied here",
    sources: sources(),
    dataset: datasetBlock(sealDigest, seal, readback),
    labelled_bindings: {
      gold: { ...GOLD_BINDING, fields: GOLD_BINDING.fields.slice() },
      equity: { ...EQUITY_BINDING, fields: EQUITY_BINDING.fields.slice() }
    },
    acceptance: acceptanceBlock(mailbox),
    dashboard_reading: {
      ready: 0,
      sessions: seal.window.sessions,
      engine_read_of_v12:
        "read by data/usd-layer1-inputs/usd-25f-intended-executable-v12.json, which pins this record's seal; its counts are quoted there and not restated here",
      ledger_basis:
        "the phase 12 gap ledger counts the nine declared H1 inputs on sealed version 10; eight of the nine v12 bundles are those bytes and the calendar is the phase 15 rebuild, so the ledger is not restated here"
    },
    not_claimed: [
      "that any factor is ready, any requirement satisfied or any rule approved: no rule is approved, no mapping is approved and PA-1 is unsigned",
      "that any source is licensed: every rights lane named in the acceptance block stays open with the owner",
      "that the broker CFD quote is the Nasdaq-100 index: it is an OANDA NAS100_USD contract for difference, labelled a broker CFD quote, is_official_benchmark false",
      "that the 21 calendar sessions with no verified record, the 11 sessions with no boundary bar or the 20 with no five-session return are filled: they are flagged with their cause and left absent",
      "that the coordinator has committed the worker's modules or artefacts: the acceptance is of the filings and of the sealed bytes, and nothing in the design worktree is committed by it"
    ]
  };
}

function datasetBlock(sealDigest, seal, readback) {
  return {
    version: seal.dataset_version,
    seal_id: seal.seal_id,
    seal: sealDigest.path,
    seal_bytes: sealDigest.bytes,
    seal_sha256: sealDigest.sha256,
    sealed_on: seal.sealed_on,
    sealed_by: seal.sealed_by,
    private_location: `${GATHERER}/${seal.private_location}`,
    readback: `${GATHERER}/${READBACK}`,
    readback_result: readback.result,
    set_sha256: seal.set_sha256,
    inputs_declared: seal.coverage.inputs_declared,
    inputs_present: seal.coverage.inputs_present,
    inputs_absent: seal.coverage.inputs_absent,
    inputs_reproducing: readback.totals.reproducing,
    input_sessions_total: seal.coverage.input_sessions_total,
    inputs_covering_every_session: seal.coverage.inputs_covering_every_session,
    inputs_short: seal.coverage.inputs_short,
    packages: seal.packages.map((row) => ({
      input: row.input,
      bundle: `${GATHERER}/${row.bundle}`,
      bytes: row.bytes,
      sha256: row.sha256,
      records: row.records,
      sessions_in_window: row.sessions_in_window,
      missing_in_window: row.missing_in_window,
      first_record: row.first_record,
      last_record: row.last_record,
      receipts: row.receipts
    })),
    extension_packages: {
      count: seal.extension_packages.count,
      inputs: seal.extension_packages.inputs,
      rows: seal.extension_packages.rows.map((row) => ({ ...row, bundle: `${GATHERER}/${row.bundle}` })),
      built: seal.extension_packages.built,
      note: seal.extension_packages.note
    },
    based_on_v11: {
      seal: `${GATHERER}/${seal.based_on.base_seal.file}`,
      seal_sha256: seal.based_on.base_seal.sha256,
      set_sha256: seal.based_on.base_seal.set_sha256,
      adopted_as_base: seal.based_on.base_seal.adopted_as_base,
      re_sealed: seal.based_on.base_seal.re_sealed,
      unchanged: seal.preserves_v11.equal_before_after,
      files_hashed: seal.preserves_v11.files_hashed,
      record: V11_RECORD
    },
    changes_from_v11: seal.changes_from_v11,
    window: seal.window
  };
}

function acceptanceBlock(mailbox) {
  return {
    mailbox,
    accepted_filings: CARRIED,
    carried_into_v12: Object.entries(CARRIED).map(([submission_id, inputs]) => ({ submission_id, inputs: inputs.slice() })),
    blockers_recorded: [
      { blocker: "BLK-20-1", subject: "OANDA XAU/USD broker spot quote for the three gold fields", state: "open: retention and redistribution question; the fields are labelled a broker instrument and no LBMA/IBA benchmark is claimed" },
      { blocker: "BLK-20-2", subject: "Nasdaq-100 (NDX) licensing and the official index route", state: "open as a licensing question; the drafted Nasdaq enquiry is unsent, the NDX daily close feeds no field and the QQQ extension stays not taken" },
      { blocker: "BLK-20-3", subject: "5 x 24-hour holes in the CFD tape, 3 of them at the tracked downloader seam", state: "measured: the affected sessions are flagged TAPE_HOLE_24H, never filled" },
      { blocker: "BLK-20-4", subject: "closed venues at the 05:00 Europe/London cutoff", state: "measured: the affected sessions are flagged VENUE_CLOSED_AT_CUTOFF, never filled" },
      { blocker: "BLK-20-5", subject: "residual gaps on the 19 carried fields", state: "measured: 97 missing cells stand and each names its reason" }
    ],
    open_after_acceptance: [
      "BLK-20-1 / F6: LBMA Gold Price PM licence (IBA) open; the sealed gold leg is the OANDA XAU/USD broker spot quote, labelled and not a benchmark",
      "BLK-20-2 / E10: Nasdaq-100 licensing open; the qqq bundle and the NDX daily close feed no field of version 12 and the QQQ extension to 521 sessions stays not taken",
      "D2 / DXY-1..DXY-3: ICE US Dollar Index licence not obtained; the broker DXY.cash series stays outside the seal and separate from the official ICE DXY",
      "Q17-1 / F17-OANDA-2: OANDA durable private storage not confirmed; E9: Cboe VIX_History storage lane unresolved",
      "F7 / F25: no licensed historical consensus vintage; F22: entitlement open",
      "PR-3: the bound for usdjpy_d1_pct and usdchf_d1_pct; PR-4: F16's register requirement; PR-5: F6/F10 vote threshold conflict",
      "PR-7: the downloader seam in backtester/importers/oanda/download_oanda_candles.js line 110 is reported, not fixed",
      "the 2024-11-28 US market holiday VIX print: carried in vix_lookback_prints and not used"
    ]
  };
}

function main(argv) {
  const check = argv.includes("--check");
  const record = recordOf(build());
  const text = `${JSON.stringify(record, null, 1)}\n`;
  const target = path.join(ROOT, TARGET);
  if (check) {
    const current = fs.existsSync(target) ? fs.readFileSync(target, "utf8").replace(/\r\n/g, "\n") : "";
    if (current !== text) {
      process.stderr.write(`drift ${TARGET}; rerun node scripts/build_usd_25f_dataset_v12_seal_record.js\n`);
      return 1;
    }
    process.stdout.write(`unchanged ${TARGET}\n`);
    return 0;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, text, "utf8");
  process.stdout.write(
    `wrote ${TARGET} (${Buffer.byteLength(text, "utf8")} B, seal ${record.dataset.seal_id} set ${record.dataset.set_sha256.slice(0, 8)}..., ` +
      `${record.dataset.packages.length} packages: ${record.dataset.inputs_present} declared inputs + ${record.dataset.extension_packages.count} extension packages; ` +
      `mailbox ${record.acceptance.mailbox.total} filings, pending ${record.acceptance.mailbox.pending})\n`
  );
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { main, build, recordOf, TARGET };
