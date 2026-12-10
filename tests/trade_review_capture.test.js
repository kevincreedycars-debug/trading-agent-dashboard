// The five-minute capture: what it keeps that one evening snapshot cannot, and what it says when it cannot keep it.
//
// The trader replaces its state file whole on every tick and keeps each reporting array at 200 rows, so a placement or an
// amendment that the ring buffer rolls past at 09:00 is gone from the file the 21:00 build reads. The capture runs at the
// producers' own five minutes and keeps every row the first time it is seen, and copies the order journal - which the trader
// only ever appends to - by byte offset. These tests hold that arithmetic: one line per event, one copy per byte, no
// duplicate after a restart, and a stated finding for a rollover, a reset, a stale producer, a capture that did not run and a
// journal that was replaced. A capture that finds no regression is not allowed to call the history complete, so the status
// states where its evidence begins.
const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const capture = require("../scripts/capture-trade-review-state.js");
const retention = require("../scripts/retain-trade-review-state.js");

const SCRIPT = path.join(__dirname, "..", "scripts", "capture-trade-review-state.js");

function workdir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "trade-review-capture-"));
}

function placement(order, placedAt, over = {}) {
  return {
    symbol: "BTCUSD",
    side: "long",
    signal_time_utc: placedAt,
    entry: 49650.64,
    stop: 49360.68,
    target: 51106.52,
    comment: "l2l-rule-btc",
    event: "fresh-entry",
    sent: true,
    placed: true,
    order_ticket: order,
    placed_at_utc: placedAt,
    ...over
  };
}

function move(ticket, at, to) {
  return { ticket, symbol: "BTCUSD", side: "long", new_stop: to, decision: "move", sent: true, moved: true, moved_at_utc: at };
}

function writeState(file, doc) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(doc), "utf8");
}

function writeJournal(file, docs) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, docs.map(doc => `${JSON.stringify(doc)}\n`).join(""), "utf8");
}

function appendJournal(file, docs) {
  fs.appendFileSync(file, docs.map(doc => `${JSON.stringify(doc)}\n`).join(""), "utf8");
}

function eventLines(archiveDir, lane = "ftmo-3") {
  const file = path.join(archiveDir, lane, "capture", "events.jsonl");
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
}

function kinds(result) {
  return result.findings.map(finding => finding.kind);
}

function run(lane, over = {}) {
  return capture.captureLane({ lane, statePath: over.statePath, archiveDir: over.archiveDir, now: over.now, cadenceSeconds: over.cadenceSeconds, staleSeconds: over.staleSeconds, journalPath: over.journalPath, maxChunkBytes: over.maxChunkBytes });
}

test("the first capture logs each distinct row once, and a repeat of the same file logs nothing", () => {
  const dir = workdir();
  const statePath = path.join(dir, "state.json");
  const archive = path.join(dir, "archive");
  // A ring buffer at its cap: 200 rows that are three placements, which is the shape the host's files have.
  const repeats = (row, times) => Array.from({ length: times }, () => ({ ...row }));
  writeState(statePath, {
    placements: repeats(placement(1, "2026-12-10T08:00:00Z"), 100)
      .concat(repeats(placement(2, "2026-12-10T09:00:00Z"), 60))
      .concat(repeats(placement(3, "2026-12-10T10:00:00Z"), 40)),
    moves: [move(1, "2026-12-10T08:30:00Z", 49400)]
  });
  const first = run("ftmo-3", { statePath, archiveDir: archive, now: new Date("2026-12-10T10:05:00Z") });
  assert.deepEqual(first.findings, [], "a first capture has nothing to compare with and finds nothing");
  assert.equal(first.status.state.new_events, 4, "three placements and one amendment, not 201 rows");
  assert.equal(eventLines(archive).length, 4);
  assert.equal(new Set(eventLines(archive).map(doc => doc.identity)).size, 4, "no identity is written twice");
  assert.equal(first.status.state.slices.placements.rows, 200);
  assert.equal(first.status.state.slices.placements.events_archived, 3);

  const second = run("ftmo-3", { statePath, archiveDir: archive, now: new Date("2026-12-10T10:10:00Z") });
  assert.equal(second.status.state.new_events, 0, "the same file holds no new event");
  assert.equal(eventLines(archive).length, 4, "and the log is not appended to");
  assert.equal(second.status.captures, 2);
});


test("a buffer that advances keeps the new event and reports the row it dropped as already archived", () => {
  const dir = workdir();
  const statePath = path.join(dir, "state.json");
  const archive = path.join(dir, "archive");
  writeState(statePath, {
    placements: [placement(1, "2026-12-10T08:00:00Z"), placement(2, "2026-12-10T09:00:00Z")],
    moves: [move(1, "2026-12-10T08:30:00Z", 49400)]
  });
  run("ftmo-3", { statePath, archiveDir: archive, now: new Date("2026-12-10T10:00:00Z") });
  // The ring advanced: the oldest placement is gone and a new one is in.
  writeState(statePath, {
    placements: [placement(2, "2026-12-10T09:00:00Z"), placement(3, "2026-12-10T10:04:00Z")],
    moves: [move(1, "2026-12-10T08:30:00Z", 49400), move(2, "2026-12-10T10:03:00Z", 49700)]
  });
  const second = run("ftmo-3", { statePath, archiveDir: archive, now: new Date("2026-12-10T10:05:00Z") });
  const placements = second.status.state.slices.placements;
  assert.equal(placements.new_events, 1, "only the placement the buffer had not shown before is new");
  assert.equal(placements.dropped_since_last, 1, "the row that left the buffer is counted");
  assert.equal(placements.events_archived, 3, "all three placements are in the log");
  assert.deepEqual(kinds(second), [], "a ring advancing is not a loss, so nothing is reported as one");

  // And the evening merge reads the log, so the placement the state file no longer holds is still in the review.
  const merged = retention.mergeLane({ lane: "ftmo-3", statePath, archiveDir: path.join(archive, "ftmo-3"), now: new Date("2026-12-10T21:00:00Z") });
  assert.deepEqual(merged.retained.placements.map(row => row.order_ticket).sort(), [1, 2, 3]);
  const continuity = merged.retained.retained.continuity.find(entry => entry.slice === "placements");
  assert.equal(continuity.rows_from_capture, 3, "the capture log is where the missing row comes from");
  assert.equal(merged.retained.retained.capture.events_read, 5);
  assert.equal(merged.retained.retained.capture.cadence_seconds, 300);
  assert.equal(merged.retained.retained.capture.taken_at_utc, "2026-12-10T10:05:00.000Z");
});


test("a 200-row buffer that turns over between two captures is reported, not assumed away", () => {
  const dir = workdir();
  const statePath = path.join(dir, "state.json");
  const archive = path.join(dir, "archive");
  const rows = (from, to) => Array.from({ length: to - from }, (_, index) => placement(from + index, new Date(Date.UTC(2026, 11, 10, 0, from + index)).toISOString()));
  writeState(statePath, { placements: rows(1, 201) });
  run("ftmo-3", { statePath, archiveDir: archive, now: new Date("2026-12-10T10:00:00Z") });
  // 200 further placements arrived between two reads: the buffer cannot have shown all of them, and the capture says so
  // rather than recording a full buffer as a quiet interval.
  writeState(statePath, { placements: rows(201, 401) });
  const second = run("ftmo-3", { statePath, archiveDir: archive, now: new Date("2026-12-10T10:05:00Z") });
  const rollover = second.findings.find(finding => finding.kind === "buffer_rollover");
  assert.ok(rollover, "the rollover is a finding");
  assert.equal(rollover.capacity_rows, 200);
  assert.equal(rollover.new_rows, 200);
  assert.equal(second.slices.placements.dropped_since_last, 200);
  assert.equal(second.findings.some(finding => finding.kind === "archive_miss"), false, "every dropped row was archived when it was seen");
  assert.equal(second.status.state.events_archived, 400, "both buffers' events are kept");
});


test("a producer that restarts with an older file is a regression, a reset and a revert - each named", () => {
  const dir = workdir();
  const statePath = path.join(dir, "state.json");
  const archive = path.join(dir, "archive");
  const early = {
    placements: [placement(1, "2026-12-10T08:00:00Z"), placement(2, "2026-12-10T09:30:00Z")],
    moves: [move(1, "2026-12-10T08:30:00Z", 49400)]
  };
  writeState(statePath, early);
  run("ftmo-3", { statePath, archiveDir: archive, now: new Date("2026-12-10T10:00:00Z") });
  writeState(statePath, {
    placements: [placement(1, "2026-12-10T08:00:00Z"), placement(2, "2026-12-10T09:30:00Z"), placement(3, "2026-12-10T10:00:00Z")],
    moves: [move(1, "2026-12-10T08:30:00Z", 49400), move(2, "2026-12-10T09:45:00Z", 49500)]
  });
  run("ftmo-3", { statePath, archiveDir: archive, now: new Date("2026-12-10T10:05:00Z") });
  // The trader is restarted and writes the file it held at 10:00 again: two slices go backwards at once and the bytes are an
  // earlier reading's to the byte.
  fs.writeFileSync(statePath, JSON.stringify(early), "utf8");
  const third = run("ftmo-3", { statePath, archiveDir: archive, now: new Date("2026-12-10T10:10:00Z") });
  const found = kinds(third);
  assert.equal(found.filter(kind => kind === "timestamp_regression").length, 2, "both slices went backwards");
  assert.ok(found.includes("producer_reset"), "a restart is stated as one");
  assert.ok(found.includes("state_reverted"), "and the bytes are named as an earlier reading");
  const reverted = third.findings.find(finding => finding.kind === "state_reverted");
  assert.equal(reverted.earlier_taken_at_utc, "2026-12-10T10:00:00.000Z");
  assert.equal(third.status.state.events_archived, 5, "and no event the archive already held is lost by the revert");
});


test("a state file that is not a state file is a capture failure, not an empty state", () => {
  const dir = workdir();
  const statePath = path.join(dir, "state.json");
  const archive = path.join(dir, "archive");
  fs.writeFileSync(statePath, "{ this is not json", "utf8");
  const result = run("ftmo-3", { statePath, archiveDir: archive, now: new Date("2026-12-10T10:00:00Z") });
  assert.equal(result.failed, true);
  assert.equal(result.ok, false);
  assert.deepEqual(kinds(result), ["state_malformed"]);
  assert.equal(fs.existsSync(path.join(archive, "ftmo-3", "capture", "events.jsonl")), false, "nothing is invented for it");
  const code = capture.main(["--lanes", path.join(dir, "none.json"), "--archive", path.join(dir, "other")]);
  assert.equal(code, 2, "a lanes file that cannot be read is a usage error");
});


test("a stale producer and a capture that did not run are stated with their ages", () => {
  const dir = workdir();
  const statePath = path.join(dir, "state.json");
  const archive = path.join(dir, "archive");
  writeState(statePath, { placements: [placement(1, "2026-12-10T08:00:00Z")] });
  const now = new Date("2026-12-10T10:00:00Z");
  // The trader's own tick is five minutes; this file has not been written for an hour.
  fs.utimesSync(statePath, now, new Date(now.getTime() - 3600 * 1000));
  const first = run("ftmo-3", { statePath, archiveDir: archive, now });
  const stale = first.findings.find(finding => finding.kind === "stale_input");
  assert.ok(stale, "an hour-old file is a stale input");
  assert.ok(stale.age_seconds >= 3600);
  assert.equal(stale.threshold_seconds, 1200);
  // Then the capture itself is missing for 1000 seconds, which is more than three cadences.
  const second = run("ftmo-3", { statePath, archiveDir: archive, now: new Date(now.getTime() + 1000 * 1000) });
  const gap = second.findings.find(finding => finding.kind === "capture_gap");
  assert.ok(gap, "a missing capture is a hole in the archive");
  assert.equal(gap.gap_seconds, 1000);
  assert.equal(gap.previous_taken_at_utc, "2026-12-10T10:00:00.000Z");
});


test("the journal is copied once, in byte ranges, and a later line is copied without repeating an earlier byte", () => {
  const dir = workdir();
  const statePath = path.join(dir, "state.json");
  const journalPath = path.join(dir, "orders.log");
  const archive = path.join(dir, "archive");
  writeJournal(journalPath, [
    { at_utc: "2026-12-10T09:00:00Z", action: "open", ticket: 1 },
    { at_utc: "2026-12-10T09:30:00Z", action: "close", ticket: 1 }
  ]);
  writeState(statePath, {
    placements: [placement(1, "2026-12-10T09:00:00Z")],
    closes: [{ ticket: 1, symbol: "BTCUSD", closed_at_utc: "2026-12-10T09:30:00Z" }]
  });
  const first = run("ftmo-3", { statePath, archiveDir: archive, journalPath, now: new Date("2026-12-10T10:00:00Z") });
  assert.equal(first.status.journal.offset, fs.statSync(journalPath).size);
  assert.equal(first.status.journal.chunks, 1);
  assert.equal(first.status.journal.bytes_copied, first.status.journal.offset);
  assert.equal(first.status.journal.actions.open, 1);
  assert.equal(first.status.journal.actions.close, 1);
  assert.equal(first.status.journal.first_line_utc, "2026-12-10T09:00:00.000Z");
  assert.equal(first.status.journal.last_line_utc, "2026-12-10T09:30:00.000Z");

  // One more amendment is journalled and written to the state file. The copy takes only the new bytes.
  appendJournal(journalPath, [{ at_utc: "2026-12-10T10:03:00Z", action: "modify", ticket: 1, stop: 49700 }]);
  writeState(statePath, {
    placements: [placement(1, "2026-12-10T09:00:00Z")],
    moves: [move(1, "2026-12-10T10:03:00Z", 49700)],
    closes: [{ ticket: 1, symbol: "BTCUSD", closed_at_utc: "2026-12-10T09:30:00Z" }]
  });
  const second = run("ftmo-3", { statePath, archiveDir: archive, journalPath, now: new Date("2026-12-10T10:05:00Z") });
  assert.equal(second.status.journal.offset, fs.statSync(journalPath).size, "the chain reaches the file's end");
  assert.equal(second.status.journal.chunks, 2, "one chunk per read that had new bytes");
  assert.equal(second.status.journal.actions.modify, 1);
  assert.equal(second.findings.some(finding => finding.kind === "buffer_lost_overlap"), false, "the state file showed the amendment too");

  // Every chunk's range is contiguous and its hash is the hash of its own bytes: that is what proves no hole and no repeat.
  const chain = JSON.parse(fs.readFileSync(path.join(archive, "ftmo-3", "capture", "journal", "offset.json"), "utf8"));
  let at = 0;
  for (const chunk of chain.chunks) {
    assert.equal(chunk.from, at);
    const bytes = fs.readFileSync(path.join(archive, "ftmo-3", "capture", "journal", "chunks", chunk.file));
    assert.equal(bytes.length, chunk.bytes);
    assert.equal(chunk.sha256, crypto.createHash("sha256").update(bytes).digest("hex"));
    at = chunk.to;
  }
  assert.equal(at, fs.statSync(journalPath).size, "the ranges add up to the file, with nothing skipped and nothing twice");
});


test("a journal that is replaced is a reset with both chains named, not a continuation of one", () => {
  const dir = workdir();
  const statePath = path.join(dir, "state.json");
  const journalPath = path.join(dir, "orders.log");
  const archive = path.join(dir, "archive");
  writeJournal(journalPath, [{ at_utc: "2026-12-10T09:00:00Z", action: "open", ticket: 1 }]);
  writeState(statePath, { placements: [placement(1, "2026-12-10T09:00:00Z")] });
  const first = run("ftmo-3", { statePath, archiveDir: archive, journalPath, now: new Date("2026-12-10T10:00:00Z") });
  const firstOffset = first.status.journal.offset;
  // The trader's journal is replaced by one that starts again: a shorter file whose bytes are different.
  writeJournal(journalPath, [{ at_utc: "2026-12-10T10:04:00Z", action: "open", ticket: 9 }]);
  const second = run("ftmo-3", { statePath, archiveDir: archive, journalPath, now: new Date("2026-12-10T10:05:00Z") });
  const reset = second.findings.find(finding => finding.kind === "journal_reset");
  assert.ok(reset, "a replaced journal is a stated reset");
  assert.equal(reset.previous_offset, firstOffset);
  assert.equal(second.status.journal.resets, 1);
  assert.equal(second.status.journal.offset, fs.statSync(journalPath).size);
  assert.equal(second.status.journal.chunks, 1, "the new chain counts its own chunks");
  const chain = JSON.parse(fs.readFileSync(path.join(archive, "ftmo-3", "capture", "journal", "offset.json"), "utf8"));
  assert.equal(chain.resets.length, 1);
  assert.equal(chain.resets[0].previous.offset, firstOffset, "the earlier chain's extent is kept, not overwritten");
  assert.equal(chain.resets[0].chunks, 1);
  const files = fs.readdirSync(path.join(archive, "ftmo-3", "capture", "journal", "chunks"));
  assert.equal(files.length, 2, "the earlier chunk is still on disk beside the new one");
});


test("a capture that is restarted, even with its index lost, writes no duplicate event and no duplicate byte", () => {
  const dir = workdir();
  const statePath = path.join(dir, "tmp", "live-trading-trader-state.json");
  const journalPath = path.join(dir, "tmp", "live-trading-orders.log");
  const archive = path.join(dir, "archive");
  const lanesFile = path.join(dir, "lanes.json");
  writeState(statePath, { placements: [placement(1, "2026-12-10T08:00:00Z"), placement(2, "2026-12-10T09:00:00Z")] });
  writeJournal(journalPath, [{ at_utc: "2026-12-10T09:00:00Z", action: "open", ticket: 2 }]);
  fs.writeFileSync(lanesFile, JSON.stringify({ lanes: [{ id: "ftmo-3", root: "." }] }), "utf8");
  const args = [SCRIPT, "--lanes", lanesFile, "--lane-root", dir, "--archive", archive];
  execFileSync(process.execPath, args, { encoding: "utf8" });
  const journalSize = fs.statSync(journalPath).size;
  // A second process is a restart: nothing is carried in memory, so the offset chain and the event index are all it has.
  execFileSync(process.execPath, args, { encoding: "utf8" });
  assert.equal(eventLines(archive).length, 2, "the second run adds no event");
  const chainAfter = JSON.parse(fs.readFileSync(path.join(archive, "ftmo-3", "capture", "journal", "offset.json"), "utf8"));
  assert.equal(chainAfter.offset, journalSize);
  assert.equal(chainAfter.chunks.length, 1, "and copies no byte twice");
  // The index is the only bookkeeping a crash could lose between an append and its write; losing it must not duplicate events.
  fs.rmSync(path.join(archive, "ftmo-3", "capture", "index.json"));
  execFileSync(process.execPath, args, { encoding: "utf8" });
  assert.equal(eventLines(archive).length, 2, "a rebuilt index finds the events already logged");
  const status = JSON.parse(fs.readFileSync(path.join(archive, "status.json"), "utf8"));
  assert.equal(status.runs, 3);
  assert.equal(status.cadence_seconds, 300);
  assert.equal(status.completeness.per_lane.length, 1);
  assert.ok(status.completeness.per_lane[0].first_capture_utc, "the completeness block states when the evidence begins");
  assert.equal(status.lanes[0].journal.offset, journalSize);
});

test("a journal action the state file never showed is named as the overlap the buffer lost", () => {
  const dir = workdir();
  const statePath = path.join(dir, "state.json");
  const journalPath = path.join(dir, "orders.log");
  const archive = path.join(dir, "archive");
  writeState(statePath, { placements: [] });
  writeJournal(journalPath, [{ at_utc: "2026-12-10T09:00:00Z", action: "status" }]);
  run("ftmo-3", { statePath, archiveDir: archive, journalPath, now: new Date("2026-12-10T10:00:00Z") });
  // Two orders were placed, the journal wrote them, and the state file shows none of them: the buffer rolled past both.
  appendJournal(journalPath, [
    { at_utc: "2026-12-10T10:01:00Z", action: "open", ticket: 11 },
    { at_utc: "2026-12-10T10:02:00Z", action: "open", ticket: 12 }
  ]);
  const second = run("ftmo-3", { statePath, archiveDir: archive, journalPath, now: new Date("2026-12-10T10:05:00Z") });
  const lost = second.findings.find(finding => finding.kind === "buffer_lost_overlap");
  assert.ok(lost, "two journalled placements and no placement row is a lost overlap");
  assert.equal(lost.journal_delta, 2);
  assert.equal(lost.new_state_rows, 0);

  // One row arrives for three journalled opens: stated as a difference, not called a loss, because the journal also records
  // attempts that never become a row.
  appendJournal(journalPath, [
    { at_utc: "2026-12-10T10:06:00Z", action: "open", ticket: 13 },
    { at_utc: "2026-12-10T10:06:30Z", action: "open", ticket: 14 },
    { at_utc: "2026-12-10T10:07:00Z", action: "open", ticket: 15 }
  ]);
  writeState(statePath, { placements: [placement(13, "2026-12-10T10:06:00Z")] });
  const third = run("ftmo-3", { statePath, archiveDir: archive, journalPath, now: new Date("2026-12-10T10:10:00Z") });
  const difference = third.findings.find(finding => finding.kind === "journal_state_difference");
  assert.ok(difference, "the difference is stated");
  assert.equal(difference.journal_delta, 3);
  assert.equal(difference.new_state_rows, 1);
  assert.equal(third.findings.some(finding => finding.kind === "buffer_lost_overlap"), false);
});


test("the relay's document is archived once per change and its original-risk inputs once, absent fields named", () => {
  const dir = workdir();
  const archive = path.join(dir, "archive");
  const copierPath = path.join(dir, "live-ctrader-copier.json");
  fs.mkdirSync(path.join(dir, ".git"), { recursive: true });
  fs.writeFileSync(path.join(dir, ".git", "HEAD"), "e20378116b858433271e5bfb6381f15d0fd446a3\n", "utf8");
  const document = over => ({
    generated_at_utc: "2026-12-10T10:00:00Z",
    account: { open_positions: 1, balance: 1000 },
    mappings: [
      { target_position_id: 111, source_ticket: 222, symbol: "EURUSD", side: "buy", volume_lots: 0.01, entry_price: 1.1, stop_price: 1.09, copied_utc: "2026-12-10T09:00:00Z" },
      { target_position_id: 112, source_ticket: 223, symbol: "XAUUSD", side: "buy", volume_lots: 0.01, entry_price: 4000, stop_price: null, copied_utc: "2026-12-10T09:10:00Z" }
    ],
    closed_trades: [
      { position_id: 113, source_ticket: 224, symbol: "XAUUSD", net_profit: -1.5, opened: "2026-12-10T08:00:00Z", closed: "2026-12-10T09:30:00Z" }
    ],
    ...over
  });
  fs.writeFileSync(copierPath, JSON.stringify(document({})), "utf8");
  const first = capture.captureRelay({ archiveDir: archive, copierPath, publisherDir: dir, now: new Date("2026-12-10T10:05:00Z") });
  assert.equal(first.status.new_document, true);
  assert.ok(first.status.document.archived, "the document itself is kept");
  assert.equal(first.status.publisher_commit, "e20378116b858433271e5bfb6381f15d0fd446a3");
  assert.equal(first.status.originals.rows, 3, "two mappings and one closed trade with no mapping");
  assert.equal(first.status.originals.new_rows, 3);
  assert.equal(first.status.originals.rows_missing_stop_price, 2, "the copy without a stop and the unmatched close state none");
  assert.equal(first.status.originals.new_rows_missing_stop_price, 2);
  assert.equal(first.status.originals.unmatched_closed, 1);
  const originals = fs.readFileSync(path.join(archive, "relay", "originals.jsonl"), "utf8").split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
  const noStop = originals.find(row => row.position_id === "112");
  assert.equal(noStop.stop_price, null, "a stop the document does not state stays absent");
  assert.deepEqual(noStop.fields_absent, ["stop_price"]);
  assert.equal(originals.find(row => row.position_id === "111").stop_price, 1.09);
  assert.equal(originals.find(row => row.position_id === "113").source, "closed_trade");

  // The same bytes again: nothing is archived twice.
  const second = capture.captureRelay({ archiveDir: archive, copierPath, publisherDir: dir, now: new Date("2026-12-10T10:10:00Z") });
  assert.equal(second.status.new_document, false);
  assert.equal(second.status.originals.new_rows, 0);
  assert.equal(fs.readFileSync(path.join(archive, "relay", "documents.jsonl"), "utf8").split(/\r?\n/).filter(Boolean).length, 1);

  // One more copy appears: the document is archived again and only the new original-risk row is written.
  fs.writeFileSync(copierPath, JSON.stringify(document({ mappings: document({}).mappings.concat([{ target_position_id: 114, source_ticket: 225, symbol: "EURUSD", stop_price: 1.08, entry_price: 1.1, copied_utc: "2026-12-10T10:08:00Z" }]) })), "utf8");
  const third = capture.captureRelay({ archiveDir: archive, copierPath, publisherDir: dir, now: new Date("2026-12-10T10:15:00Z") });
  assert.equal(third.status.new_document, true);
  assert.equal(third.status.originals.new_rows, 1);
  assert.equal(third.status.originals.rows, 4);
  assert.equal(fs.readFileSync(path.join(archive, "relay", "documents.jsonl"), "utf8").split(/\r?\n/).filter(Boolean).length, 2);
});



test("the capture resolves a lane one ancestor up, as the host's lanes file needs, and states the lanes it cannot find", () => {
  const dir = workdir();
  const publisher = path.join(dir, "host", "publisher");
  const archive = path.join(dir, "archive");
  fs.mkdirSync(path.join(publisher, "config"), { recursive: true });
  writeState(path.join(publisher, "tmp", "live-trading-trader-state.json"), { placements: [placement(1, "2026-12-10T08:00:00Z")] });
  writeJournal(path.join(publisher, "tmp", "live-trading-orders.log"), [{ at_utc: "2026-12-10T08:00:00Z", action: "open", ticket: 1 }]);
  // The lanes file says ../ftmo2 from the publisher's root, and the lane is at the host root one ancestor up - the layout the
  // host actually has, which resolving only the intended path missed on 9 December.
  writeState(path.join(dir, "ftmo2", "tmp", "live-trading-trader-state.json"), { placements: [placement(7, "2026-12-10T09:00:00Z")] });
  const lanesFile = path.join(publisher, "config", "live-trading-lanes.json");
  fs.writeFileSync(lanesFile, JSON.stringify({
    lanes: [
      { id: "ftmo-1", root: "." },
      { id: "ftmo-2", root: "../ftmo2" },
      { id: "ftmo-9", root: "../nowhere" }
    ]
  }), "utf8");
  const code = capture.main(["--lanes", lanesFile, "--lane-root", publisher, "--archive", archive]);
  assert.equal(code, 0, "a lane with no folder is a stated gap, not a failed run");
  const status = JSON.parse(fs.readFileSync(path.join(archive, "status.json"), "utf8"));
  assert.deepEqual(status.lanes.map(entry => entry.lane), ["ftmo-1", "ftmo-2"]);
  assert.equal(status.lanes[0].journal.chunks, 1);
  assert.equal(status.lanes[1].journal.size, 0);
  const lane2 = JSON.parse(fs.readFileSync(path.join(archive, "ftmo-2", "capture", "status.json"), "utf8"));
  assert.deepEqual(lane2.findings.map(finding => finding.kind), ["journal_absent"], "a lane with no journal says so rather than implying none exists");
  assert.ok(status.findings.some(finding => finding.kind === "lane_folder_missing" && finding.lane === "ftmo-9"), "the missing lane is named");
  assert.equal(status.completeness.per_lane.length, 2);
  for (const entry of status.completeness.per_lane) {
    assert.ok(entry.first_capture_utc, "each lane states when its evidence begins");
    assert.ok(entry.cannot_cover.includes("first capture"), "and what it cannot cover");
  }
});

test("a quiet state file beside a live journal is idle, and only a silent journal is stale", () => {
  const dir = workdir();
  const statePath = path.join(dir, "state.json");
  const journalPath = path.join(dir, "orders.log");
  const archive = path.join(dir, "archive");
  const now = new Date("2026-12-10T10:00:00Z");
  writeState(statePath, { placements: [placement(1, "2026-12-10T08:00:00Z")] });
  // The host's traders append to the journal on every tick and rewrite the state file only when their state changes, so a
  // two-hour-old state file beside a journal written a minute ago is a live trader with nothing new to say.
  fs.utimesSync(statePath, now, new Date(now.getTime() - 7200 * 1000));
  writeJournal(journalPath, [{ at_utc: "2026-12-10T09:59:00Z", action: "status" }]);
  const first = run("ftmo-3", { statePath, archiveDir: archive, journalPath, now });
  const idle = first.findings.find(finding => finding.kind === "state_idle");
  assert.ok(idle, "the age is stated");
  assert.equal(idle.severity, "info");
  assert.ok(idle.age_seconds >= 7200);
  assert.equal(first.findings.some(finding => finding.kind === "stale_input"), false, "and it is not called stale");

  // A journal that stops is the producer stopping: that is stale, whatever the state file's own clock says.
  writeJournal(journalPath, [{ at_utc: "2026-12-10T09:25:00Z", action: "status" }]);
  const second = run("ftmo-3", { statePath, archiveDir: archive, journalPath, now });
  const stale = second.findings.find(finding => finding.kind === "stale_input");
  assert.ok(stale, "a journal that has been silent for 35 minutes is stale");
  assert.equal(stale.path, journalPath);
  assert.ok(stale.age_seconds >= 1200);
});

