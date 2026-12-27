/**
 * Build the committed dashboard record of dataset version 11: the coordinator's seal over the nine declared H1
 * inputs carried byte for byte from version 10 plus five extension packages accepted on the phase 12/13/17
 * filings, its read-back and the mailbox acceptances it rests on.
 *
 * Usage:
 *   node scripts/build_usd_25f_dataset_v11_seal_record.js
 *   node scripts/build_usd_25f_dataset_v11_seal_record.js --check
 *
 * Writes only data/usd-layer1-inputs/usd-25f-dataset-v11-seal-record-v1.json.
 *
 * The sealed dataset is private in the data-gatherer checkout (.local/usd25f), as version 10 was. This record
 * copies no byte of it: it names each file by absolute path, byte count and sha256, refuses to build if any of
 * those moves, and takes every count from the seal's own blocks. It claims no factor ready, no requirement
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
const TARGET = "data/usd-layer1-inputs/usd-25f-dataset-v11-seal-record-v1.json";
const SCHEMA_VERSION = "usd-l1-usd-25f-dataset-v11-seal-record-v1";
const BUILT_ON = "2026-12-26";
const SEAL = ".local/usd25f/dataset/h1.v11.seal.json";
const READBACK = ".local/usd25f/out/h1-dataset-v11-readback.json";
const V10_SEAL = ".local/usd25f/dataset/h1.v10.seal.json";
const INBOX = ".local/orchestration/inbox/usd-25f-collection";
const REPLIES = ".local/orchestration/replies/usd-25f-collection";
const PINNED_SEAL_SHA256 = "b9200bdfbb968ad7b16bedb23f6def53459eb67cc51bfa6388af64d0b7919bcb";

/** The filings that carried bytes or findings into version 11, and what each one carried. */
const CARRIED = Object.freeze({
  "usd-25f-collection-003-dq19-h10-memo-rows-20261226": ["usdjpy_d1_pct", "usdchf_d1_pct"],
  "usd-25f-collection-003-phase13-oanda-h1-acquisition-20261226": ["eurusd_h1_tape", "usdjpy_h1_tape"],
  "usd-25f-collection-002-phase17-closure-20261226": ["vix_lookback_prints"]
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

function sources() {
  const list = [
    [SEAL, "dataset v11 seal (coordinator)"],
    [READBACK, "v11 seal read-back"],
    [V10_SEAL, "dataset v10 seal (base, untouched)"],
    [".local/usd25f/dataset/h1-v11-staging-20261226/manifest.json", "phase 12 staging manifest (DQ-19 series, ice extension not taken)"],
    [".local/usd25f/dataset/oanda-h1-staging-20261226/merge-manifest.json", "phase 13 OANDA H1 merge manifest"],
    [".local/usd25f/phase17-20261226/p17-vix-lookback-5.json", "phase 17 VIX lookback prints as staged"],
    [".local/usd25f/dataset/oanda-h1-staging-20261226/tapes/oanda_eur_usd_h1.csv", "phase 13 EUR/USD H1 tape as staged"],
    [".local/usd25f/dataset/oanda-h1-staging-20261226/tapes/oanda_usd_jpy_h1.csv", "phase 13 USD/JPY H1 tape as staged"],
    [".local/usd25f/dataset/h1-v11-staging-20261226/series/usdjpy_d1_pct.json", "DQ-19 H.10 JAPAN/YEN series as staged"],
    [".local/usd25f/dataset/h1-v11-staging-20261226/series/usdchf_d1_pct.json", "DQ-19 H.10 SWITZERLAND/FRANC series as staged"],
    [".local/usd25f/dataset/h1-v11/eurusd_h1_tape.json", "v11 sealed EUR/USD tape bundle"],
    [".local/usd25f/dataset/h1-v11/usdjpy_h1_tape.json", "v11 sealed USD/JPY tape bundle"],
    [".local/usd25f/phase18-20261226/p18_mt5_preflight_tidy.json", "phase 18 FTMO MT5 preflight facts"]
  ];
  return list.map(([relative, role]) => ({ ...digestOf(relative), role }));
}


/**
 * The filings of the lane with the reply that answers each, hash-bound, as the mailbox held them when dataset
 * version 11 was sealed: a filing dated after BUILT_ON belongs to a later version and cannot rewrite this record.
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
      carried_into_v11: CARRIED[row.submission_id] ? CARRIED[row.submission_id].slice() : []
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
    throw new Error(`the v11 seal is ${sealDigest.bytes} B ${sealDigest.sha256}, not the sealed ${PINNED_SEAL_SHA256}`);
  }
  const seal = readGathererJson(SEAL);
  const readback = readGathererJson(READBACK);
  if (readback.result !== "REPRODUCES" || readback.seal_sha256 !== sealDigest.sha256) {
    throw new Error(`the v11 read-back does not reproduce the seal: ${readback.result}`);
  }
  if (readback.against_v10.equal_before_after !== true) throw new Error("dataset version 10 moved while version 11 was sealed");
  if (seal.preserves_v10.equal_before_after !== true) throw new Error("the v11 seal does not record version 10 as preserved");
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
    builder: "scripts/build_usd_25f_dataset_v11_seal_record.js [--check]",
    purpose:
      "the committed record of dataset version 11: the coordinator's seal over the nine declared H1 inputs carried byte for byte from version 10 plus five extension packages (eurusd_h1_tape, usdjpy_h1_tape, usdjpy_d1_pct, usdchf_d1_pct, vix_lookback_prints) accepted on the phase 12/13/17 filings, its read-back, and the mailbox acceptances it rests on. The dataset stays private in the data-gatherer checkout and no byte of it is copied here",
    sources: sources(),
    dataset: datasetBlock(sealDigest, seal, readback),
    acceptance: acceptanceBlock(seal, mailbox),
    dashboard_reading: {
      ready: 0,
      sessions: seal.window.sessions,
      engine_read_of_v11:
        "read by data/usd-layer1-inputs/usd-25f-intended-executable-v1.json, which pins this record's seal; its counts are quoted there and not restated here",
      ledger_basis:
        "the phase 12 gap ledger (usd-25f-phase12-gap-ledger-v1.json) counts the nine declared H1 inputs on sealed version 10; the nine v11 bundles are those bytes, so its counts are unchanged at version 11 and it is not restated"
    },
    not_claimed: [
      "that any factor is ready, any requirement satisfied or any rule approved: no rule is approved, no mapping is approved and PA-1 is unsigned",
      "that any source is licensed: every rights lane named in the acceptance block stays open with the owner",
      "that the 135 stale sessions of broad and spread become fresh: the nine H1 bundles are the version 10 bytes",
      "that a holiday print is a valid t-5 close: the 2024-11-28 row is carried and not used, so 2024-12-06 keeps vix_d5_chg absent",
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
      receipts: row.receipts
    })),
    extension_packages: {
      count: seal.extension_packages.count,
      inputs: seal.extension_packages.inputs,
      rows: seal.extension_packages.rows.map((row) => ({ ...row, bundle: `${GATHERER}/${row.bundle}` })),
      built: seal.extension_packages.built,
      note: seal.extension_packages.note
    },
    based_on_v10: {
      seal: `${GATHERER}/${seal.based_on.base_seal.file}`,
      seal_sha256: seal.based_on.base_seal.sha256,
      set_sha256: seal.based_on.base_seal.set_sha256,
      adopted_as_base: seal.based_on.base_seal.adopted_as_base,
      re_sealed: seal.based_on.base_seal.re_sealed,
      unchanged: seal.preserves_v10.equal_before_after,
      files_hashed: seal.preserves_v10.files_hashed
    },
    changes_from_v10: seal.changes_from_v10,
    window: seal.window
  };
}

function acceptanceBlock(seal, mailbox) {
  return {
    mailbox,
    bindings_record: bindingsRecord(),
    closed_tasks: ["DQ-15", "DQ-16", "DQ-17", "DQ-18", "DQ-19", "DQ-20"],
    carried_into_v11: Object.entries(CARRIED).map(([submission_id, inputs]) => ({ submission_id, inputs: inputs.slice() })),
    not_taken: seal.changes_from_v10.not_taken,
    open_after_acceptance: [
      "Q17-1 / F17-OANDA-2: OANDA durable private storage NOT CONFIRMED and transfer to another premises prohibited without written permission; one USD 0 written question to api@oanda.com is drafted and unsent",
      "E9 / DXY-3: Cboe VIX_History storage lane UNRESOLVED; E10: Invesco QQQ and Nasdaq-100 storage rights UNRESOLVED; D2: ICE US Dollar Index licence not obtained",
      "F6 / OD-20261224-3: LBMA Gold Price PM licence (IBA) open; the OANDA XAU/USD proxy stays declined and the FTMO XAUUSD leg is a third proxy, not covered",
      "F7 / F25: no licensed historical consensus vintage; F22: entitlement open",
      "PR-3: the bound for usdjpy_d1_pct and usdchf_d1_pct (declared fred_daily 4 business days against the 192 h sibling bound)",
      "PR-4: F16's register requirement; PR-5: F6/F10 vote threshold conflict; DQ-15/DQ-17: the 135 stale sessions are a bound/clock question, not a collection gap",
      "the 2024-11-28 US market holiday print: carried in vix_lookback_prints and not used; whether a holiday print is a valid t-5 close is a definitional question",
      "PR-7: the downloader seam in backtester/importers/oanda/download_oanda_candles.js line 110 is reported, not fixed",
      "G1: FTMO bid-price binding and G2: FTMO written usage confirmation, both open and both moot because the FTMO route is not executed for this book (the source question settles on OANDA v3 REST H1 mid)"
    ]
  };
}

/**
 * The execution-bindings record accepted with the v11 seal (filing usd-25f-collection-003-execution-bindings-
 * 20261226): the worker's F17 / A-14 binding record, carried into the dashboard byte for byte and pinned here.
 * The worker's module and test stay uncommitted in the design worktree and are not copied.
 */
function bindingsRecord() {
  const carried = "data/usd-layer1-inputs/usd-25f-model-implementation-bindings-v1.json";
  const buffer = fs.readFileSync(path.join(ROOT, carried));
  const digest = sha256(buffer);
  if (buffer.length !== 64436 || digest !== "0562ee59c904131603f64c11eac534fefaa51d1d014bb0bb678cb693eefd9354") {
    throw new Error(`${carried} is ${buffer.length} B ${digest}, not the accepted 64436 B 0562ee59...`);
  }
  const filed = `${GATHERER}.wt/required-inputs/data/usd-layer1-inputs/model-implementation-bindings-v1.json`;
  return {
    submission_id: "usd-25f-collection-003-execution-bindings-20261226",
    filed_at: filed,
    carried_as: carried,
    bytes: buffer.length,
    sha256: digest,
    byte_identical_to_filed: fs.existsSync(filed) ? sha256(fs.readFileSync(filed)) === digest : null,
    note:
      "the accepted F17 / A-14 binding record; the worker's execution_bindings_v1.js module and its test stay uncommitted in the design worktree and are not copied here. The record binds clocks, criticality and thresholds; the seven tape fields are recomputed by the engine adapter, not taken from any candidate file"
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
      process.stderr.write(`drift ${TARGET}; rerun node scripts/build_usd_25f_dataset_v11_seal_record.js\n`);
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

